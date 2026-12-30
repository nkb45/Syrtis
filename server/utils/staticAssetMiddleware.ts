import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import {
  appendVaryAcceptEncoding,
  compressBuffer,
  negotiateCompressionEncoding,
  type SupportedCompressionEncoding,
} from './httpCompression.ts';

const MAX_STATIC_COMPRESS_FILE_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_STATIC_COMPRESS_CACHE_BYTES = 16 * 1024 * 1024; // 16 MB
const MIN_STATIC_COMPRESS_BYTES = 1024;

const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
};

const NO_CACHE_BASENAMES = new Set([
  'index.html',
  'pwa-sw.js',
  'sw.js',
  'manifest.webmanifest',
]);

interface CachedCompressedStatic {
  mtimeMs: number;
  size: number;
  etag: string;
  contentType: string;
  encoding: SupportedCompressionEncoding;
  data: Buffer;
}

export function resolveStaticCacheControl(relPath: string): string {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const base = path.posix.basename(normalized).toLowerCase();
  if (NO_CACHE_BASENAMES.has(base)) {
    return 'no-cache';
  }
  if (normalized.startsWith('assets/') && /-[a-zA-Z0-9_-]{8,}\./.test(base)) {
    return 'public, max-age=31536000, immutable';
  }
  return 'public, max-age=86400';
}

export function createCompressedStaticMiddleware(distDir: string): express.RequestHandler {
  const resolvedRoot = path.resolve(distDir);
  const cache = new Map<string, CachedCompressedStatic>();
  let cacheBytes = 0;

  const evictIfNeeded = (needed: number) => {
    while (cacheBytes + needed > MAX_STATIC_COMPRESS_CACHE_BYTES && cache.size > 0) {
      const oldestKey = cache.keys().next().value;
      if (!oldestKey) break;
      const oldest = cache.get(oldestKey);
      cache.delete(oldestKey);
      if (oldest) cacheBytes -= oldest.data.length;
    }
  };

  return async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }

    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(req.path);
    } catch {
      next();
      return;
    }

    if (decodedPath.includes('\0')) {
      next();
      return;
    }

    const relPath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
    const ext = path.extname(relPath).toLowerCase();
    const contentType = MIME_BY_EXT[ext];
    if (!contentType) {
      next();
      return;
    }

    const encoding = negotiateCompressionEncoding(req.headers['accept-encoding'], contentType);
    if (!encoding) {
      next();
      return;
    }

    const candidate = path.resolve(resolvedRoot, relPath);
    if (candidate !== resolvedRoot && !candidate.startsWith(resolvedRoot + path.sep)) {
      next();
      return;
    }

    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(candidate);
    } catch {
      next();
      return;
    }

    if (
      !stat.isFile() ||
      stat.size < MIN_STATIC_COMPRESS_BYTES ||
      stat.size > MAX_STATIC_COMPRESS_FILE_BYTES
    ) {
      next();
      return;
    }

    const etag = `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}-${encoding}"`;
    const cacheKey = `${encoding}:${candidate}`;
    let cached = cache.get(cacheKey);
    if (cached && (cached.mtimeMs !== stat.mtimeMs || cached.size !== stat.size)) {
      cacheBytes -= cached.data.length;
      cache.delete(cacheKey);
      cached = undefined;
    }

    if (!cached) {
      let raw: Buffer;
      try {
        raw = await fs.promises.readFile(candidate);
      } catch {
        next();
        return;
      }

      let compressed: Buffer;
      try {
        compressed = await compressBuffer(raw, encoding, contentType);
      } catch {
        next();
        return;
      }

      if (compressed.length >= raw.length) {
        next();
        return;
      }

      if (compressed.length <= MAX_STATIC_COMPRESS_CACHE_BYTES) {
        evictIfNeeded(compressed.length);
        cached = {
          mtimeMs: stat.mtimeMs,
          size: stat.size,
          etag,
          contentType,
          encoding,
          data: compressed,
        };
        cache.set(cacheKey, cached);
        cacheBytes += compressed.length;
      } else {
        appendVaryAcceptEncoding(res);
        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Encoding', encoding);
        res.setHeader('Cache-Control', resolveStaticCacheControl(relPath));
        res.setHeader('ETag', etag);
        res.setHeader('Content-Length', String(compressed.length));
        if (req.method === 'HEAD') {
          res.status(200).end();
        } else {
          res.status(200).send(compressed);
        }
        return;
      }
    } else {
      // LRU touch
      cache.delete(cacheKey);
      cache.set(cacheKey, cached);
    }

    appendVaryAcceptEncoding(res);
    res.setHeader('Cache-Control', resolveStaticCacheControl(relPath));
    res.setHeader('ETag', cached.etag);
    if (req.headers['if-none-match'] === cached.etag) {
      res.status(304).end();
      return;
    }
    res.setHeader('Content-Type', cached.contentType);
    res.setHeader('Content-Encoding', cached.encoding);
    res.setHeader('Content-Length', String(cached.data.length));
    if (req.method === 'HEAD') {
      res.status(200).end();
      return;
    }
    res.status(200).send(cached.data);
  };
}
