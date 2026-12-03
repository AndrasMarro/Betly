-- Betly: 16 weitere exklusive Karten (v3.25.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Serie 2 wächst auf 27 Karten (Ultra). Vergabe über Spezial- bzw. Meister-Erfolge; doodle, ships, slf und lotto folgen mit der Ergebnis-Aufzeichnung (027).

insert into public.cards (id, series, number, rarity, grp) values
  ('ach-baccarat', 2, 12, 3, 'ach'), ('ach-threecard', 2, 13, 3, 'ach'), ('ach-keno', 2, 14, 3, 'ach'), ('ach-scratch', 2, 15, 3, 'ach'),
  ('ach-hop', 2, 16, 3, 'ach'), ('ach-crossy', 2, 17, 3, 'ach'), ('ach-g2048', 2, 18, 3, 'ach'), ('ach-tetris', 2, 19, 3, 'ach'),
  ('ach-snake', 2, 20, 3, 'ach'), ('ach-minesweeper', 2, 21, 3, 'ach'), ('ach-memory', 2, 22, 3, 'ach'), ('ach-words', 2, 23, 3, 'ach'),
  ('ach-lotto', 2, 24, 3, 'ach'), ('ach-ships', 2, 25, 3, 'ach'), ('ach-slf', 2, 26, 3, 'ach'), ('ach-doodle', 2, 27, 3, 'ach')
on conflict (id) do update set series = excluded.series, number = excluded.number, rarity = excluded.rarity, grp = excluded.grp;

update public.achievements a set card_id = m.card from (values
  ('baccarat-multi-12', 'ach-baccarat'), ('threecard-multi-41', 'ach-threecard'), ('keno-multi-80', 'ach-keno'), ('scratch-multi-100', 'ach-scratch'),
  ('hop-multi-200', 'ach-hop'), ('crossy-score-3', 'ach-crossy'), ('g2048-score-3', 'ach-g2048'), ('tetris-score-3', 'ach-tetris'),
  ('snake-score-3', 'ach-snake'), ('ms-medium-score-3', 'ach-minesweeper'), ('memory-16-normal-score-3', 'ach-memory'), ('words-daily-score-3', 'ach-words')
) m (id, card) where a.id = m.id;
