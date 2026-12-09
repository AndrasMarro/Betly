-- Betly 040 (v3.38.0): Quartett-Duell gegen Freunde mit Einsatz. Alles läuft auf dem Server. Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Regeln wie 039 ohne Feld, Heimvorteil und Erschöpfung: 6 Runden, A greift in ungeraden Runden an, B in geraden.
-- Der Angreifer legt zuerst Karte und Wert verdeckt; der Verteidiger sieht nur den Wert und antwortet. Wer mehr Punkte hat, bekommt beide Einsätze; bei Gleichstand gehen beide zurück.
-- Einsatz 0 bis 100 000, höchstens 10 offene Duelle pro Spieler. Einladung verfällt nach 48 h (dann darf jeder absagen, Einsatz zurück).
-- Wer 24 h nicht zieht, verliert: der andere darf das Duell dann für sich beenden. Aufgeben geht jederzeit.

alter table public.ledger drop constraint if exists ledger_reason_check;
alter table public.ledger add constraint ledger_reason_check
  check (reason in ('start', 'import', 'bonus', 'stake', 'payout', 'lotto', 'pack', 'market', 'shop', 'case', 'reward', 'duel'));

create table if not exists public.friend_duels (
  id uuid primary key default gen_random_uuid(),
  a uuid not null references auth.users on delete cascade, b uuid not null references auth.users on delete cascade,
  stake int not null check (stake between 0 and 100000),
  a_deck text[] not null, b_deck text[], a_hand text[] not null, b_hand text[],
  round smallint not null default 1, a_score smallint not null default 0, b_score smallint not null default 0,
  a_boost boolean not null default true, b_boost boolean not null default true,
  atk_card text, atk_value smallint, atk_boost boolean,
  status text not null default 'invited' check (status in ('invited', 'open', 'a', 'b', 'draw', 'off')),
  last jsonb, created_at timestamptz not null default now(), moved_at timestamptz not null default now(),
  check (a <> b)
);
create index if not exists friend_duels_a on public.friend_duels (a) where status in ('invited', 'open');
create index if not exists friend_duels_b on public.friend_duels (b) where status in ('invited', 'open');
alter table public.friend_duels enable row level security;
revoke all on public.friend_duels from anon, authenticated;

-- Geld für ein Duell bewegen (negativ = Einsatz). Obergrenze wie überall 100 Mio.; Aufrufer hält die Sperre auf der Geldbörse.
create or replace function public.fd_money(u uuid, n numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare add numeric;
begin
  if n = 0 then return; end if;
  if n < 0 then add := n;
  else select greatest(0, least(n, 100000000 - w.balance)) into add from public.wallets w where w.user_id = u; end if;
  if add = 0 then return; end if;
  update public.wallets set balance = balance + add where user_id = u;
  insert into public.ledger (user_id, delta, reason) values (u, add, 'duel');
end $$;
revoke all on function public.fd_money(uuid, numeric) from public, anon, authenticated;

-- Deck eines Spielers prüfen: 6 verschiedene eigene Karten aus einem gespeicherten Deck (039).
create or replace function public.fd_deck(u uuid, p_slot int) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare cs text[];
begin
  select x.cards into cs from public.duel_decks x where x.user_id = u and x.slot = p_slot;
  if not found or (select count(*) from public.inventory v where v.user_id = u and v.qty > 0 and v.card_id = any (cs)) <> 6 then raise exception 'deck'; end if;
  return cs;
end $$;
revoke all on function public.fd_deck(uuid, int) from public, anon, authenticated;

-- Ein Duell aus Sicht von u. Die verdeckte Karte des Angreifers sieht der Verteidiger nicht, nur den Wert.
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
    'score', case when u = d.a then jsonb_build_array(d.a_score, d.b_score) else jsonb_build_array(d.b_score, d.a_score) end,
    'boost', case when u = d.a then d.a_boost else d.b_boost end,
    'last', case when d.last is null then null when u = d.a then d.last
      else jsonb_build_object('mine', d.last -> 'theirs', 'theirs', d.last -> 'mine', 'value', d.last -> 'value', 'a', d.last -> 'b', 'b', d.last -> 'a',
        'won', case d.last ->> 'won' when 'me' then 'opp' when 'opp' then 'me' end) end,
    'created_at', d.created_at, 'moved_at', d.moved_at)
  from public.profiles p where p.id = case when u = d.a then d.b else d.a end
$$;
revoke all on function public.fd_view(uuid, public.friend_duels) from public, anon, authenticated;

