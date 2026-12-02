/** Where this browser's KeepWise lives. Stored in chrome.storage.sync (follows the user's Chrome profile). */
export interface Settings {
  /** The web app, e.g. https://keepwise.example.com (used for links and login). */
  appUrl: string;
  /** Optional API base when the API is on another domain; defaults to `${appUrl}/api`. */
  apiUrl: string;
}

export const DEFAULT_SETTINGS: Settings = { appUrl: 'http://localhost:5173', apiUrl: '' };

const trim = (u: string) => u.trim().replace(/\/+$/, '');

export async function getSettings(): Promise<Settings> {
  const stored = (await chrome.storage.sync.get(DEFAULT_SETTINGS)) as Partial<Settings>;
  return { appUrl: trim(stored.appUrl || DEFAULT_SETTINGS.appUrl), apiUrl: trim(stored.apiUrl ?? '') };
}

export async function saveSettings(s: Settings): Promise<void> {
  await chrome.storage.sync.set({ appUrl: trim(s.appUrl), apiUrl: trim(s.apiUrl) });
}

export const apiBase = (s: Settings) => s.apiUrl || `${s.appUrl}/api`;
export const appLink = (s: Settings, path = '/app') => `${s.appUrl}${path}`;

/** Match pattern for host permission requests, e.g. "https://keepwise.example.com/*". */
export function originPattern(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? `${u.origin}/*` : null;
  } catch {
    return null;
  }
}

export const isSavableUrl = (url: string | undefined): url is string => Boolean(url && /^https?:\/\//i.test(url));
