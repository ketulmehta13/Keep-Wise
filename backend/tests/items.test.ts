import { createApp } from '../src/app';
import { clearDb, signUp, startDb, stopDb } from './helpers';

const app = createApp();

// 1×1 transparent PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

beforeAll(startDb);
afterAll(stopDb);
afterEach(clearDb);

describe('POST /api/items (quick-add type detection)', () => {
  it('saves free text as a ready note titled from its first line', async () => {
    const { agent } = await signUp(app);
    const res = await agent.post('/api/items').send({ input: '# Grocery list\neggs\nmilk' }).expect(201);
    expect(res.body.item).toMatchObject({ type: 'note', status: 'ready', title: 'Grocery list' });
    expect(res.body.item.content).toContain('eggs');
  });

  it('detects bare-domain links and keeps them pending for processing', async () => {
    const { agent } = await signUp(app);
    const res = await agent.post('/api/items').send({ input: 'example.com/article?utm_source=x&id=2' }).expect(201);
    expect(res.body.item).toMatchObject({
      type: 'link',
      status: 'pending',
      url: 'https://example.com/article?utm_source=x&id=2',
      title: 'example.com',
    });
  });

  it('detects YouTube links and sets a thumbnail', async () => {
    const { agent } = await signUp(app);
    const res = await agent.post('/api/items').send({ input: 'https://youtu.be/dQw4w9WgXcQ?si=abc' }).expect(201);
    expect(res.body.item.type).toBe('youtube');
    expect(res.body.item.meta.youtubeId).toBe('dQw4w9WgXcQ');
    expect(res.body.item.meta.coverImage).toContain('dQw4w9WgXcQ');
  });

  it('normalises tags', async () => {
    const { agent } = await signUp(app);
    const res = await agent
      .post('/api/items')
      .send({ input: 'a note', tags: ['#React Hooks', 'react-hooks', ' Dev '] })
      .expect(201);
    expect(res.body.item.tags).toEqual(['react-hooks', 'dev']);
  });
});

describe('GET /api/items', () => {
  it('paginates with a stable cursor and no duplicates', async () => {
    const { agent } = await signUp(app);
    for (let i = 0; i < 5; i++) await agent.post('/api/items').send({ input: `note ${i}` }).expect(201);

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const res: { body: { items: { id: string }[]; nextCursor: string | null } } = await agent
        .get('/api/items')
        .query({ limit: 2, ...(cursor ? { cursor } : {}) })
        .expect(200);
      seen.push(...res.body.items.map((i: { id: string }) => i.id));
      cursor = res.body.nextCursor;
      pages++;
    } while (cursor);

    expect(pages).toBe(3);
    expect(new Set(seen).size).toBe(5);
    expect(seen).toHaveLength(5);
  });

  it('filters by type, tag, favourite and excludes archived by default', async () => {
    const { agent } = await signUp(app);
    const note = (await agent.post('/api/items').send({ input: 'tagged note', tags: ['dev'] })).body.item;
    const link = (await agent.post('/api/items').send({ input: 'https://example.com' })).body.item;
    const archived = (await agent.post('/api/items').send({ input: 'old note' })).body.item;
    await agent.patch(`/api/items/${link.id}`).send({ isFavourite: true }).expect(200);
    await agent.patch(`/api/items/${archived.id}`).send({ isArchived: true }).expect(200);

    const ids = async (query: Record<string, string>) =>
      (await agent.get('/api/items').query(query).expect(200)).body.items.map((i: { id: string }) => i.id);

    expect(await ids({})).toEqual(expect.arrayContaining([note.id, link.id]));
    expect(await ids({})).not.toContain(archived.id);
    expect(await ids({ type: 'link' })).toEqual([link.id]);
    expect(await ids({ tag: 'dev' })).toEqual([note.id]);
    expect(await ids({ favourite: 'true' })).toEqual([link.id]);
    expect(await ids({ archived: 'true' })).toEqual([archived.id]);
  });

  it('supports keyword search', async () => {
    const { agent } = await signUp(app);
    await agent.post('/api/items').send({ input: 'React performance tips: memoise expensive renders' });
    await agent.post('/api/items').send({ input: 'Banana bread recipe' });
    const res = await agent.get('/api/items').query({ q: 'performance' }).expect(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].title).toContain('React performance');
  });

  it('returns counts for the sidebar', async () => {
    const { agent } = await signUp(app);
    const a = (await agent.post('/api/items').send({ input: 'one' })).body.item;
    await agent.post('/api/items').send({ input: 'two' });
    await agent.patch(`/api/items/${a.id}`).send({ isFavourite: true, isRead: true });
    const res = await agent.get('/api/items/counts').expect(200);
    expect(res.body.counts).toEqual({ all: 2, favourites: 1, archived: 0, unread: 1 });
  });
});

