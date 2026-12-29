import {
  AlertCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  Home,
  Link2,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Play,
  RefreshCw,
  Search,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { HistoryItem } from '../core/types';
import { useUiLang } from '../core/uiLang';
import {
  fetchYouTubeHome,
  fetchYouTubeMedia,
  fetchYouTubeSearch,
  fetchYouTubeStatus,
  fetchYouTubeVideoMeta,
  formatDuration,
  formatViewCount,
  buildYouTubeStreamUrl,
  loadSavedYouTubePlayerEngine,
  saveYouTubePlayerEngine,
  type YouTubePlayerEngine,
  type YouTubeQualityOption,
  type YouTubeStreamQuality,
  type YouTubeVideoDetail,
  type YouTubeVideoSummary,
} from '../core/youtubeClient';
import {
  buildYouTubeHomeUrl,
  buildYouTubeMusicUrl,
  buildYouTubeSearchUrl,
  buildYouTubeShortsUrl,
  buildYouTubeThumbnailUrl,
  buildYouTubeWatchUrl,
  extractYouTubeVideoId,
  type ParsedYouTubeUrl,
  parseYouTubeUrl,
} from '../core/youtubeUtils';

interface YouTubePlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YouTubeNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (ev: { target: YouTubePlayerInstance }) => void;
        onStateChange?: (ev: { data: number; target: YouTubePlayerInstance }) => void;
        onError?: (ev: { data: number }) => void;
      };
    }
  ) => YouTubePlayerInstance;
  PlayerState?: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YouTubeNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YouTubeNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window is unavailable.'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise<YouTubeNamespace>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );

    const prevCallback = window.onYouTubeIframeAPIReady;
    const timeoutId = window.setTimeout(() => {
      ytApiPromise = null;
      reject(new Error('YouTube IFrame Player API failed to load.'));
    }, 15_000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeoutId);
      if (typeof prevCallback === 'function') {
        try {
          prevCallback();
        } catch {
          // ignore previous handler errors
        }
      }
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        ytApiPromise = null;
        reject(new Error('YouTube Player API did not initialize.'));
      }
    };

    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeoutId);
        ytApiPromise = null;
        reject(new Error('Unable to load YouTube IFrame Player API script.'));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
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

interface OfficialPlayerProps {
  videoId: string;
  startSeconds?: number;
  isShort?: boolean;
  isJa: boolean;
  reloadKey: number;
  onBack?: () => void;
  onSwitchMode?: () => void;
  switchModeLabel?: string;
}

