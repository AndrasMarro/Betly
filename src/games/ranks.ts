// Leaderboards: which boards exist, which settings count for them, the plausibility limits the server applies
// (the same numbers are seeded into `boards` by supabase/migrations/003_ranks.sql and 038_tanks_endless.sql; tests/engine.test.ts compares them),
// and the week/day keys (Zurich time, same result as week_key()/day_key() in SQL). Pure logic, no UI.
import { POINTS, H, HIDDEN, speed } from './tetris.ts';
import { LEVELS } from './minesweeper.ts';
import { SIZES } from './memory.ts';
import { CAMPAIGN_LEN } from './tanks.ts';
import { GUESSES } from './words.ts';
import { APPLES, TICK_MS, DEFAULT_MODS } from './snake.ts';

export type BoardId = 'tetris' | 'g2048' | 'snake' | 'snake-daily' | 'crossy' | 'ms-easy' | 'ms-medium' | 'ms-hard' | 'tanks-campaign' | 'tanks-rush' | 'tanks-endless' | 'words-daily' | `memory-${string}`;
export type Unit = 'pts' | 'secs' | 'turns' | 'steps' | 'missions' | 'waves' | 'rooms' | 'tries';
export type Board = { sort: 'asc' | 'desc'; unit: Unit; game: string };
/** What finish_run checks: `score > maxPerSec * secs + 5 * maxPerSec`, `score > maxScore`, `score < minScore`, `secs < minSecs`. */
export type Limits = { timed: boolean; daily: boolean; minSecs: number; minScore: number; maxPerSec: number; maxScore: number };

const HOUR = 3600, INT_MAX = 2 ** 31 - 1;
/** Fallback cap for boards without a natural maximum: one hour at the highest possible rate. */
const hourCap = (perSec: number) => Math.min(INT_MAX, Math.ceil(perSec * HOUR));

// ---- limits, derived from the engines ----
// Tetris: gravity bottoms out at `speed(L) = 60 ms` from level 16 on. A piece scores a hard drop (2 per row, at most the
// well height) plus, over a whole run, at most 0.4 cleared lines per piece (a line needs 10 cells, a piece has 4). A line is
// worth at most POINTS[4] / 4 * level, and every clear adds a combo bonus 50 * combo * level with combo <= 33
// (200 cells of stack + 4 per piece, 10 per line). Pieces per second: 6 (record players manage about 4-5).
const TETRIS_LEVEL = Array.from({ length: 60 }, (_, i) => i + 1).find((l) => speed(l) === speed(l + 1))!;
const TETRIS_PPS = 6, TETRIS_COMBO = 33, LINES_PER_PIECE = 0.4;
const tetrisPerPiece = 2 * (H + HIDDEN) + TETRIS_LEVEL * (LINES_PER_PIECE * (POINTS[4] / 4) + LINES_PER_PIECE * 50 * TETRIS_COMBO);
// 2048: score is the sum of merged tile values. Every spawned unit (<= 4 per move) is merged at most 16 times on its way
// to 2^17, the biggest tile of a 4x4 board, so a move scores at most 4 * 16 on average. 12 moves per second is the key-repeat ceiling.
const G2048_MPS = 12, G2048_PER_MOVE = 4 * 16, G2048_MAX = 16 * (2 ** 18 - 2);
// Snake: at most one apple per tick, the best one is worth APPLES.cosmic.pts. The default board has 18x18 cells, the
// daily one up to 24x24 (and hunger/poison there free up cells again, hence the factor 2); 3.34 = best points per grown cell (cosmic: 10 for 3).
const snakeCap = (n: number, extra: number) => Math.ceil((n * n - 3) * (APPLES.cosmic.pts / APPLES.cosmic.grow) * extra);
// Crossy: one hop takes 0.11 s (HOP time in Crossy.svelte). Memory: a turn resolves after 950 ms (Memory.svelte).
const HOP_SECS = 0.11, MEMORY_TURN_MS = 950;
// Tanks: no mission, wave or endless room is cleared faster than 5 s.
const MISSION_SECS = 5;

const L = (o: Partial<Limits> & Pick<Limits, 'maxPerSec' | 'maxScore'>): Limits => ({ timed: false, daily: false, minSecs: 5, minScore: 0, ...o });
const MS_MIN: Record<string, number> = { easy: 3, medium: 15, hard: 40 };

export const BOARDS: Record<string, Board> = {};
export const LIMITS: Record<string, Limits> = {};
const add = (id: string, b: Board, l: Limits) => { BOARDS[id] = b; LIMITS[id] = l; };

