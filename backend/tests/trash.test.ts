// Trash: deleting moves items (with highlights and files) aside for 30 days; restore puts them back.
import fs from 'node:fs';
import path from 'node:path';
import type { Agent } from 'supertest';
import { createApp } from '../src/app';
import { ItemModel } from '../src/modules/items/item.model';
import { CollectionModel } from '../src/modules/collections/collection.model';
import { HighlightModel } from '../src/modules/highlights/highlight.model';
import { TrashModel } from '../src/modules/trash/trash.model';
import { purgeExpiredTrash } from '../src/modules/trash/trash.service';
import { startWorkers, stopWorkers, waitForQueueIdle } from '../src/jobs';
import { clearDb, signUp, startDb, stopDb } from './helpers';

const app = createApp();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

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

async function note(agent: Agent, input: string, extra: Record<string, unknown> = {}) {
  const item = (await agent.post('/api/items').send({ input, ...extra }).expect(201)).body.item;
  await waitForQueueIdle();
  return item as { id: string; title: string; [k: string]: unknown };
}

async function upload(agent: Agent) {
  const item = (await agent.post('/api/items/upload').attach('file', PNG, { filename: 'a.png', contentType: 'image/png' }).expect(201)).body.item;
  await waitForQueueIdle();
  const stored = await ItemModel.findById(item.id).lean();
  return { id: item.id as string, filePath: path.join(process.env.UPLOAD_DIR!, stored!.file!.key) };
}

