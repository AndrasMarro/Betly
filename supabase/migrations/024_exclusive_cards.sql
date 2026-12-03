-- Betly: exklusive Karten als Belohnung der Erfolge (v3.23.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Serie 2 «Exklusiv»: je eine Ultra-Karte pro Spiel, nur über den höchsten Runden-Erfolg (<spiel>-rounds-3) zu haben.
-- Packs, Wonder Pick und Markt ziehen nur aus Serie 1; Herstellen geht ab jetzt auch nur für Serie 1.

insert into public.cards (id, series, number, rarity, grp) values
  ('ach-blackjack', 2, 1, 3, 'ach'), ('ach-holdem', 2, 2, 3, 'ach'), ('ach-jass', 2, 3, 3, 'ach'), ('ach-durak', 2, 4, 3, 'ach'),
  ('ach-roulette', 2, 5, 3, 'ach'), ('ach-slots', 2, 6, 3, 'ach'), ('ach-rocket', 2, 7, 3, 'ach'), ('ach-mines', 2, 8, 3, 'ach'),
  ('ach-plinko', 2, 9, 3, 'ach'), ('ach-tanks', 2, 10, 3, 'ach'), ('ach-derby', 2, 11, 3, 'ach')
on conflict (id) do update set series = excluded.series, number = excluded.number, rarity = excluded.rarity, grp = excluded.grp;

update public.achievements a set card_id = 'ach-' || a.game
  where a.kind = 'rounds' and a.tier = 3 and a.game in ('blackjack', 'holdem', 'jass', 'durak', 'roulette', 'slots', 'rocket', 'mines', 'plinko', 'tanks', 'derby');

-- Herstellen: nur Serie 1 (exklusive Karten gibt es nur über Erfolge). Fehler 'card' wie bei unbekannter Karte.
create or replace function public.craft(p_card text) returns int
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); r smallint; cost int; d public.dust;
begin
  if u is null then raise exception 'login'; end if;
  select c.rarity into r from public.cards c where c.id = p_card and c.series = 1;
  if not found then raise exception 'card'; end if;
  cost := public.card_value(r) * 20;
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
