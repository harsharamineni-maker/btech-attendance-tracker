import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export const THEME_STORAGE_KEY = 'bunkly_theme';

const VALID_MODES = new Set(['light', 'dark', 'system']);

const ThemeContext = createContext(null);

export function useTheme() {
  return useContext(ThemeContext);
}

function getSystemPrefersDark() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function readStoredThemeMode() {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    return VALID_MODES.has(raw) ? raw : 'light';
  } catch {
    return 'light';
  }
}

export function ThemeProvider({ children }) {
  const [themeMode, setThemeModeState] = useState(readStoredThemeMode);
  const [systemPrefersDark, setSystemPrefersDark] = useState(getSystemPrefersDark);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e) => setSystemPrefersDark(Boolean(e.matches));
    setSystemPrefersDark(Boolean(mql.matches));
    mql.addEventListener?.('change', onChange);
    return () => mql.removeEventListener?.('change', onChange);
  }, []);

  const resolvedTheme =
    themeMode === 'system' ? (systemPrefersDark ? 'dark' : 'light') : themeMode;
  const isDark = resolvedTheme === 'dark';

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = isDark ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isDark ? '#0B0E0A' : '#EAE4D8');
    }
  }, [isDark]);

  const setThemeMode = useCallback((nextMode) => {
    const clean = VALID_MODES.has(nextMode) ? nextMode : 'light';
    setThemeModeState(clean);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, clean);
    } catch {
      // Ignore storage failure
    }
  }, []);

  const toggleTheme = useCallback(() => {
    const currentlyDark =
      themeMode === 'system' ? getSystemPrefersDark() : themeMode === 'dark';
    const next = currentlyDark ? 'light' : 'dark';
    setThemeMode(next);
    return next;
  }, [themeMode, setThemeMode]);

  const value = useMemo(
    () => ({
      themeMode,
      resolvedTheme,
      isDark,
      setThemeMode,
      toggleTheme,
    }),
    [themeMode, resolvedTheme, isDark, setThemeMode, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
