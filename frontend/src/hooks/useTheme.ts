import { useEffect } from 'react';
const THEME_STORAGE_KEY = 'empiricml_studio_theme';
export function useTheme() {
  const theme = 'dark' as const;

  useEffect(() => {
    document.documentElement.classList.add('dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    } catch {
      // ignore
    }
  }, []);

  const toggleTheme = () => {};

  return { theme, toggleTheme };
}
