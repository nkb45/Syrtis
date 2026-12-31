import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Film,
  Flame,
  History,
  Home,
  ListVideo,
  Maximize2,
  Menu,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { type FormEvent, type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type SyrTubeTheme, useSyrTubeTheme } from '../core/syrTubeTheme';
import type { HistoryItem } from '../core/types';
import { useUiLang } from '../core/uiLang';
import { normalizeAndValidateClientUrl } from '../core/urlUtils';
import {
  buildYouTubeStreamUrl,
  clearSearchHistory,
  fetchYouTubeMedia,
  fetchYouTubePlaylist,
  fetchYouTubeRelated,
  fetchYouTubeSearch,
  fetchYouTubeSuggestions,
  fetchYouTubeTrending,
  fetchYouTubeVideoMeta,
  formatDuration,
  formatViewCount,
  loadAutoplayNext,
  loadSavedPlaylists,
  loadSearchHistory,
  loadWatchedVideoMetaMap,
  removeSearchHistoryItem,
  saveAutoplayNext,
  saveSearchHistoryItem,
  saveWatchedVideoMeta,
  toggleSavedPlaylist,
  type SyrtisChannel,
  type SyrtisPlaylist,
  type SyrtisVideo,
  type WatchedVideoMeta,
  type YouTubeDurationFilter,
  type YouTubeQualityOption,
  type YouTubeSearchTypeFilter,
  type YouTubeSortFilter,
  type YouTubeStreamQuality,
  type YouTubeUploadDateFilter,
  type YouTubeVideoDetail,
  type YouTubeVideoSummary,
} from '../core/youtubeClient';
import {
  buildYouTubeChannelUrl,
  buildYouTubeHomeUrl,
  buildYouTubeLibraryUrl,
  buildYouTubeSearchUrl,
  buildYouTubeShortsUrl,
  buildYouTubeThumbnailUrl,
  buildYouTubeTrendingUrl,
  buildYouTubeWatchUrl,
  extractYouTubeVideoId,
  type ParsedYouTubeUrl,
  parseYouTubeUrl,
} from '../core/youtubeUtils';
import {
  ChannelView,
  GLASS_CARD,
  getDisplayDuration,
  getDisplayPublished,
  getDisplayViews,
  LibraryView,
  PlaylistView,
  SyrtisChannelCard,
  SyrtisPlaylistCard,
  SyrtisVideoCard,
  TrendingView,
  VideoSkeletonGrid,
} from './SyrtisDiscoveryViews';

function parseDirectHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  const validated = normalizeAndValidateClientUrl(trimmed);
  return validated.ok ? validated.normalizedUrl : null;
}

interface YouTubeViewportProps {
  parsed: ParsedYouTubeUrl;
  isActive: boolean;
  isPreviewed?: boolean;
  previewStyle?: React.CSSProperties;
  useChromeTopInset?: boolean;
  reloadKey: number;
  canGoBack: boolean;
  libraryHistory: HistoryItem[];
  onNavigate: (url: string, options?: { newTab?: boolean }) => void;
  onGoBack: () => void;
  onTitleUpdate?: (title: string) => void;
  onLoadingChange?: (isLoading: boolean) => void;
  onGoHome?: () => void;
}

interface YtDlpPlayerProps {
  videoId: string;
  startSeconds?: number;
  isShort?: boolean;
  isJa: boolean;
  reloadKey: number;
  theme?: SyrTubeTheme;
  onBack?: () => void;
  onSwitchMode?: () => void;
  switchModeLabel?: string;
  onEnded?: () => void;
  onMetaHint?: (meta: { title?: string; channelTitle?: string; durationSeconds?: number | null }) => void;
}

