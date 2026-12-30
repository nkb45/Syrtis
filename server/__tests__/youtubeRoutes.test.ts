import assert from 'node:assert/strict';
import http from 'node:http';
import { Readable } from 'node:stream';
import { describe, it } from 'node:test';
import express from 'express';
import { loadConfig } from '../config.ts';
import {
  clearYouTubeCaches,
  createYouTubeRouter,
  extractInvidiousCandidates,
  extractProgressiveCandidates,
  sanitizeInvidiousMetadata,
  sanitizeYtdlpMetadata,
  validateGooglevideoStreamUrl,
  validateStreamUrl,
} from '../routes/youtubeRoutes.ts';

async function withServer(
  router: express.Router,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = express();
  app.use('/api/youtube', router);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('youtubeRoutes API and metadata sanitization', () => {
  it('strips stream URLs and format lists from yt-dlp metadata', () => {
    const cleaned = sanitizeYtdlpMetadata(
      {
        id: 'dQw4w9WgXcQ',
        title: 'Sample Video',
        channel: 'Sample Channel',
        duration: 212,
        upload_date: '20240115',
        view_count: 12345,
        description: 'Metadata only description',
        thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        url: 'https://rr1---sn.googlevideo.com/secret-stream-url',
        formats: [{ url: 'https://rr1---sn.googlevideo.com/videoplayback' }],
        http_headers: { Cookie: 'secret=1' },
      },
      'dQw4w9WgXcQ'
    ) as unknown as Record<string, unknown>;

    assert.equal(cleaned.title, 'Sample Video');
    assert.equal(cleaned.channelTitle, 'Sample Channel');
    assert.equal(cleaned.durationSeconds, 212);
    assert.equal(cleaned.publishedAt, '2024-01-15');
    assert.equal(cleaned.viewCount, 12345);
    assert.equal(cleaned.metadataSource, 'ytdlp');
    assert.equal('url' in cleaned, false);
    assert.equal('formats' in cleaned, false);
    assert.equal('http_headers' in cleaned, false);
  });

  it('uses local fallback without calling official YouTube APIs or oEmbed, and rejects cross-origin & invalid IDs', async () => {
    clearYouTubeCaches();
    const appConfig = { ...loadConfig(), ytdlpBinaryPath: '/nonexistent/yt-dlp' };
    const router = createYouTubeRouter({
      appConfig,
      disableYoutubeJs: true,
      disableInvidious: true,
    });

    await withServer(router, async (baseUrl) => {
      const statusRes = await fetch(`${baseUrl}/api/youtube/status`);
      assert.equal(statusRes.status, 200);
      const statusJson = (await statusRes.json()) as {
        ok: boolean;
        searchConfigured: boolean;
        ytdlpAvailable: boolean;
      };
      assert.equal(statusJson.ok, true);
      assert.equal(statusJson.searchConfigured, false);
      assert.equal(statusJson.ytdlpAvailable, false);

      const searchRes = await fetch(`${baseUrl}/api/youtube/search?q=music`);
      assert.equal(searchRes.status, 200);
      const searchJson = (await searchRes.json()) as { ok: boolean; configured: boolean; items: unknown[] };
      assert.equal(searchJson.ok, true);
      assert.equal(searchJson.configured, false);
      assert.deepEqual(searchJson.items, []);

      const badIdRes = await fetch(`${baseUrl}/api/youtube/video?id=../../etc/passwd`);
      assert.equal(badIdRes.status, 400);

      const okVideoRes = await fetch(`${baseUrl}/api/youtube/video?id=dQw4w9WgXcQ`);
      assert.equal(okVideoRes.status, 200);
      const videoJson = (await okVideoRes.json()) as {
        ok: boolean;
        video: { title: string; channelTitle: string; metadataSource: string };
      };
      assert.equal(videoJson.ok, true);
      assert.equal(videoJson.video.title, 'YouTube Video (dQw4w9WgXcQ)');
      assert.equal(videoJson.video.channelTitle, 'YouTube');
      assert.equal(videoJson.video.metadataSource, 'fallback');

      const crossOriginRes = await fetch(`${baseUrl}/api/youtube/status`, {
        headers: { Origin: 'https://evil.example' },
      });
      assert.equal(crossOriginRes.status, 403);
    });
  });

  it('validates googlevideo stream URLs and blocks spoofed, non-HTTPS, credentialed, or private targets', async () => {
    const publicLookup = async () => [{ address: '142.250.196.78', family: 4 }];
    const ok = await validateGooglevideoStreamUrl(
      'https://rr1---sn-oguesn6y.googlevideo.com/videoplayback?id=abc',
      publicLookup
    );
    assert.equal(ok.host, 'rr1---sn-oguesn6y.googlevideo.com');
    assert.equal(ok.pinnedAddress, '142.250.196.78');

    const badUrls = [
      'http://rr1---sn.googlevideo.com/videoplayback',
      'https://googlevideo.com.evil.example/videoplayback',
      'https://evil-googlevideo.com/videoplayback',
      'https://googlevideo.com/videoplayback',
      'https://user:pass@rr1---sn.googlevideo.com/videoplayback',
      'https://rr1---sn.googlevideo.com:8443/videoplayback',
    ];
    for (const bad of badUrls) {
      await assert.rejects(() => validateGooglevideoStreamUrl(bad, publicLookup));
    }

    await assert.rejects(() =>
      validateGooglevideoStreamUrl('https://rr1---sn.googlevideo.com/videoplayback', async () => [
        { address: '127.0.0.1', family: 4 },
      ])
    );
    await assert.rejects(() =>
      validateGooglevideoStreamUrl('https://rr1---sn.googlevideo.com/videoplayback', async () => [
        { address: '169.254.169.254', family: 4 },
      ])
    );
  });

  it('extracts only non-DRM progressive HTTPS googlevideo candidates', () => {
    const candidates = extractProgressiveCandidates({
      formats: [
        {
          url: 'https://rr1---sn.googlevideo.com/drm.mp4',
          ext: 'mp4',
          vcodec: 'avc1',
          acodec: 'mp4a',
          height: 720,
          has_drm: true,
        },
        {
          url: 'https://rr1---sn.googlevideo.com/video-only.mp4',
          ext: 'mp4',
          vcodec: 'avc1',
          acodec: 'none',
          height: 1080,
        },
        {
          url: 'https://evil.example/spoof.mp4',
          ext: 'mp4',
          vcodec: 'avc1',
          acodec: 'mp4a',
          height: 720,
        },
        {
          url: 'https://rr1---sn.googlevideo.com/360.mp4',
          ext: 'mp4',
          vcodec: 'avc1',
          acodec: 'mp4a',
          height: 360,
          protocol: 'https',
          tbr: 500,
        },
        {
          url: 'https://rr1---sn.googlevideo.com/720.mp4',
          ext: 'mp4',
          vcodec: 'avc1',
          acodec: 'mp4a',
          height: 720,
          protocol: 'https',
          tbr: 1500,
        },
      ],
    });

    assert.equal(candidates.length, 2);
    assert.equal(candidates[0].quality, 'best');
    assert.equal(candidates[0].height, 720);
    assert.equal(candidates[1].quality, '360p');
    assert.equal(candidates[1].height, 360);
  });

  it('validates Invidious proxied stream URLs strictly against the matching instance origin and path', async () => {
    const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];
    const ok = await validateStreamUrl(
      'https://inv.example/videoplayback?id=abc&itag=18',
      'https://inv.example',
      publicLookup
    );
    assert.equal(ok.host, 'inv.example');
    assert.equal(ok.pinnedAddress, '93.184.216.34');

    await assert.rejects(() =>
      validateStreamUrl('https://inv.example/api/v1/stats', 'https://inv.example', publicLookup)
    );
    await assert.rejects(() =>
      validateStreamUrl('https://other.example/videoplayback?id=abc', 'https://inv.example', publicLookup)
    );
    await assert.rejects(() =>
      validateStreamUrl('https://inv.example/videoplayback?id=abc', 'https://inv.example', async () => [
        { address: '127.0.0.1', family: 4 },
      ])
    );
  });

  it('extracts Invidious formatStreams keeping 360p first and supporting relative proxy URLs', () => {
    const candidates = extractInvidiousCandidates(
      {
        formatStreams: [
          {
            url: '/videoplayback?itag=22',
            itag: '22',
            qualityLabel: '720p',
            container: 'mp4',
            type: 'video/mp4; codecs="avc1.64001F, mp4a.40.2"',
            bitrate: '1500000',
          },
          {
            url: '/videoplayback?itag=18',
            itag: '18',
            qualityLabel: '360p',
            container: 'mp4',
            type: 'video/mp4; codecs="avc1.42001E, mp4a.40.2"',
            bitrate: '500000',
          },
          {
            url: 'https://evil.example/videoplayback?itag=18',
            itag: '18',
            qualityLabel: '360p',
            container: 'mp4',
          },
          {
            url: '/api/v1/secret',
            itag: '18',
            qualityLabel: '360p',
            container: 'mp4',
          },
          {
            url: 'https://rr1---sn.googlevideo.com/videoplayback?itag=18',
            itag: '18',
            qualityLabel: '360p',
            container: 'mp4',
            drm: true,
          },
        ],
      },
      'https://inv.example'
    );

    assert.equal(candidates.length, 2);
    assert.equal(candidates[0].quality, '360p');
    assert.equal(candidates[0].url, 'https://inv.example/videoplayback?itag=18');
    assert.equal(candidates[1].quality, '720p');
    assert.equal(candidates[1].url, 'https://inv.example/videoplayback?itag=22');

    const only360 = extractInvidiousCandidates(
      {
        formatStreams: [
          {
            url: 'https://rr1---sn.googlevideo.com/videoplayback?itag=18',
            itag: '18',
            quality: 'medium',
            container: 'mp4',
          },
        ],
      },
      'https://inv.example'
    );
    assert.equal(only360.length, 1);
    assert.equal(only360[0].quality, '360p');
    assert.equal(only360[0].height, 360);
  });

  it('returns 503 INVIDIOUS_UNAVAILABLE when Invidious is disabled', async () => {
    clearYouTubeCaches();
    const router = createYouTubeRouter({
      appConfig: loadConfig(),
      disableInvidious: true,
    });

    await withServer(router, async (baseUrl) => {
      const mediaRes = await fetch(`${baseUrl}/api/youtube/media?id=dQw4w9WgXcQ`);
      assert.equal(mediaRes.status, 503);
      const mediaJson = (await mediaRes.json()) as { ok: boolean; code: string };
      assert.equal(mediaJson.ok, false);
      assert.equal(mediaJson.code, 'INVIDIOUS_UNAVAILABLE');

      const streamRes = await fetch(`${baseUrl}/api/youtube/stream?id=dQw4w9WgXcQ`);
      assert.equal(streamRes.status, 503);
      const streamJson = (await streamRes.json()) as { ok: boolean; code: string };
      assert.equal(streamJson.ok, false);
      assert.equal(streamJson.code, 'INVIDIOUS_UNAVAILABLE');
    });
  });

  it('serves sanitized Invidious /media defaulting to 360p and streams Range bytes without leaking URLs', async () => {
    clearYouTubeCaches();
    const secret360Url = 'https://inv.example/videoplayback?itag=18&sig=TOPSECRET360';
    const secret720Url = 'https://inv.example/videoplayback?itag=22&sig=TOPSECRET720';
    let capturedRange: string | undefined;
    let capturedTargetUrl: string | undefined;
    let capturedAllowedOrigin: string | undefined;
    const sampleBytes = Buffer.from('0123456789ABCDEF');

    const rawInvidious = {
      title: 'Mock Invidious Video',
      author: 'Mock Channel',
      lengthSeconds: 120,
      viewCount: 999,
      description: 'Safe desc',
      formatStreams: [
        {
          url: secret720Url,
          itag: '22',
          qualityLabel: '720p',
          container: 'mp4',
        },
        {
          url: secret360Url,
          itag: '18',
          qualityLabel: '360p',
          container: 'mp4',
        },
      ],
    };

    const router = createYouTubeRouter({
      appConfig: loadConfig(),
      invidiousFetcher: async (videoId) => {
        const candidates = extractInvidiousCandidates(rawInvidious, 'https://inv.example');
        const metadata = sanitizeInvidiousMetadata(rawInvidious, videoId);
        return {
          videoId,
          title: metadata.title,
          channelTitle: metadata.channelTitle,
          durationSeconds: metadata.durationSeconds,
          instanceOrigin: 'https://inv.example',
          defaultQuality: '360p',
          candidates,
          metadata,
        };
      },
      streamFetcher: async (targetUrl, opts) => {
        capturedTargetUrl = targetUrl;
        capturedRange = opts.rangeHeader;
        capturedAllowedOrigin = opts.allowedInstanceOrigin;
        const slice = sampleBytes.subarray(0, 8);
        return {
          statusCode: 206,
          contentType: 'video/mp4',
          contentLength: String(slice.length),
          contentRange: `bytes 0-7/${sampleBytes.length}`,
          acceptRanges: 'bytes',
          stream: Readable.from([slice]),
          abort: () => {},
        };
      },
    });

    await withServer(router, async (baseUrl) => {
      const mediaRes = await fetch(`${baseUrl}/api/youtube/media?id=dQw4w9WgXcQ`);
      assert.equal(mediaRes.status, 200);
      const mediaText = await mediaRes.text();
      assert.equal(mediaText.includes('inv.example'), false, 'Instance origin must never leak');
      assert.equal(mediaText.includes('TOPSECRET'), false, 'Upstream signature must never leak');
      const mediaJson = JSON.parse(mediaText) as {
        ok: boolean;
        source: string;
        defaultQuality: string;
        qualities: Array<{ quality: string; label: string; ext: string }>;
      };
      assert.equal(mediaJson.ok, true);
      assert.equal(mediaJson.source, 'invidious');
      assert.equal(mediaJson.defaultQuality, '360p');
      assert.equal(mediaJson.qualities.length, 2);
      assert.equal(mediaJson.qualities[0].quality, '360p');
      assert.equal(mediaJson.qualities[1].quality, '720p');

      const badIdRes = await fetch(`${baseUrl}/api/youtube/stream?id=bad`);
      assert.equal(badIdRes.status, 400);

      const badRangeRes = await fetch(`${baseUrl}/api/youtube/stream?id=dQw4w9WgXcQ`, {
        headers: { Range: 'items=0-5' },
      });
      assert.equal(badRangeRes.status, 400);

      const crossOriginRes = await fetch(`${baseUrl}/api/youtube/stream?id=dQw4w9WgXcQ`, {
        headers: { Origin: 'https://evil.example' },
      });
      assert.equal(crossOriginRes.status, 403);

      // Default quality when omitted must be 360p
      const streamRes = await fetch(`${baseUrl}/api/youtube/stream?id=dQw4w9WgXcQ`, {
        headers: { Range: 'bytes=0-7' },
      });
      assert.equal(streamRes.status, 206);
      assert.equal(streamRes.headers.get('content-type'), 'video/mp4');
      assert.equal(streamRes.headers.get('content-range'), 'bytes 0-7/16');
      assert.equal(streamRes.headers.get('accept-ranges'), 'bytes');
      const body = Buffer.from(await streamRes.arrayBuffer());
      assert.equal(body.toString('utf8'), '01234567');
      assert.equal(capturedTargetUrl, secret360Url);
      assert.equal(capturedAllowedOrigin, 'https://inv.example');
      assert.equal(capturedRange, 'bytes=0-7');
    });
  });

  it('suppresses stream_pipe_error on client abort and invalidates cache on real upstream stream errors', async () => {
    clearYouTubeCaches();
    let resolveCount = 0;
    let streamCount = 0;
    const rawInvidious = {
      title: 'Pipe Error Video',
      author: 'Pipe Channel',
      lengthSeconds: 60,
      formatStreams: [
        {
          url: 'https://inv.example/videoplayback?itag=18',
          itag: '18',
          qualityLabel: '360p',
          container: 'mp4',
        },
      ],
    };

    const origWarn = console.warn;
    const warnings: string[] = [];
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
    };

    try {
      const router = createYouTubeRouter({
        appConfig: loadConfig(),
        invidiousFetcher: async (videoId) => {
          resolveCount += 1;
          const candidates = extractInvidiousCandidates(rawInvidious, 'https://inv.example');
          const metadata = sanitizeInvidiousMetadata(rawInvidious, videoId);
          return {
            videoId,
            title: metadata.title,
            channelTitle: metadata.channelTitle,
            durationSeconds: metadata.durationSeconds,
            instanceOrigin: 'https://inv.example',
            defaultQuality: '360p',
            candidates,
            metadata,
          };
        },
        streamFetcher: async (_targetUrl, opts) => {
          streamCount += 1;
          if (streamCount === 1) {
            // Simulate a client disconnecting mid-stream, which triggers an upstream abort error.
            let pushTimer: ReturnType<typeof setTimeout> | undefined;
            const stream = new Readable({
              read() {
                if (!pushTimer) {
                  this.push(Buffer.from('hello '));
                  pushTimer = setTimeout(() => {
                    this.push(Buffer.from('world'));
                    this.push(null);
                  }, 500);
                }
              },
            });
            const abort = () => {
              if (pushTimer) clearTimeout(pushTimer);
              stream.destroy(new Error('aborted'));
            };
            opts.signal?.addEventListener('abort', abort, { once: true });
            return {
              statusCode: 200,
              contentType: 'video/mp4',
              contentLength: '11',
              contentRange: null,
              acceptRanges: 'bytes',
              stream,
              abort,
            };
          }

          if (streamCount === 2) {
            // Simulate a genuine upstream drop while the client is still connected.
            const stream = new Readable({
              read() {
                this.push(Buffer.from('partial'));
                setTimeout(() => {
                  const err = new Error('Connection reset https://inv.example/secret?sig=XYZ') as NodeJS.ErrnoException;
                  err.code = 'ECONNRESET';
                  this.destroy(err);
                }, 15);
              },
            });
            return {
              statusCode: 200,
              contentType: 'video/mp4',
              contentLength: '100',
              contentRange: null,
              acceptRanges: 'bytes',
              stream,
              abort: () => {
                if (!stream.destroyed) stream.destroy();
              },
            };
          }

          return {
            statusCode: 200,
            contentType: 'video/mp4',
            contentLength: '4',
            contentRange: null,
            acceptRanges: 'bytes',
            stream: Readable.from([Buffer.from('good')]),
            abort: () => {},
          };
        },
      });

      await withServer(router, async (baseUrl) => {
        // 1. Client abort mid-stream -> must NOT emit youtube.stream_pipe_error
        const ac = new AbortController();
        const res1 = await fetch(`${baseUrl}/api/youtube/stream?id=dQw4w9WgXcQ`, {
          signal: ac.signal,
        });
        assert.equal(res1.status, 200);
        const reader = res1.body?.getReader();
        assert.ok(reader);
        await reader.read();
        ac.abort();
        await new Promise((r) => setTimeout(r, 40));
        assert.equal(
          warnings.some((w) => w.includes('youtube.stream_pipe_error')),
          false,
          'Client disconnect must not log youtube.stream_pipe_error'
        );
        assert.equal(resolveCount, 1);

        // 2. Real upstream drop mid-stream -> logs sanitized reason & invalidates mediaCache
        try {
          const res2 = await fetch(`${baseUrl}/api/youtube/stream?id=dQw4w9WgXcQ`);
          await res2.arrayBuffer();
        } catch {
          // Expected premature close from upstream reset
        }
        await new Promise((r) => setTimeout(r, 40));
        const pipeWarn = warnings.find((w) => w.includes('youtube.stream_pipe_error'));
        assert.ok(pipeWarn, 'Real upstream error should log youtube.stream_pipe_error');
        assert.equal(pipeWarn.includes('ECONNRESET'), true);
        assert.equal(pipeWarn.includes('secret'), false, 'Upstream URL must be stripped from log');

        // 3. Next request must re-resolve because cache was invalidated
        const res3 = await fetch(`${baseUrl}/api/youtube/stream?id=dQw4w9WgXcQ`);
        assert.equal(res3.status, 200);
        assert.equal(await res3.text(), 'good');
        assert.equal(resolveCount, 2);
      });
    } finally {
      console.warn = origWarn;
    }
  });
});
