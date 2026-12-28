import * as cheerio from 'cheerio';
import type { AnyNode, Element } from 'domhandler';

export type ReaderRun =
  | { type: 'text'; text: string }
  | { type: 'strong'; text: string }
  | { type: 'em'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; text: string; href: string };

export type ReaderBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'paragraph'; runs: ReaderRun[] }
  | { type: 'list'; ordered: boolean; items: ReaderRun[][] }
  | { type: 'blockquote'; text: string }
  | { type: 'code'; text: string; lang?: string }
  | { type: 'image'; src: string; alt: string; caption?: string }
  | { type: 'hr' };

export interface ReaderArticle {
  url: string;
  hostname: string;
  siteName: string;
  title: string;
  byline: string | null;
  publishedAt: string | null;
  excerpt: string | null;
  leadImage: string | null;
  readingTimeMin: number;
  charCount: number;
  wordCount: number;
  blocks: ReaderBlock[];
}

const NOISE_SELECTORS = [
  'script',
  'style',
  'noscript',
  'template',
  'iframe',
  'object',
  'embed',
  'form',
  'input',
  'button',
  'select',
  'textarea',
  'svg',
  'canvas',
  'video',
  'audio',
  'picture source',
  'nav',
  'footer',
  'aside',
  '[role="banner"]',
  '[role="navigation"]',
  '[role="complementary"]',
  '[role="contentinfo"]',
  '[role="dialog"]',
  '[aria-hidden="true"]',
  '.advertisement',
  '.ad-container',
  '.ad-banner',
  '.ad-slot',
  '.ads',
  '.cookie-banner',
  '.cookie-consent',
  '.newsletter',
  '.share-buttons',
  '.social-share',
  '.related-posts',
  '.recommended',
  '.comments',
  '#comments',
  '.comment-list',
  '.sidebar',
  '#sidebar',
  '.breadcrumb',
  '.breadcrumbs',
  '.toc',
  '.table-of-contents',
].join(',');

const CANDIDATE_SELECTORS = 'article, main, [role="main"], .post-content, .article-body, .entry-content, .markdown-body, .md-content, section, div';
const MAX_BLOCKS = 450;
const MAX_RUNS_PER_BLOCK = 180;
const MAX_LIST_ITEMS = 120;

function normalizeWhitespace(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

function resolveSafeHttpUrl(raw: string | undefined, baseUrl: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('javascript:') || trimmed.startsWith('#')) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return null;
    resolved.hash = '';
    return resolved.href;
  } catch {
    return null;
  }
}

export function buildReaderImageProxyUrl(absUrl: string): string {
  return `/api/reader/image?url=${encodeURIComponent(absUrl)}`;
}

function pickBestImageSrc($: cheerio.CheerioAPI, el: Element, baseUrl: string): string | null {
  const $img = $(el);
  const candidates: Array<string | undefined> = [
    $img.attr('data-src'),
    $img.attr('data-original'),
    $img.attr('data-lazy-src'),
    $img.attr('src'),
  ];

  const srcset = $img.attr('data-srcset') || $img.attr('srcset');
  if (srcset) {
    const first = srcset.split(',')[0]?.trim().split(/\s+/)[0];
    if (first) candidates.unshift(first);
  }

  for (const raw of candidates) {
    const resolved = resolveSafeHttpUrl(raw, baseUrl);
    if (resolved) return resolved;
  }
  return null;
}

function isLikelyIconOrTrackingPixel($img: cheerio.Cheerio<Element>, rawUrl: string): boolean {
  const lower = rawUrl.toLowerCase();
  if (/(sprite|spacer|pixel|tracking|beacon|1x1|blank\.gif|gravatar\.com\/avatar)/i.test(lower)) {
    return true;
  }
  const wAttr = $img.attr('width');
  const hAttr = $img.attr('height');
  const w = wAttr ? Number.parseInt(wAttr, 10) : NaN;
  const h = hAttr ? Number.parseInt(hAttr, 10) : NaN;
  if ((Number.isFinite(w) && w > 0 && w <= 24) || (Number.isFinite(h) && h > 0 && h <= 24)) {
    return true;
  }
  return false;
}

