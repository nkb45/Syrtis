const TRANSLUCENT_CHROME_KEY = 'syrtis.chrome.translucent';

export function loadSavedTranslucentChrome(): boolean {
  try {
    const saved = window.localStorage.getItem(TRANSLUCENT_CHROME_KEY);
    if (saved === 'false') return false;
    if (saved === 'true') return true;
  } catch {
    // Ignore storage access errors.
  }
  return true;
}

export function saveTranslucentChrome(enabled: boolean): void {
  try {
    window.localStorage.setItem(TRANSLUCENT_CHROME_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage access errors.
  }
}
