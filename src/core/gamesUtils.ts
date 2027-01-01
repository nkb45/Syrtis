export type GameId =
  | 'tetris'
  | 'adarkroom'
  | 'trimps'
  | 'hexgl'
  | 'particle-clicker'
  | 'browserquest'
  | '2048'
  | 'snake'
  | 'minesweeper'
  | 'breakout'
  | 'memory';
export type GameCategory = 'puzzle' | 'arcade' | 'classic';

export interface GameCatalogItem {
  id: GameId;
  category: GameCategory;
  titleEn: string;
  titleJa: string;
  descEn: string;
  descJa: string;
  controlsEn: string;
  controlsJa: string;
}

export const GAMES_CANONICAL_HOST = 'games.syr';
export const GAMES_CANONICAL_URL = 'Games.syr';

export const GAMES_CATALOG: readonly GameCatalogItem[] = [
  {
    id: 'tetris',
    category: 'classic',
    titleEn: 'Tetris',
    titleJa: 'テトリス',
    descEn: 'Classic 10×20 Tetris with hold, ghost piece, seven-bag randomizer, and touch gestures.',
    descJa: 'ホールド・ゴースト・7種バッグ・モバイル操作対応の本格テトリス。',
    controlsEn: 'Arrows / Space / C Hold',
    controlsJa: '矢印・Space 落下・C ホールド',
  },
  {
    id: 'adarkroom',
    category: 'classic',
    titleEn: 'A Dark Room',
    titleJa: 'A Dark Room',
    descEn: 'Minimalist text adventure that unfolds from a quiet fire into a sprawling world.',
    descJa: '薄暗い部屋の火起こしから始まる、静かで奥深いテキストアドベンチャー。',
    controlsEn: 'Click · Arrows to explore',
    controlsJa: 'クリック・矢印キー（日本語対応）',
  },
  {
    id: 'trimps',
    category: 'classic',
    titleEn: 'Trimps',
    titleJa: 'Trimps',
    descEn: 'Deep incremental strategy game about managing resources, zones, and your squad.',
    descJa: '資源や施設、部隊を育てながらマップを攻略する本格放置ストラテジー。',
    controlsEn: 'Click · Auto-saved locally',
    controlsJa: 'クリック操作・ローカル自動保存',
  },
  {
    id: 'hexgl',
    category: 'arcade',
    titleEn: 'HexGL',
    titleJa: 'HexGL',
    descEn: 'Fast-paced 3D WebGL anti-gravity futuristic racing game.',
    descJa: 'WebGLで滑らかに走る近未来3D反重力レースゲーム。',
    controlsEn: 'Arrows / A-D Steer',
    controlsJa: '矢印 / A・D キー操作',
  },
  {
    id: 'particle-clicker',
    category: 'puzzle',
    titleEn: 'Particle Clicker',
    titleJa: 'Particle Clicker',
    descEn: 'CERN-inspired incremental game exploring modern particle physics discoveries.',
    descJa: '素粒子物理学の発見をテーマにした、CERN発のクリッカーゲーム。',
    controlsEn: 'Click detector · Upgrades',
    controlsJa: 'クリックで実験・アップグレード',
  },
  {
    id: 'browserquest',
    category: 'classic',
    titleEn: 'BrowserQuest',
    titleJa: 'BrowserQuest',
    descEn: 'Mozilla HTML5 multiplayer action RPG powered by a built-in WebSocket world server.',
    descJa: '内蔵 WebSocket サーバーで動く Mozilla のマルチプレイ HTML5 アクションRPG。',
    controlsEn: 'Click to move & attack · Enter Chat',
    controlsJa: 'クリックで移動・攻撃 · Enter チャット',
  },
  {
    id: '2048',
    category: 'puzzle',
    titleEn: '2048',
    titleJa: '2048',
    descEn: 'Slide and merge matching numbers to reach the 2048 tile.',
    descJa: '同じ数字のタイルを滑らせて合体し、2048を目指します。',
    controlsEn: 'Arrows / WASD · Swipe',
    controlsJa: '矢印キー / WASD・スワイプ',
  },
  {
    id: 'snake',
    category: 'arcade',
    titleEn: 'Snake',
    titleJa: 'スネーク',
    descEn: 'Eat food, grow longer, and avoid crashing into walls or yourself.',
    descJa: 'エサを食べて体を伸ばしながら、壁や自分への衝突を避けます。',
    controlsEn: 'Arrows / WASD · Space Pause',
    controlsJa: '矢印キー / WASD・Space 一時停止',
  },
  {
    id: 'minesweeper',
    category: 'classic',
    titleEn: 'Minesweeper',
    titleJa: 'マインスイーパー',
    descEn: 'Clear every safe cell using numeric clues and well-placed flags.',
    descJa: '数字のヒントと旗を使って、地雷以外のマスをすべて開きます。',
    controlsEn: 'Click Reveal · Right-Click Flag',
    controlsJa: '左クリック 開く・右クリック 旗',
  },
  {
    id: 'breakout',
    category: 'arcade',
    titleEn: 'Breakout',
    titleJa: 'ブロック崩し',
    descEn: 'Bounce the ball off your paddle to shatter every row of bricks.',
    descJa: 'パドルでボールを打ち返し、並ぶブロックをすべて崩します。',
    controlsEn: 'Mouse / Touch · Arrows',
    controlsJa: 'マウス / タッチ・矢印キー',
  },
  {
    id: 'memory',
    category: 'puzzle',
    titleEn: 'Memory Match',
    titleJa: '神経衰弱',
    descEn: 'Flip cards two at a time and pair up all matching symbols.',
    descJa: 'カードを2枚ずつめくって、同じマークのペアをすべて揃えます。',
    controlsEn: 'Click / Tap cards',
    controlsJa: 'クリック / タップでめくる',
  },
] as const;

