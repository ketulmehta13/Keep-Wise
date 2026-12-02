import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connectSocket, type Socket } from 'socket.io-client';
import { createApp } from '../src/app';
import { ItemModel } from '../src/modules/items/item.model';
import { initRealtime, closeRealtime } from '../src/realtime';
import { browser, clearDb, getCookie, signUp, startDb, stopDb } from './helpers';

const app = createApp();

beforeAll(startDb);
afterAll(stopDb);
afterEach(clearDb);

type Agent = Awaited<ReturnType<typeof signUp>>['agent'];

async function signUpAs(email: string, name: string) {
  const agent = browser(app);
  const res = await agent.post('/api/auth/register').send({ name, email, password: 'password123' }).expect(201);
  return { agent, userId: res.body.user.id as string, cookie: getCookie(res, 'kw_at')!.split(';')[0]! };
}

async function collectionWithItem(agent: Agent) {
  const col = (await agent.post('/api/collections').send({ name: 'Team reading' }).expect(201)).body.collection;
  const item = (await agent.post('/api/items').send({ input: 'Shared note\nsomething worth reading together', collectionId: col.id, note: 'private thought' }).expect(201)).body.item;
  return { col, item };
}

const tokenFrom = (url: string) => url.split('/invite/')[1]!;

describe('email invites', () => {
  it('lets the invited person (only) join with the invited role', async () => {
    const owner = await signUpAs('owner@example.com', 'Olive Owner');
    const bob = await signUpAs('bob@example.com', 'Bob');
    const eve = await signUpAs('eve@example.com', 'Eve');
    const { col, item } = await collectionWithItem(owner.agent);

    const invite = (await owner.agent.post(`/api/collections/${col.id}/invites`).send({ email: 'BOB@example.com', role: 'editor' }).expect(201)).body;
    expect(invite.emailed).toBe(false); // no SMTP in tests → link returned instead
    const token = tokenFrom(invite.url);

    const preview = (await browser(app).get(`/api/invites/${token}`).expect(200)).body;
    expect(preview).toMatchObject({ role: 'editor', invitedBy: 'Olive Owner', email: 'b•••@example.com', collection: { name: 'Team reading', itemCount: 1 } });

    await eve.agent.post(`/api/invites/${token}/accept`).expect(403);
    const joined = (await bob.agent.post(`/api/invites/${token}/accept`).expect(200)).body.collection;
    expect(joined.role).toBe('editor');

    // Bob can now edit the shared item; the invite is used up.
    await bob.agent.patch(`/api/items/${item.id}`).send({ title: 'Edited by Bob' }).expect(200);
    await browser(app).get(`/api/invites/${token}`).expect(404);
  });

  it('only owners can invite, and existing members are rejected', async () => {
    const owner = await signUpAs('o@example.com', 'O');
    const viewer = await signUpAs('v@example.com', 'V');
    const { col } = await collectionWithItem(owner.agent);
    const link = (await owner.agent.put(`/api/collections/${col.id}/invite-link`).send({ enabled: true, role: 'viewer' }).expect(200)).body;
    await viewer.agent.post(`/api/invites/${tokenFrom(link.url)}/accept`).expect(200);

    await viewer.agent.post(`/api/collections/${col.id}/invites`).send({ email: 'x@example.com', role: 'viewer' }).expect(403);
    await owner.agent.post(`/api/collections/${col.id}/invites`).send({ email: 'v@example.com', role: 'editor' }).expect(409);
  });
});

describe('invite links, roles and members', () => {
  it('link joins as viewer; re-enabling rotates the link; owner manages roles; members can leave', async () => {
    const owner = await signUpAs('owner2@example.com', 'Owner');
    const amy = await signUpAs('amy@example.com', 'Amy');
    const sam = await signUpAs('sam@example.com', 'Sam');
    const { col, item } = await collectionWithItem(owner.agent);

    const first = (await owner.agent.put(`/api/collections/${col.id}/invite-link`).send({ enabled: true, role: 'viewer' }).expect(200)).body;
    await amy.agent.post(`/api/invites/${tokenFrom(first.url)}/accept`).expect(200);
    await amy.agent.patch(`/api/items/${item.id}`).send({ title: 'nope' }).expect(403); // viewer

    const second = (await owner.agent.put(`/api/collections/${col.id}/invite-link`).send({ enabled: true, role: 'viewer' }).expect(200)).body;
    expect(second.url).not.toBe(first.url);
    await sam.agent.post(`/api/invites/${tokenFrom(first.url)}/accept`).expect(404); // old link dead
    await owner.agent.put(`/api/collections/${col.id}/invite-link`).send({ enabled: false }).expect(200);
    await sam.agent.post(`/api/invites/${tokenFrom(second.url)}/accept`).expect(404);

    await owner.agent.patch(`/api/collections/${col.id}/members/${amy.userId}`).send({ role: 'editor' }).expect(204);
    await amy.agent.patch(`/api/items/${item.id}`).send({ title: 'now allowed' }).expect(200);

    const sharing = (await owner.agent.get(`/api/collections/${col.id}/sharing`).expect(200)).body;
    expect(sharing.members.map((m: { name: string; role: string }) => `${m.name}:${m.role}`)).toEqual(['Owner:owner', 'Amy:editor']);

    await amy.agent.delete(`/api/collections/${col.id}/members/${amy.userId}`).expect(204); // leave
    await amy.agent.get(`/api/items/${item.id}`).expect(404);
    await owner.agent.delete(`/api/collections/${col.id}/members/${owner.userId}`).expect(400); // owner can't leave
  });
});