function OfficialYouTubePlayer({
  videoId,
  startSeconds,
  isShort = false,
  isJa,
  reloadKey,
  onBack,
  onSwitchMode,
  switchModeLabel,
}: OfficialPlayerProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YouTubePlayerInstance | null>(null);
  const [playerReady, setPlayerReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [embedError, setEmbedError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPlayerReady(false);
    setIsPlaying(false);
    setEmbedError(null);

    const hostEl = hostRef.current;
    if (!hostEl) return;

    // Fresh mount div per video so YT.Player.destroy() doesn't leave stale nodes
    const mountDiv = document.createElement('div');
    mountDiv.className = 'h-full w-full';
    hostEl.replaceChildren(mountDiv);

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled) return;
        const player = new YT.Player(mountDiv, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 0,
            controls: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            enablejsapi: 1,
            origin: window.location.origin,
            ...(startSeconds && startSeconds > 0 ? { start: Math.floor(startSeconds) } : {}),
          },
          events: {
            onReady: (ev) => {
              if (cancelled) return;
              playerRef.current = ev.target;
              setPlayerReady(true);
              try {
                setIsMuted(ev.target.isMuted());
              } catch {
                // ignore
              }
            },
            onStateChange: (ev) => {
              if (cancelled) return;
              // YT.PlayerState.PLAYING === 1, PAUSED === 2, ENDED === 0
              setIsPlaying(ev.data === 1 || ev.data === 3);
            },
            onError: (ev) => {
              if (cancelled) return;
              if (ev.data === 101 || ev.data === 150) {
                setEmbedError(
                  isJa
                    ? 'この動画は投稿者によって外部埋め込み再生が制限されています。'
                    : 'Embedding is disabled for this video by its owner.'
                );
              } else if (ev.data === 100) {
                setEmbedError(
                  isJa
                    ? '動画が見つからないか、非公開に設定されています。'
                    : 'This video was not found or is private.'
                );
              } else {
                setEmbedError(
                  isJa
                    ? '公式プレーヤーで動画を読み込めませんでした。'
                    : 'Unable to load this video in the official player.'
                );
              }
            },
          },
        });
        playerRef.current = player;
      })
      .catch((err) => {
        if (cancelled) return;
        setEmbedError(
          err instanceof Error
            ? err.message
            : isJa
              ? 'YouTube IFrame Player API の読み込みに失敗しました。'
              : 'Failed to load YouTube IFrame Player API.'
        );
      });

    return () => {
      cancelled = true;
      const active = playerRef.current;
      playerRef.current = null;
      if (active) {
        try {
          active.destroy();
        } catch {
          // ignore destroy errors
        }
      }
      if (hostRef.current) {
        hostRef.current.replaceChildren();
      }
    };
  }, [isJa, reloadKey, startSeconds, videoId]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleTogglePlay = useCallback(() => {
    const player = playerRef.current;
    if (!player || !playerReady) return;
    try {
      const state = player.getPlayerState();
      if (state === 1 || state === 3) {
        player.pauseVideo();
      } else {
        player.playVideo();
      }
    } catch {
      // ignore player errors
    }
  }, [playerReady]);

  const handleToggleMute = useCallback(() => {
    const player = playerRef.current;
    if (!player || !playerReady) return;
    try {
      if (player.isMuted()) {
        player.unMute();
        setIsMuted(false);
      } else {
        player.mute();
        setIsMuted(true);
      }
    } catch {
      // ignore player errors
    }
  }, [playerReady]);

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
      className={`flex flex-col overflow-hidden rounded-xl border border-white/10 bg-black ${
        isShort ? 'mx-auto w-full max-w-[380px]' : 'w-full'
      }`}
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
        <div ref={hostRef} className="h-full w-full" />

        {embedError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950/95 p-6 text-center">
            <img
              src={buildYouTubeThumbnailUrl(videoId)}
              alt=""
              className="h-28 w-auto rounded-lg object-cover opacity-50"
            />
            <div className="flex items-center gap-2 text-sm font-medium text-red-400">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{embedError}</span>
            </div>
            <a
              href={watchExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#ff0033] px-4 py-2 text-xs font-medium text-white hover:bg-[#e6002e]"
            >
              <span>{isJa ? 'YouTube で開く' : 'Watch on YouTube'}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#141414] px-3 py-2">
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
            disabled={!playerReady || Boolean(embedError)}
            aria-label={isPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#ff0033] px-3 text-xs font-medium text-white hover:bg-[#e6002e] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={handleToggleMute}
            disabled={!playerReady || Boolean(embedError)}
            aria-label={isMuted ? (isJa ? 'ミュート解除' : 'Unmute') : isJa ? 'ミュート' : 'Mute'}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-white/10 text-white/85 hover:bg-white/20 hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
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

interface YtDlpPlayerProps {
  videoId: string;
  startSeconds?: number;
  isShort?: boolean;
  isJa: boolean;
  reloadKey: number;
  onBack?: () => void;
  onSwitchMode?: () => void;
  switchModeLabel?: string;
  onFallbackToOfficial: () => void;
  onMetaHint?: (meta: { title?: string; channelTitle?: string; durationSeconds?: number | null }) => void;
}

function YtDlpVideoPlayer({
  videoId,
  startSeconds,
  isShort = false,
  isJa,
  reloadKey,
  onBack,
  onSwitchMode,
  switchModeLabel,
  onFallbackToOfficial,
  onMetaHint,
}: YtDlpPlayerProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const didApplyInitialStartRef = useRef(false);
  const pendingResumeTimeRef = useRef<number | null>(null);
  const wasPlayingBeforeSwitchRef = useRef(false);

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
      className={`flex flex-col overflow-hidden rounded-xl border border-white/10 bg-black ${
        isShort ? 'mx-auto w-full max-w-[380px]' : 'w-full'
      }`}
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
            onEnded={() => setIsPlaying(false)}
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
                  ? 'yt-dlp ストリームの再生に失敗しました。再試行するか、公式プレーヤーに切り替えてください。'
                  : 'Failed to play the yt-dlp stream. Retry or switch to the official player.'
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
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#ff0033]" />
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
                onClick={onFallbackToOfficial}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-[#ff0033] px-4 text-xs font-medium text-white hover:bg-[#e6002e]"
              >
                <Play className="h-3 w-3 fill-white" />
                <span>{isJa ? '公式プレーヤーで再生' : 'Play in official player'}</span>
              </button>
              <button
                type="button"
                onClick={() => setRetryCount((n) => n + 1)}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-3.5 text-xs font-medium text-white hover:bg-white/20"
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
        <div className="flex items-center gap-2 border-t border-white/10 bg-[#121212] px-3 pt-2 pb-1">
          <span className="w-10 shrink-0 text-right font-mono text-[10.5px] text-white/65">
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
            className="h-1.5 flex-1 cursor-pointer accent-[#ff0033]"
          />
          <span className="w-10 shrink-0 font-mono text-[10.5px] text-white/65">
            {formatDuration(duration) || '0:00'}
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#141414] px-3 py-2">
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
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#ff0033] px-3 text-xs font-medium text-white hover:bg-[#e6002e] disabled:cursor-not-allowed disabled:opacity-45"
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
              className="h-8 cursor-pointer rounded-lg border border-white/10 bg-[#222222] px-2 text-xs text-white focus:border-[#ff0033] focus:outline-none"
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

interface YouTubePlayerPanelProps extends OfficialPlayerProps {
  engine: YouTubePlayerEngine;
  ytdlpAvailable: boolean | null;
  onEngineChange: (next: YouTubePlayerEngine) => void;
  onMetaHint?: (meta: { title?: string; channelTitle?: string; durationSeconds?: number | null }) => void;
}

function YouTubePlayerPanel({
  engine,
  ytdlpAvailable,
  onEngineChange,
  onMetaHint,
  isShort = false,
  isJa,
  ...rest
}: YouTubePlayerPanelProps) {
  return (
    <div className={`space-y-2 ${isShort ? 'mx-auto w-full max-w-[380px]' : 'w-full'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div
          role="tablist"
          aria-label={isJa ? '再生方式' : 'Playback engine'}
          className="inline-flex items-center rounded-lg border border-white/10 bg-[#181818] p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={engine === 'ytdlp'}
            onClick={() => onEngineChange('ytdlp')}
            className={`cursor-pointer rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
              engine === 'ytdlp'
                ? 'bg-[#ff0033] text-white'
                : 'text-white/65 hover:text-white'
            }`}
          >
            yt-dlp{ytdlpAvailable === false ? (isJa ? '（未導入）' : ' (off)') : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={engine === 'iframe'}
            onClick={() => onEngineChange('iframe')}
            className={`cursor-pointer rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
              engine === 'iframe'
                ? 'bg-[#ff0033] text-white'
                : 'text-white/65 hover:text-white'
            }`}
          >
            {isJa ? '公式プレーヤー' : 'Official'}
          </button>
        </div>

        <span className="text-[11px] text-white/45">
          {engine === 'ytdlp'
            ? isJa
              ? 'サーバー yt-dlp 再生'
              : 'Server yt-dlp stream'
            : isJa
              ? 'YouTube 公式埋め込み'
              : 'Official YouTube embed'}
        </span>
      </div>

      {engine === 'ytdlp' ? (
        <YtDlpVideoPlayer
          {...rest}
          isShort={isShort}
          isJa={isJa}
          onFallbackToOfficial={() => onEngineChange('iframe')}
          onMetaHint={onMetaHint}
        />
      ) : (
        <OfficialYouTubePlayer {...rest} isShort={isShort} isJa={isJa} />
      )}
    </div>
  );
}

const CATEGORY_CHIPS = [
  { ja: '音楽', en: 'Music', q: 'music' },
  { ja: 'ゲーム', en: 'Gaming', q: 'gaming' },
  { ja: 'テクノロジー', en: 'Tech', q: 'technology' },
  { ja: 'ニュース', en: 'News', q: 'news' },
  { ja: 'ライブ', en: 'Live', q: 'live stream' },
  { ja: 'プログラミング', en: 'Coding', q: 'programming' },
];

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
  const isJa = uiLang === 'ja';
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [searchDraft, setSearchDraft] = useState(parsed.query || '');
  const [directInput, setDirectInput] = useState('');
  const [directError, setDirectError] = useState<string | null>(null);
  const [showUrlBar, setShowUrlBar] = useState(false);

  const [homeVideos, setHomeVideos] = useState<YouTubeVideoSummary[]>([]);
  const [homeConfigured, setHomeConfigured] = useState<boolean | null>(null);
  const [homeLoading, setHomeLoading] = useState(false);
  const [homeError, setHomeError] = useState<string | null>(null);

  const [searchItems, setSearchItems] = useState<YouTubeVideoSummary[]>([]);
  const [searchConfigured, setSearchConfigured] = useState<boolean | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [prevPageToken, setPrevPageToken] = useState<string | null>(null);
  const [activePageToken, setActivePageToken] = useState<string>('');

  const [videoDetail, setVideoDetail] = useState<YouTubeVideoDetail | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);

  const [ytdlpAvailable, setYtdlpAvailable] = useState<boolean | null>(null);
  const [playerEngine, setPlayerEngine] = useState<YouTubePlayerEngine>(
    () => loadSavedYouTubePlayerEngine() ?? 'ytdlp'
  );

  const handleEngineChange = useCallback((next: YouTubePlayerEngine) => {
    setPlayerEngine(next);
    saveYouTubePlayerEngine(next);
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

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    fetchYouTubeStatus(controller.signal).then((status) => {
      if (cancelled || !status) return;
      setYtdlpAvailable(status.ytdlpAvailable);
      if (loadSavedYouTubePlayerEngine() === null && !status.ytdlpAvailable) {
        setPlayerEngine('iframe');
      }
    });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  const onLoadingChangeRef = useRef(onLoadingChange);
  onLoadingChangeRef.current = onLoadingChange;
  const onTitleUpdateRef = useRef(onTitleUpdate);
  onTitleUpdateRef.current = onTitleUpdate;

  useEffect(() => {
    setSearchDraft(parsed.query || '');
    setActivePageToken('');
    setDescExpanded(false);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [parsed.canonicalUrl, parsed.query]);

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
          ? item.title.replace(/^(YouTube|Shorts)\s*·\s*/i, '')
          : p.videoId;
      out.push({
        videoId: p.videoId,
        title: cleanTitle,
        url: p.canonicalUrl,
        isShort: p.view === 'shorts',
      });
      if (out.length >= 12) break;
    }
    return out;
  }, [libraryHistory]);

  // Load Home feed (popular videos when YOUTUBE_API_KEY is configured)
  useEffect(() => {
    if (parsed.view !== 'home') return;
    const controller = new AbortController();
    let cancelled = false;
    setHomeLoading(true);
    setHomeError(null);
    onLoadingChangeRef.current?.(true);

    fetchYouTubeHome(isJa ? 'JP' : 'US', controller.signal)
      .then((res) => {
        if (cancelled) return;
        setHomeConfigured(res.configured);
        setHomeVideos(res.items || []);
        setHomeError(res.ok ? null : res.error || null);
        setHomeLoading(false);
        onLoadingChangeRef.current?.(false);
        onTitleUpdateRef.current?.('YouTube');
      })
      .catch(() => {
        if (cancelled) return;
        setHomeLoading(false);
        onLoadingChangeRef.current?.(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isJa, parsed.view, reloadKey]);

  // Load Search results via server-side YouTube Data API v3
  useEffect(() => {
    if ((parsed.view !== 'search' && parsed.view !== 'music') || !parsed.query) {
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    setSearchLoading(true);
    setSearchError(null);
    onLoadingChangeRef.current?.(true);

    fetchYouTubeSearch(parsed.query, {
      pageToken: activePageToken || undefined,
      maxResults: 16,
      signal: controller.signal,
    })
      .then((res) => {
        if (cancelled) return;
        setSearchConfigured(res.configured);
        setSearchItems(res.items || []);
        setNextPageToken(res.nextPageToken);
        setPrevPageToken(res.prevPageToken);
        setSearchError(res.ok ? null : res.error || null);
        setSearchLoading(false);
        onLoadingChangeRef.current?.(false);
        onTitleUpdateRef.current?.(
          parsed.view === 'music'
            ? `${parsed.query} - YouTube Music`
            : `${parsed.query} - YouTube`
        );
      })
      .catch(() => {
        if (cancelled) return;
        setSearchLoading(false);
        onLoadingChangeRef.current?.(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activePageToken, parsed.query, parsed.view, reloadKey]);

  // Load video metadata for Watch / Shorts / Music video view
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

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = searchDraft.trim();
    if (!q) return;
    if (parsed.view === 'music') {
      onNavigate(buildYouTubeMusicUrl({ query: q }));
    } else {
      onNavigate(buildYouTubeSearchUrl(q));
    }
  };

  const handleDirectOpenSubmit = (e: FormEvent) => {
    e.preventDefault();
    const raw = directInput.trim();
    if (!raw) return;
    const videoId = extractYouTubeVideoId(raw);
    if (videoId) {
      setDirectError(null);
      setDirectInput('');
      setShowUrlBar(false);
      const parsedDirect = parseYouTubeUrl(raw);
      if (parsedDirect) {
        onNavigate(parsedDirect.canonicalUrl);
      } else {
        onNavigate(
          parsed.view === 'shorts'
            ? buildYouTubeShortsUrl(videoId)
            : parsed.view === 'music'
              ? buildYouTubeMusicUrl({ videoId })
              : buildYouTubeWatchUrl(videoId)
        );
      }
      return;
    }
    const parsedDirect = parseYouTubeUrl(raw);
    if (parsedDirect) {
      setDirectError(null);
      setDirectInput('');
      setShowUrlBar(false);
      onNavigate(parsedDirect.canonicalUrl);
      return;
    }
    setDirectError(
      isJa
        ? '有効な YouTube URL または 11文字の動画ID を入力してください。'
        : 'Enter a valid YouTube URL or 11-character video ID.'
    );
  };

  const handleBackAction = () => {
    if (canGoBack) {
      onGoBack();
    } else {
      onNavigate(buildYouTubeHomeUrl());
    }
  };

  const renderVideoCard = (video: YouTubeVideoSummary) => {
    const duration = formatDuration(video.durationSeconds);
    const views = formatViewCount(video.viewCount, isJa);
    const targetUrl =
      parsed.view === 'music'
        ? buildYouTubeMusicUrl({ videoId: video.videoId })
        : video.isShort
          ? buildYouTubeShortsUrl(video.videoId)
          : buildYouTubeWatchUrl(video.videoId);

    return (
      <button
        key={video.videoId}
        type="button"
        onClick={() => onNavigate(targetUrl)}
        className="group flex cursor-pointer flex-col overflow-hidden rounded-xl border border-transparent bg-[#181818] text-left transition-colors hover:border-white/15 hover:bg-[#222222] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff0033]"
      >
        <div className="relative aspect-video w-full overflow-hidden bg-black">
          <img
            src={video.thumbnailUrl || buildYouTubeThumbnailUrl(video.videoId)}
            alt={video.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
          />
          {duration && (
            <span className="absolute right-2 bottom-2 rounded bg-black/85 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-white">
              {duration}
            </span>
          )}
          {video.isShort && (
            <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded bg-[#ff0033] px-1.5 py-0.5 text-[10px] font-semibold text-white">
              <Film className="h-2.5 w-2.5" />
              Shorts
            </span>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1 p-3">
          <h3 className="line-clamp-2 text-[13.5px] font-semibold leading-snug text-white group-hover:text-red-100">
            {video.title}
          </h3>
          <p className="truncate text-[12px] text-white/60">{video.channelTitle}</p>
          {views && <p className="text-[11px] text-white/45">{views}</p>}
        </div>
      </button>
    );
  };

  const shortsIndex = parsed.videoId
    ? recentYouTubeVideos.findIndex((v) => v.videoId === parsed.videoId)
    : -1;

  return (
    <div
      className={`h-full w-full flex-1 flex-col overflow-hidden bg-[#0f0f0f] text-white ${
        isActive ? 'flex' : 'hidden'
      } ${useChromeTopInset ? 'pt-[72px]' : ''}`}
    >
      {/* Inner YouTube Header */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-white/10 bg-[#141414] px-3 py-2 sm:flex-nowrap sm:gap-3 sm:px-5">
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleBackAction}
            aria-label={isJa ? '戻る' : 'Back'}
            title={isJa ? '戻る' : 'Back'}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate(buildYouTubeHomeUrl())}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg px-1 py-0.5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60"
          >
            <span className="flex h-6 w-8 items-center justify-center rounded-md bg-[#ff0033]">
              {parsed.view === 'music' ? (
                <Music className="h-3.5 w-3.5 text-white" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-white text-white" />
              )}
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-white">
              {parsed.view === 'shorts'
                ? 'Shorts'
                : parsed.view === 'music'
                  ? 'Music'
                  : 'YouTube'}
            </span>
          </button>
        </div>

        <form
          onSubmit={handleSearchSubmit}
          className="order-3 flex h-9 w-full min-w-0 items-center overflow-hidden rounded-full border border-white/15 bg-[#0f0f0f] focus-within:border-[#ff0033] sm:order-2 sm:mx-auto sm:max-w-xl sm:flex-1"
        >
          <input
            type="text"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder={
              parsed.view === 'music'
                ? isJa
                  ? 'YouTube Music を検索'
                  : 'Search YouTube Music'
                : isJa
                  ? 'YouTube を検索'
                  : 'Search YouTube'
            }
            className="h-full min-w-0 flex-1 bg-transparent px-4 text-[13px] text-white placeholder:text-white/45 focus:outline-none"
          />
          <button
            type="submit"
            aria-label={isJa ? '検索' : 'Search'}
            className="flex h-full w-12 shrink-0 cursor-pointer items-center justify-center border-l border-white/10 bg-white/5 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <Search className="h-4 w-4" />
          </button>
        </form>

        <div className="order-2 ml-auto flex shrink-0 items-center gap-1.5 sm:order-3 sm:ml-0">
          <button
            type="button"
            onClick={() => onNavigate(buildYouTubeHomeUrl())}
            aria-label={isJa ? 'ホーム' : 'Home'}
            title={isJa ? 'YouTube ホーム' : 'YouTube Home'}
            className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full ${
              parsed.view === 'home'
                ? 'bg-[#ff0033]/20 text-[#ff4d6d]'
                : 'text-white/75 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Home className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('https://www.youtube.com/shorts')}
            aria-label="Shorts"
            title="Shorts"
            className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full ${
              parsed.view === 'shorts'
                ? 'bg-[#ff0033]/20 text-[#ff4d6d]'
                : 'text-white/75 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Film className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowUrlBar((prev) => !prev)}
            aria-expanded={showUrlBar}
            title={isJa ? 'URL / 動画ID から開く' : 'Open by URL or video ID'}
            className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs font-medium ${
              showUrlBar
                ? 'bg-[#ff0033] text-white'
                : 'bg-white/10 text-white/85 hover:bg-white/20 hover:text-white'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{isJa ? 'URLを開く' : 'Open URL'}</span>
          </button>
        </div>
      </div>

      {/* Expandable direct URL / Video ID bar */}
      {showUrlBar && (
        <form
          onSubmit={handleDirectOpenSubmit}
          className="flex shrink-0 flex-wrap items-center gap-2 border-b border-white/10 bg-[#1a1a1a] px-4 py-2.5 sm:px-6"
        >
          <input
            type="text"
            value={directInput}
            onChange={(e) => {
              setDirectInput(e.target.value);
              if (directError) setDirectError(null);
            }}
            placeholder={
              isJa
                ? 'YouTube URL（watch / youtu.be / shorts）または 11文字の動画ID を貼り付け'
                : 'Paste a YouTube URL (watch / youtu.be / shorts) or 11-char video ID'
            }
            className="h-9 min-w-[200px] flex-1 rounded-lg border border-white/15 bg-[#0f0f0f] px-3 font-mono text-xs text-white placeholder:font-sans placeholder:text-white/45 focus:border-[#ff0033] focus:outline-none"
          />
          <button
            type="submit"
            className="h-9 shrink-0 cursor-pointer rounded-lg bg-[#ff0033] px-4 text-xs font-medium text-white hover:bg-[#e6002e]"
          >
            {isJa ? '再生' : 'Open'}
          </button>
          {directError && <p className="w-full text-xs text-red-400">{directError}</p>}
        </form>
      )}

      {/* Main Scrollable Content */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto w-full max-w-[1320px]">
          {/* HOME VIEW */}
          {parsed.view === 'home' && (
            <div className="space-y-6">
              {/* Quick Category Chips */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {CATEGORY_CHIPS.map((chip) => (
                  <button
                    key={chip.q}
                    type="button"
                    onClick={() => onNavigate(buildYouTubeSearchUrl(chip.q))}
                    className="shrink-0 cursor-pointer rounded-lg bg-[#222222] px-3.5 py-1.5 text-xs font-medium text-white/85 hover:bg-white/20 hover:text-white"
                  >
                    {isJa ? chip.ja : chip.en}
                  </button>
                ))}
              </div>

              {/* Direct URL / Video ID launcher */}
              <section className="rounded-2xl border border-white/10 bg-[#181818] p-4 sm:p-5">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      {isJa
                        ? 'URL・動画ID から直接再生'
                        : 'Play directly from URL or Video ID'}
                    </h2>
                    <p className="mt-0.5 text-xs text-white/55">
                      {ytdlpAvailable
                        ? isJa
                          ? 'yt-dlp 再生に対応しています（必要に応じて公式プレーヤーにも切り替え可能）。'
                          : 'yt-dlp playback is available on the server (with official player fallback).'
                        : isJa
                          ? 'yt-dlp 再生と公式 IFrame Player API の切り替えに対応（現在 yt-dlp 未導入のため公式プレーヤーを使用）。'
                          : 'Supports yt-dlp playback and official IFrame Player API (install yt-dlp on server to enable direct streaming).'}
                    </p>
                  </div>
                  <form
                    onSubmit={handleDirectOpenSubmit}
                    className="flex w-full gap-2 md:max-w-md"
                  >
                    <input
                      type="text"
                      value={directInput}
                      onChange={(e) => {
                        setDirectInput(e.target.value);
                        if (directError) setDirectError(null);
                      }}
                      placeholder="https://youtu.be/... or dQw4w9WgXcQ"
                      className="h-9 min-w-0 flex-1 rounded-lg border border-white/15 bg-[#0f0f0f] px-3 font-mono text-xs text-white placeholder:text-white/40 focus:border-[#ff0033] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="h-9 shrink-0 cursor-pointer rounded-lg bg-[#ff0033] px-4 text-xs font-semibold text-white hover:bg-[#e6002e]"
                    >
                      {isJa ? '開く' : 'Play'}
                    </button>
                  </form>
                </div>
                {directError && <p className="mt-2 text-xs text-red-400">{directError}</p>}
              </section>

              {/* Popular videos feed (when API key configured) */}
              {homeLoading && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div
                      key={i}
                      className="overflow-hidden rounded-xl bg-[#181818] animate-pulse"
                    >
                      <div className="aspect-video w-full bg-white/10" />
                      <div className="space-y-2 p-3">
                        <div className="h-3.5 w-4/5 rounded bg-white/10" />
                        <div className="h-3 w-1/2 rounded bg-white/10" />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {!homeLoading && homeError && (
                <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-950/30 px-4 py-3 text-xs text-red-200">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{homeError}</span>
                </div>
              )}

              {!homeLoading && homeVideos.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-base font-semibold text-white">
                    {isJa ? '人気の動画' : 'Popular Videos'}
                  </h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {homeVideos.map(renderVideoCard)}
                  </div>
                </section>
              )}

              {!homeLoading && homeConfigured === false && (
                <div className="rounded-xl border border-white/10 bg-[#161616] px-4 py-3.5 text-xs leading-relaxed text-white/70">
                  {isJa
                    ? 'ホーム一覧とキーワード検索を有効にするには、サーバー環境変数 YOUTUBE_API_KEY（YouTube Data API v3）を設定してください。動画URLや動画IDからの再生はキー不要でそのまま利用できます。'
                    : 'Set the server-side YOUTUBE_API_KEY environment variable (YouTube Data API v3) to enable the home feed and keyword search. Direct playback by URL or video ID works immediately without an API key.'}
                </div>
              )}

              {/* Recently watched */}
              {recentYouTubeVideos.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-base font-semibold text-white">
                    {isJa ? '最近視聴した動画' : 'Recently Watched'}
                  </h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {recentYouTubeVideos.map((item) =>
                      renderVideoCard({
                        videoId: item.videoId,
                        title: item.title,
                        channelTitle: item.isShort ? 'YouTube Shorts' : 'YouTube',
                        thumbnailUrl: buildYouTubeThumbnailUrl(item.videoId),
                        publishedAt: null,
                        durationSeconds: null,
                        viewCount: null,
                        description: '',
                        isShort: item.isShort,
                      })
                    )}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* WATCH VIEW */}
          {parsed.view === 'watch' && parsed.videoId && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="min-w-0 space-y-4">
                <YouTubePlayerPanel
                  videoId={parsed.videoId}
                  startSeconds={parsed.startSeconds}
                  isJa={isJa}
                  reloadKey={reloadKey}
                  engine={playerEngine}
                  ytdlpAvailable={ytdlpAvailable}
                  onEngineChange={handleEngineChange}
                  onMetaHint={handlePlayerMetaHint}
                  onBack={handleBackAction}
                  onSwitchMode={() => onNavigate(buildYouTubeShortsUrl(parsed.videoId!))}
                  switchModeLabel="Shorts"
                />

                <div className="rounded-xl border border-white/10 bg-[#181818] p-4 sm:p-5">
                  <h1 className="text-lg font-semibold leading-snug text-white sm:text-xl">
                    {videoDetail?.title ||
                      (videoLoading
                        ? isJa
                          ? '動画情報を読み込み中...'
                          : 'Loading video info...'
                        : `YouTube Video (${parsed.videoId})`)}
                  </h1>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#ff0033]/20 text-sm font-semibold text-[#ff4d6d]">
                        {(videoDetail?.channelTitle || 'Y')[0].toUpperCase()}
                      </span>
                      <div>
                        <p className="text-sm font-medium text-white">
                          {videoDetail?.channelTitle || 'YouTube'}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-white/50">
                          {videoDetail?.viewCount !== null &&
                            videoDetail?.viewCount !== undefined && (
                              <span>{formatViewCount(videoDetail.viewCount, isJa)}</span>
                            )}
                          {videoDetail?.publishedAt && (
                            <span>{videoDetail.publishedAt.slice(0, 10)}</span>
                          )}
                          {videoDetail?.durationSeconds ? (
                            <span className="font-mono">
                              {formatDuration(videoDetail.durationSeconds)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </div>

                  {videoDetail?.description && (
                    <div className="mt-3">
                      <p
                        className={`whitespace-pre-wrap text-xs leading-relaxed text-white/75 ${
                          descExpanded ? '' : 'line-clamp-3'
                        }`}
                      >
                        {videoDetail.description}
                      </p>
                      {videoDetail.description.length > 180 && (
                        <button
                          type="button"
                          onClick={() => setDescExpanded((prev) => !prev)}
                          className="mt-2 cursor-pointer text-xs font-medium text-[#ff4d6d] hover:underline"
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
              </div>

              {/* Sidebar: Recent videos */}
              <aside className="space-y-3">
                <h2 className="text-sm font-semibold text-white">
                  {isJa ? '最近視聴した動画' : 'Recent Videos'}
                </h2>
                {recentYouTubeVideos.filter((v) => v.videoId !== parsed.videoId).length === 0 ? (
                  <p className="rounded-xl border border-white/10 bg-[#181818] p-4 text-xs text-white/55">
                    {isJa
                      ? '視聴した動画がここに表示されます。'
                      : 'Videos you watch will appear here.'}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {recentYouTubeVideos
                      .filter((v) => v.videoId !== parsed.videoId)
                      .slice(0, 8)
                      .map((item) => (
                        <button
                          key={item.videoId}
                          type="button"
                          onClick={() => onNavigate(item.url)}
                          className="flex w-full cursor-pointer gap-2.5 rounded-lg bg-[#181818] p-2 text-left transition-colors hover:bg-[#242424]"
                        >
                          <img
                            src={buildYouTubeThumbnailUrl(item.videoId)}
                            alt={item.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="h-16 w-28 shrink-0 rounded object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-xs font-medium text-white">
                              {item.title}
                            </p>
                            <p className="mt-1 text-[11px] text-white/50">
                              {item.isShort ? 'Shorts' : 'YouTube'}
                            </p>
                          </div>
                        </button>
                      ))}
                  </div>
                )}
              </aside>
            </div>
          )}

          {/* SHORTS VIEW */}
          {parsed.view === 'shorts' && (
            <div className="flex flex-col items-center gap-4 py-2">
              {parsed.videoId ? (
                <>
                  <YouTubePlayerPanel
                    videoId={parsed.videoId}
                    isShort
                    isJa={isJa}
                    reloadKey={reloadKey}
                    engine={playerEngine}
                    ytdlpAvailable={ytdlpAvailable}
                    onEngineChange={handleEngineChange}
                    onMetaHint={handlePlayerMetaHint}
                    onBack={handleBackAction}
                    onSwitchMode={() => onNavigate(buildYouTubeWatchUrl(parsed.videoId!))}
                    switchModeLabel={isJa ? '通常再生' : 'Watch'}
                  />
                  <div className="w-full max-w-[380px] rounded-xl border border-white/10 bg-[#181818] p-3.5 text-center">
                    <h1 className="text-sm font-semibold text-white">
                      {videoDetail?.title || `YouTube Shorts (${parsed.videoId})`}
                    </h1>
                    <p className="mt-1 text-xs text-white/55">
                      {videoDetail?.channelTitle || 'YouTube'}
                    </p>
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
                <div className="w-full max-w-md space-y-4 rounded-2xl border border-white/10 bg-[#181818] p-6 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#ff0033]">
                    <Film className="h-6 w-6 text-white" />
                  </div>
                  <h1 className="text-base font-semibold text-white">YouTube Shorts</h1>
                  <p className="text-xs text-white/60">
                    {isJa
                      ? 'Shorts の URL または 動画ID を入力して再生してください。'
                      : 'Enter a Shorts URL or video ID to watch in vertical format.'}
                  </p>
                  <form onSubmit={handleDirectOpenSubmit} className="flex gap-2">
                    <input
                      type="text"
                      value={directInput}
                      onChange={(e) => setDirectInput(e.target.value)}
                      placeholder="https://www.youtube.com/shorts/..."
                      className="h-9 min-w-0 flex-1 rounded-lg border border-white/15 bg-[#0f0f0f] px-3 font-mono text-xs text-white focus:border-[#ff0033] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="h-9 shrink-0 cursor-pointer rounded-lg bg-[#ff0033] px-4 text-xs font-semibold text-white hover:bg-[#e6002e]"
                    >
                      {isJa ? '再生' : 'Play'}
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* SEARCH VIEW */}
          {parsed.view === 'search' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h1 className="text-base font-semibold text-white">
                  {parsed.query
                    ? isJa
                      ? `「${parsed.query}」の検索結果`
                      : `Search results for "${parsed.query}"`
                    : isJa
                      ? 'YouTube 検索'
                      : 'YouTube Search'}
                </h1>
                {searchItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate(buildYouTubeHomeUrl())}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-white/80 hover:bg-white/20"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>{isJa ? 'ホーム' : 'Home'}</span>
                  </button>
                )}
              </div>

              {searchLoading && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="overflow-hidden rounded-xl bg-[#181818] animate-pulse">
                      <div className="aspect-video w-full bg-white/10" />
                      <div className="space-y-2 p-3">
                        <div className="h-3.5 w-4/5 rounded bg-white/10" />
                        <div className="h-3 w-1/2 rounded bg-white/10" />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {!searchLoading && searchConfigured === false && (
                <div className="space-y-3 rounded-2xl border border-white/10 bg-[#181818] p-5">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#ff4d6d]" />
                    <div className="space-y-1 text-xs leading-relaxed text-white/75">
                      <p className="font-semibold text-white">
                        {isJa
                          ? 'YouTube Data API v3 キーが未設定です'
                          : 'YouTube Data API v3 key is not configured'}
                      </p>
                      <p>
                        {isJa
                          ? '動画検索を有効にするには、サーバー環境変数 YOUTUBE_API_KEY を設定してください（APIキーはブラウザに公開されません）。動画URL・動画ID の直接入力再生はそのまま利用できます。'
                          : 'Set YOUTUBE_API_KEY on the server to enable YouTube Data API v3 search (keys stay strictly server-side). You can still play any video by pasting its URL or video ID.'}
                      </p>
                    </div>
                  </div>
                  <form onSubmit={handleDirectOpenSubmit} className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={directInput}
                      onChange={(e) => setDirectInput(e.target.value)}
                      placeholder="https://www.youtube.com/watch?v=... or video ID"
                      className="h-9 min-w-0 flex-1 rounded-lg border border-white/15 bg-[#0f0f0f] px-3 font-mono text-xs text-white focus:border-[#ff0033] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="h-9 shrink-0 cursor-pointer rounded-lg bg-[#ff0033] px-4 text-xs font-semibold text-white hover:bg-[#e6002e]"
                    >
                      {isJa ? 'URLから開く' : 'Open URL'}
                    </button>
                  </form>
                </div>
              )}

              {!searchLoading && searchError && (
                <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-950/30 px-4 py-3 text-xs text-red-200">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{searchError}</span>
                </div>
              )}

              {!searchLoading && searchConfigured && searchItems.length === 0 && !searchError && (
                <p className="rounded-xl border border-white/10 bg-[#181818] p-6 text-center text-sm text-white/60">
                  {isJa ? '一致する動画が見つかりませんでした。' : 'No matching videos found.'}
                </p>
              )}

              {!searchLoading && searchItems.length > 0 && (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {searchItems.map(renderVideoCard)}
                  </div>
                  {(prevPageToken || nextPageToken) && (
                    <div className="flex items-center justify-center gap-3 pt-2">
                      <button
                        type="button"
                        disabled={!prevPageToken}
                        onClick={() => prevPageToken && setActivePageToken(prevPageToken)}
                        className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg bg-[#222222] px-4 text-xs font-medium text-white hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronLeft className="h-4 w-4" />
                        <span>{isJa ? '前へ' : 'Previous'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={!nextPageToken}
                        onClick={() => nextPageToken && setActivePageToken(nextPageToken)}
                        className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg bg-[#222222] px-4 text-xs font-medium text-white hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <span>{isJa ? '次へ' : 'Next'}</span>
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* MUSIC VIEW */}
          {parsed.view === 'music' && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-[#ff0033]/25 bg-gradient-to-r from-[#2b0910] via-[#1a1a1a] to-[#141414] p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#ff0033]">
                    <Music className="h-5 w-5 text-white" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h1 className="text-lg font-semibold text-white">YouTube Music</h1>
                    <p className="mt-0.5 text-xs text-white/70">
                      {isJa
                        ? 'YouTube Music のURLはプロキシを通さず内蔵画面で開きます。動画IDが含まれる楽曲は yt-dlp または公式 YouTube IFrame Player API で再生できます。'
                        : 'YouTube Music URLs open in the built-in viewer instead of the proxy. Tracks with a video ID play via yt-dlp or the official YouTube IFrame Player API.'}
                    </p>
                  </div>
                  <a
                    href="https://music.youtube.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/20"
                  >
                    <span>{isJa ? '公式を開く' : 'Open official'}</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>

              {parsed.videoId && (
                <div className="mx-auto max-w-3xl space-y-3">
                  <YouTubePlayerPanel
                    videoId={parsed.videoId}
                    startSeconds={parsed.startSeconds}
                    isJa={isJa}
                    reloadKey={reloadKey}
                    engine={playerEngine}
                    ytdlpAvailable={ytdlpAvailable}
                    onEngineChange={handleEngineChange}
                    onMetaHint={handlePlayerMetaHint}
                    onBack={handleBackAction}
                  />
                  {videoDetail && (
                    <div className="rounded-xl border border-white/10 bg-[#181818] p-4">
                      <h2 className="text-base font-semibold text-white">{videoDetail.title}</h2>
                      <p className="mt-1 text-xs text-white/60">{videoDetail.channelTitle}</p>
                    </div>
                  )}
                </div>
              )}

              {parsed.query && searchItems.length > 0 && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {searchItems.map(renderVideoCard)}
                </div>
              )}

              {parsed.query && !searchLoading && searchConfigured === false && (
                <div className="rounded-xl border border-white/10 bg-[#181818] p-4 text-xs text-white/70">
                  {isJa
                    ? 'YouTube Music 検索を有効にするには、サーバー環境変数 YOUTUBE_API_KEY を設定してください。'
                    : 'Set YOUTUBE_API_KEY on the server to enable music search.'}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
