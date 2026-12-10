import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resetPhrase, usagePercent, usageText } from '../src/lib/aiLimits.ts';

test('resetPhrase says when the limit resets', () => {
  const now = new Date(2026, 11, 10, 21, 0);
  assert.match(resetPhrase(new Date(2026, 11, 11, 0, 0), now, 'en-US'), /^at 12:00\sAM tomorrow \(in 3 h\)$/);
  assert.match(resetPhrase(new Date(2026, 11, 10, 21, 20), now, 'en-US'), /^at 9:20\sPM \(in 20 min\)$/);
  assert.equal(resetPhrase(new Date(2026, 11, 10, 20, 0), now), 'in a minute or so');
  assert.equal(resetPhrase('not a date', now), 'in a minute or so');
});

test('usage text and percent', () => {
  assert.equal(usageText({ used: 3, limit: 50 }), '3 of 50');
  assert.equal(usageText({ used: 60, limit: 50 }), '50 of 50');
  assert.equal(usageText({ used: 4, limit: 0 }), '4 (no limit)');
  assert.equal(usagePercent({ used: 25, limit: 50 }), 50);
  assert.equal(usagePercent({ used: 99, limit: 50 }), 100);
  assert.equal(usagePercent({ used: 5, limit: 0 }), 0);
});
