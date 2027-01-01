import { RotateCcw, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { playGameSfx } from '../../core/gameAudio';
import { type GamesBestScores, updateBestHighScore } from '../../core/gamesUtils';

interface Game2048Props {
  isActive: boolean;
  isJa: boolean;
  muted: boolean;
  reloadKey: number;
  bestScore: number;
  onBestChange: (next: GamesBestScores) => void;
}

type Direction = 'up' | 'down' | 'left' | 'right';
type Grid = number[][];

const SIZE = 4;

function createEmptyGrid(): Grid {
  return Array.from({ length: SIZE }, () => Array<number>(SIZE).fill(0));
}

function cloneGrid(grid: Grid): Grid {
  return grid.map((row) => row.slice());
}

function spawnRandomTile(grid: Grid): Grid {
  const empty: Array<[number, number]> = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (grid[r][c] === 0) empty.push([r, c]);
    }
  }
  if (empty.length === 0) return grid;
  const [r, c] = empty[Math.floor(Math.random() * empty.length)];
  const next = cloneGrid(grid);
  next[r][c] = Math.random() < 0.9 ? 2 : 4;
  return next;
}

function createInitialGrid(): Grid {
  return spawnRandomTile(spawnRandomTile(createEmptyGrid()));
}

function slideLineLeft(line: number[]): { row: number[]; gained: number; merged: boolean } {
  const nonZero = line.filter((n) => n !== 0);
  const out: number[] = [];
  let gained = 0;
  let merged = false;
  for (let i = 0; i < nonZero.length; i++) {
    if (i + 1 < nonZero.length && nonZero[i] === nonZero[i + 1]) {
      const value = nonZero[i] * 2;
      out.push(value);
      gained += value;
      merged = true;
      i += 1;
    } else {
      out.push(nonZero[i]);
    }
  }
  while (out.length < SIZE) out.push(0);
  return { row: out, gained, merged };
}

function moveGrid(
  grid: Grid,
  dir: Direction
): { grid: Grid; gained: number; moved: boolean; merged: boolean } {
  const next = createEmptyGrid();
  let gained = 0;
  let moved = false;
  let merged = false;

  for (let i = 0; i < SIZE; i++) {
    let line: number[];
    if (dir === 'left') {
      line = grid[i].slice();
    } else if (dir === 'right') {
      line = grid[i].slice().reverse();
    } else if (dir === 'up') {
      line = [grid[0][i], grid[1][i], grid[2][i], grid[3][i]];
    } else {
      line = [grid[3][i], grid[2][i], grid[1][i], grid[0][i]];
    }

    const res = slideLineLeft(line);
    gained += res.gained;
    if (res.merged) merged = true;

    const placed = dir === 'right' || dir === 'down' ? res.row.slice().reverse() : res.row;
    for (let j = 0; j < SIZE; j++) {
      if (dir === 'left' || dir === 'right') {
        next[i][j] = placed[j];
        if (next[i][j] !== grid[i][j]) moved = true;
      } else {
        next[j][i] = placed[j];
        if (next[j][i] !== grid[j][i]) moved = true;
      }
    }
  }

  return { grid: next, gained, moved, merged };
}

function hasMovesAvailable(grid: Grid): boolean {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (grid[r][c] === 0) return true;
      if (c + 1 < SIZE && grid[r][c] === grid[r][c + 1]) return true;
      if (r + 1 < SIZE && grid[r][c] === grid[r + 1][c]) return true;
    }
  }
  return false;
}

function hasTileValue(grid: Grid, target: number): boolean {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (grid[r][c] >= target) return true;
    }
  }
  return false;
}

function getTileClasses(value: number): string {
  switch (value) {
    case 0:
      return 'bg-white/[0.05] text-transparent';
    case 2:
      return 'bg-[#eee4da] text-[#3a332d]';
    case 4:
      return 'bg-[#ede0c8] text-[#3a332d]';
    case 8:
      return 'bg-[#f2b179] text-white';
    case 16:
      return 'bg-[#f59563] text-white';
    case 32:
      return 'bg-[#f67c5f] text-white';
    case 64:
      return 'bg-[#f65e3b] text-white';
    case 128:
      return 'bg-[#edcf72] text-[#2f2918]';
    case 256:
      return 'bg-[#edcc61] text-[#2f2918]';
    case 512:
      return 'bg-[#edc850] text-[#2f2918]';
    case 1024:
      return 'bg-[#edc53f] text-[#231f10]';
    case 2048:
      return 'bg-[#10b981] text-white';
    default:
      return 'bg-[#0ea5e9] text-white';
  }
}

