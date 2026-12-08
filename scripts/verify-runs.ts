// Replay-Prüfer: holt 'pending'-Läufe, spielt sie mit der Engine ihrer Version nach und meldet das Urteil per verify_run.
// Aufruf (Node 22):  SUPABASE_SERVICE_KEY=… node --experimental-strip-types scripts/verify-runs.ts
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Replay } from '../src/games/replay.ts';
import { dayKey } from '../src/games/ranks.ts';

type Verdict = { ok: boolean; score: number; reason?: string; feats?: string[]; kills?: number };
export type Engine = { decode(b: Uint8Array): Promise<Replay>; playReplay(r: Replay, day?: number): Verdict; dispose?(): void };
export type Run = { id: string; board: string; seed: number | string; version: string; score: number | null; replay: string | null; started_at: string };
/** The slice of supabase-js that is used (so tests can inject a fake). */
export type Client = {
  from(t: 'runs'): { select(c: string): { eq(c: string, v: string): { is(c: string, v: null): { order(c: string): { limit(n: number): PromiseLike<{ data: Run[] | null; error: unknown }> } } } } };
  from(t: 'boards'): { select(c: string): PromiseLike<{ data: { id: string; timed: boolean }[] | null; error: unknown }> };
  rpc(fn: 'verify_run' | 'record_run_feats', a: { p_id: string; p_ok?: boolean; p_score?: number | null; p_reason?: string | null; p_feats?: string[]; p_kills?: number }): PromiseLike<{ data?: string | null; error: unknown }>;
};

const root = fileURLToPath(new URL('..', import.meta.url));
const URL_DEFAULT = 'https://wcztqzznlunixrdpschq.supabase.co'; // public, same as src/lib/account.svelte.ts

/** A recording from an older tab counts only if its version is older than the one the server stamped, at most STALE_MINORS minor releases back in the same major. */
export const STALE_MINORS = 3;
export function staleOk(rec: string, run: string) {
  const a = rec.split('.').map(Number), b = run.split('.').map(Number);
  if (a.length !== 3 || b.length !== 3 || [...a, ...b].some((x) => !Number.isInteger(x) || x < 0)) return false;
  if (a[0] !== b[0]) return false;
  const older = a[1] < b[1] || (a[1] === b[1] && a[2] < b[2]);
  return older && b[1] - a[1] <= STALE_MINORS;
}

/** PostgREST sends bytea as '\x…' hex. */
const bytes = (s: string) => new Uint8Array(Buffer.from(s.replace(/^\\x/, ''), 'hex'));

/** The Zurich day (YYYYMMDD) of the start, like the server's day_key when the run was opened. */
const dayOf = (startedAt: string) => +dayKey(new Date(startedAt)).replaceAll('-', '');

/** Engine of the checkout (current version) or of the tag v<version> in a temporary worktree. null when there is no such tag or no engine in it; any other failure throws. */
export async function loadEngine(version: string): Promise<Engine | null> {
  const current = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
  let dir = root, tmp = '';
  const dispose = () => { if (tmp) { try { execFileSync('git', ['worktree', 'remove', '--force', dir], { cwd: root, stdio: 'ignore' }); } catch {} rmSync(tmp, { recursive: true, force: true }); } };
  if (version !== current) {
    try { execFileSync('git', ['rev-parse', '-q', '--verify', `refs/tags/v${version}`], { cwd: root, stdio: 'ignore' }); } catch { return null; }
    tmp = mkdtempSync(join(tmpdir(), 'betly-verify-'));
    dir = join(tmp, 'wt');
  }
  let ok = false;
  try {
    if (tmp) execFileSync('git', ['worktree', 'add', '--detach', dir, `v${version}`], { cwd: root, stdio: 'ignore' });
    if (!existsSync(join(dir, 'src/games/replay/index.ts'))) return null; // a version from before replays
    const f = (p: string) => pathToFileURL(join(dir, p)).href;
    const [rp, ix] = await Promise.all([import(f('src/games/replay.ts')), import(f('src/games/replay/index.ts'))]);
    ok = true;
    return { decode: rp.decode, playReplay: ix.playReplay, dispose };
  } finally { if (!ok) dispose(); }
}

