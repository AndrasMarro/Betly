-- Betly 038: Pappkameraden Endlos-Modus: Rangliste 'tanks-endless' (Replay-geprüft) und zwei Erfolge.
-- Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Baut auf 032 auf: Abschüsse aus Endlos-Läufen zählen für 'tanks-feat-kills' (032 danach nicht erneut ausführen, sonst fehlt Endlos dort).

-- Grenzen wie in src/games/ranks.ts (tests/engine.test.ts vergleicht beide).
insert into public.boards (id, sort, timed, min_secs, min_score, max_per_sec, max_score, daily) values
  ('tanks-endless', 'desc', false, 5, 1, 0.2, 720, false)
on conflict (id) do update set sort = excluded.sort, timed = excluded.timed, min_secs = excluded.min_secs, min_score = excluded.min_score,
  max_per_sec = excluded.max_per_sec, max_score = excluded.max_score, daily = excluded.daily;
update public.boards set verify = 'replay' where id = 'tanks-endless';

-- Erfolge aus dem geprüften Bestwert (geschaffte Räume), ohne Kartenbild.
insert into public.achievements (id, game, kind, board, goal, tier, reward, reward_kind, extra, extra_kind, name_de, name_en, sort) values
  ('tanks-endless-score-1', 'tanks', 'score', 'tanks-endless', 10, 2, 150, 'shards', 1, 'energy', 'Raumläufer', 'Room Runner', 50),
  ('tanks-endless-score-2', 'tanks', 'score', 'tanks-endless', 25, 3, 5000, 'credits', 1, 'tokens', 'Ohne Ende', 'No End in Sight', 51)
on conflict (id) do update set game = excluded.game, kind = excluded.kind, board = excluded.board, goal = excluded.goal, tier = excluded.tier,
  reward = excluded.reward, reward_kind = excluded.reward_kind, extra = excluded.extra, extra_kind = excluded.extra_kind,
  name_de = excluded.name_de, name_en = excluded.name_en, sort = excluded.sort;

-- Wie in 032, zusätzlich mit 'tanks-endless': Abschüsse und Boss-Feat aus geprüften Endlos-Läufen.
create or replace function public.record_run_feats(p_id uuid, p_feats text[], p_kills int default 0) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.runs;
  bg text;
  k int;
  valid text[];
begin
  select * into r from public.runs where runs.id = p_id for update;
  if not found then raise exception 'run'; end if;
  if r.status <> 'verified' and not (r.status = 'pending' and r.reason = 'review') then return; end if;

  bg := case
    when r.board = 'crossy' then 'crossy'
    when r.board = 'g2048' then 'g2048'
    when r.board = 'tetris' then 'tetris'
    when r.board in ('tanks-campaign', 'tanks-rush', 'tanks-endless') then 'tanks'
    else null
  end;

  k := case when r.board in ('tanks-campaign', 'tanks-rush', 'tanks-endless') then greatest(0, least(10000, coalesce(p_kills, 0))) else 0 end;

  select coalesce(array_agg(distinct a.id), '{}'::text[]) into valid
  from unnest(coalesce(p_feats, '{}'::text[])) x(id)
  join public.achievements a on a.id = x.id
  where bg is not null and a.game = bg and a.kind = 'feat' and a.enabled;

  update public.runs
    set kills = greatest(runs.kills, k),
        feats = valid
    where runs.id = r.id;

  if r.status = 'verified' and array_length(valid, 1) > 0 then
    insert into public.achievement_feats (user_id, id)
    select r.user_id, unnest(valid)
    on conflict do nothing;
  end if;
end $$;
revoke all on function public.record_run_feats(uuid, text[], int) from public, anon, authenticated;
grant execute on function public.record_run_feats(uuid, text[], int) to service_role;

create or replace function public.ach_progress(u uuid, a public.achievements) returns int
language plpgsql stable security definer set search_path = '' as $$
declare n int; f numeric := case when a.game = 'durak' then 1.01 else 1.5 end;
begin
  if a.kind = 'rounds' then
    select count(*) into n from public.ledger l where l.user_id = u and l.game = a.game and l.reason = 'stake';
  elsif a.kind = 'feat' then
    if a.id = 'tanks-feat-kills' then
      select least(a.goal, greatest(
        case when exists (select 1 from public.achievement_feats af where af.user_id = u and af.id = a.id) then a.goal else 0 end,
        coalesce((select sum(r.kills)::int from public.runs r where r.user_id = u and r.status = 'verified' and r.board in ('tanks-campaign', 'tanks-rush', 'tanks-endless')), 0)
      )) into n;
    elsif a.id = 'tanks-feat-boss' then
      select case when exists (select 1 from public.achievement_feats af where af.user_id = u and af.id = a.id)
        or exists (select 1 from public.best_scores bs where bs.user_id = u and bs.period = 'all'
          and ((bs.board = 'tanks-campaign' and bs.score >= 5) or (bs.board = 'tanks-rush' and bs.score >= 1)))
        or exists (select 1 from public.runs r where r.user_id = u and r.status = 'verified'
          and ((r.board = 'tanks-campaign' and r.score >= 5) or (r.board = 'tanks-rush' and r.score >= 1)))
      then 1 else 0 end into n;
    else
      select case when exists (select 1 from public.achievement_feats af where af.user_id = u and af.id = a.id) then 1 else 0 end into n;
    end if;
  elsif a.kind in ('streak', 'wins', 'multi', 'highwin', 'highstake') then
    with r as (
      select x.g, sum(case when x.reason = 'payout' then x.delta else 0 end) p, sum(case when x.reason = 'stake' then -x.delta else 0 end) s
      from (select l.reason, l.delta, sum((l.reason = 'stake')::int) over (order by l.id) g
            from public.ledger l where l.user_id = u and l.game = a.game and l.reason in ('stake', 'payout')) x
      where x.g > 0 group by x.g
    ), w as (select r.g, r.p, r.s, r.p >= f * r.s as won from r)
    select case when a.kind = 'wins' then (select count(*) from w where w.won)
      when a.kind = 'multi' then (select coalesce(max(floor(w.p / nullif(w.s, 0))), 0) from w)
      when a.kind = 'highwin' then (select coalesce(max(floor(w.p)), 0) from w)
      when a.kind = 'highstake' then (select coalesce(max(floor(w.s)) filter (where w.won), 0) from w)
      else (select coalesce(max(c), 0) from (select count(*) c from (select w.won, w.g - row_number() over (partition by w.won order by w.g) grp from w) q where q.won group by q.grp) z) end
    into n;
  else
    select coalesce(bs.score, 0) into n from public.best_scores bs where bs.board = a.board and bs.period = 'all' and bs.user_id = u;
  end if;
  return coalesce(n, 0);
end $$;
revoke all on function public.ach_progress(uuid, public.achievements) from public, anon, authenticated;

-- Endlos-Läufe sind lang: Replays dürfen 1 MB gross sein (bisher 256 KB), wie MAX_REPLAY in src/games/replay.ts.
alter table public.runs drop constraint if exists runs_replay_check;
alter table public.runs add constraint runs_replay_check check (octet_length(replay) <= 1048576);
