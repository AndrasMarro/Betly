import { fileURLToPath } from 'node:url';
// Prüfer-Kern mit gemocktem Client: Fixture ok, manipuliert, fehlender Tag, kein Replay, Tagesbrett.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verifyAll, loadEngine, staleOk, type Client, type Engine, type Run } from '../scripts/verify-runs.ts';
import { encode, decode } from '../src/games/replay.ts';
import { playReplay } from '../src/games/replay/index.ts';

const fx = (n: string) => JSON.parse(readFileSync(new URL(`./replays/${n}.json`, import.meta.url), 'utf8')) as { replay: any; score: number; day?: number };
const hex = async (r: unknown) => '\\x' + Buffer.from(await encode(r as never)).toString('hex');

const calls: any[] = [];
let filter: unknown[] = [];
let verdict: (id: string) => string | null = () => 'verified';
const mock = (runs: Run[]): Client => ({
  from: ((t: string) => (t === 'boards'
    ? { select: async () => ({ data: [{ id: 'ms-easy', timed: true }, { id: 'snake', timed: false }], error: null }) }
    : { select: () => ({ eq: (...e: unknown[]) => ({ is: (...i: unknown[]) => { filter = [e, i]; return { order: () => ({ limit: async () => ({ data: runs, error: null }) }) }; } }) }) })) as Client['from'],
  rpc: async (_f, a) => { calls.push(a); return { data: verdict(a.p_id), error: null }; },
});
const engine: Engine = { decode, playReplay };
const load = async (v: string) => (v === 'gone' || v === '9.5.0' ? null : engine);
const run = async (id: string, f: ReturnType<typeof fx>, o: Partial<Run> = {}): Promise<Run> =>
  ({ id, board: f.replay.board, seed: f.replay.seed, version: f.replay.v, score: f.score, replay: await hex(f.replay), started_at: '2026-12-01T10:00:00Z', ...o });

const snake = fx('snake'), daily = fx('snake-daily');
const bad = structuredClone(snake); bad.replay.inputs = [[0, 0]]; // other moves, same claimed score
const runs = [
  await run('ok', snake),
  await run('bad', snake, { replay: (await run('x', bad)).replay }),
  await run('score', snake, { score: snake.score + 1 }),
  await run('seed', snake, { seed: 5 }),
  await run('stale', { ...snake, replay: { ...snake.replay, v: '9.4.0' } }, { version: '9.5.1' }), // tab from before a release: the recording's own version is checked
  await run('stalegone', { ...snake, replay: { ...snake.replay, v: '9.5.0' } }, { version: '9.5.1' }), // untagged older version
  await run('picked', { ...snake, replay: { ...snake.replay, v: '9.1.0' } }, { version: '9.5.1' }), // too old: picking an old engine
  await run('newer', { ...snake, replay: { ...snake.replay, v: '9.6.0' } }, { version: '9.5.1' }),
  await run('old', snake, { version: 'gone' }),
  await run('none', snake, { replay: null }),
  await run('junk', snake, { replay: '\\x0102' }),
  await run('daily', daily, { board: 'snake-daily', started_at: '2026-12-01T10:00:00Z' }),
];
const n = await verifyAll(mock(runs), load, () => {});
const by = Object.fromEntries(calls.map((c) => [c.p_id, c]));
assert.deepEqual(by.ok, { p_id: 'ok', p_ok: true, p_score: snake.score, p_reason: null });
assert.equal(by.bad.p_ok, false);
assert.equal(by.score.p_ok, false);
assert.equal(by.score.p_reason, 'score');
assert.equal(by.seed.p_reason, 'mismatch');
assert.equal(by.old.p_reason, 'old version');
assert.deepEqual(by.stale, { p_id: 'stale', p_ok: true, p_score: snake.score, p_reason: null }, 'stale tab: checked with the version it was played on');
assert.equal(by.stalegone.p_reason, 'old version', 'recording from an untagged version is not trusted');
assert.equal(by.picked.p_reason, 'mismatch', 'a recording far older than the run cannot choose an old engine');
assert.equal(by.newer.p_reason, 'mismatch', 'a recording newer than the run is not trusted');
assert.ok(staleOk('3.24.2', '3.25.0') && !staleOk('3.25.0', '3.25.0') && !staleOk('2.99.0', '3.0.0') && !staleOk('x', '3.25.0'));
assert.equal(by.none.p_reason, 'no replay');
assert.equal(by.junk.p_reason, 'crash');
assert.equal(by.daily.p_ok, true, 'Tagesbrett mit Zürcher Tag des Starts');
assert.deepEqual(n, { verified: 3, rejected: 9, review: 0 });
assert.deepEqual(filter, [['status', 'pending'], ['reason', null]], 'only pending runs without a reason');

