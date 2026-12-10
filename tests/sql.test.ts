// SQL checks: the migrations run in an in-memory Postgres (PGlite) behind a small stand-in for Supabase's `auth` schema.
// Run: npm run test:sql
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const dir = new URL('../supabase/migrations/', import.meta.url);

/** A fresh database: the auth stub, then the migrations in order. The 003/004 checks stop before 005 (it turns replay checking on for all boards); `fresh(true)` loads everything. */
async function fresh(all: boolean | string = false): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(readFileSync(new URL('./sql/auth-stub.sql', import.meta.url), 'utf8'));
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql') && (typeof all === 'string' ? n <= all : (all || n < '005'))).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  await noDaily(db);
  return db;
}
/** The daily game bonus depends on the calendar day: the older blocks run without daily games, the daily bonus block loads 035 again. */
const noDaily = (db: PGlite) => db.exec(`create or replace function public.daily_games(d int) returns text[] language sql immutable security definer set search_path = '' as $$ select '{}'::text[] $$`);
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
  await db.exec(`drop function public.pay(text, numeric, text)`); // 035 widened it
  await db.exec(readFileSync(new URL('007_wallet.sql', dir), 'utf8')); // running it twice changes nothing
  await db.exec(readFileSync(new URL('031_claim_overflow_quests_lotto.sql', dir), 'utf8')); // re-running an old migration must not undo 031 here
  await db.exec(`drop function public.pay(text, numeric)`);
  await db.exec(readFileSync(new URL('034_quest_exchange_daily_bonus.sql', dir), 'utf8'));
  await db.exec(readFileSync(new URL('035_daily_bonus_scaled.sql', dir), 'utf8'));
  await noDaily(db);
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
  assert.deepEqual((await call(a, `select * from public.pay('roulette', 3600)`)).rows, [{ paid: '3600.00', balance: '13500.00', bonus: '0' }]);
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
  // daily lotto: once, prize by rank (5 + lucky = 50 000, see 031)
  const f = await user(db), g = await user(db);
  await call(f, `insert into public.lotto_tickets (day, pid, name, nums, lucky) values (public.lotto_day(), 'device-0001', 'F', '{1,2,3,4,5,40}', 3)`);
  await db.query(`update public.lotto_tickets set day = day - 1`);
  const day = (await one<{ d: string }>(db, `select (public.lotto_day() - 1)::text d`)).d;
  await assert.rejects(call(f, `select public.claim_daily_lotto($1)`, [day]), /draw/);
  await db.query(`insert into public.lotto_draws (day, nums, lucky) values ($1, '{1,2,3,4,5,6}', 3)`, [day]);
  await assert.rejects(call(g, `select public.claim_daily_lotto($1)`, [day]), /ticket/);
  await assert.rejects(call(null, `select public.claim_daily_lotto($1)`, [day]));
  assert.equal(Number((await call(f, `select public.claim_daily_lotto($1) v`, [day])).rows[0].v), 50000);
  assert.equal(Number((await call(f, `select public.claim_daily_lotto($1) v`, [day])).rows[0].v), 0);
  assert.equal(await bal(f), 60000);
  assert.equal(await sum(f), 60000);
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
  await db.exec(`drop function public.disenchant_dupes(int)`); // re-running 009 brought back the old one-argument version (025 replaced it)
  assert.equal(rar.size, 113); // 86 in series 1 + 27 exclusive (024, 026)
  assert.equal((await one<{ n: string }>(db, `select count(*)::text n from public.cards where series = 1`)).n, '86');
  // catalogue and packs are public; odds of every slot add up to 1
  assert.equal((await as(db, null, () => q(db, `select * from public.cards`))).length, 113);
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
  assert.equal((await call(dz, `select public.disenchant_dupes(1) v`)).rows[0].v, 410); // gold is kept unless asked for (025)
  assert.equal((await call(dz, `select public.disenchant_dupes(1, true) v`)).rows[0].v, 2410); // one place-jackpot (2 000) goes, tank-hunter has only the locked one
  assert.equal((await call(dz, `select public.disenchant_dupes(1, true) v`)).rows[0].v, 2410); // second call changes nothing
  assert.deepEqual((await q(db, `select card_id, qty, locked from public.inventory where user_id = $1 order by card_id`, [dz])), [
    { card_id: 'place-jackpot', qty: 1, locked: 0 }, { card_id: 'rank-hall', qty: 0, locked: 0 }, { card_id: 'tank-hunter', qty: 1, locked: 1 }]);
  // craft: card unknown -> card, without dust -> dust, too little -> dust, then 8x the value (009)
  await assert.rejects(call(dz, `select public.craft('nope')`), /card/);
  await assert.rejects(call(b, `select public.craft('tank-hunter')`), /dust/);
  await assert.rejects(call(dz, `select public.craft('rank-hall')`), /dust/);
  assert.equal((await call(dz, `select public.craft('tank-dash') v`)).rows[0].v, 2410 - 40); // this block runs 009 alone: 8x; 023 raises it to 20x (checked below)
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
  const tok = () => db.exec(`insert into public.dust (user_id) select id from public.profiles on conflict do nothing; update public.dust set tokens = 3, refill_day = public.card_day()`); // trade tokens are tested in market (011)
  const offer = async (u: string, to: string, give: unknown[], take: unknown[]) => { await tok(); return ((await call(u, `select public.offer_trade($1, $2, $3) id`, [to, JSON.stringify(give), JSON.stringify(take)])).rows[0] as { id: string }).id; };
  const accept = async (u: string, id: string, req: string = crypto.randomUUID()) => { await tok(); return ((await call(u, `select public.accept_trade($1, $2) s`, [id, req])).rows[0] as { s: string }).s; };
  const it = (card: string, qty = 1) => ({ card, qty });
  await db.exec(`drop function if exists public.my_trades()`); // 029 widened its return type
  await db.exec(readFileSync(new URL('010_trades.sql', dir), 'utf8')); // running it twice changes nothing
  await db.exec(`drop function public.my_lucky()`); // 015 changed its return type
  await db.exec(`drop function public.my_quests()`); // 031 added a column
  await db.exec(readFileSync(new URL('011_market.sql', dir), 'utf8')); // 011 replaces offer_trade/accept_trade again
  await db.exec(readFileSync(new URL('031_claim_overflow_quests_lotto.sql', dir), 'utf8')); // re-running an old migration must not undo 031 here
  await db.exec(`alter table public.ledger drop constraint if exists ledger_reason_check; alter table public.ledger add constraint ledger_reason_check check (reason in ('start', 'import', 'bonus', 'stake', 'payout', 'lotto', 'pack', 'market', 'shop', 'case', 'reward'))`); // 011 narrowed it again, 023 widens it
  await db.exec(readFileSync(new URL('015_wonder_trade.sql', dir), 'utf8')); // 015 sets the start date and the age rule
  // the start lies long ago here, so every account in this block is newer than the start and needs 7 days
  const startAt = (sql: string) => db.exec(`create or replace function public.trade_start() returns timestamptz language sql stable set search_path = '' as $$ select ${sql} $$`);
  await startAt(`now() - interval '30 days'`);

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
  // start date: before it nobody trades; accounts older than the start trade at once, newer ones after 7 days
  await startAt(`now() + interval '1 hour'`);
  await assert.rejects(offer(a, b, [it('tank-dash')], []), /account/);
  const soon = await ts(a); assert.equal(soon.reason, 'soon'); assert.ok(soon.ready_at! > new Date());
  await startAt(`now() - interval '1 hour'`); // a, b: 10 days old, y: 1 day old, all from before the start
  assert.equal((await ts(y)).ok, true);
  await stock(y, 'arc-car', 1);
  const ty = await offer(y, a, [it('arc-car')], []); // older than the start: may trade although only 1 day old
  const fresh1 = await mk({ young: true }); await db.query(`update public.profiles set created_at = now() - interval '10 minutes' where id = $1`, [fresh1]); await befriend(fresh1, a);
  await assert.rejects(offer(fresh1, a, [it('tank-dash')], []), /account/); // made after the start: waits 7 days
  assert.equal((await ts(fresh1)).reason, 'young');
  await call(y, `select public.cancel_trade($1)`, [ty]);
  await startAt(`now() - interval '30 days'`);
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

  // one list carries at most 10 cards in total (no pushing cards over second accounts)
  await stock(a, 'tank-hunter', 9); await stock(a, 'tank-dash', 9);
  await assert.rejects(offer(a, b, [it('tank-hunter', 6), it('tank-dash', 5)], []), /items/);
  await assert.rejects(offer(a, b, [], [it('tank-hunter', 6), it('tank-dash', 5)]), /items/);
  await offer(a, b, [it('tank-hunter', 6), it('tank-dash', 4)], []).then((id) => call(a, `select public.cancel_trade($1)`, [id]));
  await stock(a, 'tank-hunter', 1); await stock(a, 'tank-dash', 1);

  // the old limit of 20 finished trades a day is gone (tokens limit trading now, see market (011))
  const q1 = await mk(), q2 = await mk(), q3 = await mk(); await befriend(q1, q2);
  for (let i = 0; i < 20; i++) await db.query(`insert into public.trades (from_user, to_user, give, take, status, done_at) values ($1, $2, '[]', '[]', 'done', now())`, [q3, q1]);
  await stock(q1, 'tank-dash', 1);
  const tl = await offer(q1, q2, [it('tank-dash')], []);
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

// ---------- market (011) ----------
{
  const db = await fresh(true);
  const call = (u: string | null, sql: string, args: unknown[] = []) => as(db, u, () => db.query(sql, args));
  const mk = async () => { const id = await user(db); await db.query(`update public.profiles set created_at = now() - interval '10 days' where id = $1`, [id]); return id; };
  const sup = async (u: string) => (await call(u, `select * from public.my_supplies()`)).rows[0] as { energy: number; tokens: number; dust: number; pity: number; next_refill: Date };
  const set = (u: string, f: string) => db.exec(`insert into public.dust (user_id) values ('${u}') on conflict do nothing; update public.dust set ${f} where user_id = '${u}'`);
  const stock = (u: string, card: string, qty: number, locked = 0) => db.query(`insert into public.inventory (user_id, card_id, qty, locked) values ($1, $2, $3, $4) on conflict (user_id, card_id) do update set qty = $3, locked = $4`, [u, card, qty, locked]);
  const inv = async (u: string, card: string) => (await one<{ qty: number }>(db, `select qty from public.inventory where user_id = $1 and card_id = $2`, [u, card]))?.qty ?? 0;
  const invSum = async (u: string) => Number((await one<{ s: string }>(db, `select coalesce(sum(qty), 0)::text s from public.inventory where user_id = $1`, [u])).s);
  const fund = async (u: string, amt: number) => { await db.query(`update public.wallets set balance = balance + $2 where user_id = $1`, [u, amt]); await db.query(`insert into public.ledger (user_id, delta, reason) values ($1, $2, 'import')`, [u, amt]); };
  const bal = async (u: string) => Number((await one<{ b: string }>(db, `select balance::text b from public.wallets where user_id = $1`, [u])).b);
  const ledgerSum = async (u: string) => Number((await one<{ s: string }>(db, `select sum(delta)::text s from public.ledger where user_id = $1`, [u])).s);
  const day = async () => (await one<{ d: Date }>(db, `select public.card_day() d`)).d;
  await db.exec(`drop function public.my_lucky()`); // 015 changed its return type
  await db.exec(`drop function public.my_quests()`); // 031 added a column
  await db.exec(readFileSync(new URL('011_market.sql', dir), 'utf8')); // running it twice changes nothing
  await db.exec(readFileSync(new URL('031_claim_overflow_quests_lotto.sql', dir), 'utf8')); // re-running an old migration must not undo 031 here
  await db.exec(readFileSync(new URL('049_quest_bonus.sql', dir), 'utf8')); // 011/031 just put back the old quest claim, 049 replaces it again (and running it twice changes nothing)
  await db.exec(`alter table public.ledger drop constraint if exists ledger_reason_check; alter table public.ledger add constraint ledger_reason_check check (reason in ('start', 'import', 'bonus', 'stake', 'payout', 'lotto', 'pack', 'market', 'shop', 'case', 'reward'))`); // 011 narrowed it again, 023 widens it
  await db.exec(readFileSync(new URL('015_wonder_trade.sql', dir), 'utf8')); // 015 replaces the lucky pick again
  await db.exec(`create or replace function public.trade_start() returns timestamptz language sql stable set search_path = '' as $$ select now() - interval '30 days' $$`);

  const a = await mk(), b = await mk(), c = await mk();

  // closed to anon and to internals, no direct writes, others' rows invisible
  for (const f of [`my_supplies()`, `my_quests()`, `claim_quest('pack')`, `my_lucky()`, `lucky_pick(gen_random_uuid(), null)`, `market_today()`, `market_buy(1, 'credits')`, `market_swap(5, '{}')`]) {
    await assert.rejects(call(null, `select * from public.${f}`), /permission denied/, f);
  }
  for (const f of [`card_day()`, `card_refill('${a}')`, `market_for(current_date)`, `quests_for(current_date)`, `quest_progress('${a}', current_date, 'pack')`, `lucky_make('${a}', current_date, 1)`, `quest_goal('pack')`, `market_card(2, 0)`]) {
    await assert.rejects(call(a, `select * from public.${f}`), /permission denied/, f);
  }
  await assert.rejects(call(a, `insert into public.quest_claims (user_id, day, quest) values ($1, current_date, 'pack')`, [a]));
  await assert.rejects(call(a, `insert into public.market_buys (user_id, day, slot) values ($1, current_date, 1)`, [a]));
  await assert.rejects(call(a, `insert into public.lucky_picks (user_id, cards) values ($1, '{a,b,c,d,e}')`, [a]));
  await assert.rejects(call(a, `update public.dust set energy = 3, tokens = 3 where user_id = $1`, [a]));
  await assert.rejects(call(a, `update public.market_prices set credits = 1`));
  assert.equal((await call(null, `select * from public.market_prices`)).rows.length, 3);

  // refill: start 1/1, +1 per missed day, never above 3, nothing twice a day
  let s0 = await sup(a);
  assert.deepEqual([s0.energy, s0.tokens, s0.dust, s0.pity], [1, 1, 0, 0]); assert.ok(s0.next_refill > new Date());
  await set(a, `energy = 0, tokens = 0, refill_day = public.card_day() - 2`);
  s0 = await sup(a); assert.deepEqual([s0.energy, s0.tokens], [2, 2]);
  s0 = await sup(a); assert.deepEqual([s0.energy, s0.tokens], [2, 2]);
  await set(a, `refill_day = public.card_day() - 5`);
  s0 = await sup(a); assert.deepEqual([s0.energy, s0.tokens], [3, 3]);
  await assert.rejects(set(a, `energy = 4`));

  // trading needs a token: offer and accept, the failed accept charges nothing, a done one charges both
  await db.query(`insert into public.friends (from_id, to_id, accepted) values ($1, $2, true)`, [a, b]);
  const offer = async (u: string, to: string, give: unknown[], take: unknown[]) => ((await call(u, `select public.offer_trade($1, $2, $3) id`, [to, JSON.stringify(give), JSON.stringify(take)])).rows[0] as { id: string }).id;
  const accept = async (u: string, id: string) => ((await call(u, `select public.accept_trade($1, $2) s`, [id, crypto.randomUUID()])).rows[0] as { s: string }).s;
  const tokens = async (u: string) => (await sup(u)).tokens;
  await stock(a, 'tank-hunter', 2); await stock(b, 'arc-car', 1);
  await set(a, `tokens = 0`);
  await assert.rejects(offer(a, b, [{ card: 'tank-hunter', qty: 1 }], []), /tokens/);
  assert.equal((await one<{ locked: number }>(db, `select locked from public.inventory where user_id = $1 and card_id = 'tank-hunter'`, [a])).locked, 0);
  await set(a, `tokens = 1`); await set(b, `tokens = 0`);
  const t1 = await offer(a, b, [{ card: 'tank-hunter', qty: 1 }], [{ card: 'arc-car', qty: 1 }]);
  assert.equal(await tokens(a), 1); // offering does not charge yet
  await assert.rejects(accept(b, t1), /tokens/);
  assert.equal((await one<{ status: string }>(db, `select status from public.trades where id = $1`, [t1])).status, 'open');
  assert.deepEqual([await tokens(a), await tokens(b)], [1, 0]);
  await set(b, `tokens = 1`); await set(a, `tokens = 0`);
  await assert.rejects(accept(b, t1), /tokens/); // the offerer needs one as well
  await set(a, `tokens = 1`);
  const t2 = await offer(b, a, [], [{ card: 'tank-hunter', qty: 5 }]); // b asks for more than a has: accept fails on qty, no token gone
  await assert.rejects(accept(a, t2), /qty/);
  assert.deepEqual([await tokens(a), await tokens(b)], [1, 1]);
  assert.equal(await accept(b, t1), 'done');
  assert.deepEqual([await tokens(a), await tokens(b)], [0, 0]);
  await call(b, `select public.cancel_trade($1)`, [t2]);

  // quests: 3 a day, same for all, progress from the ledger, claim once, reward capped at 3
  const quests = async (u: string) => (await call(u, `select * from public.my_quests()`)).rows as { quest: string; goal: number; progress: number; reward: string; claimed: boolean }[];
  const qa = await quests(a);
  assert.equal(qa.length, 3); assert.equal(new Set(qa.map((x) => x.quest)).size, 3);
  assert.deepEqual(qa.map((x) => x.reward), ['energy', 'energy', 'token']);
  assert.deepEqual((await quests(b)).map((x) => x.quest), qa.map((x) => x.quest));
  assert.ok(qa.every((x) => x.progress === 0 && !x.claimed && x.goal > 0));
  const games = (await q<{ id: string }>(db, `select id from public.games order by id limit 3`)).map((g) => g.id);
  const board = (await one<{ id: string }>(db, `select id from public.boards limit 1`)).id;
  const fill = async (u: string, quest: string, part = false) => {
    const k = part ? 0 : 1;
    if (quest === 'pack') await db.query(`insert into public.pack_opens (user_id, pack, cards) values ($1, 'basis', '{}')`, [u]);
    if (quest === 'games3') for (const g of games.slice(0, part ? 2 : 3)) await db.query(`insert into public.ledger (user_id, delta, reason, game) values ($1, -1, 'stake', $2)`, [u, g]);
    if (quest === 'stake5k') await db.query(`insert into public.ledger (user_id, delta, reason, game) values ($1, $2, 'stake', 'lotto')`, [u, part ? -4999 : -5000]);
    if (quest === 'win2k') await db.query(`insert into public.ledger (user_id, delta, reason, game) values ($1, $2, 'payout', 'lotto')`, [u, part ? 1999 : 2000]);
    if (quest === 'bonus3') for (let i = 0; i < (part ? 2 : 3); i++) await db.query(`insert into public.ledger (user_id, delta, reason) values ($1, 1, 'bonus')`, [u]);
    if (quest === 'run' && k) await db.query(`insert into public.runs (user_id, board, seed, version, finished_at) values ($1, $2, 1, 'x', now())`, [u, board]);
    if (quest === 'pick' && k) await db.query(`insert into public.lucky_picks (user_id, cards, picked, picked_at) values ($1, '{a,b,c,d,e}', 'a', now())`, [u]);
  };
  const claim = (u: string, quest: string) => call(u, `select * from public.claim_quest($1)`, [quest]);
  const [q1, q2, q3] = qa.map((x) => x.quest);
  await assert.rejects(claim(a, q1), /progress/);
  await fill(a, q1, true);
  if (['run', 'pick'].includes(q1)) assert.equal((await quests(a))[0].progress, 0); else assert.ok((await quests(a))[0].progress > 0);
  await assert.rejects(claim(a, q1), /progress/); // just below the goal does not count
  await fill(a, q1, !['run', 'pick'].includes(q1) && false);
  await set(a, `energy = 1, tokens = 1`);
  let r = (await claim(a, q1)).rows[0] as { energy: number; tokens: number };
  assert.deepEqual([r.energy, r.tokens], [1, 1]); // since 049 a quest pays credits only, supplies stay (the bonus gives them)
  await assert.rejects(claim(a, q1), /claimed/);
  assert.equal((await quests(a))[0].claimed, true);
  await assert.rejects(claim(b, q1), /progress/);
  for (const bad of ['nope', ['pack', 'games3', 'stake5k', 'win2k', 'bonus3', 'run', 'pick'].find((x) => !qa.some((y) => y.quest === x))!]) await assert.rejects(claim(a, bad), /quest/, bad);
  await fill(a, q3);
  r = (await claim(a, q3)).rows[0] as { energy: number; tokens: number }; assert.deepEqual([r.energy, r.tokens], [1, 1]); // third quest: no token any more (049)
  await fill(a, q2); await set(a, `energy = 3`);
  r = (await claim(a, q2)).rows[0] as { energy: number; tokens: number }; assert.equal(r.energy, 3); // unchanged (049)
  assert.equal((await call(b, `select * from public.quest_claims`)).rows.length, 0);
  assert.equal((await call(a, `select * from public.quest_claims`)).rows.length, 3);
  // claims of another day do not count today
  await db.query(`update public.quest_claims set day = day - 1`);
  assert.ok((await quests(a)).every((x) => !x.claimed));
  // progress only counts today
  await db.exec(`update public.ledger set created_at = created_at - interval '2 days'; update public.pack_opens set created_at = created_at - interval '2 days'; update public.runs set finished_at = finished_at - interval '2 days'; update public.lucky_picks set picked_at = picked_at - interval '2 days'`);
  assert.ok((await quests(a)).every((x) => x.progress === 0));

  // wonder pick: 4 offers a day, 5 cards each with 1-2 good ones, energy, repeat safe, picked stays visible
  type Off = { id: string; n: number; cards: string[]; picked: string | null; slot: number | null };
  const offers = async (u: string) => (await call(u, `select * from public.my_lucky()`)).rows as Off[];
  const lo = await offers(c);
  assert.deepEqual(lo.map((x) => x.n), [1, 2, 3, 4]); assert.deepEqual((await offers(c)).map((x) => x.id), lo.map((x) => x.id));
  const rar = (await q<{ id: string; rarity: number }>(db, `select id, rarity from public.cards`));
  const rOf = (id: string) => rar.find((x) => x.id === id)!.rarity;
  for (const o of lo) {
    assert.equal(o.cards.length, 5); assert.equal(o.picked, null);
    const good = o.cards.filter((x) => rOf(x) >= 2).length;
    assert.ok(good === 1 || good === 2, `good ${good}`); assert.ok(o.cards.every((x) => rOf(x) >= 2 || rOf(x) <= 1));
  }
  const lc = lo[0];
  const pick = async (u: string, id: string, req: string | null = crypto.randomUUID()) => (await call(u, `select public.lucky_pick($1, $2) r`, [id, req])).rows[0].r as { card: string; slot: number; new: boolean; energy: number };
  await set(c, `energy = 0`);
  await assert.rejects(pick(c, lc.id), /energy/);
  assert.equal(await invSum(c), 0);
  await set(c, `energy = 1`);
  await assert.rejects(pick(b, lc.id), /offer/); // someone else's offer
  await assert.rejects(pick(c, crypto.randomUUID()), /offer/);
  const rq = crypto.randomUUID();
  const g1 = await pick(c, lc.id, rq);
  assert.ok(g1.slot >= 1 && g1.slot <= 5 && lc.cards[g1.slot - 1] === g1.card); assert.equal(g1.new, true); assert.equal(g1.energy, 0);
  assert.equal(await invSum(c), 1); assert.equal(await inv(c, g1.card), 1);
  const after = await offers(c); // still the same 4, the picked one shows its card
  assert.deepEqual(after.map((x) => x.id), lo.map((x) => x.id));
  assert.equal(after[0].picked, g1.card); assert.equal(after[0].slot, g1.slot); assert.ok(after.slice(1).every((x) => x.picked === null));
  assert.deepEqual(await pick(c, lc.id, rq), g1); // same request id: same answer, nothing booked
  assert.equal(await invSum(c), 1); assert.equal((await sup(c)).energy, 0);
  await set(c, `energy = 3`);
  await assert.rejects(pick(c, lc.id), /offer/); // used up
  await db.query(`update public.lucky_picks set day = day - 1 where id = $1`, [lo[1].id]);
  await assert.rejects(pick(c, lo[1].id), /offer/); // yesterday's offer is gone
  // the server draws: 600 days x 3 picks (energy max 3), every position about 20 %, about 40 % of offers with 2 good cards
  const d = await mk(); const hits = [0, 0, 0, 0, 0, 0]; let twos = 0;
  for (let i = 0; i < 600; i++) {
    await set(d, `energy = 3`);
    const os = await offers(d);
    for (const o of os) if (o.cards.filter((x) => rOf(x) >= 2).length === 2) twos++;
    for (const o of os.slice(0, 3)) hits[(await pick(d, o.id, null)).slot]++;
    await db.query(`update public.lucky_picks set day = null where user_id = $1`, [d]);
  }
  for (let i = 1; i <= 5; i++) assert.ok(Math.abs(hits[i] / 1800 - 0.2) <= 0.03, `slot ${i}: ${hits[i]}`);
  assert.ok(Math.abs(twos / 2400 - 0.4) <= 0.04, `two good: ${twos}`);
  assert.equal(await invSum(d), 1800);

  // black market: same for everybody, new every day, 4 wares + swap deal
  const today = async (u: string) => (await call(u, `select * from public.market_today()`)).rows as { slot: number; kind: string; card_id: string; rarity: number; credits: number | null; dust: number | null; swap_rarity: number | null; swap_n: number | null; bought: boolean }[];
  const ta = await today(a);
  assert.deepEqual(ta, await today(b)); assert.deepEqual(ta.map((x) => x.slot), [1, 2, 3, 4, 5]);
  assert.deepEqual(ta.map((x) => x.kind), ['buy', 'buy', 'buy', 'buy', 'swap']);
  assert.deepEqual(ta.slice(0, 3).map((x) => [x.rarity, x.credits, x.dust]), [[2, 15000, 560], [2, 15000, 560], [3, 60000, 2800]]);
  assert.deepEqual([ta[4].rarity, ta[4].swap_rarity, ta[4].swap_n, ta[4].credits], [3, 2, 3, null]);
  const days = new Set<string>(); let golds = 0;
  for (let i = 0; i < 30; i++) {
    const w = (await q<{ slot: number; card_id: string; rarity: number }>(db, `select slot, card_id, rarity from public.market_for(date '2026-03-01' + $1::int) order by slot`, [i]));
    days.add(JSON.stringify(w));
    assert.notEqual(w[0].card_id, w[1].card_id); assert.notEqual(w[3].card_id, w[2].card_id);
    assert.deepEqual([w[0].rarity, w[1].rarity, w[2].rarity, w[4].rarity], [2, 2, 3, 3]);
    const gold = (new Date('2026-03-01').getTime() / 864e5 + i - new Date('2026-01-01').getTime() / 864e5) % 3 === 0;
    assert.equal(w[3].rarity, gold ? 4 : 3); if (gold) golds++;
    for (const x of w) assert.equal(rOf(x.card_id), x.rarity);
  }
  assert.equal(golds, 10); assert.ok(days.size >= 28, `distinct days ${days.size}`);

  // buying: credits (ledger), once a day per slot, too little money books nothing
  const e = await mk(); await fund(e, 20000);
  const buy = (u: string, slot: number, pay: string) => call(u, `select public.market_buy($1, $2) r`, [slot, pay]).then((x) => x.rows[0].r as { card: string; balance: number; dust: number });
  const b0 = await bal(e);
  const bg = await buy(e, 1, 'credits');
  assert.equal(bg.card, ta[0].card_id); assert.equal(bg.balance, b0 - 15000); assert.equal(await bal(e), b0 - 15000); assert.equal(await inv(e, bg.card), 1);
  assert.equal(Number((await one<{ d: string }>(db, `select delta::text d from public.ledger where user_id = $1 and reason = 'market'`, [e])).d), -15000);
  await assert.rejects(buy(e, 1, 'credits'), /bought/); await assert.rejects(buy(e, 1, 'dust'), /bought/);
  assert.equal(await bal(e), b0 - 15000); assert.equal(await inv(e, bg.card), 1);
  assert.equal((await today(e))[0].bought, true); assert.equal((await today(a))[0].bought, false);
  await assert.rejects(buy(e, 3, 'credits'), /funds/);
  assert.equal(await bal(e), b0 - 15000); assert.equal((await q(db, `select 1 from public.market_buys where user_id = $1`, [e])).length, 1);
  await set(e, `amount = 2799`);
  await assert.rejects(buy(e, 3, 'dust'), /dust/);
  assert.deepEqual([(await sup(e)).dust, (await q(db, `select 1 from public.market_buys where user_id = $1`, [e])).length], [2799, 1]);
  await set(e, `amount = 2800`);
  const bd = await buy(e, 3, 'dust');
  assert.equal(bd.card, ta[2].card_id); assert.equal(bd.dust, 0); assert.equal((await sup(e)).dust, 0); assert.equal(await bal(e), b0 - 15000);
  for (const [sl, pay] of [[0, 'credits'], [5, 'credits'], [6, 'credits'], [2, 'cash'], [2, 'credits;']] as [number, string][]) await assert.rejects(buy(e, sl, pay), /slot/, `${sl} ${pay}`);
  await fund(a, 15000); const ba = await buy(a, 1, 'credits'); assert.equal(ba.card, bg.card); // each person once
  await assert.rejects(buy(a, 1, 'credits'), /bought/);
  assert.equal(await ledgerSum(e), await bal(e));
  await assert.rejects(call(null, `select public.market_buy(1, 'credits')`), /permission denied/);

  // swap deal: 3 duplicate holos for the full-art, nothing else counts
  const swap = (u: string, cards: string[]) => call(u, `select public.market_swap(5, $1) r`, [cards]).then((x) => x.rows[0].r as { card: string });
  const f = await mk(); const H = ['tank-phantom', 'tank-boss', 'arc-train'];
  // a full-art that is not today's swap card (else the check stops at 'owned' on the day it is offered)
  const R3 = (await q<{ id: string }>(db, `select id from public.cards where series = 1 and rarity = 3 and id <> $1 order by id limit 1`, [ta[4].card_id]))[0].id;
  await assert.rejects(swap(f, [H[0], H[0], H[0]]), /cards/); // has nothing
  await stock(f, H[0], 3); await stock(f, H[1], 1); await stock(f, H[2], 2); await stock(f, 'tank-hunter', 9); await stock(f, R3, 9);
  for (const bad of [[H[0], H[0], H[0]], [H[0], H[1], H[2]], [H[0], H[0]], [H[0], H[0], H[0], H[0]], ['tank-hunter', 'tank-hunter', 'tank-hunter'], [R3, R3, R3], [H[0], H[0], 'nope'], []]) {
    await assert.rejects(swap(f, bad), /cards/, bad.join());
  }
  await stock(f, H[0], 3); await assert.rejects(swap(f, [H[0], H[0], H[0]]), /cards/); // same card three times with qty 3: grouped, none would stay
  await stock(f, H[0], 4, 1); await assert.rejects(swap(f, [H[0], H[0], H[0]]), /cards/); // one is reserved: only 2 free duplicates
  await assert.rejects(call(f, `select public.market_swap(4, $1)`, [[H[0], H[0], H[0]]]), /slot/);
  await assert.rejects(call(f, `select public.market_swap(null, $1)`, [[H[0], H[0], H[0]]]), /slot/);
  await assert.rejects(call(f, `select public.market_swap(5, null)`), /cards/);
  assert.equal(await inv(f, H[0]), 4); assert.equal(await inv(f, H[1]), 1); assert.equal((await q(db, `select 1 from public.market_buys where user_id = $1`, [f])).length, 0);
  await stock(f, H[0], 4, 0); await stock(f, H[1], 3); await stock(f, H[2], 2);
  const w5 = await swap(f, [H[0], H[1], H[2]]); // three different holos, one spare each
  assert.equal(w5.card, ta[4].card_id); assert.deepEqual([await inv(f, H[0]), await inv(f, H[1]), await inv(f, H[2]), await inv(f, w5.card)], [3, 2, 1, 1]);
  await assert.rejects(swap(f, [H[0], H[0], H[0]]), /bought/);
  assert.deepEqual([await inv(f, H[0]), await inv(f, w5.card)], [3, 1]);
  assert.equal((await today(f))[4].bought, true);
  const g = await mk(); await stock(g, H[0], 4); assert.equal((await swap(g, [H[0], H[0], H[0]])).card, w5.card); assert.equal(await inv(g, H[0]), 1);

  // already owning the offered full-art: owned, nothing is taken
  const o = await mk(); await stock(o, H[0], 4); await stock(o, ta[4].card_id, 1);
  await assert.rejects(swap(o, [H[0], H[0], H[0]]), /owned/);
  assert.deepEqual([await inv(o, H[0]), await inv(o, ta[4].card_id)], [4, 1]); assert.equal((await q(db, `select 1 from public.market_buys where user_id = $1`, [o])).length, 0);
  await stock(o, ta[4].card_id, 0); assert.equal((await swap(o, [H[0], H[0], H[0]])).card, ta[4].card_id); // qty 0 does not count as owned

  // others' rows are invisible
  for (const t of ['lucky_picks', 'market_buys', 'quest_claims']) assert.equal((await call(g, `select user_id from public.${t} where user_id <> $1`, [g])).rows.length, 0, t);
  await assert.rejects(call(g, `select res from public.lucky_picks`), /permission denied/); // the stored result and request id are not readable
  assert.equal((await call(g, `select * from public.dust where user_id <> $1`, [g])).rows.length, 0);
  assert.equal((await call(g, `select * from public.dust`)).rows.length, 1);
}

