export interface AboutBlankConfig {
  title: string;
  faviconUrl: string;
  redirectUrl: string;
  autoLaunch: boolean;
}

export const ABOUT_BLANK_STORAGE_KEY = 'syrtis.aboutblank.config.v1';
const LEGACY_ABOUT_BLANK_STORAGE_KEY = 'horizonsrc.aboutblank.config.v1';

export const DEFAULT_ABOUT_BLANK_CONFIG: AboutBlankConfig = {
  title: 'New Tab',
  faviconUrl: '',
  redirectUrl: '',
  autoLaunch: false,
};

export interface LaunchResult {
  ok: boolean;
  reason?: 'popup_blocked' | 'document_unavailable' | 'invalid_redirect';
}

export function isAboutBlankPath(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, '');
  return normalized === '/aboutblank';
}

export function resolveAboutBlankAutoLaunchPath(
  config: Pick<AboutBlankConfig, 'autoLaunch'>
): '/' | '/aboutblank' {
  return config.autoLaunch ? '/' : '/aboutblank';
}

export function normalizeSameOriginPath(rawPath: string | undefined): string {
  const trimmed = (rawPath ?? '/').trim();
  if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/';
  }
  try {
    const parsed = new URL(trimmed, 'https://syrtis.local');
    if (parsed.origin !== 'https://syrtis.local') {
      return '/';
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/';
  }
}

export function isTopLevelWindow(): boolean {
  try {
    return typeof window !== 'undefined' && window.self === window.top;
  } catch {
    return false;
  }
}

export function isInsideAboutBlankWindow(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      window.self !== window.top &&
      window.top?.location.href === 'about:blank'
    );
  } catch {
    return false;
  }
}

export function validateOptionalHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function loadAboutBlankConfig(): AboutBlankConfig {
  try {
    let raw = window.localStorage.getItem(ABOUT_BLANK_STORAGE_KEY);
    if (!raw) {
      raw = window.localStorage.getItem(LEGACY_ABOUT_BLANK_STORAGE_KEY);
      if (raw) {
        window.localStorage.setItem(ABOUT_BLANK_STORAGE_KEY, raw);
        window.localStorage.removeItem(LEGACY_ABOUT_BLANK_STORAGE_KEY);
      }
    }
    if (!raw) return { ...DEFAULT_ABOUT_BLANK_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AboutBlankConfig>;
    return {
      title: typeof parsed.title === 'string' ? parsed.title : DEFAULT_ABOUT_BLANK_CONFIG.title,
      faviconUrl: typeof parsed.faviconUrl === 'string' ? parsed.faviconUrl : '',
      redirectUrl: typeof parsed.redirectUrl === 'string' ? parsed.redirectUrl : '',
      autoLaunch: Boolean(parsed.autoLaunch),
    };
  } catch {
    return { ...DEFAULT_ABOUT_BLANK_CONFIG };
  }
}

export function saveAboutBlankConfig(config: AboutBlankConfig): void {
  try {
    window.localStorage.setItem(ABOUT_BLANK_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function launchAboutBlankCloak(
  config: AboutBlankConfig,
  targetPath: string = '/'
): LaunchResult {
  const validatedRedirect = validateOptionalHttpUrl(config.redirectUrl);
  if (validatedRedirect === null) {
    return { ok: false, reason: 'invalid_redirect' };
  }
  const validatedFavicon = validateOptionalHttpUrl(config.faviconUrl) ?? '';
  const safePath = normalizeSameOriginPath(targetPath);

  const popup = window.open('about:blank', '_blank');
  if (!popup) {
    return { ok: false, reason: 'popup_blocked' };
  }

  try {
    const doc = popup.document;
    doc.title = config.title.trim() || 'about:blank';

    if (doc.head) {
      const existingIcons = doc.head.querySelectorAll('link[rel~="icon"]');
      existingIcons.forEach((node) => node.remove());

      if (validatedFavicon) {
        const iconLink = doc.createElement('link');
        iconLink.rel = 'icon';
        iconLink.href = validatedFavicon;
        doc.head.appendChild(iconLink);
      }

      const viewportMeta = doc.head.querySelector('meta[name="viewport"]');
      if (!viewportMeta) {
        const meta = doc.createElement('meta');
        meta.name = 'viewport';
        meta.content = 'width=device-width, initial-scale=1.0';
        doc.head.appendChild(meta);
      }
    }

    const body = doc.body;
    body.innerHTML = '';
    body.style.margin = '0';
    body.style.padding = '0';
    body.style.overflow = 'hidden';
    body.style.backgroundColor = '#0a0a0c';
    body.style.height = '100vh';
    body.style.width = '100vw';

    const iframe = doc.createElement('iframe');
    iframe.src = `${window.location.origin}${safePath}`;
    iframe.title = config.title.trim() || 'Syrtis';
    iframe.setAttribute(
      'allow',
      'clipboard-read; clipboard-write; fullscreen; autoplay; picture-in-picture'
    );
    iframe.style.position = 'fixed';
    iframe.style.inset = '0';
    iframe.style.width = '100vw';
    iframe.style.height = '100vh';
    iframe.style.border = '0';
    iframe.style.margin = '0';
    iframe.style.padding = '0';
    iframe.style.backgroundColor = '#0a0a0c';

    body.appendChild(iframe);
  } catch {
    return { ok: false, reason: 'document_unavailable' };
  }

  if (validatedRedirect) {
    try {
      window.location.replace(validatedRedirect);
    } catch {
      // If redirect fails, leave the cloaked tab open.
    }
  }

  return { ok: true };
}
