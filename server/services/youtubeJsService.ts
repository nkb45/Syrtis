import { Innertube, Log, type Types } from 'youtubei.js';
import type { AppConfig } from '../config.ts';
import { logger } from '../utils/logger.ts';
import {
  buildYouTubeThumbnailUrl,
  isValidYouTubeChannelId,
  isValidYouTubePlaylistId,
  isValidYouTubeVideoId,
} from '../../src/core/youtubeUtils.ts';

// Silence noisy YouTube.js parser introspection dumps in server logs.
Log.setLevel(Log.Level.NONE);

const MAX_CACHE_ENTRIES = 250;
const MAX_SESSIONS = 6;
const MAX_CONTINUATION_SESSIONS = 40;
const STALE_MAX_AGE_MS = 24 * 60 * 60_000;
const INIT_RETRY_COOLDOWN_MS = 15_000;

export const ALLOWED_REGIONS: ReadonlySet<string> = new Set([
  'JP', 'US', 'GB', 'DE', 'FR', 'KR', 'TW', 'CA', 'AU', 'BR', 'IN', 'ES', 'IT', 'NL', 'SE', 'SG', 'HK', 'MX', 'ID', 'TH', 'VN', 'PH',
]);

const REGION_LANG_MAP: Readonly<Record<string, string>> = {
  JP: 'ja',
  US: 'en',
  GB: 'en',
  CA: 'en',
  AU: 'en',
  DE: 'de',
  FR: 'fr',
  KR: 'ko',
  TW: 'zh-TW',
  HK: 'zh-HK',
  ES: 'es',
  IT: 'it',
  NL: 'nl',
  SE: 'sv',
  BR: 'pt',
  MX: 'es',
  IN: 'en',
  SG: 'en',
  ID: 'id',
  TH: 'th',
  VN: 'vi',
  PH: 'en',
};

const ALLOWED_IMAGE_HOSTS: ReadonlySet<string> = new Set([
  'i.ytimg.com',
  'i9.ytimg.com',
  'img.youtube.com',
  'yt3.ggpht.com',
  'yt3.googleusercontent.com',
  'lh3.googleusercontent.com',
]);

const EXCLUDED_CATEGORY_NAMES = new Set(['音楽', 'music']);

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

export interface SyrtisVideo {
  videoId: string;
  title: string;
  description: string | null;
  thumbnail: string | null;
  channelId: string | null;
  channelName: string | null;
  channelThumbnail: string | null;
  viewCount: number | null;
  viewCountText: string | null;
  publishedAt: string | null;
  duration: number | null;
  durationText: string | null;
  isShort: boolean;
  isLive: boolean;
  source: 'youtubejs' | 'hype_leaderboard' | 'news_feed' | 'live_feed';
}

export interface SyrtisChannel {
  channelId: string;
  title: string;
  description: string | null;
  avatar: string | null;
  banner: string | null;
  subscriberCount: number | null;
  subscriberText: string | null;
  videoCount: number | null;
  videoCountText: string | null;
  viewCount: number | null;
  viewCountText: string | null;
  country: string | null;
  joinedDate: string | null;
  verified: boolean | null;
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
  videoCountText: string | null;
  lastUpdated: string | null;
}

export interface SyrtisTrendingCategory {
  id: string;
  label: string;
  count: number;
}

export interface SyrtisTrendingResponse {
  ok: boolean;
  source: 'hype_leaderboard' | 'live_feed' | 'news_feed' | 'cache';
  upstreamSource: 'hype_leaderboard' | 'live_feed' | 'news_feed';
  stale?: boolean;
  region: string;
  category: string;
  categories: SyrtisTrendingCategory[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
  fetchedAt: string;
  items: SyrtisVideo[];
  error?: string;
}

export interface SyrtisSearchResponse {
  ok: boolean;
  configured: boolean;
  source: 'youtubejs' | 'cache';
  stale?: boolean;
  query: string;
  page: number;
  estimatedResults: number | null;
  hasMore: boolean;
  fetchedAt: string;
  videos: SyrtisVideo[];
  channels: SyrtisChannel[];
  playlists: SyrtisPlaylist[];
  error?: string;
}

export interface SyrtisSuggestionsResponse {
  ok: boolean;
  query: string;
  suggestions: string[];
  error?: string;
}

export interface SyrtisChannelResponse {
  ok: boolean;
  source: 'youtubejs' | 'cache';
  stale?: boolean;
  fetchedAt: string;
  channel: SyrtisChannel | null;
  error?: string;
}

export interface SyrtisChannelVideosResponse {
  ok: boolean;
  source: 'youtubejs' | 'cache';
  stale?: boolean;
  channelId: string;
  tab: YouTubeChannelTab;
  sort: YouTubeChannelSort;
  page: number;
  hasMore: boolean;
  fetchedAt: string;
  items: SyrtisVideo[];
  error?: string;
}

export interface SyrtisChannelPlaylistsResponse {
  ok: boolean;
  source: 'youtubejs' | 'cache';
  stale?: boolean;
  channelId: string;
  page: number;
  hasMore: boolean;
  fetchedAt: string;
  items: SyrtisPlaylist[];
  error?: string;
}

export interface SyrtisRelatedResponse {
  ok: boolean;
  source: 'youtubejs' | 'cache';
  stale?: boolean;
  videoId: string;
  page: number;
  hasMore: boolean;
  fetchedAt: string;
  items: SyrtisVideo[];
  sameChannelItems: SyrtisVideo[];
  error?: string;
}

export interface SyrtisPlaylistDetailResponse {
  ok: boolean;
  source: 'youtubejs' | 'cache';
  stale?: boolean;
  playlist: SyrtisPlaylist | null;
  page: number;
  hasMore: boolean;
  fetchedAt: string;
  items: SyrtisVideo[];
  error?: string;
}

export interface YouTubeJsErrorCode {
  code: 'TIMEOUT' | 'NOT_FOUND' | 'INIT_FAILED' | 'UPSTREAM_FAILED' | 'INVALID_INPUT';
}

export class YouTubeJsError extends Error {
  readonly code: YouTubeJsErrorCode['code'];
  readonly status: number;

  constructor(code: YouTubeJsErrorCode['code'], message: string, status: number) {
    super(message);
    this.name = 'YouTubeJsError';
    this.code = code;
    this.status = status;
  }
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  staleUntil: number;
}

interface SessionState {
  client: Innertube | null;
  promise: Promise<Innertube> | null;
  failedAt: number;
  lastUsedAt: number;
}

interface ContinuationEntry {
  feed: any;
  pages: any[];
  lastUsedAt: number;
}

export type InnertubeClientFactory = (region: string, lang: string) => Promise<Innertube>;

export interface YouTubeJsServiceOptions {
  appConfig: AppConfig;
  clientFactory?: InnertubeClientFactory;
  nowFn?: () => number;
}

export function normalizeRegion(raw: unknown, fallback = 'JP'): string {
  const safeFallback = ALLOWED_REGIONS.has(fallback.toUpperCase()) ? fallback.toUpperCase() : 'JP';
  if (typeof raw !== 'string') return safeFallback;
  const upper = raw.trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(upper) && ALLOWED_REGIONS.has(upper)) {
    return upper;
  }
  return safeFallback;
}

export function normalizeSearchType(raw: unknown): YouTubeSearchTypeFilter {
  if (typeof raw !== 'string') return 'all';
  const v = raw.trim().toLowerCase();
  if (v === 'video' || v === 'shorts' || v === 'channel' || v === 'playlist') return v;
  return 'all';
}

