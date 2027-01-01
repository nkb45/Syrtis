import { ArrowLeft, Gamepad2, Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadGamesMuted, saveGamesMuted } from '../core/gameAudio';
import {
  buildGamesUrl,
  GAMES_CATALOG,
  type GameCategory,
  type GameId,
  type GamesBestScores,
  loadGamesBestScores,
  type ParsedGamesUrl,
} from '../core/gamesUtils';
import { useUiLang } from '../core/uiLang';
import { EmbeddedGameFrame } from './games/EmbeddedGameFrame';
import { Game2048 } from './games/Game2048';
import { GameBreakout } from './games/GameBreakout';
import { GameLicensesModal } from './games/GameLicensesModal';
import { GameMemory } from './games/GameMemory';
import { GameMinesweeper } from './games/GameMinesweeper';
import { GameSnake } from './games/GameSnake';
import { GameTetris } from './games/GameTetris';

interface GamesViewportProps {
  parsed: ParsedGamesUrl;
  isActive: boolean;
  useChromeTopInset?: boolean;
  reloadKey: number;
  onNavigate: (url: string) => void;
  onGoHome?: () => void;
}

type CategoryFilter = 'all' | GameCategory;

const CATEGORY_LABELS: Record<CategoryFilter, { en: string; ja: string }> = {
  all: { en: 'All', ja: 'すべて' },
  puzzle: { en: 'Puzzle', ja: 'パズル' },
  arcade: { en: 'Arcade', ja: 'アーケード' },
  classic: { en: 'Classic', ja: '定番' },
};

