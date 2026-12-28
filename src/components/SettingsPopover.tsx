import {
  Check,
  ChevronDown,
  Film,
  Globe,
  Image,
  Layers,
  Settings,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react';
import { type ChangeEvent, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  getHeadlessEngineLabel,
  type HeadlessEngineId,
  type HeadlessRenderMode,
  type HeadlessStatusSnapshot,
} from '../core/headlessClient';
import {
  bindingFromKeyboardEvent,
  formatPanicBinding,
  normalizePanicRedirectUrl,
  PANIC_URL_PRESETS,
  type PanicKeyConfig,
} from '../core/panicKey';
import { useUiLang } from '../core/uiLang';
import type { VBrowserPlusConfig } from '../core/vbrowserPlusClient';
import type { HomeWallpaper } from '../core/wallpapers';
import type { AppMode } from './TabStrip';

const MODE_OPTIONS: Array<{ id: AppMode; label: string; dotClass: string }> = [
  { id: 'browser', label: 'SyrEngine', dotClass: 'bg-sky-300/90' },
  { id: 'browser_plus', label: 'SyrScram', dotClass: 'bg-violet-300/90' },
  { id: 'headless', label: 'Headless', dotClass: 'bg-emerald-300/90' },
  { id: 'html', label: 'HTML', dotClass: 'bg-white/90' },
  { id: 'reader', label: 'Reader', dotClass: 'bg-black ring-1 ring-white/45' },
];

interface SettingsPopoverProps {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  cookieCount?: number;
  canClearCookies?: boolean;
  onClearCookies?: () => void;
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

const CLOSE_ANIMATION_MS = 150;

export function SettingsPopover({
  mode,
  onModeChange,
  cookieCount = 0,
  canClearCookies = false,
  onClearCookies,
  headlessStatus = null,
  headlessEngine = 'chromium',
  onHeadlessEngineChange,
  headlessRenderMode = 'dom',
  onHeadlessRenderModeChange,
  onStopHeadlessEngine,
  onSettingsOpen,
  headlessBlockMedia = true,
  onToggleHeadlessBlockMedia,
  wallpapers = [],
  activeWallpaperId,
  onSelectWallpaper,
  onUploadWallpaper,
  onDeleteCustomWallpaper,
  translucentChrome = true,
  onToggleTranslucentChrome,
  panicConfig,
  onChangePanicConfig,
  onTriggerPanic,
  onPanicRecordingChange,
  vbrowserPlusConfig = null,
}: SettingsPopoverProps) {
  const [lang, setLang] = useUiLang();
  const isJa = lang === 'ja';
  const [open, setOpen] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [closing, setClosing] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [engineMenuOpen, setEngineMenuOpen] = useState(false);
  const [isUploadingWallpaper, setIsUploadingWallpaper] = useState(false);
  const [wallpaperUploadError, setWallpaperUploadError] = useState<string | null>(null);
  const [isRecordingPanicKey, setIsRecordingPanicKey] = useState(false);
  const [panicUrlDraft, setPanicUrlDraft] = useState(panicConfig?.redirectUrl ?? '');
  const [panicUrlError, setPanicUrlError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const modeDropdownRef = useRef<HTMLDivElement | null>(null);
  const engineDropdownRef = useRef<HTMLDivElement | null>(null);
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const setPopoverOpen = useCallback(
    (next: boolean) => {
      clearCloseTimer();
      if (next) {
        setClosing(false);
        setRendered(true);
        setOpen(true);
        setWallpaperUploadError(null);
        setPanicUrlError(null);
        onSettingsOpen?.();
        return;
      }

      setOpen(false);
      setModeMenuOpen(false);
      setEngineMenuOpen(false);
      setIsRecordingPanicKey(false);
      onPanicRecordingChange?.(false);

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (!rendered || prefersReducedMotion) {
        setClosing(false);
        setRendered(false);
        return;
      }

      setClosing(true);
      closeTimerRef.current = window.setTimeout(() => {
        setRendered(false);
        setClosing(false);
        closeTimerRef.current = null;
      }, CLOSE_ANIMATION_MS);
    },
    [clearCloseTimer, onPanicRecordingChange, onSettingsOpen, rendered]
  );

  useEffect(() => {
    if (panicConfig) {
      setPanicUrlDraft(panicConfig.redirectUrl);
    }
  }, [panicConfig]);

  useEffect(() => {
    onPanicRecordingChange?.(isRecordingPanicKey);
    if (!isRecordingPanicKey || !panicConfig || !onChangePanicConfig) return;

    const handleCaptureKeyDown = (ev: KeyboardEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      const nextBinding = bindingFromKeyboardEvent(ev, Boolean(panicConfig.binding.doubleTap));
      if (!nextBinding) return;
      onChangePanicConfig({ ...panicConfig, binding: nextBinding });
      setIsRecordingPanicKey(false);
    };

    window.addEventListener('keydown', handleCaptureKeyDown, true);
    return () => window.removeEventListener('keydown', handleCaptureKeyDown, true);
  }, [isRecordingPanicKey, onChangePanicConfig, onPanicRecordingChange, panicConfig]);

  useEffect(() => {
    return () => {
      clearCloseTimer();
    };
  }, [clearCloseTimer]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (ev: MouseEvent) => {
      const target = ev.target as Node;
      if (
        modeMenuOpen &&
        modeDropdownRef.current &&
        !modeDropdownRef.current.contains(target)
      ) {
        setModeMenuOpen(false);
      }
      if (
        engineMenuOpen &&
        engineDropdownRef.current &&
        !engineDropdownRef.current.contains(target)
      ) {
        setEngineMenuOpen(false);
      }
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setPopoverOpen(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (isRecordingPanicKey) return;
      if (ev.key === 'Escape') {
        if (modeMenuOpen) {
          setModeMenuOpen(false);
          return;
        }
        if (engineMenuOpen) {
          setEngineMenuOpen(false);
          return;
        }
        setPopoverOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [engineMenuOpen, isRecordingPanicKey, modeMenuOpen, open, setPopoverOpen]);

  useEffect(() => {
    if (mode !== 'headless') {
      setEngineMenuOpen(false);
    }
  }, [mode]);

  const handleWallpaperFileChange = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file || !onUploadWallpaper) return;

    setWallpaperUploadError(null);
    setIsUploadingWallpaper(true);
    try {
      await onUploadWallpaper(file);
    } catch (err) {
      setWallpaperUploadError(
        err instanceof Error ? err.message : 'Failed to load image file.'
      );
    } finally {
      setIsUploadingWallpaper(false);
    }
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setPopoverOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={isJa ? '設定' : 'Settings'}
        title={isJa ? '設定' : 'Settings'}
        className={`relative flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 ${
          open
            ? 'bg-white/[0.18] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]'
            : 'text-white/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)] hover:bg-white/[0.14] hover:text-white'
        }`}
      >
        <Settings className="h-3.5 w-3.5" />
      </button>

      {rendered &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={isJa ? '設定' : 'Settings'}
            className={`fixed top-[78px] right-2.5 z-50 max-h-[calc(100vh-90px)] w-[272px] overflow-y-auto rounded-xl border border-white/[0.16] bg-neutral-950/90 p-3 shadow-[0_18px_48px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-2xl backdrop-saturate-150 ${
              closing ? 'settings-panel-exit pointer-events-none' : 'settings-panel-enter'
            }`}
          >
            <div
              id="syrtis-mode-select-label"
              className="mb-2 text-[11px] font-medium tracking-wider text-white/55 uppercase"
            >
              {isJa ? 'モード' : 'Mode'}
            </div>
            {(() => {
              const selectedModeOption =
                MODE_OPTIONS.find((opt) => opt.id === mode) ?? MODE_OPTIONS[0];
              return (
                <div ref={modeDropdownRef} className="relative">
                  <button
                    type="button"
                    id="syrtis-mode-select"
                    aria-labelledby="syrtis-mode-select-label"
                    aria-haspopup="listbox"
                    aria-expanded={modeMenuOpen}
                    onClick={() => {
                      setEngineMenuOpen(false);
                      setModeMenuOpen((prev) => !prev);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-lg border px-2.5 py-2 text-left text-[12px] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 ${
                      modeMenuOpen
                        ? 'border-white/35 bg-white/[0.14]'
                        : 'border-white/[0.12] bg-white/[0.08] hover:bg-white/[0.12]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className={`h-2 w-2 shrink-0 rounded-full ${selectedModeOption.dotClass}`}
                      />
                      <span className="truncate">{selectedModeOption.label}</span>
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className={`h-3.5 w-3.5 shrink-0 text-white/60 transition-transform duration-150 ${
                        modeMenuOpen ? 'rotate-180 text-white/90' : ''
                      }`}
                    />
                  </button>

                  {modeMenuOpen && (
                    <ul
                      role="listbox"
                      aria-labelledby="syrtis-mode-select-label"
                      className="dropdown-panel-enter absolute top-full right-0 left-0 z-30 mt-1.5 overflow-hidden rounded-lg border border-white/[0.18] bg-neutral-950/96 p-1 shadow-[0_14px_36px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-2xl"
                    >
                      {MODE_OPTIONS.map((opt) => {
                        const isSelected = opt.id === mode;
                        return (
                          <li key={opt.id} role="option" aria-selected={isSelected}>
                            <button
                              type="button"
                              onClick={() => {
                                onModeChange(opt.id);
                                setModeMenuOpen(false);
                              }}
                              className={`flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-left text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 ${
                                isSelected
                                  ? 'bg-white/[0.16] font-medium text-white'
                                  : 'text-white/75 hover:bg-white/[0.09] hover:text-white'
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <span
                                  aria-hidden="true"
                                  className={`h-2 w-2 shrink-0 rounded-full ${opt.dotClass}`}
                                />
                                <span className="truncate">{opt.label}</span>
                              </span>
                              {isSelected && (
                                <Check
                                  aria-hidden="true"
                                  className="h-3 w-3 shrink-0 text-white/90"
                                />
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })()}

            {mode === 'browser_plus' && vbrowserPlusConfig && !vbrowserPlusConfig.available && (
              <p className="mt-2.5 rounded-lg border border-white/[0.12] bg-white/[0.06] px-2.5 py-2 text-[11px] leading-snug text-white/75">
                {vbrowserPlusConfig.unavailableReason || 'SyrScram separate proxy origin is not configured.'}
              </p>
            )}

            {mode === 'headless' && headlessStatus && !headlessStatus.available && (
              <p className="mt-2.5 rounded-lg border border-white/[0.12] bg-white/[0.06] px-2.5 py-2 text-[11px] leading-snug text-white/75">
                {headlessStatus.unavailableReason || 'Headless browser is unavailable.'}
              </p>
            )}

            {mode === 'headless' && onHeadlessEngineChange && (() => {
              const engineList = headlessStatus?.engines ?? [
                {
                  id: 'chromium' as const,
                  label: 'Chromium',
                  available: true,
                  running: false,
                  streamingMode: 'cdp' as const,
                  unavailableReason: null,
                },
                {
                  id: 'obscura' as const,
                  label: 'Obscura',
                  available: true,
                  running: false,
                  streamingMode: 'cdp' as const,
                  unavailableReason: null,
                },
                {
                  id: 'lightpanda' as const,
                  label: 'Lightpanda',
                  available: true,
                  running: false,
                  streamingMode: 'cdp' as const,
                  unavailableReason: null,
                },
              ];
              const selectedEngInList =
                engineList.find((e) => e.id === headlessEngine) ?? engineList[0];

              return (
                <div className="mt-3.5 border-t border-white/[0.10] pt-3">
                  <div className="mb-2 flex items-center justify-between text-[11px] font-medium tracking-wider text-white/55 uppercase">
                    <span id="horizon-headless-engine-label">
                      {isJa ? 'エンジン' : 'Engine'}
                    </span>
                    {headlessStatus?.browserRunning && onStopHeadlessEngine && (
                      <button
                        type="button"
                        onClick={() => onStopHeadlessEngine()}
                        className="cursor-pointer rounded-md border border-white/[0.18] bg-white/[0.08] px-2 py-0.5 text-[10.5px] normal-case tracking-normal text-white/85 hover:bg-white/[0.18] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60"
                      >
                        {isJa ? 'すべて停止' : 'Stop all'}
                      </button>
                    )}
                  </div>

                  <div ref={engineDropdownRef} className="relative">
                    <button
                      type="button"
                      id="horizon-headless-engine-select"
                      aria-labelledby="horizon-headless-engine-label"
                      aria-haspopup="listbox"
                      aria-expanded={engineMenuOpen}
                      onClick={() => setEngineMenuOpen((prev) => !prev)}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-lg border px-2.5 py-2 text-left text-[12px] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 ${
                        engineMenuOpen
                          ? 'border-white/35 bg-white/[0.14]'
                          : 'border-white/[0.12] bg-white/[0.08] hover:bg-white/[0.12]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {selectedEngInList?.running && (
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-300/90"
                          />
                        )}
                        <span className="truncate">
                          {selectedEngInList?.label ?? getHeadlessEngineLabel(headlessEngine)}
                        </span>
                        {selectedEngInList && !selectedEngInList.available && (
                          <span className="text-[10.5px] font-normal text-white/45">
                            Unavailable
                          </span>
                        )}
                      </span>
                      <ChevronDown
                        aria-hidden="true"
                        className={`h-3.5 w-3.5 shrink-0 text-white/60 transition-transform duration-150 ${
                          engineMenuOpen ? 'rotate-180 text-white/90' : ''
                        }`}
                      />
                    </button>

                    {engineMenuOpen && (
                      <ul
                        role="listbox"
                        aria-labelledby="horizon-headless-engine-label"
                        className="dropdown-panel-enter absolute top-full right-0 left-0 z-20 mt-1.5 overflow-hidden rounded-lg border border-white/[0.18] bg-neutral-950/96 p-1 shadow-[0_14px_36px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-2xl"
                      >
                        {engineList.map((eng) => {
                          const isSelected = eng.id === headlessEngine;
                          return (
                            <li
                              key={eng.id}
                              role="option"
                              aria-selected={isSelected}
                              aria-disabled={!eng.available}
                            >
                              <button
                                type="button"
                                disabled={!eng.available}
                                onClick={() => {
                                  if (!eng.available) return;
                                  onHeadlessEngineChange(eng.id);
                                  setEngineMenuOpen(false);
                                }}
                                title={
                                  !eng.available && eng.unavailableReason
                                    ? eng.unavailableReason
                                    : undefined
                                }
                                className={`flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-left text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-40 ${
                                  isSelected
                                    ? 'bg-white/[0.16] font-medium text-white'
                                    : 'text-white/75 hover:bg-white/[0.09] hover:text-white'
                                }`}
                              >
                                <span className="flex min-w-0 items-center gap-2">
                                  <span
                                    aria-hidden="true"
                                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                      eng.running
                                        ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]'
                                        : isSelected
                                          ? 'bg-white/80'
                                          : 'bg-transparent'
                                    }`}
                                  />
                                  <span className="truncate">{eng.label}</span>
                                </span>
                                <span className="ml-2 flex shrink-0 items-center gap-1.5">
                                  {eng.running && (
                                    <span className="text-[9.5px] text-emerald-300/85">
                                      Running
                                    </span>
                                  )}
                                  {!eng.available && (
                                    <span className="text-[9.5px] text-white/45">
                                      Unavailable
                                    </span>
                                  )}
                                  {isSelected && (
                                    <Check
                                      aria-hidden="true"
                                      className="h-3 w-3 text-white/90"
                                    />
                                  )}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>

                  {headlessStatus?.available &&
                    selectedEngInList &&
                    !selectedEngInList.available &&
                    selectedEngInList.unavailableReason && (
                      <p className="mt-1.5 text-[10px] leading-snug text-white/55">
                        {selectedEngInList.unavailableReason}
                      </p>
                    )}

                  {onHeadlessRenderModeChange && (() => {
                    const selectedEngInfo = headlessStatus?.engines.find(
                      (e) => e.id === headlessEngine
                    );
                    const screenshotModeStatus = selectedEngInfo?.renderModes?.screenshot;
                    const screenshotUnsupported =
                      selectedEngInfo?.capabilities
                        ? !selectedEngInfo.capabilities.screenshot
                        : screenshotModeStatus
                          ? !screenshotModeStatus.available
                          : headlessEngine === 'lightpanda';
                    const modeOptions: Array<{
                      id: HeadlessRenderMode;
                      label: string;
                      hint: string;
                    }> = [
                      {
                        id: 'dom',
                        label: 'DOM Rendering',
                        hint: 'Live DOM/CSS mirror (scriptless sandbox)',
                      },
                      {
                        id: 'screenshot',
                        label: 'Screenshot',
                        hint: 'CDP JPEG screencast stream',
                      },
                    ];
                    return (
                      <div className="mt-3 border-t border-white/[0.08] pt-3">
                        <div className="mb-2 text-[11px] font-medium tracking-wider text-white/55 uppercase">
                          {isJa ? '表示方式' : 'Display'}
                        </div>
                        <div
                          className="grid grid-cols-2 gap-1 rounded-lg bg-white/[0.06] p-1 ring-1 ring-white/[0.10]"
                          role="group"
                          aria-label="Headless display mode"
                        >
                          {modeOptions.map((opt) => {
                            const modeStatus = selectedEngInfo?.renderModes?.[opt.id];
                            const disabled =
                              opt.id === 'screenshot'
                                ? screenshotUnsupported
                                : modeStatus
                                  ? !modeStatus.available
                                  : false;
                            const isSelected = headlessRenderMode === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                role="menuitemradio"
                                aria-checked={isSelected}
                                disabled={disabled}
                                title={
                                  disabled
                                    ? modeStatus?.reason ||
                                      `${opt.label} unavailable on ${getHeadlessEngineLabel(headlessEngine)}`
                                    : opt.hint
                                }
                                onClick={() => onHeadlessRenderModeChange(opt.id)}
                                className={`cursor-pointer rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-35 ${
                                  isSelected
                                    ? 'bg-white/[0.18] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                                    : 'text-white/65 hover:text-white'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                        {screenshotUnsupported && (
                          <p className="mt-1.5 text-[10.5px] leading-snug text-white/55">
                            {selectedEngInfo?.capabilities && !selectedEngInfo.capabilities.screenshot
                              ? `Screenshot is unavailable on ${getHeadlessEngineLabel(headlessEngine)} (DOM mode only).`
                              : screenshotModeStatus?.reason ||
                                `Screenshot is unavailable on ${getHeadlessEngineLabel(headlessEngine)}.`}
                          </p>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })()}

            {wallpapers.length > 0 && onSelectWallpaper && (
              <div className="mt-3.5 border-t border-white/[0.10] pt-3">
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-wider text-white/55 uppercase">
                    <Image className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isJa ? '壁紙' : 'Wallpaper'}</span>
                  </div>
                  {onUploadWallpaper && (
                    <>
                      <input
                        ref={wallpaperInputRef}
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        aria-label={isJa ? '壁紙をアップロード' : 'Upload wallpaper image'}
                        onChange={(ev) => void handleWallpaperFileChange(ev)}
                      />
                      <button
                        type="button"
                        disabled={isUploadingWallpaper}
                        onClick={() => wallpaperInputRef.current?.click()}
                        aria-label={isJa ? '壁紙をアップロード' : 'Upload wallpaper'}
                        title={isJa ? 'カスタム壁紙を追加' : 'Upload custom wallpaper'}
                        className="flex h-6 cursor-pointer items-center gap-1 rounded-md border border-white/[0.16] bg-white/[0.08] px-2 text-[10.5px] font-medium text-white/85 transition-colors hover:bg-white/[0.18] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Upload className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {isUploadingWallpaper
                            ? isJa
                              ? '保存中...'
                              : 'Saving...'
                            : isJa
                              ? '追加'
                              : 'Upload'}
                        </span>
                      </button>
                    </>
                  )}
                </div>

                {wallpaperUploadError && (
                  <p role="alert" className="mb-2 text-[10.5px] leading-snug text-red-300">
                    {wallpaperUploadError}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  {wallpapers.map((item, idx) => {
                    const isSelected = item.id === activeWallpaperId;
                    const isFeatured = idx === 0;
                    return (
                      <div
                        key={item.id}
                        className={`group relative overflow-hidden rounded-lg border ${
                          isFeatured ? 'col-span-2' : ''
                        } ${
                          isSelected
                            ? 'border-white/85 shadow-[0_0_0_1px_rgba(255,255,255,0.28)]'
                            : 'border-white/14 hover:border-white/45'
                        }`}
                        style={{ backgroundImage: item.fallbackGradient }}
                      >
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={isSelected}
                          aria-label={`Select wallpaper ${item.title}`}
                          onClick={() => onSelectWallpaper(item.id)}
                          className="block w-full cursor-pointer text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/80"
                        >
                          <div
                            className={`relative w-full overflow-hidden ${
                              isFeatured ? 'aspect-[21/9]' : 'aspect-[16/9]'
                            }`}
                          >
                            <img
                              src={item.thumbSrc}
                              alt={item.title}
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                              style={{ objectPosition: item.objectPosition }}
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/72 via-black/12 to-transparent" />
                            {isSelected && (
                              <span
                                aria-hidden="true"
                                className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-white text-neutral-950 shadow-sm"
                              >
                                <Check className="h-2.5 w-2.5 stroke-[2.75]" />
                              </span>
                            )}
                            <span className="absolute right-2 bottom-1.5 left-2 truncate text-[10.5px] font-medium leading-tight text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                              {item.title}
                            </span>
                          </div>
                        </button>
                        {item.isCustom && onDeleteCustomWallpaper && (
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              onDeleteCustomWallpaper(item.id);
                            }}
                            aria-label={`Remove custom wallpaper ${item.title}`}
                            title="Remove custom wallpaper"
                            className="absolute top-1.5 left-1.5 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white/75 opacity-80 transition-opacity hover:bg-black/85 hover:text-white focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/70 group-hover:opacity-100"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {mode === 'headless' && onToggleHeadlessBlockMedia && (
              <div className="mt-3.5 border-t border-white/[0.10] pt-3">
                <button
                  type="button"
                  aria-pressed={headlessBlockMedia}
                  onClick={() => onToggleHeadlessBlockMedia(!headlessBlockMedia)}
                  className="flex w-full cursor-pointer items-center justify-between rounded-lg bg-white/[0.06] px-2.5 py-2 text-[11.5px] text-white/85 ring-1 ring-white/[0.10] transition-colors hover:bg-white/[0.12] hover:text-white"
                >
                  <span className="flex items-center gap-2">
                    <Film className="h-3.5 w-3.5" aria-hidden="true" />
                    {isJa ? '重いメディアをブロック' : 'Block heavy media'}
                  </span>
                  <span className="font-mono text-[11px] text-white/70">
                    {headlessBlockMedia ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>
            )}

            {onToggleTranslucentChrome && (
              <div className="mt-3.5 border-t border-white/[0.10] pt-3">
                <button
                  type="button"
                  aria-pressed={translucentChrome}
                  onClick={() => onToggleTranslucentChrome(!translucentChrome)}
                  title={
                    isJa
                      ? 'Webサイトを半透明のタブバー・アドレスバーの裏に通します（SyrScram・Screenshot除く）'
                      : 'Scroll pages beneath the frosted glass tab & address bar'
                  }
                  className="flex w-full cursor-pointer items-center justify-between rounded-lg bg-white/[0.06] px-2.5 py-2 text-[11.5px] text-white/85 ring-1 ring-white/[0.10] transition-colors hover:bg-white/[0.12] hover:text-white"
                >
                  <span className="flex items-center gap-2">
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isJa ? '透過タブバー' : 'Translucent tab bar'}</span>
                  </span>
                  <span className="font-mono text-[11px] text-white/70">
                    {translucentChrome ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>
            )}

            {panicConfig && onChangePanicConfig && (
              <div className="mt-3.5 border-t border-white/[0.10] pt-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-wider text-white/55 uppercase">
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isJa ? 'パニックキー' : 'Panic key'}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {onTriggerPanic && (
                      <button
                        type="button"
                        onClick={() => {
                          setPopoverOpen(false);
                          onTriggerPanic();
                        }}
                        className="cursor-pointer rounded-md border border-white/[0.16] bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-white/80 transition-colors hover:bg-white/[0.16] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60"
                      >
                        {isJa ? '今すぐ実行' : 'Trigger'}
                      </button>
                    )}
                    <button
                      type="button"
                      aria-pressed={panicConfig.enabled}
                      onClick={() =>
                        onChangePanicConfig({ ...panicConfig, enabled: !panicConfig.enabled })
                      }
                      className={`cursor-pointer rounded-md px-2 py-0.5 font-mono text-[10px] font-medium ring-1 transition-colors ${
                        panicConfig.enabled
                          ? 'bg-white/[0.18] text-white ring-white/25'
                          : 'bg-white/[0.04] text-white/50 ring-white/[0.10] hover:text-white/80'
                      }`}
                    >
                      {panicConfig.enabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>

                {panicConfig.enabled && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setIsRecordingPanicKey((prev) => !prev)}
                        className={`flex-1 cursor-pointer truncate rounded-lg px-2.5 py-1.5 text-left font-mono text-[11px] ring-1 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/70 ${
                          isRecordingPanicKey
                            ? 'bg-white/[0.20] text-white ring-white/65'
                            : 'bg-white/[0.06] text-white/90 ring-white/[0.12] hover:bg-white/[0.12]'
                        }`}
                      >
                        {isRecordingPanicKey
                          ? isJa
                            ? 'キーを押してください...'
                            : 'Press any key...'
                          : formatPanicBinding(panicConfig.binding)}
                      </button>
                      <button
                        type="button"
                        aria-pressed={Boolean(panicConfig.binding.doubleTap)}
                        onClick={() =>
                          onChangePanicConfig({
                            ...panicConfig,
                            binding: {
                              ...panicConfig.binding,
                              doubleTap: !panicConfig.binding.doubleTap,
                            },
                          })
                        }
                        title={
                          isJa
                            ? '同じキーを2回連続で押したときだけ発動'
                            : 'Require quick double-tap to trigger'
                        }
                        className={`shrink-0 cursor-pointer rounded-lg px-2 py-1.5 font-mono text-[10.5px] ring-1 transition-colors ${
                          panicConfig.binding.doubleTap
                            ? 'bg-white/[0.18] text-white ring-white/30'
                            : 'bg-white/[0.05] text-white/55 ring-white/[0.10] hover:text-white'
                        }`}
                      >
                        ×2
                      </button>
                    </div>

                    <div
                      role="group"
                      aria-label={isJa ? 'パニック時の動作' : 'Panic action'}
                      className="grid grid-cols-2 gap-1 rounded-lg bg-white/[0.06] p-1 ring-1 ring-white/[0.10]"
                    >
                      <button
                        type="button"
                        aria-pressed={panicConfig.action === 'redirect'}
                        onClick={() =>
                          onChangePanicConfig({ ...panicConfig, action: 'redirect' })
                        }
                        className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                          panicConfig.action === 'redirect'
                            ? 'bg-white/[0.18] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                            : 'text-white/60 hover:text-white'
                        }`}
                      >
                        {isJa ? '別サイトへ移動' : 'Redirect'}
                      </button>
                      <button
                        type="button"
                        aria-pressed={panicConfig.action === 'wipe_home'}
                        onClick={() =>
                          onChangePanicConfig({ ...panicConfig, action: 'wipe_home' })
                        }
                        className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                          panicConfig.action === 'wipe_home'
                            ? 'bg-white/[0.18] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                            : 'text-white/60 hover:text-white'
                        }`}
                      >
                        {isJa ? '全消去してホーム' : 'Wipe & Home'}
                      </button>
                    </div>

                    {panicConfig.action === 'redirect' && (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap gap-1">
                          {PANIC_URL_PRESETS.map((preset) => {
                            const active = panicConfig.redirectUrl === preset.url;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => {
                                  setPanicUrlDraft(preset.url);
                                  setPanicUrlError(null);
                                  onChangePanicConfig({
                                    ...panicConfig,
                                    redirectUrl: preset.url,
                                  });
                                }}
                                className={`cursor-pointer rounded-md px-2 py-0.5 text-[10px] font-medium ring-1 transition-colors ${
                                  active
                                    ? 'bg-white/[0.18] text-white ring-white/30'
                                    : 'bg-white/[0.04] text-white/65 ring-white/[0.08] hover:text-white'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          type="url"
                          value={panicUrlDraft}
                          aria-label={isJa ? '退避先URL' : 'Panic redirect URL'}
                          placeholder="https://classroom.google.com/"
                          onChange={(ev) => {
                            setPanicUrlDraft(ev.target.value);
                            setPanicUrlError(null);
                          }}
                          onBlur={() => {
                            const check = normalizePanicRedirectUrl(panicUrlDraft);
                            if (check.ok) {
                              setPanicUrlDraft(check.url);
                              setPanicUrlError(null);
                              if (check.url !== panicConfig.redirectUrl) {
                                onChangePanicConfig({ ...panicConfig, redirectUrl: check.url });
                              }
                            } else {
                              setPanicUrlError(check.reason);
                            }
                          }}
                          onKeyDown={(ev) => {
                            if (ev.key === 'Enter') {
                              ev.preventDefault();
                              (ev.currentTarget as HTMLInputElement).blur();
                            }
                          }}
                          className="w-full rounded-lg border border-white/[0.14] bg-black/35 px-2.5 py-1.5 font-mono text-[11px] text-white placeholder:text-white/35 focus:border-white/45 focus:outline-none"
                        />
                        {panicUrlError && (
                          <p role="alert" className="text-[10px] text-red-300">
                            {panicUrlError}
                          </p>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      aria-pressed={panicConfig.clearHistory}
                      onClick={() =>
                        onChangePanicConfig({
                          ...panicConfig,
                          clearHistory: !panicConfig.clearHistory,
                        })
                      }
                      className="flex w-full cursor-pointer items-center justify-between rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-white/75 ring-1 ring-white/[0.08] transition-colors hover:bg-white/[0.09] hover:text-white"
                    >
                      <span>{isJa ? '発動時に閲覧履歴も消去' : 'Also clear browsing history'}</span>
                      <span className="font-mono text-[10.5px] text-white/65">
                        {panicConfig.clearHistory ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="mt-3.5 border-t border-white/[0.10] pt-3">
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium tracking-wider text-white/55 uppercase">
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isJa ? '言語' : 'Language'}</span>
              </div>
              <div
                role="group"
                aria-label={isJa ? '表示言語' : 'Interface language'}
                className="grid grid-cols-2 gap-1 rounded-lg bg-white/[0.06] p-1 ring-1 ring-white/[0.10]"
              >
                <button
                  type="button"
                  aria-pressed={lang === 'en'}
                  onClick={() => setLang('en')}
                  className={`cursor-pointer rounded-md px-2 py-1.5 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 ${
                    lang === 'en'
                      ? 'bg-white/[0.18] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  aria-pressed={lang === 'ja'}
                  onClick={() => setLang('ja')}
                  className={`cursor-pointer rounded-md px-2 py-1.5 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 ${
                    lang === 'ja'
                      ? 'bg-white/[0.18] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  日本語
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
