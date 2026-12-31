import { load as loadHtml } from 'cheerio';
import express, { Router } from 'express';
import { type AppConfig, config as defaultConfig } from '../config.ts';
import { fetchWithSsrfGuard, FetchTimeoutError } from '../security/ssrfFetcher.ts';
import { SsrfBlockedError } from '../security/ipGuard.ts';
import { sendJsonMaybeCompressed } from '../utils/httpCompression.ts';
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
const SEARCH_RACE_BATCH_SIZE = 3;
const INSTANCE_COOLDOWN_BASE_MS = 30_000;
const INSTANCE_COOLDOWN_MAX_MS = 120_000;

interface CacheEntry {
  payload: SearchPayload;
  expiresAt: number;
}

interface InstanceHealth {
  ewmaMs: number;
  failures: number;
  openUntil: number;
}

interface InFlightSearchEntry {
  promise: Promise<{ payload: SearchPayload | null; lastReason: string }>;
  activeWaiters: number;
  controller: AbortController;
}

const searchCache = new Map<string, CacheEntry>();
const instanceHealthMap = new Map<string, InstanceHealth>();
const inFlightSearches = new Map<string, InFlightSearchEntry>();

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
  instanceHealthMap.clear();
  inFlightSearches.clear();
}

function recordInstanceSuccess(baseUrl: string, durationMs: number): void {
  const prev = instanceHealthMap.get(baseUrl);
  const clamped = Math.max(1, durationMs);
  const ewmaMs = prev && prev.ewmaMs > 0 ? prev.ewmaMs * 0.7 + clamped * 0.3 : clamped;
  instanceHealthMap.set(baseUrl, { ewmaMs, failures: 0, openUntil: 0 });
}

function recordInstanceFailure(baseUrl: string, isNetworkFailure: boolean): void {
  const prev = instanceHealthMap.get(baseUrl);
  const failures = (prev?.failures ?? 0) + 1;
  const cooldownMs = isNetworkFailure
    ? Math.min(INSTANCE_COOLDOWN_MAX_MS, INSTANCE_COOLDOWN_BASE_MS * Math.min(failures, 4))
    : Math.min(INSTANCE_COOLDOWN_BASE_MS, 10_000 * Math.min(failures, 3));
  instanceHealthMap.set(baseUrl, {
    ewmaMs: prev?.ewmaMs ?? 0,
    failures,
    openUntil: Date.now() + cooldownMs,
  });
}

