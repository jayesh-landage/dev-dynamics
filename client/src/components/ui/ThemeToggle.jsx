import { Monitor, Moon, Sun } from 'lucide-react';
import { useThemeStore } from '../../store/themeStore.js';
import { Tooltip } from './Tooltip.jsx';

export function ThemeToggle() {
  const theme = useThemeStore((state) => state.theme);
  const cycleTheme = useThemeStore((state) => state.cycleTheme);

  const label =
    theme === 'light' ? 'Theme: Light' : theme === 'system' ? 'Theme: System' : 'Theme: Dark';

  return (
    <Tooltip content={`${label} (click to switch)`} position="bottom">
      <button
        type="button"
        onClick={cycleTheme}
        aria-label={label}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-strong bg-surface text-content-muted hover:bg-hover hover:text-content transition-colors"
      >
        {theme === 'light' ? (
          <Sun className="h-4 w-4 text-amber-500" aria-hidden="true" />
        ) : theme === 'system' ? (
          <Monitor className="h-4 w-4 text-indigo-400" aria-hidden="true" />
        ) : (
          <Moon className="h-4 w-4 text-indigo-400" aria-hidden="true" />
        )}
      </button>
    </Tooltip>
  );
}
