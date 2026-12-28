import {
  AlertCircle,
  BookOpen,
  Clock,
  ExternalLink,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { type MouseEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchReaderArticle,
  loadReaderPrefs,
  type ReaderArticle,
  type ReaderBlock,
  type ReaderPreferences,
  type ReaderRun,
  type ReaderTheme,
  saveReaderPrefs,
} from '../core/readerClient';
import { type UiLang, useUiLang } from '../core/uiLang';

interface ReaderViewportProps {
  url: string;
  isActive: boolean;
  useChromeTopInset?: boolean;
  reloadKey?: number;
  onArticleLoaded?: (article: ReaderArticle) => void;
  onLoadingChange?: (isLoading: boolean) => void;
  onOpenLink?: (url: string, options?: { newTab?: boolean }) => void;
  onOpenOriginal?: (url: string) => void;
}

const THEME_STYLES: Record<
  ReaderTheme,
  {
    root: string;
    muted: string;
    border: string;
    codeBg: string;
    quoteBorder: string;
    link: string;
    heading: string;
    bar: string;
    barActive: string;
    barMuted: string;
  }
> = {
  obsidian: {
    root: 'bg-[#0b0b0e] text-[#e8e8ec]',
    muted: 'text-white/55',
    border: 'border-white/[0.10]',
    codeBg: 'bg-white/[0.06] border-white/[0.10] text-zinc-100',
    quoteBorder: 'border-white/30 text-white/75',
    link: 'text-teal-300 decoration-teal-300/40 hover:decoration-teal-200',
    heading: 'text-white',
    bar: 'border-white/[0.14] bg-neutral-950/78 text-white',
    barActive: 'bg-white/[0.18] text-white',
    barMuted: 'text-white/65 hover:bg-white/[0.10] hover:text-white',
  },
  sepia: {
    root: 'bg-[#1a1612] text-[#e8dfd2]',
    muted: 'text-[#b5a795]',
    border: 'border-[#e8dfd2]/12',
    codeBg: 'bg-[#2a231c] border-[#e8dfd2]/12 text-[#f0e6d8]',
    quoteBorder: 'border-[#c8b294]/45 text-[#d7cab9]',
    link: 'text-amber-300 decoration-amber-300/40 hover:decoration-amber-200',
    heading: 'text-[#f6efe5]',
    bar: 'border-[#e8dfd2]/16 bg-[#17130f]/82 text-[#f3ebdf]',
    barActive: 'bg-[#e8dfd2]/18 text-[#fff9f0]',
    barMuted: 'text-[#cbbca8] hover:bg-[#e8dfd2]/10 hover:text-[#fff9f0]',
  },
  paper: {
    root: 'bg-[#f4f1ea] text-[#1f1e1b]',
    muted: 'text-[#666157]',
    border: 'border-black/10',
    codeBg: 'bg-black/[0.05] border-black/10 text-[#1a1917]',
    quoteBorder: 'border-black/25 text-[#433f38]',
    link: 'text-teal-700 decoration-teal-700/35 hover:decoration-teal-700',
    heading: 'text-[#121110]',
    bar: 'border-black/12 bg-white/82 text-[#1f1e1b]',
    barActive: 'bg-black/12 text-[#121110]',
    barMuted: 'text-[#555048] hover:bg-black/[0.07] hover:text-[#121110]',
  },
};

function formatDate(raw: string | null, lang: UiLang): string | null {
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return raw.length <= 28 ? raw : null;
  }
  return parsed.toLocaleDateString(lang === 'ja' ? 'ja-JP' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function ReaderViewport({
  url,
  isActive,
  useChromeTopInset = true,
  reloadKey = 0,
  onArticleLoaded,
  onLoadingChange,
  onOpenLink,
  onOpenOriginal,
}: ReaderViewportProps) {
  const [lang] = useUiLang();
  const isJa = lang === 'ja';
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [article, setArticle] = useState<ReaderArticle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<ReaderPreferences>(() => loadReaderPrefs());
  const [scrollPct, setScrollPct] = useState(0);
  const [localReload, setLocalReload] = useState(0);

  const onArticleLoadedRef = useRef(onArticleLoaded);
  onArticleLoadedRef.current = onArticleLoaded;
  const onLoadingChangeRef = useRef(onLoadingChange);
  onLoadingChangeRef.current = onLoadingChange;

  const updatePrefs = useCallback((patch: Partial<ReaderPreferences>) => {
    setPrefs((prev) => {
      const next: ReaderPreferences = {
        theme: patch.theme ?? prev.theme,
        fontSize:
          patch.fontSize !== undefined
            ? Math.min(22, Math.max(13, Math.round(patch.fontSize)))
            : prev.fontSize,
      };
      saveReaderPrefs(next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setScrollPct(0);
    onLoadingChangeRef.current?.(true);

    fetchReaderArticle(url, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setArticle(loaded);
        setLoading(false);
        onLoadingChangeRef.current?.(false);
        onArticleLoadedRef.current?.(loaded);
        if (scrollRef.current) scrollRef.current.scrollTop = 0;
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setArticle(null);
        setError(
          err instanceof Error
            ? err.message
            : isJa
              ? '記事の読み込みに失敗しました。'
              : 'Failed to load article.'
        );
        setLoading(false);
        onLoadingChangeRef.current?.(false);
      });

    return () => {
      controller.abort();
    };
  }, [localReload, reloadKey, url]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    if (max <= 0) {
      setScrollPct(0);
      return;
    }
    setScrollPct(Math.min(100, Math.max(0, (el.scrollTop / max) * 100)));
  }, []);

  const handleLinkClick = (ev: MouseEvent<HTMLAnchorElement>, href: string) => {
    ev.preventDefault();
    onOpenLink?.(href, { newTab: ev.metaKey || ev.ctrlKey });
  };

  const t = THEME_STYLES[prefs.theme];

  const renderRuns = (runs: ReaderRun[]) =>
    runs.map((run, idx) => {
      if (run.type === 'strong') {
        return <strong key={idx} className="font-semibold">{run.text}</strong>;
      }
      if (run.type === 'em') {
        return <em key={idx} className="italic">{run.text}</em>;
      }
      if (run.type === 'code') {
        return (
          <code
            key={idx}
            className={`rounded-md border px-1.5 py-0.5 font-mono text-[0.86em] ${t.codeBg}`}
          >
            {run.text}
          </code>
        );
      }
      if (run.type === 'link') {
        return (
          <a
            key={idx}
            href={run.href}
            onClick={(ev) => handleLinkClick(ev, run.href)}
            className={`underline underline-offset-4 transition-colors ${t.link}`}
          >
            {run.text}
          </a>
        );
      }
      return <span key={idx}>{run.text}</span>;
    });

  const renderBlock = (block: ReaderBlock, idx: number) => {
    switch (block.type) {
      case 'heading': {
        const sizeClass =
          block.level === 1
            ? 'mt-9 mb-3 text-[1.55em] font-semibold leading-snug tracking-tight'
            : block.level === 2
              ? 'mt-8 mb-3 text-[1.32em] font-semibold leading-snug tracking-tight'
              : block.level === 3
                ? 'mt-6 mb-2 text-[1.12em] font-semibold leading-snug'
                : 'mt-5 mb-2 text-[1em] font-semibold leading-snug';
        return (
          <h2 key={idx} className={`${sizeClass} ${t.heading}`}>
            {block.text}
          </h2>
        );
      }
      case 'paragraph':
        return (
          <p key={idx} className="my-4 leading-[1.82] break-words">
            {renderRuns(block.runs)}
          </p>
        );
      case 'blockquote':
        return (
          <blockquote
            key={idx}
            className={`my-5 border-l-2 pl-4 italic leading-[1.75] ${t.quoteBorder}`}
          >
            {block.text}
          </blockquote>
        );
      case 'code':
        return (
          <pre
            key={idx}
            className={`my-5 overflow-x-auto rounded-xl border p-4 font-mono text-[0.82em] leading-relaxed ${t.codeBg}`}
          >
            <code>{block.text}</code>
          </pre>
        );
      case 'list': {
        const ListTag = block.ordered ? 'ol' : 'ul';
        return (
          <ListTag
            key={idx}
            className={`my-4 space-y-1.5 pl-6 leading-[1.78] ${
              block.ordered ? 'list-decimal' : 'list-disc'
            }`}
          >
            {block.items.map((runs, liIdx) => (
              <li key={liIdx}>{renderRuns(runs)}</li>
            ))}
          </ListTag>
        );
      }
      case 'image':
        return (
          <figure key={idx} className="my-6">
            <img
              src={block.src}
              alt={block.alt}
              loading="lazy"
              referrerPolicy="no-referrer"
              className={`mx-auto max-h-[540px] w-auto max-w-full rounded-xl border object-contain ${t.border}`}
            />
            {block.caption && (
              <figcaption className={`mt-2 text-center text-[0.8em] ${t.muted}`}>
                {block.caption}
              </figcaption>
            )}
          </figure>
        );
      case 'hr':
        return <hr key={idx} className={`my-8 border-t ${t.border}`} />;
      default:
        return null;
    }
  };

  const formattedDate = article ? formatDate(article.publishedAt, lang) : null;

  return (
    <div
      className={`relative h-full w-full flex-1 flex-col overflow-hidden transition-colors duration-200 ${t.root} ${
        isActive ? 'flex' : 'hidden'
      }`}
    >
      {/* Subtle reading progress indicator tucked directly beneath the 72px glass bar */}
      {!loading && article && scrollPct > 0 && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute right-0 left-0 z-20 h-[2px] bg-transparent ${
            useChromeTopInset ? 'top-[72px]' : 'top-0'
          }`}
        >
          <div
            className="h-full bg-teal-300/80 transition-[width] duration-100"
            style={{ width: `${scrollPct}%` }}
          />
        </div>
      )}

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className={`h-full w-full flex-1 overflow-y-auto px-5 pb-28 sm:px-8 ${
          useChromeTopInset ? 'pt-[100px]' : 'pt-7'
        }`}
      >
        {loading && (
          <div className={`mx-auto flex max-w-[680px] flex-col items-center justify-center gap-3 py-28 text-xs ${t.muted}`}>
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            <span>{isJa ? '本文を抽出しています...' : 'Extracting article...'}</span>
          </div>
        )}

        {!loading && error && (
          <div className="mx-auto mt-10 max-w-[520px] px-1">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <h2 className={`text-sm font-semibold ${t.heading}`}>
                  {isJa ? 'Readerモードで開けませんでした' : 'Could not open in Reader mode'}
                </h2>
                <p className={`mt-1.5 text-xs leading-relaxed ${t.muted}`}>{error}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setLocalReload((n) => n + 1)}
                    className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${t.barMuted}`}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isJa ? '再試行' : 'Retry'}</span>
                  </button>
                  {onOpenOriginal && (
                    <button
                      type="button"
                      onClick={() => onOpenOriginal(url)}
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-neutral-950 transition-colors hover:bg-white/90"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isJa ? 'SyrEngineで開く' : 'Open in SyrEngine'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {!loading && article && (
          <article
            className="mx-auto max-w-[700px]"
            style={{ fontSize: `${prefs.fontSize}px` }}
          >
            <header className={`mb-7 border-b pb-6 ${t.border}`}>
              <div className={`mb-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] ${t.muted}`}>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <BookOpen className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                  <span>{article.siteName}</span>
                </span>
                {article.byline && <span>· {article.byline}</span>}
                {formattedDate && <span>· {formattedDate}</span>}
                <span className="inline-flex items-center gap-1">
                  · <Clock className="h-3 w-3 opacity-80" aria-hidden="true" />
                  {isJa ? `約${article.readingTimeMin}分` : `${article.readingTimeMin} min read`}
                </span>
              </div>

              <h1 className={`text-[1.72em] font-semibold leading-[1.3] tracking-tight ${t.heading}`}>
                {article.title}
              </h1>

              {article.excerpt && (
                <p className={`mt-3 text-[0.94em] leading-relaxed ${t.muted}`}>
                  {article.excerpt}
                </p>
              )}

              {article.leadImage && (
                <img
                  src={article.leadImage}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className={`mt-5 max-h-[420px] w-full rounded-xl border object-cover ${t.border}`}
                />
              )}
            </header>

            <div>{article.blocks.map((block, idx) => renderBlock(block, idx))}</div>

            <footer className={`mt-12 flex flex-wrap items-center justify-between gap-3 border-t pt-5 text-xs ${t.border} ${t.muted}`}>
              <span className="truncate font-mono">{article.hostname}</span>
              {onOpenOriginal && (
                <button
                  type="button"
                  onClick={() => onOpenOriginal(article.url)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium transition-colors ${t.border} ${t.barMuted}`}
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isJa ? '元のページを開く' : 'Open original page'}</span>
                </button>
              )}
            </footer>
          </article>
        )}
      </div>

      {/* Compact floating typography toolbar */}
      <div
        className={`absolute right-3 bottom-3 z-20 flex items-center gap-1 rounded-lg border p-1 shadow-[0_8px_24px_rgba(0,0,0,0.4)] backdrop-blur-xl backdrop-saturate-150 ${t.bar}`}
      >
        <div role="group" aria-label="Reader theme" className="flex items-center gap-0.5 pr-1">
          {(['obsidian', 'sepia', 'paper'] as const).map((themeId) => {
            const active = prefs.theme === themeId;
            const swatch =
              themeId === 'obsidian'
                ? 'bg-[#121216] border-white/35'
                : themeId === 'sepia'
                  ? 'bg-[#3d3124] border-amber-200/45'
                  : 'bg-[#f4f1ea] border-black/30';
            return (
              <button
                key={themeId}
                type="button"
                aria-pressed={active}
                title={`Theme: ${themeId}`}
                onClick={() => updatePrefs({ theme: themeId })}
                className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-colors ${
                  active ? t.barActive : t.barMuted
                }`}
              >
                <span className={`h-3 w-3 rounded-full border ${swatch}`} />
              </button>
            );
          })}
        </div>

        <span aria-hidden="true" className={`h-4 w-px ${prefs.theme === 'paper' ? 'bg-black/12' : 'bg-white/12'}`} />

        <button
          type="button"
          onClick={() => updatePrefs({ fontSize: prefs.fontSize - 1 })}
          disabled={prefs.fontSize <= 13}
          aria-label="Decrease font size"
          title="Smaller text"
          className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-md disabled:cursor-not-allowed disabled:opacity-35 ${t.barMuted}`}
        >
          <Minus className="h-3 w-3" />
        </button>
        <span className="min-w-[26px] text-center font-mono text-[10.5px] tabular-nums opacity-80">
          {prefs.fontSize}
        </span>
        <button
          type="button"
          onClick={() => updatePrefs({ fontSize: prefs.fontSize + 1 })}
          disabled={prefs.fontSize >= 22}
          aria-label="Increase font size"
          title="Larger text"
          className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-md disabled:cursor-not-allowed disabled:opacity-35 ${t.barMuted}`}
        >
          <Plus className="h-3 w-3" />
        </button>

        {onOpenOriginal && url && (
          <>
            <span aria-hidden="true" className={`h-4 w-px ${prefs.theme === 'paper' ? 'bg-black/12' : 'bg-white/12'}`} />
            <button
              type="button"
              onClick={() => onOpenOriginal(url)}
              title="Open original page in SyrEngine"
              aria-label="Open original page"
              className={`flex h-6 cursor-pointer items-center gap-1 rounded-md px-2 text-[10.5px] font-medium ${t.barMuted}`}
            >
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
              <span className="hidden sm:inline">Original</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