describe('public collections', () => {
  it('exposes a read-only page with safe fields only, and accepts reports', async () => {
    const owner = await signUpAs('pub@example.com', 'Pat Public');
    const reader = await signUpAs('reader@example.com', 'Reader');
    const { col } = await collectionWithItem(owner.agent);

    const pub = (await owner.agent.put(`/api/collections/${col.id}/public`).send({ isPublic: true }).expect(200)).body;
    const slug = pub.publicUrl.split('/c/')[1];
    expect(slug).toMatch(/^team-reading-[a-f0-9]{6}$/);

    const page = (await browser(app).get(`/api/public/collections/${slug}`).expect(200)).body;
    expect(page.collection).toMatchObject({ name: 'Team reading', ownerName: 'Pat Public' });
    expect(page.items).toHaveLength(1);
    expect(JSON.stringify(page)).not.toContain('private thought'); // personal notes never leak
    expect(page.items[0]).not.toHaveProperty('content');

    await browser(app).post(`/api/public/collections/${slug}/report`).send({ reason: 'spam' }).expect(401);
    await reader.agent.post(`/api/public/collections/${slug}/report`).send({ reason: 'spam', details: 'ads' }).expect(201);
    await owner.agent.post(`/api/public/collections/${slug}/report`).send({ reason: 'spam' }).expect(400);

    await owner.agent.put(`/api/collections/${col.id}/public`).send({ isPublic: false }).expect(200);
    await browser(app).get(`/api/public/collections/${slug}`).expect(404);
  });
});

describe('reader, progress and highlights', () => {
  it('stores progress, marks read at the end, and manages personal highlights', async () => {
    const { agent } = await signUp(app);
    const item = (await agent.post('/api/items').send({ input: 'Long read\nThe quick brown fox jumps over the lazy dog.' })).body.item;

    const reader = (await agent.get(`/api/items/${item.id}/reader`).expect(200)).body;
    expect(reader.content).toContain('quick brown fox');

    await agent.post(`/api/items/${item.id}/progress`).send({ progress: 0.4, seconds: 30 }).expect(200);
    let saved = await ItemModel.findById(item.id).lean();
    expect(saved).toMatchObject({ readingProgress: 0.4, timeSpentSec: 30, isRead: false });
    const done = (await agent.post(`/api/items/${item.id}/progress`).send({ progress: 1, seconds: 20 }).expect(200)).body;
    expect(done.isRead).toBe(true);
    saved = await ItemModel.findById(item.id).lean();
    expect(saved).toMatchObject({ timeSpentSec: 50, isRead: true });
    await agent.post(`/api/items/${item.id}/progress`).send({ progress: 2 }).expect(400);

    const h = (await agent.post(`/api/items/${item.id}/highlights`).send({ color: 'green', selector: { exact: 'brown fox', prefix: 'quick ', suffix: ' jumps' } }).expect(201)).body.highlight;
    expect(h).toMatchObject({ text: 'brown fox', color: 'green' });
    expect((await agent.get(`/api/items/${item.id}`)).body.item.highlightCount).toBe(1);

    await agent.patch(`/api/highlights/${h.id}`).send({ note: 'classic pangram' }).expect(200);
    const list = (await agent.get(`/api/items/${item.id}/highlights`).expect(200)).body.highlights;
    expect(list[0]).toMatchObject({ note: 'classic pangram' });

    const other = await signUp(app, 'Other');
    await other.agent.patch(`/api/highlights/${h.id}`).send({ note: 'hijack' }).expect(404);
    await other.agent.get(`/api/items/${item.id}/highlights`).expect(404);

    await agent.delete(`/api/highlights/${h.id}`).expect(204);
    expect((await agent.get(`/api/items/${item.id}`)).body.item.highlightCount).toBe(0);
  });
});

describe('live updates (Socket.io)', () => {
  let server: http.Server;
  let url: string;
  const sockets: Socket[] = [];

  beforeAll(async () => {
    server = http.createServer(app);
    initRealtime(server);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    sockets.forEach((s) => s.disconnect());
    await closeRealtime();
    await new Promise((resolve) => server.close(resolve));
  });

  const connect = (cookie?: string) =>
    new Promise<Socket>((resolve, reject) => {
      const s = connectSocket(url, { transports: ['websocket'], extraHeaders: cookie ? { cookie } : {}, reconnection: false });
      sockets.push(s);
      s.on('connect', () => resolve(s));
      s.on('connect_error', reject);
    });

  it('rejects unauthenticated sockets', async () => {
    await expect(connect()).rejects.toThrow('unauthorized');
  });

  it('notifies the owner and collaborators when items change', async () => {
    const owner = await signUpAs('live-owner@example.com', 'Owner');
    const mate = await signUpAs('live-mate@example.com', 'Mate');
    const col = (await owner.agent.post('/api/collections').send({ name: 'Live' })).body.collection;
    const link = (await owner.agent.put(`/api/collections/${col.id}/invite-link`).send({ enabled: true, role: 'viewer' })).body;
    await mate.agent.post(`/api/invites/${tokenFrom(link.url)}/accept`).expect(200);

    const ownerSocket = await connect(owner.cookie);
    const mateSocket = await connect(mate.cookie);
    const ownerEvent = new Promise((resolve) => ownerSocket.once('item:changed', resolve));
    const mateEvent = new Promise((resolve) => mateSocket.once('item:changed', resolve));

    const item = (await owner.agent.post('/api/items').send({ input: 'hello team', collectionId: col.id }).expect(201)).body.item;
    await expect(ownerEvent).resolves.toEqual({ id: item.id, action: 'created' });
    await expect(mateEvent).resolves.toEqual({ id: item.id, action: 'created' });
  });
});
