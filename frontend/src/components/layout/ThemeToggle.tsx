import { Monitor, Moon, Sun } from 'lucide-react';
import { useThemeStore } from '@/stores/theme.store';
import type { ThemeMode } from '@/types/api';

const NEXT: Record<ThemeMode, ThemeMode> = { light: 'dark', dark: 'system', system: 'light' };
const ICON = { light: Sun, dark: Moon, system: Monitor };
const LABEL = { light: 'Light', dark: 'Dark', system: 'System' };

/** Cycles light → dark → system. The label announces the current mode and what a click does. */
export function ThemeToggle() {
  const mode = useThemeStore((s) => s.mode);
  const setMode = useThemeStore((s) => s.setMode);
  const Icon = ICON[mode];

  return (
    <button
      type="button"
      onClick={() => setMode(NEXT[mode])}
      className="grid size-10 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-sunken hover:text-ink"
      aria-label={`Theme: ${LABEL[mode]}. Switch to ${LABEL[NEXT[mode]]}`}
      title={`Theme: ${LABEL[mode]}`}
    >
      <Icon className="size-5" aria-hidden="true" />
    </button>
  );
}
