// Settings: which section a link opens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { availableSections, currentSection } from '../src/lib/settingsSections.ts';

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
