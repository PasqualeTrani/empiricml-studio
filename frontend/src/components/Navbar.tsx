import { Atom, Moon, Sun } from 'lucide-react';

interface Props {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNavigateHome: () => void;
  navigationDisabled?: boolean;
}

export function Navbar({
  theme,
  onToggleTheme,
  onNavigateHome,
  navigationDisabled,
}: Props) {
  return (
    <header className="studio-navbar sticky top-0 z-40 bg-[var(--bg-surface)]/95 backdrop-blur-md border-b border-[var(--border-subtle)] transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand Wordmark (Single text element with atom icon) */}
        <button
          onClick={onNavigateHome}
          disabled={navigationDisabled}
          className="flex items-center gap-2.5 text-left group min-h-[44px] px-2 -ml-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] cursor-pointer"
          aria-label="EmpiricML Studio - Torna ai Progetti"
        >
          <div className="w-9 h-9 rounded-lg bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] group-hover:scale-105 transition-transform shrink-0">
            <Atom
              className="w-5 h-5 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
          </div>
          <span className="text-lg font-bold tracking-tight text-[var(--text-primary)] flex items-center gap-1 font-sans">
            Empiric<span className="text-[var(--accent-primary)]">ML</span>
            <span className="text-[11px] font-mono font-medium text-[var(--text-muted)] ml-1">
              Studio
            </span>
          </span>
        </button>

        {/* Actions: Theme Toggle Button */}
        <div className="flex items-center">
          <button
            type="button"
            onClick={onToggleTheme}
            className="w-11 h-11 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:bg-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] cursor-pointer"
            aria-label={
              theme === 'dark' ? 'Passa al tema chiaro' : 'Passa al tema scuro'
            }
            title={
              theme === 'dark' ? 'Passa al tema chiaro' : 'Passa al tema scuro'
            }
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4 text-slate-700" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