describe('Trash', () => {
  it('moves a deleted item aside and restores it with the same id, tags and highlights', async () => {
    const { agent } = await signUp(app);
    const item = await note(agent, 'Bread notes\nA very hot oven makes the crust.', { tags: ['baking'] });
    await agent.post(`/api/items/${item.id}/highlights`).send({ selector: { exact: 'very hot oven' } }).expect(201);
    await agent.patch(`/api/items/${item.id}`).send({ isFavourite: true }).expect(200);

    await agent.delete(`/api/items/${item.id}`).expect(204);
    await agent.get(`/api/items/${item.id}`).expect(404);
    expect((await agent.get('/api/items').expect(200)).body.items).toHaveLength(0);
    expect(await HighlightModel.countDocuments({ itemId: item.id })).toBe(0);

    const trash = (await agent.get('/api/trash').expect(200)).body;
    expect(trash.retentionDays).toBe(30);
    expect(trash.items).toEqual([expect.objectContaining({ itemId: item.id, title: 'Bread notes', type: 'note', highlightCount: 1, owned: true })]);
    const days = (new Date(trash.items[0].purgeAt).getTime() - new Date(trash.items[0].deletedAt).getTime()) / 86_400_000;
    expect(Math.round(days)).toBe(30);

    expect((await agent.post('/api/trash/restore').send({ itemIds: [item.id] }).expect(200)).body).toEqual({ restored: 1 });
    const back = (await agent.get(`/api/items/${item.id}`).expect(200)).body.item;
    expect(back).toMatchObject({ id: item.id, title: 'Bread notes', tags: ['baking'], isFavourite: true });
    expect(await HighlightModel.countDocuments({ itemId: item.id })).toBe(1);
    expect((await agent.get('/api/trash').expect(200)).body.items).toEqual([]);
    // A second restore (double click, another tab) is harmless.
    expect((await agent.post('/api/trash/restore').send({ itemIds: [item.id] }).expect(200)).body).toEqual({ restored: 0 });
  });

  it('bulk delete moves every item to the Trash, and they restore together', async () => {
    const { agent } = await signUp(app);
    const a = await note(agent, 'First note');
    const b = await note(agent, 'Second note');
    await agent.post('/api/items/bulk').send({ action: 'delete', ids: [a.id, b.id] }).expect(200);
    expect((await agent.get('/api/trash').expect(200)).body.items.map((i: { itemId: string }) => i.itemId).sort()).toEqual([a.id, b.id].sort());
    await agent.post('/api/trash/restore').send({ itemIds: [a.id, b.id] }).expect(200);
    expect((await agent.get('/api/items').expect(200)).body.items).toHaveLength(2);
  });

  it('keeps uploaded files until the item is deleted forever', async () => {
    const { agent } = await signUp(app);
    const { id, filePath } = await upload(agent);
    await agent.delete(`/api/items/${id}`).expect(204);
    expect(fs.existsSync(filePath)).toBe(true);

    expect((await agent.post('/api/trash/purge').send({ itemIds: [id] }).expect(200)).body).toEqual({ deleted: 1 });
    expect(fs.existsSync(filePath)).toBe(false);
    expect(await TrashModel.countDocuments()).toBe(0);
  });

  it('empties the whole Trash', async () => {
    const { agent } = await signUp(app);
    for (const t of ['One', 'Two', 'Three']) await agent.delete(`/api/items/${(await note(agent, t)).id}`).expect(204);
    expect((await agent.delete('/api/trash').expect(200)).body).toEqual({ deleted: 3 });
    expect((await agent.get('/api/trash').expect(200)).body.items).toEqual([]);
  });

  it('is private: other people can neither see nor restore your deleted items', async () => {
    const alice = await signUp(app, 'Alice');
    const bob = await signUp(app, 'Bob');
    const item = await note(alice.agent, 'Alice secret plans');
    await alice.agent.delete(`/api/items/${item.id}`).expect(204);
    expect((await bob.agent.get('/api/trash').expect(200)).body.items).toEqual([]);
    expect((await bob.agent.post('/api/trash/restore').send({ itemIds: [item.id] }).expect(200)).body).toEqual({ restored: 0 });
    expect((await bob.agent.post('/api/trash/purge').send({ itemIds: [item.id] }).expect(200)).body).toEqual({ deleted: 0 });
    await alice.agent.get(`/api/items/${item.id}`).expect(404);
    expect((await alice.agent.get('/api/trash').expect(200)).body.items).toHaveLength(1);
  });

  it('restores unfiled when the item’s collection no longer exists', async () => {
    const { agent } = await signUp(app);
    const col = (await agent.post('/api/collections').send({ name: 'Recipes' }).expect(201)).body.collection;
    const item = await note(agent, 'Pancakes', { collectionId: col.id });
    await agent.delete(`/api/items/${item.id}`).expect(204);
    await agent.delete(`/api/collections/${col.id}`).expect(204);
    await agent.post('/api/trash/restore').send({ itemIds: [item.id] }).expect(200);
    expect((await agent.get(`/api/items/${item.id}`).expect(200)).body.item.collectionId).toBeNull();
    expect(await CollectionModel.countDocuments()).toBe(0);
  });

  it('purges entries after 30 days, with their files', async () => {
    const { agent } = await signUp(app);
    const { id, filePath } = await upload(agent);
    const keep = await note(agent, 'Deleted yesterday');
    await agent.delete(`/api/items/${id}`).expect(204);
    await agent.delete(`/api/items/${keep.id}`).expect(204);
    await TrashModel.updateOne({ itemId: id }, { $set: { purgeAt: new Date(Date.now() - 1000) } });

    expect(await purgeExpiredTrash()).toBe(1);
    expect(fs.existsSync(filePath)).toBe(false);
    expect((await agent.get('/api/trash').expect(200)).body.items.map((i: { itemId: string }) => i.itemId)).toEqual([keep.id]);
  });

  it('is emptied, files included, when the account is deleted', async () => {
    const { agent, userId } = await signUp(app);
    const { id, filePath } = await upload(agent);
    await agent.delete(`/api/items/${id}`).expect(204);
    await agent.delete('/api/users/me').send({ password: 'password123' }).expect(200);
    expect(fs.existsSync(filePath)).toBe(false);
    expect(await TrashModel.countDocuments({ userId })).toBe(0);
  });

  it('validates input', async () => {
    const { agent } = await signUp(app);
    await agent.post('/api/trash/restore').send({ itemIds: [] }).expect(400);
    await agent.post('/api/trash/restore').send({ itemIds: ['not-an-id'] }).expect(400);
  });
});