-- Meine laufenden und die letzten 10 beendeten Duelle.
create or replace function public.fd_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  return coalesce((select jsonb_agg(public.fd_view(u, x) order by x.moved_at desc) from (
    (select * from public.friend_duels d where (d.a = u or d.b = u) and d.status in ('invited', 'open'))
    union all
    (select * from public.friend_duels d where (d.a = u or d.b = u) and d.status not in ('invited', 'open') order by d.moved_at desc limit 10)) x), '[]');
end $$;
revoke all on function public.fd_list() from public, anon, authenticated;
grant execute on function public.fd_list() to authenticated;

-- Einladen. Fehler: login, self, friend, stake, account, deck, funds, limit
create or replace function public.fd_invite(p_to uuid, p_slot int, p_stake int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); bal numeric; cs text[]; d public.friend_duels;
begin
  if u is null then raise exception 'login'; end if;
  if p_to = u then raise exception 'self'; end if;
  if not exists (select 1 from public.friends f where f.accepted and ((f.from_id = u and f.to_id = p_to) or (f.from_id = p_to and f.to_id = u))) then raise exception 'friend'; end if;
  if p_stake is null or p_stake not between 0 and 100000 then raise exception 'stake'; end if;
  -- Geld zwischen Konten nur unter den Regeln des Tauschs (Kontoalter, kein Gast), sonst wäre es ein Überweisungsweg für Zweitkonten
  if p_stake > 0 and not (public.trade_ok(u) and public.trade_ok(p_to)) then raise exception 'account'; end if;
  cs := public.fd_deck(u, p_slot);
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  if not found or bal < p_stake then raise exception 'funds'; end if;
  if (select count(*) from public.friend_duels x where (x.a = u or x.b = u) and x.status in ('invited', 'open')) >= 10 then raise exception 'limit'; end if;
  perform public.fd_money(u, -p_stake);
  insert into public.friend_duels (a, b, stake, a_deck, a_hand) values (u, p_to, p_stake, cs, cs) returning * into d;
  return public.fd_view(u, d);
end $$;
revoke all on function public.fd_invite(uuid, int, int) from public, anon, authenticated;
grant execute on function public.fd_invite(uuid, int, int) to authenticated;

-- Annehmen mit einem Deck. Fehler: login, duel, deck, funds, account, limit
create or replace function public.fd_accept(p_id uuid, p_slot int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); bal numeric; cs text[]; d public.friend_duels;
begin
  if u is null then raise exception 'login'; end if;
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  select * into d from public.friend_duels x where x.id = p_id for update;
  if not found or d.b <> u or d.status <> 'invited' or d.created_at < now() - interval '48 hours' then raise exception 'duel'; end if;
  cs := public.fd_deck(u, p_slot);
  if bal is null or bal < d.stake then raise exception 'funds'; end if;
  if d.stake > 0 and not (public.trade_ok(d.a) and public.trade_ok(u)) then raise exception 'account'; end if;
  if (select count(*) from public.friend_duels x where (x.a = u or x.b = u) and x.status = 'open') >= 10 then raise exception 'limit'; end if;
  perform public.fd_money(u, -d.stake);
  update public.friend_duels set b_deck = cs, b_hand = cs, status = 'open', moved_at = now() where id = p_id returning * into d;
  return public.fd_view(u, d);
end $$;
revoke all on function public.fd_accept(uuid, int) from public, anon, authenticated;
grant execute on function public.fd_accept(uuid, int) to authenticated;

-- Beide Geldbörsen in fester Reihenfolge sperren, dann das Duell (gegen Verklemmungen).
create or replace function public.fd_lock(p_id uuid) returns public.friend_duels
language plpgsql security definer set search_path = '' as $$
declare d public.friend_duels;
begin
  select * into d from public.friend_duels x where x.id = p_id;
  if not found then raise exception 'duel'; end if;
  perform 1 from public.wallets w where w.user_id in (d.a, d.b) order by w.user_id for update;
  select * into d from public.friend_duels x where x.id = p_id for update;
  return d;
end $$;
revoke all on function public.fd_lock(uuid) from public, anon, authenticated;

-- Beenden: Einladung absagen/zurückziehen (Einsatz zurück), aufgeben, oder gewinnen, wenn der andere 24 h nicht gezogen hat.
-- Fehler: login, duel
create or replace function public.fd_leave(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); d public.friend_duels; me_a boolean; their_turn boolean; win text;
begin
  if u is null then raise exception 'login'; end if;
  d := public.fd_lock(p_id);
  if d.id is null or u not in (d.a, d.b) or d.status not in ('invited', 'open') then raise exception 'duel'; end if;
  me_a := u = d.a;
  if d.status = 'invited' then
    perform public.fd_money(d.a, d.stake);
    update public.friend_duels set status = 'off', moved_at = now() where id = p_id returning * into d;
  else
    their_turn := public.fd_view(u, d) ->> 'turn' = 'opp';
    -- der andere ist seit 24 h am Zug: ich gewinne; sonst gebe ich auf
    win := case when their_turn and d.moved_at < now() - interval '24 hours' then case when me_a then 'a' else 'b' end
      else case when me_a then 'b' else 'a' end end;
    perform public.fd_money(case when win = 'a' then d.a else d.b end, 2 * d.stake);
    update public.friend_duels set status = win, moved_at = now() where id = p_id returning * into d;
  end if;
  return public.fd_view(u, d);
