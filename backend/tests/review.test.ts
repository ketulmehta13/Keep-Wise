// Daily highlight review: scheduling, the daily five, streaks, and the digest section.
import { createApp } from '../src/app';
import { ItemModel } from '../src/modules/items/item.model';
import { HighlightModel } from '../src/modules/highlights/highlight.model';
import { UserModel } from '../src/modules/users/user.model';
import { answerReview, reviewToday } from '../src/modules/review/review.service';
import { intervalDays } from '../src/utils/spacedRepetition';
import { clearDb, signUp, startDb, stopDb } from './helpers';

const app = createApp();
const DAY = 86_400_000;

beforeAll(startDb);
afterAll(stopDb);
afterEach(clearDb);

const article = (userId: string, title = 'Article') => ItemModel.create({ userId, type: 'note', title, content: `${title} body`, status: 'ready' });

/** A highlight that has been due since `dueDaysAgo` days (null = made before scheduling existed). */
async function due(userId: string, itemId: unknown, text: string, dueDaysAgo: number | null = 1) {
  const h = await new HighlightModel({
    userId,
    itemId,
    text,
    selector: { exact: text },
    ...(dueDaysAgo === null ? {} : { review: { dueAt: new Date(Date.now() - dueDaysAgo * DAY) } }),
  }).save();
  if (dueDaysAgo === null) {
    await HighlightModel.collection.updateOne({ _id: h._id }, { $unset: { review: '' }, $set: { createdAt: new Date(Date.now() - 3 * DAY) } });
  }
  return h;
}

describe('daily highlight review', () => {
  it('schedules new highlights for tomorrow and treats older unscheduled ones as due', async () => {
    const { agent, userId } = await signUp(app);
    const item = await article(userId);
    await agent.post(`/api/items/${item.id}/highlights`).send({ selector: { exact: 'brand new' } }).expect(201);
    await due(userId, item._id, 'from before the feature', null);

    const today = (await agent.get('/api/review/today').expect(200)).body;
    expect(today).toMatchObject({ dailyGoal: 5, reviewedToday: 0, streak: 0, hasHighlights: true });
    expect(today.highlights.map((h: { text: string }) => h.text)).toEqual(['from before the feature']);
    expect(today.highlights[0].item).toMatchObject({ id: item.id, title: 'Article' });

    const tomorrow = await reviewToday(userId, Date.now() + DAY + 60_000);
    expect(tomorrow.highlights.map((h) => h.text)).toContain('brand new');
  });

  it('serves five a day, at most two per article, and counts answers toward the five', async () => {
    const { agent, userId } = await signUp(app);
    for (const title of ['A', 'B', 'C', 'D']) {
      const item = await article(userId, title);
      for (let i = 0; i < 3; i++) await due(userId, item._id, `${title}${i}`, 10 - i);
    }

    const first = (await agent.get('/api/review/today').expect(200)).body;
    expect(first.highlights).toHaveLength(5);
    const perItem = new Map<string, number>();
    for (const h of first.highlights) perItem.set(h.item.id, (perItem.get(h.item.id) ?? 0) + 1);
    expect(Math.max(...perItem.values())).toBeLessThanOrEqual(2);
    // Stable within a day.
    expect((await agent.get('/api/review/today').expect(200)).body.highlights).toEqual(first.highlights);

    await agent.post(`/api/review/${first.highlights[0].id}`).send({ action: 'remember' }).expect(200);
    await agent.post(`/api/review/${first.highlights[1].id}`).send({ action: 'again' }).expect(200);
    const after = (await agent.get('/api/review/today').expect(200)).body;
    expect(after.reviewedToday).toBe(2);
    expect(after.highlights).toHaveLength(3);
    expect(after.highlights.map((h: { id: string }) => h.id)).not.toContain(first.highlights[0].id);
  });

  it('spaces "remember" out 3 → 7 → 21 days, restarts on "again", and retires for good', async () => {
    const { userId } = await signUp(app);
    const item = await article(userId);
    const h = await due(userId, item._id, 'spaced');
    let now = Date.now();
    for (const step of [0, 1, 2]) {
      const { nextDueAt } = await answerReview(userId, h.id, 'remember', now);
      expect(nextDueAt!.getTime() - now).toBe(intervalDays(step) * DAY);
      now = nextDueAt!.getTime() + 1000;
    }
    expect(intervalDays(99)).toBe(120);

    const again = await answerReview(userId, h.id, 'again', now);
    expect(again.nextDueAt!.getTime() - now).toBe(DAY);
    expect((await HighlightModel.findById(h.id).lean())?.review).toMatchObject({ step: 0, timesReviewed: 4 });

    await answerReview(userId, h.id, 'retire', now + 2 * DAY);
    expect((await reviewToday(userId, now + 400 * DAY)).highlights).toEqual([]);
  });

  it('keeps a streak across consecutive days and resets it after a missed day', async () => {
    const { userId } = await signUp(app);
    const item = await article(userId);
    const hs = await Promise.all([1, 2, 3, 4, 5].map((n) => due(userId, item._id, `s${n}`, 1)));
    const day0 = Date.now();

    expect((await answerReview(userId, hs[0]!.id, 'again', day0)).streak).toBe(1);
    expect((await answerReview(userId, hs[1]!.id, 'again', day0 + 1000)).streak).toBe(1); // same day: no bump
    expect((await answerReview(userId, hs[2]!.id, 'again', day0 + DAY)).streak).toBe(2);
    expect((await reviewToday(userId, day0 + DAY)).streak).toBe(2);
    expect((await reviewToday(userId, day0 + 3 * DAY)).streak).toBe(0); // missed a day
    expect((await answerReview(userId, hs[3]!.id, 'again', day0 + 3 * DAY)).streak).toBe(1);
    expect((await UserModel.findById(userId).lean())?.reviewStats).toMatchObject({ streak: 1, bestStreak: 2 });
  });

  it('skips highlights whose article is gone or that you can no longer open', async () => {
    const { agent, userId } = await signUp(app);
    const kept = await article(userId, 'Kept');
    const gone = await article(userId, 'Gone');
    await due(userId, kept._id, 'still here');
    await due(userId, gone._id, 'orphan');
    await ItemModel.deleteOne({ _id: gone._id });

    const { highlights } = (await agent.get('/api/review/today').expect(200)).body;
    expect(highlights.map((h: { text: string }) => h.text)).toEqual(['still here']);
  });

  it('explains itself when there is nothing to review yet, and validates answers', async () => {
    const { agent, userId } = await signUp(app);
    expect((await agent.get('/api/review/today').expect(200)).body).toMatchObject({ highlights: [], hasHighlights: false });
    const item = await article(userId);
    const h = await due(userId, item._id, 'x');
    await agent.post(`/api/review/${h.id}`).send({ action: 'forget' }).expect(400);
    await agent.post('/api/review/not-an-id').send({ action: 'retire' }).expect(400);
  });

  it('adds due highlights to the weekly digest', async () => {
    const { agent, userId } = await signUp(app);
    const item = await article(userId, 'Deep Work');
    await due(userId, item._id, 'Focus is a skill.');
    const { digest } = (await agent.get('/api/insights/digest').expect(200)).body;
    expect(digest.highlights).toEqual([expect.objectContaining({ text: 'Focus is a skill.', itemId: item.id, itemTitle: 'Deep Work' })]);
  });
});
