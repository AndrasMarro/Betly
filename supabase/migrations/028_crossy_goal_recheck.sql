-- Betly: Crossy-Meister schwerer und zu Unrecht abgelehnte Läufe nachprüfen (v3.25.1). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.

-- 1. «Meister» in Retro Crossy Run (mit der exklusiven Karte) braucht jetzt 125 statt 100 Schritte.
update public.achievements set goal = 125 where id = 'crossy-score-3';

-- 2. Läufe, die nur abgelehnt wurden, weil der Prüfer die Spielversion (Git-Tag) damals nicht kannte, noch einmal prüfen.
--    Inzwischen gibt es die Tags; der Prüfer (verify-runs, alle 10 Min.) spielt sie nach und zählt sie, wenn sie stimmen.
--    Nur Läufe mit erhaltener Aufzeichnung (Aufzeichnungen werden nach 30 Tagen gelöscht).
update public.runs set status = 'pending', reason = null
  where status = 'rejected' and reason = 'old version' and replay is not null;

-- 3. Läufe aus einem Tab, der vor einem Release geöffnet war: die Aufzeichnung trägt die alte Version, der Server hatte die neue
--    eingetragen, und der Prüfer lehnte sie als «mismatch» ab. Der Prüfer spielt sie jetzt mit ihrer eigenen Version nach.
update public.runs set status = 'pending', reason = null
  where status = 'rejected' and reason = 'mismatch' and replay is not null;
