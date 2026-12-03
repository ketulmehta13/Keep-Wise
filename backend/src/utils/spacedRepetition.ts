/**
 * Shared spaced-repetition schedule, used by Resurface (forgotten saves) and the
 * daily highlight review. Each successful step waits longer before coming back.
 */
export const DAY_MS = 86_400_000;
export const INTERVAL_DAYS = [3, 7, 21, 60, 120] as const;

/** Days to wait after the `step`-th success (0-based); the last interval repeats. */
export function intervalDays(step: number): number {
  return INTERVAL_DAYS[Math.min(Math.max(step, 0), INTERVAL_DAYS.length - 1)]!;
}

/** Calendar day (YYYY-MM-DD) of `at` in an IANA time zone; falls back to UTC for unknown zones. */
export function dayKey(at: number | Date, timeZone = 'UTC'): string {
  const date = typeof at === 'number' ? new Date(at) : at;
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}
