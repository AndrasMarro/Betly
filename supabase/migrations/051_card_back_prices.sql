-- Betly: Kartenrücken nach Material gestaffelt (Kupfer günstig, Gold ~10x) + 3 neue Rücken. Mehrfach ausführen schadet nicht.
-- Bereits gekaufte Rücken bleiben im Besitz (owned_items wird nicht angefasst); der Kauf läuft weiter über buy_item (security definer, search_path = '').
insert into public.shop_items (id, kind, price, sort) values
  ('back-copper', 'cardback', 8000, 1), ('back-night', 'cardback', 12000, 2), ('back-silver', 'cardback', 20000, 3),
  ('back-obsidian', 'cardback', 35000, 4), ('back-rose', 'cardback', 50000, 5), ('back-gold', 'cardback', 80000, 6)
on conflict (id) do update set price = excluded.price, sort = excluded.sort, kind = excluded.kind;
