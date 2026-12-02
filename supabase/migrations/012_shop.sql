-- Betly: Kosmetik-Shop (v3.7.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Reine Credits-Senke, ohne Einfluss auf Gewinnchancen. Besitz liegt hier; Titel und Rahmen setzt nur der Server (set_cosmetic).
-- Sperrreihenfolge: Geldbörse zuerst, dann owned_items/profiles.

alter table public.ledger drop constraint if exists ledger_reason_check;
alter table public.ledger add constraint ledger_reason_check
  check (reason in ('start', 'import', 'bonus', 'stake', 'payout', 'lotto', 'pack', 'market', 'shop'));

-- ================= Tabellen =================
create table if not exists public.shop_items (
  id text primary key,
  kind text not null check (kind in ('theme', 'cardback', 'title', 'frame')),
  price int not null check (price > 0),
  sort smallint not null default 0,
  active boolean not null default true
);
alter table public.shop_items enable row level security;
revoke all on public.shop_items from anon, authenticated;
grant select on public.shop_items to anon, authenticated;
drop policy if exists shop_items_read on public.shop_items;
create policy shop_items_read on public.shop_items for select to anon, authenticated using (true);
-- do nothing: angepasste Preise bleiben beim erneuten Einspielen
insert into public.shop_items (id, kind, price, sort) values
  ('theme-ember', 'theme', 20000, 1), ('theme-jade', 'theme', 20000, 2),
  ('back-copper', 'cardback', 8000, 1), ('back-night', 'cardback', 8000, 2), ('back-gold', 'cardback', 8000, 3),
  ('title-collector', 'title', 10000, 1), ('title-highroller', 'title', 10000, 2), ('title-lucky', 'title', 10000, 3), ('title-dealer', 'title', 10000, 4),
  ('frame-silver', 'frame', 15000, 1), ('frame-gold', 'frame', 15000, 2), ('frame-neon', 'frame', 15000, 3)
on conflict (id) do nothing;

create table if not exists public.owned_items (
  user_id uuid not null references auth.users on delete cascade,
  item_id text not null references public.shop_items,
  bought_at timestamptz not null default now(),
  request_id uuid unique,
  primary key (user_id, item_id)
);
alter table public.owned_items enable row level security;
revoke all on public.owned_items from anon, authenticated;
grant select (user_id, item_id, bought_at) on public.owned_items to authenticated;
drop policy if exists owned_items_own on public.owned_items;
create policy owned_items_own on public.owned_items for select to authenticated using (user_id = auth.uid());

alter table public.profiles add column if not exists frame text;
grant select (frame) on public.profiles to anon, authenticated;

-- ================= Funktionen =================
create or replace function public.shop_list() returns table (id text, kind text, price int, owned boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  return query
    select s.id, s.kind, s.price, exists (select 1 from public.owned_items o where o.user_id = auth.uid() and o.item_id = s.id)
    from public.shop_items s where s.active order by s.kind, s.sort, s.id;
end $$;
revoke all on function public.shop_list() from public, anon, authenticated;
grant execute on function public.shop_list() to authenticated;

create or replace function public.buy_item(p_item text, p_req uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); it public.shop_items; bal numeric; prev text;
begin
  if u is null then raise exception 'login'; end if;
  if coalesce((select p.guest from public.profiles p where p.id = u), true) then raise exception 'guest'; end if;
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  if not found then raise exception 'login'; end if;
  if p_req is not null then
    select o.item_id into prev from public.owned_items o where o.request_id = p_req and o.user_id = u;
    if found then return jsonb_build_object('item', prev, 'balance', bal); end if;
  end if;
  select * into it from public.shop_items s where s.id = p_item and s.active;
  if not found then raise exception 'item'; end if;
  if exists (select 1 from public.owned_items o where o.user_id = u and o.item_id = it.id) then raise exception 'owned'; end if;
  if bal < it.price then raise exception 'funds'; end if;
  update public.wallets set balance = wallets.balance - it.price where user_id = u returning wallets.balance into bal;
  insert into public.owned_items (user_id, item_id, request_id) values (u, it.id, p_req);
  insert into public.ledger (user_id, delta, reason) values (u, -it.price, 'shop');
  return jsonb_build_object('item', it.id, 'balance', bal);
end $$;
revoke all on function public.buy_item(text, uuid) from public, anon, authenticated;
grant execute on function public.buy_item(text, uuid) to authenticated;

create or replace function public.set_cosmetic(p_kind text, p_item text) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  if p_kind not in ('title', 'frame') then raise exception 'kind'; end if;
  if p_item is not null and not exists (
    select 1 from public.owned_items o join public.shop_items s on s.id = o.item_id
    where o.user_id = u and o.item_id = p_item and s.kind = p_kind) then raise exception 'item'; end if;
  if p_kind = 'title' then update public.profiles set title = p_item where id = u;
  else update public.profiles set frame = p_item where id = u; end if;
end $$;
revoke all on function public.set_cosmetic(text, text) from public, anon, authenticated;
grant execute on function public.set_cosmetic(text, text) to authenticated;

-- ================= Ranglisten und Freunde liefern zusätzlich frame =================
drop function if exists public.my_friends();
create or replace function public.my_friends() returns table (id bigint, uid uuid, name text, code text, guest boolean, title text, frame text, state text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  return query
    select x.id, x.uid, x.name, x.code, x.guest, x.title, x.frame, x.state from (
      select f.id, p.id as uid, p.name, p.friend_code as code, p.guest, p.title, p.frame,
        case when f.accepted then 'friend' when f.to_id = auth.uid() then 'incoming' else 'outgoing' end as state
      from public.friends f
      join public.profiles p on p.id = case when f.from_id = auth.uid() then f.to_id else f.from_id end
      where auth.uid() in (f.from_id, f.to_id) and not p.banned
    ) x order by x.state, x.name, x.id;
end $$;
revoke all on function public.my_friends() from public, anon, authenticated;
grant execute on function public.my_friends() to authenticated;

drop function if exists public.top_scores(text, text, int, text);
create or replace function public.top_scores(p_board text, p_period text, p_limit int default 10, p_scope text default 'all')
returns table (rank int, uid uuid, name text, guest boolean, title text, frame text, score int, me boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_scope not in ('all', 'friends') then raise exception 'scope'; end if;
  return query
    select x.rank, x.user_id, x.name, x.guest, x.title, x.frame, x.score, coalesce(x.user_id = auth.uid(), false) from (
      select s.user_id, p.name, p.guest, p.title, p.frame, s.score,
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
