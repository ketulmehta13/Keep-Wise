// Forgot password: emailed single-use links, no account enumeration, sessions revoked on reset.
const sent: Array<{ to: string; subject: string; text: string; html: string }> = [];
jest.mock('../src/services/email', () => {
  const actual = jest.requireActual('../src/services/email');
  return {
    ...actual,
    emailEnabled: () => true,
    sendEmail: jest.fn(async (m: { to: string; subject: string; text: string; html: string }) => {
      sent.push(m);
      return { sent: true };
    }),
  };
});

import { createApp } from '../src/app';
import { UserModel } from '../src/modules/users/user.model';
import { RESET_TTL_MS, requestPasswordReset, resetPassword } from '../src/modules/auth/passwordReset';
import { browser, clearDb, startDb, stopDb } from './helpers';

const app = createApp();
const creds = { name: 'Ada Lovelace', email: 'ada@example.com', password: 'analytical1' };

beforeAll(startDb);
afterAll(stopDb);
afterEach(async () => {
  await clearDb();
  sent.length = 0;
});

/** The reset email goes out after the response, so wait for it. */
async function waitForEmail(count = 1) {
  for (let i = 0; i < 50 && sent.length < count; i++) await new Promise((r) => setTimeout(r, 20));
  expect(sent).toHaveLength(count);
  return sent[count - 1]!;
}
const tokenFrom = (text: string) => /#token=([A-Za-z0-9_-]+)/.exec(text)![1]!;

async function requestLink(email = creds.email) {
  await browser(app).post('/api/auth/forgot-password').send({ email }).expect(202);
  return tokenFrom((await waitForEmail()).text);
}

describe('forgot password', () => {
  it('says the same thing for unknown addresses and sends nothing', async () => {
    const res = await browser(app).post('/api/auth/forgot-password').send({ email: 'nobody@example.com' }).expect(202);
    expect(res.body).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 100));
    expect(sent).toHaveLength(0);
  });

  it('emails a link with the token in the URL fragment and stores only its hash', async () => {
    await browser(app).post('/api/auth/register').send(creds).expect(201);
    const res = await browser(app).post('/api/auth/forgot-password').send({ email: 'ADA@example.com' }).expect(202);
    expect(res.body).toEqual({ ok: true });

    const email = await waitForEmail();
    expect(email.to).toBe('ada@example.com');
    expect(email.text).toMatch(/\/reset-password#token=[A-Za-z0-9_-]{43}/);
    const token = tokenFrom(email.text);
    const stored = await UserModel.findOne({ email: creds.email }).select('+passwordReset').lean();
    expect(stored?.passwordReset?.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(stored)).not.toContain(token);
    // Never part of what the API returns about the user.
    const me = await browser(app).post('/api/auth/login').send(creds).expect(200);
    expect(JSON.stringify(me.body)).not.toContain('passwordReset');
  });

  it('sends at most one email a minute per address', async () => {
    await browser(app).post('/api/auth/register').send(creds).expect(201);
    await browser(app).post('/api/auth/forgot-password').send({ email: creds.email }).expect(202);
    await browser(app).post('/api/auth/forgot-password').send({ email: creds.email }).expect(202);
    await new Promise((r) => setTimeout(r, 100));
    expect(sent).toHaveLength(1);
  });

  it('resets the password once, signs out every session and confirms by email', async () => {
    const signedIn = browser(app);
    await signedIn.post('/api/auth/register').send(creds).expect(201);
    const token = await requestLink();

    const res = await browser(app).post('/api/auth/reset-password').send({ token, password: 'newPassword9' }).expect(200);
    expect(res.body).toEqual({ ok: true });

    await browser(app).post('/api/auth/login').send(creds).expect(401);
    await browser(app).post('/api/auth/login').send({ email: creds.email, password: 'newPassword9' }).expect(200);
    // The session that existed before the reset is gone.
    await signedIn.post('/api/auth/refresh').expect(401);

    const confirm = await waitForEmail(2);
    expect(confirm.subject).toMatch(/password was changed/i);
    expect((await UserModel.findOne({ email: creds.email }).lean())?.emailVerified).toBe(true);

    // Single use.
    const again = await browser(app).post('/api/auth/reset-password').send({ token, password: 'another1pass' }).expect(400);
    expect(again.body.error.message).toMatch(/invalid or has expired/);
  });

  it('only the newest link works, and links expire after 30 minutes', async () => {
    await browser(app).post('/api/auth/register').send(creds).expect(201);
    const now = Date.now();
    await requestPasswordReset(creds.email, now);
    const first = tokenFrom((await waitForEmail(1)).text);
    await requestPasswordReset(creds.email, now + 2 * 60_000);
    const second = tokenFrom((await waitForEmail(2)).text);

    await expect(resetPassword(first, 'newPassword9', now + 3 * 60_000)).rejects.toThrow(/invalid or has expired/);
    await expect(resetPassword(second, 'newPassword9', now + 2 * 60_000 + RESET_TTL_MS + 1)).rejects.toThrow(/invalid or has expired/);
    await resetPassword(second, 'newPassword9', now + 2 * 60_000 + RESET_TTL_MS - 1000);
  });

  it('validates the token and the new password', async () => {
    await browser(app).post('/api/auth/reset-password').send({ token: 'short', password: 'newPassword9' }).expect(400);
    await browser(app).post('/api/auth/reset-password').send({ token: 'x'.repeat(43), password: 'newPassword9' }).expect(400);
    await browser(app).post('/api/auth/register').send(creds).expect(201);
    const token = await requestLink();
    await browser(app).post('/api/auth/reset-password').send({ token, password: 'lettersonly' }).expect(400);
    // A refused attempt doesn't use up the link.
    await browser(app).post('/api/auth/reset-password').send({ token, password: 'newPassword9' }).expect(200);
  });

  it('ignores disabled accounts and lets Google-only accounts set a password', async () => {
    await UserModel.create({ name: 'Off', email: 'off@example.com', isDisabled: true });
    await browser(app).post('/api/auth/forgot-password').send({ email: 'off@example.com' }).expect(202);
    await new Promise((r) => setTimeout(r, 100));
    expect(sent).toHaveLength(0);

    await UserModel.create({ name: 'Grace', email: 'grace@example.com', googleId: 'g-1', emailVerified: true });
    const token = await requestLink('grace@example.com');
    await browser(app).post('/api/auth/reset-password').send({ token, password: 'compiler1' }).expect(200);
    await browser(app).post('/api/auth/login').send({ email: 'grace@example.com', password: 'compiler1' }).expect(200);
  });

  it('tells the app that password reset is available', async () => {
    const res = await browser(app).get('/api/auth/providers').expect(200);
    expect(res.body).toMatchObject({ passwordReset: true });
  });
});
