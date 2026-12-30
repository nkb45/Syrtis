import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import express from 'express';
import { loadConfig } from '../config.ts';
import { createYouTubeRouter } from '../routes/youtubeRoutes.ts';
import { YouTubeJsService, type InnertubeClientFactory } from '../services/youtubeJsService.ts';

const VALID_VIDEO_ID = 'dQw4w9WgXcQ';
const VALID_VIDEO_ID_2 = 'aqz-KE-bpKQ';
const VALID_VIDEO_ID_3 = 'jNQXAC9IVRw';
const VALID_CHANNEL_ID = 'UC_x5XG1OV2P6uZZ5FSM9Ttw';
const VALID_PLAYLIST_ID = 'PL4cUxeGkcC9gNhFQgS4edYLqP7LkZcFMN';

async function withServer(
  router: express.Router,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = express();
  app.use('/api/youtube', router);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function makeMockVideoNode(overrides: Record<string, unknown> = {}) {
  return {
    type: 'Video',
    id: VALID_VIDEO_ID,
    title: { toString: () => 'Sample Video' },
    author: {
      id: VALID_CHANNEL_ID,
      name: 'Sample Channel',
      thumbnails: [{ url: 'https://yt3.ggpht.com/avatar=s88', width: 88 }],
      is_verified: true,
    },
    thumbnails: [{ url: `https://i.ytimg.com/vi/${VALID_VIDEO_ID}/hqdefault.jpg`, width: 480 }],
    short_view_count: { toString: () => '12万回視聴' },
    published: { toString: () => '2日前' },
    duration: { text: '4:15', seconds: 255 },
    description_snippet: { toString: () => 'Video description snippet' },
    ...overrides,
  };
}

function createMockClient(counters: Record<string, number> = {}) {
  const bump = (name: string) => {
    counters[name] = (counters[name] || 0) + 1;
  };

  return {
    actions: {
      execute: async (endpoint: string, args?: Record<string, unknown>) => {
        bump(`actions:${endpoint}`);
        if (endpoint === '/browse' && args?.browseId === 'FEhype_leaderboard') {
          return {
            data: {
              contents: {
                twoColumnBrowseResultsRenderer: {
                  tabs: [
                    {
                      tabRenderer: {
                        selected: true,
                        content: {
                          richGridRenderer: {
                            contents: [],
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          };
        }
        return { data: {} };
      },
    },
    getPage: undefined,
    search: async (query: string, filters?: Record<string, unknown>) => {
      bump('search');
      if (query === 'FAIL_UPSTREAM') {
        throw new Error('Upstream boom');
      }
      const makePage = (pageNum: number) => ({
        estimated_results: 4200,
        has_continuation: pageNum === 1,
        videos: [
          makeMockVideoNode({
            id: pageNum === 1 ? VALID_VIDEO_ID : VALID_VIDEO_ID_2,
            title: { toString: () => `Result P${pageNum}: ${query} (${String(filters?.sort_by || '')})` },
          }),
        ],
        channels:
          pageNum === 1
            ? [
                {
                  type: 'Channel',
                  id: VALID_CHANNEL_ID,
                  author: {
                    id: VALID_CHANNEL_ID,
                    name: 'Sample Channel',
                    thumbnails: [{ url: '//yt3.ggpht.com/ch=s88', width: 88 }],
                    is_verified: true,
                  },
                  subscriber_count: { toString: () => '@sample' },
                  video_count: { toString: () => 'チャンネル登録者数 25万人' },
                  description_snippet: { toString: () => 'Channel desc' },
                },
              ]
            : [],
        playlists:
          pageNum === 1
            ? [
                {
                  type: 'Playlist',
                  id: VALID_PLAYLIST_ID,
                  title: { toString: () => 'Sample Playlist' },
                  author: { id: VALID_CHANNEL_ID, name: 'Sample Channel' },
                  video_count: { toString: () => '12 本の動画' },
                  thumbnails: [{ url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg', width: 480 }],
                },
              ]
            : [],
        getContinuation: async () => makePage(2),
      });
      return makePage(1);
    },
    getSearchSuggestions: async (query: string) => {
      bump('suggestions');
      return [`${query} tutorial`, `${query} japan`];
    },
    getChannel: async (id: string) => {
      bump('channel');
      if (id !== VALID_CHANNEL_ID) {
        throw new Error('Channel not found');
      }
      return {
        has_home: true,
        has_videos: true,
        has_shorts: true,
        has_live_streams: true,
        has_playlists: true,
        has_about: true,
        metadata: {
          external_id: VALID_CHANNEL_ID,
          title: 'Sample Channel',
          description: 'Official channel bio',
          avatar: [{ url: 'https://yt3.ggpht.com/avatar=s176', width: 176 }],
          banner: [{ url: 'https://yt3.googleusercontent.com/banner=w1280', width: 1280 }],
        },
        header: {
          content: {
            image: { decorated_avatar_view: { avatar: { image: [{ url: 'https://yt3.ggpht.com/avatar=s176', width: 176 }] } } },
          },
        },
        getAbout: async () => ({
          metadata: {
            description: 'Official channel bio full',
            country: 'Japan',
            joined_date: { toString: () => '2020/01/01' },
            subscriber_count: 'チャンネル登録者数 10万人',
            video_count: '50 本の動画',
            view_count: '1,234,567 回視聴',
          },
        }),
        getVideos: async () => ({
          videos: [makeMockVideoNode({ id: VALID_VIDEO_ID_2, title: { toString: () => 'Channel Video 1' } })],
          has_continuation: false,
        }),
        getShorts: async () => ({
          videos: [
            makeMockVideoNode({
              id: VALID_VIDEO_ID_3,
              title: { toString: () => 'Channel Short 1' },
              is_short: true,
              duration: { text: '0:42', seconds: 42 },
            }),
          ],
          has_continuation: false,
        }),
        getLiveStreams: async () => ({
          videos: [],
          has_continuation: false,
        }),
        getPlaylists: async () => ({
          playlists: [
            {
              type: 'Playlist',
              id: VALID_PLAYLIST_ID,
              title: { toString: () => 'Channel Playlist 1' },
              author: { id: VALID_CHANNEL_ID, name: 'Sample Channel' },
              video_count: { toString: () => '5 本の動画' },
              thumbnails: [{ url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg', width: 480 }],
            },
          ],
          has_continuation: false,
        }),
      };
    },
    getInfo: async (videoId: string) => {
      bump('getInfo');
      if (videoId === 'TIMEOUT_VID') {
        await new Promise((r) => setTimeout(r, 250));
      }
      return {
        basic_info: {
          id: videoId,
          title: 'Watched Video',
          author: 'Sample Channel',
          channel_id: VALID_CHANNEL_ID,
          view_count: 99999,
          duration: 300,
          short_description: 'Video full description',
          thumbnail: [{ url: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, width: 480 }],
        },
        secondary_info: {
          owner: {
            author: {
              id: VALID_CHANNEL_ID,
              name: 'Sample Channel',
              thumbnails: [{ url: 'https://yt3.ggpht.com/avatar=s88', width: 88 }],
            },
          },
        },
        watch_next_feed: [
          // Current video should be excluded
          makeMockVideoNode({ id: videoId, title: { toString: () => 'Current Duplicate' } }),
          // Same-channel video
          makeMockVideoNode({
            id: VALID_VIDEO_ID_2,
            title: { toString: () => 'Same Channel Video' },
            author: { id: VALID_CHANNEL_ID, name: 'Sample Channel' },
          }),
          // Duplicate of VALID_VIDEO_ID_2 should be deduped
          makeMockVideoNode({
            id: VALID_VIDEO_ID_2,
            title: { toString: () => 'Duplicate Same Channel' },
            author: { id: VALID_CHANNEL_ID, name: 'Sample Channel' },
          }),
          // External related video
          makeMockVideoNode({
            id: VALID_VIDEO_ID_3,
            title: { toString: () => 'External Related' },
            author: { id: 'UC_y5XG1OV2P6uZZ5FSM9Ttw', name: 'Other Channel' },
          }),
        ],
      };
    },
    getPlaylist: async (playlistId: string) => {
      bump('getPlaylist');
      return {
        info: {
          id: playlistId,
          title: 'Mock Playlist Title',
          description: 'Mock playlist description',
          total_items: '2 本の動画',
          last_updated: '2026-12-01',
          author: { id: VALID_CHANNEL_ID, name: 'Sample Channel' },
          thumbnails: [{ url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg', width: 480 }],
        },
        items: [
          makeMockVideoNode({ id: VALID_VIDEO_ID, title: { toString: () => 'Track 1' } }),
          makeMockVideoNode({ id: VALID_VIDEO_ID_2, title: { toString: () => 'Track 2' } }),
        ],
        has_continuation: false,
      };
    },
    call: async (path: string, args?: Record<string, unknown>) => {
      bump(`call:${path}`);
      if (path === '/browse' && args?.browseId === 'FEhype_leaderboard') {
        return {
          data: {
            contents: {
              twoColumnBrowseResultsRenderer: {
                tabs: [
                  {
                    tabRenderer: {
                      selected: true,
                      content: {
                        sectionListRenderer: {
                          contents: [
                            {
                              itemSectionRenderer: {
                                contents: [
                                  {
                                    shelfRenderer: {
                                      title: { runs: [{ text: '音楽' }] },
                                      content: {
                                        gridRenderer: {
                                          items: [
                                            {
                                              gridVideoRenderer: {
                                                videoId: 'MUS1CVID123',
                                                title: { simpleText: 'Should Be Filtered Out' },
                                                shortBylineText: { runs: [{ text: 'Music Ch' }] },
                                              },
                                            },
                                          ],
                                        },
                                      },
                                    },
                                  },
                                  {
                                    shelfRenderer: {
                                      title: { runs: [{ text: 'ゲーム' }] },
                                      content: {
                                        gridRenderer: {
                                          items: [
                                            {
                                              gridVideoRenderer: {
                                                videoId: VALID_VIDEO_ID,
                                                title: { simpleText: 'Popular Game Video' },
                                                shortBylineText: {
                                                  runs: [{ text: 'Game Ch', navigationEndpoint: { browseEndpoint: { browseId: VALID_CHANNEL_ID } } }],
                                                },
                                                shortViewCountText: { simpleText: 'N/A' },
                                              },
                                            },
                                          ],
                                        },
                                      },
                                    },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    },
                  },
                ],
              },
            },
          },
        };
      }
      return { data: {} };
    },
  };
}

describe('YouTubeJsService & API routes', () => {
  it('supports search, filters, continuation, suggestions, caching, and in-flight deduplication', async () => {
    const counters: Record<string, number> = {};
    const factory: InnertubeClientFactory = async () => createMockClient(counters) as any;
    const baseCfg = loadConfig();
    const service = new YouTubeJsService({ appConfig: baseCfg, clientFactory: factory });

    // In-flight deduplication on concurrent identical searches
    const [s1, s2] = await Promise.all([
      service.search({ query: 'TypeScript', type: 'all', page: 1 }),
      service.search({ query: 'TypeScript', type: 'all', page: 1 }),
    ]);
    assert.equal(s1.ok, true);
    assert.equal(s2.ok, true);
    assert.equal(counters.search, 1);
    assert.equal(s1.videos.length, 1);
    assert.equal(s1.channels.length, 1);
    assert.equal(s1.channels[0].avatar, 'https://yt3.ggpht.com/ch=s88');
    assert.equal(s1.channels[0].subscriberCount, 250000);
    assert.equal(s1.playlists.length, 1);
    assert.equal(s1.hasMore, true);

    // Cached repeat call hits cache
    const sCached = await service.search({ query: 'TypeScript', type: 'all', page: 1 });
    assert.equal(sCached.source, 'cache');
    assert.equal(counters.search, 1);

    // Continuation page 2
    const sPage2 = await service.search({ query: 'TypeScript', type: 'all', page: 2 });
    assert.equal(sPage2.ok, true);
    assert.equal(sPage2.videos[0].videoId, VALID_VIDEO_ID_2);

    // Suggestions
    const sug = await service.getSuggestions({ query: 'react' });
    assert.equal(sug.ok, true);
    assert.deepEqual(sug.suggestions, ['react tutorial', 'react japan']);
  });

  it('serves channel info, about stats, tabs, playlists, and playlist details', async () => {
    const service = new YouTubeJsService({
      appConfig: loadConfig(),
      clientFactory: async () => createMockClient() as any,
    });

    const ch = await service.getChannel(VALID_CHANNEL_ID);
    assert.equal(ch.ok, true);
    assert.equal(ch.channel?.title, 'Sample Channel');
    assert.equal(ch.channel?.country, 'Japan');
    assert.equal(ch.channel?.subscriberCount, 100000);
    assert.equal(ch.channel?.videoCount, 50);
    assert.equal(ch.channel?.viewCount, 1234567);

    const chVideos = await service.getChannelVideos({ channelId: VALID_CHANNEL_ID, tab: 'videos' });
    assert.equal(chVideos.ok, true);
    assert.equal(chVideos.items[0].videoId, VALID_VIDEO_ID_2);

    const chShorts = await service.getChannelVideos({ channelId: VALID_CHANNEL_ID, tab: 'shorts' });
    assert.equal(chShorts.ok, true);
    assert.equal(chShorts.items[0].isShort, true);

    const chPlaylists = await service.getChannelPlaylists({ channelId: VALID_CHANNEL_ID });
    assert.equal(chPlaylists.ok, true);
    assert.equal(chPlaylists.items[0].playlistId, VALID_PLAYLIST_ID);

    const pl = await service.getPlaylist({ playlistId: VALID_PLAYLIST_ID });
    assert.equal(pl.ok, true);
    assert.equal(pl.playlist?.title, 'Mock Playlist Title');
    assert.equal(pl.items.length, 2);
  });

  it('deduplicates related videos, excludes current video, and separates same-channel items', async () => {
    const service = new YouTubeJsService({
      appConfig: loadConfig(),
      clientFactory: async () => createMockClient() as any,
    });

    const rel = await service.getRelated(VALID_VIDEO_ID);
    assert.equal(rel.ok, true);
    assert.equal(
      rel.items.some((v) => v.videoId === VALID_VIDEO_ID),
      false,
      'Current video must be excluded'
    );
    // Deduped watch_next_feed keeps both unique related videos while separating sameChannelItems
    assert.equal(rel.items.length, 2);
    assert.deepEqual(
      rel.items.map((v) => v.videoId),
      [VALID_VIDEO_ID_2, VALID_VIDEO_ID_3]
    );
    assert.equal(rel.sameChannelItems.length, 1);
    assert.equal(rel.sameChannelItems[0].videoId, VALID_VIDEO_ID_2);
  });

  it('serves stale cache on upstream error and cools down failed initialization', async () => {
    let now = 1_000_000;
    let shouldFail = false;
    const baseCfg = { ...loadConfig(), youtubeJsSearchTtlMs: 1000, youtubeJsTimeoutMs: 100 };

    const service = new YouTubeJsService({
      appConfig: baseCfg,
      nowFn: () => now,
      clientFactory: async () => {
        if (shouldFail) throw new Error('Init failed');
        const c = createMockClient();
        return {
          ...c,
          search: async (q: string, f?: Record<string, unknown>) => {
            if (shouldFail) throw new Error('Upstream failed');
            return c.search(q, f);
          },
        } as any;
      },
    });

    const first = await service.search({ query: 'stale-check' });
    assert.equal(first.ok, true);
    assert.equal(Boolean(first.stale), false);

    // Expire fresh TTL and fail upstream -> stale fallback returned
    now += 5000;
    shouldFail = true;
    const fallback = await service.search({ query: 'stale-check' });
    assert.equal(fallback.ok, true);
    assert.equal(fallback.stale, true);
    assert.equal(fallback.source, 'cache');

    // Init cooldown rejects immediate retry in a fresh service instance
    let initCalls = 0;
    const failingService = new YouTubeJsService({
      appConfig: baseCfg,
      nowFn: () => now,
      clientFactory: async () => {
        initCalls += 1;
        throw new Error('offline');
      },
    });
    await assert.rejects(() => failingService.getSuggestions({ query: 'abc' }));
    await assert.rejects(() => failingService.getSuggestions({ query: 'abc' }));
    assert.equal(initCalls, 1, 'Init cooldown should suppress immediate retry');
  });

  it('enforces route validation, cross-origin rejection, and keeps yt-dlp route intact', async () => {
    const service = new YouTubeJsService({
      appConfig: loadConfig(),
      clientFactory: async () => createMockClient() as any,
    });
    const router = createYouTubeRouter({
      appConfig: { ...loadConfig(), ytdlpBinaryPath: '/nonexistent/yt-dlp' },
      youtubeJsService: service,
      disableInvidious: true,
    });

    await withServer(router, async (baseUrl) => {
      // Valid endpoints
      const statusRes = await fetch(`${baseUrl}/api/youtube/status`);
      assert.equal(statusRes.status, 200);
      const statusJson = (await statusRes.json()) as {
        searchConfigured: boolean;
        youtubeJsReady: boolean;
      };
      assert.equal(statusJson.searchConfigured, true);
      assert.equal(statusJson.youtubeJsReady, true);

      const searchRes = await fetch(`${baseUrl}/api/youtube/search?q=TypeScript`);
      assert.equal(searchRes.status, 200);
      const searchJson = (await searchRes.json()) as {
        ok: boolean;
        videos: unknown[];
        items: unknown[];
      };
      assert.equal(searchJson.ok, true);
      assert.equal(searchJson.videos.length, 1);
      assert.equal(searchJson.items.length, 1);

      const sugRes = await fetch(`${baseUrl}/api/youtube/suggestions?q=ts`);
      assert.equal(sugRes.status, 200);

      const chRes = await fetch(`${baseUrl}/api/youtube/channel/${VALID_CHANNEL_ID}`);
      assert.equal(chRes.status, 200);

      const chVidRes = await fetch(`${baseUrl}/api/youtube/channel/${VALID_CHANNEL_ID}/videos?tab=shorts`);
      assert.equal(chVidRes.status, 200);

      const chPlRes = await fetch(`${baseUrl}/api/youtube/channel/${VALID_CHANNEL_ID}/playlists`);
      assert.equal(chPlRes.status, 200);

      const relRes = await fetch(`${baseUrl}/api/youtube/related/${VALID_VIDEO_ID}`);
      assert.equal(relRes.status, 200);

      const plRes = await fetch(`${baseUrl}/api/youtube/playlist/${VALID_PLAYLIST_ID}`);
      assert.equal(plRes.status, 200);

      // Strict ID validation
      assert.equal((await fetch(`${baseUrl}/api/youtube/channel/BAD_ID`)).status, 400);
      assert.equal((await fetch(`${baseUrl}/api/youtube/channel/BAD_ID/videos`)).status, 400);
      assert.equal((await fetch(`${baseUrl}/api/youtube/channel/BAD_ID/playlists`)).status, 400);
      assert.equal((await fetch(`${baseUrl}/api/youtube/related/bad`)).status, 400);
      assert.equal((await fetch(`${baseUrl}/api/youtube/playlist/bad`)).status, 400);

      // Cross-origin blocked
      assert.equal(
        (
          await fetch(`${baseUrl}/api/youtube/search?q=test`, {
            headers: { Origin: 'https://evil.example' },
          })
        ).status,
        403
      );

      // Disabled Invidious route responds with 503 cleanly
      const mediaRes = await fetch(`${baseUrl}/api/youtube/media?id=${VALID_VIDEO_ID}`);
      assert.equal(mediaRes.status, 503);
      const mediaJson = (await mediaRes.json()) as { code: string };
      assert.equal(mediaJson.code, 'INVIDIOUS_UNAVAILABLE');
    });
  });
});