const GAME_ID_SET = new Set<string>(GAMES_CATALOG.map((g) => g.id));

export interface ParsedGamesUrl {
  gameId: GameId | null;
  canonicalUrl: string;
}

export function isGameId(raw: string | null | undefined): raw is GameId {
  return typeof raw === 'string' && GAME_ID_SET.has(raw.toLowerCase());
}

export function buildGamesUrl(gameId?: GameId | null): string {
  return gameId ? `${GAMES_CANONICAL_URL}/${gameId}` : GAMES_CANONICAL_URL;
}

export function parseGamesUrl(raw: string | null | undefined): ParsedGamesUrl | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\x00-\x1f\x7f\s]/.test(trimmed)) return null;

  const lower = trimmed.toLowerCase();

  // Support syrtis://games or syrtis://games/<id>
  if (lower === 'syrtis://games' || lower.startsWith('syrtis://games/')) {
    const rest = lower.slice('syrtis://games'.length).replace(/^\/+|\/+$/g, '');
    const segment = rest.split(/[/?#]/, 1)[0] || '';
    if (!segment) {
      return { gameId: null, canonicalUrl: GAMES_CANONICAL_URL };
    }
    if (isGameId(segment)) {
      return { gameId: segment, canonicalUrl: buildGamesUrl(segment) };
    }
    return { gameId: null, canonicalUrl: GAMES_CANONICAL_URL };
  }

  // Strip optional http(s):// prefix
  const withoutScheme = lower.replace(/^https?:\/\//, '');
  const slashIdx = withoutScheme.search(/[/?#]/);
  const hostPort = slashIdx >= 0 ? withoutScheme.slice(0, slashIdx) : withoutScheme;
  const hostOnly = hostPort.replace(/\.+$/, '');
  if (hostOnly !== GAMES_CANONICAL_HOST) {
    return null;
  }

  const tail = slashIdx >= 0 ? withoutScheme.slice(slashIdx) : '';
  const pathPart = tail.split(/[?#]/, 1)[0] || '';
  const segments = pathPart
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length === 1 && isGameId(segments[0])) {
    return { gameId: segments[0], canonicalUrl: buildGamesUrl(segments[0]) };
  }

  return { gameId: null, canonicalUrl: GAMES_CANONICAL_URL };
}

export function isGamesUrl(raw: string | null | undefined): boolean {
  return parseGamesUrl(raw) !== null;
}

export function getGamesTabTitle(parsed: ParsedGamesUrl, isJa: boolean): string {
  if (!parsed.gameId) {
    return isJa ? 'Games.syr · ゲーム集' : 'Games.syr';
  }
  const item = GAMES_CATALOG.find((g) => g.id === parsed.gameId);
  if (!item) return 'Games.syr';
  return `${isJa ? item.titleJa : item.titleEn} · Games.syr`;
}

// Local high score persistence (single-player localStorage)
const BEST_SCORES_KEY = 'syrtis.games.best.v1';

export interface GamesBestScores {
  '2048'?: number;
  snake?: number;
  breakout?: number;
  minesweeper?: Partial<Record<'easy' | 'medium' | 'hard', number>>; // best time in seconds (lower is better)
  memory?: Partial<Record<'4x4' | '6x4', number>>; // fewest moves (lower is better)
}

export function loadGamesBestScores(): GamesBestScores {
  try {
    const raw = window.localStorage.getItem(BEST_SCORES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as GamesBestScores) : {};
  } catch {
    return {};
  }
}

export function saveGamesBestScores(next: GamesBestScores): void {
  try {
    window.localStorage.setItem(BEST_SCORES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function updateBestHighScore(
  key: '2048' | 'snake' | 'breakout',
  score: number
): GamesBestScores {
  const cur = loadGamesBestScores();
  if (score > (cur[key] ?? 0)) {
    const next: GamesBestScores = { ...cur, [key]: score };
    saveGamesBestScores(next);
    return next;
  }
  return cur;
}

export function updateBestMineTime(
  difficulty: 'easy' | 'medium' | 'hard',
  seconds: number
): GamesBestScores {
  const cur = loadGamesBestScores();
  const prev = cur.minesweeper?.[difficulty];
  if (prev === undefined || seconds < prev) {
    const next: GamesBestScores = {
      ...cur,
      minesweeper: { ...cur.minesweeper, [difficulty]: seconds },
    };
    saveGamesBestScores(next);
    return next;
  }
  return cur;
}

export function updateBestMemoryMoves(
  size: '4x4' | '6x4',
  moves: number
): GamesBestScores {
  const cur = loadGamesBestScores();
  const prev = cur.memory?.[size];
  if (prev === undefined || moves < prev) {
    const next: GamesBestScores = {
      ...cur,
      memory: { ...cur.memory, [size]: moves },
    };
    saveGamesBestScores(next);
    return next;
  }
  return cur;
}
