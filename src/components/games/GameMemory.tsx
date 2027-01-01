import {
  Anchor,
  Compass,
  Crown,
  Diamond,
  Flame,
  Heart,
  Moon,
  Music,
  RotateCcw,
  Star,
  Sun,
  Umbrella,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { playGameSfx } from '../../core/gameAudio';
import { type GamesBestScores, updateBestMemoryMoves } from '../../core/gamesUtils';

interface GameMemoryProps {
  isActive: boolean;
  isJa: boolean;
  muted: boolean;
  reloadKey: number;
  bestMoves: Partial<Record<BoardSize, number>>;
  onBestChange: (next: GamesBestScores) => void;
}

type BoardSize = '4x4' | '6x4';

interface CardItem {
  uid: number;
  symbolIdx: number;
  flipped: boolean;
  matched: boolean;
}

const SYMBOLS: Array<{ icon: LucideIcon; color: string }> = [
  { icon: Star, color: 'text-amber-300' },
  { icon: Heart, color: 'text-rose-300' },
  { icon: Zap, color: 'text-yellow-300' },
  { icon: Moon, color: 'text-indigo-300' },
  { icon: Sun, color: 'text-orange-300' },
  { icon: Diamond, color: 'text-sky-300' },
  { icon: Flame, color: 'text-red-300' },
  { icon: Music, color: 'text-emerald-300' },
  { icon: Compass, color: 'text-cyan-300' },
  { icon: Crown, color: 'text-amber-200' },
  { icon: Anchor, color: 'text-slate-200' },
  { icon: Umbrella, color: 'text-violet-300' },
];

function createDeck(size: BoardSize): CardItem[] {
  const pairCount = size === '6x4' ? 12 : 8;
  const deck: CardItem[] = [];
  let uid = 0;
  for (let i = 0; i < pairCount; i++) {
    deck.push({ uid: uid++, symbolIdx: i, flipped: false, matched: false });
    deck.push({ uid: uid++, symbolIdx: i, flipped: false, matched: false });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

export function GameMemory({
  isActive,
  isJa,
  muted,
  reloadKey,
  bestMoves,
  onBestChange,
}: GameMemoryProps) {
  const [boardSize, setBoardSize] = useState<BoardSize>('4x4');
  const [cards, setCards] = useState<CardItem[]>(() => createDeck('4x4'));
  const [selected, setSelected] = useState<number[]>([]);
  const [locked, setLocked] = useState(false);
  const [moves, setMoves] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [started, setStarted] = useState(false);
  const [won, setWon] = useState(false);
  const timerRef = useRef<number | null>(null);

  const clearPendingFlip = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const reset = useCallback((size: BoardSize = boardSize) => {
    clearPendingFlip();
    setCards(createDeck(size));
    setSelected([]);
    setLocked(false);
    setMoves(0);
    setElapsed(0);
    setStarted(false);
    setWon(false);
  }, [boardSize]);

  useEffect(() => () => clearPendingFlip(), []);

  const prevReloadRef = useRef(reloadKey);
  useEffect(() => {
    if (prevReloadRef.current !== reloadKey) {
      prevReloadRef.current = reloadKey;
      reset(boardSize);
    }
  }, [boardSize, reloadKey, reset]);

  useEffect(() => {
    if (!isActive || !started || won) return;
    const id = window.setInterval(() => setElapsed((t) => Math.min(999, t + 1)), 1000);
    return () => window.clearInterval(id);
  }, [isActive, started, won]);

  const handleCardClick = (idx: number) => {
    if (locked || won) return;
    const card = cards[idx];
    if (!card || card.flipped || card.matched) return;
    if (!started) setStarted(true);

    playGameSfx('flip', muted);
    const nextCards = cards.map((c, i) => (i === idx ? { ...c, flipped: true } : c));
    const nextSelected = [...selected, idx];
    setCards(nextCards);

    if (nextSelected.length < 2) {
      setSelected(nextSelected);
      return;
    }

    const nextMoves = moves + 1;
    setMoves(nextMoves);
    const [aIdx, bIdx] = nextSelected;
    if (nextCards[aIdx].symbolIdx === nextCards[bIdx].symbolIdx) {
      const matchedCards = nextCards.map((c, i) =>
        i === aIdx || i === bIdx ? { ...c, matched: true } : c
      );
      setCards(matchedCards);
      setSelected([]);
      if (matchedCards.every((c) => c.matched)) {
        setWon(true);
        onBestChange(updateBestMemoryMoves(boardSize, nextMoves));
        playGameSfx('win', muted);
      } else {
        playGameSfx('match', muted);
      }
      return;
    }

    setLocked(true);
    setSelected(nextSelected);
    timerRef.current = window.setTimeout(() => {
      setCards((cur) =>
        cur.map((c, i) => (i === aIdx || i === bIdx ? { ...c, flipped: false } : c))
      );
      setSelected([]);
      setLocked(false);
      timerRef.current = null;
    }, 680);
  };

  const handleSizeChange = (nextSize: BoardSize) => {
    setBoardSize(nextSize);
    reset(nextSize);
  };

  const best = bestMoves[boardSize];
  const gridColsClass = boardSize === '6x4' ? 'grid-cols-6 max-w-[540px]' : 'grid-cols-4 max-w-[390px]';

  return (
    <div className="mx-auto flex w-full max-w-[580px] flex-col items-center gap-4">
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-white/[0.06] p-1">
          {(['4x4', '6x4'] as BoardSize[]).map((size) => (
            <button
              key={size}
              type="button"
              aria-pressed={boardSize === size}
              onClick={() => handleSizeChange(size)}
              className={`h-8 cursor-pointer rounded-md px-3 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/70 ${
                boardSize === size
                  ? 'bg-white/[0.18] text-white'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              {size}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 font-mono text-sm tabular-nums text-white/90">
          <span>{isJa ? `${moves} 手` : `${moves} moves`}</span>
          <span>{elapsed}s</span>
          {best !== undefined && (
            <span className="text-xs text-white/50">
              {isJa ? `ベスト ${best}手` : `Best ${best}`}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => reset(boardSize)}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/14 bg-white/[0.08] px-3 text-xs font-medium text-white hover:bg-white/[0.16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="whitespace-nowrap">{isJa ? 'やり直し' : 'Restart'}</span>
        </button>
      </div>

      <div className={`grid w-full gap-2.5 ${gridColsClass}`}>
        {cards.map((card, idx) => {
          const sym = SYMBOLS[card.symbolIdx];
          const Icon = sym.icon;
          const faceUp = card.flipped || card.matched;
          return (
            <button
              key={card.uid}
              type="button"
              onClick={() => handleCardClick(idx)}
              aria-label={faceUp ? `Card ${card.symbolIdx + 1}` : isJa ? '裏向きのカード' : 'Hidden card'}
              className={`flex aspect-square cursor-pointer items-center justify-center rounded-xl border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${
                card.matched
                  ? 'border-emerald-400/35 bg-emerald-500/12 opacity-80'
                  : faceUp
                    ? 'scale-[1.02] border-white/30 bg-white/[0.14]'
                    : 'border-white/12 bg-white/[0.06] hover:border-white/25 hover:bg-white/[0.11]'
              }`}
            >
              {faceUp ? (
                <Icon className={`h-7 w-7 ${sym.color}`} aria-hidden="true" />
              ) : (
                <span className="h-2.5 w-2.5 rounded-full bg-white/18" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>

      {won && (
        <div className="flex items-center gap-3 text-sm font-medium text-white">
          <span>
            {isJa
              ? `全ペア達成！（${moves}手・${elapsed}秒）`
              : `All pairs matched in ${moves} moves (${elapsed}s)!`}
          </span>
          <button
            type="button"
            onClick={() => reset(boardSize)}
            className="h-9 cursor-pointer rounded-lg bg-white px-4 text-xs font-semibold text-neutral-950 hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            {isJa ? 'もう一度プレイ' : 'Play Again'}
          </button>
        </div>
      )}

      <p className="text-center text-xs text-white/55">
        {isJa
          ? 'カードを2枚ずつめくって、同じマークのペアを揃えます。'
          : 'Flip two cards at a time to find every matching pair.'}
      </p>
    </div>
  );
}
