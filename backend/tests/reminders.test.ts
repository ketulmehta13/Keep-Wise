// "Remind me": set a time on an item, see it come due in the app, get one email per person.
const sent: Array<{ to: string; subject: string; text: string; html: string }> = [];
jest.mock('../src/services/email', () => {
  const actual = jest.requireActual('../src/services/email');
  return {
    ...actual,
    emailEnabled: () => true,
    sendEmail: jest.fn(async (m: { to: string; subject: string; text: string; html: string }) => {
      sent.push(m);
      return { sent: true };
    }),
  };
});

import type { Agent } from 'supertest';
import { createApp } from '../src/app';
import { ItemModel } from '../src/modules/items/item.model';
import { sendDueReminders } from '../src/modules/reminders/reminders.service';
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
  sent.length = 0;
});

async function note(agent: Agent, input: string) {
  const item = (await agent.post('/api/items').send({ input }).expect(201)).body.item;
  await waitForQueueIdle();
  return item as { id: string; title: string };
}

const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

describe('reminders', () => {
  it('sets, lists as due/upcoming, and clears a reminder', async () => {
    const { agent } = await signUp(app);
    const a = await note(agent, 'Read this later please');
    const b = await note(agent, 'Another thing for next week');

    const patched = (await agent.patch(`/api/items/${a.id}`).send({ remindAt: inMinutes(-5) }).expect(200)).body.item;
    expect(patched.remindAt).toBeTruthy();
    await agent.patch(`/api/items/${b.id}`).send({ remindAt: inMinutes(60) }).expect(200);

    const res = (await agent.get('/api/items/reminders').expect(200)).body;
    expect(res.due.map((i: { id: string }) => i.id)).toEqual([a.id]);
    expect(res.upcoming.map((i: { id: string }) => i.id)).toEqual([b.id]);

    const cleared = (await agent.patch(`/api/items/${a.id}`).send({ remindAt: null }).expect(200)).body.item;
    expect(cleared.remindAt).toBeNull();
    expect((await agent.get('/api/items/reminders').expect(200)).body.due).toEqual([]);
  });

  it("never shows another person's reminders", async () => {
    const { agent: alice } = await signUp(app, 'Alice');
    const { agent: bob } = await signUp(app, 'Bob');
    const a = await note(alice, 'Alice only');
    await alice.patch(`/api/items/${a.id}`).send({ remindAt: inMinutes(-1) }).expect(200);
    const res = (await bob.get('/api/items/reminders').expect(200)).body;
    expect(res.due).toEqual([]);
    expect(res.upcoming).toEqual([]);
  });

  it('rejects a bad date', async () => {
    const { agent } = await signUp(app);
    const a = await note(agent, 'x');
    await agent.patch(`/api/items/${a.id}`).send({ remindAt: 'not a date' }).expect(400);
  });

  it('emails due reminders once, grouped per person, and again after a new time', async () => {
    const { agent } = await signUp(app, 'Remi Example');
    const a = await note(agent, 'First <b>thing</b>');
    const b = await note(agent, 'Second thing');
    const c = await note(agent, 'Future thing');
    await agent.patch(`/api/items/${a.id}`).send({ remindAt: inMinutes(-10) }).expect(200);
    await agent.patch(`/api/items/${b.id}`).send({ remindAt: inMinutes(-1) }).expect(200);
    await agent.patch(`/api/items/${c.id}`).send({ remindAt: inMinutes(60) }).expect(200);

    expect(await sendDueReminders()).toBe(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toMatch(/@example\.com$/);
    expect(sent[0]!.text).toContain('Hi Remi');
    expect(sent[0]!.text).toContain(`/app/items/${a.id}`);
    expect(sent[0]!.text).toContain(`/app/items/${b.id}`);
    expect(sent[0]!.html).not.toContain('<b>thing</b>');

    // Already sent: nothing more.
    expect(await sendDueReminders()).toBe(0);

    // A new time is a new reminder.
    await agent.patch(`/api/items/${a.id}`).send({ remindAt: inMinutes(-1) }).expect(200);
    expect((await ItemModel.findById(a.id).lean())!.reminderSentAt).toBeUndefined();
    expect(await sendDueReminders()).toBe(1);
    expect(sent[1]!.subject).toContain('First');
  });
});
