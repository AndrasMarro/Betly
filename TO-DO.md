# To-Dos

Auch für andere Agenten (Codex, Antigravity …): erst `CLAUDE.md` lesen (Regeln, Struktur, Checks, Commit-Format). Punkte mit **[extern ok]** sind klar umrissen und ohne Datenbank- oder Rechnerzugriff machbar; Punkte mit **[Andras]** brauchen dich (Supabase, Browser, Geräte).

Offene Punkte, die noch nicht umgesetzt sind. Nach jedem Auftrag werden sie als Vorschläge genannt; Erledigtes wird gestrichen.

## Offen
- [ ] **[Andras]** Migration `031_claim_overflow_quests_lotto.sql` im SQL Editor ausführen, danach Erfolg bei vollem Speicher abholen und Tagesaufgaben-Credits ansehen.
- [ ] **[extern ok, Plan zuerst]** Bank mit Zinsen (Spielgeld anlegen, Zins pro Tag, Obergrenze gegen Ausnutzen) und Börse mit Anleihen/Aktien in Betly – vorher Konzept in `docs/` und Ökonomie-Rechnung (economist), dann Migration + UI.
- [ ] **[extern ok]** Neue Kartensets (Serie 3 …): Motive, Raritäten, Packs; Bilder-Pipeline wie Serie 1.
- [ ] **[Andras] DRINGEND** Migration `030_feats_server_only.sql` im SQL Editor ausführen, **falls 029 schon lief** (sperrt `record_feat`, sonst kann sich jedes Konto Spezial-Erfolge samt Credits/Titeln selbst freischalten). Danach bzw. sonst `029_special_achievements_titles_profiles.sql` (jetzt ohne Freigabe von `record_feat`) und dann 030 ausführen.
- [ ] **[extern ok, Migration: Andras]** Spezial-Erfolge (`kind 'feat'`, z. B. Natürlicher 21er, Monsterblatt, 100 Panzer-Abschüsse) serverseitig begründen: aus `ledger`/Server-Spielzustand bzw. geprüften Läufen (Abschuss-Zähler in der Replay-Prüfung), nicht per Client-Meldung. Bis dahin sind sie nicht erreichbar.
- [ ] **[Andras]** Nach Einspielen von Migration 029 im Browser testen: Wortjagd-Erfolg (Tageswort), neue Spezial-Erfolge (`feat`/`multi`/`highwin`/`highstake`), freischaltbare Nametags im Shop anlegen, `CardZoom`-Top-Layer über Konto/Showcase und das Schliessen-X.
- [ ] **[Andras]** Überarbeitete Besitz-/Neu-Abzeichen (Black Market ohne Check, Showroom ohne Marker, dezentes `Neu`), Trade-Log (`Verlauf`-Tab, Kartenklick, Profilklick, Hover-`#Code` kopieren, direkter Freund-Tausch-Link) sowie den `Leertaste`-Hinweis im Pack-Öffnen prüfen.
- [ ] **[Andras]** Zerlegen-Übersicht im Album einmal echt durchlaufen lassen (Fortschritt, Splitter, Sammlung danach; nur mit Testdaten geprüft).
- [ ] **[Andras]** Crossy nach v3.26.3 einmal angemeldet spielen und prüfen, dass der Lauf vom Prüfer bestätigt wird.
- [ ] **[Andras]** «Alle abholen» auf der Erfolge-Seite und die Erfolgsliste im Spiel (Popover) mit echten abholbaren Erfolgen ausprobieren.
- [ ] **[Andras]** Erfolgs-Karte abholen, aufdecken und schliessen am Desktop und Handy durchspielen (Fix v3.26.2 nur aus dem Code abgeleitet, Ablauf braucht Login).
- [ ] **[Andras]** Waffen-Kisten (`Armory` / `CrateOpening`): neuen dunklen Hintergrund und flüssigere Canvas-Deckelanimation im Browser testen; für `arsenal` und `prototype` zusätzlich `scripts/blender/crates.py` (+ `crate_strip.py`) in Blender neu rendern (`ONLY = {'arsenal', 'prototype'}`), damit der alte weisse Boden/Schatten verschwindet wie bei der Feldkiste.
- [ ] **[Andras]** Arcade-Kisten (`Cases`): Lichtstrahlen ab Rarität 2, Schnell-Modus und reduzierte Bewegung noch nicht im Browser gesehen.
- [ ] **[Andras]** Crossy-Vollbild im echten Browser-Vollbild und auf dem Handy ansehen (nur simuliert geprüft).
- [ ] **[extern ok]** Typprüfung: drei alte Fehler in `JassSteps.svelte`, `PokerSteps.svelte`, `DrawSteps.svelte` (Snippet-Typ bei `scene`), nicht aus dieser Änderung.
- [ ] **[Andras + extern]** Läufe schneller prüfen: Der Prüfer hängt am GitHub-Zeitplan («alle 10 Min.»), der in der Praxis selten läuft (am 3.12. ein einziger geplanter Lauf). Erfolge und Ranglisten kommen dadurch stundenlang zu spät. Idee: nach jedem abgeschlossenen Lauf per Datenbank-Webhook `repository_dispatch` auslösen (braucht ein GitHub-Token als Supabase-Secret) oder die Prüfung in eine Edge Function verlegen.
- [ ] **[extern ok, Plan in docs]** Phase 9 (optional): Quartett-Duell mit eigenem Deck und Wochenturniere, siehe `docs/plan-ranglisten-karten.md`.
