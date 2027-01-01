import { Pause, Play, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { playGameSfx } from '../../core/gameAudio';
import { type GamesBestScores, updateBestHighScore } from '../../core/gamesUtils';

interface GameBreakoutProps {
  isActive: boolean;
  isJa: boolean;
  muted: boolean;
  reloadKey: number;
  bestScore: number;
  onBestChange: (next: GamesBestScores) => void;
}

type Phase = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

interface Brick {
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  color: string;
}

const W = 520;
const H = 380;
const PADDLE_W = 86;
const PADDLE_H = 12;
const PADDLE_Y = H - 28;
const BALL_R = 7;

const ROW_COLORS = ['#f43f5e', '#fb923c', '#facc15', '#34d399', '#38bdf8'];

function createBricks(level: number): Brick[] {
  const cols = 8;
  const rows = Math.min(6, 4 + Math.floor((level - 1) / 2));
  const gap = 8;
  const sidePad = 24;
  const topPad = 44;
  const brickW = (W - sidePad * 2 - gap * (cols - 1)) / cols;
  const brickH = 20;
  const list: Brick[] = [];

  for (let r = 0; r < rows; r++) {
    const hp = r === 0 && level >= 2 ? 2 : 1;
    const color = ROW_COLORS[r % ROW_COLORS.length];
    for (let c = 0; c < cols; c++) {
      list.push({
        x: sidePad + c * (brickW + gap),
        y: topPad + r * (brickH + gap),
        w: brickW,
        h: brickH,
        hp,
        maxHp: hp,
        color,
      });
    }
  }
  return list;
}

export function GameBreakout({
  isActive,
  isJa,
  muted,
  reloadKey,
  bestScore,
  onBestChange,
}: GameBreakoutProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [phase, setPhase] = useState<Phase>('TITLE_MENU');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [level, setLevel] = useState(1);

  const paddleXRef = useRef(W / 2 - PADDLE_W / 2);
  const ballRef = useRef({ x: W / 2, y: PADDLE_Y - 12, vx: 210, vy: -240 });
  const bricksRef = useRef<Brick[]>(createBricks(1));
  const keysRef = useRef({ left: false, right: false });
  const scoreRef = useRef(0);
  const livesRef = useRef(3);
  const levelRef = useRef(1);
  const phaseRef = useRef<Phase>(phase);
  phaseRef.current = phase;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const bestRef = useRef(bestScore);
  bestRef.current = bestScore;

  const resetBall = useCallback((lvl: number) => {
    const speed = 250 + Math.min(120, (lvl - 1) * 25);
    const angle = (Math.random() * 0.6 - 0.3);
    ballRef.current = {
      x: paddleXRef.current + PADDLE_W / 2,
      y: PADDLE_Y - BALL_R - 4,
      vx: Math.sin(angle) * speed,
      vy: -Math.cos(angle) * speed,
    };
  }, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0f141c';
    ctx.fillRect(0, 0, W, H);

    // Bricks
    for (const b of bricksRef.current) {
      if (b.hp <= 0) continue;
      ctx.fillStyle = b.color;
      ctx.globalAlpha = b.hp < b.maxHp ? 0.58 : 1;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 5);
      ctx.fill();
      if (b.hp > 1) {
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    // Paddle
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(paddleXRef.current, PADDLE_Y, PADDLE_W, PADDLE_H, 6);
    ctx.fill();

    // Ball
    const ball = ballRef.current;
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
  }, []);

  const startNewGame = useCallback(() => {
    paddleXRef.current = W / 2 - PADDLE_W / 2;
    bricksRef.current = createBricks(1);
    scoreRef.current = 0;
    livesRef.current = 3;
    levelRef.current = 1;
    setScore(0);
    setLives(3);
    setLevel(1);
    resetBall(1);
    setPhase('PLAYING');
    draw();
  }, [draw, resetBall]);

  const prevReloadRef = useRef(reloadKey);
  useEffect(() => {
    if (prevReloadRef.current !== reloadKey) {
      prevReloadRef.current = reloadKey;
      startNewGame();
    }
  }, [reloadKey, startNewGame]);

  useEffect(() => {
    draw();
  }, [draw]);

  useEffect(() => {
    if (!isActive && phaseRef.current === 'PLAYING') {
      setPhase('PAUSED');
    }
  }, [isActive]);

  useEffect(() => {
    if (!isActive || phase !== 'PLAYING') return;
    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      // Keyboard paddle movement
      const paddleSpeed = 380;
      if (keysRef.current.left) {
        paddleXRef.current = Math.max(0, paddleXRef.current - paddleSpeed * dt);
      }
      if (keysRef.current.right) {
        paddleXRef.current = Math.min(W - PADDLE_W, paddleXRef.current + paddleSpeed * dt);
      }

      const ball = ballRef.current;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      // Walls
      if (ball.x - BALL_R <= 0) {
        ball.x = BALL_R;
        ball.vx = Math.abs(ball.vx);
        playGameSfx('move', mutedRef.current);
      } else if (ball.x + BALL_R >= W) {
        ball.x = W - BALL_R;
        ball.vx = -Math.abs(ball.vx);
        playGameSfx('move', mutedRef.current);
      }
      if (ball.y - BALL_R <= 0) {
        ball.y = BALL_R;
        ball.vy = Math.abs(ball.vy);
        playGameSfx('move', mutedRef.current);
      }

      // Paddle collision
      if (
        ball.vy > 0 &&
        ball.y + BALL_R >= PADDLE_Y &&
        ball.y - BALL_R <= PADDLE_Y + PADDLE_H &&
        ball.x >= paddleXRef.current - BALL_R &&
        ball.x <= paddleXRef.current + PADDLE_W + BALL_R
      ) {
        const hitNorm = (ball.x - (paddleXRef.current + PADDLE_W / 2)) / (PADDLE_W / 2);
        const clamped = Math.max(-1, Math.min(1, hitNorm));
        const speed = Math.hypot(ball.vx, ball.vy);
        const angle = clamped * 1.05;
        ball.vx = Math.sin(angle) * speed;
        ball.vy = -Math.abs(Math.cos(angle) * speed);
        ball.y = PADDLE_Y - BALL_R;
        playGameSfx('hit', mutedRef.current);
      }

      // Brick collisions
      let remaining = 0;
      for (const b of bricksRef.current) {
        if (b.hp <= 0) continue;
        remaining += 1;
        if (
          ball.x + BALL_R >= b.x &&
          ball.x - BALL_R <= b.x + b.w &&
          ball.y + BALL_R >= b.y &&
          ball.y - BALL_R <= b.y + b.h
        ) {
          b.hp -= 1;
          const overlapLeft = ball.x + BALL_R - b.x;
          const overlapRight = b.x + b.w - (ball.x - BALL_R);
          const overlapTop = ball.y + BALL_R - b.y;
          const overlapBottom = b.y + b.h - (ball.y - BALL_R);
          const minX = Math.min(overlapLeft, overlapRight);
          const minY = Math.min(overlapTop, overlapBottom);
          if (minX < minY) ball.vx = -ball.vx;
          else ball.vy = -ball.vy;

          if (b.hp <= 0) {
            remaining -= 1;
            const nextScore = scoreRef.current + 10 * levelRef.current;
            scoreRef.current = nextScore;
            setScore(nextScore);
            if (nextScore > bestRef.current) {
              onBestChange(updateBestHighScore('breakout', nextScore));
            }
            playGameSfx('score', mutedRef.current);
          } else {
            playGameSfx('hit', mutedRef.current);
          }
          break;
        }
      }

      // Next level
      if (remaining === 0) {
        const nextLevel = levelRef.current + 1;
        levelRef.current = nextLevel;
        setLevel(nextLevel);
        bricksRef.current = createBricks(nextLevel);
        resetBall(nextLevel);
        playGameSfx('win', mutedRef.current);
      }

      // Ball missed bottom
      if (ball.y - BALL_R > H) {
        const nextLives = livesRef.current - 1;
        livesRef.current = nextLives;
        setLives(nextLives);
        if (nextLives <= 0) {
          playGameSfx('lose', mutedRef.current);
          setPhase('GAME_OVER');
          draw();
          return;
        }
        playGameSfx('lose', mutedRef.current);
        resetBall(levelRef.current);
      }

      draw();
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [draw, isActive, onBestChange, phase, resetBall]);

  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') {
        ev.preventDefault();
        keysRef.current.left = true;
      } else if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') {
        ev.preventDefault();
        keysRef.current.right = true;
      } else if (ev.key === ' ') {
        ev.preventDefault();
        if (phaseRef.current === 'PLAYING') setPhase('PAUSED');
        else if (phaseRef.current === 'PAUSED') setPhase('PLAYING');
        else startNewGame();
      }
    };
    const onKeyUp = (ev: KeyboardEvent) => {
      if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') keysRef.current.left = false;
      if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') keysRef.current.right = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      keysRef.current.left = false;
      keysRef.current.right = false;
    };
  }, [isActive, startNewGame]);

  const movePaddleToClientX = (clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaledX = ((clientX - rect.left) / rect.width) * W;
    paddleXRef.current = Math.max(0, Math.min(W - PADDLE_W, scaledX - PADDLE_W / 2));
    if (phaseRef.current !== 'PLAYING') draw();
  };

  return (
    <div className="mx-auto flex w-full max-w-[540px] flex-col items-center gap-4">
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
          <div>
            <div className="text-[11px] text-white/55">{isJa ? 'レベル' : 'Level'}</div>
            <div className="font-mono text-xl font-semibold tabular-nums text-white/85">{level}</div>
          </div>
          <div>
            <div className="text-[11px] text-white/55">{isJa ? '残機' : 'Lives'}</div>
            <div className="font-mono text-xl font-semibold tabular-nums text-rose-300">{lives}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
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
            onClick={startNewGame}
            aria-label={isJa ? 'やり直し' : 'Restart'}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/14 bg-white/[0.08] text-white hover:bg-white/[0.16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="relative w-full overflow-hidden rounded-2xl border border-white/14 bg-[#0f141c] shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          onMouseMove={(e) => movePaddleToClientX(e.clientX)}
          onTouchMove={(e) => {
            const t = e.touches[0];
            if (t) movePaddleToClientX(t.clientX);
          }}
          className="block h-auto w-full touch-none"
        />

        {phase !== 'PLAYING' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-neutral-950/76 backdrop-blur-sm">
            <div className="text-center">
              <div className="text-2xl font-semibold text-white">
                {phase === 'TITLE_MENU'
                  ? isJa
                    ? 'ブロック崩し'
                    : 'Breakout'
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
              onClick={phase === 'PAUSED' ? () => setPhase('PLAYING') : startNewGame}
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

      <p className="text-center text-xs text-white/55">
        {isJa
          ? 'マウス・タッチ・矢印キーでパドルを動かします。Space で開始 / 一時停止。'
          : 'Move the paddle with mouse, touch, or Arrow keys. Press Space to start or pause.'}
      </p>
    </div>
  );
}
