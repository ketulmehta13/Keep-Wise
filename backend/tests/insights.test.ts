// Phase 9: link health and the weekly digest. Network and email are faked.
const fetchStatus = new Map<string, number | 'error'>();
jest.mock('../src/services/scraper/safeFetch', () => ({
  safeFetch: jest.fn(async (url: string) => {
    const s = fetchStatus.get(url) ?? 200;
    if (s === 'error') throw new Error('ENOTFOUND');
    return { url, status: s, contentType: 'text/html', body: Buffer.from(''), truncated: false };
  }),
}));
const sentEmails: Array<{ to: string; subject: string; html: string }> = [];
jest.mock('../src/services/email', () => {
  const actual = jest.requireActual('../src/services/email');
  return {
    ...actual,
    sendEmail: jest.fn(async (m: { to: string; subject: string; html: string }) => {
      sentEmails.push(m);
      return { sent: true };
    }),
  };
});

import { createApp } from '../src/app';
import { ItemModel } from '../src/modules/items/item.model';
import { UserModel } from '../src/modules/users/user.model';
import { checkDueLinks, verdictFor } from '../src/modules/items/linkHealth';
import { localTime, sendDueDigests } from '../src/modules/digest/digest.service';
import { clearDb, signUp, startDb, stopDb } from './helpers';

const app = createApp();
const DAY = 86_400_000;

beforeAll(startDb);
afterAll(stopDb);
afterEach(async () => {
  await clearDb();
  fetchStatus.clear();
  sentEmails.length = 0;
});

const link = (userId: string, url: string, extra: Record<string, unknown> = {}) =>
  ItemModel.create({ userId, type: 'link', url, normalizedUrl: url, title: url, status: 'ready', ...extra });

describe('link health', () => {
  it('classifies responses (bot blocks are not failures)', () => {
    expect(verdictFor(200)).toBe('ok');
    expect(verdictFor(301)).toBe('ok');
    expect(verdictFor(404)).toBe('failed');
    expect(verdictFor(500)).toBe('failed');
    expect(verdictFor(403)).toBe('inconclusive');
    expect(verdictFor(429)).toBe('inconclusive');
  });

  it('marks a link dead only after repeated failures, and recovers', async () => {
    const { userId } = await signUp(app);
    const gone = await link(userId, 'https://gone.example/a');
    const fine = await link(userId, 'https://fine.example/b');
    const blocked = await link(userId, 'https://blocked.example/c');
    fetchStatus.set('https://gone.example/a', 404);
    fetchStatus.set('https://blocked.example/c', 403);
    const t0 = Date.now();

    expect(await checkDueLinks(10, t0)).toBe(3);
    expect((await ItemModel.findById(gone._id).lean())?.linkHealth).toMatchObject({ status: 'unknown', failCount: 1, httpStatus: 404 });
    expect((await ItemModel.findById(fine._id).lean())?.linkHealth).toMatchObject({ status: 'ok', failCount: 0 });
    expect((await ItemModel.findById(blocked._id).lean())?.linkHealth).toMatchObject({ status: 'unknown', failCount: 0 });

    // Nothing is due again straight away.
    expect(await checkDueLinks(10, t0 + 1000)).toBe(0);

    // A day later the failing ones are rechecked (healthy ones wait a week).
    expect(await checkDueLinks(10, t0 + DAY + 1000)).toBe(2);
    expect((await ItemModel.findById(gone._id).lean())?.linkHealth?.status).toBe('dead');

    fetchStatus.set('https://gone.example/a', 200);
    await checkDueLinks(10, t0 + 2 * DAY + 2000);
    expect((await ItemModel.findById(gone._id).lean())?.linkHealth).toMatchObject({ status: 'ok', failCount: 0 });
  });
});

describe('weekly digest', () => {
  it('reads local weekday and hour in the user’s timezone', () => {
    // 2026-12-06 is a Sunday. 23:30 UTC is already Monday morning in Tokyo.
    const t = Date.UTC(2026, 11, 6, 23, 30);
    expect(localTime(t, 'UTC')).toEqual({ weekday: 0, hour: 23 });
    expect(localTime(t, 'Asia/Tokyo')).toEqual({ weekday: 1, hour: 8 });
    expect(localTime(t, 'Not/AZone')).toEqual({ weekday: 0, hour: 23 });
  });

  it('sends once on the chosen day, skips quiet weeks and people who opted out', async () => {
    const sunday9 = Date.UTC(2026, 11, 6, 9, 0);
    const active = await signUp(app, 'Active Person');
    const quiet = await signUp(app, 'Quiet Person');
    const optedOut = await signUp(app, 'Opted Out');
    const otherDay = await signUp(app, 'Monday Person');
    await UserModel.updateOne({ _id: optedOut.userId }, { $set: { 'preferences.digestEnabled': false } });
    await UserModel.updateOne({ _id: otherDay.userId }, { $set: { 'preferences.digestDay': 1 } });
    for (const u of [active, optedOut, otherDay]) {
      await ItemModel.create({ userId: u.userId, type: 'note', title: 'Fresh <b>idea</b>', content: 'x', status: 'ready', summary: 'A note.', createdAt: new Date(sunday9 - DAY) });
    }

    expect(await sendDueDigests(Date.UTC(2026, 11, 6, 6, 0))).toBe(0); // too early (6am)
    expect(await sendDueDigests(sunday9)).toBe(1);
    expect(sentEmails).toHaveLength(1);
    const email = sentEmails[0]!;
    expect(email.subject).toBe('Your week: 1 new save');
    expect(email.html).toContain('Fresh &lt;b&gt;idea&lt;/b&gt;'); // escaped
    expect(email.html).toContain('/app/settings'); // turn-off link

    // Running again (another worker, or the next tick) doesn't resend.
    expect(await sendDueDigests(sunday9 + 60_000)).toBe(0);
    expect((await UserModel.findById(quiet.userId).lean())?.lastDigestAt).toBeTruthy(); // claimed, nothing to send
  });

  it('previews this week’s digest via the API', async () => {
    const { agent, userId } = await signUp(app);
    await ItemModel.create({ userId, type: 'note', title: 'Hello', content: 'x', status: 'ready', isPrivate: true, summary: 'should not leak' });
    const { digest } = (await agent.get('/api/digest').expect(200)).body;
    expect(digest).toMatchObject({ savedCount: 1, recent: [{ title: 'Hello', summary: null }] });
  });
});