export function normalizeUploadDate(raw: unknown): YouTubeUploadDateFilter {
  if (typeof raw !== 'string') return 'all';
  const v = raw.trim().toLowerCase();
  if (v === 'today' || v === 'week' || v === 'month' || v === 'year') return v;
  return 'all';
}

export function normalizeDurationFilter(raw: unknown): YouTubeDurationFilter {
  if (typeof raw !== 'string') return 'all';
  const v = raw.trim().toLowerCase();
  if (v === 'under_three_mins' || v === 'three_to_twenty_mins' || v === 'over_twenty_mins') {
    return v;
  }
  return 'all';
}

export function normalizeSortFilter(raw: unknown): YouTubeSortFilter {
  if (typeof raw !== 'string') return 'relevance';
  const v = raw.trim().toLowerCase();
  if (v === 'popularity' || v === 'newest') return v;
  return 'relevance';
}

export function normalizeChannelTab(raw: unknown): YouTubeChannelTab {
  if (typeof raw !== 'string') return 'videos';
  const v = raw.trim().toLowerCase();
  if (v === 'home' || v === 'videos' || v === 'shorts' || v === 'live' || v === 'playlists' || v === 'about') {
    return v;
  }
  return 'videos';
}

export function normalizeChannelSort(raw: unknown): YouTubeChannelSort {
  if (typeof raw !== 'string') return 'latest';
  const v = raw.trim().toLowerCase();
  if (v === 'popular' || v === 'oldest') return v;
  return 'latest';
}

function cleanText(raw: unknown, maxLen: number): string | null {
  if (raw === null || raw === undefined) return null;
  let str = '';
  if (typeof raw === 'string') {
    str = raw;
  } else if (typeof raw === 'object' && typeof (raw as { toString?: () => string }).toString === 'function') {
    const s = (raw as { toString: () => string }).toString();
    str = s === '[object Object]' ? '' : s;
  } else {
    return null;
  }
  const cleaned = str.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').trim();
  if (!cleaned || cleaned.toUpperCase() === 'N/A') return null;
  return cleaned.slice(0, maxLen);
}

export function parseLocalizedCount(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Math.floor(raw);
  }
  const text = cleanText(raw, 80);
  if (!text) return null;

  // Japanese units: 億 (1e8), 万 (1e4)
  const jaMatch = /([\d,]+(?:\.\d+)?)\s*(億|万)/.exec(text);
  if (jaMatch) {
    const num = Number.parseFloat(jaMatch[1].replace(/,/g, ''));
    if (Number.isFinite(num) && num >= 0) {
      return Math.round(num * (jaMatch[2] === '億' ? 100_000_000 : 10_000));
    }
  }

  // English shorthand units: B, M, K
  const enMatch = /([\d,]+(?:\.\d+)?)\s*([KMB])(?:\b|[^a-zA-Z])/i.exec(text);
  if (enMatch) {
    const num = Number.parseFloat(enMatch[1].replace(/,/g, ''));
    if (Number.isFinite(num) && num >= 0) {
      const unit = enMatch[2].toUpperCase();
      const mult = unit === 'B' ? 1_000_000_000 : unit === 'M' ? 1_000_000 : 1_000;
      return Math.round(num * mult);
    }
  }

  // Plain integer count inside text (e.g. "433,542,244回視聴" or "6,146 本の動画")
  const digitsMatch = /([\d,]+)/.exec(text);
  if (digitsMatch) {
    const num = Number.parseInt(digitsMatch[1].replace(/,/g, ''), 10);
    if (Number.isFinite(num) && num >= 0) return num;
  }

  return null;
}

export function parseDurationText(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 && raw <= 864_000) {
    return Math.floor(raw);
  }
  const text = cleanText(raw, 32);
  if (!text) return null;
  if (!/^\d{1,3}(?::\d{1,2}){1,2}$/.test(text)) return null;
  const parts = text.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function sanitizeImageUrl(raw: unknown, fallbackVideoId?: string): string | null {
  if (typeof raw === 'string' && raw.trim()) {
    let candidate = raw.trim();
    if (candidate.startsWith('//')) {
      candidate = `https:${candidate}`;
    }
    try {
      const parsed = new URL(candidate);
      if (
        parsed.protocol === 'https:' &&
        !parsed.username &&
        !parsed.password &&
        ALLOWED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())
      ) {
        return parsed.toString();
      }
    } catch {
      // fall through
    }
  }
  return fallbackVideoId && isValidYouTubeVideoId(fallbackVideoId)
    ? buildYouTubeThumbnailUrl(fallbackVideoId)
    : null;
}

function pickThumbnailUrl(thumbs: unknown, fallbackVideoId?: string): string | null {
  if (Array.isArray(thumbs) && thumbs.length > 0) {
    for (const entry of thumbs) {
      const url = typeof entry === 'string' ? entry : (entry as { url?: unknown } | null)?.url;
      const clean = sanitizeImageUrl(url);
      if (clean) return clean;
    }
  }
  return fallbackVideoId && isValidYouTubeVideoId(fallbackVideoId)
    ? buildYouTubeThumbnailUrl(fallbackVideoId)
    : null;
}

