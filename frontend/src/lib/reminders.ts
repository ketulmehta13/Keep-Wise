// "Remind me": quick-pick times and how a reminder time reads. Pure, so it's testable.

export interface ReminderPreset {
  key: 'later' | 'tomorrow' | 'weekend' | 'nextWeek';
  label: string;
  at: Date;
}

const atNine = (d: Date) => {
  const out = new Date(d);
  out.setHours(9, 0, 0, 0);
  return out;
};
const addDays = (d: Date, n: number) => {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
};

/**
 * Later today (+3h, only before 6pm), tomorrow 9am, this weekend (Saturday 9am; skipped
 * when that's tomorrow or today) and next week (Monday 9am).
 */
export function reminderPresets(now: Date): ReminderPreset[] {
  const out: ReminderPreset[] = [];
  if (now.getHours() < 18) {
    const later = new Date(now.getTime() + 3 * 3_600_000);
    later.setMinutes(0, 0, 0);
    out.push({ key: 'later', label: 'Later today', at: later });
  }
  out.push({ key: 'tomorrow', label: 'Tomorrow', at: atNine(addDays(now, 1)) });
  const day = now.getDay(); // 0 Sun … 6 Sat
  const toSaturday = (6 - day + 7) % 7;
  if (toSaturday >= 2 && toSaturday <= 5) out.push({ key: 'weekend', label: 'This weekend', at: atNine(addDays(now, toSaturday)) });
  const toMonday = ((8 - day) % 7) || 7;
  out.push({ key: 'nextWeek', label: 'Next week', at: atNine(addDays(now, toMonday)) });
  return out;
}

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** "Today 3:00 PM", "Tomorrow 9:00 AM", "Sat 9:00 AM" (within a week) or "12 Jan 9:00 AM". */
export function formatReminder(at: Date, now: Date, locale?: string): string {
  const time = at.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  if (sameDay(at, now)) return `Today ${time}`;
  if (sameDay(at, addDays(now, 1))) return `Tomorrow ${time}`;
  if (sameDay(at, addDays(now, -1))) return `Yesterday ${time}`;
  const days = (at.getTime() - now.getTime()) / 86_400_000;
  if (days > 0 && days < 7) return `${at.toLocaleDateString(locale, { weekday: 'short' })} ${time}`;
  return `${at.toLocaleDateString(locale, { day: 'numeric', month: 'short' })} ${time}`;
}

/** Value for <input type="datetime-local"> in local time. */
export function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const isDue = (remindAt: string | null, now = Date.now()) => !!remindAt && new Date(remindAt).getTime() <= now;
