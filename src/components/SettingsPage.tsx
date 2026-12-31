import { ArrowUpRight, Check, Compass, Play, RotateCcw, Search, ShieldAlert } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type SearchProvider,
  useDefaultProxyMode,
  useIframeModeEnabled,
  useSearchProvider,
} from '../core/appPrefs';
import {
  isTopLevelWindow,
  launchAboutBlankCloak,
  loadAboutBlankConfig,
} from '../core/aboutBlankCloaker';
import {
  bindingFromKeyboardEvent,
  DEFAULT_PANIC_CONFIG,
  formatPanicBinding,
  loadPanicConfig,
  normalizePanicRedirectUrl,
  PANIC_URL_PRESETS,
  type PanicKeyConfig,
  savePanicConfig,
} from '../core/panicKey';
import { type SyrTubeTheme, useSyrTubeTheme } from '../core/syrTubeTheme';
import type { ProxyMode } from '../core/types';
import { type UiLang, useUiLang } from '../core/uiLang';
import {
  HOME_WALLPAPERS,
  loadCustomWallpapers,
  loadSavedWallpaperId,
} from '../core/wallpapers';

const SYRTIS_LOGO_SRC = '/assets/syrtis-logo.png';

const COPY = {
  en: {
    subtitle: 'Settings',
    description:
      'Customize search, browsing modes, SyrTube appearance, and your Panic Key shortcut. Changes are saved automatically in this browser.',
    searchSectionTitle: 'Search engine',
    searchSyrtisName: 'Syrtis Search',
    searchYahooName: 'Yahoo! Search',
    searchHint: 'Used when you enter a search query in the home or address bar.',
    modeSectionTitle: 'Browsing mode',
    defaultModeLabel: 'Default mode',
    iframeToggleTitle: 'Enable Iframe mode',
    iframeToggleHint:
      'Direct iframe without proxy routing. Sites that block embedding (X-Frame-Options / CSP) cannot be displayed.',
    iframeDisabledTag: 'Enable above',
    themeSectionTitle: 'SyrTube theme',
    themeSyrtisName: 'Syrtis',
    themeSyrtisDesc: 'Frosted glass over wallpaper',
    themeYouTubeName: 'YouTube',
    themeYouTubeDesc: 'Classic dark video layout',
    panicTitle: 'Panic key',
    shortcutLabel: 'Shortcut',
    pressKey: 'Press any key...',
    doubleTapTitle: 'Require quick double-tap to trigger',
    doubleTapHint: '×2 double-tap',
    actionLabel: 'Action when triggered',
    actionRedirect: 'Redirect',
    actionWipeHome: 'Wipe & Home',
    redirectLabel: 'Redirect URL',
    clearHistoryLabel: 'Also clear browsing history',
    reset: 'Reset',
    saved: 'Saved',
    normalLink: 'Open normally',
    footerNote: 'Saved locally in your browser.',
  },
  ja: {
    subtitle: '設定',
    description:
      '検索エンジン、デフォルトモード、Iframe モード、SyrTube テーマ、パニックキーを設定できます。変更はこのブラウザに自動保存されます。',
    searchSectionTitle: '検索エンジン',
    searchSyrtisName: 'Syrtis 検索',
    searchYahooName: 'Yahoo! 検索',
    searchHint: 'ホームやアドレスバーで検索ワードを入力したときに使用します。',
    modeSectionTitle: 'ブラウザモード',
    defaultModeLabel: 'デフォルトモード',
    iframeToggleTitle: 'Iframe モードを有効にする',
    iframeToggleHint:
      'プロキシを通さず通常の iframe で表示します。埋め込みを拒否するサイト（X-Frame-Options / CSP）は表示できません。',
    iframeDisabledTag: '上で有効化',
    themeSectionTitle: 'SyrTube テーマ',
    themeSyrtisName: 'Syrtis',
    themeSyrtisDesc: '壁紙が透けるすりガラス調',
    themeYouTubeName: 'YouTube',
    themeYouTubeDesc: 'YouTube風のダークUI',
    panicTitle: 'パニックキー',
    shortcutLabel: 'ショートカットキー',
    pressKey: 'キーを押してください...',
    doubleTapTitle: '同じキーを2回連続で押したときだけ発動',
    doubleTapHint: '×2（2回押し）',
    actionLabel: '発動時の動作',
    actionRedirect: '別サイトへ移動',
    actionWipeHome: '全消去してホーム',
    redirectLabel: '退避先URL',
    clearHistoryLabel: '発動時に閲覧履歴も消去',
    reset: 'リセット',
    saved: '保存済み',
    normalLink: '通常画面を開く',
    footerNote: '設定はこのブラウザ内に保存されます。',
  },
} as const;

