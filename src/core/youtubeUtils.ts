export type YouTubeViewKind =
  | 'home'
  | 'trending'
  | 'watch'
  | 'search'
  | 'shorts'
  | 'channel'
  | 'playlist'
  | 'library';

export interface ParsedYouTubeUrl {
  view: YouTubeViewKind;
  originalUrl: string;
  canonicalUrl: string;
  host: string;
  videoId?: string;
  channelId?: string;
  playlistId?: string;
  query?: string;
  startSeconds?: number;
}

/**
 * Strictly allowlisted YouTube hostnames.
 * Exact match only (after lowercasing and trimming trailing dots) so
 * spoofing domains such as "youtube.com.evil.example" are never matched.
 */
export const YOUTUBE_ALLOWED_HOSTS: ReadonlySet<string> = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

export const YOUTUBE_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
export const YOUTUBE_CHANNEL_ID_RE = /^UC[a-zA-Z0-9_-]{22}$/;
export const YOUTUBE_PLAYLIST_ID_RE = /^[a-zA-Z0-9_-]{10,64}$/;

const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;

export function isValidYouTubeVideoId(value: string | null | undefined): value is string {
  if (typeof value !== 'string') return false;
  return YOUTUBE_VIDEO_ID_RE.test(value.trim());
}

export function isValidYouTubeChannelId(value: string | null | undefined): value is string {
  if (typeof value !== 'string') return false;
  return YOUTUBE_CHANNEL_ID_RE.test(value.trim());
}

export function isValidYouTubePlaylistId(value: string | null | undefined): value is string {
  if (typeof value !== 'string') return false;
  return YOUTUBE_PLAYLIST_ID_RE.test(value.trim());
}

/**
 * Parses YouTube timestamp query values such as "90", "90s", "1m30s", "1h2m3s".
 */
export function parseYouTubeStartSeconds(raw: string | null | undefined): number | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return undefined;

  if (/^\d+$/.test(trimmed)) {
    const secs = Number.parseInt(trimmed, 10);
    return Number.isFinite(secs) && secs >= 0 && secs <= 86400 ? secs : undefined;
  }

  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(trimmed);
  if (!match || (!match[1] && !match[2] && !match[3])) return undefined;
  const hours = match[1] ? Number.parseInt(match[1], 10) : 0;
  const mins = match[2] ? Number.parseInt(match[2], 10) : 0;
  const secs = match[3] ? Number.parseInt(match[3], 10) : 0;
  const total = hours * 3600 + mins * 60 + secs;
  return Number.isFinite(total) && total >= 0 && total <= 86400 ? total : undefined;
}

function tryParseUrlCandidate(rawInput: string): URL | null {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 2048 || CONTROL_CHAR_RE.test(trimmed)) {
    return null;
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:') ||
    lower.startsWith('ftp:') ||
    lower.startsWith('about:') ||
    lower.startsWith('blob:') ||
    lower.startsWith('horizon://')
  ) {
    return null;
  }

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed);
  if (!hasScheme && /\s/.test(trimmed)) {
    return null;
  }

  const candidate = hasScheme ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  if (parsed.username || parsed.password) {
    return null;
  }

  return parsed;
}

function normalizeExactHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/\.+$/, '');
}

export function buildYouTubeWatchUrl(
  videoId: string,
  startSeconds?: number,
  playlistId?: string
): string {
  const url = new URL('https://www.youtube.com/watch');
  url.searchParams.set('v', videoId);
  if (playlistId && isValidYouTubePlaylistId(playlistId)) {
    url.searchParams.set('list', playlistId);
  }
  if (typeof startSeconds === 'number' && startSeconds > 0) {
    url.searchParams.set('t', `${Math.floor(startSeconds)}s`);
  }
  return url.toString();
}

export function buildYouTubeShortsUrl(videoId: string): string {
  return `https://www.youtube.com/shorts/${encodeURIComponent(videoId)}`;
}

export function buildYouTubeSearchUrl(query: string): string {
  const url = new URL('https://www.youtube.com/results');
  url.searchParams.set('search_query', query.trim());
  return url.toString();
}

export function buildYouTubeChannelUrl(channelId: string): string {
  return `https://www.youtube.com/channel/${encodeURIComponent(channelId)}`;
}

export function buildYouTubePlaylistUrl(playlistId: string): string {
  const url = new URL('https://www.youtube.com/playlist');
  url.searchParams.set('list', playlistId.trim());
  return url.toString();
}

export function buildYouTubeTrendingUrl(): string {
  return 'https://www.youtube.com/feed/trending';
}

