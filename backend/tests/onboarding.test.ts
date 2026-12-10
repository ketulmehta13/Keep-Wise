import { Types } from 'mongoose';
import { createApp } from '../src/app';
import { ItemModel } from '../src/modules/items/item.model';
import { UserModel } from '../src/modules/users/user.model';
import { markStep } from '../src/modules/onboarding/onboarding.service';
import { SAMPLE_KEYS, SEED_ITEMS } from '../src/modules/onboarding/samples';
import { browser, clearDb, signUp, startDb, stopDb } from './helpers';

const app = createApp();

beforeAll(startDb);
afterAll(stopDb);
afterEach(clearDb);

/** markStep is fire-and-forget; poll briefly until the write lands. */
async function onboardingOf(userId: string, key: 'saved' | 'searched' | 'asked') {
  for (let i = 0; i < 50; i++) {
    const user = await UserModel.findById(userId).lean();
    if (user?.onboarding?.[key]) return user.onboarding;
    await new Promise((r) => setTimeout(r, 20));
  }
  return (await UserModel.findById(userId).lean())?.onboarding;
}

describe('onboarding state', () => {
  it('new accounts start with an active, empty checklist', async () => {
    const { agent } = await signUp(app);
    const res = await agent.get('/api/auth/me').expect(200);
    expect(res.body.user.onboarding).toEqual({ active: true, saved: false, searched: false, asked: false, dismissed: false });
  });

  it('accounts created before onboarding existed read as inactive', async () => {
    const { agent, userId } = await signUp(app);
    await UserModel.collection.updateOne({ _id: new Types.ObjectId(userId) }, { $unset: { onboarding: '' } });
    const res = await agent.get('/api/auth/me').expect(200);
    expect(res.body.user.onboarding.active).toBe(false);
  });

  it('ticks "saved" on the first save and "searched" on a meaning search, but not on keyword search', async () => {
    const { agent, userId } = await signUp(app);
    await agent.post('/api/items').send({ input: 'a first note' }).expect(201);
    expect((await onboardingOf(userId, 'saved'))?.saved).toBe(true);

    await agent.get('/api/search').query({ q: 'note', mode: 'keyword' }).expect(200);
    await new Promise((r) => setTimeout(r, 100));
    expect((await UserModel.findById(userId).lean())?.onboarding?.searched).toBe(false);

    await agent.get('/api/search').query({ q: 'note' }).expect(200);
    expect((await onboardingOf(userId, 'searched'))?.searched).toBe(true);
  });

  it('markStep records "asked" and is idempotent', async () => {
    const { userId } = await signUp(app);
    markStep(userId, 'asked');
    markStep(userId, 'asked');
    expect((await onboardingOf(userId, 'asked'))?.asked).toBe(true);
  });

  it('lets the user dismiss the checklist, and nothing else', async () => {
    const { agent } = await signUp(app);
    await agent.patch('/api/users/me/onboarding').send({ dismissed: true }).expect(204);
    await agent.patch('/api/users/me/onboarding').send({ saved: true }).expect(400);
    const res = await agent.get('/api/auth/me').expect(200);
    expect(res.body.user.onboarding).toMatchObject({ dismissed: true, saved: false });
  });
});

describe('sample items', () => {
  const sampleTitles = SEED_ITEMS.filter((s) => (SAMPLE_KEYS as readonly string[]).includes(s.key)).map((s) => s.title);

  it('adds three ready, summarised samples without ticking "saved", and is idempotent', async () => {
    const { agent, userId } = await signUp(app);
    const first = await agent.post('/api/users/me/samples').expect(201);
    expect(first.body).toEqual({ added: 3, total: 3 });
    const again = await agent.post('/api/users/me/samples').expect(201);
    expect(again.body).toEqual({ added: 0, total: 3 });

    const list = await agent.get('/api/items').expect(200);
    expect(list.body.items).toHaveLength(3);
    expect(list.body.items.map((i: { title: string }) => i.title).sort()).toEqual([...sampleTitles].sort());
    for (const item of list.body.items) {
      expect(item.status).toBe('ready');
      expect(item.source).toBe('seed');
      expect(item.summary).toBeTruthy();
    }
    expect((await agent.get('/api/users/me/onboarding').expect(200)).body).toEqual({ samples: 3 });
    expect((await UserModel.findById(userId).lean())?.onboarding?.saved).toBe(false);
  });

  it('re-adds only the samples the user deleted', async () => {
    const { agent } = await signUp(app);
    await agent.post('/api/users/me/samples').expect(201);
    const { items } = (await agent.get('/api/items').expect(200)).body;
    await agent.delete(`/api/items/${items[0].id}`).expect(204);
    const res = await agent.post('/api/users/me/samples').expect(201);
    expect(res.body).toEqual({ added: 1, total: 3 });
  });

  it('removes only samples, keeping the user’s own saves', async () => {
    const { agent } = await signUp(app);
    await agent.post('/api/users/me/samples').expect(201);
    const own = (await agent.post('/api/items').send({ input: 'my own note' }).expect(201)).body.item;

    const res = await agent.delete('/api/users/me/samples').expect(200);
    expect(res.body).toEqual({ removed: 3 });
    const list = await agent.get('/api/items').expect(200);
    expect(list.body.items.map((i: { id: string }) => i.id)).toEqual([own.id]);

    // Removing again is a no-op, not an error.
    expect((await agent.delete('/api/users/me/samples').expect(200)).body).toEqual({ removed: 0 });
  });

  it('never touches another user’s samples', async () => {
    const a = await signUp(app, 'A');
    const b = await signUp(app, 'B');
    await a.agent.post('/api/users/me/samples').expect(201);
    await b.agent.post('/api/users/me/samples').expect(201);

    await a.agent.delete('/api/users/me/samples').expect(200);
    expect(await ItemModel.countDocuments({ userId: new Types.ObjectId(b.userId), source: 'seed' })).toBe(3);
    expect((await b.agent.get('/api/items').expect(200)).body.items).toHaveLength(3);
  });

  it('requires sign-in', async () => {
    await browser(app).post('/api/users/me/samples').expect(401);
  });
});
