import { Archive, BookmarkPlus, Star, type LucideIcon } from 'lucide-react';
import { PageTransition } from '@/components/layout/PageTransition';
import { EmptyState } from '@/components/ui/EmptyState';
import { useMe } from '@/features/auth/hooks';

type View = 'all' | 'favourites' | 'archive';

const VIEWS: Record<View, { title: string; icon: LucideIcon; empty: string; hint: string }> = {
  all: {
    title: 'Library',
    icon: BookmarkPlus,
    empty: 'Nothing saved yet',
    hint: 'Links, notes, screenshots, PDFs and YouTube videos you save will appear here — tagged and summarised for you.',
  },
  favourites: {
    title: 'Favourites',
    icon: Star,
    empty: 'No favourites yet',
    hint: 'Star the things you come back to and they’ll gather here.',
  },
  archive: {
    title: 'Archive',
    icon: Archive,
    empty: 'Archive is empty',
    hint: 'Archived items stay searchable but out of your way.',
  },
};

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export default function LibraryPage({ view = 'all' }: { view?: View }) {
  const { data: user } = useMe();
  const v = VIEWS[view];

  return (
    <PageTransition>
      <header className="mb-8">
        {view === 'all' && user && (
          <p className="text-sm text-ink-muted">
            {greeting()}, {user.name.split(' ')[0]}
          </p>
        )}
        <h1 className="text-3xl font-semibold sm:text-4xl">{v.title}</h1>
      </header>
      <EmptyState icon={v.icon} title={v.empty} description={v.hint} />
    </PageTransition>
  );
}
