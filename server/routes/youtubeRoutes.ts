import { execFile } from 'node:child_process';
import dns from 'node:dns';
import fs from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { promisify } from 'node:util';
import express, { Router } from 'express';
import { type AppConfig, config as defaultConfig } from '../config.ts';
import { assertPublicIp } from '../security/ipGuard.ts';
import { fetchWithSsrfGuard, resolveAndValidateAllDns } from '../security/ssrfFetcher.ts';
import { sendJsonMaybeCompressed } from '../utils/httpCompression.ts';
import { logger } from '../utils/logger.ts';
import { extractRequestHost, isProxyOriginRequest } from '../vbrowserPlus/originHelper.ts';
import { SlidingWindowRateLimiter } from '../vbrowserPlus/wispAuth.ts';
import {
  buildYouTubeThumbnailUrl,
  isValidYouTubeChannelId,
  isValidYouTubePlaylistId,
  isValidYouTubeVideoId,
} from '../../src/core/youtubeUtils.ts';
import {
  YouTubeJsError,
  YouTubeJsService,
  normalizeChannelSort,
  normalizeChannelTab,
  normalizeDurationFilter,
  normalizeRegion,
  normalizeSearchType,
  normalizeSortFilter,
  normalizeUploadDate,
  type SyrtisVideo,
} from '../services/youtubeJsService.ts';

const execFileAsync = promisify(execFile);

const MAX_QUERY_LENGTH = 200;
const YTDLP_TIMEOUT_MS = 12_000;
const YTDLP_MEDIA_TIMEOUT_MS = 35_000;
const STREAM_CONNECT_TIMEOUT_MS = 12_000;
const MAX_STREAM_REDIRECTS = 3;
const MAX_INVIDIOUS_RESPONSE_BYTES = 4 * 1024 * 1024;
const MAX_INVIDIOUS_ATTEMPTS = 8;
const INVIDIOUS_DIRECTORY_URL = 'https://api.invidious.io/instances.json?sort_by=type,users';
const INVIDIOUS_DIRECTORY_CACHE_TTL_MS = 15 * 60 * 1000;
const VIDEO_CACHE_TTL_MS = 300_000;
const MEDIA_CACHE_TTL_MS = 300_000;
const CACHE_MAX_ENTRIES = 120;
const VALID_RANGE_HEADER_RE = /^bytes=\d*-\d*$/;
const VALID_CONTENT_RANGE_RE = /^bytes (?:\d+-\d+|\*)\/(?:\d+|\*)$/;
const ALLOWED_MEDIA_EXTS = new Set(['mp4', 'webm']);
const ALLOWED_STREAM_QUALITIES = new Set<YouTubeStreamQuality>([
  'best',
  '1080p',
  '720p',
  '480p',
  '360p',
  '240p',
  '144p',
  'audio',
]);
const DEFAULT_STREAM_QUALITY: YouTubeStreamQuality = '360p';

export const DEFAULT_INVIDIOUS_INSTANCES = [
  'https://invi.susurrando.com',
  'https://echostreamz.com',
  'https://yt.omada.cafe',
  'https://invidious.ducks.party',
  'https://invidious.i234.cyou',
];

const ALLOWED_THUMB_HOSTS = new Set([
  'i.ytimg.com',
  'i9.ytimg.com',
  'img.youtube.com',
  'yt3.ggpht.com',
]);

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
  isShort?: boolean;
  isLive?: boolean;
}

export interface YouTubeVideoDetail extends YouTubeVideoSummary {
  metadataSource: 'youtubejs' | 'invidious' | 'ytdlp' | 'fallback';
}

export type YouTubeStreamQuality =
  | 'best'
  | '1080p'
  | '720p'
  | '480p'
  | '360p'
  | '240p'
  | '144p'
  | 'audio';

export interface YouTubeStreamCandidate {
  quality: YouTubeStreamQuality;
  label: string;
  url: string;
  mimeType: string;
  height: number | null;
  ext: string;
  requiresAudio?: boolean;
}

export interface ResolvedInvidiousMedia {
  videoId: string;
  title: string;
  channelTitle: string;
  durationSeconds: number | null;
  instanceOrigin?: string;
  defaultQuality: YouTubeStreamQuality;
  candidates: YouTubeStreamCandidate[];
  audioCandidate?: { url: string; mimeType: string; ext: string };
  metadata: YouTubeVideoDetail;
}

export type ResolvedYtdlpMedia = ResolvedInvidiousMedia;

export interface ValidatedStreamTarget {
  url: URL;
  host: string;
  pinnedAddress: string;
  pinnedFamily: number;
}

export interface YouTubeStreamFetchResult {
  statusCode: number;
  contentType: string;
  contentLength: string | null;
  contentRange: string | null;
  acceptRanges: string;
  stream: Readable;
  abort: () => void;
}

export type DnsLookupAllFn = (
  hostname: string
) => Promise<Array<{ address: string; family: number }>>;

export type YouTubeStreamFetcher = (
  targetUrl: string,
  options: {
    rangeHeader?: string;
    signal?: AbortSignal;
    lookupFn?: DnsLookupAllFn;
    allowedInstanceOrigin?: string;
  }
) => Promise<YouTubeStreamFetchResult>;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const videoCache = new Map<string, CacheEntry<YouTubeVideoDetail>>();
const mediaCache = new Map<string, CacheEntry<ResolvedInvidiousMedia>>();
const invidiousTrendingCache = new Map<string, CacheEntry<{ fetchedAt: string; items: SyrtisVideo[] }>>();
let discoveredInvidiousCache: { instances: string[]; expiresAt: number } | null = null;
const INVIDIOUS_TRENDING_CACHE_TTL_MS = 10 * 60 * 1000;

function getCached<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  cache.delete(key);
  cache.set(key, entry);
  return entry.value;
}

function setCached<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
  value: T,
  ttlMs: number
): void {
  if (cache.size >= CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function clearYouTubeCaches(): void {
  videoCache.clear();
  mediaCache.clear();
  invidiousTrendingCache.clear();
  discoveredInvidiousCache = null;
}

function isStrictSameOrigin(req: express.Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (origin === 'null') return false;
  const host = extractRequestHost(req);
  if (!host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host;
  } catch {
    return false;
  }
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .trim()
    .slice(0, maxLen);
}

function sanitizeThumbnailUrl(raw: unknown, fallbackVideoId: string): string {
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = new URL(raw.trim());
      if (parsed.protocol === 'https:' && ALLOWED_THUMB_HOSTS.has(parsed.hostname.toLowerCase())) {
        return parsed.toString();
      }
    } catch {
      // fall through to canonical thumbnail URL
    }
  }
  return buildYouTubeThumbnailUrl(fallbackVideoId);
}

function parseOptionalCount(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Math.floor(raw);
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const parsed = Number.parseInt(raw.trim(), 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

function formatYtdlpUploadDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^\d{8}$/.test(trimmed)) {
    return `${trimmed.slice(0, 4)}-${trimmed.slice(4, 6)}-${trimmed.slice(6, 8)}`;
  }
  return null;
}

/**
 * Explicitly extracts ONLY safe metadata fields from yt-dlp JSON output.
 * Stream URLs, format lists, headers, and cookies are strictly discarded.
 */
export function sanitizeYtdlpMetadata(
  rawJson: Record<string, unknown>,
  videoId: string
): YouTubeVideoDetail {
  const durationSeconds = parseOptionalCount(rawJson.duration);
  const title = cleanText(rawJson.title, 200) || `YouTube Video (${videoId})`;
  const channelTitle =
    cleanText(rawJson.channel, 120) ||
    cleanText(rawJson.uploader, 120) ||
    cleanText(rawJson.uploader_id, 120) ||
    'YouTube';
  const description = cleanText(rawJson.description, 2000);
  const thumbnailUrl = sanitizeThumbnailUrl(rawJson.thumbnail, videoId);
  const publishedAt = formatYtdlpUploadDate(rawJson.upload_date);
  const viewCount = parseOptionalCount(rawJson.view_count);

  return {
    videoId,
    title,
    channelTitle,
    thumbnailUrl,
    publishedAt,
    durationSeconds,
    viewCount,
    description,
    isShort: durationSeconds !== null && durationSeconds > 0 && durationSeconds <= 60,
    metadataSource: 'ytdlp',
  };
}

export function resolveYtdlpBinary(appConfig: AppConfig): string | null {
  if (appConfig.ytdlpBinaryPath) {
    try {
      if (fs.existsSync(appConfig.ytdlpBinaryPath)) {
        return appConfig.ytdlpBinaryPath;
      }
    } catch {
      return null;
    }
    return null;
  }

  const pathEnv = process.env.PATH || '';
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    const candidate = path.join(dir, 'yt-dlp');
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      // continue searching PATH
    }
  }
  return null;
}

function isGooglevideoHostname(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/\.$/, '');
  if (!host || net.isIP(host)) return false;
  return host.endsWith('.googlevideo.com') && host.length > '.googlevideo.com'.length;
}

async function defaultDnsLookupAll(
  hostname: string
): Promise<Array<{ address: string; family: number }>> {
  const records = await dns.promises.lookup(hostname, { all: true, verbatim: true });
  return records.map((r) => ({ address: r.address, family: r.family }));
}

const youtubeMediaHttpsAgent = new https.Agent({
  keepAlive: true,
  keepAliveMsecs: 15_000,
  maxSockets: 64,
  maxFreeSockets: 16,
  scheduling: 'lifo',
});

function normalizeTrustedInstanceOrigin(raw: string | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '443') return null;
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if (!host || net.isIP(host)) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function isAllowedInvidiousStreamPath(pathname: string): boolean {
  return (
    pathname === '/videoplayback' ||
    pathname.startsWith('/videoplayback/') ||
    pathname === '/latest_version' ||
    pathname.startsWith('/latest_version/')
  );
}

