-- Betly 046 (Duell 2.0): Bot-Tagesturnier. Ein Turnier pro Spieler und Tag (card_day), 8er-Bracket mit dem Spieler (Platz 0) und 7 Bots.
-- Im SQL Editor einfügen und «Run» drücken (nach 045). Mehrfach ausführen schadet nicht.
-- Die Bots (Name, Deck mit Kosten <= 18 aus Serie 1, skill, edge) hängen nur vom Tag ab, sind also für alle Spieler gleich; ihre Stärke steigt mit dem Platz (1 schwach bis 7 stark).
-- Startgeld 1 000 (Ledger «duel»). Preise: Sieger 5 000, Finalist 2 000, Halbfinal-Aus 1 000, Viertelfinal-Aus nichts; sie werden genau einmal beim Abschluss gebucht.
-- Runde 1 = Viertelfinal (gegen Platz 1), 2 = Halbfinal, 3 = Final. Die eigene Partie läuft als normales Duell (duels.kind = 'cup') über duel_play (045),
-- die übrigen Partien sind Bot gegen Bot und werden deterministisch aus dem Tag berechnet (cup_sim: Deckstärke plus Tages-Würfel, bei Gleichstand der zuerst genannte Platz).
-- Nach einer Niederlage ist das Turnier vorbei und das ganze Bracket steht fest. Das Deck ruht danach 15 Minuten (Leihdeck nie).

