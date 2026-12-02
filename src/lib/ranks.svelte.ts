// Leaderboard client: opens and closes runs on the server (start_run / finish_run), reads the lists, keeps the public name in sync.
// Every call is optional for the game: when the server cannot be reached the functions give back null and the round simply is not ranked.
import { sb, ensureUser } from './account.svelte';
import { settings } from './state.svelte';
import { weekKey, dayKey, type BoardId } from '../games/ranks';
import { encode, type Replay } from '../games/replay';

export type Run = { id: string; seed: number };
export type Finished = { status: 'verified' | 'pending' | 'rejected'; reason?: string; rank?: number };
export type ScoreRow = { rank: number; name: string; guest: boolean; title: string | null; score: number; me: boolean };
export type Period = 'all' | 'week' | 'day';
/** What the end screen shows: null = not ranked, 'wait' = sending, 'fail' = no answer, else the server's verdict. */
export type Outcome = Finished | 'wait' | 'fail' | null;

/** Counts finished runs, so rank badges know when to reload. */
export const rankTick = $state({ n: 0 });

/** Resolves with null when `p` takes longer than `ms` or fails. */
function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((done) => {
    const t = setTimeout(() => done(null), ms);
    p.then((v) => done(v), () => done(null)).finally(() => clearTimeout(t));
  });
}

// ---- the public name: sent once per session when a round starts, then after every change (1 s after the last keystroke) ----
let sent = ''; // the name the server has
let watching = false;
async function sendName(n: string) {
  if (n === sent) return;
  try {
    const { error } = await (await sb()).rpc('rename', { p_name: n });
    if (!error || error.message === 'name') sent = n; // 'name' = the server does not accept it, retrying would not help
  } catch {}
}
function watchName() {
  if (watching) return;
  watching = true;
  $effect.root(() => {
    $effect(() => {
      const n = settings.name;
      const t = setTimeout(() => sendName(n), 1000);
      return () => clearTimeout(t);
    });
  });
}

/** Open a ranked run: the server hands out the seed and the start time. null on any problem or after 3 s: play on, not ranked. */
export function startRun(board: BoardId): Promise<Run | null> {
  if (import.meta.env.DEV && localStorage.getItem('betly:devRun')) return Promise.resolve({ id: 'dev', seed: Math.floor(Math.random() * 2 ** 31) }); // dev: no database
  return within((async () => {
    if (!(await ensureUser())) return null;
    watchName();
    const { data, error } = await (await sb()).rpc('start_run', { p_board: board });
    const r = data?.[0];
    return error || !r ? null : { id: String(r.id), seed: Number(r.seed) };
  })(), 3000);
}

const hex = (b: Uint8Array) => '\\x' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/** Close the run with the score. Safe to repeat: the server returns the saved result. null when nothing came back (the page can offer a retry). */
export function finishRun(id: string, score: number, replay?: Uint8Array): Promise<Finished | null> {
  return within((async () => {
    const { data, error } = await (await sb()).rpc('finish_run', { p_id: id, p_score: Math.round(score), p_replay: replay ? hex(replay) : null });
    const r = data?.[0];
    if (error || !r) return null;
    rankTick.n++;
    return { status: r.status, reason: r.reason ?? undefined, rank: r.rank ?? undefined } as Finished;
  })(), 10000);
}

/** Pages call this at the end of a round: tells `set` 'wait', then the verdict. Without a run it is just null (not ranked). */
export async function submitRun(run: Run | null, score: number, set: (o: Outcome) => void, replay?: Replay, day?: number) {
  if (score <= 0) run = null; // an empty round (snake into the wall) is simply not ranked, not "rejected"
  set(run ? 'wait' : null);
  if (run && replay && import.meta.env.DEV) window.__lastReplay = { replay, score, ...(day ? { day } : {}) }; // test fixtures, dev only
  if (run?.id === 'dev') { set(null); return; }
  if (run) {
    let bytes: Uint8Array | undefined;
    if (replay) try { bytes = await encode(replay); } catch {} // too big or no compression: send without
    set((await finishRun(run.id, score, bytes)) ?? 'fail');
  }
}

/** 'week' and 'day' become the key of the current ISO week / day in Zurich time. */
const keyOf = (p: Period) => (p === 'week' ? weekKey(new Date()) : p === 'day' ? dayKey(new Date()) : 'all');

/** The best players of a board, rank 1 first. null when the server cannot be reached. */
export function topScores(board: BoardId, period: Period, limit = 10): Promise<ScoreRow[] | null> {
  return within((async () => {
    const { data, error } = await (await sb()).rpc('top_scores', { p_board: board, p_period: keyOf(period), p_limit: limit });
    return error || !data ? null : (data as ScoreRow[]);
  })(), 8000);
}

/** My rank and best value on a board; null when there is none yet, when I am not logged in, or on an error. */
export function myRank(board: BoardId, period: Period): Promise<{ rank: number; score: number } | null> {
  return within((async () => {
    const { data, error } = await (await sb()).rpc('my_rank', { p_board: board, p_period: keyOf(period) });
    return error || !data?.[0] ? null : { rank: data[0].rank, score: data[0].score };
  })(), 8000);
}

declare global { interface Window { __lastReplay?: { replay: Replay; score: number; day?: number } } }