export async function validateStreamUrl(
  rawUrl: string,
  allowedInstanceOrigin?: string,
  lookupFn: DnsLookupAllFn = defaultDnsLookupAll
): Promise<ValidatedStreamTarget> {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('Stream URL is empty.');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Stream URL is malformed.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS media streams are permitted.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Stream URL must not include credentials.');
  }
  if (parsed.port && parsed.port !== '443') {
    throw new Error('Stream URL must use the default HTTPS port.');
  }
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  const trustedOrigin = normalizeTrustedInstanceOrigin(allowedInstanceOrigin);
  const isAllowedGooglevideo = isGooglevideoHostname(host);
  const isAllowedInstanceStream =
    Boolean(trustedOrigin) &&
    parsed.origin === trustedOrigin &&
    isAllowedInvidiousStreamPath(parsed.pathname);

  if (!isAllowedGooglevideo && !isAllowedInstanceStream) {
    throw new Error('Stream host is not an allowed YouTube media host.');
  }

  let first: { address: string; family: number };
  if (lookupFn === defaultDnsLookupAll) {
    const targets = await resolveAndValidateAllDns(host);
    if (targets.length === 0) {
      throw new Error('Unable to resolve stream host.');
    }
    first = targets[0];
  } else {
    const records = await lookupFn(host);
    if (!Array.isArray(records) || records.length === 0) {
      throw new Error('Unable to resolve stream host.');
    }
    for (const record of records) {
      assertPublicIp(record.address);
    }
    first = records[0];
  }
  return {
    url: parsed,
    host,
    pinnedAddress: first.address,
    pinnedFamily: first.family || (net.isIPv6(first.address) ? 6 : 4),
  };
}

export async function validateGooglevideoStreamUrl(
  rawUrl: string,
  lookupFn: DnsLookupAllFn = defaultDnsLookupAll
): Promise<ValidatedStreamTarget> {
  return validateStreamUrl(rawUrl, undefined, lookupFn);
}

function isAllowedMediaContentType(rawContentType: string | undefined): string | null {
  if (!rawContentType) return null;
  const base = rawContentType.split(';')[0].trim().toLowerCase();
  if (base.startsWith('video/') || base.startsWith('audio/')) {
    return base;
  }
  return null;
}

function isSyntacticallyAllowedFormatUrl(
  rawUrl: unknown,
  allowedInstanceOrigin?: string
): rawUrl is string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (
      parsed.protocol !== 'https:' ||
      parsed.username ||
      parsed.password ||
      (parsed.port && parsed.port !== '443')
    ) {
      return false;
    }
    if (isGooglevideoHostname(parsed.hostname)) return true;
    const trustedOrigin = normalizeTrustedInstanceOrigin(allowedInstanceOrigin);
    return (
      Boolean(trustedOrigin) &&
      parsed.origin === trustedOrigin &&
      isAllowedInvidiousStreamPath(parsed.pathname)
    );
  } catch {
    return false;
  }
}

interface RawFormatEntry {
  url?: unknown;
  ext?: unknown;
  vcodec?: unknown;
  acodec?: unknown;
  height?: unknown;
  has_drm?: unknown;
  drm?: unknown;
  protocol?: unknown;
  tbr?: unknown;
}

function normalizeCandidateFromFormat(f: RawFormatEntry): {
  url: string;
  ext: string;
  mimeType: string;
  height: number | null;
  tbr: number;
} | null {
  if (f.has_drm === true || Boolean(f.drm)) return null;
  if (typeof f.protocol === 'string' && f.protocol !== 'https') return null;
  if (!isSyntacticallyAllowedFormatUrl(f.url)) return null;

  const vcodec = typeof f.vcodec === 'string' ? f.vcodec.trim().toLowerCase() : '';
  const acodec = typeof f.acodec === 'string' ? f.acodec.trim().toLowerCase() : '';
  if (!vcodec || vcodec === 'none' || !acodec || acodec === 'none') return null;

  const ext = typeof f.ext === 'string' ? f.ext.trim().toLowerCase() : 'mp4';
  if (!ALLOWED_MEDIA_EXTS.has(ext)) return null;

  const height =
    typeof f.height === 'number' && Number.isFinite(f.height) && f.height > 0
      ? Math.round(f.height)
      : null;
  const tbr = typeof f.tbr === 'number' && Number.isFinite(f.tbr) && f.tbr > 0 ? f.tbr : 0;

  return {
    url: f.url.trim(),
    ext,
    mimeType: ext === 'webm' ? 'video/webm' : 'video/mp4',
    height,
    tbr,
  };
}

/**
 * Selects progressive (audio+video), non-DRM HTTPS streams from yt-dlp JSON output.
 * Returned candidate URLs are kept strictly server-side and never serialized to clients.
 */
export function extractProgressiveCandidates(
  rawJson: Record<string, unknown>
): YouTubeStreamCandidate[] {
  const pool: Array<{
    url: string;
    ext: string;
    mimeType: string;
    height: number | null;
    tbr: number;
  }> = [];

  if (Array.isArray(rawJson.formats)) {
    for (const entry of rawJson.formats) {
      if (entry && typeof entry === 'object') {
        const normalized = normalizeCandidateFromFormat(entry as RawFormatEntry);
        if (normalized) pool.push(normalized);
      }
    }
  }

  if (pool.length === 0 && typeof rawJson.url === 'string') {
    const fallback = normalizeCandidateFromFormat(rawJson as RawFormatEntry);
    if (fallback) pool.push(fallback);
  }

  if (pool.length === 0) return [];

  const rankCandidate = (a: (typeof pool)[number], b: (typeof pool)[number]) => {
    const extScoreA = a.ext === 'mp4' ? 1 : 0;
    const extScoreB = b.ext === 'mp4' ? 1 : 0;
    const heightDiff = (b.height ?? 0) - (a.height ?? 0);
    if (heightDiff !== 0) return heightDiff;
    if (extScoreB !== extScoreA) return extScoreB - extScoreA;
    return b.tbr - a.tbr;
  };

  const sorted = [...pool].sort(rankCandidate);
  const out: YouTubeStreamCandidate[] = [];
  const best = sorted[0];
  out.push({
    quality: 'best',
    label: best.height ? `${best.height}p (${best.ext})` : `Best (${best.ext})`,
    url: best.url,
    mimeType: best.mimeType,
    height: best.height,
    ext: best.ext,
  });

  const bucketSpecs: Array<{
    quality: YouTubeStreamQuality;
    minH: number;
    maxH: number;
    fallbackLabel: string;
  }> = [
    { quality: '720p', minH: 600, maxH: 720, fallbackLabel: '720p' },
    { quality: '480p', minH: 400, maxH: 540, fallbackLabel: '480p' },
    { quality: '360p', minH: 240, maxH: 399, fallbackLabel: '360p' },
  ];

  const seenUrls = new Set<string>([best.url]);
  for (const spec of bucketSpecs) {
    const match = sorted.find(
      (c) => c.height !== null && c.height >= spec.minH && c.height <= spec.maxH
    );
    if (match && !seenUrls.has(match.url)) {
      seenUrls.add(match.url);
      out.push({
        quality: spec.quality,
        label: `${spec.fallbackLabel} (${match.ext})`,
        url: match.url,
        mimeType: match.mimeType,
        height: match.height,
        ext: match.ext,
      });
    }
  }

  return out;
}

function parseInvidiousHeight(entry: Record<string, unknown>): number | null {
  const qualityLabel = typeof entry.qualityLabel === 'string' ? entry.qualityLabel : '';
  const labelMatch = qualityLabel.match(/(\d{3,4})p/i);
  if (labelMatch) {
    const h = Number.parseInt(labelMatch[1], 10);
    if (Number.isFinite(h) && h > 0) return h;
  }

  const resolution = typeof entry.resolution === 'string' ? entry.resolution : '';
  const resMatch = resolution.match(/^\d+x(\d{3,4})$/i);
  if (resMatch) {
    const h = Number.parseInt(resMatch[1], 10);
    if (Number.isFinite(h) && h > 0) return h;
  }

  const itag = typeof entry.itag === 'string' || typeof entry.itag === 'number'
    ? String(entry.itag).trim()
    : '';
  if (itag === '18' || itag === '43') return 360;
  if (itag === '59' || itag === '78') return 480;
  if (itag === '22' || itag === '45') return 720;
  if (itag === '37') return 1080;

  const quality = typeof entry.quality === 'string' ? entry.quality.trim().toLowerCase() : '';
  if (quality === 'small') return 240;
  if (quality === 'medium') return 360;
  if (quality === 'large') return 480;
  if (quality === 'hd720') return 720;
  if (quality === 'hd1080') return 1080;
  return null;
}

function parseInvidiousExt(entry: Record<string, unknown>): string | null {
  const container =
    typeof entry.container === 'string' ? entry.container.trim().toLowerCase() : '';
  if (ALLOWED_MEDIA_EXTS.has(container)) return container;

  const type = typeof entry.type === 'string' ? entry.type.toLowerCase() : '';
  if (type.includes('video/mp4')) return 'mp4';
  if (type.includes('video/webm')) return 'webm';
  return null;
}

export function sanitizeInvidiousMetadata(
  rawJson: Record<string, unknown>,
  videoId: string
): YouTubeVideoDetail {
  const title = cleanText(rawJson.title, 200) || `YouTube Video (${videoId})`;
  const channelTitle = cleanText(rawJson.author, 120) || 'YouTube';
  const durationSeconds =
    typeof rawJson.lengthSeconds === 'number' &&
    Number.isFinite(rawJson.lengthSeconds) &&
    rawJson.lengthSeconds >= 0
      ? Math.round(rawJson.lengthSeconds)
      : null;
  const viewCount =
    typeof rawJson.viewCount === 'number' &&
    Number.isFinite(rawJson.viewCount) &&
    rawJson.viewCount >= 0
      ? Math.round(rawJson.viewCount)
      : null;
  const publishedAt =
    typeof rawJson.published === 'number' &&
    Number.isFinite(rawJson.published) &&
    rawJson.published > 0
      ? new Date(rawJson.published * 1000).toISOString().slice(0, 10)
      : null;
  const description = cleanText(rawJson.description, 600);
  let thumbnailUrl = buildYouTubeThumbnailUrl(videoId);
  if (Array.isArray(rawJson.videoThumbnails)) {
    for (const t of rawJson.videoThumbnails) {
      if (t && typeof t === 'object' && typeof (t as { url?: unknown }).url === 'string') {
        const rawThumb = (t as { url: string }).url;
        if (rawThumb.includes('i.ytimg.com') || rawThumb.includes('i9.ytimg.com')) {
          thumbnailUrl = sanitizeThumbnailUrl(rawThumb, videoId);
          break;
        }
      }
    }
  }

  return {
    videoId,
    title,
    channelTitle,
    thumbnailUrl,
    publishedAt,
    durationSeconds,
    viewCount,
    description,
    channelId: typeof rawJson.authorId === 'string' ? rawJson.authorId : null,
    isLive: rawJson.liveNow === true,
    metadataSource: 'invidious',
  };
}