const tetrisPerSec = Math.ceil(TETRIS_PPS * tetrisPerPiece);
add('tetris', { sort: 'desc', unit: 'pts', game: 'tetris' }, L({ maxPerSec: tetrisPerSec, maxScore: hourCap(tetrisPerSec) }));
add('g2048', { sort: 'desc', unit: 'pts', game: 'g2048' }, L({ maxPerSec: G2048_MPS * G2048_PER_MOVE, maxScore: G2048_MAX }));
add('snake', { sort: 'desc', unit: 'pts', game: 'snake' }, L({ maxPerSec: Math.ceil((1000 / TICK_MS.normal) * APPLES.cosmic.pts), maxScore: snakeCap(18, 1) }));
add('snake-daily', { sort: 'desc', unit: 'pts', game: 'snake' }, L({ daily: true, maxPerSec: Math.ceil((1000 / TICK_MS.turbo) * APPLES.cosmic.pts), maxScore: snakeCap(24, 2) }));
const hops = Math.ceil(1 / HOP_SECS);
add('crossy', { sort: 'desc', unit: 'steps', game: 'crossy' }, L({ maxPerSec: hops, maxScore: hourCap(hops) }));
for (const lv of Object.keys(LEVELS)) add(`ms-${lv}`, { sort: 'asc', unit: 'secs', game: 'minesweeper' }, L({ timed: true, minSecs: MS_MIN[lv], maxPerSec: 1, maxScore: HOUR }));
for (const { n } of SIZES) for (const d of ['easy', 'normal', 'hard']) {
  // fewest possible turns is one per pair; even blind guessing needs about n^2 / 4, so n^2 is a safe ceiling
  add(`memory-${n}-${d}`, { sort: 'asc', unit: 'turns', game: 'memory' }, L({ minScore: n / 2, maxPerSec: Math.ceil(1000 / MEMORY_TURN_MS), maxScore: n * n }));
}
add('tanks-campaign', { sort: 'desc', unit: 'missions', game: 'tanks' }, L({ minScore: 1, maxPerSec: 1 / MISSION_SECS, maxScore: CAMPAIGN_LEN }));
add('tanks-rush', { sort: 'desc', unit: 'waves', game: 'tanks' }, L({ minScore: 1, maxPerSec: 1 / MISSION_SECS, maxScore: hourCap(1 / MISSION_SECS) }));
add('tanks-endless', { sort: 'desc', unit: 'rooms', game: 'tanks' }, L({ minScore: 1, maxPerSec: 1 / MISSION_SECS, maxScore: hourCap(1 / MISSION_SECS) }));
add('words-daily', { sort: 'asc', unit: 'tries', game: 'words' }, L({ daily: true, minSecs: 0, minScore: 1, maxPerSec: 1, maxScore: GUESSES[1] })); // a lucky first guess resolves in under 1 s

// ---- week and day keys (Europe/Zurich) ----
const zurich = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit', day: '2-digit' });
function ymd(d: Date) {
  const p = Object.fromEntries(zurich.formatToParts(d).map((x) => [x.type, x.value]));
  return [+p.year, +p.month, +p.day] as const;
}
const p2 = (n: number) => String(n).padStart(2, '0');
/** 'YYYY-MM-DD' in Zurich time, like day_key() in SQL. */
export const dayKey = (d: Date) => { const [y, m, dd] = ymd(d); return `${y}-${p2(m)}-${p2(dd)}`; };
/** ISO week in Zurich time ('2026-W49', Monday to Sunday), like week_key() in SQL. */
export function weekKey(d: Date) {
  const [y, m, dd] = ymd(d);
  const day = Date.UTC(y, m - 1, dd), dow = (new Date(day).getUTCDay() + 6) % 7; // Monday = 0
  const thu = day + (3 - dow) * 864e5; // the Thursday of this week decides the year
  const iy = new Date(thu).getUTCFullYear();
  return `${iy}-W${p2(Math.floor((thu - Date.UTC(iy, 0, 1)) / 864e5 / 7) + 1)}`;
}

// ---- which settings count ----
const sameMods = (m: unknown) => !!m && typeof m === 'object' && (Object.keys(DEFAULT_MODS) as (keyof typeof DEFAULT_MODS)[]).every((k) => (m as Record<string, unknown>)[k] === DEFAULT_MODS[k]);
/**
 * The board a round counts for, or null when the settings are not the standard ones. `o` is what the page knows:
 * tetris { bots, level } · g2048 {} · snake { daily?: boolean, mods } · crossy {} · minesweeper { level, mode?, campaign?, custom? }
 * · memory { mode: 'solo', size, diff } · tanks { mode: 'campaign' | 'rush' | 'endless' } · words { mode: 'daily' }.
 */
export function boardFor(game: string, o: Record<string, unknown>): BoardId | null {
  switch (game) {
    case 'tetris': return o.bots === 0 && o.level === 1 ? 'tetris' : null;
    case 'g2048': return 'g2048';
    case 'crossy': return 'crossy';
    case 'snake': return o.daily ? 'snake-daily' : sameMods(o.mods) ? 'snake' : null;
    case 'ms': case 'minesweeper': {
      const lv = String(o.level);
      return lv in LEVELS && (o.mode ?? 'classic') === 'classic' && !o.campaign && !o.custom ? (`ms-${lv}` as BoardId) : null;
    }
    case 'memory': {
      const id = `memory-${o.size}-${o.diff}`;
      return o.mode === 'solo' && id in BOARDS ? (id as BoardId) : null;
    }
    case 'tanks': return o.mode === 'campaign' ? 'tanks-campaign' : o.mode === 'rush' ? 'tanks-rush' : o.mode === 'endless' ? 'tanks-endless' : null;
    case 'words': return o.mode === 'daily' ? 'words-daily' : null;
  }
  return null;
}
