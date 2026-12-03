import { apiBase, getSettings, type Settings } from './settings';

/**
 * The extension reuses the KeepWise login: it has host permission for the KeepWise
 * origin, so Chrome attaches the same httpOnly session cookies the web app uses.
 * No tokens are stored by the extension.
 */
export class AuthError extends Error {
  constructor() {
    super('Log in to KeepWise to save from the extension');
    this.name = 'AuthError';
  }
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export interface Me {
  id: string;
  name: string;
  email: string;
}

export interface Collection {
  id: string;
  name: string;
  emoji: string | null;
  role: 'owner' | 'editor' | 'viewer';
}

export interface SavedItem {
  id: string;
  title: string;
  url: string | null;
}

export interface SaveBody {
  input: string;
  title?: string;
  note?: string;
  tags?: string[];
  collectionId?: string | null;
}

type Body = FormData | Record<string, unknown> | undefined;

/** Long enough for a sleeping free-tier server to wake up, short enough not to hang forever. */
const TIMEOUT_MS = 75_000;

class TimeoutError extends Error {}

function send(s: Settings, path: string, method: string, body: Body): Promise<Response> {
  const isForm = body instanceof FormData;
  return fetch(`${apiBase(s)}${path}`, {
    method,
    credentials: 'include',
    headers: { 'X-Requested-With': 'KeepWise', ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}) },
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch((err: unknown) => {
    if ((err as Error).name === 'TimeoutError') throw new TimeoutError();
    throw err;
  });
}

/** Fire-and-forget request that wakes a sleeping server while the popup is still loading. */
export async function wakeServer(): Promise<void> {
  const s = await getSettings();
  void fetch(`${apiBase(s)}/health`, { signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => undefined);
}

async function request<T>(path: string, method = 'GET', body?: Body): Promise<T> {
  const s = await getSettings();
  let res: Response;
  try {
    res = await send(s, path, method, body);
    if (res.status === 401) {
      // Access cookie expired: rotate it with the refresh cookie, then retry once.
      const refreshed = await send(s, '/auth/refresh', 'POST', undefined).catch(() => null);
      if (refreshed?.ok) res = await send(s, path, method, body);
    }
  } catch (err) {
    if (err instanceof TimeoutError) throw new ApiError(0, 'KeepWise is taking too long to answer. Try again in a moment.');
    throw new ApiError(0, `Can’t reach KeepWise at ${s.appUrl}. Is it running?`);
  }
  if (res.status === 401) throw new AuthError();
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new ApiError(res.status, data?.error?.message ?? `KeepWise returned ${res.status}`);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const getMe = () => request<{ user: Me }>('/auth/me').then((r) => r.user);

export const listCollections = () =>
  request<{ collections: Collection[] }>('/collections').then((r) => r.collections.filter((c) => c.role === 'owner' || c.role === 'editor'));

export const findDuplicates = (url: string) =>
  request<{ items: SavedItem[] }>(`/discover/duplicates?url=${encodeURIComponent(url)}`).then((r) => r.items);

export const saveItem = (body: SaveBody) =>
  request<{ item: SavedItem; duplicateOf: { id: string; title: string } | null }>('/items', 'POST', { ...body, source: 'extension' });

export function uploadFile(file: Blob, filename: string, fields: { title?: string; note?: string; collectionId?: string | null }) {
  const form = new FormData();
  form.set('file', file, filename);
  form.set('source', 'extension');
  if (fields.title) form.set('title', fields.title.slice(0, 500));
  if (fields.note) form.set('note', fields.note);
  if (fields.collectionId) form.set('collectionId', fields.collectionId);
  return request<{ item: SavedItem }>('/items/upload', 'POST', form);
}
