import { Router } from 'express';
import type { HistoryRepository } from '../db/historyRepo.ts';
import {
  handleAssetProxy,
  handlePageProxy,
  ProxyAuthError,
} from '../proxy/proxyService.ts';
import { SsrfBlockedError } from '../security/ipGuard.ts';
import { FetchTimeoutError, ResponseTooLargeError } from '../security/ssrfFetcher.ts';
import { InvalidTargetUrlError } from '../security/urlValidator.ts';
import { sendMaybeCompressed } from '../utils/httpCompression.ts';
import { staticAssetCache } from '../proxy/staticCache.ts';
import { logger } from '../utils/logger.ts';
import {
  getPublicErrorMessage,
  renderSyrtisErrorHtml,
} from '../utils/proxyErrorPage.ts';

function applyProxyIsolationHeaders(
  res: import('express').Response,
  isHtmlPage: boolean
): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Permissions-Policy',
    'geolocation=(), camera=(), microphone=(), payment=(), usb=()'
  );

  if (isHtmlPage) {
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'none'",
        "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
        "media-src 'self' blob:",
        "connect-src 'none'",
        "frame-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
      ].join('; ')
    );
  } else {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline';"
    );
  }
}

function classifyProxyError(err: unknown): { status: number; code: string; message: string } {
  if (err instanceof ProxyAuthError) {
    return { status: 401, code: 'SESSION_INVALID', message: getPublicErrorMessage('SESSION_INVALID') };
  }
  if (err instanceof SsrfBlockedError) {
    return { status: 403, code: 'SSRF_BLOCKED', message: getPublicErrorMessage('SSRF_BLOCKED') };
  }
  if (err instanceof InvalidTargetUrlError) {
    return { status: 400, code: 'INVALID_URL', message: getPublicErrorMessage('INVALID_URL') };
  }
  if (err instanceof ResponseTooLargeError) {
    return { status: 413, code: 'PAYLOAD_TOO_LARGE', message: getPublicErrorMessage('PAYLOAD_TOO_LARGE') };
  }
  if (err instanceof FetchTimeoutError) {
    return { status: 504, code: 'UPSTREAM_TIMEOUT', message: getPublicErrorMessage('UPSTREAM_TIMEOUT') };
  }
  return {
    status: 502,
    code: 'UPSTREAM_ERROR',
    message: getPublicErrorMessage('UPSTREAM_ERROR'),
  };
}

export function createProxyRouter(historyRepo: HistoryRepository): Router {
  const router = Router();

  router.get('/proxy', async (req, res) => {
    const sid = typeof req.query.sid === 'string' ? req.query.sid.trim() : '';
    const token = typeof req.query.u === 'string' ? req.query.u.trim() : '';
    const tabId = typeof req.query.tab === 'string' ? req.query.tab.trim().slice(0, 80) : '';

    if (!sid || !token) {
      applyProxyIsolationHeaders(res, true);
      res
        .status(400)
        .type('text/html; charset=utf-8')
        .send(
          renderSyrtisErrorHtml({
            status: 400,
            code: 'INVALID_REQUEST',
            eventType: 'HORIZON_PROXY_ERROR',
            tabId,
          })
        );
      return;
    }

    const extraQuery: Record<string, string | string[] | undefined> = {};
    for (const [key, val] of Object.entries(req.query)) {
      if (typeof val === 'string' || Array.isArray(val)) {
        extraQuery[key] = val as string | string[];
      }
    }

    try {
      const result = await handlePageProxy({
        sessionId: sid,
        encryptedToken: token,
        tabId,
        extraQuery,
        historyRepo,
      });

      if (result.kind === 'html') {
        applyProxyIsolationHeaders(res, true);
        await sendMaybeCompressed(req, res, result.statusCode, 'text/html; charset=utf-8', result.html);
        return;
      }

      if (result.kind === 'css') {
        applyProxyIsolationHeaders(res, false);
        await sendMaybeCompressed(req, res, result.statusCode, 'text/css; charset=utf-8', result.css);
        return;
      }

      applyProxyIsolationHeaders(res, false);
      await sendMaybeCompressed(req, res, result.statusCode, result.contentType, result.body);
    } catch (err) {
      const classified = classifyProxyError(err);
      logger.warn('proxy.page.blocked_or_failed', {
        code: classified.code,
        status: classified.status,
      });

      applyProxyIsolationHeaders(res, true);
      res
        .status(classified.status)
        .type('text/html; charset=utf-8')
        .send(
          renderSyrtisErrorHtml({
            status: classified.status,
            code: classified.code,
            eventType: 'HORIZON_PROXY_ERROR',
            tabId,
          })
        );
    }
  });

  router.get('/proxy/asset', async (req, res) => {
    const sid = typeof req.query.sid === 'string' ? req.query.sid.trim() : '';
    const token = typeof req.query.u === 'string' ? req.query.u.trim() : '';

    if (!sid || !token) {
      applyProxyIsolationHeaders(res, false);
      res.status(400).type('text/plain').send('Missing asset routing parameters');
      return;
    }

    try {
      const ifNoneMatch =
        typeof req.headers['if-none-match'] === 'string' ? req.headers['if-none-match'] : undefined;
      const result = await handleAssetProxy(sid, token, ifNoneMatch);
      applyProxyIsolationHeaders(res, false);
      if (result.cacheControl) {
        res.setHeader('Cache-Control', result.cacheControl);
      }
      if (result.etag) res.setHeader('ETag', result.etag);
      if (result.lastModified) res.setHeader('Last-Modified', result.lastModified);
      // Allow opaque-origin ('null') sandboxed proxy iframes to load proxied fonts/assets
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      const compressionHooks = result.cacheKey
        ? staticAssetCache.getCompressionHooks(result.cacheKey)
        : undefined;
      await sendMaybeCompressed(
        req,
        res,
        result.statusCode,
        result.contentType,
        result.body,
        compressionHooks
      );
    } catch (err) {
      const classified = classifyProxyError(err);
      logger.warn('proxy.asset.failed', { code: classified.code, status: classified.status });
      applyProxyIsolationHeaders(res, false);
      res.status(classified.status).type('text/plain').send(classified.message);
    }
  });

  return router;
}
