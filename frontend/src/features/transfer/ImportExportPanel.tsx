import { useRef, useState } from 'react';
import { Download, FileUp, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { Button, buttonClasses } from '@/components/ui/Button';
import { api, apiUrl } from '@/lib/api';
import { CollectionSelect } from '@/features/collections/CollectionSelect';
import { invalidateLibrary } from '@/features/items/hooks';

interface ImportReport {
  format: 'bookmarks' | 'csv' | 'json' | 'text';
  found: number;
  imported: number;
  duplicates: number;
  invalid: number;
  collectionsCreated: number;
  truncated: boolean;
}

const FORMAT_NAMES: Record<ImportReport['format'], string> = {
  bookmarks: 'browser bookmarks',
  csv: 'CSV',
  json: 'JSON',
  text: 'text',
};

const EXPORTS = [
  { format: 'json', label: 'Everything (JSON)', hint: 'Full backup: items, notes, collections, highlights' },
  { format: 'csv', label: 'Spreadsheet (CSV)', hint: 'Opens in Excel, Numbers or Google Sheets' },
  { format: 'html', label: 'Browser bookmarks', hint: 'Import into Chrome, Firefox, Safari or Edge' },
  { format: 'markdown', label: 'Highlights (Markdown)', hint: 'For Obsidian, Notion and other notes apps' },
] as const;

/** Import from bookmarks / Pocket / CSV / JSON / text files. */
export function ImportPanel() {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [collectionId, setCollectionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<ImportReport | null>(null);

  const run = async () => {
    if (!file) return;
    setBusy(true);
    setReport(null);
    try {
      const form = new FormData();
      form.set('file', file);
      if (collectionId) form.set('collectionId', collectionId);
      const { report: r } = await api<{ report: ImportReport }>('/import', { method: 'POST', body: form });
      setReport(r);
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
      await invalidateLibrary(qc);
      toast.success(r.imported ? `Importing ${r.imported} ${r.imported === 1 ? 'item' : 'items'}` : 'Nothing new to import');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-muted">
        Bookmarks exported from your browser (.html), Pocket or Instapaper (.csv), a KeepWise backup (.json), or any text file with links. Folders become
        collections and links you already have are skipped.
      </p>
      <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line p-4 text-center focus-within:ring-2 focus-within:ring-accent/40 hover:border-accent/50 hover:bg-sunken">
        <FileUp className="size-6 text-ink-muted" aria-hidden="true" />
        <span className="max-w-full truncate text-sm font-medium">{file ? file.name : 'Choose a file'}</span>
        <span className="text-xs text-ink-faint">.html, .csv, .json, .txt or .md · up to 15 MB</span>
        <input
          ref={inputRef}
          type="file"
          accept=".html,.htm,.csv,.json,.txt,.md,text/html,text/csv,application/json,text/plain"
          className="sr-only"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </label>
      <CollectionSelect label="Put everything in" noneLabel="Keep folders as collections" value={collectionId} onChange={setCollectionId} />
      <Button className="self-start" disabled={!file} loading={busy} onClick={run}>
        <Upload className="size-4" aria-hidden="true" /> Import
      </Button>
      {report && (
        <div role="status" className="rounded-xl border border-line bg-sunken p-4 text-sm">
          <p className="font-medium">
            Found {report.found} in your {FORMAT_NAMES[report.format]} file.
          </p>
          <ul className="mt-1 text-ink-muted">
            <li>{report.imported} imported — they’ll be fetched and tagged in the background</li>
            {report.duplicates > 0 && <li>{report.duplicates} already in your library</li>}
            {report.invalid > 0 && <li>{report.invalid} skipped (not a web link)</li>}
            {report.collectionsCreated > 0 && <li>{report.collectionsCreated} new collections</li>}
            {report.truncated && <li>Only the first 5,000 were imported — split the file to import the rest.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Download your library as JSON, CSV, browser bookmarks or highlights as Markdown. */
export function ExportPanel() {
  return (
    <ul className="grid gap-2">
      {EXPORTS.map((e) => (
        <li key={e.format}>
          <a href={apiUrl(`/export?format=${e.format}`)} download className={buttonClasses('secondary', 'md', 'h-auto min-h-12 w-full justify-start py-2 text-left')}>
            <Download className="size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block">{e.label}</span>
              <span className="block text-xs font-normal text-ink-muted">{e.hint}</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
