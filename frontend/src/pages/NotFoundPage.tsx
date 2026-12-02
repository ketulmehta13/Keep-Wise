import { Link } from 'react-router';
import { buttonClasses } from '@/components/ui/Button';

export default function NotFoundPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-paper px-4 text-center">
      <div>
        <p className="font-display text-7xl font-semibold text-accent">404</p>
        <h1 className="mt-4 text-2xl font-semibold">This page wandered off</h1>
        <p className="mt-2 text-ink-muted">We couldn’t find what you were looking for.</p>
        <Link to="/" className={buttonClasses('primary', 'md', 'mt-8')}>
          Back home
        </Link>
      </div>
    </main>
  );
}
