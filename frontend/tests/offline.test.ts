// Offline reading logic: queue merging, replay, and what to keep on the device.
// Runs on Node's built-in test runner with no dependencies: `npm test` (Node 22.18+/24+ strips the types).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyToHighlights,
  enqueue,
  flushQueue,
  planSync,
  replaceCreated,
  secondsChunks,
  type HighlightBody,
  type OutboxClient,
  type OutboxEntry,
} from '../src/lib/offline/logic.ts';

const body: HighlightBody = { color: 'yellow', selector: { exact: 'quote', prefix: '', suffix: '', start: 0, end: 5 } };
const hl = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, itemId: 'i1', text: 'quote', note: '', color: 'yellow', selector: { ...body.selector }, createdAt: '2026-01-01', ...extra }) as never;

const build = (...entries: OutboxEntry[]) => entries.reduce<OutboxEntry[]>((q, e) => enqueue(q, e), []);

test('merges reading progress per article: latest position, total time', () => {
  const q = build(
    { kind: 'progress', itemId: 'a', progress: 0.2, seconds: 100 },
    { kind: 'progress', itemId: 'b', progress: 0.5, seconds: 5 },
    { kind: 'progress', itemId: 'a', progress: 0.6, seconds: 250 },
  );
  assert.deepEqual(q, [
    { kind: 'progress', itemId: 'a', progress: 0.6, seconds: 350 },
    { kind: 'progress', itemId: 'b', progress: 0.5, seconds: 5 },
  ]);
});

test('"mark as read" is queued once', () => {
  assert.equal(build({ kind: 'read', itemId: 'a' }, { kind: 'read', itemId: 'a' }).length, 1);
});

test('edits to a highlight made offline fold into its create', () => {
  const q = build(
    { kind: 'highlight:create', itemId: 'i1', tempId: 'local-1', body },
    { kind: 'highlight:update', itemId: 'i1', highlightId: 'local-1', patch: { note: 'mine', color: undefined } },
    { kind: 'highlight:update', itemId: 'i1', highlightId: 'local-1', patch: { color: 'green' } },
  );
  assert.equal(q.length, 1);
  assert.deepEqual(q[0], { kind: 'highlight:create', itemId: 'i1', tempId: 'local-1', body: { ...body, note: 'mine', color: 'green' } });
});

test('a highlight created and deleted offline never reaches the server', () => {
  const q = build(
    { kind: 'highlight:create', itemId: 'i1', tempId: 'local-1', body },
    { kind: 'highlight:update', itemId: 'i1', highlightId: 'local-1', patch: { note: 'x' } },
    { kind: 'highlight:delete', itemId: 'i1', highlightId: 'local-1' },
  );
  assert.deepEqual(q, []);
});

test('deleting a server highlight drops its pending edits and keeps the delete', () => {
  const q = build(
    { kind: 'highlight:update', itemId: 'i1', highlightId: 'h1', patch: { note: 'a' } },
    { kind: 'highlight:update', itemId: 'i1', highlightId: 'h1', patch: { color: 'blue' } },
    { kind: 'highlight:delete', itemId: 'i1', highlightId: 'h1' },
  );
  assert.deepEqual(q, [{ kind: 'highlight:delete', itemId: 'i1', highlightId: 'h1' }]);
});

test('splits long reading time into reports the API accepts', () => {
  assert.deepEqual(secondsChunks(0), [0]);
  assert.deepEqual(secondsChunks(45), [45]);
  assert.deepEqual(secondsChunks(1500), [600, 600, 300]);
});

function fakeClient(fail: (call: string) => unknown = () => null) {
  const calls: string[] = [];
  let n = 0;
  const go = async <T>(call: string, value?: T) => {
    calls.push(call);
    const err = fail(call);
    if (err) throw err;
    return value as T;
  };
  const client: OutboxClient = {
    saveProgress: (id, p, s) => go(`progress ${id} ${p} ${s}`),
    markRead: (id) => go(`read ${id}`),
    createHighlight: (itemId) => go(`create ${itemId}`, hl(`srv-${++n}`)),
    updateHighlight: (id, patch) => go(`update ${id} ${JSON.stringify(patch)}`),
    deleteHighlight: (id) => go(`delete ${id}`),
  };
  return { client, calls };
}

