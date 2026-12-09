-- Betly 045 (Duell 2.0): Deck-Budget 18, Doppel-Marke statt Trumpf, Gleichstand nach Vorsprung, Deck-Pause 15 Minuten statt Kartenerschöpfung,
-- Deck-Plätze (2 offen, Platz 3 nach Stufe 4, Platz 4 nach Stufe 8, Platz 5 für 25 000 Credits), Stufen 10-12 mit Budget-Decks.
-- Gilt für Kampagne, Freundes-Duell (fd_*) und, über die Duell-Maschine, das Tagesturnier (046). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Kosten: common 1, uncommon 2, holo 3, ultra 4, gold 5; exklusive Erfolgskarten (ach-*) 5. Gleiche Zahlen in src/games/duel.ts (tests/sql.test.ts vergleicht).
-- Doppel-Marke: nur der Angreifer, nur in Runde 4 oder 5, einmal pro Seite; eine gedoppelte Runde zählt 2 Punkte. Im Bot-Duell greift der Spieler in R1/R3/R5 an, der Bot in R2/R4/R6
-- (der Bot doppelt in R4, wenn sein Wert inklusive edge >= 70 ist); im Freundes-Duell A in den ungeraden, B in den geraden Runden.
-- Gleichstand nach Punkten: grössere Summe der Wertvorsprünge der gewonnenen Runden (gedoppelt doppelt); sonst Niederlage (Bot-Duell) bzw. Rückzahlung (Freunde).
-- Bestehende Decks über Budget bleiben gespeichert, starten oder einladen wirft «budget». Laufende Kampagnen-Duelle mit alten Regeln werden beim ersten Einspielen beendet;
-- laufende Freundes-Duelle laufen mit der Doppel-Regel weiter (ein nicht genutzter Trumpf wird ignoriert; die Vorsprünge bereits gespielter Runden fehlen dort im Gleichstand).
-- Stufen-Decks 10-12 (Kosten je 18): 10 = 3+3+4+2+3+3, 11 = 1+2+3+3+4+5, 12 = 2+2+3+3+4+4; die Stufen 1-9 liegen alle <= 18 (ein Test prüft das).

-- ================= Tabellen und Spalten =================
alter table public.duel_decks add column if not exists rest_until timestamptz;
create table if not exists public.duel_slot5 (
  user_id uuid primary key references auth.users on delete cascade, at timestamptz not null default now()
);
alter table public.duel_slot5 enable row level security;
revoke all on public.duel_slot5 from anon, authenticated;

-- alte offene Kampagnen-Duelle (Trumpf-Regeln) einmalig beenden: nur wenn die neuen Spalten noch fehlen
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'duels' and column_name = 'kind') then
    delete from public.duels where status = 'open';
  end if;
end $$;
alter table public.duels alter column stage drop not null;
alter table public.duels add column if not exists kind text not null default 'campaign';
alter table public.duels drop constraint if exists duels_kind_check;
alter table public.duels add constraint duels_kind_check check (kind in ('campaign', 'cup'));
alter table public.duels add column if not exists slot smallint;
alter table public.duels add column if not exists field text;
alter table public.duels add column if not exists bot_skill smallint not null default 0;
alter table public.duels add column if not exists bot_edge smallint not null default 0;
alter table public.duels add column if not exists double_me boolean not null default true;
alter table public.duels add column if not exists double_bot boolean not null default true;
alter table public.duels add column if not exists bot_double boolean not null default false;
alter table public.duels add column if not exists margin_me int not null default 0;
alter table public.duels add column if not exists margin_bot int not null default 0;
alter table public.duels add column if not exists cup_day date;
alter table public.duels add column if not exists cup_round smallint;
alter table public.duels add column if not exists opp_name text;
-- beendete Kampagnen-Duelle aus der Zeit vor 045 bekommen Feld und Heimvorteil ihrer Stufe
update public.duels d set field = s.field, bot_skill = s.skill, bot_edge = s.edge
  from public.duel_stages s where s.n = d.stage and d.kind = 'campaign' and d.status <> 'open' and d.bot_skill = 0;

