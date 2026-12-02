-- Betly: Direkt-Tausch unter Freunden (v3.4.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Karte gegen Karte, keine Credits. Reserviert wird über inventory.locked (009). Schreiben nur über die Funktionen unten.
-- Sperrreihenfolge überall: Handel, dann inventory-Zeilen nach (user_id, card_id).

-- ================= Tabelle =================
-- give/take: [{"card": "<id>", "qty": n}], je 0-5 Positionen (Prüfung in trade_items)
create table if not exists public.trades (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references public.profiles on delete cascade,
  to_user uuid not null references public.profiles on delete cascade,
  give jsonb not null check (jsonb_typeof(give) = 'array'),
  take jsonb not null check (jsonb_typeof(take) = 'array'),
  status text not null default 'open' check (status in ('open', 'done', 'declined', 'cancelled', 'expired')),
  request_id uuid unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '3 days',
  done_at timestamptz,
  check (from_user <> to_user)
);
create index if not exists trades_to_status on public.trades (to_user, status);
create index if not exists trades_from_status on public.trades (from_user, status);
alter table public.trades enable row level security;
revoke all on public.trades from anon, authenticated;
grant select on public.trades to authenticated;
drop policy if exists trades_own on public.trades;
create policy trades_own on public.trades for select to authenticated using (auth.uid() in (from_user, to_user));

-- ================= Hilfsfunktionen (nicht für Clients) =================
-- Darf diese Person tauschen? Google-Konto, nicht gesperrt, mindestens 7 Tage alt.
create or replace function public.trade_ok(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
    where p.id = p_uid and not p.guest and not p.banned and p.created_at <= now() - interval '7 days')
$$;
revoke all on function public.trade_ok(uuid) from public, anon, authenticated;

-- Gültige Kartenliste: Array, höchstens 5 Positionen, qty 1-10, Karte existiert, keine Karte doppelt
create or replace function public.trade_items(j jsonb) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare e jsonb;
begin
  if j is null or jsonb_typeof(j) <> 'array' or jsonb_array_length(j) > 5 then return false; end if;
  for e in select x from jsonb_array_elements(j) x loop
    if jsonb_typeof(e) is distinct from 'object' or jsonb_typeof(e -> 'card') is distinct from 'string' or jsonb_typeof(e -> 'qty') is distinct from 'number'
       or (e ->> 'qty') !~ '^[0-9]{1,2}$' or (e ->> 'qty')::int not between 1 and 10
       or not exists (select 1 from public.cards c where c.id = e ->> 'card') then return false; end if;
  end loop;
  return (select count(distinct x ->> 'card') from jsonb_array_elements(j) x) = jsonb_array_length(j);
end $$;
revoke all on function public.trade_items(jsonb) from public, anon, authenticated;

-- Reservierung des Anbieters freigeben (Karten in fester Reihenfolge)
create or replace function public.trade_release(t public.trades) returns void
language plpgsql security definer set search_path = '' as $$
declare e record;
begin
  for e in select x ->> 'card' as card, (x ->> 'qty')::int as n from jsonb_array_elements(t.give) x order by 1 loop
    update public.inventory v set locked = greatest(0, v.locked - e.n) where v.user_id = t.from_user and v.card_id = e.card;
  end loop;
end $$;
revoke all on function public.trade_release(public.trades) from public, anon, authenticated;

-- ================= Funktionen =================
-- Angebot machen. Fehler: login, self, friend, account, items, limit, qty
create or replace function public.offer_trade(p_to uuid, p_give jsonb, p_take jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); e record; inv public.inventory; tid uuid;
begin
  if u is null then raise exception 'login'; end if;
  if p_to is null or p_to = u then raise exception 'self'; end if;
  if not exists (select 1 from public.friends f where f.accepted and ((f.from_id = u and f.to_id = p_to) or (f.from_id = p_to and f.to_id = u))) then
    raise exception 'friend';
  end if;
  if not (public.trade_ok(u) and public.trade_ok(p_to)) then raise exception 'account'; end if;
  if not (public.trade_items(p_give) and public.trade_items(p_take)) or jsonb_array_length(p_give) + jsonb_array_length(p_take) < 1 then
    raise exception 'items';
  end if;
  perform 1 from public.profiles p where p.id = u for update; -- eigene Angebote nacheinander zählen
  if (select count(*) from public.trades t where t.from_user = u and t.status = 'open' and t.expires_at > now()) >= 10 then raise exception 'limit'; end if;
  for e in select x ->> 'card' as card, (x ->> 'qty')::int as n from jsonb_array_elements(p_give) x order by 1 loop
    select * into inv from public.inventory v where v.user_id = u and v.card_id = e.card for update;
    if not found or inv.qty - inv.locked < e.n then raise exception 'qty'; end if;
    update public.inventory v set locked = v.locked + e.n where v.user_id = u and v.card_id = e.card;
  end loop;
  insert into public.trades (from_user, to_user, give, take) values (u, p_to, p_give, p_take) returning id into tid;
  return tid;
end $$;
revoke all on function public.offer_trade(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.offer_trade(uuid, jsonb, jsonb) to authenticated;

-- Angebot annehmen, gibt den Status zurück. Fehler: login, trade, state, account, limit, qty.
-- Abgelaufen: Status 'expired' wird zurückgegeben (kein Fehler, sonst ginge das Freigeben beim Rollback verloren).
create or replace function public.accept_trade(p_id uuid, p_req uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); t public.trades; e record; inv public.inventory;
begin
  if u is null then raise exception 'login'; end if;
  select * into t from public.trades x where x.id = p_id for update;
  if not found or t.to_user <> u then raise exception 'trade'; end if;
  if t.status = 'done' and p_req is not null and t.request_id = p_req then return 'done'; end if;
  if t.status <> 'open' then raise exception 'state'; end if;
  if t.expires_at <= now() then
    perform public.trade_release(t);
    update public.trades set status = 'expired' where id = t.id;
    return 'expired';
  end if;
  if p_req is not null and exists (select 1 from public.trades x where x.request_id = p_req) then raise exception 'state'; end if;
  if not (public.trade_ok(t.from_user) and public.trade_ok(t.to_user)) then raise exception 'account'; end if;
  if exists (select 1 from unnest(array[t.from_user, t.to_user]) w
             where (select count(*) from public.trades x where x.status = 'done' and x.done_at > now() - interval '1 day' and w in (x.from_user, x.to_user)) >= 20) then
    raise exception 'limit';
  end if;
  -- fehlende Zeilen (qty 0) anlegen, dann alle betroffenen Zeilen beider Seiten in fester Reihenfolge sperren
  insert into public.inventory (user_id, card_id, qty)
    select w, c, 0 from unnest(array[t.from_user, t.to_user]) w,
      (select x ->> 'card' from jsonb_array_elements(t.give || t.take) x) c(c) order by 1, 2
    on conflict do nothing;
  perform 1 from public.inventory v
    where v.user_id in (t.from_user, t.to_user) and v.card_id in (select x ->> 'card' from jsonb_array_elements(t.give || t.take) x)
    order by v.user_id, v.card_id for update;
  for e in select x ->> 'card' as card, (x ->> 'qty')::int as n from jsonb_array_elements(t.give) x loop
    select * into inv from public.inventory v where v.user_id = t.from_user and v.card_id = e.card;
    if inv.locked < e.n or inv.qty < e.n then raise exception 'qty'; end if;
  end loop;
  for e in select x ->> 'card' as card, (x ->> 'qty')::int as n from jsonb_array_elements(t.take) x loop
    select * into inv from public.inventory v where v.user_id = t.to_user and v.card_id = e.card;
    if inv.qty - inv.locked < e.n then raise exception 'qty'; end if;
  end loop;
  for e in select x ->> 'card' as card, (x ->> 'qty')::int as n from jsonb_array_elements(t.give) x loop
    update public.inventory v set qty = v.qty - e.n, locked = v.locked - e.n where v.user_id = t.from_user and v.card_id = e.card;
    update public.inventory v set qty = v.qty + e.n where v.user_id = t.to_user and v.card_id = e.card;
  end loop;
  for e in select x ->> 'card' as card, (x ->> 'qty')::int as n from jsonb_array_elements(t.take) x loop
    update public.inventory v set qty = v.qty - e.n where v.user_id = t.to_user and v.card_id = e.card;
    update public.inventory v set qty = v.qty + e.n where v.user_id = t.from_user and v.card_id = e.card;
  end loop;
  update public.trades set status = 'done', request_id = p_req, done_at = now() where id = t.id;
  return 'done';
end $$;
revoke all on function public.accept_trade(uuid, uuid) from public, anon, authenticated;
grant execute on function public.accept_trade(uuid, uuid) to authenticated;

-- Ablehnen (Empfänger). Fehler: login, trade, state
create or replace function public.decline_trade(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); t public.trades;
begin
  if u is null then raise exception 'login'; end if;
  select * into t from public.trades x where x.id = p_id for update;
  if not found or t.to_user <> u then raise exception 'trade'; end if;
  if t.status <> 'open' then raise exception 'state'; end if;
  perform public.trade_release(t);
  update public.trades set status = 'declined' where id = t.id;
end $$;
revoke all on function public.decline_trade(uuid) from public, anon, authenticated;
grant execute on function public.decline_trade(uuid) to authenticated;

-- Zurückziehen (Anbieter). Fehler: login, trade, state
create or replace function public.cancel_trade(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); t public.trades;
begin
  if u is null then raise exception 'login'; end if;
  select * into t from public.trades x where x.id = p_id for update;
  if not found or t.from_user <> u then raise exception 'trade'; end if;
  if t.status <> 'open' then raise exception 'state'; end if;
  perform public.trade_release(t);
  update public.trades set status = 'cancelled' where id = t.id;
end $$;
revoke all on function public.cancel_trade(uuid) from public, anon, authenticated;
grant execute on function public.cancel_trade(uuid) to authenticated;

-- Meine Handel der letzten 14 Tage; offene, abgelaufene zeigen schon 'expired'
create or replace function public.my_trades()
returns table (id uuid, dir text, other uuid, other_name text, other_code text, give jsonb, take jsonb, status text, created_at timestamptz, expires_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  return query
    select t.id, case when t.from_user = u then 'out' else 'in' end, p.id, p.name, p.friend_code, t.give, t.take,
      case when t.status = 'open' and t.expires_at <= now() then 'expired' else t.status end, t.created_at, t.expires_at
    from public.trades t
    join public.profiles p on p.id = case when t.from_user = u then t.to_user else t.from_user end
    where u in (t.from_user, t.to_user) and t.created_at > now() - interval '14 days'
    order by t.created_at desc, t.id;
end $$;
revoke all on function public.my_trades() from public, anon, authenticated;
grant execute on function public.my_trades() to authenticated;

-- Album eines Freundes (free = nicht reserviert). Fehler: login, friend
create or replace function public.friend_album(p_friend uuid) returns table (card_id text, qty int, free int)
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  if p_friend is null or not exists (select 1 from public.friends f where f.accepted and ((f.from_id = u and f.to_id = p_friend) or (f.from_id = p_friend and f.to_id = u))) then
    raise exception 'friend';
  end if;
  return query select v.card_id, v.qty, v.qty - v.locked from public.inventory v where v.user_id = p_friend and v.qty > 0 order by v.card_id;
end $$;
revoke all on function public.friend_album(uuid) from public, anon, authenticated;
grant execute on function public.friend_album(uuid) to authenticated;

-- Kann ich tauschen? reason: guest, young (ready_at = ab wann), banned
create or replace function public.trade_status() returns table (ok boolean, reason text, ready_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); p public.profiles;
begin
  if u is null then raise exception 'login'; end if;
  select * into p from public.profiles x where x.id = u;
  if not found or p.guest then return query select false, 'guest', null::timestamptz;
  elsif p.banned then return query select false, 'banned', null::timestamptz;
  elsif p.created_at > now() - interval '7 days' then return query select false, 'young', p.created_at + interval '7 days';
  else return query select true, null::text, null::timestamptz; end if;
end $$;
revoke all on function public.trade_status() from public, anon, authenticated;
grant execute on function public.trade_status() to authenticated;

-- Abgelaufene offene Handel schliessen und freigeben (pg_cron). Gesperrte Handel überspringen, damit nichts verklemmt.
create or replace function public.expire_trades() returns int
language plpgsql security definer set search_path = '' as $$
declare t public.trades; n int := 0;
begin
  for t in select * from public.trades x where x.status = 'open' and x.expires_at <= now() order by x.id for update skip locked loop
    perform public.trade_release(t);
    update public.trades set status = 'expired' where id = t.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.expire_trades() from public, anon, authenticated;

do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('betly-expire-trades', '*/15 * * * *', 'select public.expire_trades()');
exception when others then
  raise notice 'pg_cron nicht verfügbar, expire_trades von Hand oder anders planen: %', sqlerrm;
end $$;