test('replays in order and maps local ids to the ids the server returns', async () => {
  const queue: OutboxEntry[] = [
    { kind: 'progress', itemId: 'i1', progress: 0.9, seconds: 700 },
    { kind: 'highlight:create', itemId: 'i1', tempId: 'local-1', body },
    { kind: 'highlight:update', itemId: 'i1', highlightId: 'local-1', patch: { note: 'later' } },
    { kind: 'read', itemId: 'i1' },
  ];
  const { client, calls } = fakeClient();
  const res = await flushQueue(queue, client, () => 'retry');
  assert.deepEqual(calls, ['progress i1 0.9 600', 'progress i1 0.9 100', 'create i1', 'update srv-1 {"note":"later"}', 'read i1']);
  assert.deepEqual(res.remaining, []);
  assert.equal(res.sent, 4);
  assert.equal(res.created[0]!.tempId, 'local-1');
});

test('stops at a connection failure and keeps the rest, with ids already rewritten', async () => {
  const queue: OutboxEntry[] = [
    { kind: 'highlight:create', itemId: 'i1', tempId: 'local-1', body },
    { kind: 'highlight:update', itemId: 'i1', highlightId: 'local-1', patch: { color: 'pink' } },
    { kind: 'read', itemId: 'i1' },
  ];
  const { client } = fakeClient((call) => (call.startsWith('update') ? new Error('offline') : null));
  const res = await flushQueue(queue, client, () => 'retry');
  assert.equal(res.sent, 1);
  assert.deepEqual(res.remaining, [
    { kind: 'highlight:update', itemId: 'i1', highlightId: 'srv-1', patch: { color: 'pink' } },
    { kind: 'read', itemId: 'i1' },
  ]);
});

test('drops changes the server refuses for good and carries on', async () => {
  const queue: OutboxEntry[] = [
    { kind: 'highlight:create', itemId: 'gone', tempId: 'local-1', body },
    { kind: 'highlight:update', itemId: 'gone', highlightId: 'local-1', patch: { note: 'x' } },
    { kind: 'read', itemId: 'ok' },
  ];
  const { client, calls } = fakeClient((call) => (call === 'create gone' ? new Error('404') : null));
  const res = await flushQueue(queue, client, () => 'drop');
  assert.deepEqual(calls, ['create gone', 'read ok']); // the orphaned edit is never sent
  assert.deepEqual(res.remaining, []);
  assert.equal(res.dropped, 2);
});

test('keeps the newest ready, non-private unread items and leaves pending ones alone', () => {
  const listed = [
    { id: 'new', updatedAt: 't1', status: 'ready', isPrivate: false },
    { id: 'same', updatedAt: 't1', status: 'ready', isPrivate: false },
    { id: 'changed', updatedAt: 't2', status: 'ready', isPrivate: false },
    { id: 'secret', updatedAt: 't1', status: 'ready', isPrivate: true },
    { id: 'busy', updatedAt: 't1', status: 'processing', isPrivate: false },
    { id: 'dirty', updatedAt: 't9', status: 'ready', isPrivate: false },
  ];
  const stored = [
    { id: 'same', updatedAt: 't1' },
    { id: 'changed', updatedAt: 't1' },
    { id: 'old', updatedAt: 't0' },
    { id: 'old-dirty', updatedAt: 't0' },
    { id: 'dirty', updatedAt: 't1' },
  ];
  const plan = planSync(listed, stored, new Set(['dirty', 'old-dirty']));
  assert.deepEqual(plan.download, ['new', 'changed']);
  assert.deepEqual(plan.remove, ['old']);
});

test('applies queued highlight changes to the stored copy, then swaps in server ids', () => {
  let hs = applyToHighlights([hl('h1')], { kind: 'highlight:create', itemId: 'i1', tempId: 'local-1', body }, hl('local-1'));
  hs = applyToHighlights(hs, { kind: 'highlight:update', itemId: 'i1', highlightId: 'h1', patch: { note: 'n', color: undefined } });
  hs = applyToHighlights(hs, { kind: 'highlight:delete', itemId: 'i1', highlightId: 'nope' });
  assert.deepEqual(
    hs.map((h: { id: string; note: string; color: string }) => [h.id, h.note, h.color]),
    [
      ['h1', 'n', 'yellow'],
      ['local-1', '', 'yellow'],
    ],
  );
  const swapped = replaceCreated(hs, [{ tempId: 'local-1', highlight: hl('srv-7') }]);
  assert.deepEqual(
    swapped.map((h: { id: string }) => h.id),
    ['h1', 'srv-7'],
  );
});