function extractInlineRuns(
  $: cheerio.CheerioAPI,
  node: Element,
  baseUrl: string
): ReaderRun[] {
  const runs: ReaderRun[] = [];

  const pushText = (type: 'text' | 'strong' | 'em' | 'code', text: string) => {
    if (runs.length >= MAX_RUNS_PER_BLOCK) return;
    if (!text) return;
    const prev = runs[runs.length - 1];
    if (prev && prev.type === type && type !== 'code') {
      prev.text += text;
      return;
    }
    runs.push({ type, text });
  };

  const walk = (current: AnyNode, activeTag?: 'strong' | 'em' | 'code', activeHref?: string) => {
    if (runs.length >= MAX_RUNS_PER_BLOCK) return;
    if (current.type === 'text') {
      const cleaned = current.data.replace(/\s+/g, ' ');
      if (!cleaned) return;
      if (activeHref) {
        if (runs.length > 0) {
          const prev = runs[runs.length - 1];
          if (prev.type === 'link' && prev.href === activeHref) {
            prev.text += cleaned;
            return;
          }
        }
        runs.push({ type: 'link', text: cleaned, href: activeHref });
      } else {
        pushText(activeTag ?? 'text', cleaned);
      }
      return;
    }

    if (current.type !== 'tag') return;
    const tag = current.name.toLowerCase();
    if (tag === 'script' || tag === 'style' || tag === 'svg' || tag === 'button') return;
    if (tag === 'br') {
      pushText('text', ' ');
      return;
    }

    let nextTag = activeTag;
    let nextHref = activeHref;
    if (tag === 'strong' || tag === 'b') nextTag = 'strong';
    else if (tag === 'em' || tag === 'i') nextTag = 'em';
    else if (tag === 'code' || tag === 'kbd' || tag === 'samp') nextTag = 'code';
    else if (tag === 'a') {
      const href = resolveSafeHttpUrl(current.attribs?.href, baseUrl);
      if (href) nextHref = href;
    }

    for (const child of current.children || []) {
      walk(child, nextTag, nextHref);
    }
  };

  for (const child of node.children || []) {
    walk(child);
  }

  // Trim leading/trailing whitespace cleanly across boundary runs
  while (runs.length > 0) {
    const first = runs[0];
    first.text = first.text.replace(/^\s+/, '');
    if (first.text.length === 0) runs.shift();
    else break;
  }
  while (runs.length > 0) {
    const last = runs[runs.length - 1];
    last.text = last.text.replace(/\s+$/, '');
    if (last.text.length === 0) runs.pop();
    else break;
  }
  return runs;
}

function estimateReadingTime(fullText: string): {
  readingTimeMin: number;
  charCount: number;
  wordCount: number;
} {
  const cjkChars = (fullText.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) || []).length;
  const nonCjkText = fullText.replace(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g, ' ');
  const latinWords = nonCjkText
    .split(/\s+/)
    .filter((w) => /[a-zA-Z0-9]/.test(w)).length;

  const charCount = normalizeWhitespace(fullText).length;
  const minutes = cjkChars / 500 + latinWords / 220;
  return {
    readingTimeMin: Math.max(1, Math.round(minutes)),
    charCount,
    wordCount: latinWords,
  };
}

function scoreContainer($: cheerio.CheerioAPI, el: Element): number {
  const $el = $(el);
  const tag = el.name.toLowerCase();

  let score = 0;
  if (tag === 'article') score += 40;
  else if (tag === 'main' || $el.attr('role') === 'main') score += 32;
  else if (tag === 'section') score += 8;

  const idAndClass = `${$el.attr('id') || ''} ${$el.attr('class') || ''}`.toLowerCase();
  if (/(article|post|entry|story|content|main|body|markdown|prose|wiki)/i.test(idAndClass)) {
    score += 18;
  }
  if (/(comment|sidebar|footer|header|menu|nav|widget|modal|cookie|share|related|promo|advert)/i.test(idAndClass)) {
    score -= 40;
  }

  const paragraphs = $el.find('p');
  let pTextLen = 0;
  let punctuationCount = 0;
  paragraphs.each((_i, p) => {
    const t = normalizeWhitespace($(p).text());
    if (t.length < 20) return;
    pTextLen += t.length;
    punctuationCount += (t.match(/[。、！？.,;!?]/g) || []).length;
  });

  const text = normalizeWhitespace($el.text());
  if (text.length < 80) return -100;

  let linkTextLen = 0;
  $el.find('a').each((_i, a) => {
    linkTextLen += normalizeWhitespace($(a).text()).length;
  });
  const linkDensity = text.length > 0 ? linkTextLen / text.length : 1;

  // Strongly penalize link-heavy navigation blocks
  if (linkDensity > 0.6) score -= 50;
  else if (linkDensity > 0.4) score -= 20;

  score += Math.min(pTextLen / 28, 120);
  score += Math.min(punctuationCount * 1.4, 60);
  score += Math.min($el.find('h2, h3').length * 6, 30);
  score += Math.min($el.find('pre').length * 8, 24);

  // Fallback score for pages using <div>/<li> prose instead of <p>
  if (pTextLen === 0) {
    score += Math.min(text.length / 80, 45) * (1 - linkDensity);
  }

  return score;
}

