-- Betly: Schwarzmarkt, Glücksgriff, Tagesaufgaben, Tauschmarken (v3.5.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Tag = Zürcher Kalendertag. Schreiben nur über die Funktionen unten. Zufall: card_rnd() aus 009 (Glücksgriff), Schwarzmarkt deterministisch aus dem Tag.
-- Sperrreihenfolge: Geldbörse, dann dust (nach user_id), dann Inventar (nach card_id). Handel zuerst; offer_trade sperrt dust vor dem Profil.

-- ================= Vorräte =================
alter table public.dust add column if not exists energy smallint not null default 1;
alter table public.dust add column if not exists tokens smallint not null default 1;
alter table public.dust add column if not exists refill_day date;
alter table public.dust drop constraint if exists dust_supplies_check;
alter table public.dust add constraint dust_supplies_check check (energy between 0 and 3 and tokens between 0 and 3);
grant select (energy, tokens, refill_day) on public.dust to authenticated;

-- Ledger kennt jetzt 'market'
alter table public.ledger drop constraint if exists ledger_reason_check;
alter table public.ledger add constraint ledger_reason_check
  check (reason in ('start', 'import', 'bonus', 'stake', 'payout', 'lotto', 'pack', 'market'));

-- ================= Tabellen =================
create table if not exists public.quest_claims (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  quest text not null,
  primary key (user_id, day, quest)
);
alter table public.quest_claims enable row level security;
revoke all on public.quest_claims from anon, authenticated;
grant select on public.quest_claims to authenticated;
drop policy if exists quest_claims_own on public.quest_claims;
create policy quest_claims_own on public.quest_claims for select to authenticated using (user_id = auth.uid());

-- cards: das Angebot (5 Karten); res: Ergebnis des Griffs, damit eine Wiederholung dasselbe zurückgibt
create table if not exists public.lucky_picks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  cards text[] not null check (cardinality(cards) = 5),
  picked text,
  request_id uuid unique,
  res jsonb,
  created_at timestamptz not null default now(),
  picked_at timestamptz
);
create unique index if not exists lucky_one_open on public.lucky_picks (user_id) where picked is null;
alter table public.lucky_picks enable row level security;
revoke all on public.lucky_picks from anon, authenticated;
grant select (id, user_id, cards, picked, created_at, picked_at) on public.lucky_picks to authenticated;
drop policy if exists lucky_picks_own on public.lucky_picks;
create policy lucky_picks_own on public.lucky_picks for select to authenticated using (user_id = auth.uid());

create table if not exists public.market_prices (
  rarity smallint primary key check (rarity between 2 and 4),
  credits int not null check (credits > 0),
  dust int not null check (dust > 0)
);
alter table public.market_prices enable row level security;
revoke all on public.market_prices from anon, authenticated;
grant select on public.market_prices to anon, authenticated;
drop policy if exists market_prices_read on public.market_prices;
create policy market_prices_read on public.market_prices for select to anon, authenticated using (true);
-- do nothing: angepasste Preise bleiben beim erneuten Einspielen
insert into public.market_prices (rarity, credits, dust) values (2, 15000, 560), (3, 60000, 2800), (4, 250000, 14000)
on conflict (rarity) do nothing;

create table if not exists public.market_buys (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  slot smallint not null,
  primary key (user_id, day, slot)
);
alter table public.market_buys enable row level security;
revoke all on public.market_buys from anon, authenticated;
grant select on public.market_buys to authenticated;
drop policy if exists market_buys_own on public.market_buys;
create policy market_buys_own on public.market_buys for select to authenticated using (user_id = auth.uid());

-- ================= Hilfsfunktionen (nicht für Clients) =================
create or replace function public.card_day() returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone 'Europe/Zurich')::date
$$;
revoke all on function public.card_day() from public, anon, authenticated;

-- Vorräte auffüllen (+1 pro verpasstem Tag, höchstens 3), sperrt die dust-Zeile
create or replace function public.card_refill(u uuid) returns public.dust
language plpgsql security definer set search_path = '' as $$
declare d public.dust; today date := public.card_day(); n int;
begin
  insert into public.dust (user_id) values (u) on conflict do nothing;
  select * into d from public.dust x where x.user_id = u for update;
  if d.refill_day is null or d.refill_day < today then
    -- ponytail: erster Aufruf startet mit den Startwerten (1), ohne Auffüllen
    n := case when d.refill_day is null then 0 else today - d.refill_day end;
    update public.dust set energy = least(3, d.energy + n), tokens = least(3, d.tokens + n), refill_day = today
      where user_id = u returning * into d;
  end if;
  return d;
