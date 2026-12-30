import { promisify } from 'node:util';
import zlib from 'node:zlib';
import type express from 'express';

const gzipAsync = promisify(zlib.gzip);
const brotliCompressAsync = promisify(zlib.brotliCompress);

export type SupportedCompressionEncoding = 'br' | 'gzip';

export interface CompressionCacheHooks {
  precompressed?: Partial<Record<SupportedCompressionEncoding, Buffer>>;
  uncompressible?: Partial<Record<SupportedCompressionEncoding, boolean>>;
  onCompressed?: (encoding: SupportedCompressionEncoding, data: Buffer) => void;
  onUncompressible?: (encoding: SupportedCompressionEncoding) => void;
}

const MIN_COMPRESS_BYTES = 1024;
const COMPRESSIBLE_MIME_PATTERN =
  /^(text\/|application\/(?:javascript|x-javascript|ecmascript|json|xhtml\+xml|xml|wasm|manifest\+json)|image\/svg\+xml)/i;
const BINARY_TEXTLIKE_MIME_PATTERN = /^application\/wasm$/i;

export function isCompressibleContentType(contentType: string): boolean {
  const mime = contentType.split(';')[0].trim().toLowerCase();
  return COMPRESSIBLE_MIME_PATTERN.test(mime);
}

function parseEncodingQuality(
  acceptEncoding: string,
  target: SupportedCompressionEncoding
): number {
  let matched = false;
  let bestQ = 0;
  let wildcardQ: number | null = null;

  for (const rawPart of acceptEncoding.split(',')) {
    const part = rawPart.trim().toLowerCase();
    if (!part) continue;
    const segments = part.split(';').map((s) => s.trim());
    const name = segments[0];
    let q = 1;
    for (let i = 1; i < segments.length; i += 1) {
      if (segments[i].startsWith('q=')) {
        const parsed = Number.parseFloat(segments[i].slice(2));
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) {
          q = parsed;
        } else {
          q = 0;
        }
      }
    }
    if (name === target) {
      matched = true;
      if (q > bestQ) bestQ = q;
      if (q === 0) return 0;
    } else if (name === '*') {
      wildcardQ = q;
    }
  }

  if (matched) return bestQ;
  return wildcardQ ?? 0;
}

export function negotiateCompressionEncoding(
  acceptEncodingHeader: string | string[] | undefined,
  contentType: string
): SupportedCompressionEncoding | null {
  if (!acceptEncodingHeader || !isCompressibleContentType(contentType)) {
    return null;
  }
  const raw = Array.isArray(acceptEncodingHeader)
    ? acceptEncodingHeader.join(', ')
    : acceptEncodingHeader;
  if (!raw.trim()) return null;

  const brQ = parseEncodingQuality(raw, 'br');
  const gzipQ = parseEncodingQuality(raw, 'gzip');

  if (brQ <= 0 && gzipQ <= 0) return null;
  if (brQ >= gzipQ && brQ > 0) return 'br';
  return 'gzip';
}

export function appendVaryAcceptEncoding(res: express.Response): void {
  const existingVary = res.getHeader('Vary');
  if (typeof existingVary === 'string' && existingVary.length > 0) {
    const parts = existingVary.split(',').map((p) => p.trim().toLowerCase());
    if (!parts.includes('accept-encoding')) {
      res.setHeader('Vary', `${existingVary}, Accept-Encoding`);
    }
  } else if (Array.isArray(existingVary)) {
    const lower = existingVary.map((v) => v.trim().toLowerCase());
    if (!lower.includes('accept-encoding')) {
      res.setHeader('Vary', [...existingVary, 'Accept-Encoding']);
    }
  } else {
    res.setHeader('Vary', 'Accept-Encoding');
  }
}

export async function compressBuffer(
  buf: Buffer,
  encoding: SupportedCompressionEncoding,
  contentType: string
): Promise<Buffer> {
  if (encoding === 'br') {
    const mime = contentType.split(';')[0].trim().toLowerCase();
    const isGeneric = BINARY_TEXTLIKE_MIME_PATTERN.test(mime);
    return brotliCompressAsync(buf, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
        [zlib.constants.BROTLI_PARAM_MODE]: isGeneric
          ? zlib.constants.BROTLI_MODE_GENERIC
          : zlib.constants.BROTLI_MODE_TEXT,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length,
      },
    });
  }
  return gzipAsync(buf, { level: 4 });
}

export async function sendMaybeCompressed(
  req: express.Request,
  res: express.Response,
  statusCode: number,
  contentType: string,
  payload: string | Buffer,
  hooks?: CompressionCacheHooks
): Promise<void> {
  res.status(statusCode);
  res.setHeader('Content-Type', contentType);

  if (statusCode === 204 || statusCode === 205 || statusCode === 304) {
    res.end();
    return;
  }

  const buf = typeof payload === 'string' ? Buffer.from(payload, 'utf8') : payload;
  if (buf.length < MIN_COMPRESS_BYTES) {
    res.send(buf);
    return;
  }

  const encoding = negotiateCompressionEncoding(req.headers['accept-encoding'], contentType);
  if (!encoding) {
    res.send(buf);
    return;
  }

  if (hooks?.uncompressible?.[encoding]) {
    appendVaryAcceptEncoding(res);
    res.send(buf);
    return;
  }

  const cachedCompressed = hooks?.precompressed?.[encoding];
  if (cachedCompressed) {
    if (res.headersSent) return;
    appendVaryAcceptEncoding(res);
    res.setHeader('Content-Encoding', encoding);
    res.send(cachedCompressed);
    return;
  }

  try {
    const compressed = await compressBuffer(buf, encoding, contentType);
    if (res.headersSent) return;
    if (compressed.length >= buf.length) {
      hooks?.onUncompressible?.(encoding);
      appendVaryAcceptEncoding(res);
      res.send(buf);
      return;
    }
    hooks?.onCompressed?.(encoding, compressed);
    appendVaryAcceptEncoding(res);
    res.setHeader('Content-Encoding', encoding);
    res.send(compressed);
  } catch {
    if (!res.headersSent) {
      res.send(buf);
    }
  }
}
