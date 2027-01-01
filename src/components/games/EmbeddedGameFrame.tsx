import { useEffect, useRef } from 'react';

interface EmbeddedGameFrameProps {
  src: string;
  title: string;
  isActive: boolean;
  reloadKey: number;
  isFullscreen?: boolean;
  hint?: string;
  sourceLabel: string;
  sourceHref: string;
  licenseLabel?: string;
  licenseHref?: string;
  allow?: string;
  bgClass?: string;
}

export function EmbeddedGameFrame({
  src,
  title,
  isActive,
  reloadKey,
  isFullscreen = false,
  hint,
  sourceLabel,
  sourceHref,
  licenseLabel,
  licenseHref,
  allow = 'fullscreen',
  bgClass = 'bg-neutral-950',
}: EmbeddedGameFrameProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (isActive) {
      iframeRef.current?.focus();
    }
  }, [isActive, reloadKey, isFullscreen]);

  return (
    <div
      className={
        isFullscreen
          ? 'flex h-full w-full flex-1 flex-col'
          : 'flex w-full max-w-[1000px] flex-1 flex-col items-center gap-3'
      }
    >
      <div
        className={
          isFullscreen
            ? `relative h-full w-full overflow-hidden ${bgClass}`
            : `relative h-[calc(100vh-var(--chrome-top-height,72px)-140px)] min-h-[540px] w-full overflow-hidden rounded-2xl border border-white/14 shadow-[0_24px_60px_rgba(0,0,0,0.5)] ${bgClass}`
        }
      >
        <iframe
          key={`${src}-${reloadKey}`}
          ref={iframeRef}
          src={src}
          title={title}
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"
          allow={allow}
          allowFullScreen
          onLoad={() => {
            if (isActive) iframeRef.current?.focus();
          }}
          className={`h-full w-full border-0 ${bgClass}`}
        />
      </div>

      {!isFullscreen && (
        <div className="flex w-full flex-wrap items-center justify-between gap-2 text-xs text-white/55">
          <span>{hint ?? ''}</span>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={sourceHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-white/55 underline decoration-white/25 underline-offset-2 hover:text-white"
            >
              {sourceLabel}
            </a>
            {licenseLabel && licenseHref && (
              <>
                <span aria-hidden="true">·</span>
                <a
                  href={licenseHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-white/55 underline decoration-white/25 underline-offset-2 hover:text-white"
                >
                  {licenseLabel}
                </a>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