/**
 * Extracts progressive (audio+video), non-DRM HTTPS streams from Invidious /api/v1/videos/:id.
 * Allows either googlevideo.com URLs or /videoplayback|/latest_version on the matching instanceOrigin.
 * Always keeps an explicit '360p' option when available so 360p can be selected as the default quality.
 */
export function extractInvidiousCandidates(
  rawJson: Record<string, unknown>,
  instanceOrigin?: string
): YouTubeStreamCandidate[] {
  const streams = Array.isArray(rawJson.formatStreams) ? rawJson.formatStreams : [];
  const trustedOrigin = normalizeTrustedInstanceOrigin(instanceOrigin);
  const pool: Array<{
    url: string;
    ext: string;
    mimeType: string;
    height: number | null;
    tbr: number;
  }> = [];

  for (const rawEntry of streams) {
    if (!rawEntry || typeof rawEntry !== 'object') continue;
    const entry = rawEntry as Record<string, unknown>;
    if (entry.drm === true || entry.has_drm === true) continue;

    const rawUrl = typeof entry.url === 'string' ? entry.url.trim() : '';
    if (!rawUrl) continue;

    let resolvedUrl = rawUrl;
    if (rawUrl.startsWith('/') && trustedOrigin) {
      try {
        resolvedUrl = new URL(rawUrl, trustedOrigin).toString();
      } catch {
        continue;
      }
    }
    if (!isSyntacticallyAllowedFormatUrl(resolvedUrl, trustedOrigin ?? undefined)) {
      continue;
    }

    const ext = parseInvidiousExt(entry);
    if (!ext) continue;

    const height = parseInvidiousHeight(entry);
    const rawBitrate =
      typeof entry.bitrate === 'string' || typeof entry.bitrate === 'number'
        ? Number.parseFloat(String(entry.bitrate))
        : 0;
    const tbr = Number.isFinite(rawBitrate) && rawBitrate > 0 ? rawBitrate : 0;

    pool.push({
      url: resolvedUrl,
      ext,
      mimeType: ext === 'webm' ? 'video/webm' : 'video/mp4',
      height,
      tbr,
    });
  }

  if (pool.length === 0) return [];

  const rankCandidate = (a: (typeof pool)[number], b: (typeof pool)[number]) => {
    const extScoreA = a.ext === 'mp4' ? 1 : 0;
    const extScoreB = b.ext === 'mp4' ? 1 : 0;
    const heightDiff = (b.height ?? 0) - (a.height ?? 0);
    if (heightDiff !== 0) return heightDiff;
    if (extScoreB !== extScoreA) return extScoreB - extScoreA;
    return b.tbr - a.tbr;
  };

  const sorted = [...pool].sort(rankCandidate);
  const out: YouTubeStreamCandidate[] = [];

  const bucketSpecs: Array<{
    quality: YouTubeStreamQuality;
    minH: number;
    maxH: number;
    fallbackLabel: string;
  }> = [
    { quality: '360p', minH: 240, maxH: 399, fallbackLabel: '360p' },
    { quality: '480p', minH: 400, maxH: 540, fallbackLabel: '480p' },
    { quality: '720p', minH: 600, maxH: 720, fallbackLabel: '720p' },
  ];

  const addedUrls = new Set<string>();
  for (const spec of bucketSpecs) {
    const match = sorted.find(
      (c) => c.height !== null && c.height >= spec.minH && c.height <= spec.maxH
    );
    if (match && !addedUrls.has(match.url)) {
      addedUrls.add(match.url);
      out.push({
        quality: spec.quality,
        label: `${spec.fallbackLabel} (${match.ext})`,
        url: match.url,
        mimeType: match.mimeType,
        height: match.height,
        ext: match.ext,
      });
    }
  }

  const best = sorted[0];
  if (!addedUrls.has(best.url)) {
    out.push({
      quality: 'best',
      label: best.height ? `${best.height}p (${best.ext})` : `Best (${best.ext})`,
      url: best.url,
      mimeType: best.mimeType,
      height: best.height,
      ext: best.ext,
    });
  } else if (out.length === 0) {
    out.push({
      quality: 'best',
      label: best.height ? `${best.height}p (${best.ext})` : `Best (${best.ext})`,
      url: best.url,
      mimeType: best.mimeType,
      height: best.height,
      ext: best.ext,
    });
  }

  // Keep progressive 360p first when present so default playback uses a single stream.
  out.sort((a, b) => {
    if (a.quality === DEFAULT_STREAM_QUALITY) return -1;
    if (b.quality === DEFAULT_STREAM_QUALITY) return 1;
    return (b.height ?? 0) - (a.height ?? 0);
  });

  return out;
}

function extractInvidiousAudioCandidate(
  rawJson: Record<string, unknown>,
  instanceOrigin?: string
): { url: string; mimeType: string; ext: string } | undefined {
  const adaptive = Array.isArray(rawJson.adaptiveFormats) ? rawJson.adaptiveFormats : [];
  const trustedOrigin = normalizeTrustedInstanceOrigin(instanceOrigin);
  const audioPool: Array<{ url: string; mimeType: string; ext: string; bitrate: number; isM4a: boolean }> = [];

  for (const rawEntry of adaptive) {
    if (!rawEntry || typeof rawEntry !== 'object') continue;
    const entry = rawEntry as Record<string, unknown>;
    if (entry.drm === true || entry.has_drm === true) continue;
    const type = typeof entry.type === 'string' ? entry.type.toLowerCase() : '';
    const container = typeof entry.container === 'string' ? entry.container.toLowerCase() : '';
    const isM4a = type.includes('audio/mp4') || container === 'm4a';
    const isWebm = type.includes('audio/webm') || container === 'webm';
    if (!isM4a && !isWebm) continue;

    const rawUrl = typeof entry.url === 'string' ? entry.url.trim() : '';
    if (!rawUrl) continue;
    let resolvedUrl = rawUrl;
    if (rawUrl.startsWith('/') && trustedOrigin) {
      try {
        resolvedUrl = new URL(rawUrl, trustedOrigin).toString();
      } catch {
        continue;
      }
    }
    if (!isSyntacticallyAllowedFormatUrl(resolvedUrl, trustedOrigin ?? undefined)) continue;

    const rawBitrate =
      typeof entry.bitrate === 'string' || typeof entry.bitrate === 'number'
        ? Number.parseFloat(String(entry.bitrate))
        : 0;
    audioPool.push({
      url: resolvedUrl,
      mimeType: isM4a ? 'audio/mp4' : 'audio/webm',
      ext: isM4a ? 'm4a' : 'webm',
      bitrate: Number.isFinite(rawBitrate) && rawBitrate > 0 ? rawBitrate : 0,
      isM4a,
    });
  }

  if (audioPool.length === 0) return undefined;
  audioPool.sort((a, b) => {
    if (a.isM4a !== b.isM4a) return a.isM4a ? -1 : 1;
    // Prefer standard ~128kbps range (itag 140) over ultra-low streams
    return b.bitrate - a.bitrate;
  });
  const best = audioPool[0];
  return { url: best.url, mimeType: best.mimeType, ext: best.ext };
}

function mergeInvidiousAdaptiveCandidates(
  progressive: YouTubeStreamCandidate[],
  rawJson: Record<string, unknown>,
  instanceOrigin: string | undefined,
  audioCandidate: { url: string; mimeType: string; ext: string } | undefined
): YouTubeStreamCandidate[] {
  if (!audioCandidate) return progressive;
  const adaptive = Array.isArray(rawJson.adaptiveFormats) ? rawJson.adaptiveFormats : [];
  const trustedOrigin = normalizeTrustedInstanceOrigin(instanceOrigin);

  const pool: Array<{ url: string; height: number; bitrate: number; isAvc: boolean }> = [];
  for (const rawEntry of adaptive) {
    if (!rawEntry || typeof rawEntry !== 'object') continue;
    const entry = rawEntry as Record<string, unknown>;
    if (entry.drm === true || entry.has_drm === true) continue;
    const type = typeof entry.type === 'string' ? entry.type.toLowerCase() : '';
    const container = typeof entry.container === 'string' ? entry.container.toLowerCase() : '';
    if (!type.includes('video/mp4') && container !== 'mp4') continue;
    // Prefer broadly supported H.264 (avc1) over AV1 (av01) for smooth HTML5 playback.
    const isAvc = type.includes('avc1');
    const isAv1 = type.includes('av01');
    if (isAv1 && !isAvc) continue;

    const rawUrl = typeof entry.url === 'string' ? entry.url.trim() : '';
    if (!rawUrl) continue;
    let resolvedUrl = rawUrl;
    if (rawUrl.startsWith('/') && trustedOrigin) {
      try {
        resolvedUrl = new URL(rawUrl, trustedOrigin).toString();
      } catch {
        continue;
      }
    }
    if (!isSyntacticallyAllowedFormatUrl(resolvedUrl, trustedOrigin ?? undefined)) continue;

    const height = parseInvidiousHeight(entry);
    if (!height || height < 144 || height > 1080) continue;

    const rawBitrate =
      typeof entry.bitrate === 'string' || typeof entry.bitrate === 'number'
        ? Number.parseFloat(String(entry.bitrate))
        : 0;
    pool.push({
      url: resolvedUrl,
      height,
      bitrate: Number.isFinite(rawBitrate) && rawBitrate > 0 ? rawBitrate : 0,
      isAvc,
    });
  }

  if (pool.length === 0) return progressive;

  const existingQualities = new Set(progressive.map((c) => c.quality));
  const out = [...progressive];
  const specs: Array<{ quality: YouTubeStreamQuality; minH: number; maxH: number }> = [
    { quality: '1080p', minH: 900, maxH: 1080 },
    { quality: '720p', minH: 600, maxH: 899 },
    { quality: '480p', minH: 400, maxH: 599 },
    { quality: '360p', minH: 300, maxH: 399 },
    { quality: '240p', minH: 200, maxH: 299 },
    { quality: '144p', minH: 120, maxH: 199 },
  ];

  pool.sort((a, b) => {
    if (a.isAvc !== b.isAvc) return a.isAvc ? -1 : 1;
    if (a.height !== b.height) return b.height - a.height;
    return b.bitrate - a.bitrate;
  });

  for (const spec of specs) {
    if (existingQualities.has(spec.quality)) continue;
    const match = pool.find((p) => p.height >= spec.minH && p.height <= spec.maxH);
    if (match) {
      existingQualities.add(spec.quality);
      out.push({
        quality: spec.quality,
        label: spec.quality,
        url: match.url,
        mimeType: 'video/mp4',
        height: match.height,
        ext: 'mp4',
        requiresAudio: true,
      });
    }
  }

  const order: Record<string, number> = {
    '1080p': 1080,
    '720p': 720,
    best: 700,
    '480p': 480,
    '360p': 360,
    '240p': 240,
    '144p': 144,
  };
  out.sort((a, b) => (order[b.quality] ?? b.height ?? 0) - (order[a.quality] ?? a.height ?? 0));
  return out;
}

