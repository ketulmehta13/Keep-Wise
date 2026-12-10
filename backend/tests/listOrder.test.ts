// Pinned items lead every list; the Library can be sorted newest, oldest, by title or by reading time.
import type { Agent } from 'supertest';
import { createApp } from '../src/app';
import { ItemModel } from '../src/modules/items/item.model';
import { clearDb, signUp, startDb, stopDb } from './helpers';

const app = createApp();
beforeAll(startDb);
afterAll(stopDb);
afterEach(clearDb);

async function seed(userId: string, rows: Array<{ title: string; minutes?: number; ageMin: number }>) {
  const now = Date.now();
  const docs = await ItemModel.insertMany(
    rows.map((r) => ({
      userId,
      type: 'note',
      status: 'ready',
      title: r.title,
      content: `${r.title} body`,
      meta: r.minutes ? { readingTimeMin: r.minutes } : {},
      createdAt: new Date(now - r.ageMin * 60_000),
    })),
  );
  return docs.map((d) => String(d._id));
}

/** Every title across all pages of a list, following nextCursor. */
async function allTitles(agent: Agent, query: Record<string, string | number>) {
  const titles: string[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 20; i++) {
    const res: { items: Array<{ title: string }>; nextCursor: string | null } = (await agent.get('/api/items').query({ ...query, ...(cursor ? { cursor } : {}) }).expect(200)).body;
    titles.push(...res.items.map((it: { title: string }) => it.title));
    cursor = res.nextCursor;
    if (!cursor) break;
  }
  return titles;
}

describe('pinned items', () => {
  it('lead the first page, most recently pinned first, and later pages skip them', async () => {
    const { agent, userId } = await signUp(app);
    const ids = await seed(userId, [
      { title: 'A', ageMin: 1 },
      { title: 'B', ageMin: 2 },
      { title: 'C', ageMin: 3 },
      { title: 'D', ageMin: 4 },
      { title: 'E', ageMin: 5 },
    ]);
    await agent.patch(`/api/items/${ids[3]}`).send({ isPinned: true }).expect(200); // D
    const pinnedE = (await agent.patch(`/api/items/${ids[4]}`).send({ isPinned: true }).expect(200)).body.item; // E, pinned later
    expect(pinnedE.isPinned).toBe(true);

    const first = (await agent.get('/api/items').query({ limit: 2 }).expect(200)).body;
    expect(first.items.map((i: { title: string }) => i.title)).toEqual(['E', 'D', 'A', 'B']);
    expect(await allTitles(agent, { limit: 2 })).toEqual(['E', 'D', 'A', 'B', 'C']);

    await agent.patch(`/api/items/${ids[4]}`).send({ isPinned: false }).expect(200);
    expect(await allTitles(agent, { limit: 2 })).toEqual(['D', 'A', 'B', 'C', 'E']);
  });

  it('still respect filters (a pinned item outside the filter stays out)', async () => {
    const { agent, userId } = await signUp(app);
    const [bread] = await seed(userId, [{ title: 'Bread recipe', ageMin: 1 }, { title: 'Garden notes', ageMin: 2 }]);
    await agent.patch(`/api/items/${bread}`).send({ isPinned: true }).expect(200);
    expect(await allTitles(agent, { q: 'garden' })).toEqual(['Garden notes']);
    expect(await allTitles(agent, { q: 'bread' })).toEqual(['Bread recipe']);
  });
});

describe('sort orders', () => {
  const rows = [
    { title: 'banana bread', minutes: 7, ageMin: 1 },
    { title: 'Apple pie', minutes: 3, ageMin: 2 },
    { title: 'cherry jam', ageMin: 3 }, // no reading time
    { title: 'Date loaf', minutes: 3, ageMin: 4 },
    { title: 'elderflower', minutes: 12, ageMin: 5 },
  ];

  it('newest (default) and oldest, across pages', async () => {
    const { agent, userId } = await signUp(app);
    await seed(userId, rows);
    expect(await allTitles(agent, { limit: 2 })).toEqual(['banana bread', 'Apple pie', 'cherry jam', 'Date loaf', 'elderflower']);
    expect(await allTitles(agent, { limit: 2, sort: 'oldest' })).toEqual(['elderflower', 'Date loaf', 'cherry jam', 'Apple pie', 'banana bread']);
  });

  it('title A–Z, ignoring case, across pages', async () => {
    const { agent, userId } = await signUp(app);
    await seed(userId, rows);
    expect(await allTitles(agent, { limit: 2, sort: 'title' })).toEqual(['Apple pie', 'banana bread', 'cherry jam', 'Date loaf', 'elderflower']);
  });

  it('shortest read first, unknown lengths last, ties stable across pages', async () => {
    const { agent, userId } = await signUp(app);
    await seed(userId, rows);
    const titles = await allTitles(agent, { limit: 2, sort: 'shortest' });
    expect(titles.slice(0, 2).sort()).toEqual(['Apple pie', 'Date loaf']);
    expect(titles.slice(2)).toEqual(['banana bread', 'elderflower', 'cherry jam']);
    expect(new Set(titles).size).toBe(5);
  });

  it('rejects unknown sorts and broken cursors', async () => {
    const { agent } = await signUp(app);
    await agent.get('/api/items').query({ sort: 'random' }).expect(400);
    await agent.get('/api/items').query({ sort: 'title', cursor: 'nonsense' }).expect(400);
  });
});
