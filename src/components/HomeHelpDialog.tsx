import { Activity, Camera, EyeOff, Film, Gauge, RefreshCw, Settings, X } from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  isInsideAboutBlankWindow,
  launchAboutBlankCloak,
  loadAboutBlankConfig,
} from '../core/aboutBlankCloaker';
import { useUiLang } from '../core/uiLang';

interface HomeHelpDialogProps {
  open: boolean;
  panicShortcutLabel?: string | null;
  onClose: () => void;
}

interface EngineHelpItem {
  id: string;
  name: string;
  dotClass: string;
  ja: string;
  en: string;
}

const ENGINE_ITEMS: EngineHelpItem[] = [
  {
    id: 'syrengine',
    name: 'SyrEngine',
    dotClass: 'bg-sky-300/90',
    ja: '標準の暗号化プロキシ。軽くバランスがよく、ふだん使い向きです。',
    en: 'Default encrypted proxy. Fast and balanced for everyday browsing.',
  },
  {
    id: 'syrscram',
    name: 'SyrScram',
    dotClass: 'bg-violet-300/90',
    ja: '別オリジンで動く Scramjet 方式。動きの多いサイトや動画サイト向きです。',
    en: 'Separate-origin Scramjet engine. Best for heavy web apps and video sites.',
  },
  {
    id: 'headless-screenshot',
    name: 'Headless (Screenshot)',
    dotClass: 'bg-amber-200/90',
    ja: 'サーバー上のブラウザ画面を低遅延ストリーミング表示。表示崩れしにくい方式です。',
    en: 'Streams a server browser with low-latency binary frames. Best layout compatibility.',
  },
  {
    id: 'headless-dom',
    name: 'Headless (DOM)',
    dotClass: 'bg-emerald-300/90',
    ja: 'サーバーで描画した見た目だけを表示。軽量で文字コピーもしやすいです。',
    en: 'Mirrors rendered page layout safely. Lightweight with selectable text.',
  },
  {
    id: 'html',
    name: 'HTML',
    dotClass: 'bg-white/90',
    ja: 'もっとも軽いシンプル表示。静的ページ向きです。',
    en: 'Lightest static view. Great for simple pages.',
  },
];

