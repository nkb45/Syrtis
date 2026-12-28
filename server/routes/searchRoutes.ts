import { load as loadHtml } from 'cheerio';
import express, { Router } from 'express';
import { type AppConfig, config as defaultConfig } from '../config.ts';
import { fetchWithSsrfGuard, FetchTimeoutError } from '../security/ssrfFetcher.ts';
import { SsrfBlockedError } from '../security/ipGuard.ts';
import { logger } from '../utils/logger.ts';
import { extractRequestHost, isProxyOriginRequest } from '../vbrowserPlus/originHelper.ts';
import { SlidingWindowRateLimiter } from '../vbrowserPlus/wispAuth.ts';

export type SearchCategory = 'general' | 'news';
export type SearchLang = 'auto' | 'ja' | 'en';
export type SearchEngineMode = 'google' | 'all';

export interface SearchResultItem {
  title: string;
  url: string;
  displayHost: string;
  displayPath: string;
  snippet: string;
  engines: string[];
  publishedDate: string | null;
}

export interface SearchInfobox {
  title: string;
  content: string;
  url: string | null;
}

export interface SearchPayload {
  ok: true;
  query: string;
  page: number;
  category: SearchCategory;
  lang: SearchLang;
  engine: SearchEngineMode;
  fallbackUsed?: boolean;
  results: SearchResultItem[];
  suggestions: string[];
  answers: string[];
  infobox: SearchInfobox | null;
  hasMore: boolean;
  instance: string;
}

export const DEFAULT_SEARXNG_INSTANCES = [
  'https://search.im-in.space',
  'https://oziway.net',
  'https://searx.be',
  'https://searxng.world',
  'https://priv.au',
  'https://paulgo.io',
  'https://search.inetol.net',
];

const SEARCH_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';

const MAX_QUERY_LENGTH = 300;
const MAX_RESULTS = 25;
const MAX_SUGGESTIONS = 8;
const MAX_ANSWERS = 3;
const MAX_PAGE = 10;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const CACHE_TTL_MS = 60_000;
const CACHE_MAX_ENTRIES = 100;

interface CacheEntry {
  payload: SearchPayload;
  expiresAt: number;
}

const searchCache = new Map<string, CacheEntry>();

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
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeResultUrl(raw: unknown): { url: string; displayHost: string; displayPath: string } | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048 || /[\x00-\x1f\x7f]/.test(trimmed)) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }

  const displayHost = parsed.hostname.replace(/^www\./i, '');
  let decodedPath = parsed.pathname || '';
  try {
    decodedPath = decodeURIComponent(decodedPath);
  } catch {
    // keep raw path if percent-encoding is malformed
  }
  const cleanPath = decodedPath.replace(/[\x00-\x1f\x7f]/g, '').replace(/\/+$/, '');
  const displayPath = cleanPath.length > 64 ? `${cleanPath.slice(0, 61)}...` : cleanPath;

  return {
    url: parsed.toString(),
    displayHost,
    displayPath,
  };
}

