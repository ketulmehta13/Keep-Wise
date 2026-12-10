import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Search, Sparkles } from 'lucide-react';
import { PageTransition } from '@/components/layout/PageTransition';
import { Button } from '@/components/ui/Button';
import type { ItemType } from '@/features/items/types';
import { SearchResults } from './SearchResults';
import type { SearchMode } from './api';

const EXAMPLES = ['how do I remember what I read', 'recipes from last week', 'articles about saving money', 'videos I saved this month'];
const MODES: SearchMode[] = ['hybrid', 'keyword', 'semantic'];

/** Search across the whole library — by exact words and by meaning. */
export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q')?.trim() ?? '';
  const rawMode = params.get('mode') as SearchMode | null;
  const mode: SearchMode = rawMode && MODES.includes(rawMode) ? rawMode : 'hybrid';

  const [value, setValue] = useState(q);
  const [lastQ, setLastQ] = useState(q);
  if (q !== lastQ) {
    setLastQ(q);
    setValue(q);
  }

  const setParam = useCallback(
    (key: string, val: string | null) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (val) next.set(key, val);
          else next.delete(key);
          return next;
        },
        { replace: key !== 'q' },
      ),
    [setParams],
  );

  return (
    <PageTransition>
      <header className="mb-6">
        <h1 className="text-3xl font-semibold sm:text-4xl">Search</h1>
        <p className="mt-1 text-sm text-ink-muted">Describe what you remember — KeepWise matches by meaning as well as words.</p>
      </header>

      <form
        role="search"
        aria-label="Search your library"
        className="mb-8 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setParam('q', value.trim() || null);
        }}
      >
        <div className="relative min-w-0 flex-1">
          <label htmlFor="search-page-input" className="sr-only">
            Search your library
          </label>
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
          <input
            id="search-page-input"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            // Empty page: the search box is the only thing to do here.
            autoFocus={!q}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="e.g. that article about sleep from last month"
            className="h-12 w-full rounded-xl border border-line bg-surface pl-11 pr-3 text-base text-ink shadow-sm placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
          />
        </div>
        <Button type="submit" size="lg" className="shrink-0 px-5">
          Search
        </Button>
      </form>

      {q ? (
        <SearchResults
          filters={{
            q,
            type: (params.get('type') as ItemType | null) ?? undefined,
            tag: params.get('tag') ?? undefined,
          }}
          mode={mode}
          setParam={setParam}
        />
      ) : (
        <section aria-labelledby="search-tips" className="rounded-2xl border border-dashed border-line px-6 py-12 text-center">
          <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent">
            <Sparkles className="size-7" aria-hidden="true" />
          </div>
          <h2 id="search-tips" className="text-xl font-semibold">
            Find anything you’ve saved
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-muted">
            You don’t need the exact title. Try a topic, a question, or a time like “last week”.
          </p>
          <ul className="mx-auto mt-6 flex max-w-xl flex-wrap justify-center gap-2">
            {EXAMPLES.map((ex) => (
              <li key={ex}>
                <button
                  type="button"
                  onClick={() => setParam('q', ex)}
                  className="min-h-10 rounded-full border border-line bg-surface px-4 py-2 text-sm hover:border-accent/50 hover:bg-sunken pointer-coarse:min-h-11"
                >
                  {ex}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </PageTransition>
  );
}
