/**
 * Offline reading: the decisions, kept free of browser APIs and runtime imports so they can be
 * tested with Node's built-in runner (frontend/tests). Storage lives in ./db, wiring in ./index.
 */
import type { Highlight, HighlightColor, TextSelector } from '../../features/reader/api';

/**
 * Offline copies are text only: media that needs the network, and links, are stripped before an
 * article is stored and again when it's shown offline. A removed link keeps its text, so the
 * article's text (and every highlight's position in it) is unchanged.
 */
export const OFFLINE_FORBID_TAGS = ['a', 'img', 'picture', 'source', 'video', 'audio', 'track', 'embed', 'object', 'iframe'];

export type HighlightBody = {
  color: HighlightColor;
  note?: string;
  selector: Omit<TextSelector, 'start' | 'end'> & { start: number; end: number };
};
export type HighlightPatch = { note?: string; color?: HighlightColor };

/** A change made while offline, replayed in order once the connection is back. */
export type OutboxEntry =
  | { kind: 'progress'; itemId: string; progress: number; seconds: number }
  | { kind: 'read'; itemId: string }
  | { kind: 'highlight:create'; itemId: string; tempId: string; body: HighlightBody }
  | { kind: 'highlight:update'; itemId: string; highlightId: string; patch: HighlightPatch }
  | { kind: 'highlight:delete'; itemId: string; highlightId: string };

/** Highlights made offline get a local id until the server gives them a real one. */
export const LOCAL_PREFIX = 'local-';
export const isLocalId = (id: string) => id.startsWith(LOCAL_PREFIX);

/** The API caps reading time per report at 600 s. */
export const MAX_SECONDS_PER_REPORT = 600;

function definedOnly<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/**
 * Adds a change to the queue, merging where it can so a long offline session replays as a few
 * requests: one progress report per article, edits folded into a highlight's pending create,
 * and a highlight created and deleted offline never reaching the server at all.
 */
export function enqueue(queue: OutboxEntry[], entry: OutboxEntry): OutboxEntry[] {
  switch (entry.kind) {
    case 'progress': {
      const i = queue.findIndex((e) => e.kind === 'progress' && e.itemId === entry.itemId);
      if (i === -1) return [...queue, entry];
      return queue.map((e, j) => (j === i && e.kind === 'progress' ? { ...e, progress: entry.progress, seconds: e.seconds + entry.seconds } : e));
    }
    case 'read':
      return queue.some((e) => e.kind === 'read' && e.itemId === entry.itemId) ? queue : [...queue, entry];
    case 'highlight:create':
      return [...queue, entry];
    case 'highlight:update': {
      const patch = definedOnly(entry.patch);
      const ci = queue.findIndex((e) => e.kind === 'highlight:create' && e.tempId === entry.highlightId);
      if (ci !== -1) return queue.map((e, j) => (j === ci && e.kind === 'highlight:create' ? { ...e, body: { ...e.body, ...patch } } : e));
      const ui = queue.findIndex((e) => e.kind === 'highlight:update' && e.highlightId === entry.highlightId);
      if (ui !== -1) return queue.map((e, j) => (j === ui && e.kind === 'highlight:update' ? { ...e, patch: { ...e.patch, ...patch } } : e));
      return [...queue, { ...entry, patch }];
    }
    case 'highlight:delete': {
      const touches = (e: OutboxEntry) =>
        (e.kind === 'highlight:update' && e.highlightId === entry.highlightId) || (e.kind === 'highlight:create' && e.tempId === entry.highlightId);
      const rest = queue.filter((e) => !touches(e));
      // Never reached the server: dropping its create is the whole delete.
      return isLocalId(entry.highlightId) ? rest : [...rest, entry];
    }
  }
}

/** Splits reading time into reports the API accepts (each at most 600 s). */
export function secondsChunks(seconds: number): number[] {
  const total = Math.max(0, Math.round(seconds));
  if (total === 0) return [0];
  const chunks: number[] = [];
  for (let left = total; left > 0; left -= MAX_SECONDS_PER_REPORT) chunks.push(Math.min(left, MAX_SECONDS_PER_REPORT));
  return chunks;
}

export interface OutboxClient {
  saveProgress(itemId: string, progress: number, seconds: number): Promise<unknown>;
  markRead(itemId: string): Promise<unknown>;
  createHighlight(itemId: string, body: HighlightBody): Promise<Highlight>;
  updateHighlight(id: string, patch: HighlightPatch): Promise<unknown>;
  deleteHighlight(id: string): Promise<unknown>;
}

