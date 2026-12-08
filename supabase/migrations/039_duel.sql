-- Betly 039 (v3.37.0): Quartett-Duell mit eigenen Decks, Erschöpfung und Kampagne. Alles wird auf dem Server gespielt,
-- weil es Belohnungen gibt. Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Regeln: Deck aus 6 verschiedenen eigenen Karten (bis 5 Decks; Deck 0 = Leihdeck). 6 Runden, abwechselnd Angriff.
-- Wer angreift, wählt den Wert; beide spielen eine Karte, der höhere Wert gibt den Punkt. Boni: 3 Karten einer Gruppe +6,
-- Feld der Stufe +10, einmal pro Duell Trumpf +15, späte Gegner haben dazu einen Heimvorteil (edge). Wer eine Runde verliert, dessen Karte ist 30 Minuten erschöpft.
-- Werte und Kampagne sind aus src/lib/cardSet1.ts erzeugt (tests/sql.test.ts vergleicht).

alter table public.cards add column if not exists power smallint not null default 50;
alter table public.cards add column if not exists s1 smallint not null default 50;
alter table public.cards add column if not exists s2 smallint not null default 50;

create table if not exists public.duel_stages (
  n smallint primary key, name_de text not null, name_en text not null, field text, skill smallint not null, edge smallint not null default 0,
  bot text[] not null, credits int not null, shards int not null, pack text references public.packs
);
create table if not exists public.duel_decks (
  user_id uuid not null references auth.users on delete cascade, slot smallint not null check (slot between 1 and 5),
  name text not null check (char_length(name) between 1 and 20), cards text[] not null check (cardinality(cards) = 6),
  primary key (user_id, slot)
);
create table if not exists public.duel_tired (
  user_id uuid not null references auth.users on delete cascade, card_id text not null references public.cards,
  until timestamptz not null, primary key (user_id, card_id)
);
create table if not exists public.duel_clears (
  user_id uuid not null references auth.users on delete cascade, stage smallint not null references public.duel_stages,
  at timestamptz not null default now(), primary key (user_id, stage)
);
-- ein Duell pro Spieler; die Hand des Bots bleibt auf dem Server
create table if not exists public.duels (
  user_id uuid primary key references auth.users on delete cascade, stage smallint not null references public.duel_stages,
  loan boolean not null, deck text[] not null, hand text[] not null, bot_deck text[] not null, bot_hand text[] not null,
  round smallint not null default 1, mine smallint not null default 0, theirs smallint not null default 0,
  boost boolean not null default true, bot_card text, bot_value smallint,
  status text not null default 'open' check (status in ('open', 'won', 'lost')), last jsonb, reward jsonb
);
alter table public.duel_stages enable row level security;
alter table public.duel_decks enable row level security;
alter table public.duel_tired enable row level security;
alter table public.duel_clears enable row level security;
alter table public.duels enable row level security;
revoke all on public.duel_stages, public.duel_decks, public.duel_tired, public.duel_clears, public.duels from anon, authenticated;