function pickDefaultQuality(candidates: YouTubeStreamCandidate[]): YouTubeStreamQuality {
  if (candidates.some((c) => c.quality === DEFAULT_STREAM_QUALITY)) {
    return DEFAULT_STREAM_QUALITY;
  }
  return candidates[0]?.quality ?? DEFAULT_STREAM_QUALITY;
}

export async function defaultStreamFetcher(
  targetUrl: string,
  options: {
    rangeHeader?: string;
    signal?: AbortSignal;
    lookupFn?: DnsLookupAllFn;
    allowedInstanceOrigin?: string;
  } = {}
): Promise<YouTubeStreamFetchResult> {
  let currentUrl = targetUrl;

  for (let redirectCount = 0; redirectCount <= MAX_STREAM_REDIRECTS; redirectCount++) {
    const validated = await validateStreamUrl(
      currentUrl,
      options.allowedInstanceOrigin,
      options.lookupFn
    );

    const useKeepAlive = !options.lookupFn;
    const headers: Record<string, string> = {
      Accept: '*/*',
      Host: validated.host,
      'User-Agent': 'Mozilla/5.0',
      Connection: useKeepAlive ? 'keep-alive' : 'close',
    };
    if (options.rangeHeader && VALID_RANGE_HEADER_RE.test(options.rangeHeader)) {
      headers.Range = options.rangeHeader;
    }

    const result = await new Promise<
      | { kind: 'redirect'; location: string }
      | { kind: 'response'; response: YouTubeStreamFetchResult }
    >((resolve, reject) => {
      let settled = false;
      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        reject(err);
      };

      const req = https.request(
        {
          protocol: 'https:',
          hostname: validated.host,
          port: 443,
          path: `${validated.url.pathname}${validated.url.search}`,
          method: 'GET',
          headers,
          agent: useKeepAlive ? youtubeMediaHttpsAgent : false,
          servername: validated.host,
          timeout: STREAM_CONNECT_TIMEOUT_MS,
          lookup: (_hostname, opts, cb) => {
            if (opts && opts.all) {
              cb(null, [
                {
                  address: validated.pinnedAddress,
                  family: validated.pinnedFamily,
                },
              ]);
              return;
            }
            cb(null, validated.pinnedAddress, validated.pinnedFamily);
          },
        },
        (res) => {
          const status = res.statusCode ?? 0;
          if ([301, 302, 303, 307, 308].includes(status)) {
            const loc = typeof res.headers.location === 'string' ? res.headers.location.trim() : '';
            res.resume();
            if (!loc) {
              fail(new Error('Upstream redirect missing Location header.'));
              return;
            }
            if (settled) return;
            settled = true;
            try {
              const nextUrl = new URL(loc, validated.url).toString();
              resolve({ kind: 'redirect', location: nextUrl });
            } catch {
              reject(new Error('Upstream redirect URL is malformed.'));
            }
            return;
          }

          if (status !== 200 && status !== 206) {
            res.resume();
            fail(new Error(`Upstream media returned HTTP ${status}.`));
            return;
          }

          const contentType = isAllowedMediaContentType(res.headers['content-type']);
          if (!contentType) {
            res.destroy();
            fail(new Error('Upstream did not return a playable audio/video stream.'));
            return;
          }

          const rawLength = res.headers['content-length'];
          const contentLength =
            typeof rawLength === 'string' && /^\d+$/.test(rawLength.trim())
              ? rawLength.trim()
              : null;

          const rawContentRange = res.headers['content-range'];
          const contentRange =
            typeof rawContentRange === 'string' &&
            VALID_CONTENT_RANGE_RE.test(rawContentRange.trim())
              ? rawContentRange.trim()
              : null;

          if (options.signal) {
            options.signal.removeEventListener('abort', onPreHeadersAbort);
          }
          const abort = () => {
            if (!res.destroyed) res.destroy();
            if (!req.destroyed) req.destroy();
          };

          if (options.signal) {
            if (options.signal.aborted) {
              abort();
              fail(new Error('Stream aborted by client.'));
              return;
            }
            options.signal.addEventListener('abort', abort, { once: true });
            res.once('close', () => {
              options.signal?.removeEventListener('abort', abort);
            });
          }

          settled = true;
          resolve({
            kind: 'response',
            response: {
              statusCode: status,
              contentType,
              contentLength,
              contentRange,
              acceptRanges: 'bytes',
              stream: res,
              abort,
            },
          });
        }
      );

      const onPreHeadersAbort = () => {
        if (!req.destroyed) req.destroy();
      };

      req.on('timeout', () => {
        req.destroy();
        fail(new Error('Upstream media connection timed out.'));
      });
      req.on('error', (err) => {
        fail(err instanceof Error ? err : new Error('Upstream media request failed.'));
      });

      if (options.signal) {
        if (options.signal.aborted) {
          req.destroy();
          fail(new Error('Stream aborted by client.'));
          return;
        }
        options.signal.addEventListener('abort', onPreHeadersAbort, { once: true });
      }

      req.end();
    });

    if (result.kind === 'redirect') {
      currentUrl = result.location;
      continue;
    }
    return result.response;
  }

  throw new Error('Too many upstream media redirects.');
}

export interface YouTubeRouterDeps {
  appConfig?: AppConfig;
  invidiousFetcher?: (videoId: string) => Promise<ResolvedInvidiousMedia | null>;
  disableInvidious?: boolean;
  ytdlpRunner?: (binary: string, videoId: string) => Promise<Record<string, unknown> | null>;
  ytdlpMediaRunner?: (binary: string, videoId: string) => Promise<Record<string, unknown> | null>;
  streamFetcher?: YouTubeStreamFetcher;
  dnsLookupFn?: DnsLookupAllFn;
  youtubeJsService?: YouTubeJsService;
  disableYoutubeJs?: boolean;
}

async function discoverInvidiousInstances(appConfig: AppConfig): Promise<string[]> {
  if (
    discoveredInvidiousCache &&
    discoveredInvidiousCache.expiresAt > Date.now() &&
    discoveredInvidiousCache.instances.length > 0
  ) {
    return discoveredInvidiousCache.instances;
  }
  try {
    const response = await fetchWithSsrfGuard(INVIDIOUS_DIRECTORY_URL, {
      timeoutMs: Math.min(appConfig.invidiousTimeoutMs, 6_000),
      maxBytes: 512 * 1024,
      maxRedirects: 2,
      allowedPorts: new Set([443]),
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0',
      },
    });
    if (response.statusCode < 200 || response.statusCode >= 300) {
      return [];
    }
    const parsed = JSON.parse(response.body.toString('utf8')) as unknown;
    if (!Array.isArray(parsed)) return [];
    const found: string[] = [];
    for (const row of parsed) {
      if (!Array.isArray(row) || row.length < 2 || !row[1] || typeof row[1] !== 'object') {
        continue;
      }
      const meta = row[1] as { api?: unknown; type?: unknown; uri?: unknown };
      if (meta.api !== true || meta.type !== 'https' || typeof meta.uri !== 'string') {
        continue;
      }
      const origin = normalizeTrustedInstanceOrigin(meta.uri);
      if (origin && !found.includes(origin)) {
        found.push(origin);
      }
      if (found.length >= 8) break;
    }
    discoveredInvidiousCache = {
      instances: found,
      expiresAt: Date.now() + INVIDIOUS_DIRECTORY_CACHE_TTL_MS,
    };
    return found;
  } catch {
    return [];
  }
}

async function buildInvidiousInstanceList(appConfig: AppConfig, includeDiscovery = false): Promise<string[]> {
  const seen = new Set<string>();
  const add = (raw: string | undefined) => {
    const normalized = normalizeTrustedInstanceOrigin(raw);
    if (normalized) seen.add(normalized);
  };

  add(appConfig.invidiousBaseUrl);
  for (const inst of appConfig.invidiousInstances) {
    add(inst);
  }
  const hasExplicit = seen.size > 0;
  if (!hasExplicit) {
    for (const fallback of DEFAULT_INVIDIOUS_INSTANCES) {
      add(fallback);
    }
    if (includeDiscovery) {
      const discovered = await discoverInvidiousInstances(appConfig);
      for (const inst of discovered) {
        add(inst);
      }
    }
  }
  return Array.from(seen).slice(0, MAX_INVIDIOUS_ATTEMPTS);
}

