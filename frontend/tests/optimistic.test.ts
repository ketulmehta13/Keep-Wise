import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bulkChange, matchesFilters, placeholderItem, prependToPages, removeFromPages, replaceInPages, updateInPages } from '../src/features/items/optimistic.ts';

const item = (id: string, extra = {}) => ({ ...placeholderItem({ title: id, type: 'link' }), id, status: 'ready' as const, ...extra });
const pages = (...ids: string[][]) => ({ pages: ids.map((p) => ({ items: p.map((id) => item(id)), nextCursor: null })), pageParams: [undefined] });

test('filters: archive, collection, favourites, read state, tags', () => {
  const a = item('a', { collectionId: 'c1', tags: ['x'] });
  assert.equal(matchesFilters(a, {}), true);
  assert.equal(matchesFilters({ ...a, isArchived: true }, {}), false);
  assert.equal(matchesFilters({ ...a, isArchived: true }, { archived: true }), true);
  assert.equal(matchesFilters(a, { collectionId: 'c2' }), false);
  assert.equal(matchesFilters(a, { favourite: true }), false);
  assert.equal(matchesFilters(a, { read: 'unread' }), true);
  assert.equal(matchesFilters(a, { tag: 'y' }), false);
  assert.equal(matchesFilters(a, { q: 'anything' }), true);
});

test('an update edits the item, and drops it from lists it no longer belongs to', () => {
  const data = pages(['a', 'b'], ['c']);
  const fav = updateInPages(data, {}, new Set(['b']), (i) => ({ ...i, isFavourite: true }));
  assert.equal(fav.pages[0]!.items[1]!.isFavourite, true);
  const archived = updateInPages(data, {}, new Set(['b', 'c']), (i) => ({ ...i, isArchived: true }));
  assert.deepEqual(archived.pages.map((p) => p.items.map((i) => i.id)), [['a'], []]);
  const moved = updateInPages(pages(['a']), { collectionId: 'c1' }, new Set(['a']), (i) => ({ ...i, collectionId: 'c2' }));
  assert.equal(moved.pages[0]!.items.length, 0);
});

test('remove, prepend and replace', () => {
  assert.deepEqual(removeFromPages(pages(['a', 'b']), new Set(['a'])).pages[0]!.items.map((i) => i.id), ['b']);
  const temp = placeholderItem({ title: 'New', type: 'note' });
  assert.equal(prependToPages(pages(['a']), {}, temp).pages[0]!.items[0]!.id, temp.id);
  assert.equal(prependToPages(pages(['a']), { favourite: true }, temp).pages[0]!.items.length, 1); // not a favourite
  assert.equal(prependToPages(pages(['a']), { q: 'x' }, temp).pages[0]!.items.length, 1); // search lists wait for the server
  const real = item('real');
  assert.equal(replaceInPages(prependToPages(pages(['a']), {}, temp), temp.id, real).pages[0]!.items[0]!.id, 'real');
});

test('bulk actions', () => {
  assert.equal(bulkChange({ action: 'delete', ids: [] }), 'delete');
  const move = bulkChange({ action: 'move', ids: [], collectionId: 'c9' });
  assert.equal(typeof move === 'function' && move(item('a')).collectionId, 'c9');
  const tag = bulkChange({ action: 'addTags', ids: [], tags: ['x', 'y'] });
  assert.deepEqual(typeof tag === 'function' && tag(item('a', { tags: ['x'] })).tags, ['x', 'y']);
  const read = bulkChange({ action: 'markRead', ids: [] });
  assert.equal(typeof read === 'function' && read(item('a')).isRead, true);
});

test('placeholders are recognisable', () => {
  const p = placeholderItem({ title: 'x', type: 'link', url: 'https://e.x', collectionId: 'c' });
  assert.match(p.id, /^temp-/);
  assert.equal(p.status, 'pending');
  assert.equal(p.collectionId, 'c');
});
