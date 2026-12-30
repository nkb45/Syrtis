export interface SyrtisVideo {
  videoId: string;
  title: string;
  description: string | null;
  thumbnail: string | null;
  channelId: string | null;
  channelName: string | null;
  channelThumbnail: string | null;
  viewCount: number | null;
  viewCountText?: string | null;
  publishedAt: string | null;
  duration: number | null;
  durationText?: string | null;
  isShort: boolean;
  isLive: boolean;
  source: 'youtubejs' | 'hype_leaderboard' | 'invidious_trending' | 'news_feed' | 'live_feed' | 'history';
}

export interface SyrtisChannel {
  channelId: string;
  title: string;
  description: string | null;
  avatar: string | null;
  banner: string | null;
  subscriberCount: number | null;
  subscriberText?: string | null;
  videoCount: number | null;
  videoCountText?: string | null;
  viewCount: number | null;
  viewCountText?: string | null;
  country?: string | null;
  joinedDate?: string | null;
  verified?: boolean | null;
  availableTabs?: YouTubeChannelTab[];
}

export interface SyrtisPlaylist {
  playlistId: string;
  title: string;
  description: string | null;
  thumbnail: string | null;
  channelId: string | null;
  channelName: string | null;
  videoCount: number | null;
  videoCountText?: string | null;
  lastUpdated?: string | null;
}

export type YouTubeSearchTypeFilter = 'all' | 'video' | 'shorts' | 'channel' | 'playlist';
export type YouTubeUploadDateFilter = 'all' | 'today' | 'week' | 'month' | 'year';
export type YouTubeDurationFilter =
  | 'all'
  | 'under_three_mins'
  | 'three_to_twenty_mins'
  | 'over_twenty_mins';
export type YouTubeSortFilter = 'relevance' | 'popularity' | 'newest';
export type YouTubeChannelTab = 'home' | 'videos' | 'shorts' | 'live' | 'playlists' | 'about';
export type YouTubeChannelSort = 'latest' | 'popular' | 'oldest';

export interface YouTubeVideoSummary {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  publishedAt: string | null;
  durationSeconds: number | null;
  viewCount: number | null;
  description: string;
  channelId?: string | null;
  channelThumbnail?: string | null;
  viewCountText?: string | null;
  durationText?: string | null;
  isShort?: boolean;
  isLive?: boolean;
}

export interface YouTubeVideoDetail extends YouTubeVideoSummary {
  metadataSource: 'youtubejs' | 'invidious' | 'ytdlp' | 'fallback';
}

export interface YouTubeStatusResponse {
  ok: true;
  searchConfigured: boolean;
  youtubeJsReady?: boolean;
  invidiousAvailable?: boolean;
  ytdlpAvailable: boolean;
}

export interface SyrtisTrendingCategory {
  id: string;
  label: string;
  count: number;
}

