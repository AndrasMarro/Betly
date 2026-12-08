-- Betly: Serverseitige Spezial-Erfolge aus geprüften Replays/Läufen (v3.32.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Baut auf 029, 030 und 031 auf (031 danach nicht erneut ausführen, sonst fehlt in claim_achievement die enabled-Prüfung):
--   1. Replay-prüfbare Spezial-Erfolge (Crossy 15 Münzen, 2048 1024/2048, Tetris Vierer-Reihe, Tanks Boss & 100 Abschüsse) werden
--      ausschliesslich durch den Replay-Prüfer (service_role) oder aus bereits verifizierten Läufen/Bestwerten begründet.
--   2. Client-seitige / P2P-Feats ohne Server-Spielzustand bleiben vorerst deaktiviert (enabled = false) und erscheinen in my_achievements()
--      nicht als unerreichbare Ziele (bereits abgeholte Ansprüche bleiben sichtbar).
--   3. record_feat bleibt vollständig gesperrt.

-- ================= 1. Achievements: enabled-Flag & 100 Abschüsse als echtes Ziel =================
alter table public.achievements add column if not exists enabled boolean not null default true;
revoke select on public.achievements from anon, authenticated;
grant select (id, game, kind, board, goal, tier, reward, reward_kind, extra_kind, extra, title_id, enabled, name_de, name_en, sort) on public.achievements to anon, authenticated;

update public.achievements set enabled = (id in (
  'crossy-feat-highway',
  'g2048-feat-1024',
  'g2048-feat-2048',
  'tetris-feat-quad',
  'tanks-feat-boss',
  'tanks-feat-kills'
)) where kind = 'feat';

update public.achievements set goal = 100 where id = 'tanks-feat-kills';

-- Noch nicht abgeholte Zeilen auf deaktivierten Feats bereinigen
delete from public.achievement_feats f
  where exists (select 1 from public.achievements a where a.id = f.id and not a.enabled)
    and not exists (select 1 from public.achievement_claims c where c.user_id = f.user_id and c.id = f.id);

-- record_feat bleibt für Clients dauerhaft gesperrt
do $$
begin
  if to_regprocedure('public.record_feat(text)') is not null then
    execute 'revoke all on function public.record_feat(text) from public, anon, authenticated';
  end if;
end $$;

-- ================= 2. Läufe: Abschuss-Zähler & vorgemerkte Review-Feats =================
alter table public.runs add column if not exists kills int not null default 0 check (kills >= 0);
alter table public.runs add column if not exists feats text[] not null default '{}'::text[];

-- Nur für service_role (Replay-Prüfer nach verify_run): speichert Abschüsse und schaltet geprüfte Replay-Feats frei.
-- Bei Läufen im Status 'pending' (reason = 'review') werden sie vorgemerkt und erst bei release_run(..., true) freigegeben.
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
    when r.board in ('tanks-campaign', 'tanks-rush') then 'tanks'
    else null
  end;

  k := case when r.board in ('tanks-campaign', 'tanks-rush') then greatest(0, least(10000, coalesce(p_kills, 0))) else 0 end;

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

-- Entscheid über einen Review-Lauf: bei Freigabe vorgemerkte Replay-Feats aktivieren, bei Ablehnung verwerfen.
create or replace function public.release_run(p_id uuid, p_ok boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.runs;
begin
  select * into r from public.runs where runs.id = p_id for update;
  if not found then raise exception 'run'; end if;
  if r.status <> 'pending' or r.reason is distinct from 'review' then return r.status; end if;
  if coalesce(p_ok, false) then
    update public.runs set status = 'verified', reason = null where runs.id = p_id;
    perform public.record_best(p_id);
    if array_length(r.feats, 1) > 0 then
      insert into public.achievement_feats (user_id, id)
      select r.user_id, a.id
      from unnest(r.feats) x(id)
      join public.achievements a on a.id = x.id and a.kind = 'feat' and a.enabled
      on conflict do nothing;
    end if;
    return 'verified';
  end if;
  update public.runs set status = 'rejected', reason = 'review', kills = 0, feats = '{}'::text[] where runs.id = p_id;
  return 'rejected';
end $$;
revoke all on function public.release_run(uuid, boolean) from public, anon, authenticated;
grant execute on function public.release_run(uuid, boolean) to service_role;

-- ================= 3. Fortschritt, Übersicht & Abholen =================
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
        coalesce((select sum(r.kills)::int from public.runs r where r.user_id = u and r.status = 'verified' and r.board in ('tanks-campaign', 'tanks-rush')), 0)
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

drop function if exists public.my_achievements();
create function public.my_achievements()
returns table (id text, game text, kind text, board text, tier smallint, goal int, progress int, done boolean, claimed boolean, reward int, name_de text, name_en text,
  reward_kind text, hidden_card boolean, card_id text, extra_kind text, extra int, title_id text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  return query
    select a.id, a.game, a.kind, a.board, a.tier, a.goal, p.n, public.ach_done(a, p.n), c.id is not null, a.reward, a.name_de, a.name_en,
      a.reward_kind, a.card_id is not null, case when c.id is not null then a.card_id end, a.extra_kind, a.extra, a.title_id
    from public.achievements a
      cross join lateral (select public.ach_progress(u, a) as n) p
      left join public.achievement_claims c on c.user_id = u and c.id = a.id
      left join public.achievement_feats f on f.user_id = u and f.id = a.id
    where a.enabled or c.id is not null or f.id is not null
    order by a.game, a.sort, a.id;
end $$;
revoke all on function public.my_achievements() from public, anon, authenticated;
grant execute on function public.my_achievements() to authenticated;

create or replace function public.claim_achievement(p_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c_energy constant int := 2500; c_token constant int := 2500;
  u uuid := auth.uid(); a public.achievements; d public.dust; bal numeric; add numeric;
  k text; n int; i int; give int; cr numeric := 0; over_cr numeric := 0; en int; tk int;
begin
  if u is null then raise exception 'login'; end if;
  select * into a from public.achievements x where x.id = p_id;
  if not found then raise exception 'id'; end if;
  if not a.enabled and not exists (select 1 from public.achievement_feats f where f.user_id = u and f.id = a.id) then raise exception 'notyet'; end if;
  if not public.ach_done(a, public.ach_progress(u, a)) then raise exception 'notyet'; end if;
  insert into public.achievement_claims (user_id, id) values (u, a.id) on conflict do nothing;
  if not found then raise exception 'claimed'; end if;
  d := public.card_refill(u);
  en := d.energy; tk := d.tokens;
  for i in 1..2 loop
    k := case when i = 1 then a.reward_kind else a.extra_kind end;
    n := case when i = 1 then a.reward else a.extra end;
    continue when k is null or n <= 0;
    if k = 'credits' then
      cr := cr + n;
    elsif k = 'energy' then
      give := least(n, greatest(0, 3 - en)); en := en + give; over_cr := over_cr + (n - give) * c_energy;
    elsif k = 'tokens' then
      give := least(n, greatest(0, 3 - tk)); tk := tk + give; over_cr := over_cr + (n - give) * c_token;
    else
      insert into public.dust (user_id, amount) values (u, n) on conflict (user_id) do update set amount = public.dust.amount + n;
    end if;
  end loop;
  update public.dust set energy = en, tokens = tk where user_id = u;
  if cr + over_cr > 0 then
    select w.balance into bal from public.wallets w where w.user_id = u for update;
    if not found then raise exception 'login'; end if;
    add := greatest(0, least(cr + over_cr, 100000000 - bal));
    update public.wallets set balance = balance + add where user_id = u;
    if add > 0 then insert into public.ledger (user_id, delta, reason) values (u, add, 'reward'); end if;
  end if;
  if a.card_id is not null then
    insert into public.inventory (user_id, card_id, qty) values (u, a.card_id, 1)
      on conflict (user_id, card_id) do update set qty = public.inventory.qty + 1;
  end if;
  if a.title_id is not null then
    insert into public.owned_items (user_id, item_id) values (u, a.title_id) on conflict do nothing;
  end if;
  return jsonb_build_object('id', a.id, 'kind', a.reward_kind, 'reward', a.reward, 'extra_kind', a.extra_kind, 'extra', a.extra,
    'card', a.card_id, 'title', a.title_id, 'overflow_credits', over_cr,
    'shards', (select x.amount from public.dust x where x.user_id = u), 'balance', (select w.balance from public.wallets w where w.user_id = u),
    'energy', (select x.energy from public.dust x where x.user_id = u), 'tokens', (select x.tokens from public.dust x where x.user_id = u));
end $$;
revoke all on function public.claim_achievement(text) from public, anon, authenticated;
grant execute on function public.claim_achievement(text) to authenticated;