/** Checks every pending run without a reason (up to 200; 'review' runs wait for release_run) and reports the verdict. Returns how many were verified, rejected and sent to review. */
export async function verifyAll(client: Client, load: (version: string) => Promise<Engine | null> = loadEngine, log: (s: string) => void = console.log) {
  const { data, error } = await client.from('runs').select('id, board, seed, version, score, replay, started_at').eq('status', 'pending').is('reason', null).order('started_at').limit(200);
  if (error) throw new Error('runs: ' + JSON.stringify(error));
  const timedRes = await client.from('boards').select('id, timed');
  if (timedRes.error) throw new Error('boards: ' + JSON.stringify(timedRes.error));
  const timed = new Set((timedRes.data ?? []).filter((b) => b.timed).map((b) => b.id));
  const byVersion = new Map<string, Run[]>();
  for (const r of data ?? []) byVersion.set(r.version, [...(byVersion.get(r.version) ?? []), r]);
  const n = { verified: 0, rejected: 0, review: 0 };
  const report = async (id: string, ok: boolean, score: number | null, reason: string | null, res?: Verdict) => {
    const { data: status, error } = await client.rpc('verify_run', { p_id: id, p_ok: ok, p_score: score, p_reason: reason });
    if (error) { log(`verify_run ${id}: ${JSON.stringify(error)}`); return; }
    if (ok && res && ((res.feats?.length ?? 0) > 0 || (res.kills ?? 0) > 0)) {
      const fr = await client.rpc('record_run_feats', { p_id: id, p_feats: res.feats ?? [], p_kills: res.kills ?? 0 });
      if (fr.error) log(`record_run_feats ${id}: ${JSON.stringify(fr.error)}`);
    }
    if (status === 'pending') { n.review++; log(`review ${id}`); return; } // outlier: waits for release_run
    if (ok) n.verified++; else { n.rejected++; log(`rejected ${id}: ${reason}`); }
  };
  // A tab that was opened before a release still runs the old client: its recording carries that version, while the server stamped
  // the run with the new one. Such a run is checked with the engine of the version it was played on (if that version is tagged).
  const extra = new Map<string, Promise<Engine | null>>();
  const engineOf = (v: string) => { if (!extra.has(v)) extra.set(v, load(v).catch(() => null)); return extra.get(v)!; };
  for (const [version, runs] of byVersion) {
    let engine: Engine | null;
    try { engine = await load(version); } catch (e) { log(`version ${version}: ${(e as Error).message}, ${runs.length} Läufe bleiben pending`); continue; }
    try {
      for (const run of runs) {
        if (!engine) { await report(run.id, false, null, 'old version'); continue; }
        if (!run.replay) { await report(run.id, false, null, 'no replay'); continue; }
        try {
          const r = await engine.decode(bytes(run.replay));
          if (r.board !== run.board || r.seed !== +run.seed) { await report(run.id, false, null, 'mismatch'); continue; }
          if (r.v !== run.version && !staleOk(r.v, run.version)) { await report(run.id, false, null, 'mismatch'); continue; } // no picking an engine version
          const eng = r.v === run.version ? engine : await engineOf(r.v);
          if (!eng) { await report(run.id, false, null, 'old version'); continue; }
          const res = eng.playReplay(r, run.board === 'snake-daily' ? dayOf(run.started_at) : undefined);
          if (timed.has(run.board)) { // run.score is the server time; the recording only has to be valid and not much longer than that
            if (!res.ok) await report(run.id, false, run.score, res.reason ?? 'replay');
            else if (res.score > (run.score ?? 0) + 5) await report(run.id, false, run.score, 'too_long');
            else await report(run.id, true, run.score, null, res);
          } else if (res.ok && res.score === run.score) await report(run.id, true, res.score, null, res);
          else await report(run.id, false, res.score, res.reason ?? 'score');
        } catch { await report(run.id, false, null, 'crash'); }
      }
    } finally { engine?.dispose?.(); }
  }
  for (const e of extra.values()) (await e)?.dispose?.();
  log(`verified ${n.verified}, rejected ${n.rejected}, review ${n.review}`);
  return n;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!key) { console.error('SUPABASE_SERVICE_KEY fehlt'); process.exit(1); }
  const { createClient } = await import('@supabase/supabase-js');
  await verifyAll(createClient(process.env.SUPABASE_URL || URL_DEFAULT, key, { auth: { persistSession: false } }) as unknown as Client);
}
