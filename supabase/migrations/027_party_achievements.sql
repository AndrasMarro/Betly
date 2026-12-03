-- Betly: Erfolge für Schiffe versenken, Stadt-Land-Fluss, Kritzelpost und Lotto-Runde (v3.25.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Diese Partien buchen Einsatz und Auszahlung schon im Ledger (bet/pay mit Spiel-id); ach_progress (025) zählt Siege und Serien daraus wie bei Jass und Durak.
-- Sieg = Auszahlung mindestens 1,5-facher Einsatz. Gezählt werden nur Partien mit Einsatz.

-- Stufe 1/2: Serie und Siege wie Jass/Durak (021); Lotto ohne Serie (Gewinn nur etwa jede 18. Runde)
insert into public.achievements (id, game, kind, goal, tier, reward, name_de, name_en, sort)
select t.game || '-' || t.kind || '-' || t.goal, t.game, t.kind, t.goal, t.tier, t.reward, t.de, t.en, t.sort
from (values
  ('ships', 'streak', 2, 1, 30, 'Glückssträhne', 'Lucky Streak', 11), ('ships', 'streak', 3, 2, 80, 'Siegesserie', 'Hot Streak', 12),
  ('ships', 'wins', 5, 1, 20, 'Siegertyp', 'Winner', 15), ('ships', 'wins', 25, 2, 60, 'Champion', 'Champion', 16),
  ('slf', 'streak', 2, 1, 30, 'Glückssträhne', 'Lucky Streak', 11), ('slf', 'streak', 3, 2, 80, 'Siegesserie', 'Hot Streak', 12),
  ('slf', 'wins', 5, 1, 20, 'Siegertyp', 'Winner', 15), ('slf', 'wins', 25, 2, 60, 'Champion', 'Champion', 16),
  ('doodle', 'streak', 2, 1, 30, 'Glückssträhne', 'Lucky Streak', 11), ('doodle', 'streak', 3, 2, 80, 'Siegesserie', 'Hot Streak', 12),
  ('doodle', 'wins', 5, 1, 20, 'Siegertyp', 'Winner', 15), ('doodle', 'wins', 25, 2, 60, 'Champion', 'Champion', 16),
  ('lotto', 'wins', 3, 1, 20, 'Glückspilz', 'Lucky One', 15), ('lotto', 'wins', 10, 2, 60, 'Stammspieler', 'Regular', 16)
) t (game, kind, goal, tier, reward, de, en, sort)
where exists (select 1 from public.games g where g.id = t.game)
on conflict (id) do update set game = excluded.game, kind = excluded.kind, goal = excluded.goal, tier = excluded.tier,
  reward = excluded.reward, name_de = excluded.name_de, name_en = excluded.name_en, sort = excluded.sort;
update public.achievements set extra = 1, extra_kind = 'tokens' where kind = 'wins' and tier = 2 and game in ('ships', 'slf', 'doodle', 'lotto');

-- Stufe 3: Spezial-Erfolge mit exklusiver Karte (wie 025). Lotto ×80 = vier Richtige auf einem einzelnen Schein.
insert into public.achievements (id, game, kind, goal, tier, reward, reward_kind, extra, extra_kind, card_id, name_de, name_en, sort)
select t.game || '-' || t.kind || '-' || t.goal, t.game, t.kind, t.goal, 3, 15000, 'credits', 1, t.ek, t.card, t.de, t.en, 20
from (values
  ('ships', 'streak', 6, 'tokens', 'ach-ships', 'Flottenadmiral', 'Fleet Admiral'),
  ('slf', 'streak', 6, 'energy', 'ach-slf', 'Wandelndes Lexikon', 'Walking Lexicon'),
  ('doodle', 'streak', 6, 'tokens', 'ach-doodle', 'Meisterzeichner', 'Master Sketcher'),
  ('lotto', 'multi', 80, 'energy', 'ach-lotto', 'Vierer im Lotto', 'Four of Six')
) t (game, kind, goal, ek, card, de, en)
where exists (select 1 from public.games g where g.id = t.game)
on conflict (id) do update set kind = excluded.kind, goal = excluded.goal, tier = excluded.tier, reward = excluded.reward, reward_kind = excluded.reward_kind,
  extra = excluded.extra, extra_kind = excluded.extra_kind, card_id = excluded.card_id, name_de = excluded.name_de, name_en = excluded.name_en, sort = excluded.sort;
