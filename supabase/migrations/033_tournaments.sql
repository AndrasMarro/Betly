-- Betly 033: Wochenturniere (v3.33.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Eine Woche, ein Brett (Tetris, 2048, Snake, Crossy im Wechsel), Startgeld 5 000. 70 % der Startgelder gehen als Topf an die
-- besten drei (50/30/20), 30 % verschwinden. Es zählen nur geprüfte Läufe, die nach der Anmeldung in derselben Woche liefen.
-- Nur mit Google-Konto (sonst liesse sich der Topf mit Gast-Konten füttern).

create table if not exists public.tournament_entries (
  week text not null,
  user_id uuid not null references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  prize numeric(14, 2),
  primary key (week, user_id)
);
alter table public.tournament_entries enable row level security;
revoke all on public.tournament_entries from anon, authenticated;

create table if not exists public.tournament_paid (week text primary key, paid_at timestamptz not null default now());
alter table public.tournament_paid enable row level security;
revoke all on public.tournament_paid from anon, authenticated;

create or replace function public.tournament_board(w text) returns text
language sql immutable security definer set search_path = '' as $$
  select (array['tetris', 'g2048', 'snake', 'crossy'])[1 + right(w, 2)::int % 4]
$$;
revoke all on function public.tournament_board(text) from public, anon, authenticated;

-- Rangfolge einer Woche: bester geprüfter Lauf je Teilnehmer, Gleichstand: wer früher fertig war.
create or replace function public.tournament_ranking(w text) returns table (user_id uuid, score int, rank int)
language sql stable security definer set search_path = '' as $$
  select b.user_id, b.score, (row_number() over (order by b.score desc, b.finished_at, b.user_id))::int
  from (
    select distinct on (e.user_id) e.user_id, r.score, r.finished_at
    from public.tournament_entries e
    join public.profiles p on p.id = e.user_id and not p.banned
    join public.runs r on r.user_id = e.user_id and r.board = public.tournament_board(w) and r.status = 'verified'
      and r.started_at >= e.joined_at and public.week_key(r.finished_at) = w
    where e.week = w
    order by e.user_id, r.score desc, r.finished_at
  ) b
$$;
revoke all on function public.tournament_ranking(text) from public, anon, authenticated;

-- Anmelden zur laufenden Woche. Fehler: login, guest, funds, joined
create or replace function public.join_tournament() returns numeric
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); bal numeric; fee constant numeric := 5000;
begin
  if u is null then raise exception 'login'; end if;
  if not exists (select 1 from public.profiles p where p.id = u and not p.guest and not p.banned) then raise exception 'guest'; end if;
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  if not found then raise exception 'login'; end if;
  if bal < fee then raise exception 'funds'; end if;
  insert into public.tournament_entries (week, user_id) values (public.week_key(), u) on conflict do nothing;
  if not found then raise exception 'joined'; end if;
  update public.wallets set balance = balance - fee where user_id = u returning balance into bal;
  insert into public.ledger (user_id, delta, reason, game) values (u, -fee, 'stake', 'tournament');
  return bal;
end $$;
revoke all on function public.join_tournament() from public, anon, authenticated;
grant execute on function public.join_tournament() to authenticated;

-- Abrechnen: frühestens einen Tag nach Wochenende. Warten noch Läufe auf die Prüfung, höchstens eine Woche länger.
-- Wer allein angemeldet war oder wenn niemand einen gewerteten Lauf hat, gibt es das Startgeld zurück. Weniger als drei Gewertete teilen den ganzen Topf im selben Verhältnis.
create or replace function public.pay_tournaments() returns int
language plpgsql security definer set search_path = '' as $$
declare wk text; n int; done int := 0; pot numeric; shares int; x record; bal numeric; add numeric;
begin
  for wk in
    select distinct e.week from public.tournament_entries e
    where e.week < public.week_key(now() - interval '1 day')
      and not exists (select 1 from public.tournament_paid t where t.week = e.week)
    order by 1
  loop
    continue when wk >= public.week_key(now() - interval '8 days') and exists (
      select 1 from public.tournament_entries e join public.runs r on r.user_id = e.user_id
      where e.week = wk and r.board = public.tournament_board(wk) and r.status = 'pending'
        and r.started_at >= e.joined_at and public.week_key(r.finished_at) = wk);
    insert into public.tournament_paid (week) values (wk) on conflict do nothing;
    continue when not found;
    done := done + 1;
    select count(*) into n from public.tournament_entries e where e.week = wk;
    pot := floor(n * 5000 * 0.7);
    select coalesce(sum((array[50, 30, 20])[r.rank]), 0) into shares from public.tournament_ranking(wk) r where r.rank <= 3;
    for x in
      select e.user_id, case when n = 1 or shares = 0 then 5000 else floor(pot * (array[50, 30, 20])[r.rank] / shares) end as prize
      from public.tournament_entries e
      left join public.tournament_ranking(wk) r on r.user_id = e.user_id
      where e.week = wk and (n = 1 or shares = 0 or r.rank <= 3)
      order by e.user_id
    loop
      select w.balance into bal from public.wallets w where w.user_id = x.user_id for update;
      continue when not found;
      add := greatest(0, least(x.prize, 100000000 - bal));
      update public.tournament_entries set prize = add where week = wk and user_id = x.user_id;
      update public.wallets set balance = balance + add where user_id = x.user_id;
      if add > 0 then insert into public.ledger (user_id, delta, reason, game) values (x.user_id, add, 'payout', 'tournament'); end if;
    end loop;
  end loop;
  return done;
end $$;
revoke all on function public.pay_tournaments() from public, anon, authenticated;

-- Alles für die Anzeige: laufende Woche und die letzte abgerechnete.
create or replace function public.tournament_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  with cur as (select public.week_key() as w),
  last as (select max(t.week) as w from public.tournament_paid t)
  select jsonb_build_object(
    'week', cur.w, 'board', public.tournament_board(cur.w), 'fee', 5000,
    'joined', exists (select 1 from public.tournament_entries e where e.week = cur.w and e.user_id = auth.uid()),
    'entrants', (select count(*) from public.tournament_entries e where e.week = cur.w),
    'pot', (select floor(count(*) * 5000 * 0.7) from public.tournament_entries e where e.week = cur.w),
    'top', coalesce((select jsonb_agg(jsonb_build_object('rank', r.rank, 'name', p.name, 'score', r.score, 'me', coalesce(r.user_id = auth.uid(), false)) order by r.rank)
      from public.tournament_ranking(cur.w) r join public.profiles p on p.id = r.user_id where r.rank <= 10), '[]'::jsonb),
    'last', case when last.w is null then null else jsonb_build_object('week', last.w, 'board', public.tournament_board(last.w),
      'winners', coalesce((select jsonb_agg(jsonb_build_object('name', p.name, 'prize', e.prize, 'me', coalesce(e.user_id = auth.uid(), false)) order by e.prize desc)
        from public.tournament_entries e join public.profiles p on p.id = e.user_id and not p.banned where e.week = last.w and e.prize > 0), '[]'::jsonb)) end)
  from cur, last
$$;
revoke all on function public.tournament_state() from public, anon, authenticated;
grant execute on function public.tournament_state() to anon, authenticated;

-- Stündlich abrechnen (ohne pg_cron, z. B. lokal, nur ein Hinweis).
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('betly-pay-tournaments', '17 * * * *', 'select public.pay_tournaments()');
exception when others then
  raise notice 'pg_cron nicht verfügbar, pay_tournaments von Hand planen: %', sqlerrm;
end $$;
