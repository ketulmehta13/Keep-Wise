// Settings: which section a link opens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { availableSections, groupedSections, tabFor } from '../src/lib/settingsSections.ts';

test('a hash opens its tab, or the tab holding that section; old #export still works', () => {
  const all = availableSections(true);
  assert.deepEqual(tabFor('', all), { tab: 'account', section: null });
  assert.deepEqual(tabFor('#saving', all), { tab: 'saving', section: null });
  assert.deepEqual(tabFor('#privacy', all), { tab: 'account', section: 'privacy' });
  assert.deepEqual(tabFor('#import', all), { tab: 'saving', section: 'import' });
  assert.deepEqual(tabFor('#export', all), { tab: 'saving', section: 'import' });
  assert.deepEqual(tabFor('#Sharing', all), { tab: 'library', section: 'sharing' });
  assert.deepEqual(tabFor('#nope', all), { tab: 'account', section: null });
});

test('AI is listed only when it is turned on', () => {
  assert.ok(availableSections(true).includes('ai'));
  assert.ok(!availableSections(false).includes('ai'));
  assert.deepEqual(tabFor('#ai', availableSections(false)), { tab: 'account', section: null });
});

test('sections are grouped under Account, Preferences, Saving and Library, each listed once', () => {
  const groups = groupedSections(availableSections(true));
  assert.deepEqual(groups.map((g) => g.label), ['Account', 'Preferences', 'Saving', 'Library']);
  assert.deepEqual(groups[0]!.ids, ['profile', 'privacy', 'security']);
  const all = groups.flatMap((g) => g.ids);
  assert.equal(all.length, new Set(all).size);
  assert.equal(all.length, availableSections(true).length);
  assert.ok(!groupedSections(availableSections(false)).flatMap((g) => g.ids).includes('ai'));
});