// ---------- shop (012) ----------
{
  const db = await fresh(true);
  const call = (u: string | null, sql: string, args: unknown[] = []) => as(db, u, () => db.query(sql, args));
  await db.exec(readFileSync(new URL('012_shop.sql', dir), 'utf8')); // running it twice changes nothing
  const bal = async (u: string) => Number((await one<{ b: string }>(db, `select balance::text b from public.wallets where user_id = $1`, [u])).b);
  const ledgerSum = async (u: string) => Number((await one<{ s: string }>(db, `select sum(delta)::text s from public.ledger where user_id = $1`, [u])).s);
  const fund = async (u: string, amt: number) => { await db.query(`update public.wallets set balance = balance + $2 where user_id = $1`, [u, amt]); await db.query(`insert into public.ledger (user_id, delta, reason) values ($1, $2, 'import')`, [u, amt]); };
  const buy = (u: string, item: string, req: string | null = crypto.randomUUID()) => call(u, `select public.buy_item($1, $2) r`, [item, req]).then((r) => (r.rows[0] as { r: { item: string; balance: number } }).r);
  const a = await user(db), b = await user(db), g = await user(db, { anon: true });
  await fund(a, 120000);

  // closed to anon, no direct writes
  for (const f of [`shop_list()`, `buy_item('theme-ember', null)`, `set_cosmetic('title', null)`]) await assert.rejects(call(null, `select * from public.${f}`), /permission denied/, f);
  await assert.rejects(call(a, `insert into public.owned_items (user_id, item_id) values ($1, 'theme-ember')`, [a]));
  await assert.rejects(call(a, `update public.shop_items set price = 1`));
  await assert.rejects(call(a, `update public.profiles set frame = 'frame-gold' where id = $1`, [a]));
  assert.equal((await call(null, `select * from public.shop_items where not unlock_only`)).rows.length, 15);

  // purchase: -price, ownership, ledger
  const before = await bal(a);
  const r1 = await buy(a, 'title-lucky');
  assert.deepEqual([r1.item, Number(r1.balance), await bal(a)], ['title-lucky', before - 10000, before - 10000]);
  assert.equal((await q(db, `select 1 from public.owned_items where user_id = $1 and item_id = 'title-lucky'`, [a])).length, 1);
  assert.equal((await one<{ delta: string }>(db, `select delta::text from public.ledger where user_id = $1 and reason = 'shop'`, [a])).delta, '-10000.00');
  const list = (await call(a, `select * from public.shop_list()`)).rows as { id: string; kind: string; owned: boolean }[];
  assert.equal(list.length, 15); assert.deepEqual(list.filter((x) => x.owned).map((x) => x.id), ['title-lucky']);
  assert.deepEqual(list.map((x) => x.kind), [...list.map((x) => x.kind)].sort());

  // second purchase: owned, nothing booked
  await assert.rejects(buy(a, 'title-lucky'), /owned/);
  assert.equal(await bal(a), before - 10000);

  // unknown / inactive: item
  await assert.rejects(buy(a, 'nope'), /item/);
  await db.exec(`update public.shop_items set active = false where id = 'frame-neon'`);
  await assert.rejects(buy(a, 'frame-neon'), /item/);
  assert.ok(!((await call(a, `select id from public.shop_list()`)).rows as { id: string }[]).some((x) => x.id === 'frame-neon'));
  await db.exec(`update public.shop_items set active = true where id = 'frame-neon'`);

  // too little credits: funds, nothing booked
  await assert.rejects(buy(b, 'theme-jade'), /funds/);
  assert.equal(await bal(b), 10000); assert.equal((await q(db, `select 1 from public.owned_items where user_id = $1`, [b])).length, 0);
  assert.equal((await q(db, `select 1 from public.ledger where user_id = $1 and reason = 'shop'`, [b])).length, 0);

  // same request twice: one booking
  const req = crypto.randomUUID(), b0 = await bal(a);
  await buy(a, 'back-gold', req); const again = await buy(a, 'back-gold', req);
  assert.equal(again.item, 'back-gold'); assert.equal(await bal(a), b0 - 80000);
  assert.equal((await q(db, `select 1 from public.ledger where user_id = $1 and delta = -80000`, [a])).length, 1);
  await assert.rejects(call(b, `select public.buy_item('back-night', $1)`, [req])); // a's request id is not reusable by b
  assert.equal((await q(db, `select 1 from public.owned_items where user_id = $1`, [b])).length, 0);

  // 051: card backs by material; new price is booked, too little credit is refused, nothing is booked then
  const cb = await user(db); // own player: the checks below expect b to own nothing
  assert.deepEqual((await call(null, `select id, price from public.shop_items where kind = 'cardback' order by sort`)).rows.map((x: { price: number }) => x.price), [8000, 12000, 20000, 35000, 50000, 80000]);
  await db.query(`update public.wallets set balance = 34999 where user_id = $1`, [cb]);
  await assert.rejects(buy(cb, 'back-obsidian'), /funds/);
  assert.equal(await bal(cb), 34999);
  await db.query(`update public.wallets set balance = 35000 where user_id = $1`, [cb]);
  assert.equal(Number((await buy(cb, 'back-obsidian')).balance), 0);
  assert.equal((await q(db, `select 1 from public.ledger where user_id = $1 and reason = 'shop' and delta = -35000`, [cb])).length, 1);
  // running 051 again keeps what the buyer owns
  await db.exec(readFileSync(new URL('051_card_back_prices.sql', dir), 'utf8'));
  assert.equal((await q(db, `select 1 from public.owned_items where user_id = $1 and item_id = 'back-obsidian'`, [cb])).length, 1);

  // guest: guest, nothing booked
  await fund(g, 50000);
  await assert.rejects(buy(g, 'back-night'), /guest/);
  assert.equal((await q(db, `select 1 from public.owned_items where user_id = $1`, [g])).length, 0);

  // set_cosmetic: only bought, only the right kind
  await assert.rejects(call(a, `select public.set_cosmetic('title', 'title-dealer')`), /item/); // not bought
  await assert.rejects(call(a, `select public.set_cosmetic('frame', 'title-lucky')`), /item/); // wrong kind
  await assert.rejects(call(a, `select public.set_cosmetic('title', 'back-gold')`), /item/);
  await assert.rejects(call(a, `select public.set_cosmetic('theme', 'theme-ember')`), /kind/);
  await assert.rejects(call(b, `select public.set_cosmetic('title', 'title-lucky')`), /item/); // a's item is not b's
  await call(a, `select public.set_cosmetic('title', 'title-lucky')`);
  await buy(a, 'frame-gold'); await call(a, `select public.set_cosmetic('frame', 'frame-gold')`);
  assert.deepEqual((await call(null, `select title, frame from public.profiles where id = $1`, [a])).rows[0], { title: 'title-lucky', frame: 'frame-gold' }); // readable by everyone
  await call(a, `select public.set_cosmetic('frame', null)`); await call(a, `select public.set_cosmetic('title', null)`);
  assert.deepEqual(await one(db, `select title, frame from public.profiles where id = $1`, [a]), { title: null, frame: null });

  // friends and ranks list frame
  await call(a, `select public.set_cosmetic('frame', 'frame-gold')`);
  await db.query(`insert into public.friends (from_id, to_id, accepted) values ($1, $2, true)`, [a, b]);
  assert.equal(((await call(b, `select * from public.my_friends()`)).rows[0] as { frame: string }).frame, 'frame-gold');

  // profile picture (016): only an owned card, friends see it, null resets
  await db.exec(readFileSync(new URL('016_avatar.sql', dir), 'utf8')); // 012 above replaced my_friends again
  await assert.rejects(call(null, `select public.set_avatar('arc-car')`), /permission denied/);
  await assert.rejects(call(a, `select public.set_avatar('arc-car')`), /card/); // not owned
  await assert.rejects(call(a, `select public.set_avatar('nope')`), /card/);
  await assert.rejects(call(a, `update public.profiles set avatar = 'arc-car' where id = $1`, [a])); // no direct write
  await db.query(`insert into public.inventory (user_id, card_id, qty) values ($1, 'arc-car', 1) on conflict (user_id, card_id) do update set qty = 1`, [a]);
  await call(a, `select public.set_avatar('arc-car')`);
  assert.equal(((await call(b, `select * from public.my_friends()`)).rows[0] as { avatar: string }).avatar, 'arc-car');
  await db.query(`update public.inventory set qty = 0 where user_id = $1 and card_id = 'arc-car'`, [a]);
  await assert.rejects(call(a, `select public.set_avatar('arc-car')`), /card/); // traded away: cannot set again
  await call(a, `select public.set_avatar(null)`);
  assert.equal((await one<{ avatar: string | null }>(db, `select avatar from public.profiles where id = $1`, [a])).avatar, null);
  const run = await one<{ id: string }>(db, `insert into public.runs (user_id, board, seed, version, status, score, finished_at) values ($1, 'g2048', 1, 'x', 'verified', 5, now()) returning id`, [a]);
  await db.query(`insert into public.best_scores (board, period, user_id, score, run_id, achieved_at) values ('g2048', 'all', $1, 5, $2, now())`, [a, run.id]);
  assert.equal(((await call(null, `select * from public.top_scores('g2048', 'all')`)).rows[0] as { frame: string }).frame, 'frame-gold');

  // others' ownership is not readable; books balance
  assert.equal((await call(b, `select item_id from public.owned_items`)).rows.length, 0);
  assert.equal((await call(a, `select item_id from public.owned_items`)).rows.length, 3);
  await assert.rejects(call(a, `select request_id from public.owned_items`), /permission denied/);
  for (const u of [a, b, g]) assert.equal(await ledgerSum(u), await bal(u));
}

// ---------- weapons (013) ----------
{
  const db = await fresh(true);
  const call = (u: string | null, sql: string, args: unknown[] = []) => as(db, u, () => db.query(sql, args));
  await db.exec(readFileSync(new URL('013_weapons.sql', dir), 'utf8')); // running it twice changes nothing
  await db.exec(readFileSync(new URL('014_weapon_keys.sql', dir), 'utf8')); // 014 replaces open_case (key instead of credits)
  const bal = async (u: string) => Number((await one<{ b: string }>(db, `select balance::text b from public.wallets where user_id = $1`, [u])).b);
  const ledgerSum = async (u: string) => Number((await one<{ s: string }>(db, `select sum(delta)::text s from public.ledger where user_id = $1`, [u])).s);
  const fund = async (u: string, amt: number) => { await db.query(`update public.wallets set balance = balance + $2 where user_id = $1`, [u, amt]); await db.query(`insert into public.ledger (user_id, delta, reason) values ($1, $2, 'import')`, [u, amt]); };
  // cool: moves a person's openings out of the 20-per-minute window
  const cool = (u: string) => db.query(`update public.weapon_opens set created_at = created_at - interval '2 minutes' where user_id = $1`, [u]);
  type Opened = { weapon: string; rarity: number; new: boolean; balance: number; keys: number };
  const buyKey = (u: string, c: string, req: string | null = crypto.randomUUID()) => call(u, `select public.buy_key($1, $2) r`, [c, req]).then((r) => (r.rows[0] as { r: { keys: number; balance: number } }).r);
  const unlock = (u: string, c: string, req: string | null = crypto.randomUUID()) => call(u, `select public.open_case($1, $2) r`, [c, req]).then(async (r) => { await cool(u); return (r.rows[0] as { r: Opened }).r; });
  // open: buy a key, then unlock (what the page does)
  const open = async (u: string, c: string) => { await buyKey(u, c); return unlock(u, c); };
  const give = (u: string, c: string, n: number) => db.query(`insert into public.weapon_keys (user_id, case_id, n) values ($1, $2, $3) on conflict (user_id, case_id) do update set n = public.weapon_keys.n + $3`, [u, c, n]);
  const qty = async (u: string, w: string) => Number((await one<{ q: number }>(db, `select coalesce(sum(qty), 0)::int q from public.weapon_inv where user_id = $1 and weapon_id = $2`, [u, w])).q);
  const dust = async (u: string) => Number((await one<{ a: number }>(db, `select coalesce(sum(amount), 0)::int a from public.dust where user_id = $1`, [u])).a);
  const a = await user(db), b = await user(db), g = await user(db, { anon: true });
  await fund(a, 3000000);
  await fund(b, 100 - await bal(b)); await fund(g, 1000 - await bal(g)); // new wallets start with 10 000

  // catalog: 36 weapons, 12 per set, 4/3/2/2/1 per rarity; readable by everyone, not writable
  assert.equal((await call(null, `select * from public.weapons`)).rows.length, 36);
  for (const s of ['field', 'arsenal', 'prototype']) assert.deepEqual((await q<{ rarity: number; n: number }>(db, `select rarity, count(*)::int n from public.weapons where "set" = $1 group by rarity order by rarity`, [s])).map((x) => x.n), [4, 3, 2, 2, 1]);
  assert.equal((await call(null, `select * from public.weapon_cases`)).rows.length, 3);
  await assert.rejects(call(a, `update public.weapon_cases set price = 1`));
  await assert.rejects(call(a, `insert into public.weapon_inv (user_id, weapon_id, qty) values ($1, 'veteran', 5)`, [a]));
  await assert.rejects(call(a, `select * from public.weapon_pity`), /permission denied/);

  // anon: no
  for (const f of [`open_case('field', null)`, `buy_key('field', null)`, `my_weapons()`, `weapon_disenchant('veteran', 1)`, `weapon_disenchant_dupes()`, `weapon_craft('veteran')`]) await assert.rejects(call(null, `select * from public.${f}`), /permission denied/, f);
  await assert.rejects(call(null, `select * from public.weapon_inv`), /permission denied/);

  // open: books -price, +1 weapon from the right set
  const before = await bal(a);
  const r1 = await open(a, 'arsenal');
  assert.equal(await bal(a), before - 2000); assert.equal(r1.balance, before - 2000);
  assert.equal(await qty(a, r1.weapon), 1); assert.equal(r1.new, true);
  assert.deepEqual(await one(db, `select "set", rarity from public.weapons where id = $1`, [r1.weapon]), { set: 'arsenal', rarity: r1.rarity });
  assert.equal((await q(db, `select 1 from public.ledger where user_id = $1 and delta = -2000 and reason = 'case'`, [a])).length, 1);
  await assert.rejects(open(a, 'nope'), /case/);
  await assert.rejects(call(null, `select * from public.weapon_opens`), /permission denied/);

  // keys: no key -> key error, nothing booked; buying twice with the same request books once
  await assert.rejects(unlock(a, 'field'), /key/);
  const kreq = crypto.randomUUID(), b0 = await bal(a);
  const k1 = await buyKey(a, 'field', kreq), k2 = await buyKey(a, 'field', kreq);
  assert.equal(k1.keys, 1); assert.deepEqual(k2, k1); assert.equal(await bal(a), b0 - 800);
  assert.equal((await call(b, `select * from public.weapon_keys`)).rows.length, 0); // not b's
  assert.equal((await call(a, `select n from public.weapon_keys where case_id = 'field'`)).rows.length, 1);
  await assert.rejects(call(a, `update public.weapon_keys set n = 99`));
  await assert.rejects(unlock(a, 'arsenal'), /key/); // keys belong to one crate
  // same request twice: one key used, same result, no credits moved
  const req = crypto.randomUUID();
  const first = await unlock(a, 'field', req), again = await unlock(a, 'field', req);
  assert.equal(first.keys, 0); assert.deepEqual(again, first); assert.equal(await bal(a), b0 - 800);
  assert.equal((await q(db, `select 1 from public.weapon_opens where request_id = $1`, [req])).length, 1);
  await assert.rejects(call(b, `select public.open_case('field', $1)`, [req])); // a's request id is not reusable by b

  // too little credits: funds, nothing booked; a guest may play like with packs
  await assert.rejects(open(b, 'field'), /funds/);
  assert.equal((await q(db, `select 1 from public.weapon_inv where user_id = $1`, [b])).length, 0);
  assert.equal((await q(db, `select 1 from public.ledger where user_id = $1 and reason = 'case'`, [b])).length, 0);
  await assert.rejects(open(g, 'arsenal'), /funds/);
  assert.equal((await open(g, 'field')).balance, 200);

  // others' rows are not readable
  assert.equal((await call(b, `select * from public.weapon_inv`)).rows.length, 0);
  assert.equal((await call(b, `select id, weapon_id from public.weapon_opens`)).rows.length, 0);
  assert.equal((await call(b, `select * from public.my_weapons()`)).rows.length, 0);
  assert.ok((await call(a, `select * from public.my_weapons()`)).rows.length >= 1);

  // rates: 3000 openings of one case stay in the frame
  for (let i = 0; i < 150; i++) { await give(a, 'field', 20); await call(a, `select public.open_case('field', gen_random_uuid()) from generate_series(1, 20)`); await cool(a); }
  // at most 20 per minute
  await give(a, 'field', 20);
  await call(a, `select public.open_case('field', gen_random_uuid()) from generate_series(1, 20)`);
  await assert.rejects(open(a, 'field'), /rate/);
  await cool(a);
  const cnt = await q<{ rarity: number; n: number }>(db, `select w.rarity, count(*)::int n from public.weapon_opens o join public.weapons w on w.id = o.weapon_id where o.user_id = $1 and o.case_id = 'field' group by w.rarity`, [a]);
  const tot = cnt.reduce((s, x) => s + x.n, 0), pct = (r: number) => 100 * (cnt.find((x) => x.rarity === r)?.n ?? 0) / tot;
  assert.ok(tot >= 3000);
  assert.ok(Math.abs(pct(0) - 60) < 3 && Math.abs(pct(1) - 27) < 3, `rates ${pct(0)} ${pct(1)}`);
  assert.ok(pct(4) > 0.4 && pct(4) < 2, `legendary ${pct(4)}`);

  // pity: after 30 openings without tier >= 3 the next one is >= 3 (even if the dice say otherwise)
  await fund(b, 100000);
  await db.exec(`update public.weapon_cases set odds = '{"0":1}' where id = 'field'`); // dice always say common
  for (let i = 0; i < 30; i++) assert.equal((await open(b, 'field')).rarity, 0);
  assert.equal((await one<{ n: number }>(db, `select n from public.weapon_pity where user_id = $1 and case_id = 'field'`, [b])).n, 30);
  const pity = await open(b, 'field');
  assert.ok(pity.rarity >= 3, `pity ${pity.rarity}`);
  assert.equal((await one<{ n: number }>(db, `select n from public.weapon_pity where user_id = $1 and case_id = 'field'`, [b])).n, 0);
  assert.equal((await open(b, 'field')).rarity, 0);
  await db.exec(`update public.weapon_cases set odds = '{"0":0.60,"1":0.27,"2":0.09,"3":0.03,"4":0.01}' where id = 'field'`);
  // pity counts per case
  await db.exec(`update public.weapon_pity set n = 30 where user_id = '${b}' and case_id = 'field'`);
  await fund(b, 10000); assert.ok((await open(b, 'arsenal')).rarity < 5);
  assert.equal((await one<{ n: number }>(db, `select n from public.weapon_pity where user_id = $1 and case_id = 'field'`, [b])).n, 30);

  // disenchant: always keep 1, book dust; craft: 8x cost, dust error without enough
  const w = (await one<{ weapon_id: string }>(db, `select weapon_id from public.weapon_inv where user_id = $1 order by qty desc, weapon_id limit 1`, [b])).weapon_id;
  const wr = (await one<{ rarity: number }>(db, `select rarity from public.weapons where id = $1`, [w])).rarity, val = Math.floor([5, 20, 80, 400, 2000][wr] * ({ field: 1, arsenal: 2.5, prototype: 6.25 } as Record<string, number>)[(await one<{ set: string }>(db, `select "set" from public.weapons where id = $1`, [w])).set]);
  assert.equal((await one<{ v: number }>(db, `select public.weapon_value($1) v`, [w])).v, val);
  assert.equal((await one<{ v: number }>(db, `select public.weapon_value('quantum-edge') v`)).v, 12500); // prototype legendary
  await db.query(`update public.weapon_inv set qty = 3 where user_id = $1 and weapon_id = $2`, [b, w]);
  await assert.rejects(call(b, `select public.weapon_disenchant($1, 3)`, [w]), /qty/); // would leave 0
  await assert.rejects(call(b, `select public.weapon_disenchant($1, 0)`, [w]), /qty/);
  await assert.rejects(call(b, `select public.weapon_disenchant('nope', 1)`), /weapon/);
  await assert.rejects(call(g, `select public.weapon_disenchant('silver-wing', 1)`), /qty/); // not owned / last copy
  const d1 = ((await call(b, `select public.weapon_disenchant($1, 2) r`, [w])).rows[0] as { r: { dust: number; qty: number } }).r;
  assert.deepEqual(d1, { dust: 2 * val, qty: 1 }); assert.equal(await qty(b, w), 1); assert.equal(await dust(b), 2 * val);
  await assert.rejects(call(b, `select public.weapon_disenchant($1, 1)`, [w]), /qty/);
  assert.equal(await dust(b), 2 * val);

  // dupes: everything above 1 goes, nothing else
  const before2 = await dust(b);
  await db.query(`update public.weapon_inv set qty = 4 where user_id = $1 and weapon_id = $2`, [b, w]);
  const dd = ((await call(b, `select public.weapon_disenchant_dupes() r`)).rows[0] as { r: { dust: number; gained: number } }).r;
  assert.ok(dd.gained >= 3 * val); assert.equal(dd.dust, before2 + dd.gained);
  assert.equal((await q(db, `select 1 from public.weapon_inv where user_id = $1 and qty > 1`, [b])).length, 0);
  const dd2 = ((await call(b, `select public.weapon_disenchant_dupes() r`)).rows[0] as { r: { gained: number } }).r;
  assert.equal(dd2.gained, 0); // second call changes nothing

  // craft
  const gq = await qty(g, 'veteran');
  await assert.rejects(call(g, `select public.weapon_craft('veteran')`), /dust/);
  await assert.rejects(call(g, `select public.weapon_craft('nope')`), /weapon/);
  assert.equal(await qty(g, 'veteran'), gq);
  await db.query(`update public.dust set amount = 0 where user_id = $1`, [b]);
  await assert.rejects(call(b, `select public.weapon_craft('veteran')`), /dust/);
  await db.query(`update public.dust set amount = 100 where user_id = $1`, [b]);
  const q0 = await qty(b, 'veteran');
  const cr = ((await call(b, `select public.weapon_craft('veteran') r`)).rows[0] as { r: { dust: number; qty: number } }).r;
  assert.deepEqual(cr, { dust: 60, qty: q0 + 1 }); // common costs 5 * 8 = 40
  await assert.rejects(call(b, `select public.weapon_craft('silver-wing')`), /dust/); // legendary costs 16000

  // books balance
  for (const u of [a, b, g]) assert.equal(await ledgerSum(u), await bal(u));
}

