const DAY = 86_400_000;

export interface DateQuery {
  /** The query with the time phrase removed. */
  text: string;
  from?: Date;
  to?: Date;
  label?: string;
}

const startOfDay = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d;
};

const UNIT_DAYS: Record<string, number> = { day: 1, week: 7, month: 31, year: 365 };

type Rule = [RegExp, (m: RegExpMatchArray, now: number) => Omit<DateQuery, 'text'>];

// Windows are deliberately generous ("last week" ≈ the past two weeks): people misremember dates,
// and missing the item is worse than showing a few extra.
const RULES: Rule[] = [
  [
    /\b(?:last|past) (\d{1,3}) (day|week|month|year)s?\b/i,
    (m, now) => {
      const n = Number(m[1]);
      return { from: startOfDay(now - n * UNIT_DAYS[m[2]!.toLowerCase()]! * DAY), label: `Last ${n} ${m[2]!.toLowerCase()}${n === 1 ? '' : 's'}` };
    },
  ],
  [/\btoday\b/i, (_m, now) => ({ from: startOfDay(now), label: 'Today' })],
  [/\byesterday\b/i, (_m, now) => ({ from: startOfDay(now - DAY), to: startOfDay(now), label: 'Yesterday' })],
  [/\bthis week\b/i, (_m, now) => ({ from: startOfDay(now - 7 * DAY), label: 'This week' })],
  [/\b(?:last|past|previous) week\b/i, (_m, now) => ({ from: startOfDay(now - 14 * DAY), label: 'Last week' })],
  [/\bthis month\b/i, (_m, now) => ({ from: startOfDay(now - 31 * DAY), label: 'This month' })],
  [/\b(?:last|past|previous) month\b/i, (_m, now) => ({ from: startOfDay(now - 62 * DAY), label: 'Last month' })],
  [/\bthis year\b/i, (_m, now) => ({ from: new Date(new Date(now).getFullYear(), 0, 1), label: 'This year' })],
  [/\b(?:last|past|previous) year\b/i, (_m, now) => ({ from: startOfDay(now - 365 * DAY), label: 'Last year' })],
  [/\brecently\b/i, (_m, now) => ({ from: startOfDay(now - 14 * DAY), label: 'Recently' })],
];

const CONNECTORS = /\b(?:from|saved|during|over|since|in|on)\s*$/i;

/** "that react performance article from last week" → { text: "that react performance article", from: … }. */
export function parseDateQuery(input: string, now: number = Date.now()): DateQuery {
  for (const [pattern, toRange] of RULES) {
    const match = input.match(pattern);
    if (!match) continue;
    const before = input.slice(0, match.index).replace(CONNECTORS, '');
    const after = input.slice((match.index ?? 0) + match[0].length);
    const text = `${before} ${after}`.replace(/\s+/g, ' ').trim();
    return { text, ...toRange(match, now) };
  }
  return { text: input.trim() };
}