function GamePreviewArt({ id }: { id: GameId }) {
  switch (id) {
    case 'tetris':
      return (
        <svg viewBox="0 0 240 135" className="h-full w-full" aria-hidden="true">
          <rect width="240" height="135" fill="#0d1118" />
          <g stroke="rgba(255,255,255,0.05)" strokeWidth="1">
            <path d="M80 0v135M96 0v135M112 0v135M128 0v135M144 0v135M160 0v135" />
            <path d="M64 19h112M64 35h112M64 51h112M64 67h112M64 83h112M64 99h112M64 115h112" />
          </g>
          {/* Active T-piece */}
          <g fill="#a855f7">
            <rect x="113" y="20" width="14" height="14" rx="2" />
            <rect x="97" y="36" width="14" height="14" rx="2" />
            <rect x="113" y="36" width="14" height="14" rx="2" />
            <rect x="129" y="36" width="14" height="14" rx="2" />
          </g>
          {/* Ghost outline */}
          <g fill="none" stroke="rgba(168,85,247,0.45)" strokeWidth="1.5">
            <rect x="113.5" y="68.5" width="13" height="13" rx="2" />
            <rect x="97.5" y="84.5" width="13" height="13" rx="2" />
            <rect x="113.5" y="84.5" width="13" height="13" rx="2" />
            <rect x="129.5" y="84.5" width="13" height="13" rx="2" />
          </g>
          {/* Stacked pieces */}
          <g fill="#38bdf8">
            <rect x="65" y="116" width="14" height="14" rx="2" />
            <rect x="81" y="116" width="14" height="14" rx="2" />
            <rect x="97" y="116" width="14" height="14" rx="2" />
            <rect x="113" y="116" width="14" height="14" rx="2" />
          </g>
          <g fill="#facc15">
            <rect x="129" y="100" width="14" height="14" rx="2" />
            <rect x="145" y="100" width="14" height="14" rx="2" />
            <rect x="129" y="116" width="14" height="14" rx="2" />
            <rect x="145" y="116" width="14" height="14" rx="2" />
          </g>
          <g fill="#fb923c">
            <rect x="161" y="84" width="14" height="14" rx="2" />
            <rect x="161" y="100" width="14" height="14" rx="2" />
            <rect x="161" y="116" width="14" height="14" rx="2" />
          </g>
          <g fill="#22c55e">
            <rect x="81" y="100" width="14" height="14" rx="2" />
            <rect x="97" y="100" width="14" height="14" rx="2" />
          </g>
        </svg>
      );
    case 'adarkroom':
      return (
        <svg viewBox="0 0 240 135" className="h-full w-full" aria-hidden="true">
          <rect width="240" height="135" fill="#0d0d0f" />
          <circle cx="120" cy="68" r="46" fill="rgba(255,255,255,0.04)" />
          <circle cx="120" cy="68" r="28" fill="rgba(245,158,11,0.12)" />
          <path d="M120 42c-6 12-16 18-16 30a16 16 0 0 0 32 0c0-10-6-16-8-22-1 6-4 8-6 9 1-6 0-12-2-17z" fill="#e5e5e7" />
          <path d="M120 62c-3 6-7 10-7 16a7 7 0 0 0 14 0c0-6-4-10-7-16z" fill="#f59e0b" />
          <g fill="none" stroke="rgba(229,229,231,0.3)" strokeWidth="2" strokeLinecap="round">
            <line x1="94" y1="96" x2="146" y2="90" />
            <line x1="96" y1="88" x2="144" y2="97" />
          </g>
          <text x="120" y="118" textAnchor="middle" fill="rgba(255,255,255,0.45)" fontSize="9" fontFamily="monospace" letterSpacing="2">STOKE FIRE</text>
        </svg>
      );
    case 'trimps':
      return (
        <svg viewBox="0 0 240 135" className="h-full w-full" aria-hidden="true">
          <rect width="240" height="135" fill="#11161f" />
          <g transform="translate(56, 22)">
            {[0, 1, 2, 3].map((row) =>
              [0, 1, 2, 3, 4, 5].map((col) => {
                const idx = row * 6 + col;
                const fill =
                  idx < 7
                    ? '#10b981'
                    : idx < 11
                      ? '#38bdf8'
                      : idx === 11
                        ? '#f59e0b'
                        : idx === 23
                          ? '#ef4444'
                          : 'rgba(255,255,255,0.08)';
                return (
                  <rect
                    key={`${row}-${col}`}
                    x={col * 22}
                    y={row * 22}
                    width="18"
                    height="18"
                    rx="3"
                    fill={fill}
                    opacity={idx < 12 || idx === 23 ? 0.9 : 1}
                  />
                );
              })
            )}
          </g>
          <rect x="56" y="114" width="128" height="6" rx="3" fill="rgba(255,255,255,0.08)" />
          <rect x="56" y="114" width="76" height="6" rx="3" fill="#10b981" />
        </svg>
      );
    case 'hexgl':
      return (
        <svg viewBox="0 0 240 135" className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id="hexgl-bg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#090c1a" />
              <stop offset="100%" stopColor="#171e38" />
            </linearGradient>
          </defs>
          <rect width="240" height="135" fill="url(#hexgl-bg)" />
          <g stroke="rgba(56,189,248,0.28)" strokeWidth="1.2">
            <line x1="120" y1="54" x2="0" y2="135" />
            <line x1="120" y1="54" x2="50" y2="135" />
            <line x1="120" y1="54" x2="120" y2="135" />
            <line x1="120" y1="54" x2="190" y2="135" />
            <line x1="120" y1="54" x2="240" y2="135" />
          </g>
          <g stroke="rgba(168,85,247,0.35)" strokeWidth="1">
            <line x1="0" y1="115" x2="240" y2="115" />
            <line x1="0" y1="92" x2="240" y2="92" />
            <line x1="0" y1="74" x2="240" y2="74" />
          </g>
          <polygon points="120,66 146,104 120,96 94,104" fill="#38bdf8" opacity="0.92" />
          <polygon points="120,66 130,99 120,96 110,99" fill="#e0f2fe" />
          <circle cx="120" cy="100" r="6" fill="#22d3ee" opacity="0.8" />
          <line x1="20" y1="54" x2="220" y2="54" stroke="rgba(232,121,249,0.55)" strokeWidth="1.5" />
        </svg>
      );
    case 'particle-clicker':
      return (
        <svg viewBox="0 0 240 135" className="h-full w-full" aria-hidden="true">
          <rect width="240" height="135" fill="#0e141b" />
          <g transform="translate(120, 68)" fill="none">
            <circle r="48" stroke="rgba(148,163,184,0.22)" strokeWidth="1.5" />
            <circle r="34" stroke="rgba(56,189,248,0.38)" strokeWidth="1.5" />
            <circle r="20" stroke="rgba(16,185,129,0.45)" strokeWidth="1.5" />
            <ellipse rx="46" ry="16" stroke="#38bdf8" strokeWidth="1.5" transform="rotate(-24)" opacity="0.7" />
            <ellipse rx="46" ry="16" stroke="#f59e0b" strokeWidth="1.5" transform="rotate(34)" opacity="0.7" />
            <circle r="5" fill="#facc15" />
            <circle cx="-36" cy="-14" r="3" fill="#38bdf8" />
            <circle cx="32" cy="19" r="3" fill="#f59e0b" />
            <circle cx="8" cy="-34" r="2.5" fill="#10b981" />
          </g>
        </svg>
      );
    case 'browserquest':
      return (
        <svg viewBox="0 0 240 135" className="h-full w-full" aria-hidden="true">
          <rect width="240" height="135" fill="#1b3a2b" />
          {/* Grass tiles */}
          <g fill="#234a36">
            <rect x="0" y="0" width="40" height="40" />
            <rect x="80" y="0" width="40" height="40" />
            <rect x="160" y="0" width="40" height="40" />
            <rect x="40" y="40" width="40" height="40" />
            <rect x="120" y="40" width="40" height="40" />
            <rect x="200" y="40" width="40" height="40" />
            <rect x="0" y="80" width="40" height="40" />
            <rect x="80" y="80" width="40" height="40" />
            <rect x="160" y="80" width="40" height="40" />
          </g>
          {/* Stone path */}
          <rect x="0" y="54" width="240" height="28" fill="#8b7a5e" opacity="0.55" />
          {/* Pixel knight */}
          <g transform="translate(88, 36)">
            <rect x="8" y="4" width="20" height="16" fill="#cbd5e1" />
            <rect x="12" y="10" width="4" height="4" fill="#0f172a" />
            <rect x="20" y="10" width="4" height="4" fill="#0f172a" />
            <rect x="6" y="20" width="24" height="20" fill="#3b82f6" />
            <rect x="10" y="40" width="6" height="12" fill="#475569" />
            <rect x="20" y="40" width="6" height="12" fill="#475569" />
            {/* Sword */}
            <rect x="30" y="8" width="6" height="24" fill="#e2e8f0" />
            <rect x="26" y="26" width="14" height="4" fill="#f59e0b" />
          </g>
          {/* Pixel slime/enemy */}
          <g transform="translate(148, 56)">
            <rect x="4" y="8" width="24" height="16" rx="4" fill="#ef4444" />
            <rect x="9" y="13" width="4" height="4" fill="#fff" />
            <rect x="19" y="13" width="4" height="4" fill="#fff" />
          </g>
          {/* Chest */}
          <rect x="34" y="44" width="22" height="16" rx="2" fill="#92400e" />
          <rect x="34" y="50" width="22" height="3" fill="#facc15" />
        </svg>
      );
    case '2048':
      return (
        <svg viewBox="0 0 240 135" className="h-full w-full" aria-hidden="true">
          <rect width="240" height="135" fill="#131720" />
          <g transform="translate(66, 15)">
            <rect x="0" y="0" width="108" height="105" rx="10" fill="#1f2532" />
            <rect x="8" y="8" width="27" height="27" rx="5" fill="#eee4da" />
            <text x="21.5" y="26.5" textAnchor="middle" fill="#3a332d" fontSize="13" fontWeight="700" fontFamily="monospace">2</text>
            <rect x="40.5" y="8" width="27" height="27" rx="5" fill="#f2b179" />
            <text x="54" y="26.5" textAnchor="middle" fill="#fff" fontSize="13" fontWeight="700" fontFamily="monospace">8</text>
            <rect x="73" y="8" width="27" height="27" rx="5" fill="rgba(255,255,255,0.06)" />
            <rect x="8" y="40.5" width="27" height="27" rx="5" fill="#f67c5f" />
            <text x="21.5" y="59" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700" fontFamily="monospace">32</text>
            <rect x="40.5" y="40.5" width="27" height="27" rx="5" fill="#edcf72" />
            <text x="54" y="58.5" textAnchor="middle" fill="#2f2918" fontSize="10" fontWeight="700" fontFamily="monospace">128</text>
            <rect x="73" y="40.5" width="27" height="27" rx="5" fill="#f59563" />
            <text x="86.5" y="59" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700" fontFamily="monospace">16</text>
            <rect x="8" y="73" width="27" height="25" rx="5" fill="rgba(255,255,255,0.06)" />
            <rect x="40.5" y="73" width="59.5" height="25" rx="5" fill="#10b981" />
            <text x="70.25" y="90" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700" fontFamily="monospace">2048</text>
          </g>
        </svg>
      );
    case 'snake':
      return (
        <svg viewBox="0 0 240 135" className="h-full w-full" aria-hidden="true">
          <rect width="240" height="135" fill="#0f151d" />
          <g stroke="rgba(255,255,255,0.05)" strokeWidth="1">
            <path d="M40 0v135M80 0v135M120 0v135M160 0v135M200 0v135M0 27h240M0 54h240M0 81h240M0 108h240" />
          </g>
          <rect x="64" y="75" width="18" height="18" rx="4" fill="#10b981" opacity="0.55" />
          <rect x="84" y="75" width="18" height="18" rx="4" fill="#10b981" opacity="0.72" />
          <rect x="104" y="75" width="18" height="18" rx="4" fill="#10b981" opacity="0.88" />
          <rect x="104" y="55" width="18" height="18" rx="4" fill="#10b981" />
          <rect x="124" y="55" width="18" height="18" rx="4" fill="#34d399" />
          <circle cx="137" cy="61" r="2" fill="#052e16" />
          <circle cx="137" cy="67" r="2" fill="#052e16" />
          <circle cx="182" cy="64" r="9" fill="#f97316" />
        </svg>
      );
    case 'minesweeper':
      return (
        <svg viewBox="0 0 240 135" className="h-full w-full" aria-hidden="true">
          <rect width="240" height="135" fill="#131720" />
          <g transform="translate(62, 18)" fontFamily="monospace" fontSize="12" fontWeight="700" textAnchor="middle">
            {[0, 1, 2, 3, 4].map((c) =>
              [0, 1, 2, 3].map((r) => {
                const x = c * 23;
                const y = r * 23;
                const isRevealed = (r === 1 && c <= 2) || (r === 2 && c >= 1 && c <= 3) || (r === 0 && c === 0);
                const isFlag = r === 1 && c === 3;
                return (
                  <g key={`${r}-${c}`}>
                    <rect
                      x={x}
                      y={y}
                      width="20"
                      height="20"
                      rx="4"
                      fill={isRevealed ? '#0c1017' : 'rgba(255,255,255,0.12)'}
                    />
                    {r === 1 && c === 1 && <text x={x + 10} y={y + 14.5} fill="#7dd3fc">1</text>}
                    {r === 1 && c === 2 && <text x={x + 10} y={y + 14.5} fill="#6ee7b7">2</text>}
                    {r === 2 && c === 2 && <text x={x + 10} y={y + 14.5} fill="#fda4af">3</text>}
                    {r === 2 && c === 1 && <text x={x + 10} y={y + 14.5} fill="#7dd3fc">1</text>}
                    {isFlag && (
                      <g transform={`translate(${x + 5}, ${y + 4})`}>
                        <path d="M2 1v11" stroke="#fcd34d" strokeWidth="1.8" strokeLinecap="round" />
                        <path d="M2 2l8 2.5L2 7z" fill="#fcd34d" />
                      </g>
                    )}
                  </g>
                );
              })
            )}
          </g>
        </svg>
      );
    case 'breakout':
      return (
        <svg viewBox="0 0 240 135" className="h-full w-full" aria-hidden="true">
          <rect width="240" height="135" fill="#0f151d" />
          <g>
            {[0, 1, 2, 3, 4].map((c) => (
              <rect key={`r0-${c}`} x={26 + c * 39} y={20} width="34" height="10" rx="3" fill="#f43f5e" />
            ))}
            {[0, 1, 2, 4].map((c) => (
              <rect key={`r1-${c}`} x={26 + c * 39} y={35} width="34" height="10" rx="3" fill="#fb923c" />
            ))}
            {[0, 2, 3, 4].map((c) => (
              <rect key={`r2-${c}`} x={26 + c * 39} y={50} width="34" height="10" rx="3" fill="#facc15" />
            ))}
            {[0, 1, 3, 4].map((c) => (
              <rect key={`r3-${c}`} x={26 + c * 39} y={65} width="34" height="10" rx="3" fill="#34d399" />
            ))}
          </g>
          <circle cx="148" cy="88" r="5" fill="#f8fafc" />
          <rect x="92" y="112" width="56" height="8" rx="4" fill="#f8fafc" />
        </svg>
      );
    case 'memory':
      return (
        <svg viewBox="0 0 240 135" className="h-full w-full" aria-hidden="true">
          <rect width="240" height="135" fill="#131720" />
          <g transform="translate(56, 20)">
            {[0, 1, 2, 3].map((c) =>
              [0, 1].map((r) => {
                const x = c * 34;
                const y = r * 48;
                const matchA = (r === 0 && c === 1) || (r === 1 && c === 2);
                const faceB = r === 0 && c === 3;
                return (
                  <g key={`${r}-${c}`}>
                    <rect
                      x={x}
                      y={y}
                      width="28"
                      height="40"
                      rx="6"
                      fill={matchA ? 'rgba(16,185,129,0.22)' : faceB ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.08)'}
                      stroke={matchA ? 'rgba(52,211,153,0.55)' : 'rgba(255,255,255,0.14)'}
                      strokeWidth="1"
                    />
                    {matchA && (
                      <polygon
                        points={`${x + 14},${y + 12} ${x + 21},${y + 20} ${x + 14},${y + 28} ${x + 7},${y + 20}`}
                        fill="#34d399"
                      />
                    )}
                    {faceB && <circle cx={x + 14} cy={y + 20} r="6.5" fill="#fcd34d" />}
                    {!matchA && !faceB && <circle cx={x + 14} cy={y + 20} r="3" fill="rgba(255,255,255,0.2)" />}
                  </g>
                );
              })
            )}
          </g>
        </svg>
      );
  }
}

