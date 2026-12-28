import { useCallback, useEffect, useState } from 'react';

export type UiLang = 'en' | 'ja';

const UI_LANG_STORAGE_KEY = 'syrtis.ui.lang';
const UI_LANG_EVENT = 'syrtis:ui-lang-change';

export function loadSavedUiLang(): UiLang {
  try {
    const saved = window.localStorage.getItem(UI_LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'ja') return saved;
  } catch {
    // Ignore storage access errors.
  }
  return 'en';
}

export function saveUiLang(lang: UiLang): void {
  try {
    window.localStorage.setItem(UI_LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore storage access errors.
  }
  try {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
    window.dispatchEvent(new CustomEvent<UiLang>(UI_LANG_EVENT, { detail: lang }));
  } catch {
    // Ignore event dispatch errors outside browser environments.
  }
}

export function useUiLang(): [UiLang, (next: UiLang) => void] {
  const [lang, setLangState] = useState<UiLang>(() => loadSavedUiLang());

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  useEffect(() => {
    const onCustomEvent = (event: Event) => {
      const next = (event as CustomEvent<UiLang>).detail;
      if (next === 'en' || next === 'ja') {
        setLangState(next);
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === UI_LANG_STORAGE_KEY) {
        setLangState(event.newValue === 'ja' ? 'ja' : 'en');
      }
    };
    window.addEventListener(UI_LANG_EVENT, onCustomEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(UI_LANG_EVENT, onCustomEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setLang = useCallback((next: UiLang) => {
    setLangState(next);
    saveUiLang(next);
  }, []);

  return [lang, setLang];
}
