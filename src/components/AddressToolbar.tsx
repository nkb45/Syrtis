import {
  ArrowLeft,
  ArrowRight,
  Home,
  List,
  RotateCw,
  Star,
} from 'lucide-react';
import type { FormEvent } from 'react';
import {
  getHeadlessEngineLabel,
  type HeadlessEngineId,
  type HeadlessRenderMode,
  type HeadlessStatusSnapshot,
} from '../core/headlessClient';
import type { PanicKeyConfig } from '../core/panicKey';
import type { ProxyMode, SessionState } from '../core/types';
import { useUiLang } from '../core/uiLang';
import type { VBrowserPlusConfig } from '../core/vbrowserPlusClient';
import type { HomeWallpaper } from '../core/wallpapers';
import { SettingsPopover } from './SettingsPopover';

interface AddressToolbarProps {
  urlInput: string;
  currentUrl: string;
  canGoBack: boolean;
  canGoForward: boolean;
  isLoading: boolean;
  isReady: boolean;
  session: SessionState;
  mode: ProxyMode;
  isHome?: boolean;
  isSolidChrome?: boolean;
  cookieCount: number;
  canClearCookies: boolean;
  isBookmarked?: boolean;
  canBookmark?: boolean;
  isDrawerOpen?: boolean;
  onModeChange: (mode: ProxyMode) => void;
  onUrlInputChange: (value: string) => void;
  onSubmitUrl: (rawUrl: string, overrideMode?: ProxyMode) => void;
  onToggleBookmark?: () => void;
  onToggleDrawer?: () => void;
  onGoBack: () => void;
  onGoForward: () => void;
  onReload: () => void;
  onGoHome: () => void;
  onRotateKey: () => void;
  onClearCookies: () => void;
  headlessStatus?: HeadlessStatusSnapshot | null;
  headlessEngine?: HeadlessEngineId;
  onHeadlessEngineChange?: (engine: HeadlessEngineId) => void;
  headlessRenderMode?: HeadlessRenderMode;
  onHeadlessRenderModeChange?: (mode: HeadlessRenderMode) => void;
  onStopHeadlessEngine?: (engine?: HeadlessEngineId) => void;
  onSettingsOpen?: () => void;
  headlessBlockMedia?: boolean;
  onToggleHeadlessBlockMedia?: (enabled: boolean) => void;
  wallpapers?: HomeWallpaper[];
  activeWallpaperId?: string;
  onSelectWallpaper?: (id: string) => void;
  onUploadWallpaper?: (file: File) => Promise<void> | void;
  onDeleteCustomWallpaper?: (id: string) => void;
  translucentChrome?: boolean;
  onToggleTranslucentChrome?: (enabled: boolean) => void;
  panicConfig?: PanicKeyConfig;
  onChangePanicConfig?: (next: PanicKeyConfig) => void;
  onTriggerPanic?: () => void;
  onPanicRecordingChange?: (recording: boolean) => void;
  vbrowserPlusConfig?: VBrowserPlusConfig | null;
}

const iconButtonClass =
  'flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-white/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)] hover:bg-white/[0.14] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent';

