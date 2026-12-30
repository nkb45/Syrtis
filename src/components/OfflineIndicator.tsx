import { WifiOff } from 'lucide-react';
import { useUiLang } from '../core/uiLang';
import { useOnlineStatus } from '../core/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const [lang] = useUiLang();
  const isJa = lang === 'ja';

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-amber-300/30 bg-amber-950/90 px-3 py-1.5 text-[12px] font-medium text-amber-100 shadow-[0_10px_28px_rgba(0,0,0,0.45)] backdrop-blur-md"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
      <span>
        {isJa ? 'オフライン — キャッシュを表示中' : 'Offline — Using cached data'}
      </span>
    </div>
  );
}