update public.cards c set power = v.p, s1 = v.a, s2 = v.b from (values
  ('tank-hunter', 34, 40, 35), ('tank-dash', 31, 38, 25), ('tank-shadow', 36, 45, 30), ('tank-arrow', 33, 42, 28),
  ('tank-plow', 38, 28, 55), ('tank-engineer', 35, 35, 40), ('tank-sniper', 54, 78, 30), ('tank-commander', 58, 62, 55),
  ('tank-stack', 46, 30, 65), ('tank-column', 49, 15, 85), ('tank-phantom', 74, 82, 48), ('tank-boss', 78, 55, 80),
  ('tank-battle', 86, 78, 72), ('tank-fog', 88, 80, 62), ('arc-chicken', 28, 55, 30), ('arc-car', 32, 65, 30),
  ('arc-tree', 24, 10, 55), ('arc-snake', 35, 45, 50), ('arc-apple', 26, 20, 45), ('arc-balloon', 30, 45, 40),
  ('arc-rocket', 48, 80, 35), ('arc-tower', 51, 30, 70), ('arc-gem', 55, 45, 60), ('arc-train', 71, 85, 40),
  ('arc-gold-apple', 69, 50, 70), ('arc-liftoff', 85, 92, 58), ('slot-cherry', 27, 55, 15), ('slot-lemon', 29, 45, 20),
  ('slot-bell', 34, 62, 25), ('slot-amethyst', 36, 60, 30), ('slot-clover', 39, 75, 20), ('slot-arsenal', 40, 45, 50),
  ('slot-bar', 50, 65, 35), ('slot-ruby', 56, 72, 38), ('slot-comet', 59, 70, 45), ('slot-seven', 76, 85, 50),
  ('slot-crown', 68, 78, 45), ('slot-swirl', 89, 90, 60), ('horse-foehnsturm', 37, 60, 35), ('horse-alpengluehen', 35, 55, 40),
  ('horse-rotkaeppli', 33, 45, 45), ('horse-morgenrot', 34, 52, 40), ('horse-silberpfeil', 57, 85, 30), ('horse-donnerhuf', 55, 70, 45),
  ('horse-edelweiss', 73, 78, 52), ('horse-nebelgeist', 84, 88, 60), ('card-jass-jack', 41, 65, 25), ('card-durak-trump', 38, 55, 35),
  ('card-chip', 25, 25, 40), ('card-chip-stack', 39, 35, 45), ('card-dice', 32, 12, 70), ('card-felt', 28, 45, 20),
  ('card-dice-pair', 52, 25, 80), ('card-royal-row', 60, 75, 40), ('card-chip-tower', 70, 50, 70), ('card-dealer-hand', 87, 85, 65),
  ('doodle-blob', 29, 45, 40), ('doodle-legs', 31, 35, 50), ('doodle-belly', 34, 35, 45), ('doodle-pencil', 27, 55, 25),
  ('doodle-moon', 30, 50, 30), ('doodle-star', 33, 48, 32), ('doodle-cyclops', 49, 60, 45), ('doodle-pair', 53, 62, 38),
  ('doodle-monster', 72, 70, 60), ('doodle-chain', 83, 85, 65), ('place-lobby', 38, 38, 38), ('place-arena', 42, 42, 42),
  ('place-lotto-drum', 35, 35, 35), ('place-bonus', 47, 47, 47), ('place-lotto-draw', 54, 54, 54), ('place-vault', 75, 75, 75),
  ('rank-cup-bronze', 36, 36, 36), ('rank-cup-silver', 41, 41, 41), ('rank-stamp', 33, 33, 33), ('rank-flag', 56, 56, 56),
  ('rank-stopwatch', 58, 58, 58), ('rank-cup-gold', 77, 77, 77), ('rank-medal', 74, 74, 74), ('rank-hall', 91, 91, 91),
  ('tank-boss-gold', 97, 85, 95), ('slot-seven-gold', 95, 95, 70), ('horse-goldregen', 96, 90, 75), ('card-dice-gold', 94, 70, 92),
  ('doodle-pencil-gold', 93, 92, 70), ('place-jackpot', 99, 99, 99), ('ach-blackjack', 90, 90, 90), ('ach-holdem', 91, 91, 91),
  ('ach-jass', 90, 90, 90), ('ach-durak', 90, 90, 90), ('ach-roulette', 91, 91, 91), ('ach-slots', 92, 92, 92),
  ('ach-rocket', 91, 91, 91), ('ach-mines', 90, 90, 90), ('ach-plinko', 90, 90, 90), ('ach-tanks', 93, 93, 93),
  ('ach-derby', 91, 91, 91), ('ach-baccarat', 90, 90, 90), ('ach-threecard', 91, 91, 91), ('ach-keno', 90, 90, 90),
  ('ach-scratch', 90, 90, 90), ('ach-hop', 90, 90, 90), ('ach-crossy', 91, 91, 91), ('ach-g2048', 91, 91, 91),
  ('ach-tetris', 91, 91, 91), ('ach-snake', 90, 90, 90), ('ach-minesweeper', 90, 90, 90), ('ach-memory', 90, 90, 90),
  ('ach-words', 90, 90, 90), ('ach-lotto', 91, 91, 91), ('ach-ships', 91, 91, 91), ('ach-slf', 90, 90, 90),
  ('ach-doodle', 90, 90, 90)
) v(id, p, a, b) where c.id = v.id;