create table if not exists public.duel_cups (
  user_id uuid not null references auth.users on delete cascade, day date not null,
  slot smallint not null check (slot between 0 and 5), deck text[] not null,
  round smallint not null default 1 check (round between 1 and 3),
  status text not null default 'playing' check (status in ('playing', 'out', 'won')),
  prize int not null default 0, created_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.duel_cups enable row level security;
revoke all on public.duel_cups from anon, authenticated;

-- Bot auf Platz p_seat (1-7) an diesem Tag.
create or replace function public.cup_bot(p_day date, p_seat int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare names text[] := array['Rosi Zahnrad', 'Käthi Kupfer', 'Beppo Würfel', 'Frida Funke', 'Hugo Hebel', 'Nelly Nuss', 'Otto Orbit',
    'Lilo Lampe', 'Max Murmel', 'Trudi Tinte', 'Ede Eisen', 'Pia Pixel', 'Kurt Kessel', 'Zora Zinn'];
  nm text; room int := least(18, 8 + 2 * p_seat); cap int := least(18, 8 + 2 * p_seat); need int := 6; deck text[] := '{}'; t int; pick text; pc int;
begin
  if p_seat is null or p_seat not between 1 and 7 then raise exception 'seat'; end if;
  select n into nm from unnest(names) n order by md5(p_day::text || n), n offset p_seat - 1 limit 1;
  -- je Karte die Kosten anpeilen, die das Budget gleichmässig ausschöpfen (room / need), Rest noch mit je >= 1 möglich; Reihenfolge nach Tag
  while need > 0 loop
    t := greatest(1, least(5, round(room::numeric / need)::int));
    select c.id, public.duel_cost(c.id) into pick, pc from public.cards c
      where c.series = 1 and not (c.id = any (deck)) and public.duel_cost(c.id) + (need - 1) <= room
      order by abs(public.duel_cost(c.id) - t), md5(p_day::text || ':' || p_seat || ':' || c.id), c.id limit 1;
    exit when pick is null;
    deck := deck || pick; room := room - pc; need := need - 1;
  end loop;
  return jsonb_build_object('name', nm, 'deck', to_jsonb(deck), 'skill', 25 + 10 * p_seat, 'edge', case when p_seat >= 6 then 3 else 0 end, 'cost', cap - room);
end $$;
revoke all on function public.cup_bot(date, int) from public, anon, authenticated;

-- Stärke eines Bots in einer Runde: Durchschnittswert der Karten + skill/2 + 3 * edge + Tages-Würfel (0-149).
create or replace function public.cup_strength(p_day date, p_round int, p_seat int) returns numeric
language sql stable security definer set search_path = '' as $$
  select (select coalesce(sum(c.power + c.s1 + c.s2), 0) from public.cards c where c.id = any (array(select jsonb_array_elements_text(x.bot -> 'deck')))) / 3.0
    + (x.bot ->> 'skill')::int / 2.0 + 3 * (x.bot ->> 'edge')::int
    + (('x' || substr(md5(p_day::text || ':' || p_round || ':' || p_seat), 1, 6))::bit(24)::int % 150)
  from (select public.cup_bot(p_day, p_seat) bot) x
$$;
revoke all on function public.cup_strength(date, int, int) from public, anon, authenticated;

-- Wer gewinnt Bot a gegen Bot b in dieser Runde? Bei Gleichstand a.
create or replace function public.cup_sim(p_day date, p_round int, a int, b int) returns int
language sql stable security definer set search_path = '' as $$
  select case when public.cup_strength(p_day, p_round, a) >= public.cup_strength(p_day, p_round, b) then a else b end
$$;
revoke all on function public.cup_sim(date, int, int, int) from public, anon, authenticated;

-- Der Platz des Gegners des Spielers in Runde p_round.
create or replace function public.cup_opp(p_day date, p_round int) returns int
language sql stable security definer set search_path = '' as $$
  select case p_round when 1 then 1 when 2 then public.cup_sim(p_day, 1, 2, 3)
    else public.cup_sim(p_day, 2, public.cup_sim(p_day, 1, 4, 5), public.cup_sim(p_day, 1, 6, 7)) end
$$;
revoke all on function public.cup_opp(date, int) from public, anon, authenticated;

create or replace function public.cup_state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); today date := public.card_day(); c public.duel_cups; pw int; cmp int; q int[]; s0 int; s1 int; f int;
  res jsonb := '[]'; br jsonb := '[]'; i int; bot jsonb;
begin
  if u is null then raise exception 'login'; end if;
  select * into c from public.duel_cups x where x.user_id = u and x.day = today;
  if not found then
    return jsonb_build_object('day', today, 'fee', 1000, 'prizes', jsonb_build_object('win', 5000, 'final', 2000, 'semi', 1000), 'entry', null);
  end if;
  -- pw = vom Spieler gewonnene Runden, cmp = abgeschlossene Runden (nach dem Ausscheiden steht das ganze Bracket)
  pw := case when c.status = 'won' then 3 else c.round - 1 end;
  cmp := case when c.status = 'playing' then c.round - 1 else 3 end;
  q := array[case when pw >= 1 then 0 else 1 end, public.cup_sim(today, 1, 2, 3), public.cup_sim(today, 1, 4, 5), public.cup_sim(today, 1, 6, 7)];
  s0 := case when pw >= 2 then 0 when pw = 1 then q[2] else public.cup_sim(today, 2, q[1], q[2]) end;
  s1 := public.cup_sim(today, 2, q[3], q[4]);
  f := case when pw >= 3 then 0 when pw = 2 then s1 else public.cup_sim(today, 3, s0, s1) end;
  if cmp >= 1 then res := res || jsonb_build_array(jsonb_build_array(q[1], q[2], q[3], q[4])); end if;
  if cmp >= 2 then res := res || jsonb_build_array(jsonb_build_array(s0, s1)); end if;
  if cmp >= 3 then res := res || jsonb_build_array(jsonb_build_array(f)); end if;
  for i in 0 .. 7 loop
    if i = 0 then
      br := br || jsonb_build_array(jsonb_build_object('name', (select p.name from public.profiles p where p.id = u), 'me', true, 'cost', public.duel_deck_cost(c.deck)));
    else
      bot := public.cup_bot(today, i);
      br := br || jsonb_build_array(jsonb_build_object('name', bot -> 'name', 'me', false, 'cost', (bot ->> 'cost')::int));
    end if;
  end loop;
  return jsonb_build_object('day', today, 'fee', 1000, 'prizes', jsonb_build_object('win', 5000, 'final', 2000, 'semi', 1000),
    'entry', jsonb_build_object('slot', c.slot, 'round', c.round, 'status', c.status, 'prize', c.prize, 'bracket', br, 'results', res));
end $$;
revoke all on function public.cup_state() from public, anon, authenticated;
grant execute on function public.cup_state() to authenticated;

-- Anmelden: Startgeld 1 000. Fehler: login, done, duel, deck, slot, budget, rest, funds
create or replace function public.cup_enter(p_slot int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); today date := public.card_day(); bal numeric; cs text[];
begin
  if u is null then raise exception 'login'; end if;
  -- Reihenfolge der Sperren: zuerst die Geldbörse
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  if exists (select 1 from public.duel_cups x where x.user_id = u and x.day = today) then raise exception 'done'; end if;
  if exists (select 1 from public.duels x where x.user_id = u and x.status = 'open') then raise exception 'duel'; end if;
  if p_slot = 0 then cs := public.duel_loan();
  elsif p_slot between 1 and 5 then cs := public.duel_check_deck(u, p_slot, true);
  else raise exception 'deck'; end if;
  if bal is null or bal < 1000 then raise exception 'funds'; end if;
  perform public.fd_money(u, -1000);
  insert into public.duel_cups (user_id, day, slot, deck) values (u, today, p_slot, cs);
  return public.cup_state();
end $$;
revoke all on function public.cup_enter(int) from public, anon, authenticated;
grant execute on function public.cup_enter(int) to authenticated;

-- Die nächste eigene Partie starten (ein schon offenes Turnier-Duell wird nur zurückgegeben). Fehler: login, duel, done
create or replace function public.cup_next() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); today date := public.card_day(); c public.duel_cups; d public.duels; bot jsonb;
begin
  if u is null then raise exception 'login'; end if;
  perform 1 from public.wallets w where w.user_id = u for update;
  select * into c from public.duel_cups x where x.user_id = u and x.day = today for update;
  if not found then raise exception 'duel'; end if;
  if c.status <> 'playing' then raise exception 'done'; end if;
  select * into d from public.duels x where x.user_id = u for update;
  if found and d.status = 'open' then
    if d.kind = 'cup' and d.cup_day = today and d.cup_round = c.round then return public.duel_state(); end if;
    raise exception 'duel';
  end if;
  bot := public.cup_bot(today, public.cup_opp(today, c.round));
  insert into public.duels (user_id, stage, loan, deck, hand, bot_deck, bot_hand, kind, slot, field, bot_skill, bot_edge, opp_name, cup_day, cup_round)
    values (u, null, c.slot = 0, c.deck, c.deck, array(select jsonb_array_elements_text(bot -> 'deck')), array(select jsonb_array_elements_text(bot -> 'deck')),
      'cup', c.slot, null, (bot ->> 'skill')::int, (bot ->> 'edge')::int, bot ->> 'name', today, c.round)
    on conflict (user_id) do update set stage = null, loan = excluded.loan, deck = excluded.deck, hand = excluded.hand,
      bot_deck = excluded.bot_deck, bot_hand = excluded.bot_hand, kind = 'cup', slot = excluded.slot, field = null,
      bot_skill = excluded.bot_skill, bot_edge = excluded.bot_edge, opp_name = excluded.opp_name, cup_day = excluded.cup_day, cup_round = excluded.cup_round,
      round = 1, mine = 0, theirs = 0, boost = true, double_me = true, double_bot = true, bot_double = false, margin_me = 0, margin_bot = 0,
      bot_card = null, bot_value = null, status = 'open', last = null, reward = null;
  return public.duel_state();
end $$;
revoke all on function public.cup_next() from public, anon, authenticated;
grant execute on function public.cup_next() to authenticated;

-- Eine Turnier-Partie ist zu Ende (aus duel_play, das die Geldbörse schon gesperrt hat): weiter, oder ausscheiden und Preis buchen (genau einmal, weil nur aus «playing»).
create or replace function public.cup_finish(u uuid, p_day date, p_won boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.duel_cups; pz int;
begin
  select * into c from public.duel_cups x where x.user_id = u and x.day = p_day for update;
  if not found or c.status <> 'playing' then return; end if;
  if p_won and c.round < 3 then
    update public.duel_cups set round = round + 1 where user_id = u and day = p_day;
    return;
  end if;
  pz := case when p_won then 5000 when c.round = 3 then 2000 when c.round = 2 then 1000 else 0 end;
  update public.duel_cups set status = case when p_won then 'won' else 'out' end, prize = pz where user_id = u and day = p_day;
  perform public.fd_money(u, pz);
  if c.slot > 0 then update public.duel_decks set rest_until = now() + interval '15 minutes' where user_id = u and slot = c.slot; end if;
end $$;
revoke all on function public.cup_finish(uuid, date, boolean) from public, anon, authenticated;