end $$;
revoke all on function public.card_refill(uuid) from public, anon, authenticated;

-- Zufallsstufe aus den Hit-Raten des letzten Platzes im Basis-Pack, dann Karte gleichverteilt
create or replace function public.lucky_make(u uuid) returns public.lucky_picks
language plpgsql security definer set search_path = '' as $$
declare cs text[] := '{}'; i int; t int; x float8; acc float8; k record; odds jsonb; pick text; row public.lucky_picks;
begin
  select p.odds -> (jsonb_array_length(p.odds) - 1) into odds from public.packs p where p.id = 'basis';
  for i in 1 .. 5 loop
    if i <= 2 then t := 0; elsif i = 3 then t := 1; elsif i = 4 then t := 2;
    else
      x := public.card_rnd(); acc := 0; t := null;
      for k in select e.key, e.value::float8 as share from jsonb_each_text(odds) e order by e.key loop
        acc := acc + k.share; t := k.key::int;
        exit when x < acc;
      end loop;
    end if;
    select c.id into pick from public.cards c where c.series = 1 and c.rarity = t
      order by c.id offset floor(public.card_rnd() * (select count(*) from public.cards z where z.series = 1 and z.rarity = t))::int limit 1;
    cs := cs || pick;
  end loop;
  insert into public.lucky_picks (user_id, cards) values (u, cs) returning * into row;
  return row;
end $$;
revoke all on function public.lucky_make(uuid) from public, anon, authenticated;

-- Pool der Tagesaufgaben; Ziel einer Aufgabe
create or replace function public.quest_goal(q text) returns int
language sql immutable security definer set search_path = '' as $$
  select case q when 'pack' then 1 when 'games3' then 3 when 'stake5k' then 5000 when 'win2k' then 2000
    when 'bonus3' then 3 when 'run' then 1 when 'pick' then 1 end
$$;
revoke all on function public.quest_goal(text) from public, anon, authenticated;

-- Die 3 Aufgaben eines Tages (für alle gleich), ord 1-3
create or replace function public.quests_for(p_day date) returns table (ord int, quest text)
language plpgsql stable security definer set search_path = '' as $$
declare pool text[] := array['pack', 'games3', 'stake5k', 'win2k', 'bonus3', 'run', 'pick']; h bigint := abs(hashtext(p_day::text)::bigint); i int; j int;
begin
  for i in 1 .. 3 loop
    j := (h % cardinality(pool))::int + 1;
    h := h / cardinality(pool);
    ord := i; quest := pool[j]; return next;
    pool := array_remove(pool, pool[j]);
  end loop;
end $$;
revoke all on function public.quests_for(date) from public, anon, authenticated;

-- Fortschritt einer Aufgabe an einem Zürcher Tag
create or replace function public.quest_progress(u uuid, p_day date, q text) returns int
language plpgsql stable security definer set search_path = '' as $$
declare lo timestamptz := p_day::timestamp at time zone 'Europe/Zurich'; hi timestamptz := (p_day + 1)::timestamp at time zone 'Europe/Zurich'; n numeric;
begin
  if q = 'pack' then select count(*) into n from public.pack_opens o where o.user_id = u and o.created_at >= lo and o.created_at < hi;
  elsif q = 'games3' then select count(distinct l.game) into n from public.ledger l where l.user_id = u and l.reason = 'stake' and l.created_at >= lo and l.created_at < hi;
  elsif q = 'stake5k' then select coalesce(-sum(l.delta), 0) into n from public.ledger l where l.user_id = u and l.reason = 'stake' and l.created_at >= lo and l.created_at < hi;
  elsif q = 'win2k' then select coalesce(sum(l.delta), 0) into n from public.ledger l where l.user_id = u and l.reason = 'payout' and l.created_at >= lo and l.created_at < hi;
  elsif q = 'bonus3' then select count(*) into n from public.ledger l where l.user_id = u and l.reason = 'bonus' and l.created_at >= lo and l.created_at < hi;
  elsif q = 'run' then select count(*) into n from public.runs r where r.user_id = u and r.finished_at >= lo and r.finished_at < hi;
  elsif q = 'pick' then select count(*) into n from public.lucky_picks p where p.user_id = u and p.picked_at >= lo and p.picked_at < hi;
  else n := 0; end if;
  return floor(n)::int;
end $$;
revoke all on function public.quest_progress(uuid, date, text) from public, anon, authenticated;

