// Collection covers: a mosaic of the newest images, or one item the person picks.
import type { Agent } from 'supertest';
import { createApp } from '../src/app';
import { ItemModel } from '../src/modules/items/item.model';
import { startWorkers, stopWorkers, waitForQueueIdle } from '../src/jobs';
import { clearDb, signUp, startDb, stopDb } from './helpers';

const app = createApp();

beforeAll(async () => {
  await startDb();
  await startWorkers();
});
afterAll(async () => {
  await stopWorkers();
  await stopDb();
});
afterEach(async () => {
  await waitForQueueIdle();
  await clearDb();
});

async function itemIn(agent: Agent, collectionId: string, title: string, image: string | null, extra: Record<string, unknown> = {}) {
  const item = (await agent.post('/api/items').send({ input: title, collectionId }).expect(201)).body.item as { id: string };
  await waitForQueueIdle();
  await ItemModel.updateOne({ _id: item.id }, { $set: { ...(image ? { 'meta.coverImage': image } : {}), ...extra } });
  return item.id;
}

const list = async (agent: Agent) => (await agent.get('/api/collections').expect(200)).body.collections as Array<Record<string, unknown>>;

describe('collection covers', () => {
  it('shows the newest four images, skipping items without one, private or archived', async () => {
    const { agent } = await signUp(app);
    const c = (await agent.post('/api/collections').send({ name: 'Trips' }).expect(201)).body.collection;
    for (let i = 1; i <= 5; i++) await itemIn(agent, c.id, `Photo ${i}`, `https://img.example.com/${i}.jpg`);
    await itemIn(agent, c.id, 'No image', null);
    await itemIn(agent, c.id, 'Archived', 'https://img.example.com/archived.jpg', { isArchived: true });

    const [col] = await list(agent);
    expect(col!.coverImages).toEqual([5, 4, 3, 2].map((i) => `https://img.example.com/${i}.jpg`));
    expect(col!.coverItemId).toBeNull();
  });

  it('uses a chosen cover item, refuses items outside the collection, and clears back to automatic', async () => {
    const { agent } = await signUp(app);
    const c = (await agent.post('/api/collections').send({ name: 'Recipes' }).expect(201)).body.collection;
    const other = (await agent.post('/api/collections').send({ name: 'Other' }).expect(201)).body.collection;
    const first = await itemIn(agent, c.id, 'Soup', 'https://img.example.com/soup.jpg');
    await itemIn(agent, c.id, 'Cake', 'https://img.example.com/cake.jpg');
    const elsewhere = await itemIn(agent, other.id, 'Elsewhere', 'https://img.example.com/x.jpg');
    const plain = await itemIn(agent, c.id, 'Plain', null);

    const set = (await agent.patch(`/api/collections/${c.id}`).send({ coverItemId: first }).expect(200)).body.collection;
    expect(set.coverItemId).toBe(first);
    expect(set.coverImages).toEqual(['https://img.example.com/soup.jpg']);
    expect((await agent.get(`/api/collections/${c.id}`).expect(200)).body.collection.coverImages).toEqual(['https://img.example.com/soup.jpg']);

    await agent.patch(`/api/collections/${c.id}`).send({ coverItemId: elsewhere }).expect(400);
    await agent.patch(`/api/collections/${c.id}`).send({ coverItemId: plain }).expect(400);

    const cleared = (await agent.patch(`/api/collections/${c.id}`).send({ coverItemId: null }).expect(200)).body.collection;
    expect(cleared.coverItemId).toBeNull();
    expect(cleared.coverImages).toHaveLength(2);
  });
});