// ---------- profile (017): name cooldown or paid, Google photo for friends only, friend profile ----------
{
  const db = await fresh(true);
  const call = (u: string | null, sql: string, args: unknown[] = []) => as(db, u, () => db.query(sql, args));
  const a = await user(db), b = await user(db), c = await user(db);
  for (const u of [a, b, c]) await db.query(`update public.profiles set guest = false where id = $1`, [u]);
  const ren = async (u: string, n: string, pay = false) => ((await call(u, `select public.rename($1, $2) r`, [n, pay])).rows[0] as { r: { name: string; next_free_at: string | null; balance: number } }).r;
  const bal = async (u: string) => Number((await one<{ b: string }>(db, `select balance::text b from public.wallets where user_id = $1`, [u])).b);
  await assert.rejects(call(null, `select public.rename('Nobody')`), /permission denied/);
  // first change free, second within 7 days refused, paid works and books 10 000, same name is a no-op
  const r1 = await ren(a, 'Alpha'); assert.equal(r1.name, 'Alpha'); assert.ok(r1.next_free_at);
  await assert.rejects(ren(a, 'Beta'), /cooldown/);
  await assert.rejects(ren(a, 'xAdminx', true), /name/);
  assert.deepEqual((await ren(a, 'Alpha')).name, 'Alpha'); // unchanged name: nothing happens
  await db.query(`update public.wallets set balance = 9999 where user_id = $1`, [a]);
  await assert.rejects(ren(a, 'Beta', true), /funds/);
  assert.equal(await bal(a), 9999);
  await db.query(`update public.wallets set balance = 12000 where user_id = $1`, [a]);
  const r2 = await ren(a, 'Beta', true); assert.equal(r2.name, 'Beta'); assert.equal(await bal(a), 2000);
  assert.equal((await q(db, `select 1 from public.ledger where user_id = $1 and reason = 'shop' and delta = -10000`, [a])).length, 1);
  await db.query(`update public.profiles set name_changed_at = now() - interval '8 days' where id = $1`, [a]);
  assert.equal((await ren(a, 'Gamma')).name, 'Gamma'); assert.equal(await bal(a), 2000); // free again after 7 days
  assert.equal(((await call(a, `select * from public.my_name()`)).rows[0] as { name: string }).name, 'Gamma');
  await assert.rejects(call(a, `update public.profiles set name_changed_at = null where id = $1`, [a]));
  // photo: only Google image hosts, not readable directly, visible to accepted friends only
  await assert.rejects(call(a, `select public.set_photo('https://evil.example.com/x.png')`), /photo/);
  await call(a, `select public.set_photo('https://lh3.googleusercontent.com/a/abc=s96-c')`);
  await assert.rejects(call(b, `select photo from public.profiles where id = $1`, [a]));
  await db.query(`insert into public.friends (from_id, to_id, accepted) values ($1, $2, false)`, [a, b]);
  assert.equal(((await call(b, `select * from public.my_friends()`)).rows[0] as { photo: string | null }).photo, null); // request only
  await assert.rejects(call(b, `select * from public.friend_profile($1)`, [a]), /friend/);
  await db.query(`update public.friends set accepted = true where from_id = $1 and to_id = $2`, [a, b]);
  assert.match(((await call(b, `select * from public.my_friends()`)).rows[0] as { photo: string }).photo, /googleusercontent/);
  await db.query(`insert into public.inventory (user_id, card_id, qty) values ($1, 'arc-car', 2), ($1, 'arc-tree', 1)`, [a]);
  const fp = (await call(b, `select * from public.friend_profile($1)`, [a])).rows[0] as { name: string; kinds: number; cards: number; photo: string };
  assert.deepEqual([fp.name, fp.kinds, fp.cards], ['Gamma', 2, 3]); assert.ok(fp.photo);
  await assert.rejects(call(c, `select * from public.friend_profile($1)`, [a]), /friend/); // strangers see nothing
  await assert.rejects(call(null, `select * from public.friend_profile($1)`, [a]), /permission denied/);

  // 018: upload path only in the own folder, card and upload exclude each other, online for friends, showcase only owned
  await db.exec(`drop function if exists public.my_profile()`); // 019 widened its return type
  await db.exec(readFileSync(new URL('018_profile_plus.sql', dir), 'utf8'));
  const up = `${a}/abcdef1234.webp`;
  await assert.rejects(call(a, `select public.set_upload($1)`, [`${b}/abcdef1234.webp`]), /path/);
  await assert.rejects(call(a, `select public.set_upload('../x.webp')`), /path/);
  await call(a, `select public.set_avatar('arc-car')`);
  await call(a, `select public.set_upload($1)`, [up]);
  let me = (await call(a, `select * from public.my_profile()`)).rows[0] as { avatar: string | null; upload: string | null };
  assert.deepEqual([me.avatar, me.upload], [null, up]);
  await call(a, `select public.set_avatar('arc-car')`);
  me = (await call(a, `select * from public.my_profile()`)).rows[0] as { avatar: string | null; upload: string | null };
  assert.deepEqual([me.avatar, me.upload], ['arc-car', null]);
  await call(a, `select public.set_upload($1)`, [up]);
  const g = await user(db, { anon: true });
  await assert.rejects(call(g, `select public.set_upload($1)`, [`${g}/abcdef1234.webp`]), /guest/);
  type Fr = { online: boolean; upload: string | null };
  assert.equal(((await call(b, `select * from public.my_friends()`)).rows[0] as Fr).online, false);
  await call(a, `select public.ping()`);
  const fa = (await call(b, `select * from public.my_friends()`)).rows[0] as Fr;
  assert.deepEqual([fa.online, fa.upload], [true, up]);
  await db.query(`update public.profiles set last_seen = now() - interval '5 minutes' where id = $1`, [a]);
  assert.equal(((await call(b, `select * from public.my_friends()`)).rows[0] as Fr).online, false);
  // 019: invisible stops the heartbeat, friends see offline; visible again is online at once
  await db.exec(readFileSync(new URL('019_invisible.sql', dir), 'utf8'));
  await call(a, `select public.set_invisible(true)`);
  await call(a, `select public.ping()`);
  assert.equal(((await call(b, `select * from public.my_friends()`)).rows[0] as Fr).online, false);
  assert.equal(((await call(a, `select * from public.my_profile()`)).rows[0] as { invisible: boolean }).invisible, true);
  await assert.rejects(call(b, `update public.profiles set invisible = false where id = $1`, [a])); // no direct writes
  await call(a, `select public.set_invisible(false)`);
  assert.equal(((await call(b, `select * from public.my_friends()`)).rows[0] as Fr).online, true);
  await db.query(`update public.profiles set last_seen = now() - interval '5 minutes' where id = $1`, [a]);
  await db.query(`insert into public.friends (from_id, to_id, accepted) values ($1, $2, false)`, [c, a]);
  await call(c, `select public.ping()`);
  const req = ((await call(a, `select * from public.my_friends()`)).rows as (Fr & { state: string })[]).find((x) => x.state === 'incoming')!;
  assert.equal(req.online, false); // requests do not reveal online state
  await assert.rejects(call(a, `select public.set_showcase(array['arc-car','arc-tree','arc-car'], '{}')`), /size/);
  await assert.rejects(call(a, `select public.set_showcase(array['a','b','c','d','e'], '{}')`), /size/);
  await assert.rejects(call(a, `select public.set_showcase(array['arc-apple'], '{}')`), /card/);
  await assert.rejects(call(a, `select public.set_showcase('{}', array['veteran'])`), /weapon/);
  await db.query(`insert into public.weapon_inv (user_id, weapon_id, qty) values ($1, 'veteran', 1)`, [a]);
  await call(a, `select public.set_showcase(array['arc-tree','arc-car'], array['veteran'])`);
  let sh = (await call(b, `select * from public.friend_profile($1)`, [a])).rows[0] as { show_cards: string[]; show_weapons: string[]; online: boolean };
  assert.deepEqual([sh.show_cards, sh.show_weapons], [['arc-tree', 'arc-car'], ['veteran']]);
  await db.query(`update public.inventory set qty = 0 where user_id = $1 and card_id = 'arc-tree'`, [a]);
  sh = (await call(b, `select * from public.friend_profile($1)`, [a])).rows[0] as typeof sh;
  assert.deepEqual(sh.show_cards, ['arc-car']); // traded away: no longer shown
  await assert.rejects(call(c, `select * from public.friend_profile($1)`, [a]), /friend/);
  for (const f of [`ping()`, `set_showcase('{}', '{}')`, `set_upload(null)`, `my_profile()`]) await assert.rejects(call(null, `select * from public.${f}`), /permission denied/, f);
}

