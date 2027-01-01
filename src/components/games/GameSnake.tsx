import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Pause, Play, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { playGameSfx } from '../../core/gameAudio';
import { type GamesBestScores, updateBestHighScore } from '../../core/gamesUtils';

interface GameSnakeProps {
  isActive: boolean;
  isJa: boolean;
  muted: boolean;
  reloadKey: number;
  bestScore: number;
  onBestChange: (next: GamesBestScores) => void;
}

type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';
type Dir = { x: number; y: number };
type Point = { x: number; y: number };

const GRID = 20;
const CELL_PX = 22;
const BOARD_PX = GRID * CELL_PX;

function randomFood(snake: Point[], avoid?: Point | null): Point {
  const occupied = new Set(snake.map((p) => `${p.x},${p.y}`));
  if (avoid) occupied.add(`${avoid.x},${avoid.y}`);
  for (let tries = 0; tries < 200; tries++) {
    const x = Math.floor(Math.random() * GRID);
    const y = Math.floor(Math.random() * GRID);
    if (!occupied.has(`${x},${y}`)) return { x, y };
  }
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (!occupied.has(`${x},${y}`)) return { x, y };
    }
  }
  return { x: 0, y: 0 };
}

function initialSnake(): Point[] {
  return [
    { x: 10, y: 10 },
    { x: 9, y: 10 },
    { x: 8, y: 10 },
  ];
}

