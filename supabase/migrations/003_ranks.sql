-- Betly: Profile, Ranglisten und Läufe (Konzept 2.2 und 3).
-- Im Supabase-Dashboard unter «SQL Editor» einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Vorher einmalig: Authentication > Sign In / Providers > «Allow anonymous sign-ins» einschalten.
-- Bei jedem Release die Version setzen:  update public.app_version set v = 'X.Y.Z';

-- ================= Profile =================
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(name) between 2 and 20 and name ~ '^[[:alnum:] ._-]+$'),
  friend_code text not null unique, -- 6 Zeichen ohne I, O, 0, 1
  guest boolean not null default true, -- folgt auth.users.is_anonymous
  title text,
  banned boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "read profiles" on public.profiles;
create policy "read profiles" on public.profiles for select to anon, authenticated using (not banned);
revoke all on public.profiles from anon, authenticated;
grant select (id, name, guest, title) on public.profiles to anon, authenticated; -- friend_code und banned bleiben verborgen

-- Wörter, die in Namen nicht vorkommen dürfen (Teilwort, ohne Gross/Klein). Nur die Funktionen lesen sie.
create table if not exists public.blocked_names (word text primary key);
alter table public.blocked_names enable row level security;
revoke all on public.blocked_names from anon, authenticated;
insert into public.blocked_names (word) values ('admin'), ('betly'), ('moderator'), ('support') on conflict do nothing;

-- Legt das Profil an: Player-1234 und ein freier Freundescode (bei Kollision neu würfeln).
create or replace function public.make_profile(p_id uuid, p_guest boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare code text;
begin
  loop
    code := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 6));
    begin
      insert into public.profiles (id, name, friend_code, guest)
        values (p_id, 'Player-' || lpad(floor(random() * 10000)::int::text, 4, '0'), code, p_guest)
        on conflict (id) do nothing;
      return;
    exception when unique_violation then null; -- Code schon vergeben
    end;
  end loop;
end $$;
revoke all on function public.make_profile(uuid, boolean) from public, anon, authenticated;

create or replace function public.on_auth_user_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.make_profile(new.id, new.is_anonymous);
  return new;
end $$;
revoke all on function public.on_auth_user_created() from public, anon, authenticated;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.on_auth_user_created();

-- Ein Gast, der Google verknüpft, ist danach kein Gast mehr.
create or replace function public.on_auth_user_guest() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set guest = new.is_anonymous where id = new.id;
  return new;
end $$;
revoke all on function public.on_auth_user_guest() from public, anon, authenticated;
drop trigger if exists on_auth_user_guest on auth.users;
create trigger on_auth_user_guest after update of is_anonymous on auth.users
  for each row when (old.is_anonymous is distinct from new.is_anonymous)
  execute function public.on_auth_user_guest();

-- Benutzer, die es schon vor dieser Migration gab.
select public.make_profile(u.id, u.is_anonymous) from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id);