function buildInstanceList(appConfig: AppConfig): string[] {
  const candidates: string[] = [];
  if (appConfig.searxngBaseUrl) {
    candidates.push(appConfig.searxngBaseUrl);
  }
  if (appConfig.searxngInstances.length > 0) {
    candidates.push(...appConfig.searxngInstances);
  } else {
    candidates.push(...DEFAULT_SEARXNG_INSTANCES);
  }

  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of candidates) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      const normalized = `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
      if (!seen.has(normalized)) {
        seen.add(normalized);
        out.push(normalized);
      }
    } catch {
      // skip invalid configured instance
    }
  }
  return out;
}

export function buildSearxngQueryUrl(
  baseUrl: string,
  query: string,
  page: number,
  category: SearchCategory,
  lang: SearchLang,
  format: 'json' | 'html',
  engine: SearchEngineMode = 'google'
): string {
  const parsed = new URL(`${baseUrl}/search`);
  parsed.searchParams.set('q', query);
  parsed.searchParams.set('categories', category);
  parsed.searchParams.set('pageno', String(page));
  parsed.searchParams.set('safesearch', '0');
  if (engine === 'google') {
    parsed.searchParams.set('engines', 'google');
  }
  if (lang === 'ja') {
    parsed.searchParams.set('language', 'ja');
  } else if (lang === 'en') {
    parsed.searchParams.set('language', 'en');
  }
  if (format === 'json') {
    parsed.searchParams.set('format', 'json');
  }
  return parsed.toString();
}

export function normalizeJsonPayload(
  rawJson: Record<string, unknown>,
  instanceHost: string,
  query: string,
  page: number,
  category: SearchCategory,
  lang: SearchLang,
  engine: SearchEngineMode = 'google'
): SearchPayload | null {
  const rawResults = rawJson.results;
  if (!Array.isArray(rawResults)) {
    return null;
  }

  const seenUrls = new Set<string>();
  const results: SearchResultItem[] = [];

  for (const entry of rawResults) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const safeUrl = sanitizeResultUrl(item.url);
    if (!safeUrl || seenUrls.has(safeUrl.url)) continue;

    const title = cleanText(item.title, 200) || safeUrl.displayHost;
    const snippet = cleanText(item.content, 400);
    const enginesRaw = Array.isArray(item.engines)
      ? item.engines
      : typeof item.engine === 'string'
        ? [item.engine]
        : [];
    const engines = Array.from(
      new Set(
        enginesRaw
          .map((e) => cleanText(e, 32).toLowerCase())
          .filter((e) => e.length > 0)
      )
    ).slice(0, 4);

    const publishedDate =
      typeof item.publishedDate === 'string' && item.publishedDate.trim()
        ? cleanText(item.publishedDate, 40) || null
        : null;

    seenUrls.add(safeUrl.url);
    results.push({
      title,
      url: safeUrl.url,
      displayHost: safeUrl.displayHost,
      displayPath: safeUrl.displayPath,
      snippet,
      engines,
      publishedDate,
    });
    if (results.length >= MAX_RESULTS) break;
  }

  const suggestionsRaw = Array.isArray(rawJson.suggestions) ? rawJson.suggestions : [];
  const suggestions = Array.from(
    new Set(
      suggestionsRaw
        .map((s) => cleanText(s, 120))
        .filter((s) => s.length > 0 && s.toLowerCase() !== query.toLowerCase())
    )
  ).slice(0, MAX_SUGGESTIONS);

  const answersRaw = Array.isArray(rawJson.answers) ? rawJson.answers : [];
  const answers = answersRaw
    .map((a) => {
      if (typeof a === 'string') return cleanText(a, 320);
      if (a && typeof a === 'object' && 'answer' in a) {
        return cleanText((a as { answer?: unknown }).answer, 320);
      }
      return '';
    })
    .filter((a) => a.length > 0)
    .slice(0, MAX_ANSWERS);

  let infobox: SearchInfobox | null = null;
  if (Array.isArray(rawJson.infoboxes) && rawJson.infoboxes.length > 0) {
    const first = rawJson.infoboxes[0] as Record<string, unknown> | null;
    if (first && typeof first === 'object') {
      const title = cleanText(first.infobox, 120);
      const content = cleanText(first.content, 480);
      let url: string | null = null;
      if (Array.isArray(first.urls) && first.urls.length > 0) {
        const firstUrlObj = first.urls[0] as Record<string, unknown> | null;
        const safe = sanitizeResultUrl(firstUrlObj?.url);
        url = safe?.url ?? null;
      }
      if (title && (content || url)) {
        infobox = { title, content, url };
      }
    }
  }

  return {
    ok: true,
    query,
    page,
    category,
    lang,
    engine,
    results,
    suggestions,
    answers,
    infobox,
    hasMore: rawResults.length >= 8 && page < MAX_PAGE,
    instance: instanceHost,
  };
}

export function parseSearxngHtmlResults(
  html: string,
  instanceHost: string,
  query: string,
  page: number,
  category: SearchCategory,
  lang: SearchLang,
  engine: SearchEngineMode = 'google'
): SearchPayload | null {
  const $ = loadHtml(html);
  const articles = $('article.result');

  const seenUrls = new Set<string>();
  const results: SearchResultItem[] = [];

  articles.each((_idx, el) => {
    if (results.length >= MAX_RESULTS) return false;
    const node = $(el);
    const linkEl = node.find('h3 a, h4 a, a.url_header').first();
    const rawHref = linkEl.attr('href');
    const safeUrl = sanitizeResultUrl(rawHref);
    if (!safeUrl || seenUrls.has(safeUrl.url)) return;

    const title = cleanText(linkEl.text(), 200) || safeUrl.displayHost;
    const snippet = cleanText(node.find('p.content').first().text(), 400);
    const engines: string[] = [];
    node.find('.engines span').each((_i, span) => {
      const name = cleanText($(span).text(), 32).toLowerCase();
      if (name && !engines.includes(name) && engines.length < 4) {
        engines.push(name);
      }
    });
    const rawDate = node.find('time').first().attr('datetime') || node.find('time').first().text();
    const publishedDate = cleanText(rawDate, 40) || null;

    seenUrls.add(safeUrl.url);
    results.push({
      title,
      url: safeUrl.url,
      displayHost: safeUrl.displayHost,
      displayPath: safeUrl.displayPath,
      snippet,
      engines,
      publishedDate,
    });
    return undefined;
  });

  const answers: string[] = [];
  $('#answers .answer, .answers .answer, article.answer').each((_i, el) => {
    if (answers.length >= MAX_ANSWERS) return false;
    const text = cleanText($(el).text(), 320);
    if (text && !answers.includes(text)) {
      answers.push(text);
    }
    return undefined;
  });

  let infobox: SearchInfobox | null = null;
  const infoboxNode = $('#infoboxes .infobox, .infobox').first();
  if (infoboxNode.length > 0) {
    const title = cleanText(infoboxNode.find('h2, h3, .infobox_header').first().text(), 120);
    const content = cleanText(infoboxNode.find('p, .infobox_content').first().text(), 480);
    const rawUrl = infoboxNode.find('a[href]').first().attr('href');
    const safe = sanitizeResultUrl(rawUrl);
    if (title && (content || safe?.url)) {
      infobox = {
        title,
        content,
        url: safe?.url ?? null,
      };
    }
  }

  if (results.length === 0 && answers.length === 0 && !infobox) {
    return null;
  }

  const suggestions: string[] = [];
  $('.suggestions button, .suggestions a, #suggestions .suggestion').each((_i, el) => {
    const text = cleanText($(el).text(), 120);
    if (text && text.toLowerCase() !== query.toLowerCase() && !suggestions.includes(text)) {
      suggestions.push(text);
    }
  });

  return {
    ok: true,
    query,
    page,
    category,
    lang,
    engine,
    results,
    suggestions: suggestions.slice(0, MAX_SUGGESTIONS),
    answers,
    infobox,
    hasMore: results.length >= 8 && page < MAX_PAGE,
    instance: instanceHost,
  };
}

export function isUsablePayload(payload: SearchPayload | null): payload is SearchPayload {
  return Boolean(
    payload && (payload.results.length > 0 || payload.answers.length > 0 || payload.infobox)
  );
}

/**
 * Checks whether a SearXNG response genuinely comes from Google (or has unlabeled
 * results returned for an explicit engines=google request) rather than ignoring
 * `engines=google` and returning only non-Google engines like yandex/mwmbl.
 */
export function isGoogleMatchedPayload(payload: SearchPayload): boolean {
  if (!isUsablePayload(payload)) return false;
  if (payload.results.some((item) => item.engines.includes('google'))) {
    return true;
  }
  const hasExplicitNonGoogleOnly =
    payload.results.length > 0 &&
    payload.results.every((item) => item.engines.length > 0 && !item.engines.includes('google'));
  return !hasExplicitNonGoogleOnly;
}

function getCacheKey(
  query: string,
  page: number,
  category: SearchCategory,
  lang: SearchLang,
  engine: SearchEngineMode
): string {
  return `${engine}:${category}:${lang}:${page}:${query.toLowerCase()}`;
}

function getCached(key: string): SearchPayload | null {
  const entry = searchCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    searchCache.delete(key);
    return null;
  }
  searchCache.delete(key);
  searchCache.set(key, entry);
  return entry.payload;
}

function setCached(key: string, payload: SearchPayload): void {
  if (searchCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = searchCache.keys().next().value;
    if (oldest) searchCache.delete(oldest);
  }
  searchCache.set(key, {
    payload,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

export function clearSearchCache(): void {
  searchCache.clear();
}

export interface SearchRouterDeps {
  appConfig?: AppConfig;
  fetcher?: typeof fetchWithSsrfGuard;
}

async function querySearxngInstance(
  baseUrl: string,
  query: string,
  page: number,
  category: SearchCategory,
  lang: SearchLang,
  engine: SearchEngineMode,
  appConfig: AppConfig,
  fetcher: typeof fetchWithSsrfGuard,
  signal: AbortSignal
): Promise<{ payload: SearchPayload | null; reason: string; networkFailed: boolean }> {
  const instanceHost = new URL(baseUrl).host;
  const acceptLang = lang === 'en' ? 'en-US,en;q=0.9' : 'ja,en-US;q=0.8,en;q=0.6';

  const attemptFetch = async (format: 'json' | 'html'): Promise<{
    payload: SearchPayload | null;
    reason: string;
    networkFailed: boolean;
  }> => {
    const targetUrl = buildSearxngQueryUrl(baseUrl, query, page, category, lang, format, engine);
    try {
      const response = await fetcher(targetUrl, {
        timeoutMs: appConfig.searxngTimeoutMs,
        maxBytes: MAX_RESPONSE_BYTES,
        maxRedirects: 2,
        allowedPorts: appConfig.allowedPorts,
        signal,
        headers: {
          Accept:
            format === 'json'
              ? 'application/json,text/html;q=0.9'
              : 'text/html,application/xhtml+xml;q=0.9',
          'User-Agent': SEARCH_USER_AGENT,
          'Accept-Language': acceptLang,
        },
      });

      if (response.statusCode !== 200) {
        return {
          payload: null,
          reason: `${instanceHost} responded with HTTP ${response.statusCode}.`,
          networkFailed: false,
        };
      }

      const text = response.body.toString('utf8');
      const lowerType = response.contentType.toLowerCase();

      if (lowerType.includes('json') || text.trimStart().startsWith('{')) {
        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(text);
        } catch {
          parsedJson = null;
        }
        if (parsedJson && typeof parsedJson === 'object') {
          const payload = normalizeJsonPayload(
            parsedJson as Record<string, unknown>,
            instanceHost,
            query,
            page,
            category,
            lang,
            engine
          );
          if (isUsablePayload(payload)) {
            return { payload, reason: '', networkFailed: false };
          }
          if (payload) {
            return {
              payload: null,
              reason: `${instanceHost} returned 0 results.`,
              networkFailed: false,
            };
          }
        }
      }

      if (lowerType.includes('html') || text.includes('class="result') || text.includes('<article')) {
        const htmlPayload = parseSearxngHtmlResults(
          text,
          instanceHost,
          query,
          page,
          category,
          lang,
          engine
        );
        if (isUsablePayload(htmlPayload)) {
          return { payload: htmlPayload, reason: '', networkFailed: false };
        }
      }

      return {
        payload: null,
        reason: `${instanceHost} did not return SearXNG results.`,
        networkFailed: false,
      };
    } catch (err) {
      if (signal.aborted) {
        return { payload: null, reason: 'Aborted', networkFailed: true };
      }
      const reason =
        err instanceof SsrfBlockedError || err instanceof FetchTimeoutError
          ? `${instanceHost}: ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Network error';
      logger.warn('search.instance_failed', {
        instance: instanceHost,
        format,
        engine,
        reason,
      });
      return { payload: null, reason, networkFailed: true };
    }
  };

  // Try JSON API first, and immediately fall back to HTML /search if JSON is blocked or yields 0 usable results
  const jsonAttempt = await attemptFetch('json');
  if (jsonAttempt.payload || jsonAttempt.networkFailed || signal.aborted) {
    return jsonAttempt;
  }

  return attemptFetch('html');
}