// timed board: the server time is the score, the recording only has to be valid
{
  calls.length = 0;
  const ms = fx('minesweeper');
  await verifyAll(mock([await run('t1', ms, { score: 4 }), await run('t2', ms, { score: ms.score - 10 })]), load, () => {});
  assert.deepEqual(calls[0], { p_id: 't1', p_ok: true, p_score: 4, p_reason: null }, 'stored server score goes to verify_run');
  assert.equal(calls[1].p_reason, 'too_long', 'recording much longer than the server time');
  // a load error leaves those runs pending; the other versions are still checked
  calls.length = 0; const logs: string[] = [];
  await verifyAll(mock([await run('a', snake, { version: 'boom' }), await run('b', snake)]), async (v) => { if (v === 'boom') throw new Error('kaputt'); return engine; }, (l) => logs.push(l));
  assert.deepEqual(calls.map((c) => c.p_id), ['b']);
  assert.ok(logs.some((l) => l.includes('kaputt')));
}

// a 'pending' answer from verify_run counts as review
{
  verdict = (id) => (id === 'ok' ? 'pending' : 'verified');
  const logs: string[] = [];
  const m = await verifyAll(mock([await run('ok', snake), await run('ok2', snake)]), load, (l) => logs.push(l));
  assert.deepEqual(m, { verified: 1, rejected: 0, review: 1 });
  assert.ok(logs.includes('verified 1, rejected 0, review 1'));
  verdict = () => 'verified';
}

// replay feats & kills are forwarded to record_run_feats only when the replay verdict is ok
{
  const rpcCalls: { fn: string; a: any }[] = [];
  const client: Client = {
    from: ((t: string) => (t === 'boards'
      ? { select: async () => ({ data: [{ id: 'tanks-rush', timed: false }], error: null }) }
      : { select: () => ({ eq: () => ({ is: () => ({ order: () => ({ limit: async () => ({ data: [fakeRush, fakeReview, fakeBad], error: null }) }) }) }) }) })) as Client['from'],
    rpc: async (fn, a) => { rpcCalls.push({ fn, a }); return { data: a.p_id === 'rev1' ? 'pending' : 'verified', error: null }; },
  };
  const featEngine: Engine = {
    decode,
    playReplay: (r) => ({ ok: true, score: r.board === 'tanks-rush' ? 1 : 20, feats: r.board === 'tanks-rush' ? ['tanks-feat-boss'] : [], kills: r.board === 'tanks-rush' ? 7 : 0 }),
  };
  const rushFx = { ...snake, replay: { ...snake.replay, board: 'tanks-rush' } };
  const fakeRush = await run('rush1', rushFx, { score: 1 });
  const fakeReview = await run('rev1', rushFx, { score: 1 });
  const fakeBad = await run('bad1', rushFx, { score: 99 }); // score mismatch -> rejected!
  await verifyAll(client, async () => featEngine, () => {});
  assert.deepEqual(rpcCalls, [
    { fn: 'verify_run', a: { p_id: 'rush1', p_ok: true, p_score: 1, p_reason: null } },
    { fn: 'record_run_feats', a: { p_id: 'rush1', p_feats: ['tanks-feat-boss'], p_kills: 7 } },
    { fn: 'verify_run', a: { p_id: 'rev1', p_ok: true, p_score: 1, p_reason: null } },
    { fn: 'record_run_feats', a: { p_id: 'rev1', p_feats: ['tanks-feat-boss'], p_kills: 7 } },
    { fn: 'verify_run', a: { p_id: 'bad1', p_ok: false, p_score: 1, p_reason: 'score' } },
  ]);
}

// the real loader: the current version comes from the checkout, a tag that does not exist gives null
const cur = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const e = await loadEngine(cur);
assert.ok(e && typeof e.playReplay === 'function');
assert.equal(await loadEngine('0.0.0-nope'), null);
// real worktree path with a temporary local tag on HEAD
{
  const { execFileSync } = await import('node:child_process');
  const root = fileURLToPath(new URL('..', import.meta.url));
  execFileSync('git', ['tag', 'v9.9.9', 'HEAD'], { cwd: root });
  try {
    const w = await loadEngine('9.9.9');
    assert.ok(w && typeof w.playReplay === 'function');
    w!.dispose!();
    assert.ok(!execFileSync('git', ['worktree', 'list'], { cwd: root }).toString().includes('betly-verify'), 'worktree removed');
  } finally { execFileSync('git', ['tag', '-d', 'v9.9.9'], { cwd: root }); }
}
console.log('verify-runs checks passed');
