import { useEffect, useRef } from 'react';

interface GameTetrisProps {
  isActive: boolean;
  isJa: boolean;
  muted: boolean;
  reloadKey: number;
  isFullscreen?: boolean;
}

const TETRIS_FRAME_SRC = '/games/tetris/index.html';

export function GameTetris({ isActive, isJa, muted, reloadKey, isFullscreen = false }: GameTetrisProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const loadedRef = useRef(false);

  const postToFrame = (payload: Record<string, unknown>) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(payload, window.location.origin);
    } catch {
      // Ignore transient frame messaging errors.
    }
  };

  useEffect(() => {
    if (!loadedRef.current) return;
    postToFrame({ type: 'SYRTIS_GAMES_MUTE', muted });
  }, [muted]);

  useEffect(() => {
    if (!loadedRef.current) return;
    postToFrame({ type: 'SYRTIS_GAMES_TAB_ACTIVE', active: isActive });
    if (isActive) {
      iframeRef.current?.focus();
    }
  }, [isActive, isFullscreen]);

  const handleLoad = () => {
    loadedRef.current = true;
    postToFrame({ type: 'SYRTIS_GAMES_MUTE', muted });
    postToFrame({ type: 'SYRTIS_GAMES_TAB_ACTIVE', active: isActive });
    if (isActive) {
      iframeRef.current?.focus();
    }
  };

  return (
    <div
      className={
        isFullscreen
          ? 'flex h-full w-full flex-1 flex-col'
          : 'flex w-full max-w-[920px] flex-1 flex-col items-center gap-3'
      }
    >
      <div
        className={
          isFullscreen
            ? 'relative h-full w-full overflow-hidden bg-black'
            : 'relative h-[calc(100vh-var(--chrome-top-height,72px)-140px)] min-h-[520px] w-full overflow-hidden rounded-2xl border border-white/14 bg-black shadow-[0_24px_60px_rgba(0,0,0,0.5)]'
        }
      >
        <iframe
          key={reloadKey}
          ref={iframeRef}
          src={TETRIS_FRAME_SRC}
          title={isJa ? 'テトリス (MehmetMHY/tetris)' : 'Tetris (MehmetMHY/tetris)'}
          sandbox="allow-scripts allow-same-origin allow-popups"
          allow="fullscreen"
          allowFullScreen
          onLoad={handleLoad}
          className="h-full w-full border-0 bg-black"
        />
      </div>

      {!isFullscreen && (
        <div className="flex w-full flex-wrap items-center justify-between gap-2 text-xs text-white/55">
          <span>
            {isJa
              ? '← → 移動 · ↑ / Z 回転 · ↓ ソフト · Space ハード · C / Shift ホールド · Esc メニュー'
              : '← → Move · ↑ / Z Rotate · ↓ Soft · Space Hard · C / Shift Hold · Esc Menu'}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="https://github.com/MehmetMHY/tetris"
              target="_blank"
              rel="noopener noreferrer"
              className="text-white/55 underline decoration-white/25 underline-offset-2 hover:text-white"
            >
              © 2026 Mehmet Yilmaz · MehmetMHY/tetris
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="/games/tetris/LICENSE"
              target="_blank"
              rel="noopener noreferrer"
              className="text-white/55 underline decoration-white/25 underline-offset-2 hover:text-white"
            >
              MIT
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
