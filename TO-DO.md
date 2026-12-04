# To-Dos

Auch für andere Agenten (Codex, Antigravity …): erst `CLAUDE.md` lesen (Regeln, Struktur, Checks, Commit-Format). Punkte mit **[extern ok]** sind klar umrissen und ohne Datenbank- oder Rechnerzugriff machbar; Punkte mit **[Andras]** brauchen dich (Supabase, Browser, Geräte).

Offene Punkte, die noch nicht umgesetzt sind. Nach jedem Auftrag werden sie als Vorschläge genannt; Erledigtes wird gestrichen.

## Offen
- [ ] **[Andras]** Zerlegen-Übersicht im Album einmal echt durchlaufen lassen (Fortschritt, Splitter, Sammlung danach; nur mit Testdaten geprüft).
- [ ] **[Andras]** Karten-Detailansicht, Besitz-Abzeichen und gesperrten Tausch in Black Market, Wonder Pick und Showroom sowie Leertaste beim Pack-Öffnen angemeldet ausprobieren (nur auf einer Demo-Seite geprüft).
- [ ] **[Andras]** «Alle abholen» auf der Erfolge-Seite und die Erfolgsliste im Spiel (Popover, jetzt 480 px breit) mit echten abholbaren Erfolgen ausprobieren.
- [ ] **[Andras]** Crossy nach v3.26.3 einmal angemeldet spielen und prüfen, dass der Lauf vom Prüfer bestätigt wird (Strecke wird jetzt vorab geholt, Welt steht bis zum ersten Sprung).
- [ ] **[Andras]** Erfolgs-Karte abholen, aufdecken und schliessen am Desktop und Handy durchspielen (Fix v3.26.2 nur aus dem Code abgeleitet, Ablauf braucht Login).
- [ ] **[extern ok]** Typprüfung: drei alte Fehler in `JassSteps.svelte`, `PokerSteps.svelte`, `DrawSteps.svelte` (Snippet-Typ bei `scene`), nicht aus dieser Änderung.
- [ ] **[Andras]** Crossy-Vollbild im echten Browser-Vollbild und auf dem Handy ansehen (nur simuliert geprüft).
- [ ] **[Andras + extern]** Läufe schneller prüfen: Der Prüfer hängt am GitHub-Zeitplan («alle 10 Min.»), der in der Praxis selten läuft (am 3.12. ein einziger geplanter Lauf). Erfolge und Ranglisten kommen dadurch stundenlang zu spät. Idee: nach jedem abgeschlossenen Lauf per Datenbank-Webhook `repository_dispatch` auslösen (braucht ein GitHub-Token als Supabase-Secret) oder die Prüfung in eine Edge Function verlegen.
- [ ] **[extern ok, Migration: Andras]** Panzer-Abschüsse als Erfolg (z. B. 100 Panzer zerstören): der Server kennt nur Kampagnen-/Rush-Wertungen, keine Abschüsse. Bräuchte einen Abschuss-Zähler in der geprüften Wiederholung (`verify_run`).
- [ ] **[extern ok, Plan in docs]** Phase 9 (optional): Quartett-Duell mit eigenem Deck und Wochenturniere, siehe `docs/plan-ranglisten-karten.md`.
- [ ] **[Andras]** Arcade-Kisten: Lichtstrahlen ab Rarität 2, Schnell-Modus und reduzierte Bewegung noch nicht im Browser gesehen.
