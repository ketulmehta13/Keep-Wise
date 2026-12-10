import { useEffect, useRef } from 'react';
import { Bookmark, Copy, Download, Puzzle } from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonClasses } from '@/components/ui/Button';
import { bookmarkletCode } from '@/lib/clip';

/** "Save from your browser": a bookmarklet to drag to the bookmarks bar, and the Chrome/Edge extension. */
export function BrowserSavePanel() {
  const code = bookmarkletCode(window.location.origin);
  const link = useRef<HTMLAnchorElement>(null);
  // React refuses `javascript:` hrefs, so the bookmarklet's address is set directly.
  useEffect(() => {
    link.current?.setAttribute('href', code);
  }, [code]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success('Bookmarklet copied. Paste it as the address of a new bookmark.');
    } catch {
      toast.error('Couldn’t copy. Drag the button to your bookmarks bar instead.');
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-xl border border-line p-4">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Bookmark className="size-4 text-ink-muted" aria-hidden="true" /> Bookmarklet: works in any desktop browser
        </p>
        <p className="mt-1 text-sm text-ink-muted">
          Drag this button to your bookmarks bar. On any page, click it to save the page, with any text you’ve selected as a note.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <a
            ref={link}
            onClick={(e) => {
              e.preventDefault();
              toast.info('Drag the button to your bookmarks bar, then click it on any page.');
            }}
            className={buttonClasses('primary', 'md', 'cursor-grab active:cursor-grabbing')}
            title="Drag me to your bookmarks bar"
          >
            <Bookmark className="size-4" aria-hidden="true" /> Save to KeepWise
          </a>
          <Button variant="ghost" onClick={() => void copy()}>
            <Copy className="size-4" aria-hidden="true" /> Copy code
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-line p-4">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Puzzle className="size-4 text-ink-muted" aria-hidden="true" /> Extension for Chrome, Edge and Brave
        </p>
        <p className="mt-1 text-sm text-ink-muted">
          Adds a KeepWise button and right-click “Save page / link / image / selection to KeepWise”. Shortcut: Alt+Shift+S.
        </p>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-ink-muted">
          <li>Download the zip below and unzip it.</li>
          <li>
            Open <code className="rounded bg-sunken px-1">chrome://extensions</code> (or <code className="rounded bg-sunken px-1">edge://extensions</code>) and turn on
            Developer mode.
          </li>
          <li>Click “Load unpacked” and choose the unzipped folder.</li>
          <li>Pin KeepWise to the toolbar. Stay signed in to KeepWise in this browser.</li>
        </ol>
        <a href="/downloads/keepwise-extension.zip" download className={buttonClasses('secondary', 'md', 'mt-4')}>
          <Download className="size-4" aria-hidden="true" /> Download extension
        </a>
      </div>
    </div>
  );
}
