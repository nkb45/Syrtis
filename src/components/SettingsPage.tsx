import { ArrowUpRight, RotateCcw, ShieldAlert } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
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
      'Configure your Panic Key shortcut and emergency action. Changes are saved automatically in this browser.',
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
      'パニックキーのショートカットと発動時の動作を設定できます。変更はこのブラウザに自動保存されます。',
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

export function SettingsPage() {
  const [lang, setLang] = useUiLang();
  const isJa = lang === 'ja';
  const t = COPY[lang];

  const [panicConfig, setPanicConfig] = useState<PanicKeyConfig>(() => loadPanicConfig());
  const [isRecording, setIsRecording] = useState(false);
  const [urlDraft, setUrlDraft] = useState<string>(() => loadPanicConfig().redirectUrl);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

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

      <main className="relative z-10 w-full max-w-[410px] overflow-hidden rounded-2xl border border-white/[0.16] bg-neutral-950/76 shadow-[0_28px_84px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur-2xl backdrop-saturate-150">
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

        <div className="px-5 py-4.5">
          <p className="mb-4 text-[11.5px] leading-relaxed text-white/70">{t.description}</p>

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
