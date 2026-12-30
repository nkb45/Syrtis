import { Download, Share, X } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useUiLang } from '../core/uiLang';
import { usePWAInstall } from '../core/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'toolbar' | 'menu';
}

export function PWAInstallButton({ variant = 'toolbar' }: PWAInstallButtonProps) {
  const [lang] = useUiLang();
  const isJa = lang === 'ja';
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const canShowInstall = isInstallable || isIOS;
  if (!canShowInstall) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
      return;
    }
    setShowIOSGuide(true);
  };

  const label = isJa ? 'アプリをインストール' : 'Install app';

  return (
    <>
      {variant === 'menu' ? (
        <button
          type="button"
          onClick={handleClick}
          className="app-titlebar-no-drag flex w-full cursor-pointer items-center justify-between rounded-lg bg-white/[0.08] px-2.5 py-2 text-[11.5px] font-medium text-white ring-1 ring-white/[0.14] transition-colors hover:bg-white/[0.14] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60"
        >
          <span className="flex items-center gap-2">
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          aria-label={label}
          title={label}
          className="app-titlebar-no-drag flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-white/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)] hover:bg-white/[0.14] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}

      {showIOSGuide &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={isJa ? 'ホーム画面に追加' : 'Add to Home Screen'}
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-white/[0.16] bg-neutral-950/95 p-5 text-white shadow-[0_24px_64px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-[15px] font-semibold">
                  {isJa ? 'iPhone / iPad にインストール' : 'Install on iPhone / iPad'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label={isJa ? '閉じる' : 'Close'}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-white/60 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-[13px] leading-relaxed text-white/80">
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[11px] font-medium text-white">
                    1
                  </span>
                  <span>
                    {isJa ? (
                      <>
                        Safari のツールバーにある{' '}
                        <Share className="inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />{' '}
                        共有ボタンをタップします。
                      </>
                    ) : (
                      <>
                        Tap the{' '}
                        <Share className="inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />{' '}
                        <strong>Share</strong> button in Safari&apos;s toolbar.
                      </>
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[11px] font-medium text-white">
                    2
                  </span>
                  <span>
                    {isJa
                      ? '下にスクロールして「ホーム画面に追加」をタップします。'
                      : 'Scroll down and tap "Add to Home Screen".'}
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full cursor-pointer rounded-lg bg-white/[0.12] py-2 text-[13px] font-medium text-white transition-colors hover:bg-white/[0.18]"
              >
                {isJa ? '閉じる' : 'Close'}
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
