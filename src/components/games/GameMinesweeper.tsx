import { Bomb, Flag, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { playGameSfx } from '../../core/gameAudio';
import { type GamesBestScores, updateBestMineTime } from '../../core/gamesUtils';

interface GameMinesweeperProps {
  isActive: boolean;
  isJa: boolean;
  muted: boolean;
  reloadKey: number;
  bestTimes: Partial<Record<Difficulty, number>>;
  onBestChange: (next: GamesBestScores) => void;
}

type Difficulty = 'easy' | 'medium' | 'hard';
type Phase = 'READY' | 'PLAYING' | 'WON' | 'LOST';

interface Cell {
  mine: boolean;
  revealed: boolean;
  flagged: boolean;
  adjacent: number;
}

const PRESETS: Record<Difficulty, { cols: number; rows: number; mines: number; labelEn: string; labelJa: string }> = {
  easy: { cols: 9, rows: 9, mines: 10, labelEn: 'Easy', labelJa: '初級' },
  medium: { cols: 12, rows: 12, mines: 22, labelEn: 'Medium', labelJa: '中級' },
  hard: { cols: 16, rows: 12, mines: 36, labelEn: 'Hard', labelJa: '上級' },
};

const NUMBER_COLORS: Record<number, string> = {
  1: 'text-sky-300',
  2: 'text-emerald-300',
  3: 'text-rose-300',
  4: 'text-indigo-300',
  5: 'text-amber-300',
  6: 'text-cyan-300',
  7: 'text-white',
  8: 'text-white/60',
};

function createEmptyBoard(rows: number, cols: number): Cell[][] {
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({ mine: false, revealed: false, flagged: false, adjacent: 0 }))
  );
}

function populateMines(
  rows: number,
  cols: number,
  mineCount: number,
  safeR: number,
  safeC: number
): Cell[][] {
  const board = createEmptyBoard(rows, cols);
  let placed = 0;
  while (placed < mineCount) {
    const r = Math.floor(Math.random() * rows);
    const c = Math.floor(Math.random() * cols);
    if (board[r][c].mine) continue;
    if (Math.abs(r - safeR) <= 1 && Math.abs(c - safeC) <= 1) continue;
    board[r][c].mine = true;
    placed += 1;
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (board[r][c].mine) continue;
      let count = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && board[nr][nc].mine) {
            count += 1;
          }
        }
      }
      board[r][c].adjacent = count;
    }
  }
  return board;
}

function floodReveal(board: Cell[][], startR: number, startC: number): Cell[][] {
  const rows = board.length;
  const cols = board[0].length;
  const next = board.map((row) => row.map((cell) => ({ ...cell })));
  const queue: Array<[number, number]> = [[startR, startC]];

  while (queue.length > 0) {
    const [r, c] = queue.pop()!;
    const cell = next[r][c];
    if (cell.revealed || cell.flagged) continue;
    cell.revealed = true;
    if (cell.adjacent === 0 && !cell.mine) {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !next[nr][nc].revealed) {
            queue.push([nr, nc]);
          }
        }
      }
    }
  }
  return next;
}

function checkWin(board: Cell[][]): boolean {
  for (const row of board) {
    for (const cell of row) {
      if (!cell.mine && !cell.revealed) return false;
    }
  }
  return true;
}