function YtDlpVideoPlayer({
  videoId,
  startSeconds,
  isShort = false,
  isJa,
  reloadKey,
  theme = 'syrtis',
  onBack,
  onSwitchMode,
  switchModeLabel,
  onEnded,
  onMetaHint,
}: YtDlpPlayerProps) {
  const isYt = theme === 'youtube';
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const qualityMenuRef = useRef<HTMLDivElement | null>(null);
  const didApplyInitialStartRef = useRef(false);
  const pendingResumeTimeRef = useRef<number | null>(null);
  const wasPlayingBeforeSwitchRef = useRef(false);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  const [qualities, setQualities] = useState<YouTubeQualityOption[]>([]);
  const [selectedQuality, setSelectedQuality] = useState<YouTubeStreamQuality>('360p');
  const [mediaLoading, setMediaLoading] = useState(true);
  const [isBuffering, setIsBuffering] = useState(false);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const onMetaHintRef = useRef(onMetaHint);
  onMetaHintRef.current = onMetaHint;

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    didApplyInitialStartRef.current = false;
    pendingResumeTimeRef.current = null;
    wasPlayingBeforeSwitchRef.current = false;
    setMediaLoading(true);
    setIsBuffering(false);
    setQualityMenuOpen(false);
    setErrorMessage(null);
    setQualities([]);
    setSelectedQuality('360p');
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);

    fetchYouTubeMedia(videoId, controller.signal)
      .then((res) => {
        if (cancelled) return;
        if (!res.ok || !res.qualities || res.qualities.length === 0) {
          setErrorMessage(
            res.code === 'NO_COMPATIBLE_FORMAT'
              ? isJa
                ? 'この動画は現在再生できない形式です。'
                : 'This video format is currently unavailable.'
              : isJa
                ? '動画を読み込めませんでした。再試行してください。'
                : 'Unable to load this video. Please retry.'
          );
          setMediaLoading(false);
          return;
        }
        setQualities(res.qualities);
        const preferred =
          (res.defaultQuality && res.qualities.find((q) => q.quality === res.defaultQuality)?.quality) ||
          res.qualities.find((q) => q.quality === '360p')?.quality ||
          res.qualities[0].quality;
        setSelectedQuality(preferred);
        onMetaHintRef.current?.({
          title: res.title,
          channelTitle: res.channelTitle,
          durationSeconds: res.durationSeconds ?? null,
        });
        setMediaLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setMediaLoading(false);
        setErrorMessage(
          isJa
            ? '動画を読み込めませんでした。再試行してください。'
            : 'Unable to load this video. Please retry.'
        );
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isJa, reloadKey, retryCount, videoId]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!qualityMenuOpen) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (qualityMenuRef.current && !qualityMenuRef.current.contains(ev.target as Node)) {
        setQualityMenuOpen(false);
      }
    };
    const onKeyDown = (ev: globalThis.KeyboardEvent) => {
      if (ev.key === 'Escape') setQualityMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [qualityMenuOpen]);

  const selectedOption = qualities.find((q) => q.quality === selectedQuality) ?? qualities[0];
  const needsSeparateAudio = Boolean(selectedOption?.requiresAudio);

  const streamUrl =
    !mediaLoading && !errorMessage && qualities.length > 0
      ? `${buildYouTubeStreamUrl(videoId, selectedQuality)}&r=${reloadKey}-${retryCount}`
      : null;

  const audioStreamUrl =
    needsSeparateAudio && streamUrl
      ? `${buildYouTubeStreamUrl(videoId, 'audio')}&r=${reloadKey}-${retryCount}`
      : null;

  const syncAudioElement = useCallback(
    (action: 'play' | 'pause' | 'seek' | 'volume', time?: number) => {
      const a = audioRef.current;
      const v = videoRef.current;
      if (!a || !audioStreamUrl) return;
      if (action === 'volume' && v) {
        a.muted = v.muted;
        a.volume = v.volume;
        return;
      }
      if (action === 'seek' && typeof time === 'number' && Number.isFinite(time)) {
        try {
          a.currentTime = time;
        } catch {
          // ignore seek errors
        }
        return;
      }
      if (action === 'pause') {
        a.pause();
        return;
      }
      if (action === 'play') {
        if (v) {
          a.muted = v.muted;
          a.volume = v.volume;
          if (Math.abs((a.currentTime || 0) - (v.currentTime || 0)) > 0.35) {
            try {
              a.currentTime = v.currentTime;
            } catch {
              // ignore seek errors
            }
          }
        }
        void a.play().catch(() => {});
      }
    },
    [audioStreamUrl]
  );

  const handleLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el) return;
    if (Number.isFinite(el.duration) && el.duration > 0) {
      setDuration(el.duration);
    }
    let targetTime: number | null = null;
    let shouldPlay = false;
    if (pendingResumeTimeRef.current !== null) {
      targetTime = pendingResumeTimeRef.current;
      pendingResumeTimeRef.current = null;
      shouldPlay = wasPlayingBeforeSwitchRef.current;
      wasPlayingBeforeSwitchRef.current = false;
    } else if (!didApplyInitialStartRef.current && startSeconds && startSeconds > 0) {
      didApplyInitialStartRef.current = true;
      targetTime = Math.floor(startSeconds);
    }
    if (targetTime !== null) {
      try {
        el.currentTime = targetTime;
      } catch {
        // ignore seek errors
      }
      syncAudioElement('seek', targetTime);
    }
    syncAudioElement('volume');
    if (shouldPlay) {
      void el.play().catch(() => {});
      syncAudioElement('play');
    }
  };

  const handleTogglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el || !streamUrl) return;
    if (el.paused || el.ended) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [streamUrl]);

  const handleToggleMute = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setIsMuted(el.muted);
    if (audioRef.current) {
      audioRef.current.muted = el.muted;
    }
  }, []);

  const handleSeek = (value: number) => {
    const el = videoRef.current;
    if (!el || !Number.isFinite(value)) return;
    try {
      el.currentTime = value;
      setCurrentTime(value);
      syncAudioElement('seek', value);
    } catch {
      // ignore seek errors
    }
  };

  const handleQualityChange = (next: YouTubeStreamQuality) => {
    setQualityMenuOpen(false);
    if (next === selectedQuality) return;
    const el = videoRef.current;
    if (el) {
      pendingResumeTimeRef.current = el.currentTime || 0;
      wasPlayingBeforeSwitchRef.current = !el.paused && !el.ended;
      el.pause();
    }
    audioRef.current?.pause();
    setIsBuffering(true);
    setSelectedQuality(next);
  };

  const handleToggleFullscreen = useCallback(async () => {
    const el = wrapperRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      // Fullscreen may be blocked by iframe/browser policy
    }
  }, []);

  const watchExternalUrl = isShort
    ? buildYouTubeShortsUrl(videoId)
    : buildYouTubeWatchUrl(videoId, startSeconds);

  const currentQualityShort =
    selectedOption?.quality === 'best'
      ? selectedOption.height
        ? `${selectedOption.height}p`
        : 'HD'
      : selectedOption?.quality || selectedQuality;

  return (
    <div
      ref={wrapperRef}
      className={`flex flex-col overflow-visible bg-black ${
        isYt ? 'rounded-xl' : 'rounded-xl border border-white/10'
      } ${isShort ? 'mx-auto w-full max-w-[380px]' : 'w-full'}`}
    >
      <div
        className={`relative w-full overflow-hidden rounded-t-xl bg-black ${
          isFullscreen
            ? 'flex-1'
            : isShort
              ? 'aspect-[9/16] max-h-[68vh]'
              : 'aspect-video'
        }`}
      >
        {streamUrl && (
          <video
            key={streamUrl}
            ref={videoRef}
            src={streamUrl}
            muted={needsSeparateAudio ? true : isMuted}
            playsInline
            preload="metadata"
            onClick={handleTogglePlay}
            onLoadedMetadata={handleLoadedMetadata}
            onCanPlay={() => setIsBuffering(false)}
            onWaiting={() => {
              setIsBuffering(true);
              syncAudioElement('pause');
            }}
            onPlaying={() => {
              setIsBuffering(false);
              setIsPlaying(true);
              syncAudioElement('play');
            }}
            onPlay={() => {
              setIsPlaying(true);
              syncAudioElement('play');
            }}
            onPause={() => {
              setIsPlaying(false);
              syncAudioElement('pause');
            }}
            onSeeked={(e) => syncAudioElement('seek', e.currentTarget.currentTime)}
            onEnded={() => {
              setIsPlaying(false);
              syncAudioElement('pause');
              onEndedRef.current?.();
            }}
            onVolumeChange={(e) => {
              if (!needsSeparateAudio) {
                setIsMuted(e.currentTarget.muted);
              } else if (audioRef.current) {
                audioRef.current.volume = e.currentTarget.volume;
              }
            }}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              setCurrentTime(t);
              const a = audioRef.current;
              if (audioStreamUrl && a && !a.paused && Math.abs((a.currentTime || 0) - t) > 0.4) {
                try {
                  a.currentTime = t;
                } catch {
                  // ignore drift correction errors
                }
              }
            }}
            onDurationChange={(e) => {
              if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
                setDuration(e.currentTarget.duration);
              }
            }}
            onError={() => {
              setIsBuffering(false);
              setErrorMessage(
                isJa
                  ? '動画を再生できませんでした。再試行してください。'
                  : 'Failed to play this video. Please retry.'
              );
              setIsPlaying(false);
            }}
            className="h-full w-full cursor-pointer bg-black object-contain"
          />
        )}

        {audioStreamUrl && (
          <audio
            key={audioStreamUrl}
            ref={audioRef}
            src={audioStreamUrl}
            muted={isMuted}
            preload="metadata"
            onLoadedMetadata={() => {
              const v = videoRef.current;
              const a = audioRef.current;
              if (!v || !a) return;
              a.muted = isMuted;
              a.volume = v.volume;
              try {
                a.currentTime = v.currentTime || 0;
              } catch {
                // ignore seek errors
              }
              if (!v.paused && !v.ended) {
                void a.play().catch(() => {});
              }
            }}
            className="hidden"
          />
        )}

        {(mediaLoading || (isBuffering && !errorMessage)) && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40">
            <RefreshCw className="h-6 w-6 animate-spin text-white/75" />
          </div>
        )}

        {!mediaLoading && errorMessage && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950 p-5 text-center">
            <div className="flex max-w-md items-start gap-2 text-xs leading-relaxed text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{errorMessage}</span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setRetryCount((n) => n + 1)}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-white/90 px-4 text-xs font-medium text-neutral-950 hover:bg-white"
              >
                <RefreshCw className="h-3 w-3" />
                <span>{isJa ? '再試行' : 'Retry'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Seek bar */}
      {streamUrl && duration > 0 && (
        <div
          className={`flex items-center gap-2 px-3 pt-2 pb-1 ${
            isYt ? 'bg-[#181818]' : 'border-t border-white/10 bg-[#121212]'
          }`}
        >
          <span className="w-10 shrink-0 text-right font-mono text-[10.5px] text-white/65 tabular-nums">
            {formatDuration(currentTime) || '0:00'}
          </span>
          <input
            type="range"
            min={0}
            max={duration}
            step={0.5}
            value={Math.min(currentTime, duration)}
            onChange={(e) => handleSeek(Number(e.target.value))}
            aria-label={isJa ? 'シーク' : 'Seek'}
            className={`h-1.5 flex-1 cursor-pointer ${isYt ? 'accent-[#ff0000]' : 'accent-white'}`}
          />
          <span className="w-10 shrink-0 font-mono text-[10.5px] text-white/65 tabular-nums">
            {formatDuration(duration) || '0:00'}
          </span>
        </div>
      )}

      <div
        className={`relative flex flex-wrap items-center justify-between gap-2 rounded-b-xl px-3 py-2 ${
          isYt
            ? 'bg-[#181818]'
            : 'border-t border-white/[0.12] bg-black/45 backdrop-blur-xl'
        }`}
      >
        <div className="flex items-center gap-1.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{isJa ? '戻る' : 'Back'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleTogglePlay}
            disabled={!streamUrl || Boolean(errorMessage)}
            aria-label={isPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-white/90 px-3 text-xs font-medium text-neutral-950 hover:bg-white disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (needsSeparateAudio) {
                setIsMuted((prev) => {
                  const next = !prev;
                  if (audioRef.current) audioRef.current.muted = next;
                  return next;
                });
              } else {
                handleToggleMute();
              }
            }}
            disabled={!streamUrl || Boolean(errorMessage)}
            aria-label={isMuted ? (isJa ? 'ミュート解除' : 'Unmute') : isJa ? 'ミュート' : 'Mute'}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-white/10 text-white/85 hover:bg-white/20 hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {qualities.length > 0 && (
            <div ref={qualityMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setQualityMenuOpen((prev) => !prev)}
                aria-label={isJa ? '画質を変更' : 'Change quality'}
                aria-expanded={qualityMenuOpen}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-white/10 px-2.5 text-xs font-medium text-white/90 hover:bg-white/20 hover:text-white"
              >
                <Settings className="h-3.5 w-3.5" />
                <span className="tabular-nums">{currentQualityShort}</span>
              </button>
              {qualityMenuOpen && (
                <div
                  role="menu"
                  aria-label={isJa ? '画質' : 'Quality'}
                  className="absolute right-0 bottom-10 z-50 min-w-[132px] overflow-hidden rounded-xl border border-white/15 bg-[#1b1b1b]/95 py-1 shadow-[0_12px_32px_rgba(0,0,0,0.65)] backdrop-blur-xl"
                >
                  <div className="border-b border-white/10 px-3 py-1.5 text-[11px] font-medium text-white/55">
                    {isJa ? '画質' : 'Quality'}
                  </div>
                  {qualities.map((q) => {
                    const active = q.quality === selectedQuality;
                    const display =
                      q.quality === 'best'
                        ? q.height
                          ? `${q.height}p`
                          : q.label
                        : q.quality;
                    return (
                      <button
                        key={q.quality}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => handleQualityChange(q.quality)}
                        className={`flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left text-xs transition-colors ${
                          active
                            ? 'bg-white/15 font-semibold text-white'
                            : 'text-white/80 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <span className="tabular-nums">{display}</span>
                        {active && <Check className="h-3.5 w-3.5 shrink-0 text-white" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {onSwitchMode && switchModeLabel && (
            <button
              type="button"
              onClick={onSwitchMode}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-white/10 px-2.5 text-xs text-white/85 hover:bg-white/20 hover:text-white"
            >
              <Film className="h-3.5 w-3.5" />
              <span>{switchModeLabel}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            aria-label={
              isFullscreen
                ? isJa
                  ? '全画面を終了'
                  : 'Exit fullscreen'
                : isJa
                  ? '全画面表示'
                  : 'Fullscreen'
            }
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-white/10 px-2.5 text-xs text-white/85 hover:bg-white/20 hover:text-white"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {isFullscreen
                ? isJa
                  ? '解除'
                  : 'Exit'
                : isJa
                  ? '全画面'
                  : 'Fullscreen'}
            </span>
          </button>
          <a
            href={watchExternalUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={isJa ? 'YouTube で開く' : 'Open on YouTube'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white/75 hover:bg-white/20 hover:text-white"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}

export function YouTubeViewport({
  parsed,
  isActive,
  isPreviewed = false,
  previewStyle,
  useChromeTopInset = false,
  reloadKey,
  canGoBack,
  libraryHistory,
  onNavigate,
  onGoBack,
  onTitleUpdate,
  onLoadingChange,
}: YouTubeViewportProps) {
  const [uiLang] = useUiLang();
  const [syrTubeTheme] = useSyrTubeTheme();
  const isYtTheme = syrTubeTheme === 'youtube';
  const [ytSidebarExpanded, setYtSidebarExpanded] = useState(true);
  const [ytMobileDrawerOpen, setYtMobileDrawerOpen] = useState(false);
  const isJa = uiLang === 'ja';
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const [searchDraft, setSearchDraft] = useState(parsed.query || '');
  const [searchFocused, setSearchFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);
  const [searchHistory, setSearchHistory] = useState<string[]>(() => loadSearchHistory());
  const [savedPlaylists, setSavedPlaylists] = useState<SyrtisPlaylist[]>(() => loadSavedPlaylists());
  const [autoplayNext, setAutoplayNext] = useState<boolean>(() => loadAutoplayNext());
  const [watchedMetaMap, setWatchedMetaMap] = useState<Record<string, WatchedVideoMeta>>(() =>
    loadWatchedVideoMetaMap()
  );
  const [region, setRegion] = useState<string>('JP');

  // Search state
  const [searchVideos, setSearchVideos] = useState<SyrtisVideo[]>([]);
  const [searchChannels, setSearchChannels] = useState<SyrtisChannel[]>([]);
  const [searchPlaylists, setSearchPlaylists] = useState<SyrtisPlaylist[]>([]);
  const [searchItems, setSearchItems] = useState<YouTubeVideoSummary[]>([]);
  const [searchConfigured, setSearchConfigured] = useState<boolean | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchLoadingMore, setSearchLoadingMore] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchPage, setSearchPage] = useState(1);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [searchEstimated, setSearchEstimated] = useState<number | null>(null);
  const [typeFilter, setTypeFilter] = useState<YouTubeSearchTypeFilter>('all');
  const [uploadDateFilter, setUploadDateFilter] = useState<YouTubeUploadDateFilter>('all');
  const [durationFilter, setDurationFilter] = useState<YouTubeDurationFilter>('all');
  const [sortFilter, setSortFilter] = useState<YouTubeSortFilter>('relevance');

  // Home trending preview
  const [homeTrending, setHomeTrending] = useState<SyrtisVideo[]>([]);
  const [homeTrendingLoading, setHomeTrendingLoading] = useState(false);

  // Watch video, related, and active playlist queue
  const [videoDetail, setVideoDetail] = useState<YouTubeVideoDetail | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const [relatedVideos, setRelatedVideos] = useState<SyrtisVideo[]>([]);
  const [sameChannelVideos, setSameChannelVideos] = useState<SyrtisVideo[]>([]);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const [relatedError, setRelatedError] = useState<string | null>(null);
  const [activePlaylistMeta, setActivePlaylistMeta] = useState<SyrtisPlaylist | null>(null);
  const [activePlaylistItems, setActivePlaylistItems] = useState<SyrtisVideo[]>([]);
  const [playedVideoIds, setPlayedVideoIds] = useState<Set<string>>(() => new Set());

  const onLoadingChangeRef = useRef(onLoadingChange);
  onLoadingChangeRef.current = onLoadingChange;
  const onTitleUpdateRef = useRef(onTitleUpdate);
  onTitleUpdateRef.current = onTitleUpdate;
  const handleChildLoadingChange = useCallback((loading: boolean) => {
    onLoadingChangeRef.current?.(loading);
  }, []);
  const handleChildTitleUpdate = useCallback((title: string) => {
    onTitleUpdateRef.current?.(title);
  }, []);

  const handleToggleAutoplay = useCallback(() => {
    setAutoplayNext((prev) => {
      const next = !prev;
      saveAutoplayNext(next);
      return next;
    });
  }, []);

  const handleToggleSavePlaylist = useCallback((playlist: SyrtisPlaylist) => {
    const res = toggleSavedPlaylist(playlist);
    setSavedPlaylists(res.list);
  }, []);

  const handleRemoveSearchHistory = useCallback((q: string) => {
    setSearchHistory(removeSearchHistoryItem(q));
  }, []);

  const handleClearSearchHistory = useCallback(() => {
    setSearchHistory(clearSearchHistory());
  }, []);

  const activeVideoIdRef = useRef(parsed.videoId);
  activeVideoIdRef.current = parsed.videoId;

  const isPlaceholderTitle = (t: string | undefined | null, vid: string) =>
    !t || !t.trim() || t.trim() === `YouTube Video (${vid})` || t.trim() === `SyrTube (${vid})`;
  const isPlaceholderChannel = (c: string | undefined | null) =>
    !c || !c.trim() || c.trim() === 'YouTube' || c.trim() === 'SyrTube';

  const handlePlayerMetaHint = useCallback(
    (meta: { title?: string; channelTitle?: string; durationSeconds?: number | null }) => {
      const vid = activeVideoIdRef.current;
      if (!vid) return;
      const realTitle = !isPlaceholderTitle(meta.title, vid) ? meta.title!.trim() : undefined;
      const realChannel = !isPlaceholderChannel(meta.channelTitle)
        ? meta.channelTitle!.trim()
        : undefined;

      if (realTitle) {
        onTitleUpdateRef.current?.(realTitle);
      }
      if (realTitle || realChannel) {
        setWatchedMetaMap(
          saveWatchedVideoMeta(vid, {
            title: realTitle,
            channelName: realChannel,
          })
        );
      }
      setVideoDetail((prev) => {
        if (!prev || prev.videoId !== vid) {
          if (!realTitle && !realChannel && !meta.durationSeconds) return prev;
          return {
            videoId: vid,
            title: realTitle || '',
            channelTitle: realChannel || '',
            thumbnailUrl: buildYouTubeThumbnailUrl(vid),
            publishedAt: null,
            durationSeconds: meta.durationSeconds ?? null,
            viewCount: null,
            description: '',
            metadataSource: 'invidious',
          };
        }
        return {
          ...prev,
          title: isPlaceholderTitle(prev.title, vid) && realTitle ? realTitle : prev.title,
          channelTitle:
            isPlaceholderChannel(prev.channelTitle) && realChannel
              ? realChannel
              : prev.channelTitle,
          durationSeconds: prev.durationSeconds ?? meta.durationSeconds ?? null,
        };
      });
    },
    []
  );

  // Track played video IDs in current session
  useEffect(() => {
    if (!parsed.videoId) return;
    setPlayedVideoIds((prev) => {
      if (prev.has(parsed.videoId!)) return prev;
      const next = new Set(prev);
      next.add(parsed.videoId!);
      return next;
    });
  }, [parsed.videoId]);

  useEffect(() => {
    setSearchDraft(parsed.query || '');
    setSearchPage(1);
    setDescExpanded(false);
    setSearchFocused(false);
    setActiveSuggestionIdx(-1);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [parsed.canonicalUrl, parsed.query]);

  // Reset search pagination when filters change
  useEffect(() => {
    setSearchPage(1);
  }, [typeFilter, uploadDateFilter, durationFilter, sortFilter, region]);

  // Close search dropdown on outside click
  useEffect(() => {
    const onPointerDown = (ev: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(ev.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  // Debounced search suggestions
  useEffect(() => {
    const q = searchDraft.trim();
    if (
      !searchFocused ||
      !q ||
      q.length > 100 ||
      parseYouTubeUrl(q) ||
      extractYouTubeVideoId(q) ||
      parseDirectHttpUrl(q)
    ) {
      setSuggestions([]);
      setActiveSuggestionIdx(-1);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetchYouTubeSuggestions(q, region, controller.signal)
        .then((res) => {
          if (res.ok && Array.isArray(res.suggestions)) {
            setSuggestions(res.suggestions.slice(0, 8));
            setActiveSuggestionIdx(-1);
          }
        })
        .catch(() => {
          // ignore aborted requests
        });
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchDraft, searchFocused, region]);

  // Lookup table from currently loaded lists so Recently Watched shows real channel names even for older history items.
  const knownVideoMap = useMemo(() => {
    const map = new Map<string, { title?: string; channelName?: string | null; channelId?: string | null }>();
    const ingest = (list: SyrtisVideo[]) => {
      for (const v of list) {
        if (!v?.videoId) continue;
        map.set(v.videoId, {
          title: v.title,
          channelName: v.channelName,
          channelId: v.channelId,
        });
      }
    };
    ingest(homeTrending);
    ingest(searchVideos);
    ingest(relatedVideos);
    ingest(sameChannelVideos);
    ingest(activePlaylistItems);
    return map;
  }, [homeTrending, searchVideos, relatedVideos, sameChannelVideos, activePlaylistItems]);

  // Recent watched YouTube entries derived from existing libraryHistory enriched with cached channel metadata
  const recentYouTubeVideos = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{
      videoId: string;
      title: string;
      url: string;
      isShort: boolean;
      channelName: string | null;
      channelId: string | null;
    }> = [];
    for (const item of libraryHistory) {
      const p = parseYouTubeUrl(item.url);
      if (!p?.videoId || seen.has(p.videoId)) continue;
      seen.add(p.videoId);
      const cached = watchedMetaMap[p.videoId];
      const known = knownVideoMap.get(p.videoId);
      const rawHistoryTitle =
        item.title && !item.title.startsWith('http')
          ? item.title.replace(/^((SyrTube|SyrtisPlayer)(\s+Shorts)?|YouTube|Shorts)\s*·\s*/i, '')
          : '';
      const validHistoryTitle =
        rawHistoryTitle &&
        rawHistoryTitle !== `YouTube Video (${p.videoId})` &&
        rawHistoryTitle !== `SyrTube (${p.videoId})`
          ? rawHistoryTitle
          : '';
      const cleanTitle = cached?.title || known?.title || validHistoryTitle || p.videoId;
      const channelName = cached?.channelName || known?.channelName || null;
      const channelId = cached?.channelId || known?.channelId || null;
      out.push({
        videoId: p.videoId,
        title: cleanTitle,
        url: p.canonicalUrl,
        isShort: p.view === 'shorts',
        channelName,
        channelId,
      });
      if (out.length >= 24) break;
    }
    return out;
  }, [libraryHistory, watchedMetaMap, knownVideoMap]);

  useEffect(() => {
    if (parsed.view !== 'home') return;
    onLoadingChangeRef.current?.(false);
    onTitleUpdateRef.current?.('SyrTube');
  }, [parsed.view, reloadKey]);

  useEffect(() => {
    if (parsed.view !== 'library') return;
    onLoadingChangeRef.current?.(false);
    onTitleUpdateRef.current?.(isJa ? 'ライブラリ - SyrTube' : 'Library - SyrTube');
  }, [isJa, parsed.view, reloadKey]);

  // Load compact Trending preview on Home view
  useEffect(() => {
    if (parsed.view !== 'home') return;
    const controller = new AbortController();
    let cancelled = false;
    setHomeTrendingLoading(true);
    fetchYouTubeTrending({ region, category: 'all', page: 1, limit: 8, signal: controller.signal })
      .then((res) => {
        if (cancelled) return;
        if (res.ok && Array.isArray(res.items)) {
          setHomeTrending(res.items);
        } else {
          setHomeTrending([]);
        }
        setHomeTrendingLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setHomeTrendingLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [parsed.view, region, reloadKey]);

  useEffect(() => {
    if (parsed.view !== 'shorts' || parsed.videoId) return;
    onLoadingChangeRef.current?.(false);
    onTitleUpdateRef.current?.('SyrTube Shorts');
  }, [parsed.videoId, parsed.view, reloadKey]);

  useEffect(() => {
    if (parsed.view !== 'search' || parsed.query) return;
    onLoadingChangeRef.current?.(false);
    onTitleUpdateRef.current?.(isJa ? 'SyrTube 検索' : 'SyrTube Search');
  }, [isJa, parsed.query, parsed.view, reloadKey]);

  // Load Search results (unofficial YouTube.js / InnerTube)
  useEffect(() => {
    if (parsed.view !== 'search' || !parsed.query) {
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    const isFirstPage = searchPage === 1;
    if (isFirstPage) {
      setSearchLoading(true);
      onLoadingChangeRef.current?.(true);
    } else {
      setSearchLoadingMore(true);
    }
    setSearchError(null);

    fetchYouTubeSearch(parsed.query, {
      type: typeFilter,
      uploadDate: uploadDateFilter,
      duration: durationFilter,
      sort: sortFilter,
      page: searchPage,
      region,
      maxResults: 20,
      signal: controller.signal,
    })
      .then((res) => {
        if (cancelled) return;
        setSearchConfigured(res.configured);
        setSearchEstimated(res.estimatedResults ?? null);
        setSearchHasMore(Boolean(res.hasMore));
        setSearchError(res.ok ? null : res.error || null);

        const nextVideos = res.videos ?? [];
        const nextChannels = res.channels ?? [];
        const nextPlaylists = res.playlists ?? [];
        const nextItems = res.items ?? [];

        if (isFirstPage) {
          setSearchVideos(nextVideos);
          setSearchChannels(nextChannels);
          setSearchPlaylists(nextPlaylists);
          setSearchItems(nextItems);
        } else {
          setSearchVideos((prev) => {
            const seen = new Set(prev.map((v) => v.videoId));
            return [...prev, ...nextVideos.filter((v) => !seen.has(v.videoId))];
          });
          setSearchChannels((prev) => {
            const seen = new Set(prev.map((c) => c.channelId));
            return [...prev, ...nextChannels.filter((c) => !seen.has(c.channelId))];
          });
          setSearchPlaylists((prev) => {
            const seen = new Set(prev.map((p) => p.playlistId));
            return [...prev, ...nextPlaylists.filter((p) => !seen.has(p.playlistId))];
          });
          setSearchItems((prev) => {
            const seen = new Set(prev.map((v) => v.videoId));
            return [...prev, ...nextItems.filter((v) => !seen.has(v.videoId))];
          });
        }

        setSearchLoading(false);
        setSearchLoadingMore(false);
        onLoadingChangeRef.current?.(false);
        onTitleUpdateRef.current?.(`${parsed.query} - SyrTube`);
      })
      .catch(() => {
        if (cancelled) return;
        setSearchLoading(false);
        setSearchLoadingMore(false);
        onLoadingChangeRef.current?.(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    durationFilter,
    parsed.query,
    parsed.view,
    region,
    reloadKey,
    searchPage,
    sortFilter,
    typeFilter,
    uploadDateFilter,
  ]);

  // Load video metadata for Watch / Shorts view
  useEffect(() => {
    const vid = parsed.videoId;
    if (!vid) {
      setVideoDetail(null);
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    setVideoDetail((prev) => (prev?.videoId === vid ? prev : null));
    setVideoLoading(true);
    onLoadingChangeRef.current?.(true);

    fetchYouTubeVideoMeta(vid, controller.signal)
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.video) {
          const incoming = res.video;
          const incomingRealTitle = !isPlaceholderTitle(incoming.title, vid)
            ? incoming.title.trim()
            : '';
          const incomingRealChannel = !isPlaceholderChannel(incoming.channelTitle)
            ? incoming.channelTitle.trim()
            : '';
          setVideoDetail((prev) => {
            const sameVid = prev && prev.videoId === vid;
            const mergedTitle =
              incomingRealTitle || (sameVid && !isPlaceholderTitle(prev.title, vid) ? prev.title : '');
            const mergedChannel =
              incomingRealChannel ||
              (sameVid && !isPlaceholderChannel(prev.channelTitle) ? prev.channelTitle : '');
            const mergedDuration =
              incoming.durationSeconds ?? (sameVid ? prev.durationSeconds : null) ?? null;
            return {
              ...incoming,
              title: mergedTitle,
              channelTitle: mergedChannel,
              durationSeconds: mergedDuration,
            };
          });
          const bestTitle = incomingRealTitle || '';
          if (bestTitle) {
            onTitleUpdateRef.current?.(bestTitle);
          }
          if (incomingRealTitle || incomingRealChannel || incoming.channelId) {
            setWatchedMetaMap(
              saveWatchedVideoMeta(vid, {
                title: incomingRealTitle || undefined,
                channelName: incomingRealChannel || undefined,
                channelId: incoming.channelId ?? null,
              })
            );
          }
        }
        setVideoLoading(false);
        onLoadingChangeRef.current?.(false);
      })
      .catch(() => {
        if (cancelled) return;
        setVideoLoading(false);
        onLoadingChangeRef.current?.(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [parsed.videoId, reloadKey]);

  // Load real related & same-channel videos for Watch view
  useEffect(() => {
    if (parsed.view !== 'watch' || !parsed.videoId) {
      setRelatedVideos([]);
      setSameChannelVideos([]);
      setRelatedError(null);
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    setRelatedLoading(true);
    setRelatedError(null);

    fetchYouTubeRelated(parsed.videoId, region, controller.signal)
      .then((res) => {
        if (cancelled) return;
        if (res.ok) {
          setRelatedVideos(res.items || []);
          setSameChannelVideos(res.sameChannelItems || []);
        } else {
          setRelatedVideos([]);
          setSameChannelVideos([]);
          setRelatedError(res.error || null);
        }
        setRelatedLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setRelatedLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [parsed.videoId, parsed.view, region, reloadKey]);

  // Load active playlist queue when watching with ?list=...
  useEffect(() => {
    if (parsed.view !== 'watch' || !parsed.playlistId) {
      setActivePlaylistMeta(null);
      setActivePlaylistItems([]);
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    fetchYouTubePlaylist(parsed.playlistId, { page: 1, region, signal: controller.signal })
      .then((res) => {
        if (cancelled) return;
        if (res.ok) {
          setActivePlaylistMeta(res.playlist);
          setActivePlaylistItems(res.items || []);
        } else {
          setActivePlaylistMeta(null);
          setActivePlaylistItems([]);
        }
      })
      .catch(() => {
        if (cancelled) return;
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [parsed.playlistId, parsed.view, region, reloadKey]);

  const executeSearch = useCallback(
    (rawQuery: string) => {
      const q = rawQuery.trim();
      if (!q) return;
      setSearchFocused(false);
      setSuggestions([]);
      setActiveSuggestionIdx(-1);

      const parsedDirect = parseYouTubeUrl(q);
      if (parsedDirect) {
        setSearchDraft('');
        onNavigate(parsedDirect.canonicalUrl);
        return;
      }

      const directId = extractYouTubeVideoId(q);
      if (directId) {
        setSearchDraft('');
        onNavigate(
          parsed.view === 'shorts'
            ? buildYouTubeShortsUrl(directId)
            : buildYouTubeWatchUrl(directId)
        );
        return;
      }

      const directHttpUrl = parseDirectHttpUrl(q);
      if (directHttpUrl) {
        setSearchDraft('');
        onNavigate(directHttpUrl);
        return;
      }

      setSearchHistory(saveSearchHistoryItem(q));
      onNavigate(buildYouTubeSearchUrl(q));
    },
    [onNavigate, parsed.view]
  );

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    executeSearch(searchDraft);
  };

  const dropdownItems = useMemo(() => {
    const q = searchDraft.trim();
    if (q) return suggestions;
    return searchHistory.slice(0, 8);
  }, [searchDraft, suggestions, searchHistory]);

  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!searchFocused || dropdownItems.length === 0) {
      if (e.key === 'Escape') setSearchFocused(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveSuggestionIdx((prev) => (prev + 1) % dropdownItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveSuggestionIdx((prev) => (prev <= 0 ? dropdownItems.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setSearchFocused(false);
      setActiveSuggestionIdx(-1);
    } else if (e.key === 'Enter' && activeSuggestionIdx >= 0) {
      e.preventDefault();
      const picked = dropdownItems[activeSuggestionIdx];
      if (picked) {
        setSearchDraft(picked);
        executeSearch(picked);
      }
    }
  };

  const handleBackAction = () => {
    if (canGoBack) {
      onGoBack();
    } else {
      onNavigate(buildYouTubeHomeUrl());
    }
  };

  // Determine next video for autoplay & queue progression
  const nextAutoplayUrl = useMemo(() => {
    if (!parsed.videoId) return null;
    if (parsed.playlistId && activePlaylistItems.length > 0) {
      const idx = activePlaylistItems.findIndex((v) => v.videoId === parsed.videoId);
      if (idx >= 0 && idx + 1 < activePlaylistItems.length) {
        return buildYouTubeWatchUrl(
          activePlaylistItems[idx + 1].videoId,
          undefined,
          parsed.playlistId
        );
      }
    }
    const nextUnplayed = relatedVideos.find(
      (v) => v.videoId !== parsed.videoId && !playedVideoIds.has(v.videoId)
    );
    if (nextUnplayed) {
      return nextUnplayed.isShort
        ? buildYouTubeShortsUrl(nextUnplayed.videoId)
        : buildYouTubeWatchUrl(nextUnplayed.videoId);
    }
    return null;
  }, [activePlaylistItems, parsed.playlistId, parsed.videoId, playedVideoIds, relatedVideos]);

  const handlePlayerEnded = useCallback(() => {
    if (!autoplayNext || !nextAutoplayUrl) return;
    onNavigate(nextAutoplayUrl);
  }, [autoplayNext, nextAutoplayUrl, onNavigate]);

  const renderCompactSidebarVideo = (video: SyrtisVideo, playlistId?: string) => {
    const duration = getDisplayDuration(video);
    const views = getDisplayViews(video, isJa);
    const published = getDisplayPublished(video.publishedAt);
    const thumb = video.thumbnail || buildYouTubeThumbnailUrl(video.videoId);
    const isCurrent = video.videoId === parsed.videoId;
    const isPlayed = !isCurrent && playedVideoIds.has(video.videoId);
    const targetUrl = video.isShort
      ? buildYouTubeShortsUrl(video.videoId)
      : buildYouTubeWatchUrl(video.videoId, undefined, playlistId);

    return (
      <article
        key={`${playlistId || 'rel'}-${video.videoId}`}
        className={
          isYtTheme
            ? `flex gap-2 rounded-lg p-1 text-left transition-colors hover:bg-[#212121] ${
                isCurrent ? 'bg-[#272727]' : ''
              }`
            : `flex gap-2.5 rounded-xl p-2 text-left transition-colors hover:border-white/25 hover:bg-black/45 ${GLASS_CARD} ${
                isCurrent ? 'border-white/35 bg-white/[0.12]' : ''
              }`
        }
      >
        <button
          type="button"
          onClick={() => onNavigate(targetUrl)}
          className={`relative shrink-0 cursor-pointer overflow-hidden rounded-lg ${
            isYtTheme ? 'h-[94px] w-[168px] bg-[#212121]' : 'h-16 w-28 bg-black/60'
          }`}
        >
          {thumb && (
            <img
              src={thumb}
              alt={video.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          )}
          {duration && (
            <span className="absolute right-1 bottom-1 rounded bg-black/80 px-1 py-0.5 font-mono text-[10px] font-medium text-white tabular-nums">
              {duration}
            </span>
          )}
        </button>
        <div className="min-w-0 flex-1 space-y-0.5 py-0.5">
          <button
            type="button"
            onClick={() => onNavigate(targetUrl)}
            className="cursor-pointer text-left"
          >
            <p
              className={`line-clamp-2 font-medium ${
                isYtTheme
                  ? 'text-[13.5px] leading-snug text-[#f1f1f1]'
                  : 'text-xs text-white hover:underline'
              }`}
            >
              {video.title}
            </p>
          </button>
          {video.channelName &&
            (video.channelId ? (
              <button
                type="button"
                onClick={() => onNavigate(buildYouTubeChannelUrl(video.channelId!))}
                className={`block max-w-full cursor-pointer truncate text-[12px] ${
                  isYtTheme
                    ? 'text-[#aaaaaa] hover:text-[#f1f1f1]'
                    : 'text-white/60 hover:text-white hover:underline'
                }`}
              >
                {video.channelName}
              </button>
            ) : (
              <p className={`truncate text-[12px] ${isYtTheme ? 'text-[#aaaaaa]' : 'text-white/60'}`}>
                {video.channelName}
              </p>
            ))}
          <div
            className={`flex flex-wrap items-center gap-x-1 text-[11px] tabular-nums ${
              isYtTheme ? 'text-[#aaaaaa]' : 'text-white/45'
            }`}
          >
            {views && <span>{views}</span>}
            {views && published && <span aria-hidden="true">·</span>}
            {published && <span>{published}</span>}
            {isPlayed && (
              <span className={isYtTheme ? 'ml-1 text-[10.5px] text-[#f1f1f1]/70' : 'rounded bg-white/10 px-1 text-[9.5px] text-white/75'}>
                {isJa ? '視聴済み' : 'Watched'}
              </span>
            )}
          </div>
        </div>
      </article>
    );
  };

  const renderFallbackSummaryCard = (video: YouTubeVideoSummary) => (
    <SyrtisVideoCard
      key={video.videoId}
      video={{
        videoId: video.videoId,
        title: video.title,
        description: video.description || null,
        thumbnail: video.thumbnailUrl || buildYouTubeThumbnailUrl(video.videoId),
        channelId: video.channelId ?? null,
        channelName: video.channelTitle || null,
        channelThumbnail: video.channelThumbnail ?? null,
        viewCount: video.viewCount,
        viewCountText: video.viewCountText ?? null,
        publishedAt: video.publishedAt,
        duration: video.durationSeconds,
        durationText: video.durationText ?? null,
        isShort: Boolean(video.isShort),
        isLive: Boolean(video.isLive),
        source: 'youtubejs',
      }}
      isJa={isJa}
      onNavigate={onNavigate}
      showDescription
      theme={syrTubeTheme}
    />
  );

  const shortsIndex = parsed.videoId
    ? recentYouTubeVideos.findIndex((v) => v.videoId === parsed.videoId)
    : -1;

  const navBtnClass = (active: boolean) =>
    `inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors ${
      active
        ? 'border border-white/25 bg-white/20 text-white'
        : 'text-white/80 hover:bg-white/15 hover:text-white'
    }`;

  const guideNavItems: ReadonlyArray<{
    id: string;
    label: string;
    active: boolean;
    icon: typeof Home;
    onClick: () => void;
  }> = [
    {
      id: 'home',
      label: isJa ? 'ホーム' : 'Home',
      active: parsed.view === 'home',
      icon: Home,
      onClick: () => {
        setYtMobileDrawerOpen(false);
        onNavigate(buildYouTubeHomeUrl());
      },
    },
    {
      id: 'shorts',
      label: 'Shorts',
      active: parsed.view === 'shorts',
      icon: Film,
      onClick: () => {
        setYtMobileDrawerOpen(false);
        onNavigate('https://www.youtube.com/shorts');
      },
    },
    {
      id: 'trending',
      label: isJa ? 'トレンド' : 'Trending',
      active: parsed.view === 'trending',
      icon: Flame,
      onClick: () => {
        setYtMobileDrawerOpen(false);
        onNavigate(buildYouTubeTrendingUrl());
      },
    },
    {
      id: 'search',
      label: isJa ? '検索' : 'Search',
      active: parsed.view === 'search',
      icon: Search,
      onClick: () => {
        setYtMobileDrawerOpen(false);
        onNavigate(buildYouTubeSearchUrl(searchDraft || ''));
      },
    },
    {
      id: 'library',
      label: isJa ? 'ライブラリ' : 'Library',
      active: parsed.view === 'library',
      icon: ListVideo,
      onClick: () => {
        setYtMobileDrawerOpen(false);
        onNavigate(buildYouTubeLibraryUrl());
      },
    },
  ];

  const isWatchView = parsed.view === 'watch' && Boolean(parsed.videoId);

  const handleToggleYtMenu = () => {
    if (isWatchView || (typeof window !== 'undefined' && window.innerWidth < 1024)) {
      setYtMobileDrawerOpen((prev) => !prev);
    } else {
      setYtSidebarExpanded((prev) => !prev);
    }
  };

  return (
    <div
      style={!isActive && isPreviewed ? previewStyle : undefined}
      className={`h-full w-full flex-1 flex-col overflow-hidden ${
        isYtTheme
          ? 'bg-[#0f0f0f] text-[#f1f1f1]'
          : !isActive && isPreviewed
            ? 'bg-neutral-950/95 text-white'
            : 'bg-transparent text-white'
      } ${isActive || isPreviewed ? 'flex' : 'hidden'} ${useChromeTopInset ? 'pt-[var(--chrome-top-height,72px)]' : ''}`}
    >
      {/* Header: Authentic YouTube masthead or frosted Syrtis header */}
      <div
        className={
          isYtTheme
            ? 'relative z-20 flex h-auto shrink-0 flex-wrap items-center justify-between gap-2 bg-[#0f0f0f] px-3 py-2 sm:px-4 lg:h-14 lg:flex-nowrap lg:py-0'
            : 'relative z-20 flex shrink-0 flex-wrap items-center gap-2 border-b border-white/[0.12] bg-black/28 px-3 py-2 shadow-[0_6px_28px_rgba(0,0,0,0.22)] backdrop-blur-xl backdrop-saturate-150 sm:gap-3 sm:px-5 lg:flex-nowrap'
        }
      >
        <div className="flex shrink-0 items-center gap-1.5">
          {isYtTheme ? (
            <button
              type="button"
              onClick={handleToggleYtMenu}
              aria-label={isJa ? 'メニュー' : 'Menu'}
              title={isJa ? 'メニュー' : 'Menu'}
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-[#f1f1f1] hover:bg-[#272727]"
            >
              <Menu className="h-5 w-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleBackAction}
              aria-label={isJa ? '戻る' : 'Back'}
              title={isJa ? '戻る' : 'Back'}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white/85 hover:bg-white/15 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate(buildYouTubeHomeUrl())}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg px-1 py-0.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60"
          >
            {isYtTheme && (
              <span
                aria-hidden="true"
                className="flex h-[20px] w-[28px] shrink-0 items-center justify-center rounded-[6px] bg-[#ff0000]"
              >
                <span className="ml-0.5 block h-0 w-0 border-y-[4.5px] border-l-[7.5px] border-y-transparent border-l-white" />
              </span>
            )}
            <span
              className={
                isYtTheme
                  ? 'text-[18px] leading-none font-bold tracking-[-0.04em] text-[#f1f1f1]'
                  : 'flex items-baseline gap-1.5 text-[15px] font-semibold tracking-tight text-white [text-shadow:0_1px_6px_rgba(0,0,0,0.65)]'
              }
            >
              <span>SyrTube</span>
              {!isYtTheme && parsed.view === 'shorts' && (
                <span className="text-[11px] font-medium text-white/60">Shorts</span>
              )}
            </span>
          </button>
        </div>

        {/* Search box with debounced suggestions + history dropdown */}
        <div
          ref={searchBoxRef}
          className={`relative order-3 w-full min-w-0 lg:order-2 lg:mx-auto lg:flex-1 ${
            isYtTheme ? 'lg:max-w-[580px]' : 'lg:max-w-lg'
          }`}
        >
          <form
            onSubmit={handleSearchSubmit}
            className={
              isYtTheme
                ? 'flex h-10 w-full items-center overflow-hidden rounded-full border border-[#303030] bg-[#121212] transition-colors focus-within:border-[#3ea6ff]'
                : 'flex h-9 w-full items-center overflow-hidden rounded-full border border-white/[0.16] bg-white/[0.06] backdrop-blur-md transition-colors focus-within:border-white/40 focus-within:bg-black/42'
            }
          >
            <input
              type="text"
              value={searchDraft}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setSearchDraft(e.target.value);
                setSearchFocused(true);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder={
                parsed.view === 'shorts'
                  ? isJa
                    ? '検索、または URL・動画ID を入力'
                    : 'Search or paste URL / video ID'
                  : isJa
                    ? '検索、または URL・動画ID を入力'
                    : 'Search or paste URL / video ID'
              }
              aria-label={isJa ? '検索' : 'Search'}
              className={`h-full min-w-0 flex-1 bg-transparent px-4 text-[14px] focus:outline-none ${
                isYtTheme
                  ? 'text-[#f1f1f1] placeholder:text-[#888888]'
                  : 'text-[13px] text-white placeholder:text-white/50'
              }`}
            />
            {searchDraft && (
              <button
                type="button"
                onClick={() => {
                  setSearchDraft('');
                  setSuggestions([]);
                }}
                aria-label={isJa ? 'クリア' : 'Clear'}
                className="flex h-full w-9 shrink-0 cursor-pointer items-center justify-center text-white/55 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="submit"
              aria-label={isJa ? '検索' : 'Search'}
              className={
                isYtTheme
                  ? 'flex h-full w-16 shrink-0 cursor-pointer items-center justify-center border-l border-[#303030] bg-[#222222] text-[#f1f1f1] hover:bg-[#303030]'
                  : 'flex h-full w-11 shrink-0 cursor-pointer items-center justify-center border-l border-white/[0.12] bg-white/[0.05] text-white/85 hover:bg-white/[0.16] hover:text-white'
              }
            >
              <Search className="h-4 w-4" />
            </button>
          </form>

          {searchFocused && dropdownItems.length > 0 && (
            <div
              className={
                isYtTheme
                  ? 'absolute top-11 right-0 left-0 z-50 overflow-hidden rounded-2xl border border-[#303030] bg-[#212121] py-2 shadow-[0_12px_36px_rgba(0,0,0,0.65)]'
                  : 'absolute top-10 right-0 left-0 z-50 overflow-hidden rounded-2xl border border-white/[0.16] bg-neutral-950/92 py-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.6)] backdrop-blur-2xl'
              }
            >
              {!searchDraft.trim() && (
                <div className="flex items-center justify-between px-3.5 py-1 text-[10.5px] text-white/50">
                  <span>{isJa ? '検索履歴' : 'Recent searches'}</span>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleClearSearchHistory();
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 hover:text-white"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>{isJa ? '消去' : 'Clear'}</span>
                  </button>
                </div>
              )}
              {dropdownItems.map((item, idx) => {
                const isHistory = !searchDraft.trim();
                const isActiveIdx = idx === activeSuggestionIdx;
                return (
                  <div
                    key={`${isHistory ? 'h' : 's'}-${item}`}
                    className={`flex items-center gap-2 px-3 py-1.5 text-xs ${
                      isActiveIdx
                        ? isYtTheme
                          ? 'bg-[#383838] text-[#f1f1f1]'
                          : 'bg-white/15 text-white'
                        : isYtTheme
                          ? 'text-[#f1f1f1] hover:bg-[#303030]'
                          : 'text-white/85 hover:bg-white/10'
                    }`}
                  >
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setSearchDraft(item);
                        executeSearch(item);
                      }}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                    >
                      {isHistory ? (
                        <History className="h-3.5 w-3.5 shrink-0 text-white/45" />
                      ) : (
                        <Search className="h-3.5 w-3.5 shrink-0 text-white/45" />
                      )}
                      <span className="truncate">{item}</span>
                    </button>
                    {isHistory && (
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleRemoveSearchHistory(item);
                        }}
                        aria-label={isJa ? '削除' : 'Remove'}
                        className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/45 hover:bg-white/15 hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Navigation / Right Actions */}
        {isYtTheme ? (
          <div aria-hidden="true" className="hidden lg:order-3 lg:block lg:w-[132px] lg:shrink-0" />
        ) : (
          <nav
            aria-label="SyrTube navigation"
            className="order-2 ml-auto flex shrink-0 items-center gap-1 lg:order-3 lg:ml-0"
          >
            <button
              type="button"
              onClick={() => onNavigate(buildYouTubeHomeUrl())}
              aria-label={isJa ? 'ホーム' : 'Home'}
              title={isJa ? 'ホーム' : 'Home'}
              className={navBtnClass(parsed.view === 'home')}
            >
              <Home className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">{isJa ? 'ホーム' : 'Home'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate(buildYouTubeTrendingUrl())}
              aria-label={isJa ? 'トレンド' : 'Trending'}
              title={isJa ? 'トレンド' : 'Trending'}
              className={navBtnClass(parsed.view === 'trending')}
            >
              <Flame className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">{isJa ? 'トレンド' : 'Trending'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate(buildYouTubeSearchUrl(searchDraft || ''))}
              aria-label={isJa ? '検索' : 'Search'}
              title={isJa ? '検索' : 'Search'}
              className={navBtnClass(parsed.view === 'search')}
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">{isJa ? '検索' : 'Search'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('https://www.youtube.com/shorts')}
              aria-label="Shorts"
              title="Shorts"
              className={navBtnClass(parsed.view === 'shorts')}
            >
              <Film className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Shorts</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate(buildYouTubeLibraryUrl())}
              aria-label={isJa ? 'ライブラリ' : 'Library'}
              title={isJa ? 'ライブラリ' : 'Library'}
              className={navBtnClass(parsed.view === 'library')}
            >
              <ListVideo className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">{isJa ? 'ライブラリ' : 'Library'}</span>
            </button>
          </nav>
        )}
      </div>

      {/* Body Wrapper: Guide Sidebar (YouTube theme) + Main Scrollable Content */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {isYtTheme && !isWatchView && (
          <aside
            aria-label="SyrTube navigation"
            className={`hidden shrink-0 flex-col overflow-y-auto bg-[#0f0f0f] py-2 lg:flex ${
              ytSidebarExpanded ? 'w-[224px] px-3' : 'w-[72px] items-center px-1'
            }`}
          >
            {ytSidebarExpanded ? (
              <div className="space-y-0.5">
                {guideNavItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onClick}
                      className={`flex h-10 w-full cursor-pointer items-center gap-5 rounded-[10px] px-3 text-[14px] whitespace-nowrap transition-colors ${
                        item.active
                          ? 'bg-[#272727] font-semibold text-[#f1f1f1]'
                          : 'font-normal text-[#f1f1f1] hover:bg-[#212121]'
                      }`}
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex w-full flex-col items-center gap-1">
                {guideNavItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onClick}
                      className={`flex w-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-[10px] py-3 text-[10px] transition-colors ${
                        item.active
                          ? 'bg-[#272727] font-semibold text-[#f1f1f1]'
                          : 'text-[#f1f1f1] hover:bg-[#212121]'
                      }`}
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                      <span className="max-w-full truncate px-1">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>
        )}

        {/* Mobile / Watch slide-over Guide Drawer (YouTube theme) */}
        {isYtTheme && ytMobileDrawerOpen && (
          <div className="absolute inset-0 z-40 flex">
            <div
              className="absolute inset-0 bg-black/60"
              onClick={() => setYtMobileDrawerOpen(false)}
              aria-hidden="true"
            />
            <aside
              aria-label="SyrTube drawer navigation"
              className="relative z-10 flex h-full w-[240px] flex-col overflow-y-auto bg-[#0f0f0f] p-3 shadow-2xl"
            >
              <div className="space-y-0.5">
                {guideNavItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onClick}
                      className={`flex h-10 w-full cursor-pointer items-center gap-5 rounded-[10px] px-3 text-[14px] whitespace-nowrap transition-colors ${
                        item.active
                          ? 'bg-[#272727] font-semibold text-[#f1f1f1]'
                          : 'text-[#f1f1f1] hover:bg-[#212121]'
                      }`}
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </aside>
          </div>
        )}

      {/* Main Scrollable Content */}
      <div
        ref={scrollRef}
        className={`min-h-0 flex-1 overflow-y-auto ${
          isYtTheme ? 'px-4 py-4 sm:px-6' : 'px-4 py-5 sm:px-6'
        }`}
      >
        <div className={`mx-auto w-full ${isYtTheme ? 'max-w-[1680px]' : 'max-w-[1320px]'}`}>
          {/* HOME VIEW */}
          {parsed.view === 'home' && (
            <div className="space-y-7">
              {/* Compact Trending Preview */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Flame className={`h-4.5 w-4.5 ${isYtTheme ? 'text-[#f1f1f1]' : 'text-white/90'}`} />
                    <h1
                      className={
                        isYtTheme
                          ? 'text-lg font-bold tracking-tight text-[#f1f1f1]'
                          : 'text-base font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.75)]'
                      }
                    >
                      {isJa ? 'トレンド' : 'Trending'}
                    </h1>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(buildYouTubeTrendingUrl())}
                    className={
                      isYtTheme
                        ? 'inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#272727] px-3.5 py-1.5 text-xs font-medium text-[#f1f1f1] hover:bg-[#3f3f3f]'
                        : 'inline-flex cursor-pointer items-center gap-1 rounded-full border border-white/[0.14] bg-black/30 px-3 py-1 text-xs text-white/85 backdrop-blur-md hover:bg-black/45 hover:text-white'
                    }
                  >
                    <span>{isJa ? 'すべて見る' : 'View all'}</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {homeTrendingLoading ? (
                  <VideoSkeletonGrid count={4} theme={syrTubeTheme} />
                ) : homeTrending.length > 0 ? (
                  <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {homeTrending.slice(0, 8).map((video) => (
                      <SyrtisVideoCard
                        key={video.videoId}
                        video={video}
                        isJa={isJa}
                        onNavigate={onNavigate}
                        theme={syrTubeTheme}
                      />
                    ))}
                  </div>
                ) : (
                  <div
                    className={`rounded-2xl px-5 py-6 text-center text-xs ${
                      isYtTheme ? 'bg-[#181818] text-[#aaaaaa]' : `${GLASS_CARD} text-white/65`
                    }`}
                  >
                    {isJa
                      ? 'トレンド動画を読み込めませんでした。トレンドページから再試行できます。'
                      : 'Trending videos are currently unavailable. Retry from the Trending page.'}
                  </div>
                )}
              </section>

              {/* Saved Playlists Shortcut */}
              {savedPlaylists.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <ListVideo className={`h-4 w-4 ${isYtTheme ? 'text-[#f1f1f1]' : 'text-white/85'}`} />
                      <h2
                        className={
                          isYtTheme
                            ? 'text-base font-bold text-[#f1f1f1]'
                            : 'text-sm font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.75)]'
                        }
                      >
                        {isJa ? '保存済みプレイリスト' : 'Saved Playlists'}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(buildYouTubeLibraryUrl())}
                      className={`text-xs hover:underline ${
                        isYtTheme ? 'text-[#aaaaaa] hover:text-[#f1f1f1]' : 'text-white/65 hover:text-white'
                      }`}
                    >
                      {isJa ? 'ライブラリを開く' : 'Open library'}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
                    {savedPlaylists.slice(0, 4).map((pl) => (
                      <SyrtisPlaylistCard
                        key={pl.playlistId}
                        playlist={pl}
                        isJa={isJa}
                        onNavigate={onNavigate}
                        theme={syrTubeTheme}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Recently Watched */}
              <section className="space-y-3">
                <div className="flex items-baseline justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <History className={`h-4 w-4 ${isYtTheme ? 'text-[#f1f1f1]' : 'text-white/85'}`} />
                    <h2
                      className={
                        isYtTheme
                          ? 'text-base font-bold text-[#f1f1f1]'
                          : 'text-sm font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.75)]'
                      }
                    >
                      {isJa ? '最近視聴した動画' : 'Recently Watched'}
                    </h2>
                  </div>
                  {recentYouTubeVideos.length > 0 && (
                    <span
                      className={`text-xs tabular-nums ${
                        isYtTheme
                          ? 'text-[#aaaaaa]'
                          : 'text-white/55 [text-shadow:0_1px_6px_rgba(0,0,0,0.75)]'
                      }`}
                    >
                      {isJa
                        ? `${recentYouTubeVideos.length} 件`
                        : `${recentYouTubeVideos.length} items`}
                    </span>
                  )}
                </div>

                {recentYouTubeVideos.length > 0 ? (
                  <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {recentYouTubeVideos.slice(0, 12).map((item) => (
                      <SyrtisVideoCard
                        key={item.videoId}
                        video={{
                          videoId: item.videoId,
                          title: item.title,
                          description: null,
                          thumbnail: buildYouTubeThumbnailUrl(item.videoId),
                          channelId: item.channelId,
                          channelName: item.channelName,
                          channelThumbnail: null,
                          viewCount: null,
                          publishedAt: null,
                          duration: null,
                          isShort: item.isShort,
                          isLive: false,
                          source: 'history',
                        }}
                        isJa={isJa}
                        onNavigate={onNavigate}
                        theme={syrTubeTheme}
                      />
                    ))}
                  </div>
                ) : (
                  <div
                    className={`rounded-2xl px-5 py-8 text-center ${
                      isYtTheme ? 'bg-[#181818]' : GLASS_CARD
                    }`}
                  >
                    <p className={`text-sm font-medium ${isYtTheme ? 'text-[#f1f1f1]' : 'text-white/85'}`}>
                      {isJa ? 'まだ視聴履歴がありません' : 'No watch history yet'}
                    </p>
                    <p className={`mt-1.5 text-xs ${isYtTheme ? 'text-[#aaaaaa]' : 'text-white/60'}`}>
                      {isJa
                        ? '上のバーから動画の検索、または YouTube URL・動画ID の入力で再生できます。'
                        : 'Search or paste a YouTube URL / video ID in the bar above to start watching.'}
                    </p>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TRENDING VIEW */}
          {parsed.view === 'trending' && (
            <TrendingView
              region={region}
              onRegionChange={setRegion}
              isJa={isJa}
              reloadKey={reloadKey}
              onNavigate={onNavigate}
              onLoadingChange={handleChildLoadingChange}
              onTitleUpdate={handleChildTitleUpdate}
              theme={syrTubeTheme}
            />
          )}

          {/* CHANNEL VIEW */}
          {parsed.view === 'channel' && parsed.channelId && (
            <ChannelView
              channelId={parsed.channelId}
              region={region}
              isJa={isJa}
              reloadKey={reloadKey}
              onNavigate={onNavigate}
              onLoadingChange={handleChildLoadingChange}
              onTitleUpdate={handleChildTitleUpdate}
              theme={syrTubeTheme}
            />
          )}

          {/* PLAYLIST VIEW */}
          {parsed.view === 'playlist' && parsed.playlistId && (
            <PlaylistView
              playlistId={parsed.playlistId}
              region={region}
              isJa={isJa}
              reloadKey={reloadKey}
              savedPlaylists={savedPlaylists}
              onToggleSave={handleToggleSavePlaylist}
              onNavigate={onNavigate}
              onLoadingChange={handleChildLoadingChange}
              onTitleUpdate={handleChildTitleUpdate}
              theme={syrTubeTheme}
            />
          )}

          {/* LIBRARY VIEW */}
          {parsed.view === 'library' && (
            <LibraryView
              isJa={isJa}
              savedPlaylists={savedPlaylists}
              onRemovePlaylist={handleToggleSavePlaylist}
              recentVideos={recentYouTubeVideos}
              searchHistory={searchHistory}
              onRemoveSearchHistory={handleRemoveSearchHistory}
              onClearSearchHistory={handleClearSearchHistory}
              onNavigate={onNavigate}
              theme={syrTubeTheme}
            />
          )}

          {/* WATCH VIEW */}
          {parsed.view === 'watch' && parsed.videoId && (
            <div
              className={`grid grid-cols-1 gap-6 ${
                isYtTheme
                  ? 'mx-auto max-w-[1440px] lg:grid-cols-[minmax(0,1fr)_396px]'
                  : 'lg:grid-cols-[minmax(0,1fr)_350px]'
              }`}
            >
              <div className="min-w-0 space-y-3">
                <YtDlpVideoPlayer
                  videoId={parsed.videoId}
                  startSeconds={parsed.startSeconds}
                  isJa={isJa}
                  reloadKey={reloadKey}
                  theme={syrTubeTheme}
                  onMetaHint={handlePlayerMetaHint}
                  onEnded={handlePlayerEnded}
                  onBack={handleBackAction}
                  onSwitchMode={() => onNavigate(buildYouTubeShortsUrl(parsed.videoId!))}
                  switchModeLabel="Shorts"
                />

                {isYtTheme ? (
                  <div className="space-y-3">
                    <h1 className="min-h-[28px] text-[20px] leading-snug font-bold tracking-tight text-[#f1f1f1]">
                      {videoDetail?.title ||
                        watchedMetaMap[parsed.videoId]?.title ||
                        knownVideoMap.get(parsed.videoId)?.title ||
                        (videoLoading ? '' : '')}
                    </h1>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {videoDetail?.channelThumbnail ? (
                          <img
                            src={videoDetail.channelThumbnail}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="h-10 w-10 shrink-0 rounded-full bg-[#272727] object-cover"
                          />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#272727] text-sm font-semibold text-[#f1f1f1]">
                            {(
                              videoDetail?.channelTitle ||
                              watchedMetaMap[parsed.videoId]?.channelName ||
                              knownVideoMap.get(parsed.videoId)?.channelName ||
                              ''
                            )
                              .slice(0, 1)
                              .toUpperCase()}
                          </span>
                        )}
                        <div>
                          {(videoDetail?.channelId ||
                            watchedMetaMap[parsed.videoId]?.channelId ||
                            knownVideoMap.get(parsed.videoId)?.channelId) ? (
                            <button
                              type="button"
                              onClick={() =>
                                onNavigate(
                                  buildYouTubeChannelUrl(
                                    (videoDetail?.channelId ||
                                      watchedMetaMap[parsed.videoId!]?.channelId ||
                                      knownVideoMap.get(parsed.videoId!)?.channelId)!
                                  )
                                )
                              }
                              className="cursor-pointer text-left text-[15px] font-semibold text-[#f1f1f1] hover:underline"
                            >
                              {videoDetail?.channelTitle ||
                                watchedMetaMap[parsed.videoId]?.channelName ||
                                knownVideoMap.get(parsed.videoId)?.channelName}
                            </button>
                          ) : (
                            <p className="text-[15px] font-semibold text-[#f1f1f1]">
                              {videoDetail?.channelTitle ||
                                watchedMetaMap[parsed.videoId]?.channelName ||
                                knownVideoMap.get(parsed.videoId)?.channelName ||
                                ''}
                            </p>
                          )}
                          {videoDetail?.durationSeconds ? (
                            <p className="text-[12px] text-[#aaaaaa] tabular-nums">
                              {formatDuration(videoDetail.durationSeconds)}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleToggleAutoplay}
                        aria-pressed={autoplayNext}
                        className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-xs font-medium transition-colors ${
                          autoplayNext
                            ? 'bg-[#f1f1f1] text-[#0f0f0f] hover:bg-white'
                            : 'bg-[#272727] text-[#f1f1f1] hover:bg-[#3f3f3f]'
                        }`}
                      >
                        <Play className="h-3 w-3" />
                        <span>
                          {isJa
                            ? `自動再生: ${autoplayNext ? 'ON' : 'OFF'}`
                            : `Autoplay: ${autoplayNext ? 'ON' : 'OFF'}`}
                        </span>
                      </button>
                    </div>

                    {(videoDetail?.description ||
                      (videoDetail?.viewCount !== null && videoDetail?.viewCount !== undefined) ||
                      videoDetail?.publishedAt) && (
                      <div className="rounded-xl bg-[#272727] p-3 text-[13px] text-[#f1f1f1]">
                        <div className="mb-1.5 flex flex-wrap items-center gap-2 font-semibold tabular-nums">
                          {videoDetail?.viewCount !== null &&
                            videoDetail?.viewCount !== undefined && (
                              <span>{formatViewCount(videoDetail.viewCount, isJa)}</span>
                            )}
                          {videoDetail?.publishedAt && (
                            <span>{getDisplayPublished(videoDetail.publishedAt)}</span>
                          )}
                        </div>
                        {videoDetail?.description && (
                          <>
                            <p
                              className={`whitespace-pre-wrap leading-relaxed text-[#f1f1f1]/90 ${
                                descExpanded ? '' : 'line-clamp-3'
                              }`}
                            >
                              {videoDetail.description}
                            </p>
                            {videoDetail.description.length > 180 && (
                              <button
                                type="button"
                                onClick={() => setDescExpanded((prev) => !prev)}
                                className="mt-1.5 cursor-pointer text-[13px] font-semibold text-[#f1f1f1] hover:underline"
                              >
                                {descExpanded
                                  ? isJa
                                    ? '折りたたむ'
                                    : 'Show less'
                                  : isJa
                                    ? '…もっと見る'
                                    : '…more'}
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className={`rounded-2xl p-4 sm:p-5 ${GLASS_CARD}`}>
                    <h1 className="min-h-[28px] text-lg font-semibold leading-snug text-white sm:text-xl">
                      {videoDetail?.title ||
                        watchedMetaMap[parsed.videoId]?.title ||
                        knownVideoMap.get(parsed.videoId)?.title ||
                        ''}
                    </h1>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.12] pb-3">
                      <div className="flex items-center gap-2.5">
                        {videoDetail?.channelThumbnail ? (
                          <img
                            src={videoDetail.channelThumbnail}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="h-9 w-9 shrink-0 rounded-full border border-white/15 object-cover"
                          />
                        ) : (
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/15 text-sm font-semibold text-white/90">
                            {(
                              videoDetail?.channelTitle ||
                              watchedMetaMap[parsed.videoId]?.channelName ||
                              knownVideoMap.get(parsed.videoId)?.channelName ||
                              ''
                            )
                              .slice(0, 1)
                              .toUpperCase()}
                          </span>
                        )}
                        <div>
                          {(videoDetail?.channelId ||
                            watchedMetaMap[parsed.videoId]?.channelId ||
                            knownVideoMap.get(parsed.videoId)?.channelId) ? (
                            <button
                              type="button"
                              onClick={() =>
                                onNavigate(
                                  buildYouTubeChannelUrl(
                                    (videoDetail?.channelId ||
                                      watchedMetaMap[parsed.videoId!]?.channelId ||
                                      knownVideoMap.get(parsed.videoId!)?.channelId)!
                                  )
                                )
                              }
                              className="cursor-pointer text-left text-sm font-medium text-white hover:underline"
                            >
                              {videoDetail?.channelTitle ||
                                watchedMetaMap[parsed.videoId]?.channelName ||
                                knownVideoMap.get(parsed.videoId)?.channelName}
                            </button>
                          ) : (
                            <p className="text-sm font-medium text-white">
                              {videoDetail?.channelTitle ||
                                watchedMetaMap[parsed.videoId]?.channelName ||
                                knownVideoMap.get(parsed.videoId)?.channelName ||
                                ''}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-2 text-xs text-white/60">
                            {videoDetail?.viewCount !== null &&
                              videoDetail?.viewCount !== undefined && (
                                <span>{formatViewCount(videoDetail.viewCount, isJa)}</span>
                              )}
                            {videoDetail?.publishedAt && (
                              <span>{getDisplayPublished(videoDetail.publishedAt)}</span>
                            )}
                            {videoDetail?.durationSeconds ? (
                              <span className="font-mono">
                                {formatDuration(videoDetail.durationSeconds)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleToggleAutoplay}
                        aria-pressed={autoplayNext}
                        className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium backdrop-blur-md transition-colors ${
                          autoplayNext
                            ? 'border border-white/25 bg-white/20 text-white'
                            : 'border border-white/[0.12] bg-white/[0.06] text-white/65 hover:text-white'
                        }`}
                      >
                        <Play className="h-3 w-3" />
                        <span>
                          {isJa
                            ? `自動再生: ${autoplayNext ? 'ON' : 'OFF'}`
                            : `Autoplay: ${autoplayNext ? 'ON' : 'OFF'}`}
                        </span>
                      </button>
                    </div>

                    {videoDetail?.description && (
                      <div className="mt-3">
                        <p
                          className={`whitespace-pre-wrap text-xs leading-relaxed text-white/80 ${
                            descExpanded ? '' : 'line-clamp-3'
                          }`}
                        >
                          {videoDetail.description}
                        </p>
                        {videoDetail.description.length > 180 && (
                          <button
                            type="button"
                            onClick={() => setDescExpanded((prev) => !prev)}
                            className="mt-2 cursor-pointer text-xs font-medium text-white/80 hover:text-white hover:underline"
                          >
                            {descExpanded
                              ? isJa
                                ? '折りたたむ'
                                : 'Show less'
                              : isJa
                                ? 'もっと見る'
                                : 'Show more'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Sidebar: Playlist Queue / Related / Same Channel / Recently Watched */}
              <aside className="space-y-5">
                {parsed.playlistId && activePlaylistItems.length > 0 && (
                  <section className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="truncate text-sm font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.75)]">
                        {activePlaylistMeta?.title || (isJa ? 'プレイリスト再生キュー' : 'Playlist Queue')}
                      </h2>
                      <span className="shrink-0 text-[11px] text-white/55">
                        {activePlaylistItems.length}
                      </span>
                    </div>
                    <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                      {activePlaylistItems.map((v) =>
                        renderCompactSidebarVideo(v, parsed.playlistId)
                      )}
                    </div>
                  </section>
                )}

                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2
                      className={
                        isYtTheme
                          ? 'text-base font-bold text-[#f1f1f1]'
                          : 'text-sm font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.75)]'
                      }
                    >
                      {isJa ? '関連動画' : 'Related Videos'}
                    </h2>
                    {nextAutoplayUrl && (
                      <button
                        type="button"
                        onClick={() => onNavigate(nextAutoplayUrl)}
                        className={
                          isYtTheme
                            ? 'inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#272727] px-3 py-1 text-[11px] font-medium text-[#f1f1f1] transition-colors hover:bg-[#3f3f3f]'
                            : 'inline-flex cursor-pointer items-center gap-1 rounded-full border border-white/[0.14] bg-black/30 px-2.5 py-0.5 text-[11px] text-white/80 hover:bg-black/45 hover:text-white'
                        }
                      >
                        <span>{isJa ? '次を再生' : 'Next'}</span>
                        <ChevronRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  {relatedLoading && (
                    <div className="space-y-2.5">
                      {Array.from({ length: 4 }).map((_, i) => (
                        <div
                          key={i}
                          className={
                            isYtTheme
                              ? 'flex animate-pulse gap-2 rounded-lg'
                              : `flex animate-pulse gap-2.5 rounded-xl p-2 ${GLASS_CARD}`
                          }
                        >
                          <div
                            className={
                              isYtTheme
                                ? 'h-[94px] w-[168px] shrink-0 rounded-lg bg-[#272727]'
                                : 'h-16 w-28 shrink-0 rounded-lg bg-white/10'
                            }
                          />
                          <div className="flex-1 space-y-2 py-1">
                            <div
                              className={
                                isYtTheme
                                  ? 'h-3 w-4/5 rounded bg-[#272727]'
                                  : 'h-3 w-4/5 rounded bg-white/10'
                              }
                            />
                            <div
                              className={
                                isYtTheme
                                  ? 'h-2.5 w-1/2 rounded bg-[#272727]'
                                  : 'h-2.5 w-1/2 rounded bg-white/10'
                              }
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {!relatedLoading && relatedVideos.length > 0 && (
                    <div className="space-y-2.5">
                      {relatedVideos.slice(0, 14).map((v) => renderCompactSidebarVideo(v))}
                    </div>
                  )}

                  {!relatedLoading && relatedVideos.length === 0 && (
                    <p className={`rounded-xl p-4 text-xs text-white/65 ${GLASS_CARD}`}>
                      {relatedError
                        ? relatedError
                        : isJa
                          ? 'この動画の関連動画情報は取得できませんでした。'
                          : 'No related videos are available for this video.'}
                    </p>
                  )}
                </section>

                {sameChannelVideos.length > 0 && (
                  <section className="space-y-2.5">
                    <h2 className="text-sm font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.75)]">
                      {isJa ? '同じチャンネルの動画' : 'More from this channel'}
                    </h2>
                    <div className="space-y-2.5">
                      {sameChannelVideos.slice(0, 6).map((v) => renderCompactSidebarVideo(v))}
                    </div>
                  </section>
                )}

                {recentYouTubeVideos.filter((v) => v.videoId !== parsed.videoId).length > 0 && (
                  <section className="space-y-2.5">
                    <h2 className="text-sm font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.75)]">
                      {isJa ? '最近視聴した動画' : 'Recently Watched'}
                    </h2>
                    <div className="space-y-2.5">
                      {recentYouTubeVideos
                        .filter((v) => v.videoId !== parsed.videoId)
                        .slice(0, 6)
                        .map((item) =>
                          renderCompactSidebarVideo({
                            videoId: item.videoId,
                            title: item.title,
                            description: null,
                            thumbnail: buildYouTubeThumbnailUrl(item.videoId),
                            channelId: item.channelId,
                            channelName: item.channelName,
                            channelThumbnail: null,
                            viewCount: null,
                            publishedAt: null,
                            duration: null,
                            isShort: item.isShort,
                            isLive: false,
                            source: 'history',
                          })
                        )}
                    </div>
                  </section>
                )}
              </aside>
            </div>
          )}

          {/* SHORTS VIEW */}
          {parsed.view === 'shorts' && (
            <div className="flex flex-col items-center gap-4 py-2">
              {parsed.videoId ? (
                <>
                  <YtDlpVideoPlayer
                    videoId={parsed.videoId}
                    isShort
                    isJa={isJa}
                    reloadKey={reloadKey}
                    theme={syrTubeTheme}
                    onMetaHint={handlePlayerMetaHint}
                    onBack={handleBackAction}
                    onSwitchMode={() => onNavigate(buildYouTubeWatchUrl(parsed.videoId!))}
                    switchModeLabel={isJa ? '通常再生' : 'Watch'}
                  />
                  <div
                    className={`w-full max-w-[380px] rounded-2xl p-3.5 text-center ${
                      isYtTheme ? 'bg-[#181818]' : GLASS_CARD
                    }`}
                  >
                    <h1 className="min-h-[20px] text-sm font-semibold text-white">
                      {videoDetail?.title ||
                        watchedMetaMap[parsed.videoId]?.title ||
                        knownVideoMap.get(parsed.videoId)?.title ||
                        ''}
                    </h1>
                    {(videoDetail?.channelId ||
                      watchedMetaMap[parsed.videoId]?.channelId ||
                      knownVideoMap.get(parsed.videoId)?.channelId) ? (
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(
                            buildYouTubeChannelUrl(
                              (videoDetail?.channelId ||
                                watchedMetaMap[parsed.videoId!]?.channelId ||
                                knownVideoMap.get(parsed.videoId!)?.channelId)!
                            )
                          )
                        }
                        className="mt-1 cursor-pointer text-xs text-white/65 hover:text-white hover:underline"
                      >
                        {videoDetail?.channelTitle ||
                          watchedMetaMap[parsed.videoId]?.channelName ||
                          knownVideoMap.get(parsed.videoId)?.channelName}
                      </button>
                    ) : (
                      <p className="mt-1 text-xs text-white/60">
                        {videoDetail?.channelTitle ||
                          watchedMetaMap[parsed.videoId]?.channelName ||
                          knownVideoMap.get(parsed.videoId)?.channelName ||
                          ''}
                      </p>
                    )}
                    {recentYouTubeVideos.length > 1 && shortsIndex !== -1 && (
                      <div className="mt-3 flex items-center justify-center gap-2">
                        <button
                          type="button"
                          disabled={shortsIndex <= 0}
                          onClick={() => {
                            const prev = recentYouTubeVideos[shortsIndex - 1];
                            if (prev) onNavigate(buildYouTubeShortsUrl(prev.videoId));
                          }}
                          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-white/10 px-3 text-xs text-white hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                          <span>{isJa ? '前へ' : 'Prev'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={shortsIndex >= recentYouTubeVideos.length - 1}
                          onClick={() => {
                            const next = recentYouTubeVideos[shortsIndex + 1];
                            if (next) onNavigate(buildYouTubeShortsUrl(next.videoId));
                          }}
                          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-white/10 px-3 text-xs text-white hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <span>{isJa ? '次へ' : 'Next'}</span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="w-full space-y-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <h1
                      className={
                        isYtTheme
                          ? 'text-lg font-bold text-[#f1f1f1]'
                          : 'text-base font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.75)]'
                      }
                    >
                      {isJa ? '最近視聴した動画' : 'Recently Watched'}
                    </h1>
                    <span className="text-xs text-white/55">
                      {isJa
                        ? '上のバーから Shorts URL・動画ID を入力'
                        : 'Paste a Shorts URL or video ID above'}
                    </span>
                  </div>
                  {recentYouTubeVideos.length > 0 ? (
                    <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                      {[
                        ...recentYouTubeVideos.filter((v) => v.isShort),
                        ...recentYouTubeVideos.filter((v) => !v.isShort),
                      ].map((item) => (
                        <SyrtisVideoCard
                          key={item.videoId}
                          video={{
                            videoId: item.videoId,
                            title: item.title,
                            description: null,
                            thumbnail: buildYouTubeThumbnailUrl(item.videoId),
                            channelId: item.channelId,
                            channelName: item.channelName,
                            channelThumbnail: null,
                            viewCount: null,
                            publishedAt: null,
                            duration: null,
                            isShort: item.isShort,
                            isLive: false,
                            source: 'history',
                          }}
                          isJa={isJa}
                          onNavigate={onNavigate}
                          theme={syrTubeTheme}
                        />
                      ))}
                    </div>
                  ) : (
                    <div
                      className={`w-full rounded-2xl px-5 py-10 text-center ${
                        isYtTheme ? 'bg-[#181818]' : GLASS_CARD
                      }`}
                    >
                      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-white/10 backdrop-blur-md">
                        <Film className={`h-5 w-5 ${isYtTheme ? 'text-[#ff0000]' : 'text-white'}`} />
                      </div>
                      <p className="text-sm font-medium text-white/85">SyrTube Shorts</p>
                      <p className="mt-1.5 text-xs text-white/60">
                        {isJa
                          ? '上のバーから Shorts の URL または動画ID を入力して再生してください。'
                          : 'Paste a Shorts URL or video ID in the bar above to watch in vertical format.'}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* SEARCH VIEW */}
          {parsed.view === 'search' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <h1
                    className={
                      isYtTheme
                        ? 'text-lg font-bold tracking-tight text-[#f1f1f1]'
                        : 'text-base font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.75)]'
                    }
                  >
                    {parsed.query
                      ? isJa
                        ? `「${parsed.query}」の検索結果`
                        : `Search results for "${parsed.query}"`
                      : isJa
                        ? 'SyrTube 検索'
                        : 'SyrTube Search'}
                  </h1>
                  {parsed.query && searchEstimated !== null && searchEstimated > 0 && (
                    <p className={`text-[11px] tabular-nums ${isYtTheme ? 'text-[#aaaaaa]' : 'text-white/55'}`}>
                      {isJa
                        ? `約 ${searchEstimated.toLocaleString('ja-JP')} 件`
                        : `About ${searchEstimated.toLocaleString('en-US')} results`}
                    </p>
                  )}
                </div>
              </div>

              {/* Filter controls */}
              <div
                className={`flex flex-wrap items-center gap-2 ${
                  isYtTheme ? 'border-b border-[#272727] pb-3' : `rounded-2xl p-3 ${GLASS_CARD}`
                }`}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['all', isJa ? 'すべて' : 'All'],
                      ['video', isJa ? '動画' : 'Videos'],
                      ['shorts', 'Shorts'],
                      ['channel', isJa ? 'チャンネル' : 'Channels'],
                      ['playlist', isJa ? 'プレイリスト' : 'Playlists'],
                    ] as Array<[YouTubeSearchTypeFilter, string]>
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setTypeFilter(val)}
                      className={
                        isYtTheme
                          ? `cursor-pointer rounded-lg px-3 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors ${
                              typeFilter === val
                                ? 'bg-[#f1f1f1] text-[#0f0f0f]'
                                : 'bg-[#272727] text-[#f1f1f1] hover:bg-[#3f3f3f]'
                            }`
                          : `cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                              typeFilter === val
                                ? 'border border-white/25 bg-white/20 text-white'
                                : 'border border-white/[0.10] bg-white/[0.04] text-white/75 hover:bg-white/[0.12] hover:text-white'
                            }`
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <select
                    value={uploadDateFilter}
                    onChange={(e) => setUploadDateFilter(e.target.value as YouTubeUploadDateFilter)}
                    aria-label={isJa ? '投稿日' : 'Upload date'}
                    className={
                      isYtTheme
                        ? 'h-8 cursor-pointer rounded-lg border border-transparent bg-[#272727] px-2.5 text-xs font-medium text-[#f1f1f1] transition-colors hover:bg-[#3f3f3f] focus:border-[#3ea6ff] focus:outline-none'
                        : 'h-8 cursor-pointer rounded-lg border border-white/[0.14] bg-black/45 px-2.5 text-xs text-white focus:border-white/45 focus:outline-none'
                    }
                  >
                    <option value="all" className="bg-[#212121]">
                      {isJa ? '投稿日: 指定なし' : 'Date: Anytime'}
                    </option>
                    <option value="today" className="bg-[#212121]">
                      {isJa ? '今日' : 'Today'}
                    </option>
                    <option value="week" className="bg-[#212121]">
                      {isJa ? '今週' : 'This week'}
                    </option>
                    <option value="month" className="bg-[#212121]">
                      {isJa ? '今月' : 'This month'}
                    </option>
                    <option value="year" className="bg-[#212121]">
                      {isJa ? '今年' : 'This year'}
                    </option>
                  </select>

                  <select
                    value={durationFilter}
                    onChange={(e) => setDurationFilter(e.target.value as YouTubeDurationFilter)}
                    aria-label={isJa ? '動画時間' : 'Duration'}
                    className={
                      isYtTheme
                        ? 'h-8 cursor-pointer rounded-lg border border-transparent bg-[#272727] px-2.5 text-xs font-medium text-[#f1f1f1] transition-colors hover:bg-[#3f3f3f] focus:border-[#3ea6ff] focus:outline-none'
                        : 'h-8 cursor-pointer rounded-lg border border-white/[0.14] bg-black/45 px-2.5 text-xs text-white focus:border-white/45 focus:outline-none'
                    }
                  >
                    <option value="all" className="bg-[#212121]">
                      {isJa ? '時間: 指定なし' : 'Duration: Any'}
                    </option>
                    <option value="under_three_mins" className="bg-[#212121]">
                      {isJa ? '3分未満' : 'Under 3 min'}
                    </option>
                    <option value="three_to_twenty_mins" className="bg-[#212121]">
                      {isJa ? '3〜20分' : '3–20 min'}
                    </option>
                    <option value="over_twenty_mins" className="bg-[#212121]">
                      {isJa ? '20分以上' : 'Over 20 min'}
                    </option>
                  </select>

                  <select
                    value={sortFilter}
                    onChange={(e) => setSortFilter(e.target.value as YouTubeSortFilter)}
                    aria-label={isJa ? '並び替え' : 'Sort'}
                    className={
                      isYtTheme
                        ? 'h-8 cursor-pointer rounded-lg border border-transparent bg-[#272727] px-2.5 text-xs font-medium text-[#f1f1f1] transition-colors hover:bg-[#3f3f3f] focus:border-[#3ea6ff] focus:outline-none'
                        : 'h-8 cursor-pointer rounded-lg border border-white/[0.14] bg-black/45 px-2.5 text-xs text-white focus:border-white/45 focus:outline-none'
                    }
                  >
                    <option value="relevance" className="bg-[#212121]">
                      {isJa ? '関連度順' : 'Relevance'}
                    </option>
                    <option value="popularity" className="bg-[#212121]">
                      {isJa ? '人気順' : 'Popularity'}
                    </option>
                    <option value="newest" className="bg-[#212121]">
                      {isJa ? '新しい順（直近1か月）' : 'Newest (past month)'}
                    </option>
                  </select>
                </div>
              </div>

              {!parsed.query && (
                <div className="space-y-4">
                  <div
                    className={`rounded-2xl px-5 py-8 text-center ${
                      isYtTheme ? 'bg-[#181818]' : GLASS_CARD
                    }`}
                  >
                    <p
                      className={`text-sm font-medium ${
                        isYtTheme ? 'text-[#f1f1f1]' : 'text-white/85'
                      }`}
                    >
                      {isJa
                        ? '上の検索バーにキーワードを入力してください'
                        : 'Enter a keyword in the search bar above'}
                    </p>
                    <p
                      className={`mt-1.5 text-xs ${
                        isYtTheme ? 'text-[#aaaaaa]' : 'text-white/60'
                      }`}
                    >
                      {isJa
                        ? '動画・チャンネル・プレイリストを検索できます。'
                        : 'Search videos, channels, and playlists.'}
                    </p>
                  </div>

                  {searchHistory.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                            isYtTheme ? 'text-[#f1f1f1]' : 'text-white/75'
                          }`}
                        >
                          <Clock className="h-3.5 w-3.5" />
                          {isJa ? '検索履歴' : 'Search History'}
                        </span>
                        <button
                          type="button"
                          onClick={handleClearSearchHistory}
                          className={
                            isYtTheme
                              ? 'cursor-pointer text-[11px] text-[#aaaaaa] hover:text-[#f1f1f1]'
                              : 'cursor-pointer text-[11px] text-white/55 hover:text-white'
                          }
                        >
                          {isJa ? 'すべて削除' : 'Clear all'}
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {searchHistory.map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => executeSearch(q)}
                            className={
                              isYtTheme
                                ? 'cursor-pointer rounded-lg bg-[#272727] px-3 py-1.5 text-xs font-medium text-[#f1f1f1] transition-colors hover:bg-[#3f3f3f]'
                                : 'cursor-pointer rounded-full border border-white/[0.14] bg-black/30 px-3 py-1 text-xs text-white/85 backdrop-blur-md hover:bg-black/45 hover:text-white'
                            }
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {parsed.query && searchLoading && <VideoSkeletonGrid count={8} theme={syrTubeTheme} />}

              {parsed.query && !searchLoading && searchConfigured === false && (
                <div className={`space-y-3 rounded-2xl p-5 ${isYtTheme ? 'bg-[#181818]' : GLASS_CARD}`}>
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-200" />
                    <div className="space-y-1 text-xs leading-relaxed text-white/80">
                      <p className="font-semibold text-white">
                        {isJa
                          ? '検索エンジンが利用できません'
                          : 'Search engine is currently unavailable'}
                      </p>
                      <p>
                        {isJa
                          ? '動画URL・動画ID の直接入力再生はそのまま利用できます。'
                          : 'You can still play any video by pasting its URL or video ID.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {parsed.query && !searchLoading && searchError && (
                <div className="flex items-center gap-2 rounded-2xl border border-red-400/30 bg-red-950/35 px-4 py-3 text-xs text-red-200 backdrop-blur-xl">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{searchError}</span>
                </div>
              )}

              {parsed.query &&
                !searchLoading &&
                searchConfigured &&
                searchVideos.length === 0 &&
                searchChannels.length === 0 &&
                searchPlaylists.length === 0 &&
                searchItems.length === 0 &&
                !searchError && (
                  <p className={`rounded-2xl p-6 text-center text-sm ${isYtTheme ? 'bg-[#181818] text-[#aaaaaa]' : `${GLASS_CARD} text-white/65`}`}>
                    {isJa ? '一致する結果が見つかりませんでした。' : 'No matching results found.'}
                  </p>
                )}

              {parsed.query && !searchLoading && (
                <div className="space-y-6">
                  {searchChannels.length > 0 && (
                    <section className="space-y-2.5">
                      <h2 className={isYtTheme ? 'text-base font-bold text-[#f1f1f1]' : 'text-sm font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.75)]'}>
                        {isJa ? 'チャンネル' : 'Channels'}
                      </h2>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {searchChannels.map((ch) => (
                          <SyrtisChannelCard
                            key={ch.channelId}
                            channel={ch}
                            isJa={isJa}
                            onNavigate={onNavigate}
                            theme={syrTubeTheme}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {searchPlaylists.length > 0 && (
                    <section className="space-y-2.5">
                      <h2 className={isYtTheme ? 'text-base font-bold text-[#f1f1f1]' : 'text-sm font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.75)]'}>
                        {isJa ? 'プレイリスト' : 'Playlists'}
                      </h2>
                      <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                        {searchPlaylists.map((pl) => (
                          <SyrtisPlaylistCard
                            key={pl.playlistId}
                            playlist={pl}
                            isJa={isJa}
                            onNavigate={onNavigate}
                            theme={syrTubeTheme}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {searchVideos.length > 0 && (
                    <section className="space-y-2.5">
                      {(searchChannels.length > 0 || searchPlaylists.length > 0) && (
                        <h2 className={isYtTheme ? 'text-base font-bold text-[#f1f1f1]' : 'text-sm font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.75)]'}>
                          {isJa ? '動画' : 'Videos'}
                        </h2>
                      )}
                      <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                        {searchVideos.map((v) => (
                          <SyrtisVideoCard
                            key={v.videoId}
                            video={v}
                            isJa={isJa}
                            onNavigate={onNavigate}
                            showDescription
                            theme={syrTubeTheme}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {searchVideos.length === 0 && searchItems.length > 0 && (
                    <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                      {searchItems.map(renderFallbackSummaryCard)}
                    </div>
                  )}

                  {searchHasMore && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        disabled={searchLoadingMore}
                        onClick={() => setSearchPage((p) => p + 1)}
                        className={
                          isYtTheme
                            ? 'inline-flex h-9 cursor-pointer items-center gap-2 rounded-full bg-[#272727] px-5 text-xs font-medium text-[#f1f1f1] hover:bg-[#3f3f3f] disabled:cursor-not-allowed disabled:opacity-50'
                            : 'inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-white/[0.16] bg-black/35 px-5 text-xs font-medium text-white backdrop-blur-md hover:bg-black/50 disabled:cursor-not-allowed disabled:opacity-50'
                        }
                      >
                        {searchLoadingMore && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                        <span>{isJa ? 'さらに読み込む' : 'Load more'}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      </div>
    </div>
  );
}
