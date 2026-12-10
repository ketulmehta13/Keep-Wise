// Settings: which section a link opens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { availableSections, currentSection, groupedSections } from '../src/lib/settingsSections.ts';

test('the hash opens its section; old #export opens Import & export; unknown falls back to Profile', () => {
  const all = availableSections(true);
  assert.equal(currentSection('', all), 'profile');
  assert.equal(currentSection('#privacy', all), 'privacy');
  assert.equal(currentSection('#import', all), 'import');
  assert.equal(currentSection('#export', all), 'import');
  assert.equal(currentSection('#Sharing', all), 'sharing');
  assert.equal(currentSection('#nope', all), 'profile');
});

test('AI is listed only when it is turned on', () => {
  assert.ok(availableSections(true).includes('ai'));
  assert.ok(!availableSections(false).includes('ai'));
  assert.equal(currentSection('#ai', availableSections(false)), 'profile');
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