export function GamesViewport({
  parsed,
  isActive,
  useChromeTopInset = true,
  reloadKey,
  onNavigate,
}: GamesViewportProps) {
  const [lang] = useUiLang();
  const isJa = lang === 'ja';
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [muted, setMuted] = useState<boolean>(() => loadGamesMuted());
  const [bestScores, setBestScores] = useState<GamesBestScores>(() => loadGamesBestScores());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [licensesOpen, setLicensesOpen] = useState(false);
  const gameStageRef = useRef<HTMLDivElement | null>(null);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      saveGamesMuted(next);
      return next;
    });
  }, []);

  const exitFullscreen = useCallback(() => {
    setIsFullscreen(false);
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    const el = gameStageRef.current;
    if (next) {
      if (el && typeof el.requestFullscreen === 'function') {
        el.requestFullscreen().catch(() => {});
      }
    } else if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }, [isFullscreen]);

  const activeGameMeta = parsed.gameId
    ? GAMES_CATALOG.find((g) => g.id === parsed.gameId) ?? null
    : null;

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen((prev) => (prev ? false : prev));
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isFullscreen && !document.fullscreenElement) {
        exitFullscreen();
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen, exitFullscreen]);

  useEffect(() => {
    if (!isActive || !activeGameMeta) {
      exitFullscreen();
    }
  }, [isActive, activeGameMeta, exitFullscreen]);

  const filteredGames =
    filter === 'all' ? GAMES_CATALOG : GAMES_CATALOG.filter((g) => g.category === filter);

  const formatBestLabel = (id: GameId): string | null => {
    switch (id) {
      case 'tetris': {
        try {
          const val = Number.parseInt(window.localStorage.getItem('tetris-high-score') || '0', 10);
          return val > 0 ? (isJa ? `ベスト ${val}` : `Best ${val}`) : null;
        } catch {
          return null;
        }
      }
      case 'adarkroom':
      case 'trimps':
      case 'hexgl':
      case 'particle-clicker':
      case 'browserquest':
        return null;
      case '2048':
        return bestScores['2048'] ? (isJa ? `ベスト ${bestScores['2048']}` : `Best ${bestScores['2048']}`) : null;
      case 'snake':
        return bestScores.snake ? (isJa ? `ベスト ${bestScores.snake}` : `Best ${bestScores.snake}`) : null;
      case 'breakout':
        return bestScores.breakout ? (isJa ? `ベスト ${bestScores.breakout}` : `Best ${bestScores.breakout}`) : null;
      case 'minesweeper': {
        const easy = bestScores.minesweeper?.easy;
        return easy !== undefined ? (isJa ? `初級 ${easy}秒` : `Easy ${easy}s`) : null;
      }
      case 'memory': {
        const m4 = bestScores.memory?.['4x4'];
        return m4 !== undefined ? (isJa ? `4×4 ${m4}手` : `4×4 ${m4} moves`) : null;
      }
    }
  };

  return (
    <div
      className={`h-full w-full text-white ${
        isFullscreen
          ? 'overflow-hidden bg-[#0a0a0c]'
          : 'overflow-y-auto bg-neutral-950/58 backdrop-blur-xl backdrop-saturate-150'
      } ${isActive ? 'block' : 'hidden'}`}
    >
      <div
        className={
          isFullscreen
            ? 'h-full w-full'
            : `mx-auto flex min-h-full w-full max-w-[1040px] flex-col px-5 pb-12 sm:px-8 ${
                useChromeTopInset ? 'pt-[calc(var(--chrome-top-height,72px)+24px)]' : 'pt-7'
              }`
        }
      >
        <header
          className={`mb-7 items-center justify-between gap-4 border-b border-white/12 pb-4 ${
            isFullscreen ? 'hidden' : 'flex'
          }`}
        >
          <div className="flex min-w-0 items-center gap-3">
            {activeGameMeta ? (
              <button
                type="button"
                onClick={() => onNavigate(buildGamesUrl())}
                className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/14 bg-white/[0.06] px-3 text-xs font-medium text-white/85 whitespace-nowrap transition-colors hover:bg-white/[0.14] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/75"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isJa ? 'ゲーム一覧' : 'All Games'}</span>
              </button>
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.10] text-white/90">
                <Gamepad2 className="h-4 w-4" aria-hidden="true" />
              </span>
            )}
            <h1 className="truncate text-lg font-semibold tracking-tight text-white">
              {activeGameMeta ? (isJa ? activeGameMeta.titleJa : activeGameMeta.titleEn) : 'Games.syr'}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {activeGameMeta && (
              <button
                type="button"
                onClick={toggleFullscreen}
                aria-pressed={isFullscreen}
                aria-label={
                  isFullscreen
                    ? isJa
                      ? '全画面を終了'
                      : 'Exit fullscreen'
                    : isJa
                      ? '全画面表示'
                      : 'Fullscreen'
                }
                title={
                  isFullscreen
                    ? isJa
                      ? '全画面を終了'
                      : 'Exit fullscreen'
                    : isJa
                      ? '全画面表示'
                      : 'Fullscreen'
                }
                className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/14 bg-white/[0.06] px-3 text-xs font-medium text-white/80 whitespace-nowrap transition-colors hover:bg-white/[0.14] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/75"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">
                  {isFullscreen ? (isJa ? '縮小' : 'Exit') : isJa ? '全画面' : 'Fullscreen'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleMute}
              aria-pressed={muted}
              aria-label={muted ? (isJa ? '効果音をオンにする' : 'Unmute sound') : isJa ? '効果音をオフにする' : 'Mute sound'}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/14 bg-white/[0.06] px-3 text-xs font-medium text-white/80 whitespace-nowrap transition-colors hover:bg-white/[0.14] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/75"
            >
              {muted ? (
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{muted ? (isJa ? 'ミュート' : 'Muted') : isJa ? '効果音' : 'Sound'}</span>
            </button>
          </div>
        </header>

        {activeGameMeta ? (
          <div
            ref={gameStageRef}
            className={
              isFullscreen
                ? 'fixed inset-0 z-[100] flex h-[100dvh] w-[100vw] flex-col items-center justify-center overflow-auto bg-[#0a0a0c]'
                : 'flex flex-1 flex-col items-center justify-center py-2'
            }
          >
            {isFullscreen && (
              <div className="fixed top-3 right-3 z-[110] flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-pressed={muted}
                  aria-label={muted ? (isJa ? '効果音をオンにする' : 'Unmute sound') : isJa ? '効果音をオフにする' : 'Mute sound'}
                  title={muted ? (isJa ? 'ミュート解除' : 'Unmute') : isJa ? 'ミュート' : 'Mute'}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/20 bg-neutral-950/75 text-white/90 shadow-lg backdrop-blur-md transition-colors hover:bg-neutral-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                >
                  {muted ? (
                    <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={exitFullscreen}
                  aria-label={isJa ? '全画面を終了' : 'Exit fullscreen'}
                  title={isJa ? '全画面を終了' : 'Exit fullscreen'}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/20 bg-neutral-950/75 px-2.5 text-xs font-medium text-white/90 shadow-lg backdrop-blur-md transition-colors hover:bg-neutral-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                >
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isJa ? '全画面終了' : 'Exit'}</span>
                </button>
              </div>
            )}
            {activeGameMeta.id === 'tetris' && (
              <GameTetris
                isActive={isActive}
                isJa={isJa}
                muted={muted}
                reloadKey={reloadKey}
                isFullscreen={isFullscreen}
              />
            )}
            {activeGameMeta.id === 'adarkroom' && (
              <EmbeddedGameFrame
                src={
                  isJa
                    ? '/games/adarkroom/index.html?lang=ja&ignorebrowser=true'
                    : '/games/adarkroom/index.html?ignorebrowser=true'
                }
                title="A Dark Room"
                isActive={isActive}
                reloadKey={reloadKey}
                isFullscreen={isFullscreen}
                hint={
                  isJa
                    ? '進行データはブラウザの localStorage に自動保存されます。'
                    : 'Progress auto-saves locally in this browser.'
                }
                sourceLabel="Michael Townsend · doublespeakgames/adarkroom"
                sourceHref="https://github.com/doublespeakgames/adarkroom"
                licenseLabel="MPL-2.0"
                licenseHref="/games/adarkroom/LICENSE.md"
                bgClass="bg-white"
              />
            )}
            {activeGameMeta.id === 'trimps' && (
              <EmbeddedGameFrame
                src="/games/trimps/index.html"
                title="Trimps"
                isActive={isActive}
                reloadKey={reloadKey}
                isFullscreen={isFullscreen}
                hint={
                  isJa
                    ? 'セーブデータはブラウザ内に自動保存されます。'
                    : 'Saves are stored automatically in this browser.'
                }
                sourceLabel="© 2025 Zach Hood · Trimps/Trimps.github.io"
                sourceHref="https://github.com/Trimps/Trimps.github.io"
                licenseLabel="GPL-3.0-or-later"
                licenseHref="/games/trimps/license.txt"
                bgClass="bg-[#1b1b1b]"
              />
            )}
            {activeGameMeta.id === 'hexgl' && (
              <EmbeddedGameFrame
                src="/games/hexgl/index.html"
                title="HexGL"
                isActive={isActive}
                reloadKey={reloadKey}
                isFullscreen={isFullscreen}
                allow="autoplay; fullscreen"
                hint={
                  isJa
                    ? '← →（A/D）で操縦。画面をクリックしてから操作してください。WebGL が必要です。'
                    : 'Steer with Arrow keys or A/D. Click the game canvas to focus. Requires WebGL.'
                }
                sourceLabel="© 2015 Thibaut Despoulain · BKcore/HexGL"
                sourceHref="https://github.com/BKcore/HexGL"
                licenseLabel="MIT"
                licenseHref="/games/hexgl/LICENSE"
                bgClass="bg-black"
              />
            )}
            {activeGameMeta.id === 'particle-clicker' && (
              <EmbeddedGameFrame
                src="/games/particle-clicker/index.html"
                title="Particle Clicker"
                isActive={isActive}
                reloadKey={reloadKey}
                isFullscreen={isFullscreen}
                hint={
                  isJa
                    ? '中央の検出器をクリックしてデータを集め、研究とアップグレードを進めます。'
                    : 'Click the detector to gather events, fund research, and unlock upgrades.'
                }
                sourceLabel="© 2014-2016 I. Babuschkin et al. · particle-clicker"
                sourceHref="https://github.com/particle-clicker/particle-clicker"
                licenseLabel="MIT"
                licenseHref="/games/particle-clicker/LICENSE"
                bgClass="bg-white"
              />
            )}
            {activeGameMeta.id === 'browserquest' && (
              <EmbeddedGameFrame
                src="/games/browserquest/index.html"
                title="BrowserQuest"
                isActive={isActive}
                reloadKey={reloadKey}
                isFullscreen={isFullscreen}
                hint={
                  isJa
                    ? '地面や敵をクリックして移動・攻撃。Enter キーでチャットできます。'
                    : 'Click tiles or monsters to move and attack. Press Enter to chat.'
                }
                sourceLabel="Mozilla & Little Workshop · mozilla/BrowserQuest"
                sourceHref="https://github.com/mozilla/BrowserQuest"
                licenseLabel="MPL-2.0 / CC-BY-SA 3.0"
                licenseHref="/games/browserquest/LICENSE"
                bgClass="bg-black"
              />
            )}
            {activeGameMeta.id === '2048' && (
              <Game2048
                isActive={isActive}
                isJa={isJa}
                muted={muted}
                reloadKey={reloadKey}
                bestScore={bestScores['2048'] ?? 0}
                onBestChange={setBestScores}
              />
            )}
            {activeGameMeta.id === 'snake' && (
              <GameSnake
                isActive={isActive}
                isJa={isJa}
                muted={muted}
                reloadKey={reloadKey}
                bestScore={bestScores.snake ?? 0}
                onBestChange={setBestScores}
              />
            )}
            {activeGameMeta.id === 'minesweeper' && (
              <GameMinesweeper
                isActive={isActive}
                isJa={isJa}
                muted={muted}
                reloadKey={reloadKey}
                bestTimes={bestScores.minesweeper ?? {}}
                onBestChange={setBestScores}
              />
            )}
            {activeGameMeta.id === 'breakout' && (
              <GameBreakout
                isActive={isActive}
                isJa={isJa}
                muted={muted}
                reloadKey={reloadKey}
                bestScore={bestScores.breakout ?? 0}
                onBestChange={setBestScores}
              />
            )}
            {activeGameMeta.id === 'memory' && (
              <GameMemory
                isActive={isActive}
                isJa={isJa}
                muted={muted}
                reloadKey={reloadKey}
                bestMoves={bestScores.memory ?? {}}
                onBestChange={setBestScores}
              />
            )}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-xl">
                <p className="text-sm leading-relaxed text-white/70">
                  {isJa
                    ? 'すぐ遊べるブラウザ内のミニゲーム集です。スコアはこのブラウザに自動保存されます。'
                    : 'A built-in collection of instant mini-games. Best scores are saved locally in this browser.'}
                </p>
              </div>
              <div
                role="group"
                aria-label={isJa ? 'カテゴリ絞り込み' : 'Filter by category'}
                className="flex shrink-0 items-center gap-1 self-start rounded-lg bg-white/[0.06] p-1 sm:self-auto"
              >
                {(['all', 'puzzle', 'arcade', 'classic'] as CategoryFilter[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={filter === cat}
                    onClick={() => setFilter(cat)}
                    className={`h-8 cursor-pointer rounded-md px-3 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/70 ${
                      filter === cat
                        ? 'bg-white/[0.18] text-white'
                        : 'text-white/60 hover:text-white'
                    }`}
                  >
                    {isJa ? CATEGORY_LABELS[cat].ja : CATEGORY_LABELS[cat].en}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredGames.map((game) => {
                const best = formatBestLabel(game.id);
                const categoryLabel = isJa
                  ? CATEGORY_LABELS[game.category].ja
                  : CATEGORY_LABELS[game.category].en;
                return (
                  <button
                    key={game.id}
                    type="button"
                    onClick={() => onNavigate(buildGamesUrl(game.id))}
                    className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-white/12 bg-neutral-950/65 text-left transition-all duration-150 hover:border-white/28 hover:bg-neutral-900/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                  >
                    <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-white/10">
                      <div className="h-full w-full transition-transform duration-200 group-hover:scale-[1.03]">
                        <GamePreviewArt id={game.id} />
                      </div>
                    </div>
                    <div className="flex flex-1 flex-col gap-1.5 p-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <h2 className="text-[15px] font-semibold text-white">
                          {isJa ? game.titleJa : game.titleEn}
                        </h2>
                        <span className="shrink-0 text-[11px] text-white/50">{categoryLabel}</span>
                      </div>
                      <p className="text-xs leading-relaxed text-white/68">
                        {isJa ? game.descJa : game.descEn}
                      </p>
                      <div className="mt-auto flex items-center gap-1.5 pt-2 text-[11px] font-mono tabular-nums text-white/48">
                        <span className="truncate">{isJa ? game.controlsJa : game.controlsEn}</span>
                        {best && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="shrink-0 text-emerald-300/90">{best}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-xs text-white/45">
              <span>
                {isJa
                  ? '同梱ゲームは各制作者のライセンスに基づいて収録しています。'
                  : 'Bundled games remain under their respective upstream licenses.'}
              </span>
              <button
                type="button"
                onClick={() => setLicensesOpen(true)}
                className="cursor-pointer text-white/60 underline decoration-white/25 underline-offset-2 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/75"
              >
                {isJa ? 'ライセンス・出典' : 'Licenses & Notices'}
              </button>
            </footer>
          </div>
        )}
      </div>

      <GameLicensesModal open={licensesOpen} isJa={isJa} onClose={() => setLicensesOpen(false)} />
    </div>
  );
}