function orderInstancesByHealth(instances: string[]): string[] {
  const now = Date.now();
  const healthy: Array<{ url: string; index: number; ewmaMs: number }> = [];
  const cooling: Array<{ url: string; index: number; openUntil: number }> = [];

  for (let i = 0; i < instances.length; i += 1) {
    const url = instances[i];
    const health = instanceHealthMap.get(url);
    if (health && health.openUntil > now) {
      cooling.push({ url, index: i, openUntil: health.openUntil });
    } else {
      healthy.push({ url, index: i, ewmaMs: health?.ewmaMs ?? 0 });
    }
  }

  // Sort known-fast instances ahead of slower ones while preserving configured order for unknowns/ties
  healthy.sort((a, b) => {
    const aKnown = a.ewmaMs > 0;
    const bKnown = b.ewmaMs > 0;
    if (aKnown && bKnown && Math.abs(a.ewmaMs - b.ewmaMs) >= 100) {
      return a.ewmaMs - b.ewmaMs;
    }
    if (aKnown !== bKnown) {
      return aKnown ? -1 : 1;
    }
    return a.index - b.index;
  });

  cooling.sort((a, b) => a.openUntil - b.openUntil || a.index - b.index);
  return [...healthy.map((h) => h.url), ...cooling.map((c) => c.url)];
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
      await sendJsonMaybeCompressed(req, res, cached);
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

    const runSearchPipeline = async (
      sharedSignal: AbortSignal
    ): Promise<{ payload: SearchPayload | null; lastReason: string }> => {
      const orderedInstances = orderInstancesByHealth(instances);
      let lastReason = 'SearXNG returned no usable results.';
      let fallbackCandidate: SearchPayload | null = null;
      const responsiveInstances: string[] = [];

      const raceBatch = async (
        batch: string[],
        targetEngine: SearchEngineMode,
        acceptImmediate: (payload: SearchPayload) => boolean
      ): Promise<{
        winner: SearchPayload | null;
        fallback: SearchPayload | null;
        responsive: string[];
        reason: string;
      }> => {
        const batchController = new AbortController();
        const onOuterAbort = () => batchController.abort();
        if (sharedSignal.aborted) {
          batchController.abort();
        } else {
          sharedSignal.addEventListener('abort', onOuterAbort, { once: true });
        }

        let winner: SearchPayload | null = null;
        let fallback: SearchPayload | null = null;
        let reason = '';
        const responsive: string[] = [];

        try {
          await new Promise<void>((resolve) => {
            let pending = batch.length;
            let settled = false;

            const finish = () => {
              if (settled) return;
              settled = true;
              resolve();
            };

            if (pending === 0 || sharedSignal.aborted) {
              finish();
              return;
            }

            for (const baseUrl of batch) {
              const t0 = Date.now();
              void querySearxngInstance(
                baseUrl,
                query,
                page,
                category,
                lang,
                targetEngine,
                appConfig,
                fetcher,
                batchController.signal
              )
                .then((attempt) => {
                  if (settled) return;
                  if (!sharedSignal.aborted && !batchController.signal.aborted) {
                    if (!attempt.networkFailed) {
                      responsive.push(baseUrl);
                    }
                    if (attempt.payload) {
                      recordInstanceSuccess(baseUrl, Date.now() - t0);
                    } else {
                      recordInstanceFailure(baseUrl, attempt.networkFailed);
                    }
                  }
                  if (attempt.reason) {
                    reason = attempt.reason;
                  }
                  if (attempt.payload) {
                    if (acceptImmediate(attempt.payload)) {
                      winner = attempt.payload;
                      batchController.abort();
                      finish();
                      return;
                    }
                    if (!fallback) {
                      fallback = attempt.payload;
                    }
                  }
                })
                .catch(() => {
                  // querySearxngInstance already handles errors internally
                })
                .finally(() => {
                  pending -= 1;
                  if (pending === 0) finish();
                });
            }
          });
        } finally {
          sharedSignal.removeEventListener('abort', onOuterAbort);
          if (!batchController.signal.aborted) {
            batchController.abort();
          }
        }

        return { winner, fallback, responsive, reason };
      };

      for (let i = 0; i < orderedInstances.length; i += SEARCH_RACE_BATCH_SIZE) {
        if (sharedSignal.aborted) {
          return { payload: null, lastReason: 'Aborted' };
        }
        const batch = orderedInstances.slice(i, i + SEARCH_RACE_BATCH_SIZE);
        const result = await raceBatch(
          batch,
          engine,
          (payload) => engine === 'all' || isGoogleMatchedPayload(payload)
        );
        if (sharedSignal.aborted) {
          return { payload: null, lastReason: 'Aborted' };
        }
        if (result.responsive.length > 0) {
          responsiveInstances.push(...result.responsive);
        }
        if (result.reason) {
          lastReason = result.reason;
        }
        if (result.winner) {
          const finalPayload: SearchPayload = {
            ...result.winner,
            engine,
            fallbackUsed: false,
          };
          setCached(cacheKey, finalPayload);
          return { payload: finalPayload, lastReason };
        }
        if (result.fallback && !fallbackCandidate) {
          fallbackCandidate = result.fallback;
        }
      }

      if (fallbackCandidate) {
        const finalPayload: SearchPayload = {
          ...fallbackCandidate,
          engine,
          fallbackUsed: true,
        };
        setCached(cacheKey, finalPayload);
        return { payload: finalPayload, lastReason };
      }

      // If Google mode failed across every instance, race multi-engine fallback on up to 3 responsive instances
      if (engine === 'google') {
        const fallbackTargets = (
          responsiveInstances.length > 0 ? responsiveInstances : orderedInstances
        ).slice(0, SEARCH_RACE_BATCH_SIZE);
        const result = await raceBatch(fallbackTargets, 'all', () => true);
        if (sharedSignal.aborted) {
          return { payload: null, lastReason: 'Aborted' };
        }
        if (result.winner) {
          const finalPayload: SearchPayload = {
            ...result.winner,
            engine: 'google',
            fallbackUsed: true,
          };
          setCached(cacheKey, finalPayload);
          return { payload: finalPayload, lastReason };
        }
        if (result.reason) {
          lastReason = result.reason;
        }
      }

      return { payload: null, lastReason };
    };

    let inFlight = inFlightSearches.get(cacheKey);
    if (!inFlight || inFlight.controller.signal.aborted) {
      const sharedController = new AbortController();
      const promise = runSearchPipeline(sharedController.signal).finally(() => {
        if (inFlightSearches.get(cacheKey)?.promise === promise) {
          inFlightSearches.delete(cacheKey);
        }
      });
      inFlight = { promise, activeWaiters: 0, controller: sharedController };
      inFlightSearches.set(cacheKey, inFlight);
    }

    inFlight.activeWaiters += 1;
    let waiterReleased = false;
    const releaseWaiter = (abortIfEmpty: boolean) => {
      if (waiterReleased) return;
      waiterReleased = true;
      inFlight!.activeWaiters = Math.max(0, inFlight!.activeWaiters - 1);
      if (abortIfEmpty && inFlight!.activeWaiters === 0) {
        inFlight!.controller.abort();
      }
    };
    const onClose = () => {
      if (!res.writableEnded) releaseWaiter(true);
    };
    res.once('close', onClose);

    try {
      const outcome = await inFlight.promise;
      if (res.writableEnded || res.destroyed) return;
      if (outcome.payload) {
        await sendJsonMaybeCompressed(req, res, outcome.payload);
        return;
      }

      logger.warn('search.all_instances_failed', {
        queryLength: query.length,
        page,
        category,
        engine,
        lastReason: outcome.lastReason,
      });

      res.status(502).json({
        ok: false,
        code: 'SEARCH_UNAVAILABLE',
        error: 'Unable to retrieve search results. Please try again later.',
      });
    } finally {
      res.removeListener('close', onClose);
      releaseWaiter(false);
    }
  });

  return router;
}
