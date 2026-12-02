-- Betly: Sammelkarten (v3.3.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Packs kosten Credits aus dem Server-Guthaben (007). Gewürfelt wird nur hier im Server. Schreiben nur über die Funktionen unten.
-- rarity: 0 common, 1 uncommon, 2 holo, 3 ultra (Full-Art), 4 gold (Secret 081-086).

-- ================= Tabellen =================
create table if not exists public.cards (
  id text primary key,
  series smallint not null,
  number smallint not null,
  rarity smallint not null check (rarity between 0 and 4),
  grp text not null,
  unique (series, number),
  check ((number > 80) = (rarity = 4))
);
alter table public.cards enable row level security;
revoke all on public.cards from anon, authenticated;
grant select on public.cards to anon, authenticated;
drop policy if exists cards_read on public.cards;
create policy cards_read on public.cards for select to anon, authenticated using (true);

-- Serie 1 «Eröffnung», gleich wie src/lib/cardSet1.ts (id, no, rarity, group); ein Test vergleicht beides.
insert into public.cards (id, series, number, rarity, grp) values
  ('tank-hunter', 1, 1, 0, 'tank'), ('tank-dash', 1, 2, 0, 'tank'), ('tank-shadow', 1, 3, 0, 'tank'), ('tank-arrow', 1, 4, 0, 'tank'),
  ('tank-plow', 1, 5, 0, 'tank'), ('tank-engineer', 1, 6, 0, 'tank'), ('tank-sniper', 1, 7, 1, 'tank'), ('tank-commander', 1, 8, 1, 'tank'),
  ('tank-stack', 1, 9, 1, 'tank'), ('tank-column', 1, 10, 1, 'tank'), ('tank-phantom', 1, 11, 2, 'tank'), ('tank-boss', 1, 12, 2, 'tank'),
  ('tank-battle', 1, 13, 3, 'tank'), ('tank-fog', 1, 14, 3, 'tank'), ('arc-chicken', 1, 15, 0, 'arcade'), ('arc-car', 1, 16, 0, 'arcade'),
  ('arc-tree', 1, 17, 0, 'arcade'), ('arc-snake', 1, 18, 0, 'arcade'), ('arc-apple', 1, 19, 0, 'arcade'), ('arc-balloon', 1, 20, 0, 'arcade'),
  ('arc-rocket', 1, 21, 1, 'arcade'), ('arc-tower', 1, 22, 1, 'arcade'), ('arc-gem', 1, 23, 1, 'arcade'), ('arc-train', 1, 24, 2, 'arcade'),
  ('arc-gold-apple', 1, 25, 2, 'arcade'), ('arc-liftoff', 1, 26, 3, 'arcade'), ('slot-cherry', 1, 27, 0, 'slot'), ('slot-lemon', 1, 28, 0, 'slot'),
  ('slot-bell', 1, 29, 0, 'slot'), ('slot-amethyst', 1, 30, 0, 'slot'), ('slot-clover', 1, 31, 0, 'slot'), ('slot-arsenal', 1, 32, 0, 'slot'),
  ('slot-bar', 1, 33, 1, 'slot'), ('slot-ruby', 1, 34, 1, 'slot'), ('slot-comet', 1, 35, 1, 'slot'), ('slot-seven', 1, 36, 2, 'slot'),
  ('slot-crown', 1, 37, 2, 'slot'), ('slot-swirl', 1, 38, 3, 'slot'), ('horse-foehnsturm', 1, 39, 0, 'derby'), ('horse-alpengluehen', 1, 40, 0, 'derby'),
  ('horse-rotkaeppli', 1, 41, 0, 'derby'), ('horse-morgenrot', 1, 42, 0, 'derby'), ('horse-silberpfeil', 1, 43, 1, 'derby'), ('horse-donnerhuf', 1, 44, 1, 'derby'),
  ('horse-edelweiss', 1, 45, 2, 'derby'), ('horse-nebelgeist', 1, 46, 3, 'derby'), ('card-jass-jack', 1, 47, 0, 'cards'), ('card-durak-trump', 1, 48, 0, 'cards'),
  ('card-chip', 1, 49, 0, 'cards'), ('card-chip-stack', 1, 50, 0, 'cards'), ('card-dice', 1, 51, 0, 'cards'), ('card-felt', 1, 52, 0, 'cards'),
  ('card-dice-pair', 1, 53, 1, 'cards'), ('card-royal-row', 1, 54, 1, 'cards'), ('card-chip-tower', 1, 55, 2, 'cards'), ('card-dealer-hand', 1, 56, 3, 'cards'),
  ('doodle-blob', 1, 57, 0, 'doodle'), ('doodle-legs', 1, 58, 0, 'doodle'), ('doodle-belly', 1, 59, 0, 'doodle'), ('doodle-pencil', 1, 60, 0, 'doodle'),
  ('doodle-moon', 1, 61, 0, 'doodle'), ('doodle-star', 1, 62, 0, 'doodle'), ('doodle-cyclops', 1, 63, 1, 'doodle'), ('doodle-pair', 1, 64, 1, 'doodle'),
  ('doodle-monster', 1, 65, 2, 'doodle'), ('doodle-chain', 1, 66, 3, 'doodle'), ('place-lobby', 1, 67, 0, 'place'), ('place-arena', 1, 68, 0, 'place'),
  ('place-lotto-drum', 1, 69, 0, 'place'), ('place-bonus', 1, 70, 1, 'place'), ('place-lotto-draw', 1, 71, 1, 'place'), ('place-vault', 1, 72, 2, 'place'),
  ('rank-cup-bronze', 1, 73, 0, 'rank'), ('rank-cup-silver', 1, 74, 0, 'rank'), ('rank-stamp', 1, 75, 0, 'rank'), ('rank-flag', 1, 76, 1, 'rank'),
  ('rank-stopwatch', 1, 77, 1, 'rank'), ('rank-cup-gold', 1, 78, 2, 'rank'), ('rank-medal', 1, 79, 2, 'rank'), ('rank-hall', 1, 80, 3, 'rank'),
  ('tank-boss-gold', 1, 81, 4, 'tank'), ('slot-seven-gold', 1, 82, 4, 'slot'), ('horse-goldregen', 1, 83, 4, 'derby'), ('card-dice-gold', 1, 84, 4, 'cards'),
  ('doodle-pencil-gold', 1, 85, 4, 'doodle'), ('place-jackpot', 1, 86, 4, 'place')
on conflict (id) do update set series = excluded.series, number = excluded.number, rarity = excluded.rarity, grp = excluded.grp;

-- odds: 5 Plätze, je {"<rarity>": Anteil}, Summe 1
create table if not exists public.packs (
  id text primary key,
  price integer not null check (price > 0),
  odds jsonb not null,
  sort smallint not null default 0
);
alter table public.packs enable row level security;
revoke all on public.packs from anon, authenticated;
grant select on public.packs to anon, authenticated;
drop policy if exists packs_read on public.packs;
create policy packs_read on public.packs for select to anon, authenticated using (true);

insert into public.packs (id, price, odds, sort) values
  ('basis', 2500, '[{"0":1},{"0":1},{"0":1},{"1":0.9,"2":0.1},{"1":0.45,"2":0.40,"3":0.12,"4":0.03}]', 1),
  ('sammler', 5500, '[{"0":1},{"0":1},{"0":1},{"2":1},{"2":0.60,"3":0.32,"4":0.08}]', 2)
on conflict (id) do update set price = excluded.price, odds = excluded.odds, sort = excluded.sort;

-- locked: für spätere Tausch-/Marktangebote reserviert, nicht zerlegbar
create table if not exists public.inventory (
  user_id uuid not null references auth.users on delete cascade,
  card_id text not null references public.cards,
  qty integer not null check (qty >= 0),
  locked integer not null default 0,
  primary key (user_id, card_id),
  check (locked >= 0 and locked <= qty)
);
alter table public.inventory enable row level security;
revoke all on public.inventory from anon, authenticated;
grant select on public.inventory to authenticated;
drop policy if exists inventory_own on public.inventory;
create policy inventory_own on public.inventory for select to authenticated using (user_id = auth.uid());

-- pity: Packs seit der letzten Full-Art oder besser
create table if not exists public.dust (
  user_id uuid primary key references auth.users on delete cascade,
  amount integer not null default 0 check (amount >= 0),
  pity smallint not null default 0
);
alter table public.dust enable row level security;
revoke all on public.dust from anon, authenticated;
grant select on public.dust to authenticated;
drop policy if exists dust_own on public.dust;
create policy dust_own on public.dust for select to authenticated using (user_id = auth.uid());

-- cards: das ganze Ergebnis ({cards, new, balance, pity, dust}), damit eine Wiederholung dasselbe zurückgibt
create table if not exists public.pack_opens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  pack text not null references public.packs,
  request_id uuid unique,
  cards jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists pack_opens_user_time on public.pack_opens (user_id, created_at);
alter table public.pack_opens enable row level security;
revoke all on public.pack_opens from anon, authenticated;
grant select on public.pack_opens to authenticated;
drop policy if exists pack_opens_own on public.pack_opens;
create policy pack_opens_own on public.pack_opens for select to authenticated using (user_id = auth.uid());

-- Ledger kennt jetzt 'pack'
alter table public.ledger drop constraint if exists ledger_reason_check;
alter table public.ledger add constraint ledger_reason_check
  check (reason in ('start', 'import', 'bonus', 'stake', 'payout', 'lotto', 'pack'));

-- ================= Hilfsfunktionen (nicht für Clients) =================
-- Zufallszahl 0 <= x < 1 aus den ersten 4 Bytes einer Zufalls-UUID
create or replace function public.card_rnd() returns float8
language sql volatile security definer set search_path = '' as $$
  select (get_byte(b, 0)::bigint * 16777216 + get_byte(b, 1) * 65536 + get_byte(b, 2) * 256 + get_byte(b, 3))::float8 / 4294967296.0
  from (select uuid_send(gen_random_uuid()) b) t
$$;
revoke all on function public.card_rnd() from public, anon, authenticated;

-- Splitter beim Zerlegen; Herstellen kostet das Achtfache
create or replace function public.card_value(r int) returns int
language sql immutable security definer set search_path = '' as $$
  select (array[5, 20, 80, 400, 2000])[r + 1]
$$;
revoke all on function public.card_value(int) from public, anon, authenticated;

-- ================= Funktionen =================
-- Pack öffnen. Fehler: login, pack, funds, rate. Gleiche p_req nochmal: dasselbe Ergebnis, nichts gebucht.
create or replace function public.open_pack(p_pack text, p_req uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid(); pk public.packs; bal numeric; d public.dust; prev jsonb; oid uuid := gen_random_uuid();
  slot jsonb; i int; x float8; acc float8; t int; k record; pick text; n int;
  got text[] := '{}'; fresh boolean[] := '{}'; tiers int[] := '{}'; isnew boolean; res jsonb;
begin
  if u is null then raise exception 'login'; end if;
  select * into pk from public.packs p where p.id = p_pack;
  if not found then raise exception 'pack'; end if;
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  if not found then raise exception 'login'; end if;
  if p_req is not null then
    select o.cards into prev from public.pack_opens o where o.request_id = p_req and o.user_id = u;
    if found then return prev; end if;
  end if;
  if bal < pk.price then raise exception 'funds'; end if;
  if (select count(*) from public.pack_opens o where o.user_id = u and o.created_at > now() - interval '1 minute') >= 20 then
    raise exception 'rate';
  end if;
  insert into public.dust (user_id) values (u) on conflict do nothing;
  select * into d from public.dust x where x.user_id = u for update;
  for i in 0 .. jsonb_array_length(pk.odds) - 1 loop
    slot := pk.odds -> i;
    x := public.card_rnd(); acc := 0; t := null;
    for k in select e.key, e.value::float8 as share from jsonb_each_text(slot) e order by e.key loop
      acc := acc + k.share; t := k.key::int;
      exit when x < acc;
    end loop;
    if i = jsonb_array_length(pk.odds) - 1 and d.pity >= 25 and t < 3 then t := 3; end if;
    select c.id into pick from public.cards c where c.series = 1 and c.rarity = t
      order by c.id offset floor(public.card_rnd() * (select count(*) from public.cards z where z.series = 1 and z.rarity = t))::int limit 1;
    isnew := not (pick = any (got)) and not exists (select 1 from public.inventory v where v.user_id = u and v.card_id = pick and v.qty > 0);
    got := got || pick; fresh := fresh || isnew; tiers := tiers || t;
  end loop;
  n := case when exists (select 1 from unnest(tiers) y where y >= 3) then 0 else d.pity + 1 end;
  update public.dust set pity = n where user_id = u returning * into d;
  insert into public.inventory (user_id, card_id, qty)
    select u, g, count(*) from unnest(got) g group by g order by g
    on conflict (user_id, card_id) do update set qty = public.inventory.qty + excluded.qty;
  update public.wallets set balance = wallets.balance - pk.price where user_id = u returning wallets.balance into bal;
  res := jsonb_build_object('cards', to_jsonb(got), 'new', to_jsonb(fresh), 'balance', bal, 'pity', d.pity, 'dust', d.amount);
  insert into public.pack_opens (id, user_id, pack, request_id, cards) values (oid, u, p_pack, p_req, res);
  insert into public.ledger (user_id, delta, reason, ref) values (u, -pk.price, 'pack', oid);
  return res;
end $$;
revoke all on function public.open_pack(text, uuid) from public, anon, authenticated;
grant execute on function public.open_pack(text, uuid) to authenticated;

-- Karten zerlegen. Fehler: login, amount, qty
create or replace function public.disenchant(p_card text, p_n int) returns int
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); inv public.inventory; r smallint; total int;
begin
  if u is null then raise exception 'login'; end if;
  if p_n is null or p_n < 1 then raise exception 'amount'; end if;
  insert into public.dust (user_id) values (u) on conflict do nothing;
  perform 1 from public.dust x where x.user_id = u for update;
  select * into inv from public.inventory v where v.user_id = u and v.card_id = p_card for update;
  if not found or inv.qty - inv.locked < p_n then raise exception 'qty'; end if;
  select c.rarity into r from public.cards c where c.id = p_card;
  update public.inventory set qty = qty - p_n where user_id = u and card_id = p_card;
  update public.dust set amount = amount + p_n * public.card_value(r) where user_id = u returning amount into total;
  return total;
end $$;
revoke all on function public.disenchant(text, int) from public, anon, authenticated;
grant execute on function public.disenchant(text, int) to authenticated;

-- Alle Dubletten zerlegen, p_keep (1 oder 2) Stück pro Karte bleiben. Fehler: login, keep
create or replace function public.disenchant_dupes(p_keep int) returns int
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); inv record; n int; add int := 0; total int;
begin
  if u is null then raise exception 'login'; end if;
  if p_keep is null or p_keep not in (1, 2) then raise exception 'keep'; end if;
  insert into public.dust (user_id) values (u) on conflict do nothing;
  perform 1 from public.dust x where x.user_id = u for update;
  for inv in select v.card_id, v.qty, v.locked, c.rarity from public.inventory v join public.cards c on c.id = v.card_id
             where v.user_id = u order by v.card_id for update of v loop
    n := greatest(0, inv.qty - inv.locked - p_keep);
    if n > 0 then
      update public.inventory set qty = qty - n where user_id = u and card_id = inv.card_id;
      add := add + n * public.card_value(inv.rarity);
    end if;
  end loop;
  update public.dust set amount = amount + add where user_id = u returning amount into total;
  return total;
