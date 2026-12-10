// "Remind me" quick picks and labels.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatReminder, isDue, reminderPresets, toLocalInput } from '../src/lib/reminders.ts';

const keys = (now: Date) => reminderPresets(now).map((p) => p.key);

test('a Wednesday morning offers all four, at the right times', () => {
  const now = new Date(2026, 11, 9, 10, 20); // Wed 9 Dec 2026, 10:20
  const p = Object.fromEntries(reminderPresets(now).map((x) => [x.key, x.at]));
  assert.deepEqual(keys(now), ['later', 'tomorrow', 'weekend', 'nextWeek']);
  assert.equal(p.later!.getHours(), 13);
  assert.equal(p.later!.getMinutes(), 0);
  assert.deepEqual([p.tomorrow!.getDate(), p.tomorrow!.getHours()], [10, 9]);
  assert.deepEqual([p.weekend!.getDay(), p.weekend!.getDate()], [6, 12]);
  assert.deepEqual([p.nextWeek!.getDay(), p.nextWeek!.getDate()], [1, 14]);
});

test('evenings drop "later today"; Friday and the weekend drop "this weekend"', () => {
  assert.deepEqual(keys(new Date(2026, 11, 9, 19)), ['tomorrow', 'weekend', 'nextWeek']);
  assert.deepEqual(keys(new Date(2026, 11, 11, 9)), ['later', 'tomorrow', 'nextWeek']); // Fri
  assert.deepEqual(keys(new Date(2026, 11, 13, 9)), ['later', 'tomorrow', 'nextWeek']); // Sun
  assert.deepEqual(keys(new Date(2026, 11, 12, 9)), ['later', 'tomorrow', 'nextWeek']); // Sat
});

test('next week from a Monday is the following Monday', () => {
  const at = reminderPresets(new Date(2026, 11, 14, 9)).find((p) => p.key === 'nextWeek')!.at;
  assert.equal(at.getDate(), 21);
});

test('labels say today / tomorrow / weekday / date', () => {
  const now = new Date(2026, 11, 9, 10);
  assert.match(formatReminder(new Date(2026, 11, 9, 15), now, 'en-US'), /^Today 3:00/);
  assert.match(formatReminder(new Date(2026, 11, 10, 9), now, 'en-US'), /^Tomorrow 9:00/);
  assert.match(formatReminder(new Date(2026, 11, 12, 9), now, 'en-US'), /^Sat 9:00/);
  assert.match(formatReminder(new Date(2027, 0, 12, 9), now, 'en-US'), /^Jan 12 9:00/);
});

test('local input value and due check', () => {
  assert.equal(toLocalInput(new Date(2026, 0, 5, 7, 3)), '2026-01-05T07:03');
  assert.equal(isDue(null), false);
  assert.equal(isDue(new Date(Date.now() - 1000).toISOString()), true);
  assert.equal(isDue(new Date(Date.now() + 60_000).toISOString()), false);
});
