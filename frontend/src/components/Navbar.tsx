import { Settings } from 'lucide-react';
import logoUrl from '../assets/empiricml-logo.svg';

interface Props {
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onNavigateHome: () => void;
  navigationDisabled?: boolean;
}

export function Navbar({ onNavigateHome, navigationDisabled }: Props) {
  return (
    <header className="top-bar sticky top-0 z-30 h-16 flex items-center justify-between px-5 lg:px-8 bg-ink-950/80 backdrop-blur-xl border-b border-ink-700">
      <button
        type="button"
        onClick={onNavigateHome}
        disabled={navigationDisabled}
        className="transition hover:opacity-90 cursor-pointer"
        aria-label="EmpiricML Studio - Torna ai Progetti"
      >
        <img
          src={logoUrl}
          alt="EmpiricML Studio"
          width={132}
          className="h-auto max-w-full"
        />
      </button>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="btn-ghost p-2.5 rounded-lg"
          title="Impostazioni"
          aria-label="Impostazioni"
        >
          <Settings size={18} />
        </button>
      </div>
    </header>
  );
}
