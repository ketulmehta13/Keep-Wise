import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { AuthError, findDuplicates, listCollections, saveItem, wakeServer, type Collection, type SaveBody, type SavedItem } from '../lib/api';
import type { SaveRequest, SaveResult } from '../background';
import { appLink, getSettings, isSavableUrl, type Settings } from '../lib/settings';

type Phase =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'error'; message: string }
  | { kind: 'unsupported' }
  | { kind: 'ready' }
  | { kind: 'saved'; item: SavedItem; duplicate: boolean };

interface PageInfo {
  url: string;
  title: string;
  favicon?: string;
  selection: string;
}

const LAST_COLLECTION = 'lastCollectionId';
const COLLECTIONS_CACHE = 'collectionsCache';

/** Reads the highlighted text on the page (activeTab grants this while the popup is open). */
async function readSelection(tabId: number): Promise<string> {
  try {
    const [result] = await chrome.scripting.executeScript({ target: { tabId }, func: () => window.getSelection()?.toString() ?? '' });
    return String(result?.result ?? '').trim();
  } catch {
    return ''; // e.g. Chrome Web Store pages can't be scripted
  }
}

export function Popup() {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [settings, setSettings] = useState<Settings | null>(null);
  const [page, setPage] = useState<PageInfo | null>(null);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [duplicates, setDuplicates] = useState<SavedItem[]>([]);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [tags, setTags] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [asQuote, setAsQuote] = useState(false);
  const [saving, setSaving] = useState(false);
  const [slowSave, setSlowSave] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [tabId, setTabId] = useState<number | undefined>();
  /** Server status while the form is already usable: connecting → (slow) → online / unreachable. */
  const [server, setServer] = useState<'connecting' | 'slow' | 'online' | 'unreachable'>('connecting');

  useEffect(() => {
    // Wake a sleeping server right away, in parallel with everything below.
    void wakeServer();
    (async () => {
      const [s, [tab], stored] = await Promise.all([
        getSettings(),
        chrome.tabs.query({ active: true, currentWindow: true }),
        chrome.storage.local.get([LAST_COLLECTION, COLLECTIONS_CACHE]),
      ]);
      setSettings(s);
      if (!tab?.id || !isSavableUrl(tab.url)) {
        setPhase({ kind: 'unsupported' });
        return;
      }
      // The form shows immediately from what the browser already knows.
      setTabId(tab.id);
      setPage({ url: tab.url, title: tab.title ?? '', favicon: tab.favIconUrl, selection: '' });
      setTitle(tab.title ?? '');
      const cached = (stored[COLLECTIONS_CACHE] as Collection[] | undefined) ?? [];
      const last = stored[LAST_COLLECTION] as string | undefined;
      setCollections(cached);
      if (last && cached.some((c) => c.id === last)) setCollectionId(last);
      setPhase({ kind: 'ready' });

      void readSelection(tab.id).then((selection) => {
        if (!selection) return;
        setPage((p) => (p ? { ...p, selection } : p));
        setAsQuote(true);
      });

      // Then refresh collections + duplicate check from the server in the background.
      const slowTimer = setTimeout(() => setServer((v) => (v === 'connecting' ? 'slow' : v)), 2500);
      try {
        const cols = await listCollections();
        setServer('online');
        setCollections(cols);
        void chrome.storage.local.set({ [COLLECTIONS_CACHE]: cols });
        if (last && cols.some((c) => c.id === last)) setCollectionId((current) => current || last);
        void findDuplicates(tab.url)
          .then(setDuplicates)
          .catch(() => undefined);
      } catch (err) {
        if (err instanceof AuthError) setPhase({ kind: 'signedOut' });
        else setServer('unreachable');
      } finally {
        clearTimeout(slowTimer);
      }
    })();
  }, []);

  const open = (path: string) => {
    if (settings) void chrome.tabs.create({ url: appLink(settings, path) });
    window.close();
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!page || saving) return;
    setSaving(true);
    setSlowSave(false);
    const slowTimer = setTimeout(() => setSlowSave(true), 2500);
    setSaveError(null);
    const tagList = tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 20);
    const common = { collectionId: collectionId || null, tags: tagList.length ? tagList : undefined };
    const body: SaveBody = asQuote
      ? {
          ...common,
          input: `“${page.selection.slice(0, 45_000)}”`,
          title: title ? `Quote · ${title}`.slice(0, 500) : undefined,
          note: [note.trim(), page.url].filter(Boolean).join('\n\n'),
        }
      : { ...common, input: page.url, title: title.trim() || undefined, note: note.trim() || undefined };
    void chrome.storage.local.set({ [LAST_COLLECTION]: collectionId });
    // The background worker does the save, so closing the popup now doesn't lose it.
    // If the worker isn't reachable (e.g. just after the extension was reloaded), save from here.
    let result: SaveResult | undefined;
    try {
      result = (await chrome.runtime.sendMessage({ type: 'kw-save', body, tabId } satisfies SaveRequest)) as SaveResult | undefined;
    } catch {
      result = undefined;
    }
    if (!result) {
      try {
        const r = await saveItem(body);
        result = { ok: true, item: r.item, duplicate: Boolean(r.duplicateOf) };
      } catch (err) {
        result = { ok: false, auth: err instanceof AuthError, error: (err as Error).message };
      }
    }
    clearTimeout(slowTimer);
    setSaving(false);
    if (result?.ok) {
      setPhase({ kind: 'saved', item: result.item, duplicate: result.duplicate });
      setTimeout(() => window.close(), 1500);
    } else if (result && result.auth) {
      setPhase({ kind: 'signedOut' });
    } else {
      setSaveError(result?.error ?? 'Couldn’t save. Try again.');
    }
  };

  return (
    <main className="w-[360px] max-w-full p-4">
      <header className="mb-3 flex items-center gap-2">
        <img src="icons/icon-32.png" alt="" className="size-6" />
        <h1 className="text-lg font-semibold">
          Keep<span className="text-accent">Wise</span>
        </h1>
        <button type="button" onClick={() => chrome.runtime.openOptionsPage()} className="ml-auto rounded-md px-2 py-1 text-xs text-ink-muted hover:bg-sunken hover:text-ink">
          Settings
        </button>
      </header>

      {phase.kind === 'loading' && (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
          <div className="h-9 animate-pulse rounded-lg bg-sunken" />
          <div className="h-9 animate-pulse rounded-lg bg-sunken" />
          <div className="h-20 animate-pulse rounded-lg bg-sunken" />
        </div>
      )}

      {phase.kind === 'unsupported' && <Message title="This page can’t be saved" body="Open a regular web page (http or https) and try again." />}

      {phase.kind === 'signedOut' && (
        <Message title="Log in to KeepWise" body="The extension uses your KeepWise login in this browser.">
          <button type="button" className="kw-btn kw-btn-primary w-full" onClick={() => open('/login')}>
            Log in
          </button>
        </Message>
      )}

      {phase.kind === 'error' && (
        <Message title="Can’t connect" body={phase.message}>
          <button type="button" className="kw-btn kw-btn-secondary w-full" onClick={() => chrome.runtime.openOptionsPage()}>
            Check settings
          </button>
        </Message>
      )}

      {phase.kind === 'saved' && (
        <div role="status" className="flex flex-col items-center gap-3 py-4 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-accent-soft text-2xl text-accent" aria-hidden="true">
            ✓
          </span>
          <p className="text-base font-semibold">{phase.duplicate ? 'Saved again' : 'Saved to KeepWise'}</p>
          <p className="text-xs text-ink-muted">It’ll be read, summarised and tagged in a moment.</p>
          <button type="button" className="kw-btn kw-btn-secondary" onClick={() => open(`/app/items/${phase.item.id}`)}>
            Open in KeepWise
          </button>
        </div>
      )}

      {phase.kind === 'ready' && page && (
        <form onSubmit={save} className="flex flex-col gap-3">
          {server === 'slow' && (
            <p role="status" className="rounded-lg bg-sunken p-2 text-xs text-ink-muted">
              Waking up the KeepWise server… You can fill this in and press Save now — it will finish even if you close this window.
            </p>
          )}
          {server === 'unreachable' && (
            <p role="status" className="rounded-lg bg-sunken p-2 text-xs text-ink-muted">
              Can’t reach KeepWise right now. Saving will keep trying for about a minute.{' '}
              <button type="button" className="font-semibold text-accent underline" onClick={() => chrome.runtime.openOptionsPage()}>
                Check settings
              </button>
            </p>
          )}
          <div className="flex items-center gap-2 rounded-lg bg-sunken p-2">
            {page.favicon ? <img src={page.favicon} alt="" className="size-4 shrink-0" /> : null}
            <span className="truncate text-xs text-ink-muted" title={page.url}>
              {page.url.replace(/^https?:\/\/(www\.)?/, '')}
            </span>
          </div>

          {duplicates.length > 0 && !asQuote && (
            <p className="rounded-lg border border-accent/40 bg-accent-soft p-2 text-xs">
              You saved this {duplicates.length === 1 ? 'before' : `${duplicates.length} times before`}.{' '}
              <button type="button" className="font-semibold text-accent underline" onClick={() => open(`/app/items/${duplicates[0]!.id}`)}>
                Open it
              </button>
            </p>
          )}

          {page.selection && (
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-line p-2 text-xs">
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--kw-accent)]" checked={asQuote} onChange={(e) => setAsQuote(e.target.checked)} />
              <span>
                Save the highlighted text as a quote
                <span className="mt-1 line-clamp-2 block text-ink-muted">“{page.selection}”</span>
              </span>
            </label>
          )}

          <div>
            <label htmlFor="kw-title" className="kw-label">
              Title
            </label>
            <input id="kw-title" className="kw-input" value={title} maxLength={500} onChange={(e) => setTitle(e.target.value)} />
          </div>

          <div>
            <label htmlFor="kw-collection" className="kw-label">
              Collection
            </label>
            <select id="kw-collection" className="kw-input" value={collectionId} onChange={(e) => setCollectionId(e.target.value)}>
              <option value="">No collection</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.emoji ? `${c.emoji} ` : ''}
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="kw-tags" className="kw-label">
              Tags <span className="font-normal text-ink-faint">(comma separated — AI adds more)</span>
            </label>
            <input id="kw-tags" className="kw-input" value={tags} placeholder="reading, work" onChange={(e) => setTags(e.target.value)} />
          </div>

          <div>
            <label htmlFor="kw-note" className="kw-label">
              Note
            </label>
            <textarea
              id="kw-note"
              className="kw-input min-h-16 resize-y"
              value={note}
              maxLength={20_000}
              placeholder="Why are you saving this?"
              onChange={(e) => setNote(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.currentTarget.form?.requestSubmit();
              }}
            />
          </div>

          {saveError && (
            <p role="alert" className="text-xs font-medium text-danger">
              {saveError}
            </p>
          )}
          <button type="submit" className="kw-btn kw-btn-primary w-full" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          {saving && slowSave && (
            <p role="status" className="-mt-1 text-center text-xs text-ink-muted">
              Still saving — you can close this window. The ✓ on the KeepWise icon confirms it.
            </p>
          )}
        </form>
      )}
    </main>
  );
}

function Message({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-2 text-center">
      <p className="text-base font-semibold">{title}</p>
      <p className="text-xs text-ink-muted">{body}</p>
      {children}
    </div>
  );
}