end $$;
revoke all on function public.fd_leave(uuid) from public, anon, authenticated;
grant execute on function public.fd_leave(uuid) to authenticated;

-- Ein Zug. Angreifer: Karte, Wert (0–2), Trumpf; Verteidiger: Karte, Trumpf (p_value wird ignoriert). Fehler: login, duel, turn, card, value
create or replace function public.fd_play(p_id uuid, p_card text, p_value int, p_boost boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); d public.friend_duels; me_a boolean; attacker_a boolean; hand text[]; boost boolean; trump boolean;
  ac text; dc text; av int; dv int; won text; k int;
begin
  if u is null then raise exception 'login'; end if;
  d := public.fd_lock(p_id);
  if d.id is null or u not in (d.a, d.b) or d.status <> 'open' then raise exception 'duel'; end if;
  me_a := u = d.a; attacker_a := d.round % 2 = 1;
  if public.fd_view(u, d) ->> 'turn' <> 'me' then raise exception 'turn'; end if;
  hand := case when me_a then d.a_hand else d.b_hand end;
  boost := case when me_a then d.a_boost else d.b_boost end;
  if p_card is null or not (p_card = any (hand)) then raise exception 'card'; end if;
  trump := coalesce(p_boost, false) and boost;
  if d.atk_card is null then
    -- Angriff verdeckt ablegen
    if p_value is null or p_value not between 0 and 2 then raise exception 'value'; end if;
    update public.friend_duels set atk_card = p_card, atk_value = p_value, atk_boost = trump, moved_at = now(),
      a_hand = case when me_a then array_remove(a_hand, p_card) else a_hand end, b_hand = case when me_a then b_hand else array_remove(b_hand, p_card) end,
      a_boost = case when me_a then a_boost and not trump else a_boost end, b_boost = case when me_a then b_boost else b_boost and not trump end
      where id = p_id returning * into d;
    return public.fd_view(u, d);
  end if;
  -- Abwehr: auflösen
  k := d.atk_value; ac := d.atk_card; dc := p_card;
  av := public.duel_value(ac, k, case when attacker_a then d.a_deck else d.b_deck end, null) + case when d.atk_boost then 15 else 0 end;
  dv := public.duel_value(dc, k, case when attacker_a then d.b_deck else d.a_deck end, null) + case when trump then 15 else 0 end;
  -- aus Sicht von A: mine = A's Karte
  won := case when av = dv then null when (av > dv) = attacker_a then 'me' else 'opp' end;
  update public.friend_duels set
    a_hand = case when me_a then array_remove(a_hand, dc) else a_hand end, b_hand = case when me_a then b_hand else array_remove(b_hand, dc) end,
    a_boost = case when me_a then a_boost and not trump else a_boost end, b_boost = case when me_a then b_boost else b_boost and not trump end,
    a_score = a_score + (won is not distinct from 'me')::int, b_score = b_score + (won is not distinct from 'opp')::int,
    last = jsonb_build_object('mine', case when attacker_a then ac else dc end, 'theirs', case when attacker_a then dc else ac end, 'value', k,
      'a', case when attacker_a then av else dv end, 'b', case when attacker_a then dv else av end, 'won', won),
    round = round + 1, atk_card = null, atk_value = null, atk_boost = null, moved_at = now()
    where id = p_id returning * into d;
  if d.round > 6 then
    if d.a_score = d.b_score then
      perform public.fd_money(d.a, d.stake); perform public.fd_money(d.b, d.stake);
      update public.friend_duels set status = 'draw' where id = p_id returning * into d;
    else
      perform public.fd_money(case when d.a_score > d.b_score then d.a else d.b end, 2 * d.stake);
      update public.friend_duels set status = case when d.a_score > d.b_score then 'a' else 'b' end where id = p_id returning * into d;
    end if;
  end if;
  return public.fd_view(u, d);
end $$;
revoke all on function public.fd_play(uuid, text, int, boolean) from public, anon, authenticated;
grant execute on function public.fd_play(uuid, text, int, boolean) to authenticated;
