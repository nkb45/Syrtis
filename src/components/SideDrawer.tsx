import { Clock, Search, Star, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BookmarkItem, HistoryItem } from '../core/types';
import { useUiLang } from '../core/uiLang';

const DRAWER_CLOSE_MS = 150;

interface SideDrawerProps {
  isOpen: boolean;
  isSolidChrome?: boolean;
  bookmarks: BookmarkItem[];
  history: HistoryItem[];
  onClose: () => void;
  onNavigate: (url: string) => void;
  onDeleteBookmark: (id: number) => void;
  onDeleteHistory: (id: number) => void;
  onClearHistory: () => void;
}

function formatVisitedAt(ts: number): string {
  try {
    const date = new Date(ts);
    const now = new Date();
    const isToday =
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate();
    if (isToday) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return date.toLocaleDateString([], { month: 'numeric', day: 'numeric' });
  } catch {
    return '';
  }
}

function getDisplayHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname || rawUrl;
  } catch {
    return rawUrl;
  }
}

export function SideDrawer({
  isOpen,
  isSolidChrome = false,
  bookmarks,
  history,
  onClose,
  onNavigate,
  onDeleteBookmark,
  onDeleteHistory,
  onClearHistory,
}: SideDrawerProps) {
  const [lang] = useUiLang();
  const isJa = lang === 'ja';
  const [section, setSection] = useState<'bookmarks' | 'history'>('bookmarks');
  const [query, setQuery] = useState('');
  const [rendered, setRendered] = useState(isOpen);
  const [closing, setClosing] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (isOpen) {
      setClosing(false);
      setRendered(true);
      return;
    }
    if (!rendered) return;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      setClosing(false);
      setRendered(false);
      return;
    }
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
      closeTimerRef.current = null;
    }, DRAWER_CLOSE_MS);
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [isOpen, rendered]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredBookmarks = useMemo(() => {
    if (!normalizedQuery) return bookmarks;
    return bookmarks.filter(
      (item) =>
        item.title.toLowerCase().includes(normalizedQuery) ||
        item.url.toLowerCase().includes(normalizedQuery)
    );
  }, [bookmarks, normalizedQuery]);

  const filteredHistory = useMemo(() => {
    if (!normalizedQuery) return history;
    return history.filter(
      (item) =>
        item.title.toLowerCase().includes(normalizedQuery) ||
        item.url.toLowerCase().includes(normalizedQuery)
    );
  }, [history, normalizedQuery]);

  if (!rendered) return null;

  return (
    <aside
      aria-label="Bookmarks and history"
      className={`absolute ${
        isSolidChrome ? 'top-0' : 'top-[var(--chrome-top-height,72px)]'
      } right-0 bottom-0 z-30 flex w-[min(85vw,276px)] flex-col border-l border-white/[0.14] bg-neutral-950/84 text-white shadow-[-14px_0_40px_rgba(0,0,0,0.48),inset_1px_0_0_rgba(255,255,255,0.08)] backdrop-blur-2xl backdrop-saturate-150 md:w-[272px] ${
        closing ? 'drawer-panel-exit pointer-events-none' : 'drawer-panel-enter'
      }`}
    >
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-white/[0.12] px-3">
        <div className="flex h-full items-center gap-3.5">
          <button
            type="button"
            onClick={() => setSection('bookmarks')}
            className={`flex h-full shrink-0 cursor-pointer items-center gap-1.5 border-b text-[11.5px] whitespace-nowrap focus-visible:outline-none ${
              section === 'bookmarks'
                ? 'border-white font-medium text-white'
                : 'border-transparent text-white/55 hover:text-white'
            }`}
          >
            <Star className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isJa ? 'ブックマーク' : 'Bookmarks'}</span>
            <span className="font-mono text-[10.5px] tabular-nums text-white/45">
              {bookmarks.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSection('history')}
            className={`flex h-full shrink-0 cursor-pointer items-center gap-1.5 border-b text-[11.5px] whitespace-nowrap focus-visible:outline-none ${
              section === 'history'
                ? 'border-white font-medium text-white'
                : 'border-transparent text-white/55 hover:text-white'
            }`}
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isJa ? '履歴' : 'History'}</span>
            <span className="font-mono text-[10.5px] tabular-nums text-white/45">
              {history.length}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={isJa ? 'サイドバーを閉じる' : 'Close sidebar'}
          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-white/60 hover:bg-white/12 hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-2 border-b border-white/[0.08] px-3 py-2.5">
        <div className="flex h-7 flex-1 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.06] px-2.5 focus-within:border-white/30">
          <Search className="h-3.5 w-3.5 shrink-0 text-white/45" aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              section === 'bookmarks'
                ? isJa
                  ? 'ブックマークを検索...'
                  : 'Filter bookmarks...'
                : isJa
                  ? '履歴を検索...'
                  : 'Filter history...'
            }
            className="h-full min-w-0 flex-1 bg-transparent text-[11.5px] text-white placeholder:text-white/40 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={isJa ? '検索をクリア' : 'Clear filter'}
              className="flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-md text-white/45 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
        {section === 'history' && history.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="shrink-0 cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium text-white/60 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60"
          >
            {isJa ? '消去' : 'Clear'}
          </button>
        )}
      </div>

      {section === 'bookmarks' ? (
        <div className="flex-1 overflow-y-auto">
          {filteredBookmarks.length === 0 ? (
            <p className="px-4 py-8 text-center text-[11.5px] text-white/45">
              {normalizedQuery
                ? isJa
                  ? '一致する項目がありません'
                  : 'No matches'
                : isJa
                  ? 'ブックマークはまだありません'
                  : 'No bookmarks yet'}
            </p>
          ) : (
            <ul className="divide-y divide-white/[0.06]">
              {filteredBookmarks.map((bm) => (
                <li
                  key={bm.id}
                  className="group flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-white/[0.06]"
                >
                  <button
                    type="button"
                    onClick={() => onNavigate(bm.url)}
                    className="min-w-0 flex-1 cursor-pointer text-left focus-visible:outline-none"
                    title={bm.url}
                  >
                    <div className="truncate text-[12px] font-medium text-white/92">
                      {bm.title}
                    </div>
                    <div className="truncate font-mono text-[10.5px] text-white/45">
                      {getDisplayHost(bm.url)}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteBookmark(bm.id)}
                    aria-label={`Delete bookmark ${bm.title}`}
                    className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-white/45 opacity-60 hover:bg-white/12 hover:text-white group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto">
          {filteredHistory.length === 0 ? (
            <p className="px-4 py-8 text-center text-[11.5px] text-white/45">
              {normalizedQuery
                ? isJa
                  ? '一致する項目がありません'
                  : 'No matches'
                : isJa
                  ? '履歴はまだありません'
                  : 'No history yet'}
            </p>
          ) : (
            <ul className="divide-y divide-white/[0.06]">
              {filteredHistory.map((item) => (
                <li
                  key={item.id}
                  className="group flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-white/[0.06]"
                >
                  <button
                    type="button"
                    onClick={() => onNavigate(item.url)}
                    className="min-w-0 flex-1 cursor-pointer text-left focus-visible:outline-none"
                    title={item.url}
                  >
                    <div className="truncate text-[12px] font-medium text-white/92">
                      {item.title}
                    </div>
                    <div className="flex items-center gap-1.5 truncate font-mono text-[10.5px] text-white/45">
                      <span className="shrink-0 tabular-nums">{formatVisitedAt(item.visitedAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{getDisplayHost(item.url)}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteHistory(item.id)}
                    aria-label={`Delete history ${item.title}`}
                    className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-white/45 opacity-60 hover:bg-white/12 hover:text-white group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </aside>
  );
}
