import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import express from 'express';
import { extractReadableArticle } from '../proxy/readerExtractor.ts';
import { createReaderRouter } from '../routes/readerRoutes.ts';

function startReaderTestServer(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = express();
  app.use(createReaderRouter());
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

describe('readerExtractor', () => {
  it('strips scripts, nav, footer, and ads while extracting structured article AST and proxying images', () => {
    const html = `
      <!doctype html>
      <html lang="en">
        <head>
          <title>Fallback Title</title>
          <meta property="og:title" content="Deep Space Optics" />
          <meta property="og:site_name" content="Syrtis Journal" />
          <meta name="author" content="Ada Lovelace" />
          <meta property="article:published_time" content="2026-10-01T12:00:00Z" />
          <meta property="og:description" content="A concise study of gravitational lensing." />
          <meta property="og:image" content="/images/hero.webp" />
        </head>
        <body>
          <nav><a href="/home">Home</a><a href="/about">About</a><a href="/login">Login</a></nav>
          <div class="advertisement">Buy telescopes now!</div>
          <script>window.__xss = true;</script>
          <article>
            <h1>Deep Space Optics</h1>
            <p>Gravitational lensing bends light from distant galaxies around massive clusters, producing crisp rings and arcs for observers.</p>
            <p>Read the <a href="javascript:alert(1)">unsafe link</a> or visit <a href="/docs/ring">the field guide</a> for details.</p>
            <h2>Key Notes</h2>
            <ul>
              <li>Keep exposures calibrated with <strong>dark frames</strong> and <code>flat fields</code>.</li>
              <li>Avoid stray ambient glare.</li>
            </ul>
            <pre><code class="language-ts">const gain = 1.42;</code></pre>
            <figure>
              <img src="/images/ring.png" alt="Einstein ring" />
              <figcaption>Captured ring geometry.</figcaption>
            </figure>
            <img src="https://example.com/pixel.gif" width="1" height="1" alt="tracker" />
          </article>
          <footer>Copyright 2026</footer>
        </body>
      </html>
    `;

    const article = extractReadableArticle(html, 'https://journal.example.com/posts/optics');

    assert.equal(article.hostname, 'journal.example.com');
    assert.equal(article.title, 'Deep Space Optics');
    assert.equal(article.siteName, 'Syrtis Journal');
    assert.equal(article.byline, 'Ada Lovelace');
    assert.equal(article.publishedAt, '2026-10-01T12:00:00Z');
    assert.equal(article.excerpt, 'A concise study of gravitational lensing.');
    assert.equal(
      article.leadImage,
      '/api/reader/image?url=https%3A%2F%2Fjournal.example.com%2Fimages%2Fhero.webp'
    );

    // Duplicate H1 matching article title is skipped
    assert.equal(
      article.blocks.some((b) => b.type === 'heading' && b.level === 1 && b.text === 'Deep Space Optics'),
      false
    );

    // Tracking pixel and ads are excluded
    assert.equal(article.blocks.some((b) => b.type === 'image' && b.src.includes('pixel.gif')), false);
    const serialized = JSON.stringify(article.blocks);
    assert.equal(serialized.includes('Buy telescopes'), false);
    assert.equal(serialized.includes('__xss'), false);
    assert.equal(serialized.includes('javascript:'), false);

    // Relative links and images are resolved safely
    const secondPara = article.blocks.filter((b) => b.type === 'paragraph')[1];
    assert.ok(secondPara && secondPara.type === 'paragraph');
    const safeLink = secondPara.runs.find((r) => r.type === 'link');
    assert.deepEqual(safeLink, {
      type: 'link',
      text: 'the field guide',
      href: 'https://journal.example.com/docs/ring',
    });

    const imageBlock = article.blocks.find((b) => b.type === 'image');
    assert.deepEqual(imageBlock, {
      type: 'image',
      src: '/api/reader/image?url=https%3A%2F%2Fjournal.example.com%2Fimages%2Fring.png',
      alt: 'Einstein ring',
      caption: 'Captured ring geometry.',
    });

    const codeBlock = article.blocks.find((b) => b.type === 'code');
    assert.deepEqual(codeBlock, {
      type: 'code',
      text: 'const gain = 1.42;',
      lang: 'ts',
    });

    assert.ok(article.readingTimeMin >= 1);
    assert.ok(article.wordCount > 20);
  });

  it('handles Japanese prose scoring and reading time estimation', () => {
    const html = `
      <html>
        <head><title>ブラックホール観測記</title></head>
        <body>
          <main>
            <p>事象の地平面の周囲では、強い重力場によって光が大きく曲げられ、特徴的なリング構造が観測されます。これは一般相対性理論の美しい帰結のひとつです。</p>
            <p>電波干渉計を用いた長基線観測により、背景ノイズを抑えながら高解像度で降着円盤の揺らぎを捉えることが可能になりました。</p>
          </main>
        </body>
      </html>
    `;
    const article = extractReadableArticle(html, 'https://astro.example.jp/article/1');
    assert.equal(article.title, 'ブラックホール観測記');
    assert.equal(article.blocks.filter((b) => b.type === 'paragraph').length, 2);
    assert.ok(article.charCount > 80);
    assert.ok(article.readingTimeMin >= 1);
  });
});

describe('readerRoutes security guards', () => {
  it('enforces same-origin, url validation, and SSRF protection', async () => {
    const srv = await startReaderTestServer();
    try {
      const missingRes = await fetch(`${srv.baseUrl}/api/reader`);
      assert.equal(missingRes.status, 400);

      const crossOriginRes = await fetch(`${srv.baseUrl}/api/reader?url=https://example.com/`, {
        headers: { Origin: 'https://evil.example' },
      });
      assert.equal(crossOriginRes.status, 403);

      const nullOriginRes = await fetch(`${srv.baseUrl}/api/reader?url=https://example.com/`, {
        headers: { Origin: 'null' },
      });
      assert.equal(nullOriginRes.status, 403);

      const ssrfRes = await fetch(
        `${srv.baseUrl}/api/reader?url=${encodeURIComponent('http://127.0.0.1/secret')}`
      );
      assert.equal(ssrfRes.status, 403);

      const ssrfImgRes = await fetch(
        `${srv.baseUrl}/api/reader/image?url=${encodeURIComponent('http://127.0.0.1/a.png')}`
      );
      assert.equal(ssrfImgRes.status, 403);
    } finally {
      await srv.close();
    }
  });
});
