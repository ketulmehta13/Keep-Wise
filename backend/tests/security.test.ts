// Phase 8 — privacy & security. Claude/embeddings are fakes so AI consent can be tested.
const mockState: { llm: unknown; embedder: unknown } = { llm: null, embedder: null };
jest.mock('../src/services/ai', () => {
  const actual = jest.requireActual('../src/services/ai');
  return { ...actual, getLlm: () => mockState.llm, getEmbedder: () => mockState.embedder };
});

import fs from 'node:fs';
import path from 'node:path';
import { createApp } from '../src/app';
import { ItemModel } from '../src/modules/items/item.model';
import { CollectionModel } from '../src/modules/collections/collection.model';
import { HighlightModel } from '../src/modules/highlights/highlight.model';
import { SessionModel } from '../src/modules/auth/session.model';
import { UserModel } from '../src/modules/users/user.model';
import { AuditModel } from '../src/modules/admin/audit.model';
import { RuleModel } from '../src/modules/rules/rule.model';
import { decryptString, encryptString } from '../src/utils/crypto';
import { securityWarnings } from '../src/config/securityCheck';
import { startWorkers, stopWorkers, waitForQueueIdle } from '../src/jobs';
import { browser, clearDb, signUp, startDb, stopDb } from './helpers';

const app = createApp();
type Agent = Awaited<ReturnType<typeof signUp>>['agent'];

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const analyze = jest.fn();
const embed = jest.fn(async (texts: string[]) => texts.map(() => [1, 0, 0]));
const fakeLlm = { id: 'fake', analyzeItem: analyze, answerQuestion: jest.fn() };
const fakeEmbedder = { id: 'fake:e', minScore: 0.5, embed };

beforeAll(async () => {
  await startDb();
  await startWorkers();
});
afterAll(async () => {
  await stopWorkers();
  await stopDb();
});
beforeEach(() => {
  mockState.llm = null;
  mockState.embedder = null;
  analyze.mockResolvedValue({ summary: 'A summary.', category: 'Programming', tags: ['ai-tag'] });
});
afterEach(async () => {
  await waitForQueueIdle();
  await clearDb();
  analyze.mockReset();
  embed.mockClear();
});

async function note(agent: Agent, input: string, extra: Record<string, unknown> = {}) {
  const item = (await agent.post('/api/items').send({ input, ...extra }).expect(201)).body.item;
  await waitForQueueIdle();
  return item as { id: string; [k: string]: unknown };
}