-- Schwarzmarkt eines Tages: 4 Waren und der Tauschhandel (Slot 5), deterministisch aus dem Tag.
-- Slot 1-2 Holo (verschieden), 3 Full-Art, 4 an jedem 3. Tag (Tage seit 2026-01-01) Gold/Secret sonst eine andere Full-Art.
create or replace function public.market_card(r int, i int) returns text
language sql stable security definer set search_path = '' as $$
  select c.id from public.cards c where c.series = 1 and c.rarity = r order by c.id offset i limit 1
$$;
revoke all on function public.market_card(int, int) from public, anon, authenticated;

create or replace function public.market_for(p_day date)
returns table (slot smallint, kind text, card_id text, rarity smallint, credits int, dust int, swap_rarity smallint, swap_n smallint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  h bigint[] := array(select abs(hashtext(p_day::text || ':' || s)::bigint) from generate_series(1, 5) s order by s);
  n2 int := (select count(*) from public.cards c where c.series = 1 and c.rarity = 2);
  n3 int := (select count(*) from public.cards c where c.series = 1 and c.rarity = 3);
  n4 int := (select count(*) from public.cards c where c.series = 1 and c.rarity = 4);
  i1 int; i2 int; i3 int; r4 int; i4 int; pr public.market_prices;
begin
  i1 := (h[1] % n2)::int;
  i2 := ((i1 + 1 + h[2] % (n2 - 1)) % n2)::int;
  i3 := (h[3] % n3)::int;
  if (p_day - date '2026-01-01') % 3 = 0 then r4 := 4; i4 := (h[4] % n4)::int;
  else r4 := 3; i4 := ((i3 + 1 + h[4] % (n3 - 1)) % n3)::int; end if;
  select * into pr from public.market_prices m where m.rarity = 2;
  slot := 1; kind := 'buy'; card_id := public.market_card(2, i1); rarity := 2; credits := pr.credits; dust := pr.dust; swap_rarity := null; swap_n := null; return next;
  slot := 2; card_id := public.market_card(2, i2); return next;
  select * into pr from public.market_prices m where m.rarity = 3;
  slot := 3; card_id := public.market_card(3, i3); rarity := 3; credits := pr.credits; dust := pr.dust; return next;
  select * into pr from public.market_prices m where m.rarity = r4;
  slot := 4; card_id := public.market_card(r4, i4); rarity := r4; credits := pr.credits; dust := pr.dust; return next;
  slot := 5; kind := 'swap'; card_id := public.market_card(3, (h[5] % n3)::int); rarity := 3; credits := null; dust := null; swap_rarity := 2; swap_n := 3; return next;
end $$;
revoke all on function public.market_for(date) from public, anon, authenticated;

-- trade_items wie 010, dazu: Summe aller qty einer Liste höchstens 10 (gegen Schieben über Zweitkonten)
create or replace function public.trade_items(j jsonb) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare e jsonb; tot int := 0;
begin
  if j is null or jsonb_typeof(j) <> 'array' or jsonb_array_length(j) > 5 then return false; end if;
  for e in select x from jsonb_array_elements(j) x loop
    if jsonb_typeof(e) is distinct from 'object' or jsonb_typeof(e -> 'card') is distinct from 'string' or jsonb_typeof(e -> 'qty') is distinct from 'number'
       or (e ->> 'qty') !~ '^[0-9]{1,2}$' or (e ->> 'qty')::int not between 1 and 10
       or not exists (select 1 from public.cards c where c.id = e ->> 'card') then return false; end if;
    tot := tot + (e ->> 'qty')::int;
  end loop;
  return tot <= 10 and (select count(distinct x ->> 'card') from jsonb_array_elements(j) x) = jsonb_array_length(j);
end $$;
revoke all on function public.trade_items(jsonb) from public, anon, authenticated;

-- ================= Tauschen nur mit Tauschmarke (ersetzt 010) =================
-- Angebot machen. Fehler: login, self, friend, account, items, tokens, limit, qty
create or replace function public.offer_trade(p_to uuid, p_give jsonb, p_take jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); e record; inv public.inventory; tid uuid; d public.dust;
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
  d := public.card_refill(u);
  if d.tokens < 1 then raise exception 'tokens'; end if;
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

-- Angebot annehmen, gibt den Status zurück. Fehler: login, trade, state, account, tokens, qty.
-- Abgelaufen: Status 'expired' wird zurückgegeben (kein Fehler, sonst ginge das Freigeben beim Rollback verloren).
create or replace function public.accept_trade(p_id uuid, p_req uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); t public.trades; e record; inv public.inventory; wu uuid; d public.dust;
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
  -- beide brauchen eine Tauschmarke; dust beider Personen nach user_id sperren
  for wu in select z from unnest(array[t.from_user, t.to_user]) z order by z loop
    d := public.card_refill(wu);
    if d.tokens < 1 then raise exception 'tokens'; end if;
  end loop;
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
  update public.dust set tokens = tokens - 1 where user_id in (t.from_user, t.to_user);
  update public.trades set status = 'done', request_id = p_req, done_at = now() where id = t.id;
  return 'done';
end $$;
revoke all on function public.accept_trade(uuid, uuid) from public, anon, authenticated;
grant execute on function public.accept_trade(uuid, uuid) to authenticated;

-- ================= Funktionen =================
-- Meine Vorräte. next_refill = nächster Zürcher Mitternacht
create or replace function public.my_supplies() returns table (energy int, tokens int, dust int, pity int, next_refill timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid(); d public.dust;
begin
  if u is null then raise exception 'login'; end if;
  d := public.card_refill(u);
  return query select d.energy::int, d.tokens::int, d.amount, d.pity::int, ((public.card_day() + 1)::timestamp at time zone 'Europe/Zurich');
end $$;
revoke all on function public.my_supplies() from public, anon, authenticated;
grant execute on function public.my_supplies() to authenticated;

-- Die 3 Aufgaben von heute. reward: energy (Aufgabe 1, 2) oder token (Aufgabe 3)
create or replace function public.my_quests() returns table (quest text, goal int, progress int, reward text, claimed boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid(); today date := public.card_day();
begin
  if u is null then raise exception 'login'; end if;
  return query select f.quest, public.quest_goal(f.quest), public.quest_progress(u, today, f.quest),
      case when f.ord = 3 then 'token' else 'energy' end,
      exists (select 1 from public.quest_claims c where c.user_id = u and c.day = today and c.quest = f.quest)
    from public.quests_for(today) f order by f.ord;
end $$;
revoke all on function public.my_quests() from public, anon, authenticated;
grant execute on function public.my_quests() to authenticated;

-- Belohnung abholen, gibt die Vorräte zurück. Fehler: login, quest, claimed, progress
create or replace function public.claim_quest(p_quest text) returns table (energy int, tokens int, dust int, pity int, next_refill timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid(); today date := public.card_day(); o int; d public.dust;
begin
  if u is null then raise exception 'login'; end if;
  d := public.card_refill(u);
  select f.ord into o from public.quests_for(today) f where f.quest = p_quest;
  if not found then raise exception 'quest'; end if;
  if exists (select 1 from public.quest_claims c where c.user_id = u and c.day = today and c.quest = p_quest) then raise exception 'claimed'; end if;
  if public.quest_progress(u, today, p_quest) < public.quest_goal(p_quest) then raise exception 'progress'; end if;
  insert into public.quest_claims (user_id, day, quest) values (u, today, p_quest);
  if o = 3 then update public.dust set tokens = least(3, tokens + 1) where user_id = u;
  else update public.dust set energy = least(3, energy + 1) where user_id = u; end if;
  return query select * from public.my_supplies();
end $$;
revoke all on function public.claim_quest(text) from public, anon, authenticated;
grant execute on function public.claim_quest(text) to authenticated;

-- Mein offenes Angebot (wird angelegt, falls keins offen)
create or replace function public.my_lucky() returns table (id uuid, cards text[])
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid(); l public.lucky_picks; d public.dust;
begin
  if u is null then raise exception 'login'; end if;
  d := public.card_refill(u);
  select * into l from public.lucky_picks x where x.user_id = u and x.picked is null;
  if not found then l := public.lucky_make(u); end if;
  return query select l.id, l.cards;
end $$;
revoke all on function public.my_lucky() from public, anon, authenticated;
grant execute on function public.my_lucky() to authenticated;

-- Griff: kostet 1 Energie, der Server zieht eine der 5 Karten. Fehler: login, energy, offer.
-- Gleiche p_req nochmal: dasselbe Ergebnis, nichts gebucht. slot ist 1-5.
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
  select * into l from public.lucky_picks x where x.id = p_id and x.user_id = u and x.picked is null for update;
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
  perform public.lucky_make(u);
  return out;
end $$;
revoke all on function public.lucky_pick(uuid, uuid) from public, anon, authenticated;
grant execute on function public.lucky_pick(uuid, uuid) to authenticated;

-- Tagesangebot des Schwarzmarkts
create or replace function public.market_today()
returns table (slot smallint, kind text, card_id text, rarity smallint, credits int, dust int, swap_rarity smallint, swap_n smallint, bought boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid(); today date := public.card_day();
begin
  if u is null then raise exception 'login'; end if;
  return query select f.slot, f.kind, f.card_id, f.rarity, f.credits, f.dust, f.swap_rarity, f.swap_n,
      exists (select 1 from public.market_buys b where b.user_id = u and b.day = today and b.slot = f.slot)
    from public.market_for(today) f order by f.slot;
end $$;
revoke all on function public.market_today() from public, anon, authenticated;
grant execute on function public.market_today() to authenticated;

-- Kaufen (Slot 1-4) mit Credits oder Splittern. Fehler: login, slot, bought, funds, dust
create or replace function public.market_buy(p_slot int, p_pay text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); today date := public.card_day(); m record; bal numeric; d public.dust;
begin
  if u is null then raise exception 'login'; end if;
  if p_slot is null or p_slot not between 1 and 4 or p_pay is null or p_pay not in ('credits', 'dust') then raise exception 'slot'; end if;
  if p_pay = 'credits' then
    select w.balance into bal from public.wallets w where w.user_id = u for update; -- Geldbörse vor dust, wie open_pack
    if not found then raise exception 'login'; end if;
  end if;
  d := public.card_refill(u);
  select f.card_id, f.credits as price_c, f.dust as price_d into m from public.market_for(today) f where f.slot = p_slot;
  if exists (select 1 from public.market_buys b where b.user_id = u and b.day = today and b.slot = p_slot) then raise exception 'bought'; end if;
  if p_pay = 'credits' then
    if bal < m.price_c then raise exception 'funds'; end if;
    update public.wallets set balance = wallets.balance - m.price_c where user_id = u returning wallets.balance into bal;
    insert into public.ledger (user_id, delta, reason) values (u, -m.price_c, 'market');
  else
    if d.amount < m.price_d then raise exception 'dust'; end if;
    update public.dust set amount = amount - m.price_d where user_id = u returning * into d;
    select w.balance into bal from public.wallets w where w.user_id = u;
  end if;
  insert into public.inventory (user_id, card_id, qty) values (u, m.card_id, 1)
    on conflict (user_id, card_id) do update set qty = public.inventory.qty + 1;
  insert into public.market_buys (user_id, day, slot) values (u, today, p_slot);
  return jsonb_build_object('card', m.card_id, 'balance', bal, 'dust', d.amount);
end $$;
revoke all on function public.market_buy(int, text) from public, anon, authenticated;
grant execute on function public.market_buy(int, text) to authenticated;

-- Tauschhandel (Slot 5): swap_n Dubletten der Stufe swap_rarity gegen die Ware. Fehler: login, slot, bought, owned (Ware schon im Besitz), cards
create or replace function public.market_swap(p_slot int, p_cards text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); today date := public.card_day(); m record; d public.dust; e record; inv public.inventory;
begin
  if u is null then raise exception 'login'; end if;
  if p_slot is distinct from 5 then raise exception 'slot'; end if;
  d := public.card_refill(u);
  select f.card_id, f.swap_rarity as sr, f.swap_n as sn into m from public.market_for(today) f where f.slot = 5;
  if exists (select 1 from public.market_buys b where b.user_id = u and b.day = today and b.slot = 5) then raise exception 'bought'; end if;
  if exists (select 1 from public.inventory v where v.user_id = u and v.card_id = m.card_id and v.qty > 0) then raise exception 'owned'; end if;
  if p_cards is null or cardinality(p_cards) is distinct from m.sn
     or exists (select 1 from unnest(p_cards) k where k is null or not exists (select 1 from public.cards c where c.id = k and c.rarity = m.sr)) then
    raise exception 'cards';
  end if;
  for e in select k as card, count(*)::int as n from unnest(p_cards) k group by k order by k loop
    select * into inv from public.inventory v where v.user_id = u and v.card_id = e.card for update;
    if not found or inv.qty - inv.locked - e.n < 1 then raise exception 'cards'; end if;
    update public.inventory v set qty = v.qty - e.n where v.user_id = u and v.card_id = e.card;
  end loop;
  insert into public.inventory (user_id, card_id, qty) values (u, m.card_id, 1)
    on conflict (user_id, card_id) do update set qty = public.inventory.qty + 1;
  insert into public.market_buys (user_id, day, slot) values (u, today, 5);
  return jsonb_build_object('card', m.card_id);
end $$;
revoke all on function public.market_swap(int, text[]) from public, anon, authenticated;
grant execute on function public.market_swap(int, text[]) to authenticated;