alter table public.friend_duels add column if not exists a_double boolean not null default true;
alter table public.friend_duels add column if not exists b_double boolean not null default true;
alter table public.friend_duels add column if not exists atk_double boolean;
alter table public.friend_duels add column if not exists a_margin int not null default 0;
alter table public.friend_duels add column if not exists b_margin int not null default 0;

-- ================= Stufen 10-12: Decks mit Kosten 18 =================
insert into public.duel_stages (n, name_de, name_en, field, skill, edge, bot, credits, shards, pack) values
  (10, 'Panzerwerk', 'Tank Works', 'tank', 80, 0, array['tank-boss', 'tank-phantom', 'tank-fog', 'tank-commander', 'rank-medal', 'place-vault'], 4000, 250, null),
  (11, 'Tresorraum', 'Vault', null, 90, 3, array['rank-cup-silver', 'rank-stopwatch', 'rank-cup-gold', 'rank-medal', 'rank-hall', 'place-jackpot'], 5000, 300, null),
  (12, 'Die Direktion', 'The Management', null, 100, 5, array['rank-stopwatch', 'rank-flag', 'rank-cup-gold', 'rank-medal', 'rank-hall', 'slot-swirl'], 10000, 0, 'sammler')
on conflict (n) do update set name_de = excluded.name_de, name_en = excluded.name_en, field = excluded.field, skill = excluded.skill,
  edge = excluded.edge, bot = excluded.bot, credits = excluded.credits, shards = excluded.shards, pack = excluded.pack;

-- ================= Hilfsfunktionen =================
create or replace function public.duel_cost(p_card text) returns int
language sql stable security definer set search_path = '' as $$
  select case when c.id like 'ach-%' then 5 else c.rarity + 1 end from public.cards c where c.id = p_card
$$;
revoke all on function public.duel_cost(text) from public, anon, authenticated;

create or replace function public.duel_deck_cost(p_cards text[]) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(public.duel_cost(x)), 0)::int from unnest(p_cards) x
$$;
revoke all on function public.duel_deck_cost(text[]) from public, anon, authenticated;

-- Ist der Deck-Platz für u offen? 1, 2 immer; 3 nach Sieg in Stufe 4; 4 nach Sieg in Stufe 8; 5 gekauft.
create or replace function public.duel_slot_open(u uuid, p_slot int) returns boolean
language sql stable security definer set search_path = '' as $$
  select case p_slot when 1 then true when 2 then true
    when 3 then exists (select 1 from public.duel_clears c where c.user_id = u and c.stage = 4)
    when 4 then exists (select 1 from public.duel_clears c where c.user_id = u and c.stage = 8)
    when 5 then exists (select 1 from public.duel_slot5 b where b.user_id = u)
    else false end
$$;
revoke all on function public.duel_slot_open(uuid, int) from public, anon, authenticated;

-- Ein Deck für den Kampf prüfen (Platz offen, gespeichert, im Besitz, Budget, keine Pause). Fehler: deck, slot, budget, rest
create or replace function public.duel_check_deck(u uuid, p_slot int, p_rest boolean) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare cs text[]; rest timestamptz;
begin
  select x.cards, x.rest_until into cs, rest from public.duel_decks x where x.user_id = u and x.slot = p_slot;
  if not found then raise exception 'deck'; end if;
  if not public.duel_slot_open(u, p_slot) then raise exception 'slot'; end if;
  if (select count(*) from public.inventory v where v.user_id = u and v.qty > 0 and v.card_id = any (cs)) <> 6 then raise exception 'deck'; end if;
  if public.duel_deck_cost(cs) > 18 then raise exception 'budget'; end if;
  if p_rest and rest > now() then raise exception 'rest'; end if;
  return cs;
