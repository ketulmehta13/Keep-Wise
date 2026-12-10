/* Wording for daily AI limits. Pure, so it's unit-tested. */

/** "at 12:00 AM (in 3 h)" / "at 12:00 AM tomorrow (in 14 h)" / "in a few minutes". */
export function resetPhrase(resetsAt: string | Date, now: Date = new Date(), locale?: string): string {
  const at = new Date(resetsAt);
  const ms = at.getTime() - now.getTime();
  if (!Number.isFinite(ms) || ms <= 60_000) return 'in a minute or so';
  const time = at.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  const sameDay = at.toDateString() === now.toDateString();
  const hours = Math.round(ms / 3_600_000);
  const wait = hours >= 1 ? `in ${hours} h` : `in ${Math.max(1, Math.round(ms / 60_000))} min`;
  return `at ${time}${sameDay ? '' : ' tomorrow'} (${wait})`;
}

export interface UsageCount {
  used: number;
  /** 0 = unlimited */
  limit: number;
}

/** "3 of 50" or "3 (no limit)". */
export const usageText = ({ used, limit }: UsageCount) => (limit > 0 ? `${Math.min(used, limit)} of ${limit}` : `${used} (no limit)`);

/** 0–100 for a progress bar; 0 when unlimited. */
export const usagePercent = ({ used, limit }: UsageCount) => (limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0);