export function GameMinesweeper({
  isActive,
  isJa,
  muted,
  reloadKey,
  bestTimes,
  onBestChange,
}: GameMinesweeperProps) {
  const [difficulty, setDifficulty] = useState<Difficulty>('easy');
  const preset = PRESETS[difficulty];
  const [board, setBoard] = useState<Cell[][]>(() => createEmptyBoard(preset.rows, preset.cols));
  const [phase, setPhase] = useState<Phase>('READY');
  const [elapsed, setElapsed] = useState(0);
  const [flagMode, setFlagMode] = useState(false);

  const resetBoard = useCallback((diff: Difficulty = difficulty) => {
    const p = PRESETS[diff];
    setBoard(createEmptyBoard(p.rows, p.cols));
    setPhase('READY');
    setElapsed(0);
  }, [difficulty]);

  const prevReloadRef = useRef(reloadKey);
  useEffect(() => {
    if (prevReloadRef.current !== reloadKey) {
      prevReloadRef.current = reloadKey;
      resetBoard(difficulty);
    }
  }, [difficulty, reloadKey, resetBoard]);

  useEffect(() => {
    if (!isActive || phase !== 'PLAYING') return;
    const id = window.setInterval(() => setElapsed((t) => Math.min(999, t + 1)), 1000);
    return () => window.clearInterval(id);
  }, [isActive, phase]);

  const flagsUsed = board.reduce(
    (sum, row) => sum + row.reduce((rSum, c) => rSum + (c.flagged ? 1 : 0), 0),
    0
  );

  const handleToggleFlag = useCallback(
    (r: number, c: number) => {
      if (phase === 'WON' || phase === 'LOST') return;
      setBoard((prev) => {
        if (prev[r][c].revealed) return prev;
        const next = prev.map((row) => row.map((cell) => ({ ...cell })));
        next[r][c].flagged = !next[r][c].flagged;
        return next;
      });
      playGameSfx('flag', muted);
    },
    [muted, phase]
  );

  const handleReveal = useCallback(
    (r: number, c: number) => {
      if (phase === 'WON' || phase === 'LOST') return;
      if (flagMode) {
        handleToggleFlag(r, c);
        return;
      }

      const target = board[r][c];
      if (target.revealed || target.flagged) return;

      let working = board;
      if (phase === 'READY') {
        working = populateMines(preset.rows, preset.cols, preset.mines, r, c);
        setPhase('PLAYING');
      }

      if (working[r][c].mine) {
        const revealedAll = working.map((row) =>
          row.map((cell) => (cell.mine ? { ...cell, revealed: true } : cell))
        );
        setBoard(revealedAll);
        setPhase('LOST');
        playGameSfx('lose', muted);
        return;
      }

      const next = floodReveal(working, r, c);
      setBoard(next);
      if (checkWin(next)) {
        setPhase('WON');
        const finalSec = Math.max(1, elapsed);
        onBestChange(updateBestMineTime(difficulty, finalSec));
        playGameSfx('win', muted);
      } else {
        playGameSfx('move', muted);
      }
    },
    [board, difficulty, elapsed, flagMode, handleToggleFlag, muted, onBestChange, phase, preset.cols, preset.mines, preset.rows]
  );

  const handleChangeDifficulty = (nextDiff: Difficulty) => {
    setDifficulty(nextDiff);
    resetBoard(nextDiff);
  };

  const bestSec = bestTimes[difficulty];
  const cellSizeClass =
    difficulty === 'hard'
      ? 'h-7 w-7 sm:h-8 sm:w-8 text-xs'
      : difficulty === 'medium'
        ? 'h-8 w-8 sm:h-9 sm:w-9 text-sm'
        : 'h-9 w-9 sm:h-10 sm:w-10 text-sm';

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col items-center gap-4">
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-white/[0.06] p-1">
          {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={difficulty === d}
              onClick={() => handleChangeDifficulty(d)}
              className={`h-8 cursor-pointer rounded-md px-3 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/70 ${
                difficulty === d
                  ? 'bg-white/[0.18] text-white'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              {isJa ? PRESETS[d].labelJa : PRESETS[d].labelEn}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 font-mono text-sm tabular-nums text-white/90">
          <span className="inline-flex items-center gap-1.5" title={isJa ? '残り地雷数' : 'Mines left'}>
            <Flag className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            <span>{preset.mines - flagsUsed}</span>
          </span>
          <span className="inline-flex items-center gap-1.5" title={isJa ? '経過時間' : 'Elapsed time'}>
            <span>{elapsed}s</span>
          </span>
          {bestSec !== undefined && (
            <span className="text-xs text-white/50">
              {isJa ? `ベスト ${bestSec}s` : `Best ${bestSec}s`}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={flagMode}
            onClick={() => setFlagMode((prev) => !prev)}
            className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
              flagMode
                ? 'border-amber-300/50 bg-amber-500/20 text-amber-100'
                : 'border-white/14 bg-white/[0.06] text-white/80 hover:bg-white/[0.12] hover:text-white'
            }`}
          >
            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="whitespace-nowrap">{isJa ? '旗モード' : 'Flag'}</span>
          </button>
          <button
            type="button"
            onClick={() => resetBoard(difficulty)}
            aria-label={isJa ? 'やり直し' : 'Restart'}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/14 bg-white/[0.08] text-white hover:bg-white/[0.16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="max-w-full overflow-x-auto rounded-2xl border border-white/14 bg-neutral-900/90 p-3 shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
        <div
          className="grid gap-1"
          style={{ gridTemplateColumns: `repeat(${preset.cols}, minmax(0, 1fr))` }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {board.flatMap((row, r) =>
            row.map((cell, c) => (
              <button
                key={`${r}-${c}`}
                type="button"
                onClick={() => handleReveal(r, c)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  handleToggleFlag(r, c);
                }}
                aria-label={
                  cell.revealed
                    ? cell.mine
                      ? 'Mine'
                      : `${cell.adjacent}`
                    : cell.flagged
                      ? 'Flagged'
                      : 'Hidden cell'
                }
                className={`flex cursor-pointer items-center justify-center rounded-md font-mono font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/75 ${cellSizeClass} ${
                  cell.revealed
                    ? cell.mine
                      ? 'bg-red-500/75 text-white'
                      : 'bg-neutral-950/60'
                    : 'bg-white/[0.13] hover:bg-white/[0.22]'
                } ${cell.revealed && !cell.mine && cell.adjacent > 0 ? NUMBER_COLORS[cell.adjacent] : ''}`}
              >
                {cell.revealed ? (
                  cell.mine ? (
                    <Bomb className="h-4 w-4" aria-hidden="true" />
                  ) : cell.adjacent > 0 ? (
                    cell.adjacent
                  ) : (
                    ''
                  )
                ) : cell.flagged ? (
                  <Flag className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                ) : (
                  ''
                )}
              </button>
            ))
          )}
        </div>
      </div>

      {(phase === 'WON' || phase === 'LOST') && (
        <div className="flex items-center gap-3 text-sm font-medium text-white">
          <span>
            {phase === 'WON'
              ? isJa
                ? `クリア！（${elapsed}秒）`
                : `Cleared in ${elapsed}s!`
              : isJa
                ? '地雷を踏みました'
                : 'Boom — hit a mine'}
          </span>
          <button
            type="button"
            onClick={() => resetBoard(difficulty)}
            className="h-9 cursor-pointer rounded-lg bg-white px-4 text-xs font-semibold text-neutral-950 hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            {isJa ? 'もう一度プレイ' : 'Play Again'}
          </button>
        </div>
      )}

      <p className="text-center text-xs text-white/55">
        {isJa
          ? '左クリックで開き、右クリック（または旗モード）で旗を立てます。最初の1マスは必ず安全です。'
          : 'Click to reveal, right-click (or use Flag mode) to mark mines. Your first click is always safe.'}
      </p>
    </div>
  );
}
