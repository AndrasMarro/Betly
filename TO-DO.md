# To-Dos

Auch für andere Agenten (Codex, Antigravity …): erst `CLAUDE.md` lesen (Regeln, Struktur, Checks, Commit-Format). Punkte mit **[extern ok]** sind klar umrissen und ohne Datenbank- oder Rechnerzugriff machbar; Punkte mit **[Andras]** brauchen dich (Supabase, Browser, Geräte).

Offene Punkte, die noch nicht umgesetzt sind. Nach jedem Auftrag werden sie als Vorschläge genannt; Erledigtes wird gestrichen.

## Offen
- [ ] **[Andras]** Läufe sofort prüfen: In der Datenbank steht noch der Platzhalter statt des Tokens. Im Supabase SQL Editor `select vault.update_secret((select id from vault.secrets where name = 'github_dispatch_token'), 'PASTE_YOUR_TOKEN_HERE');` mit dem echten Token ausführen (nie ins Repo oder in den Chat). Danach einen Crossy- oder Snake-Lauf spielen und unter GitHub → Actions prüfen, dass «Verify runs» sofort startet.
- [ ] **[Andras]** v3.35.0 angemeldet ansehen: Hold'em-Startauswahl, Versicherung mit J/N, Tagesbonus bei Wortjagd, Snake, Slot des Tages und Lotto.
- [ ] **[Andras]** v3.34.0 angemeldet ansehen: Tauschfrage bei vollem Speicher (Erfolge, Tagesaufgaben), Aufgaben-Felder, Erfolgsliste im Spiel bis unten scrollen, Zerlegen-Übersicht im Arsenal, Tagesspiel-Bonus nach einem Gewinn (Migration 034 ist ausgeführt).
- [ ] **[Andras]** Erfolg bei vollem Speicher abholen und Tagesaufgaben-Credits ansehen (Migration 031 ist ausgeführt).
- [ ] **[extern ok, Plan zuerst]** Bank mit Zinsen (Spielgeld anlegen, Zins pro Tag, Obergrenze gegen Ausnutzen) und Börse mit Anleihen/Aktien in Betly – vorher Konzept in `docs/` und Ökonomie-Rechnung (economist), dann Migration + UI.
- [ ] **[Andras]** Neue Kartensets (Serie 3 …): Motive, Raritäten, Packs; erstellt Andras selbst.
- [ ] **[Andras]** Wortjagd-Erfolgskarte `src/assets/cards/ach-words.webp` ist das falsche Motiv; das richtige Bild liegt weder im Repo noch in Downloads. Ersatz liefern (600 × 840 WebP, unter 60 KB). Das neue Bild liegt wahrscheinlich lokal auf dem Linux-Rechner.
- [ ] **[Andras]** Die 6 Replay-Spezial-Erfolge testen, Migration 032 ist ausgeführt (Crossy 15 Münzen, 2048 1024/2048, Tetris Vierer-Reihe, Tanks Boss & 100 Abschüsse).
- [ ] **[extern ok, Migration: Andras]** Übrige Casino-/Party-Feats (Roulette 0, Blackjack 21er/Double/Charlie, Hold'em Monster, Jass Stöck/Match, Durak Clean/Lawine, Wortjagd Octo, Schiffe, SLF, Kritzelpost, Tetris Versus) serverseitig begründen (brauchen eigene Server-Runden/Seed-Replays oder Room-Logs statt Client-State; bleiben solange über `032` deaktiviert).
- [ ] **[Andras]** Nach Einspielen von Migration 029 im Browser testen: Wortjagd-Erfolg (Tageswort), neue Spezial-Erfolge (`feat`/`multi`/`highwin`/`highstake`), freischaltbare Nametags im Shop anlegen, `CardZoom`-Top-Layer über Konto/Showcase und das Schliessen-X.
- [ ] **[Andras]** Überarbeitete Besitz-/Neu-Abzeichen (Black Market ohne Check, Showroom ohne Marker, dezentes `Neu`), Trade-Log (`Verlauf`-Tab, Kartenklick, Profilklick, Hover-`#Code` kopieren, direkter Freund-Tausch-Link) sowie den `Leertaste`-Hinweis im Pack-Öffnen prüfen.
- [ ] **[Andras]** Zerlegen-Übersicht im Album einmal echt durchlaufen lassen (Fortschritt, Splitter, Sammlung danach; nur mit Testdaten geprüft).
- [ ] **[Andras]** Crossy nach v3.26.3 einmal angemeldet spielen und prüfen, dass der Lauf vom Prüfer bestätigt wird.
- [ ] **[Andras]** «Alle abholen» auf der Erfolge-Seite und die Erfolgsliste im Spiel (Popover) mit echten abholbaren Erfolgen ausprobieren.
- [ ] **[Andras]** Erfolgs-Karte abholen, aufdecken und schliessen am Desktop und Handy durchspielen (Fix v3.26.2 nur aus dem Code abgeleitet, Ablauf braucht Login).
- [ ] **[Andras]** Waffen-Kisten (`Armory` / `CrateOpening`): neuen dunklen Hintergrund und flüssigere Canvas-Deckelanimation im Browser testen; für `arsenal` und `prototype` zusätzlich `scripts/blender/crates.py` (+ `crate_strip.py`) in Blender neu rendern (`ONLY = {'arsenal', 'prototype'}`), damit der alte weisse Boden/Schatten verschwindet wie bei der Feldkiste.
- [ ] **[Andras]** Arcade-Kisten (`Cases`): Lichtstrahlen ab Rarität 2, Schnell-Modus und reduzierte Bewegung noch nicht im Browser gesehen.
- [ ] **[Andras]** Crossy-Vollbild im echten Browser-Vollbild und auf dem Handy ansehen (nur simuliert geprüft).
- [ ] **[extern ok]** Typprüfung: drei Fehler in `JassSteps.svelte`, `PokerSteps.svelte`, `DrawSteps.svelte` (Snippet-Typ bei `scene`). Vermutlich weil `svelte-check` nicht im Projekt installiert ist und `npx` eigene Typen mitbringt; lokal installieren scheiterte an der TypeScript-Version.
- [ ] **[Andras]** Auf der Ranglisten-Seite am Wochenturnier teilnehmen und prüfen, Migration 033 ist ausgeführt (Anmeldung, Wertung, Auszahlung am Dienstag).
- [ ] **[Andras: Entscheid]** Phase 9.1/9.2 Quartett-Duell: Das Konzept (4.7) verlangt vier Werte je Karte, die Karten haben aber `power` und zwei Werte, deren Bedeutung je Gruppe wechselt (Orte, Ranglisten- und Erfolgs-Karten haben keine). Vorschlag: verglichen werden Kraft, Wert 1 und Wert 2; Karten ohne Werte nutzen die Kraft. Mischen und Werten auf dem Server, Bot ohne Einsatz, Einsatz nur gegen Menschen.
