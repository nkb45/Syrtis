export type ReaderRun =
  | { type: 'text'; text: string }
  | { type: 'strong'; text: string }
  | { type: 'em'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; text: string; href: string };

export type ReaderBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'paragraph'; runs: ReaderRun[] }
  | { type: 'list'; ordered: boolean; items: ReaderRun[][] }
  | { type: 'blockquote'; text: string }
  | { type: 'code'; text: string; lang?: string }
  | { type: 'image'; src: string; alt: string; caption?: string }
  | { type: 'hr' };

export interface ReaderArticle {
  url: string;
  hostname: string;
  siteName: string;
  title: string;
  byline: string | null;
  publishedAt: string | null;
  excerpt: string | null;
  leadImage: string | null;
  readingTimeMin: number;
  charCount: number;
  wordCount: number;
  blocks: ReaderBlock[];
}

export type ReaderTheme = 'obsidian' | 'sepia' | 'paper';

export interface ReaderPreferences {
  theme: ReaderTheme;
  fontSize: number;
}

const PREFS_KEY = 'syrtis.reader.prefs';

export function loadReaderPrefs(): ReaderPreferences {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ReaderPreferences>;
      const theme: ReaderTheme =
        parsed.theme === 'sepia' || parsed.theme === 'paper' ? parsed.theme : 'obsidian';
      const fontSize =
        typeof parsed.fontSize === 'number' && Number.isFinite(parsed.fontSize)
          ? Math.min(22, Math.max(13, Math.round(parsed.fontSize)))
          : 16;
      return { theme, fontSize };
    }
  } catch {
    // ignore storage errors
  }
  return { theme: 'obsidian', fontSize: 16 };
}

export function saveReaderPrefs(prefs: ReaderPreferences): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export async function fetchReaderArticle(
  url: string,
  signal?: AbortSignal
): Promise<ReaderArticle> {
  const res = await fetch(`/api/reader?url=${encodeURIComponent(url)}`, {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
  });

  let payload: { ok?: boolean; article?: ReaderArticle; error?: string } = {};
  try {
    payload = (await res.json()) as { ok?: boolean; article?: ReaderArticle; error?: string };
  } catch {
    // ignore parse failures
  }

  if (!res.ok || !payload.ok || !payload.article) {
    throw new Error(payload.error || 'Could not open this page in Reader mode.');
  }
  return payload.article;
}