export function createSearchRouter(deps: SearchRouterDeps = {}): Router {
  const router = Router();
  const appConfig = deps.appConfig ?? defaultConfig;
  const fetcher = deps.fetcher ?? fetchWithSsrfGuard;
  const rateLimiter = new SlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
  });

  router.get('/', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Vary', 'Origin');

    if (isProxyOriginRequest(req, appConfig) || !isStrictSameOrigin(req)) {
      res.status(403).json({
        ok: false,
        code: 'ORIGIN_DENIED',
        error: 'Cross-origin search access is forbidden.',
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
        error: 'Too many search requests. Please wait a moment and try again.',
      });
      return;
    }

    const rawQ = typeof req.query.q === 'string' ? req.query.q : '';
    const query = rawQ.replace(/[\x00-\x1f\x7f]/g, '').trim();
    if (!query) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_QUERY',
        error: 'Enter a search query.',
      });
      return;
    }
    if (query.length > MAX_QUERY_LENGTH) {
      res.status(400).json({
        ok: false,
        code: 'QUERY_TOO_LONG',
        error: `Search query must be ${MAX_QUERY_LENGTH} characters or fewer.`,
      });
      return;
    }

    const rawPage = typeof req.query.page === 'string' ? Number.parseInt(req.query.page, 10) : 1;
    const page = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= MAX_PAGE ? rawPage : 1;

    const rawCategory = typeof req.query.category === 'string' ? req.query.category.toLowerCase() : 'general';
    const category: SearchCategory = rawCategory === 'news' ? 'news' : 'general';

    const rawLang = typeof req.query.lang === 'string' ? req.query.lang.toLowerCase() : 'auto';
    const lang: SearchLang = rawLang === 'en' || rawLang === 'ja' ? rawLang : 'auto';

    const rawEngine = typeof req.query.engine === 'string' ? req.query.engine.toLowerCase() : 'google';
    const engine: SearchEngineMode = rawEngine === 'all' ? 'all' : 'google';

    const cacheKey = getCacheKey(query, page, category, lang, engine);
    const cached = getCached(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const instances = buildInstanceList(appConfig);
    if (instances.length === 0) {
      res.status(503).json({
        ok: false,
        code: 'NO_SEARCH_INSTANCE',
        error: 'Search service is not configured.',
      });
      return;
    }

    const abortController = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) abortController.abort();
    };
    res.once('close', onClose);

    try {
      let lastReason = 'SearXNG returned no usable results.';
      let fallbackCandidate: SearchPayload | null = null;
      const responsiveInstances: string[] = [];

      for (const baseUrl of instances) {
        if (abortController.signal.aborted) {
          return;
        }
        const attempt = await querySearxngInstance(
          baseUrl,
          query,
          page,
          category,
          lang,
          engine,
          appConfig,
          fetcher,
          abortController.signal
        );
        if (abortController.signal.aborted) {
          return;
        }
        if (!attempt.networkFailed) {
          responsiveInstances.push(baseUrl);
        }
        if (attempt.reason) {
          lastReason = attempt.reason;
        }
        if (!attempt.payload) {
          continue;
        }

        if (engine === 'all' || isGoogleMatchedPayload(attempt.payload)) {
          const finalPayload: SearchPayload = {
            ...attempt.payload,
            engine,
            fallbackUsed: false,
          };
          setCached(cacheKey, finalPayload);
          res.json(finalPayload);
          return;
        }

        // Instance ignored `engines=google` and returned non-Google engines only; keep as fallback
        if (!fallbackCandidate) {
          fallbackCandidate = attempt.payload;
        }
      }

      if (fallbackCandidate) {
        const finalPayload: SearchPayload = {
          ...fallbackCandidate,
          engine,
          fallbackUsed: true,
        };
        setCached(cacheKey, finalPayload);
        res.json(finalPayload);
        return;
      }

      // If Google mode failed across every instance (e.g. Google temporarily suspended across public
      // instances), try a quick multi-engine fallback on responsive instances so search still works.
      if (engine === 'google') {
        const fallbackTargets = (responsiveInstances.length > 0 ? responsiveInstances : instances).slice(0, 3);
        for (const baseUrl of fallbackTargets) {
          if (abortController.signal.aborted) {
            return;
          }
          const attempt = await querySearxngInstance(
            baseUrl,
            query,
            page,
            category,
            lang,
            'all',
            appConfig,
            fetcher,
            abortController.signal
          );
          if (abortController.signal.aborted) {
            return;
          }
          if (attempt.payload) {
            const finalPayload: SearchPayload = {
              ...attempt.payload,
              engine: 'google',
              fallbackUsed: true,
            };
            setCached(cacheKey, finalPayload);
            res.json(finalPayload);
            return;
          }
        }
      }

      logger.warn('search.all_instances_failed', {
        queryLength: query.length,
        page,
        category,
        engine,
        lastReason,
      });

      res.status(502).json({
        ok: false,
        code: 'SEARCH_UNAVAILABLE',
        error: 'Unable to retrieve search results. Please try again later.',
      });
    } finally {
      res.removeListener('close', onClose);
    }
  });

  return router;
}
