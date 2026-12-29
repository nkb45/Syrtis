import {
  AlertCircle,
  ArrowLeft,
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
  removeSearchHistoryItem,
  saveAutoplayNext,
  saveSearchHistoryItem,
  toggleSavedPlaylist,
  type SyrtisChannel,
  type SyrtisPlaylist,
  type SyrtisVideo,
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
  const didApplyInitialStartRef = useRef(false);
  const pendingResumeTimeRef = useRef<number | null>(null);
  const wasPlayingBeforeSwitchRef = useRef(false);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  const [qualities, setQualities] = useState<YouTubeQualityOption[]>([]);
  const [selectedQuality, setSelectedQuality] = useState<YouTubeStreamQuality>('best');
  const [mediaLoading, setMediaLoading] = useState(true);
  const [errorCode, setErrorCode] = useState<string | null>(null);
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
    setErrorCode(null);
    setErrorMessage(null);
    setQualities([]);
    setSelectedQuality('best');
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);

    fetchYouTubeMedia(videoId, controller.signal)
      .then((res) => {
        if (cancelled) return;
        if (!res.ok || !res.qualities || res.qualities.length === 0) {
          setErrorCode(res.code || 'YTDLP_FAILED');
          setErrorMessage(
            res.code === 'YTDLP_UNAVAILABLE'
              ? isJa
                ? 'サーバーに yt-dlp がインストールされていません。yt-dlp をインストールするか、環境変数 YTDLP_BINARY_PATH を設定してください。'
                : 'yt-dlp is not installed on the server. Install yt-dlp or set YTDLP_BINARY_PATH.'
              : res.code === 'NO_COMPATIBLE_FORMAT'
                ? isJa
                  ? 'この動画には yt-dlp で直接再生できる非DRMプログレッシブ形式が見つかりませんでした。'
                  : 'No progressive non-DRM format was found for this video via yt-dlp.'
                : res.error ||
                  (isJa
                    ? 'yt-dlp で動画情報を取得できませんでした。'
                    : 'Unable to resolve playable formats with yt-dlp.')
          );
          setMediaLoading(false);
          return;
        }
        setQualities(res.qualities);
        setSelectedQuality(res.qualities[0].quality);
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
        setErrorCode('YTDLP_FAILED');
        setErrorMessage(
          isJa
            ? 'yt-dlp API との通信に失敗しました。'
            : 'Failed to contact the server yt-dlp endpoint.'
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

  const streamUrl =
    !mediaLoading && !errorMessage && qualities.length > 0
      ? `${buildYouTubeStreamUrl(videoId, selectedQuality)}&r=${reloadKey}-${retryCount}`
      : null;

  const handleLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el) return;
    if (Number.isFinite(el.duration) && el.duration > 0) {
      setDuration(el.duration);
    }
    if (pendingResumeTimeRef.current !== null) {
      try {
        el.currentTime = pendingResumeTimeRef.current;
      } catch {
        // ignore seek errors
      }
      pendingResumeTimeRef.current = null;
      if (wasPlayingBeforeSwitchRef.current) {
        wasPlayingBeforeSwitchRef.current = false;
        void el.play().catch(() => {});
      }
    } else if (!didApplyInitialStartRef.current && startSeconds && startSeconds > 0) {
      didApplyInitialStartRef.current = true;
      try {
        el.currentTime = Math.floor(startSeconds);
      } catch {
        // ignore seek errors
      }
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
  }, []);

  const handleSeek = (value: number) => {
    const el = videoRef.current;
    if (!el || !Number.isFinite(value)) return;
    try {
      el.currentTime = value;
      setCurrentTime(value);
    } catch {
      // ignore seek errors
    }
  };

  const handleQualityChange = (next: YouTubeStreamQuality) => {
    if (next === selectedQuality) return;
    const el = videoRef.current;
    if (el) {
      pendingResumeTimeRef.current = el.currentTime || 0;
      wasPlayingBeforeSwitchRef.current = !el.paused && !el.ended;
    }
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

  return (
    <div
      ref={wrapperRef}
      className={`flex flex-col overflow-hidden bg-black ${
        isYt ? 'rounded-xl' : 'rounded-xl border border-white/10'
      } ${isShort ? 'mx-auto w-full max-w-[380px]' : 'w-full'}`}
    >
      <div
        className={`relative w-full bg-black ${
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
            poster={buildYouTubeThumbnailUrl(videoId)}
            playsInline
            preload="metadata"
            onClick={handleTogglePlay}
            onLoadedMetadata={handleLoadedMetadata}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onEnded={() => {
              setIsPlaying(false);
              onEndedRef.current?.();
            }}
            onVolumeChange={(e) => setIsMuted(e.currentTarget.muted)}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            onDurationChange={(e) => {
              if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
                setDuration(e.currentTarget.duration);
              }
            }}
            onError={() => {
              setErrorCode('STREAM_FAILED');
              setErrorMessage(
                isJa
                  ? 'yt-dlp ストリームの再生に失敗しました。再試行してください。'
                  : 'Failed to play the yt-dlp stream. Please retry.'
              );
              setIsPlaying(false);
            }}
            className="h-full w-full cursor-pointer bg-black object-contain"
          />
        )}

        {mediaLoading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950/90 p-6 text-center">
            <img
              src={buildYouTubeThumbnailUrl(videoId)}
              alt=""
              className="h-28 w-auto rounded-lg object-cover opacity-40"
            />
            <div className="flex items-center gap-2 text-xs text-white/80">
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-white/85" />
              <span>
                {isJa ? 'yt-dlp でストリームを準備中...' : 'Resolving stream via yt-dlp...'}
              </span>
            </div>
          </div>
        )}

        {!mediaLoading && errorMessage && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950/95 p-5 text-center">
            <img
              src={buildYouTubeThumbnailUrl(videoId)}
              alt=""
              className="h-24 w-auto rounded-lg object-cover opacity-45"
            />
            <div className="flex max-w-md items-start gap-2 text-xs leading-relaxed text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{errorMessage}</span>
            </div>
            {errorCode === 'YTDLP_UNAVAILABLE' && (
              <p className="max-w-md rounded-lg border border-white/10 bg-white/5 px-3 py-2 font-mono text-[11px] text-white/70">
                YTDLP_BINARY_PATH=/path/to/yt-dlp
              </p>
            )}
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
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 ${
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
            onClick={handleToggleMute}
            disabled={!streamUrl || Boolean(errorMessage)}
            aria-label={isMuted ? (isJa ? 'ミュート解除' : 'Unmute') : isJa ? 'ミュート' : 'Mute'}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-white/10 text-white/85 hover:bg-white/20 hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {qualities.length > 1 && (
            <select
              value={selectedQuality}
              onChange={(e) => handleQualityChange(e.target.value as YouTubeStreamQuality)}
              aria-label={isJa ? '画質' : 'Quality'}
              className="h-8 cursor-pointer rounded-lg border border-white/10 bg-[#222222] px-2 text-xs text-white focus:border-white/45 focus:outline-none"
            >
              {qualities.map((q) => (
                <option key={q.quality} value={q.quality}>
                  {q.label}
                </option>
              ))}
            </select>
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
  const [region, setRegion] = useState<string>('JP');

  // Search state
  const [searchSource, setSearchSource] = useState<'youtubejs' | 'data_api' | 'cache' | undefined>();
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
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [prevPageToken, setPrevPageToken] = useState<string | null>(null);
  const [activePageToken, setActivePageToken] = useState<string>('');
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

  const handlePlayerMetaHint = useCallback(
    (meta: { title?: string; channelTitle?: string; durationSeconds?: number | null }) => {
      if (meta.title) {
        onTitleUpdateRef.current?.(meta.title);
      }
      setVideoDetail((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          title:
            prev.metadataSource === 'fallback' && meta.title ? meta.title : prev.title,
          channelTitle:
            prev.metadataSource === 'fallback' && meta.channelTitle
              ? meta.channelTitle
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
    setActivePageToken('');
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
    setActivePageToken('');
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

  // Recent watched YouTube entries derived from existing libraryHistory
  const recentYouTubeVideos = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ videoId: string; title: string; url: string; isShort: boolean }> = [];
    for (const item of libraryHistory) {
      const p = parseYouTubeUrl(item.url);
      if (!p?.videoId || seen.has(p.videoId)) continue;
      seen.add(p.videoId);
      const cleanTitle =
        item.title && !item.title.startsWith('http')
          ? item.title.replace(/^((SyrTube|SyrtisPlayer)(\s+Shorts)?|YouTube|Shorts)\s*·\s*/i, '')
          : p.videoId;
      out.push({
        videoId: p.videoId,
        title: cleanTitle,
        url: p.canonicalUrl,
        isShort: p.view === 'shorts',
      });
      if (out.length >= 24) break;
    }
    return out;
  }, [libraryHistory]);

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

  // Load Search results (YouTube.js primary, Data API v3 fallback)
  useEffect(() => {
    if (parsed.view !== 'search' || !parsed.query) {
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    const isFirstPage = searchPage === 1 && !activePageToken;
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
      pageToken: activePageToken || undefined,
      maxResults: 20,
      signal: controller.signal,
    })
      .then((res) => {
        if (cancelled) return;
        setSearchConfigured(res.configured);
        setSearchSource(res.source);
        setSearchEstimated(res.estimatedResults ?? null);
        setSearchHasMore(Boolean(res.hasMore));
        setNextPageToken(res.nextPageToken);
        setPrevPageToken(res.prevPageToken);
        setSearchError(res.ok ? null : res.error || null);

        const nextVideos = res.videos ?? [];
        const nextChannels = res.channels ?? [];
        const nextPlaylists = res.playlists ?? [];
        const nextItems = res.items ?? [];

        if (activePageToken || isFirstPage) {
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
    activePageToken,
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
    if (!parsed.videoId) {
      setVideoDetail(null);
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    setVideoLoading(true);
    onLoadingChangeRef.current?.(true);

    fetchYouTubeVideoMeta(parsed.videoId, controller.signal)
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.video) {
          setVideoDetail(res.video);
          onTitleUpdateRef.current?.(res.video.title);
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
        source: 'data_api',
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
      className={`h-full w-full flex-1 flex-col overflow-hidden ${
        isYtTheme ? 'bg-[#0f0f0f] text-[#f1f1f1]' : 'bg-transparent text-white'
      } ${isActive ? 'flex' : 'hidden'} ${useChromeTopInset ? 'pt-[72px]' : ''}`}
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
                      {isJa ? 'トレンド・人気動画' : 'Trending & Popular'}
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
                          channelId: null,
                          channelName: item.isShort ? 'SyrTube Shorts' : 'SyrTube',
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
                    <h1 className="text-[20px] leading-snug font-bold tracking-tight text-[#f1f1f1]">
                      {videoDetail?.title ||
                        (videoLoading
                          ? isJa
                            ? '動画情報を読み込み中...'
                            : 'Loading video info...'
                          : `SyrTube (${parsed.videoId})`)}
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
                            {(videoDetail?.channelTitle || 'S')[0].toUpperCase()}
                          </span>
                        )}
                        <div>
                          {videoDetail?.channelId ? (
                            <button
                              type="button"
                              onClick={() => onNavigate(buildYouTubeChannelUrl(videoDetail.channelId!))}
                              className="cursor-pointer text-left text-[15px] font-semibold text-[#f1f1f1] hover:underline"
                            >
                              {videoDetail.channelTitle || videoDetail.channelId}
                            </button>
                          ) : (
                            <p className="text-[15px] font-semibold text-[#f1f1f1]">
                              {videoDetail?.channelTitle || 'YouTube'}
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
                    <h1 className="text-lg font-semibold leading-snug text-white sm:text-xl">
                      {videoDetail?.title ||
                        (videoLoading
                          ? isJa
                            ? '動画情報を読み込み中...'
                            : 'Loading video info...'
                          : `SyrTube (${parsed.videoId})`)}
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
                            {(videoDetail?.channelTitle || 'S')[0].toUpperCase()}
                          </span>
                        )}
                        <div>
                          {videoDetail?.channelId ? (
                            <button
                              type="button"
                              onClick={() => onNavigate(buildYouTubeChannelUrl(videoDetail.channelId!))}
                              className="cursor-pointer text-left text-sm font-medium text-white hover:underline"
                            >
                              {videoDetail.channelTitle || videoDetail.channelId}
                            </button>
                          ) : (
                            <p className="text-sm font-medium text-white">
                              {videoDetail?.channelTitle || 'YouTube'}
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
                            channelId: null,
                            channelName: item.isShort ? 'Shorts' : 'SyrTube',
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
                    <h1 className="text-sm font-semibold text-white">
                      {videoDetail?.title || `SyrTube Shorts (${parsed.videoId})`}
                    </h1>
                    {videoDetail?.channelId ? (
                      <button
                        type="button"
                        onClick={() => onNavigate(buildYouTubeChannelUrl(videoDetail.channelId!))}
                        className="mt-1 cursor-pointer text-xs text-white/65 hover:text-white hover:underline"
                      >
                        {videoDetail.channelTitle || videoDetail.channelId}
                      </button>
                    ) : (
                      <p className="mt-1 text-xs text-white/60">
                        {videoDetail?.channelTitle || 'YouTube'}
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
                            channelId: null,
                            channelName: item.isShort ? 'SyrTube Shorts' : 'SyrTube',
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
                        ? 'APIキー不要で動画・チャンネル・プレイリストを検索できます。'
                        : 'Search videos, channels, and playlists without an API key.'}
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

                  {searchSource === 'data_api' && (prevPageToken || nextPageToken) && (
                    <div className="flex items-center justify-center gap-3 pt-2">
                      <button
                        type="button"
                        disabled={!prevPageToken}
                        onClick={() => prevPageToken && setActivePageToken(prevPageToken)}
                        className={
                          isYtTheme
                            ? 'inline-flex h-9 cursor-pointer items-center gap-1 rounded-full bg-[#272727] px-4 text-xs font-medium text-[#f1f1f1] hover:bg-[#3f3f3f] disabled:cursor-not-allowed disabled:opacity-40'
                            : 'inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border border-white/[0.14] bg-black/35 px-4 text-xs font-medium text-white backdrop-blur-md hover:bg-black/50 disabled:cursor-not-allowed disabled:opacity-40'
                        }
                      >
                        <ChevronLeft className="h-4 w-4" />
                        <span>{isJa ? '前へ' : 'Previous'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={!nextPageToken}
                        onClick={() => nextPageToken && setActivePageToken(nextPageToken)}
                        className={
                          isYtTheme
                            ? 'inline-flex h-9 cursor-pointer items-center gap-1 rounded-full bg-[#272727] px-4 text-xs font-medium text-[#f1f1f1] hover:bg-[#3f3f3f] disabled:cursor-not-allowed disabled:opacity-40'
                            : 'inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border border-white/[0.14] bg-black/35 px-4 text-xs font-medium text-white backdrop-blur-md hover:bg-black/50 disabled:cursor-not-allowed disabled:opacity-40'
                        }
                      >
                        <span>{isJa ? '次へ' : 'Next'}</span>
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  {searchSource !== 'data_api' && searchHasMore && (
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
