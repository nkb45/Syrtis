import { X } from 'lucide-react';
import { useEffect } from 'react';

interface LicenseEntry {
  name: string;
  author: string;
  license: string;
  repoUrl: string;
  licenseUrl: string;
  extraLink?: { label: string; url: string };
  noteJa: string;
  noteEn: string;
}

const THIRD_PARTY_GAME_LICENSES: readonly LicenseEntry[] = [
  {
    name: 'Tetris (MehmetMHY/tetris)',
    author: 'Copyright (c) 2026 Mehmet Yilmaz',
    license: 'MIT',
    repoUrl: 'https://github.com/MehmetMHY/tetris',
    licenseUrl: '/games/tetris/LICENSE',
    noteJa: 'SW 登録・マニフェスト削除、ミュート/一時停止連携、消去音をシンプルな Web Audio 音に変更。',
    noteEn: 'Removed SW registration/manifest, added mute/pause bridge, replaced line-clear MP3 with a Web Audio chime.',
  },
  {
    name: 'A Dark Room (doublespeakgames/adarkroom)',
    author: 'Michael Townsend & contributors',
    license: 'MPL-2.0',
    repoUrl: 'https://github.com/doublespeakgames/adarkroom',
    licenseUrl: '/games/adarkroom/LICENSE.md',
    extraLink: { label: 'MPL-2.0', url: 'https://www.mozilla.org/en-US/MPL/2.0/' },
    noteJa: 'jQuery のローカル参照化、Google Analytics 削除、欠落警告ページへのリダイレクト無効化。',
    noteEn: 'Bundled jQuery locally, removed Google Analytics, disabled redirects to missing warning pages.',
  },
  {
    name: 'Trimps (Trimps/Trimps.github.io)',
    author: 'Copyright (C) 2025 Zach Hood',
    license: 'GPL-3.0-or-later',
    repoUrl: 'https://github.com/Trimps/Trimps.github.io',
    licenseUrl: '/games/trimps/license.txt',
    noteJa: '無改変で同梱（index.html は GPL-3.0-or-later 表記、同梱 license.txt は上流の GPL-2.0 原文を保持）。',
    noteEn: 'Unmodified upstream copy (index.html states GPL-3.0-or-later; upstream license.txt preserves GPL-2.0 text).',
  },
  {
    name: 'HexGL (BKcore/HexGL)',
    author: 'Copyright (c) 2015 Thibaut Despoulain',
    license: 'MIT',
    repoUrl: 'https://github.com/BKcore/HexGL',
    licenseUrl: '/games/hexgl/LICENSE',
    noteJa: 'favicon のローカル参照化、旧 Google Analytics スニペット削除。',
    noteEn: 'Switched favicon to local asset and removed legacy Google Analytics snippet.',
  },
  {
    name: 'Particle Clicker (particle-clicker)',
    author: 'Copyright (c) 2014-2016 Igor Babuschkin, Kevin Dungs, Tadej Novak, Gabor Biro',
    license: 'MIT',
    repoUrl: 'https://github.com/particle-clicker/particle-clicker',
    licenseUrl: '/games/particle-clicker/LICENSE',
    noteJa: 'Google Analytics 読み込みを無効化、CDN URL を https:// 固定に変更。',
    noteEn: 'Stubbed out Google Analytics loader and switched protocol-relative CDN links to https://.',
  },
  {
    name: 'BrowserQuest (mozilla/BrowserQuest)',
    author: 'Mozilla & Little Workshop (http://www.littleworkshop.fr)',
    license: 'MPL-2.0 / CC-BY-SA 3.0',
    repoUrl: 'https://github.com/mozilla/BrowserQuest',
    licenseUrl: '/games/browserquest/LICENSE',
    extraLink: { label: 'CC-BY-SA 3.0', url: 'https://creativecommons.org/licenses/by-sa/3.0/' },
    noteJa: 'コードは MPL-2.0（同一オリジン WebSocket 接続・内蔵 ws サーバー対応等に変更）、画像・音声・マップ等のアセットは CC-BY-SA 3.0（無改変）。同梱 Underscore.js 1.1.7 は MIT。',
    noteEn: 'Code under MPL-2.0 (adapted for same-origin WebSocket & built-in ws server); artwork/audio/maps unmodified under CC-BY-SA 3.0. Bundled Underscore.js 1.1.7 is MIT.',
  },
];

interface GameLicensesModalProps {
  open: boolean;
  isJa: boolean;
  onClose: () => void;
}

export function GameLicensesModal({ open, isJa, onClose }: GameLicensesModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="games-licenses-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-neutral-950/95 text-white shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-white/12 px-5 py-4">
          <h2 id="games-licenses-title" className="text-sm font-semibold tracking-tight text-white">
            {isJa ? 'オープンソースライセンス・出典' : 'Open Source Licenses & Attribution'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isJa ? '閉じる' : 'Close'}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-white/65 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/75"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4">
          <p className="mb-4 text-xs leading-relaxed text-white/65">
            {isJa
              ? 'Syrtis 本体は AGPL-3.0-only です。以下の同梱ゲームはそれぞれの元ライセンスに従います。詳細な変更履歴はリポジトリ内の THIRD_PARTY_NOTICES.md に記載しています。'
              : 'Syrtis itself is licensed under AGPL-3.0-only. Each bundled game below remains under its own license. Full modification notes are in THIRD_PARTY_NOTICES.md.'}
          </p>

          <ul className="divide-y divide-white/10">
            {THIRD_PARTY_GAME_LICENSES.map((entry) => (
              <li key={entry.name} className="space-y-1.5 py-3.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-medium text-white">{entry.name}</span>
                  <span className="text-[11px] font-mono text-emerald-300/90">{entry.license}</span>
                </div>
                <p className="text-xs text-white/60">{entry.author}</p>
                <p className="text-xs leading-relaxed text-white/72">
                  {isJa ? entry.noteJa : entry.noteEn}
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px]">
                  <a
                    href={entry.repoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-white/65 underline decoration-white/25 underline-offset-2 hover:text-white"
                  >
                    {isJa ? '元リポジトリ' : 'Source'}
                  </a>
                  <a
                    href={entry.licenseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-white/65 underline decoration-white/25 underline-offset-2 hover:text-white"
                  >
                    {isJa ? 'ライセンス原文' : 'License text'}
                  </a>
                  {entry.extraLink && (
                    <a
                      href={entry.extraLink.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-white/65 underline decoration-white/25 underline-offset-2 hover:text-white"
                    >
                      {entry.extraLink.label}
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