function isLiveText(text: string | null): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  return lower === 'live' || lower.includes('ライブ') || lower.includes('配信中') || lower.includes('watching');
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new YouTubeJsError('TIMEOUT', `YouTube request timed out (${label}).`, 504));
    }, timeoutMs);
    timer.unref?.();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function sanitizeVideoNode(
  node: any,
  source: SyrtisVideo['source']
): SyrtisVideo | null {
  if (!node || typeof node !== 'object') return null;

  const nodeType = String(node.type || '');

  // ShortsLockupView
  if (nodeType === 'ShortsLockupView') {
    const rawId =
      node.on_tap_endpoint?.payload?.videoId ??
      node.entity_id?.replace?.(/^shorts-shelf-item-/, '') ??
      node.id;
    const videoId = typeof rawId === 'string' ? rawId.trim() : '';
    if (!isValidYouTubeVideoId(videoId)) return null;
    const title =
      cleanText(node.overlay_metadata?.primary_text, 200) ??
      cleanText(node.accessibility_text, 200) ??
      `Short (${videoId})`;
    const viewCountText = cleanText(node.overlay_metadata?.secondary_text, 60);
    return {
      videoId,
      title,
      description: null,
      thumbnail: pickThumbnailUrl(node.thumbnail, videoId),
      channelId: null,
      channelName: null,
      channelThumbnail: null,
      viewCount: parseLocalizedCount(viewCountText),
      viewCountText,
      publishedAt: null,
      duration: null,
      durationText: null,
      isShort: true,
      isLive: false,
      source,
    };
  }

  // LockupView (used by YouTube in watch_next_feed, channel videos, playlists in 2026)
  if (nodeType === 'LockupView') {
    const contentType = String(node.content_type || '').toUpperCase();
    if (contentType && contentType !== 'VIDEO') return null;
    const videoId = typeof node.content_id === 'string' ? node.content_id.trim() : '';
    if (!isValidYouTubeVideoId(videoId)) return null;

    const title = cleanText(node.metadata?.title, 200);
    if (!title) return null;

    const rows: any[] = Array.isArray(node.metadata?.metadata?.metadata_rows)
      ? node.metadata.metadata.metadata_rows
      : [];
    let channelName: string | null = null;
    let channelId: string | null = null;
    let viewCountText: string | null = null;
    let publishedAt: string | null = null;
    let isLive = false;

    const flatParts: Array<{ text: string; browseId: string | null }> = [];
    for (const row of rows) {
      const parts = Array.isArray(row?.metadata_parts) ? row.metadata_parts : [];
      for (const p of parts) {
        const txt = cleanText(p?.text, 120);
        if (!txt) continue;
        const bId = p?.text?.runs?.[0]?.endpoint?.payload?.browseId;
        flatParts.push({
          text: txt,
          browseId: typeof bId === 'string' && isValidYouTubeChannelId(bId) ? bId : null,
        });
      }
    }

    // If first row has a single part that isn't views/date, treat it as channelName
    if (rows.length >= 2) {
      const r0Parts = Array.isArray(rows[0]?.metadata_parts) ? rows[0].metadata_parts : [];
      if (r0Parts.length > 0) {
        channelName = cleanText(r0Parts[0]?.text, 120);
        const bId = r0Parts[0]?.text?.runs?.[0]?.endpoint?.payload?.browseId;
        if (typeof bId === 'string' && isValidYouTubeChannelId(bId)) channelId = bId;
      }
      const r1Parts = Array.isArray(rows[1]?.metadata_parts) ? rows[1].metadata_parts : [];
      if (r1Parts[0]) viewCountText = cleanText(r1Parts[0]?.text, 60);
      if (r1Parts[1]) publishedAt = cleanText(r1Parts[1]?.text, 60);
    } else if (flatParts.length >= 1) {
      viewCountText = flatParts[0].text;
      if (flatParts[1]) publishedAt = flatParts[1].text;
    }

    if (isLiveText(viewCountText) || isLiveText(publishedAt)) {
      isLive = true;
    }

    const badgeText = cleanText(node.content_image?.overlays?.[0]?.badges?.[0]?.text, 32);
    if (isLiveText(badgeText)) isLive = true;
    const duration = isLive ? null : parseDurationText(badgeText);
    const thumbList =
      node.content_image?.image ?? node.content_image?.primary_thumbnail?.image ?? [];
    const avatarUrl = sanitizeImageUrl(
      node.metadata?.image?.avatar?.image?.[0]?.url
    );

    return {
      videoId,
      title,
      description: null,
      thumbnail: pickThumbnailUrl(thumbList, videoId),
      channelId,
      channelName,
      channelThumbnail: avatarUrl,
      viewCount: parseLocalizedCount(viewCountText),
      viewCountText,
      publishedAt,
      duration,
      durationText: isLive ? null : badgeText,
      isShort: Boolean(duration !== null && duration > 0 && duration <= 60),
      isLive,
      source,
    };
  }

  // Standard Video / GridVideo / CompactVideo / PlaylistVideo
  const rawId = node.video_id ?? node.id;
  const videoId = typeof rawId === 'string' ? rawId.trim() : '';
  if (!isValidYouTubeVideoId(videoId)) return null;

  const title = cleanText(node.title, 200);
  if (!title) return null;

  const authorIdRaw = node.author?.id;
  const channelId =
    typeof authorIdRaw === 'string' && isValidYouTubeChannelId(authorIdRaw.trim())
      ? authorIdRaw.trim()
      : null;
  const channelName = cleanText(node.author?.name, 120);
  const channelThumbnail = pickThumbnailUrl(node.author?.thumbnails);

  const rawViewText =
    cleanText(node.short_view_count, 60) ?? cleanText(node.view_count, 60);
  const viewCount =
    parseLocalizedCount(node.view_count_number) ??
    parseLocalizedCount(rawViewText);
  const publishedAt = cleanText(node.published, 60);

  const badgeLive = Boolean(
    node.is_live ||
      (Array.isArray(node.badges) &&
        node.badges.some((b: any) => isLiveText(cleanText(b?.label ?? b?.text ?? b, 30)))) ||
      isLiveText(cleanText(node.duration?.text, 30)) ||
      isLiveText(rawViewText)
  );

  const durationSeconds =
    badgeLive
      ? null
      : typeof node.duration?.seconds === 'number' && Number.isFinite(node.duration.seconds) && node.duration.seconds > 0
        ? Math.floor(node.duration.seconds)
        : parseDurationText(node.duration?.text);
  const durationText = badgeLive ? null : cleanText(node.duration?.text, 32);

  const desc = cleanText(node.description_snippet ?? node.description, 400);
  const thumbSource = node.thumbnails ?? node.thumbnail ?? node.best_thumbnail;

  return {
    videoId,
    title,
    description: desc,
    thumbnail: Array.isArray(thumbSource)
      ? pickThumbnailUrl(thumbSource, videoId)
      : sanitizeImageUrl(thumbSource?.url, videoId),
    channelId,
    channelName,
    channelThumbnail,
    viewCount,
    viewCountText: rawViewText,
    publishedAt,
    duration: durationSeconds,
    durationText,
    isShort: Boolean(
      node.is_short ||
        (durationSeconds !== null && durationSeconds > 0 && durationSeconds <= 60 && !badgeLive)
    ),
    isLive: badgeLive,
    source,
  };
}

function sanitizeChannelCardNode(node: any): SyrtisChannel | null {
  if (!node || typeof node !== 'object') return null;
  const rawId = node.id ?? node.author?.id;
  const channelId = typeof rawId === 'string' ? rawId.trim() : '';
  if (!isValidYouTubeChannelId(channelId)) return null;

  const title = cleanText(node.author?.name ?? node.title, 140);
  if (!title) return null;

  // In YouTube's newer search Channel renderer, video_count holds subscriber text when handle is in subscriber_count.
  const subRaw = cleanText(node.subscriber_count, 80);
  const vcRaw = cleanText(node.video_count, 80);
  let subscriberText = subRaw;
  let videoCountText = vcRaw;
  if (subRaw && subRaw.startsWith('@') && vcRaw && (vcRaw.includes('登録') || vcRaw.toLowerCase().includes('sub'))) {
    subscriberText = vcRaw;
    videoCountText = null;
  }

  return {
    channelId,
    title,
    description: cleanText(node.description_snippet ?? node.description, 400),
    avatar: pickThumbnailUrl(node.author?.thumbnails ?? node.thumbnails),
    banner: null,
    subscriberCount: parseLocalizedCount(subscriberText),
    subscriberText,
    videoCount: parseLocalizedCount(videoCountText),
    videoCountText,
    viewCount: null,
    viewCountText: null,
    country: null,
    joinedDate: null,
    verified:
      typeof node.author?.is_verified === 'boolean' ? node.author.is_verified : null,
  };
}

