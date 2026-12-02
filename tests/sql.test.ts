// SQL checks: the migrations run in an in-memory Postgres (PGlite) behind a small stand-in for Supabase's `auth` schema.
// Run: npm run test:sql
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const dir = new URL('../supabase/migrations/', import.meta.url);

/** A fresh database: the auth stub, then the migrations in order. The 003/004 checks stop before 005 (it turns replay checking on for all boards); `fresh(true)` loads everything. */
async function fresh(all = false): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(readFileSync(new URL('./sql/auth-stub.sql', import.meta.url), 'utf8'));
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql') && (all || n < '005')).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  return db;
}
/** Run `fn` as a signed-in user (uid), as a visitor without login (null) or as the service role ('service'). Role and claim are reset afterwards. */
async function as<T>(db: PGlite, uid: string | null | 'service', fn: () => Promise<T>): Promise<T> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid && uid !== 'service' ? uid : '']);
  await db.exec(`set role ${uid === 'service' ? 'service_role' : uid ? 'authenticated' : 'anon'}`);
  try { return await fn(); } finally { await db.exec(`reset role`); await db.query(`select set_config('request.jwt.claim.sub', '', false)`); }
}
/** Create a user in auth.users (like Supabase does on sign-up) and return the id. */
async function user(db: PGlite, o: { anon?: boolean } = {}): Promise<string> {
  const r = await db.query<{ id: string }>(`insert into auth.users (is_anonymous) values ($1) returning id`, [!!o.anon]);
  return r.rows[0].id;
}

// saves: own rows only
{
  const db = await fresh(); const a = await user(db), b = await user(db);
  await as(db, a, () => db.query(`insert into public.saves (key, data) values ('betly:snake', '{}')`));
  assert.equal((await as(db, b, () => db.query(`select * from public.saves`))).rows.length, 0);
  await assert.rejects(as(db, a, () => db.query(`insert into public.saves (key, data) values ('betly:wallet', '{"balance":-1,"rounds":0}')`)));
}


const q = <T = Record<string, unknown>>(db: PGlite, sql: string, args: unknown[] = []) => db.query<T>(sql, args).then((r) => r.rows);
const one = async <T = Record<string, unknown>>(db: PGlite, sql: string, args: unknown[] = []) => (await q<T>(db, sql, args))[0];

