// Production runs with autoIndex off: ensureIndexes() must build what's missing (the text
// index above all, or keyword search fails with a 500) without touching existing data.
import { createApp } from '../src/app';
import { ensureIndexes } from '../src/config/db';
import { ItemModel } from '../src/modules/items/item.model';
import { signUp, startDb, stopDb } from './helpers';

const app = createApp();

describe('ensureIndexes', () => {
  beforeAll(startDb);
  afterAll(stopDb);

  it('rebuilds a missing text index so keyword search works again', async () => {
    const alice = await signUp(app, 'Alice');
    await ItemModel.create({ userId: alice.userId, type: 'note', title: 'Focaccia recipe', content: 'Olive oil and salt', status: 'ready' });

    await ItemModel.init(); // let the test DB's automatic build finish before dropping
    await ItemModel.collection.dropIndexes();
    const before = await ItemModel.collection.indexes();
    expect(before.some((i) => i.key._fts === 'text')).toBe(false);
    await alice.agent.get('/api/search').query({ q: 'focaccia', mode: 'keyword' }).expect(500);

    await ensureIndexes();
    await ensureIndexes(); // idempotent

    const after = await ItemModel.collection.indexes();
    expect(after.some((i) => i.key._fts === 'text')).toBe(true);
    expect(await ItemModel.countDocuments()).toBe(1);
    const res = await alice.agent.get('/api/search').query({ q: 'focaccia', mode: 'keyword' }).expect(200);
    expect(res.body.items.map((i: { title: string }) => i.title)).toEqual(['Focaccia recipe']);
  });
});
