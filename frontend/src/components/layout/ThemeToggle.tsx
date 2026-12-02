import { Moon, Sun } from 'lucide-react';
import { useThemeStore } from '@/stores/theme.store';

/** Switches between light and dark. Shows the icon of the mode you'll switch to. */
export function ThemeToggle() {
  const mode = useThemeStore((s) => s.mode);
  const toggle = useThemeStore((s) => s.toggle);
  const next = mode === 'dark' ? 'light' : 'dark';
  const Icon = next === 'dark' ? Moon : Sun;

  return (
    <button
      type="button"
      onClick={toggle}
      className="grid size-11 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-sunken hover:text-ink"
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
    >
      <Icon className="size-5" aria-hidden="true" />
    </button>
  );
}
