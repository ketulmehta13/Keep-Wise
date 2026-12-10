// Auto-reload after a deploy, at most once per 30 seconds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldAutoReload } from '../src/lib/staleReload.ts';

test('reloads the first time, not again within 30 seconds, and again later', () => {
  const now = 1_000_000;
  assert.equal(shouldAutoReload(null, now), true);
  assert.equal(shouldAutoReload('garbage', now), true);
  assert.equal(shouldAutoReload(String(now - 5_000), now), false);
  assert.equal(shouldAutoReload(String(now - 31_000), now), true);
});
