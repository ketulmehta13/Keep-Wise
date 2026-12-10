// Drag and drop of items onto collections.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS_MIME, carriesItems, decodeDragIds, dragIds, encodeDragIds, moveMessage } from '../src/lib/dragItems.ts';

const a = 'a'.repeat(24);
const b = 'b'.repeat(24);
const c = 'c'.repeat(24);

test('a selected card drags the whole selection; others drag alone', () => {
  const sel = new Set([a, b]);
  assert.deepEqual(dragIds(a, true, sel), [a, b]);
  assert.deepEqual(dragIds(c, false, sel), [c]);
  assert.deepEqual(dragIds(a, true, undefined), [a]);
});

test('ids round-trip; junk, duplicates and bad ids are dropped', () => {
  assert.deepEqual(decodeDragIds(encodeDragIds([a, b, a])), [a, b]);
  assert.deepEqual(decodeDragIds('{"ids":["nope", 5, "' + c + '"]}'), [c]);
  assert.deepEqual(decodeDragIds('not json'), []);
  assert.deepEqual(decodeDragIds(''), []);
  assert.deepEqual(decodeDragIds('{"ids":"x"}'), []);
});

test('only our own drags are accepted', () => {
  assert.equal(carriesItems(['text/uri-list', ITEMS_MIME]), true);
  assert.equal(carriesItems(['Files']), false);
});

test('move messages', () => {
  assert.equal(moveMessage(1, 1, 'Trips'), 'Moved 1 item to “Trips”');
  assert.equal(moveMessage(3, 2, 'Trips'), 'Moved 2 items to “Trips” (1 private note stays out)');
  assert.equal(moveMessage(2, 0, 'Trips'), 'Private notes can’t go into collections');
});