export function buildYouTubeLibraryUrl(): string {
  return 'https://www.youtube.com/feed/library';
}

export function buildYouTubeHomeUrl(): string {
  return 'https://www.youtube.com/';
}

export function buildYouTubeThumbnailUrl(videoId: string): string {
  if (!isValidYouTubeVideoId(videoId)) return '';
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

/**
 * Strictly parses a URL and determines whether it targets YouTube.
 * Returns null for non-YouTube URLs or malformed/spoofed URLs.
 */
export function parseYouTubeUrl(rawInput: string | null | undefined): ParsedYouTubeUrl | null {
  if (!rawInput || typeof rawInput !== 'string') return null;

  const parsed = tryParseUrlCandidate(rawInput);
  if (!parsed) return null;

  const host = normalizeExactHostname(parsed.hostname);
  if (!YOUTUBE_ALLOWED_HOSTS.has(host)) {
    return null;
  }

  const originalUrl = parsed.toString();
  const segments = parsed.pathname.split('/').filter(Boolean);
  const startSeconds =
    parseYouTubeStartSeconds(parsed.searchParams.get('t')) ??
    parseYouTubeStartSeconds(parsed.searchParams.get('start'));

  // 1. youtu.be/<ID>
  if (host === 'youtu.be') {
    const candidateId = segments[0] || '';
    if (isValidYouTubeVideoId(candidateId)) {
      return {
        view: 'watch',
        originalUrl,
        canonicalUrl: buildYouTubeWatchUrl(candidateId, startSeconds),
        host,
        videoId: candidateId,
        ...(startSeconds && startSeconds > 0 ? { startSeconds } : {}),
      };
    }
    return {
      view: 'home',
      originalUrl,
      canonicalUrl: buildYouTubeHomeUrl(),
      host,
    };
  }

  // 2. music.youtube.com -> route directly to standard SyrtisPlayer views
  if (host === 'music.youtube.com') {
    const watchId = parsed.searchParams.get('v')?.trim() || '';
    if (parsed.pathname === '/watch' && isValidYouTubeVideoId(watchId)) {
      return {
        view: 'watch',
        originalUrl,
        canonicalUrl: buildYouTubeWatchUrl(watchId, startSeconds),
        host,
        videoId: watchId,
        ...(startSeconds && startSeconds > 0 ? { startSeconds } : {}),
      };
    }
    const musicQuery = (parsed.searchParams.get('q') || '').replace(CONTROL_CHAR_RE, '').trim();
    if (parsed.pathname === '/search' && musicQuery) {
      return {
        view: 'search',
        originalUrl,
        canonicalUrl: buildYouTubeSearchUrl(musicQuery),
        host,
        query: musicQuery,
      };
    }
    return {
      view: 'home',
      originalUrl,
      canonicalUrl: buildYouTubeHomeUrl(),
      host,
    };
  }

  // 3. youtube.com / www.youtube.com / m.youtube.com
  const pathLower = parsed.pathname.toLowerCase();

  // /watch?v=ID(&list=PL...)
  if (pathLower === '/watch' || pathLower === '/watch/') {
    const v = parsed.searchParams.get('v')?.trim() || '';
    const listParam = parsed.searchParams.get('list')?.trim() || '';
    const validList = isValidYouTubePlaylistId(listParam) ? listParam : undefined;
    if (isValidYouTubeVideoId(v)) {
      return {
        view: 'watch',
        originalUrl,
        canonicalUrl: buildYouTubeWatchUrl(v, startSeconds, validList),
        host,
        videoId: v,
        ...(validList ? { playlistId: validList } : {}),
        ...(startSeconds && startSeconds > 0 ? { startSeconds } : {}),
      };
    }
    if (validList) {
      return {
        view: 'playlist',
        originalUrl,
        canonicalUrl: buildYouTubePlaylistUrl(validList),
        host,
        playlistId: validList,
      };
    }
    return {
      view: 'home',
      originalUrl,
      canonicalUrl: buildYouTubeHomeUrl(),
      host,
    };
  }

  // /playlist?list=ID
  if (pathLower === '/playlist' || pathLower === '/playlist/') {
    const listParam = parsed.searchParams.get('list')?.trim() || '';
    if (isValidYouTubePlaylistId(listParam)) {
      return {
        view: 'playlist',
        originalUrl,
        canonicalUrl: buildYouTubePlaylistUrl(listParam),
        host,
        playlistId: listParam,
      };
    }
  }

  // /channel/UC...
  if (segments[0]?.toLowerCase() === 'channel') {
    const candidateChannelId = segments[1]?.trim() || '';
    if (isValidYouTubeChannelId(candidateChannelId)) {
      return {
        view: 'channel',
        originalUrl,
        canonicalUrl: buildYouTubeChannelUrl(candidateChannelId),
        host,
        channelId: candidateChannelId,
      };
    }
  }

  // /feed/trending and /feed/library
  if (segments[0]?.toLowerCase() === 'feed') {
    const feedName = segments[1]?.toLowerCase();
    if (feedName === 'trending' || feedName === 'explore') {
      return {
        view: 'trending',
        originalUrl,
        canonicalUrl: buildYouTubeTrendingUrl(),
        host,
      };
    }
    if (feedName === 'library') {
      return {
        view: 'library',
        originalUrl,
        canonicalUrl: buildYouTubeLibraryUrl(),
        host,
      };
    }
  }

  // /shorts/ID
  if (segments[0]?.toLowerCase() === 'shorts') {
    const shortId = segments[1] || '';
    if (isValidYouTubeVideoId(shortId)) {
      return {
        view: 'shorts',
        originalUrl,
        canonicalUrl: buildYouTubeShortsUrl(shortId),
        host,
        videoId: shortId,
      };
    }
    return {
      view: 'shorts',
      originalUrl,
      canonicalUrl: 'https://www.youtube.com/shorts',
      host,
    };
  }

  // /embed/ID or /live/ID
  if (segments[0]?.toLowerCase() === 'embed' || segments[0]?.toLowerCase() === 'live') {
    const id = segments[1] || '';
    if (isValidYouTubeVideoId(id)) {
      return {
        view: 'watch',
        originalUrl,
        canonicalUrl: buildYouTubeWatchUrl(id, startSeconds),
        host,
        videoId: id,
        ...(startSeconds && startSeconds > 0 ? { startSeconds } : {}),
      };
    }
  }

  // /results?search_query=KEYWORD
  if (pathLower === '/results' || pathLower === '/results/') {
    const rawQuery = (parsed.searchParams.get('search_query') || '')
      .replace(CONTROL_CHAR_RE, '')
      .trim();
    if (rawQuery) {
      return {
        view: 'search',
        originalUrl,
        canonicalUrl: buildYouTubeSearchUrl(rawQuery),
        host,
        query: rawQuery,
      };
    }
    return {
      view: 'search',
      originalUrl,
      canonicalUrl: 'https://www.youtube.com/results',
      host,
      query: '',
    };
  }

  // Default: Built-in YouTube home
  return {
    view: 'home',
    originalUrl,
    canonicalUrl: buildYouTubeHomeUrl(),
    host,
  };
}

export function isYouTubeUrl(rawInput: string | null | undefined): boolean {
  return parseYouTubeUrl(rawInput) !== null;
}

/**
 * Extracts a validated 11-character YouTube video ID from either a full YouTube URL
 * or a raw 11-character video ID string.
 */
export function extractYouTubeVideoId(rawInput: string | null | undefined): string | null {
  if (!rawInput || typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  if (isValidYouTubeVideoId(trimmed)) {
    return trimmed;
  }
  const parsed = parseYouTubeUrl(trimmed);
  if (parsed?.videoId && isValidYouTubeVideoId(parsed.videoId)) {
    return parsed.videoId;
  }
  return null;
}

export function getYouTubeTabTitle(parsed: ParsedYouTubeUrl, isJa: boolean): string {
  switch (parsed.view) {
    case 'trending':
      return isJa ? 'トレンド - SyrtisPlayer' : 'Trending - SyrtisPlayer';
    case 'watch':
      return parsed.videoId ? `SyrtisPlayer · ${parsed.videoId}` : 'SyrtisPlayer';
    case 'shorts':
      return parsed.videoId ? `SyrtisPlayer Shorts · ${parsed.videoId}` : 'SyrtisPlayer Shorts';
    case 'channel':
      return isJa ? 'チャンネル - SyrtisPlayer' : 'Channel - SyrtisPlayer';
    case 'playlist':
      return isJa ? 'プレイリスト - SyrtisPlayer' : 'Playlist - SyrtisPlayer';
    case 'library':
      return isJa ? 'ライブラリ - SyrtisPlayer' : 'Library - SyrtisPlayer';
    case 'search':
      return parsed.query
        ? `${parsed.query} - SyrtisPlayer`
        : isJa
          ? 'SyrtisPlayer 検索'
          : 'SyrtisPlayer Search';
    case 'home':
    default:
      return 'SyrtisPlayer';
  }
}
