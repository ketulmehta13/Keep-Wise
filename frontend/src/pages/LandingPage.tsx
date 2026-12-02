import { Link } from 'react-router';
import { motion } from 'framer-motion';
import { BellRing, Brain, MessageSquareQuote, Search, Share2, Sparkles, type LucideIcon } from 'lucide-react';
import { Logo } from '@/components/layout/Logo';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { buttonClasses } from '@/components/ui/Button';
import { useMe } from '@/features/auth/hooks';

const FEATURES: Array<{ icon: LucideIcon; title: string; body: string }> = [
  { icon: Sparkles, title: 'Save anything', body: 'Links, notes, screenshots, PDFs and YouTube videos from one quick-add box.' },
  { icon: Brain, title: 'Organised for you', body: 'AI writes tags, a short summary and a category for every save.' },
  { icon: Search, title: 'Search by meaning', body: '“That React performance article from last week” finds it.' },
  { icon: MessageSquareQuote, title: 'Ask your library', body: 'Get answers drawn only from what you saved, with citations.' },
  { icon: Share2, title: 'Share with people', body: 'Collections for friends and teams, with owner, editor and viewer roles.' },
  { icon: BellRing, title: 'Never forget', body: 'Old unread saves resurface, plus a weekly digest of what mattered.' },
];

export default function LandingPage() {
  const { data: user } = useMe();

  return (
    <div className="min-h-dvh bg-paper">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-8">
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

      <main>
        <section className="mx-auto max-w-4xl px-4 pb-16 pt-14 text-center sm:px-8 sm:pt-24">
          <motion.h1
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="text-[2.6rem] font-semibold leading-[1.05] sm:text-6xl lg:text-7xl"
          >
            Save anything.
            <br />
            <span className="italic text-accent">Find it by meaning.</span>
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08 }}
            className="mx-auto mt-6 max-w-xl text-lg text-ink-muted"
          >
            KeepWise is a calm home for everything you mean to read, watch or remember — organised by AI, searchable by
            meaning, and ready when you need it.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.16 }}
            className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row"
          >
            <Link to={user ? '/app' : '/register'} className={buttonClasses('primary', 'lg', 'w-full sm:w-auto')}>
              {user ? 'Open your library' : 'Start saving — it’s free'}
            </Link>
            {!user && (
              <Link to="/login" className={buttonClasses('secondary', 'lg', 'w-full sm:w-auto')}>
                I have an account
              </Link>
            )}
          </motion.div>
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

      <footer className="border-t border-line py-8 text-center text-sm text-ink-muted">
        © {new Date().getFullYear()} KeepWise ·{' '}
        <Link to="/privacy" className="hover:text-ink hover:underline">
          Privacy
        </Link>
      </footer>
    </div>
  );
}