async function fetchSingleInvidiousInstance(
  origin: string,
  videoId: string,
  timeoutMs: number,
  signal: AbortSignal
): Promise<{ resolved: ResolvedInvidiousMedia | null; error?: string }> {
  const apiUrl = `${origin}/api/v1/videos/${encodeURIComponent(videoId)}?local=true`;
  try {
    const response = await fetchWithSsrfGuard(apiUrl, {
      timeoutMs,
      maxBytes: MAX_INVIDIOUS_RESPONSE_BYTES,
      maxRedirects: 2,
      allowedPorts: new Set([443]),
      signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0',
      },
    });
    if (response.statusCode < 200 || response.statusCode >= 300) {
      return { resolved: null, error: `${origin} returned HTTP ${response.statusCode}` };
    }
    const parsed = JSON.parse(response.body.toString('utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      return { resolved: null, error: `${origin} returned invalid JSON` };
    }
    const rawJson = parsed as Record<string, unknown>;
    const progressive = extractInvidiousCandidates(rawJson, origin);
    const audioCandidate = extractInvidiousAudioCandidate(rawJson, origin);
    const candidates = mergeInvidiousAdaptiveCandidates(
      progressive,
      rawJson,
      origin,
      audioCandidate
    );
    const metadata = sanitizeInvidiousMetadata(rawJson, videoId);
    const resolved: ResolvedInvidiousMedia = {
      videoId,
      title: metadata.title,
      channelTitle: metadata.channelTitle,
      durationSeconds: metadata.durationSeconds,
      instanceOrigin: origin,
      defaultQuality: pickDefaultQuality(candidates),
      candidates,
      audioCandidate,
      metadata,
    };
    return {
      resolved,
      error: candidates.length === 0 ? `${origin} returned no playable formats` : undefined,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      resolved: null,
      error: `${origin}: ${msg.replace(/https?:\/\/\S+/gi, '[url]').slice(0, 120)}`,
    };
  }
}

async function probeInvidiousInstances(
  instances: string[],
  videoId: string,
  perInstanceTimeoutMs: number
): Promise<{ resolved: ResolvedInvidiousMedia | null; errors: string[] }> {
  const controller = new AbortController();
  let sawEmptyFormats: ResolvedInvidiousMedia | null = null;
  const errors: string[] = [];

  try {
    return await new Promise<{ resolved: ResolvedInvidiousMedia | null; errors: string[] }>(
      (resolve) => {
        let pending = instances.length;
        let settled = false;

        for (const origin of instances) {
          void fetchSingleInvidiousInstance(
            origin,
            videoId,
            perInstanceTimeoutMs,
            controller.signal
          ).then((result) => {
            if (settled) return;
            if (result.resolved && result.resolved.candidates.length > 0) {
              settled = true;
              controller.abort();
              resolve({ resolved: result.resolved, errors });
              return;
            }
            if (result.resolved && !sawEmptyFormats) {
              sawEmptyFormats = result.resolved;
            }
            if (result.error) {
              errors.push(result.error);
            }
            pending -= 1;
            if (pending === 0) {
              settled = true;
              resolve({ resolved: sawEmptyFormats, errors });
            }
          });
        }
      }
    );
  } finally {
    if (!controller.signal.aborted) {
      controller.abort();
    }
  }
}

async function defaultInvidiousVideoFetcher(
  videoId: string,
  appConfig: AppConfig
): Promise<ResolvedInvidiousMedia | null> {
  if (!isValidYouTubeVideoId(videoId)) return null;
  const primaryInstances = await buildInvidiousInstanceList(appConfig, false);
  if (primaryInstances.length === 0) return null;

  const perInstanceTimeoutMs = Math.min(appConfig.invidiousTimeoutMs, 9_000);
  const primary = await probeInvidiousInstances(primaryInstances, videoId, perInstanceTimeoutMs);
  if (primary.resolved && primary.resolved.candidates.length > 0) {
    return primary.resolved;
  }

  const hasExplicit = Boolean(appConfig.invidiousBaseUrl) || appConfig.invidiousInstances.length > 0;
  let allErrors = primary.errors;
  let sawEmptyFormats = primary.resolved;

  if (!hasExplicit) {
    const discovered = await discoverInvidiousInstances(appConfig);
    const extraInstances = discovered.filter((origin) => !primaryInstances.includes(origin));
    if (extraInstances.length > 0) {
      const secondary = await probeInvidiousInstances(
        extraInstances.slice(0, MAX_INVIDIOUS_ATTEMPTS),
        videoId,
        Math.min(perInstanceTimeoutMs, 6_000)
      );
      if (secondary.resolved && secondary.resolved.candidates.length > 0) {
        return secondary.resolved;
      }
      if (!sawEmptyFormats && secondary.resolved) {
        sawEmptyFormats = secondary.resolved;
      }
      allErrors = [...allErrors, ...secondary.errors];
    }
  }

  if (sawEmptyFormats) {
    return sawEmptyFormats;
  }
  throw new Error(allErrors.join('; ') || 'No Invidious instances responded.');
}

async function fetchSingleInvidiousTrending(
  origin: string,
  region: string,
  typeParam: string | null,
  timeoutMs: number,
  signal: AbortSignal
): Promise<SyrtisVideo[] | null> {
  const params = new URLSearchParams({ region });
  if (typeParam) params.set('type', typeParam);
  const apiUrl = `${origin}/api/v1/trending?${params.toString()}`;
  try {
    const response = await fetchWithSsrfGuard(apiUrl, {
      timeoutMs,
      maxBytes: MAX_INVIDIOUS_RESPONSE_BYTES,
      maxRedirects: 2,
      allowedPorts: new Set([443]),
      signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0',
      },
    });
    if (response.statusCode < 200 || response.statusCode >= 300) return null;
    const parsed = JSON.parse(response.body.toString('utf8')) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return null;

    const items: SyrtisVideo[] = [];
    const seen = new Set<string>();
    for (const raw of parsed) {
      if (!raw || typeof raw !== 'object') continue;
      const entry = raw as Record<string, unknown>;
      const videoId = typeof entry.videoId === 'string' ? entry.videoId.trim() : '';
      if (!isValidYouTubeVideoId(videoId) || seen.has(videoId)) continue;
      seen.add(videoId);

      const title = cleanText(entry.title, 200);
      if (!title) continue;
      const channelName = cleanText(entry.author, 120) || null;
      const channelId =
        typeof entry.authorId === 'string' && isValidYouTubeChannelId(entry.authorId)
          ? entry.authorId
          : null;
      const duration =
        typeof entry.lengthSeconds === 'number' &&
        Number.isFinite(entry.lengthSeconds) &&
        entry.lengthSeconds > 0
          ? Math.round(entry.lengthSeconds)
          : null;
      const viewCount = parseOptionalCount(entry.viewCount);
      const publishedAt =
        cleanText(entry.publishedText, 60) ||
        (typeof entry.published === 'number' &&
        Number.isFinite(entry.published) &&
        entry.published > 0
          ? new Date(entry.published * 1000).toISOString().slice(0, 10)
          : null);
      const isLive = entry.liveNow === true;

      items.push({
        videoId,
        title,
        description: cleanText(entry.description, 300) || null,
        thumbnail: buildYouTubeThumbnailUrl(videoId),
        channelId,
        channelName,
        channelThumbnail: null,
        viewCount,
        viewCountText: null,
        publishedAt,
        duration,
        durationText: null,
        isShort: Boolean(!isLive && duration !== null && duration > 0 && duration <= 60),
        isLive,
        source: 'youtubejs',
      });
    }
    return items.length > 0 ? items : null;
  } catch {
    return null;
  }
}

async function fetchInvidiousTrending(
  appConfig: AppConfig,
  region: string,
  category: string
): Promise<{ fetchedAt: string; items: SyrtisVideo[] } | null> {
  const typeParam = category === 'gaming' ? 'Gaming' : null;
  const cacheKey = `${region}:${typeParam ?? 'default'}`;
  const cached = getCached(invidiousTrendingCache, cacheKey);
  if (cached) return cached;

  const instances = await buildInvidiousInstanceList(appConfig, false);
  if (instances.length === 0) return null;

  const controller = new AbortController();
  const timeoutMs = Math.min(appConfig.invidiousTimeoutMs, 8_000);
  const items = await new Promise<SyrtisVideo[] | null>((resolve) => {
    let pending = instances.length;
    let settled = false;
    for (const origin of instances) {
      void fetchSingleInvidiousTrending(
        origin,
        region,
        typeParam,
        timeoutMs,
        controller.signal
      ).then((result) => {
        if (settled) return;
        if (result && result.length > 0) {
          settled = true;
          controller.abort();
          resolve(result);
          return;
        }
        pending -= 1;
        if (pending === 0) {
          settled = true;
          resolve(null);
        }
      });
    }
  });
  if (!controller.signal.aborted) controller.abort();
  if (!items || items.length === 0) return null;

  const payload = { fetchedAt: new Date().toISOString(), items };
  setCached(invidiousTrendingCache, cacheKey, payload, INVIDIOUS_TRENDING_CACHE_TTL_MS);
  return payload;
}

interface ClassifiedYtdlpError {
  code: 'YTDLP_FAILED' | 'YTDLP_TIMEOUT' | 'YTDLP_BOT_CHECK' | 'YTDLP_UNAVAILABLE_VIDEO';
  message: string;
  logReason: string;
}

function summarizeYtdlpError(err: unknown): ClassifiedYtdlpError {
  const execErr = err as {
    killed?: boolean;
    signal?: string | null;
    code?: number | string;
    stderr?: string;
    message?: string;
  };
  const rawStderr = typeof execErr?.stderr === 'string' ? execErr.stderr : '';
  const rawMsg = typeof execErr?.message === 'string' ? execErr.message : String(err);
  const combined = `${rawStderr}\n${rawMsg}`;
  const lower = combined.toLowerCase();

  // Strip URLs and collapse whitespace so logs never leak signed URLs or tokens.
  const firstErrorLine =
    rawStderr
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.startsWith('ERROR:') || line.length > 0) ||
    rawMsg.split(/\r?\n/)[0] ||
    'unknown error';
  const sanitizedReason = firstErrorLine
    .replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/\s+/g, ' ')
    .slice(0, 240);

  if (execErr?.killed || execErr?.signal === 'SIGTERM' || execErr?.code === 'ETIMEDOUT') {
    return {
      code: 'YTDLP_TIMEOUT',
      message: 'yt-dlp timed out while retrieving playable formats for this video.',
      logReason: `timeout: ${sanitizedReason}`,
    };
  }

  if (lower.includes('sign in to confirm') || lower.includes('not a bot')) {
    return {
      code: 'YTDLP_BOT_CHECK',
      message: 'YouTube blocked this server IP with a bot verification check.',
      logReason: sanitizedReason,
    };
  }

  if (
    lower.includes('private video') ||
    lower.includes('video unavailable') ||
    lower.includes('members-only') ||
    lower.includes('join this channel') ||
    lower.includes('sign in to confirm your age') ||
    lower.includes('age-restricted') ||
    lower.includes('has not made this video available')
  ) {
    return {
      code: 'YTDLP_UNAVAILABLE_VIDEO',
      message: 'This video is unavailable, private, age-restricted, or region-locked.',
      logReason: sanitizedReason,
    };
  }

  return {
    code: 'YTDLP_FAILED',
    message: 'yt-dlp failed to retrieve playable formats for this video.',
    logReason: sanitizedReason,
  };
}