-- Der eigene Name: 2 bis 20 Zeichen, Buchstaben, Ziffern, Leerzeichen und . _ -, ohne gesperrte Wörter.
create or replace function public.rename(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare n text := btrim(p_name);
begin
  if auth.uid() is null then raise exception 'login'; end if;
  if n is null or char_length(n) not between 2 and 20 or n !~ '^[[:alnum:] ._-]+$' then raise exception 'name'; end if;
  if exists (select 1 from public.blocked_names b where position(lower(b.word) in lower(n)) > 0) then raise exception 'name'; end if;
  update public.profiles set name = n where id = auth.uid();
end $$;
revoke all on function public.rename(text) from public, anon, authenticated;
grant execute on function public.rename(text) to authenticated;

-- ================= Bretter =================
-- Grenzen für die Plausibilitätsprüfung. Die Zahlen stammen aus src/games/ranks.ts (tests/engine.test.ts vergleicht beide).
-- verify = 'plausible': der Lauf zählt sofort. Mit der Replay-Prüfung (Phase 2) wird es 'replay' und der Lauf wartet als 'pending'.
create table if not exists public.boards (
  id text primary key,
  sort text not null check (sort in ('asc', 'desc')),
  timed boolean not null default false, -- der Wert ist die Serverzeit in Sekunden
  min_secs int not null default 0,
  min_score int not null default 0,
  max_per_sec numeric not null,
  max_score int not null,
  daily boolean not null default false,
  verify text not null default 'plausible' check (verify in ('plausible', 'replay'))
);
alter table public.boards enable row level security;
drop policy if exists "read boards" on public.boards;
create policy "read boards" on public.boards for select to anon, authenticated using (true);
revoke all on public.boards from anon, authenticated;
grant select on public.boards to anon, authenticated;

insert into public.boards (id, sort, timed, min_secs, min_score, max_per_sec, max_score, daily) values
  ('tetris', 'desc', false, 5, 0, 71304, 256694400, false),
  ('g2048', 'desc', false, 5, 0, 768, 4194272, false),
  ('snake', 'desc', false, 5, 0, 80, 1070, false),
  ('snake-daily', 'desc', false, 5, 0, 152, 3820, true),
  ('crossy', 'desc', false, 5, 0, 10, 36000, false),
  ('ms-easy', 'asc', true, 3, 0, 1, 3600, false),
  ('ms-medium', 'asc', true, 15, 0, 1, 3600, false),
  ('ms-hard', 'asc', true, 40, 0, 1, 3600, false),
  ('memory-12-easy', 'asc', false, 5, 6, 2, 144, false),
  ('memory-12-normal', 'asc', false, 5, 6, 2, 144, false),
  ('memory-12-hard', 'asc', false, 5, 6, 2, 144, false),
  ('memory-16-easy', 'asc', false, 5, 8, 2, 256, false),
  ('memory-16-normal', 'asc', false, 5, 8, 2, 256, false),
  ('memory-16-hard', 'asc', false, 5, 8, 2, 256, false),
  ('memory-24-easy', 'asc', false, 5, 12, 2, 576, false),
  ('memory-24-normal', 'asc', false, 5, 12, 2, 576, false),
  ('memory-24-hard', 'asc', false, 5, 12, 2, 576, false),
  ('memory-36-easy', 'asc', false, 5, 18, 2, 1296, false),
  ('memory-36-normal', 'asc', false, 5, 18, 2, 1296, false),
  ('memory-36-hard', 'asc', false, 5, 18, 2, 1296, false),
  ('tanks-campaign', 'desc', false, 5, 1, 0.2, 30, false),
  ('tanks-rush', 'desc', false, 5, 1, 0.2, 720, false),
  ('words-daily', 'asc', false, 0, 1, 1, 6, true)
on conflict (id) do update set sort = excluded.sort, timed = excluded.timed, min_secs = excluded.min_secs, min_score = excluded.min_score,
  max_per_sec = excluded.max_per_sec, max_score = excluded.max_score, daily = excluded.daily;

-- Die aktuelle App-Version: Läufe, die vor einem Release gestartet wurden, zählen nicht mehr.
create table if not exists public.app_version (
  one boolean primary key default true check (one),
  v text not null
);
alter table public.app_version enable row level security;
revoke all on public.app_version from anon, authenticated;
insert into public.app_version (v) values ('2.49.0') on conflict do nothing;

-- ================= Läufe und Bestwerte =================
create table if not exists public.runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  board text not null references public.boards,
  seed bigint not null,
  version text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  score integer,
  replay bytea check (octet_length(replay) <= 262144),
  status text not null default 'open' check (status in ('open', 'pending', 'verified', 'rejected')),
  reason text
);
create index if not exists runs_user_started on public.runs (user_id, started_at);
alter table public.runs enable row level security;
drop policy if exists "own runs" on public.runs;
create policy "own runs" on public.runs for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.runs from anon, authenticated;
grant select (id, user_id, board, seed, version, started_at, finished_at, score, status, reason) on public.runs to authenticated; -- ohne replay

-- Bestwert pro Brett, Zeitraum ('all', '2026-W49', '2026-12-01') und Person. Geschrieben wird nur von finish_run.
create table if not exists public.best_scores (
  board text not null references public.boards,
  period text not null,
  user_id uuid not null references auth.users on delete cascade,
  score integer not null,
  run_id uuid not null references public.runs on delete cascade,
  achieved_at timestamptz not null,
  primary key (board, period, user_id)
);
create index if not exists best_scores_rank on public.best_scores (board, period, score);
alter table public.best_scores enable row level security;
revoke all on public.best_scores from anon, authenticated; -- gelesen wird über top_scores() und my_rank()

-- ISO-Woche und Tag in Zürcher Zeit.
create or replace function public.week_key(t timestamptz default now()) returns text
language sql stable security definer set search_path = '' as $$
  select to_char(t at time zone 'Europe/Zurich', 'IYYY-"W"IW')
$$;
create or replace function public.day_key(t timestamptz default now()) returns text
language sql stable security definer set search_path = '' as $$
  select to_char(t at time zone 'Europe/Zurich', 'YYYY-MM-DD')
