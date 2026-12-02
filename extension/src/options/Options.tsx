import { useEffect, useState, type FormEvent } from 'react';
import { getMe } from '../lib/api';
import { DEFAULT_SETTINGS, getSettings, originPattern, saveSettings, type Settings } from '../lib/settings';

type Status = { kind: 'idle' } | { kind: 'busy' } | { kind: 'ok'; message: string } | { kind: 'error'; message: string };

const BUILT_IN = ['http://localhost:5173/*', 'http://localhost:4000/*'];

/** Extension settings: which KeepWise server to talk to, plus a connection test. */
export function Options() {
  const [form, setForm] = useState<Settings>(DEFAULT_SETTINGS);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  useEffect(() => {
    void getSettings().then(setForm);
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setStatus({ kind: 'busy' });
    const origins = [form.appUrl, form.apiUrl]
      .filter(Boolean)
      .map(originPattern)
      .filter((o): o is string => Boolean(o) && !BUILT_IN.includes(o!));
    if (form.appUrl && !originPattern(form.appUrl)) {
      setStatus({ kind: 'error', message: 'Enter a full address starting with https://' });
      return;
    }
    try {
      // Chrome asks the user once per new KeepWise address.
      if (origins.length && !(await chrome.permissions.request({ origins }))) {
        setStatus({ kind: 'error', message: 'The extension needs permission to reach that address.' });
        return;
      }
      await saveSettings(form);
      const me = await getMe();
      setStatus({ kind: 'ok', message: `Connected as ${me.name} (${me.email}).` });
    } catch (err) {
      setStatus({ kind: 'error', message: `Saved, but couldn’t sign in: ${(err as Error).message}` });
    }
  };

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <div className="mb-8 flex items-center gap-3">
        <img src="icons/icon-48.png" alt="" className="size-10" />
        <h1 className="text-3xl font-semibold">
          Keep<span className="text-accent">Wise</span> extension
        </h1>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-5">
        <div>
          <label htmlFor="appUrl" className="kw-label">
            KeepWise address
          </label>
          <input
            id="appUrl"
            type="url"
            required
            className="kw-input"
            placeholder="https://keepwise.example.com"
            value={form.appUrl}
            onChange={(e) => setForm({ ...form, appUrl: e.target.value })}
          />
          <p className="mt-1 text-xs text-ink-muted">Where you open KeepWise in the browser. For local development: http://localhost:5173</p>
        </div>
        <details>
          <summary className="cursor-pointer text-xs font-medium text-ink-muted">Advanced</summary>
          <div className="mt-3">
            <label htmlFor="apiUrl" className="kw-label">
              API address (optional)
            </label>
            <input
              id="apiUrl"
              type="url"
              className="kw-input"
              placeholder="https://api.keepwise.example.com/api"
              value={form.apiUrl}
              onChange={(e) => setForm({ ...form, apiUrl: e.target.value })}
            />
            <p className="mt-1 text-xs text-ink-muted">Only if the API runs on a different domain. Leave empty to use “KeepWise address/api”.</p>
          </div>
        </details>

        {status.kind === 'ok' && (
          <p role="status" className="rounded-lg bg-accent-soft p-3 text-sm">
            ✓ {status.message}
          </p>
        )}
        {status.kind === 'error' && (
          <p role="alert" className="text-sm font-medium text-danger">
            {status.message}
          </p>
        )}
        <button type="submit" className="kw-btn kw-btn-primary self-start" disabled={status.kind === 'busy'}>
          {status.kind === 'busy' ? 'Checking…' : 'Save & test connection'}
        </button>
      </form>

      <section className="mt-8 rounded-2xl border border-line bg-surface p-5">
        <h2 className="mb-3 text-lg font-semibold">How to save</h2>
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-ink-muted">
          <li>
            Click the toolbar button, or press <kbd className="rounded border border-line px-1">Alt</kbd>+<kbd className="rounded border border-line px-1">Shift</kbd>+
            <kbd className="rounded border border-line px-1">K</kbd>, to save with a collection, tags and a note.
          </li>
          <li>
            <kbd className="rounded border border-line px-1">Alt</kbd>+<kbd className="rounded border border-line px-1">Shift</kbd>+
            <kbd className="rounded border border-line px-1">S</kbd> saves the current page instantly.
          </li>
          <li>Right-click a page, link, image or highlighted text → “Save … to KeepWise”.</li>
          <li>Highlight text before opening the popup to save it as a quote.</li>
        </ul>
        <button type="button" className="kw-btn kw-btn-secondary mt-4" onClick={() => void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })}>
          Change keyboard shortcuts
        </button>
      </section>
    </main>
  );
}