export interface YouTubeTrendingResponse {
  ok: boolean;
  source?: 'invidious_trending' | 'hype_leaderboard' | 'live_feed' | 'news_feed' | 'cache';
  upstreamSource?: 'invidious_trending' | 'hype_leaderboard' | 'live_feed' | 'news_feed';
  stale?: boolean;
  region: string;
  category: string;
  categories: SyrtisTrendingCategory[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
  fetchedAt?: string;
  items: SyrtisVideo[];
  error?: string;
}

export interface YouTubeSearchResponse {
  ok: boolean;
  configured: boolean;
  source?: 'youtubejs' | 'cache';
  stale?: boolean;
  query: string;
  page?: number;
  estimatedResults?: number | null;
  hasMore?: boolean;
  fetchedAt?: string;
  videos?: SyrtisVideo[];
  channels?: SyrtisChannel[];
  playlists?: SyrtisPlaylist[];
  items: YouTubeVideoSummary[];
  nextPageToken: string | null;
  prevPageToken: string | null;
  error?: string;
}

export interface YouTubeSuggestionsResponse {
  ok: boolean;
  query: string;
  suggestions: string[];
  error?: string;
}

export interface YouTubeChannelResponse {
  ok: boolean;
  source?: 'youtubejs' | 'cache';
  stale?: boolean;
  fetchedAt?: string;
  channel: SyrtisChannel | null;
  error?: string;
}

export interface YouTubeChannelVideosResponse {
  ok: boolean;
  source?: 'youtubejs' | 'cache';
  stale?: boolean;
  channelId: string;
  tab: YouTubeChannelTab;
  sort: YouTubeChannelSort;
  page: number;
  hasMore: boolean;
  fetchedAt?: string;
  items: SyrtisVideo[];
  error?: string;
}

export interface YouTubeChannelPlaylistsResponse {
  ok: boolean;
  source?: 'youtubejs' | 'cache';
  stale?: boolean;
  channelId: string;
  page: number;
  hasMore: boolean;
  fetchedAt?: string;
  items: SyrtisPlaylist[];
  error?: string;
}

export interface YouTubeRelatedResponse {
  ok: boolean;
  source?: 'youtubejs' | 'cache';
  stale?: boolean;
  videoId: string;
  page: number;
  hasMore: boolean;
  fetchedAt?: string;
  items: SyrtisVideo[];
  sameChannelItems: SyrtisVideo[];
  error?: string;
}

export interface YouTubePlaylistResponse {
  ok: boolean;
  source?: 'youtubejs' | 'cache';
  stale?: boolean;
  playlist: SyrtisPlaylist | null;
  page: number;
  hasMore: boolean;
  fetchedAt?: string;
  items: SyrtisVideo[];
  error?: string;
}

export interface YouTubeVideoResponse {
  ok: boolean;
  video?: YouTubeVideoDetail;
  error?: string;
}

export type YouTubePlayerEngine = 'ytdlp' | 'iframe';
export type YouTubeStreamQuality =
  | 'best'
  | '1080p'
  | '720p'
  | '480p'
  | '360p'
  | '240p'
  | '144p'
  | 'audio';

export interface YouTubeQualityOption {
  quality: YouTubeStreamQuality;
  label: string;
  mimeType: string;
  height: number | null;
  ext: string;
  requiresAudio?: boolean;
}

export interface YouTubeMediaResponse {
  ok: boolean;
  available?: boolean;
  source?: 'invidious';
  defaultQuality?: YouTubeStreamQuality;
  code?: string;
  videoId?: string;
  title?: string;
  channelTitle?: string;
  durationSeconds?: number | null;
  qualities?: YouTubeQualityOption[];
  error?: string;
}

export interface WatchedVideoMeta {
  title?: string;
  channelName?: string;
  channelId?: string | null;
  updatedAt: number;
}

const PLAYER_ENGINE_STORAGE_KEY = 'syrtis.youtube.playerEngine';
const SEARCH_HISTORY_STORAGE_KEY = 'syrtis.youtube.searchHistory';
const SAVED_PLAYLISTS_STORAGE_KEY = 'syrtis.youtube.savedPlaylists';
const AUTOPLAY_STORAGE_KEY = 'syrtis.youtube.autoplayNext';
const WATCHED_META_STORAGE_KEY = 'syrtis.youtube.watchedMeta';

export function loadWatchedVideoMetaMap(): Record<string, WatchedVideoMeta> {
  try {
    const raw = window.localStorage.getItem(WATCHED_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, WatchedVideoMeta>;
  } catch {
    return {};
  }
}

export function saveWatchedVideoMeta(
  videoId: string,
  meta: { title?: string | null; channelName?: string | null; channelId?: string | null }
): Record<string, WatchedVideoMeta> {
  const map = loadWatchedVideoMetaMap();
  if (!videoId) return map;
  const cleanTitle =
    meta.title && meta.title.trim() && meta.title.trim() !== `YouTube Video (${videoId})`
      ? meta.title.trim().slice(0, 200)
      : undefined;
  const cleanChannel =
    meta.channelName && meta.channelName.trim() && meta.channelName.trim() !== 'YouTube'
      ? meta.channelName.trim().slice(0, 120)
      : undefined;
  if (!cleanTitle && !cleanChannel && !meta.channelId) {
    return map;
  }
  const prev = map[videoId];
  map[videoId] = {
    title: cleanTitle || prev?.title,
    channelName: cleanChannel || prev?.channelName,
    channelId: meta.channelId !== undefined ? (meta.channelId || prev?.channelId || null) : prev?.channelId ?? null,
    updatedAt: Date.now(),
  };
  const keys = Object.keys(map);
  if (keys.length > 120) {
    keys
      .sort((a, b) => (map[a]?.updatedAt || 0) - (map[b]?.updatedAt || 0))
      .slice(0, keys.length - 120)
      .forEach((k) => {
        delete map[k];
      });
  }
  try {
    window.localStorage.setItem(WATCHED_META_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
  return map;
}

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

export function loadSearchHistory(): string[] {
  try {
    const raw = window.localStorage.getItem(SEARCH_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .slice(0, 20);
  } catch {
    return [];
  }
}

export function saveSearchHistoryItem(query: string): string[] {
  const trimmed = query.trim().slice(0, 120);
  if (!trimmed) return loadSearchHistory();
  const prev = loadSearchHistory().filter((q) => q.toLowerCase() !== trimmed.toLowerCase());
  const next = [trimmed, ...prev].slice(0, 20);
  try {
    window.localStorage.setItem(SEARCH_HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function removeSearchHistoryItem(query: string): string[] {
  const next = loadSearchHistory().filter((q) => q !== query);
  try {
    window.localStorage.setItem(SEARCH_HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function clearSearchHistory(): string[] {
  try {
    window.localStorage.removeItem(SEARCH_HISTORY_STORAGE_KEY);
  } catch {
    // ignore
  }
  return [];
}

export function loadSavedPlaylists(): SyrtisPlaylist[] {
  try {
    const raw = window.localStorage.getItem(SAVED_PLAYLISTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p): p is SyrtisPlaylist => Boolean(p && typeof p.playlistId === 'string' && typeof p.title === 'string'))
      .slice(0, 50);
  } catch {
    return [];
  }
}

export function toggleSavedPlaylist(playlist: SyrtisPlaylist): { list: SyrtisPlaylist[]; saved: boolean } {
  const current = loadSavedPlaylists();
  const exists = current.some((p) => p.playlistId === playlist.playlistId);
  const next = exists
    ? current.filter((p) => p.playlistId !== playlist.playlistId)
    : [playlist, ...current].slice(0, 50);
  try {
    window.localStorage.setItem(SAVED_PLAYLISTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return { list: next, saved: !exists };
}

export function loadAutoplayNext(): boolean {
  try {
    const raw = window.localStorage.getItem(AUTOPLAY_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // ignore
  }
  return true;
}

export function saveAutoplayNext(enabled: boolean): void {
  try {
    window.localStorage.setItem(AUTOPLAY_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore
  }
}

export function buildYouTubeStreamUrl(
  videoId: string,
  quality: YouTubeStreamQuality = 'best'
): string {
  const params = new URLSearchParams({ id: videoId, quality });
  return `/api/youtube/stream?${params.toString()}`;
}

function formatNonJsonError(status: number): string {
  return `Server returned HTTP ${status} (non-JSON response).`;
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
      return { ok: false, error: formatNonJsonError(res.status) };
    }
    return data;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to load video stream.',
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

export async function fetchYouTubeTrending(
  options: {
    region?: string;
    category?: string;
    page?: number;
    limit?: number;
    signal?: AbortSignal;
  } = {}
): Promise<YouTubeTrendingResponse> {
  const region = options.region || 'JP';
  const category = options.category || 'all';
  const page = options.page || 1;
  const limit = options.limit || 24;
  try {
    const params = new URLSearchParams({
      region,
      category,
      page: String(page),
      limit: String(limit),
    });
    const res = await fetch(`/api/youtube/trending?${params.toString()}`, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: options.signal,
    });
    const data = (await res.json().catch(() => null)) as YouTubeTrendingResponse | null;
    if (!data) {
      return {
        ok: false,
        region,
        category,
        categories: [],
        page,
        limit,
        total: 0,
        hasMore: false,
        items: [],
        error: formatNonJsonError(res.status),
      };
    }
    return data;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return {
      ok: false,
      region,
      category,
      categories: [],
      page,
      limit,
      total: 0,
      hasMore: false,
      items: [],
      error: err instanceof Error ? err.message : 'Failed to load trending videos.',
    };
  }
}

export async function fetchYouTubeSearch(
  query: string,
  options: {
    type?: YouTubeSearchTypeFilter;
    uploadDate?: YouTubeUploadDateFilter;
    duration?: YouTubeDurationFilter;
    sort?: YouTubeSortFilter;
    page?: number;
    region?: string;
    pageToken?: string;
    maxResults?: number;
    signal?: AbortSignal;
  } = {}
): Promise<YouTubeSearchResponse> {
  try {
    const params = new URLSearchParams({ q: query });
    if (options.type) params.set('type', options.type);
    if (options.uploadDate) params.set('uploadDate', options.uploadDate);
    if (options.duration) params.set('duration', options.duration);
    if (options.sort) params.set('sort', options.sort);
    if (options.page) params.set('page', String(options.page));
    if (options.region) params.set('region', options.region);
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
        configured: true,
        query,
        videos: [],
        channels: [],
        playlists: [],
        items: [],
        nextPageToken: null,
        prevPageToken: null,
        error: formatNonJsonError(res.status),
      };
    }
    return data;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return {
      ok: false,
      configured: true,
      query,
      videos: [],
      channels: [],
      playlists: [],
      items: [],
      nextPageToken: null,
      prevPageToken: null,
      error: err instanceof Error ? err.message : 'YouTube search failed.',
    };
  }
}

export async function fetchYouTubeSuggestions(
  query: string,
  region = 'JP',
  signal?: AbortSignal
): Promise<YouTubeSuggestionsResponse> {
  try {
    const params = new URLSearchParams({ q: query, region });
    const res = await fetch(`/api/youtube/suggestions?${params.toString()}`, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal,
    });
    const data = (await res.json().catch(() => null)) as YouTubeSuggestionsResponse | null;
    return data ?? { ok: false, query, suggestions: [] };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return { ok: false, query, suggestions: [] };
  }
}

export async function fetchYouTubeChannel(
  channelId: string,
  region = 'JP',
  signal?: AbortSignal
): Promise<YouTubeChannelResponse> {
  try {
    const params = new URLSearchParams({ region });
    const res = await fetch(
      `/api/youtube/channel/${encodeURIComponent(channelId)}?${params.toString()}`,
      {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal,
      }
    );
    const data = (await res.json().catch(() => null)) as YouTubeChannelResponse | null;
    return data ?? { ok: false, channel: null, error: formatNonJsonError(res.status) };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return {
      ok: false,
      channel: null,
      error: err instanceof Error ? err.message : 'Failed to load channel info.',
    };
  }
}

export async function fetchYouTubeChannelVideos(
  channelId: string,
  options: {
    tab?: YouTubeChannelTab;
    sort?: YouTubeChannelSort;
    page?: number;
    region?: string;
    signal?: AbortSignal;
  } = {}
): Promise<YouTubeChannelVideosResponse> {
  const tab = options.tab ?? 'videos';
  const sort = options.sort ?? 'latest';
  const page = options.page ?? 1;
  const region = options.region ?? 'JP';
  try {
    const params = new URLSearchParams({ tab, sort, page: String(page), region });
    const res = await fetch(
      `/api/youtube/channel/${encodeURIComponent(channelId)}/videos?${params.toString()}`,
      {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: options.signal,
      }
    );
    const data = (await res.json().catch(() => null)) as YouTubeChannelVideosResponse | null;
    return (
      data ?? {
        ok: false,
        channelId,
        tab,
        sort,
        page,
        hasMore: false,
        items: [],
        error: formatNonJsonError(res.status),
      }
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return {
      ok: false,
      channelId,
      tab,
      sort,
      page,
      hasMore: false,
      items: [],
      error: err instanceof Error ? err.message : 'Failed to load channel videos.',
    };
  }
}

export async function fetchYouTubeChannelPlaylists(
  channelId: string,
  options: { page?: number; region?: string; signal?: AbortSignal } = {}
): Promise<YouTubeChannelPlaylistsResponse> {
  const page = options.page ?? 1;
  const region = options.region ?? 'JP';
  try {
    const params = new URLSearchParams({ page: String(page), region });
    const res = await fetch(
      `/api/youtube/channel/${encodeURIComponent(channelId)}/playlists?${params.toString()}`,
      {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: options.signal,
      }
    );
    const data = (await res.json().catch(() => null)) as YouTubeChannelPlaylistsResponse | null;
    return (
      data ?? {
        ok: false,
        channelId,
        page,
        hasMore: false,
        items: [],
        error: formatNonJsonError(res.status),
      }
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return {
      ok: false,
      channelId,
      page,
      hasMore: false,
      items: [],
      error: err instanceof Error ? err.message : 'Failed to load channel playlists.',
    };
  }
}

export async function fetchYouTubeRelated(
  videoId: string,
  region = 'JP',
  signal?: AbortSignal
): Promise<YouTubeRelatedResponse> {
  try {
    const params = new URLSearchParams({ region });
    const res = await fetch(
      `/api/youtube/related/${encodeURIComponent(videoId)}?${params.toString()}`,
      {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal,
      }
    );
    const data = (await res.json().catch(() => null)) as YouTubeRelatedResponse | null;
    return (
      data ?? {
        ok: false,
        videoId,
        page: 1,
        hasMore: false,
        items: [],
        sameChannelItems: [],
        error: formatNonJsonError(res.status),
      }
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return {
      ok: false,
      videoId,
      page: 1,
      hasMore: false,
      items: [],
      sameChannelItems: [],
      error: err instanceof Error ? err.message : 'Failed to load related videos.',
    };
  }
}

export async function fetchYouTubePlaylist(
  playlistId: string,
  options: { page?: number; region?: string; signal?: AbortSignal } = {}
): Promise<YouTubePlaylistResponse> {
  const page = options.page ?? 1;
  const region = options.region ?? 'JP';
  try {
    const params = new URLSearchParams({ page: String(page), region });
    const res = await fetch(
      `/api/youtube/playlist/${encodeURIComponent(playlistId)}?${params.toString()}`,
      {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: options.signal,
      }
    );
    const data = (await res.json().catch(() => null)) as YouTubePlaylistResponse | null;
    return (
      data ?? {
        ok: false,
        playlist: null,
        page,
        hasMore: false,
        items: [],
        error: formatNonJsonError(res.status),
      }
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return {
      ok: false,
      playlist: null,
      page,
      hasMore: false,
      items: [],
      error: err instanceof Error ? err.message : 'Failed to load playlist.',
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
      return { ok: false, error: formatNonJsonError(res.status) };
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

export function formatSubscriberCount(count: number | null | undefined, isJa: boolean): string {
  if (typeof count !== 'number' || !Number.isFinite(count) || count < 0) return '';
  if (isJa) {
    if (count >= 100_000_000) return `登録者 ${(count / 100_000_000).toFixed(1)}億人`;
    if (count >= 10_000) return `登録者 ${(count / 10_000).toFixed(count >= 100_000 ? 0 : 1)}万人`;
    return `登録者 ${count.toLocaleString('ja-JP')}人`;
  }
  if (count >= 1_000_000_000) return `${(count / 1_000_000_000).toFixed(1)}B subscribers`;
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M subscribers`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(count >= 10_000 ? 0 : 1)}K subscribers`;
  return `${count.toLocaleString('en-US')} subscribers`;
}