function sanitizePlaylistCardNode(node: any): SyrtisPlaylist | null {
  if (!node || typeof node !== 'object') return null;

  if (String(node.type || '') === 'LockupView') {
    const cType = String(node.content_type || '').toUpperCase();
    if (cType && cType !== 'PLAYLIST' && cType !== 'PODCAST' && cType !== 'COURSE') {
      return null;
    }
    const rawId = typeof node.content_id === 'string' ? node.content_id.trim() : '';
    if (!isValidYouTubePlaylistId(rawId)) return null;
    const title = cleanText(node.metadata?.title, 200);
    if (!title) return null;

    let channelName: string | null = null;
    let channelId: string | null = null;
    const rows: any[] = Array.isArray(node.metadata?.metadata?.metadata_rows)
      ? node.metadata.metadata.metadata_rows
      : [];
    const firstPart = rows[0]?.metadata_parts?.[0];
    if (firstPart) {
      channelName = cleanText(firstPart.text, 120);
      const bId = firstPart.text?.runs?.[0]?.endpoint?.payload?.browseId;
      if (typeof bId === 'string' && isValidYouTubeChannelId(bId)) channelId = bId;
    }

    const overlayBadges: any[] = node.content_image?.primary_thumbnail?.overlays ?? node.content_image?.overlays ?? [];
    let videoCountText: string | null = null;
    for (const ov of overlayBadges) {
      const badgeTxt = cleanText(ov?.badges?.[0]?.text ?? ov?.text, 40);
      if (badgeTxt) {
        videoCountText = badgeTxt;
        break;
      }
    }

    const thumbList =
      node.content_image?.primary_thumbnail?.image ?? node.content_image?.image ?? [];

    return {
      playlistId: rawId,
      title,
      description: null,
      thumbnail: pickThumbnailUrl(thumbList),
      channelId,
      channelName,
      videoCount: parseLocalizedCount(videoCountText),
      videoCountText,
      lastUpdated: null,
    };
  }

  const rawId = node.id ?? node.playlist_id;
  const playlistId = typeof rawId === 'string' ? rawId.trim() : '';
  if (!isValidYouTubePlaylistId(playlistId)) return null;
  const title = cleanText(node.title, 200);
  if (!title) return null;

  const authorIdRaw = node.author?.id;
  const channelId =
    typeof authorIdRaw === 'string' && isValidYouTubeChannelId(authorIdRaw.trim())
      ? authorIdRaw.trim()
      : null;
  const videoCountText = cleanText(node.video_count, 60);

  return {
    playlistId,
    title,
    description: null,
    thumbnail: pickThumbnailUrl(node.thumbnails),
    channelId,
    channelName: cleanText(node.author?.name, 120),
    videoCount: parseLocalizedCount(videoCountText),
    videoCountText,
    lastUpdated: cleanText(node.last_updated, 60),
  };
}

function dedupeVideos(items: SyrtisVideo[], excludeVideoId?: string): SyrtisVideo[] {
  const seen = new Set<string>();
  if (excludeVideoId) seen.add(excludeVideoId);
  const out: SyrtisVideo[] = [];
  for (const item of items) {
    if (!item || seen.has(item.videoId)) continue;
    seen.add(item.videoId);
    out.push(item);
  }
  return out;
}

export class YouTubeJsService {
  private readonly appConfig: AppConfig;
  private readonly clientFactory: InnertubeClientFactory;
  private readonly nowFn: () => number;

  private readonly sessions = new Map<string, SessionState>();
  private readonly cache = new Map<string, CacheEntry<unknown>>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly continuations = new Map<string, ContinuationEntry>();

  constructor(options: YouTubeJsServiceOptions) {
    this.appConfig = options.appConfig;
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.clientFactory =
      options.clientFactory ??
      (async (region: string, lang: string) => {
        return Innertube.create({
          lang,
          location: region,
          retrieve_player: false,
          generate_session_locally: true,
        });
      });
  }

  get defaultRegion(): string {
    return normalizeRegion(this.appConfig.youtubeJsDefaultRegion, 'JP');
  }

  clearCaches(): void {
    this.cache.clear();
    this.inflight.clear();
    this.continuations.clear();
  }

  private async getClient(regionInput?: unknown): Promise<{ client: Innertube; region: string; lang: string }> {
    const region = normalizeRegion(regionInput, this.defaultRegion);
    const lang = REGION_LANG_MAP[region] || 'ja';
    const key = `${region}:${lang}`;
    const now = this.nowFn();

    let state = this.sessions.get(key);
    if (state?.client) {
      state.lastUsedAt = now;
      return { client: state.client, region, lang };
    }

    if (state?.promise) {
      const client = await state.promise;
      return { client, region, lang };
    }

    if (state && state.failedAt > 0 && now - state.failedAt < INIT_RETRY_COOLDOWN_MS) {
      throw new YouTubeJsError(
        'INIT_FAILED',
        'YouTube.js client initialization is temporarily cooling down.',
        503
      );
    }

    if (this.sessions.size >= MAX_SESSIONS) {
      let oldestKey: string | null = null;
      let oldestTime = Number.POSITIVE_INFINITY;
      for (const [k, s] of this.sessions.entries()) {
        if (s.lastUsedAt < oldestTime) {
          oldestTime = s.lastUsedAt;
          oldestKey = k;
        }
      }
      if (oldestKey) this.sessions.delete(oldestKey);
    }

    const initPromise = withTimeout(
      this.clientFactory(region, lang),
      this.appConfig.youtubeJsTimeoutMs,
      'init'
    )
      .then((client) => {
        this.sessions.set(key, {
          client,
          promise: null,
          failedAt: 0,
          lastUsedAt: this.nowFn(),
        });
        return client;
      })
      .catch((err) => {
        this.sessions.set(key, {
          client: null,
          promise: null,
          failedAt: this.nowFn(),
          lastUsedAt: this.nowFn(),
        });
        logger.warn('youtubejs.init_failed', {
          region,
          reason: err instanceof Error ? err.name : 'unknown',
        });
        throw err instanceof YouTubeJsError
          ? err
          : new YouTubeJsError('INIT_FAILED', 'Failed to initialize YouTube.js client.', 503);
      });

    state = { client: null, promise: initPromise, failedAt: 0, lastUsedAt: now };
    this.sessions.set(key, state);
    const client = await initPromise;
    return { client, region, lang };
  }

