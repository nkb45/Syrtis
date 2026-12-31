import { Globe, Play, Plus, Search, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { HeadlessRenderMode } from '../core/headlessClient';
import { computeLiveTabPreview, type LiveTabPreviewState } from '../core/tabPreview';
import type { BrowserTab, ProxyMode } from '../core/types';
import { useUiLang } from '../core/uiLang';
import { isSearchUrl, parseSearchUrl } from '../core/urlUtils';
import { buildYouTubeThumbnailUrl, extractYouTubeVideoId, isYouTubeUrl } from '../core/youtubeUtils';

export type AppMode = ProxyMode;

export interface TabPreviewMeta {
  image?: string | null;
  excerpt?: string | null;
}

interface TabStripProps {
  tabs: BrowserTab[];
  activeTabId: string;
  mode: ProxyMode;
  headlessRenderMode?: HeadlessRenderMode;
  isHome?: boolean;
  isSolidChrome?: boolean;
  activeWallpaperThumb?: string;
  activeWallpaperSrc?: string;
  tabPreviews?: Record<string, TabPreviewMeta>;
  onHoverTabPreviewChange?: (preview: LiveTabPreviewState | null) => void;
  onSelectTab: (id: string) => void;
  onCreateTab: () => void;
  onCloseTab: (id: string) => void;
}

interface DisplayTabEntry {
  tab: BrowserTab;
  status: 'stable' | 'entering' | 'exiting';
  wasActive: boolean;
}

interface TabAnimationState {
  entries: DisplayTabEntry[];
  prevTabsProp: BrowserTab[];
  prevActiveTabId: string;
}

const TAB_ENTER_FALLBACK_MS = 250;
const TAB_EXIT_FALLBACK_MS = 210;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function reconcileTabEntries(
  prevState: TabAnimationState,
  nextTabs: BrowserTab[],
  nextActiveTabId: string
): TabAnimationState {
  const reduced = prefersReducedMotion();
  const nextById = new Map<string, BrowserTab>(nextTabs.map((t) => [t.id, t]));
  const prevIds = new Set<string>(prevState.prevTabsProp.map((t) => t.id));
  const existingById = new Map<string, DisplayTabEntry>(
    prevState.entries.map((entry) => [entry.tab.id, entry])
  );

  // Fast path: identical ID order and no exiting entries — just refresh tab payloads in place
  const hasExiting = prevState.entries.some((e) => e.status === 'exiting');
  if (
    !hasExiting &&
    prevState.entries.length === nextTabs.length &&
    prevState.entries.every((e, idx) => e.tab.id === nextTabs[idx].id)
  ) {
    let changed = false;
    const entries = prevState.entries.map((entry, idx) => {
      const updatedTab = nextTabs[idx];
      if (entry.tab === updatedTab) return entry;
      changed = true;
      return { ...entry, tab: updatedTab };
    });
    return {
      entries: changed ? entries : prevState.entries,
      prevTabsProp: nextTabs,
      prevActiveTabId: nextActiveTabId,
    };
  }

  const nextEntries: DisplayTabEntry[] = [];
  const placedIds = new Set<string>();

  // Keep existing entries in order, marking removed ones as exiting right where they were
  let nextCursor = 0;
  for (const prevEntry of prevState.entries) {
    const id = prevEntry.tab.id;
    const liveTab = nextById.get(id);
    if (liveTab) {
      // Flush any brand-new tabs that appear before this existing tab in nextTabs
      while (nextCursor < nextTabs.length && nextTabs[nextCursor].id !== id) {
        const candidate = nextTabs[nextCursor];
        if (!placedIds.has(candidate.id) && !existingById.has(candidate.id)) {
          nextEntries.push({
            tab: candidate,
            status: reduced ? 'stable' : 'entering',
            wasActive: candidate.id === nextActiveTabId,
          });
          placedIds.add(candidate.id);
        }
        nextCursor += 1;
      }
      if (nextCursor < nextTabs.length && nextTabs[nextCursor].id === id) {
        nextCursor += 1;
      }
      nextEntries.push({
        tab: liveTab,
        status: prevEntry.status === 'entering' && !reduced ? 'entering' : 'stable',
        wasActive: id === nextActiveTabId,
      });
      placedIds.add(id);
    } else if (!reduced) {
      if (prevEntry.status === 'exiting') {
        nextEntries.push(prevEntry);
      } else if (prevIds.has(id)) {
        nextEntries.push({
          tab: prevEntry.tab,
          status: 'exiting',
          wasActive: id === prevState.prevActiveTabId,
        });
      }
    }
  }

  // Append any remaining brand-new tabs (common case: clicking "+" or pressing Ctrl+T)
  for (const candidate of nextTabs) {
    if (!placedIds.has(candidate.id)) {
      nextEntries.push({
        tab: candidate,
        status: reduced ? 'stable' : 'entering',
        wasActive: candidate.id === nextActiveTabId,
      });
      placedIds.add(candidate.id);
    }
  }

  return {
    entries: nextEntries,
    prevTabsProp: nextTabs,
    prevActiveTabId: nextActiveTabId,
  };
}

function getTabModeIndicator(
  proxyMode: ProxyMode,
  headlessRenderMode: HeadlessRenderMode
): { dotClass: string; iconClass: string; ringClass: string; label: string } {
  if (proxyMode === 'browser') {
    return {
      dotClass: 'bg-sky-300/90',
      iconClass: 'text-sky-300/90',
      ringClass: 'border-t-sky-200',
      label: 'SyrEngine',
    };
  }
  if (proxyMode === 'browser_plus') {
    return {
      dotClass: 'bg-violet-300/90',
      iconClass: 'text-violet-300/90',
      ringClass: 'border-t-violet-200',
      label: 'SyrScram',
    };
  }
  if (proxyMode === 'headless') {
    return headlessRenderMode === 'screenshot'
      ? {
          dotClass: 'bg-amber-200/90',
          iconClass: 'text-amber-200/90',
          ringClass: 'border-t-amber-100',
          label: 'Headless (Screenshot)',
        }
      : {
          dotClass: 'bg-emerald-300/90',
          iconClass: 'text-emerald-300/90',
          ringClass: 'border-t-emerald-200',
          label: 'Headless (DOM)',
        };
  }
  if (proxyMode === 'iframe') {
    return {
      dotClass: 'bg-amber-300/90',
      iconClass: 'text-amber-300/90',
      ringClass: 'border-t-amber-200',
      label: 'Iframe',
    };
  }
  return {
    dotClass: 'bg-white/90',
    iconClass: 'text-white/90',
    ringClass: 'border-t-white',
    label: 'HTML',
  };
}

function extractHostname(rawUrl: string): string {
  if (!rawUrl) return '';
  if (isSearchUrl(rawUrl)) {
    const parsed = parseSearchUrl(rawUrl);
    return parsed ? `Search · ${parsed.query}` : 'Search';
  }
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return rawUrl;
  }
}

function getReadableUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  if (isSearchUrl(rawUrl)) {
    const parsed = parseSearchUrl(rawUrl);
    return parsed ? parsed.query : '';
  }
  return rawUrl;
}

export function TabStrip({
  tabs,
  activeTabId,
  mode,
  headlessRenderMode = 'dom',
  isHome = false,
  isSolidChrome = false,
  activeWallpaperThumb,
  activeWallpaperSrc,
  tabPreviews = {},
  onHoverTabPreviewChange,
  onSelectTab,
  onCreateTab,
  onCloseTab,
}: TabStripProps) {
  const [lang] = useUiLang();
  const isJa = lang === 'ja';
  const [hover, setHover] = useState<LiveTabPreviewState | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const onHoverPreviewRef = useRef(onHoverTabPreviewChange);
  onHoverPreviewRef.current = onHoverTabPreviewChange;
  const tabTimersRef = useRef<Map<string, { timerId: number; status: 'entering' | 'exiting' }>>(
    new Map()
  );
  const tabListRef = useRef<HTMLDivElement | null>(null);

  const [tabAnim, setTabAnim] = useState<TabAnimationState>(() => ({
    entries: tabs.map((tab) => ({
      tab,
      status: 'stable',
      wasActive: tab.id === activeTabId,
    })),
    prevTabsProp: tabs,
    prevActiveTabId: activeTabId,
  }));

  if (tabAnim.prevTabsProp !== tabs || tabAnim.prevActiveTabId !== activeTabId) {
    const nextState = reconcileTabEntries(tabAnim, tabs, activeTabId);
    setTabAnim(nextState);
  }

  const finishTabAnimation = useCallback((tabId: string, status: 'entering' | 'exiting') => {
    const existingTimer = tabTimersRef.current.get(tabId);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer.timerId);
      tabTimersRef.current.delete(tabId);
    }
    setTabAnim((prev) => {
      const idx = prev.entries.findIndex((e) => e.tab.id === tabId && e.status === status);
      if (idx === -1) return prev;
      if (status === 'exiting') {
        return {
          ...prev,
          entries: prev.entries.filter((e) => !(e.tab.id === tabId && e.status === 'exiting')),
        };
      }
      const nextEntries = prev.entries.slice();
      nextEntries[idx] = { ...nextEntries[idx], status: 'stable' };
      return { ...prev, entries: nextEntries };
    });
  }, []);

  // Schedule fallback cleanup timers for entering/exiting tabs and scroll newly created tabs into view
  useEffect(() => {
    const activeAnimIds = new Set<string>();
    for (const entry of tabAnim.entries) {
      if (entry.status === 'stable') continue;
      const id = entry.tab.id;
      const status = entry.status;
      activeAnimIds.add(id);
      const existing = tabTimersRef.current.get(id);
      if (!existing || existing.status !== status) {
        if (existing) {
          window.clearTimeout(existing.timerId);
        }
        const delay = status === 'exiting' ? TAB_EXIT_FALLBACK_MS : TAB_ENTER_FALLBACK_MS;
        const timerId = window.setTimeout(() => finishTabAnimation(id, status), delay);
        tabTimersRef.current.set(id, { timerId, status });

        if (status === 'entering' && tabListRef.current) {
          const el = tabListRef.current.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(id)}"]`);
          el?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        }
      }
    }

    for (const [id, timer] of tabTimersRef.current) {
      if (!activeAnimIds.has(id)) {
        window.clearTimeout(timer.timerId);
        tabTimersRef.current.delete(id);
      }
    }
  }, [finishTabAnimation, tabAnim.entries]);

  useEffect(() => {
    const timers = tabTimersRef.current;
    return () => {
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
      }
      for (const timer of timers.values()) {
        window.clearTimeout(timer.timerId);
      }
      timers.clear();
      onHoverPreviewRef.current?.(null);
    };
  }, []);

  const clearHover = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHover((prev) => {
      if (prev === null) return prev;
      return null;
    });
    onHoverPreviewRef.current?.(null);
  }, []);

  // Dismiss hover card cleanly when active tab switches or tab list shrinks
  useEffect(() => {
    if (hover && (hover.tabId === activeTabId || !tabs.some((t) => t.id === hover.tabId))) {
      clearHover();
    }
  }, [activeTabId, clearHover, hover, tabs]);

  const scheduleHover = useCallback(
    (tabId: string, el: HTMLElement) => {
      if (tabId === activeTabId) {
        clearHover();
        return;
      }
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
      }
      const rect = el.getBoundingClientRect();
      hoverTimerRef.current = window.setTimeout(() => {
        const preview = computeLiveTabPreview(tabId, rect);
        setHover(preview);
        onHoverPreviewRef.current?.(preview);
        hoverTimerRef.current = null;
      }, 200);
    },
    [activeTabId, clearHover]
  );

  const activeTabObj = tabs.find((t) => t.id === activeTabId) ?? null;
  const activeIsVbp = Boolean(
    activeTabObj &&
      activeTabObj.proxySrc &&
      activeTabObj.proxySrc !== 'search' &&
      activeTabObj.proxySrc !== 'youtube' &&
      !isYouTubeUrl(activeTabObj.currentUrl) &&
      activeTabObj.proxyMode === 'browser_plus'
  );
  const hoveredTab = hover ? tabs.find((t) => t.id === hover.tabId) ?? null : null;
  const hoveredIsSearch = hoveredTab ? hoveredTab.proxySrc === 'search' || isSearchUrl(hoveredTab.currentUrl) : false;
  const hoveredIsYouTube = hoveredTab ? hoveredTab.proxySrc === 'youtube' || isYouTubeUrl(hoveredTab.currentUrl) : false;
  const hoveredIsHome = hoveredTab ? !hoveredTab.proxySrc : false;
  const hoveredIsVbp = Boolean(
    hoveredTab &&
      !hoveredIsHome &&
      !hoveredIsSearch &&
      !hoveredIsYouTube &&
      hoveredTab.proxyMode === 'browser_plus'
  );
  const hasLiveSlot = Boolean(hoveredTab && !hoveredIsHome && !(activeIsVbp && hoveredIsVbp));
  const hoveredMode = hoveredTab
    ? hoveredIsSearch || hoveredIsYouTube
      ? mode
      : (hoveredTab.proxyMode ?? mode)
    : mode;
  const hoveredIndicator = hoveredIsYouTube
    ? {
        dotClass: 'bg-white/80',
        iconClass: 'text-white/85',
        ringClass: 'border-t-white/80',
        label: 'SyrTube',
      }
    : getTabModeIndicator(hoveredMode, headlessRenderMode);
  const hoveredMeta = hoveredTab ? tabPreviews[hoveredTab.id] : undefined;
  const hoveredYouTubeId =
    hoveredTab && hoveredIsYouTube ? extractYouTubeVideoId(hoveredTab.currentUrl) : null;
  const hoveredThumb =
    hoveredMeta?.image || (hoveredYouTubeId ? buildYouTubeThumbnailUrl(hoveredYouTubeId) : null);
  const hoveredHost = hoveredTab
    ? hoveredIsHome
      ? isJa
        ? 'Syrtis ホーム'
        : 'Syrtis Home'
      : extractHostname(hoveredTab.currentUrl)
    : '';
  const hoveredReadableUrl =
    hoveredTab && !hoveredIsHome ? getReadableUrl(hoveredTab.currentUrl) : '';

  return (
    <div
      className={`wco-tabstrip app-titlebar-drag flex shrink-0 items-end gap-1.5 border-b transition-colors duration-300 ${
        isHome
          ? 'border-white/[0.08] bg-neutral-950/22 backdrop-blur-md backdrop-saturate-125'
          : isSolidChrome
            ? 'border-white/[0.12] bg-neutral-950'
            : 'border-white/[0.16] bg-neutral-950/46 backdrop-blur-xl backdrop-saturate-150'
      }`}
      role="tablist"
      aria-label="Browser tabs"
    >
      <div
        ref={tabListRef}
        className="flex h-full min-w-0 flex-1 items-end gap-1 overflow-x-auto"
        onScroll={clearHover}
      >
        {tabAnim.entries.map((entry) => {
          const { tab, status, wasActive } = entry;
          const isExiting = status === 'exiting';
          const isEntering = status === 'entering';
          const isActive = isExiting ? wasActive : tab.id === activeTabId;
          const isSearchTab = tab.proxySrc === 'search';
          const isYouTubeTab = tab.proxySrc === 'youtube' || isYouTubeUrl(tab.currentUrl);
          const tabMode = isSearchTab || isYouTubeTab ? mode : (tab.proxyMode ?? mode);
          const indicator = isYouTubeTab
            ? {
                dotClass: 'bg-white/80',
                iconClass: 'text-white/85',
                ringClass: 'border-t-white/80',
                label: 'SyrTube',
              }
            : getTabModeIndicator(tabMode, headlessRenderMode);
          const animClass = isEntering
            ? 'tab-item-enter'
            : isExiting
              ? 'tab-item-exit'
              : '';
          return (
            <div
              key={tab.id}
              data-tab-id={tab.id}
              aria-hidden={isExiting || undefined}
              onAnimationEnd={(e) => {
                if (e.target !== e.currentTarget) return;
                if (isEntering) finishTabAnimation(tab.id, 'entering');
                if (isExiting) finishTabAnimation(tab.id, 'exiting');
              }}
              onMouseEnter={(e) => {
                if (!isExiting) scheduleHover(tab.id, e.currentTarget);
              }}
              onMouseLeave={clearHover}
              className={`app-titlebar-no-drag group relative flex w-[212px] shrink-0 items-center px-2.5 text-[11.5px] transition-colors ${animClass} ${
                isActive
                  ? isHome
                    ? 'h-[27px] rounded-t-md border border-b-0 border-white/[0.16] bg-neutral-950/38 font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
                    : isSolidChrome
                      ? 'h-[27px] rounded-t-md border border-b-0 border-white/[0.16] bg-neutral-900 font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                      : 'h-[27px] rounded-t-md border border-b-0 border-white/[0.20] bg-neutral-950/56 font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] [text-shadow:0_1px_2px_rgba(0,0,0,0.45)]'
                  : 'mb-[3px] h-[23px] rounded-md text-white/75 [text-shadow:0_1px_2px_rgba(0,0,0,0.4)] hover:bg-white/[0.12] hover:text-white'
              }`}
            >
              <span
                className="relative mr-2 flex h-3.5 w-3.5 shrink-0 items-center justify-center"
                title={indicator.label}
                aria-hidden="true"
              >
                {tab.isLoading && (
                  <span
                    className={`absolute inset-0 animate-spin rounded-full border-[1.5px] border-white/20 ${indicator.ringClass}`}
                  />
                )}
                {isYouTubeTab ? (
                  <Play
                    className={`shrink-0 fill-current transition-all duration-150 ${indicator.iconClass} ${
                      tab.isLoading ? 'h-[7px] w-[7px]' : 'h-[10px] w-[10px]'
                    }`}
                  />
                ) : isSearchTab ? (
                  <Search
                    className={`shrink-0 transition-all duration-150 ${indicator.iconClass} ${
                      tab.isLoading ? 'h-[8px] w-[8px]' : 'h-[11px] w-[11px]'
                    }`}
                  />
                ) : (
                  <span
                    className={`shrink-0 rounded-full transition-all duration-150 ${indicator.dotClass} ${
                      tab.isLoading ? 'h-[5px] w-[5px]' : 'h-[7px] w-[7px]'
                    }`}
                  />
                )}
              </span>
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                tabIndex={isExiting ? -1 : undefined}
                disabled={isExiting}
                onClick={() => {
                  clearHover();
                  onSelectTab(tab.id);
                }}
                className="min-w-0 flex-1 cursor-pointer truncate whitespace-nowrap text-left focus-visible:outline-none"
                title={isActive ? tab.title : undefined}
              >
                {tab.title}
              </button>
              {(tabs.length > 1 || isExiting) && (
                <button
                  type="button"
                  tabIndex={isExiting ? -1 : undefined}
                  disabled={isExiting}
                  onClick={() => {
                    clearHover();
                    onCloseTab(tab.id);
                  }}
                  aria-label={isJa ? `タブを閉じる: ${tab.title}` : `Close tab ${tab.title}`}
                  className={`ml-1.5 flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-md text-white/50 hover:bg-white/15 hover:text-white focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 ${
                    isActive ? 'opacity-90' : 'opacity-50 group-hover:opacity-100'
                  }`}
                >
                  <X className="h-[10px] w-[10px]" />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={onCreateTab}
          aria-label={isJa ? '新しいタブ' : 'New tab'}
          title={isJa ? '新しいタブ (Ctrl+T)' : 'New tab (Ctrl+T)'}
          className="app-titlebar-no-drag mb-[3px] ml-0.5 flex h-[23px] w-[23px] shrink-0 cursor-pointer items-center justify-center rounded-md text-white/65 hover:bg-white/[0.12] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {hover && hoveredTab &&
        createPortal(
          <div
            role="tooltip"
            style={{
              left: `${hover.cardLeft}px`,
              top: `${hover.cardTop}px`,
              width: `${hover.cardWidth}px`,
            }}
            className="tab-preview-card-enter pointer-events-none fixed z-50 overflow-hidden rounded-xl border border-white/[0.16] bg-neutral-950/94 text-white shadow-[0_18px_48px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-2xl backdrop-saturate-150"
          >
            {hoveredIsHome ? (
              <div
                style={{ height: `${hover.previewHeight}px` }}
                className="relative w-full overflow-hidden border-b border-white/[0.08] bg-neutral-950"
              >
                {(activeWallpaperSrc || activeWallpaperThumb) && (
                  <img
                    src={activeWallpaperSrc || activeWallpaperThumb}
                    alt=""
                    className="h-full w-full object-cover opacity-90"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-r from-black/58 via-black/26 to-black/14" />
                <div className="absolute inset-0 flex flex-col items-start justify-center px-5">
                  <img
                    src="/assets/syrtis-logo.png"
                    alt=""
                    className="h-4 w-auto opacity-95 drop-shadow-[0_1px_6px_rgba(0,0,0,0.75)]"
                  />
                  <div className="mt-2 h-4 w-[138px] rounded-[4px] border border-white/24 bg-neutral-950/42 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur-md" />
                </div>
              </div>
            ) : hasLiveSlot ? (
              <div
                style={{ height: `${hover.previewHeight}px` }}
                className="relative w-full overflow-hidden border-b border-white/[0.08] bg-neutral-950"
              >
                <div className="flex h-full w-full items-center justify-center text-[10.5px] text-white/35">
                  <span className={`h-2 w-2 rounded-full opacity-50 ${hoveredIndicator.dotClass}`} />
                </div>
              </div>
            ) : hoveredThumb ? (
              <div className="relative h-[140px] w-full overflow-hidden border-b border-white/[0.08] bg-neutral-900/90">
                <img
                  src={hoveredThumb}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover opacity-95"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-neutral-950/70 via-transparent to-transparent" />
              </div>
            ) : (
              <div className="flex min-h-[76px] w-full flex-col justify-between gap-2 border-b border-white/[0.08] bg-gradient-to-br from-white/[0.06] via-neutral-900/80 to-neutral-950 px-3 py-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-white/75">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${hoveredIndicator.dotClass}`} />
                    <span>{hoveredIndicator.label}</span>
                  </span>
                  {hoveredIsYouTube ? (
                    <Play className="h-3.5 w-3.5 shrink-0 fill-current text-white/50" aria-hidden="true" />
                  ) : hoveredIsSearch ? (
                    <Search className="h-3.5 w-3.5 shrink-0 text-white/50" aria-hidden="true" />
                  ) : (
                    <Globe className="h-3.5 w-3.5 shrink-0 text-white/50" aria-hidden="true" />
                  )}
                </div>
                {hoveredMeta?.excerpt ? (
                  <p className="break-words text-[11px] leading-relaxed text-white/75">
                    {hoveredMeta.excerpt}
                  </p>
                ) : hoveredReadableUrl ? (
                  <p className="break-all font-mono text-[10.5px] leading-relaxed text-white/65">
                    {hoveredReadableUrl}
                  </p>
                ) : null}
              </div>
            )}

            <div className="px-3 py-2.5">
              <div className="break-words text-[12px] font-medium leading-snug text-white">
                {hoveredTab.title}
              </div>
              <div className="mt-1 flex items-start gap-1.5 text-[10.5px] leading-snug text-white/60">
                <span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${hoveredIndicator.dotClass}`} />
                <span className="min-w-0 break-all font-mono">
                  {hoveredHost || hoveredIndicator.label}
                </span>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
