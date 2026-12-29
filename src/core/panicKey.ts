export type PanicAction = 'redirect' | 'wipe_home';

export interface PanicKeyBinding {
  key: string;
  code: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  doubleTap?: boolean;
}

export interface PanicKeyConfig {
  enabled: boolean;
  binding: PanicKeyBinding;
  action: PanicAction;
  redirectUrl: string;
  clearHistory: boolean;
}

export interface PanicUrlPreset {
  id: string;
  label: string;
  url: string;
}

export const PANIC_STORAGE_KEY = 'syrtis.panic.config';
export const PANIC_DOUBLE_TAP_WINDOW_MS = 450;

export function isSettingsPath(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, '');
  return normalized === '/settings';
}

export const PANIC_URL_PRESETS: PanicUrlPreset[] = [
  { id: 'classroom', label: 'Classroom', url: 'https://classroom.google.com/' },
  { id: 'docs', label: 'Docs', url: 'https://docs.google.com/' },
  { id: 'google', label: 'Google', url: 'https://www.google.com/' },
  { id: 'wikipedia', label: 'Wikipedia', url: 'https://en.wikipedia.org/' },
];

export const DEFAULT_PANIC_CONFIG: PanicKeyConfig = {
  enabled: true,
  binding: {
    key: 'x',
    code: 'KeyX',
    ctrlKey: true,
    shiftKey: true,
    altKey: false,
    metaKey: false,
    doubleTap: false,
  },
  action: 'redirect',
  redirectUrl: 'https://classroom.google.com/',
  clearHistory: false,
};

const MODIFIER_KEYS = new Set([
  'Control',
  'Shift',
  'Alt',
  'Meta',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'OS',
]);

export function normalizePanicRedirectUrl(
  raw: string
): { ok: true; url: string } | { ok: false; reason: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, reason: 'Enter a redirect URL.' };
  }
  if (/[\x00-\x1f\x7f]/.test(trimmed)) {
    return { ok: false, reason: 'Invalid characters in URL.' };
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:') ||
    lower.startsWith('blob:') ||
    lower.startsWith('about:')
  ) {
    return { ok: false, reason: 'URL must start with http:// or https://.' };
  }
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, reason: 'HTTP or HTTPS URLs only.' };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, reason: 'Invalid URL.' };
  }
}

export function isFunctionOrEscapeKey(key: string): boolean {
  if (key === 'Escape') return true;
  return /^F([1-9]|1[0-2])$/i.test(key);
}

export function bindingHasModifier(binding: PanicKeyBinding): boolean {
  return Boolean(binding.ctrlKey || binding.altKey || binding.metaKey);
}

export function bindingFromKeyboardEvent(
  ev: {
    key: string;
    code?: string;
    ctrlKey?: boolean;
    shiftKey?: boolean;
    altKey?: boolean;
    metaKey?: boolean;
  },
  doubleTap: boolean = false
): PanicKeyBinding | null {
  if (!ev.key || MODIFIER_KEYS.has(ev.key)) return null;
  if (ev.key === 'Unidentified' || ev.key === 'Process') return null;

  const normalizedKey = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
  return {
    key: normalizedKey,
    code: ev.code || '',
    ctrlKey: Boolean(ev.ctrlKey),
    shiftKey: Boolean(ev.shiftKey),
    altKey: Boolean(ev.altKey),
    metaKey: Boolean(ev.metaKey),
    doubleTap,
  };
}

function formatKeyDisplay(binding: PanicKeyBinding): string {
  if (binding.code && /^Key([A-Z])$/.test(binding.code)) {
    return binding.code.slice(3);
  }
  if (binding.code && /^Digit([0-9])$/.test(binding.code)) {
    return binding.code.slice(5);
  }
  if (binding.key === 'Escape') return 'Esc';
  if (binding.key === ' ') return 'Space';
  if (binding.key === 'Backquote' || binding.code === 'Backquote') return '`';
  return binding.key.length === 1 ? binding.key.toUpperCase() : binding.key;
}

export function formatPanicBinding(binding: PanicKeyBinding): string {
  const parts: string[] = [];
  if (binding.ctrlKey) parts.push('Ctrl');
  if (binding.altKey) parts.push('Alt');
  if (binding.shiftKey) parts.push('Shift');
  if (binding.metaKey) parts.push('Cmd');
  parts.push(formatKeyDisplay(binding));
  const base = parts.join('+');
  return binding.doubleTap ? `${base} ×2` : base;
}