// ---------- profiles ----------
{
  const db = await fresh(); const a = await user(db, { anon: true }), b = await user(db);
  const pa = await one<{ name: string; friend_code: string; guest: boolean }>(db, `select name, friend_code, guest from public.profiles where id = $1`, [a]);
  assert.match(pa.friend_code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.match(pa.name, /^Player-\d{4}$/);
  assert.equal(pa.guest, true);
  assert.equal((await one<{ guest: boolean }>(db, `select guest from public.profiles where id = $1`, [b])).guest, false);
  // an anonymous user that links Google becomes a normal one: the profile follows
  await db.query(`update auth.users set is_anonymous = false where id = $1`, [a]);
  assert.equal((await one<{ guest: boolean }>(db, `select guest from public.profiles where id = $1`, [a])).guest, false);
  // rename: length, characters, blocked words
  await as(db, a, () => db.query(`select public.rename('Al')`));
  assert.equal((await one<{ name: string }>(db, `select name from public.profiles where id = $1`, [a])).name, 'Al');
  for (const bad of ['A', 'xAdminx', '<b>', 'BETLY', 'a'.repeat(21), '   ']) await assert.rejects(as(db, a, () => db.query(`select public.rename($1)`, [bad])), undefined, bad);
  await as(db, a, () => db.query(`select public.rename($1)`, ['Jürgen_2']));
  assert.equal((await one<{ name: string }>(db, `select name from public.profiles where id = $1`, [a])).name, 'Jürgen_2');
  // others can read the name but not change it, and never see the friend code
  assert.equal((await as(db, b, () => q<{ name: string }>(db, `select name from public.profiles where id = $1`, [a])))[0].name, 'Jürgen_2');
  assert.equal((await as(db, null, () => q(db, `select id, name, guest, title from public.profiles`))).length, 2);
  await assert.rejects(as(db, b, () => db.query(`update public.profiles set name = 'Mine' where id = $1`, [a])));
  await assert.rejects(as(db, a, () => db.query(`update public.profiles set banned = false where id = $1`, [a])));
  await assert.rejects(as(db, b, () => db.query(`select friend_code from public.profiles`)));
  await assert.rejects(as(db, b, () => db.query(`select banned from public.profiles`)));
  await assert.rejects(as(db, b, () => db.query(`insert into public.profiles (id, name, friend_code) values (gen_random_uuid(), 'Fake', 'AAAAAA')`)));
  await assert.rejects(as(db, b, () => db.query(`select public.make_profile($1, true)`, [b])));
}
// friend codes: a clash rolls again instead of failing the sign-up
{
  const db = await fresh();
  await db.query(`select setseed(0.5)`); await user(db);
  await db.query(`select setseed(0.5)`); await user(db);
  const codes = await q<{ friend_code: string }>(db, `select friend_code from public.profiles`);
  assert.equal(new Set(codes.map((c) => c.friend_code)).size, 2);
}
// users that existed before the migration get a profile when it runs (and running it twice changes nothing)
{
  const db = new PGlite();
  await db.exec(readFileSync(new URL('./sql/auth-stub.sql', import.meta.url), 'utf8'));
  await db.exec(readFileSync(new URL('001_init.sql', dir), 'utf8'));
  await db.exec(`insert into auth.users (is_anonymous) values (false), (true)`);
  const mig = readFileSync(new URL('003_ranks.sql', dir), 'utf8');
  await db.exec(readFileSync(new URL('002_daily_lotto.sql', dir), 'utf8'));
  await db.exec(mig);
  const before = await q(db, `select * from public.profiles order by id`);
  assert.equal(before.length, 2);
  await db.exec(mig);
  assert.deepEqual(await q(db, `select * from public.profiles order by id`), before);
}

// ---------- runs and best scores ----------
const start = (db: PGlite, uid: string, board: string) => as(db, uid, () => one<{ id: string; seed: string }>(db, `select * from public.start_run($1)`, [board]));
const age = (db: PGlite, id: string, secs: number) => as(db, 'service', () => db.query(`update public.runs set started_at = now() - make_interval(secs => $2) where id = $1`, [id, secs]));
const finish = (db: PGlite, uid: string, id: string, score: number) =>
  as(db, uid, () => one<{ status: string; reason: string | null; rank: number | null }>(db, `select * from public.finish_run($1, $2)`, [id, score]));
/** One verified run of `score` after `secs` seconds. */
async function play(db: PGlite, uid: string, board: string, score: number, secs = 60) {
  const r = await start(db, uid, board); await age(db, r.id, secs);
  return finish(db, uid, r.id, score);
}
const top = (db: PGlite, uid: string | null, board: string, period = 'all') => as(db, uid, () => q<{ rank: number; name: string; score: number; me: boolean }>(db, `select * from public.top_scores($1, $2)`, [board, period]));

{ // keys
  const db = await fresh();
  assert.equal((await one<{ w: string }>(db, `select public.week_key('2026-11-29T23:30:00Z') w`)).w, '2026-W49');
  assert.equal((await one<{ w: string }>(db, `select public.week_key('2027-01-01T12:00:00Z') w`)).w, '2026-W53');
  assert.equal((await one<{ d: string }>(db, `select public.day_key('2026-12-01T23:30:00Z') d`)).d, '2026-12-02');
  assert.equal((await one<{ n: string }>(db, `select count(*)::text n from public.boards`)).n, '23');
}
{ // start_run
  const db = await fresh(); const a = await user(db), b = await user(db);
  await assert.rejects(as(db, null, () => db.query(`select * from public.start_run('tetris')`)), /permission denied/);
  await assert.rejects(as(db, a, () => db.query(`select * from public.start_run('nope')`)), /board/);
  for (let i = 0; i < 120; i++) await start(db, a, 'tetris'); // quick games (snake) can restart every 30 s
  await assert.rejects(start(db, a, 'tetris'), /rate/);
  await start(db, b, 'tetris'); // the limit is per user
  const seeds = await q<{ seed: string }>(db, `select seed from public.runs where board = 'tetris'`);
  for (const { seed } of seeds) assert.ok(+seed >= 1 && +seed <= 2 ** 31 - 1);
  assert.ok(new Set(seeds.map((x) => x.seed)).size > 20, 'random seeds differ');
  // a run that is older than an hour does not count against the limit
  await as(db, 'service', () => db.query(`update public.runs set started_at = now() - interval '2 hours' where user_id = $1`, [a]));
  await start(db, a, 'tetris');
}
{ // daily boards share one seed
  const db = await fresh(); const a = await user(db), b = await user(db);
  const x = await start(db, a, 'snake-daily'), y = await start(db, b, 'snake-daily'), z = await start(db, a, 'snake-daily');
  assert.equal(x.seed, y.seed); assert.equal(x.seed, z.seed);
  assert.ok(+x.seed >= 1 && +x.seed <= 2 ** 31 - 1);
  assert.notEqual(x.seed, (await start(db, a, 'words-daily')).seed);
}
{ // finish_run: twice, foreign, unauthenticated
  const db = await fresh(); const a = await user(db), b = await user(db);
  const r = await start(db, a, 'tetris'); await age(db, r.id, 60);
  await assert.rejects(finish(db, b, r.id, 100)); // somebody else's run
  await assert.rejects(as(db, null, () => db.query(`select * from public.finish_run($1, 100)`, [r.id])), /permission denied/);
  const f1 = await finish(db, a, r.id, 1000);
  assert.deepEqual(f1, { status: 'verified', reason: null, rank: 1 });
  assert.deepEqual(await finish(db, a, r.id, 5), f1); // a repeat (double click, retry after a timeout) returns the saved result
  assert.deepEqual(await finish(db, a, r.id, 999999), f1);
  assert.equal((await one<{ n: string }>(db, `select count(*)::text n from public.best_scores where board = 'tetris' and period = 'all'`)).n, '1');
  assert.equal((await one<{ score: number }>(db, `select score from public.best_scores`)).score, 1000);
}
{ // rejections
  const db = await fresh(); const a = await user(db);
  let r = await start(db, a, 'memory-16-normal'); // no time at all: fewest turns need a minimum duration
  assert.deepEqual(await finish(db, a, r.id, 10), { status: 'rejected', reason: 'too_short', rank: null });
  r = await start(db, a, 'tetris'); // points boards: a quick honest death is fine, the rate limit guards them
  assert.equal((await finish(db, a, r.id, 10)).status, 'verified');
  assert.equal((await play(db, a, 'tetris', 256694401, 3600)).reason, 'too_high');
  assert.equal((await play(db, a, 'tetris', 71304 * 20 + 1, 10)).reason, 'too_fast'); // limit is 71304 * (10 + 5)
  assert.equal((await play(db, a, 'tetris', 71304 * 15, 10)).status, 'verified'); // exactly at the limit is fine
  assert.equal((await play(db, a, 'tetris', -1, 30)).reason, 'too_low');
  assert.equal((await play(db, a, 'memory-16-normal', 7, 30)).reason, 'too_low'); // fewer turns than pairs
  assert.equal((await play(db, a, 'ms-hard', 5, 30)).reason, 'too_short'); // minesweeper hard: at least 40 s
  assert.equal((await play(db, a, 'words-daily', 7, 30)).reason, 'too_high');
  // not on the board, and the replay is kept out of sight
  assert.equal((await one<{ n: string }>(db, `select count(*)::text n from public.best_scores where score in (10, 256694401, -1)`)).n, '0');
  // a run started before the app was updated does not count
  r = await start(db, a, 'g2048'); await age(db, r.id, 60);
  await as(db, 'service', () => db.query(`update public.app_version set v = 'next'`));
  assert.equal((await finish(db, a, r.id, 100)).reason, 'version');
}
{ // best score: only better replaces; weeks and days
  const db = await fresh(); const a = await user(db);
  await play(db, a, 'tetris', 500);
  await play(db, a, 'tetris', 300);
  assert.equal((await top(db, a, 'tetris'))[0].score, 500);
  await play(db, a, 'tetris', 900);
  assert.deepEqual((await top(db, a, 'tetris')).map((x) => x.score), [900]);
  const wk = (await one<{ w: string }>(db, `select public.week_key() w`)).w;
  assert.equal((await top(db, a, 'tetris', wk))[0].score, 900);
  assert.equal((await q(db, `select * from public.best_scores where board = 'tetris'`)).length, 2); // all + this week
  await play(db, a, 'snake-daily', 20);
  const day = (await one<{ d: string }>(db, `select public.day_key() d`)).d;
  assert.equal((await top(db, a, 'snake-daily', day))[0].score, 20);
  assert.equal((await q(db, `select * from public.best_scores where board = 'snake-daily'`)).length, 3); // all + week + day
  // lower is better on asc boards
  const b = await user(db);
  await play(db, a, 'memory-16-normal', 20); await play(db, b, 'memory-16-normal', 12); await play(db, a, 'memory-16-normal', 25);
  const m = await top(db, a, 'memory-16-normal');
  assert.deepEqual(m.map((x) => [x.rank, x.score, x.me]), [[1, 12, false], [2, 20, true]]);
}
{ // minesweeper: the server's clock counts, not the client's value
  const db = await fresh(); const a = await user(db);
  const r = await start(db, a, 'ms-medium'); await age(db, r.id, 100);
  const f = await finish(db, a, r.id, 1);
  assert.equal(f.status, 'verified');
  const sc = (await top(db, a, 'ms-medium'))[0].score;
  assert.ok(sc >= 100 && sc <= 101, 'score is the server time: ' + sc);
}
{ // ties, bans, ranks
  const db = await fresh(); const a = await user(db), b = await user(db), c = await user(db);
  await play(db, a, 'g2048', 5000); await play(db, b, 'g2048', 5000); await play(db, c, 'g2048', 100);
  const t = await top(db, c, 'g2048');
  assert.equal(t.length, 3);
  assert.deepEqual(t.map((x) => [x.rank, x.score, x.me]), [[1, 5000, false], [2, 5000, false], [3, 100, true]]); // the earlier one is ahead, ranks are unique
  const first = (await one<{ name: string }>(db, `select p.name from public.best_scores s join public.profiles p on p.id = s.user_id order by s.achieved_at limit 1`)).name;
  assert.equal(t[0].name, first);
  // same rank for everybody who looks
  assert.deepEqual((await top(db, a, 'g2048')).map((x) => x.rank), [1, 2, 3]);
  assert.deepEqual((await top(db, null, 'g2048')).map((x) => x.me), [false, false, false]);
  assert.deepEqual(await as(db, c, () => q(db, `select * from public.my_rank('g2048', 'all')`)), [{ rank: 3, score: 100 }]);
  assert.deepEqual(await as(db, c, () => q(db, `select * from public.my_rank('tetris', 'all')`)), []);
  // banned players vanish and everybody below moves up
  await as(db, 'service', () => db.query(`update public.profiles set banned = true where id = $1`, [a]));
  assert.deepEqual((await top(db, c, 'g2048')).map((x) => [x.rank, x.score]), [[1, 5000], [2, 100]]);
  assert.deepEqual(await as(db, c, () => q(db, `select * from public.my_rank('g2048', 'all')`)), [{ rank: 2, score: 100 }]);
  assert.equal((await q(db, `select * from public.top_scores('g2048', 'all', 1)`)).length, 1);
  // and their profile (name) is no longer readable over REST, not even anonymously
  assert.equal((await as(db, null, () => q(db, `select id from public.profiles where id = $1`, [a]))).length, 0);
  assert.equal((await as(db, c, () => q(db, `select id from public.profiles where id = $1`, [a]))).length, 0);
}
{ // direct access is closed
  const db = await fresh(); const a = await user(db);
  const r = await start(db, a, 'tetris'); await age(db, r.id, 60); await finish(db, a, r.id, 100);
  await assert.rejects(as(db, a, () => db.query(`insert into public.best_scores (board, period, user_id, score, run_id, achieved_at) values ('tetris', 'all', $1, 99999, $2, now())`, [a, r.id])));
  await assert.rejects(as(db, a, () => db.query(`update public.best_scores set score = 99999`)));
  await assert.rejects(as(db, a, () => db.query(`select * from public.best_scores`)));
  await assert.rejects(as(db, a, () => db.query(`insert into public.runs (user_id, board, seed, version) values ($1, 'tetris', 1, 'x')`, [a])));
  await assert.rejects(as(db, a, () => db.query(`update public.runs set score = 99999`)));
  await assert.rejects(as(db, a, () => db.query(`update public.boards set max_score = 2147483647`)));
  await assert.rejects(as(db, a, () => db.query(`select * from public.app_version`)));
  await assert.rejects(as(db, a, () => db.query(`select replay from public.runs`))); // the replay is for the checker only
  await assert.rejects(as(db, a, () => db.query(`select * from public.runs`)));
  assert.equal((await as(db, a, () => q(db, `select id, board, status from public.runs`))).length, 1);
  const b = await user(db);
  assert.equal((await as(db, b, () => q(db, `select id from public.runs`))).length, 0); // other people's runs are invisible
  assert.equal((await as(db, null, () => q(db, `select * from public.boards`))).length, 23); // the board list is public
  // helpers are not callable from outside, nor is finishing without a login
  await assert.rejects(as(db, a, () => db.query(`select * from public.board_rank('tetris', 'all', $1)`, [a])));
  await assert.rejects(as(db, null, () => db.query(`select * from public.start_run('tetris')`)), /permission denied/);
  await assert.rejects(as(db, null, () => db.query(`select * from public.my_rank('tetris', 'all')`)), /permission denied/);
  await assert.rejects(as(db, null, () => db.query(`select public.rename('Nobody')`)), /permission denied/);
  assert.equal((await as(db, null, () => q(db, `select * from public.top_scores('tetris', 'all')`))).length, 1); // anyone may look at the lists
  // the replay column stays empty without a replay and the service role can read it
  assert.equal((await as(db, 'service', () => q(db, `select replay from public.runs`))).length, 1);
}
// 003 can be run again at any time
{
  const db = await fresh(); const a = await user(db);
  await play(db, a, 'tetris', 123);
  await db.exec(readFileSync(new URL('003_ranks.sql', dir), 'utf8'));
  assert.equal((await top(db, a, 'tetris'))[0].score, 123);
}

// ---------- 004: Replay-Prüfung ----------
{
  const db = await fresh(); const a = await user(db), b = await user(db);
  await db.exec(`update public.boards set verify = 'replay' where id in ('tetris', 'snake-daily')`);
  const pending = async (uid: string, board: string, score: number) => {
    const r = await start(db, uid, board); await age(db, r.id, 60);
    assert.equal((await finish(db, uid, r.id, score)).status, 'pending');
    return r.id;
  };
  const verify = (id: string, ok: boolean, score: number | null, reason: string | null = null) =>
    as(db, 'service', async () => (await one<{ v: string }>(db, `select public.verify_run($1, $2, $3, $4) v`, [id, ok, score, reason])).v);
  // pending runs are not on the list yet; a wrong user or a visitor may not verify
  const r1 = await pending(a, 'tetris', 500);
  assert.equal((await top(db, a, 'tetris')).length, 0);
  await assert.rejects(as(db, a, () => db.query(`select public.verify_run($1, true, 500, null)`, [r1])), /permission denied/);
  await assert.rejects(as(db, b, () => db.query(`select public.verify_run($1, true, 500, null)`, [r1])), /permission denied/);
  await assert.rejects(as(db, null, () => db.query(`select public.verify_run($1, true, 500, null)`, [r1])), /permission denied/);
  await assert.rejects(as(db, a, () => db.query(`select public.record_best($1)`, [r1])), /permission denied/);
  await assert.rejects(as(db, 'service', () => db.query(`select public.verify_run(gen_random_uuid(), true, 1, null)`)), /run/);
  // ok: verified, best score with the finish time (the check comes later)
  await as(db, 'service', () => db.query(`update public.runs set finished_at = '2026-01-04T10:00:00Z' where id = $1`, [r1]));
  assert.equal(await verify(r1, true, 500), 'verified');
  const bs = await q<{ period: string; score: number; achieved_at: Date }>(db, `select period, score, achieved_at from public.best_scores where user_id = $1 order by period`, [a]);
  assert.deepEqual(bs.map((x) => x.period), ['2026-W01', 'all']);
  assert.ok(bs.every((x) => x.score === 500 && x.achieved_at.toISOString() === '2026-01-04T10:00:00.000Z'));
  assert.equal((await top(db, a, 'tetris'))[0].score, 500);
  // a second call changes nothing, not even with another verdict
  assert.equal(await verify(r1, false, 1, 'x'), 'verified');
  assert.equal((await one<{ reason: string | null }>(db, `select reason from public.runs where id = $1`, [r1])).reason, null);
  assert.equal((await top(db, a, 'tetris'))[0].score, 500);
  // wrong score: rejected 'score', no entry
  const r2 = await pending(b, 'tetris', 900);
  assert.equal(await verify(r2, true, 800), 'rejected');
  assert.equal((await one<{ reason: string }>(db, `select reason from public.runs where id = $1`, [r2])).reason, 'score');
  assert.equal((await top(db, a, 'tetris')).length, 1);
  // not ok: the reason is kept
  const r3 = await pending(b, 'tetris', 900);
  assert.equal(await verify(r3, false, null, 'old version'), 'rejected');
  assert.equal((await one<{ reason: string }>(db, `select reason from public.runs where id = $1`, [r3])).reason, 'old version');
  // a worse verified run does not replace a better one; a daily board also gets the day key
  const r4 = await pending(a, 'tetris', 300);
  assert.equal(await verify(r4, true, 300), 'verified');
  assert.equal((await top(db, a, 'tetris'))[0].score, 500);
  const r5 = await pending(a, 'snake-daily', 10);
  assert.equal(await verify(r5, true, 10), 'verified');
  assert.equal((await q(db, `select 1 from public.best_scores where board = 'snake-daily'`)).length, 3);
  // runs that are not pending stay as they are
  const r6 = await play(db, b, 'snake', 7); void r6;
  const open = await start(db, b, 'tetris');
  assert.equal(await verify(open.id, true, 1), 'open');
  const done = (await q<{ id: string }>(db, `select id from public.runs where board = 'snake'`))[0].id;
  assert.equal(await verify(done, false, null, 'x'), 'verified');
  // finish_run of a plausible board still ranks at once (week key from finished_at = now here)
  assert.equal((await top(db, b, 'snake'))[0].score, 7);
  assert.equal((await q(db, `select 1 from public.best_scores where board = 'snake' and period = public.week_key()`)).length, 1);
}
// set_app_version: only the service role
{
  const db = await fresh(); const a = await user(db);
  await assert.rejects(as(db, a, () => db.query(`select public.set_app_version('9.9.9')`)), /permission denied/);
  await assert.rejects(as(db, null, () => db.query(`select public.set_app_version('9.9.9')`)), /permission denied/);
  await as(db, 'service', () => db.query(`select public.set_app_version('9.9.9')`));
  await as(db, 'service', () => db.query(`select public.set_app_version('9.9.9')`));
  assert.deepEqual(await q(db, `select v from public.app_version`), [{ v: '9.9.9' }]);
  await assert.rejects(as(db, 'service', () => db.query(`select public.set_app_version(' ')`)), /version/);
}
// 004 can be run again at any time
{
  const db = await fresh(); const a = await user(db);
  await play(db, a, 'tetris', 123);
  await db.exec(readFileSync(new URL('004_verify.sql', dir), 'utf8'));
  assert.equal((await top(db, a, 'tetris'))[0].score, 123);
}

// ---------- 005: Replay-Prüfung scharf ----------
{
  const db = await fresh(true);
  assert.deepEqual(await q(db, `select id from public.boards where verify <> 'replay'`), [{ id: 'words-daily' }]);
}
{
  const db = await fresh(true); const a = await user(db), b = await user(db), c = await user(db);
  const pending = async (uid: string, board: string, score: number, secs = 60) => {
    const r = await start(db, uid, board); await age(db, r.id, secs);
    assert.equal((await finish(db, uid, r.id, score)).status, 'pending');
    return r.id;
  };
  const verify = (id: string, score: number) => as(db, 'service', async () => (await one<{ v: string }>(db, `select public.verify_run($1, true, $2, null) v`, [id, score])).v);
  const release = (id: string, ok: boolean) => as(db, 'service', async () => (await one<{ v: string }>(db, `select public.release_run($1, $2) v`, [id, ok])).v);
  const row = (id: string) => one<{ status: string; reason: string | null }>(db, `select status, reason from public.runs where id = $1`, [id]);
  const best = (uid: string, board: string) => q<{ score: number }>(db, `select score from public.best_scores where user_id = $1 and board = $2 and period = 'all'`, [uid, board]);
  // without other players there is no alarm
  assert.equal(await verify(await pending(a, 'g2048', 100), 100), 'verified');
  assert.equal(await verify(await pending(a, 'memory-16-normal', 100), 100), 'verified');
  // desc: more than twice the best of the others
  const hi = await pending(b, 'g2048', 201);
  assert.equal(await verify(hi, 201), 'pending');
  assert.deepEqual(await row(hi), { status: 'pending', reason: 'review' });
  assert.equal((await best(b, 'g2048')).length, 0);
  assert.equal(await verify(hi, 201), 'pending', 'a review run is not judged again');
  assert.deepEqual(await row(hi), { status: 'pending', reason: 'review' });
  assert.equal(await verify(await pending(b, 'g2048', 200), 200), 'verified', 'exactly twice is fine');
  // asc: less than half of the best of the others
  const lo = await pending(b, 'memory-16-normal', 49);
  assert.equal(await verify(lo, 49), 'pending');
  assert.equal((await row(lo)).reason, 'review');
  assert.equal(await verify(await pending(b, 'memory-16-normal', 50), 50), 'verified');
  // a banned leader does not count
  assert.equal(await verify(await pending(a, 'tetris', 100), 100), 'verified');
  await as(db, 'service', () => db.query(`update public.profiles set banned = true where id = $1`, [a]));
  assert.equal(await verify(await pending(c, 'tetris', 5000), 5000), 'verified');
  // release_run: only the service role
  for (const who of [a, b, null]) await assert.rejects(as(db, who, () => db.query(`select public.release_run($1, true)`, [hi])), /permission denied/);
  await assert.rejects(as(db, 'service', () => db.query(`select public.release_run(gen_random_uuid(), true)`)), /run/);
  assert.equal(await release(hi, false), 'rejected');
  assert.deepEqual(await row(hi), { status: 'rejected', reason: 'review' });
  assert.equal(await release(hi, true), 'rejected', 'a second call changes nothing');
  assert.equal(await release(lo, true), 'verified');
  assert.deepEqual(await row(lo), { status: 'verified', reason: null });
  assert.deepEqual(await best(b, 'memory-16-normal'), [{ score: 49 }]);
  const plain = await pending(b, 'tetris', 10); // pending without review stays untouched
  assert.equal(await release(plain, true), 'pending');
  assert.deepEqual(await row(plain), { status: 'pending', reason: null });
  // purge_replays
  const old = await pending(b, 'snake', 5), young = await pending(b, 'snake', 6), oldPending = await pending(b, 'snake', 7);
  await as(db, 'service', () => db.query(`update public.runs set replay = '\x0102' where id in ($1, $2, $3)`, [old, young, oldPending]));
  await verify(old, 5); await verify(young, 6);
  await as(db, 'service', () => db.query(`update public.runs set finished_at = now() - interval '31 days' where id in ($1, $2)`, [old, oldPending]));
  for (const who of [a, null]) await assert.rejects(as(db, who, () => db.query(`select public.purge_replays()`)), /permission denied/);
  const has = (id: string) => one<{ n: boolean }>(db, `select replay is not null n from public.runs where id = $1`, [id]).then((x) => x.n);
  assert.equal(await as(db, 'service', async () => (await one<{ n: number }>(db, `select public.purge_replays() n`)).n), 1);
  assert.deepEqual([await has(old), await has(young), await has(oldPending)], [false, true, true]);
  assert.equal(await as(db, 'service', async () => (await one<{ n: number }>(db, `select public.purge_replays() n`)).n), 0);
}
// 005: verdicts of verify_run, own best, top = 0
{
  const db = await fresh(true); const a = await user(db), b = await user(db);
  const pending = async (uid: string, board: string, score: number) => {
    const r = await start(db, uid, board); await age(db, r.id, 60);
    assert.equal((await finish(db, uid, r.id, score)).status, 'pending');
    return r.id;
  };
  const vr = (id: string, ok: boolean, score: number | null, reason: string | null = null) =>
    as(db, 'service', async () => (await one<{ v: string }>(db, `select public.verify_run($1, $2, $3, $4) v`, [id, ok, score, reason])).v);
  const row = (id: string) => one<{ status: string; reason: string | null }>(db, `select status, reason from public.runs where id = $1`, [id]);
  // rejections
  const x1 = await pending(a, 'snake', 10), x2 = await pending(a, 'snake', 10), x3 = await pending(a, 'snake', 10);
  assert.equal(await vr(x1, false, null, 'old version'), 'rejected');
  assert.deepEqual(await row(x1), { status: 'rejected', reason: 'old version' });
  assert.equal(await vr(x2, false, null), 'rejected');
  assert.equal((await row(x2)).reason, 'replay');
  assert.equal(await vr(x3, true, 11), 'rejected');
  assert.equal((await row(x3)).reason, 'score');
  assert.equal((await q(db, `select 1 from public.best_scores where board = 'snake'`)).length, 0);
  const x4 = await pending(a, 'snake', 10);
  for (const who of [a, b, null]) await assert.rejects(as(db, who, () => db.query(`select public.verify_run($1, true, 10, null)`, [x4])), /permission denied/);
  await assert.rejects(as(db, 'service', () => db.query(`select public.verify_run(gen_random_uuid(), true, 1, null)`)), /run/);
  assert.equal(await vr(x4, true, 10), 'verified');
  assert.equal(await vr(x4, false, null, 'x'), 'verified');
  assert.deepEqual(await row(x4), { status: 'verified', reason: null });
  // own best does not count: A at 300, B at 200 -> A's 400 is fine, 401 is more than twice B's 200
  assert.equal(await vr(await pending(a, 'crossy', 300), true, 300), 'verified');
  assert.equal(await vr(await pending(b, 'crossy', 200), true, 200), 'verified');
  assert.equal(await vr(await pending(a, 'crossy', 400), true, 400), 'verified');
  const c401 = await pending(a, 'crossy', 401);
  assert.equal(await vr(c401, true, 401), 'pending');
  assert.equal((await row(c401)).reason, 'review');
  // alone on a board, doubling is fine
  assert.equal(await vr(await pending(a, 'g2048', 100), true, 100), 'verified');
  assert.equal(await vr(await pending(a, 'g2048', 300), true, 300), 'verified');
  // top = 0: no alarm
  assert.equal(await vr(await pending(b, 'tetris', 0), true, 0), 'verified');
  assert.equal(await vr(await pending(a, 'tetris', 500), true, 500), 'verified');
}
// 005 can be run again at any time
{
  const db = await fresh(true); const a = await user(db);
  await db.exec(readFileSync(new URL('005_replay.sql', dir), 'utf8'));
  assert.deepEqual(await q(db, `select id from public.boards where verify <> 'replay'`), [{ id: 'words-daily' }]);
  void a;
}

// ---------- 006: Freunde, Wochen-Archiv, Moderation ----------
/** A finished run and its all-time best, written directly (the replay check would keep real runs pending). */
async function best(db: PGlite, uid: string, score: number) {
  const r = await one<{ id: string }>(db, `insert into public.runs (user_id, board, seed, version, status, score, finished_at) values ($1, 'g2048', 1, 'x', 'verified', $2, now()) returning id`, [uid, score]);
  await db.query(`insert into public.best_scores (board, period, user_id, score, run_id, achieved_at) values ('g2048', 'all', $1, $2, $3, now())`, [uid, score, r.id]);
}
{
  const db = await fresh(true); const a = await user(db), b = await user(db), c = await user(db);
  const code = (u: string) => as(db, u, async () => (await one<{ c: string }>(db, `select public.my_friend_code() c`)).c);
  const add = (u: string, c: string) => as(db, u, async () => (await one<{ r: string }>(db, `select public.add_friend($1) r`, [c])).r);
  const fr = (u: string) => as(db, u, () => q<{ id: string; uid: string; state: string }>(db, `select * from public.my_friends()`));
  const call = (u: string | null, sql: string, args: unknown[] = []) => as(db, u, () => db.query(sql, args));
  // request, own code, unknown code, repeat
  assert.equal(await add(a, ` ${(await code(b)).toLowerCase()} `), 'sent');
  await assert.rejects(add(a, await code(a)), /self/);
  await assert.rejects(add(a, 'ZZZZZZ'), /code/);
  assert.equal(await add(a, await code(b)), 'already');
  assert.deepEqual((await fr(a)).map((f) => f.state), ['outgoing']);
  assert.deepEqual((await fr(b)).map((f) => f.state), ['incoming']);
  assert.equal((await fr(b) as unknown as { code: string }[])[0].code, await code(a), 'my_friends liefert den Tag-Code (008)');
  const id = (await fr(b))[0].id;
  // a stranger and the sender cannot accept; the receiver can
  await assert.rejects(call(c, `select public.accept_friend($1)`, [id]), /friend/);
  await assert.rejects(call(a, `select public.accept_friend($1)`, [id]), /friend/);
  // the list shows only me and accepted friends, not open requests
  await best(db, a, 100); await best(db, b, 50); await best(db, c, 200);
  const fl = (u: string | null) => as(db, u, () => q<{ rank: number; uid: string }>(db, `select rank, uid from public.top_scores('g2048', 'all', 10, 'friends')`));
  assert.deepEqual((await fl(a)).map((r) => r.uid), [a]); // b has not accepted yet
  await call(b, `select public.accept_friend($1)`, [id]);
  assert.deepEqual(await fl(a), [{ rank: 1, uid: a }, { rank: 2, uid: b }]); // c is not a friend, ranks inside the set
  assert.deepEqual((await fl(null)), []);
  assert.equal((await as(db, null, () => q(db, `select * from public.top_scores('g2048', 'all', 10)`))).length, 3);
  await assert.rejects(call(a, `select * from public.top_scores('g2048', 'all', 10, 'x')`), /scope/);
  // counter-request accepts; a stranger cannot remove; both sides can
  assert.equal(await add(c, await code(a)), 'sent');
  assert.equal(await add(a, await code(c)), 'accepted');
  const cid = (await fr(c))[0].id;
  await assert.rejects(call(b, `select public.remove_friend($1)`, [cid]), /friend/);
  await call(c, `select public.remove_friend($1)`, [cid]);
  assert.equal((await fr(a)).length, 1);
  await call(a, `select public.remove_friend($1)`, [id]);
  assert.equal((await fr(a)).length, 0);
  // no login
  await assert.rejects(call(null, `select public.my_friend_code()`));
  await assert.rejects(call(null, `select * from public.my_friends()`));
  // periods: weeks only, newest first
  await db.exec(`insert into public.best_scores (board, period, user_id, score, run_id, achieved_at)
    select board, p, user_id, score, run_id, achieved_at from public.best_scores, (values ('2026-W01'), ('2026-W20')) v(p) where period = 'all' and user_id = '${a}'`);
  await db.exec(`insert into public.best_scores (board, period, user_id, score, run_id, achieved_at)
    select board, '2026-12-01', user_id, score, run_id, achieved_at from public.best_scores where period = 'all' and user_id = '${a}'`);
  assert.deepEqual((await as(db, null, () => q<{ periods: string }>(db, `select * from public.periods('g2048')`))).map((r) => r.periods), ['2026-W20', '2026-W01']);
}
{
  const db = await fresh(true); const a = await user(db), b = await user(db), c = await user(db);
  const call = (u: string | null, sql: string, args: unknown[] = []) => as(db, u, () => db.query(sql, args));
  // report: self, unknown target, limit of 10 per 24 h
  await assert.rejects(call(a, `select public.report($1, 'x')`, [a]), /self/);
  await assert.rejects(call(a, `select public.report(gen_random_uuid(), 'x')`), /target/);
  for (let i = 0; i < 10; i++) await call(a, `select public.report($1, 'spam')`, [b]);
  await assert.rejects(call(a, `select public.report($1, 'spam')`, [b]), /limit/);
  // moderation is for admins only
  for (const sql of [`select public.ban($1)`, `select public.unban($1)`, `select public.close_report(1)`, `select * from public.admin_reports()`])
    await assert.rejects(call(a, sql, [b].slice(0, sql.includes('$1') ? 1 : 0)), /admin/);
  await assert.rejects(call(null, `select public.ban($1)`, [b]));
  assert.equal((await as(db, a, () => one<{ v: boolean }>(db, `select public.is_admin() v`))).v, false);
  await db.query(`insert into public.admins (user_id) values ($1)`, [c]);
  assert.equal((await as(db, c, () => one<{ v: boolean }>(db, `select public.is_admin() v`))).v, true);
  assert.equal((await call(c, `select * from public.admin_reports()`)).rows.length, 10);
  await call(c, `select public.close_report(1)`);
  assert.equal((await call(c, `select * from public.admin_reports()`)).rows.length, 9);
  // a ban removes the target from the lists
  await best(db, b, 100);
  assert.equal((await top(db, null, 'g2048')).length, 1);
  await call(c, `select public.ban($1)`, [b]);
  assert.equal((await top(db, null, 'g2048')).length, 0);
  await call(c, `select public.unban($1)`, [b]);
  assert.equal((await top(db, null, 'g2048')).length, 1);
  // purge_guests: only old guests without runs; nobody may call it
  const old = await user(db, { anon: true }), withRun = await user(db, { anon: true }), fresh1 = await user(db, { anon: true }), oldReg = await user(db);
  await db.query(`update auth.users set created_at = now() - interval '100 days' where id in ($1, $2, $3)`, [old, withRun, oldReg]);
  await db.query(`insert into public.runs (user_id, board, seed, version) values ($1, 'g2048', 1, 'x')`, [withRun]);
  await assert.rejects(call(a, `select public.purge_guests()`));
  await assert.rejects(call(null, `select public.purge_guests()`));
  assert.equal((await one<{ n: number }>(db, `select public.purge_guests() n`)).n, 1);
  const left = (await q<{ id: string }>(db, `select id from auth.users`)).map((x) => x.id);
  assert.ok(!left.includes(old) && left.includes(withRun) && left.includes(fresh1) && left.includes(oldReg));
}

// ---------- wallet (007) ----------
{
  const db = await fresh(true); const a = await user(db), b = await user(db);
  const call = (u: string | null, sql: string, args: unknown[] = []) => as(db, u, () => db.query(sql, args));
  const bal = async (u: string) => Number((await one<{ balance: string }>(db, `select balance from public.wallets where user_id = $1`, [u])).balance);
  const sum = async (u: string) => Number((await one<{ s: string }>(db, `select coalesce(sum(delta), 0) s from public.ledger where user_id = $1`, [u])).s);
  // start: 10 000 and the ledger adds up
  assert.equal(await bal(a), 10000);
  assert.equal(await sum(a), 10000);
  await db.exec(readFileSync(new URL('007_wallet.sql', dir), 'utf8')); // running it twice changes nothing
  assert.equal(await sum(a), 10000);
  assert.deepEqual((await call(a, `select balance, imported from public.my_wallet()`)).rows, [{ balance: '10000.00', imported: false }]);
  // nobody without a login, no direct access to the tables
  await assert.rejects(call(null, `select * from public.my_wallet()`));
  await assert.rejects(call(null, `select public.bet('roulette', 5)`));
  await assert.rejects(call(a, `select * from public.wallets`));
  await assert.rejects(call(a, `update public.wallets set balance = 99999999`));
  await assert.rejects(call(a, `select * from public.ledger`));
  for (const f of ['expire_rounds', 'audit_ledger']) await assert.rejects(call(a, `select public.${f}()`), undefined, f);
  // bet: limits and rounding
  await assert.rejects(call(a, `select public.bet('roulette', 10001)`), /funds/);
  await assert.rejects(call(a, `select public.bet('roulette', 0.99)`), /amount/);
  await assert.rejects(call(a, `select public.bet('roulette', -5)`), /amount/);
  await assert.rejects(call(a, `select public.bet('nope', 5)`), /game/);
  assert.equal(Number((await call(a, `select public.bet('roulette', 100.004) b`)).rows[0].b), 9900);
  // pay: at most staked * max_mult (roulette 36), casino needs a round
  await assert.rejects(call(a, `select * from public.pay('roulette', 3601)`), /payout/);
  await assert.rejects(call(a, `select * from public.pay('roulette', -1)`), /amount/);
  await assert.rejects(call(a, `select * from public.pay('slots', 1)`), /round/);
  assert.deepEqual((await call(a, `select * from public.pay('roulette', 3600)`)).rows, [{ paid: '3600.00', balance: '13500.00' }]);
  await assert.rejects(call(a, `select * from public.pay('roulette', 1)`), /payout/);
  assert.equal(await sum(a), await bal(a));
  // skill pays without a stake up to free_max, then the hourly window (6000 net) clamps
  assert.equal((await call(a, `select * from public.pay('tanks', 6000)`)).rows[0].paid, '6000.00');
  assert.equal((await call(a, `select * from public.pay('snake', 100)`)).rows[0].paid, '0.00');
  await assert.rejects(call(a, `select * from public.pay('snake', 6001)`), /payout/);
  assert.equal(await sum(a), await bal(a));
  // an idle round is closed by expire_rounds, and a late pay needs a new round
  await db.query(`update public.rounds set last_at = now() - interval '31 minutes' where user_id = $1 and game = 'roulette'`, [a]);
  await assert.rejects(call(a, `select * from public.pay('roulette', 1)`), /payout|round/);
  assert.equal((await one<{ n: number }>(db, `select public.expire_rounds() n`)).n, 1);
  assert.equal((await one<{ status: string }>(db, `select status from public.rounds where user_id = $1 and game = 'roulette'`, [a])).status, 'closed');
  assert.equal((await one<{ n: number }>(db, `select public.expire_rounds() n`)).n, 0);
  // bonus: 1 000 every 15 minutes by the server clock
  const before = await bal(b);
  assert.equal((await call(b, `select balance from public.claim_bonus()`)).rows[0].balance, String((before + 1000).toFixed(2)));
  await assert.rejects(call(b, `select * from public.claim_bonus()`), /early/);
  assert.equal(await bal(b), before + 1000);
  await db.query(`update public.wallets set last_bonus = now() - interval '16 minutes' where user_id = $1`, [b]);
  await call(b, `select * from public.claim_bonus()`);
  assert.equal(await sum(b), await bal(b));
  // rate: at most 120 bets per minute
  const c = await user(db);
  for (let i = 0; i < 120; i++) await call(c, `select public.bet('dice', 1)`);
  await assert.rejects(call(c, `select public.bet('dice', 1)`), /rate/);
  // import: the client value is ignored (009); only an old server save counts, once, clamped to 1 000 000
  const h = await user(db);
  assert.equal(Number((await call(h, `select public.import_wallet(1000000) v`)).rows[0].v), 10000);
  assert.equal(await sum(h), 10000);
  const d = await user(db);
  await db.exec(`set session_replication_role = replica`);
  await db.query(`insert into public.saves (user_id, key, data) values ($1, 'betly:wallet', '{"balance":5000000}')`, [d]);
  await db.exec(`set session_replication_role = origin`);
  assert.equal(Number((await call(d, `select public.import_wallet(5000000) v`)).rows[0].v), 1000000);
  assert.equal(Number((await call(d, `select public.import_wallet(50) v`)).rows[0].v), 1000000);
  assert.equal(await bal(d), 1000000);
  assert.equal(await sum(d), 1000000);
  const e = await user(db);
  await call(e, `select public.bet('dice', 1)`);
  assert.equal(Number((await call(e, `select public.import_wallet(900000) v`)).rows[0].v), 9999);
  // betly:wallet in saves is ignored
  await call(e, `insert into public.saves (key, data) values ('betly:wallet', '{"balance":99999,"rounds":1}')`);
  assert.equal((await q(db, `select * from public.saves where key = 'betly:wallet' and user_id = '${e}'`)).length, 0);
  await call(e, `insert into public.saves (key, data) values ('betly:snake', '{}')`);
  assert.equal((await q(db, `select * from public.saves where key = 'betly:snake'`)).length, 1);
  // the balance can never go below 0 or above 100 million, whatever the code does
  await assert.rejects(db.query(`update public.wallets set balance = -0.01 where user_id = $1`, [a]));
  await assert.rejects(db.query(`update public.wallets set balance = 100000000.01 where user_id = $1`, [a]));
  // daily lotto: once, prize by rank (5 + lucky = 20 000)
  const f = await user(db), g = await user(db);
  await call(f, `insert into public.lotto_tickets (day, pid, name, nums, lucky) values (public.lotto_day(), 'device-0001', 'F', '{1,2,3,4,5,40}', 3)`);
  await db.query(`update public.lotto_tickets set day = day - 1`);
  const day = (await one<{ d: string }>(db, `select (public.lotto_day() - 1)::text d`)).d;
  await assert.rejects(call(f, `select public.claim_daily_lotto($1)`, [day]), /draw/);
  await db.query(`insert into public.lotto_draws (day, nums, lucky) values ($1, '{1,2,3,4,5,6}', 3)`, [day]);
  await assert.rejects(call(g, `select public.claim_daily_lotto($1)`, [day]), /ticket/);
  await assert.rejects(call(null, `select public.claim_daily_lotto($1)`, [day]));
  assert.equal(Number((await call(f, `select public.claim_daily_lotto($1) v`, [day])).rows[0].v), 20000);
  assert.equal(Number((await call(f, `select public.claim_daily_lotto($1) v`, [day])).rows[0].v), 0);
  assert.equal(await bal(f), 30000);
  assert.equal(await sum(f), 30000);
  // audit: a tampered balance shows up, a clean ledger does not
  assert.equal((await one<{ n: number }>(db, `select public.audit_ledger() n`)).n, 0);
  await db.query(`update public.wallets set balance = balance + 5 where user_id = $1`, [g]);
  assert.equal((await one<{ n: number }>(db, `select public.audit_ledger() n`)).n, 1);
  assert.equal((await one<{ user_id: string }>(db, `select user_id from public.audit_log`)).user_id, g);
}

// ---------- cards (009) ----------
{
  const db = await fresh(true); const a = await user(db), b = await user(db);
  const call = (u: string | null, sql: string, args: unknown[] = []) => as(db, u, () => db.query(sql, args));
  const bal = async (u: string) => Number((await one<{ balance: string }>(db, `select balance from public.wallets where user_id = $1`, [u])).balance);
  const sum = async (u: string) => Number((await one<{ s: string }>(db, `select coalesce(sum(delta), 0) s from public.ledger where user_id = $1`, [u])).s);
  const give = (u: string, n: number) => db.query(`update public.wallets set balance = balance + $2 where user_id = $1`, [u, n]).then(() => db.query(`insert into public.ledger (user_id, delta, reason) values ($1, $2, 'bonus')`, [u, n]));
  type Res = { cards: string[]; new: boolean[]; balance: number; pity: number; dust: number };
  const open = async (u: string, pack = 'basis', req: string = crypto.randomUUID()) => (await call(u, `select public.open_pack($1, $2) r`, [pack, req])).rows[0] as { r: Res };
  const rar = new Map((await q<{ id: string; rarity: number }>(db, `select id, rarity from public.cards`)).map((c) => [c.id, c.rarity]));
  await db.exec(readFileSync(new URL('009_cards.sql', dir), 'utf8')); // running it twice changes nothing
  assert.equal(rar.size, 86);
  assert.equal((await one<{ n: string }>(db, `select count(*)::text n from public.cards`)).n, '86');
  // catalogue and packs are public; odds of every slot add up to 1
  assert.equal((await as(db, null, () => q(db, `select * from public.cards`))).length, 86);
  const packs = await as(db, null, () => q<{ id: string; odds: Record<string, number>[] }>(db, `select id, odds from public.packs`));
  assert.equal(packs.length, 2);
  for (const p of packs) { assert.equal(p.odds.length, 5); for (const s of p.odds) assert.ok(Math.abs(Object.values(s).reduce((x, y) => x + y, 0) - 1) < 1e-9); }
  await assert.rejects(call(a, `insert into public.cards (id, series, number, rarity, grp) values ('x', 1, 99, 0, 'tank')`)); // number > 80 must be gold
  await assert.rejects(call(a, `update public.packs set price = 1`));
  // not for anon, not for strangers' data, no direct writes
  await assert.rejects(call(null, `select public.open_pack('basis', gen_random_uuid())`), /permission denied/);
  for (const f of [`disenchant('tank-hunter', 1)`, `disenchant_dupes(1)`, `craft('tank-hunter')`, `card_rnd()`]) await assert.rejects(call(null, `select public.${f}`), undefined, f);
  await assert.rejects(call(a, `select public.card_rnd()`));
  await assert.rejects(call(null, `select * from public.inventory`));
  await assert.rejects(call(a, `insert into public.inventory (user_id, card_id, qty) values ($1, 'tank-hunter', 5)`, [a]));
  await assert.rejects(call(a, `update public.dust set amount = 99999`));
  await assert.rejects(call(a, `select public.open_pack('nope', gen_random_uuid())`), /pack/);
  // too little credit: nothing booked
  await db.query(`update public.wallets set balance = 2499 where user_id = $1`, [b]);
  await db.query(`insert into public.ledger (user_id, delta, reason) values ($1, -7501, 'stake')`, [b]);
  await assert.rejects(call(b, `select public.open_pack('basis', gen_random_uuid())`), /funds/);
  assert.equal(await bal(b), 2499); assert.equal((await q(db, `select * from public.pack_opens where user_id = $1`, [b])).length, 0);
  assert.equal((await q(db, `select * from public.dust where user_id = $1`, [b])).length, 0);
  // the same request twice: one pack, one ledger line, same answer
  await give(a, 50000000);
  const req = crypto.randomUUID();
  const r1 = await open(a, 'basis', req), r2 = await open(a, 'basis', req);
  assert.deepEqual(r2, r1);
  assert.equal((await q(db, `select * from public.pack_opens where user_id = $1`, [a])).length, 1);
  assert.equal((await q(db, `select * from public.ledger where user_id = $1 and reason = 'pack'`, [a])).length, 1);
  assert.equal(await bal(a), 10000 + 50000000 - 2500);
  await assert.rejects(call(b, `select public.open_pack('basis', $1)`, [req])); // somebody else's request id is no replay
  // odds over 2 000 basic packs (a pack costs 2 500, so top up as we go; the rate limit is 20 per minute, so age the history)
  let packsN = 1, hits = 0, gold = 0, unc4 = 0, atLeastUnc = 0;
  const stat = (r: Res) => {
    const t = r.cards.map((c) => rar.get(c)!);
    assert.deepEqual(t.slice(0, 3), [0, 0, 0]);
    if (t[3] === 1) unc4++; else assert.equal(t[3], 2);
    if (t[4] >= 3) hits++; if (t[4] === 4) gold++;
    if (t.some((x) => x >= 1)) atLeastUnc++;
    if (r.new.length !== 5) assert.fail('new flags');
  };
  stat(r1.r);
  for (; packsN < 2000; packsN++) {
    if (packsN % 20 === 0) await db.query(`update public.pack_opens set created_at = now() - interval '2 minutes'`);
    stat((await open(a)).r);
  }
  const pct = (n: number) => (n / packsN) * 100;
  assert.ok(Math.abs(pct(unc4) - 90) <= 3, `slot 4 uncommon ${pct(unc4)}`);
  assert.ok(Math.abs(pct(hits) - 15) <= 3, `hit slot 3+ ${pct(hits)}`); // 12 % ultra + 3 % gold, a little more from pity
  assert.ok(pct(gold) >= 1 && pct(gold) <= 5, `gold ${pct(gold)}`);
  assert.equal(atLeastUnc, packsN, 'every pack has an uncommon or better');
  assert.equal(await sum(a), await bal(a));
  assert.equal(Number((await one<{ n: string }>(db, `select count(*)::text n from public.ledger where user_id = $1 and reason = 'pack'`, [a])).n), packsN);
  // rate: more than 20 packs a minute
  const c = await user(db); await give(c, 100000);
  for (let i = 0; i < 20; i++) await open(c);
  await assert.rejects(call(c, `select public.open_pack('basis', gen_random_uuid())`), /rate/);
  // pity: at 25 the last slot is ultra or better, afterwards 0
  const p = await user(db); await give(p, 100000);
  await db.query(`insert into public.dust (user_id, pity) values ($1, 25)`, [p]);
  const rp = (await open(p)).r;
  assert.ok(rar.get(rp.cards[4])! >= 3); assert.equal(rp.pity, 0);
  assert.equal((await one<{ pity: number }>(db, `select pity from public.dust where user_id = $1`, [p])).pity, 0);
  // pity counts up without a hit and (sammler: ultra or better only in slot 5)
  const pc = await user(db); await give(pc, 1000000);
  let last = 0;
  for (let i = 0; i < 40; i++) {
    const r = (await open(pc)).r; const hit = r.cards.some((x) => rar.get(x)! >= 3);
    assert.equal(r.pity, hit ? 0 : last + 1); assert.ok(r.pity <= 25); last = r.pity;
    await db.query(`update public.pack_opens set created_at = now() - interval '2 minutes'`);
  }
  // new flags: first time true, duplicates false; inventory adds up
  const nw = await user(db); await give(nw, 100000);
  const seen = new Set<string>();
  for (let i = 0; i < 6; i++) {
    const r = (await open(nw)).r;
    r.cards.forEach((id, k) => { assert.equal(r.new[k], !seen.has(id), `new flag for ${id}`); seen.add(id); });
  }
  const inv = await as(db, nw, () => q<{ card_id: string; qty: number }>(db, `select card_id, qty from public.inventory`));
  assert.equal(inv.reduce((s, x) => s + x.qty, 0), 30); assert.equal(inv.length, seen.size);
  // inventory and dust of others are not readable
  assert.equal((await as(db, b, () => q(db, `select * from public.inventory`))).length, 0);
  assert.equal((await as(db, a, () => q(db, `select * from public.inventory`))).every((x) => (x as { user_id: string }).user_id === a), true);
  assert.equal((await as(db, b, () => q(db, `select * from public.pack_opens`))).length, 0);
  // disenchant: more than owned -> qty; locked ones stay; the dust arrives
  const dz = await user(db);
  await db.query(`insert into public.inventory (user_id, card_id, qty, locked) values ($1, 'tank-hunter', 3, 1), ($1, 'rank-hall', 1, 0), ($1, 'place-jackpot', 2, 0)`, [dz]);
  await assert.rejects(call(dz, `select public.disenchant('tank-hunter', 3)`), /qty/);
  await assert.rejects(call(dz, `select public.disenchant('tank-hunter', 0)`), /amount/);
  await assert.rejects(call(dz, `select public.disenchant('tank-dash', 1)`), /qty/);
  await assert.rejects(call(b, `select public.disenchant('place-jackpot', 1)`), /qty/); // not mine
  assert.equal((await call(dz, `select public.disenchant('tank-hunter', 2) v`)).rows[0].v, 10);
  assert.equal((await call(dz, `select public.disenchant('rank-hall', 1) v`)).rows[0].v, 410);
  await assert.rejects(call(dz, `select public.disenchant_dupes(0)`), /keep/);
  await assert.rejects(call(dz, `select public.disenchant_dupes(3)`), /keep/);
  assert.equal((await call(dz, `select public.disenchant_dupes(1) v`)).rows[0].v, 2410); // one place-jackpot (2 000) goes, tank-hunter has only the locked one
  assert.equal((await call(dz, `select public.disenchant_dupes(1) v`)).rows[0].v, 2410); // second call changes nothing
  assert.deepEqual((await q(db, `select card_id, qty, locked from public.inventory where user_id = $1 order by card_id`, [dz])), [
    { card_id: 'place-jackpot', qty: 1, locked: 0 }, { card_id: 'rank-hall', qty: 0, locked: 0 }, { card_id: 'tank-hunter', qty: 1, locked: 1 }]);
  // craft: card unknown -> card, without dust -> dust, too little -> dust, then 8x the value
  await assert.rejects(call(dz, `select public.craft('nope')`), /card/);
  await assert.rejects(call(b, `select public.craft('tank-hunter')`), /dust/);
  await assert.rejects(call(dz, `select public.craft('rank-hall')`), /dust/);
  assert.equal((await call(dz, `select public.craft('tank-dash') v`)).rows[0].v, 2410 - 40);
}

// ---------- trades (010) ----------
{
  const db = await fresh(true);
  const call = (u: string | null, sql: string, args: unknown[] = []) => as(db, u, () => db.query(sql, args));
  const mk = async (opt: { guest?: boolean; young?: boolean } = {}) => {
    const id = await user(db);
    await db.query(`update public.profiles set guest = $2, created_at = now() - interval '${opt.young ? 1 : 10} days' where id = $1`, [id, !!opt.guest]);
    return id;
  };
  const befriend = (x: string, y: string) => db.query(`insert into public.friends (from_id, to_id, accepted) values ($1, $2, true)`, [x, y]);
  const stock = (u: string, card: string, qty: number, locked = 0) => db.query(`insert into public.inventory (user_id, card_id, qty, locked) values ($1, $2, $3, $4) on conflict (user_id, card_id) do update set qty = $3, locked = $4`, [u, card, qty, locked]);
  const inv = async (u: string, card: string) => (await one<{ qty: number; locked: number }>(db, `select qty, locked from public.inventory where user_id = $1 and card_id = $2`, [u, card])) ?? { qty: 0, locked: 0 };
  const total = async (card: string) => Number((await one<{ s: string }>(db, `select coalesce(sum(qty), 0)::text s from public.inventory where card_id = $1`, [card])).s);
  const status = async (id: string) => (await one<{ status: string }>(db, `select status from public.trades where id = $1`, [id])).status;
  const offer = async (u: string, to: string, give: unknown[], take: unknown[]) => ((await call(u, `select public.offer_trade($1, $2, $3) id`, [to, JSON.stringify(give), JSON.stringify(take)])).rows[0] as { id: string }).id;
  const accept = async (u: string, id: string, req: string = crypto.randomUUID()) => ((await call(u, `select public.accept_trade($1, $2) s`, [id, req])).rows[0] as { s: string }).s;
  const it = (card: string, qty = 1) => ({ card, qty });
  await db.exec(readFileSync(new URL('010_trades.sql', dir), 'utf8')); // running it twice changes nothing

  const a = await mk(), b = await mk(), c = await mk(), g = await mk({ guest: true }), y = await mk({ young: true });
  await befriend(a, b); await befriend(a, g); await befriend(y, a); await befriend(b, g);
  await stock(a, 'tank-hunter', 3); await stock(a, 'tank-dash', 1); await stock(b, 'arc-car', 2); await stock(b, 'rank-hall', 1);

  // not for anon, no direct writes, internal helpers closed
  for (const f of [`offer_trade('${a}', '[]', '[]')`, `accept_trade(gen_random_uuid(), gen_random_uuid())`, `decline_trade(gen_random_uuid())`, `cancel_trade(gen_random_uuid())`, `my_trades()`, `friend_album('${a}')`, `trade_status()`, `expire_trades()`]) {
    await assert.rejects(call(null, `select public.${f}`), /permission denied/, f);
  }
  for (const f of [`expire_trades()`, `trade_ok('${a}')`, `trade_items('[]')`]) await assert.rejects(call(a, `select public.${f}`), /permission denied/, f);
  await assert.rejects(call(a, `insert into public.trades (from_user, to_user, give, take) values ($1, $2, '[]', '[]')`, [a, b]));
  await assert.rejects(call(null, `select * from public.trades`));

  // offer: reserves the cards, cannot offer or disenchant them again
  const t1 = await offer(a, b, [it('tank-hunter', 2)], [it('arc-car')]);
  assert.deepEqual(await inv(a, 'tank-hunter'), { qty: 3, locked: 2 });
  await assert.rejects(offer(a, b, [it('tank-hunter', 2)], []), /qty/);
  await assert.rejects(call(a, `select public.disenchant('tank-hunter', 2)`), /qty/);
  assert.deepEqual(await inv(a, 'tank-hunter'), { qty: 3, locked: 2 });
  // strangers: not recipient, not offerer, no friend, no sight
  await assert.rejects(accept(c, t1), /trade/);
  await assert.rejects(accept(a, t1), /trade/);
  await assert.rejects(call(c, `select public.decline_trade($1)`, [t1]), /trade/);
  await assert.rejects(call(b, `select public.cancel_trade($1)`, [t1]), /trade/);
  await assert.rejects(call(a, `select public.decline_trade($1)`, [t1]), /trade/);
  await assert.rejects(accept(b, crypto.randomUUID()), /trade/);
  assert.equal((await call(c, `select * from public.trades`)).rows.length, 0);
  assert.equal((await call(b, `select * from public.trades`)).rows.length, 1);
  assert.equal((await call(a, `select * from public.my_trades()`)).rows.length, 1);
  assert.equal((await call(c, `select * from public.my_trades()`)).rows.length, 0);
  await assert.rejects(call(c, `select * from public.friend_album($1)`, [a]), /friend/);
  assert.deepEqual((await call(b, `select * from public.friend_album($1)`, [a])).rows, [{ card_id: 'tank-dash', qty: 1, free: 1 }, { card_id: 'tank-hunter', qty: 3, free: 1 }]);
  await assert.rejects(offer(a, c, [it('tank-dash')], []), /friend/);
  await assert.rejects(offer(a, a, [it('tank-dash')], []), /self/);
  await assert.rejects(call(null, `select public.offer_trade($1, '[]', '[]')`, [b]));
  // accept: exactly the cards move, sums stay, locks gone; a second accept (same or other request id) changes nothing
  const before = [await total('tank-hunter'), await total('arc-car')];
  const req = crypto.randomUUID();
  assert.equal(await accept(b, t1, req), 'done');
  assert.deepEqual(await inv(a, 'tank-hunter'), { qty: 1, locked: 0 }); assert.deepEqual(await inv(b, 'tank-hunter'), { qty: 2, locked: 0 });
  assert.deepEqual(await inv(a, 'arc-car'), { qty: 1, locked: 0 }); assert.deepEqual(await inv(b, 'arc-car'), { qty: 1, locked: 0 });
  assert.deepEqual([await total('tank-hunter'), await total('arc-car')], before);
  assert.equal(await accept(b, t1, req), 'done');
  await assert.rejects(accept(b, t1), /state/);
  await assert.rejects(call(b, `select public.decline_trade($1)`, [t1]), /state/);
  await assert.rejects(call(a, `select public.cancel_trade($1)`, [t1]), /state/);
  assert.deepEqual(await inv(b, 'tank-hunter'), { qty: 2, locked: 0 });
  assert.deepEqual([await total('tank-hunter'), await total('arc-car')], before);
  // the request id of a finished trade cannot finish another one
  const t1b = await offer(a, b, [it('tank-dash')], []);
  await assert.rejects(accept(b, t1b, req), /state/); assert.equal(await status(t1b), 'open');
  await call(a, `select public.cancel_trade($1)`, [t1b]);

  // decline, cancel and expiry release the reservation
  const t2 = await offer(a, b, [it('tank-hunter')], []);
  assert.equal((await inv(a, 'tank-hunter')).locked, 1);
  await call(b, `select public.decline_trade($1)`, [t2]);
  assert.equal(await status(t2), 'declined'); assert.equal((await inv(a, 'tank-hunter')).locked, 0);
  const t3 = await offer(a, b, [it('tank-hunter')], [it('arc-car')]);
  await call(a, `select public.cancel_trade($1)`, [t3]);
  assert.equal(await status(t3), 'cancelled'); assert.equal((await inv(a, 'tank-hunter')).locked, 0);
  await assert.rejects(call(a, `select public.cancel_trade($1)`, [t3]), /state/);
  const t4 = await offer(a, b, [it('tank-hunter')], []);
  await db.query(`update public.trades set expires_at = now() - interval '1 hour' where id = $1`, [t4]);
  assert.equal(((await call(b, `select status from public.my_trades()`)).rows[0] as { status: string }).status, 'expired');
  assert.equal((await one<{ n: number }>(db, `select public.expire_trades() n`)).n, 1);
  assert.equal(await status(t4), 'expired'); assert.equal((await inv(a, 'tank-hunter')).locked, 0);
  assert.equal((await one<{ n: number }>(db, `select public.expire_trades() n`)).n, 0);
  const t5 = await offer(a, b, [it('tank-hunter')], []);
  await db.query(`update public.trades set expires_at = now() - interval '1 hour' where id = $1`, [t5]);
  assert.equal(await accept(b, t5), 'expired'); // late accept: closes and releases, moves nothing
  assert.equal(await status(t5), 'expired'); assert.deepEqual(await inv(a, 'tank-hunter'), { qty: 1, locked: 0 });

  // the recipient no longer has what is asked: qty, nothing moves, trade stays open
  const t6 = await offer(a, b, [it('tank-hunter')], [it('rank-hall')]);
  await call(b, `select public.disenchant('rank-hall', 1)`);
  await assert.rejects(accept(b, t6), /qty/);
  assert.equal(await status(t6), 'open');
  assert.deepEqual(await inv(a, 'tank-hunter'), { qty: 1, locked: 1 }); assert.deepEqual(await inv(b, 'tank-hunter'), { qty: 2, locked: 0 });
  assert.equal((await inv(a, 'rank-hall')).qty, 0);
  await call(a, `select public.cancel_trade($1)`, [t6]);
  // ... or the recipient has it, but reserved for his own offer
  await stock(b, 'rank-hall', 1);
  const t7 = await offer(a, b, [it('tank-hunter')], [it('rank-hall')]);
  const t7b = await offer(b, a, [it('rank-hall')], []);
  await assert.rejects(accept(b, t7), /qty/);
  await call(a, `select public.cancel_trade($1)`, [t7]); await call(b, `select public.cancel_trade($1)`, [t7b]);

  // accounts: guests and young accounts cannot trade, on either side
  await assert.rejects(offer(a, g, [it('tank-dash')], []), /account/);
  await assert.rejects(offer(g, a, [it('tank-dash')], []), /account/);
  await assert.rejects(offer(a, y, [it('tank-dash')], []), /account/);
  await assert.rejects(offer(y, a, [it('tank-dash')], []), /account/);
  const ts = async (u: string) => (await call(u, `select * from public.trade_status()`)).rows[0] as { ok: boolean; reason: string | null; ready_at: Date | null };
  assert.equal((await ts(a)).ok, true); assert.equal((await ts(g)).reason, 'guest'); assert.equal((await ts(y)).reason, 'young');
  assert.ok((await ts(y)).ready_at! > new Date());
  // an account that gets banned after the offer can no longer finish it
  const t8 = await offer(a, b, [it('tank-hunter')], []);
  await db.query(`update public.profiles set banned = true where id = $1`, [b]);
  await assert.rejects(accept(b, t8), /account/);
  assert.equal((await ts(b)).reason, 'banned');
  await db.query(`update public.profiles set banned = false where id = $1`, [b]);
  await call(a, `select public.cancel_trade($1)`, [t8]);

  // item lists: six positions, double card, bad qty, unknown card, empty on both sides
  const six = ['tank-hunter', 'tank-dash', 'tank-shadow', 'tank-arrow', 'tank-plow', 'tank-engineer'].map((x) => it(x));
  for (const [gv, tk] of [[[], six], [[it('tank-hunter'), it('tank-hunter')], []], [[], [it('arc-car', 0)]], [[], [it('arc-car', 11)]], [[], [it('nope')]], [[], []], [[], [{ card: 'arc-car', qty: 1.5 }]], [[], [{ card: 'arc-car' }]]] as [unknown[], unknown[]][]) {
    await assert.rejects(offer(a, b, gv, tk), /items/, JSON.stringify([gv, tk]));
  }
  await assert.rejects(call(a, `select public.offer_trade($1, '{}', '[]')`, [b]), /items/);
  await offer(a, b, [], [it('arc-car')]).then((id) => call(a, `select public.cancel_trade($1)`, [id])); // asking for a card without giving one is fine

  // 10 open offers per person, the 11th fails; one less and it works again
  const o = await mk(), p = await mk(); await befriend(o, p);
  const open: string[] = [];
  for (let i = 0; i < 10; i++) open.push(await offer(o, p, [], [it('arc-car')]));
  await assert.rejects(offer(o, p, [], [it('arc-car')]), /limit/);
  await call(o, `select public.cancel_trade($1)`, [open[0]]);
  await offer(o, p, [], [it('arc-car')]);

  // 20 finished trades a day per person
  const q1 = await mk(), q2 = await mk(), q3 = await mk(); await befriend(q1, q2);
  for (let i = 0; i < 20; i++) await db.query(`insert into public.trades (from_user, to_user, give, take, status, done_at) values ($1, $2, '[]', '[]', 'done', now())`, [q3, q1]);
  await stock(q1, 'tank-dash', 1);
  const tl = await offer(q1, q2, [it('tank-dash')], []);
  await assert.rejects(accept(q2, tl), /limit/);
  assert.equal(await status(tl), 'open'); assert.deepEqual(await inv(q1, 'tank-dash'), { qty: 1, locked: 1 });
  await db.query(`update public.trades set done_at = now() - interval '2 days' where status = 'done'`);
  assert.equal(await accept(q2, tl), 'done');

  // crossed trades (A -> B and B -> A with the same cards), accepted in either order: sums right, nothing negative
  for (const flip of [false, true]) {
    const x = await mk(), z = await mk(); await befriend(x, z);
    await stock(x, 'slot-bell', 2); await stock(z, 'slot-lemon', 2);
    const ta = await offer(x, z, [it('slot-bell')], [it('slot-lemon')]), tb = await offer(z, x, [it('slot-lemon')], [it('slot-bell')]);
    if (flip) { await accept(x, tb); await accept(z, ta); } else { await accept(z, ta); await accept(x, tb); }
    for (const [w, card] of [[x, 'slot-bell'], [x, 'slot-lemon'], [z, 'slot-bell'], [z, 'slot-lemon']]) assert.ok((await inv(w, card)).qty >= 0 && (await inv(w, card)).locked === 0);
    assert.equal((await inv(x, 'slot-bell')).qty + (await inv(z, 'slot-bell')).qty, 2); assert.equal((await inv(x, 'slot-lemon')).qty + (await inv(z, 'slot-lemon')).qty, 2);
    assert.equal(await status(ta), 'done'); assert.equal(await status(tb), 'done');
  }
}

console.log('sql checks passed');
