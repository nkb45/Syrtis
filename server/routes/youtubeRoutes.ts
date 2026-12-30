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
const VIDEO_CACHE_TTL_MS = 300_000;
const MEDIA_CACHE_TTL_MS = 300_000;
const CACHE_MAX_ENTRIES = 120;
const VALID_RANGE_HEADER_RE = /^bytes=\d*-\d*$/;
const VALID_CONTENT_RANGE_RE = /^bytes (?:\d+-\d+|\*)\/(?:\d+|\*)$/;
const ALLOWED_MEDIA_EXTS = new Set(['mp4', 'webm']);
const ALLOWED_STREAM_QUALITIES = new Set<YouTubeStreamQuality>(['best', '720p', '480p', '360p']);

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
  metadataSource: 'youtubejs' | 'ytdlp' | 'fallback';
}

export type YouTubeStreamQuality = 'best' | '720p' | '480p' | '360p';

export interface YouTubeStreamCandidate {
  quality: YouTubeStreamQuality;
  label: string;
  url: string;
  mimeType: string;
  height: number | null;
  ext: string;
}

export interface ResolvedYtdlpMedia {
  videoId: string;
  title: string;
  channelTitle: string;
  durationSeconds: number | null;
  candidates: YouTubeStreamCandidate[];
}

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
  }
) => Promise<YouTubeStreamFetchResult>;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const videoCache = new Map<string, CacheEntry<YouTubeVideoDetail>>();
const mediaCache = new Map<string, CacheEntry<ResolvedYtdlpMedia>>();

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

export async function validateGooglevideoStreamUrl(
  rawUrl: string,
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
  if (!isGooglevideoHostname(host)) {
    throw new Error('Stream host is not an allowed YouTube media host.');
  }

  const records = await lookupFn(host);
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error('Unable to resolve stream host.');
  }
  for (const record of records) {
    assertPublicIp(record.address);
  }
  const first = records[0];
  return {
    url: parsed,
    host,
    pinnedAddress: first.address,
    pinnedFamily: first.family || (net.isIPv6(first.address) ? 6 : 4),
  };
}

function isAllowedMediaContentType(rawContentType: string | undefined): string | null {
  if (!rawContentType) return null;
  const base = rawContentType.split(';')[0].trim().toLowerCase();
  if (base.startsWith('video/') || base.startsWith('audio/')) {
    return base;
  }
  return null;
}

function isSyntacticallyAllowedFormatUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return (
      parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      (!parsed.port || parsed.port === '443') &&
      isGooglevideoHostname(parsed.hostname)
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

export async function defaultStreamFetcher(
  targetUrl: string,
  options: {
    rangeHeader?: string;
    signal?: AbortSignal;
    lookupFn?: DnsLookupAllFn;
  } = {}
): Promise<YouTubeStreamFetchResult> {
  let currentUrl = targetUrl;

  for (let redirectCount = 0; redirectCount <= MAX_STREAM_REDIRECTS; redirectCount++) {
    const validated = await validateGooglevideoStreamUrl(currentUrl, options.lookupFn);

    const headers: Record<string, string> = {
      Accept: '*/*',
      Host: validated.host,
      'User-Agent': 'Mozilla/5.0',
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
          servername: validated.host,
          timeout: STREAM_CONNECT_TIMEOUT_MS,
          lookup: (_hostname, _opts, cb) => {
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
        options.signal.addEventListener(
          'abort',
          () => {
            if (!req.destroyed) req.destroy();
          },
          { once: true }
        );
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
  ytdlpRunner?: (binary: string, videoId: string) => Promise<Record<string, unknown> | null>;
  ytdlpMediaRunner?: (binary: string, videoId: string) => Promise<Record<string, unknown> | null>;
  streamFetcher?: YouTubeStreamFetcher;
  dnsLookupFn?: DnsLookupAllFn;
  youtubeJsService?: YouTubeJsService;
  disableYoutubeJs?: boolean;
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
      ytdlpAvailable: Boolean(resolveYtdlpBinary(appConfig)),
    });
  });

  router.get('/trending', requireSameOrigin, async (req, res) => {
    const region = normalizeRegion(req.query.region, appConfig.youtubeJsDefaultRegion);
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const rawPage = typeof req.query.page === 'string' ? Number.parseInt(req.query.page, 10) : 1;
    const rawLimit = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 24;
    const page = Number.isInteger(rawPage) ? Math.min(20, Math.max(1, rawPage)) : 1;
    const limit = Number.isInteger(rawLimit) ? Math.min(40, Math.max(1, rawLimit)) : 24;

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
        error: 'YouTube.js service is disabled.',
      });
      return;
    }

    try {
      const payload = await ytJs.getTrending({ region, category, page, limit });
      res.json(payload);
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
      res.json(payload);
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
      res.json(payload);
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
      res.json(payload);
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
      res.json(payload);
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
      res.json(payload);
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
      res.json(payload);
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
      res.json({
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
      res.json({ ok: true, video: cached });
      return;
    }

    // 0. Prefer YouTube.js (no API key needed; also warms related videos cache)
    if (ytJs) {
      try {
        const region = normalizeRegion(req.query.region, appConfig.youtubeJsDefaultRegion);
        const { video } = await ytJs.getVideoInfoAndRelated(rawId, region);
        const detail = {
          ...syrtisVideoToSummary(video),
          channelId: video.channelId,
          channelThumbnail: video.channelThumbnail,
          viewCountText: video.viewCountText,
          isLive: video.isLive,
          metadataSource: 'youtubejs' as const,
        };
        setCached(videoCache, rawId, detail, VIDEO_CACHE_TTL_MS);
        res.json({ ok: true, video: detail });
        return;
      } catch {
        logger.warn('youtube.video_youtubejs_failed', { videoId: rawId });
      }
    }

    // 1. Optional yt-dlp metadata-only lookup (never extracts or relays media streams)
    const ytdlpBin = resolveYtdlpBinary(appConfig);
    if (ytdlpBin) {
      try {
        const rawMeta = await ytdlpRunner(ytdlpBin, rawId);
        if (rawMeta) {
          const sanitized = sanitizeYtdlpMetadata(rawMeta, rawId);
          setCached(videoCache, rawId, sanitized, VIDEO_CACHE_TTL_MS);
          res.json({ ok: true, video: sanitized });
          return;
        }
      } catch (err) {
        const classified = summarizeYtdlpError(err);
        logger.warn('youtube.video_ytdlp_failed', {
          videoId: rawId,
          code: classified.code,
          reason: classified.logReason,
        });
      }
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

  async function resolveMediaWithCache(
    binary: string,
    videoId: string
  ): Promise<ResolvedYtdlpMedia | null> {
    const cached = getCached(mediaCache, videoId);
    if (cached) return cached;

    const rawJson = await ytdlpMediaRunner(binary, videoId);
    if (!rawJson) return null;

    const candidates = extractProgressiveCandidates(rawJson);
    const meta = sanitizeYtdlpMetadata(rawJson, videoId);
    const resolved: ResolvedYtdlpMedia = {
      videoId,
      title: meta.title,
      channelTitle: meta.channelTitle,
      durationSeconds: meta.durationSeconds,
      candidates,
    };

    if (candidates.length > 0) {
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

    const ytdlpBin = deps.ytdlpMediaRunner ? 'mock-yt-dlp' : resolveYtdlpBinary(appConfig);
    if (!ytdlpBin) {
      res.status(503).json({
        ok: false,
        available: false,
        code: 'YTDLP_UNAVAILABLE',
        error: 'yt-dlp is not installed on the server. Set YTDLP_BINARY_PATH or install yt-dlp.',
      });
      return;
    }

    try {
      const media = await resolveMediaWithCache(ytdlpBin, rawId);
      if (!media || media.candidates.length === 0) {
        res.status(404).json({
          ok: false,
          available: true,
          code: 'NO_COMPATIBLE_FORMAT',
          error: 'No playable progressive non-DRM format was returned by yt-dlp for this video.',
        });
        return;
      }

      // Strictly omit raw upstream stream URLs from API responses.
      res.json({
        ok: true,
        available: true,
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
        })),
      });
    } catch (err) {
      const classified = summarizeYtdlpError(err);
      logger.warn('youtube.media_resolve_failed', {
        videoId: rawId,
        code: classified.code,
        reason: classified.logReason,
      });
      res.status(502).json({
        ok: false,
        available: true,
        code: classified.code,
        error: classified.message,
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

    const rawQuality = typeof req.query.quality === 'string' ? req.query.quality.trim() : 'best';
    const quality: YouTubeStreamQuality = ALLOWED_STREAM_QUALITIES.has(
      rawQuality as YouTubeStreamQuality
    )
      ? (rawQuality as YouTubeStreamQuality)
      : 'best';

    const rawRange = typeof req.headers.range === 'string' ? req.headers.range.trim() : undefined;
    if (rawRange && !VALID_RANGE_HEADER_RE.test(rawRange)) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_RANGE',
        error: 'Invalid Range header.',
      });
      return;
    }

    const ytdlpBin = deps.ytdlpMediaRunner ? 'mock-yt-dlp' : resolveYtdlpBinary(appConfig);
    if (!ytdlpBin) {
      res.status(503).json({
        ok: false,
        code: 'YTDLP_UNAVAILABLE',
        error: 'yt-dlp is not installed on the server.',
      });
      return;
    }

    let media: ResolvedYtdlpMedia | null;
    try {
      media = await resolveMediaWithCache(ytdlpBin, rawId);
    } catch (err) {
      const classified = summarizeYtdlpError(err);
      logger.warn('youtube.stream_resolve_failed', {
        videoId: rawId,
        code: classified.code,
        reason: classified.logReason,
      });
      res.status(502).json({
        ok: false,
        code: classified.code,
        error: classified.message,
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

    const selected =
      media.candidates.find((c) => c.quality === quality) ?? media.candidates[0];

    const abortController = new AbortController();
    const onClientClose = () => {
      if (!abortController.signal.aborted) {
        abortController.abort();
      }
    };
    res.once('close', onClientClose);

    try {
      const upstream = await streamFetcher(selected.url, {
        rangeHeader: rawRange,
        signal: abortController.signal,
        lookupFn: deps.dnsLookupFn,
      });

      if (res.writableEnded || res.destroyed) {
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

      const cleanup = () => {
        res.removeListener('close', onClientClose);
        upstream.abort();
      };
      res.once('close', cleanup);
      upstream.stream.once('error', () => {
        logger.warn('youtube.stream_pipe_error', { videoId: rawId });
        if (!res.headersSent) {
          res.status(502).end();
        } else if (!res.writableEnded) {
          res.destroy();
        }
        cleanup();
      });
      upstream.stream.pipe(res);
    } catch {
      res.removeListener('close', onClientClose);
      if (abortController.signal.aborted || res.destroyed) {
        return;
      }
      logger.warn('youtube.stream_upstream_failed', { videoId: rawId, quality });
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
