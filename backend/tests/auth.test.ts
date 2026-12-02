import request from 'supertest';
import { createApp } from '../src/app';
import { UserModel } from '../src/modules/users/user.model';
import { browser, clearDb, getCookie, startDb, stopDb } from './helpers';

const app = createApp();
const creds = { name: 'Ada Lovelace', email: 'ada@example.com', password: 'analytical1' };

beforeAll(startDb);
afterAll(stopDb);
afterEach(clearDb);

describe('POST /api/auth/register', () => {
  it('creates a user, sets httpOnly cookies and never returns the password hash', async () => {
    const res = await browser(app).post('/api/auth/register').send(creds).expect(201);

    expect(res.body.user).toMatchObject({ name: 'Ada Lovelace', email: 'ada@example.com', role: 'user' });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(getCookie(res, 'kw_at')).toMatch(/HttpOnly/i);
    expect(getCookie(res, 'kw_rt')).toMatch(/Path=\/api\/auth/);
  });

  it('rejects duplicate emails with 409', async () => {
    await browser(app).post('/api/auth/register').send(creds).expect(201);
    const res = await browser(app).post('/api/auth/register').send({ ...creds, email: 'ADA@example.com' }).expect(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('validates input with field-level errors', async () => {
    const res = await browser(app).post('/api/auth/register').send({ name: '', email: 'nope', password: 'short' }).expect(400);
    const paths = res.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['name', 'email', 'password']));
  });

  it('strips Mongo operators from input', async () => {
    await browser(app)
      .post('/api/auth/login')
      .send({ email: { $gt: '' }, password: 'x' })
      .expect(400);
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(async () => {
    await browser(app).post('/api/auth/register').send(creds);
  });

  it('logs in with correct credentials', async () => {
    const res = await browser(app).post('/api/auth/login').send({ email: creds.email, password: creds.password }).expect(200);
    expect(res.body.user.email).toBe(creds.email);
  });

  it('returns a generic 401 for a wrong password or unknown email', async () => {
    const a = await browser(app).post('/api/auth/login').send({ email: creds.email, password: 'wrong-pass1' }).expect(401);
    const b = await browser(app).post('/api/auth/login').send({ email: 'ghost@example.com', password: 'whatever1' }).expect(401);
    expect(a.body.error.message).toBe(b.body.error.message);
  });

  it('blocks disabled accounts', async () => {
    await UserModel.updateOne({ email: creds.email }, { isDisabled: true });
    await browser(app).post('/api/auth/login').send({ email: creds.email, password: creds.password }).expect(403);
  });
});

describe('session lifecycle', () => {
  it('me → refresh → logout', async () => {
    const agent = browser(app);
    await agent.post('/api/auth/register').send(creds).expect(201);

    const me = await agent.get('/api/auth/me').expect(200);
    expect(me.body.user.email).toBe(creds.email);

    const refreshed = await agent.post('/api/auth/refresh').expect(200);
    expect(getCookie(refreshed, 'kw_rt')).toBeDefined();

    await agent.post('/api/auth/logout').expect(204);
    await agent.get('/api/auth/me').expect(401);
    await agent.post('/api/auth/refresh').expect(401);
  });

  it('detects refresh-token reuse and revokes the session', async () => {
    const reg = await browser(app).post('/api/auth/register').send(creds).expect(201);
    const oldRefresh = getCookie(reg, 'kw_rt')!.split(';')[0]!;

    // Legit rotation
    const rotated = await request(app).post('/api/auth/refresh').set('X-Requested-With', 'KeepWise').set('Cookie', oldRefresh).expect(200);
    const newRefresh = getCookie(rotated, 'kw_rt')!.split(';')[0]!;

    // Replay of the old token → session revoked, so even the new token stops working
    await request(app).post('/api/auth/refresh').set('X-Requested-With', 'KeepWise').set('Cookie', oldRefresh).expect(401);
    await request(app).post('/api/auth/refresh').set('X-Requested-With', 'KeepWise').set('Cookie', newRefresh).expect(401);
  });

  it('requires auth for /me', async () => {
    await request(app).get('/api/auth/me').expect(401);
  });
});

describe('security middleware', () => {
  it('rejects state-changing requests without the CSRF header', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: creds.email, password: 'x' }).expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('returns JSON 404 for unknown routes', async () => {
    const res = await request(app).get('/api/nope').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

describe('PATCH /api/users/me', () => {
  it('updates name and preferences', async () => {
    const agent = browser(app);
    await agent.post('/api/auth/register').send(creds).expect(201);
    const res = await agent.patch('/api/users/me').send({ name: 'Ada L.', preferences: { theme: 'dark' } }).expect(200);
    expect(res.body.user.name).toBe('Ada L.');
    expect(res.body.user.preferences.theme).toBe('dark');
  });

  it('rejects unknown fields like role escalation', async () => {
    const agent = browser(app);
    await agent.post('/api/auth/register').send(creds).expect(201);
    await agent.patch('/api/users/me').send({ role: 'admin' }).expect(400);
  });
});
