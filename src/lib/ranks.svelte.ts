// Leaderboard client: opens and closes runs on the server (start_run / finish_run), reads the lists, friends.
// Every call is optional for the game: when the server cannot be reached the functions give back null and the round simply is not ranked.
import { sb, ensureUser } from './account.svelte';
import { weekKey, dayKey, type BoardId } from '../games/ranks';
import { encode, type Replay } from '../games/replay';

export type Run = { id: string; seed: number };
export type Finished = { status: 'verified' | 'pending' | 'rejected'; reason?: string; rank?: number };
export type ScoreRow = { rank: number; uid: string; name: string; guest: boolean; title: string | null; frame?: string | null; avatar?: string | null; photo?: string | null; upload?: string | null; score: number; me: boolean };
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

/** Open a ranked run: the server hands out the seed and the start time. null on any problem or after 3 s: play on, not ranked. */
export function startRun(board: BoardId): Promise<Run | null> {
  if (import.meta.env.DEV && localStorage.getItem('betly:devRun')) return Promise.resolve({ id: 'dev', seed: Math.floor(Math.random() * 2 ** 31) }); // dev: no database
  return within((async () => {
    if (!(await ensureUser())) return null;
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
const keyOf = (p: Period | string) => (p === 'week' ? weekKey(new Date()) : p === 'day' ? dayKey(new Date()) : p); // anything else is a raw key like '2026-W49'

/** The best players of a board, rank 1 first. null when the server cannot be reached. */
export function topScores(board: BoardId, period: Period | string, limit = 10, scope: 'all' | 'friends' = 'all'): Promise<ScoreRow[] | null> {
  return within((async () => {
    const { data, error } = await (await sb()).rpc('top_scores', { p_board: board, p_period: keyOf(period), p_limit: limit, p_scope: scope });
    return error || !data ? null : (data as ScoreRow[]);
  })(), 8000);
}

/** My rank and best value on a board; null when there is none yet, when I am not logged in, or on an error. */
export function myRank(board: BoardId, period: Period | string): Promise<{ rank: number; score: number } | null> {
  return within((async () => {
    const { data, error } = await (await sb()).rpc('my_rank', { p_board: board, p_period: keyOf(period) });
    return error || !data?.[0] ? null : { rank: data[0].rank, score: data[0].score };
  })(), 8000);
}

// ---- friends, week archive, reports, admin ----
export type Friend = { id: string; uid: string; name: string; code?: string | null; guest: boolean; title: string | null; frame?: string | null; avatar?: string | null; photo?: string | null; upload?: string | null; online?: boolean; state: 'friend' | 'incoming' | 'outgoing' };
export type Report = { id: string; created_at: string; reason: string; reporter_name: string; target: string; target_name: string; target_banned: boolean };

/** One toast line for pages that have no place of their own for it; App.svelte shows it. */
export const note = $state({ msg: '' });
let noteTimer: ReturnType<typeof setTimeout>;
export function say(msg: string) { note.msg = msg; clearTimeout(noteTimer); noteTimer = setTimeout(() => (note.msg = ''), 3500); }

/** Runs an rpc: the data, or `{ err }` with the server's error code ('net' when nothing came back). */
async function call<T>(fn: string, args?: Record<string, unknown>, login = false): Promise<{ data: T } | { err: string }> {
  const r = await within((async () => {
    if (login && !(await ensureUser())) return { err: 'login' };
    const { data, error } = await (await sb()).rpc(fn, args);
    return error ? { err: error.message } : { data: data as T };
  })(), 8000);
  return r ?? { err: 'net' };
}
const plain = async (fn: string, args?: Record<string, unknown>): Promise<string | null> => { const r = await call<unknown>(fn, args, true); return 'err' in r ? r.err : null; };

export async function myFriendCode(): Promise<string | null> { const r = await call<string>('my_friend_code', undefined, true); return 'err' in r ? null : r.data; }
/** 'sent' | 'accepted' | 'already' on success, else the error code ('code', 'self', 'limit', 'login', 'net'). */
export async function addFriend(code: string): Promise<{ ok: 'sent' | 'accepted' | 'already' } | { err: string }> {
  const r = await call<'sent' | 'accepted' | 'already'>('add_friend', { p_code: code.trim() }, true);
  return 'err' in r ? r : { ok: r.data };
}
export const acceptFriend = (id: string) => plain('accept_friend', { p_id: id });
export const removeFriend = (id: string) => plain('remove_friend', { p_id: id });
export async function myFriends(): Promise<Friend[] | null> { const r = await call<Friend[]>('my_friends', undefined, true); return 'err' in r ? null : r.data; }
/** The friend list shared by the account dialog (tab count) and Friends.svelte. */
export const friendList = $state({ list: null as Friend[] | null });
export async function loadFriends() { const l = await myFriends(); if (l) friendList.list = l; }
export type FriendProfile = { uid: string; name: string; code: string; title: string | null; frame: string | null; avatar: string | null; photo: string | null; upload: string | null; online: boolean; since: string; kinds: number; cards: number; show_cards: string[]; show_weapons: string[] };
/** A friend's profile head; null with the error code in `err` ('friend' = not (any more) a friend). */
export async function friendProfile(uid: string): Promise<{ p: FriendProfile } | { err: string }> {
  const r = await call<FriendProfile[]>('friend_profile', { p_friend: uid }, true);
  return 'err' in r ? r : r.data[0] ? { p: r.data[0] } : { err: 'friend' };
}
/** Week keys with entries for a board, newest first. */
export async function periods(board: BoardId): Promise<string[] | null> { const r = await call<string[]>('periods', { p_board: board }); return 'err' in r ? null : r.data; }
/** null = sent, else the error code ('self', 'target', 'limit', 'login', 'net'). */
export const report = (target: string, reason: string) => plain('report', { p_target: target, p_reason: reason.trim().slice(0, 200) });
export async function isAdmin(): Promise<boolean> { const r = await call<boolean>('is_admin'); return 'data' in r && r.data === true; }
export async function adminReports(): Promise<Report[] | null> { const r = await call<Report[]>('admin_reports'); return 'err' in r ? null : r.data; }
export const ban = (user: string) => plain('ban', { p_user: user });
export const unban = (user: string) => plain('unban', { p_user: user });
export const closeReport = (id: string) => plain('close_report', { p_id: id });

declare global { interface Window { __lastReplay?: { replay: Replay; score: number; day?: number } } }