describe('ownership checks (IDOR)', () => {
  it('never lets another account read or change your items, collections, highlights or rules', async () => {
    const alice = await signUp(app, 'Alice');
    const mallory = await signUp(app, 'Mallory');
    const col = (await alice.agent.post('/api/collections').send({ name: 'Secret plans' }).expect(201)).body.collection;
    const item = await note(alice.agent, 'Diary\nvery personal', { collectionId: col.id });
    const h = (await alice.agent.post(`/api/items/${item.id}/highlights`).send({ selector: { exact: 'very personal' } }).expect(201)).body.highlight;
    const rule = (
      await alice.agent
        .post('/api/rules')
        .send({ name: 'R', conditions: [{ field: 'title', operator: 'contains', value: 'x' }], actions: [{ type: 'favourite' }] })
        .expect(201)
    ).body.rule;

    const m = mallory.agent;
    const attempts: Array<[string, () => PromiseLike<{ status: number }>]> = [
      ['GET item', () => m.get(`/api/items/${item.id}`)],
      ['PATCH item', () => m.patch(`/api/items/${item.id}`).send({ title: 'pwned' })],
      ['DELETE item', () => m.delete(`/api/items/${item.id}`)],
      ['reprocess', () => m.post(`/api/items/${item.id}/reprocess`)],
      ['reader', () => m.get(`/api/items/${item.id}/reader`)],
      ['progress', () => m.post(`/api/items/${item.id}/progress`).send({ progress: 1, seconds: 5 })],
      ['list highlights', () => m.get(`/api/items/${item.id}/highlights`)],
      ['add highlight', () => m.post(`/api/items/${item.id}/highlights`).send({ selector: { exact: 'x' } })],
      ['edit highlight', () => m.patch(`/api/highlights/${h.id}`).send({ note: 'x' })],
      ['delete highlight', () => m.delete(`/api/highlights/${h.id}`)],
      ['review highlight', () => m.post(`/api/review/${h.id}`).send({ action: 'retire' })],
      ['GET collection', () => m.get(`/api/collections/${col.id}`)],
      ['PATCH collection', () => m.patch(`/api/collections/${col.id}`).send({ name: 'x' })],
      ['DELETE collection', () => m.delete(`/api/collections/${col.id}`)],
      ['sharing', () => m.get(`/api/collections/${col.id}/sharing`)],
      ['list collection items', () => m.get(`/api/items?collectionId=${col.id}`)],
      ['search in collection', () => m.get(`/api/search?q=diary&collectionId=${col.id}`)],
      ['related', () => m.get(`/api/discover/related/${item.id}`)],
      ['resurface', () => m.post(`/api/discover/resurface/${item.id}`).send({ action: 'read' })],
      ['suggestion', () => m.post(`/api/discover/suggestion/${item.id}`).send({ accept: true })],
      ['PUT rule', () => m.put(`/api/rules/${rule.id}`).send({ name: 'x', conditions: [{ field: 'title', operator: 'contains', value: 'x' }], actions: [{ type: 'archive' }] })],
      ['DELETE rule', () => m.delete(`/api/rules/${rule.id}`)],
    ];
    const allowed: string[] = [];
    for (const [name, attempt] of attempts) {
      const { status } = await attempt();
      if (status !== 403 && status !== 404) allowed.push(`${name} → ${status}`);
    }
    expect(allowed).toEqual([]);

    // Bulk actions silently skip items you can't edit.
    const bulk = (await m.post('/api/items/bulk').send({ action: 'delete', ids: [item.id] }).expect(200)).body;
    expect(bulk.matched).toBe(0);
    // Your own lists, search and export never include someone else's items.
    expect((await m.get('/api/items').expect(200)).body.items).toEqual([]);
    expect((await m.get('/api/search?q=diary').expect(200)).body.items).toEqual([]);
    expect(JSON.parse((await m.get('/api/export?format=json').expect(200)).text).items).toEqual([]);
    await HighlightModel.updateOne({ _id: h.id }, { $set: { 'review.dueAt': new Date(Date.now() - 1000) } });
    expect((await m.get('/api/review/today').expect(200)).body).toMatchObject({ highlights: [], hasHighlights: false });

    // Nothing changed.
    const after = await ItemModel.findById(item.id).lean();
    expect(after).toMatchObject({ title: 'Diary', isRead: false });
    expect(await HighlightModel.countDocuments()).toBe(1);
    expect(await RuleModel.countDocuments()).toBe(1);
    expect(await CollectionModel.countDocuments({ name: 'Secret plans' })).toBe(1);
  });
});

