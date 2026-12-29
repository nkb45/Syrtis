export interface YouTubeVideoSummary {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  publishedAt: string | null;
  durationSeconds: number | null;
  viewCount: number | null;
  description: string;
  isShort?: boolean;
}

export interface YouTubeVideoDetail extends YouTubeVideoSummary {
  metadataSource: 'data_api' | 'ytdlp' | 'oembed' | 'fallback';
}

export interface YouTubeStatusResponse {
  ok: true;
  searchConfigured: boolean;
  ytdlpAvailable: boolean;
}

export interface YouTubeSearchResponse {
  ok: boolean;
  configured: boolean;
  query: string;
  items: YouTubeVideoSummary[];
  nextPageToken: string | null;
  prevPageToken: string | null;
  error?: string;
}

export interface YouTubeHomeResponse {
  ok: boolean;
  configured: boolean;
  region: string;
  items: YouTubeVideoSummary[];
  error?: string;
}

export interface YouTubeVideoResponse {
  ok: boolean;
  video?: YouTubeVideoDetail;
  error?: string;
}

export type YouTubePlayerEngine = 'ytdlp' | 'iframe';
export type YouTubeStreamQuality = 'best' | '720p' | '480p' | '360p';

export interface YouTubeQualityOption {
  quality: YouTubeStreamQuality;
  label: string;
  mimeType: string;
  height: number | null;
  ext: string;
}

export interface YouTubeMediaResponse {
  ok: boolean;
  available?: boolean;
  code?: string;
  videoId?: string;
  title?: string;
  channelTitle?: string;
  durationSeconds?: number | null;
  qualities?: YouTubeQualityOption[];
  error?: string;
}

const PLAYER_ENGINE_STORAGE_KEY = 'syrtis.youtube.playerEngine';

export function loadSavedYouTubePlayerEngine(): YouTubePlayerEngine | null {
  try {
    const raw = window.localStorage.getItem(PLAYER_ENGINE_STORAGE_KEY);
    if (raw === 'ytdlp' || raw === 'iframe') return raw;
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveYouTubePlayerEngine(engine: YouTubePlayerEngine): void {
  try {
    window.localStorage.setItem(PLAYER_ENGINE_STORAGE_KEY, engine);
  } catch {
    // ignore storage errors
  }
}

export function buildYouTubeStreamUrl(
  videoId: string,
  quality: YouTubeStreamQuality = 'best'
): string {
  const params = new URLSearchParams({ id: videoId, quality });
  return `/api/youtube/stream?${params.toString()}`;
}

export async function fetchYouTubeMedia(
  videoId: string,
  signal?: AbortSignal
): Promise<YouTubeMediaResponse> {
  try {
    const params = new URLSearchParams({ id: videoId });
    const res = await fetch(`/api/youtube/media?${params.toString()}`, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal,
    });
    const data = (await res.json().catch(() => null)) as YouTubeMediaResponse | null;
    if (!data) {
      return { ok: false, error: 'Invalid server response.' };
    }
    return data;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to load yt-dlp media formats.',
    };
  }
}

export async function fetchYouTubeStatus(
  signal?: AbortSignal
): Promise<YouTubeStatusResponse | null> {
  try {
    const res = await fetch('/api/youtube/status', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as YouTubeStatusResponse;
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

export async function fetchYouTubeHome(
  region: string = 'JP',
  signal?: AbortSignal
): Promise<YouTubeHomeResponse> {
  try {
    const params = new URLSearchParams({ region });
    const res = await fetch(`/api/youtube/home?${params.toString()}`, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal,
    });
    const data = (await res.json().catch(() => null)) as YouTubeHomeResponse | null;
    if (!data) {
      return { ok: false, configured: false, region, items: [], error: 'Invalid server response.' };
    }
    return data;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      ok: false,
      configured: false,
      region,
      items: [],
      error: err instanceof Error ? err.message : 'Failed to load YouTube feed.',
    };
  }
}

export async function fetchYouTubeSearch(
  query: string,
  options: { pageToken?: string; maxResults?: number; signal?: AbortSignal } = {}
): Promise<YouTubeSearchResponse> {
  try {
    const params = new URLSearchParams({ q: query });
    if (options.pageToken) params.set('pageToken', options.pageToken);
    if (options.maxResults) params.set('maxResults', String(options.maxResults));
    const res = await fetch(`/api/youtube/search?${params.toString()}`, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: options.signal,
    });
    const data = (await res.json().catch(() => null)) as YouTubeSearchResponse | null;
    if (!data) {
      return {
        ok: false,
        configured: false,
        query,
        items: [],
        nextPageToken: null,
        prevPageToken: null,
        error: 'Invalid server response.',
      };
    }
    return data;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      ok: false,
      configured: false,
      query,
      items: [],
      nextPageToken: null,
      prevPageToken: null,
      error: err instanceof Error ? err.message : 'YouTube search failed.',
    };
  }
}

export async function fetchYouTubeVideoMeta(
  videoId: string,
  signal?: AbortSignal
): Promise<YouTubeVideoResponse> {
  try {
    const params = new URLSearchParams({ id: videoId });
    const res = await fetch(`/api/youtube/video?${params.toString()}`, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal,
    });
    const data = (await res.json().catch(() => null)) as YouTubeVideoResponse | null;
    if (!data) {
      return { ok: false, error: 'Invalid server response.' };
    }
    return data;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to fetch video metadata.',
    };
  }
}

export function formatDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatViewCount(views: number | null | undefined, isJa: boolean): string {
  if (typeof views !== 'number' || !Number.isFinite(views) || views < 0) return '';
  if (isJa) {
    if (views >= 100_000_000) return `${(views / 100_000_000).toFixed(1)}億回視聴`;
    if (views >= 10_000) return `${(views / 10_000).toFixed(views >= 100_000 ? 0 : 1)}万回視聴`;
    return `${views.toLocaleString('ja-JP')}回視聴`;
  }
  if (views >= 1_000_000_000) return `${(views / 1_000_000_000).toFixed(1)}B views`;
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1)}M views`;
  if (views >= 1_000) return `${(views / 1_000).toFixed(views >= 10_000 ? 0 : 1)}K views`;
  return `${views.toLocaleString('en-US')} views`;
}
