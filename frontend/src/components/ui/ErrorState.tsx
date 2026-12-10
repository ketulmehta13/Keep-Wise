import { AlertTriangle, RotateCw, WifiOff } from 'lucide-react';
import { useOnline } from '@/lib/offline/sync';
import { EmptyState } from './EmptyState';
import { Button } from './Button';

interface ErrorStateProps {
  /** What failed, in the user's words: "Couldn’t load your library". */
  title: string;
  error?: Error | null;
  onRetry: () => void;
  retrying?: boolean;
}

/** Friendly failure message with a Retry button; explains when the cause is being offline. */
export function ErrorState({ title, error, onRetry, retrying }: ErrorStateProps) {
  const online = useOnline();
  return (
    <div role="alert">
      <EmptyState
        icon={online ? AlertTriangle : WifiOff}
        title={title}
        description={
          online
            ? (error?.message ?? 'Something went wrong on our side.') + ' Your saved items are safe.'
            : 'You’re offline. Reconnect and try again — your saved items are safe.'
        }
        action={
          <Button variant="secondary" onClick={onRetry} loading={retrying}>
            <RotateCw className="size-4" aria-hidden="true" /> Try again
          </Button>
        }
      />
    </div>
  );
}
