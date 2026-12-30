import { useCallback, useEffect, useState } from 'react';
import type { ProxyMode } from './types';

export type SearchProvider = 'syrtis' | 'yahoo';

export const SEARCH_PROVIDER_STORAGE_KEY = 'syrtis.search.provider';
export const IFRAME_MODE_ENABLED_STORAGE_KEY = 'syrtis.mode.iframe.enabled';
export const DEFAULT_MODE_STORAGE_KEY = 'syrtis.mode.default';

const SEARCH_PROVIDER_EVENT = 'syrtis:search-provider-change';
const IFRAME_MODE_ENABLED_EVENT = 'syrtis:iframe-mode-enabled-change';
const DEFAULT_MODE_EVENT = 'syrtis:default-mode-change';

export const DEFAULT_SEARCH_PROVIDER: SearchProvider = 'syrtis';
export const DEFAULT_IFRAME_MODE_ENABLED = false;
export const DEFAULT_PROXY_MODE: ProxyMode = 'browser';

const BASE_PROXY_MODES: ProxyMode[] = ['browser', 'browser_plus', 'headless', 'html'];

export function isValidSearchProvider(value: unknown): value is SearchProvider {
  return value === 'syrtis' || value === 'yahoo';
}

export function isValidProxyMode(value: unknown): value is ProxyMode {
  return (
    value === 'browser' ||
    value === 'browser_plus' ||
    value === 'headless' ||
    value === 'html' ||
    value === 'iframe'
  );
}

export function getAvailableProxyModes(iframeEnabled: boolean): ProxyMode[] {
  return iframeEnabled ? [...BASE_PROXY_MODES, 'iframe'] : [...BASE_PROXY_MODES];
}

export function getEffectiveDefaultMode(
  savedDefault: ProxyMode,
  iframeEnabled: boolean
): ProxyMode {
  if (savedDefault === 'iframe' && !iframeEnabled) {
    return DEFAULT_PROXY_MODE;
  }
  return isValidProxyMode(savedDefault) ? savedDefault : DEFAULT_PROXY_MODE;
}

export function loadSavedSearchProvider(): SearchProvider {
  try {
    const saved = window.localStorage.getItem(SEARCH_PROVIDER_STORAGE_KEY);
    if (isValidSearchProvider(saved)) return saved;
  } catch {
    // Ignore storage access errors.
  }
  return DEFAULT_SEARCH_PROVIDER;
}

export function saveSearchProvider(provider: SearchProvider): void {
  const safe: SearchProvider = isValidSearchProvider(provider)
    ? provider
    : DEFAULT_SEARCH_PROVIDER;
  try {
    window.localStorage.setItem(SEARCH_PROVIDER_STORAGE_KEY, safe);
  } catch {
    // Ignore storage access errors.
  }
  try {
    window.dispatchEvent(new CustomEvent<SearchProvider>(SEARCH_PROVIDER_EVENT, { detail: safe }));
  } catch {
    // Ignore event dispatch errors outside browser environments.
  }
}

export function useSearchProvider(): [SearchProvider, (next: SearchProvider) => void] {
  const [provider, setProviderState] = useState<SearchProvider>(() => loadSavedSearchProvider());

  useEffect(() => {
    const sync = () => setProviderState(loadSavedSearchProvider());
    const onCustom = (event: Event) => {
      const next = (event as CustomEvent<SearchProvider>).detail;
      if (isValidSearchProvider(next)) setProviderState(next);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === SEARCH_PROVIDER_STORAGE_KEY || event.key === null) {
        setProviderState(
          isValidSearchProvider(event.newValue) ? event.newValue : DEFAULT_SEARCH_PROVIDER
        );
      }
    };
    window.addEventListener(SEARCH_PROVIDER_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener(SEARCH_PROVIDER_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', sync);
    };
  }, []);

  const setProvider = useCallback((next: SearchProvider) => {
    const safe: SearchProvider = isValidSearchProvider(next) ? next : DEFAULT_SEARCH_PROVIDER;
    setProviderState(safe);
    saveSearchProvider(safe);
  }, []);

  return [provider, setProvider];
}

export function loadSavedIframeModeEnabled(): boolean {
  try {
    const saved = window.localStorage.getItem(IFRAME_MODE_ENABLED_STORAGE_KEY);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
  } catch {
    // Ignore storage access errors.
  }
  return DEFAULT_IFRAME_MODE_ENABLED;
}