export function Game2048({
  isActive,
  isJa,
  muted,
  reloadKey,
  bestScore,
  onBestChange,
}: Game2048Props) {
  const [grid, setGrid] = useState<Grid>(() => createInitialGrid());
  const [score, setScore] = useState(0);
  const [prevSnapshot, setPrevSnapshot] = useState<{ grid: Grid; score: number } | null>(null);
  const [gameOver, setGameOver] = useState(false);
  const [won, setWon] = useState(false);
  const [keepPlaying, setKeepPlaying] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const reset = useCallback(() => {
    setGrid(createInitialGrid());
    setScore(0);
    setPrevSnapshot(null);
    setGameOver(false);
    setWon(false);
    setKeepPlaying(false);
  }, []);

  const prevReloadRef = useRef(reloadKey);
  useEffect(() => {
    if (prevReloadRef.current !== reloadKey) {
      prevReloadRef.current = reloadKey;
      reset();
    }
  }, [reloadKey, reset]);

  const applyMove = useCallback(
    (dir: Direction) => {
      if (gameOver || (won && !keepPlaying)) return;
      const result = moveGrid(grid, dir);
      if (!result.moved) return;

      setPrevSnapshot({ grid: cloneGrid(grid), score });
      const withSpawn = spawnRandomTile(result.grid);
      const nextScore = score + result.gained;
      setGrid(withSpawn);
      setScore(nextScore);

      if (nextScore > bestScore) {
        onBestChange(updateBestHighScore('2048', nextScore));
      }

      if (!keepPlaying && hasTileValue(withSpawn, 2048)) {
        setWon(true);
        playGameSfx('win', muted);
      } else if (!hasMovesAvailable(withSpawn)) {
        setGameOver(true);
        playGameSfx('lose', muted);
      } else {
        playGameSfx(result.merged ? 'merge' : 'move', muted);
      }
    },
    [bestScore, gameOver, grid, keepPlaying, muted, onBestChange, score, won]
  );

  const handleUndo = useCallback(() => {
    if (!prevSnapshot) return;
    setGrid(prevSnapshot.grid);
    setScore(prevSnapshot.score);
    setPrevSnapshot(null);
    setGameOver(false);
  }, [prevSnapshot]);

  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      let dir: Direction | null = null;
      switch (ev.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
          dir = 'up';
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          dir = 'down';
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
          dir = 'left';
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          dir = 'right';
          break;
      }
      if (!dir) return;
      ev.preventDefault();
      applyMove(dir);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [applyMove, isActive]);

  return (
    <div className="mx-auto flex w-full max-w-[440px] flex-col items-center gap-4">
      <div className="flex w-full items-center justify-between gap-3">
        <div className="flex items-center gap-5">
          <div>
            <div className="text-[11px] text-white/55">{isJa ? 'スコア' : 'Score'}</div>
            <div className="font-mono text-xl font-semibold tabular-nums text-white">{score}</div>
          </div>
          <div>
            <div className="text-[11px] text-white/55">{isJa ? 'ベスト' : 'Best'}</div>
            <div className="font-mono text-xl font-semibold tabular-nums text-white/85">
              {Math.max(bestScore, score)}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!prevSnapshot}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/14 bg-white/[0.06] px-3 text-xs font-medium text-white/85 transition-colors hover:bg-white/[0.12] hover:text-white disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="whitespace-nowrap">{isJa ? '戻す' : 'Undo'}</span>
          </button>
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/14 bg-white/[0.08] px-3 text-xs font-medium text-white transition-colors hover:bg-white/[0.16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="whitespace-nowrap">{isJa ? 'やり直し' : 'Restart'}</span>
          </button>
        </div>
      </div>

      <div
        className="relative aspect-square w-full touch-none select-none rounded-2xl border border-white/14 bg-neutral-900/90 p-3 shadow-[0_24px_60px_rgba(0,0,0,0.45)]"
        onTouchStart={(e) => {
          const t = e.touches[0];
          if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const start = touchStartRef.current;
          touchStartRef.current = null;
          const t = e.changedTouches[0];
          if (!start || !t) return;
          const dx = t.clientX - start.x;
          const dy = t.clientY - start.y;
          const minDist = 28;
          if (Math.abs(dx) < minDist && Math.abs(dy) < minDist) return;
          if (Math.abs(dx) > Math.abs(dy)) {
            applyMove(dx > 0 ? 'right' : 'left');
          } else {
            applyMove(dy > 0 ? 'down' : 'up');
          }
        }}
      >
        <div className="grid h-full w-full grid-cols-4 grid-rows-4 gap-2.5">
          {grid.flatMap((row, r) =>
            row.map((val, c) => {
              const fontClass =
                val >= 1024 ? 'text-xl sm:text-2xl' : val >= 128 ? 'text-2xl sm:text-[26px]' : 'text-3xl';
              return (
                <div
                  key={`${r}-${c}`}
                  className={`flex items-center justify-center rounded-xl font-mono font-bold tabular-nums transition-transform duration-100 ${fontClass} ${getTileClasses(val)}`}
                >
                  {val > 0 ? val : ''}
                </div>
              );
            })
          )}
        </div>

        {(gameOver || (won && !keepPlaying)) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 rounded-2xl bg-neutral-950/82 backdrop-blur-sm">
            <div className="text-center">
              <div className="text-2xl font-semibold text-white">
                {won && !keepPlaying
                  ? isJa
                    ? '2048 達成！'
                    : 'You reached 2048!'
                  : isJa
                    ? 'ゲームオーバー'
                    : 'Game Over'}
              </div>
              <div className="mt-1 font-mono text-sm tabular-nums text-white/70">
                {isJa ? `スコア ${score}` : `Score ${score}`}
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              {won && !keepPlaying && (
                <button
                  type="button"
                  onClick={() => setKeepPlaying(true)}
                  className="h-10 cursor-pointer rounded-lg border border-white/25 bg-white/12 px-4 text-xs font-medium text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                >
                  {isJa ? '続ける' : 'Keep Playing'}
                </button>
              )}
              <button
                type="button"
                onClick={reset}
                className="h-10 cursor-pointer rounded-lg bg-white px-5 text-xs font-semibold text-neutral-950 hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                {isJa ? 'もう一度プレイ' : 'Play Again'}
              </button>
            </div>
          </div>
        )}
      </div>

      <p className="text-center text-xs text-white/55">
        {isJa
          ? '矢印キー・WASD・スワイプでタイルを動かします。同じ数字がぶつかると合体します。'
          : 'Use Arrow keys, WASD, or swipe to move tiles. Matching numbers merge together.'}
      </p>
    </div>
  );
}