async function defaultYtdlpRunner(
  binary: string,
  videoId: string
): Promise<Record<string, unknown> | null> {
  if (!isValidYouTubeVideoId(videoId)) return null;
  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const { stdout } = await execFileAsync(
    binary,
    [
      '--dump-single-json',
      '--no-playlist',
      '--skip-download',
      '--no-warnings',
      '--socket-timeout',
      '10',
      '--',
      canonicalUrl,
    ],
    {
      timeout: YTDLP_TIMEOUT_MS,
      maxBuffer: 2 * 1024 * 1024,
      shell: false,
    }
  );
  if (!stdout || !stdout.trim()) return null;
  const parsed = JSON.parse(stdout) as unknown;
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
}

async function defaultYtdlpMediaRunner(
  binary: string,
  videoId: string
): Promise<Record<string, unknown> | null> {
  if (!isValidYouTubeVideoId(videoId)) return null;
  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const { stdout } = await execFileAsync(
    binary,
    [
      '--dump-single-json',
      '--no-playlist',
      '--skip-download',
      '--no-warnings',
      '--socket-timeout',
      '15',
      '--',
      canonicalUrl,
    ],
    {
      timeout: YTDLP_MEDIA_TIMEOUT_MS,
      maxBuffer: 8 * 1024 * 1024,
      shell: false,
    }
  );
  if (!stdout || !stdout.trim()) return null;
  const parsed = JSON.parse(stdout) as unknown;
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
}

