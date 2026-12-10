// Browser notifications for reminders while KeepWise is open. Never required: the
// Library card shows due reminders either way.

const SHOWN_KEY = 'kw.reminders.notified';

export const notificationsSupported = () => typeof window !== 'undefined' && 'Notification' in window;

/** Asks once, only after the person sets a reminder (a moment they'd expect it). */
export async function askNotificationPermission(): Promise<void> {
  if (!notificationsSupported() || Notification.permission !== 'default') return;
  try {
    await Notification.requestPermission();
  } catch {
    // Some browsers throw outside a user gesture: the in-app card still works.
  }
}

function shownSet(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SHOWN_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

/** One notification per reminder (id + time), remembered across reloads. */
export function notifyDue(items: Array<{ id: string; title: string; remindAt: string | null }>, open: (id: string) => void) {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const shown = shownSet();
  for (const item of items) {
    const key = `${item.id}@${item.remindAt}`;
    if (shown.has(key)) continue;
    shown.add(key);
    try {
      const n = new Notification('KeepWise reminder', { body: item.title || 'Untitled', tag: key, icon: '/icons/icon-192.png' });
      n.onclick = () => {
        window.focus();
        open(item.id);
        n.close();
      };
    } catch {
      // Android Chrome only allows notifications from a service worker: skip quietly.
    }
  }
  localStorage.setItem(SHOWN_KEY, JSON.stringify([...shown].slice(-200)));
}
