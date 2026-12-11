import { Link } from 'react-router';
import { BellRing, BookOpen, Brain, Filter, Share2, Sparkles, type LucideIcon } from 'lucide-react';
import { Logo } from '@/components/layout/Logo';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { buttonClasses } from '@/components/ui/Button';
import { useMe } from '@/features/auth/hooks';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { AnnouncementBar } from '@/components/layout/AnnouncementBar';

const FEATURES: Array<{ icon: LucideIcon; title: string; body: string }> = [
  { icon: Sparkles, title: 'Save anything', body: 'Links, notes, screenshots, PDFs and YouTube videos from one quick-add box.' },
  { icon: Brain, title: 'Organised for you', body: 'AI writes tags, a short summary and a category for every save.' },
  { icon: Filter, title: 'Find it fast', body: 'Filter by type, tag, collection, date or a word to get back to any save.' },
  { icon: BookOpen, title: 'Read and highlight', body: 'A calm reader view with highlights and notes that stay where you put them.' },
  { icon: Share2, title: 'Share with people', body: 'Collections for friends and teams, with owner, editor and viewer roles.' },
  { icon: BellRing, title: 'Never forget', body: 'Old unread saves resurface, plus a weekly digest of what mattered.' },
];

export default function LandingPage() {
  const { data: user } = useMe();

  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <AnnouncementBar className="mx-4 mt-3 sm:mx-8 lg:mx-auto lg:w-full lg:max-w-[calc(72rem-4rem)]" />
      <div className="sticky top-0 z-30 w-full border-b border-line/70 bg-paper/85 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-paper/70">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-3 sm:px-8">
        <Logo />
        <nav aria-label="Account" className="flex items-center gap-2">
          <ThemeToggle />
          {user ? (
            <Link to="/app" className={buttonClasses('primary', 'md')}>
              Open library
            </Link>
          ) : (
            <>
              <Link to="/login" className={buttonClasses('ghost', 'md', 'hidden sm:inline-flex')}>
                Sign in
              </Link>
              <Link to="/register" className={buttonClasses('primary', 'md')}>
                Get started
              </Link>
            </>
          )}
        </nav>
      </header>
      </div>

      <main className="flex-1">
        <section className="mx-auto max-w-4xl px-4 pb-16 pt-14 text-center sm:px-8 sm:pt-24">
          <h1 className="kw-rise text-[2.6rem] font-semibold leading-[1.05] sm:text-6xl lg:text-7xl">
            Save anything.
            <br />
            <span className="italic text-accent">Find it fast.</span>
          </h1>
          <p
            className="kw-rise mx-auto mt-6 max-w-xl text-lg text-ink-muted"
            style={{ animationDelay: '80ms' }}
          >
            KeepWise is a calm home for everything you mean to read, watch or remember — organised by AI, easy to filter,
            and ready when you need it.
          </p>
          <div
            className="kw-rise mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row"
            style={{ animationDelay: '160ms' }}
          >
            <Link to={user ? '/app' : '/register'} className={buttonClasses('primary', 'lg', 'w-full sm:w-auto')}>
              {user ? 'Open your library' : 'Start saving — it’s free'}
            </Link>
            {!user && (
              <Link to="/login" className={buttonClasses('secondary', 'lg', 'w-full sm:w-auto')}>
                I have an account
              </Link>
            )}
          </div>
        </section>

        <section aria-labelledby="features" className="mx-auto max-w-6xl px-4 pb-24 sm:px-8">
          <h2 id="features" className="sr-only">
            Features
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <li key={title} className="rounded-2xl border border-line bg-surface p-6">
                <div className="mb-4 grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
                  <Icon className="size-5" aria-hidden="true" />
                </div>
                <h3 className="text-lg font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm text-ink-muted">{body}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