insert into public.duel_stages (n, name_de, name_en, field, skill, edge, bot, credits, shards, pack) values
  (1, 'Küchentisch', 'Kitchen Table', null, 20, 0, array['slot-cherry', 'slot-lemon', 'rank-stamp', 'tank-dash', 'tank-arrow', 'card-felt'], 500, 0, null),
  (2, 'Sandkasten', 'Sandbox', 'tank', 30, 0, array['tank-hunter', 'tank-engineer', 'tank-shadow', 'rank-cup-bronze', 'doodle-pencil', 'doodle-moon'], 750, 0, null),
  (3, 'Spielhalle', 'Arcade Hall', 'arcade', 40, 0, array['arc-balloon', 'arc-chicken', 'arc-car', 'doodle-belly', 'doodle-blob', 'place-lobby'], 1000, 50, null),
  (4, 'Der Hausmeister', 'The Janitor', null, 55, 0, array['tank-stack', 'slot-arsenal', 'place-bonus', 'slot-clover', 'tank-column', 'horse-foehnsturm'], 1000, 0, 'basis'),
  (5, 'Automatensaal', 'Slot Parlour', 'slot', 55, 0, array['slot-arsenal', 'slot-clover', 'slot-bar', 'tank-stack', 'place-bonus', 'tank-column'], 2000, 100, null),
  (6, 'Rennbahn', 'Racetrack', 'derby', 60, 0, array['horse-donnerhuf', 'horse-silberpfeil', 'horse-foehnsturm', 'place-lotto-draw', 'tank-sniper', 'arc-rocket'], 2000, 100, null),
  (7, 'Hinterzimmer', 'Back Room', 'cards', 65, 0, array['card-royal-row', 'card-dice-pair', 'card-chip-tower', 'horse-donnerhuf', 'rank-flag', 'horse-silberpfeil'], 2500, 150, null),
  (8, 'Die Croupière', 'The Croupier', null, 75, 0, array['tank-boss', 'slot-seven', 'rank-medal', 'tank-phantom', 'place-vault', 'horse-edelweiss'], 3000, 0, 'basis'),
  (9, 'Atelier', 'Studio', 'doodle', 75, 0, array['doodle-monster', 'doodle-chain', 'doodle-cyclops', 'slot-crown', 'card-chip-tower', 'arc-train'], 3500, 200, null),
  (10, 'Panzerwerk', 'Tank Works', 'tank', 80, 0, array['tank-boss', 'tank-phantom', 'tank-fog', 'slot-seven', 'rank-medal', 'place-vault'], 4000, 250, null),
  (11, 'Tresorraum', 'Vault', null, 90, 6, array['slot-swirl', 'card-dealer-hand', 'doodle-pencil-gold', 'tank-battle', 'card-dice-gold', 'arc-liftoff'], 5000, 300, null),
  (12, 'Die Direktion', 'The Management', null, 100, 6, array['card-dice-gold', 'doodle-pencil-gold', 'slot-seven-gold', 'slot-swirl', 'horse-goldregen', 'card-dealer-hand'], 10000, 0, 'sammler')
on conflict (n) do update set name_de = excluded.name_de, name_en = excluded.name_en, field = excluded.field, skill = excluded.skill,
  edge = excluded.edge, bot = excluded.bot, credits = excluded.credits, shards = excluded.shards, pack = excluded.pack;

