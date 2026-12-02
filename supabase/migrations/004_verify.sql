-- Betly: Replay-Prüfung (Konzept 2.7). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Danach den Prüfer einrichten (siehe .github/workflows/verify-runs.yml, Secret SUPABASE_SERVICE_KEY).
-- Boards mit verify = 'replay' sind erst 'pending'; der Prüfer ruft verify_run auf, ab dann zählt der Lauf.

-- Schreibt die Bestwerte eines verifizierten Laufs. Woche und Tag nach finished_at, nicht nach now() (die Prüfung kommt später).
create or replace function public.record_best(p_run uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.runs; b public.boards; per text;
begin
  select * into r from public.runs where runs.id = p_run;
  if not found or r.status <> 'verified' then return; end if;
  select * into b from public.boards where boards.id = r.board;
  foreach per in array array['all', public.week_key(r.finished_at)] || case when b.daily then array[public.day_key(r.finished_at)] else array[]::text[] end loop
    insert into public.best_scores as bs (board, period, user_id, score, run_id, achieved_at) values (r.board, per, r.user_id, r.score, r.id, r.finished_at)
      on conflict (board, period, user_id) do update set score = excluded.score, run_id = excluded.run_id, achieved_at = excluded.achieved_at
      where (b.sort = 'desc' and excluded.score > bs.score) or (b.sort = 'asc' and excluded.score < bs.score);
  end loop;
end $$;
revoke all on function public.record_best(uuid) from public, anon, authenticated;

-- Schliesst einen Lauf ab (verhaltensgleich zu 003, nur der Bestwert kommt aus record_best). Ein zweiter Aufruf liefert das gespeicherte Ergebnis.
create or replace function public.finish_run(p_id uuid, p_score int, p_replay bytea default null)
returns table (status text, reason text, rank int)
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  r public.runs; b public.boards;
  secs numeric; sc int; why text; res text; per text;
begin
  if u is null then raise exception 'login'; end if;
  select * into r from public.runs where runs.id = p_id and runs.user_id = u for update;
  if not found then raise exception 'run'; end if;
  if r.status <> 'open' then
    return query select r.status, r.reason, (select br.rank from public.board_rank(r.board, 'all', u) br);
    return;
  end if;
  select * into b from public.boards where boards.id = r.board;
  secs := extract(epoch from now() - r.started_at);
  sc := case when b.timed then ceil(secs)::int else p_score end; -- bei Zeitbrettern zählt die Serverzeit
  why := case
    when r.version is distinct from (select a.v from public.app_version a) then 'version'
    when sc is null or sc < b.min_score then 'too_low'
    when b.sort = 'asc' and secs < b.min_secs then 'too_short' -- nur wo weniger besser ist; Punkte deckt too_fast ab
    when sc > b.max_score then 'too_high'
    when sc > b.max_per_sec * secs + b.max_per_sec * 5 then 'too_fast' -- 5 s Spielraum für den Start
  end;
  update public.runs set finished_at = now(), score = sc, replay = p_replay, reason = why,
    status = case when why is not null then 'rejected' when b.verify = 'plausible' then 'verified' else 'pending' end
    where runs.id = p_id returning runs.status into res;
  if res = 'verified' then perform public.record_best(p_id); end if;
  return query select res, why, case when res = 'verified' then (select br.rank from public.board_rank(r.board, 'all', u) br) end;
end $$;
revoke all on function public.finish_run(uuid, int, bytea) from public, anon, authenticated;
grant execute on function public.finish_run(uuid, int, bytea) to authenticated;


-- Urteil des Prüfers. Nur für pending-Läufe; sonst bleibt alles, wie es ist, und der Status wird zurückgegeben.
create or replace function public.verify_run(p_id uuid, p_ok boolean, p_score int, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.runs; res text; why text;
begin
  select * into r from public.runs where runs.id = p_id for update;
  if not found then raise exception 'run'; end if;
  if r.status <> 'pending' then return r.status; end if;
  why := case when not coalesce(p_ok, false) then coalesce(p_reason, 'replay')
              when p_score is distinct from r.score then 'score' end;
  res := case when why is null then 'verified' else 'rejected' end;
  update public.runs set status = res, reason = why where runs.id = p_id;
  if res = 'verified' then perform public.record_best(p_id); end if;
  return res;
end $$;
revoke all on function public.verify_run(uuid, boolean, int, text) from public, anon, authenticated;
grant execute on function public.verify_run(uuid, boolean, int, text) to service_role;

-- Das Deploy setzt bei jedem Release die Version (statt von Hand in 003).
create or replace function public.set_app_version(p_v text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_v is null or btrim(p_v) = '' then raise exception 'version'; end if;
  update public.app_version set v = btrim(p_v) where true; -- pg_safeupdate verlangt bei REST-Aufrufen ein WHERE
end $$;
revoke all on function public.set_app_version(text) from public, anon, authenticated;
grant execute on function public.set_app_version(text) to service_role;