describe('private notes (AES-256-GCM)', () => {
  it('encrypts with authentication and binds ciphertext to its record', () => {
    const c = encryptString('hello', 'item-1');
    expect(c).toMatch(/^v1\./);
    expect(c).not.toContain('hello');
    expect(decryptString(c, 'item-1')).toBe('hello');
    expect(() => decryptString(c, 'item-2')).toThrow(); // copied onto another record
    const [v, iv, tag, ct] = c.split('.');
    const flipped = `${v}.${iv}.${tag}.${ct!.slice(0, -2)}${ct!.endsWith('AA') ? 'AB' : 'AA'}`;
    expect(() => decryptString(flipped, 'item-1')).toThrow(); // tampered
  });

  it('stores only ciphertext, keeps it out of AI, search and collections, and decrypts for the owner', async () => {
    mockState.llm = fakeLlm;
    mockState.embedder = fakeEmbedder;
    const { agent } = await signUp(app);
    const item = await note(agent, 'Therapy notes\nmy secret thoughts', { isPrivate: true, note: 'personal remark' });
    expect(item).toMatchObject({ isPrivate: true, aiStatus: 'skipped', content: 'Therapy notes\nmy secret thoughts', note: 'personal remark', excerpt: null });

    const raw = await ItemModel.findById(item.id).select('+secret +embedding').lean();
    expect(raw).toMatchObject({ content: '', note: '' });
    expect(raw!.secret).toMatch(/^v1\./);
    expect(JSON.stringify(raw)).not.toContain('secret thoughts');
    expect(raw!.embedding ?? []).toEqual([]);
    expect(analyze).not.toHaveBeenCalled();

    // Body text isn't searchable; the list shows no excerpt.
    expect((await agent.get('/api/search?q=thoughts').expect(200)).body.items).toEqual([]);
    const listed = (await agent.get('/api/items').expect(200)).body.items[0];
    expect(listed).toMatchObject({ isPrivate: true, excerpt: null });
    expect(listed.content).toBeUndefined();

    // No collections, no highlights.
    const col = (await agent.post('/api/collections').send({ name: 'Shared' }).expect(201)).body.collection;
    await agent.patch(`/api/items/${item.id}`).send({ collectionId: col.id }).expect(400);
    await agent.post('/api/items/bulk').send({ action: 'move', ids: [item.id], collectionId: col.id }).expect(200);
    expect((await ItemModel.findById(item.id).lean())?.collectionId).toBeNull();
    await agent.post(`/api/items/${item.id}/highlights`).send({ selector: { exact: 'secret' } }).expect(400);
    await agent.post('/api/items').send({ input: 'x\ny', isPrivate: true, collectionId: col.id }).expect(400);
    await agent.post('/api/items').send({ input: 'https://example.com', isPrivate: true }).expect(400);

    // Edits stay encrypted; the reader decrypts.
    await agent.patch(`/api/items/${item.id}`).send({ content: 'Therapy notes\nupdated secret' }).expect(200);
    expect((await ItemModel.findById(item.id).lean())?.content).toBe('');
    expect((await agent.get(`/api/items/${item.id}/reader`).expect(200)).body.content).toContain('updated secret');

    // Export decrypts for the owner.
    const exported = JSON.parse((await agent.get('/api/export?format=json').expect(200)).text);
    expect(exported.items[0].content).toContain('updated secret');

    // Making it normal again restores plaintext and runs AI.
    const plain = (await agent.patch(`/api/items/${item.id}`).send({ isPrivate: false }).expect(200)).body.item;
    expect(plain).toMatchObject({ isPrivate: false, content: 'Therapy notes\nupdated secret' });
    await waitForQueueIdle();
    const restored = await ItemModel.findById(item.id).select('+secret').lean();
    expect(restored).toMatchObject({ content: 'Therapy notes\nupdated secret', aiStatus: 'done' });
    expect(restored!.secret).toBeUndefined();
  });

  it('making a note private removes AI-derived data and requires leaving collections', async () => {
    mockState.llm = fakeLlm;
    mockState.embedder = fakeEmbedder;
    const { agent } = await signUp(app);
    const col = (await agent.post('/api/collections').send({ name: 'C' }).expect(201)).body.collection;
    const item = await note(agent, 'Plans for the week\nmeetings and errands to run', { collectionId: col.id });
    expect((await ItemModel.findById(item.id).lean())?.summary).toBe('A summary.');

    await agent.patch(`/api/items/${item.id}`).send({ isPrivate: true }).expect(400);
    const priv = (await agent.patch(`/api/items/${item.id}`).send({ isPrivate: true, collectionId: null }).expect(200)).body.item;
    expect(priv).toMatchObject({ isPrivate: true, summary: null, collectionId: null });
    const raw = await ItemModel.findById(item.id).select('+embedding').lean();
    expect(raw?.embedding ?? []).toEqual([]);
    expect(raw?.content).toBe('');
  });

  it('only the owner can open a private note', async () => {
    const alice = await signUp(app, 'Alice');
    const bob = await signUp(app, 'Bob');
    const item = await note(alice.agent, 'Private\nbody', { isPrivate: true });
    await bob.agent.get(`/api/items/${item.id}`).expect(404);
  });
});

