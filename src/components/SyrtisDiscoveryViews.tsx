import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  Film,
  Flame,
  History,
  ListVideo,
  Play,
  Radio,
  RefreshCw,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SyrTubeTheme } from '../core/syrTubeTheme';
import {
  fetchYouTubeChannel,
  fetchYouTubeChannelPlaylists,
  fetchYouTubeChannelVideos,
  fetchYouTubePlaylist,
  fetchYouTubeTrending,
  formatDuration,
  formatSubscriberCount,
  formatViewCount,
  type SyrtisChannel,
  type SyrtisPlaylist,
  type SyrtisTrendingCategory,
  type SyrtisVideo,
  type YouTubeChannelSort,
  type YouTubeChannelTab,
} from '../core/youtubeClient';
import {
  buildYouTubeChannelUrl,
  buildYouTubePlaylistUrl,
  buildYouTubeSearchUrl,
  buildYouTubeShortsUrl,
  buildYouTubeThumbnailUrl,
  buildYouTubeWatchUrl,
} from '../core/youtubeUtils';

export const GLASS_CARD =
  'border border-white/[0.14] bg-black/32 backdrop-blur-xl backdrop-saturate-150 shadow-[0_12px_36px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.10)]';

export const REGION_OPTIONS: ReadonlyArray<{ code: string; labelJa: string; labelEn: string }> = [
  { code: 'JP', labelJa: '日本 (JP)', labelEn: 'Japan (JP)' },
  { code: 'US', labelJa: '米国 (US)', labelEn: 'United States (US)' },
  { code: 'GB', labelJa: '英国 (GB)', labelEn: 'United Kingdom (GB)' },
  { code: 'KR', labelJa: '韓国 (KR)', labelEn: 'Korea (KR)' },
  { code: 'TW', labelJa: '台湾 (TW)', labelEn: 'Taiwan (TW)' },
  { code: 'DE', labelJa: 'ドイツ (DE)', labelEn: 'Germany (DE)' },
  { code: 'FR', labelJa: 'フランス (FR)', labelEn: 'France (FR)' },
];

export function formatFetchedAt(iso: string | undefined, isJa: boolean): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(isJa ? 'ja-JP' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getDisplayDuration(video: Pick<SyrtisVideo, 'duration' | 'durationText'>): string {
  if (typeof video.duration === 'number' && video.duration > 0) {
    return formatDuration(video.duration);
  }
  const raw = video.durationText?.trim();
  if (!raw || raw.toUpperCase() === 'N/A') return '';
  return raw;
}

export function getDisplayViews(
  video: Pick<SyrtisVideo, 'viewCount' | 'viewCountText'>,
  isJa: boolean
): string {
  if (typeof video.viewCount === 'number' && Number.isFinite(video.viewCount)) {
    return formatViewCount(video.viewCount, isJa);
  }
  const raw = video.viewCountText?.trim();
  if (!raw || raw.toUpperCase() === 'N/A') return '';
  return raw;
}

export function getDisplayPublished(publishedAt: string | null | undefined): string {
  if (!publishedAt) return '';
  const raw = publishedAt.trim();
  if (!raw || raw.toUpperCase() === 'N/A') return '';
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) return raw.slice(0, 10);
  return raw;
}

function getSourceLabel(
  source: 'hype_leaderboard' | 'live_feed' | 'news_feed' | 'cache' | undefined,
  upstreamSource: 'hype_leaderboard' | 'live_feed' | 'news_feed' | undefined,
  isJa: boolean
): string {
  const effective = source === 'cache' ? upstreamSource : source;
  switch (effective) {
    case 'live_feed':
      return isJa ? 'YouTube.js ライブ配信' : 'YouTube.js Live Feed';
    case 'news_feed':
      return isJa ? 'YouTube.js ニュース' : 'YouTube.js News Feed';
    case 'hype_leaderboard':
    default:
      return isJa ? 'YouTube.js 人気リーダーボード' : 'YouTube.js Hype Leaderboard';
  }
}

export function VideoSkeletonGrid({
  count = 8,
  theme = 'syrtis',
}: {
  count?: number;
  theme?: SyrTubeTheme;
}) {
  const isYt = theme === 'youtube';
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, i) =>
        isYt ? (
          <div key={i} className="animate-pulse space-y-3">
            <div className="aspect-video w-full rounded-xl bg-[#272727]" />
            <div className="flex gap-3">
              <div className="h-9 w-9 shrink-0 rounded-full bg-[#272727]" />
              <div className="flex-1 space-y-2 pt-0.5">
                <div className="h-3.5 w-[88%] rounded bg-[#272727]" />
                <div className="h-3 w-3/5 rounded bg-[#272727]" />
              </div>
            </div>
          </div>
        ) : (
          <div key={i} className={`animate-pulse overflow-hidden rounded-2xl ${GLASS_CARD}`}>
            <div className="aspect-video w-full bg-white/10" />
            <div className="space-y-2 p-3">
              <div className="h-3.5 w-4/5 rounded bg-white/10" />
              <div className="h-3 w-1/2 rounded bg-white/10" />
              <div className="h-2.5 w-1/3 rounded bg-white/10" />
            </div>
          </div>
        )
      )}
    </div>
  );
}

interface SyrtisVideoCardProps {
  video: SyrtisVideo;
  isJa: boolean;
  onNavigate: (url: string) => void;
  showDescription?: boolean;
  played?: boolean;
  playlistId?: string;
  theme?: SyrTubeTheme;
}

