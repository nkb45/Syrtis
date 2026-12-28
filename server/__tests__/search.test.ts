import assert from 'node:assert/strict';
import http from 'node:http';
import { beforeEach, describe, it } from 'node:test';
import express from 'express';
import { config as baseConfig } from '../config.ts';
import {
  buildSearxngQueryUrl,
  clearSearchCache,
  createSearchRouter,
  isGoogleMatchedPayload,
  normalizeJsonPayload,
  parseSearxngHtmlResults,
} from '../routes/searchRoutes.ts';
import type { SsrfFetchOptions, SsrfFetchResponse } from '../security/ssrfFetcher.ts';
import { buildSearchUrl, parseSearchUrl } from '../../src/core/urlUtils.ts';

function startSearchTestServer(
  fetcher: (rawUrl: string, options: SsrfFetchOptions) => Promise<SsrfFetchResponse>,
  instances: string[]
): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = express();
  app.use(
    '/api/search',
    createSearchRouter({
      appConfig: {
        ...baseConfig,
        searxngBaseUrl: undefined,
        searxngInstances: instances,
        searxngTimeoutMs: 3_000,
      },
      fetcher,
    })
  );
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((done) => server.close(() => done())),
      });
    });
  });
}

function makeResponse(
  url: string,
  statusCode: number,
  contentType: string,
  bodyText: string
): SsrfFetchResponse {
  return {
    finalUrl: url,
    statusCode,
    statusText: statusCode === 200 ? 'OK' : 'Error',
    contentType,
    headers: { 'content-type': contentType },
    body: Buffer.from(bodyText, 'utf8'),
  };
}

