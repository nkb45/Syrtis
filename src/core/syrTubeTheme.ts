import { useCallback, useEffect, useState } from 'react';

export type SyrTubeTheme = 'syrtis' | 'youtube';

export const SYRTUBE_THEME_STORAGE_KEY = 'syrtis.syrtube.theme';
const SYRTUBE_THEME_EVENT = 'syrtis:syrtube-theme-change';

export const DEFAULT_SYRTUBE_THEME: SyrTubeTheme = 'syrtis';

export function isValidSyrTubeTheme(value: unknown): value is SyrTubeTheme {
  return value === 'syrtis' || value === 'youtube';
}

export function loadSavedSyrTubeTheme(): SyrTubeTheme {
  try {
    const saved = window.localStorage.getItem(SYRTUBE_THEME_STORAGE_KEY);
    if (isValidSyrTubeTheme(saved)) return saved;
  } catch {
    // Ignore storage access errors.
  }
  return DEFAULT_SYRTUBE_THEME;
}

export function saveSyrTubeTheme(theme: SyrTubeTheme): void {
  const safeTheme: SyrTubeTheme = isValidSyrTubeTheme(theme) ? theme : DEFAULT_SYRTUBE_THEME;
  try {
    window.localStorage.setItem(SYRTUBE_THEME_STORAGE_KEY, safeTheme);
  } catch {
    // Ignore storage access errors.
  }
  try {
    window.dispatchEvent(new CustomEvent<SyrTubeTheme>(SYRTUBE_THEME_EVENT, { detail: safeTheme }));
  } catch {
    // Ignore event dispatch errors outside browser environments.
  }
}

export function useSyrTubeTheme(): [SyrTubeTheme, (next: SyrTubeTheme) => void] {
  const [theme, setThemeState] = useState<SyrTubeTheme>(() => loadSavedSyrTubeTheme());

  useEffect(() => {
    const syncFromStorage = () => {
      setThemeState(loadSavedSyrTubeTheme());
    };
    const onCustomEvent = (event: Event) => {
      const next = (event as CustomEvent<SyrTubeTheme>).detail;
      if (isValidSyrTubeTheme(next)) {
        setThemeState(next);
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === SYRTUBE_THEME_STORAGE_KEY || event.key === null) {
        setThemeState(isValidSyrTubeTheme(event.newValue) ? event.newValue : DEFAULT_SYRTUBE_THEME);
      }
    };
    window.addEventListener(SYRTUBE_THEME_EVENT, onCustomEvent);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', syncFromStorage);
    return () => {
      window.removeEventListener(SYRTUBE_THEME_EVENT, onCustomEvent);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', syncFromStorage);
    };
  }, []);

  const setTheme = useCallback((next: SyrTubeTheme) => {
    const safeTheme: SyrTubeTheme = isValidSyrTubeTheme(next) ? next : DEFAULT_SYRTUBE_THEME;
    setThemeState(safeTheme);
    saveSyrTubeTheme(safeTheme);
  }, []);

  return [theme, setTheme];
}
