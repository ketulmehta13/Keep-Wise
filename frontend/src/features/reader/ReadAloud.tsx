import { Headphones, Pause, Play, Square } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { ReadAloudControl } from './useReadAloud';

/** The "Listen" button for the reader toolbar. */
export function ListenButton({ control }: { control: ReadAloudControl }) {
  if (!control.supported) return null;
  const active = control.status !== 'idle';
  return (
    <Button
      variant="secondary"
      size="sm"
      className="h-10"
      onClick={active ? control.stop : control.play}
      aria-pressed={active}
      title={active ? 'Stop reading aloud' : 'Read this aloud'}
    >
      {active ? <Square className="size-4" aria-hidden="true" /> : <Headphones className="size-4" aria-hidden="true" />}
      <span className="hidden sm:inline">{active ? 'Stop' : 'Listen'}</span>
    </Button>
  );
}

/** Floating controls while reading aloud. */
export function ReadAloudBar({ control, hidden }: { control: ReadAloudControl; hidden?: boolean }) {
  if (control.status === 'idle' || hidden) return null;
  const playing = control.status === 'playing';
  return (
    <div
      role="region"
      aria-label="Read aloud"
      className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] max-lg:bottom-16"
    >
      <div className="flex items-center gap-1 rounded-2xl border border-line bg-surface p-1.5 shadow-xl">
        <Button variant="ghost" size="icon" className="size-11" onClick={playing ? control.pause : control.play} aria-label={playing ? 'Pause' : 'Resume'}>
          {playing ? <Pause className="size-5" aria-hidden="true" /> : <Play className="size-5" aria-hidden="true" />}
        </Button>
        <span className="px-1 text-sm text-ink-muted" aria-live="polite">
          {playing ? 'Reading aloud' : 'Paused'}
        </span>
        <Button variant="ghost" size="sm" className="h-11 min-w-14 tabular-nums" onClick={control.cycleRate} aria-label={`Speed ${control.rate}×, change speed`}>
          {control.rate}×
        </Button>
        <Button variant="ghost" size="icon" className="size-11" onClick={control.stop} aria-label="Stop">
          <Square className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
