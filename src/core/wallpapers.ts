export interface HomeWallpaper {
  id: string;
  title: string;
  src: string;
  thumbSrc: string;
  objectPosition: string;
  fallbackGradient: string;
  isCustom?: boolean;
}

export const HOME_WALLPAPERS: HomeWallpaper[] = [
  {
    id: 'event-horizon',
    title: 'Event Horizon',
    src: '/assets/wallpapers/event-horizon.webp',
    thumbSrc: '/assets/thumbs/event-horizon.jpg',
    objectPosition: '66% center',
    fallbackGradient: 'linear-gradient(145deg, #040404 0%, #140f0c 58%, #261812 100%)',
  },
  {
    id: 'milky-way',
    title: 'Milky Way',
    src: '/assets/wallpapers/milky-way.webp',
    thumbSrc: '/assets/thumbs/milky-way.jpg',
    objectPosition: 'center center',
    fallbackGradient: 'linear-gradient(145deg, #050712 0%, #101a38 52%, #1d1533 100%)',
  },
  {
    id: 'gorge-waterfall',
    title: 'Gorge Waterfall',
    src: '/assets/wallpapers/gorge-waterfall.webp',
    thumbSrc: '/assets/thumbs/gorge-waterfall.jpg',
    objectPosition: 'center center',
    fallbackGradient: 'linear-gradient(160deg, #0b1c1f 0%, #10323a 52%, #071316 100%)',
  },
  {
    id: 'autumn-lake',
    title: 'Autumn Lake',
    src: '/assets/wallpapers/autumn-lake.webp',
    thumbSrc: '/assets/thumbs/autumn-lake.jpg',
    objectPosition: 'center center',
    fallbackGradient: 'linear-gradient(165deg, #0d324c 0%, #1b3830 55%, #0c1715 100%)',
  },
  {
    id: 'snow-ridge',
    title: 'Snow Ridge',
    src: '/assets/wallpapers/snow-ridge.webp',
    thumbSrc: '/assets/thumbs/snow-ridge.jpg',
    objectPosition: 'center 42%',
    fallbackGradient: 'linear-gradient(165deg, #1b415e 0%, #5a5248 58%, #1e242c 100%)',
  },
  {
    id: 'mirror-peaks',
    title: 'Mirror Peaks',
    src: '/assets/wallpapers/mirror-peaks.webp',
    thumbSrc: '/assets/thumbs/mirror-peaks.jpg',
    objectPosition: 'center center',
    fallbackGradient: 'linear-gradient(180deg, #2b3c4d 0%, #3a4a57 52%, #13212c 100%)',
  },
];

const STORAGE_KEY = 'syrtis.home.wallpaper';
const CUSTOM_STORAGE_KEY = 'syrtis.home.customWallpapers';
const LEGACY_STORAGE_KEY = 'horizon.home.wallpaper';
const LEGACY_CUSTOM_STORAGE_KEY = 'horizon.home.customWallpapers';
const MAX_CUSTOM_WALLPAPERS = 4;
const MAX_FULL_DIMENSION = 1920;
const MAX_THUMB_DIMENSION = 420;

export function loadCustomWallpapers(): HomeWallpaper[] {
  try {
    let raw = window.localStorage.getItem(CUSTOM_STORAGE_KEY);
    if (!raw) {
      raw = window.localStorage.getItem(LEGACY_CUSTOM_STORAGE_KEY);
      if (raw) {
        window.localStorage.setItem(CUSTOM_STORAGE_KEY, raw);
        window.localStorage.removeItem(LEGACY_CUSTOM_STORAGE_KEY);
      }
    }
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is HomeWallpaper =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.title === 'string' &&
          typeof item.src === 'string' &&
          typeof item.thumbSrc === 'string'
      )
      .map((item) => ({
        ...item,
        objectPosition: item.objectPosition || 'center center',
        fallbackGradient:
          item.fallbackGradient || 'linear-gradient(160deg, #10141c 0%, #1b2230 55%, #090b0f 100%)',
        isCustom: true,
      }));
  } catch {
    return [];
  }
}

export function saveCustomWallpapers(items: HomeWallpaper[]): void {
  const sanitized = items.slice(0, MAX_CUSTOM_WALLPAPERS);
  window.localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(sanitized));
}

export function removeCustomWallpaper(id: string): HomeWallpaper[] {
  const next = loadCustomWallpapers().filter((item) => item.id !== id);
  try {
    saveCustomWallpapers(next);
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function loadSavedWallpaperId(): string {
  try {
    let saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) {
      saved = window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (saved) {
        window.localStorage.setItem(STORAGE_KEY, saved);
        window.localStorage.removeItem(LEGACY_STORAGE_KEY);
      }
    }
    if (saved) {
      const all = [...HOME_WALLPAPERS, ...loadCustomWallpapers()];
      if (all.some((item) => item.id === saved)) {
        return saved;
      }
    }
  } catch {
    // Ignore storage access errors in restricted browsing contexts
  }
  return HOME_WALLPAPERS[0].id;
}

export function saveWallpaperId(id: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Ignore storage access errors
  }
}

function renderScaledDataUrl(
  img: HTMLImageElement,
  maxDimension: number,
  quality: number
): string {
  const srcWidth = img.naturalWidth || img.width || 1;
  const srcHeight = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing is unavailable in this browser.');
  }
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const webp = canvas.toDataURL('image/webp', quality);
  if (webp.startsWith('data:image/webp')) {
    return webp;
  }
  return canvas.toDataURL('image/jpeg', quality);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode the selected image file.'));
    img.src = src;
  });
}

function formatWallpaperTitle(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  if (!base) return 'Custom Wallpaper';
  return base.slice(0, 32);
}

export async function createCustomWallpaperFromFile(
  file: File
): Promise<{ wallpaper: HomeWallpaper; allCustom: HomeWallpaper[] }> {
  const isImageMime = file.type.startsWith('image/');
  const isImageExt = /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(file.name);
  if (!isImageMime && !isImageExt) {
    throw new Error('Please choose a valid image file.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const fullSrc = renderScaledDataUrl(img, MAX_FULL_DIMENSION, 0.84);
    const thumbSrc = renderScaledDataUrl(img, MAX_THUMB_DIMENSION, 0.76);

    const wallpaper: HomeWallpaper = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: formatWallpaperTitle(file.name),
      src: fullSrc,
      thumbSrc,
      objectPosition: 'center center',
      fallbackGradient: 'linear-gradient(160deg, #10141c 0%, #1b2230 55%, #090b0f 100%)',
      isCustom: true,
    };

    const existing = loadCustomWallpapers();
    let nextCustom = [...existing, wallpaper].slice(-MAX_CUSTOM_WALLPAPERS);

    try {
      saveCustomWallpapers(nextCustom);
    } catch {
      // Retry keeping only the newest custom wallpaper if localStorage quota is tight
      nextCustom = [wallpaper];
      try {
        saveCustomWallpapers(nextCustom);
      } catch {
        throw new Error('Image is too large for browser storage. Try a smaller image.');
      }
    }

    return { wallpaper, allCustom: nextCustom };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
