import fs from 'node:fs';
import path from 'node:path';

export interface ProxyErrorPresentation {
  status: number;
  code: string;
  titleJa: string;
  titleEn: string;
  descriptionJa: string;
  descriptionEn: string;
  safeMessage: string;
  canRetry: boolean;
}

const SYRTIS_LOGO_PATH = path.resolve(
  process.cwd(),
  'public/assets/syrtis-logo.png'
);
let cachedLogoDataUri: string | null = null;

function getLogoDataUri(): string | null {
  if (cachedLogoDataUri !== null) {
    return cachedLogoDataUri || null;
  }
  try {
    const raw = fs.readFileSync(SYRTIS_LOGO_PATH);
    cachedLogoDataUri = `data:image/png;base64,${raw.toString('base64')}`;
    return cachedLogoDataUri;
  } catch {
    cachedLogoDataUri = '';
    return null;
  }
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export function getPublicErrorMessage(code: string): string {
  switch (code) {
    case 'SESSION_INVALID':
      return 'Your session has expired. Please reload or start a new tab.';
    case 'SSRF_BLOCKED':
      return 'Access to this address is blocked by security policy.';
    case 'INVALID_URL':
    case 'INVALID_REQUEST':
      return 'The requested URL or routing parameter is invalid.';
    case 'PAYLOAD_TOO_LARGE':
      return 'The target page or file exceeded the allowed size limit.';
    case 'UPSTREAM_TIMEOUT':
      return 'The target site took too long to respond.';
    case 'RATE_LIMITED':
      return 'Too many requests are being processed right now. Please wait and retry.';
    default:
      return 'Could not connect to the target site. Please try again later.';
  }
}

export function getProxyErrorPresentation(
  status: number,
  code: string
): ProxyErrorPresentation {
  const safeMessage = getPublicErrorMessage(code);
  switch (code) {
    case 'SESSION_INVALID':
      return {
        status,
        code,
        titleJa: 'セッションの有効期限が切れました',
        titleEn: 'Session expired',
        descriptionJa: 'セキュリティのためセッションが無効になりました。再読み込みするか、新しいタブで開き直してください。',
        descriptionEn: safeMessage,
        safeMessage,
        canRetry: true,
      };
    case 'SSRF_BLOCKED':
      return {
        status,
        code,
        titleJa: 'このアドレスへの接続はブロックされました',
        titleEn: 'Connection blocked',
        descriptionJa: 'セキュリティポリシーにより、この宛先にはアクセスできません。公開されている http:// または https:// の URL を指定してください。',
        descriptionEn: safeMessage,
        safeMessage,
        canRetry: false,
      };
    case 'INVALID_URL':
    case 'INVALID_REQUEST':
      return {
        status,
        code,
        titleJa: 'リクエストまたは URL が無効です',
        titleEn: 'Invalid request',
        descriptionJa: '指定された URL またはルーティング情報が正しくありません。アドレスを確認してから再度お試しください。',
        descriptionEn: safeMessage,
        safeMessage,
        canRetry: false,
      };
    case 'PAYLOAD_TOO_LARGE':
      return {
        status,
        code,
        titleJa: 'データサイズが上限を超えました',
        titleEn: 'Response too large',
        descriptionJa: '対象ページまたはファイルのサイズが上限を超えたため表示できません。別のモードでお試しください。',
        descriptionEn: safeMessage,
        safeMessage,
        canRetry: false,
      };
    case 'UPSTREAM_TIMEOUT':
      return {
        status,
        code,
        titleJa: '接続がタイムアウトしました',
        titleEn: 'Connection timed out',
        descriptionJa: '対象サイトからの応答がありませんでした。時間をおいて再読み込みするか、別のモードをお試しください。',
        descriptionEn: safeMessage,
        safeMessage,
        canRetry: true,
      };
    case 'RATE_LIMITED':
      return {
        status,
        code,
        titleJa: 'アクセスが集中しています',
        titleEn: 'Temporarily busy',
        descriptionJa: '現在処理が混み合っています。少し待ってから再読み込みしてください。',
        descriptionEn: safeMessage,
        safeMessage,
        canRetry: true,
      };
    default:
      return {
        status,
        code,
        titleJa: 'ページを読み込めませんでした',
        titleEn: 'Unable to load page',
        descriptionJa: '対象サイトに接続できませんでした。しばらく待ってから再読み込みするか、別のモードをお試しください。',
        descriptionEn: safeMessage,
        safeMessage,
        canRetry: true,
      };
  }
}

export function renderSyrtisErrorHtml(options: {
  status: number;
  code: string;
  eventType: 'HORIZON_PROXY_ERROR' | 'HORIZON_BROWSER_ERROR';
  tabId: string;
}): string {
  const info = getProxyErrorPresentation(options.status, options.code);
  const notifyPayload = safeJson({
    type: options.eventType,
    tabId: options.tabId,
    code: info.code,
    message: info.safeMessage,
  });

  const retryButton = info.canRetry
    ? `<button type="button" class="syrtis-btn" onclick="location.reload()">Reload</button>`
    : '';

  const logoDataUri = getLogoDataUri();
  const brandMarkup = logoDataUri
    ? `<span class="syrtis-brand"><img src="${logoDataUri}" alt="Syrtis"></span>`
    : `<span class="syrtis-brand-text">Syrtis</span>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(String(info.status))} · ${escapeHtml(info.titleEn)} — Syrtis</title>
<style>
  *,*::before,*::after{box-sizing:border-box}
  html,body{margin:0;padding:0;min-height:100%;background:#0a0a0c;color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic UI",sans-serif;-webkit-font-smoothing:antialiased}
  body{display:flex;align-items:center;justify-content:center;padding:96px 24px 24px;background:radial-gradient(circle at 50% 0%,rgba(255,255,255,.06),transparent 52%),#0a0a0c}
  .syrtis-card{width:100%;max-width:460px;padding:26px 26px 22px;border-radius:16px;border:1px solid rgba(255,255,255,.14);background:rgba(20,20,24,.82);box-shadow:0 24px 64px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.10)}
  .syrtis-top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px;padding-bottom:14px;border-bottom:1px solid rgba(255,255,255,.09)}
  .syrtis-brand{display:block;width:96px}
  .syrtis-brand img{display:block;width:100%;height:auto;pointer-events:none;user-select:none}
  .syrtis-brand-text{font-size:15px;font-weight:600;letter-spacing:-0.03em;color:#ffffff}
  .syrtis-code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:rgba(244,244,245,.58);letter-spacing:0.02em}
  h1{margin:0 0 8px;font-size:16px;font-weight:600;line-height:1.4;color:#ffffff}
  .syrtis-ja{margin:0 0 8px;font-size:13px;line-height:1.65;color:rgba(244,244,245,.78)}
  .syrtis-en{margin:0;font-size:12px;line-height:1.55;color:rgba(244,244,245,.48)}
  .syrtis-actions{margin-top:20px;display:flex;align-items:center;justify-content:flex-end;gap:10px}
  .syrtis-btn{appearance:none;cursor:pointer;border:1px solid rgba(255,255,255,.22);border-radius:9px;background:rgba(255,255,255,.10);color:#ffffff;padding:8px 14px;font-size:12px;font-weight:500;transition:background-color .15s ease,border-color .15s ease}
  .syrtis-btn:hover{background:rgba(255,255,255,.18);border-color:rgba(255,255,255,.34)}
  .syrtis-btn:focus-visible{outline:2px solid rgba(255,255,255,.7);outline-offset:2px}
</style>
</head>
<body>
  <main class="syrtis-card" role="alert">
    <div class="syrtis-top">
      ${brandMarkup}
      <span class="syrtis-code">${escapeHtml(String(info.status))} · ${escapeHtml(info.code)}</span>
    </div>
    <h1>${escapeHtml(info.titleEn)}</h1>
    <p class="syrtis-ja">${escapeHtml(info.descriptionEn)}</p>
    <p class="syrtis-en">${escapeHtml(info.descriptionJa)}</p>
    ${retryButton ? `<div class="syrtis-actions">${retryButton}</div>` : ''}
  </main>
  <script>try{window.parent.postMessage(${notifyPayload},'*');}catch(e){}</script>
</body>
</html>`;
}