end $$;
revoke all on function public.duel_check_deck(uuid, int, boolean) from public, anon, authenticated;

-- ================= Kampagne =================
-- Der Angriff des Bots; in Runde 4 doppelt er, wenn sein Wert inklusive edge >= 70 ist.
create or replace function public.duel_bot_attack(u uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.duels; c text; k int; v int;
begin
  select * into d from public.duels x where x.user_id = u;
  if public.card_rnd() * 100 < d.bot_skill then
    select h.id, v.k into c, k from unnest(d.bot_hand) h(id), generate_series(0, 2) v(k)
      order by public.duel_value(h.id, v.k, d.bot_deck, d.field) desc, public.card_rnd() limit 1;
  else
    c := d.bot_hand[1 + floor(public.card_rnd() * cardinality(d.bot_hand))::int];
    k := floor(public.card_rnd() * 3)::int;
  end if;
  v := public.duel_value(c, k, d.bot_deck, d.field) + d.bot_edge;
  update public.duels set bot_card = c, bot_value = k, bot_double = (d.round = 4 and d.double_bot and v >= 70),
    double_bot = d.double_bot and not (d.round = 4 and v >= 70) where user_id = u;
end $$;
revoke all on function public.duel_bot_attack(uuid) from public, anon, authenticated;

create or replace function public.duel_view(u uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('kind', d.kind, 'stage', d.stage, 'field', d.field, 'edge', d.bot_edge, 'loan', d.loan, 'deck', d.deck, 'hand', d.hand,
    'round', d.round, 'attack', case when d.round % 2 = 1 then 'me' else 'bot' end,
    'value', case when d.status = 'open' and d.round % 2 = 0 then d.bot_value end,
    'bot_double', d.status = 'open' and d.round % 2 = 0 and d.bot_double,
    'can_double', d.status = 'open' and d.round % 2 = 1 and d.round in (4, 5) and d.double_me,
    'score', jsonb_build_array(d.mine, d.theirs), 'margin', jsonb_build_array(d.margin_me, d.margin_bot),
    'status', d.status, 'last', d.last, 'reward', d.reward, 'opp', d.opp_name, 'cup_round', d.cup_round)
  from public.duels d where d.user_id = u
$$;
revoke all on function public.duel_view(uuid) from public, anon, authenticated;

create or replace function public.duel_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  return jsonb_build_object(
    'decks', coalesce((select jsonb_agg(jsonb_build_object('slot', x.slot, 'name', x.name, 'cards', x.cards, 'cost', public.duel_deck_cost(x.cards),
      'rest_until', case when x.rest_until > now() then x.rest_until end) order by x.slot) from public.duel_decks x where x.user_id = u), '[]'),
    'slots', jsonb_build_object('open', (select count(*) from generate_series(1, 5) s where public.duel_slot_open(u, s)),
      'open_slots', (select coalesce(jsonb_agg(s order by s), '[]') from generate_series(1, 5) s where public.duel_slot_open(u, s)),
      'unlock', jsonb_build_object('3', 4, '4', 8), 'price', 25000, 'bought', exists (select 1 from public.duel_slot5 b where b.user_id = u)),
    'budget', 18,
    'cleared', coalesce((select jsonb_agg(x.stage order by x.stage) from public.duel_clears x where x.user_id = u), '[]'),
    'stages', (select jsonb_agg(to_jsonb(x) order by x.n) from public.duel_stages x),
    'loan', to_jsonb(public.duel_loan()),
    'duel', public.duel_view(u));
end $$;
revoke all on function public.duel_state() from public, anon, authenticated;
grant execute on function public.duel_state() to authenticated;

-- Deck speichern (leere Liste löscht, ein ruhendes Deck nicht). Fehler: login, deck, rest, slot, budget
create or replace function public.duel_save_deck(p_slot int, p_name text, p_cards text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  if p_slot is null or p_slot not between 1 and 5 then raise exception 'deck'; end if;
  if coalesce(cardinality(p_cards), 0) = 0 then
    -- sonst liesse sich die Pause durch Löschen und Neuanlegen umgehen
    if exists (select 1 from public.duel_decks x where x.user_id = u and x.slot = p_slot and x.rest_until > now()) then raise exception 'rest'; end if;
    delete from public.duel_decks where user_id = u and slot = p_slot; return;
  end if;
  if not public.duel_slot_open(u, p_slot) then raise exception 'slot'; end if;
  if cardinality(p_cards) <> 6 or (select count(distinct c) from unnest(p_cards) c) <> 6
    or (select count(*) from public.inventory v where v.user_id = u and v.qty > 0 and v.card_id = any (p_cards)) <> 6 then
    raise exception 'deck';
  end if;
  if public.duel_deck_cost(p_cards) > 18 then raise exception 'budget'; end if;
  insert into public.duel_decks (user_id, slot, name, cards) values (u, p_slot, coalesce(nullif(left(trim(p_name), 20), ''), 'Deck ' || p_slot), p_cards)
    on conflict (user_id, slot) do update set name = excluded.name, cards = excluded.cards;
end $$;
revoke all on function public.duel_save_deck(int, text, text[]) from public, anon, authenticated;
grant execute on function public.duel_save_deck(int, text, text[]) to authenticated;

-- Platz 5 kaufen (25 000 Credits, einmal). Fehler: login, funds, done
create or replace function public.duel_buy_slot() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); bal numeric;
begin
  if u is null then raise exception 'login'; end if;
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  if exists (select 1 from public.duel_slot5 b where b.user_id = u) then raise exception 'done'; end if;
  if bal is null or bal < 25000 then raise exception 'funds'; end if;
  update public.wallets set balance = balance - 25000 where user_id = u;
  insert into public.ledger (user_id, delta, reason) values (u, -25000, 'shop');
  insert into public.duel_slot5 (user_id) values (u);
  return jsonb_build_object('open', (select count(*) from generate_series(1, 5) s where public.duel_slot_open(u, s)), 'balance', bal - 25000);
end $$;
revoke all on function public.duel_buy_slot() from public, anon, authenticated;
grant execute on function public.duel_buy_slot() to authenticated;

-- Duell beginnen; ein offenes Kampagnen-Duell verfällt, ein offenes Turnier-Duell nicht. Fehler: login, stage, locked, deck, slot, budget, rest, duel
create or replace function public.duel_start(p_stage int, p_slot int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); s public.duel_stages; cs text[];
begin
  if u is null then raise exception 'login'; end if;
  select * into s from public.duel_stages x where x.n = p_stage;
  if not found then raise exception 'stage'; end if;
  if p_stage > 1 and not exists (select 1 from public.duel_clears c where c.user_id = u and c.stage = p_stage - 1) then raise exception 'locked'; end if;
  if exists (select 1 from public.duels x where x.user_id = u and x.kind = 'cup' and x.status = 'open') then raise exception 'duel'; end if;
  if p_slot = 0 then cs := public.duel_loan();
  elsif p_slot between 1 and 5 then cs := public.duel_check_deck(u, p_slot, true);
  else raise exception 'deck'; end if;
  insert into public.duels (user_id, stage, loan, deck, hand, bot_deck, bot_hand, kind, slot, field, bot_skill, bot_edge, opp_name)
    values (u, p_stage, p_slot = 0, cs, cs, s.bot, s.bot, 'campaign', p_slot, s.field, s.skill, s.edge, null)
    on conflict (user_id) do update set stage = excluded.stage, loan = excluded.loan, deck = excluded.deck, hand = excluded.hand,
      bot_deck = excluded.bot_deck, bot_hand = excluded.bot_hand, kind = 'campaign', slot = excluded.slot, field = excluded.field,
      bot_skill = excluded.bot_skill, bot_edge = excluded.bot_edge, opp_name = null, cup_day = null, cup_round = null,
      round = 1, mine = 0, theirs = 0, boost = true, double_me = true, double_bot = true, bot_double = false, margin_me = 0, margin_bot = 0,
      bot_card = null, bot_value = null, status = 'open', last = null, reward = null;
  return public.duel_view(u);
end $$;
revoke all on function public.duel_start(int, int) from public, anon, authenticated;
grant execute on function public.duel_start(int, int) to authenticated;

-- Eine Runde (Kampagne und Turnier). Beim Angriff zählt p_value und darf p_double gesetzt werden (R4/R5, einmal); bei der Abwehr der Wert des Bots.
-- Fehler: login, duel, card, value, double
drop function if exists public.duel_play(text, int, boolean);
create or replace function public.duel_play(p_card text, p_value int, p_double boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); d public.duels; s public.duel_stages; k int; bc text; a int; b int; won text; dbl boolean; pts int; adv int;
  attack boolean; bal numeric; add numeric; cards text[]; rw jsonb;
begin
  if u is null then raise exception 'login'; end if;
  -- Reihenfolge der Sperren wie bei den anderen Buchungen: zuerst die Geldbörse
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  select * into d from public.duels x where x.user_id = u for update;
  if not found or d.status <> 'open' then raise exception 'duel'; end if;
  if p_card is null or not (p_card = any (d.hand)) then raise exception 'card'; end if;
  attack := d.round % 2 = 1;
  p_double := coalesce(p_double, false);
  if p_double and not (attack and d.round in (4, 5) and d.double_me) then raise exception 'double'; end if;
  if attack then
    k := p_value;
    if k is null or k not between 0 and 2 then raise exception 'value'; end if;
    -- der Bot kennt nur den gewählten Wert, nicht die Karte
    if public.card_rnd() * 100 < d.bot_skill then
      select h.id into bc from unnest(d.bot_hand) h(id) order by public.duel_value(h.id, k, d.bot_deck, d.field) desc, public.card_rnd() limit 1;
    else
      bc := d.bot_hand[1 + floor(public.card_rnd() * cardinality(d.bot_hand))::int];
    end if;
    dbl := p_double;
  else
    k := d.bot_value; bc := d.bot_card; dbl := d.bot_double;
  end if;
  a := public.duel_value(p_card, k, d.deck, d.field);
  b := public.duel_value(bc, k, d.bot_deck, d.field) + d.bot_edge;
  won := case when a > b then 'me' when b > a then 'bot' end;
  pts := case when dbl then 2 else 1 end;
  adv := abs(a - b) * pts;
  d.mine := d.mine + (won is not distinct from 'me')::int * pts;
  d.theirs := d.theirs + (won is not distinct from 'bot')::int * pts;
  d.margin_me := d.margin_me + case when won = 'me' then adv else 0 end;
  d.margin_bot := d.margin_bot + case when won = 'bot' then adv else 0 end;
  update public.duels set hand = array_remove(d.hand, p_card), bot_hand = array_remove(d.bot_hand, bc), round = d.round + 1,
    mine = d.mine, theirs = d.theirs, margin_me = d.margin_me, margin_bot = d.margin_bot,
    double_me = d.double_me and not (attack and p_double), bot_double = false, bot_card = null, bot_value = null,
    last = jsonb_build_object('mine', p_card, 'bot', bc, 'value', k, 'a', a, 'b', b, 'won', won, 'double', dbl)
    where user_id = u;

  if d.round >= 6 then
    -- Gleichstand nach Punkten: grösserer Vorsprung gewinnt, sonst Niederlage
    d.status := case when d.mine > d.theirs then 'won' when d.mine < d.theirs then 'lost' when d.margin_me > d.margin_bot then 'won' else 'lost' end;
    update public.duels set status = d.status where user_id = u;
    if d.kind = 'cup' then
      perform public.cup_finish(u, d.cup_day, d.status = 'won'); -- 046
    else
      if d.slot > 0 then
        update public.duel_decks set rest_until = now() + interval '15 minutes' where user_id = u and slot = d.slot;
      end if;
      if d.status = 'won' then
        select * into s from public.duel_stages x where x.n = d.stage;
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
      update public.duels set reward = rw where user_id = u;
    end if;
  elsif (d.round + 1) % 2 = 0 then
    perform public.duel_bot_attack(u);
  end if;
  return public.duel_view(u);
end $$;
revoke all on function public.duel_play(text, int, boolean) from public, anon, authenticated;
grant execute on function public.duel_play(text, int, boolean) to authenticated;

-- ================= Freundes-Duell: Budget, Platz und Doppel =================
-- Deck eines Spielers prüfen: Platz offen, 6 verschiedene eigene Karten, Budget. Keine Deck-Pause im Freundes-Duell. Fehler: deck, slot, budget
create or replace function public.fd_deck(u uuid, p_slot int) returns text[]
language plpgsql stable security definer set search_path = '' as $$
begin
  return public.duel_check_deck(u, p_slot, false);
end $$;
revoke all on function public.fd_deck(uuid, int) from public, anon, authenticated;

create or replace function public.fd_view(u uuid, d public.friend_duels) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'stake', d.stake, 'status', case when d.status in ('a', 'b') then case when (d.status = 'a') = (u = d.a) then 'won' else 'lost' end else d.status end,
    'invited_by_me', u = d.a, 'opp', jsonb_build_object('id', p.id, 'name', p.name),
    'deck', case when u = d.a then d.a_deck else d.b_deck end, 'hand', case when u = d.a then d.a_hand else d.b_hand end,
    'round', d.round, 'attack', case when (d.round % 2 = 1) = (u = d.a) then 'me' else 'opp' end,
    'turn', case when d.status = 'invited' then case when u = d.b then 'me' else 'opp' end
      when d.status <> 'open' then null
      when ((d.round % 2 = 1) = (u = d.a)) = (d.atk_card is null) then 'me' else 'opp' end,
    'value', d.atk_value, 'played', case when (d.round % 2 = 1) = (u = d.a) then d.atk_card end,
    'double', coalesce(d.atk_double, false),
    'can_double', d.status = 'open' and d.atk_card is null and d.round in (4, 5) and (d.round % 2 = 1) = (u = d.a) and case when u = d.a then d.a_double else d.b_double end,
    'score', case when u = d.a then jsonb_build_array(d.a_score, d.b_score) else jsonb_build_array(d.b_score, d.a_score) end,
    'margin', case when u = d.a then jsonb_build_array(d.a_margin, d.b_margin) else jsonb_build_array(d.b_margin, d.a_margin) end,
    'last', case when d.last is null then null
      when u = d.a then d.last || jsonb_build_object('double', coalesce((d.last ->> 'double')::boolean, false))
      else jsonb_build_object('mine', d.last -> 'theirs', 'theirs', d.last -> 'mine', 'value', d.last -> 'value', 'a', d.last -> 'b', 'b', d.last -> 'a',
        'double', coalesce((d.last ->> 'double')::boolean, false),
        'won', case d.last ->> 'won' when 'me' then 'opp' when 'opp' then 'me' end) end,
    'created_at', d.created_at, 'moved_at', d.moved_at)
  from public.profiles p where p.id = case when u = d.a then d.b else d.a end
$$;
revoke all on function public.fd_view(uuid, public.friend_duels) from public, anon, authenticated;

-- Ein Zug. Angreifer: Karte, Wert (0-2), Doppel (R4/R5, einmal); Verteidiger: Karte (p_value wird ignoriert). Fehler: login, duel, turn, card, value, double
drop function if exists public.fd_play(uuid, text, int, boolean);
create or replace function public.fd_play(p_id uuid, p_card text, p_value int, p_double boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); d public.friend_duels; me_a boolean; attacker_a boolean; hand text[]; dbl boolean;
  ac text; dc text; av int; dv int; won text; k int; pts int; adv int;
begin
  if u is null then raise exception 'login'; end if;
  d := public.fd_lock(p_id);
  if d.id is null or u not in (d.a, d.b) or d.status <> 'open' then raise exception 'duel'; end if;
  me_a := u = d.a; attacker_a := d.round % 2 = 1;
  if public.fd_view(u, d) ->> 'turn' <> 'me' then raise exception 'turn'; end if;
  hand := case when me_a then d.a_hand else d.b_hand end;
  if p_card is null or not (p_card = any (hand)) then raise exception 'card'; end if;
  dbl := coalesce(p_double, false);
  if dbl and not (d.atk_card is null and d.round in (4, 5) and case when me_a then d.a_double else d.b_double end) then raise exception 'double'; end if;
  if d.atk_card is null then
    -- Angriff verdeckt ablegen
    if p_value is null or p_value not between 0 and 2 then raise exception 'value'; end if;
    update public.friend_duels set atk_card = p_card, atk_value = p_value, atk_double = dbl, moved_at = now(),
      a_hand = case when me_a then array_remove(a_hand, p_card) else a_hand end, b_hand = case when me_a then b_hand else array_remove(b_hand, p_card) end,
      a_double = a_double and not (me_a and dbl), b_double = b_double and not (not me_a and dbl)
      where id = p_id returning * into d;
    return public.fd_view(u, d);
  end if;
  -- Abwehr: auflösen
  k := d.atk_value; ac := d.atk_card; dc := p_card;
  av := public.duel_value(ac, k, case when attacker_a then d.a_deck else d.b_deck end, null);
  dv := public.duel_value(dc, k, case when attacker_a then d.b_deck else d.a_deck end, null);
  dbl := coalesce(d.atk_double, false);
  pts := case when dbl then 2 else 1 end; adv := abs(av - dv) * pts;
  -- aus Sicht von A: mine = A's Karte
  won := case when av = dv then null when (av > dv) = attacker_a then 'me' else 'opp' end;
  update public.friend_duels set
    a_hand = case when me_a then array_remove(a_hand, dc) else a_hand end, b_hand = case when me_a then b_hand else array_remove(b_hand, dc) end,
    a_score = a_score + (won is not distinct from 'me')::int * pts, b_score = b_score + (won is not distinct from 'opp')::int * pts,
    a_margin = a_margin + case when won = 'me' then adv else 0 end, b_margin = b_margin + case when won = 'opp' then adv else 0 end,
    last = jsonb_build_object('mine', case when attacker_a then ac else dc end, 'theirs', case when attacker_a then dc else ac end, 'value', k,
      'a', case when attacker_a then av else dv end, 'b', case when attacker_a then dv else av end, 'won', won, 'double', dbl),
    round = round + 1, atk_card = null, atk_value = null, atk_boost = null, atk_double = null, moved_at = now()
    where id = p_id returning * into d;
  if d.round > 6 then
    -- Gleichstand nach Punkten: grösserer Vorsprung gewinnt; gleich auch dort: Rückzahlung
    if d.a_score = d.b_score and d.a_margin = d.b_margin then
      perform public.fd_money(d.a, d.stake); perform public.fd_money(d.b, d.stake);
      update public.friend_duels set status = 'draw' where id = p_id returning * into d;
    else
      perform public.fd_money(case when d.a_score > d.b_score or (d.a_score = d.b_score and d.a_margin > d.b_margin) then d.a else d.b end, 2 * d.stake);
      update public.friend_duels set status = case when d.a_score > d.b_score or (d.a_score = d.b_score and d.a_margin > d.b_margin) then 'a' else 'b' end
        where id = p_id returning * into d;
    end if;
  end if;
  return public.fd_view(u, d);
end $$;
revoke all on function public.fd_play(uuid, text, int, boolean) from public, anon, authenticated;
grant execute on function public.fd_play(uuid, text, int, boolean) to authenticated;