function normalizeTitleForDedup(title: string): string {
  return title.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function extractReadableArticle(html: string, finalUrl: string): ReaderArticle {
  const $ = cheerio.load(html);
  const parsedUrl = new URL(finalUrl);
  const hostname = parsedUrl.hostname.replace(/^www\./i, '');

  const metaContent = (selectors: string[]): string | null => {
    for (const sel of selectors) {
      const val = $(sel).first().attr('content') || $(sel).first().text();
      const cleaned = normalizeWhitespace(val || '');
      if (cleaned) return cleaned;
    }
    return null;
  };

  const rawTitle =
    metaContent([
      'meta[property="og:title"]',
      'meta[name="twitter:title"]',
      'h1',
      'title',
    ]) || hostname;

  const siteName =
    metaContent(['meta[property="og:site_name"]', 'meta[name="application-name"]']) || hostname;
  const byline = metaContent([
    'meta[name="author"]',
    'meta[property="article:author"]',
    '[rel="author"]',
    '.byline',
    '.author-name',
  ]);
  const publishedAt = metaContent([
    'meta[property="article:published_time"]',
    'meta[name="pubdate"]',
    'meta[name="publish-date"]',
    'time[datetime]',
  ])
    ? $(
        'meta[property="article:published_time"], meta[name="pubdate"], meta[name="publish-date"]'
      )
        .first()
        .attr('content') ||
      $('time[datetime]').first().attr('datetime') ||
      metaContent(['time'])
    : null;
  const excerpt = metaContent([
    'meta[property="og:description"]',
    'meta[name="description"]',
    'meta[name="twitter:description"]',
  ]);
  const rawLeadImage = resolveSafeHttpUrl(
    $('meta[property="og:image"]').first().attr('content') ||
      $('meta[name="twitter:image"]').first().attr('content'),
    finalUrl
  );

  // Strip non-content noise before scoring candidates
  $(NOISE_SELECTORS).remove();

  // Pick the highest scoring content root
  let bestEl: Element | null = null;
  let bestScore = -Infinity;

  $(CANDIDATE_SELECTORS).each((_idx, el) => {
    const score = scoreContainer($, el);
    if (score > bestScore) {
      bestScore = score;
      bestEl = el;
    }
  });

  const root = bestEl ? $(bestEl) : $('body');
  const blocks: ReaderBlock[] = [];
  const seenImageUrls = new Set<string>();
  const normalizedTitle = normalizeTitleForDedup(rawTitle);
  let textAccumulator = `${rawTitle} `;
  let skippedDuplicateTitle = false;

  const emitImage = (imgEl: Element, caption?: string) => {
    if (blocks.length >= MAX_BLOCKS) return;
    const absSrc = pickBestImageSrc($, imgEl, finalUrl);
    if (!absSrc || seenImageUrls.has(absSrc)) return;
    const $img = $(imgEl);
    if (isLikelyIconOrTrackingPixel($img, absSrc)) return;
    seenImageUrls.add(absSrc);
    blocks.push({
      type: 'image',
      src: buildReaderImageProxyUrl(absSrc),
      alt: normalizeWhitespace($img.attr('alt') || ''),
      caption: caption ? normalizeWhitespace(caption) : undefined,
    });
  };

  const walkBlock = (el: Element, depth = 0) => {
    if (blocks.length >= MAX_BLOCKS || depth > 24) return;
    const tag = el.name.toLowerCase();

    if (tag === 'hr') {
      if (blocks.length > 0 && blocks[blocks.length - 1].type !== 'hr') {
        blocks.push({ type: 'hr' });
      }
      return;
    }

    if (/^h[1-4]$/.test(tag)) {
      const headingText = normalizeWhitespace($(el).text());
      if (!headingText) return;
      // Avoid repeating the article headline as the very first H1 block
      if (
        tag === 'h1' &&
        !skippedDuplicateTitle &&
        blocks.length === 0 &&
        normalizeTitleForDedup(headingText) === normalizedTitle
      ) {
        skippedDuplicateTitle = true;
        return;
      }
      const level = Number.parseInt(tag[1], 10) as 1 | 2 | 3 | 4;
      blocks.push({ type: 'heading', level, text: headingText });
      textAccumulator += `${headingText} `;
      return;
    }

    if (tag === 'p') {
      const runs = extractInlineRuns($, el, finalUrl);
      const joined = normalizeWhitespace(runs.map((r) => r.text).join(''));
      if (joined.length > 0) {
        blocks.push({ type: 'paragraph', runs });
        textAccumulator += `${joined} `;
      }
      // Preserve meaningful inline images inside paragraphs
      $(el)
        .find('img')
        .each((_i, img) => emitImage(img));
      return;
    }

    if (tag === 'blockquote') {
      const qt = normalizeWhitespace($(el).text());
      if (qt.length > 0) {
        blocks.push({ type: 'blockquote', text: qt });
        textAccumulator += `${qt} `;
      }
      return;
    }

    if (tag === 'pre') {
      const codeEl = $(el).find('code').first();
      const rawCode = (codeEl.length ? codeEl.text() : $(el).text()).replace(/\n{3,}/g, '\n\n').trimEnd();
      if (!rawCode.trim()) return;
      const cls = codeEl.attr('class') || $(el).attr('class') || '';
      const langMatch = cls.match(/language-([a-zA-Z0-9_+-]+)/);
      blocks.push({
        type: 'code',
        text: rawCode.slice(0, 16_000),
        lang: langMatch ? langMatch[1] : undefined,
      });
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      const items: ReaderRun[][] = [];
      $(el)
        .children('li')
        .slice(0, MAX_LIST_ITEMS)
        .each((_i, li) => {
          const runs = extractInlineRuns($, li, finalUrl);
          const joined = normalizeWhitespace(runs.map((r) => r.text).join(''));
          if (joined.length > 0) {
            items.push(runs);
            textAccumulator += `${joined} `;
          }
        });
      if (items.length > 0) {
        blocks.push({ type: 'list', ordered: tag === 'ol', items });
      }
      return;
    }

    if (tag === 'figure') {
      const img = $(el).find('img').first()[0];
      const caption = normalizeWhitespace($(el).find('figcaption').first().text());
      if (img) {
        emitImage(img, caption || undefined);
      }
      return;
    }

    if (tag === 'img') {
      emitImage(el);
      return;
    }

    if (tag === 'table') {
      // Flatten compact readable rows into structured paragraphs instead of broken wide layouts
      $(el)
        .find('tr')
        .slice(0, 60)
        .each((_i, tr) => {
          const cells: string[] = [];
          $(tr)
            .find('th, td')
            .each((_j, cell) => {
              const t = normalizeWhitespace($(cell).text());
              if (t) cells.push(t);
            });
          if (cells.length > 0) {
            const line = cells.join(' · ');
            blocks.push({ type: 'paragraph', runs: [{ type: 'text', text: line }] });
            textAccumulator += `${line} `;
          }
        });
      return;
    }

    for (const child of el.children || []) {
      if (child.type === 'tag') {
        walkBlock(child, depth + 1);
      }
    }
  };

  root.children().each((_i, child) => {
    if (child.type === 'tag') {
      walkBlock(child, 0);
    }
  });

  // Fallback: if container extraction yielded very little, try all body paragraphs
  if (blocks.length === 0) {
    $('body p').each((_i, p) => {
      if (blocks.length >= MAX_BLOCKS) return;
      const runs = extractInlineRuns($, p, finalUrl);
      const joined = normalizeWhitespace(runs.map((r) => r.text).join(''));
      if (joined.length >= 25) {
        blocks.push({ type: 'paragraph', runs });
        textAccumulator += `${joined} `;
      }
    });
  }

  const leadImage =
    rawLeadImage && !seenImageUrls.has(rawLeadImage)
      ? buildReaderImageProxyUrl(rawLeadImage)
      : null;

  const { readingTimeMin, charCount, wordCount } = estimateReadingTime(textAccumulator);

  return {
    url: finalUrl,
    hostname,
    siteName,
    title: rawTitle,
    byline,
    publishedAt,
    excerpt,
    leadImage,
    readingTimeMin,
    charCount,
    wordCount,
    blocks,
  };
}
