import crypto from 'node:crypto';

export const BINARY_FRAME_MAGIC_0 = 0x53; // 'S'
export const BINARY_FRAME_MAGIC_1 = 0x59; // 'Y'
export const BINARY_FRAME_VERSION = 0x01;
export const BINARY_FRAME_HEADER_BYTES = 16;

export type BinaryFrameFormat = 'jpeg' | 'png' | 'webp';
export type StreamQualityPreset = 'auto' | 'fast' | 'balanced' | 'crisp';

export interface StreamPresetConfig {
  quality: number;
  maxFps: number;
}

export const STREAM_PRESETS: Record<StreamQualityPreset, StreamPresetConfig> = {
  auto: { quality: 68, maxFps: 30 },
  fast: { quality: 46, maxFps: 30 },
  balanced: { quality: 68, maxFps: 24 },
  crisp: { quality: 84, maxFps: 20 },
};

export const VALID_STREAM_PRESETS = new Set<StreamQualityPreset>([
  'auto',
  'fast',
  'balanced',
  'crisp',
]);

const FORMAT_TO_CODE: Record<BinaryFrameFormat, number> = {
  jpeg: 0x01,
  png: 0x02,
  webp: 0x03,
};

const CODE_TO_FORMAT: Record<number, BinaryFrameFormat> = {
  0x01: 'jpeg',
  0x02: 'png',
  0x03: 'webp',
};

export interface BinaryFrameInput {
  format?: BinaryFrameFormat;
  width: number;
  height: number;
  seq: number;
  ts: number;
  payload: Buffer;
}

export interface DecodedBinaryFrame {
  version: number;
  format: BinaryFrameFormat;
  width: number;
  height: number;
  seq: number;
  tsLow32: number;
  payload: Buffer;
}

/**
 * Encodes a raw compressed screencast frame with a fixed 16-byte binary header:
 *   [0..1]   magic 'SY' (0x53, 0x59)
 *   [2]      version (0x01)
 *   [3]      format code (1=jpeg, 2=png, 3=webp)
 *   [4..5]   width (uint16BE)
 *   [6..7]   height (uint16BE)
 *   [8..11]  sequence number (uint32BE)
 *   [12..15] timestamp low 32 bits in ms (uint32BE)
 *   [16..]   raw compressed image payload bytes
 */
export function encodeBinaryFrame(input: BinaryFrameInput): Buffer {
  const format = input.format ?? 'jpeg';
  const formatCode = FORMAT_TO_CODE[format] ?? FORMAT_TO_CODE.jpeg;
  const width = Math.min(0xffff, Math.max(0, Math.round(input.width || 0)));
  const height = Math.min(0xffff, Math.max(0, Math.round(input.height || 0)));
  const seq = input.seq >>> 0;
  const tsLow32 = Math.floor(input.ts) >>> 0;

  const out = Buffer.allocUnsafe(BINARY_FRAME_HEADER_BYTES + input.payload.byteLength);
  out[0] = BINARY_FRAME_MAGIC_0;
  out[1] = BINARY_FRAME_MAGIC_1;
  out[2] = BINARY_FRAME_VERSION;
  out[3] = formatCode;
  out.writeUInt16BE(width, 4);
  out.writeUInt16BE(height, 6);
  out.writeUInt32BE(seq, 8);
  out.writeUInt32BE(tsLow32, 12);
  input.payload.copy(out, BINARY_FRAME_HEADER_BYTES);
  return out;
}

export function decodeBinaryFrame(buf: Buffer): DecodedBinaryFrame | null {
  if (buf.byteLength <= BINARY_FRAME_HEADER_BYTES) return null;
  if (buf[0] !== BINARY_FRAME_MAGIC_0 || buf[1] !== BINARY_FRAME_MAGIC_1) return null;
  const version = buf[2];
  if (version !== BINARY_FRAME_VERSION) return null;
  const format = CODE_TO_FORMAT[buf[3]];
  if (!format) return null;

  return {
    version,
    format,
    width: buf.readUInt16BE(4),
    height: buf.readUInt16BE(6),
    seq: buf.readUInt32BE(8),
    tsLow32: buf.readUInt32BE(12),
    payload: buf.subarray(BINARY_FRAME_HEADER_BYTES),
  };
}

/**
 * Computes a fast content hash for exact duplicate-frame suppression.
 * Prefixed with byte length so quick size mismatches remain distinct in logs.
 */
export function computeFrameHash(payload: Buffer): string {
  const hash = crypto.createHash('sha1').update(payload).digest('base64url');
  return `${payload.byteLength}:${hash}`;
}

export function resolveStreamConfig(
  input: { preset?: StreamQualityPreset; quality?: number; maxFps?: number },
  fallbackQuality: number
): { preset: StreamQualityPreset; quality: number; maxFps: number } {
  const preset: StreamQualityPreset =
    input.preset && VALID_STREAM_PRESETS.has(input.preset) ? input.preset : 'auto';
  const presetCfg = STREAM_PRESETS[preset];
  const rawQuality =
    typeof input.quality === 'number' && Number.isFinite(input.quality)
      ? input.quality
      : input.preset
        ? presetCfg.quality
        : fallbackQuality;
  const rawMaxFps =
    typeof input.maxFps === 'number' && Number.isFinite(input.maxFps)
      ? input.maxFps
      : presetCfg.maxFps;

  return {
    preset,
    quality: Math.min(90, Math.max(30, Math.round(rawQuality))),
    maxFps: Math.min(60, Math.max(5, Math.round(rawMaxFps))),
  };
}
