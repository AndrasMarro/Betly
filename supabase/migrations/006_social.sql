-- Betly: Freunde, Wochen-Archiv und Moderation. Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Admin von Hand eintragen:  insert into public.admins (user_id) values ('<deine User-ID>') on conflict do nothing;

-- ================= Freunde =================
create table if not exists public.friends (
  id bigint generated always as identity primary key,
  from_id uuid not null references public.profiles on delete cascade,
  to_id uuid not null references public.profiles on delete cascade,
  accepted boolean not null default false,
  created_at timestamptz default now(),
  unique (from_id, to_id),
  check (from_id <> to_id)
);
alter table public.friends enable row level security;
revoke all on public.friends from anon, authenticated;

create or replace function public.my_friend_code() returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  return (select p.friend_code from public.profiles p where p.id = auth.uid());
end $$;
revoke all on function public.my_friend_code() from public, anon, authenticated;
grant execute on function public.my_friend_code() to authenticated;

-- 'sent' | 'accepted' | 'already'; Fehler: code, self, limit
create or replace function public.add_friend(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); t uuid; f public.friends;
begin
  if u is null then raise exception 'login'; end if;
  select p.id into t from public.profiles p where p.friend_code = upper(btrim(p_code)) and not p.banned;
  if t is null then raise exception 'code'; end if;
  if t = u then raise exception 'self'; end if;
  select * into f from public.friends where (from_id = u and to_id = t) or (from_id = t and to_id = u) for update;
  if found then
    if not f.accepted and f.from_id = t then
      update public.friends set accepted = true where id = f.id;
      return 'accepted';
    end if;
    return 'already';
  end if;
  if (select count(*) from public.friends where from_id = u or to_id = u) >= 100 then raise exception 'limit'; end if;
  insert into public.friends (from_id, to_id) values (u, t) on conflict do nothing;
  return 'sent';
end $$;
revoke all on function public.add_friend(text) from public, anon, authenticated;
grant execute on function public.add_friend(text) to authenticated;