describe('AI opt-out', () => {
  it('stops sending anything to AI, blocks Ask, and can wipe existing AI data', async () => {
    mockState.llm = fakeLlm;
    mockState.embedder = fakeEmbedder;
    const { agent } = await signUp(app);
    const before = await note(agent, 'A long enough note about databases\nindexes and queries');
    expect((await ItemModel.findById(before.id).lean())?.summary).toBe('A summary.');
    const callsBefore = analyze.mock.calls.length;
    const embedsBefore = embed.mock.calls.length;

    const me = (await agent.patch('/api/users/me').send({ preferences: { aiEnabled: false } }).expect(200)).body.user;
    expect(me.preferences.aiEnabled).toBe(false);

    const after = await note(agent, 'Another long note about cooking\nrecipes and ingredients');
    expect((await agent.get(`/api/items/${after.id}`).expect(200)).body.item.aiStatus).toBe('skipped');
    await agent.get('/api/search?q=cooking').expect(200);
    expect(analyze.mock.calls.length).toBe(callsBefore);
    expect(embed.mock.calls.length).toBe(embedsBefore); // not even the search query
    await agent.post('/api/chat').send({ question: 'what about databases?' }).expect(403);
    await agent.post(`/api/items/${before.id}/reprocess`).expect(400);

    const wiped = (await agent.post('/api/users/me/ai-data/delete').expect(200)).body;
    expect(wiped.items).toBeGreaterThanOrEqual(1);
    const raw = await ItemModel.findById(before.id).select('+embedding').lean();
    expect(raw).toMatchObject({ aiStatus: 'skipped' });
    expect(raw?.summary).toBeUndefined();
    expect(raw?.embedding ?? []).toEqual([]);
  });
});

describe('admin access', () => {
  async function makeAdmin() {
    const admin = await signUp(app, 'Ada Admin');
    await UserModel.updateOne({ _id: admin.userId }, { $set: { role: 'admin' } });
    return admin;
  }

  it('gives admins aggregate stats only, and audits every request (including refused ones)', async () => {
    const alice = await signUp(app, 'Alice');
    await note(alice.agent, 'Alice note\nprivate-ish text');
    const admin = await makeAdmin();

    await alice.agent.get('/api/admin/stats').expect(403);
    const stats = (await admin.agent.get('/api/admin/stats').expect(200)).body;
    expect(stats.users.total).toBe(2);
    expect(stats.items.total).toBe(1);
    expect(JSON.stringify(stats)).not.toMatch(/@example\.com|Alice|private-ish/);

    // The admin role grants no access to anyone's content.
    const item = await ItemModel.findOne({ userId: alice.userId }).lean();
    await admin.agent.get(`/api/items/${item!._id}`).expect(404);

    // Audit entries are written after the response finishes.
    await new Promise((r) => setTimeout(r, 50));
    const entries = await AuditModel.find().sort({ createdAt: 1, _id: 1 }).lean();
    expect(entries.map((e) => [e.action, e.status])).toEqual([
      ['admin:GET /api/admin/stats', 403],
      ['admin.stats.view', 200],
    ]);
    expect(String(entries[0]!.actorId)).toBe(alice.userId);
  });

  it('records account actions and shows them to the affected user', async () => {
    const alice = await signUp(app, 'Alice');
    const admin = await makeAdmin();
    await admin.agent.patch(`/api/admin/users/${alice.userId}/status`).send({ disabled: true, reason: 'Spam reports' }).expect(200);
    await alice.agent.get('/api/items').expect(403); // locked out immediately
    expect(await SessionModel.countDocuments({ userId: alice.userId, revokedAt: null })).toBe(0);

    await admin.agent.patch(`/api/admin/users/${alice.userId}/status`).send({ disabled: false, reason: 'Appeal accepted' }).expect(200);
    await new Promise((r) => setTimeout(r, 50));
    const relogin = browser(app);
    const email = (await UserModel.findById(alice.userId).lean())!.email;
    await relogin.post('/api/auth/login').send({ email, password: 'password123' }).expect(200);
    const log = (await relogin.get('/api/users/me/access-log').expect(200)).body.entries;
    expect(log.map((e: { action: string; by: string; reason: string }) => [e.action, e.by, e.reason])).toEqual([
      ['admin.user.enable', 'Administrator', 'Appeal accepted'],
      ['admin.user.disable', 'Administrator', 'Spam reports'],
    ]);
  });
});