  private getFreshCache<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    const now = this.nowFn();
    if (entry.expiresAt > now) {
      this.cache.delete(key);
      this.cache.set(key, entry);
      return entry.value as T;
    }
    if (entry.staleUntil <= now) {
      this.cache.delete(key);
    }
    return null;
  }

  private getStaleCache<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (entry.staleUntil > this.nowFn()) {
      return entry.value as T;
    }
    this.cache.delete(key);
    return null;
  }

  private setCache<T>(key: string, value: T, ttlMs: number): void {
    const now = this.nowFn();
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.cache.keys().next().value;
      if (oldest) this.cache.delete(oldest);
    }
    this.cache.set(key, {
      value,
      expiresAt: now + ttlMs,
      staleUntil: now + Math.max(ttlMs, STALE_MAX_AGE_MS),
    });
  }

  private saveContinuation(key: string, feed: any): void {
    if (this.continuations.size >= MAX_CONTINUATION_SESSIONS) {
      let oldestKey: string | null = null;
      let oldestTime = Number.POSITIVE_INFINITY;
      for (const [k, v] of this.continuations.entries()) {
        if (v.lastUsedAt < oldestTime) {
          oldestTime = v.lastUsedAt;
          oldestKey = k;
        }
      }
      if (oldestKey) this.continuations.delete(oldestKey);
    }
    this.continuations.set(key, {
      feed,
      pages: [feed],
      lastUsedAt: this.nowFn(),
    });
  }

  private async cachedFetch<T>(
    key: string,
    ttlMs: number,
    loader: () => Promise<T>
  ): Promise<{ value: T; fromCache: boolean; stale: boolean }> {
    const fresh = this.getFreshCache<T>(key);
    if (fresh !== null) {
      return { value: fresh, fromCache: true, stale: false };
    }

    const existing = this.inflight.get(key) as
      | Promise<{ value: T; fromCache: boolean; stale: boolean }>
      | undefined;
    if (existing) {
      return existing;
    }

    const promise = (async () => {
      try {
        const value = await loader();
        this.setCache(key, value, ttlMs);
        return { value, fromCache: false, stale: false };
      } catch (err) {
        if (!(err instanceof YouTubeJsError && err.code === 'NOT_FOUND')) {
          const stale = this.getStaleCache<T>(key);
          if (stale !== null) {
            return { value: stale, fromCache: true, stale: true };
          }
        }
        throw err;
      } finally {
        this.inflight.delete(key);
      }
    })();

    this.inflight.set(key, promise);
    return promise;
  }

  async getTrending(options: {
    region?: unknown;
    category?: unknown;
    page?: number;
    limit?: number;
  }): Promise<SyrtisTrendingResponse> {
    const region = normalizeRegion(options.region, this.defaultRegion);
    const requestedCategory =
      typeof options.category === 'string' && options.category.trim()
        ? options.category.trim().toLowerCase().slice(0, 40)
        : 'all';
    const page = Math.max(1, Math.min(20, Math.floor(options.page || 1)));
    const limit = Math.max(1, Math.min(40, Math.floor(options.limit || 24)));

    // Dedicated real YouTube browse feeds for Live / News; default uses Hype Leaderboard (no Music).
    const isLiveCat = requestedCategory === 'live';
    const isNewsCat = requestedCategory === 'news';
    const upstreamSource: SyrtisTrendingResponse['upstreamSource'] = isLiveCat
      ? 'live_feed'
      : isNewsCat
        ? 'news_feed'
        : 'hype_leaderboard';

    const cacheKey = `trending:${region}:${upstreamSource}`;
    const result = await this.cachedFetch(
      cacheKey,
      this.appConfig.youtubeJsTrendingTtlMs,
      async () => {
        const { client } = await this.getClient(region);
        const browseId = isLiveCat
          ? 'UC4R8DWoMoI7CAwX8_LjQHig'
          : isNewsCat
            ? 'UCYfdidRxbB8Qhf0Nx7ioOYw'
            : 'FEhype_leaderboard';

        const response: any = await withTimeout(
          client.actions.execute('/browse', { browseId, parse: true }),
          this.appConfig.youtubeJsTimeoutMs,
          'trending'
        );

        const categoryMap = new Map<string, { label: string; items: SyrtisVideo[] }>();

        if (upstreamSource === 'hype_leaderboard') {
          const shelves: any[] = response?.contents_memo?.get?.('Shelf') || [];
          for (const shelf of shelves) {
            const label = cleanText(shelf?.title, 60);
            if (!label) continue;
            if (EXCLUDED_CATEGORY_NAMES.has(label.toLowerCase())) continue;

            const rawVideos: any[] = [];
            const contentItems = shelf?.content?.items ?? shelf?.content?.contents ?? [];
            if (Array.isArray(contentItems)) {
              rawVideos.push(...contentItems);
            }
            const parsed = dedupeVideos(
              rawVideos
                .map((n) => sanitizeVideoNode(n, 'hype_leaderboard'))
                .filter((v): v is SyrtisVideo => v !== null)
            );
            if (parsed.length > 0) {
              const id = label.toLowerCase().replace(/\s+/g, '_').slice(0, 32);
              categoryMap.set(id, { label, items: parsed });
            }
          }

          if (categoryMap.size === 0) {
            const gridVids: any[] = response?.contents_memo?.get?.('GridVideo') || [];
            const parsed = dedupeVideos(
              gridVids
                .map((n) => sanitizeVideoNode(n, 'hype_leaderboard'))
                .filter((v): v is SyrtisVideo => v !== null)
            );
            if (parsed.length > 0) {
              categoryMap.set('top', { label: region === 'JP' ? 'トップ' : 'Top', items: parsed });
            }
          }
        } else {
          const memoVideos = [
            ...(response?.contents_memo?.get?.('GridVideo') || []),
            ...(response?.contents_memo?.get?.('Video') || []),
            ...(response?.contents_memo?.get?.('LockupView') || []),
          ];
          const parsed = dedupeVideos(
            memoVideos
              .map((n) => sanitizeVideoNode(n, upstreamSource))
              .filter((v): v is SyrtisVideo => v !== null)
          );
          if (parsed.length > 0) {
            categoryMap.set(requestedCategory, {
              label: isLiveCat ? 'ライブ' : 'ニュース',
              items: parsed,
            });
          }
        }

        const allItems = dedupeVideos(
          Array.from(categoryMap.values()).flatMap((c) => c.items)
        );
        return {
          fetchedAt: new Date(this.nowFn()).toISOString(),
          categoryEntries: Array.from(categoryMap.entries()).map(([id, v]) => ({
            id,
            label: v.label,
            items: v.items,
          })),
          allItems,
        };
      }
    );

    const data = result.value;
    const categories: SyrtisTrendingCategory[] = [
      { id: 'all', label: region === 'JP' ? 'すべて' : 'All', count: data.allItems.length },
      ...data.categoryEntries.map((c) => ({ id: c.id, label: c.label, count: c.items.length })),
      { id: 'live', label: region === 'JP' ? 'ライブ' : 'Live', count: 0 },
      { id: 'news', label: region === 'JP' ? 'ニュース' : 'News', count: 0 },
    ];

    let selectedItems = data.allItems;
    if (!isLiveCat && !isNewsCat && requestedCategory !== 'all') {
      const hit = data.categoryEntries.find((c) => c.id === requestedCategory);
      selectedItems = hit ? hit.items : [];
    }

    const start = (page - 1) * limit;
    const pagedItems = selectedItems.slice(start, start + limit);
    return {
      ok: true,
      source: result.fromCache ? 'cache' : upstreamSource,
      upstreamSource,
      ...(result.stale ? { stale: true } : {}),
      region,
      category: requestedCategory,
      categories,
      page,
      limit,
      total: selectedItems.length,
      hasMore: start + limit < selectedItems.length,
      fetchedAt: data.fetchedAt,
      items: pagedItems,
    };
  }

  async search(options: {
    query: string;
    type?: unknown;
    uploadDate?: unknown;
    duration?: unknown;
    sort?: unknown;
    page?: number;
    region?: unknown;
  }): Promise<SyrtisSearchResponse> {
    const region = normalizeRegion(options.region, this.defaultRegion);
    const type = normalizeSearchType(options.type);
    const uploadDate = normalizeUploadDate(options.uploadDate);
    const duration = normalizeDurationFilter(options.duration);
    const sort = normalizeSortFilter(options.sort);
    const page = Math.max(1, Math.min(10, Math.floor(options.page || 1)));
    const query = options.query.trim();

    const cacheKey = `search:${region}:${type}:${uploadDate}:${duration}:${sort}:${page}:${query.toLowerCase()}`;
    const result = await this.cachedFetch(
      cacheKey,
      this.appConfig.youtubeJsSearchTtlMs,
      async () => {
        const contKey = `search:${region}:${type}:${uploadDate}:${duration}:${sort}:${query.toLowerCase()}`;
        let feed: any;

        if (page > 1) {
          const entry = this.continuations.get(contKey);
          if (entry && entry.pages[page - 1]) {
            feed = entry.pages[page - 1];
            entry.lastUsedAt = this.nowFn();
          } else if (entry && entry.pages[page - 2]?.has_continuation) {
            feed = await withTimeout(
              entry.pages[page - 2].getContinuation(),
              this.appConfig.youtubeJsTimeoutMs,
              'search_continuation'
            );
            entry.pages[page - 1] = feed;
            entry.lastUsedAt = this.nowFn();
          }
        }

        if (!feed) {
          const { client } = await this.getClient(region);
          const filters: Types.SearchFilters = {};
          if (type !== 'all') filters.type = type;
          if (uploadDate !== 'all') filters.upload_date = uploadDate;
          if (duration !== 'all') filters.duration = duration;
          if (sort === 'popularity') filters.prioritize = 'popularity';
          else if (sort === 'relevance') filters.prioritize = 'relevance';
          // Note: youtubei.js v18.3.0 SearchFilters.prioritize only supports 'relevance' | 'popularity'.
          // When sort === 'newest', we still fetch cleanly and sort by newest upload_date when not specified.
          if (sort === 'newest' && uploadDate === 'all') {
            filters.upload_date = 'month';
          }

          feed = await withTimeout(
            client.search(query, filters),
            this.appConfig.youtubeJsTimeoutMs,
            'search'
          );
          this.saveContinuation(contKey, feed);
        }

        const videos = dedupeVideos(
          (Array.isArray(feed?.videos) ? feed.videos : [])
            .map((v: any) => sanitizeVideoNode(v, 'youtubejs'))
            .filter((v: SyrtisVideo | null): v is SyrtisVideo => v !== null)
        );
        const channels: SyrtisChannel[] = [];
        const seenCh = new Set<string>();
        for (const c of Array.isArray(feed?.channels) ? feed.channels : []) {
          const parsed = sanitizeChannelCardNode(c);
          if (parsed && !seenCh.has(parsed.channelId)) {
            seenCh.add(parsed.channelId);
            channels.push(parsed);
          }
        }
        const playlists: SyrtisPlaylist[] = [];
        const seenPl = new Set<string>();
        for (const p of Array.isArray(feed?.playlists) ? feed.playlists : []) {
          const parsed = sanitizePlaylistCardNode(p);
          if (parsed && !seenPl.has(parsed.playlistId)) {
            seenPl.add(parsed.playlistId);
            playlists.push(parsed);
          }
        }

        const estimatedRaw = feed?.estimated_results;
        const estimatedResults =
          typeof estimatedRaw === 'number' && Number.isFinite(estimatedRaw) && estimatedRaw >= 0
            ? Math.floor(estimatedRaw)
            : null;

        return {
          fetchedAt: new Date(this.nowFn()).toISOString(),
          estimatedResults,
          hasMore: Boolean(feed?.has_continuation),
          videos,
          channels,
          playlists,
        };
      }
    );

    const data = result.value;
    return {
      ok: true,
      configured: true,
      source: result.fromCache ? 'cache' : 'youtubejs',
      ...(result.stale ? { stale: true } : {}),
      query,
      page,
      estimatedResults: data.estimatedResults,
      hasMore: data.hasMore,
      fetchedAt: data.fetchedAt,
      videos: data.videos,
      channels: data.channels,
      playlists: data.playlists,
    };
  }

  async getSuggestions(options: { query: string; region?: unknown }): Promise<SyrtisSuggestionsResponse> {
    const region = normalizeRegion(options.region, this.defaultRegion);
    const lang = REGION_LANG_MAP[region] || 'ja';
    const query = options.query.trim();
    if (!query) return { ok: true, query: '', suggestions: [] };

    const cacheKey = `suggestions:${region}:${query.toLowerCase()}`;
    const result = await this.cachedFetch(
      cacheKey,
      this.appConfig.youtubeJsSuggestionsTtlMs,
      async () => {
        const timeoutMs = Math.min(this.appConfig.youtubeJsTimeoutMs, 6_000);
        const { client } = await this.getClient(region);
        try {
          const list = await withTimeout(
            client.getSearchSuggestions(query),
            timeoutMs,
            'suggestions'
          );
          const cleaned = (Array.isArray(list) ? list : [])
            .map((s) => cleanText(s, 100))
            .filter((s): s is string => Boolean(s))
            .slice(0, 10);
          if (cleaned.length > 0) return cleaned;
        } catch {
          // youtubei.js@18.3.0 can fail JSON.parse on Japanese Shift_JIS suggest responses;
          // fall through to the fixed UTF-8 YouTube suggest endpoint below.
        }

        const suggestUrl = new URL('https://suggestqueries-clients6.youtube.com/complete/search');
        suggestUrl.searchParams.set('client', 'youtube');
        suggestUrl.searchParams.set('ds', 'yt');
        suggestUrl.searchParams.set('hl', lang);
        suggestUrl.searchParams.set('gl', region);
        suggestUrl.searchParams.set('ie', 'utf-8');
        suggestUrl.searchParams.set('oe', 'utf-8');
        suggestUrl.searchParams.set('q', query);

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const res = await fetch(suggestUrl.toString(), {
            method: 'GET',
            signal: controller.signal,
            headers: { Accept: 'text/javascript, application/json;q=0.9' },
          });
          if (!res.ok) return [];
          const rawText = await res.text();
          const startIdx = rawText.indexOf('(');
          const endIdx = rawText.lastIndexOf(')');
          const jsonSlice =
            startIdx !== -1 && endIdx > startIdx ? rawText.slice(startIdx + 1, endIdx) : rawText;
          const parsed = JSON.parse(jsonSlice) as unknown;
          const rows = Array.isArray(parsed) && Array.isArray(parsed[1]) ? parsed[1] : [];
          return rows
            .map((row) => (Array.isArray(row) ? cleanText(row[0], 100) : null))
            .filter((s): s is string => Boolean(s))
            .slice(0, 10);
        } catch {
          return [];
        } finally {
          clearTimeout(timer);
        }
      }
    );

    return {
      ok: true,
      query,
      suggestions: result.value,
    };
  }

  async getChannel(channelId: string, regionInput?: unknown): Promise<SyrtisChannelResponse> {
    if (!isValidYouTubeChannelId(channelId)) {
      throw new YouTubeJsError('INVALID_INPUT', 'Invalid YouTube channel ID.', 400);
    }
    const region = normalizeRegion(regionInput, this.defaultRegion);
    const cacheKey = `channel:${region}:${channelId}`;

    const result = await this.cachedFetch(
      cacheKey,
      this.appConfig.youtubeJsChannelTtlMs,
      async () => {
        const { client } = await this.getClient(region);
        const ch: any = await withTimeout(
          client.getChannel(channelId),
          this.appConfig.youtubeJsTimeoutMs,
          'channel'
        );
        if (!ch?.metadata?.external_id && !ch?.metadata?.title) {
          throw new YouTubeJsError('NOT_FOUND', 'Channel not found.', 404);
        }

        const availableTabs: YouTubeChannelTab[] = [];
        if (ch.has_home) availableTabs.push('home');
        if (ch.has_videos) availableTabs.push('videos');
        if (ch.has_shorts) availableTabs.push('shorts');
        if (ch.has_live_streams) availableTabs.push('live');
        if (ch.has_playlists) availableTabs.push('playlists');
        if (ch.has_about) availableTabs.push('about');

        let aboutMeta: any = null;
        if (ch.has_about) {
          try {
            const about = await withTimeout<any>(
              ch.getAbout(),
              this.appConfig.youtubeJsTimeoutMs,
              'channel_about'
            );
            aboutMeta = about?.metadata ?? about ?? null;
          } catch {
            // Optional enrichment only
          }
        }

        const bannerUrl =
          pickThumbnailUrl(ch.header?.content?.banner?.image) ??
          pickThumbnailUrl(ch.header?.banner) ??
          null;
        const avatarUrl =
          pickThumbnailUrl(ch.metadata?.avatar) ??
          pickThumbnailUrl(ch.header?.content?.image?.avatar?.image) ??
          pickThumbnailUrl(ch.header?.author?.thumbnails) ??
          null;

        const subscriberText = cleanText(aboutMeta?.subscriber_count, 80);
        const videoCountText = cleanText(aboutMeta?.video_count, 80);
        const viewCountText = cleanText(aboutMeta?.view_count, 80);

        const channel: SyrtisChannel = {
          channelId: isValidYouTubeChannelId(ch.metadata?.external_id)
            ? ch.metadata.external_id
            : channelId,
          title: cleanText(ch.metadata?.title, 140) || channelId,
          description:
            cleanText(aboutMeta?.description, 2000) ??
            cleanText(ch.metadata?.description, 2000),
          avatar: avatarUrl,
          banner: bannerUrl,
          subscriberCount: parseLocalizedCount(subscriberText),
          subscriberText,
          videoCount: parseLocalizedCount(videoCountText),
          videoCountText,
          viewCount: parseLocalizedCount(viewCountText),
          viewCountText,
          country: cleanText(aboutMeta?.country, 80),
          joinedDate: cleanText(aboutMeta?.joined_date, 80),
          verified:
            typeof ch.header?.author?.is_verified === 'boolean'
              ? ch.header.author.is_verified
              : null,
          availableTabs,
        };

        return {
          fetchedAt: new Date(this.nowFn()).toISOString(),
          channel,
        };
      }
    );

    return {
      ok: true,
      source: result.fromCache ? 'cache' : 'youtubejs',
      ...(result.stale ? { stale: true } : {}),
      fetchedAt: result.value.fetchedAt,
      channel: result.value.channel,
    };
  }

  async getChannelVideos(options: {
    channelId: string;
    tab?: unknown;
    sort?: unknown;
    page?: number;
    region?: unknown;
  }): Promise<SyrtisChannelVideosResponse> {
    if (!isValidYouTubeChannelId(options.channelId)) {
      throw new YouTubeJsError('INVALID_INPUT', 'Invalid YouTube channel ID.', 400);
    }
    const channelId = options.channelId;
    const region = normalizeRegion(options.region, this.defaultRegion);
    const tab = normalizeChannelTab(options.tab);
    const sort = normalizeChannelSort(options.sort);
    const page = Math.max(1, Math.min(10, Math.floor(options.page || 1)));

    const cacheKey = `channel_videos:${region}:${channelId}:${tab}:${sort}:${page}`;
    const result = await this.cachedFetch(
      cacheKey,
      this.appConfig.youtubeJsChannelVideosTtlMs,
      async () => {
        const contKey = `channel_videos:${region}:${channelId}:${tab}:${sort}`;
        let feed: any;

        if (page > 1) {
          const entry = this.continuations.get(contKey);
          if (entry && entry.pages[page - 1]) {
            feed = entry.pages[page - 1];
            entry.lastUsedAt = this.nowFn();
          } else if (entry && entry.pages[page - 2]?.has_continuation) {
            feed = await withTimeout(
              entry.pages[page - 2].getContinuation(),
              this.appConfig.youtubeJsTimeoutMs,
              'channel_videos_cont'
            );
            entry.pages[page - 1] = feed;
            entry.lastUsedAt = this.nowFn();
          }
        }

        if (!feed) {
          const { client } = await this.getClient(region);
          const ch: any = await withTimeout(
            client.getChannel(channelId),
            this.appConfig.youtubeJsTimeoutMs,
            'channel_for_videos'
          );

          if (tab === 'home') {
            feed = ch.has_home ? await ch.getHome() : ch;
          } else if (tab === 'shorts') {
            if (!ch.has_shorts) {
              return { fetchedAt: new Date(this.nowFn()).toISOString(), items: [], hasMore: false };
            }
            feed = await withTimeout(ch.getShorts(), this.appConfig.youtubeJsTimeoutMs, 'channel_shorts');
          } else if (tab === 'live') {
            if (!ch.has_live_streams) {
              return { fetchedAt: new Date(this.nowFn()).toISOString(), items: [], hasMore: false };
            }
            feed = await withTimeout(ch.getLiveStreams(), this.appConfig.youtubeJsTimeoutMs, 'channel_live');
          } else {
            if (!ch.has_videos) {
              return { fetchedAt: new Date(this.nowFn()).toISOString(), items: [], hasMore: false };
            }
            feed = await withTimeout(ch.getVideos(), this.appConfig.youtubeJsTimeoutMs, 'channel_videos');
            if (sort !== 'latest' && Array.isArray(feed?.sort_filters) && feed.sort_filters.length > 0) {
              const targetNames =
                sort === 'popular'
                  ? ['popular', '人気の動画', '人気']
                  : ['oldest', '古い順'];
              const matched = feed.sort_filters.find((f: string) =>
                targetNames.some((t) => f.toLowerCase().includes(t))
              );
              if (matched) {
                try {
                  feed = await withTimeout(
                    feed.applySort(matched),
                    this.appConfig.youtubeJsTimeoutMs,
                    'channel_sort'
                  );
                } catch {
                  // Keep default order if sort endpoint fails
                }
              }
            }
          }
          this.saveContinuation(contKey, feed);
        }

        const rawList: any[] = Array.isArray(feed?.videos) ? feed.videos : [];
        const mappedVideos: Array<SyrtisVideo | null> = rawList.map((v): SyrtisVideo | null => {
          const parsed = sanitizeVideoNode(v, 'youtubejs');
          if (!parsed) return null;
          return {
            ...parsed,
            channelId: parsed.channelId ?? channelId,
            isShort: tab === 'shorts' ? true : parsed.isShort,
            isLive: tab === 'live' ? true : parsed.isLive,
          };
        });
        const items = dedupeVideos(mappedVideos.filter((v): v is SyrtisVideo => v !== null));

        return {
          fetchedAt: new Date(this.nowFn()).toISOString(),
          items,
          hasMore: Boolean(feed?.has_continuation),
        };
      }
    );

    return {
      ok: true,
      source: result.fromCache ? 'cache' : 'youtubejs',
      ...(result.stale ? { stale: true } : {}),
      channelId,
      tab,
      sort,
      page,
      hasMore: result.value.hasMore,
      fetchedAt: result.value.fetchedAt,
      items: result.value.items,
    };
  }

  async getChannelPlaylists(options: {
    channelId: string;
    page?: number;
    region?: unknown;
  }): Promise<SyrtisChannelPlaylistsResponse> {
    if (!isValidYouTubeChannelId(options.channelId)) {
      throw new YouTubeJsError('INVALID_INPUT', 'Invalid YouTube channel ID.', 400);
    }
    const channelId = options.channelId;
    const region = normalizeRegion(options.region, this.defaultRegion);
    const page = Math.max(1, Math.min(10, Math.floor(options.page || 1)));

    const cacheKey = `channel_playlists:${region}:${channelId}:${page}`;
    const result = await this.cachedFetch(
      cacheKey,
      this.appConfig.youtubeJsPlaylistTtlMs,
      async () => {
        const contKey = `channel_playlists:${region}:${channelId}`;
        let feed: any;

        if (page > 1) {
          const entry = this.continuations.get(contKey);
          if (entry && entry.pages[page - 1]) {
            feed = entry.pages[page - 1];
            entry.lastUsedAt = this.nowFn();
          } else if (entry && entry.pages[page - 2]?.has_continuation) {
            feed = await withTimeout(
              entry.pages[page - 2].getContinuation(),
              this.appConfig.youtubeJsTimeoutMs,
              'channel_playlists_cont'
            );
            entry.pages[page - 1] = feed;
            entry.lastUsedAt = this.nowFn();
          }
        }

        if (!feed) {
          const { client } = await this.getClient(region);
          const ch: any = await withTimeout(
            client.getChannel(channelId),
            this.appConfig.youtubeJsTimeoutMs,
            'channel_for_playlists'
          );
          if (!ch.has_playlists) {
            return { fetchedAt: new Date(this.nowFn()).toISOString(), items: [], hasMore: false };
          }
          feed = await withTimeout(
            ch.getPlaylists(),
            this.appConfig.youtubeJsTimeoutMs,
            'channel_playlists'
          );
          this.saveContinuation(contKey, feed);
        }

        const items: SyrtisPlaylist[] = [];
        const seen = new Set<string>();
        for (const p of Array.isArray(feed?.playlists) ? feed.playlists : []) {
          const parsed = sanitizePlaylistCardNode(p);
          if (parsed && !seen.has(parsed.playlistId)) {
            seen.add(parsed.playlistId);
            items.push({
              ...parsed,
              channelId: parsed.channelId ?? channelId,
            });
          }
        }

        return {
          fetchedAt: new Date(this.nowFn()).toISOString(),
          items,
          hasMore: Boolean(feed?.has_continuation),
        };
      }
    );

    return {
      ok: true,
      source: result.fromCache ? 'cache' : 'youtubejs',
      ...(result.stale ? { stale: true } : {}),
      channelId,
      page,
      hasMore: result.value.hasMore,
      fetchedAt: result.value.fetchedAt,
      items: result.value.items,
    };
  }

  async getVideoInfoAndRelated(
    videoId: string,
    regionInput?: unknown
  ): Promise<{ video: SyrtisVideo; related: SyrtisRelatedResponse }> {
    if (!isValidYouTubeVideoId(videoId)) {
      throw new YouTubeJsError('INVALID_INPUT', 'Invalid YouTube video ID.', 400);
    }
    const region = normalizeRegion(regionInput, this.defaultRegion);
    const cacheKey = `video_info:${region}:${videoId}`;

    const result = await this.cachedFetch(
      cacheKey,
      this.appConfig.youtubeJsRelatedTtlMs,
      async () => {
        const { client } = await this.getClient(region);
        const info: any = await withTimeout(
          client.getInfo(videoId),
          this.appConfig.youtubeJsTimeoutMs,
          'video_info'
        );
        const basic = info?.basic_info ?? {};
        const ownerAuthor = info?.secondary_info?.owner?.author ?? {};
        const channelIdRaw = basic.channel_id ?? ownerAuthor.id;
        const channelId =
          typeof channelIdRaw === 'string' && isValidYouTubeChannelId(channelIdRaw)
            ? channelIdRaw
            : null;
        const channelName =
          cleanText(basic.author, 120) ?? cleanText(ownerAuthor.name, 120);
        const resolvedTitle =
          cleanText(basic.title, 200) ?? cleanText(info?.primary_info?.title, 200);
        const viewCount = parseLocalizedCount(basic.view_count);
        const duration =
          typeof basic.duration === 'number' && Number.isFinite(basic.duration) && basic.duration > 0
            ? Math.floor(basic.duration)
            : null;

        const video: SyrtisVideo = {
          videoId,
          title: resolvedTitle || `YouTube Video (${videoId})`,
          description: cleanText(basic.short_description, 4000),
          thumbnail: pickThumbnailUrl(basic.thumbnail, videoId),
          channelId,
          channelName,
          channelThumbnail: pickThumbnailUrl(ownerAuthor.thumbnails),
          viewCount,
          viewCountText:
            cleanText(info?.primary_info?.view_count?.short_view_count, 60) ??
            cleanText(info?.primary_info?.view_count?.view_count, 60),
          publishedAt: cleanText(info?.primary_info?.published, 60),
          duration,
          durationText: null,
          isShort: Boolean(basic.is_short || (duration !== null && duration <= 60 && !basic.is_live)),
          isLive: Boolean(basic.is_live),
          source: 'youtubejs',
        };

        const rawWatchNext: any[] = Array.isArray(info?.watch_next_feed)
          ? info.watch_next_feed
          : [];
        const relatedItems = dedupeVideos(
          rawWatchNext
            .map((n) => sanitizeVideoNode(n, 'youtubejs'))
            .filter((v): v is SyrtisVideo => v !== null),
          videoId
        );

        const sameChannelItems = channelName
          ? relatedItems.filter(
              (v) =>
                (channelId && v.channelId === channelId) ||
                v.channelName === channelName
            )
          : [];

        return {
          fetchedAt: new Date(this.nowFn()).toISOString(),
          video,
          relatedItems,
          sameChannelItems,
          hasMore: Boolean(info?.wn_has_continuation),
        };
      }
    );

    const data = result.value;
    const related: SyrtisRelatedResponse = {
      ok: true,
      source: result.fromCache ? 'cache' : 'youtubejs',
      ...(result.stale ? { stale: true } : {}),
      videoId,
      page: 1,
      hasMore: data.hasMore,
      fetchedAt: data.fetchedAt,
      items: data.relatedItems,
      sameChannelItems: data.sameChannelItems,
    };

    return { video: data.video, related };
  }

  async getRelated(videoId: string, regionInput?: unknown): Promise<SyrtisRelatedResponse> {
    const { related } = await this.getVideoInfoAndRelated(videoId, regionInput);
    return related;
  }

  async getPlaylist(options: {
    playlistId: string;
    page?: number;
    region?: unknown;
  }): Promise<SyrtisPlaylistDetailResponse> {
    if (!isValidYouTubePlaylistId(options.playlistId)) {
      throw new YouTubeJsError('INVALID_INPUT', 'Invalid YouTube playlist ID.', 400);
    }
    const playlistId = options.playlistId;
    const region = normalizeRegion(options.region, this.defaultRegion);
    const page = Math.max(1, Math.min(10, Math.floor(options.page || 1)));

    const cacheKey = `playlist:${region}:${playlistId}:${page}`;
    const result = await this.cachedFetch(
      cacheKey,
      this.appConfig.youtubeJsPlaylistTtlMs,
      async () => {
        const contKey = `playlist:${region}:${playlistId}`;
        let pl: any;

        if (page > 1) {
          const entry = this.continuations.get(contKey);
          if (entry && entry.pages[page - 1]) {
            pl = entry.pages[page - 1];
            entry.lastUsedAt = this.nowFn();
          } else if (entry && entry.pages[page - 2]?.has_continuation) {
            pl = await withTimeout(
              entry.pages[page - 2].getContinuation(),
              this.appConfig.youtubeJsTimeoutMs,
              'playlist_cont'
            );
            entry.pages[page - 1] = pl;
            entry.lastUsedAt = this.nowFn();
          }
        }

        if (!pl) {
          const { client } = await this.getClient(region);
          pl = await withTimeout(
            client.getPlaylist(playlistId),
            this.appConfig.youtubeJsTimeoutMs,
            'playlist'
          );
          this.saveContinuation(contKey, pl);
        }

        const info = pl?.info ?? {};
        const authorIdRaw = info.author?.id;
        const playlist: SyrtisPlaylist = {
          playlistId,
          title: cleanText(info.title, 200) || playlistId,
          description: cleanText(info.description, 2000),
          thumbnail: pickThumbnailUrl(info.thumbnails),
          channelId:
            typeof authorIdRaw === 'string' && isValidYouTubeChannelId(authorIdRaw)
              ? authorIdRaw
              : null,
          channelName: cleanText(info.author?.name, 120),
          videoCount: parseLocalizedCount(info.total_items),
          videoCountText: cleanText(info.total_items, 60),
          lastUpdated: cleanText(info.last_updated, 80),
        };

        const rawItems: any[] = Array.isArray(pl?.items) ? pl.items : [];
        const items = dedupeVideos(
          rawItems
            .map((item) => sanitizeVideoNode(item, 'youtubejs'))
            .filter((v): v is SyrtisVideo => v !== null)
        );

        return {
          fetchedAt: new Date(this.nowFn()).toISOString(),
          playlist,
          items,
          hasMore: Boolean(pl?.has_continuation),
        };
      }
    );

    return {
      ok: true,
      source: result.fromCache ? 'cache' : 'youtubejs',
      ...(result.stale ? { stale: true } : {}),
      playlist: result.value.playlist,
      page,
      hasMore: result.value.hasMore,
      fetchedAt: result.value.fetchedAt,
      items: result.value.items,
    };
  }
}