create or replace function public.accept_friend(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  update public.friends set accepted = true where id = p_id and to_id = auth.uid() and not accepted;
  if not found then raise exception 'friend'; end if;
end $$;
revoke all on function public.accept_friend(bigint) from public, anon, authenticated;
grant execute on function public.accept_friend(bigint) to authenticated;

create or replace function public.remove_friend(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  delete from public.friends where id = p_id and auth.uid() in (from_id, to_id);
  if not found then raise exception 'friend'; end if;
end $$;
revoke all on function public.remove_friend(bigint) from public, anon, authenticated;
grant execute on function public.remove_friend(bigint) to authenticated;

create or replace function public.my_friends() returns table (id bigint, uid uuid, name text, guest boolean, title text, state text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  return query
    select x.id, x.uid, x.name, x.guest, x.title, x.state from (
      select f.id, p.id as uid, p.name, p.guest, p.title,
        case when f.accepted then 'friend' when f.to_id = auth.uid() then 'incoming' else 'outgoing' end as state
      from public.friends f
      join public.profiles p on p.id = case when f.from_id = auth.uid() then f.to_id else f.from_id end
      where auth.uid() in (f.from_id, f.to_id) and not p.banned
    ) x order by x.state, x.name, x.id;
end $$;
revoke all on function public.my_friends() from public, anon, authenticated;
grant execute on function public.my_friends() to authenticated;

-- ================= Ranglisten =================
drop function if exists public.top_scores(text, text, int);
-- p_scope 'friends': nur ich und meine angenommenen Freunde, Rang innerhalb dieser Menge.
create or replace function public.top_scores(p_board text, p_period text, p_limit int default 10, p_scope text default 'all')
returns table (rank int, uid uuid, name text, guest boolean, title text, score int, me boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_scope not in ('all', 'friends') then raise exception 'scope'; end if;
  return query
    select x.rank, x.user_id, x.name, x.guest, x.title, x.score, coalesce(x.user_id = auth.uid(), false) from (
      select s.user_id, p.name, p.guest, p.title, s.score,
        (rank() over (order by case when b.sort = 'desc' then -s.score::bigint else s.score::bigint end, s.achieved_at))::int as rank
      from public.best_scores s
      join public.boards b on b.id = s.board
      join public.profiles p on p.id = s.user_id
      where s.board = p_board and s.period = p_period and not p.banned
        and (p_scope = 'all' or (auth.uid() is not null and (s.user_id = auth.uid() or exists (
          select 1 from public.friends f where f.accepted
            and ((f.from_id = auth.uid() and f.to_id = s.user_id) or (f.to_id = auth.uid() and f.from_id = s.user_id))))))
    ) x where x.rank <= least(greatest(p_limit, 1), 100) order by x.rank, x.name, x.user_id;
end $$;
revoke all on function public.top_scores(text, text, int, text) from public, anon, authenticated;
grant execute on function public.top_scores(text, text, int, text) to anon, authenticated;

create or replace function public.periods(p_board text) returns setof text
language sql stable security definer set search_path = '' as $$
  select distinct s.period from public.best_scores s where s.board = p_board and s.period like '____-W__' order by 1 desc
$$;
revoke all on function public.periods(text) from public, anon, authenticated;
grant execute on function public.periods(text) to anon, authenticated;

-- ================= Moderation =================
create table if not exists public.admins (user_id uuid primary key references auth.users on delete cascade);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid())
$$;
revoke all on function public.is_admin() from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;

create table if not exists public.reports (
  id bigint generated always as identity primary key,
  reporter uuid not null references public.profiles on delete cascade,
  target uuid not null references public.profiles on delete cascade,
  reason text not null check (char_length(reason) between 1 and 200),
  created_at timestamptz not null default now(),
  done boolean not null default false
);
alter table public.reports enable row level security;
revoke all on public.reports from anon, authenticated;

create or replace function public.report(p_target uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  if p_target = u then raise exception 'self'; end if;
  if not exists (select 1 from public.profiles p where p.id = p_target) then raise exception 'target'; end if;
  perform 1 from public.profiles p where p.id = u for update; -- serialisiert die Zählung pro Melder
  if (select count(*) from public.reports r where r.reporter = u and r.created_at > now() - interval '24 hours') >= 10 then raise exception 'limit'; end if;
  insert into public.reports (reporter, target, reason) values (u, p_target, btrim(p_reason));
end $$;
revoke all on function public.report(uuid, text) from public, anon, authenticated;
grant execute on function public.report(uuid, text) to authenticated;

create or replace function public.admin_reports()
returns table (id bigint, created_at timestamptz, reason text, reporter_name text, target uuid, target_name text, target_banned boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admin'; end if;
  return query
    select r.id, r.created_at, r.reason, pr.name, r.target, pt.name, pt.banned
    from public.reports r
    join public.profiles pr on pr.id = r.reporter
    join public.profiles pt on pt.id = r.target
    where not r.done order by r.created_at, r.id;
end $$;
revoke all on function public.admin_reports() from public, anon, authenticated;
grant execute on function public.admin_reports() to authenticated;

create or replace function public.ban(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admin'; end if;
  update public.profiles set banned = true where id = p_user;
end $$;
create or replace function public.unban(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admin'; end if;
  update public.profiles set banned = false where id = p_user;
end $$;
create or replace function public.close_report(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admin'; end if;
  update public.reports set done = true where id = p_id;
end $$;
revoke all on function public.ban(uuid), public.unban(uuid), public.close_report(bigint) from public, anon, authenticated;
grant execute on function public.ban(uuid), public.unban(uuid), public.close_report(bigint) to authenticated;

-- Gäste ohne Lauf, 90 Tage nicht gesehen, werden gelöscht (Profil und Freunde fallen mit).
create or replace function public.purge_guests() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from auth.users u where u.is_anonymous
    and not exists (select 1 from public.runs r where r.user_id = u.id)
    and coalesce(u.last_sign_in_at, u.created_at) < now() - interval '90 days';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.purge_guests() from public, anon, authenticated;

-- Täglich um 03:23. Ohne pg_cron (z. B. lokal) nur ein Hinweis.
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('betly-purge-guests', '23 3 * * *', 'select public.purge_guests()');
exception when others then
  raise notice 'pg_cron nicht verfügbar, purge_guests von Hand oder anders planen: %', sqlerrm;
end $$;