export function createYouTubeRouter(deps: YouTubeRouterDeps = {}): Router {
  const router = Router();
  const appConfig = deps.appConfig ?? defaultConfig;
  const ytdlpRunner = deps.ytdlpRunner ?? defaultYtdlpRunner;
  const ytdlpMediaRunner = deps.ytdlpMediaRunner ?? defaultYtdlpMediaRunner;
  const streamFetcher = deps.streamFetcher ?? defaultStreamFetcher;
  const ytJs = deps.disableYoutubeJs
    ? null
    : deps.youtubeJsService ?? new YouTubeJsService({ appConfig });

  const rateLimiter = new SlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 45,
  });
  const streamRateLimiter = new SlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 180,
  });

  const requireSameOrigin: express.RequestHandler = (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Vary', 'Origin');

    if (isProxyOriginRequest(req, appConfig) || !isStrictSameOrigin(req)) {
      res.status(403).json({
        ok: false,
        code: 'ORIGIN_DENIED',
        error: 'Cross-origin YouTube API access is forbidden.',
      });
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rate = rateLimiter.consume(clientIp);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }

    next();
  };

  function sendYtJsError(res: express.Response, err: unknown, fallbackBody: Record<string, unknown>) {
    if (err instanceof YouTubeJsError) {
      res.status(err.status).json({
        ok: false,
        code: err.code,
        ...fallbackBody,
        error: err.message,
      });
      return;
    }
    res.status(502).json({
      ok: false,
      code: 'UPSTREAM_FAILED',
      ...fallbackBody,
      error: 'Unable to fetch data from YouTube.',
    });
  }

  function syrtisVideoToSummary(v: SyrtisVideo): YouTubeVideoSummary {
    return {
      videoId: v.videoId,
      title: v.title,
      channelTitle: v.channelName || 'YouTube',
      thumbnailUrl: v.thumbnail || buildYouTubeThumbnailUrl(v.videoId),
      publishedAt: v.publishedAt,
      durationSeconds: v.duration,
      viewCount: v.viewCount,
      description: v.description || '',
      isShort: v.isShort,
    };
  }

  router.get('/status', requireSameOrigin, (_req, res) => {
    res.json({
      ok: true,
      searchConfigured: Boolean(ytJs),
      youtubeJsReady: Boolean(ytJs),
      invidiousAvailable: !deps.disableInvidious,
      ytdlpAvailable: Boolean(resolveYtdlpBinary(appConfig)),
    });
  });

  router.get('/trending', requireSameOrigin, async (req, res) => {
    const region = normalizeRegion(req.query.region, appConfig.youtubeJsDefaultRegion);
    const category =
      typeof req.query.category === 'string' && req.query.category.trim()
        ? req.query.category.trim().toLowerCase().slice(0, 40)
        : 'all';
    const rawPage = typeof req.query.page === 'string' ? Number.parseInt(req.query.page, 10) : 1;
    const rawLimit = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 24;
    const page = Number.isInteger(rawPage) ? Math.min(20, Math.max(1, rawPage)) : 1;
    const limit = Number.isInteger(rawLimit) ? Math.min(40, Math.max(1, rawLimit)) : 24;

    // Prefer Invidious regional trending for accurate JP/country results (FEhype_leaderboard follows server IP).
    if (!deps.disableInvidious && category !== 'live' && category !== 'news') {
      try {
        const trendData = await fetchInvidiousTrending(appConfig, region, category);
        if (trendData && trendData.items.length > 0) {
          const start = (page - 1) * limit;
          const pagedItems = trendData.items.slice(start, start + limit);
          const categories = [
            { id: 'all', label: region === 'JP' ? 'すべて' : 'All', count: trendData.items.length },
            { id: 'gaming', label: region === 'JP' ? 'ゲーム' : 'Gaming', count: 0 },
            { id: 'live', label: region === 'JP' ? 'ライブ' : 'Live', count: 0 },
            { id: 'news', label: region === 'JP' ? 'ニュース' : 'News', count: 0 },
          ];
          await sendJsonMaybeCompressed(req, res, {
            ok: true,
            source: 'invidious_trending',
            upstreamSource: 'invidious_trending',
            region,
            category,
            categories,
            page,
            limit,
            total: trendData.items.length,
            hasMore: start + limit < trendData.items.length,
            fetchedAt: trendData.fetchedAt,
            items: pagedItems,
          });
          return;
        }
      } catch {
        logger.warn('youtube.trending_invidious_failed', { region, category });
      }
    }

    if (!ytJs) {
      res.status(503).json({
        ok: false,
        code: 'YOUTUBEJS_DISABLED',
        region,
        category,
        categories: [],
        page,
        limit,
        total: 0,
        hasMore: false,
        items: [],
        error: 'Trending service is unavailable.',
      });
      return;
    }

    try {
      const payload = await ytJs.getTrending({ region, category, page, limit });
      await sendJsonMaybeCompressed(req, res, payload);
    } catch (err) {
      logger.warn('youtube.trending_failed', { region, category });
      sendYtJsError(res, err, {
        region,
        category,
        categories: [],
        page,
        limit,
        total: 0,
        hasMore: false,
        items: [],
      });
    }
  });

  router.get('/suggestions', requireSameOrigin, async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q : '';
    const query = rawQ.replace(/[\x00-\x1f\x7f]/g, '').trim();
    if (!query || query.length > MAX_QUERY_LENGTH) {
      res.json({ ok: true, query: '', suggestions: [] });
      return;
    }
    if (!ytJs) {
      res.json({ ok: true, query, suggestions: [] });
      return;
    }
    const region = normalizeRegion(req.query.region, appConfig.youtubeJsDefaultRegion);
    try {
      const payload = await ytJs.getSuggestions({ query, region });
      await sendJsonMaybeCompressed(req, res, payload);
    } catch {
      logger.warn('youtube.suggestions_failed', { queryLength: query.length });
      res.json({ ok: true, query, suggestions: [] });
    }
  });

  async function handleChannelRequest(req: express.Request, res: express.Response, rawId: string) {
    if (!isValidYouTubeChannelId(rawId)) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_CHANNEL_ID',
        channel: null,
        error: 'Invalid YouTube channel ID.',
      });
      return;
    }
    if (!ytJs) {
      res.status(503).json({
        ok: false,
        code: 'YOUTUBEJS_DISABLED',
        channel: null,
        error: 'YouTube.js service is disabled.',
      });
      return;
    }
    const region = normalizeRegion(req.query.region, appConfig.youtubeJsDefaultRegion);
    try {
      const payload = await ytJs.getChannel(rawId, region);
      await sendJsonMaybeCompressed(req, res, payload);
    } catch (err) {
      logger.warn('youtube.channel_failed', { channelId: rawId });
      sendYtJsError(res, err, { channel: null });
    }
  }

  router.get('/channel/:id', requireSameOrigin, async (req, res) => {
    await handleChannelRequest(req, res, String(req.params.id || '').trim());
  });

  router.get('/channel', requireSameOrigin, async (req, res) => {
    await handleChannelRequest(req, res, typeof req.query.id === 'string' ? req.query.id.trim() : '');
  });

  router.get('/channel/:id/videos', requireSameOrigin, async (req, res) => {
    const channelId = String(req.params.id || '').trim();
    if (!isValidYouTubeChannelId(channelId)) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_CHANNEL_ID',
        channelId: '',
        tab: 'videos',
        sort: 'latest',
        page: 1,
        hasMore: false,
        items: [],
        error: 'Invalid YouTube channel ID.',
      });
      return;
    }
    if (!ytJs) {
      res.status(503).json({
        ok: false,
        code: 'YOUTUBEJS_DISABLED',
        channelId,
        tab: 'videos',
        sort: 'latest',
        page: 1,
        hasMore: false,
        items: [],
        error: 'YouTube.js service is disabled.',
      });
      return;
    }
    const tab = normalizeChannelTab(req.query.tab);
    const sort = normalizeChannelSort(req.query.sort);
    const rawPage = typeof req.query.page === 'string' ? Number.parseInt(req.query.page, 10) : 1;
    const page = Number.isInteger(rawPage) ? Math.min(10, Math.max(1, rawPage)) : 1;
    const region = normalizeRegion(req.query.region, appConfig.youtubeJsDefaultRegion);

    try {
      const payload = await ytJs.getChannelVideos({ channelId, tab, sort, page, region });
      await sendJsonMaybeCompressed(req, res, payload);
    } catch (err) {
      logger.warn('youtube.channel_videos_failed', { channelId, tab, page });
      sendYtJsError(res, err, { channelId, tab, sort, page, hasMore: false, items: [] });
    }
  });

  router.get('/channel/:id/playlists', requireSameOrigin, async (req, res) => {
    const channelId = String(req.params.id || '').trim();
    if (!isValidYouTubeChannelId(channelId)) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_CHANNEL_ID',
        channelId: '',
        page: 1,
        hasMore: false,
        items: [],
        error: 'Invalid YouTube channel ID.',
      });
      return;
    }
    if (!ytJs) {
      res.status(503).json({
        ok: false,
        code: 'YOUTUBEJS_DISABLED',
        channelId,
        page: 1,
        hasMore: false,
        items: [],
        error: 'YouTube.js service is disabled.',
      });
      return;
    }
    const rawPage = typeof req.query.page === 'string' ? Number.parseInt(req.query.page, 10) : 1;
    const page = Number.isInteger(rawPage) ? Math.min(10, Math.max(1, rawPage)) : 1;
    const region = normalizeRegion(req.query.region, appConfig.youtubeJsDefaultRegion);

    try {
      const payload = await ytJs.getChannelPlaylists({ channelId, page, region });
      await sendJsonMaybeCompressed(req, res, payload);
    } catch (err) {
      logger.warn('youtube.channel_playlists_failed', { channelId, page });
      sendYtJsError(res, err, { channelId, page, hasMore: false, items: [] });
    }
  });

  async function handleRelatedRequest(req: express.Request, res: express.Response, videoId: string) {
    if (!isValidYouTubeVideoId(videoId)) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_VIDEO_ID',
        videoId: '',
        page: 1,
        hasMore: false,
        items: [],
        sameChannelItems: [],
        error: 'Invalid YouTube video ID.',
      });
      return;
    }
    if (!ytJs) {
      res.status(503).json({
        ok: false,
        code: 'YOUTUBEJS_DISABLED',
        videoId,
        page: 1,
        hasMore: false,
        items: [],
        sameChannelItems: [],
        error: 'YouTube.js service is disabled.',
      });
      return;
    }
    const region = normalizeRegion(req.query.region, appConfig.youtubeJsDefaultRegion);
    try {
      const payload = await ytJs.getRelated(videoId, region);
      await sendJsonMaybeCompressed(req, res, payload);
    } catch (err) {
      logger.warn('youtube.related_failed', { videoId });
      sendYtJsError(res, err, {
        videoId,
        page: 1,
        hasMore: false,
        items: [],
        sameChannelItems: [],
      });
    }
  }

  router.get('/related/:videoId', requireSameOrigin, async (req, res) => {
    await handleRelatedRequest(req, res, String(req.params.videoId || '').trim());
  });

  router.get('/related', requireSameOrigin, async (req, res) => {
    await handleRelatedRequest(req, res, typeof req.query.id === 'string' ? req.query.id.trim() : '');
  });

  router.get('/playlist/:id', requireSameOrigin, async (req, res) => {
    const playlistId = String(req.params.id || '').trim();
    if (!isValidYouTubePlaylistId(playlistId)) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_PLAYLIST_ID',
        playlist: null,
        page: 1,
        hasMore: false,
        items: [],
        error: 'Invalid YouTube playlist ID.',
      });
      return;
    }
    if (!ytJs) {
      res.status(503).json({
        ok: false,
        code: 'YOUTUBEJS_DISABLED',
        playlist: null,
        page: 1,
        hasMore: false,
        items: [],
        error: 'YouTube.js service is disabled.',
      });
      return;
    }
    const rawPage = typeof req.query.page === 'string' ? Number.parseInt(req.query.page, 10) : 1;
    const page = Number.isInteger(rawPage) ? Math.min(10, Math.max(1, rawPage)) : 1;
    const region = normalizeRegion(req.query.region, appConfig.youtubeJsDefaultRegion);

    try {
      const payload = await ytJs.getPlaylist({ playlistId, page, region });
      await sendJsonMaybeCompressed(req, res, payload);
    } catch (err) {
      logger.warn('youtube.playlist_failed', { playlistId, page });
      sendYtJsError(res, err, { playlist: null, page, hasMore: false, items: [] });
    }
  });

  router.get('/search', requireSameOrigin, async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q : '';
    const query = rawQ.replace(/[\x00-\x1f\x7f]/g, '').trim();
    const anyConfigured = Boolean(ytJs);
    if (!query) {
      res.status(400).json({
        ok: false,
        configured: anyConfigured,
        query: '',
        videos: [],
        channels: [],
        playlists: [],
        items: [],
        nextPageToken: null,
        prevPageToken: null,
        error: 'Enter a search query.',
      });
      return;
    }
    if (query.length > MAX_QUERY_LENGTH) {
      res.status(400).json({
        ok: false,
        configured: anyConfigured,
        query: '',
        videos: [],
        channels: [],
        playlists: [],
        items: [],
        nextPageToken: null,
        prevPageToken: null,
        error: `Search query must be ${MAX_QUERY_LENGTH} characters or fewer.`,
      });
      return;
    }

    const rawPageToken =
      typeof req.query.pageToken === 'string' ? req.query.pageToken.trim() : '';
    const pageToken = /^[a-zA-Z0-9_-]{1,64}$/.test(rawPageToken) ? rawPageToken : '';
    const rawPage = typeof req.query.page === 'string' ? Number.parseInt(req.query.page, 10) : 1;
    const page = Number.isInteger(rawPage) ? Math.min(10, Math.max(1, rawPage)) : 1;

    // Unofficial YouTube.js (InnerTube) only — no official YouTube Data API v3 calls.
    if (!ytJs) {
      res.json({
        ok: true,
        configured: false,
        query,
        videos: [],
        channels: [],
        playlists: [],
        items: [],
        nextPageToken: null,
        prevPageToken: null,
      });
      return;
    }

    const type = normalizeSearchType(req.query.type);
    const uploadDate = normalizeUploadDate(req.query.uploadDate);
    const duration = normalizeDurationFilter(req.query.duration);
    const sort = normalizeSortFilter(req.query.sort);
    const region = normalizeRegion(req.query.region, appConfig.youtubeJsDefaultRegion);
    try {
      const result = await ytJs.search({
        query,
        type,
        uploadDate,
        duration,
        sort,
        page,
        region,
      });
      await sendJsonMaybeCompressed(req, res, {
        ...result,
        items: result.videos.map(syrtisVideoToSummary),
        nextPageToken: null,
        prevPageToken: null,
      });
    } catch (err) {
      logger.warn('youtube.search_youtubejs_failed', { queryLength: query.length, page });
      sendYtJsError(res, err, {
        configured: true,
        source: 'youtubejs',
        query,
        page,
        estimatedResults: null,
        hasMore: false,
        videos: [],
        channels: [],
        playlists: [],
        items: [],
        nextPageToken: null,
        prevPageToken: null,
      });
    }
  });

  router.get('/video', requireSameOrigin, async (req, res) => {
    const rawId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!isValidYouTubeVideoId(rawId)) {
      res.status(400).json({
        ok: false,
        error: 'Invalid YouTube video ID.',
      });
      return;
    }

    const cached = getCached(videoCache, rawId);
    if (cached) {
      await sendJsonMaybeCompressed(req, res, { ok: true, video: cached });
      return;
    }

    // 0. Prefer YouTube.js (no API key needed; also warms related videos cache)
    let partialDetail: YouTubeVideoDetail | null = null;
    if (ytJs) {
      try {
        const region = normalizeRegion(req.query.region, appConfig.youtubeJsDefaultRegion);
        const { video } = await ytJs.getVideoInfoAndRelated(rawId, region);
        const detail: YouTubeVideoDetail = {
          ...syrtisVideoToSummary(video),
          channelId: video.channelId,
          channelThumbnail: video.channelThumbnail,
          viewCountText: video.viewCountText,
          isLive: video.isLive,
          metadataSource: 'youtubejs' as const,
        };
        const hasPlaceholderTitle = !detail.title || detail.title === `YouTube Video (${rawId})`;
        const hasPlaceholderChannel = !detail.channelTitle || detail.channelTitle === 'YouTube';
        if (!hasPlaceholderTitle && !hasPlaceholderChannel) {
          setCached(videoCache, rawId, detail, VIDEO_CACHE_TTL_MS);
          await sendJsonMaybeCompressed(req, res, { ok: true, video: detail });
          return;
        }
        partialDetail = detail;
      } catch {
        logger.warn('youtube.video_youtubejs_failed', { videoId: rawId });
      }
    }

    // 1. Optional Invidious metadata lookup/enrichment (never exposes raw stream URLs)
    if (!deps.disableInvidious) {
      try {
        const media = await resolveMediaWithCache(rawId);
        if (media?.metadata) {
          const merged: YouTubeVideoDetail = partialDetail
            ? {
                ...partialDetail,
                title:
                  partialDetail.title && partialDetail.title !== `YouTube Video (${rawId})`
                    ? partialDetail.title
                    : media.metadata.title,
                channelTitle:
                  partialDetail.channelTitle && partialDetail.channelTitle !== 'YouTube'
                    ? partialDetail.channelTitle
                    : media.metadata.channelTitle,
                channelId: partialDetail.channelId || media.metadata.channelId || null,
                durationSeconds:
                  partialDetail.durationSeconds ?? media.metadata.durationSeconds ?? null,
                viewCount: partialDetail.viewCount ?? media.metadata.viewCount ?? null,
                description: partialDetail.description || media.metadata.description || '',
                publishedAt: partialDetail.publishedAt || media.metadata.publishedAt || null,
                metadataSource: 'invidious',
              }
            : media.metadata;
          setCached(videoCache, rawId, merged, VIDEO_CACHE_TTL_MS);
          await sendJsonMaybeCompressed(req, res, { ok: true, video: merged });
          return;
        }
      } catch (err) {
        logger.warn('youtube.video_invidious_failed', {
          videoId: rawId,
          reason: err instanceof Error ? err.message.slice(0, 200) : String(err).slice(0, 200),
        });
      }
    }

    if (partialDetail) {
      setCached(videoCache, rawId, partialDetail, VIDEO_CACHE_TTL_MS);
      await sendJsonMaybeCompressed(req, res, { ok: true, video: partialDetail });
      return;
    }

    // 2. Minimal local fallback metadata (no official YouTube Data API v3 or oEmbed calls)
    const fallback: YouTubeVideoDetail = {
      videoId: rawId,
      title: `YouTube Video (${rawId})`,
      channelTitle: 'YouTube',
      thumbnailUrl: buildYouTubeThumbnailUrl(rawId),
      publishedAt: null,
      durationSeconds: null,
      viewCount: null,
      description: '',
      metadataSource: 'fallback',
    };
    res.json({ ok: true, video: fallback });
  });

  const requireSameOriginStream: express.RequestHandler = (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Vary', 'Origin');

    if (isProxyOriginRequest(req, appConfig) || !isStrictSameOrigin(req)) {
      res.status(403).json({
        ok: false,
        code: 'ORIGIN_DENIED',
        error: 'Cross-origin YouTube stream access is forbidden.',
      });
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rate = streamRateLimiter.consume(clientIp);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many stream requests. Please wait a moment and try again.',
      });
      return;
    }

    next();
  };

  const invidiousFetcher =
    deps.invidiousFetcher ?? ((videoId: string) => defaultInvidiousVideoFetcher(videoId, appConfig));

  async function resolveMediaWithCache(videoId: string): Promise<ResolvedInvidiousMedia | null> {
    const cached = getCached(mediaCache, videoId);
    if (cached) return cached;

    if (deps.disableInvidious && !deps.invidiousFetcher) {
      return null;
    }

    const resolved = await invidiousFetcher(videoId);
    if (!resolved) return null;

    if (resolved.candidates.length > 0) {
      setCached(mediaCache, videoId, resolved, MEDIA_CACHE_TTL_MS);
    }
    return resolved;
  }

  router.get('/media', requireSameOrigin, async (req, res) => {
    const rawId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!isValidYouTubeVideoId(rawId)) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_VIDEO_ID',
        error: 'Invalid YouTube video ID.',
      });
      return;
    }

    if (deps.disableInvidious && !deps.invidiousFetcher) {
      res.status(503).json({
        ok: false,
        available: false,
        code: 'INVIDIOUS_UNAVAILABLE',
        error: 'Invidious playback is disabled on this server.',
      });
      return;
    }

    try {
      const media = await resolveMediaWithCache(rawId);
      if (!media || media.candidates.length === 0) {
        res.status(404).json({
          ok: false,
          available: true,
          code: 'NO_COMPATIBLE_FORMAT',
          error: 'No playable progressive non-DRM format was returned by Invidious for this video.',
        });
        return;
      }

      const defaultQuality = pickDefaultQuality(media.candidates);
      // Strictly omit raw upstream stream URLs and instance origins from API responses.
      await sendJsonMaybeCompressed(req, res, {
        ok: true,
        available: true,
        source: 'invidious',
        defaultQuality,
        videoId: media.videoId,
        title: media.title,
        channelTitle: media.channelTitle,
        durationSeconds: media.durationSeconds,
        qualities: media.candidates.map((c) => ({
          quality: c.quality,
          label: c.label,
          mimeType: c.mimeType,
          height: c.height,
          ext: c.ext,
          ...(c.requiresAudio ? { requiresAudio: true } : {}),
        })),
      });
    } catch (err) {
      const reason =
        err instanceof Error
          ? err.message.replace(/https?:\/\/\S+/gi, '[url]').slice(0, 240)
          : 'Unknown Invidious error';
      logger.warn('youtube.media_resolve_failed', {
        videoId: rawId,
        code: 'INVIDIOUS_FAILED',
        reason,
      });
      res.status(502).json({
        ok: false,
        available: true,
        code: 'INVIDIOUS_FAILED',
        error: 'Invidious failed to retrieve playable formats for this video.',
      });
    }
  });

  router.get('/stream', requireSameOriginStream, async (req, res) => {
    const rawId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!isValidYouTubeVideoId(rawId)) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_VIDEO_ID',
        error: 'Invalid YouTube video ID.',
      });
      return;
    }

    const rawQuality =
      typeof req.query.quality === 'string' ? req.query.quality.trim() : DEFAULT_STREAM_QUALITY;
    const quality: YouTubeStreamQuality = ALLOWED_STREAM_QUALITIES.has(
      rawQuality as YouTubeStreamQuality
    )
      ? (rawQuality as YouTubeStreamQuality)
      : DEFAULT_STREAM_QUALITY;

    const rawRange = typeof req.headers.range === 'string' ? req.headers.range.trim() : undefined;
    if (rawRange && !VALID_RANGE_HEADER_RE.test(rawRange)) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_RANGE',
        error: 'Invalid Range header.',
      });
      return;
    }

    if (deps.disableInvidious && !deps.invidiousFetcher) {
      res.status(503).json({
        ok: false,
        code: 'INVIDIOUS_UNAVAILABLE',
        error: 'Invidious playback is disabled on this server.',
      });
      return;
    }

    let media: ResolvedInvidiousMedia | null;
    try {
      media = await resolveMediaWithCache(rawId);
    } catch (err) {
      const reason =
        err instanceof Error
          ? err.message.replace(/https?:\/\/\S+/gi, '[url]').slice(0, 240)
          : 'Unknown Invidious error';
      logger.warn('youtube.stream_resolve_failed', {
        videoId: rawId,
        code: 'INVIDIOUS_FAILED',
        reason,
      });
      res.status(502).json({
        ok: false,
        code: 'INVIDIOUS_FAILED',
        error: 'Invidious failed to resolve a playable stream for this video.',
      });
      return;
    }

    if (!media || media.candidates.length === 0) {
      res.status(404).json({
        ok: false,
        code: 'NO_COMPATIBLE_FORMAT',
        error: 'No playable progressive non-DRM stream is available for this video.',
      });
      return;
    }

    let selectedUrl: string | undefined;
    if (quality === 'audio') {
      selectedUrl = media.audioCandidate?.url;
      if (!selectedUrl) {
        res.status(404).json({
          ok: false,
          code: 'NO_COMPATIBLE_FORMAT',
          error: 'No separate audio stream is available for this video.',
        });
        return;
      }
    } else {
      const selected =
        media.candidates.find((c) => c.quality === quality) ??
        media.candidates.find((c) => c.quality === DEFAULT_STREAM_QUALITY) ??
        media.candidates[0];
      selectedUrl = selected.url;
    }

    const abortController = new AbortController();
    let clientClosed = false;
    const onClientClose = () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
      if (!abortController.signal.aborted) {
        abortController.abort();
      }
    };
    res.once('close', onClientClose);

    try {
      const upstream = await streamFetcher(selectedUrl, {
        rangeHeader: rawRange,
        signal: abortController.signal,
        lookupFn: deps.dnsLookupFn,
        allowedInstanceOrigin: media.instanceOrigin,
      });

      if (clientClosed || res.writableEnded || res.destroyed) {
        upstream.abort();
        return;
      }

      res.status(upstream.statusCode === 206 ? 206 : 200);
      res.setHeader('Content-Type', upstream.contentType);
      res.setHeader('Accept-Ranges', upstream.acceptRanges);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (upstream.contentLength) {
        res.setHeader('Content-Length', upstream.contentLength);
      }
      if (upstream.contentRange) {
        res.setHeader('Content-Range', upstream.contentRange);
      }

      let cleanedUp = false;
      const cleanup = () => {
        if (cleanedUp) return;
        cleanedUp = true;
        res.removeListener('close', onClientClose);
        res.removeListener('close', onStreamClose);
        upstream.stream.unpipe(res);
        upstream.abort();
      };
      const onStreamClose = () => {
        if (!res.writableEnded) {
          clientClosed = true;
        }
        if (!abortController.signal.aborted) {
          abortController.abort();
        }
        cleanup();
      };
      res.removeListener('close', onClientClose);
      res.once('close', onStreamClose);
      upstream.stream.once('error', (err) => {
        const isClientDisconnect =
          clientClosed || abortController.signal.aborted || res.destroyed || res.writableEnded;
        if (isClientDisconnect) {
          cleanup();
          return;
        }
        mediaCache.delete(rawId);
        const errCode =
          err instanceof Error && 'code' in err && typeof (err as NodeJS.ErrnoException).code === 'string'
            ? (err as NodeJS.ErrnoException).code
            : undefined;
        const reason =
          err instanceof Error
            ? err.message.replace(/https?:\/\/\S+/gi, '[url]').slice(0, 240)
            : 'Unknown stream pipe error';
        logger.warn('youtube.stream_pipe_error', {
          videoId: rawId,
          quality,
          ...(errCode ? { code: errCode } : {}),
          reason,
        });
        if (!res.headersSent) {
          res.status(502).end();
        } else if (!res.writableEnded) {
          res.destroy();
        }
        cleanup();
      });
      upstream.stream.pipe(res);
    } catch (err) {
      res.removeListener('close', onClientClose);
      if (abortController.signal.aborted || res.destroyed) {
        return;
      }
      mediaCache.delete(rawId);
      const reason =
        err instanceof Error
          ? err.message.replace(/https?:\/\/\S+/gi, '[url]').slice(0, 240)
          : 'Unknown stream error';
      logger.warn('youtube.stream_upstream_failed', { videoId: rawId, quality, reason });
      if (!res.headersSent) {
        res.status(502).json({
          ok: false,
          code: 'STREAM_FAILED',
          error: 'Unable to stream video from upstream media server.',
        });
      } else if (!res.writableEnded) {
        res.destroy();
      }
    }
  });

  return router;
}
