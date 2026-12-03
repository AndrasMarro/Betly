-- Betly: Wonder Pick und Tausch-Start (v3.11.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Wonder Pick: jeden Tag (Zürcher Datum, card_day) 4 Angebote zu je 5 Karten, 1-2 gute (Holo oder besser), der Rest Common/Uncommon.
-- Ein Griff kostet 1 Energie und zieht eine der 5 Karten. Gegriffene Angebote bleiben bis Tagesende sichtbar, es kommt kein neues nach.
-- Tausch: offen ab trade_start(). Konten von vor dem Start dürfen sofort, neuere Google-Konten nach 7 Tagen.

-- ================= Tausch-Start =================
create or replace function public.trade_start() returns timestamptz
language sql stable set search_path = '' as $$ select timestamptz '2026-12-03 16:00:00 Europe/Zurich' $$;
grant execute on function public.trade_start() to anon, authenticated;

create or replace function public.trade_ok(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select now() >= public.trade_start() and exists (select 1 from public.profiles p
    where p.id = p_uid and not p.guest and not p.banned
      and (p.created_at < public.trade_start() or p.created_at <= now() - interval '7 days'))
$$;
revoke all on function public.trade_ok(uuid) from public, anon, authenticated;

-- Gründe: guest, banned, soon (vor dem Start, ready_at = Start), young (neues Konto, ready_at = +7 Tage)
create or replace function public.trade_status() returns table (ok boolean, reason text, ready_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); p public.profiles;
begin
  if u is null then raise exception 'login'; end if;
  select * into p from public.profiles x where x.id = u;
  if not found or p.guest then return query select false, 'guest', null::timestamptz;
  elsif p.banned then return query select false, 'banned', null::timestamptz;
  elsif now() < public.trade_start() then return query select false, 'soon', public.trade_start();
  elsif p.created_at >= public.trade_start() and p.created_at > now() - interval '7 days' then return query select false, 'young', p.created_at + interval '7 days';
  else return query select true, null::text, null::timestamptz; end if;
end $$;
revoke all on function public.trade_status() from public, anon, authenticated;
grant execute on function public.trade_status() to authenticated;

-- ================= Wonder Pick =================
alter table public.lucky_picks add column if not exists day date;
alter table public.lucky_picks add column if not exists n smallint;
drop index if exists public.lucky_one_open;
create unique index if not exists lucky_day_n on public.lucky_picks (user_id, day, n);
-- alte offene Einzelangebote ohne Tag verfallen
delete from public.lucky_picks where picked is null and day is null;
grant select (id, user_id, cards, picked, created_at, picked_at, day, n) on public.lucky_picks to authenticated;

-- gute Karte: Holo 80 %, Full-Art 17 %, Gold 3 %; normale: Common 60 %, Uncommon 40 %
create or replace function public.wonder_card(good boolean) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare x float8 := public.card_rnd(); t int; pick text;
begin
  t := case when good then (case when x < 0.80 then 2 when x < 0.97 then 3 else 4 end) else (case when x < 0.6 then 0 else 1 end) end;
  select c.id into pick from public.cards c where c.series = 1 and c.rarity = t
    order by c.id offset floor(public.card_rnd() * (select count(*) from public.cards z where z.series = 1 and z.rarity = t))::int limit 1;
  return pick;
end $$;
revoke all on function public.wonder_card(boolean) from public, anon, authenticated;

drop function if exists public.lucky_make(uuid);
-- Angebot Nummer p_n für den Tag anlegen (falls noch nicht da): 1 gute Karte, mit 40 % eine zweite
create or replace function public.lucky_make(u uuid, p_day date, p_n int) returns void
language plpgsql security definer set search_path = '' as $$
declare g int := 1 + (case when public.card_rnd() < 0.4 then 1 else 0 end); cs text[] := '{}'; i int;
begin
  for i in 1 .. 5 loop cs := cs || public.wonder_card(i > 5 - g); end loop;
  insert into public.lucky_picks (user_id, cards, day, n) values (u, cs, p_day, p_n) on conflict (user_id, day, n) do nothing;
end $$;
revoke all on function public.lucky_make(uuid, date, int) from public, anon, authenticated;

-- Die heutigen 4 Angebote (werden beim ersten Aufruf des Tages angelegt)
drop function if exists public.my_lucky();
create or replace function public.my_lucky() returns table (id uuid, n smallint, cards text[], picked text, slot int, picked_at timestamptz, day date)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid(); d public.dust; today date := public.card_day(); i int;
begin
  if u is null then raise exception 'login'; end if;
  d := public.card_refill(u);
  for i in 1 .. 4 loop perform public.lucky_make(u, today, i); end loop;
  return query select x.id, x.n, x.cards, x.picked, (x.res ->> 'slot')::int, x.picked_at, x.day
    from public.lucky_picks x where x.user_id = u and x.day = today order by x.n;
end $$;
revoke all on function public.my_lucky() from public, anon, authenticated;
grant execute on function public.my_lucky() to authenticated;

-- Griff: kostet 1 Energie, der Server zieht eine der 5 Karten. Nur heutige, noch offene Angebote. Fehler: login, energy, offer.
create or replace function public.lucky_pick(p_id uuid, p_req uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); d public.dust; l public.lucky_picks; prev jsonb; s int; pick text; isnew boolean; out jsonb;
begin
  if u is null then raise exception 'login'; end if;
  d := public.card_refill(u);
  if p_req is not null then
    select x.res into prev from public.lucky_picks x where x.request_id = p_req and x.user_id = u;
    if found then return prev; end if;
  end if;
  select * into l from public.lucky_picks x where x.id = p_id and x.user_id = u and x.picked is null and x.day = public.card_day() for update;
  if not found then raise exception 'offer'; end if;
  if d.energy < 1 then raise exception 'energy'; end if;
  s := 1 + floor(public.card_rnd() * 5)::int;
  pick := l.cards[s];
  isnew := not exists (select 1 from public.inventory v where v.user_id = u and v.card_id = pick and v.qty > 0);
  insert into public.inventory (user_id, card_id, qty) values (u, pick, 1)
    on conflict (user_id, card_id) do update set qty = public.inventory.qty + 1;
  update public.dust set energy = energy - 1 where user_id = u returning * into d;
  out := jsonb_build_object('card', pick, 'slot', s, 'new', isnew, 'energy', d.energy);
  update public.lucky_picks set picked = pick, picked_at = now(), request_id = p_req, res = out where id = l.id;
  return out;
end $$;
revoke all on function public.lucky_pick(uuid, uuid) from public, anon, authenticated;
grant execute on function public.lucky_pick(uuid, uuid) to authenticated;
