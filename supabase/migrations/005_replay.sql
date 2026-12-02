-- Betly: Replay-Prüfung scharf (Konzept 2.8). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Alle Bretter mit play() in src/games/replay/index.ts werden geprüft; Ausreisser warten auf eine Freigabe (release_run); Replays werden nach 30 Tagen gelöscht.

update public.boards set verify = 'replay' where id <> 'words-daily'; -- words-daily hat kein play() und bleibt 'plausible'

-- Urteil des Prüfers (wie 004), dazu: Review-Läufe bleiben liegen, und ein Ergebnis weit über dem Besten der anderen wartet auf Freigabe.
create or replace function public.verify_run(p_id uuid, p_ok boolean, p_score int, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.runs; b public.boards; res text; why text; top int;
begin
  select * into r from public.runs where runs.id = p_id for update;
  if not found then raise exception 'run'; end if;
  if r.status <> 'pending' or r.reason = 'review' then return r.status; end if;
  why := case when not coalesce(p_ok, false) then coalesce(p_reason, 'replay')
              when p_score is distinct from r.score then 'score' end;
  res := case when why is null then 'verified' else 'rejected' end;
  if res = 'verified' then
    select * into b from public.boards where boards.id = r.board;
    select case when b.sort = 'desc' then max(s.score) else min(s.score) end into top
      from public.best_scores s join public.profiles p on p.id = s.user_id
      where s.board = r.board and s.period = 'all' and s.user_id <> r.user_id and not p.banned;
    if top > 0 and ((b.sort = 'desc' and r.score > 2 * top) or (b.sort = 'asc' and 2 * r.score < top)) then
      update public.runs set reason = 'review' where runs.id = p_id; -- Status bleibt 'pending'
      return 'pending';
    end if;
  end if;
  update public.runs set status = res, reason = why where runs.id = p_id;
  if res = 'verified' then perform public.record_best(p_id); end if;
  return res;
end $$;
revoke all on function public.verify_run(uuid, boolean, int, text) from public, anon, authenticated;
grant execute on function public.verify_run(uuid, boolean, int, text) to service_role;

-- Entscheid über einen Review-Lauf: ok = zählt, sonst abgelehnt. Andere Läufe bleiben, wie sie sind.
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
    return 'verified';
  end if;
  update public.runs set status = 'rejected', reason = 'review' where runs.id = p_id;
  return 'rejected';
end $$;
revoke all on function public.release_run(uuid, boolean) from public, anon, authenticated;
grant execute on function public.release_run(uuid, boolean) to service_role;

-- Replays älter als 30 Tage werden gelöscht (ausser sie warten noch auf eine Prüfung).
create or replace function public.purge_replays() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.runs set replay = null
    where replay is not null and finished_at < now() - interval '30 days' and status <> 'pending';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.purge_replays() from public, anon, authenticated;

-- Täglich um 03:17. Ohne pg_cron (z. B. lokal) nur ein Hinweis.
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('betly-purge-replays', '17 3 * * *', 'select public.purge_replays()');
exception when others then
  raise notice 'pg_cron nicht verfügbar, purge_replays von Hand oder anders planen: %', sqlerrm;
end $$;