export function SyrtisVideoCard({
  video,
  isJa,
  onNavigate,
  showDescription = false,
  played = false,
  playlistId,
  theme = 'syrtis',
}: SyrtisVideoCardProps) {
  const isYt = theme === 'youtube';
  const duration = getDisplayDuration(video);
  const views = getDisplayViews(video, isJa);
  const published = getDisplayPublished(video.publishedAt);
  const targetUrl = video.isShort
    ? buildYouTubeShortsUrl(video.videoId)
    : buildYouTubeWatchUrl(video.videoId, undefined, playlistId);
  const thumb = video.thumbnail || buildYouTubeThumbnailUrl(video.videoId);

  if (isYt) {
    return (
      <article className="group flex flex-col text-left">
        <button
          type="button"
          onClick={() => onNavigate(targetUrl)}
          className="relative aspect-video w-full cursor-pointer overflow-hidden rounded-xl bg-[#212121] text-left transition-all duration-200 group-hover:rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3ea6ff]"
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
          {video.isLive ? (
            <span className="absolute right-1.5 bottom-1.5 inline-flex items-center gap-1 rounded-[4px] bg-[#cc0000] px-1.5 py-0.5 text-[11px] font-medium tracking-wide text-white">
              <Radio className="h-2.5 w-2.5" />
              LIVE
            </span>
          ) : (
            duration && (
              <span className="absolute right-1.5 bottom-1.5 rounded-[4px] bg-black/80 px-1.5 py-0.5 text-[12px] leading-none font-medium text-white tabular-nums">
                {duration}
              </span>
            )
          )}
          {video.isShort && (
            <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded-[4px] bg-black/75 px-1.5 py-0.5 text-[10.5px] font-medium text-white">
              <Film className="h-2.5 w-2.5 text-[#ff0000]" />
              Shorts
            </span>
          )}
          {played && (
            <span className="absolute top-1.5 right-1.5 rounded-[4px] bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-[#f1f1f1]">
              {isJa ? '視聴済み' : 'Watched'}
            </span>
          )}
        </button>

        <div className="mt-3 flex items-start gap-3">
          {video.channelId ? (
            <button
              type="button"
              onClick={() => onNavigate(buildYouTubeChannelUrl(video.channelId!))}
              aria-label={video.channelName || video.channelId}
              className="mt-0.5 shrink-0 cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f1f1f1]"
            >
              {video.channelThumbnail ? (
                <img
                  src={video.channelThumbnail}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 rounded-full bg-[#272727] object-cover"
                />
              ) : (
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#272727] text-xs font-semibold text-[#f1f1f1]">
                  {(video.channelName || 'S')[0].toUpperCase()}
                </span>
              )}
            </button>
          ) : (
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#272727] text-xs font-semibold text-[#f1f1f1]">
              {video.channelThumbnail ? (
                <img
                  src={video.channelThumbnail}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                (video.channelName || 'S')[0].toUpperCase()
              )}
            </span>
          )}

          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onNavigate(targetUrl)}
              className="w-full cursor-pointer text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f1f1f1]"
            >
              <h3 className="line-clamp-2 text-[14px] leading-[1.35] font-semibold text-[#f1f1f1]">
                {video.title}
              </h3>
            </button>

            <div className="mt-1 space-y-0.5 text-[12px] leading-[1.35] text-[#aaaaaa]">
              {video.channelName &&
                (video.channelId ? (
                  <button
                    type="button"
                    onClick={() => onNavigate(buildYouTubeChannelUrl(video.channelId!))}
                    className="block max-w-full cursor-pointer truncate text-left transition-colors hover:text-[#f1f1f1]"
                  >
                    {video.channelName}
                  </button>
                ) : (
                  <p className="truncate">{video.channelName}</p>
                ))}

              {(views || published) && (
                <p className="flex flex-wrap items-center gap-x-1 tabular-nums">
                  {views && <span>{views}</span>}
                  {views && published && <span aria-hidden="true">·</span>}
                  {published && <span>{published}</span>}
                </p>
              )}
            </div>

            {showDescription && video.description && (
              <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-[#aaaaaa]">
                {video.description}
              </p>
            )}
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-2xl text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-white/25 hover:bg-black/45 ${GLASS_CARD}`}
    >
      <button
        type="button"
        onClick={() => onNavigate(targetUrl)}
        className="relative aspect-video w-full cursor-pointer overflow-hidden bg-black/60 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
      >
        {thumb && (
          <img
            src={thumb}
            alt={video.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        )}
        {video.isLive ? (
          <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md border border-white/25 bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
            <Radio className="h-2.5 w-2.5" />
            LIVE
          </span>
        ) : (
          duration && (
            <span className="absolute right-2 bottom-2 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-white backdrop-blur-sm">
              {duration}
            </span>
          )
        )}
        {video.isShort && (
          <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md border border-white/20 bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
            <Film className="h-2.5 w-2.5" />
            Shorts
          </span>
        )}
        {played && (
          <span className="absolute top-2 right-2 rounded-md border border-white/20 bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-white/85 backdrop-blur-sm">
            {isJa ? '視聴済み' : 'Watched'}
          </span>
        )}
      </button>

      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <button
          type="button"
          onClick={() => onNavigate(targetUrl)}
          className="cursor-pointer text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60"
        >
          <h3 className="line-clamp-2 text-[13.5px] font-semibold leading-snug text-white [text-shadow:0_1px_4px_rgba(0,0,0,0.65)] group-hover:text-white">
            {video.title}
          </h3>
        </button>

        {(video.channelName || video.channelThumbnail) && (
          <div className="flex min-w-0 items-center gap-1.5">
            {video.channelThumbnail && (
              <img
                src={video.channelThumbnail}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className="h-4.5 w-4.5 shrink-0 rounded-full border border-white/15 object-cover"
              />
            )}
            {video.channelId ? (
              <button
                type="button"
                onClick={() => onNavigate(buildYouTubeChannelUrl(video.channelId!))}
                className="cursor-pointer truncate text-[12px] text-white/65 transition-colors hover:text-white hover:underline focus-visible:outline-none"
              >
                {video.channelName || video.channelId}
              </button>
            ) : (
              <span className="truncate text-[12px] text-white/65">{video.channelName}</span>
            )}
          </div>
        )}

        {(views || published) && (
          <p className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-white/50">
            {views && <span>{views}</span>}
            {views && published && <span aria-hidden="true">•</span>}
            {published && <span>{published}</span>}
          </p>
        )}

        {showDescription && video.description && (
          <p className="line-clamp-2 text-[11px] leading-relaxed text-white/55">
            {video.description}
          </p>
        )}
      </div>
    </article>
  );
}

export function SyrtisChannelCard({
  channel,
  isJa,
  onNavigate,
  theme = 'syrtis',
}: {
  channel: SyrtisChannel;
  isJa: boolean;
  onNavigate: (url: string) => void;
  theme?: SyrTubeTheme;
}) {
  const isYt = theme === 'youtube';
  const subs =
    typeof channel.subscriberCount === 'number'
      ? formatSubscriberCount(channel.subscriberCount, isJa)
      : channel.subscriberText || '';
  const videosLabel =
    typeof channel.videoCount === 'number'
      ? isJa
        ? `${channel.videoCount.toLocaleString('ja-JP')} 本の動画`
        : `${channel.videoCount.toLocaleString('en-US')} videos`
      : channel.videoCountText || '';

  return (
    <button
      type="button"
      onClick={() => onNavigate(buildYouTubeChannelUrl(channel.channelId))}
      className={
        isYt
          ? 'flex w-full cursor-pointer items-center gap-4 rounded-xl p-3 text-left transition-colors hover:bg-[#212121] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f1f1f1]'
          : `flex w-full cursor-pointer items-center gap-3.5 rounded-2xl p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-white/25 hover:bg-black/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${GLASS_CARD}`
      }
    >
      {channel.avatar ? (
        <img
          src={channel.avatar}
          alt={channel.title}
          loading="lazy"
          referrerPolicy="no-referrer"
          className={
            isYt
              ? 'h-16 w-16 shrink-0 rounded-full bg-[#272727] object-cover sm:h-20 sm:w-20'
              : 'h-14 w-14 shrink-0 rounded-full border border-white/15 bg-white/10 object-cover'
          }
        />
      ) : (
        <span
          className={
            isYt
              ? 'flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#272727] text-xl font-semibold text-[#f1f1f1] sm:h-20 sm:w-20'
              : 'flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-lg font-semibold text-white/85'
          }
        >
          {(channel.title || 'C')[0].toUpperCase()}
        </span>
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center gap-1.5">
          <h3 className={`truncate text-sm font-semibold ${isYt ? 'text-[#f1f1f1]' : 'text-white'}`}>
            {channel.title}
          </h3>
          {channel.verified && (
            <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${isYt ? 'text-[#aaaaaa]' : 'text-white/75'}`} />
          )}
        </div>
        {(subs || videosLabel) && (
          <p className="flex flex-wrap items-center gap-x-2 text-[11.5px] text-white/60">
            {subs && <span>{subs}</span>}
            {videosLabel && <span>{videosLabel}</span>}
          </p>
        )}
        {channel.description && (
          <p className="line-clamp-2 text-[11.5px] text-white/55">{channel.description}</p>
        )}
      </div>
    </button>
  );
}

