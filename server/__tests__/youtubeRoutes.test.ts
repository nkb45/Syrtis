import assert from 'node:assert/strict';
import http from 'node:http';
import { Readable } from 'node:stream';
import { describe, it } from 'node:test';
import express from 'express';
import { loadConfig } from '../config.ts';
import {
  clearYouTubeCaches,
  createYouTubeRouter,
  extractProgressiveCandidates,
  parseIso8601Duration,
  sanitizeYtdlpMetadata,
  validateGooglevideoStreamUrl,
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
  it('parses ISO-8601 durations accurately', () => {
    assert.equal(parseIso8601Duration('PT3M42S'), 222);
    assert.equal(parseIso8601Duration('PT1H2M10S'), 3730);
    assert.equal(parseIso8601Duration('PT45S'), 45);
    assert.equal(parseIso8601Duration('INVALID'), null);
  });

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

  it('handles unconfigured search, rejects cross-origin & invalid IDs, and never leaks API key', async () => {
    clearYouTubeCaches();
    const appConfig = { ...loadConfig(), youtubeApiKey: undefined, ytdlpBinaryPath: '/nonexistent/yt-dlp' };
    const router = createYouTubeRouter({
      appConfig,
      disableYoutubeJs: true,
      fetcher: async (url) => {
        if (url.includes('youtube.com/oembed')) {
          return {
            statusCode: 200,
            statusText: 'OK',
            headers: { 'content-type': 'application/json' },
            contentType: 'application/json',
            finalUrl: url,
            body: Buffer.from(
              JSON.stringify({
                title: 'Mocked oEmbed Title',
                author_name: 'Mock Author',
                thumbnail_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
              })
            ),
          };
        }
        throw new Error(`Unexpected fetch: ${url}`);
      },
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
      assert.equal(videoJson.video.title, 'Mocked oEmbed Title');
      assert.equal(videoJson.video.channelTitle, 'Mock Author');
      assert.equal(videoJson.video.metadataSource, 'oembed');

      const crossOriginRes = await fetch(`${baseUrl}/api/youtube/status`, {
        headers: { Origin: 'https://evil.example' },
      });
      assert.equal(crossOriginRes.status, 403);
    });
  });

  it('uses YouTube Data API v3 on the server without leaking the API key', async () => {
    clearYouTubeCaches();
    const secretKey = 'SECRET_TEST_YT_KEY_DO_NOT_LEAK';
    const appConfig = { ...loadConfig(), youtubeApiKey: secretKey };
    const router = createYouTubeRouter({
      appConfig,
      disableYoutubeJs: true,
      fetcher: async (url) => {
        assert.ok(url.includes(`key=${secretKey}`), 'Server must attach API key to outbound Google API request');
        if (url.includes('/youtube/v3/search')) {
          return {
            statusCode: 200,
            statusText: 'OK',
            headers: { 'content-type': 'application/json' },
            contentType: 'application/json',
            finalUrl: url,
            body: Buffer.from(
              JSON.stringify({
                items: [
                  {
                    id: { videoId: 'dQw4w9WgXcQ' },
                    snippet: {
                      title: 'API Search Result',
                      channelTitle: 'API Channel',
                      thumbnails: { high: { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' } },
                      publishedAt: '2025-01-01T00:00:00Z',
                    },
                  },
                ],
                nextPageToken: 'NEXT_PAGE_123',
              })
            ),
          };
        }
        if (url.includes('/youtube/v3/videos')) {
          return {
            statusCode: 200,
            statusText: 'OK',
            headers: { 'content-type': 'application/json' },
            contentType: 'application/json',
            finalUrl: url,
            body: Buffer.from(
              JSON.stringify({
                items: [
                  {
                    id: 'dQw4w9WgXcQ',
                    snippet: {
                      title: 'API Detailed Title',
                      channelTitle: 'API Channel',
                      description: 'Full description',
                      thumbnails: { high: { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' } },
                      publishedAt: '2025-01-01T00:00:00Z',
                    },
                    contentDetails: { duration: 'PT3M33S' },
                    statistics: { viewCount: '9999' },
                  },
                ],
              })
            ),
          };
        }
        throw new Error(`Unexpected URL: ${url}`);
      },
    });

    await withServer(router, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/youtube/search?q=synthwave`);
      assert.equal(res.status, 200);
      const text = await res.text();
      assert.equal(text.includes(secretKey), false, 'API key must NEVER appear in response body');
      const json = JSON.parse(text) as {
        ok: boolean;
        configured: boolean;
        nextPageToken: string | null;
        items: Array<{ videoId: string; title: string; durationSeconds: number; viewCount: number }>;
      };
      assert.equal(json.ok, true);
      assert.equal(json.configured, true);
      assert.equal(json.nextPageToken, 'NEXT_PAGE_123');
      assert.equal(json.items[0].videoId, 'dQw4w9WgXcQ');
      assert.equal(json.items[0].title, 'API Detailed Title');
      assert.equal(json.items[0].durationSeconds, 213);
      assert.equal(json.items[0].viewCount, 9999);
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

  it('returns 503 YTDLP_UNAVAILABLE when yt-dlp is absent', async () => {
    clearYouTubeCaches();
    const appConfig = { ...loadConfig(), ytdlpBinaryPath: '/nonexistent/yt-dlp' };
    const router = createYouTubeRouter({ appConfig });

    await withServer(router, async (baseUrl) => {
      const mediaRes = await fetch(`${baseUrl}/api/youtube/media?id=dQw4w9WgXcQ`);
      assert.equal(mediaRes.status, 503);
      const mediaJson = (await mediaRes.json()) as { ok: boolean; code: string };
      assert.equal(mediaJson.ok, false);
      assert.equal(mediaJson.code, 'YTDLP_UNAVAILABLE');

      const streamRes = await fetch(`${baseUrl}/api/youtube/stream?id=dQw4w9WgXcQ`);
      assert.equal(streamRes.status, 503);
      const streamJson = (await streamRes.json()) as { ok: boolean; code: string };
      assert.equal(streamJson.ok, false);
      assert.equal(streamJson.code, 'YTDLP_UNAVAILABLE');
    });
  });

  it('serves sanitized /media qualities without leaking upstream URLs and streams Range bytes', async () => {
    clearYouTubeCaches();
    const secretUpstreamUrl = 'https://rr9---sn-secret.googlevideo.com/videoplayback?sig=TOPSECRET';
    let capturedRange: string | undefined;
    let capturedTargetUrl: string | undefined;
    const sampleBytes = Buffer.from('0123456789ABCDEF');

    const router = createYouTubeRouter({
      appConfig: { ...loadConfig(), ytdlpBinaryPath: undefined },
      ytdlpMediaRunner: async (_bin, videoId) => ({
        id: videoId,
        title: 'Mock Stream Video',
        channel: 'Mock Channel',
        duration: 120,
        formats: [
          {
            url: secretUpstreamUrl,
            ext: 'mp4',
            vcodec: 'avc1',
            acodec: 'mp4a',
            height: 720,
            protocol: 'https',
            tbr: 1200,
          },
        ],
      }),
      streamFetcher: async (targetUrl, opts) => {
        capturedTargetUrl = targetUrl;
        capturedRange = opts.rangeHeader;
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
      assert.equal(mediaText.includes('googlevideo.com'), false, 'Raw upstream URL must never leak');
      assert.equal(mediaText.includes('TOPSECRET'), false, 'Upstream signature must never leak');
      const mediaJson = JSON.parse(mediaText) as {
        ok: boolean;
        qualities: Array<{ quality: string; label: string; ext: string }>;
      };
      assert.equal(mediaJson.ok, true);
      assert.equal(mediaJson.qualities.length, 1);
      assert.equal(mediaJson.qualities[0].quality, 'best');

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

      const streamRes = await fetch(`${baseUrl}/api/youtube/stream?id=dQw4w9WgXcQ&quality=best`, {
        headers: { Range: 'bytes=0-7' },
      });
      assert.equal(streamRes.status, 206);
      assert.equal(streamRes.headers.get('content-type'), 'video/mp4');
      assert.equal(streamRes.headers.get('content-range'), 'bytes 0-7/16');
      assert.equal(streamRes.headers.get('accept-ranges'), 'bytes');
      const body = Buffer.from(await streamRes.arrayBuffer());
      assert.equal(body.toString('utf8'), '01234567');
      assert.equal(capturedTargetUrl, secretUpstreamUrl);
      assert.equal(capturedRange, 'bytes=0-7');
    });
  });
});
