-- Betly 052: Stufen 11 und 12 nach 050 neu abgestimmt. Ihre Bots spielten fast nur Ranglisten- und Orts-Karten; seit diese drei echte Werte haben, waren die
-- Endstufen fast geschenkt. Neue Decks (Kosten je 18), Simulation mit 50 geöffneten Packs: Stufe 11 rund 60 %, Stufe 12 rund 25 % Siege (wie beim Duell-2.0-Konzept).
-- Nach 050 einspielen. Mehrfach ausführen schadet nicht. Laufende Duelle behalten ihr Bot-Deck.
update public.duel_stages set edge = 3, bot = array['slot-seven', 'slot-swirl', 'slot-crown', 'slot-comet', 'tank-boss', 'doodle-monster'] where n = 11;
update public.duel_stages set edge = 7, bot = array['slot-swirl', 'tank-battle', 'card-dealer-hand', 'tank-boss', 'tank-commander', 'tank-hunter'] where n = 12;