describe('account deletion', () => {
  it('requires the password and removes items, files, embeddings, collections and sessions', async () => {
    const alice = await signUp(app, 'Alice');
    const bob = await signUp(app, 'Bob');
    // Alice: a note, an uploaded file and a collection Bob also uses.
    await note(alice.agent, 'Alice note\nhello');
    const upload = (await alice.agent.post('/api/items/upload').attach('file', PNG, { filename: 'a.png', contentType: 'image/png' }).expect(201)).body.item;
    await waitForQueueIdle();
    const stored = await ItemModel.findById(upload.id).lean();
    const filePath = path.join(process.env.UPLOAD_DIR!, stored!.file!.key);
    expect(fs.existsSync(filePath)).toBe(true);
    const col = (await alice.agent.post('/api/collections').send({ name: 'Shared' }).expect(201)).body.collection;
    await CollectionModel.updateOne({ _id: col.id }, { $push: { members: { userId: bob.userId, role: 'editor' } } });
    const bobsItem = await note(bob.agent, 'Bob note\nin alice collection', { collectionId: col.id });
    // Bob's collection that Alice joined.
    const bobs = (await bob.agent.post('/api/collections').send({ name: 'Bob’s' }).expect(201)).body.collection;
    await CollectionModel.updateOne({ _id: bobs.id }, { $push: { members: { userId: alice.userId, role: 'viewer' } } });

    await alice.agent.delete('/api/users/me').send({ password: 'wrong-password' }).expect(400);
    const res = (await alice.agent.delete('/api/users/me').send({ password: 'password123' }).expect(200)).body;
    expect(res).toMatchObject({ deleted: true, items: 2, files: 1, collections: 1 });

    expect(fs.existsSync(filePath)).toBe(false);
    expect(await UserModel.exists({ _id: alice.userId })).toBeNull();
    expect(await ItemModel.countDocuments({ userId: alice.userId })).toBe(0);
    expect(await SessionModel.countDocuments({ userId: alice.userId })).toBe(0);
    expect(await CollectionModel.exists({ _id: col.id })).toBeNull();
    expect((await ItemModel.findById(bobsItem.id).lean())?.collectionId).toBeNull(); // Bob keeps his item
    expect((await CollectionModel.findById(bobs.id).lean())?.members.map((m) => String(m.userId))).toEqual([bob.userId]);
    await alice.agent.get('/api/auth/me').expect(401);
  });

  it('asks Google-only accounts to type DELETE', async () => {
    const { agent, userId } = await signUp(app);
    await UserModel.updateOne({ _id: userId }, { $unset: { passwordHash: 1 }, $set: { googleId: 'g-123' } });
    await agent.delete('/api/users/me').send({}).expect(400);
    await agent.delete('/api/users/me').send({ confirm: 'DELETE' }).expect(200);
    expect(await UserModel.exists({ _id: userId })).toBeNull();
  });
});

describe('deployment self-check', () => {
  const base = { isProd: true, COOKIE_SECURE: true, CLIENT_URL: 'https://app.example.com', SERVER_URL: 'https://api.example.com', corsOrigins: ['https://app.example.com'] as [string] };
  it('flags insecure production settings and reminds about the Atlas access list', () => {
    expect(securityWarnings({ ...base, MONGODB_URI: 'mongodb://db.example.com:27017/kw' })[0]).toMatch(/without TLS/);
    const atlas = securityWarnings({ ...base, MONGODB_URI: 'mongodb+srv://u:p@cluster0.abc.mongodb.net/kw' });
    expect(atlas).toEqual([expect.stringMatching(/Atlas IP access list/)]);
    expect(securityWarnings({ ...base, COOKIE_SECURE: false, CLIENT_URL: 'http://x', MONGODB_URI: 'mongodb://localhost/kw' })).toHaveLength(2);
  });
});