export interface PanicKeyEventLike {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  repeat?: boolean;
}

export function matchesPanicKeyStroke(
  ev: PanicKeyEventLike,
  binding: PanicKeyBinding,
  isEditableTarget: boolean
): boolean {
  if (ev.repeat) return false;
  if (!ev.key || MODIFIER_KEYS.has(ev.key)) return false;

  if (
    Boolean(ev.ctrlKey) !== Boolean(binding.ctrlKey) ||
    Boolean(ev.shiftKey) !== Boolean(binding.shiftKey) ||
    Boolean(ev.altKey) !== Boolean(binding.altKey) ||
    Boolean(ev.metaKey) !== Boolean(binding.metaKey)
  ) {
    return false;
  }

  // Prevent accidental single-key triggers while typing in inputs/forms
  const allowsInsideInput =
    bindingHasModifier(binding) || isFunctionOrEscapeKey(binding.key) || Boolean(binding.doubleTap);
  if (isEditableTarget && !allowsInsideInput) {
    return false;
  }

  if (binding.code && ev.code && ev.code === binding.code) {
    return true;
  }

  const eventKey = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
  const targetKey = binding.key.length === 1 ? binding.key.toLowerCase() : binding.key;
  return eventKey === targetKey;
}

export class PanicTapTracker {
  private lastTapAt: number | null = null;

  reset(): void {
    this.lastTapAt = null;
  }

  handleMatch(doubleTap: boolean, now: number = Date.now()): boolean {
    if (!doubleTap) {
      this.lastTapAt = null;
      return true;
    }
    if (this.lastTapAt !== null && now - this.lastTapAt <= PANIC_DOUBLE_TAP_WINDOW_MS) {
      this.lastTapAt = null;
      return true;
    }
    this.lastTapAt = now;
    return false;
  }
}

export function sanitizePanicConfig(raw: unknown): PanicKeyConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PANIC_CONFIG, binding: { ...DEFAULT_PANIC_CONFIG.binding } };
  }
  const obj = raw as Record<string, unknown>;
  const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_PANIC_CONFIG.enabled;
  const action: PanicAction = obj.action === 'wipe_home' ? 'wipe_home' : 'redirect';
  const clearHistory =
    typeof obj.clearHistory === 'boolean' ? obj.clearHistory : DEFAULT_PANIC_CONFIG.clearHistory;

  const urlCheck =
    typeof obj.redirectUrl === 'string' ? normalizePanicRedirectUrl(obj.redirectUrl) : null;
  const redirectUrl =
    urlCheck && urlCheck.ok ? urlCheck.url : DEFAULT_PANIC_CONFIG.redirectUrl;

  const rawBinding = obj.binding;
  let binding: PanicKeyBinding = { ...DEFAULT_PANIC_CONFIG.binding };
  if (rawBinding && typeof rawBinding === 'object') {
    const b = rawBinding as Record<string, unknown>;
    const key = typeof b.key === 'string' && b.key.trim() ? b.key : DEFAULT_PANIC_CONFIG.binding.key;
    if (!MODIFIER_KEYS.has(key)) {
      binding = {
        key: key.length === 1 ? key.toLowerCase() : key,
        code: typeof b.code === 'string' ? b.code : '',
        ctrlKey: Boolean(b.ctrlKey),
        shiftKey: Boolean(b.shiftKey),
        altKey: Boolean(b.altKey),
        metaKey: Boolean(b.metaKey),
        doubleTap: Boolean(b.doubleTap),
      };
    }
  }

  return {
    enabled,
    binding,
    action,
    redirectUrl,
    clearHistory,
  };
}

export function loadPanicConfig(): PanicKeyConfig {
  try {
    const raw = window.localStorage.getItem(PANIC_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_PANIC_CONFIG, binding: { ...DEFAULT_PANIC_CONFIG.binding } };
    }
    return sanitizePanicConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PANIC_CONFIG, binding: { ...DEFAULT_PANIC_CONFIG.binding } };
  }
}

export function savePanicConfig(config: PanicKeyConfig): void {
  try {
    window.localStorage.setItem(PANIC_STORAGE_KEY, JSON.stringify(sanitizePanicConfig(config)));
  } catch {
    // Ignore storage access errors.
  }
}