export function AddressToolbar({
  urlInput,
  currentUrl,
  canGoBack,
  canGoForward,
  isLoading,
  isReady,
  session,
  mode,
  isHome = false,
  isSolidChrome = false,
  cookieCount,
  canClearCookies,
  isBookmarked = false,
  canBookmark = false,
  isDrawerOpen = false,
  onModeChange,
  onUrlInputChange,
  onSubmitUrl,
  onToggleBookmark,
  onToggleDrawer,
  onGoBack,
  onGoForward,
  onReload,
  onGoHome,
  onRotateKey,
  onClearCookies,
  headlessStatus,
  headlessEngine = 'chromium',
  onHeadlessEngineChange,
  headlessRenderMode = 'dom',
  onHeadlessRenderModeChange,
  onStopHeadlessEngine,
  onSettingsOpen,
  headlessBlockMedia,
  onToggleHeadlessBlockMedia,
  wallpapers,
  activeWallpaperId,
  onSelectWallpaper,
  onUploadWallpaper,
  onDeleteCustomWallpaper,
  translucentChrome,
  onToggleTranslucentChrome,
  panicConfig,
  onChangePanicConfig,
  onTriggerPanic,
  onPanicRecordingChange,
  vbrowserPlusConfig,
}: AddressToolbarProps) {
  const [lang] = useUiLang();
  const isJa = lang === 'ja';
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmitUrl(urlInput);
  };

  const engineLabel = getHeadlessEngineLabel(headlessEngine);
  const sessionTitle =
    mode === 'headless'
      ? `Headless ${engineLabel} isolated session`
      : mode === 'browser_plus'
        ? 'SyrScram Scramjet separate-origin session'
        : mode === 'reader'
          ? 'Reader mode — clean article view'
          : mode === 'browser'
            ? 'SyrEngine isolated encrypted session'
            : session.status === 'ready'
              ? 'HTML encrypted session — click to rotate key'
              : session.status === 'error'
                ? session.error || 'Connection error — click to retry'
                : 'Connecting...';

  const urlBarFocusClass = 'focus-within:border-white/40 focus-within:bg-black/50';

  return (
    <header
      className={`relative flex h-10 shrink-0 items-center gap-1 border-b px-1.5 transition-colors duration-300 sm:gap-1.5 sm:px-2.5 ${
        isHome
          ? 'border-white/[0.08] bg-neutral-950/20 backdrop-blur-md backdrop-saturate-125'
          : isSolidChrome
            ? 'border-white/[0.12] bg-neutral-950'
            : 'border-white/[0.16] bg-neutral-950/50 shadow-[0_8px_28px_rgba(0,0,0,0.28)] backdrop-blur-xl backdrop-saturate-150'
      }`}
    >
      <nav aria-label="Navigation" className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          onClick={onGoBack}
          disabled={!canGoBack}
          aria-label={isJa ? '戻る' : 'Back'}
          title={isJa ? '戻る' : 'Back'}
          className={iconButtonClass}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onGoForward}
          disabled={!canGoForward}
          aria-label={isJa ? '進む' : 'Forward'}
          title={isJa ? '進む' : 'Forward'}
          className={iconButtonClass}
        >
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onReload}
          disabled={!currentUrl}
          aria-label={isJa ? '再読み込み' : 'Reload'}
          title={isJa ? '再読み込み (Ctrl+R)' : 'Reload (Ctrl+R)'}
          className={iconButtonClass}
        >
          <RotateCw className={`h-[13px] w-[13px] ${isLoading ? 'animate-spin' : ''}`} />
        </button>
        <button
          type="button"
          onClick={onGoHome}
          aria-label={isJa ? 'ホーム' : 'Home'}
          title={isJa ? 'ホーム' : 'Home'}
          className={iconButtonClass}
        >
          <Home className="h-3.5 w-3.5" />
        </button>
      </nav>

      <form
        onSubmit={handleSubmit}
        className={`mx-0.5 flex h-7 min-w-0 flex-1 items-center rounded-lg border border-white/[0.18] bg-black/28 px-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] transition-colors sm:mx-1 ${urlBarFocusClass}`}
      >
        {mode === 'html' && session.status === 'error' ? (
          <button
            type="button"
            onClick={onRotateKey}
            aria-label="Retry connection"
            title={sessionTitle}
            className="flex h-5 shrink-0 cursor-pointer items-center rounded-md px-1.5 text-[11px] whitespace-nowrap text-red-300 hover:bg-red-500/20 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60"
          >
            <span>Retry</span>
          </button>
        ) : null}

        <label htmlFor="horizon-url-input" className="sr-only">
          URL
        </label>
        <input
          id="horizon-url-input"
          type="text"
          value={urlInput}
          onChange={(e) => onUrlInputChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (!urlInput.trim()) return;
              onSubmitUrl(urlInput, 'html');
            }
          }}
          placeholder={isJa ? '検索またはURL' : 'Search or URL'}
          autoComplete="off"
          spellCheck={false}
          className="h-full min-w-0 flex-1 bg-transparent px-1 font-mono text-[12px] text-white placeholder:font-sans placeholder:text-white/50 focus:outline-none"
        />

        <button
          type="button"
          disabled={!canBookmark || !onToggleBookmark}
          onClick={onToggleBookmark}
          aria-label={
            isBookmarked
              ? isJa
                ? 'ブックマークを削除'
                : 'Remove bookmark'
              : isJa
                ? 'ブックマークに追加'
                : 'Add bookmark'
          }
          aria-pressed={isBookmarked}
          title={
            isBookmarked
              ? isJa
                ? 'ブックマークを削除'
                : 'Remove bookmark'
              : isJa
                ? 'このページをブックマーク'
                : 'Bookmark this page'
          }
          className={`flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-md hover:bg-white/14 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-30 ${
            isBookmarked ? 'text-amber-300 hover:text-amber-200' : 'text-white/65 hover:text-white'
          }`}
        >
          <Star className={`h-3 w-3 ${isBookmarked ? 'fill-current' : ''}`} />
        </button>
      </form>

      {onToggleDrawer && (
        <button
          type="button"
          onClick={onToggleDrawer}
          aria-expanded={isDrawerOpen}
          aria-label={isJa ? 'ブックマークと履歴' : 'Bookmarks and history'}
          title={isJa ? 'ブックマーク・履歴' : 'Bookmarks & history'}
          className={`relative flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 ${
            isDrawerOpen
              ? 'bg-white/[0.18] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]'
              : 'text-white/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)] hover:bg-white/[0.14] hover:text-white'
          }`}
        >
          <List className="h-3.5 w-3.5" />
        </button>
      )}

      <SettingsPopover
        mode={mode}
        onModeChange={onModeChange}
        cookieCount={cookieCount}
        canClearCookies={canClearCookies}
        onClearCookies={onClearCookies}
        headlessStatus={headlessStatus}
        headlessEngine={headlessEngine}
        onHeadlessEngineChange={onHeadlessEngineChange}
        headlessRenderMode={headlessRenderMode}
        onHeadlessRenderModeChange={onHeadlessRenderModeChange}
        onStopHeadlessEngine={onStopHeadlessEngine}
        onSettingsOpen={onSettingsOpen}
        headlessBlockMedia={headlessBlockMedia}
        onToggleHeadlessBlockMedia={onToggleHeadlessBlockMedia}
        wallpapers={wallpapers}
        activeWallpaperId={activeWallpaperId}
        onSelectWallpaper={onSelectWallpaper}
        onUploadWallpaper={onUploadWallpaper}
        onDeleteCustomWallpaper={onDeleteCustomWallpaper}
        translucentChrome={translucentChrome}
        onToggleTranslucentChrome={onToggleTranslucentChrome}
        panicConfig={panicConfig}
        onChangePanicConfig={onChangePanicConfig}
        onTriggerPanic={onTriggerPanic}
        onPanicRecordingChange={onPanicRecordingChange}
        vbrowserPlusConfig={vbrowserPlusConfig}
      />

      {isLoading && (
        <div
          className="pointer-events-none absolute right-0 bottom-0 left-0 h-[1.5px] overflow-hidden bg-white/[0.08]"
          aria-hidden="true"
        >
          <div className="horizon-progress-bar h-full w-1/3 bg-white/85" />
        </div>
      )}
    </header>
  );
}