end $$;
revoke all on function public.disenchant_dupes(int) from public, anon, authenticated;
grant execute on function public.disenchant_dupes(int) to authenticated;

-- Karte herstellen (Achtfaches vom Zerlege-Wert). Fehler: login, card, dust
create or replace function public.craft(p_card text) returns int
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); r smallint; cost int; d public.dust;
begin
  if u is null then raise exception 'login'; end if;
  select c.rarity into r from public.cards c where c.id = p_card;
  if not found then raise exception 'card'; end if;
  cost := public.card_value(r) * 8;
  insert into public.dust (user_id) values (u) on conflict do nothing;
  select * into d from public.dust x where x.user_id = u for update;
  if d.amount < cost then raise exception 'dust'; end if;
  update public.dust set amount = amount - cost where user_id = u returning * into d;
  insert into public.inventory (user_id, card_id, qty) values (u, p_card, 1)
    on conflict (user_id, card_id) do update set qty = public.inventory.qty + 1;
  return d.amount;
end $$;
revoke all on function public.craft(text) from public, anon, authenticated;
grant execute on function public.craft(text) to authenticated;

-- ================= import_wallet: Client-Wert zählt nicht mehr =================
-- Vorher konnte ein neues Konto import_wallet(1000000) aufrufen und bekam 1 Mio. Jetzt zählt nur ein alter Server-Spielstand.
create or replace function public.import_wallet(p_local numeric) returns numeric
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); w public.wallets; v numeric; s text;
begin
  if u is null then raise exception 'login'; end if;
  select * into w from public.wallets x where x.user_id = u for update;
  if not found then raise exception 'login'; end if;
  if w.imported then return w.balance; end if;
  if exists (select 1 from public.ledger l where l.user_id = u and l.reason in ('stake', 'payout')) then
    update public.wallets set imported = true where user_id = u;
    return w.balance;
  end if;
  select data into s from public.saves where user_id = u and key = 'betly:wallet';
  begin v := (s::jsonb->>'balance')::numeric; exception when others then v := null; end;
  v := least(1000000, greatest(0, round(coalesce(v, w.balance), 2)));
  update public.wallets set balance = v, imported = true where user_id = u;
  if v <> w.balance then insert into public.ledger (user_id, delta, reason) values (u, v - w.balance, 'import'); end if;
  return v;
end $$;
revoke all on function public.import_wallet(numeric) from public, anon, authenticated;
grant execute on function public.import_wallet(numeric) to authenticated;