export function GameSnake({
  isActive,
  isJa,
  muted,
  reloadKey,
  bestScore,
  onBestChange,
}: GameSnakeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [score, setScore] = useState(0);
  const [wrapWalls, setWrapWalls] = useState(false);

  const snakeRef = useRef<Point[]>(initialSnake());
  const dirRef = useRef<Dir>({ x: 1, y: 0 });
  const nextDirRef = useRef<Dir>({ x: 1, y: 0 });
  const foodRef = useRef<Point>(randomFood(initialSnake()));
  const scoreRef = useRef(0);
  const wrapRef = useRef(wrapWalls);
  wrapRef.current = wrapWalls;
  const phaseRef = useRef<GamePhase>(phase);
  phaseRef.current = phase;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const bestRef = useRef(bestScore);
  bestRef.current = bestScore;

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Background grid
    ctx.fillStyle = '#0f141c';
    ctx.fillRect(0, 0, BOARD_PX, BOARD_PX);

    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    for (let i = 1; i < GRID; i++) {
      const pos = i * CELL_PX + 0.5;
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, BOARD_PX);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(BOARD_PX, pos);
      ctx.stroke();
    }

    // Food
    const food = foodRef.current;
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(
      food.x * CELL_PX + CELL_PX / 2,
      food.y * CELL_PX + CELL_PX / 2,
      CELL_PX * 0.36,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Snake
    const snake = snakeRef.current;
    for (let i = snake.length - 1; i >= 0; i--) {
      const seg = snake[i];
      const pad = i === 0 ? 1.5 : 2.5;
      const w = CELL_PX - pad * 2;
      const x = seg.x * CELL_PX + pad;
      const y = seg.y * CELL_PX + pad;
      ctx.fillStyle = i === 0 ? '#34d399' : '#10b981';
      ctx.globalAlpha = i === 0 ? 1 : Math.max(0.42, 1 - i * 0.018);
      ctx.beginPath();
      ctx.roundRect(x, y, w, w, 5);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Eyes on head
    const head = snake[0];
    if (head) {
      const cx = head.x * CELL_PX + CELL_PX / 2;
      const cy = head.y * CELL_PX + CELL_PX / 2;
      const d = dirRef.current;
      const ex1 = cx + d.x * 4 - d.y * 4;
      const ey1 = cy + d.y * 4 + d.x * 4;
      const ex2 = cx + d.x * 4 + d.y * 4;
      const ey2 = cy + d.y * 4 - d.x * 4;
      ctx.fillStyle = '#052e16';
      ctx.beginPath();
      ctx.arc(ex1, ey1, 2, 0, Math.PI * 2);
      ctx.arc(ex2, ey2, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }, []);

  const resetAndStart = useCallback(() => {
    const startSnake = initialSnake();
    snakeRef.current = startSnake;
    dirRef.current = { x: 1, y: 0 };
    nextDirRef.current = { x: 1, y: 0 };
    foodRef.current = randomFood(startSnake);
    scoreRef.current = 0;
    setScore(0);
    setPhase('PLAYING');
    draw();
  }, [draw]);

  const queueDirection = useCallback((next: Dir) => {
    const cur = dirRef.current;
    if (cur.x + next.x === 0 && cur.y + next.y === 0) return;
    nextDirRef.current = next;
  }, []);

  const prevReloadRef = useRef(reloadKey);
  useEffect(() => {
    if (prevReloadRef.current !== reloadKey) {
      prevReloadRef.current = reloadKey;
      resetAndStart();
    }
  }, [reloadKey, resetAndStart]);

  useEffect(() => {
    draw();
  }, [draw]);

  // Pause automatically when switching browser tabs
  useEffect(() => {
    if (!isActive && phaseRef.current === 'PLAYING') {
      setPhase('PAUSED');
    }
  }, [isActive]);

  // Tick loop with progressive speed
  useEffect(() => {
    if (!isActive || phase !== 'PLAYING') return;
    const speedMs = Math.max(72, 140 - Math.floor(score / 40) * 8);
    const timer = window.setInterval(() => {
      const snake = snakeRef.current;
      const dir = nextDirRef.current;
      dirRef.current = dir;
      let nx = snake[0].x + dir.x;
      let ny = snake[0].y + dir.y;

      if (wrapRef.current) {
        nx = (nx + GRID) % GRID;
        ny = (ny + GRID) % GRID;
      } else if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) {
        playGameSfx('lose', mutedRef.current);
        setPhase('GAME_OVER');
        draw();
        return;
      }

      const willEat = nx === foodRef.current.x && ny === foodRef.current.y;
      const bodyToCheck = willEat ? snake : snake.slice(0, -1);
      if (bodyToCheck.some((p) => p.x === nx && p.y === ny)) {
        playGameSfx('lose', mutedRef.current);
        setPhase('GAME_OVER');
        draw();
        return;
      }

      const updated = [{ x: nx, y: ny }, ...snake];
      if (willEat) {
        const nextScore = scoreRef.current + 10;
        scoreRef.current = nextScore;
        setScore(nextScore);
        foodRef.current = randomFood(updated);
        if (nextScore > bestRef.current) {
          onBestChange(updateBestHighScore('snake', nextScore));
        }
        playGameSfx('score', mutedRef.current);
      } else {
        updated.pop();
      }
      snakeRef.current = updated;
      draw();
    }, speedMs);

    return () => window.clearInterval(timer);
  }, [draw, isActive, onBestChange, phase, score]);

  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (ev.key === ' ' || ev.key === 'p' || ev.key === 'P') {
        ev.preventDefault();
        if (phaseRef.current === 'PLAYING') setPhase('PAUSED');
        else if (phaseRef.current === 'PAUSED') setPhase('PLAYING');
        else resetAndStart();
        return;
      }

      let next: Dir | null = null;
      switch (ev.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
          next = { x: 0, y: -1 };
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          next = { x: 0, y: 1 };
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
          next = { x: -1, y: 0 };
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          next = { x: 1, y: 0 };
          break;
      }
      if (!next) return;
      ev.preventDefault();
      if (phaseRef.current === 'TITLE_MENU') {
        resetAndStart();
      }
      queueDirection(next);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive, queueDirection, resetAndStart]);

  return (
    <div className="mx-auto flex w-full max-w-[460px] flex-col items-center gap-4">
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
            aria-pressed={wrapWalls}
            onClick={() => setWrapWalls((prev) => !prev)}
            className={`h-9 cursor-pointer rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
              wrapWalls
                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                : 'border-white/14 bg-white/[0.06] text-white/75 hover:bg-white/[0.12] hover:text-white'
            }`}
          >
            <span className="whitespace-nowrap">
              {wrapWalls ? (isJa ? '壁ワープ ON' : 'Wrap On') : isJa ? '壁ワープ OFF' : 'Wrap Off'}
            </span>
          </button>
          {(phase === 'PLAYING' || phase === 'PAUSED') && (
            <button
              type="button"
              onClick={() => setPhase((p) => (p === 'PLAYING' ? 'PAUSED' : 'PLAYING'))}
              aria-label={phase === 'PLAYING' ? 'Pause' : 'Resume'}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/14 bg-white/[0.06] text-white/85 hover:bg-white/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              {phase === 'PLAYING' ? (
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={resetAndStart}
            aria-label={isJa ? 'やり直し' : 'Restart'}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/14 bg-white/[0.08] text-white hover:bg-white/[0.16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-2xl border border-white/14 bg-[#0f141c] shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
        <canvas
          ref={canvasRef}
          width={BOARD_PX}
          height={BOARD_PX}
          className="block h-auto w-full max-w-[440px]"
        />

        {phase !== 'PLAYING' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-neutral-950/78 backdrop-blur-sm">
            <div className="text-center">
              <div className="text-2xl font-semibold text-white">
                {phase === 'TITLE_MENU'
                  ? isJa
                    ? 'スネーク'
                    : 'Snake'
                  : phase === 'PAUSED'
                    ? isJa
                      ? '一時停止'
                      : 'Paused'
                    : isJa
                      ? 'ゲームオーバー'
                      : 'Game Over'}
              </div>
              {phase === 'GAME_OVER' && (
                <div className="mt-1 font-mono text-sm tabular-nums text-white/70">
                  {isJa ? `スコア ${score}` : `Score ${score}`}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={phase === 'PAUSED' ? () => setPhase('PLAYING') : resetAndStart}
              className="h-10 cursor-pointer rounded-lg bg-white px-5 text-xs font-semibold text-neutral-950 hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              {phase === 'TITLE_MENU'
                ? isJa
                  ? 'スタート'
                  : 'Start Game'
                : phase === 'PAUSED'
                  ? isJa
                    ? '再開'
                    : 'Resume'
                  : isJa
                    ? 'もう一度プレイ'
                    : 'Play Again'}
            </button>
          </div>
        )}
      </div>

      {/* Touch D-pad */}
      <div className="grid grid-cols-3 gap-1.5 sm:hidden">
        <div />
        <button
          type="button"
          aria-label="Up"
          onClick={() => queueDirection({ x: 0, y: -1 })}
          className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/14 bg-white/[0.08] text-white active:bg-white/20"
        >
          <ChevronUp className="h-5 w-5" />
        </button>
        <div />
        <button
          type="button"
          aria-label="Left"
          onClick={() => queueDirection({ x: -1, y: 0 })}
          className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/14 bg-white/[0.08] text-white active:bg-white/20"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          aria-label="Down"
          onClick={() => queueDirection({ x: 0, y: 1 })}
          className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/14 bg-white/[0.08] text-white active:bg-white/20"
        >
          <ChevronDown className="h-5 w-5" />
        </button>
        <button
          type="button"
          aria-label="Right"
          onClick={() => queueDirection({ x: 1, y: 0 })}
          className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/14 bg-white/[0.08] text-white active:bg-white/20"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      <p className="text-center text-xs text-white/55">
        {isJa
          ? '矢印キー・WASD で移動、Space で一時停止 / 開始できます。'
          : 'Arrow keys or WASD to move. Press Space to start or pause.'}
      </p>
    </div>
  );
}