const DEFAULT_MODE_OPTIONS: Array<{ id: ProxyMode; label: string; dotClass: string }> = [
  { id: 'browser', label: 'SyrEngine', dotClass: 'bg-sky-300/90' },
  { id: 'browser_plus', label: 'SyrScram', dotClass: 'bg-violet-300/90' },
  { id: 'headless', label: 'Headless', dotClass: 'bg-emerald-300/90' },
  { id: 'html', label: 'HTML', dotClass: 'bg-white/90' },
  { id: 'iframe', label: 'Iframe', dotClass: 'bg-red-400/90' },
];

export function SettingsPage() {
  const [lang, setLang] = useUiLang();
  const [syrTubeTheme, setSyrTubeTheme] = useSyrTubeTheme();
  const [searchProvider, setSearchProvider] = useSearchProvider();
  const [iframeModeEnabled, setIframeModeEnabled] = useIframeModeEnabled();
  const [defaultProxyMode, setDefaultProxyMode] = useDefaultProxyMode();
  const isJa = lang === 'ja';
  const t = COPY[lang];

  const [panicConfig, setPanicConfig] = useState<PanicKeyConfig>(() => loadPanicConfig());
  const [isRecording, setIsRecording] = useState(false);
  const [urlDraft, setUrlDraft] = useState<string>(() => loadPanicConfig().redirectUrl);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [cloakBlocked, setCloakBlocked] = useState(false);
  const cloakAttemptedRef = useRef(false);

  useEffect(() => {
    if (cloakAttemptedRef.current) return;
    cloakAttemptedRef.current = true;
    if (!isTopLevelWindow()) return;
    const result = launchAboutBlankCloak(loadAboutBlankConfig(), '/settings');
    if (!result.ok && result.reason === 'popup_blocked') {
      setCloakBlocked(true);
    }
  }, []);

  const handleOpenSettingsCloaked = useCallback(() => {
    const result = launchAboutBlankCloak(loadAboutBlankConfig(), '/settings');
    if (result.ok) {
      setCloakBlocked(false);
    } else if (result.reason === 'popup_blocked') {
      setCloakBlocked(true);
    }
  }, []);

  const wallpaper = useMemo(() => {
    const all = [...HOME_WALLPAPERS, ...loadCustomWallpapers()];
    const savedId = loadSavedWallpaperId();
    return all.find((item) => item.id === savedId) ?? HOME_WALLPAPERS[0];
  }, []);

  const flashSaved = useCallback(() => {
    setSavedNotice(true);
  }, []);

  useEffect(() => {
    if (!savedNotice) return;
    const id = window.setTimeout(() => setSavedNotice(false), 1600);
    return () => window.clearTimeout(id);
  }, [savedNotice]);

  const updatePanicConfig = useCallback(
    (next: PanicKeyConfig) => {
      setPanicConfig(next);
      savePanicConfig(next);
      flashSaved();
    },
    [flashSaved]
  );

  useEffect(() => {
    if (!isRecording) return;
    const handleCaptureKeyDown = (ev: KeyboardEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      const nextBinding = bindingFromKeyboardEvent(ev, Boolean(panicConfig.binding.doubleTap));
      if (!nextBinding) return;
      updatePanicConfig({ ...panicConfig, binding: nextBinding });
      setIsRecording(false);
    };
    window.addEventListener('keydown', handleCaptureKeyDown, true);
    return () => window.removeEventListener('keydown', handleCaptureKeyDown, true);
  }, [isRecording, panicConfig, updatePanicConfig]);

  const handleLangChange = useCallback(
    (next: UiLang) => {
      setLang(next);
    },
    [setLang]
  );

  const handleSyrTubeThemeChange = useCallback(
    (next: SyrTubeTheme) => {
      setSyrTubeTheme(next);
      flashSaved();
    },
    [flashSaved, setSyrTubeTheme]
  );

  const handleSearchProviderChange = useCallback(
    (next: SearchProvider) => {
      setSearchProvider(next);
      flashSaved();
    },
    [flashSaved, setSearchProvider]
  );

  const handleToggleIframeMode = useCallback(() => {
    const next = !iframeModeEnabled;
    setIframeModeEnabled(next);
    if (!next && defaultProxyMode === 'iframe') {
      setDefaultProxyMode('browser');
    }
    flashSaved();
  }, [defaultProxyMode, flashSaved, iframeModeEnabled, setDefaultProxyMode, setIframeModeEnabled]);

  const handleDefaultModeChange = useCallback(
    (next: ProxyMode) => {
      if (next === 'iframe' && !iframeModeEnabled) return;
      setDefaultProxyMode(next);
      flashSaved();
    },
    [flashSaved, iframeModeEnabled, setDefaultProxyMode]
  );

  const commitRedirectUrl = useCallback(() => {
    const check = normalizePanicRedirectUrl(urlDraft);
    if (check.ok) {
      setUrlDraft(check.url);
      setUrlError(null);
      if (check.url !== panicConfig.redirectUrl) {
        updatePanicConfig({ ...panicConfig, redirectUrl: check.url });
      }
    } else {
      setUrlError(check.reason);
    }
  }, [panicConfig, updatePanicConfig, urlDraft]);

  const handleReset = useCallback(() => {
    const resetConfig: PanicKeyConfig = {
      ...DEFAULT_PANIC_CONFIG,
      binding: { ...DEFAULT_PANIC_CONFIG.binding },
    };
    setIsRecording(false);
    setUrlDraft(resetConfig.redirectUrl);
    setUrlError(null);
    updatePanicConfig(resetConfig);
  }, [updatePanicConfig]);

  return (
    <div
      className="relative flex min-h-full w-full items-center justify-center overflow-y-auto bg-[#0a0a0c] px-4 py-10 text-white"
      style={{ backgroundImage: wallpaper.fallbackGradient }}
    >
      <img
        src={wallpaper.thumbSrc}
        alt=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full scale-105 object-cover opacity-70 blur-2xl select-none"
        style={{ objectPosition: wallpaper.objectPosition }}
      />
      <img
        src={wallpaper.src}
        alt=""
        aria-hidden="true"
        decoding="async"
        className="pointer-events-none fixed inset-0 h-full w-full scale-[1.03] object-cover opacity-80 blur-[2px] select-none"
        style={{ objectPosition: wallpaper.objectPosition }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_center,rgba(8,10,14,0.45)_0%,rgba(6,8,12,0.82)_100%)]"
      />

      <main className="relative z-10 w-full max-w-[460px] overflow-hidden rounded-2xl border border-white/[0.16] bg-neutral-950/76 shadow-[0_28px_84px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur-2xl backdrop-saturate-150">
        <div className="flex items-start justify-between gap-3 border-b border-white/12 px-5 pt-5 pb-4">
          <div className="min-w-0">
            <div className="w-[138px]" aria-label="Syrtis">
              <img
                src={SYRTIS_LOGO_SRC}
                alt="Syrtis"
                className="pointer-events-none block h-auto w-full select-none"
              />
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className="text-[11.5px] font-medium text-white/85">{t.subtitle}</span>
              <span className="truncate font-mono text-[10px] text-white/45">/settings</span>
            </div>
          </div>

          <div
            role="group"
            aria-label="Language"
            className="flex shrink-0 items-center rounded-lg border border-white/[0.12] bg-white/[0.06] p-0.5 text-[10.5px]"
          >
            <button
              type="button"
              aria-pressed={lang === 'en'}
              onClick={() => handleLangChange('en')}
              className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors ${
                lang === 'en' ? 'bg-white/[0.18] text-white' : 'text-white/60 hover:text-white'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              aria-pressed={lang === 'ja'}
              onClick={() => handleLangChange('ja')}
              className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors ${
                lang === 'ja' ? 'bg-white/[0.18] text-white' : 'text-white/60 hover:text-white'
              }`}
            >
              日本語
            </button>
          </div>
        </div>

        {cloakBlocked && (
          <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-white/[0.05] px-5 py-2.5 text-[10.5px] text-white/80">
            <span className="leading-snug">
              {isJa
                ? 'ポップアップがブロックされたため通常表示しています。'
                : 'Popup blocked — showing settings normally.'}
            </span>
            <button
              type="button"
              onClick={handleOpenSettingsCloaked}
              className="shrink-0 cursor-pointer rounded-md border border-white/[0.16] bg-white/[0.12] px-2.5 py-1 text-[10px] font-medium text-white hover:bg-white/[0.2]"
            >
              {isJa ? 'about:blank で開く' : 'Open in about:blank'}
            </button>
          </div>
        )}

        <div className="space-y-3.5 px-5 py-4.5">
          <p className="text-[11.5px] leading-relaxed text-white/70">{t.description}</p>

          <section className="space-y-2.5 rounded-xl border border-white/10 bg-black/24 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-white/80">
                <Search className="h-3.5 w-3.5 text-white/75" aria-hidden="true" />
                <span>{t.searchSectionTitle}</span>
              </div>
              <span className="text-[10.5px] text-white/50">
                {searchProvider === 'yahoo' ? t.searchYahooName : t.searchSyrtisName}
              </span>
            </div>
            <div
              role="group"
              aria-label={t.searchSectionTitle}
              className="grid grid-cols-2 gap-1 rounded-lg bg-white/[0.06] p-1 ring-1 ring-white/[0.10]"
            >
              {(
                [
                  { id: 'syrtis' as const, label: t.searchSyrtisName },
                  { id: 'yahoo' as const, label: t.searchYahooName },
                ]
              ).map((option) => {
                const active = searchProvider === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSearchProviderChange(option.id)}
                    className={`cursor-pointer rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/70 ${
                      active
                        ? 'bg-white/[0.18] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                        : 'text-white/60 hover:text-white'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] leading-relaxed text-white/50">{t.searchHint}</p>
          </section>

          <section className="space-y-3 rounded-xl border border-white/10 bg-black/24 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-white/80">
                <Compass className="h-3.5 w-3.5 text-white/75" aria-hidden="true" />
                <span>{t.modeSectionTitle}</span>
              </div>
              <span className="text-[10.5px] text-white/50">
                {DEFAULT_MODE_OPTIONS.find((opt) => opt.id === defaultProxyMode)?.label ?? 'SyrEngine'}
              </span>
            </div>

            <button
              type="button"
              aria-pressed={iframeModeEnabled}
              onClick={handleToggleIframeMode}
              className="flex w-full cursor-pointer items-center justify-between rounded-lg bg-white/[0.05] px-2.5 py-2 text-[11px] text-white/85 ring-1 ring-white/[0.08] transition-colors hover:bg-white/[0.10] hover:text-white"
            >
              <span>{t.iframeToggleTitle}</span>
              <span
                className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-medium ring-1 ${
                  iframeModeEnabled
                    ? 'bg-white/[0.20] text-white ring-white/30'
                    : 'bg-white/[0.04] text-white/50 ring-white/[0.10]'
                }`}
              >
                {iframeModeEnabled ? 'ON' : 'OFF'}
              </span>
            </button>
            <p className="-mt-1.5 text-[10px] leading-relaxed text-white/50">{t.iframeToggleHint}</p>

            <div>
              <span className="mb-1.5 block text-[10.5px] font-medium text-white/70">
                {t.defaultModeLabel}
              </span>
              <div
                role="radiogroup"
                aria-label={t.defaultModeLabel}
                className="grid grid-cols-2 gap-1.5"
              >
                {DEFAULT_MODE_OPTIONS.map((option) => {
                  const locked = option.id === 'iframe' && !iframeModeEnabled;
                  const active = defaultProxyMode === option.id && !locked;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={locked}
                      onClick={() => handleDefaultModeChange(option.id)}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/70 ${
                        locked
                          ? 'cursor-not-allowed border-white/[0.06] bg-white/[0.02] text-white/35'
                          : active
                            ? 'cursor-pointer border-white/40 bg-white/[0.14] font-medium text-white'
                            : 'cursor-pointer border-white/[0.10] bg-white/[0.03] text-white/70 hover:border-white/25 hover:bg-white/[0.07] hover:text-white'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            locked ? 'bg-white/20' : option.dotClass
                          }`}
                        />
                        <span className="truncate">{option.label}</span>
                      </span>
                      {locked ? (
                        <span className="shrink-0 text-[9.5px] text-white/35">
                          {t.iframeDisabledTag}
                        </span>
                      ) : active ? (
                        <Check className="h-3 w-3 shrink-0 text-white/90" aria-hidden="true" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="space-y-3 rounded-xl border border-white/10 bg-black/24 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-white/80">
                <Play className="h-3.5 w-3.5 text-white/75" aria-hidden="true" />
                <span>{t.themeSectionTitle}</span>
              </div>
              <span className="text-[10.5px] text-white/50">
                {syrTubeTheme === 'youtube' ? t.themeYouTubeName : t.themeSyrtisName}
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label={t.themeSectionTitle}
              className="grid grid-cols-2 gap-2.5"
            >
              {(
                [
                  {
                    id: 'syrtis' as const,
                    name: t.themeSyrtisName,
                    desc: t.themeSyrtisDesc,
                  },
                  {
                    id: 'youtube' as const,
                    name: t.themeYouTubeName,
                    desc: t.themeYouTubeDesc,
                  },
                ]
              ).map((option) => {
                const active = syrTubeTheme === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleSyrTubeThemeChange(option.id)}
                    className={`group flex cursor-pointer flex-col overflow-hidden rounded-xl border text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/75 ${
                      active
                        ? 'border-white/40 bg-white/[0.12]'
                        : 'border-white/[0.10] bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.07]'
                    }`}
                  >
                    {option.id === 'syrtis' ? (
                      <div
                        aria-hidden="true"
                        className="relative flex h-20 w-full flex-col overflow-hidden border-b border-white/[0.08] bg-[linear-gradient(135deg,#18202c_0%,#0f1117_55%,#1f1924_100%)] p-2"
                      >
                        <div className="mb-1.5 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-1.5 py-0.5 backdrop-blur-sm">
                          <span className="h-1.5 w-6 rounded-full bg-white/75" />
                          <span className="h-1.5 flex-1 rounded-full bg-white/18" />
                          <span className="h-1.5 w-1.5 rounded-full bg-white/45" />
                        </div>
                        <div className="grid flex-1 grid-cols-3 gap-1">
                          <div className="rounded border border-white/14 bg-black/35 p-1">
                            <div className="h-5 rounded-[3px] bg-white/15" />
                            <div className="mt-1 h-1 w-4/5 rounded-full bg-white/45" />
                          </div>
                          <div className="rounded border border-white/14 bg-black/35 p-1">
                            <div className="h-5 rounded-[3px] bg-white/15" />
                            <div className="mt-1 h-1 w-3/4 rounded-full bg-white/45" />
                          </div>
                          <div className="rounded border border-white/14 bg-black/35 p-1">
                            <div className="h-5 rounded-[3px] bg-white/15" />
                            <div className="mt-1 h-1 w-2/3 rounded-full bg-white/45" />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div
                        aria-hidden="true"
                        className="relative flex h-20 w-full flex-col overflow-hidden border-b border-white/[0.08] bg-[#0f0f0f] p-2"
                      >
                        <div className="mb-1.5 flex items-center gap-1.5">
                          <span className="flex h-2.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] bg-[#ff0000]">
                            <span className="ml-px block h-0 w-0 border-y-[2.5px] border-l-[4px] border-y-transparent border-l-white" />
                          </span>
                          <span className="h-1.5 w-5 rounded-full bg-[#f1f1f1]" />
                          <span className="mx-auto flex h-2.5 flex-1 items-center justify-end rounded-full border border-[#303030] bg-[#121212] pr-0.5">
                            <span className="h-1.5 w-2.5 rounded-r-full bg-[#222222]" />
                          </span>
                        </div>
                        <div className="flex flex-1 gap-1.5">
                          <div className="flex w-4 shrink-0 flex-col gap-1 pt-0.5">
                            <span className="h-1.5 rounded-sm bg-[#272727]" />
                            <span className="h-1.5 rounded-sm bg-[#1f1f1f]" />
                            <span className="h-1.5 rounded-sm bg-[#1f1f1f]" />
                          </div>
                          <div className="grid flex-1 grid-cols-2 gap-1.5">
                            <div className="space-y-1">
                              <div className="h-6 rounded-[4px] bg-[#272727]" />
                              <div className="flex items-center gap-1">
                                <span className="h-2 w-2 shrink-0 rounded-full bg-[#3f3f3f]" />
                                <span className="h-1 flex-1 rounded-full bg-[#d4d4d4]" />
                              </div>
                            </div>
                            <div className="space-y-1">
                              <div className="h-6 rounded-[4px] bg-[#272727]" />
                              <div className="flex items-center gap-1">
                                <span className="h-2 w-2 shrink-0 rounded-full bg-[#3f3f3f]" />
                                <span className="h-1 flex-1 rounded-full bg-[#d4d4d4]" />
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="flex items-start justify-between gap-2 px-2.5 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-[11.5px] font-semibold text-white">
                          {option.name}
                        </p>
                        <p className="truncate text-[10px] text-white/55">{option.desc}</p>
                      </div>
                      <span
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          active
                            ? 'border-white bg-white text-neutral-950'
                            : 'border-white/25 bg-transparent text-transparent'
                        }`}
                      >
                        <Check className="h-2.5 w-2.5" aria-hidden="true" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-3.5 rounded-xl border border-white/10 bg-black/24 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-wider text-white/75 uppercase">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.panicTitle}</span>
              </div>
              <button
                type="button"
                aria-pressed={panicConfig.enabled}
                onClick={() => {
                  setIsRecording(false);
                  updatePanicConfig({ ...panicConfig, enabled: !panicConfig.enabled });
                }}
                className={`cursor-pointer rounded-md px-2.5 py-0.5 font-mono text-[10.5px] font-medium ring-1 transition-colors ${
                  panicConfig.enabled
                    ? 'bg-white/[0.20] text-white ring-white/30'
                    : 'bg-white/[0.04] text-white/50 ring-white/[0.10] hover:text-white/80'
                }`}
              >
                {panicConfig.enabled ? 'ON' : 'OFF'}
              </button>
            </div>

            {panicConfig.enabled && (
              <div className="space-y-3">
                <div>
                  <span className="mb-1.5 block text-[10.5px] font-medium text-white/70">
                    {t.shortcutLabel}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsRecording((prev) => !prev)}
                      className={`flex-1 cursor-pointer truncate rounded-lg px-3 py-2 text-left font-mono text-[11.5px] ring-1 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/70 ${
                        isRecording
                          ? 'bg-white/[0.20] text-white ring-white/65'
                          : 'bg-white/[0.06] text-white/90 ring-white/[0.12] hover:bg-white/[0.12]'
                      }`}
                    >
                      {isRecording ? t.pressKey : formatPanicBinding(panicConfig.binding)}
                    </button>
                    <button
                      type="button"
                      aria-pressed={Boolean(panicConfig.binding.doubleTap)}
                      onClick={() =>
                        updatePanicConfig({
                          ...panicConfig,
                          binding: {
                            ...panicConfig.binding,
                            doubleTap: !panicConfig.binding.doubleTap,
                          },
                        })
                      }
                      title={t.doubleTapTitle}
                      className={`shrink-0 cursor-pointer rounded-lg px-2.5 py-2 font-mono text-[11px] ring-1 transition-colors ${
                        panicConfig.binding.doubleTap
                          ? 'bg-white/[0.18] text-white ring-white/30'
                          : 'bg-white/[0.05] text-white/55 ring-white/[0.10] hover:text-white'
                      }`}
                    >
                      ×2
                    </button>
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-[10.5px] font-medium text-white/70">
                    {t.actionLabel}
                  </span>
                  <div
                    role="group"
                    aria-label={t.actionLabel}
                    className="grid grid-cols-2 gap-1 rounded-lg bg-white/[0.06] p-1 ring-1 ring-white/[0.10]"
                  >
                    <button
                      type="button"
                      aria-pressed={panicConfig.action === 'redirect'}
                      onClick={() => updatePanicConfig({ ...panicConfig, action: 'redirect' })}
                      className={`cursor-pointer rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors ${
                        panicConfig.action === 'redirect'
                          ? 'bg-white/[0.18] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                          : 'text-white/60 hover:text-white'
                      }`}
                    >
                      {t.actionRedirect}
                    </button>
                    <button
                      type="button"
                      aria-pressed={panicConfig.action === 'wipe_home'}
                      onClick={() => updatePanicConfig({ ...panicConfig, action: 'wipe_home' })}
                      className={`cursor-pointer rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors ${
                        panicConfig.action === 'wipe_home'
                          ? 'bg-white/[0.18] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                          : 'text-white/60 hover:text-white'
                      }`}
                    >
                      {t.actionWipeHome}
                    </button>
                  </div>
                </div>

                {panicConfig.action === 'redirect' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="settings-panic-url"
                      className="block text-[10.5px] font-medium text-white/70"
                    >
                      {t.redirectLabel}
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {PANIC_URL_PRESETS.map((preset) => {
                        const active = panicConfig.redirectUrl === preset.url;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              setUrlDraft(preset.url);
                              setUrlError(null);
                              updatePanicConfig({ ...panicConfig, redirectUrl: preset.url });
                            }}
                            className={`cursor-pointer rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                              active
                                ? 'border-white/35 bg-white/16 text-white'
                                : 'border-white/10 bg-white/[0.03] text-white/60 hover:border-white/25 hover:text-white'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      id="settings-panic-url"
                      type="url"
                      value={urlDraft}
                      aria-label={isJa ? '退避先URL' : 'Panic redirect URL'}
                      placeholder="https://classroom.google.com/"
                      onChange={(ev) => {
                        setUrlDraft(ev.target.value);
                        setUrlError(null);
                      }}
                      onBlur={commitRedirectUrl}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Enter') {
                          ev.preventDefault();
                          (ev.currentTarget as HTMLInputElement).blur();
                        }
                      }}
                      className="h-8 w-full rounded-lg border border-white/12 bg-white/[0.06] px-2.5 font-mono text-[10.5px] text-white placeholder-white/30 outline-none focus:border-white/35 focus:bg-black/40"
                    />
                    {urlError && (
                      <p role="alert" className="text-[10px] text-red-300">
                        {urlError}
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  aria-pressed={panicConfig.clearHistory}
                  onClick={() =>
                    updatePanicConfig({
                      ...panicConfig,
                      clearHistory: !panicConfig.clearHistory,
                    })
                  }
                  className="flex w-full cursor-pointer items-center justify-between rounded-lg bg-white/[0.05] px-2.5 py-2 text-[11px] text-white/80 ring-1 ring-white/[0.08] transition-colors hover:bg-white/[0.10] hover:text-white"
                >
                  <span>{t.clearHistoryLabel}</span>
                  <span className="font-mono text-[10.5px] text-white/65">
                    {panicConfig.clearHistory ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 border-t border-white/8 pt-2.5">
              <span
                role="status"
                className={`text-[10.5px] text-emerald-300 transition-opacity ${
                  savedNotice ? 'opacity-100' : 'opacity-0'
                }`}
              >
                {t.saved}
              </span>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[10.5px] text-white/55 hover:text-white"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>{t.reset}</span>
              </button>
            </div>
          </section>

          <div className="mt-4 flex items-center justify-end border-t border-white/10 pt-3.5">
            <a
              href="/"
              className="inline-flex items-center gap-1 text-[11px] text-white/60 hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/70"
            >
              <span>{t.normalLink}</span>
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-black/18 px-5 py-2.5 text-[10px] text-white/45">
          <span className="truncate">{t.footerNote}</span>
          <span className="shrink-0 font-mono text-white/38">{window.location.host}</span>
        </div>
      </main>
    </div>
  );
}