// ---------- 020 achievements ----------
{
  const db = await fresh(true); const a = await user(db), b = await user(db), g = await user(db, { anon: true });
  const call = (uid: string | null, sql: string, args: unknown[] = []) => as(db, uid, () => db.query(sql, args));
  type Ach = { id: string; progress: number; done: boolean; claimed: boolean; reward: number };
  const mine = async (uid: string) => ((await call(uid, `select * from public.my_achievements()`)).rows as Ach[]);
  const get = async (uid: string, id: string) => (await mine(uid)).find((x) => x.id === id)!;
  const led = (uid: string, game: string, rows: [string, number][]) => db.query(
    `insert into public.ledger (user_id, delta, reason, game) select $1, d, r, $2 from unnest($3::text[], $4::numeric[]) with ordinality t (r, d, o) order by o`,
    [uid, game, rows.map((r) => r[0]), rows.map((r) => r[1])]);
  const shards = async (uid: string) => ((await one<{ amount: number }>(db, `select amount from public.dust where user_id = $1`, [uid]))?.amount ?? 0);

  // data: tiers, rewards, readable by everyone
  assert.equal((await as(db, null, () => q(db, `select id from public.achievements where id = 'slots-rounds-1'`))).length, 1);
  assert.equal((await one<{ n: number }>(db, `select count(*)::int n from public.achievements where kind = 'rounds' and game = 'lotto'`)).n, 0);
  await assert.rejects(call(a, `insert into public.achievements (id, game, goal, tier, reward, name_de, name_en) values ('x', 'slots', 1, 1, 1, 'x', 'x')`), /permission denied/);

  // rounds counts own stakes of that game only
  await led(a, 'slots', [['stake', -10], ['payout', 5], ['stake', -10]]);
  await led(a, 'dice', [['stake', -10]]);
  await led(b, 'slots', [['stake', -10]]);
  assert.equal((await get(a, 'slots-rounds-1')).progress, 2);
  assert.equal((await get(b, 'slots-rounds-1')).progress, 1);
  await assert.rejects(call(a, `select public.claim_achievement('slots-rounds-1')`), /notyet/);
  await assert.rejects(call(a, `select public.claim_achievement('nope')`), /id/);

  // streak: a stake wins when its payouts reach 1.5x it; a loss (also a payout equal to the stake) breaks the run
  await led(a, 'coinflip', [['stake', -10], ['payout', 20], ['stake', -10], ['payout', 20], ['stake', -10], ['stake', -10], ['payout', 10],
    ['stake', -10], ['payout', 15], ['payout', 15], ['stake', -10], ['payout', 20], ['stake', -10], ['payout', 20]]);
  assert.equal((await get(a, 'coinflip-streak-3')).progress, 3); // stakes 5-6-7 win (two payouts of one stake add up); 1-2 is a shorter run, 3-4 lose (a payout equal to the stake is a loss)
  assert.equal((await get(a, 'coinflip-streak-3')).done, true);
  assert.equal((await get(a, 'coinflip-streak-5')).done, false);
  assert.equal((await get(b, 'coinflip-streak-3')).progress, 0);
  // near-certain tiny wins (cash out at 1.2x) do not count: a win needs at least 1.5x the stake
  await led(b, 'mines', Array.from({ length: 6 }, () => [['stake', -10], ['payout', 12]] as [string, number][]).flat());
  assert.equal((await get(b, 'mines-streak-3')).progress, 0);
  await led(b, 'mines', [['stake', -10], ['payout', 15], ['stake', -10], ['payout', 15], ['stake', -10], ['payout', 15]]);
  assert.equal((await get(b, 'mines-streak-3')).progress, 3);
  assert.equal((await one<{ n: number }>(db, `select count(*)::int n from public.achievements where id like 'blackjack-streak-%'`)).n, 0);

  // claim pays once, shards rise by the reward
  const r1 = (await call(a, `select public.claim_achievement('coinflip-streak-3') r`)).rows[0] as { r: { id: string; reward: number; shards: number } };
  assert.deepEqual([r1.r.id, r1.r.reward, r1.r.shards], ['coinflip-streak-3', 30, 30]);
  await assert.rejects(call(a, `select public.claim_achievement('coinflip-streak-3')`), /claimed/);
  assert.equal(await shards(a), 30);
  assert.equal((await get(a, 'coinflip-streak-3')).claimed, true);
  assert.equal((await get(b, 'coinflip-streak-3')).claimed, false);

  // two claims at once: one pays, the other fails
  await led(a, 'dice', Array.from({ length: 9 }, () => ['stake', -1] as [string, number])); // 10 stakes in dice
  const both = await Promise.allSettled([call(a, `select public.claim_achievement('dice-rounds-1')`), call(a, `select public.claim_achievement('dice-rounds-1')`)]);
  assert.equal(both.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(await shards(a), 45);
  assert.equal((await one<{ n: number }>(db, `select count(*)::int n from public.achievement_claims where user_id = $1 and id = 'dice-rounds-1'`, [a])).n, 1);

  // score: verified best only; desc needs >=, asc (secs) needs <=
  const board = async (id: string, uid: string, sc: number) => {
    const run = (await db.query<{ id: string }>(`insert into public.runs (user_id, board, seed, version, finished_at, score, status) values ($1, $2, 1, 'x', now(), $3, 'verified') returning id`, [uid, id, sc])).rows[0].id;
    await db.query(`insert into public.best_scores (board, period, user_id, score, run_id, achieved_at) values ($1, 'all', $2, $3, $4, now())`, [id, uid, sc, run]);
  };
  await board('tanks-campaign', a, 15); await board('ms-medium', a, 200);
  assert.deepEqual([(await get(a, 'tanks-campaign-score-1')).done, (await get(a, 'tanks-campaign-score-2')).done, (await get(a, 'tanks-campaign-score-3')).done], [true, true, false]);
  assert.equal((await get(a, 'tanks-campaign-score-2')).progress, 15);
  assert.deepEqual([(await get(a, 'ms-medium-score-1')).done, (await get(a, 'ms-medium-score-2')).done], [true, false]);
  assert.equal((await get(b, 'ms-medium-score-1')).done, false); // no run = not done, even for asc boards
  await call(a, `select public.claim_achievement('tanks-campaign-score-2')`);
  assert.equal(await shards(a), 245);
  await assert.rejects(call(b, `select public.claim_achievement('tanks-campaign-score-1')`), /notyet/);

  // guests may play along
  await led(g, 'hop', [['stake', -10]]);
  assert.equal((await get(g, 'hop-rounds-1')).progress, 1);

  // no direct access, anon and strangers
  await assert.rejects(call(b, `insert into public.achievement_claims (user_id, id) values ($1, 'slots-rounds-1')`, [b]), /permission denied/);
  await assert.rejects(call(a, `select * from public.achievement_claims`), /permission denied/);
  await assert.rejects(call(b, `delete from public.achievement_claims`), /permission denied/);
  await assert.rejects(call(null, `select * from public.my_achievements()`), /permission denied/);
  await assert.rejects(call(null, `select public.claim_achievement('slots-rounds-1')`), /permission denied/);
  await assert.rejects(call(a, `select public.ach_progress($1, null)`, [a]), /permission denied/);
  assert.equal(await shards(b), 0);
  // re-running the migration changes nothing
  const before = (await one<{ n: number }>(db, `select count(*)::int n from public.achievements`)).n;
  await db.exec(`drop function public.my_achievements()`); // 023 changed its return type
  await db.exec(readFileSync(new URL('020_achievements.sql', dir), 'utf8'));
  assert.equal((await one<{ n: number }>(db, `select count(*)::int n from public.achievements`)).n, before);
  assert.equal((await get(a, 'coinflip-streak-3')).claimed, true);
}

// ---------- 021 party wins ----------
{
  const db = await fresh(true); const a = await user(db), b = await user(db);
  const call = (uid: string | null, sql: string, args: unknown[] = []) => as(db, uid, () => db.query(sql, args));
  type Ach = { id: string; progress: number; done: boolean };
  const get = async (uid: string, id: string) => ((await call(uid, `select * from public.my_achievements()`)).rows as Ach[]).find((x) => x.id === id)!;
  const led = (uid: string, game: string, rows: [string, number][]) => db.query(
    `insert into public.ledger (user_id, delta, reason, game) select $1, d, r, $2 from unnest($3::text[], $4::numeric[]) with ordinality t (r, d, o) order by o`,
    [uid, game, rows.map((r) => r[0]), rows.map((r) => r[1])]);
  // Jass: a won match pays 1.9x; a lost one pays nothing and breaks the streak
  await led(a, 'jass', [['stake', -100], ['payout', 190], ['stake', -100], ['payout', 190], ['stake', -100], ['stake', -100], ['payout', 190]]);
  assert.equal((await get(a, 'jass-streak-2')).progress, 2);
  assert.equal((await get(a, 'jass-streak-2')).done, true);
  assert.equal((await get(a, 'jass-wins-5')).progress, 3);
  assert.equal((await get(b, 'jass-wins-5')).progress, 0);
  // Durak with 4 players: not being the durak pays 1.29x and counts; the durak gets nothing
  await led(a, 'durak', [['stake', -100], ['payout', 129], ['stake', -100], ['payout', 129], ['stake', -100], ['payout', 129], ['stake', -100]]);
  assert.equal((await get(a, 'durak-streak-3')).progress, 3);
  assert.equal((await get(a, 'durak-wins-5')).progress, 3);
  // elsewhere the 1.5x rule stays: 1.29x is no win in coinflip
  await led(a, 'coinflip', [['stake', -100], ['payout', 129], ['stake', -100], ['payout', 129], ['stake', -100], ['payout', 129]]);
  assert.equal((await get(a, 'coinflip-streak-3')).progress, 0);
  // claim works for the new kind and pays once
  await call(a, `select public.claim_achievement('jass-streak-2')`);
  await assert.rejects(call(a, `select public.claim_achievement('jass-streak-2')`), /claimed/);
  await assert.rejects(call(a, `select public.claim_achievement('jass-wins-5')`), /notyet/);
  await assert.rejects(call(a, `select public.ach_progress($1, a) from public.achievements a limit 1`, [a]), /permission denied/);
}

// ---------- 022 wonder pick cost ----------
{
  const db = await fresh(true); const a = await user(db), b = await user(db);
  const call = (uid: string | null, sql: string, args: unknown[] = []) => as(db, uid, () => db.query(sql, args));
  const ids = async (r: number) => (await db.query(`select id from public.cards where series = 1 and rarity = $1 order by id limit 4`, [r])).rows.map((x) => (x as { id: string }).id);
  const [c0, c2, c3, c4] = [await ids(0), await ids(2), await ids(3), await ids(4)];
  const offer = async (u: string, n: number, cs: string[]) => (await db.query(`insert into public.lucky_picks (user_id, cards, day, n) values ($1, $2, public.card_day(), $3) returning id`, [u, cs, n])).rows[0] as { id: string };
  const energy = async (u: string, e: number) => { await call(u, `select * from public.my_supplies()`); await db.query(`update public.dust set energy = $2 where user_id = $1`, [u, e]); };
  const pick = async (u: string, id: string) => (await call(u, `select public.lucky_pick($1, gen_random_uuid()) r`, [id])).rows[0].r as { energy: number; cost: number };
  const holo = await offer(a, 1, [...c0.slice(0, 4), c2[0]]), full = await offer(a, 2, [...c0.slice(0, 3), c2[0], c3[0]]), gold = await offer(a, 3, [...c0.slice(0, 4), c4[0]]);
  // gold costs 4 since 044: with 3 energy refused and nothing booked
  await energy(a, 3);
  await assert.rejects(pick(a, gold.id), /energy/);
  assert.equal((await db.query(`select picked from public.lucky_picks where id = $1`, [gold.id])).rows[0].picked, null);
  // full-art costs 2, holo 1
  const r2 = await pick(a, full.id); assert.deepEqual([r2.cost, r2.energy], [2, 1]);
  await energy(a, 3);
  const r1 = await pick(a, holo.id); assert.deepEqual([r1.cost, r1.energy], [1, 2]);
  await energy(a, 4);
  const r3 = await pick(a, gold.id); assert.deepEqual([r3.cost, r3.energy], [4, 0]);
  // the cost helper is internal
  await assert.rejects(call(b, `select public.lucky_cost('{}')`), /permission denied/);
}

// ---------- 023 achievement rewards ----------
{
  const db = await fresh(true); const a = await user(db), b = await user(db);
  const call = (uid: string | null, sql: string, args: unknown[] = []) => as(db, uid, () => db.query(sql, args));
  const led = (uid: string, game: string, rows: [string, number][]) => db.query(
    `insert into public.ledger (user_id, delta, reason, game) select $1, d, r, $2 from unnest($3::text[], $4::numeric[]) with ordinality t (r, d, o) order by o`,
    [uid, game, rows.map((r) => r[0]), rows.map((r) => r[1])]);
  const claim = async (uid: string, id: string) => (await call(uid, `select public.claim_achievement($1) r`, [id])).rows[0].r as Record<string, number | string | null>;
  const bal = async (uid: string) => Number((await db.query(`select balance from public.wallets where user_id = $1`, [uid])).rows[0].balance);
  const sup = async (uid: string) => (await db.query(`select energy, tokens, amount from public.dust where user_id = $1`, [uid])).rows[0] as { energy: number; tokens: number; amount: number };
  // 100 rounds: 5 000 credits, booked as reward
  await led(a, 'dice', Array.from({ length: 100 }, () => ['stake', -1] as [string, number]));
  const before = await bal(a);
  const r = await claim(a, 'dice-rounds-2');
  assert.equal(r.kind, 'credits'); assert.equal(await bal(a), before + 5000); assert.equal(Number(r.balance), before + 5000);
  assert.equal((await db.query(`select count(*)::int n from public.ledger where user_id = $1 and reason = 'reward' and delta = 5000`, [a])).rows[0].n, 1);
  // jass: 5 wins give a trade token; with 3 tokens the claim still works (031 pays credits instead, tested below)
  await led(a, 'jass', Array.from({ length: 5 }, () => [['stake', -100], ['payout', 190]] as [string, number][]).flat());
  await call(a, `select * from public.my_supplies()`);
  await db.query(`update public.dust set tokens = 3 where user_id = $1`, [a]);
  await db.query(`update public.dust set tokens = 1 where user_id = $1`, [a]);
  const t = await claim(a, 'jass-wins-5'); assert.equal(t.kind, 'tokens'); assert.equal((await sup(a)).tokens, 2);
  await assert.rejects(claim(a, 'jass-wins-5'), /claimed/);
  // 5 coinflip wins in a row give 1 energy
  await led(a, 'coinflip', Array.from({ length: 5 }, () => [['stake', -10], ['payout', 20]] as [string, number][]).flat());
  await db.query(`update public.dust set energy = 0 where user_id = $1`, [a]);
  assert.equal((await claim(a, 'coinflip-streak-5')).kind, 'energy'); assert.equal((await sup(a)).energy, 1);
  // a hidden card: unknown before the claim, in the inventory after it
  const card = (await db.query(`select id from public.cards where rarity = 4 order by id limit 1`)).rows[0].id as string;
  await db.query(`update public.achievements set card_id = $1 where id = 'coinflip-streak-3'`, [card]);
  type Row = { id: string; hidden_card: boolean; card_id: string | null; reward_kind: string };
  const row = async (uid: string) => ((await call(uid, `select * from public.my_achievements()`)).rows as Row[]).find((x) => x.id === 'coinflip-streak-3')!;
  assert.deepEqual([(await row(a)).hidden_card, (await row(a)).card_id], [true, null]);
  await assert.rejects(call(b, `select card_id from public.achievements`), /permission denied/);
  assert.equal((await claim(a, 'coinflip-streak-3')).card, card);
  assert.equal((await row(a)).card_id, card);
  assert.equal((await db.query(`select qty from public.inventory where user_id = $1 and card_id = $2`, [a, card])).rows[0].qty, 1);
  // crafting costs 20x the disenchant value
  await db.query(`insert into public.dust (user_id, amount) values ($1, 99) on conflict (user_id) do update set amount = 99`, [b]);
  const common = (await db.query(`select id from public.cards where rarity = 0 order by id limit 1`)).rows[0].id as string;
  await assert.rejects(call(b, `select public.craft($1)`, [common]), /dust/);
  await db.query(`update public.dust set amount = 100 where user_id = $1`, [b]);
  assert.equal((await call(b, `select public.craft($1) v`, [common])).rows[0].v, 0);
}

// ---------- 024 exclusive cards ----------
{
  const db = await fresh('028'); const a = await user(db);
  const call = (uid: string | null, sql: string, args: unknown[] = []) => as(db, uid, () => db.query(sql, args));
  for (const f of ['025_special_achievements.sql', '026_more_exclusive_cards.sql', '027_party_achievements.sql']) await db.exec(readFileSync(new URL(f, dir), 'utf8')); // repeat safe
  assert.equal((await db.query(`select count(*)::int n from public.cards where series = 2 and rarity = 3`)).rows[0].n, 27);
  // each exclusive card sits on exactly one special achievement (025), none on the 250-rounds tier any more
  assert.deepEqual((await db.query(`select card_id, count(*)::int n from public.achievements where card_id is not null group by 1 order by 1`)).rows.map((x) => (x as { n: number }).n), Array(27).fill(1)); // every exclusive card is reachable (027 adds doodle, ships, slf, lotto)
  assert.equal((await db.query(`select card_id from public.achievements where id = 'blackjack-wins-150'`)).rows[0].card_id, 'ach-blackjack');
  assert.equal((await db.query(`select count(*)::int n from public.achievements where kind = 'rounds' and goal > 250`)).rows[0].n, 0);
  // exclusives cannot be crafted, however many shards; series 1 still can
  await db.query(`insert into public.dust (user_id, amount) values ($1, 1000000) on conflict (user_id) do update set amount = 1000000`, [a]);
  await assert.rejects(call(a, `select public.craft('ach-blackjack')`), /card/);
  assert.equal((await db.query(`select count(*)::int n from public.inventory where user_id = $1`, [a])).rows[0].n, 0);
  await call(a, `select public.craft('tank-hunter')`);
  // packs never contain them
  for (let i = 0; i < 5; i++) {
    const r = (await call(a, `select public.open_pack('basis', $1) r`, [crypto.randomUUID()]).catch(() => null))?.rows[0] as { r: { cards: string[] } } | undefined;
    if (r) assert.ok(r.r.cards.every((c) => !c.startsWith('ach-')));
  }
}

// ---------- 025 special achievements ----------
{
  const db = await fresh(true); const a = await user(db);
  const call = (uid: string | null, sql: string, args: unknown[] = []) => as(db, uid, () => db.query(sql, args));
  const led = (uid: string, game: string, rows: [string, number][]) => db.query(
    `insert into public.ledger (user_id, delta, reason, game) select $1, d, r, $2 from unnest($3::text[], $4::numeric[]) with ordinality t (r, d, o) order by o`,
    [uid, game, rows.map((r) => r[0]), rows.map((r) => r[1])]);
  type Row = { id: string; progress: number; done: boolean; extra_kind: string | null; extra: number };
  const row = async (id: string) => ((await call(a, `select * from public.my_achievements()`)).rows as Row[]).find((x) => x.id === id)!;
  // roulette: best round so far x35, then a straight-up hit pays x36
  await led(a, 'roulette', [['stake', -10], ['payout', 350], ['stake', -10], ['stake', -10], ['payout', 20]]);
  assert.deepEqual([(await row('roulette-multi-36')).progress, (await row('roulette-multi-36')).done], [35, false]);
  await assert.rejects(call(a, `select public.claim_achievement('roulette-multi-36')`), /notyet/);
  await led(a, 'roulette', [['stake', -5], ['payout', 180]]);
  const r0 = await row('roulette-multi-36');
  assert.deepEqual([r0.progress, r0.done, r0.extra_kind, r0.extra], [36, true, 'energy', 1]);
  // two rewards at once: credits and energy, plus the hidden card; with energy full nothing is booked
  await call(a, `select * from public.my_supplies()`);
  await db.query(`update public.dust set energy = 3 where user_id = $1`, [a]);
  const bal = async () => Number((await db.query(`select balance from public.wallets where user_id = $1`, [a])).rows[0].balance);
  const b0 = await bal();
  await db.query(`update public.dust set energy = 1 where user_id = $1`, [a]);
  const c = (await call(a, `select public.claim_achievement('roulette-multi-36') r`)).rows[0].r as Record<string, unknown>;
  assert.deepEqual([c.card, c.extra_kind, Number(c.energy)], ['ach-roulette', 'energy', 2]);
  assert.equal(await bal(), b0 + 15000);
  assert.equal((await db.query(`select qty from public.inventory where user_id = $1 and card_id = 'ach-roulette'`, [a])).rows[0].qty, 1);
  // streaks still work on the new progress function (jass: 6 won matches in a row)
  await led(a, 'jass', Array.from({ length: 6 }, () => [['stake', -100], ['payout', 190]] as [string, number][]).flat());
  assert.equal((await row('jass-streak-6')).done, true);
  assert.equal((await row('jass-wins-5')).progress, 6);
  // bulk disenchant keeps gold/secret and exclusive duplicates unless asked
  await db.query(`insert into public.inventory (user_id, card_id, qty) values ($1, 'ach-roulette', 3), ($1, 'place-jackpot', 2), ($1, 'tank-hunter', 3)
    on conflict (user_id, card_id) do update set qty = excluded.qty`, [a]);
  await call(a, `select public.disenchant_dupes(1)`);
  const q = async (id: string) => (await db.query(`select qty from public.inventory where user_id = $1 and card_id = $2`, [a, id])).rows[0].qty;
  assert.deepEqual([await q('ach-roulette'), await q('place-jackpot'), await q('tank-hunter')], [3, 2, 1]);
  await call(a, `select public.disenchant_dupes(1, true)`);
  assert.deepEqual([await q('ach-roulette'), await q('place-jackpot')], [1, 1]);
  // 027 party games: ships streak of 6 won matches gives the card; a refunded stake (1x) breaks the streak and is no win
  await led(a, 'ships', Array.from({ length: 5 }, () => [['stake', -50], ['payout', 100]] as [string, number][]).flat());
  await led(a, 'ships', [['stake', -50], ['payout', 50], ['stake', -50], ['payout', 100]]);
  assert.deepEqual([(await row('ships-streak-6')).progress, (await row('ships-wins-5')).progress], [5, 6]);
  await assert.rejects(call(a, `select public.claim_achievement('ships-streak-6')`), /notyet/);
  await led(a, 'ships', Array.from({ length: 5 }, () => [['stake', -50], ['payout', 100]] as [string, number][]).flat());
  assert.equal((await row('ships-streak-6')).done, true);
  await db.query(`update public.dust set energy = 0, tokens = 0 where user_id = $1`, [a]);
  assert.equal((await call(a, `select public.claim_achievement('ships-streak-6') r`)).rows[0].r.card, 'ach-ships');
  // lotto: four right on one of two tickets (bet 10 each, 85.2x) = x42 on the whole stake, not yet x80; the daily lotto (reason 'lotto') never counts
  await led(a, 'lotto', [['stake', -20], ['payout', 852], ['lotto', 100000]]);
  assert.deepEqual([(await row('lotto-multi-80')).progress, (await row('lotto-wins-3')).progress], [42, 1]);
  await led(a, 'lotto', [['stake', -10], ['payout', 852]]);
  assert.equal((await row('lotto-multi-80')).done, true);
}

// ---------- 029 special achievements, unlock-only titles, avatars in ranks/trades, trade log ----------
{
  const db = await fresh('030z');
  await db.exec(readFileSync(new URL('029_special_achievements_titles_profiles.sql', dir), 'utf8')); // repeat safe
  const call = (uid: string | null, sql: string, args: unknown[] = []) => as(db, uid, () => db.query(sql, args));
  const a = await user(db);
  const b = await user(db);
  const c = await user(db);
  await db.query(
    `update public.profiles set guest = false, created_at = now() - interval '10 days', avatar = 'arc-car', photo = 'https://lh3.googleusercontent.com/a/test' where id = $1`,
    [a],
  );
  await db.query(
    `update public.profiles set guest = false, created_at = now() - interval '10 days', avatar = 'tank-hunter', photo = 'https://lh3.googleusercontent.com/b/test', upload = $1 || '/abcdef1234.webp' where id = $1`,
    [b],
  );
  await db.query(`insert into public.friends (from_id, to_id, accepted) values ($1, $2, true)`, [a, b]);

  // shop_list keeps 12 store items (this block stops before 051); unlock-only titles cannot be bought or equipped before unlocking
  assert.equal((await call(a, `select * from public.shop_list()`)).rows.length, 12);
  await db.query(`update public.wallets set balance = 50000 where user_id in ($1, $2)`, [a, b]);
  await assert.rejects(call(a, `select public.buy_item('title-eagle-eye', $1)`, [crypto.randomUUID()]), /item/);
  await assert.rejects(call(a, `select public.set_cosmetic('title', 'title-eagle-eye')`), /item/);

  // cups-streak-6 grants title-eagle-eye when claimed, then equips cleanly and appears in my_profile()
  for (let i = 0; i < 6; i++) {
    await db.query(`insert into public.ledger (user_id, delta, reason, game) values ($1, -10, 'stake', 'cups'), ($1, 20, 'payout', 'cups')`, [a]);
  }
  const claimed = (await call(a, `select public.claim_achievement('cups-streak-6') r`)).rows[0].r as { title: string; card: string | null };
  assert.deepEqual([claimed.title, claimed.card], ['title-eagle-eye', null]);
  await call(a, `select public.set_cosmetic('title', 'title-eagle-eye')`);
  const profA = (await call(a, `select * from public.my_profile()`)).rows[0] as { title: string; avatar: string };
  assert.deepEqual([profA.title, profA.avatar], ['title-eagle-eye', 'arc-car']);

  // top_scores exposes avatar/title to everyone, but photo/upload only to self & accepted friends
  const runA = (await db.query<{ id: string }>(`insert into public.runs (user_id, board, seed, version, finished_at, score, status) values ($1, 'snake', 1, 'x', now(), 42, 'verified') returning id`, [a])).rows[0].id;
  const runB = (await db.query<{ id: string }>(`insert into public.runs (user_id, board, seed, version, finished_at, score, status) values ($1, 'snake', 1, 'x', now(), 30, 'verified') returning id`, [b])).rows[0].id;
  await db.query(`insert into public.best_scores (user_id, board, period, score, run_id, achieved_at) values ($1, 'snake', 'all', 42, $3, now()), ($2, 'snake', 'all', 30, $4, now())`, [a, b, runA, runB]);
  const topAnon = (await call(null, `select * from public.top_scores('snake', 'all', 10, 'all')`)).rows as { uid: string; avatar: string | null; photo: string | null; upload: string | null; title: string | null }[];
  assert.equal(topAnon[0].avatar, 'arc-car');
  assert.equal(topAnon[0].title, 'title-eagle-eye');
  assert.equal(topAnon[0].photo, null);
  assert.equal(topAnon[0].upload, null);
  const topStranger = (await call(c, `select * from public.top_scores('snake', 'all', 10, 'all')`)).rows as { photo: string | null; upload: string | null }[];
  assert.deepEqual([topStranger[0].photo, topStranger[0].upload], [null, null]);
  const topFriend = (await call(b, `select * from public.top_scores('snake', 'all', 10, 'all')`)).rows as { uid: string; photo: string | null; upload: string | null }[];
  const friendRowB = topFriend.find((r) => r.uid === b)!;
  assert.ok(friendRowB.photo && friendRowB.upload);
  const rowsBView = (await call(b, `select * from public.top_scores('snake', 'all', 10, 'friends')`)).rows as { uid: string; photo: string | null }[];
  assert.ok(rowsBView.find((r) => r.uid === a)?.photo);

  // trades: profile fields on my_trades(), decline/cancel set done_at, old declined/cancelled/expired disappear after 3 days
  await db.query(`insert into public.dust (user_id, tokens, refill_day) values ($1, 3, public.card_day()), ($2, 3, public.card_day()) on conflict (user_id) do update set tokens = 3, refill_day = public.card_day()`, [a, b]);
  await db.query(`insert into public.inventory (user_id, card_id, qty) values ($1, 'arc-car', 2), ($2, 'tank-hunter', 2) on conflict (user_id, card_id) do update set qty = 2`, [a, b]);
  const tDone = (await call(a, `select public.offer_trade($1, '[{"card":"arc-car","qty":1}]'::jsonb, '[{"card":"tank-hunter","qty":1}]'::jsonb) id`, [b])).rows[0].id as string;
  await call(b, `select public.accept_trade($1, $2)`, [tDone, crypto.randomUUID()]);
  await db.query(`insert into public.dust (user_id, tokens, refill_day) values ($1, 3, public.card_day()), ($2, 3, public.card_day()) on conflict (user_id) do update set tokens = 3, refill_day = public.card_day()`, [a, b]);
  const tDec = (await call(a, `select public.offer_trade($1, '[{"card":"arc-car","qty":1}]'::jsonb, '[]'::jsonb) id`, [b])).rows[0].id as string;
  await call(b, `select public.decline_trade($1)`, [tDec]);
  const tCan = (await call(a, `select public.offer_trade($1, '[{"card":"arc-car","qty":1}]'::jsonb, '[]'::jsonb) id`, [b])).rows[0].id as string;
  await call(a, `select public.cancel_trade($1)`, [tCan]);
  const rowsNow = (await call(a, `select * from public.my_trades()`)).rows as { id: string; status: string; other_avatar: string | null; other_photo: string | null }[];
  assert.equal(rowsNow.length, 3);
  assert.equal(rowsNow[0].other_avatar, 'tank-hunter');
  assert.ok(rowsNow[0].other_photo);
  // age declined/cancelled > 3d and done 5d ago (< 14d): only done remains
  await db.query(`update public.trades set done_at = now() - interval '4 days' where id = any($1::uuid[])`, [[tDec, tCan]]);
  await db.query(`update public.trades set created_at = now() - interval '5 days', done_at = now() - interval '5 days' where id = $1`, [tDone]);
  const rowsAged = (await call(a, `select * from public.my_trades()`)).rows as { id: string; status: string }[];
  assert.deepEqual(rowsAged.map((r) => r.id), [tDone]);

  // record_feat: nobody but the server may unlock feats (a client could claim rewards it never earned)
  await assert.rejects(call(null, `select public.record_feat('blackjack-feat-natural')`), /permission denied/);
  await assert.rejects(call(a, `select public.record_feat('blackjack-feat-natural')`), /permission denied/);
  await db.query(`insert into public.achievement_feats (user_id, id) values ($1, 'blackjack-feat-natural')`, [a]); // as the server would

  // highstake & highwin progress + achievement_claims -> title backfill
  await db.query(`insert into public.ledger (user_id, delta, reason, game) values ($1, -1200, 'stake', 'holdem'), ($1, 2400, 'payout', 'holdem'), ($1, -500, 'stake', 'derby'), ($1, 12000, 'payout', 'derby')`, [a]);
  type AchRow = { id: string; progress: number; done: boolean; title_id: string | null };
  const achs = (await call(a, `select * from public.my_achievements()`)).rows as AchRow[];
  const byId = (id: string) => achs.find((x) => x.id === id)!;
  assert.deepEqual([byId('blackjack-feat-natural').progress, byId('blackjack-feat-natural').done], [1, true]);
  assert.deepEqual([byId('holdem-highstake-1000').progress, byId('holdem-highstake-1000').done], [1200, true]);
  assert.deepEqual([byId('derby-highwin-10000').progress, byId('derby-highwin-10000').done], [12000, true]);
  assert.equal(byId('doodle-streak-6').title_id, 'title-master-sketcher');

  // simulate a legacy claim before title_id existed, then re-run 029 backfill
  await db.query(`insert into public.achievement_claims (user_id, id) values ($1, 'doodle-streak-6') on conflict do nothing`, [a]);
  await db.query(`delete from public.owned_items where user_id = $1 and item_id = 'title-master-sketcher'`, [a]);
  await db.exec(readFileSync(new URL('029_special_achievements_titles_profiles.sql', dir), 'utf8'));
  assert.equal((await db.query(`select 1 from public.owned_items where user_id = $1 and item_id = 'title-master-sketcher'`, [a])).rows.length, 1);
}

// ---------- 031 claim overflow, quest credits, higher daily lotto ----------
{
  const { DAILY_PRIZE, RANKS } = await import('../src/games/lotto.ts');
  const db = await fresh(true); const a = await user(db), b = await user(db);
  const call = (uid: string | null, sql: string, args: unknown[] = []) => as(db, uid, () => db.query(sql, args));
  const bal = async (u: string) => Number((await db.query(`select balance from public.wallets where user_id = $1`, [u])).rows[0].balance);
  const rewards = async (u: string) => Number((await db.query(`select coalesce(sum(delta), 0) s from public.ledger where user_id = $1 and reason = 'reward'`, [u])).rows[0].s);
  const led = (uid: string, game: string, rows: [string, number][]) => db.query(
    `insert into public.ledger (user_id, delta, reason, game) select $1, d, r, $2 from unnest($3::text[], $4::numeric[]) with ordinality t (r, d, o) order by o`,
    [uid, game, rows.map((r) => r[0]), rows.map((r) => r[1])]);
  type Cl = { energy: number; tokens: number; overflow_credits: number; balance: number };
  const claim = async (u: string, id: string) => (await call(u, `select public.claim_achievement($1) r`, [id])).rows[0].r as Cl;

  // achievement with energy full: claim works, the energy part pays 2 500 credits, once
  await led(a, 'roulette', [['stake', -5], ['payout', 180]]);
  await call(a, `select * from public.my_supplies()`); // energy holds 4 since 043
  await db.query(`update public.dust set energy = 4 where user_id = $1`, [a]);
  const b0 = await bal(a);
  const c1 = await claim(a, 'roulette-multi-36'); // 15 000 credits + 1 energy (+ card)
  assert.deepEqual([Number(c1.energy), Number(c1.overflow_credits)], [4, 2500]);
  assert.equal(await bal(a), b0 + 15000 + 2500);
  assert.equal(await rewards(a), 17500);
  await assert.rejects(claim(a, 'roulette-multi-36'), /claimed/);
  assert.equal(await bal(a), b0 + 17500);
  assert.equal((await db.query(`select qty from public.inventory where user_id = $1 and card_id = 'ach-roulette'`, [a])).rows[0].qty, 1);
  // tokens full: 5 jass wins give a token, over the limit it is 2 500 credits
  await led(a, 'jass', Array.from({ length: 5 }, () => [['stake', -100], ['payout', 190]] as [string, number][]).flat());
  await db.query(`update public.dust set tokens = 3 where user_id = $1`, [a]);
  const b1 = await bal(a);
  const c2 = await claim(a, 'jass-wins-5');
  assert.deepEqual([Number(c2.tokens), Number(c2.overflow_credits)], [3, 2500]);
  assert.equal(await bal(a), b1 + 2500);
  // with room nothing is converted
  await led(a, 'coinflip', Array.from({ length: 5 }, () => [['stake', -10], ['payout', 20]] as [string, number][]).flat());
  await db.query(`update public.dust set energy = 0 where user_id = $1`, [a]);
  const b2 = await bal(a);
  const c3 = await claim(a, 'coinflip-streak-5');
  assert.deepEqual([Number(c3.energy), Number(c3.overflow_credits)], [1, 0]);
  assert.equal(await bal(a), b2);
  // not yours, not signed in
  await assert.rejects(claim(b, 'jass-wins-5'), /notyet/);
  await assert.rejects(call(null, `select public.claim_achievement('jass-wins-5')`), /permission denied/);

  // quest: credits only (since 049), once
  const todays = (await q<{ quest: string }>(db, `select quest from public.quests_for(public.card_day()) order by ord`)).map((x) => x.quest);
  const quest = todays.find((x) => ['pack', 'bonus3', 'stake5k', 'win2k'].includes(x))!;
  assert.ok(quest);
  const rows = (await call(b, `select * from public.my_quests()`)).rows as { quest: string; credits: number }[];
  const credits = rows.find((x) => x.quest === quest)!.credits;
  assert.ok(credits >= 500 && credits <= 2500); // 049 raised the hard quests to 2 500
  if (quest === 'pack') await db.query(`insert into public.pack_opens (user_id, pack, cards) values ($1, 'basis', '{}')`, [b]);
  if (quest === 'bonus3') for (let i = 0; i < 3; i++) await db.query(`insert into public.ledger (user_id, delta, reason) values ($1, 1, 'bonus')`, [b]);
  if (quest === 'stake5k') await db.query(`insert into public.ledger (user_id, delta, reason, game) values ($1, -5000, 'stake', 'lotto')`, [b]);
  if (quest === 'win2k') await db.query(`insert into public.ledger (user_id, delta, reason, game) values ($1, 2000, 'payout', 'lotto')`, [b]);
  const bb = await bal(b);
  await call(b, `select * from public.claim_quest($1)`, [quest]);
  assert.equal(await bal(b), bb + credits);
  assert.equal(await rewards(b), credits);
  await assert.rejects(call(b, `select * from public.claim_quest($1)`, [quest]), /claimed/);
  assert.equal(await bal(b), bb + credits);
  await assert.rejects(call(a, `select * from public.claim_quest($1)`, [quest]), /progress/);
  await assert.rejects(call(a, `select public.quest_credits('pack')`), /permission denied/);

  // daily lotto: every rank pays the DAILY_PRIZE amount (the client table), 2 hits without the lucky number nothing
  assert.deepEqual(DAILY_PRIZE, [1_000_000, 100_000, 50_000, 25_000, 10_000, 5_000, 2_500, 1_500, 1_000]);
  const pick = [40, 41, 42, 39, 38, 37];
  for (const [i, [h, star]] of RANKS.entries()) {
    const u = await user(db), day = (await one<{ d: string }>(db, `select (public.lotto_day() - ${10 + i})::text d`)).d;
    const nums = [...[1, 2, 3, 4, 5, 6].slice(0, h), ...pick.slice(0, 6 - h)];
    await call(u, `insert into public.lotto_tickets (day, pid, name, nums, lucky) values (public.lotto_day(), $1, 'T', $2, $3)`, [`device-${i}-0001`, nums, star ? 3 : 4]);
    await db.query(`update public.lotto_tickets set day = $1 where user_id = $2`, [day, u]);
    await db.query(`insert into public.lotto_draws (day, nums, lucky) values ($1, '{1,2,3,4,5,6}', 3)`, [day]);
    const before = await bal(u);
    assert.equal(Number((await call(u, `select public.claim_daily_lotto($1) v`, [day])).rows[0].v), DAILY_PRIZE[i], `rank ${i}`);
    assert.equal(Number((await call(u, `select public.claim_daily_lotto($1) v`, [day])).rows[0].v), 0);
    assert.equal(await bal(u), before + DAILY_PRIZE[i]);
  }
  {
    const u = await user(db), day = (await one<{ d: string }>(db, `select (public.lotto_day() - 30)::text d`)).d;
    await call(u, `insert into public.lotto_tickets (day, pid, name, nums, lucky) values (public.lotto_day(), 'device-lose-01', 'T', '{1,2,40,41,42,39}', 4)`);
    await db.query(`update public.lotto_tickets set day = $1 where user_id = $2`, [day, u]);
    await db.query(`insert into public.lotto_draws (day, nums, lucky) values ($1, '{1,2,3,4,5,6}', 3)`, [day]);
    assert.equal(Number((await call(u, `select public.claim_daily_lotto($1) v`, [day])).rows[0].v), 0);
  }
  // running 031 twice changes nothing
  await db.exec(readFileSync(new URL('031_claim_overflow_quests_lotto.sql', dir), 'utf8'));
  await led(a, 'dice', Array.from({ length: 100 }, () => ['stake', -1] as [string, number]));
  const b3 = await bal(a);
  assert.equal((await claim(a, 'dice-rounds-2')).balance, b3 + 5000);
}

// ---------- 032 server-backed replay feats & abuse protection ----------
{
  const db = await fresh(true);
  await db.exec(readFileSync(new URL('032_server_feats.sql', dir), 'utf8')); // repeat safe
  const call = (uid: string | null, sql: string, args: unknown[] = []) => as(db, uid, () => db.query(sql, args));
  const a = await user(db);
  const b = await user(db);
  const c = await user(db);
  const mkRun = async (uid: string, board: string, score: number, status: 'open' | 'pending' | 'verified' | 'rejected' = 'pending', reason: string | null = null) =>
    (await db.query<{ id: string }>(
      `insert into public.runs (user_id, board, seed, version, finished_at, score, status, reason) values ($1, $2, 1, '3.31.0', $3, $4, $5, $6) returning id`,
      [uid, board, status === 'open' ? null : new Date().toISOString(), status === 'open' ? null : score, status, reason],
    )).rows[0].id;
  type Ach = { id: string; goal: number; progress: number; done: boolean; claimed: boolean };
  const myAch = async (uid: string) => (await call(uid, `select * from public.my_achievements()`)).rows as Ach[];
  const byId = async (uid: string, id: string) => (await myAch(uid)).find((x) => x.id === id);

  // Abuse 1: neither anon nor authenticated can call record_feat or record_run_feats
  await assert.rejects(call(null, `select public.record_feat('blackjack-feat-natural')`), /permission denied/);
  await assert.rejects(call(a, `select public.record_feat('crossy-feat-highway')`), /permission denied/);
  const rCrossy = await mkRun(a, 'crossy', 40, 'pending');
  await assert.rejects(call(null, `select public.record_run_feats($1, array['crossy-feat-highway'], 0)`, [rCrossy]), /permission denied/);
  await assert.rejects(call(a, `select public.record_run_feats($1, array['crossy-feat-highway'], 0)`, [rCrossy]), /permission denied/);

  // Abuse 2: client/P2P feats are disabled & hidden from my_achievements and unclaimable
  assert.equal(await byId(a, 'blackjack-feat-natural'), undefined);
  await assert.rejects(call(a, `select public.claim_achievement('blackjack-feat-natural')`), /notyet/);
  assert.ok(await byId(a, 'crossy-feat-highway'));

  // Abuse 3: open or rejected runs, or mismatched board/feat combinations, never unlock anything
  const rOpen = await mkRun(a, 'tanks-rush', 1, 'open');
  await call('service', `select public.record_run_feats($1, array['tanks-feat-boss'], 50)`, [rOpen]);
  const rBad = await mkRun(a, 'crossy', 40, 'pending');
  await call('service', `select public.verify_run($1, false, 40, 'replay')`, [rBad]);
  await call('service', `select public.record_run_feats($1, array['crossy-feat-highway'], 0)`, [rBad]);
  const rWrongGame = await mkRun(a, 'crossy', 40, 'pending');
  await call('service', `select public.verify_run($1, true, 40, null)`, [rWrongGame]);
  await call('service', `select public.record_run_feats($1, array['tetris-feat-quad', 'blackjack-feat-natural'], 99)`, [rWrongGame]);
  assert.equal((await byId(a, 'crossy-feat-highway'))!.done, false);
  assert.equal((await byId(a, 'tetris-feat-quad'))!.done, false);
  assert.equal((await byId(a, 'tanks-feat-boss'))!.done, false);
  assert.equal((await byId(a, 'tanks-feat-kills'))!.progress, 0);

  // Normal case 1: verified crossy run unlocks crossy-feat-highway and claims once
  await call('service', `select public.verify_run($1, true, 40, null)`, [rCrossy]);
  await call('service', `select public.record_run_feats($1, array['crossy-feat-highway'], 0)`, [rCrossy]);
  assert.equal((await byId(a, 'crossy-feat-highway'))!.done, true);
  await call(a, `select public.claim_achievement('crossy-feat-highway')`);
  await assert.rejects(call(a, `select public.claim_achievement('crossy-feat-highway')`), /claimed/);

  // Normal case 2 + review outlier gating for tanks kills & boss
  const rRush = await mkRun(a, 'tanks-rush', 1, 'pending');
  assert.equal((await call('service', `select public.verify_run($1, true, 1, null) v`, [rRush])).rows[0].v, 'verified');
  await call('service', `select public.record_run_feats($1, array['tanks-feat-boss'], 45)`, [rRush]);
  assert.equal((await byId(a, 'tanks-feat-boss'))!.done, true);
  assert.deepEqual([(await byId(a, 'tanks-feat-kills'))!.progress, (await byId(a, 'tanks-feat-kills'))!.goal, (await byId(a, 'tanks-feat-kills'))!.done], [45, 100, false]);

  // Seed user b with low score on tanks-campaign (2) so user a's score 6 triggers 'review'
  const rB = await mkRun(b, 'tanks-campaign', 2, 'pending');
  await call('service', `select public.verify_run($1, true, 2, null)`, [rB]);
  const rOutRej = await mkRun(a, 'tanks-campaign', 6, 'pending');
  assert.equal((await call('service', `select public.verify_run($1, true, 6, null) v`, [rOutRej])).rows[0].v, 'pending');
  await call('service', `select public.record_run_feats($1, array[]::text[], 60)`, [rOutRej]);
  // While pending review, kills must NOT count!
  assert.equal((await byId(a, 'tanks-feat-kills'))!.progress, 45);
  // Abuse 4: rejected outlier clears kills/feats
  assert.equal((await call('service', `select public.release_run($1, false) v`, [rOutRej])).rows[0].v, 'rejected');
  assert.equal((await byId(a, 'tanks-feat-kills'))!.progress, 45);

  // Release approved outlier -> cumulative kills hit 100 and claim succeeds!
  const rOutOk = await mkRun(a, 'tanks-campaign', 6, 'pending');
  assert.equal((await call('service', `select public.verify_run($1, true, 6, null) v`, [rOutOk])).rows[0].v, 'pending');
  await call('service', `select public.record_run_feats($1, array[]::text[], 55)`, [rOutOk]);
  assert.equal((await call('service', `select public.release_run($1, true) v`, [rOutOk])).rows[0].v, 'verified');
  assert.deepEqual([(await byId(a, 'tanks-feat-kills'))!.progress, (await byId(a, 'tanks-feat-kills'))!.done], [100, true]);
  await call(a, `select public.claim_achievement('tanks-feat-kills')`);

  // Pending review with non-empty feats: staged on run until release_run(true), cleared on release_run(false)
  const rCRevRej = await mkRun(c, 'crossy', 40, 'pending');
  await call('service', `select public.verify_run($1, true, 40, null)`, [rCRevRej]);
  const rARevRej = await mkRun(c, 'crossy', 100, 'pending'); // > 2 * 40 -> review
  assert.equal((await call('service', `select public.verify_run($1, true, 100, null) v`, [rARevRej])).rows[0].v, 'pending');
  await call('service', `select public.record_run_feats($1, array['crossy-feat-highway'], 0)`, [rARevRej]);
  assert.equal((await byId(c, 'crossy-feat-highway'))!.done, false); // not unlocked before approval
  assert.equal((await call('service', `select public.release_run($1, false) v`, [rARevRej])).rows[0].v, 'rejected');
  assert.equal((await byId(c, 'crossy-feat-highway'))!.done, false);

  const rARevOk = await mkRun(c, 'crossy', 100, 'pending'); // > 2 * 40 -> review
  assert.equal((await call('service', `select public.verify_run($1, true, 100, null) v`, [rARevOk])).rows[0].v, 'pending');
  await call('service', `select public.record_run_feats($1, array['crossy-feat-highway'], 0)`, [rARevOk]);
  assert.equal((await byId(c, 'crossy-feat-highway'))!.done, false);
  assert.equal((await call('service', `select public.release_run($1, true) v`, [rARevOk])).rows[0].v, 'verified');
  assert.equal((await byId(c, 'crossy-feat-highway'))!.done, true);

  // Retroactive tanks-feat-boss check from verified run/best_scores on user b (score >= 5 on tanks-campaign)
  const rB2 = await mkRun(b, 'tanks-campaign', 5, 'verified');
  await db.query(`insert into public.best_scores (board, period, user_id, score, run_id, achieved_at) values ('tanks-campaign', 'all', $1, 5, $2, now()) on conflict (board, period, user_id) do update set score = 5`, [b, rB2]);
  assert.equal((await byId(b, 'tanks-feat-boss'))!.done, true);
}

// ---------- 033 weekly tournaments ----------
{
  const db = await fresh(true);
  await db.exec(readFileSync(new URL('033_tournaments.sql', dir), 'utf8')); // repeat safe
  const call = (uid: string | null, sql: string) => as(db, uid, () => db.query<Record<string, any>>(sql));
  const bal = async (u: string) => Number((await db.query<{ balance: string }>(`select balance from public.wallets where user_id = $1`, [u])).rows[0].balance);
  const join = (u: string | null) => call(u, `select public.join_tournament()`);
  const [a, b, c, d] = [await user(db), await user(db), await user(db), await user(db)];

  // guests, visitors and empty wallets stay out; the fee is taken once
  await assert.rejects(join(await user(db, { anon: true })), /guest/);
  await assert.rejects(join(null), /permission denied/);
  const b0 = await bal(a);
  await join(a);
  await assert.rejects(join(a), /joined/);
  assert.equal(await bal(a), b0 - 5000);
  for (const u of [b, c, d]) await join(u);
  await db.query(`update public.wallets set balance = 4999 where user_id = $1`, [await user(db)]);
  await assert.rejects(join((await db.query<{ user_id: string }>(`select user_id from public.wallets where balance = 4999`)).rows[0].user_id), /funds/);
  await assert.rejects(call(a, `select public.pay_tournaments()`), /permission denied/);
  const st = (await call(a, `select public.tournament_state() s`)).rows[0].s;
  assert.deepEqual([st.joined, st.entrants, Number(st.pot), st.top.length], [true, 4, 14000, 0]);

  // nothing to pay while the week runs
  assert.equal((await db.query<{ n: number }>(`select public.pay_tournaments() n`)).rows[0].n, 0);

  // move the whole week 14 days back; runs: only verified ones started after joining count
  const wk = (await db.query<{ w: string }>(`select public.week_key(now() - interval '14 days') w`)).rows[0].w;
  await db.query(`update public.tournament_entries set week = $1, joined_at = now() - interval '14 days 1 minute'`, [wk]);
  const board = (await db.query<{ b: string }>(`select public.tournament_board($1) b`, [wk])).rows[0].b;
  const run = (u: string, score: number, status = 'verified', before = false) => db.query(
    `insert into public.runs (user_id, board, seed, version, started_at, finished_at, score, status)
     values ($1, $2, 1, 'x', now() - interval '14 days' - $5::interval, now() - interval '14 days', $3, $4)`,
    [u, board, score, status, before ? '1 hour' : '0 seconds']);
  await run(a, 50); await run(b, 40); await run(c, 30); await run(d, 20);
  await run(d, 999, 'rejected'); await run(d, 998, 'verified', true);
  const before = [await bal(a), await bal(b), await bal(c), await bal(d)];
  assert.equal((await db.query<{ n: number }>(`select public.pay_tournaments() n`)).rows[0].n, 1);
  const got = async () => [await bal(a) - before[0], await bal(b) - before[1], await bal(c) - before[2], await bal(d) - before[3]];
  assert.deepEqual(await got(), [7000, 4200, 2800, 0]); // 70 % of 4 x 5000
  assert.equal((await db.query<{ n: number }>(`select public.pay_tournaments() n`)).rows[0].n, 0);
  assert.deepEqual(await got(), [7000, 4200, 2800, 0]);
  const last = (await call(a, `select public.tournament_state() s`)).rows[0].s.last;
  assert.deepEqual(last.winners.map((w: any) => Number(w.prize)), [7000, 4200, 2800]);

  // alone: the fee comes back
  const e = await user(db), e0 = await bal(e);
  await join(e);
  const wk2 = (await db.query<{ w: string }>(`select public.week_key(now() - interval '21 days') w`)).rows[0].w;
  await db.query(`update public.tournament_entries set week = $1 where user_id = $2`, [wk2, e]);
  assert.equal((await db.query<{ n: number }>(`select public.pay_tournaments() n`)).rows[0].n, 1);
  assert.equal(await bal(e), e0);
}
{
  const db = await fresh(true);
  const enter = async () => { const u = await user(db); await as(db, u, () => db.query(`select public.join_tournament()`)); return u; };
  const bal = async (u: string) => Number((await db.query<{ balance: string }>(`select balance from public.wallets where user_id = $1`, [u])).rows[0].balance);
  const pay = async () => (await db.query<{ n: number }>(`select public.pay_tournaments() n`)).rows[0].n;
  const move = async (days: number) => {
    await db.query(`update public.tournament_entries set week = public.week_key(now() - $1 * interval '1 day'), joined_at = now() - $1 * interval '1 day' - interval '1 minute' where prize is null`, [days]);
    return (await db.query<{ b: string }>(`select public.tournament_board(public.week_key(now() - $1 * interval '1 day')) b`, [days])).rows[0].b;
  };
  const run = (u: string, board: string, days: number, score: number, status = 'verified') => db.query(
    `insert into public.runs (user_id, board, seed, version, started_at, finished_at, score, status)
     values ($1, $2, 1, 'x', now() - $3 * interval '1 day', now() - $3 * interval '1 day', $4, $5)`, [u, board, days, score, status]);

  // three entrants, two scored, one run still unverified: wait while the week is fresh
  const [a, b, c] = [await enter(), await enter(), await enter()];
  let board = await move(8);
  await run(a, board, 8, 9); await run(b, board, 8, 7); await run(c, board, 8, 99, 'pending');
  const before = [await bal(a), await bal(b), await bal(c)];
  assert.equal(await pay(), 0);
  // eight days after the week it pays anyway; two scorers split the whole pot 50 : 30
  await db.query(`delete from public.runs`);
  board = await move(21);
  await run(a, board, 21, 9); await run(b, board, 21, 7); await run(c, board, 21, 99, 'pending');
  assert.equal(await pay(), 1);
  assert.deepEqual([await bal(a) - before[0], await bal(b) - before[1], await bal(c) - before[2]], [6562, 3937, 0]);

  // nobody played: everybody gets the fee back
  const [d, e] = [await enter(), await enter()];
  await move(35);
  const had = [await bal(d), await bal(e)];
  assert.equal(await pay(), 1);
  assert.deepEqual([await bal(d) - had[0], await bal(e) - had[1]], [5000, 5000]);
}

// ---------- 034/035 quest exchange and daily game bonus ----------
{
  const { dailyGame, dailyClassic, dailySlot, dailyPct } = await import('../src/lib/daily.ts');
  const db = await fresh(true);
  await db.exec(readFileSync(new URL('035_daily_bonus_scaled.sql', dir), 'utf8')); // repeat safe
  await db.exec(readFileSync(new URL('037_daily_bonus_tiers.sql', dir), 'utf8'));
  // the server picks the same games as the client, and the same percentage
  for (let i = 0; i < 800; i++) {
    const d = new Date(Date.UTC(2026, 0, 1 + i)), n = d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
    const got = (await db.query<{ g: string[] }>(`select public.daily_games($1) g`, [n])).rows[0].g;
    assert.deepEqual(got, [dailyGame(n), dailyClassic(n), 'words', 'snake', 'lotto'], String(n));
    assert.equal((await db.query<{ s: string }>(`select public.daily_slot($1) s`, [n])).rows[0].s, dailySlot(n), String(n));
  }
  for (const b of [0, 49999, 50000, 249999, 250000, 400000]) assert.equal(Number((await db.query<{ v: string }>(`select public.daily_bonus(1000, $1) v`, [b])).rows[0].v), dailyPct(b) * 10, String(b));
  const call = (uid: string, sql: string, args: unknown[] = []) => as(db, uid, () => db.query<Record<string, any>>(sql, args));
  const bal = async (u: string) => Number((await db.query<{ balance: string }>(`select balance from public.wallets where user_id = $1`, [u])).rows[0].balance);
  const today = (await db.query<{ g: string[] }>(`select public.daily_games(replace(public.day_key(), '-', '')::int) g`)).rows[0].g;
  const [arcade, classic] = today;
  const other = ['roulette', 'blackjack', 'baccarat'].find((x) => x !== classic && x !== arcade)!;
  const u = await user(db);
  const play = async (game: string, stake: number, win: number) => {
    await call(u, `select public.bet($1, $2)`, [game, stake]);
    return Number((await call(u, `select * from public.pay($1, $2)`, [game, win])).rows[0].bonus);
  };
  assert.equal(await play(other, 100, 200), 0);          // not a daily game
  assert.equal(await play(classic, 1000, 1000), 0);      // money back is no profit
  const b0 = await bal(u);
  assert.equal(await play(classic, 1000, 2000), 80);     // 8 % of 1 000 net
  assert.equal(await bal(u), b0 + 1000 + 80);
  assert.equal(await play(classic, 1000, 0), 0);         // lose it ...
  assert.equal(await play(classic, 1000, 2000), 0);      // ... and win it back: nothing twice

  // rich players get a lower step, and one huge win never pays more than 5 000
  {
    const rich = await user(db);
    const run = async (w: string, balance: number, stake: number, win: number) => {
      await call(w, `select public.bet($1, 1)`, [classic]).catch(() => {}); // creates the wallet
      await db.query(`delete from public.ledger where user_id = $1`, [w]);
      await db.query(`delete from public.rounds where user_id = $1`, [w]);
      await db.query(`update public.wallets set balance = $2 where user_id = $1`, [w, balance]);
      await call(w, `select public.bet($1, $2)`, [classic, stake]);
      return Number((await call(w, `select * from public.pay($1, $2)`, [classic, win])).rows[0].bonus);
    };
    assert.equal(await run(rich, 200000, 1000, 2000), 50);
    // only 100 000 of a day's net count, also when the winnings were already spent
    for (const [net, b, want] of [[5000000, 5010000, 3000], [5000000, 100, 3000], [200000, 100, 5000]]) assert.equal(Number((await db.query<{ v: string }>(`select public.daily_bonus($1, $2) v`, [net, b])).rows[0].v), want);
  }

  // slot of the day: only with the right machine
  if (classic !== 'slots' && arcade !== 'slots') {
    const s = await user(db);
    const slot = (await db.query<{ s: string }>(`select public.daily_slot(replace(public.day_key(), '-', '')::int) s`)).rows[0].s;
    const spin = async (m: string | null) => {
      await call(s, `select public.bet('slots', 100)`);
      return Number((await call(s, `select * from public.pay('slots', 1100, $1)`, [m])).rows[0].bonus);
    };
    assert.equal(await spin(null), 0);
    assert.equal(await spin('nope'), 0);
    assert.ok(await spin(slot) > 0);
  }

  // daily lotto: the prize gets the same bonus, once
  {
    const l = await user(db);
    await call(l, `select public.bet($1, 1)`, [classic]); // creates the wallet
    await db.query(`update public.wallets set balance = 1000 where user_id = $1`, [l]);
    await db.exec(`alter table public.lotto_tickets disable trigger user`);
    await db.query(`insert into public.lotto_draws (day, nums, lucky) values ('2020-01-01', '{1,2,3,4,5,6}', 1)`);
    await db.query(`insert into public.lotto_tickets (user_id, pid, name, day, nums, lucky) values ($1, 'test-pid-1', 'n', '2020-01-01', '{1,2,3,4,5,7}', 2)`, [l]);
    const claim = async () => Number((await call(l, `select public.claim_daily_lotto('2020-01-01') v`)).rows[0].v);
    assert.equal(await claim(), 25000 + 2000);
    assert.equal(await claim(), 0);
    assert.equal(await bal(l), 1000 + 27000);
  }

  // over midnight: yesterday's buy-in cashed out unchanged today is no profit, also in later rounds of the day
  {
    const v = await user(db);
    const bonus = async (win: number) => Number((await call(v, `select * from public.pay($1, $2)`, [classic, win])).rows[0].bonus);
    await call(v, `select public.bet($1, 3000)`, [classic]).catch(async () => { await db.query(`update public.wallets set balance = 100000 where user_id = $1`, [v]); await call(v, `select public.bet($1, 3000)`, [classic]); });
    await db.query(`update public.ledger set created_at = created_at - interval '1 day' where user_id = $1 and reason = 'stake'`, [v]);
    assert.equal(await bonus(3000), 0);
    await db.query(`update public.rounds set status = 'closed' where user_id = $1`, [v]);
    await call(v, `select public.bet($1, 100)`, [classic]);
    assert.equal(await bonus(200), 8);
  }

  // full storage: since 049 a single quest pays only its credits (the 2 500 for full storage moved to the bonus for all three, see the 049 block)
  const q = await user(db);
  const first = (await db.query<{ quest: string }>(`select quest from public.quests_for(public.card_day()) order by ord`)).rows;
  const idx = first.findIndex((x) => ['pack', 'bonus3', 'stake5k', 'win2k'].includes(x.quest)), quest = first[idx].quest;
  if (quest === 'pack') await db.query(`insert into public.pack_opens (user_id, pack, cards) values ($1, 'basis', '{}')`, [q]);
  if (quest === 'bonus3') for (let i = 0; i < 3; i++) await db.query(`insert into public.ledger (user_id, delta, reason) values ($1, 1, 'bonus')`, [q]);
  if (quest === 'stake5k') await db.query(`insert into public.ledger (user_id, delta, reason, game) values ($1, -5000, 'stake', 'lotto')`, [q]);
  if (quest === 'win2k') await db.query(`insert into public.ledger (user_id, delta, reason, game) values ($1, 2000, 'payout', 'lotto')`, [q]);
  await call(q, `select * from public.my_supplies()`);
  await db.query(`update public.dust set energy = 3, tokens = 3 where user_id = $1`, [q]);
  const credits = (await db.query<{ c: number }>(`select public.quest_credits($1) c`, [quest])).rows[0].c;
  const had = await bal(q);
  const r = (await call(q, `select * from public.claim_quest($1)`, [quest])).rows[0];
  assert.deepEqual([r.energy, r.tokens], [3, 3]);
  assert.equal(await bal(q), had + credits);
  await assert.rejects(call(q, `select * from public.claim_quest($1)`, [quest]), /claimed/);
}

// ---------- 036 verify on finish ----------
{
  const db = await fresh(true);
  await db.exec(`create schema vault; create table vault.decrypted_secrets (name text, decrypted_secret text);
    create schema net; create table net.sent (url text, headers jsonb);
    create function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql as 'insert into net.sent values (url, headers); select 1::bigint';`);
  const u = await user(db);
  const pend = async () => {
    const id = (await db.query<{ id: string }>(`insert into public.runs (user_id, board, seed, version) values ($1, 'snake', 1, '1.0.0') returning id`, [u])).rows[0].id;
    await db.query(`update public.runs set status = 'pending' where id = $1`, [id]);
    return id;
  };
  const sent = async () => (await db.query<{ url: string; headers: any }>(`select * from net.sent`)).rows;
  await pend();
  assert.equal((await sent()).length, 0); // no token: nothing happens
  await db.exec(`insert into vault.decrypted_secrets values ('github_dispatch_token', 'test-token')`);
  const id = await pend();
  await db.query(`update public.runs set status = 'verified' where id = $1`, [id]);
  assert.equal((await sent()).length, 1);
  assert.equal((await sent())[0].headers.Authorization, 'Bearer test-token');
  await db.exec(`drop function net.http_post(text, jsonb, jsonb)`);
  await pend(); // a failing call never blocks saving the run
}

// ---------- 038 endless tanks ----------
{
  const db = await fresh(true);
  await db.exec(readFileSync(new URL('038_tanks_endless.sql', dir), 'utf8')); // repeat safe
  const call = (uid: string | null | 'service', sql: string, args: unknown[] = []) => as(db, uid, () => db.query<Record<string, any>>(sql, args));
  const a = await user(db), b = await user(db);
  assert.deepEqual(await one(db, `select sort, max_score, verify from public.boards where id = 'tanks-endless'`), { sort: 'desc', max_score: 720, verify: 'replay' });
  const ach = async (u: string, id: string) => (await call(u, `select * from public.my_achievements()`)).rows.find((x) => x.id === id)!;

  // a finished run only waits for the replay check; nothing counts before it
  const r = await start(db, a, 'tanks-endless'); await age(db, r.id, 600);
  assert.equal((await finish(db, a, r.id, 12)).status, 'pending');
  assert.equal((await ach(a, 'tanks-endless-score-1')).done, false);
  await assert.rejects(call(a, `select public.claim_achievement('tanks-endless-score-1')`), /notyet/);
  await assert.rejects(call(a, `select public.verify_run($1, true, 12, null)`, [r.id]), /permission denied/);
  await assert.rejects(call(a, `select public.record_run_feats($1, array['tanks-feat-boss'], 40)`, [r.id]), /permission denied/);
  await assert.rejects(call(null, `select public.record_run_feats($1, array['tanks-feat-boss'], 40)`, [r.id]), /permission denied/);

  // verified: achievement, boss feat and kills; claiming works once, only for the player who played
  await call('service', `select public.verify_run($1, true, 12, null)`, [r.id]);
  await call('service', `select public.record_run_feats($1, array['tanks-feat-boss'], 40)`, [r.id]);
  assert.deepEqual([(await ach(a, 'tanks-endless-score-1')).done, (await ach(a, 'tanks-endless-score-2')).done, (await ach(a, 'tanks-endless-score-2')).progress], [true, false, 12]);
  assert.deepEqual([(await ach(a, 'tanks-feat-boss')).done, (await ach(a, 'tanks-feat-kills')).progress], [true, 40]);
  await call(a, `select public.claim_achievement('tanks-endless-score-1')`);
  await assert.rejects(call(a, `select public.claim_achievement('tanks-endless-score-1')`), /claimed/);
  await assert.rejects(call(b, `select public.claim_achievement('tanks-endless-score-1')`), /notyet/);
  await assert.rejects(call(null, `select public.claim_achievement('tanks-endless-score-1')`), /permission denied/);

  // faster than one room per 5 s is rejected
  const fast = await start(db, b, 'tanks-endless'); await age(db, fast.id, 20);
  assert.equal((await finish(db, b, fast.id, 30)).reason, 'too_fast');
}

// ---------- 039 card duel ----------
{
  const { CARD_SET_1, CARD_ACH } = await import('../src/lib/cardSet1.ts');
  const { total, values, cost } = await import('../src/games/duel.ts');
  const db = await fresh(true);
  await db.exec(readFileSync(new URL('045_duel2.sql', dir), 'utf8')); // repeat safe
  await db.exec(readFileSync(new URL('050_card_stats_all.sql', dir), 'utf8')); // repeat safe, stats stay the same
  await db.exec(readFileSync(new URL('052_duel_stages_rebalance.sql', dir), 'utf8')); // repeat safe; 045 above had put the old decks back
  assert.deepEqual((await db.query(`select n, edge, public.duel_deck_cost(bot) cost, (select count(*)::int from public.cards c where c.id = any (bot)) cards from public.duel_stages where n >= 11 order by n`)).rows,
    [{ n: 11, edge: 3, cost: 18, cards: 6 }, { n: 12, edge: 7, cost: 18, cards: 6 }]);
  { // 039 itself stays repeat safe on the state before 045 (replaying it on top of 045 would bring the old rules back)
    const old = await fresh('044z'); await old.exec(readFileSync(new URL('039_duel.sql', dir), 'utf8'));
  }
  const all = [...CARD_SET_1, ...CARD_ACH];
  const rows = (await db.query<{ id: string; power: number; s1: number; s2: number; grp: string }>(`select id, power, s1, s2, grp from public.cards`)).rows;
  assert.equal(rows.length, all.length);
  for (const c of all) {
    const r = rows.find((x) => x.id === c.id)!;
    assert.deepEqual([r.power, r.s1, r.s2, r.grp], [...values(c), c.group], c.id);
  }
  // server and page count the same, with synergy and field
  const deck = all.filter((c) => c.group === 'tank').slice(0, 3).concat(all.filter((c) => c.group === 'slot').slice(0, 3));
  for (const c of deck) {
    const v = (await db.query<{ v: number }>(`select public.duel_value($1, 1, $2, 'slot') v`, [c.id, deck.map((x) => x.id)])).rows[0].v;
    assert.equal(v, total(c, 1, deck, 'slot'), c.id);
  }

  const call = (uid: string, sql: string, args: unknown[] = []) => as(db, uid, () => db.query<Record<string, any>>(sql, args));
  const j = async (uid: string, sql: string, args: unknown[] = []) => (await call(uid, `select ${sql} r`, args)).rows[0].r;
  const u = await user(db);
  await call(u, `select * from public.my_wallet()`);
  // 045: a deck has at most 18 budget points, so "strong" is the best legal deck (greedy by value, every card must leave one point for each card still missing)
  const strong: string[] = []; let room = 18;
  for (const c of [...CARD_SET_1].sort((a, b) => values(b).reduce((x, y) => x + y) - values(a).reduce((x, y) => x + y))) {
    if (strong.length < 6 && cost(c) + (5 - strong.length) <= room) { strong.push(c.id); room -= cost(c); }
  }
  assert.equal(strong.length, 6);
  await assert.rejects(j(u, `public.duel_save_deck(1, 'A', $1)`, [strong]), /deck/); // not owned
  await db.query(`insert into public.inventory (user_id, card_id, qty) select $1, c, 1 from unnest($2::text[]) c`, [u, strong]);
  await assert.rejects(j(u, `public.duel_save_deck(1, 'A', $1)`, [[...strong.slice(0, 5), strong[0]]]), /deck/); // twice the same card
  await assert.rejects(j(u, `public.duel_save_deck(6, 'A', $1)`, [strong]), /deck/);
  await j(u, `public.duel_save_deck(1, 'A', $1)`, [strong]);
  await assert.rejects(j(u, `public.duel_start(2, 1)`), /locked/);
  await assert.rejects(call(u, `select * from public.duels`), /permission denied/);
  await assert.rejects(call(u, `insert into public.duel_clears (user_id, stage) values ($1, 11)`, [u]), /permission denied/);

  const bal = async () => Number((await db.query<{ balance: string }>(`select balance from public.wallets where user_id = $1`, [u])).rows[0].balance);
  const playOut = async (slot: number, stage: number) => {
    let d = await j(u, `public.duel_start($1, $2)`, [stage, slot]);
    while (d.status === 'open') {
      assert.ok(!('bot_card' in d) && !('bot_hand' in d), 'the bot hand stays hidden');
      assert.equal(d.value === null, d.attack === 'me');
      const hand = d.hand as string[];
      await assert.rejects(j(u, `public.duel_play('nope', 0)`), /card/);
      if (d.attack === 'me') await assert.rejects(j(u, `public.duel_play($1, 3)`, [hand[0]]), /value/);
      // 045: no trump any more; the double mark is only for attackers in R4/R5, so this loop never doubles (see the 045 block)
      d = await j(u, `public.duel_play($1, 0, false)`, [hand[0]]);
    }
    assert.equal(d.hand.length, 0);
    await assert.rejects(j(u, `public.duel_play($1, 0)`, [strong[0]]), /duel/);
    return d;
  };
  // the strongest six cards beat the kitchen table sooner or later; the reward comes exactly once
  const before = await bal();
  let d: any, tries = 0;
  const unrest = () => db.exec(`update public.duel_decks set rest_until = null`); // 045: decks rest 15 minutes after each duel instead of cards being tired
  do { await unrest(); d = await playOut(1, 1); } while (d.status !== 'won' && ++tries < 20);
  assert.equal(d.status, 'won');
  assert.equal(d.reward.credits, 500);
  assert.equal(await bal(), before + 500);
  do { await unrest(); d = await playOut(1, 1); } while (d.status !== 'won' && ++tries < 40);
  assert.equal(d.reward, null);
  assert.equal(await bal(), before + 500);

  // 045: a finished duel (won or lost) puts the deck to rest, the loan deck never rests
  await assert.rejects(j(u, `public.duel_start(1, 1)`), /rest/);
  await unrest();
  await playOut(0, 1);
  assert.deepEqual((await j(u, `public.duel_state()`)).decks.map((x: { rest_until: string | null }) => x.rest_until), [null]);
  // unbeatable home advantage: every round is lost; the deck rests anyway
  await db.exec(`update public.duel_stages set edge = 200 where n = 2`);
  assert.equal((await playOut(1, 2)).status, 'lost');
  const st = await j(u, `public.duel_state()`);
  assert.ok(st.decks[0].rest_until);
  await assert.rejects(j(u, `public.duel_start(1, 1)`), /rest/);
  assert.equal(st.stages.length, 12);
  for (const s of st.stages) assert.equal(new Set(s.bot).size, 6, 'six different cards per bot deck');

  // a boss stage gives a pack with five cards
  await db.query(`insert into public.duel_clears (user_id, stage) values ($1, 2), ($1, 3) on conflict do nothing`, [u]);
  await db.exec(`update public.duel_stages set bot = (select array_agg(id) from (select id from public.cards where series = 1 order by power + s1 + s2 limit 6) x), skill = 0 where n = 4`);
  tries = 0;
  do { await unrest(); d = await playOut(1, 4); } while (d.status !== 'won' && ++tries < 20);
  assert.equal(d.reward.cards.length, 5);
}

// ---------- 040 friend duel with stake ----------
{
  const { CARD_SET_1 } = await import('../src/lib/cardSet1.ts');
  const db = await fresh(true);
  { // 040 and 041 stay repeat safe on the state before 045 (on top of 045 they would bring the old fd_play back); the main db below has 045 loaded: double mark instead of trump
    const old = await fresh('044z');
    await old.exec(readFileSync(new URL('040_friend_duel.sql', dir), 'utf8')); await old.exec(readFileSync(new URL('041_duel_stake_cap.sql', dir), 'utf8'));
  }
  await db.exec(`create or replace function public.trade_start() returns timestamptz language sql stable set search_path = '' as $$ select now() - interval '30 days' $$`);
  const call = (uid: string, sql: string, args: unknown[] = []) => as(db, uid, () => db.query<Record<string, any>>(sql, args));
  const j = async (uid: string, sql: string, args: unknown[] = []) => (await call(uid, `select ${sql} r`, args)).rows[0].r;
  const mk = async (o: { guest?: boolean; young?: boolean } = {}) => {
    const id = await user(db);
    await db.query(`update public.profiles set guest = $2, created_at = now() - interval '${o.young ? 1 : 10} days' where id = $1`, [id, !!o.guest]);
    await call(id, `select * from public.my_wallet()`);
    const deck = CARD_SET_1.slice(0, 6).map((c) => c.id);
    await db.query(`insert into public.inventory (user_id, card_id, qty) select $1, c, 1 from unnest($2::text[]) c`, [id, deck]);
    await j(id, `public.duel_save_deck(1, 'A', $1)`, [deck]);
    return id;
  };
  const befriend = (x: string, y: string) => db.query(`insert into public.friends (from_id, to_id, accepted) values ($1, $2, true)`, [x, y]);
  const bal = async (u: string) => Number((await db.query<{ balance: string }>(`select balance from public.wallets where user_id = $1`, [u])).rows[0].balance);
  const a = await mk(), b = await mk(), c = await mk(), y = await mk({ young: true });
  await befriend(a, b); await befriend(a, y);
  const sum0 = (await bal(a)) + (await bal(b));
  // only friends, valid stake, own deck; money only between grown-up accounts
  await assert.rejects(j(a, `public.fd_invite($1, 1, 100)`, [c]), /friend/);
  await assert.rejects(j(a, `public.fd_invite($1, 1, 100)`, [a]), /self/);
  await assert.rejects(j(a, `public.fd_invite($1, 1, -5)`, [b]), /stake/);
  await assert.rejects(j(a, `public.fd_invite($1, 2, 100)`, [b]), /deck/);
  await assert.rejects(j(a, `public.fd_invite($1, 1, 100)`, [y]), /account/);
  await assert.rejects(j(a, `public.fd_invite($1, 1, 1001)`, [b]), /stake/); // capped at 1000 (041)
  await assert.rejects(db.query(`insert into public.friend_duels (a, b, stake, a_deck, a_hand) values ($1, $2, 5000, '{}', '{}')`, [a, b]), /friend_duels_stake_max/);
  await db.query(`update public.wallets set balance = 500 where user_id = $1`, [c]); await befriend(c, b);
  await assert.rejects(j(c, `public.fd_invite($1, 1, 800)`, [b]), /funds/);
  await j(a, `public.fd_invite($1, 1, 0)`, [y]); // free duels are fine for young accounts
  await assert.rejects(call(a, `select * from public.friend_duels`), /permission denied/);
  let da = await j(a, `public.fd_invite($1, 1, 200)`, [b]);
  assert.equal(await bal(a), sum0 / 2 - 200);
  assert.deepEqual([da.status, da.turn, da.invited_by_me], ['invited', 'opp', true]);
  await assert.rejects(j(c, `public.fd_accept($1, 1)`, [da.id]), /duel/); // not mine
  await assert.rejects(j(a, `public.fd_accept($1, 1)`, [da.id]), /duel/); // inviter cannot accept
  let db_ = await j(b, `public.fd_accept($1, 1)`, [da.id]);
  await assert.rejects(j(b, `public.fd_accept($1, 1)`, [da.id]), /duel/); // twice
  assert.equal(await bal(b), sum0 / 2 - 200);
  assert.deepEqual([db_.status, db_.attack, db_.turn], ['open', 'opp', 'opp']);
  // a attacks: b only sees the value, not the card; wrong side or out of turn fails
  await assert.rejects(j(b, `public.fd_play($1, $2, 0)`, [da.id, db_.hand[0]]), /turn/);
  await assert.rejects(j(c, `public.fd_play($1, $2, 0)`, [da.id, db_.hand[0]]), /duel/);
  await assert.rejects(j(a, `public.fd_play($1, $2, 3)`, [da.id, da.hand[0]]), /value/);
  // 045: no trump; doubling in round 1 is refused (only R4/R5), a plain attack goes through
  await assert.rejects(j(a, `public.fd_play($1, $2, 1, true)`, [da.id, da.hand[0]]), /double/);
  da = await j(a, `public.fd_play($1, $2, 1)`, [da.id, da.hand[0]]);
  assert.deepEqual([da.turn, da.played, da.can_double], ['opp', CARD_SET_1[0].id, false]);
  db_ = (await j(b, `public.fd_list()`)).find((x: { id: string }) => x.id === da.id);
  assert.deepEqual([db_.turn, db_.value, db_.played], ['me', 1, null]);
  assert.ok(!JSON.stringify(db_).includes('atk_card'));
  await assert.rejects(j(b, `public.fd_play($1, 'tank-boss', 0)`, [da.id]), /card/); // not in hand
  // play it out: every round the attacker lays first, then the defender answers
  for (let r = 1; r <= 6; r++) {
    for (const u of r % 2 ? [a, b] : [b, a]) {
      const d = (await j(u, `public.fd_list()`)).find((x: { id: string }) => x.id === da.id);
      if (d.status !== 'open' || d.turn !== 'me') continue;
      await j(u, `public.fd_play($1, $2, 0)`, [da.id, d.hand[0]]);
    }
  }
  const fa = (await j(a, `public.fd_list()`)).find((x: { id: string }) => x.id === da.id), fb = (await j(b, `public.fd_list()`)).find((x: { id: string }) => x.id === da.id);
  assert.ok(['won', 'lost', 'draw'].includes(fa.status));
  assert.equal(fa.score[0], fb.score[1]);
  assert.equal(fa.status === 'draw' ? 'draw' : fa.status === 'won' ? 'lost' : 'won', fb.status);
  assert.equal((await bal(a)) + (await bal(b)), sum0); // the pot goes to the winner, nothing made or lost
  await assert.rejects(j(a, `public.fd_play($1, $2, 0)`, [da.id, fa.deck[0]]), /duel/);
  await assert.rejects(j(a, `public.fd_leave($1)`, [da.id]), /duel/);
  // withdraw an invitation: stake back; give up: the other gets the pot; a silent opponent loses after 24 h
  const s1 = await bal(a);
  const d2 = await j(a, `public.fd_invite($1, 1, 50)`, [b]);
  await j(a, `public.fd_leave($1)`, [d2.id]);
  assert.equal(await bal(a), s1);
  const d3 = await j(a, `public.fd_invite($1, 1, 50)`, [b]); await j(b, `public.fd_accept($1, 1)`, [d3.id]);
  const sb0 = await bal(b);
  assert.equal((await j(a, `public.fd_leave($1)`, [d3.id])).status, 'lost');
  assert.equal(await bal(b), sb0 + 100);
  const d4 = await j(a, `public.fd_invite($1, 1, 50)`, [b]); await j(b, `public.fd_accept($1, 1)`, [d4.id]);
  await db.query(`update public.friend_duels set moved_at = now() - interval '25 hours' where id = $1`, [d4.id]);
  assert.equal((await j(a, `public.fd_leave($1)`, [d4.id])).status, 'lost'); // a is to move: a idles, a cannot claim
  const d5 = await j(a, `public.fd_invite($1, 1, 50)`, [b]); await j(b, `public.fd_accept($1, 1)`, [d5.id]);
  await db.query(`update public.friend_duels set moved_at = now() - interval '25 hours' where id = $1`, [d5.id]);
  const sa5 = await bal(a);
  await j(a, `public.fd_play($1, $2, 0)`, [d5.id, CARD_SET_1[0].id]);
  await db.query(`update public.friend_duels set moved_at = now() - interval '25 hours' where id = $1`, [d5.id]);
  assert.equal((await j(a, `public.fd_leave($1)`, [d5.id])).status, 'won'); // b had 24 h to answer
  assert.equal(await bal(a), sa5 + 100);
  // two invitations accepted at once with money for only one: one fails with funds, the balance never goes below zero
  const d6 = await j(a, `public.fd_invite($1, 1, 0)`, [b]), d7 = await j(a, `public.fd_invite($1, 1, 0)`, [b]);
  await db.query(`update public.friend_duels set stake = 600 where id in ($1, $2)`, [d6.id, d7.id]);
  await db.query(`update public.wallets set balance = 1000 where user_id = $1`, [b]);
  const res = await Promise.allSettled([j(b, `public.fd_accept($1, 1)`, [d6.id]), j(b, `public.fd_accept($1, 1)`, [d7.id])]);
  assert.equal(res.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(await bal(b), 400);
  // at most 10 running duels (3 are running already: the free one with y, d6 and d7)
  for (let i = 0; i < 7; i++) await j(a, `public.fd_invite($1, 1, 0)`, [b]);
  await assert.rejects(j(a, `public.fd_invite($1, 1, 0)`, [b]), /limit/);
}

// ---------- 045 Duell 2.0: budget, double mark, tie-break, deck rest, deck slots ----------
{
  const { CARD_SET_1, CARD_ACH } = await import('../src/lib/cardSet1.ts');
  const { cost, deckCost, BUDGET, tiebreak, roundScore, CUP } = await import('../src/games/duel.ts');
  const db = await fresh(true);
  await db.exec(readFileSync(new URL('045_duel2.sql', dir), 'utf8')); // repeat safe
  await db.exec(readFileSync(new URL('046_duel_cup.sql', dir), 'utf8'));
  await db.exec(`create or replace function public.trade_start() returns timestamptz language sql stable set search_path = '' as $$ select now() - interval '30 days' $$`);
  const all = [...CARD_SET_1, ...CARD_ACH];
  const call = (uid: string | null, sql: string, args: unknown[] = []) => as(db, uid, () => db.query<Record<string, any>>(sql, args));
  const j = async (uid: string, sql: string, args: unknown[] = []) => (await call(uid, `select ${sql} r`, args)).rows[0].r;
  const bal = async (u: string) => Number((await db.query<{ balance: string }>(`select balance from public.wallets where user_id = $1`, [u])).rows[0].balance);
  const mk = async () => {
    const id = await user(db);
    await call(id, `select * from public.my_wallet()`);
    await db.query(`insert into public.inventory (user_id, card_id, qty) select $1, id, 1 from public.cards`, [id]);
    return id;
  };
  const cheap = CARD_SET_1.filter((c) => cost(c) === 1).slice(0, 6).map((c) => c.id); // cost 6
  const golds = CARD_SET_1.filter((c) => c.rarity === 'gold').map((c) => c.id); // cost 30
  const stage = (n: number) => db.query<{ bot: string[] }>(`select bot from public.duel_stages where n = $1`, [n]).then((r) => r.rows[0].bot);
  const unrest = () => db.exec(`update public.duel_decks set rest_until = null`);

  // the server's cost equals duel.ts, per card
  const sv = new Map((await db.query<{ id: string; k: number }>(`select id, public.duel_cost(id) k from public.cards`)).rows.map((r) => [r.id, r.k]));
  for (const c of all) assert.equal(sv.get(c.id), cost(c), c.id);
  assert.equal(BUDGET, 18);
  // every campaign deck fits the budget; stages 10-12 use the agreed decks at exactly 18
  for (let n = 1; n <= 12; n++) assert.ok(deckCost((await stage(n)).map((id) => all.find((c) => c.id === id)!)) <= BUDGET, 'stage ' + n);
  assert.deepEqual(await stage(11), ['rank-cup-silver', 'rank-stopwatch', 'rank-cup-gold', 'rank-medal', 'rank-hall', 'place-jackpot']);
  for (const n of [10, 11, 12]) assert.equal(deckCost((await stage(n)).map((id) => all.find((c) => c.id === id)!)), 18);
  assert.deepEqual((await db.query(`select n, edge, skill from public.duel_stages where n >= 10 order by n`)).rows, [{ n: 10, edge: 0, skill: 80 }, { n: 11, edge: 3, skill: 90 }, { n: 12, edge: 5, skill: 100 }]);
  // pure helpers: tie-break and doubled rounds
  assert.equal(tiebreak([5, 3]), 'me'); assert.equal(tiebreak([3, 5]), 'them'); assert.equal(tiebreak([4, 4]), null);
  assert.deepEqual(roundScore(70, 60, false), { points: 1, margin: 10 }); assert.deepEqual(roundScore(60, 70, true), { points: 2, margin: 20 });

  // ----- budget -----
  const u = await mk();
  await assert.rejects(j(u, `public.duel_save_deck(1, 'Gold', $1)`, [golds]), /budget/); // 30 > 18
  await j(u, `public.duel_save_deck(1, 'Billig', $1)`, [cheap]);
  await j(u, `public.duel_save_deck(2, 'Voll', $1)`, [await stage(11)]); // exactly 18 is fine
  await assert.rejects(j(u, `public.duel_save_deck(2, 'Zu viel', $1)`, [[...(await stage(11)).slice(1), 'slot-seven-gold']]), /budget/); // 17 + 5 = 22
  const st = await j(u, `public.duel_state()`);
  assert.equal(st.budget, 18); assert.deepEqual(st.decks.map((x: { cost: number }) => x.cost), [6, 18]);
  // a deck over budget that is already stored stays, but cannot start or be sent
  await db.query(`insert into public.duel_decks (user_id, slot, name, cards) values ($1, 2, 'Alt', $2) on conflict (user_id, slot) do update set cards = excluded.cards`, [u, golds]);
  assert.equal((await j(u, `public.duel_state()`)).decks[1].cost, 30);
  await assert.rejects(j(u, `public.duel_start(1, 2)`), /budget/);
  const f = await mk(); await db.query(`insert into public.friends (from_id, to_id, accepted) values ($1, $2, true)`, [u, f]);
  await assert.rejects(j(u, `public.fd_invite($1, 2, 0)`, [f]), /budget/);
  await j(u, `public.fd_invite($1, 1, 0)`, [f]); // the legal deck goes

  // ----- deck slots: 2 open, 3 after stage 4, 4 after stage 8, 5 bought -----
  assert.deepEqual((await j(u, `public.duel_state()`)).slots, { open: 2, open_slots: [1, 2], unlock: { 3: 4, 4: 8 }, price: 25000, bought: false });
  await assert.rejects(j(u, `public.duel_save_deck(3, 'C', $1)`, [cheap]), /slot/);
  await db.query(`insert into public.duel_decks (user_id, slot, name, cards) values ($1, 3, 'Gesperrt', $2)`, [u, cheap]);
  await assert.rejects(j(u, `public.duel_start(1, 3)`), /slot/); // a deck on a closed slot cannot start
  await db.query(`insert into public.duel_clears (user_id, stage) values ($1, 4)`, [u]);
  await j(u, `public.duel_save_deck(3, 'C', $1)`, [cheap]);
  await assert.rejects(j(u, `public.duel_save_deck(4, 'D', $1)`, [cheap]), /slot/);
  await db.query(`insert into public.duel_clears (user_id, stage) values ($1, 8)`, [u]);
  await j(u, `public.duel_save_deck(4, 'D', $1)`, [cheap]);
  await assert.rejects(j(u, `public.duel_save_deck(5, 'E', $1)`, [cheap]), /slot/);
  // slot 5: needs 25 000, once; two buys at once take the money once; visitors and direct table access are refused
  await db.query(`update public.wallets set balance = 24999 where user_id = $1`, [u]);
  await assert.rejects(j(u, `public.duel_buy_slot()`), /funds/);
  assert.equal(await bal(u), 24999);
  await assert.rejects(call(null, `select public.duel_buy_slot()`), /permission denied/);
  await assert.rejects(call(u, `insert into public.duel_slot5 (user_id) values ($1)`, [u]), /permission denied/);
  await db.query(`update public.wallets set balance = 30000 where user_id = $1`, [u]);
  const race = await Promise.allSettled([j(u, `public.duel_buy_slot()`), j(u, `public.duel_buy_slot()`)]);
  assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
  assert.match(String((race.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason), /done/);
  assert.equal(await bal(u), 5000);
  assert.equal((await db.query(`select 1 from public.ledger where user_id = $1 and delta = -25000 and reason = 'shop'`, [u])).rows.length, 1);
  await assert.rejects(j(u, `public.duel_buy_slot()`), /done/); // second call changes nothing
  assert.equal(await bal(u), 5000);
  await j(u, `public.duel_save_deck(5, 'E', $1)`, [cheap]);
  assert.deepEqual((await j(u, `public.duel_state()`)).slots, { open: 5, open_slots: [1, 2, 3, 4, 5], unlock: { 3: 4, 4: 8 }, price: 25000, bought: true });

  // ----- double mark in the bot duel (player attacks R1/R3/R5, bot R2/R4/R6) -----
  await db.query(`update public.duel_decks set rest_until = null`);
  let d = await j(u, `public.duel_start(1, 1)`);
  assert.deepEqual([d.kind, d.can_double, d.bot_double, d.margin], ['campaign', false, false, [0, 0]]);
  const play = (card: string, v: number, dbl = false) => j(u, `public.duel_play($1, $2, $3)`, [card, v, dbl]);
  await assert.rejects(play(d.hand[0], 0, true), /double/); // R1: wrong round
  d = await play(d.hand[0], 0);
  await assert.rejects(play(d.hand[0], 0, true), /double/); // R2: as defender
  d = await play(d.hand[0], 0);
  await db.query(`update public.duels set bot_edge = 100 where user_id = $1`, [u]); // the bot will play at 70+ in R4 and so doubles
  d = await play(d.hand[0], 0); // R3
  assert.equal(d.round, 4); assert.equal(d.attack, 'bot'); assert.equal(d.bot_double, true); assert.equal(d.can_double, false);
  await assert.rejects(play(d.hand[0], 0, true), /double/); // R4: the bot attacks, I cannot double
  const s4 = d.score;
  d = await play(d.hand[0], 0);
  assert.equal(d.last.double, true);
  assert.deepEqual([d.score[0] - s4[0], d.score[1] - s4[1]], d.last.won === 'bot' ? [0, 2] : d.last.won === 'me' ? [2, 0] : [0, 0]); // doubled round = 2 points
  assert.equal(d.round, 5); assert.equal(d.can_double, true); assert.equal(d.bot_double, false);
  await db.query(`update public.duels set double_me = false where user_id = $1`, [u]);
  await assert.rejects(play(d.hand[0], 0, true), /double/); // used up
  await db.query(`update public.duels set double_me = true, bot_edge = 0 where user_id = $1`, [u]);
  const s5 = d.score;
  d = await play(d.hand[0], 0, true);
  assert.equal(d.last.double, true);
  assert.deepEqual([d.score[0] - s5[0], d.score[1] - s5[1]], d.last.won === 'bot' ? [0, 2] : d.last.won === 'me' ? [2, 0] : [0, 0]);
  assert.equal(d.can_double, false); // R6: never
  await assert.rejects(play(d.hand[0], 0, true), /double/);
  d = await play(d.hand[0], 0);
  assert.notEqual(d.status, 'open');
  assert.equal(d.margin.length, 2);

  // ----- tie on points: the larger margin wins, equal means loss -----
  const tie = async (marginMe: number, marginBot: number) => {
    await unrest();
    await j(u, `public.duel_start(1, 0)`);
    await db.query(`update public.duels set round = 6, mine = 3, theirs = 2, margin_me = $2, margin_bot = $3, deck = array['rank-stamp'], hand = array['rank-stamp'],
      bot_deck = array['place-jackpot'], bot_hand = array['place-jackpot'], bot_card = 'place-jackpot', bot_value = 0, bot_edge = 0, field = null where user_id = $1`, [u, marginMe, marginBot]);
    return play('rank-stamp', 0); // the bot wins the round 99 to 33: 3:3 and its margin grows by 66
  };
  let r = await tie(100, 1); assert.deepEqual([r.score, r.status], [[3, 3], 'won']); // 100 > 67
  r = await tie(10, 1); assert.deepEqual([r.score, r.status], [[3, 3], 'lost']);
  r = await tie(67, 1); assert.equal(r.status, 'lost'); // 67 against 1 + 66 = 67: equal is a loss
  r = await tie(67, 0); assert.equal(r.status, 'won'); // 67 against 0 + 66 = 66
  const fst = await j(u, `public.duel_state()`); assert.deepEqual(fst.duel.margin, [67, 66]);
}

// ---------- 045 friend duel: budget and double mark; 046 bot cup of the day ----------
{
  const { CARD_SET_1 } = await import('../src/lib/cardSet1.ts');
  const { cost, deckCost, CUP } = await import('../src/games/duel.ts');
  const db = await fresh(true);
  await db.exec(`create or replace function public.trade_start() returns timestamptz language sql stable set search_path = '' as $$ select now() - interval '30 days' $$`);
  const call = (uid: string | null, sql: string, args: unknown[] = []) => as(db, uid, () => db.query<Record<string, any>>(sql, args));
  const j = async (uid: string, sql: string, args: unknown[] = []) => (await call(uid, `select ${sql} r`, args)).rows[0].r;
  const bal = async (u: string) => Number((await db.query<{ balance: string }>(`select balance from public.wallets where user_id = $1`, [u])).rows[0].balance);
  const cheap = CARD_SET_1.filter((c) => cost(c) === 1).slice(0, 6).map((c) => c.id);
  const mk = async () => {
    const id = await user(db);
    await db.query(`update public.profiles set created_at = now() - interval '10 days' where id = $1`, [id]);
    await call(id, `select * from public.my_wallet()`);
    await db.query(`insert into public.inventory (user_id, card_id, qty) select $1, id, 1 from public.cards`, [id]);
    await j(id, `public.duel_save_deck(1, 'A', $1)`, [cheap]);
    return id;
  };
  const view = async (u: string, id: string) => (await j(u, `public.fd_list()`)).find((x: { id: string }) => x.id === id);

  // ----- friend duel: double mark (A attacks R5, B attacks R4), visible to the defender -----
  const a = await mk(), b = await mk();
  await db.query(`insert into public.friends (from_id, to_id, accepted) values ($1, $2, true)`, [a, b]);
  const inv = await j(a, `public.fd_invite($1, 1, 100)`, [b]);
  await j(b, `public.fd_accept($1, 1)`, [inv.id]);
  const play = (u: string, card: string, v = 0, dbl = false) => j(u, `public.fd_play($1, $2, $3, $4)`, [inv.id, card, v, dbl]);
  for (let r = 1; r <= 3; r++) for (const [att, def] of r % 2 ? [[a, b]] : [[b, a]]) {
    await assert.rejects(play(att, (await view(att, inv.id)).hand[0], 0, true), /double/); // not in R1-R3
    await play(att, (await view(att, inv.id)).hand[0]); await play(def, (await view(def, inv.id)).hand[0]);
  }
  // R4: B attacks and doubles, A sees it
  let vb = await view(b, inv.id); assert.deepEqual([vb.round, vb.can_double], [4, true]);
  assert.equal((await view(a, inv.id)).can_double, false);
  await assert.rejects(play(a, (await view(a, inv.id)).hand[0], 0, true), /turn/); // A is not on the move
  await play(b, vb.hand[0], 0, true);
  const va = await view(a, inv.id); assert.deepEqual([va.double, va.turn], [true, 'me']);
  await assert.rejects(play(a, va.hand[0], 0, true), /double/); // the defender cannot double
  await db.query(`update public.friend_duels set a_double = true where id = $1`, [inv.id]);
  const m0 = (await view(a, inv.id)).margin;
  await play(a, va.hand[0]);
  const af = await view(a, inv.id);
  assert.equal(af.last.double, true); assert.equal(af.double, false);
  assert.ok(Math.abs(af.margin[0] - m0[0]) + Math.abs(af.margin[1] - m0[1]) === Math.abs(af.last.a - af.last.b) * 2 || af.last.won === null); // the margin of a doubled round counts twice
  // R5: A attacks; a used-up mark is refused, a free one works
  await db.query(`update public.friend_duels set a_double = false where id = $1`, [inv.id]);
  await assert.rejects(play(a, af.hand[0], 0, true), /double/);
  await db.query(`update public.friend_duels set a_double = true where id = $1`, [inv.id]);
  await play(a, af.hand[0], 0, true);
  assert.equal((await view(b, inv.id)).double, true);

  // ----- friend duel: tie on points goes to the larger margin; equal margins refund -----
  const tieFd = async (ma: number, mb: number) => {
    const d = await j(a, `public.fd_invite($1, 1, 100)`, [b]); await j(b, `public.fd_accept($1, 1)`, [d.id]);
    await db.query(`update public.friend_duels set round = 6, a_score = 3, b_score = 2, a_margin = $2, b_margin = $3, a_deck = array['rank-stamp'], b_deck = array['place-jackpot'],
      a_hand = array['rank-stamp'], b_hand = array['place-jackpot'] where id = $1`, [d.id, ma, mb]);
    const [sa, sb] = [await bal(a), await bal(b)];
    await j(b, `public.fd_play($1, 'place-jackpot', 0)`, [d.id]); // B attacks in R6 and wins 99:33 -> 3:3, B's margin +66
    const fin = await j(a, `public.fd_play($1, 'rank-stamp', 0)`, [d.id]);
    return { fin, da: (await bal(a)) - sa, db: (await bal(b)) - sb };
  };
  let t = await tieFd(100, 0); assert.deepEqual([t.fin.status, t.da, t.db], ['won', 200, 0]); // A: 100 > 66
  t = await tieFd(10, 0); assert.deepEqual([t.fin.status, t.da, t.db], ['lost', 0, 200]);
  t = await tieFd(66, 0); assert.deepEqual([t.fin.status, t.da, t.db], ['draw', 100, 100]); // 66 : 66 = refund
  // budget: over-budget decks cannot join either
  await db.query(`insert into public.duel_decks (user_id, slot, name, cards) values ($1, 2, 'Gold', (select array_agg(id) from public.cards where rarity = 4 and series = 1)) on conflict (user_id, slot) do update set cards = excluded.cards`, [b]);
  const inv2 = await j(a, `public.fd_invite($1, 1, 0)`, [b]);
  await assert.rejects(j(b, `public.fd_accept($1, 2)`, [inv2.id]), /budget/);
  await assert.rejects(j(b, `public.fd_accept($1, 3)`, [inv2.id]), /deck/);

  // ----- cup: bots depend on the day only, decks <= 18 -----
  for (const day of ['2026-12-09', '2026-12-10', '2027-01-01']) {
    const names = new Set<string>();
    for (let s = 1; s <= 7; s++) {
      const bt = (await db.query<{ b: { name: string; deck: string[]; skill: number; edge: number; cost: number } }>(`select public.cup_bot($1::date, $2) b`, [day, s])).rows[0].b;
      assert.equal(new Set(bt.deck).size, 6); names.add(bt.name);
      assert.ok(bt.cost <= 18 && bt.cost === deckCost(bt.deck.map((id) => CARD_SET_1.find((c) => c.id === id)!)), `${day} seat ${s}`);
      assert.deepEqual([bt.skill, bt.edge], [35 + 9 * s, [3, 6, 6, 11, 11, 12, 12][s - 1]]);
    }
    assert.equal(names.size, 7);
  }
  await assert.rejects(db.query(`select public.cup_bot('2026-12-09', 0)`), /seat/);

  const cup = async (u: string) => j(u, `public.cup_state()`);
  const c1 = await mk(), c2 = await mk(), c3 = await mk(), c4 = await mk();
  const s0 = await cup(c1);
  assert.deepEqual([s0.fee, s0.prizes, s0.entry], [CUP.fee, { win: CUP.win, final: CUP.final, semi: CUP.semi }, null]);
  await assert.rejects(j(c1, `public.cup_next()`), /duel/); // no cup yet
  await assert.rejects(j(c1, `public.cup_enter(2)`), /deck/);
  await db.query(`insert into public.duel_decks (user_id, slot, name, cards) values ($1, 3, 'Zu', $2)`, [c1, cheap]);
  await assert.rejects(j(c1, `public.cup_enter(3)`), /slot/); // slot 3 is not open yet
  await db.query(`delete from public.duel_decks where user_id = $1 and slot = 3`, [c1]);
  await db.query(`insert into public.duel_decks (user_id, slot, name, cards) values ($1, 2, 'Gold', (select array_agg(id) from public.cards where rarity = 4 and series = 1))`, [c1]);
  await assert.rejects(j(c1, `public.cup_enter(2)`), /budget/);
  await db.query(`update public.wallets set balance = 999 where user_id = $1`, [c1]);
  await assert.rejects(j(c1, `public.cup_enter(1)`), /funds/); // without money
  assert.equal(await bal(c1), 999); assert.equal((await cup(c1)).entry, null);
  await assert.rejects(call(null, `select public.cup_enter(1)`), /permission denied/);
  await assert.rejects(call(null, `select public.cup_state()`), /permission denied/);
  await assert.rejects(call(c1, `select * from public.duel_cups`), /permission denied/);
  await assert.rejects(call(c1, `select public.cup_finish($1, current_date, true)`, [c1]), /permission denied/);
  await db.query(`update public.wallets set balance = 10000 where user_id = $1`, [c1]);
  await db.query(`update public.duel_decks set rest_until = now() + interval '5 minutes' where user_id = $1 and slot = 1`, [c1]);
  await assert.rejects(j(c1, `public.cup_enter(1)`), /rest/);
  await db.query(`update public.duel_decks set rest_until = null where user_id = $1`, [c1]);
  // an open campaign duel blocks entering
  await j(c1, `public.duel_start(1, 1)`);
  await assert.rejects(j(c1, `public.cup_enter(1)`), /duel/);
  await db.query(`delete from public.duels where user_id = $1`, [c1]);

  // run a cup: outcomes[i] = does the player win round i+1 (the bot gets an unbeatable or hopeless edge)
  const runCup = async (u: string, outcomes: boolean[]) => {
    let st = await j(u, `public.cup_enter(1)`);
    assert.equal(st.entry.status, 'playing');
    for (const win of outcomes) {
      let duel = (await j(u, `public.cup_next()`)).duel;
      assert.equal(duel.kind, 'cup');
      await db.query(`update public.duels set bot_edge = $2, bot_skill = 0 where user_id = $1`, [u, win ? -200 : 200]);
      while (duel.status === 'open') duel = await j(u, `public.duel_play($1, 0)`, [duel.hand[0]]);
      assert.equal(duel.status, win ? 'won' : 'lost');
      st = await cup(u);
      if (!win) break;
    }
    return st;
  };
  const b0 = await bal(c1);
  let cs = await runCup(c1, [true]);
  assert.deepEqual([cs.entry.status, cs.entry.round, cs.entry.prize], ['playing', 2, 0]);
  assert.equal(cs.entry.bracket.length, 8); assert.equal(cs.entry.bracket[0].me, true);
  assert.ok(cs.entry.bracket.every((x: { cost: number }) => x.cost <= 18));
  assert.deepEqual([cs.entry.results.length, cs.entry.results[0].length, cs.entry.results[0][0]], [1, 4, 0]);
  await assert.rejects(j(c1, `public.cup_enter(1)`), /done/); // one cup per day
  assert.equal(await bal(c1), b0 - CUP.fee);
  // the open duel is handed back, not restarted; a campaign duel cannot replace it
  const open1 = (await j(c1, `public.cup_next()`)).duel;
  assert.equal((await j(c1, `public.cup_next()`)).duel.round, open1.round);
  await assert.rejects(j(c1, `public.duel_start(1, 1)`), /duel/);
  await db.query(`update public.duels set bot_edge = -200, bot_skill = 0 where user_id = $1`, [c1]);
  let dd = open1; while (dd.status === 'open') dd = await j(c1, `public.duel_play($1, 0)`, [dd.hand[0]]);
  dd = (await j(c1, `public.cup_next()`)).duel; assert.equal(dd.cup_round, 3);
  await db.query(`update public.duels set bot_edge = -200, bot_skill = 0 where user_id = $1`, [c1]);
  while (dd.status === 'open') dd = await j(c1, `public.duel_play($1, 0)`, [dd.hand[0]]);
  cs = await cup(c1);
  assert.deepEqual([cs.entry.status, cs.entry.prize, cs.entry.results.map((x: number[]) => x.length)], ['won', CUP.win, [4, 2, 1]]);
  assert.deepEqual(cs.entry.results.map((x: number[]) => x[0]), [0, 0, 0]);
  assert.equal(await bal(c1), b0 - CUP.fee + CUP.win + 10000); // the first win pays 10 000 extra
  await assert.rejects(j(c1, `public.duel_play($1, 0)`, [cheap[0]]), /duel/); // nothing more to play
  await assert.rejects(j(c1, `public.cup_next()`), /done/);
  assert.equal(await bal(c1), b0 - CUP.fee + CUP.win + 10000); // prize exactly once
  // 053: bonus for the first win: pack, title, once per account
  assert.deepEqual([cs.first.got, cs.entry.first_win.credits, cs.entry.first_win.pack, cs.entry.first_win.cards.length, cs.entry.first_win.title], [true, 10000, 'sammler', 5, 'title-cup-champion']);
  assert.equal((await db.query(`select 1 from public.owned_items where user_id = $1 and item_id = 'title-cup-champion'`, [c1])).rows.length, 1);
  await assert.rejects(call(c1, `select public.cup_first_win($1, current_date, null)`, [c1]), /permission denied/);
  assert.equal((await db.query(`select 1 from public.ledger where user_id = $1 and delta = $2 and reason = 'duel'`, [c1, CUP.win])).rows.length, 1);
  assert.ok((await j(c1, `public.duel_state()`)).decks[0].rest_until); // the deck rests after the win
  await assert.rejects(j(c1, `public.duel_start(1, 1)`), /rest/);
  // prizes by round of elimination: quarter 0, semi 1 000, final 2 000
  const e1 = await runCup(c2, [false]); assert.deepEqual([e1.entry.status, e1.entry.prize, e1.entry.results.map((x: number[]) => x.length)], ['out', 0, [4, 2, 1]]);
  const e2 = await runCup(c3, [true, false]); assert.deepEqual([e2.entry.status, e2.entry.prize], ['out', CUP.semi]);
  const e3 = await runCup(c4, [true, true, false]); assert.deepEqual([e3.entry.status, e3.entry.prize], ['out', CUP.final]);
  assert.deepEqual([await bal(c2), await bal(c3), await bal(c4)], [10000 - CUP.fee, 10000, 10000 - CUP.fee + CUP.final]);
  await assert.rejects(j(c2, `public.cup_next()`), /done/);
  // everyone sees the same bots and the same bot-vs-bot results (positions 1-3 of the quarter-finals); the field is the same for all
  const brackets = [cs, e1, e2, e3].map((x) => x.entry.bracket.slice(1));
  for (const x of brackets) assert.deepEqual(x, brackets[0]);
  for (const x of [e1, e2, e3, cs]) assert.deepEqual(x.entry.results[0].slice(1), cs.entry.results[0].slice(1));
  for (const x of [e1, e2, e3, cs]) assert.equal(x.entry.results[1][1], cs.entry.results[1][1]); // the other semi-final too
  for (const x of [e1, e2, e3]) assert.deepEqual([x.first.got, x.entry.first_win], [false, null]); // no win, no bonus
  // a second cup win the next day pays the normal prize only
  await db.query(`update public.duel_cups set day = day - 1 where user_id = $1`, [c1]);
  await db.query(`update public.duel_cup_first set cup_day = cup_day - 1 where user_id = $1`, [c1]);
  await db.query(`update public.duel_decks set rest_until = null where user_id = $1`, [c1]);
  const b2 = await bal(c1), again = await runCup(c1, [true, true, true]);
  assert.deepEqual([again.entry.status, again.entry.first_win, await bal(c1)], ['won', null, b2 - CUP.fee + CUP.win]);
  // next day: a new cup is possible again once the deck has rested
  await db.query(`update public.duel_cups set day = day - 1 where user_id = $1`, [c2]);
  await db.query(`update public.duel_decks set rest_until = null where user_id = $1`, [c2]);
  assert.equal((await cup(c2)).entry, null);
  assert.equal((await j(c2, `public.cup_enter(1)`)).entry.round, 1);
}

// ---------- 054 player cup: lobby, start with bots, clock, pot, collect ----------
{
  const { CARD_SET_1 } = await import('../src/lib/cardSet1.ts');
  const { cost } = await import('../src/games/duel.ts');
  const db = await fresh(true);
  for (const f of ['053_cup_bots_first_win.sql', '054_player_cup.sql']) await db.exec(readFileSync(new URL(f, dir), 'utf8')); // repeat safe
  await db.exec(`create or replace function public.trade_start() returns timestamptz language sql stable set search_path = '' as $$ select now() - interval '30 days' $$`);
  const call = (uid: string | null, sql: string, args: unknown[] = []) => as(db, uid, () => db.query<Record<string, any>>(sql, args));
  const j = async (uid: string, sql: string, args: unknown[] = []) => (await call(uid, `select ${sql} r`, args)).rows[0].r;
  const bal = async (u: string) => Number((await db.query<{ balance: string }>(`select balance from public.wallets where user_id = $1`, [u])).rows[0].balance);
  const total = async (us: string[]) => { let t = 0; for (const u of us) t += await bal(u); return t; };
  const cheap = CARD_SET_1.filter((c) => cost(c) === 1).slice(0, 6).map((c) => c.id);
  const mk = async () => {
    const id = await user(db);
    await db.query(`update public.profiles set created_at = now() - interval '10 days', guest = false where id = $1`, [id]);
    await call(id, `select * from public.my_wallet()`);
    await db.query(`update public.wallets set balance = 10000 where user_id = $1`, [id]);
    await db.query(`insert into public.inventory (user_id, card_id, qty) select $1, id, 1 from public.cards`, [id]);
    await j(id, `public.duel_save_deck(1, 'A', $1)`, [cheap]);
    return id;
  };
  const st = (u: string) => j(u, `public.pc_state()`);
  const ledgerOk = async (us: string[]) => { for (const u of us) assert.equal((await db.query<{ n: number }>(`select count(*)::int n from public.ledger where user_id = $1 and reason = 'duel' and delta = -2000`, [u])).rows[0].n, 1); };

  // ----- access and lobby -----
  const a = await mk(), b = await mk(), g = await mk();
  for (const f of ['pc_state()', 'pc_join(1)', 'pc_leave()', 'pc_next()', 'pc_collect()']) await assert.rejects(call(null, `select public.${f}`), /permission denied/);
  for (const f of ['pc_tick()', `pc_start(gen_random_uuid())`, `pc_decide(gen_random_uuid(), 1, 0, true)`, `pc_view(gen_random_uuid())`]) await assert.rejects(call(a, `select public.${f}`), /permission denied/);
  for (const t of ['pcups', 'pcup_seats', 'pcup_matches']) await assert.rejects(call(a, `select * from public.${t}`), /permission denied/);
  await db.query(`update public.profiles set guest = true where id = $1`, [g]);
  await assert.rejects(j(g, `public.pc_join(1)`), /account/);
  await assert.rejects(j(a, `public.pc_join(2)`), /deck/);
  await assert.rejects(j(a, `public.pc_join(0)`), /deck/); // no loan deck
  await db.query(`update public.wallets set balance = 1999 where user_id = $1`, [a]);
  await assert.rejects(j(a, `public.pc_join(1)`), /funds/);
  await db.query(`update public.wallets set balance = 10000 where user_id = $1`, [a]);
  let s = await j(a, `public.pc_join(1)`);
  assert.deepEqual([s.mine.status, s.mine.n, s.lobby.n, s.mine.seats.length, await bal(a)], ['gather', 1, 1, 0, 8000]);
  await assert.rejects(j(a, `public.pc_join(1)`), /done/); // once only
  s = await j(a, `public.pc_leave()`);
  assert.deepEqual([s.mine, s.lobby.n, await bal(a)], [null, 0, 10000]);
  await assert.rejects(j(a, `public.pc_leave()`), /done/); assert.equal(await bal(a), 10000);
  // alone nothing starts, even after 24 h; the second player starts it then
  await j(a, `public.pc_join(1)`);
  await db.query(`update public.pcups set first_at = now() - interval '25 hours'`);
  assert.equal((await st(a)).mine.status, 'gather');
  s = await j(b, `public.pc_join(1)`);
  assert.deepEqual([s.mine.status, s.mine.n, s.mine.pot, s.mine.seats.length, s.mine.seats.filter((x: any) => x.bot).length, s.lobby.n], ['playing', 2, 4000, 8, 6, 0]);
  assert.equal(new Set(s.mine.seats.map((x: any) => x.name)).size >= 7, true);
  assert.ok(Math.abs(s.mine.seats.findIndex((x: any) => x.me) - s.mine.seats.findIndex((x: any) => !x.bot && !x.me)) >= 4); // two players sit in different halves
  assert.equal(s.mine.results[0].filter((x: number | null) => x !== null).length, 2); // bot against bot is decided at once
  await assert.rejects(j(b, `public.pc_leave()`), /done/); // no way back after the start

  // ----- matches against bots -----
  const botMatch = async (u: string, win: boolean) => {
    let d = (await j(u, `public.pc_next()`)).duel;
    assert.deepEqual([d.kind, d.status], ['cup', 'open']);
    assert.equal((await j(u, `public.pc_next()`)).duel.round, d.round); // resumes, does not restart
    await assert.rejects(j(u, `public.cup_next()`), /duel/);
    await db.query(`update public.duels set bot_edge = $2, bot_skill = 0 where user_id = $1`, [u, win ? -200 : 200]);
    while (d.status === 'open') d = await j(u, `public.duel_play($1, 0)`, [d.hand[0]]);
    return st(u);
  };
  assert.equal(s.mine.match.kind, 'bot'); assert.ok(s.mine.match.deadline);
  s = await botMatch(b, true); assert.deepEqual([s.mine.out, s.mine.match], [null, null]); // waits for the others
  await assert.rejects(j(b, `public.pc_next()`), /done/);
  s = await botMatch(a, false); // last match of the round: round 2 begins
  assert.deepEqual([s.mine.out, s.mine.round], [1, 2]);
  s = await botMatch(b, true); assert.equal(s.mine.round, 3);
  s = await botMatch(b, true);
  assert.deepEqual([s.mine.status, s.mine.champion, s.mine.prize, s.mine.paid, s.mine.first_win, await bal(b)], ['done', true, 4000, false, null, 8000]); // the only player past round 1 takes the pot
  await assert.rejects(j(b, `public.pc_join(1)`), /prize/);
  s = await j(b, `public.pc_collect()`);
  assert.deepEqual([s.mine.paid, s.mine.first_win.cards.length, await bal(b)], [true, 5, 8000 + 4000 + 10000]);
  await assert.rejects(j(b, `public.pc_collect()`), /done/); assert.equal(await bal(b), 22000);
  await assert.rejects(j(a, `public.pc_collect()`), /done/); assert.equal(await bal(a), 8000); // nothing for going out early
  await ledgerOk([b]);

  // ----- eight players: starts at once, all money goes back to players -----
  const p = []; for (let i = 0; i < 8; i++) p.push(await mk());
  for (const u of p) s = await j(u, `public.pc_join(1)`);
  assert.deepEqual([s.mine.status, s.mine.n, s.mine.pot, s.mine.seats.filter((x: any) => x.bot).length], ['playing', 8, 16000, 0]);
  assert.equal(await total(p), 64000);
  const view = async (u: string) => (await st(u)).mine;
  const fd = async (u: string, id: string) => (await j(u, `public.fd_list()`)).find((x: { id: string }) => x.id === id);
  const m0 = (await view(p[0])).match;
  assert.equal(m0.kind, 'player');
  const f0 = await fd(p[0], m0.duel);
  assert.deepEqual([f0.stake, f0.status, f0.clock.length], [0, 'open', 2]); assert.ok(f0.cup && f0.clock[0] > 86000);
  await assert.rejects(j(p[0], `public.pc_next()`), /done/); // not a bot
  // clock: time is charged to whoever moves; used up = lost, decided by pc_tick
  const opp = f0.opp.id, mover = f0.turn === 'me' ? p[0] : opp, other = mover === p[0] ? opp : p[0];
  await db.query(`update public.friend_duels set moved_at = now() - interval '23 hours' where id = $1`, [m0.duel]);
  await db.query(`update public.friend_duels set a_used = '0', b_used = '0' where id = $1`, [m0.duel]);
  await j(mover, `public.fd_play($1, $2, 0)`, [m0.duel, cheap[0]]);
  const f1 = await fd(mover, m0.duel);
  assert.ok(f1.clock[0] <= 3600 && f1.clock[0] > 3500 && f1.clock[1] > 86000, String(f1.clock));
  await db.query(`update public.friend_duels set a_used = '23 hours', b_used = '23 hours', moved_at = moved_at where id = $1`, [m0.duel]);
  assert.equal((await fd(mover, m0.duel)).status, 'open');
  await db.query(`update public.friend_duels set a_used = '25 hours', b_used = '25 hours' where id = $1`, [m0.duel]);
  assert.equal((await view(other)).out, 1); assert.equal((await view(mover)).out, null); // the other side was on the move
  assert.equal((await fd(other, m0.duel)).status, 'lost');
  // the rest of the cup: players give up until one is left
  for (let i = 0; i < 20; i++) {
    let open = null;
    for (const u of p) { const v = await view(u); if (v.match?.duel) { open = [u, v.match.duel]; break; } }
    if (!open) break;
    await j(open[0], `public.fd_leave($1)`, [open[1]]);
  }
  const ends = []; for (const u of p) ends.push(await view(u));
  assert.ok(ends.every((v) => v.status === 'done')); assert.equal(ends.filter((v) => v.champion).length, 1);
  assert.deepEqual(ends.map((v) => v.prize).sort((x, y) => y - x), [8727, 4363, 1454, 1454, 0, 0, 0, 0]);
  for (let i = 0; i < 8; i++) if (ends[i].prize) await j(p[i], `public.pc_collect()`);
  assert.equal(await total(p), 64000 + 8727 + 4363 + 2 * 1454 + 10000);

  // ----- a draw sends the cheaper deck on; a deleted account loses; nobody in the semi-finals = money back -----
  const x1 = p[1], x2 = p[2];
  await db.query(`update public.wallets set balance = 10000 where user_id = any ($1)`, [[x1, x2]]);
  await j(x1, `public.pc_join(1)`); await db.query(`update public.pcups set first_at = now() - interval '25 hours' where status = 'gather'`);
  await j(x2, `public.pc_join(1)`);
  await db.query(`update public.pcups set round_at = now() - interval '25 hours' where status = 'playing'`); // nobody plays: the bots advance
  for (const u of [x1, x2]) { const v = await view(u); assert.deepEqual([v.out, v.prize, v.status, v.paid], [1, 2000, 'done', false]); await j(u, `public.pc_collect()`); assert.equal(await bal(u), 10000); }
  for (const u of p) await j(u, `public.pc_join(1)`);
  const mm = (await view(x1)).match, fx = await fd(x1, mm.duel), y = fx.opp.id;
  await db.query(`update public.friend_duels set a_deck = case when a = $2 then a_deck else array['place-jackpot'] end, b_deck = case when b = $2 then b_deck else array['place-jackpot', 'rank-hall', 'place-jackpot'] end where id = $1`, [mm.duel, x1]);
  await db.query(`update public.friend_duels set status = 'draw' where id = $1`, [mm.duel]);
  const cheaperX = (await db.query<{ c: boolean }>(`select public.duel_deck_cost(case when a = $2 then a_deck else b_deck end) < public.duel_deck_cost(case when a = $2 then b_deck else a_deck end) c from public.friend_duels where id = $1`, [mm.duel, x1])).rows[0].c;
  assert.equal((await view(cheaperX ? y : x1)).out, 1); assert.equal((await view(cheaperX ? x1 : y)).out, null);
  const z = p.find((u) => u !== x1 && u !== y)!, zo = (await fd(z, (await view(z)).match.duel)).opp.id;
  await db.query(`delete from auth.users where id = $1`, [z]);
  const vz = await view(zo); assert.equal(vz.out, null); assert.equal(vz.match, null);
}

// ---------- 047 deck rules: slot 5 only after stage 8, a card sits in one deck only ----------
{
  const { CARD_SET_1 } = await import('../src/lib/cardSet1.ts');
  const { cost } = await import('../src/games/duel.ts');
  const db = await fresh(true);
  await db.exec(readFileSync(new URL('047_duel_decks_rules.sql', dir), 'utf8'));
  await db.exec(readFileSync(new URL('047_duel_decks_rules.sql', dir), 'utf8')); // repeat safe
  const call = (uid: string | null, sql: string, args: unknown[] = []) => as(db, uid, () => db.query<Record<string, any>>(sql, args));
  const j = async (uid: string, sql: string, args: unknown[] = []) => (await call(uid, `select ${sql} r`, args)).rows[0].r;
  const bal = async (u: string) => Number((await db.query<{ balance: string }>(`select balance from public.wallets where user_id = $1`, [u])).rows[0].balance);
  const ones = CARD_SET_1.filter((c) => cost(c) === 1).map((c) => c.id);
  const A = ones.slice(0, 6), B = ones.slice(6, 12), C = [...A.slice(0, 3), ...B.slice(0, 3)];
  const u = await user(db);
  await db.query(`update public.profiles set created_at = now() - interval '10 days' where id = $1`, [u]);
  await call(u, `select * from public.my_wallet()`);
  await db.query(`insert into public.inventory (user_id, card_id, qty) select $1, id, 1 from public.cards`, [u]);
  await db.query(`update public.wallets set balance = 30000 where user_id = $1`, [u]);

  // slot 5 is locked until stage 8 is cleared; nothing is charged
  await assert.rejects(j(u, `public.duel_buy_slot()`), /locked/);
  assert.equal(await bal(u), 30000);
  await assert.rejects(call(null, `select public.duel_buy_slot()`), /permission denied/);
  await db.query(`insert into public.duel_clears (user_id, stage) values ($1, 8)`, [u]);
  assert.equal((await j(u, `public.duel_buy_slot()`)).balance, 5000);
  await assert.rejects(j(u, `public.duel_buy_slot()`), /done/); // second call changes nothing
  assert.equal(await bal(u), 5000);

  // a card sits in one deck only
  await j(u, `public.duel_save_deck(1, 'A', $1)`, [A]);
  await assert.rejects(j(u, `public.duel_save_deck(2, 'B', $1)`, [C]), /used/); // shares cards with deck 1
  await assert.rejects(j(u, `public.duel_save_deck(2, 'B', $1)`, [A]), /used/);
  await j(u, `public.duel_save_deck(1, 'A2', $1)`, [A]); // own slot again: fine
  await j(u, `public.duel_save_deck(2, 'B', $1)`, [B]); // disjoint: fine
  await assert.rejects(call(null, `select public.duel_save_deck(2, 'B', $1)`, [B]), /permission denied/);
  // an old overlap stays stored; only new saves are checked
  await db.query(`insert into public.duel_clears (user_id, stage) values ($1, 4)`, [u]); // slot 3 open
  await db.query(`insert into public.duel_decks (user_id, slot, name, cards) values ($1, 3, 'Alt', $2)`, [u, C]);
  assert.deepEqual((await db.query(`select slot from public.duel_decks where user_id = $1 order by slot`, [u])).rows.map((r) => r.slot), [1, 2, 3]);
  await assert.rejects(j(u, `public.duel_save_deck(3, 'Alt', $1)`, [C]), /used/); // re-saving the overlap is refused
  assert.deepEqual((await db.query<{ cards: string[] }>(`select cards from public.duel_decks where user_id = $1 and slot = 3`, [u])).rows[0].cards, C);
}


// ---------- 048 leave a running bot duel ----------
{
  const { CARD_SET_1 } = await import('../src/lib/cardSet1.ts');
  const { cost, CUP } = await import('../src/games/duel.ts');
  const db = await fresh(true);
  await db.exec(readFileSync(new URL('048_duel_leave.sql', dir), 'utf8')); // repeat safe
  await db.exec(`create or replace function public.trade_start() returns timestamptz language sql stable set search_path = '' as $$ select now() - interval '30 days' $$`);
  const call = (uid: string | null, sql: string, args: unknown[] = []) => as(db, uid, () => db.query<Record<string, any>>(sql, args));
  const j = async (uid: string, sql: string, args: unknown[] = []) => (await call(uid, `select ${sql} r`, args)).rows[0].r;
  const bal = async (u: string) => Number((await db.query<{ balance: string }>(`select balance from public.wallets where user_id = $1`, [u])).rows[0].balance);
  const cheap = CARD_SET_1.filter((c) => cost(c) === 1).slice(0, 6).map((c) => c.id);
  const mk = async () => {
    const id = await user(db);
    await db.query(`update public.profiles set created_at = now() - interval '10 days' where id = $1`, [id]);
    await call(id, `select * from public.my_wallet()`);
    await db.query(`insert into public.inventory (user_id, card_id, qty) select $1, id, 1 from public.cards`, [id]);
    await j(id, `public.duel_save_deck(1, 'A', $1)`, [cheap]);
    return id;
  };
  const u = await mk();
  await assert.rejects(j(u, `public.duel_leave()`), /duel/); // nothing open
  await assert.rejects(call(null, `select public.duel_leave()`), /permission denied/);

  // campaign: lost, deck rests, no reward
  const b0 = await bal(u);
  const d0 = await j(u, `public.duel_start(1, 1)`);
  assert.equal(d0.status, 'open');
  const st = await j(u, `public.duel_leave()`);
  assert.equal(st.duel.status, 'lost');
  assert.equal(st.duel.reward, null);
  assert.ok(st.decks[0].rest_until);
  assert.equal(await bal(u), b0);
  await assert.rejects(j(u, `public.duel_leave()`), /duel/); // second call changes nothing
  assert.equal((await j(u, `public.duel_state()`)).duel.status, 'lost');
  await assert.rejects(j(u, `public.duel_start(1, 1)`), /rest/); // the resting deck cannot start again

  // cup: leave in the semi-final, prize paid exactly once
  const c = await mk();
  await db.query(`update public.wallets set balance = 10000 where user_id = $1`, [c]);
  await j(c, `public.cup_enter(1)`);
  let duel = (await j(c, `public.cup_next()`)).duel;
  await db.query(`update public.duels set bot_edge = -200, bot_skill = 0 where user_id = $1`, [c]);
  while (duel.status === 'open') duel = await j(c, `public.duel_play($1, 0)`, [duel.hand[0]]);
  duel = (await j(c, `public.cup_next()`)).duel;
  assert.equal(duel.cup_round, 2);
  const b1 = await bal(c);
  assert.equal((await j(c, `public.duel_leave()`)).duel.status, 'lost');
  const e = (await j(c, `public.cup_state()`)).entry;
  assert.deepEqual([e.status, e.prize], ['out', CUP.semi]);
  assert.equal(await bal(c), b1 + CUP.semi);
  await assert.rejects(j(c, `public.duel_leave()`), /duel/);
  assert.equal(await bal(c), b1 + CUP.semi);
  assert.equal((await db.query(`select 1 from public.ledger where user_id = $1 and delta = $2 and reason = 'duel'`, [c, CUP.semi])).rows.length, 1);
}


// ---------- 042 wonder pick: 5 offers plus one from a friend's pack ----------
{
  const db = await fresh(true);
  await db.exec(readFileSync(new URL('042_wonder_friends.sql', dir), 'utf8')); // repeat safe
  const call = (uid: string, sql: string, args: unknown[] = []) => as(db, uid, () => db.query<Record<string, any>>(sql, args));
  const a = await user(db), b = await user(db), c = await user(db);
  await db.query(`insert into public.friends (from_id, to_id, accepted) values ($1, $2, true), ($1, $3, false)`, [a, b, c]);
  const offers = async (u: string) => (await call(u, `select * from public.my_lucky()`)).rows as { id: string; n: number; cards: string[]; src_name: string | null }[];
  assert.deepEqual((await offers(a)).map((x) => x.n), [1, 2, 3, 4, 5]); // no friend opened anything yet
  const pack = (u: string, cards: string[], ago = '1 minute') => db.query(`insert into public.pack_opens (user_id, pack, cards, created_at) values ($1, 'basis', $2, now() - $3::interval)`, [u, JSON.stringify({ cards }), ago]);
  const old = ['tank-hunter', 'tank-dash', 'arc-tree', 'arc-apple', 'slot-cherry'], fresh5 = ['tank-sniper', 'arc-car', 'slot-lemon', 'card-felt', 'doodle-moon'];
  await pack(b, old, '30 hours'); // too old
  await pack(c, fresh5); // not an accepted friend
  await pack(a, fresh5); // own pack
  assert.deepEqual((await offers(a)).map((x) => x.n), [1, 2, 3, 4, 5]);
  await pack(b, fresh5);
  const o = await offers(a);
  assert.deepEqual(o.map((x) => x.n), [1, 2, 3, 4, 5, 6]);
  const f = o[5];
  assert.deepEqual(f.cards, fresh5);
  assert.equal(f.src_name, (await db.query<{ name: string }>(`select name from public.profiles where id = $1`, [b])).rows[0].name);
  assert.ok(o.slice(0, 5).every((x) => x.src_name === null));
  await pack(b, old); // a newer pack does not replace today's friend offer
  assert.deepEqual((await offers(a))[5].cards, fresh5);
  // picking it works like any offer, only for its owner (energy 4: a random friend pack can hold gold, which costs 4 since 044)
  await call(a, `select * from public.my_supplies()`);
  await db.query(`update public.dust set energy = 4 where user_id = $1`, [a]);
  await assert.rejects(call(b, `select public.lucky_pick($1, null)`, [f.id]), /offer/);
  const r = (await call(a, `select public.lucky_pick($1, null) r`, [f.id])).rows[0].r;
  assert.equal(fresh5[r.slot - 1], r.card);
  assert.equal((await offers(a))[5].picked, r.card);
}

// ---------- 043 energy up to 4, offer 5 costs 4, extra offer from someone's wonder pick ----------
{
  const db = await fresh(true);
  await db.exec(readFileSync(new URL('043_wonder_energy4.sql', dir), 'utf8')); // repeat safe
  await db.exec(readFileSync(new URL('044_gold_costs_4.sql', dir), 'utf8'));
  const call = (uid: string, sql: string, args: unknown[] = []) => as(db, uid, () => db.query<Record<string, any>>(sql, args));
  type O = { id: string; n: number; cards: string[]; src_name: string | null; src_kind: string | null };
  const offers = async (u: string) => (await call(u, `select * from public.my_lucky()`)).rows as O[];
  const rar = new Map((await db.query<{ id: string; rarity: number }>(`select id, rarity from public.cards`)).rows.map((r) => [r.id, r.rarity]));
  const cost = async (cs: string[]) => (await db.query<{ k: number }>(`select public.lucky_cost($1) k`, [cs])).rows[0].k;
  const a = await user(db), b = await user(db), c = await user(db), e = await user(db);
  // nobody picked anything yet: offer 6 is a random one
  const oa = await offers(a);
  assert.deepEqual(oa.map((x) => x.n), [1, 2, 3, 4, 5, 6]);
  assert.equal(oa[5].src_kind, null); assert.equal(oa[5].src_name, null);
  // offer 5: one gold plus a second good card, costs 4; the others cost at most 3
  for (const o of oa.slice(0, 5)) {
    const good = o.cards.filter((x) => rar.get(x)! >= 2);
    if (o.n === 5) { assert.ok(o.cards.some((x) => rar.get(x) === 4)); assert.equal(good.length, 2); }
    const m = Math.max(...o.cards.map((x) => rar.get(x)!));
    assert.equal(await cost(o.cards), m === 4 ? 4 : Math.max(1, m - 1)); // 044: gold 4, full-art 2, else 1
  }
  // energy: refill and rewards stop at 4
  await db.query(`update public.dust set energy = 0, refill_day = refill_day - 10 where user_id = $1`, [a]);
  assert.equal((await call(a, `select * from public.my_supplies()`)).rows[0].energy, 4);
  // b picks: a player's pick (not a friend) becomes c's extra offer
  await call(b, `select * from public.my_supplies()`); // creates the supplies row, else the update below hits nothing
  await db.query(`update public.dust set energy = 4 where user_id = $1`, [b]);
  const ob = await offers(b);
  await call(b, `select public.lucky_pick($1, null)`, [ob[0].id]);
  const oc = await offers(c);
  assert.equal(oc[5].src_kind, 'player'); assert.deepEqual(oc[5].cards, ob[0].cards);
  // e is a's friend; e's pick wins over strangers for a's next day
  await db.query(`insert into public.friends (from_id, to_id, accepted) values ($1, $2, true)`, [a, e]);
  await call(e, `select * from public.my_supplies()`); // creates the supplies row, else the update below hits nothing
  await db.query(`update public.dust set energy = 4 where user_id = $1`, [e]);
  const oe = await offers(e);
  await call(e, `select public.lucky_pick($1, null)`, [oe[1].id]);
  await db.query(`update public.lucky_picks set day = day - 1 where user_id = $1`, [a]); // a's offers were yesterday's
  const oa2 = await offers(a);
  assert.equal(oa2[5].src_kind, 'friend'); assert.deepEqual(oa2[5].cards, oe[1].cards);
  assert.equal(oa2[5].src_name, (await db.query<{ name: string }>(`select name from public.profiles where id = $1`, [e])).rows[0].name);
  // the 4-cost offer needs 4 energy
  const o5 = oa2[4];
  await db.query(`update public.dust set energy = 3 where user_id = $1`, [a]);
  await assert.rejects(call(a, `select public.lucky_pick($1, null)`, [o5.id]), /energy/);
  await db.query(`update public.dust set energy = 4 where user_id = $1`, [a]);
  assert.equal((await call(a, `select public.lucky_pick($1, null) r`, [o5.id])).rows[0].r.energy, 0);
}

// ---------- 049 quest bonus ----------
{
  const db = await fresh(true); const a = await user(db), b = await user(db);
  const call = (uid: string | null, sql: string, args: unknown[] = []) => as(db, uid, () => db.query(sql, args));
  const bal = async (u: string) => Number((await db.query(`select balance from public.wallets where user_id = $1`, [u])).rows[0].balance);
  const rewards = async (u: string) => Number((await db.query(`select coalesce(sum(delta), 0) s from public.ledger where user_id = $1 and reason = 'reward'`, [u])).rows[0].s);
  const sup = async (u: string) => (await call(u, `select * from public.my_supplies()`)).rows[0] as { energy: number; tokens: number };
  const setSup = async (u: string, e: number, t: number) => { await sup(u); await db.query(`update public.dust set energy = $2, tokens = $3 where user_id = $1`, [u, e, t]); }; // my_supplies first creates the row
  const status = async (u: string) => (await call(u, `select * from public.my_quest_bonus()`)).rows[0] as { ready: boolean; claimed: boolean };
  const today = (await q<{ quest: string }>(db, `select quest from public.quests_for(public.card_day()) order by ord`)).map((x) => x.quest);
  assert.equal(today.length, 3);
  // fake the three claims directly; the claim rules themselves are tested above
  const claimed = (u: string, n: number) => db.query(`insert into public.quest_claims (user_id, day, quest) select $1, public.card_day(), x from unnest($2::text[]) x`, [u, today.slice(0, n)]);
  const bonus = (u: string) => call(u, `select * from public.claim_quest_bonus()`);

  // closed to anon, no direct write
  for (const f of ['claim_quest_bonus()', 'my_quest_bonus()']) await assert.rejects(call(null, `select * from public.${f}`), /permission denied/, f);
  await assert.rejects(call(a, `insert into public.quest_claims (user_id, day, quest) values ($1, current_date, 'bonus')`, [a]));

  // before all 3: no bonus, status not ready; supplies and wallet untouched
  await setSup(a, 1, 1);
  const b0 = await bal(a);
  assert.deepEqual(await status(a), { ready: false, claimed: false });
  await assert.rejects(bonus(a), /notyet/);
  await claimed(a, 2);
  assert.equal((await status(a)).ready, false);
  await assert.rejects(bonus(a), /notyet/);
  assert.deepEqual([(await sup(a)).energy, (await sup(a)).tokens, await bal(a)], [1, 1, b0]);

  // all 3: one energy and one token, once
  await db.query(`delete from public.quest_claims where user_id = $1`, [a]); await claimed(a, 3);
  assert.deepEqual(await status(a), { ready: true, claimed: false });
  const r = (await bonus(a)).rows[0] as { energy: number; tokens: number };
  assert.deepEqual([r.energy, r.tokens], [2, 2]);
  assert.equal(await bal(a), b0);
  assert.deepEqual(await status(a), { ready: true, claimed: true });
  await assert.rejects(bonus(a), /claimed/);
  assert.deepEqual([(await sup(a)).energy, (await sup(a)).tokens, await bal(a)], [2, 2, b0]); // second call changed nothing
  // not mine, not yesterday: b has no claims
  await assert.rejects(bonus(b), /notyet/);
  assert.equal((await call(b, `select * from public.quest_claims`)).rows.length, 0);
  await db.query(`update public.quest_claims set day = day - 1 where user_id = $1`, [a]);
  assert.deepEqual(await status(a), { ready: false, claimed: false });
  await assert.rejects(bonus(a), /notyet/);

  // both parallel: exactly one wins
  await db.query(`update public.quest_claims set day = day + 1 where user_id = $1`, [a]);
  await db.query(`delete from public.quest_claims where user_id = $1 and quest = 'bonus'`, [a]);
  await setSup(a, 0, 0);
  const res = await Promise.allSettled([bonus(a), bonus(a)]);
  assert.equal(res.filter((x) => x.status === 'fulfilled').length, 1);
  assert.deepEqual([(await sup(a)).energy, (await sup(a)).tokens], [1, 1]);
  assert.equal((await db.query(`select 1 from public.quest_claims where user_id = $1 and quest = 'bonus'`, [a])).rows.length, 1);

  // overflow: energy 4 and tokens 3 pay 2 500 credits each, once, booked in the ledger; one full part only pays that part
  await claimed(b, 3);
  await setSup(b, 4, 3);
  const bb = await bal(b);
  const rb = (await bonus(b)).rows[0] as { energy: number; tokens: number };
  assert.deepEqual([rb.energy, rb.tokens], [4, 3]);
  assert.equal(await bal(b), bb + 5000);
  assert.equal(await rewards(b), 5000);
  await assert.rejects(bonus(b), /claimed/);
  assert.equal(await bal(b), bb + 5000);
  const c = await user(db); await claimed(c, 3); await setSup(c, 4, 0);
  const bc = await bal(c);
  const rc = (await bonus(c)).rows[0] as { energy: number };
  assert.deepEqual([rc.energy, await bal(c) - bc], [4, 2500]);
  assert.equal((await sup(c)).tokens, 1);

  // quests pay credits only: a claimed quest leaves energy and tokens alone
  for (const [id, cr] of [['pack', 1000], ['games3', 1000], ['stake5k', 1500], ['win2k', 2500], ['bonus3', 500], ['run', 2500], ['pick', 500]] as const) {
    assert.equal((await one<{ c: number }>(db, `select public.quest_credits($1) c`, [id])).c, cr, id);
  }
}

// ---------- 055 casino and party feats: tied to the booked round ----------
{
  const BJ = await import('../src/games/blackjack.ts'), R = await import('../src/games/roulette.ts'), J = await import('../src/games/jass.ts');
  const { multFor } = await import('../src/games/words.ts'); const D = await import('../src/games/durak.ts');
  const db = await fresh(true);
  await db.exec(readFileSync(new URL('055_booked_feats.sql', dir), 'utf8')); // repeat safe
  const mk = async () => { const u = await user(db); await db.query(`update public.wallets set balance = 100000 where user_id = $1`, [u]); return u; };
  const call = (uid: string | null, sql: string, args: unknown[] = []) => as(db, uid, () => db.query<Record<string, any>>(sql, args));
  const feat = async (u: string, id: string, p: unknown) => (await call(u, `select public.report_feat($1, $2) r`, [id, JSON.stringify(p)])).rows[0].r as boolean;
  const bet = (u: string, g: string, x: number) => call(u, `select public.bet($1, $2)`, [g, x]);
  const pay = (u: string, g: string, x: number) => call(u, `select * from public.pay($1, $2)`, [g, x]);
  const age = (u: string, min: number) => db.query(`update public.ledger set created_at = created_at - make_interval(mins => $2) where user_id = $1`, [u, min]);

  // rights: no guests without login, helpers and record_feat stay locked
  await assert.rejects(call(null, `select public.report_feat('roulette-feat-zero', '{}')`), /permission denied/);
  const a = await mk();
  await assert.rejects(call(a, `select public.feat_paid($1, 'roulette', 1)`, [a]), /permission denied/);
  await assert.rejects(call(a, `select public.record_feat('roulette-feat-zero')`), /permission denied/);

  // roulette: only with a booked round that fits stake and payout; garbage is refused, not an error
  const bets = [{ nums: [0], amt: 10 }, { nums: [0, 2, 3], amt: 30 }, { nums: R.OUTSIDE.red, amt: 40 }];
  const back = bets.reduce((x, y) => x + R.payout(y, 0, true), 0);
  const zero = { s: 80, b: back, half: true, z: bets.map((x) => [x.nums, x.amt]) };
  assert.equal(await feat(a, 'roulette-feat-zero', zero), false); // nothing booked
  await bet(a, 'roulette', 80);
  assert.equal(await feat(a, 'roulette-feat-zero', zero), false); // not paid yet
  await pay(a, 'roulette', back);
  for (const bad of [null, [], {}, { ...zero, s: 'x' }, { ...zero, s: 79 }, { ...zero, b: back + 1 }, { ...zero, half: false }, { ...zero, z: [[[0, 7], 80]] }, { ...zero, z: [[R.OUTSIDE.red, 80]] }]) assert.equal(await feat(a, 'roulette-feat-zero', bad), false, JSON.stringify(bad));
  await age(a, 6); assert.equal(await feat(a, 'roulette-feat-zero', zero), false); // too old
  await bet(a, 'roulette', 5); await bet(a, 'roulette', 80); await pay(a, 'roulette', back); // a lost round before does not matter
  assert.equal(await feat(a, 'roulette-feat-zero', zero), true);
  assert.equal(await feat(a, 'roulette-feat-zero', {}), true); // already unlocked
  assert.equal(await feat(await mk(), 'roulette-feat-zero', zero), false); // someone else's round
  // claimable exactly once
  await call(a, `select public.claim_achievement('roulette-feat-zero')`);
  await assert.rejects(call(a, `select public.claim_achievement('roulette-feat-zero')`), /claimed/);

  // blackjack: the server settles the hands like the game does (the game itself computes stake and payout here)
  const c = (...r: number[]) => r.map((x, i) => ({ r: x, s: i % 4 }));
  const bj = async (u: string, hands: object[], dealer: number[], ins = 0) => {
    const st = BJ.newTable(); Object.assign(st.seats[0], { owner: 'me', hands, ins }); st.dealer = c(...dealer); st.phase = 'dealer';
    BJ.settle(st);
    const seat = st.seats[0], s = seat.hands.reduce((x, h) => x + h.bet, 0) + ins, b = seat.net + s;
    await bet(u, 'blackjack', s); if (b) await pay(u, 'blackjack', b);
    return { s, b, bj: 1.5, ins, dealer, h: seat.hands.map((h) => ({ c: h.cards.map((y) => y.r), bet: h.bet, d: !!h.doubled, sp: !!h.split, su: !!h.surrendered })) };
  };
  let p: any = await bj(a, [{ cards: c(1, 13), bet: 10 }], [10, 9], 5);
  assert.equal(await feat(a, 'blackjack-feat-double', p), false);
  assert.equal(await feat(a, 'blackjack-feat-natural', { ...p, dealer: [1, 13] }), false);
  assert.equal(await feat(a, 'blackjack-feat-natural', p), true);
  p = await bj(a, [{ cards: c(1, 13), bet: 10, split: true }, { cards: c(5, 6, 10), bet: 20, doubled: true }, { cards: c(10, 8, 9), bet: 10 }], [10, 6, 4]);
  assert.equal(await feat(a, 'blackjack-feat-charlie', p), false);
  assert.equal(await feat(a, 'blackjack-feat-double', p), true);
  p = await bj(a, [{ cards: c(2, 3, 2, 4, 6), bet: 10 }], [10, 7]); // push with five cards
  assert.equal(await feat(a, 'blackjack-feat-charlie', p), true);

  // hold'em: needs a seat that was paid for, and the hand must be one
  const quads = [[1, 0], [1, 1], [1, 2], [1, 3], [9, 0]], steel = [[1, 2], [10, 2], [11, 2], [12, 2], [13, 2], [4, 0], [4, 1]];
  assert.equal(await feat(a, 'holdem-feat-monster', { c: quads }), false);
  await bet(a, 'holdem', 1000);
  for (const bad of [[[1, 0], [1, 0], [1, 2], [1, 3], [9, 0]], [[1, 0], [1, 1], [1, 2], [9, 3], [9, 0]], [[1, 0], [10, 2], [11, 2], [12, 2], [13, 2]], [[12, 2], [13, 2], [1, 2], [2, 2], [3, 2]]]) assert.equal(await feat(a, 'holdem-feat-monster', { c: bad }), false);
  const h2 = await mk(); await bet(h2, 'holdem', 1000);
  assert.equal(await feat(a, 'holdem-feat-monster', { c: quads }), true);
  assert.equal(await feat(h2, 'holdem-feat-monster', { c: steel }), true);

  // jass: own Stöck, and a clean sweep replayed trick by trick
  const hand = [...[6, 7, 8, 9, 10, 11, 12, 13, 14].map((r) => [1, r])];
  assert.equal(await feat(a, 'jass-feat-stoeck', { m: 1, h: hand }), false);
  await bet(a, 'jass', 50);
  assert.equal(await feat(a, 'jass-feat-stoeck', { m: 2, h: hand }), false);
  assert.equal(await feat(a, 'jass-feat-stoeck', { m: 1, h: hand }), true);
  const mk4 = (m: 0 | 'obe') => { // seat 0 holds suit 0, the others follow nothing: every trick goes to seat 0
    const t = [];
    for (let k = 0; k < 9; k++) {
      const plays = [0, 1, 2, 3].map((q) => ({ p: q, c: { s: q, r: 14 - k } }));
      assert.equal(J.trickWinner(plays, m), 0);
      t.push(plays.map((x) => [x.p, x.c.s, x.c.r]));
    }
    return t;
  };
  const t = mk4('obe');
  assert.equal(await feat(a, 'jass-feat-match', { m: 4, t }), false); // seat missing
  assert.equal(await feat(a, 'jass-feat-match', { m: 4, me: 1, t }), false); // other team
  assert.equal(await feat(a, 'jass-feat-match', { m: 1, me: 0, t }), false); // seat 1 would trump
  assert.equal(await feat(a, 'jass-feat-match', { m: 4, me: 0, t: [...t.slice(0, 8), t[0]] }), false); // a card twice
  assert.equal(await feat(a, 'jass-feat-match', { m: 4, me: 0, t }), true);

  // durak: paid like a win at this table; a pick-up of six needs a running game
  const six = [[0, 6], [1, 6], [2, 6], [3, 6], [0, 7], [1, 7]];
  assert.equal(await feat(a, 'durak-feat-dump', { c: six }), false);
  await bet(a, 'durak', 100);
  assert.equal(await feat(a, 'durak-feat-dump', { c: six.slice(1) }), false);
  assert.equal(await feat(a, 'durak-feat-dump', { c: six }), true);
  await pay(a, 'durak', 100); assert.equal(await feat(a, 'durak-feat-clean', { s: 100, n: 4 }), false); // a draw
  await bet(a, 'durak', 100); await pay(a, 'durak', Math.round(100 * D.payout(4) * 100) / 100);
  assert.equal(await feat(a, 'durak-feat-clean', { s: 100, n: 6 }), false);
  assert.equal(await feat(a, 'durak-feat-clean', { s: 100, n: 4 }), true);

  // words: eight words, all among the guesses, the payout of that many guesses
  const w = ['apfel', 'birne', 'katze', 'stuhl', 'tisch', 'lampe', 'regen', 'sonne'], g = [...w.slice(1), 'kraft', 'apfel'];
  const back8 = Math.round(50 * multFor(8, 13 - g.length) * 100) / 100;
  await bet(a, 'words', 50); await pay(a, 'words', back8);
  assert.equal(await feat(a, 'words-feat-octo', { s: 50, b: back8, w, g: g.slice(0, 8) }), false);
  assert.equal(await feat(a, 'words-feat-octo', { s: 50, b: back8, w, g }), true);

  // party pots: a profit, not just the stake back
  for (const [id, gm, x] of [['ships-feat-flawless', 'ships', { lost: 1 }], ['doodle-feat-artist', 'doodle', {}]] as const) {
    await bet(a, gm, 20); await pay(a, gm, 20); assert.equal(await feat(a, id, { s: 20, ...x }), false);
    await bet(a, gm, 20); await pay(a, gm, 40);
    if (gm === 'ships') assert.equal(await feat(a, id, { s: 20, lost: 2 }), false);
    assert.equal(await feat(a, id, { s: 20, ...x }), true);
  }
  const slf = { l: 'B', a: ['berlin', 'belgien', 'birke'] };
  assert.equal(await feat(a, 'slf-feat-perfect', slf), false);
  await bet(a, 'slf', 10);
  assert.equal(await feat(a, 'slf-feat-perfect', { l: 'B', a: ['berlin', '', 'birke'] }), false);
  assert.equal(await feat(a, 'slf-feat-perfect', { l: 'B', a: ['berlin', 'ungarn', 'birke'] }), false);
  assert.equal(await feat(a, 'slf-feat-perfect', slf), true);
  await pay(a, 'tetris', 40); assert.equal(await feat(a, 'tetris-feat-versus', { n: 2 }), false);
  await pay(a, 'tetris', 110); assert.equal(await feat(a, 'tetris-feat-versus', { n: 4 }), false);
  assert.equal(await feat(a, 'tetris-feat-versus', { n: 3 }), true);

  // replay-checked feats can not be reported this way
  assert.equal(await feat(a, 'tetris-feat-quad', { n: 4 }), false);
  assert.equal((await db.query(`select 1 from public.achievement_feats where user_id = $1`, [a])).rows.length, 14);
}

console.log('sql checks passed');