/** retry = still offline or the server is struggling; drop = the server refused it for good (e.g. item deleted). */
export type FailureKind = 'retry' | 'drop';

export interface FlushResult {
  /** Entries still to send (ids already rewritten to server ids where known). */
  remaining: OutboxEntry[];
  /** Local highlight id → the highlight the server created for it. */
  created: Array<{ tempId: string; highlight: Highlight }>;
  sent: number;
  dropped: number;
}

/** Replays the queue in order; stops at the first failure worth retrying. */
export async function flushQueue(queue: OutboxEntry[], client: OutboxClient, classify: (err: unknown) => FailureKind): Promise<FlushResult> {
  const idMap = new Map<string, string>();
  const created: FlushResult['created'] = [];
  let sent = 0;
  let dropped = 0;
  const resolve = (id: string) => idMap.get(id) ?? id;

  for (let i = 0; i < queue.length; i++) {
    const entry = queue[i]!;
    try {
      switch (entry.kind) {
        case 'progress':
          for (const s of secondsChunks(entry.seconds)) await client.saveProgress(entry.itemId, entry.progress, s);
          break;
        case 'read':
          await client.markRead(entry.itemId);
          break;
        case 'highlight:create': {
          const highlight = await client.createHighlight(entry.itemId, entry.body);
          idMap.set(entry.tempId, highlight.id);
          created.push({ tempId: entry.tempId, highlight });
          break;
        }
        case 'highlight:update':
        case 'highlight:delete': {
          const id = resolve(entry.highlightId);
          // Its create was refused, so there is nothing on the server to change.
          if (isLocalId(id)) {
            dropped++;
            continue;
          }
          await (entry.kind === 'highlight:update' ? client.updateHighlight(id, entry.patch) : client.deleteHighlight(id));
          break;
        }
      }
      sent++;
    } catch (err) {
      if (classify(err) === 'retry') {
        const remaining = queue
          .slice(i)
          .map((e) => (e.kind === 'highlight:update' || e.kind === 'highlight:delete' ? { ...e, highlightId: resolve(e.highlightId) } : e));
        return { remaining, created, sent, dropped };
      }
      dropped++;
    }
  }
  return { remaining: [], created, sent, dropped };
}

export interface ListedItem {
  id: string;
  updatedAt: string;
  status: string;
  isPrivate: boolean;
}
export interface StoredRef {
  id: string;
  updatedAt: string;
}

/**
 * What to download and what to remove, given the newest unread items. Private notes and items
 * still processing are never stored; articles with changes waiting to sync are left untouched
 * so a re-download can't overwrite them.
 */
export function planSync(listed: ListedItem[], stored: StoredRef[], pending: Set<string>): { download: string[]; remove: string[] } {
  const wanted = listed.filter((i) => i.status === 'ready' && !i.isPrivate);
  const storedAt = new Map(stored.map((s) => [s.id, s.updatedAt]));
  const wantedIds = new Set(wanted.map((i) => i.id));
  return {
    download: wanted.filter((i) => storedAt.get(i.id) !== i.updatedAt && !pending.has(i.id)).map((i) => i.id),
    remove: stored.filter((s) => !wantedIds.has(s.id) && !pending.has(s.id)).map((s) => s.id),
  };
}

/** Applies a queued change to a stored copy's highlights, so the reader shows it while offline. */
export function applyToHighlights(highlights: Highlight[], entry: OutboxEntry, local?: Highlight): Highlight[] {
  switch (entry.kind) {
    case 'highlight:create':
      return local ? [...highlights, local] : highlights;
    case 'highlight:update':
      return highlights.map((h) => (h.id === entry.highlightId ? { ...h, ...definedOnly(entry.patch) } : h));
    case 'highlight:delete':
      return highlights.filter((h) => h.id !== entry.highlightId);
    default:
      return highlights;
  }
}

/** After a sync: swap local highlight ids for the server's. */
export function replaceCreated(highlights: Highlight[], created: FlushResult['created']): Highlight[] {
  if (!created.length) return highlights;
  const byTemp = new Map(created.map((c) => [c.tempId, c.highlight]));
  return highlights.map((h) => byTemp.get(h.id) ?? h);
}
