// After a deploy, an open tab can ask for a page file that no longer exists. Reload once by
// itself to pick up the new version; if that just happened, show the "updated" screen instead
// so a real failure can never loop.

export const STALE_RELOAD_KEY = 'kw.staleReloadAt';
const WINDOW_MS = 30_000;

/** Reload automatically unless we already did in the last 30 seconds. */
export function shouldAutoReload(lastReloadAt: string | null, now: number): boolean {
  const last = Number(lastReloadAt);
  return !Number.isFinite(last) || last <= 0 || now - last > WINDOW_MS;
}