describe('SearXNG Google Search helpers & router', () => {
  beforeEach(() => {
    clearSearchCache();
  });

  it('builds SearXNG URLs with engines=google by default and omits it for all-engines', () => {
    const googleJsonUrl = buildSearxngQueryUrl(
      'https://search.im-in.space',
      'syrtis browser',
      2,
      'general',
      'ja',
      'json',
      'google'
    );
    const parsedGoogle = new URL(googleJsonUrl);
    assert.equal(parsedGoogle.searchParams.get('q'), 'syrtis browser');
    assert.equal(parsedGoogle.searchParams.get('engines'), 'google');
    assert.equal(parsedGoogle.searchParams.get('format'), 'json');
    assert.equal(parsedGoogle.searchParams.get('language'), 'ja');
    assert.equal(parsedGoogle.searchParams.get('pageno'), '2');

    const allHtmlUrl = buildSearxngQueryUrl(
      'https://searxng.world',
      'syrtis',
      1,
      'general',
      'auto',
      'html',
      'all'
    );
    const parsedAll = new URL(allHtmlUrl);
    assert.equal(parsedAll.searchParams.get('engines'), null);
    assert.equal(parsedAll.searchParams.get('format'), null);
  });

  it('parses SearXNG HTML Google results, answers, infobox, and suggestions safely', () => {
    const html = `
      <!doctype html>
      <html>
        <body class="results_endpoint">
          <div id="answers"><div class="answer">42 km</div></div>
          <div id="infoboxes">
            <div class="infobox">
              <h2>Example Encyclopedia</h2>
              <p>Summary about optics and telescopes.</p>
              <a href="https://en.wikipedia.org/wiki/Telescope">Wikipedia</a>
            </div>
          </div>
          <article class="result">
            <h3><a href="https://example.org/google-hit">Google Hit One</a></h3>
            <p class="content">Detailed Google result snippet.</p>
            <div class="engines"><span>google</span></div>
          </article>
          <article class="result">
            <h3><a href="javascript:alert(1)">Bad Script Link</a></h3>
          </article>
          <div class="suggestions">
            <button>syrtis mars</button>
          </div>
        </body>
      </html>
    `;

    const payload = parseSearxngHtmlResults(
      html,
      'search.im-in.space',
      'optics',
      1,
      'general',
      'en',
      'google'
    );

    assert.ok(payload);
    assert.equal(payload.results.length, 1);
    assert.equal(payload.results[0].title, 'Google Hit One');
    assert.deepEqual(payload.results[0].engines, ['google']);
    assert.deepEqual(payload.answers, ['42 km']);
    assert.deepEqual(payload.infobox, {
      title: 'Example Encyclopedia',
      content: 'Summary about optics and telescopes.',
      url: 'https://en.wikipedia.org/wiki/Telescope',
    });
    assert.deepEqual(payload.suggestions, ['syrtis mars']);
    assert.equal(isGoogleMatchedPayload(payload), true);
  });

  it('distinguishes genuine Google payloads from instances that ignore engines=google', () => {
    const nonGoogle = normalizeJsonPayload(
      {
        results: [
          {
            title: 'Yandex Hit',
            url: 'https://example.com/y',
            content: 'desc',
            engines: ['yandex', 'mwmbl'],
          },
        ],
      },
      'searxng.world',
      'test',
      1,
      'general',
      'auto',
      'google'
    );
    assert.ok(nonGoogle);
    assert.equal(isGoogleMatchedPayload(nonGoogle), false);

    const googleHit = normalizeJsonPayload(
      {
        results: [
          {
            title: 'Google Hit',
            url: 'https://example.com/g',
            content: 'desc',
            engine: 'google',
          },
        ],
      },
      'oziway.net',
      'test',
      1,
      'general',
      'auto',
      'google'
    );
    assert.ok(googleHit);
    assert.equal(isGoogleMatchedPayload(googleHit), true);
  });

  it('falls back from blocked JSON (403) to HTML on the same instance to return Google results', async () => {
    const requestedUrls: string[] = [];
    const srv = await startSearchTestServer(
      async (rawUrl) => {
        requestedUrls.push(rawUrl);
        const u = new URL(rawUrl);
        if (u.searchParams.get('format') === 'json') {
          return makeResponse(rawUrl, 403, 'text/html', 'Forbidden');
        }
        return makeResponse(
          rawUrl,
          200,
          'text/html',
          `<body class="results_endpoint">
            <article class="result">
              <h3><a href="https://docs.python.org/3/">Welcome to Python.org</a></h3>
              <p class="content">Official Python docs</p>
              <div class="engines"><span>google</span></div>
            </article>
          </body>`
        );
      },
      ['https://oziway.net']
    );

    try {
      const res = await fetch(`${srv.baseUrl}/api/search?q=python`);
      assert.equal(res.status, 200);
      const json = (await res.json()) as Record<string, unknown>;
      assert.equal(json.ok, true);
      assert.equal(json.engine, 'google');
      assert.equal(json.fallbackUsed, false);
      assert.equal(json.instance, 'oziway.net');
      assert.equal((json.results as Array<{ title: string }>)[0].title, 'Welcome to Python.org');
      assert.equal(requestedUrls.length, 2);
      assert.equal(new URL(requestedUrls[0]).searchParams.get('engines'), 'google');
      assert.equal(new URL(requestedUrls[0]).searchParams.get('format'), 'json');
      assert.equal(new URL(requestedUrls[1]).searchParams.get('engines'), 'google');
      assert.equal(new URL(requestedUrls[1]).searchParams.get('format'), null);
    } finally {
      await srv.close();
    }
  });

  it('skips non-Google instances to prefer Google results, and falls back only when Google is suspended everywhere', async () => {
    const srv1 = await startSearchTestServer(
      async (rawUrl) => {
        const u = new URL(rawUrl);
        if (u.host === 'searxng.world') {
          return makeResponse(
            rawUrl,
            200,
            'application/json',
            JSON.stringify({
              results: [{ title: 'Yandex Only', url: 'https://a.example/', content: 'y', engines: ['yandex'] }],
            })
          );
        }
        return makeResponse(
          rawUrl,
          200,
          'application/json',
          JSON.stringify({
            results: [{ title: 'Google Exact', url: 'https://b.example/', content: 'g', engines: ['google'] }],
          })
        );
      },
      ['https://searxng.world', 'https://search.im-in.space']
    );

    try {
      const res = await fetch(`${srv1.baseUrl}/api/search?q=openai`);
      assert.equal(res.status, 200);
      const json = (await res.json()) as Record<string, unknown>;
      assert.equal(json.instance, 'search.im-in.space');
      assert.equal(json.fallbackUsed, false);
      assert.equal((json.results as Array<{ title: string }>)[0].title, 'Google Exact');
    } finally {
      await srv1.close();
    }

    clearSearchCache();

    const srv2 = await startSearchTestServer(
      async (rawUrl) => {
        const u = new URL(rawUrl);
        if (u.searchParams.get('engines') === 'google') {
          return makeResponse(
            rawUrl,
            200,
            'text/html',
            '<html><body><div class="dialog-error">google Suspended</div></body></html>'
          );
        }
        return makeResponse(
          rawUrl,
          200,
          'application/json',
          JSON.stringify({
            results: [{ title: 'Fallback Multi-Engine', url: 'https://c.example/', content: 'ok', engines: ['duckduckgo'] }],
          })
        );
      },
      ['https://oziway.net']
    );

    try {
      const res = await fetch(`${srv2.baseUrl}/api/search?q=fallbacktest`);
      assert.equal(res.status, 200);
      const json = (await res.json()) as Record<string, unknown>;
      assert.equal(json.engine, 'google');
      assert.equal(json.fallbackUsed, true);
      assert.equal((json.results as Array<{ title: string }>)[0].title, 'Fallback Multi-Engine');
    } finally {
      await srv2.close();
    }
  });

  it('builds and parses horizon://search URLs with default google and explicit all engine modes', () => {
    const defaultUrl = buildSearchUrl('webgpu', { lang: 'en' });
    assert.equal(defaultUrl, 'horizon://search?q=webgpu&lang=en');
    assert.deepEqual(parseSearchUrl(defaultUrl), {
      query: 'webgpu',
      page: 1,
      category: 'general',
      lang: 'en',
      engine: 'google',
    });

    const allUrl = buildSearchUrl('webgpu', { engine: 'all', page: 2 });
    assert.equal(allUrl, 'horizon://search?q=webgpu&page=2&engine=all');
    assert.deepEqual(parseSearchUrl(allUrl), {
      query: 'webgpu',
      page: 2,
      category: 'general',
      lang: 'auto',
      engine: 'all',
    });
  });
});