-- Wert einer Karte im Duell: Grundwert, +6 mit zwei weiteren Karten derselben Gruppe im Deck, +10 auf dem Feld der Stufe.
create or replace function public.duel_value(p_card text, p_k int, p_deck text[], p_field text) returns int
language sql stable security definer set search_path = '' as $$
  select (case p_k when 0 then c.power when 1 then c.s1 else c.s2 end)
    + case when (select count(*) from public.cards x where x.id = any (p_deck) and x.grp = c.grp) >= 3 then 6 else 0 end
    + case when c.grp = p_field then 10 else 0 end
  from public.cards c where c.id = p_card
$$;
revoke all on function public.duel_value(text, int, text[], text) from public, anon, authenticated;

create or replace function public.duel_loan() returns text[]
language sql immutable security definer set search_path = '' as $$ select array['slot-bell', 'horse-rotkaeppli', 'rank-cup-silver', 'slot-amethyst', 'horse-morgenrot', 'place-arena'] $$;
revoke all on function public.duel_loan() from public, anon, authenticated;

-- Der Angriff des Bots: je stärker die Stufe, desto öfter nimmt er seinen besten Wert statt irgendeinen.
create or replace function public.duel_bot_attack(u uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.duels; s public.duel_stages; c text; k int;
begin
  select * into d from public.duels x where x.user_id = u;
  select * into s from public.duel_stages x where x.n = d.stage;
  if public.card_rnd() * 100 < s.skill then
    select h.id, v.k into c, k from unnest(d.bot_hand) h(id), generate_series(0, 2) v(k)
      order by public.duel_value(h.id, v.k, d.bot_deck, s.field) desc, public.card_rnd() limit 1;
  else
    c := d.bot_hand[1 + floor(public.card_rnd() * cardinality(d.bot_hand))::int];
    k := floor(public.card_rnd() * 3)::int;
  end if;
  update public.duels set bot_card = c, bot_value = k where user_id = u;
end $$;
revoke all on function public.duel_bot_attack(uuid) from public, anon, authenticated;

-- Was der Spieler sehen darf. Von der Karte des Bots nur, was schon aufgedeckt ist.
create or replace function public.duel_view(u uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('stage', d.stage, 'field', s.field, 'edge', s.edge, 'loan', d.loan, 'deck', d.deck, 'hand', d.hand,
    'round', d.round, 'attack', case when d.round % 2 = 1 then 'me' else 'bot' end,
    'value', case when d.status = 'open' and d.round % 2 = 0 then d.bot_value end,
    'score', jsonb_build_array(d.mine, d.theirs), 'boost', d.boost, 'status', d.status, 'last', d.last, 'reward', d.reward)
  from public.duels d join public.duel_stages s on s.n = d.stage where d.user_id = u
$$;
revoke all on function public.duel_view(uuid) from public, anon, authenticated;

create or replace function public.duel_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  return jsonb_build_object(
    'decks', coalesce((select jsonb_agg(jsonb_build_object('slot', x.slot, 'name', x.name, 'cards', x.cards) order by x.slot) from public.duel_decks x where x.user_id = u), '[]'),
    'tired', coalesce((select jsonb_object_agg(x.card_id, x.until) from public.duel_tired x where x.user_id = u and x.until > now()), '{}'),
    'cleared', coalesce((select jsonb_agg(x.stage order by x.stage) from public.duel_clears x where x.user_id = u), '[]'),
    'stages', (select jsonb_agg(to_jsonb(x) order by x.n) from public.duel_stages x),
    'loan', to_jsonb(public.duel_loan()),
    'duel', public.duel_view(u));
end $$;
revoke all on function public.duel_state() from public, anon, authenticated;
grant execute on function public.duel_state() to authenticated;

-- Deck speichern (leere Liste löscht). Fehler: login, deck
create or replace function public.duel_save_deck(p_slot int, p_name text, p_cards text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  if p_slot is null or p_slot not between 1 and 5 then raise exception 'deck'; end if;
  if coalesce(cardinality(p_cards), 0) = 0 then delete from public.duel_decks where user_id = u and slot = p_slot; return; end if;
  if cardinality(p_cards) <> 6 or (select count(distinct c) from unnest(p_cards) c) <> 6
    or (select count(*) from public.inventory v where v.user_id = u and v.qty > 0 and v.card_id = any (p_cards)) <> 6 then
    raise exception 'deck';
  end if;
  insert into public.duel_decks (user_id, slot, name, cards) values (u, p_slot, coalesce(nullif(left(trim(p_name), 20), ''), 'Deck ' || p_slot), p_cards)
    on conflict (user_id, slot) do update set name = excluded.name, cards = excluded.cards;
end $$;
revoke all on function public.duel_save_deck(int, text, text[]) from public, anon, authenticated;
grant execute on function public.duel_save_deck(int, text, text[]) to authenticated;

-- Duell beginnen; ein offenes Duell verfällt. Fehler: login, stage, locked, deck, tired
create or replace function public.duel_start(p_stage int, p_slot int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); s public.duel_stages; cs text[];
begin
  if u is null then raise exception 'login'; end if;
  select * into s from public.duel_stages x where x.n = p_stage;
  if not found then raise exception 'stage'; end if;
  if p_stage > 1 and not exists (select 1 from public.duel_clears c where c.user_id = u and c.stage = p_stage - 1) then raise exception 'locked'; end if;
  if p_slot = 0 then cs := public.duel_loan();
  else
    select x.cards into cs from public.duel_decks x where x.user_id = u and x.slot = p_slot;
    if not found or (select count(*) from public.inventory v where v.user_id = u and v.qty > 0 and v.card_id = any (cs)) <> 6 then raise exception 'deck'; end if;
    if exists (select 1 from public.duel_tired t where t.user_id = u and t.until > now() and t.card_id = any (cs)) then raise exception 'tired'; end if;
  end if;
  insert into public.duels (user_id, stage, loan, deck, hand, bot_deck, bot_hand) values (u, p_stage, p_slot = 0, cs, cs, s.bot, s.bot)
    on conflict (user_id) do update set stage = excluded.stage, loan = excluded.loan, deck = excluded.deck, hand = excluded.hand,
      bot_deck = excluded.bot_deck, bot_hand = excluded.bot_hand, round = 1, mine = 0, theirs = 0, boost = true,
      bot_card = null, bot_value = null, status = 'open', last = null, reward = null;
  return public.duel_view(u);
end $$;
revoke all on function public.duel_start(int, int) from public, anon, authenticated;
grant execute on function public.duel_start(int, int) to authenticated;

-- Ein geschenktes Pack: gezogen wie beim Kauf, ohne Preis und ohne Pity.
create or replace function public.duel_gift_pack(u uuid, p_pack text) returns text[]
language plpgsql security definer set search_path = '' as $$
declare odds jsonb; i int; x float8; acc float8; t int; k record; pick text; got text[] := '{}';
begin
  select p.odds into odds from public.packs p where p.id = p_pack;
  for i in 0 .. jsonb_array_length(odds) - 1 loop
    x := public.card_rnd(); acc := 0; t := null;
    for k in select e.key, e.value::float8 as share from jsonb_each_text(odds -> i) e order by e.key loop
      acc := acc + k.share; t := k.key::int;
      exit when x < acc;
    end loop;
    select c.id into pick from public.cards c where c.series = 1 and c.rarity = t
      order by c.id offset floor(public.card_rnd() * (select count(*) from public.cards z where z.series = 1 and z.rarity = t))::int limit 1;
    got := got || pick;
  end loop;
  insert into public.inventory (user_id, card_id, qty) select u, g, count(*) from unnest(got) g group by g order by g
    on conflict (user_id, card_id) do update set qty = public.inventory.qty + excluded.qty;
  return got;
end $$;
revoke all on function public.duel_gift_pack(uuid, text) from public, anon, authenticated;

-- Eine Runde. Beim Angriff zählt p_value, bei der Abwehr der Wert des Bots. Fehler: login, duel, card, value
create or replace function public.duel_play(p_card text, p_value int, p_boost boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); d public.duels; s public.duel_stages; k int; bc text; a int; b int; trump boolean; won text;
  attack boolean; bal numeric; add numeric; cards text[]; rw jsonb;
begin
  if u is null then raise exception 'login'; end if;
  -- Reihenfolge der Sperren wie bei den anderen Buchungen: zuerst die Geldbörse
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  select * into d from public.duels x where x.user_id = u for update;
  if not found or d.status <> 'open' then raise exception 'duel'; end if;
  if p_card is null or not (p_card = any (d.hand)) then raise exception 'card'; end if;
  select * into s from public.duel_stages x where x.n = d.stage;
  attack := d.round % 2 = 1;
  if attack then
    k := p_value;
    if k is null or k not between 0 and 2 then raise exception 'value'; end if;
    -- der Bot kennt nur den gewählten Wert, nicht die Karte
    if public.card_rnd() * 100 < s.skill then
      select h.id into bc from unnest(d.bot_hand) h(id) order by public.duel_value(h.id, k, d.bot_deck, s.field) desc, public.card_rnd() limit 1;
    else
      bc := d.bot_hand[1 + floor(public.card_rnd() * cardinality(d.bot_hand))::int];
    end if;
  else
    k := d.bot_value; bc := d.bot_card;
  end if;
  trump := coalesce(p_boost, false) and d.boost;
  a := public.duel_value(p_card, k, d.deck, s.field) + case when trump then 15 else 0 end;
  b := public.duel_value(bc, k, d.bot_deck, s.field) + s.edge;
  won := case when a > b then 'me' when b > a then 'bot' end;
  d.mine := d.mine + (won is not distinct from 'me')::int;
  d.theirs := d.theirs + (won is not distinct from 'bot')::int;
  if won = 'bot' and not d.loan then
    insert into public.duel_tired (user_id, card_id, until) values (u, p_card, now() + interval '30 minutes')
      on conflict (user_id, card_id) do update set until = excluded.until;
  end if;
  update public.duels set hand = array_remove(d.hand, p_card), bot_hand = array_remove(d.bot_hand, bc), round = d.round + 1,
    mine = d.mine, theirs = d.theirs, boost = d.boost and not trump, bot_card = null, bot_value = null,
    last = jsonb_build_object('mine', p_card, 'bot', bc, 'value', k, 'a', a, 'b', b, 'won', won)
    where user_id = u;

  if d.round >= 6 then
    d.status := case when d.mine > d.theirs then 'won' else 'lost' end;
    if d.status = 'won' then
      insert into public.duel_clears (user_id, stage) values (u, d.stage) on conflict do nothing;
      if found then -- nur beim ersten Sieg auf dieser Stufe
        add := greatest(0, least(s.credits, 100000000 - bal));
        if add > 0 then
          update public.wallets set balance = wallets.balance + add where user_id = u;
          insert into public.ledger (user_id, delta, reason) values (u, add, 'reward');
        end if;
        insert into public.dust (user_id) values (u) on conflict do nothing;
        update public.dust set amount = amount + s.shards where user_id = u;
        if s.pack is not null then cards := public.duel_gift_pack(u, s.pack); end if;
        rw := jsonb_build_object('credits', add, 'shards', s.shards, 'pack', s.pack, 'cards', to_jsonb(cards));
      end if;
    end if;
    update public.duels set status = d.status, reward = rw where user_id = u;
  elsif (d.round + 1) % 2 = 0 then
    perform public.duel_bot_attack(u);
  end if;
  return public.duel_view(u);
end $$;
revoke all on function public.duel_play(text, int, boolean) from public, anon, authenticated;
grant execute on function public.duel_play(text, int, boolean) to authenticated;