export function HomeHelpDialog({ open, panicShortcutLabel, onClose }: HomeHelpDialogProps) {
  const [lang, setLang] = useUiLang();

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isJa = lang === 'ja';

  const handleOpenCloaked = (
    event: React.MouseEvent<HTMLAnchorElement>,
    targetPath: '/aboutblank' | '/settings'
  ) => {
    if (isInsideAboutBlankWindow()) {
      return;
    }
    event.preventDefault();
    const result = launchAboutBlankCloak(loadAboutBlankConfig(), targetPath);
    if (result.ok) {
      onClose();
      return;
    }
    window.location.assign(targetPath);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/42 p-4 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="horizon-help-title"
        onClick={(event) => event.stopPropagation()}
        className="settings-panel-enter relative flex max-h-[calc(100vh-32px)] w-full max-w-[440px] flex-col overflow-hidden rounded-2xl border border-white/[0.16] bg-neutral-950/86 text-white shadow-[0_24px_80px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur-2xl backdrop-saturate-150"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-4 pb-2.5">
          <div className="flex items-center gap-3">
            <h2
              id="horizon-help-title"
              className="text-sm font-semibold tracking-tight text-white"
            >
              {isJa ? 'ヘルプ' : 'Help'}
            </h2>
            <div
              role="group"
              aria-label="Language"
              className="flex items-center rounded-lg bg-white/[0.07] p-0.5 text-[10.5px]"
            >
              <button
                type="button"
                aria-pressed={!isJa}
                onClick={() => setLang('en')}
                className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors ${
                  !isJa ? 'bg-white/[0.18] text-white' : 'text-white/60 hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                aria-pressed={isJa}
                onClick={() => setLang('ja')}
                className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors ${
                  isJa ? 'bg-white/[0.18] text-white' : 'text-white/60 hover:text-white'
                }`}
              >
                日本語
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isJa ? '閉じる' : 'Close'}
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-white/65 hover:bg-white/[0.14] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/70"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto px-5 pt-1 pb-5 text-[11.5px] leading-relaxed text-white/85">
          <div>
            <p className="mb-3 text-[11px] text-white/62">
              {isJa
                ? 'タブ左端の丸の色で、どの方式で開いているか一目でわかります。'
                : 'The colored dot on the left of each tab shows which mode is active.'}
            </p>

            <ul className="space-y-2.5">
              {ENGINE_ITEMS.map((item) => (
                <li key={item.id} className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${item.dotClass}`}
                  />
                  <div className="min-w-0">
                    <div className="text-[11.5px] font-semibold text-white">{item.name}</div>
                    <p className="mt-0.5 text-[11px] leading-snug text-white/70">
                      {isJa ? item.ja : item.en}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-2 text-[10.5px] font-semibold tracking-wider text-white/55 uppercase">
              {isJa ? 'ヘッドレスモード右下のツール' : 'Headless Bottom-Right Controls'}
            </h3>
            <ul className="space-y-2 text-[11px] leading-snug text-white/72">
              <li className="flex items-start gap-2.5">
                <Gauge className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/65" aria-hidden="true" />
                <span>
                  <span className="font-semibold text-white/90">Auto / Crisp / Fast: </span>
                  {isJa
                    ? '画質とフレームレートを切り替えます（Screenshot時）。通信環境に合わせて自動調整する場合は Auto。'
                    : 'Cycles stream quality and frame rate in Screenshot mode. Use Auto for adaptive tuning.'}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Film className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/65" aria-hidden="true" />
                <span>
                  <span className="font-semibold text-white/90">Media Off / On: </span>
                  {isJa
                    ? '動画や音声などの重いメディアの読み込みを止め、メモリを節約します。'
                    : 'Blocks heavy video and audio requests to save server memory.'}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Camera className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/65" aria-hidden="true" />
                <span>
                  <span className="font-semibold text-white/90">
                    {isJa ? 'カメラ / スナップショット: ' : 'Camera / Snapshot: '}
                  </span>
                  {isJa
                    ? 'Screenshot時は最新フレームを再取得、DOM時はScreenshot表示へ切り替えます。'
                    : 'Refreshes the frame in Screenshot mode, or switches to Screenshot from DOM mode.'}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <RefreshCw className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/65" aria-hidden="true" />
                <span>
                  <span className="font-semibold text-white/90">
                    {isJa ? '更新（DOM時）: ' : 'Refresh (DOM mode): '}
                  </span>
                  {isJa
                    ? '表示中のDOMスナップショットをサーバーから取り直します。'
                    : 'Requests a fresh full DOM snapshot from the headless browser.'}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Activity className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/65" aria-hidden="true" />
                <span>
                  <span className="font-semibold text-white/90">
                    {isJa ? '診断（アクティビティ）: ' : 'Diagnostics: '}
                  </span>
                  {isJa
                    ? '接続状態、ノード数・転送量などの統計、エラーやイベント履歴を表示します。'
                    : 'Shows connection status, DOM/stream metrics, and recent diagnostic events.'}
                </span>
              </li>
            </ul>
          </div>

          <div className="space-y-1.5 text-[10.5px] text-white/66">
            <p>
              <span className="font-semibold text-white/88">Rotate key: </span>
              {isJa
                ? 'SyrEngine・HTML の暗号鍵を作り直します。'
                : 'Regenerates encryption keys for SyrEngine & HTML.'}
            </p>
            <p>
              <span className="font-semibold text-white/88">Cookie: </span>
              {isJa
                ? 'セキュリティのため無効化しています（ログイン維持不可）。'
                : 'Disabled for security (signed-in sessions are not kept).'}
            </p>
            <div className="flex items-end justify-between gap-3 pt-1">
              <p className="font-mono text-[10px] text-white/55">
                Shift+Enter HTML · Ctrl+T {isJa ? '新規' : 'New'} · Ctrl+W {isJa ? '閉じる' : 'Close'} · Ctrl+R {isJa ? '再読込' : 'Reload'}
                {panicShortcutLabel ? ` · ${panicShortcutLabel} ${isJa ? 'パニック' : 'Panic'}` : ''}
              </p>
              <div className="flex shrink-0 items-center gap-1">
                <a
                  href="/aboutblank"
                  onClick={(e) => handleOpenCloaked(e, '/aboutblank')}
                  aria-label={isJa ? 'about:blank クローキングを開く' : 'Open about:blank cloaking'}
                  title={isJa ? 'about:blank クローキング (/aboutblank)' : 'about:blank cloaking (/aboutblank)'}
                  className="flex h-6 w-6 items-center justify-center rounded-md text-white/50 transition-colors hover:bg-white/[0.12] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/70"
                >
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
                <a
                  href="/settings"
                  onClick={(e) => handleOpenCloaked(e, '/settings')}
                  aria-label={isJa ? '設定を開く' : 'Open settings'}
                  title={isJa ? '設定 (/settings)' : 'Settings (/settings)'}
                  className="flex h-6 w-6 items-center justify-center rounded-md text-white/50 transition-colors hover:bg-white/[0.12] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/70"
                >
                  <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