export function SyrtisPlaylistCard({
  playlist,
  isJa,
  onNavigate,
  onRemove,
  theme = 'syrtis',
}: {
  playlist: SyrtisPlaylist;
  isJa: boolean;
  onNavigate: (url: string) => void;
  onRemove?: () => void;
  theme?: SyrTubeTheme;
}) {
  const isYt = theme === 'youtube';
  const countLabel =
    typeof playlist.videoCount === 'number'
      ? isJa
        ? `${playlist.videoCount.toLocaleString('ja-JP')} 本`
        : `${playlist.videoCount.toLocaleString('en-US')} videos`
      : playlist.videoCountText || '';

  return (
    <article
      className={
        isYt
          ? 'group flex flex-col text-left'
          : `group flex flex-col overflow-hidden rounded-2xl text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-white/25 hover:bg-black/45 ${GLASS_CARD}`
      }
    >
      <button
        type="button"
        onClick={() => onNavigate(buildYouTubePlaylistUrl(playlist.playlistId))}
        className={`relative aspect-video w-full cursor-pointer overflow-hidden text-left ${
          isYt ? 'rounded-xl bg-[#212121]' : 'bg-black/60'
        }`}
      >
        {playlist.thumbnail ? (
          <img
            src={playlist.thumbnail}
            alt={playlist.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className={`flex h-full w-full items-center justify-center ${isYt ? 'bg-[#212121]' : 'bg-white/[0.05]'}`}>
            <ListVideo className="h-8 w-8 text-white/50" />
          </div>
        )}
        <span
          className={
            isYt
              ? 'absolute right-1.5 bottom-1.5 inline-flex items-center gap-1 rounded-[4px] bg-black/80 px-1.5 py-0.5 text-[11.5px] font-medium text-white tabular-nums'
              : 'absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md border border-white/20 bg-black/80 px-2 py-0.5 text-[10.5px] font-medium text-white backdrop-blur-sm'
          }
        >
          <ListVideo className="h-3 w-3" />
          {countLabel || (isJa ? 'プレイリスト' : 'Playlist')}
        </span>
      </button>
      <div className={`flex flex-1 flex-col gap-1 ${isYt ? 'pt-2.5' : 'p-3'}`}>
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => onNavigate(buildYouTubePlaylistUrl(playlist.playlistId))}
            className="min-w-0 flex-1 cursor-pointer text-left"
          >
            <h3 className="line-clamp-2 text-[13.5px] font-semibold leading-snug text-white">
              {playlist.title}
            </h3>
          </button>
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              aria-label={isJa ? '保存解除' : 'Remove saved playlist'}
              title={isJa ? '保存解除' : 'Remove'}
              className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-white/55 hover:bg-white/15 hover:text-white"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {playlist.channelName &&
          (playlist.channelId ? (
            <button
              type="button"
              onClick={() => onNavigate(buildYouTubeChannelUrl(playlist.channelId!))}
              className="cursor-pointer truncate text-left text-[12px] text-white/65 hover:text-white hover:underline"
            >
              {playlist.channelName}
            </button>
          ) : (
            <p className="truncate text-[12px] text-white/65">{playlist.channelName}</p>
          ))}
        {playlist.description && (
          <p className="line-clamp-2 text-[11px] text-white/55">{playlist.description}</p>
        )}
      </div>
    </article>
  );
}

interface TrendingViewProps {
  region: string;
  onRegionChange: (next: string) => void;
  isJa: boolean;
  reloadKey: number;
  onNavigate: (url: string) => void;
  onLoadingChange?: (loading: boolean) => void;
  onTitleUpdate?: (title: string) => void;
  theme?: SyrTubeTheme;
}

