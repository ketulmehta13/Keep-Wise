import { test } from 'node:test';
import assert from 'node:assert/strict';
import { columnsFor, nextIndex, rowCount } from '../src/features/items/components/gridNav.ts';

test('columns follow the grid breakpoints; list is one column', () => {
  assert.deepEqual([360, 640, 1279, 1280, 1536].map((w) => columnsFor(w, 'grid')), [1, 2, 2, 3, 4]);
  assert.equal(columnsFor(1920, 'list'), 1);
});

test('rows', () => {
  assert.equal(rowCount(2000, 3), 667);
  assert.equal(rowCount(0, 4), 0);
  assert.equal(rowCount(5, 0), 5);
});

test('arrow keys move like a grid and stay in bounds', () => {
  // 3 columns, 10 items: rows [0 1 2] [3 4 5] [6 7 8] [9]
  assert.equal(nextIndex('ArrowRight', 2, 3, 10), 3);
  assert.equal(nextIndex('ArrowLeft', 0, 3, 10), 0);
  assert.equal(nextIndex('ArrowDown', 4, 3, 10), 7);
  assert.equal(nextIndex('ArrowDown', 8, 3, 10), 8); // nothing below
  assert.equal(nextIndex('ArrowUp', 1, 3, 10), 1);
  assert.equal(nextIndex('PageDown', 0, 3, 10), 9);
  assert.equal(nextIndex('Home', 7, 3, 10), 0);
  assert.equal(nextIndex('End', 0, 3, 10), 9);
  assert.equal(nextIndex('Enter', 0, 3, 10), null);
  assert.equal(nextIndex('ArrowDown', 0, 1, 0), null);
});
