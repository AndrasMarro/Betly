-- 047: Platz 5 erst nach Stufe 8; eine Karte nur in einem Deck. Fehler neu: locked (Kauf), used (Speichern)

-- Deck speichern (leere Liste löscht, ein ruhendes Deck nicht). Fehler: login, deck, rest, slot, budget, used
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
  -- eine Karte steckt nur in einem Deck (alte Überschneidungen bleiben, nur neue Speicherungen werden geprüft)
  if exists (select 1 from public.duel_decks x where x.user_id = u and x.slot <> p_slot and x.cards && p_cards) then raise exception 'used'; end if;
  insert into public.duel_decks (user_id, slot, name, cards) values (u, p_slot, coalesce(nullif(left(trim(p_name), 20), ''), 'Deck ' || p_slot), p_cards)
    on conflict (user_id, slot) do update set name = excluded.name, cards = excluded.cards;
end $$;
revoke all on function public.duel_save_deck(int, text, text[]) from public, anon, authenticated;
grant execute on function public.duel_save_deck(int, text, text[]) to authenticated;

-- Platz 5 kaufen (25 000 Credits, einmal). Fehler: login, locked, done, funds
create or replace function public.duel_buy_slot() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); bal numeric;
begin
  if u is null then raise exception 'login'; end if;
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  if exists (select 1 from public.duel_slot5 b where b.user_id = u) then raise exception 'done'; end if;
  if not exists (select 1 from public.duel_clears c where c.user_id = u and c.stage = 8) then raise exception 'locked'; end if;
  if bal is null or bal < 25000 then raise exception 'funds'; end if;
  update public.wallets set balance = balance - 25000 where user_id = u;
  insert into public.ledger (user_id, delta, reason) values (u, -25000, 'shop');
  insert into public.duel_slot5 (user_id) values (u);
  return jsonb_build_object('open', (select count(*) from generate_series(1, 5) s where public.duel_slot_open(u, s)), 'balance', bal - 25000);
end $$;
revoke all on function public.duel_buy_slot() from public, anon, authenticated;
grant execute on function public.duel_buy_slot() to authenticated;