$$;
revoke all on function public.week_key(timestamptz), public.day_key(timestamptz) from public, anon, authenticated;
grant execute on function public.week_key(timestamptz), public.day_key(timestamptz) to anon, authenticated;

-- Eröffnet einen Lauf: Seed und Startzeit kommen vom Server. Tagesbretter haben für alle denselben Seed.
create or replace function public.start_run(p_board text) returns table (id uuid, seed bigint)
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); b public.boards;
begin
  if u is null then raise exception 'login'; end if;
  select * into b from public.boards where boards.id = p_board;
  if not found then raise exception 'board'; end if;
  if (select count(*) from public.runs where runs.user_id = u and runs.started_at > now() - interval '1 hour') >= 120 then raise exception 'rate'; end if;
  seed := case when b.daily then abs(hashtext(p_board || public.day_key())::bigint) % 2147483647 + 1
               else 1 + floor(random() * 2147483647)::bigint end;
  insert into public.runs (user_id, board, seed, version)
    values (u, p_board, seed, coalesce((select a.v from public.app_version a), ''))
    returning runs.id into id;
  return next;
end $$;
revoke all on function public.start_run(text) from public, anon, authenticated;
grant execute on function public.start_run(text) to authenticated;

-- Rang und Wert einer Person (Gleichstand: wer den Wert früher erreicht hat, steht vorne; gesperrte Profile zählen nicht).
create or replace function public.board_rank(p_board text, p_period text, p_uid uuid) returns table (rank int, score int)
language sql stable security definer set search_path = '' as $$
  select r.rank, r.score from (
    select s.user_id, s.score,
      (rank() over (order by case when b.sort = 'desc' then -s.score::bigint else s.score::bigint end, s.achieved_at))::int as rank
    from public.best_scores s
    join public.boards b on b.id = s.board
    join public.profiles p on p.id = s.user_id
    where s.board = p_board and s.period = p_period and not p.banned
  ) r where r.user_id = p_uid
$$;
revoke all on function public.board_rank(text, text, uuid) from public, anon, authenticated;

-- Schliesst einen Lauf ab. Ein zweiter Aufruf liefert das gespeicherte Ergebnis.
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
  if res = 'verified' then
    foreach per in array array['all', public.week_key()] || case when b.daily then array[public.day_key()] else array[]::text[] end loop
      insert into public.best_scores as bs (board, period, user_id, score, run_id, achieved_at) values (r.board, per, u, sc, p_id, now())
        on conflict (board, period, user_id) do update set score = excluded.score, run_id = excluded.run_id, achieved_at = excluded.achieved_at
        where (b.sort = 'desc' and excluded.score > bs.score) or (b.sort = 'asc' and excluded.score < bs.score);
    end loop;
  end if;
  return query select res, why, case when res = 'verified' then (select br.rank from public.board_rank(r.board, 'all', u) br) end;
end $$;
revoke all on function public.finish_run(uuid, int, bytea) from public, anon, authenticated;
grant execute on function public.finish_run(uuid, int, bytea) to authenticated;

-- Die Liste: p_period ist 'all', die Woche ('2026-W49') oder der Tag ('2026-12-01').
create or replace function public.top_scores(p_board text, p_period text, p_limit int default 10)
returns table (rank int, name text, guest boolean, title text, score int, me boolean)
language sql stable security definer set search_path = '' as $$
  select x.rank, x.name, x.guest, x.title, x.score, coalesce(x.user_id = auth.uid(), false) as me from (
    select s.user_id, p.name, p.guest, p.title, s.score,
      (rank() over (order by case when b.sort = 'desc' then -s.score::bigint else s.score::bigint end, s.achieved_at))::int as rank
    from public.best_scores s
    join public.boards b on b.id = s.board
    join public.profiles p on p.id = s.user_id
    where s.board = p_board and s.period = p_period and not p.banned
  ) x where x.rank <= least(greatest(p_limit, 1), 100) order by x.rank, x.name, x.user_id
$$;
revoke all on function public.top_scores(text, text, int) from public, anon, authenticated;
grant execute on function public.top_scores(text, text, int) to anon, authenticated;

create or replace function public.my_rank(p_board text, p_period text) returns table (rank int, score int)
language sql stable security definer set search_path = '' as $$
  select br.rank, br.score from public.board_rank(p_board, p_period, auth.uid()) br
$$;
revoke all on function public.my_rank(text, text) from public, anon, authenticated;
grant execute on function public.my_rank(text, text) to authenticated;
