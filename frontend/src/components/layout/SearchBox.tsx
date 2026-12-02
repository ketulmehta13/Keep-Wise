import { useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { Search } from 'lucide-react';
import { useHotkey } from '@/lib/useHotkey';

// Pages that understand ?q=; elsewhere a search goes to the main library.
const SEARCHABLE = /^\/app(\/favourites|\/archive|\/collections\/[^/]+)?$/;

/** Keyword search in the top bar. Press "/" to focus. */
export function SearchBox() {
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);

  const urlQuery = params.get('q') ?? '';
  const [value, setValue] = useState(urlQuery);
  // Keep the box in sync when the query is cleared elsewhere (e.g. filter chip).
  const [lastUrlQuery, setLastUrlQuery] = useState(urlQuery);
  if (urlQuery !== lastUrlQuery) {
    setLastUrlQuery(urlQuery);
    setValue(urlQuery);
  }

  useHotkey('/', () => inputRef.current?.focus());

  return (
    <form
      role="search"
      className="relative w-full max-w-xl"
      onSubmit={(e) => {
        e.preventDefault();
        const q = value.trim();
        const base = SEARCHABLE.test(pathname) ? pathname : '/app';
        const next = new URLSearchParams(SEARCHABLE.test(pathname) ? params : undefined);
        if (q) next.set('q', q);
        else next.delete('q');
        const qs = next.toString();
        navigate(qs ? `${base}?${qs}` : base);
        inputRef.current?.blur();
      }}
    >
      <label htmlFor="global-search" className="sr-only">
        Search your library
      </label>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
      <input
        ref={inputRef}
        id="global-search"
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Search your library"
        className="h-11 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-base text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 sm:text-sm lg:pr-10"
      />
      <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-line px-1.5 font-sans text-xs text-ink-muted lg:block">
        /
      </kbd>
    </form>
  );
}