export function saveIframeModeEnabled(enabled: boolean): void {
  const safe = Boolean(enabled);
  try {
    window.localStorage.setItem(IFRAME_MODE_ENABLED_STORAGE_KEY, safe ? 'true' : 'false');
  } catch {
    // Ignore storage access errors.
  }
  if (!safe && loadSavedDefaultProxyMode() === 'iframe') {
    saveDefaultProxyMode(DEFAULT_PROXY_MODE);
  }
  try {
    window.dispatchEvent(new CustomEvent<boolean>(IFRAME_MODE_ENABLED_EVENT, { detail: safe }));
  } catch {
    // Ignore event dispatch errors outside browser environments.
  }
}

export function useIframeModeEnabled(): [boolean, (next: boolean) => void] {
  const [enabled, setEnabledState] = useState<boolean>(() => loadSavedIframeModeEnabled());

  useEffect(() => {
    const sync = () => setEnabledState(loadSavedIframeModeEnabled());
    const onCustom = (event: Event) => {
      const next = (event as CustomEvent<boolean>).detail;
      if (typeof next === 'boolean') setEnabledState(next);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === IFRAME_MODE_ENABLED_STORAGE_KEY || event.key === null) {
        setEnabledState(event.newValue === 'true');
      }
    };
    window.addEventListener(IFRAME_MODE_ENABLED_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener(IFRAME_MODE_ENABLED_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', sync);
    };
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    const safe = Boolean(next);
    setEnabledState(safe);
    saveIframeModeEnabled(safe);
  }, []);

  return [enabled, setEnabled];
}

export function loadSavedDefaultProxyMode(): ProxyMode {
  try {
    const saved = window.localStorage.getItem(DEFAULT_MODE_STORAGE_KEY);
    if (isValidProxyMode(saved)) return saved;
  } catch {
    // Ignore storage access errors.
  }
  return DEFAULT_PROXY_MODE;
}

export function saveDefaultProxyMode(mode: ProxyMode): void {
  const safe: ProxyMode = isValidProxyMode(mode) ? mode : DEFAULT_PROXY_MODE;
  const iframeEnabled = loadSavedIframeModeEnabled();
  const effective = getEffectiveDefaultMode(safe, iframeEnabled);
  try {
    window.localStorage.setItem(DEFAULT_MODE_STORAGE_KEY, effective);
  } catch {
    // Ignore storage access errors.
  }
  try {
    window.dispatchEvent(new CustomEvent<ProxyMode>(DEFAULT_MODE_EVENT, { detail: effective }));
  } catch {
    // Ignore event dispatch errors outside browser environments.
  }
}

export function useDefaultProxyMode(): [ProxyMode, (next: ProxyMode) => void] {
  const [defaultMode, setDefaultModeState] = useState<ProxyMode>(() =>
    getEffectiveDefaultMode(loadSavedDefaultProxyMode(), loadSavedIframeModeEnabled())
  );

  useEffect(() => {
    const sync = () =>
      setDefaultModeState(
        getEffectiveDefaultMode(loadSavedDefaultProxyMode(), loadSavedIframeModeEnabled())
      );
    const onCustom = (event: Event) => {
      const next = (event as CustomEvent<ProxyMode>).detail;
      if (isValidProxyMode(next)) {
        setDefaultModeState(getEffectiveDefaultMode(next, loadSavedIframeModeEnabled()));
      }
    };
    const onIframeChange = () => sync();
    const onStorage = (event: StorageEvent) => {
      if (
        event.key === DEFAULT_MODE_STORAGE_KEY ||
        event.key === IFRAME_MODE_ENABLED_STORAGE_KEY ||
        event.key === null
      ) {
        sync();
      }
    };
    window.addEventListener(DEFAULT_MODE_EVENT, onCustom);
    window.addEventListener(IFRAME_MODE_ENABLED_EVENT, onIframeChange);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener(DEFAULT_MODE_EVENT, onCustom);
      window.removeEventListener(IFRAME_MODE_ENABLED_EVENT, onIframeChange);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', sync);
    };
  }, []);

  const setDefaultMode = useCallback((next: ProxyMode) => {
    const effective = getEffectiveDefaultMode(next, loadSavedIframeModeEnabled());
    setDefaultModeState(effective);
    saveDefaultProxyMode(effective);
  }, []);

  return [defaultMode, setDefaultMode];
}
