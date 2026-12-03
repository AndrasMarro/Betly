# To-Dos

Offene Punkte, die noch nicht umgesetzt sind. Nach jedem Auftrag werden sie als Vorschläge genannt; Erledigtes wird gestrichen.

## Offen
- [ ] Typprüfung: drei alte Fehler in `JassSteps.svelte`, `PokerSteps.svelte`, `DrawSteps.svelte` (Snippet-Typ bei `scene`), nicht aus dieser Änderung.
- [ ] Crossy-Vollbild im echten Browser-Vollbild und auf dem Handy ansehen (nur simuliert geprüft).
- [ ] **Du:** Migration `supabase/migrations/028_crossy_goal_recheck.sql` im Supabase SQL Editor ausführen (Crossy-Meister 125 Schritte, zu Unrecht abgelehnte Läufe neu prüfen). Danach prüft der Prüfer beim nächsten Lauf nach.
- [ ] Läufe schneller prüfen: Der Prüfer hängt am GitHub-Zeitplan («alle 10 Min.»), der in der Praxis selten läuft (am 3.12. ein einziger geplanter Lauf). Erfolge und Ranglisten kommen dadurch stundenlang zu spät. Idee: nach jedem abgeschlossenen Lauf per Datenbank-Webhook `repository_dispatch` auslösen (braucht ein GitHub-Token als Supabase-Secret) oder die Prüfung in eine Edge Function verlegen.
- [ ] Panzer-Abschüsse als Erfolg (z. B. 100 Panzer zerstören): der Server kennt nur Kampagnen-/Rush-Wertungen, keine Abschüsse. Bräuchte einen Abschuss-Zähler in der geprüften Wiederholung (`verify_run`).
- [ ] Phase 9 (optional): Quartett-Duell mit eigenem Deck und Wochenturniere, siehe `docs/plan-ranglisten-karten.md`.
- [ ] Arcade-Kisten: Lichtstrahlen ab Rarität 2, Schnell-Modus und reduzierte Bewegung noch nicht im Browser gesehen.
