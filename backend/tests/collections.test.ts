import { createApp } from '../src/app';
import { CollectionModel } from '../src/modules/collections/collection.model';
import { clearDb, signUp, startDb, stopDb } from './helpers';

const app = createApp();

beforeAll(startDb);
afterAll(stopDb);
afterEach(clearDb);

describe('collections', () => {
  it('creates, lists with item counts, updates and deletes (items are kept)', async () => {
    const { agent } = await signUp(app);
    const col = (await agent.post('/api/collections').send({ name: 'Dev', emoji: '💻', color: '#c2410c' }).expect(201))
      .body.collection;
    expect(col).toMatchObject({ name: 'Dev', role: 'owner', itemCount: 0 });

    const item = (await agent.post('/api/items').send({ input: 'https://github.com', collectionId: col.id }).expect(201))
      .body.item;
    expect(item.collectionId).toBe(col.id);

    const list = (await agent.get('/api/collections').expect(200)).body.collections;
    expect(list).toHaveLength(1);
    expect(list[0].itemCount).toBe(1);

    const filtered = (await agent.get('/api/items').query({ collectionId: col.id }).expect(200)).body.items;
    expect(filtered.map((i: { id: string }) => i.id)).toEqual([item.id]);

    const renamed = (await agent.patch(`/api/collections/${col.id}`).send({ name: 'Code', emoji: null }).expect(200))
      .body.collection;
    expect(renamed).toMatchObject({ name: 'Code', emoji: null });

    await agent.delete(`/api/collections/${col.id}`).expect(204);
    const kept = (await agent.get(`/api/items/${item.id}`).expect(200)).body.item;
    expect(kept.collectionId).toBeNull();
  });

  it('validates input', async () => {
    const { agent } = await signUp(app);
    await agent.post('/api/collections').send({ name: '' }).expect(400);
    await agent.post('/api/collections').send({ name: 'x', color: 'orange' }).expect(400);
  });

  it('hides other users’ collections and blocks filing into them', async () => {
    const alice = await signUp(app, 'Alice');
    const bob = await signUp(app, 'Bob');
    const col = (await alice.agent.post('/api/collections').send({ name: 'Secret' })).body.collection;

    await bob.agent.get(`/api/collections/${col.id}`).expect(404);
    await bob.agent.get('/api/items').query({ collectionId: col.id }).expect(404);
    await bob.agent.post('/api/items').send({ input: 'sneaky', collectionId: col.id }).expect(404);
    expect((await bob.agent.get('/api/collections')).body.collections).toHaveLength(0);
  });

  it('enforces viewer vs editor roles on shared collections', async () => {
    const alice = await signUp(app, 'Alice');
    const bob = await signUp(app, 'Bob');
    const col = (await alice.agent.post('/api/collections').send({ name: 'Team' })).body.collection;
    const item = (await alice.agent.post('/api/items').send({ input: 'shared doc', collectionId: col.id })).body.item;

    // Sharing UI arrives in Phase 5; add Bob as a viewer directly.
    await CollectionModel.updateOne({ _id: col.id }, { $push: { members: { userId: bob.userId, role: 'viewer' } } });

    expect((await bob.agent.get('/api/items').query({ collectionId: col.id }).expect(200)).body.items).toHaveLength(1);
    await bob.agent.get(`/api/items/${item.id}`).expect(200);
    await bob.agent.patch(`/api/items/${item.id}`).send({ title: 'mine now' }).expect(403);
    await bob.agent.post('/api/items').send({ input: 'add', collectionId: col.id }).expect(403);
    await bob.agent.patch(`/api/collections/${col.id}`).send({ name: 'x' }).expect(403);

    await CollectionModel.updateOne({ _id: col.id, 'members.userId': bob.userId }, { $set: { 'members.$.role': 'editor' } });
    await bob.agent.patch(`/api/items/${item.id}`).send({ title: 'edited by Bob' }).expect(200);
    await bob.agent.delete(`/api/collections/${col.id}`).expect(403); // only owners delete
  });
});

describe('tags', () => {
  it('lists counts, renames (merging duplicates) and deletes', async () => {
    const { agent } = await signUp(app);
    await agent.post('/api/items').send({ input: 'one', tags: ['js', 'web'] });
    await agent.post('/api/items').send({ input: 'two', tags: ['javascript'] });
    await agent.post('/api/items').send({ input: 'three', tags: ['js', 'javascript'] });

    const before = (await agent.get('/api/tags').expect(200)).body.tags;
    expect(before).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'js', count: 2 }),
        expect.objectContaining({ name: 'javascript', count: 2 }),
      ]),
    );

    await agent.patch('/api/tags/js').send({ name: 'JavaScript' }).expect(200);
    const after = (await agent.get('/api/tags')).body.tags;
    expect(after.find((t: { name: string }) => t.name === 'javascript').count).toBe(3);
    expect(after.find((t: { name: string }) => t.name === 'js')).toBeUndefined();

    await agent.patch('/api/tags/web').send({ color: '#0ea5e9' }).expect(200);
    expect((await agent.get('/api/tags')).body.tags.find((t: { name: string }) => t.name === 'web').color).toBe('#0ea5e9');

    const del = await agent.delete('/api/tags/javascript').expect(200);
    expect(del.body.itemsUpdated).toBe(3);
    expect((await agent.get('/api/tags')).body.tags.map((t: { name: string }) => t.name)).toEqual(['web']);
  });
});
