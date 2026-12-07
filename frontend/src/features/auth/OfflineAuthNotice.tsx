import { WifiOff } from 'lucide-react';
import { useOnline } from '@/lib/offline/sync';

/**
 * Sign-in and sign-up need the server. Someone who has used KeepWise on this device never lands
 * here offline (the app opens for the last account), so this only explains the wait.
 */
export function OfflineAuthNotice({ action }: { action: string }) {
  const online = useOnline();
  if (online) return null;

  return (
    <div role="status" className="flex gap-3 rounded-lg border border-line bg-sunken px-3 py-2.5 text-sm">
      <WifiOff className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden="true" />
      <p>
        <span className="font-medium">You’re offline.</span> {action} needs an internet connection. This page will be ready as soon as
        you’re back online.
      </p>
    </div>
  );
}