export function TrendingView({
  region,
  onRegionChange,
  isJa,
  reloadKey,
  onNavigate,
  onLoadingChange,
  onTitleUpdate,
  theme = 'syrtis',
}: TrendingViewProps) {
  const isYt = theme === 'youtube';
  const [category, setCategory] = useState('all');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<SyrtisVideo[]>([]);
  const [categories, setCategories] = useState<SyrtisTrendingCategory[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [source, setSource] = useState<
    'hype_leaderboard' | 'live_feed' | 'news_feed' | 'cache' | undefined
  >();
  const [upstreamSource, setUpstreamSource] = useState<
    'hype_leaderboard' | 'live_feed' | 'news_feed' | undefined
  >();
  const [stale, setStale] = useState(false);
  const [fetchedAt, setFetchedAt] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onLoadingChangeRef = useRef(onLoadingChange);
  onLoadingChangeRef.current = onLoadingChange;
  const onTitleUpdateRef = useRef(onTitleUpdate);
  onTitleUpdateRef.current = onTitleUpdate;

  useEffect(() => {
    onTitleUpdateRef.current?.(isJa ? 'トレンド - SyrTube' : 'Trending - SyrTube');
  }, [isJa]);

  useEffect(() => {
    setPage(1);
    setItems([]);
  }, [region, category, reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    const isFirstPage = page === 1;
    if (isFirstPage) {
      setLoading(true);
      onLoadingChangeRef.current?.(true);
    } else {
      setLoadingMore(true);
    }
    setError(null);

    fetchYouTubeTrending({
      region,
      category,
      page,
      limit: 24,
      signal: controller.signal,
    })
      .then((res) => {
        if (cancelled) return;
        if (!res.ok) {
          setError(
            res.error ||
              (isJa ? 'トレンド動画を取得できませんでした。' : 'Failed to load trending videos.')
          );
          setLoading(false);
          setLoadingMore(false);
          onLoadingChangeRef.current?.(false);
          return;
        }
        setCategories(res.categories || []);
        setSource(res.source);
        setUpstreamSource(res.upstreamSource);
        setStale(Boolean(res.stale));
        setFetchedAt(res.fetchedAt);
        setHasMore(Boolean(res.hasMore));
        setItems((prev) => {
          if (isFirstPage) return res.items || [];
          const seen = new Set(prev.map((v) => v.videoId));
          const merged = [...prev];
          for (const nextItem of res.items || []) {
            if (!seen.has(nextItem.videoId)) {
              seen.add(nextItem.videoId);
              merged.push(nextItem);
            }
          }
          return merged;
        });
        setLoading(false);
        setLoadingMore(false);
        onLoadingChangeRef.current?.(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoading(false);
        setLoadingMore(false);
        onLoadingChangeRef.current?.(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [region, category, page, reloadKey, isJa]);

  const timeLabel = formatFetchedAt(fetchedAt, isJa);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Flame className={`h-5 w-5 ${isYt ? 'text-[#f1f1f1]' : 'text-white/90'}`} />
          <h1
            className={
              isYt
                ? 'text-xl font-bold tracking-tight text-[#f1f1f1]'
                : 'text-base font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.75)]'
            }
          >
            {isJa ? 'トレンド・人気動画' : 'Trending & Popular'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={region}
            onChange={(e) => onRegionChange(e.target.value)}
            aria-label={isJa ? '地域' : 'Region'}
            className={
              isYt
                ? 'h-8 cursor-pointer rounded-lg border border-[#303030] bg-[#212121] px-2.5 text-xs text-[#f1f1f1] focus:border-[#3ea6ff] focus:outline-none'
                : 'h-8 cursor-pointer rounded-lg border border-white/[0.16] bg-black/45 px-2.5 text-xs text-white backdrop-blur-md focus:border-white/45 focus:outline-none'
            }
          >
            {REGION_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code} className="bg-neutral-900 text-white">
                {isJa ? opt.labelJa : opt.labelEn}
              </option>
            ))}
          </select>
        </div>
      </div>

      {(source || timeLabel) && (
        <div
          className={`flex flex-wrap items-center gap-2 text-[11px] ${
            isYt
              ? 'text-[#aaaaaa]'
              : 'text-white/60 [text-shadow:0_1px_4px_rgba(0,0,0,0.75)]'
          }`}
        >
          {source && <span>{getSourceLabel(source, upstreamSource, isJa)}</span>}
          {source && timeLabel && <span aria-hidden="true">·</span>}
          {timeLabel && (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock className="h-3 w-3" />
              {isJa ? `取得時刻 ${timeLabel}` : `Fetched ${timeLabel}`}
            </span>
          )}
          {stale && (
            <span className="text-[11px] text-amber-300">
              {isJa ? 'キャッシュ表示' : 'Stale cache'}
            </span>
          )}
        </div>
      )}

      {categories.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={
                isYt
                  ? `inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium whitespace-nowrap transition-colors ${
                      category === cat.id
                        ? 'bg-[#f1f1f1] text-[#0f0f0f]'
                        : 'bg-[#272727] text-[#f1f1f1] hover:bg-[#3f3f3f]'
                    }`
                  : `inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium backdrop-blur-md transition-colors ${
                      category === cat.id
                        ? 'border border-white/25 bg-white/20 text-white'
                        : 'border border-white/[0.12] bg-black/30 text-white/75 hover:bg-black/45 hover:text-white'
                    }`
              }
            >
              <span>{cat.label}</span>
              <span
                className={`text-[10.5px] tabular-nums ${
                  isYt
                    ? category === cat.id
                      ? 'text-[#0f0f0f]/60'
                      : 'text-[#aaaaaa]'
                    : 'text-white/50'
                }`}
              >
                {cat.count}
              </span>
            </button>
          ))}
        </div>
      )}

      {loading && <VideoSkeletonGrid count={8} theme={theme} />}

      {!loading && error && (
        <div
          className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs ${
            isYt
              ? 'border-[#3f3f3f] bg-[#212121] text-red-300'
              : 'border-red-400/30 bg-red-950/35 text-red-200 backdrop-blur-xl'
          }`}
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-1">
            <p className="font-medium">{error}</p>
            <p className={isYt ? 'text-[#aaaaaa]' : 'text-red-200/75'}>
              {isJa
                ? 'トレンド情報の取得に失敗したため、通常の検索結果による代替表示は行っていません。'
                : 'Trending data could not be loaded; search results are not substituted.'}
            </p>
          </div>
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <div
          className={`rounded-2xl px-5 py-10 text-center text-sm ${
            isYt ? 'bg-[#181818] text-[#aaaaaa]' : `${GLASS_CARD} text-white/70`
          }`}
        >
          {isJa
            ? 'この条件のトレンド動画はありません。'
            : 'No trending videos are available for this selection.'}
        </div>
      )}

      {!loading && items.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((video) => (
              <SyrtisVideoCard
                key={video.videoId}
                video={video}
                isJa={isJa}
                onNavigate={onNavigate}
                theme={theme}
              />
            ))}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => setPage((p) => p + 1)}
                className={
                  isYt
                    ? 'inline-flex h-9 cursor-pointer items-center gap-2 rounded-full bg-[#272727] px-5 text-xs font-medium text-[#f1f1f1] hover:bg-[#3f3f3f] disabled:cursor-not-allowed disabled:opacity-50'
                    : 'inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-white/[0.16] bg-black/35 px-5 text-xs font-medium text-white backdrop-blur-md hover:bg-black/50 disabled:cursor-not-allowed disabled:opacity-50'
                }
              >
                {loadingMore && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                <span>{isJa ? 'さらに読み込む' : 'Load more'}</span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface ChannelViewProps {
  channelId: string;
  region: string;
  isJa: boolean;
  reloadKey: number;
  onNavigate: (url: string) => void;
  onLoadingChange?: (loading: boolean) => void;
  onTitleUpdate?: (title: string) => void;
  theme?: SyrTubeTheme;
}

const CHANNEL_TABS: ReadonlyArray<{ id: YouTubeChannelTab; labelJa: string; labelEn: string }> = [
  { id: 'home', labelJa: 'ホーム', labelEn: 'Home' },
  { id: 'videos', labelJa: '動画', labelEn: 'Videos' },
  { id: 'shorts', labelJa: 'Shorts', labelEn: 'Shorts' },
  { id: 'live', labelJa: 'ライブ', labelEn: 'Live' },
  { id: 'playlists', labelJa: '再生リスト', labelEn: 'Playlists' },
  { id: 'about', labelJa: '概要', labelEn: 'About' },
];

export function ChannelView({
  channelId,
  region,
  isJa,
  reloadKey,
  onNavigate,
  onLoadingChange,
  onTitleUpdate,
  theme = 'syrtis',
}: ChannelViewProps) {
  const isYt = theme === 'youtube';
  const [channel, setChannel] = useState<SyrtisChannel | null>(null);
  const [channelLoading, setChannelLoading] = useState(true);
  const [channelError, setChannelError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<YouTubeChannelTab>('home');
  const [sort, setSort] = useState<YouTubeChannelSort>('latest');
  const [videoItems, setVideoItems] = useState<SyrtisVideo[]>([]);
  const [playlistItems, setPlaylistItems] = useState<SyrtisPlaylist[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [tabLoading, setTabLoading] = useState(false);
  const [tabLoadingMore, setTabLoadingMore] = useState(false);
  const [tabError, setTabError] = useState<string | null>(null);
  const onLoadingChangeRef = useRef(onLoadingChange);
  onLoadingChangeRef.current = onLoadingChange;
  const onTitleUpdateRef = useRef(onTitleUpdate);
  onTitleUpdateRef.current = onTitleUpdate;

  useEffect(() => {
    setActiveTab('home');
    setSort('latest');
    setPage(1);
    setVideoItems([]);
    setPlaylistItems([]);
  }, [channelId]);

  useEffect(() => {
    setPage(1);
    setVideoItems([]);
    setPlaylistItems([]);
  }, [activeTab, sort, reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setChannelLoading(true);
    setChannelError(null);
    onLoadingChangeRef.current?.(true);

    fetchYouTubeChannel(channelId, region, controller.signal)
      .then((res) => {
        if (cancelled) return;
        if (!res.ok || !res.channel) {
          setChannel(null);
          setChannelError(
            res.error ||
              (isJa ? 'チャンネル情報を取得できませんでした。' : 'Failed to load channel.')
          );
        } else {
          setChannel(res.channel);
          onTitleUpdateRef.current?.(`${res.channel.title} - SyrTube`);
        }
        setChannelLoading(false);
        onLoadingChangeRef.current?.(false);
      })
      .catch(() => {
        if (cancelled) return;
        setChannelLoading(false);
        onLoadingChangeRef.current?.(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [channelId, region, reloadKey, isJa]);

  useEffect(() => {
    if (activeTab === 'about') return;
    const controller = new AbortController();
    let cancelled = false;
    const isFirstPage = page === 1;
    if (isFirstPage) setTabLoading(true);
    else setTabLoadingMore(true);
    setTabError(null);

    if (activeTab === 'playlists') {
      fetchYouTubeChannelPlaylists(channelId, {
        page,
        region,
        signal: controller.signal,
      })
        .then((res) => {
          if (cancelled) return;
          if (!res.ok) {
            setTabError(
              res.error ||
                (isJa ? 'プレイリストを取得できませんでした。' : 'Failed to load playlists.')
            );
          } else {
            setHasMore(Boolean(res.hasMore));
            setPlaylistItems((prev) => {
              if (isFirstPage) return res.items || [];
              const seen = new Set(prev.map((p) => p.playlistId));
              const merged = [...prev];
              for (const item of res.items || []) {
                if (!seen.has(item.playlistId)) {
                  seen.add(item.playlistId);
                  merged.push(item);
                }
              }
              return merged;
            });
          }
          setTabLoading(false);
          setTabLoadingMore(false);
        })
        .catch(() => {
          if (cancelled) return;
          setTabLoading(false);
          setTabLoadingMore(false);
        });
    } else {
      const effectiveTab: YouTubeChannelTab = activeTab === 'home' ? 'videos' : activeTab;
      fetchYouTubeChannelVideos(channelId, {
        tab: effectiveTab,
        sort,
        page,
        region,
        signal: controller.signal,
      })
        .then((res) => {
          if (cancelled) return;
          if (!res.ok) {
            setTabError(
              res.error ||
                (isJa ? '動画一覧を取得できませんでした。' : 'Failed to load channel videos.')
            );
          } else {
            setHasMore(Boolean(res.hasMore));
            setVideoItems((prev) => {
              if (isFirstPage) return res.items || [];
              const seen = new Set(prev.map((v) => v.videoId));
              const merged = [...prev];
              for (const item of res.items || []) {
                if (!seen.has(item.videoId)) {
                  seen.add(item.videoId);
                  merged.push(item);
                }
              }
              return merged;
            });
          }
          setTabLoading(false);
          setTabLoadingMore(false);
        })
        .catch(() => {
          if (cancelled) return;
          setTabLoading(false);
          setTabLoadingMore(false);
        });
    }

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [channelId, activeTab, sort, page, region, reloadKey, isJa]);

  const subsText =
    channel && typeof channel.subscriberCount === 'number'
      ? formatSubscriberCount(channel.subscriberCount, isJa)
      : channel?.subscriberText || '';
  const videosText =
    channel && typeof channel.videoCount === 'number'
      ? isJa
        ? `${channel.videoCount.toLocaleString('ja-JP')} 本の動画`
        : `${channel.videoCount.toLocaleString('en-US')} videos`
      : channel?.videoCountText || '';
  const viewsText =
    channel && typeof channel.viewCount === 'number'
      ? formatViewCount(channel.viewCount, isJa)
      : channel?.viewCountText || '';

  return (
    <div className="space-y-5">
      {channelLoading && (
        <div className={`animate-pulse overflow-hidden rounded-2xl ${GLASS_CARD}`}>
          <div className="h-32 w-full bg-white/10 sm:h-44" />
          <div className="flex items-center gap-4 p-5">
            <div className="h-16 w-16 rounded-full bg-white/10 sm:h-20 sm:w-20" />
            <div className="flex-1 space-y-2">
              <div className="h-5 w-48 rounded bg-white/10" />
              <div className="h-3.5 w-64 rounded bg-white/10" />
            </div>
          </div>
        </div>
      )}

      {!channelLoading && channelError && (
        <div className="flex items-center gap-2 rounded-2xl border border-red-400/30 bg-red-950/35 px-4 py-3 text-xs text-red-200 backdrop-blur-xl">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{channelError}</span>
        </div>
      )}

      {!channelLoading && channel && (
        <div className={isYt ? 'overflow-hidden' : `overflow-hidden rounded-2xl ${GLASS_CARD}`}>
          {channel.banner && (
            <div
              className={`h-32 w-full overflow-hidden sm:h-44 ${
                isYt ? 'rounded-xl bg-[#212121]' : 'bg-black/50'
              }`}
            >
              <img
                src={channel.banner}
                alt=""
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          )}
          <div className={`flex flex-col gap-4 sm:flex-row sm:items-center ${isYt ? 'py-5' : 'p-4 sm:p-5'}`}>
            {channel.avatar ? (
              <img
                src={channel.avatar}
                alt={channel.title}
                referrerPolicy="no-referrer"
                className={
                  isYt
                    ? 'h-20 w-20 shrink-0 rounded-full bg-[#272727] object-cover sm:h-28 sm:w-28'
                    : 'h-16 w-16 shrink-0 rounded-full border border-white/20 bg-white/10 object-cover sm:h-20 sm:w-20'
                }
              />
            ) : (
              <span
                className={
                  isYt
                    ? 'flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-[#272727] text-2xl font-bold text-[#f1f1f1] sm:h-28 sm:w-28'
                    : 'flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-xl font-semibold text-white/90 sm:h-20 sm:w-20'
                }
              >
                {(channel.title || 'C')[0].toUpperCase()}
              </span>
            )}
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1
                  className={
                    isYt
                      ? 'text-2xl font-bold tracking-tight text-[#f1f1f1] sm:text-3xl'
                      : 'text-lg font-semibold text-white sm:text-xl'
                  }
                >
                  {channel.title}
                </h1>
                {channel.verified && (
                  <CheckCircle2 className={`h-4 w-4 shrink-0 ${isYt ? 'text-[#aaaaaa]' : 'text-white/80'}`} />
                )}
              </div>
              <div
                className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums ${
                  isYt ? 'text-[#aaaaaa]' : 'text-white/65'
                }`}
              >
                {subsText && <span>{subsText}</span>}
                {videosText && <span>· {videosText}</span>}
                {viewsText && <span>· {viewsText}</span>}
                <span className={`font-mono text-[10.5px] ${isYt ? 'text-[#717171]' : 'text-white/45'}`}>
                  {channel.channelId}
                </span>
              </div>
              {channel.description && (
                <p
                  className={`line-clamp-2 max-w-3xl text-xs leading-relaxed ${
                    isYt ? 'text-[#aaaaaa]' : 'text-white/75'
                  }`}
                >
                  {channel.description}
                </p>
              )}
            </div>
          </div>

          <div
            className={`flex flex-wrap items-center justify-between gap-2 ${
              isYt
                ? 'border-b border-[#3f3f3f]'
                : 'border-t border-white/[0.12] px-4 py-2.5 sm:px-5'
            }`}
          >
            <div className={`flex flex-wrap items-center ${isYt ? 'gap-5' : 'gap-1.5'}`}>
              {CHANNEL_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={
                    isYt
                      ? `cursor-pointer border-b-2 pb-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                          activeTab === t.id
                            ? 'border-[#f1f1f1] text-[#f1f1f1]'
                            : 'border-transparent text-[#aaaaaa] hover:text-[#f1f1f1]'
                        }`
                      : `cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                          activeTab === t.id
                            ? 'border border-white/25 bg-white/20 text-white'
                            : 'text-white/70 hover:bg-white/10 hover:text-white'
                        }`
                  }
                >
                  {isJa ? t.labelJa : t.labelEn}
                </button>
              ))}
            </div>

            {(activeTab === 'videos' || activeTab === 'shorts' || activeTab === 'live') && (
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as YouTubeChannelSort)}
                aria-label={isJa ? '並び替え' : 'Sort'}
                className={
                  isYt
                    ? 'mb-2 h-8 cursor-pointer rounded-lg border border-[#303030] bg-[#212121] px-2.5 text-xs text-[#f1f1f1] focus:border-[#3ea6ff] focus:outline-none'
                    : 'h-8 cursor-pointer rounded-lg border border-white/[0.14] bg-black/45 px-2.5 text-xs text-white focus:border-white/45 focus:outline-none'
                }
              >
                <option value="latest" className="bg-neutral-900">
                  {isJa ? '新しい順' : 'Latest'}
                </option>
                <option value="popular" className="bg-neutral-900">
                  {isJa ? '人気順' : 'Popular'}
                </option>
                <option value="oldest" className="bg-neutral-900">
                  {isJa ? '古い順' : 'Oldest'}
                </option>
              </select>
            )}
          </div>
        </div>
      )}

      {!channelLoading && channel && activeTab === 'about' && (
        <div
          className={`space-y-4 rounded-2xl p-5 ${
            isYt ? 'bg-[#181818] text-[#f1f1f1]' : GLASS_CARD
          }`}
        >
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-white">{isJa ? '概要' : 'Description'}</h2>
            {channel.description ? (
              <p className="whitespace-pre-wrap text-xs leading-relaxed text-white/80">
                {channel.description}
              </p>
            ) : (
              <p className="text-xs text-white/55">
                {isJa ? 'チャンネル説明はありません。' : 'No channel description available.'}
              </p>
            )}
          </div>

          <dl className="grid grid-cols-1 gap-3 border-t border-white/[0.12] pt-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-white/50">{isJa ? 'チャンネルID' : 'Channel ID'}</dt>
              <dd className="mt-0.5 font-mono text-white/85">{channel.channelId}</dd>
            </div>
            {subsText && (
              <div>
                <dt className="text-white/50">{isJa ? '登録者数' : 'Subscribers'}</dt>
                <dd className="mt-0.5 text-white/85">{subsText}</dd>
              </div>
            )}
            {videosText && (
              <div>
                <dt className="text-white/50">{isJa ? '投稿動画数' : 'Videos'}</dt>
                <dd className="mt-0.5 text-white/85">{videosText}</dd>
              </div>
            )}
            {viewsText && (
              <div>
                <dt className="text-white/50">{isJa ? '総再生回数' : 'Total Views'}</dt>
                <dd className="mt-0.5 text-white/85">{viewsText}</dd>
              </div>
            )}
            {channel.country && (
              <div>
                <dt className="text-white/50">{isJa ? '国・地域' : 'Country'}</dt>
                <dd className="mt-0.5 text-white/85">{channel.country}</dd>
              </div>
            )}
            {channel.joinedDate && (
              <div>
                <dt className="text-white/50">{isJa ? '登録日' : 'Joined'}</dt>
                <dd className="mt-0.5 text-white/85">{channel.joinedDate}</dd>
              </div>
            )}
          </dl>
        </div>
      )}

      {!channelLoading && channel && activeTab !== 'about' && (
        <div className="space-y-4">
          {tabLoading && <VideoSkeletonGrid count={8} theme={theme} />}

          {!tabLoading && tabError && (
            <div
              className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-xs ${
                isYt
                  ? 'border-[#3f3f3f] bg-[#212121] text-red-300'
                  : 'border-red-400/30 bg-red-950/35 text-red-200 backdrop-blur-xl'
              }`}
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{tabError}</span>
            </div>
          )}

          {!tabLoading && !tabError && activeTab === 'playlists' && (
            <>
              {playlistItems.length === 0 ? (
                <div
                  className={`rounded-2xl px-5 py-8 text-center text-xs ${
                    isYt ? 'bg-[#181818] text-[#aaaaaa]' : `${GLASS_CARD} text-white/65`
                  }`}
                >
                  {isJa
                    ? '公開プレイリストが見つかりませんでした。'
                    : 'No public playlists found.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {playlistItems.map((pl) => (
                    <SyrtisPlaylistCard
                      key={pl.playlistId}
                      playlist={pl}
                      isJa={isJa}
                      onNavigate={onNavigate}
                      theme={theme}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {!tabLoading && !tabError && activeTab !== 'playlists' && (
            <>
              {videoItems.length === 0 ? (
                <div
                  className={`rounded-2xl px-5 py-8 text-center text-xs ${
                    isYt ? 'bg-[#181818] text-[#aaaaaa]' : `${GLASS_CARD} text-white/65`
                  }`}
                >
                  {isJa
                    ? 'このタブに表示できる動画はありません。'
                    : 'No videos available in this tab.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {videoItems.map((v) => (
                    <SyrtisVideoCard
                      key={v.videoId}
                      video={v}
                      isJa={isJa}
                      onNavigate={onNavigate}
                      theme={theme}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {!tabLoading && hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={tabLoadingMore}
                onClick={() => setPage((p) => p + 1)}
                className={
                  isYt
                    ? 'inline-flex h-9 cursor-pointer items-center gap-2 rounded-full bg-[#272727] px-5 text-xs font-medium text-[#f1f1f1] hover:bg-[#3f3f3f] disabled:cursor-not-allowed disabled:opacity-50'
                    : 'inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-white/[0.16] bg-black/35 px-5 text-xs font-medium text-white backdrop-blur-md hover:bg-black/50 disabled:cursor-not-allowed disabled:opacity-50'
                }
              >
                {tabLoadingMore && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                <span>{isJa ? 'さらに読み込む' : 'Load more'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface PlaylistViewProps {
  playlistId: string;
  region: string;
  isJa: boolean;
  reloadKey: number;
  savedPlaylists: SyrtisPlaylist[];
  onToggleSave: (playlist: SyrtisPlaylist) => void;
  onNavigate: (url: string) => void;
  onLoadingChange?: (loading: boolean) => void;
  onTitleUpdate?: (title: string) => void;
  theme?: SyrTubeTheme;
}

export function PlaylistView({
  playlistId,
  region,
  isJa,
  reloadKey,
  savedPlaylists,
  onToggleSave,
  onNavigate,
  onLoadingChange,
  onTitleUpdate,
  theme = 'syrtis',
}: PlaylistViewProps) {
  const isYt = theme === 'youtube';
  const [playlist, setPlaylist] = useState<SyrtisPlaylist | null>(null);
  const [items, setItems] = useState<SyrtisVideo[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onLoadingChangeRef = useRef(onLoadingChange);
  onLoadingChangeRef.current = onLoadingChange;
  const onTitleUpdateRef = useRef(onTitleUpdate);
  onTitleUpdateRef.current = onTitleUpdate;

  useEffect(() => {
    setPage(1);
    setItems([]);
  }, [playlistId, reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    const isFirstPage = page === 1;
    if (isFirstPage) {
      setLoading(true);
      onLoadingChangeRef.current?.(true);
    } else {
      setLoadingMore(true);
    }
    setError(null);

    fetchYouTubePlaylist(playlistId, { page, region, signal: controller.signal })
      .then((res) => {
        if (cancelled) return;
        if (!res.ok) {
          setError(
            res.error ||
              (isJa ? 'プレイリストを取得できませんでした。' : 'Failed to load playlist.')
          );
        } else {
          if (res.playlist) {
            setPlaylist(res.playlist);
            onTitleUpdateRef.current?.(`${res.playlist.title} - SyrTube`);
          }
          setHasMore(Boolean(res.hasMore));
          setItems((prev) => {
            if (isFirstPage) return res.items || [];
            const seen = new Set(prev.map((v) => v.videoId));
            const merged = [...prev];
            for (const item of res.items || []) {
              if (!seen.has(item.videoId)) {
                seen.add(item.videoId);
                merged.push(item);
              }
            }
            return merged;
          });
        }
        setLoading(false);
        setLoadingMore(false);
        onLoadingChangeRef.current?.(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoading(false);
        setLoadingMore(false);
        onLoadingChangeRef.current?.(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [playlistId, region, page, reloadKey, isJa]);

  const isSaved = savedPlaylists.some((p) => p.playlistId === playlistId);
  const countLabel =
    playlist && typeof playlist.videoCount === 'number'
      ? isJa
        ? `${playlist.videoCount.toLocaleString('ja-JP')} 本の動画`
        : `${playlist.videoCount.toLocaleString('en-US')} videos`
      : playlist?.videoCountText || '';

  return (
    <div className="space-y-5">
      {loading && <VideoSkeletonGrid count={6} theme={theme} />}

      {!loading && error && (
        <div
          className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-xs ${
            isYt
              ? 'border-[#3f3f3f] bg-[#212121] text-red-300'
              : 'border-red-400/30 bg-red-950/35 text-red-200 backdrop-blur-xl'
          }`}
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!loading && playlist && (
        <div
          className={`flex flex-col gap-4 rounded-2xl p-4 sm:flex-row sm:p-5 ${
            isYt
              ? 'bg-[linear-gradient(180deg,#2c2c2c_0%,#181818_100%)]'
              : GLASS_CARD
          }`}
        >
          {playlist.thumbnail ? (
            <img
              src={playlist.thumbnail}
              alt={playlist.title}
              referrerPolicy="no-referrer"
              className="aspect-video w-full shrink-0 rounded-xl object-cover sm:w-64"
            />
          ) : (
            <div className="flex aspect-video w-full shrink-0 items-center justify-center rounded-xl bg-white/[0.06] sm:w-64">
              <ListVideo className="h-10 w-10 text-white/50" />
            </div>
          )}

          <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <h1
                className={
                  isYt
                    ? 'text-xl font-bold text-[#f1f1f1] sm:text-2xl'
                    : 'text-lg font-semibold text-white sm:text-xl'
                }
              >
                {playlist.title}
              </h1>
              <div
                className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs ${
                  isYt ? 'text-[#aaaaaa]' : 'text-white/65'
                }`}
              >
                {playlist.channelName &&
                  (playlist.channelId ? (
                    <button
                      type="button"
                      onClick={() => onNavigate(buildYouTubeChannelUrl(playlist.channelId!))}
                      className="inline-flex cursor-pointer items-center gap-1 hover:text-white hover:underline"
                    >
                      <User className="h-3.5 w-3.5" />
                      <span>{playlist.channelName}</span>
                    </button>
                  ) : (
                    <span>{playlist.channelName}</span>
                  ))}
                {countLabel && <span className="tabular-nums">{countLabel}</span>}
                {playlist.lastUpdated && <span>{playlist.lastUpdated}</span>}
              </div>
              {playlist.description && (
                <p className="line-clamp-3 whitespace-pre-wrap text-xs leading-relaxed text-white/75">
                  {playlist.description}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(buildYouTubeWatchUrl(items[0].videoId, undefined, playlistId))
                  }
                  className={
                    isYt
                      ? 'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#f1f1f1] px-4 text-xs font-semibold text-[#0f0f0f] hover:bg-white'
                      : 'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white/90 px-4 text-xs font-semibold text-neutral-950 hover:bg-white'
                  }
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>{isJa ? '連続再生' : 'Play all'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onToggleSave(playlist)}
                className={
                  isYt
                    ? `inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-xs font-medium transition-colors ${
                        isSaved
                          ? 'bg-[#3f3f3f] text-[#f1f1f1]'
                          : 'bg-[#272727] text-[#f1f1f1] hover:bg-[#3f3f3f]'
                      }`
                    : `inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-xs font-medium backdrop-blur-md transition-colors ${
                        isSaved
                          ? 'border border-white/25 bg-white/20 text-white'
                          : 'border border-white/[0.16] bg-white/[0.08] text-white/90 hover:bg-white/[0.16]'
                      }`
                }
              >
                {isSaved ? (
                  <BookmarkCheck className="h-3.5 w-3.5" />
                ) : (
                  <Bookmark className="h-3.5 w-3.5" />
                )}
                <span>
                  {isSaved ? (isJa ? '保存済み' : 'Saved') : isJa ? '保存' : 'Save'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {!loading && items.length > 0 && (
        <div className={isYt ? 'space-y-1' : 'space-y-2'}>
          {items.map((video, index) => {
            const duration = getDisplayDuration(video);
            const views = getDisplayViews(video, isJa);
            const thumb = video.thumbnail || buildYouTubeThumbnailUrl(video.videoId);
            return (
              <article
                key={`${video.videoId}-${index}`}
                className={
                  isYt
                    ? 'flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-[#272727]'
                    : `flex items-center gap-3 rounded-xl p-2.5 transition-colors hover:border-white/25 hover:bg-black/45 ${GLASS_CARD}`
                }
              >
                <span className="w-6 shrink-0 text-center font-mono text-xs text-white/45 tabular-nums">
                  {index + 1}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(buildYouTubeWatchUrl(video.videoId, undefined, playlistId))
                  }
                  className="relative h-16 w-28 shrink-0 cursor-pointer overflow-hidden rounded-lg bg-black/60"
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
                    <span className="absolute right-1 bottom-1 rounded bg-black/80 px-1 py-0.5 font-mono text-[9.5px] text-white">
                      {duration}
                    </span>
                  )}
                </button>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate(buildYouTubeWatchUrl(video.videoId, undefined, playlistId))
                    }
                    className="cursor-pointer text-left"
                  >
                    <h3 className="line-clamp-2 text-[13px] font-medium text-white hover:underline">
                      {video.title}
                    </h3>
                  </button>
                  <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-white/55">
                    {video.channelName &&
                      (video.channelId ? (
                        <button
                          type="button"
                          onClick={() => onNavigate(buildYouTubeChannelUrl(video.channelId!))}
                          className="cursor-pointer hover:text-white hover:underline"
                        >
                          {video.channelName}
                        </button>
                      ) : (
                        <span>{video.channelName}</span>
                      ))}
                    {views && <span>{views}</span>}
                  </div>
                </div>
              </article>
            );
          })}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-white/[0.16] bg-black/35 px-5 text-xs font-medium text-white backdrop-blur-md hover:bg-black/50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loadingMore && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                <span>{isJa ? 'さらに読み込む' : 'Load more'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <div className={`rounded-2xl px-5 py-8 text-center text-xs text-white/65 ${GLASS_CARD}`}>
          {isJa ? 'このプレイリストに動画がありません。' : 'This playlist has no videos.'}
        </div>
      )}
    </div>
  );
}

interface LibraryViewProps {
  isJa: boolean;
  savedPlaylists: SyrtisPlaylist[];
  onRemovePlaylist: (playlist: SyrtisPlaylist) => void;
  recentVideos: Array<{ videoId: string; title: string; url: string; isShort: boolean }>;
  searchHistory: string[];
  onRemoveSearchHistory: (query: string) => void;
  onClearSearchHistory: () => void;
  onNavigate: (url: string) => void;
  theme?: SyrTubeTheme;
}

export function LibraryView({
  isJa,
  savedPlaylists,
  onRemovePlaylist,
  recentVideos,
  searchHistory,
  onRemoveSearchHistory,
  onClearSearchHistory,
  onNavigate,
  theme = 'syrtis',
}: LibraryViewProps) {
  const isYt = theme === 'youtube';
  const handleClear = useCallback(() => {
    onClearSearchHistory();
  }, [onClearSearchHistory]);

  return (
    <div className="space-y-7">
      <h1
        className={
          isYt
            ? 'text-xl font-bold tracking-tight text-[#f1f1f1]'
            : 'text-base font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.75)]'
        }
      >
        {isJa ? 'ライブラリ' : 'Library'}
      </h1>

      {/* Saved Playlists */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <ListVideo className={`h-4 w-4 ${isYt ? 'text-[#f1f1f1]' : 'text-white/80'}`} />
          <h2
            className={
              isYt
                ? 'text-base font-semibold text-[#f1f1f1]'
                : 'text-sm font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.75)]'
            }
          >
            {isJa ? '保存済みプレイリスト' : 'Saved Playlists'}
          </h2>
          <span className={`text-xs tabular-nums ${isYt ? 'text-[#aaaaaa]' : 'text-white/50'}`}>
            {savedPlaylists.length}
          </span>
        </div>
        {savedPlaylists.length === 0 ? (
          <p
            className={`rounded-2xl px-5 py-6 text-center text-xs ${
              isYt ? 'bg-[#181818] text-[#aaaaaa]' : `${GLASS_CARD} text-white/65`
            }`}
          >
            {isJa
              ? '保存したプレイリストはありません。プレイリストページから「保存」を押すとここに追加されます。'
              : 'No saved playlists yet. Open any playlist and click Save to bookmark it here.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {savedPlaylists.map((pl) => (
              <SyrtisPlaylistCard
                key={pl.playlistId}
                playlist={pl}
                isJa={isJa}
                onNavigate={onNavigate}
                onRemove={() => onRemovePlaylist(pl)}
                theme={theme}
              />
            ))}
          </div>
        )}
      </section>

      {/* Search History */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Search className={`h-4 w-4 ${isYt ? 'text-[#f1f1f1]' : 'text-white/80'}`} />
            <h2
              className={
                isYt
                  ? 'text-base font-semibold text-[#f1f1f1]'
                  : 'text-sm font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.75)]'
              }
            >
              {isJa ? '検索履歴' : 'Search History'}
            </h2>
          </div>
          {searchHistory.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className={
                isYt
                  ? 'inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#272727] px-3 py-1 text-[11px] font-medium text-[#f1f1f1] hover:bg-[#3f3f3f]'
                  : 'inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/[0.12] bg-black/30 px-2.5 py-1 text-[11px] text-white/75 hover:bg-black/45 hover:text-white'
              }
            >
              <Trash2 className="h-3 w-3" />
              <span>{isJa ? 'すべて削除' : 'Clear all'}</span>
            </button>
          )}
        </div>
        {searchHistory.length === 0 ? (
          <p
            className={`rounded-2xl px-5 py-6 text-center text-xs ${
              isYt ? 'bg-[#181818] text-[#aaaaaa]' : `${GLASS_CARD} text-white/65`
            }`}
          >
            {isJa ? '検索履歴はありません。' : 'No search history yet.'}
          </p>
        ) : (
          <div
            className={`flex flex-wrap gap-2 rounded-2xl p-4 ${
              isYt ? 'bg-[#181818]' : GLASS_CARD
            }`}
          >
            {searchHistory.map((q) => (
              <div
                key={q}
                className={
                  isYt
                    ? 'inline-flex items-center gap-1 rounded-lg bg-[#272727] py-1 pr-1.5 pl-3 text-xs text-[#f1f1f1]'
                    : 'inline-flex items-center gap-1 rounded-full border border-white/[0.14] bg-white/[0.08] py-1 pr-1.5 pl-3 text-xs text-white/85'
                }
              >
                <button
                  type="button"
                  onClick={() => onNavigate(buildYouTubeSearchUrl(q))}
                  className="cursor-pointer hover:text-white hover:underline"
                >
                  {q}
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveSearchHistory(q)}
                  aria-label={isJa ? `「${q}」を削除` : `Remove "${q}"`}
                  className="flex h-4 w-4 cursor-pointer items-center justify-center rounded-full text-white/50 hover:bg-white/15 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Watch History */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <History className={`h-4 w-4 ${isYt ? 'text-[#f1f1f1]' : 'text-white/80'}`} />
          <h2
            className={
              isYt
                ? 'text-base font-semibold text-[#f1f1f1]'
                : 'text-sm font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.75)]'
            }
          >
            {isJa ? '視聴履歴' : 'Watch History'}
          </h2>
          <span className={`text-xs tabular-nums ${isYt ? 'text-[#aaaaaa]' : 'text-white/50'}`}>
            {recentVideos.length}
          </span>
        </div>
        {recentVideos.length === 0 ? (
          <p
            className={`rounded-2xl px-5 py-6 text-center text-xs ${
              isYt ? 'bg-[#181818] text-[#aaaaaa]' : `${GLASS_CARD} text-white/65`
            }`}
          >
            {isJa ? 'まだ視聴履歴がありません。' : 'No watch history yet.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {recentVideos.map((item) => (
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
                theme={theme}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