describe('PATCH / DELETE /api/items/:id', () => {
  it('updates fields and read state', async () => {
    const { agent } = await signUp(app);
    const item = (await agent.post('/api/items').send({ input: 'https://example.com/x' })).body.item;
    const res = await agent
      .patch(`/api/items/${item.id}`)
      .send({ title: 'Better title', note: 'why I saved this', tags: ['Reading'], isRead: true })
      .expect(200);
    expect(res.body.item).toMatchObject({ title: 'Better title', note: 'why I saved this', tags: ['reading'], isRead: true });
  });

  it('only lets notes have their content edited', async () => {
    const { agent } = await signUp(app);
    const link = (await agent.post('/api/items').send({ input: 'https://example.com' })).body.item;
    await agent.patch(`/api/items/${link.id}`).send({ content: 'hack' }).expect(400);
  });

  it('isolates users from each other', async () => {
    const alice = await signUp(app, 'Alice');
    const bob = await signUp(app, 'Bob');
    const item = (await alice.agent.post('/api/items').send({ input: 'private' })).body.item;

    await bob.agent.get(`/api/items/${item.id}`).expect(404);
    await bob.agent.patch(`/api/items/${item.id}`).send({ title: 'x' }).expect(404);
    await bob.agent.delete(`/api/items/${item.id}`).expect(404);
    expect((await bob.agent.get('/api/items').expect(200)).body.items).toHaveLength(0);
  });

  it('deletes an item', async () => {
    const { agent } = await signUp(app);
    const item = (await agent.post('/api/items').send({ input: 'temp' })).body.item;
    await agent.delete(`/api/items/${item.id}`).expect(204);
    await agent.get(`/api/items/${item.id}`).expect(404);
  });
});

describe('POST /api/items/bulk', () => {
  it('applies actions only to items the user can edit', async () => {
    const alice = await signUp(app, 'Alice');
    const bob = await signUp(app, 'Bob');
    const a1 = (await alice.agent.post('/api/items').send({ input: 'a1' })).body.item;
    const a2 = (await alice.agent.post('/api/items').send({ input: 'a2' })).body.item;
    const b1 = (await bob.agent.post('/api/items').send({ input: 'b1' })).body.item;

    const tagged = await alice.agent
      .post('/api/items/bulk')
      .send({ action: 'addTags', ids: [a1.id, a2.id, b1.id], tags: ['batch'] })
      .expect(200);
    expect(tagged.body.matched).toBe(2);

    await alice.agent.post('/api/items/bulk').send({ action: 'archive', ids: [a1.id] }).expect(200);
    const del = await alice.agent.post('/api/items/bulk').send({ action: 'delete', ids: [a2.id, b1.id] }).expect(200);
    expect(del.body.modified).toBe(1);

    const bobItem = (await bob.agent.get(`/api/items/${b1.id}`).expect(200)).body.item;
    expect(bobItem.tags).toEqual([]);
  });

  it('rejects unknown actions', async () => {
    const { agent } = await signUp(app);
    await agent.post('/api/items/bulk').send({ action: 'explode', ids: ['0123456789abcdef01234567'] }).expect(400);
  });
});

describe('POST /api/items/upload', () => {
  it('stores an image, serves it, and removes it once deleted forever', async () => {
    const { agent } = await signUp(app);
    const res = await agent
      .post('/api/items/upload')
      .field('title', 'Screenshot')
      .field('tags', 'ui,inspiration')
      .attach('file', PNG, { filename: 'shot.png', contentType: 'image/png' })
      .expect(201);

    const item = res.body.item;
    expect(item).toMatchObject({ type: 'image', title: 'Screenshot', status: 'pending', tags: ['ui', 'inspiration'] });
    expect(item.file.url).toMatch(/^\/api\/uploads\/[a-f\d]{24}\/[a-f\d-]{36}\.png$/);

    const file = await agent.get(item.file.url).expect(200);
    expect(file.headers['content-type']).toBe('image/png');

    // Deleting moves it to the Trash (file kept so it can be restored); deleting forever removes the file.
    await agent.delete(`/api/items/${item.id}`).expect(204);
    await agent.get(item.file.url).expect(200);
    await agent.post('/api/trash/purge').send({ itemIds: [item.id] }).expect(200);
    await agent.get(item.file.url).expect(404);
  });

  it('rejects files whose bytes are not an allowed type, whatever their name', async () => {
    const { agent } = await signUp(app);
    const res = await agent
      .post('/api/items/upload')
      .attach('file', Buffer.from('<script>alert(1)</script> not really a png'), {
        filename: 'evil.png',
        contentType: 'image/png',
      })
      .expect(415);
    expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('requires a file', async () => {
    const { agent } = await signUp(app);
    await agent.post('/api/items/upload').field('title', 'nothing').expect(400);
  });
});
