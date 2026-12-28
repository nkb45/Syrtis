import express, { Router } from 'express';
import { config } from '../config.ts';
import { extractReadableArticle } from '../proxy/readerExtractor.ts';
import { isCacheablePublicAsset, staticAssetCache } from '../proxy/staticCache.ts';
import { SsrfBlockedError } from '../security/ipGuard.ts';
import {
  FetchTimeoutError,
  fetchWithSsrfGuard,
  ResponseTooLargeError,
} from '../security/ssrfFetcher.ts';
import { InvalidTargetUrlError, validateTargetUrl } from '../security/urlValidator.ts';
import { logger } from '../utils/logger.ts';

function getHostCandidates(req: express.Request): string[] {
  return [req.headers['x-forwarded-host'], req.headers.host]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .flatMap((v) => v.split(',').map((part) => part.trim()));
}

function isStrictSameOrigin(req: express.Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (origin === 'null') return false;
  const candidates = getHostCandidates(req);
  if (candidates.length === 0) return false;
  try {
    return candidates.includes(new URL(origin).host);
  } catch {
    return false;
  }
}

function classifyReaderError(err: unknown): { status: number; code: string; message: string } {
  if (err instanceof SsrfBlockedError) {
    return { status: 403, code: 'SSRF_BLOCKED', message: err.message };
  }
  if (err instanceof InvalidTargetUrlError) {
    return { status: 400, code: 'INVALID_URL', message: err.message };
  }
  if (err instanceof ResponseTooLargeError) {
    return { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Page is too large for Reader mode.' };
  }
  if (err instanceof FetchTimeoutError) {
    return { status: 504, code: 'UPSTREAM_TIMEOUT', message: 'The page took too long to respond.' };
  }
  return {
    status: 502,
    code: 'UPSTREAM_ERROR',
    message: err instanceof Error ? err.message : 'Failed to load page.',
  };
}

const POTENTIALLY_UNSAFE_SVG_RE = /<script\b|<foreignObject\b|\bon[a-z]+\s*=|javascript:|&#/i;

export function createReaderRouter(): Router {
  const router = Router();

  router.get('/api/reader', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');

    if (!isStrictSameOrigin(req)) {
      res.status(403).json({ ok: false, code: 'ORIGIN_DENIED', error: 'Origin mismatch' });
      return;
    }

    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ ok: false, code: 'INVALID_URL', error: 'Missing url parameter.' });
      return;
    }

    try {
      const targetUrl = validateTargetUrl(rawUrl, config.allowedPorts).href;
      const upstream = await fetchWithSsrfGuard(targetUrl, {
        headers: {
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          'Accept-Language': 'ja,en-US;q=0.9,en;q=0.8',
          'User-Agent':
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        },
        maxBytes: config.maxResponseBytes,
        timeoutMs: config.proxyTimeoutMs,
        allowedPorts: config.allowedPorts,
        maxRedirects: config.maxRedirects,
      });

      const mime = (upstream.contentType || '').split(';')[0].trim().toLowerCase();
      if (!mime.includes('html') && !mime.includes('xml') && mime !== 'text/plain') {
        res.status(415).json({
          ok: false,
          code: 'UNSUPPORTED_CONTENT',
          error: 'Reader mode only supports HTML articles and documents.',
        });
        return;
      }

      const html = upstream.body.toString('utf8');
      const article = extractReadableArticle(html, upstream.finalUrl || targetUrl);

      if (article.blocks.length === 0) {
        res.status(422).json({
          ok: false,
          code: 'NO_READABLE_CONTENT',
          error: 'Could not extract readable content from this page. Try opening it in SyrEngine or Headless mode.',
        });
        return;
      }

      res.status(200).json({ ok: true, article });
    } catch (err) {
      const classified = classifyReaderError(err);
      logger.info('reader.extract.failed', { code: classified.code, status: classified.status });
      res.status(classified.status).json({
        ok: false,
        code: classified.code,
        error: classified.message,
      });
    }
  });

  router.get('/api/reader/image', async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');

    if (!isStrictSameOrigin(req)) {
      res.status(403).json({ ok: false, code: 'ORIGIN_DENIED', error: 'Origin mismatch' });
      return;
    }

    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).end();
      return;
    }

    try {
      const targetUrl = validateTargetUrl(rawUrl, config.allowedPorts).href;
      const cacheKey = `reader-img:${targetUrl}`;
      const cached = staticAssetCache.get(cacheKey);
      if (cached) {
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.setHeader('Content-Type', cached.contentType);
        res.status(cached.statusCode).send(cached.body);
        return;
      }

      const upstream = await fetchWithSsrfGuard(targetUrl, {
        headers: {
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.5',
          'User-Agent':
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        },
        maxBytes: config.maxAssetBytes,
        timeoutMs: config.proxyTimeoutMs,
        allowedPorts: config.allowedPorts,
        maxRedirects: config.maxRedirects,
      });

      const contentType = upstream.contentType || 'application/octet-stream';
      const mime = contentType.split(';')[0].trim().toLowerCase();
      if (!mime.startsWith('image/')) {
        res.status(415).end();
        return;
      }

      if (mime === 'image/svg+xml' && POTENTIALLY_UNSAFE_SVG_RE.test(upstream.body.toString('utf8'))) {
        res.status(415).end();
        return;
      }

      const cacheInfo = isCacheablePublicAsset({
        statusCode: upstream.statusCode,
        contentType,
        headers: upstream.headers,
        hadRequestCookies: false,
        hadAuthorization: false,
      });
      if (cacheInfo.cacheable) {
        staticAssetCache.set(
          cacheKey,
          {
            statusCode: upstream.statusCode,
            contentType,
            body: upstream.body,
            finalUrl: upstream.finalUrl,
          },
          cacheInfo.ttlMs
        );
      }

      res.setHeader('Cache-Control', 'private, max-age=300');
      res.setHeader('Content-Type', contentType);
      res.status(upstream.statusCode).send(upstream.body);
    } catch (err) {
      const classified = classifyReaderError(err);
      res.status(classified.status).end();
    }
  });

  return router;
}
