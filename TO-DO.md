# To-Dos

Auch für andere Agenten (Codex, Antigravity …): erst `CLAUDE.md` lesen (Regeln, Struktur, Checks, Commit-Format). Punkte mit **[extern ok]** sind klar umrissen und ohne Datenbank- oder Rechnerzugriff machbar; Punkte mit **[Andras]** brauchen dich (Supabase, Browser, Geräte).

Offene Punkte, die noch nicht umgesetzt sind. Nach jedem Auftrag werden sie als Vorschläge genannt; Erledigtes wird gestrichen.

## Offen
- [ ] **[Andras]** Neues Quartett-Duell angemeldet spielen: Decks bauen, Kampagne, erschöpfte Karten, Belohnungen und Boss-Pack, Schwierigkeit (nur simuliert abgestimmt), neue Tresor-Navigation.
- [ ] **[Andras]** Pappkameraden Endlos anspielen: Schwierigkeit, Erfolgsziele (10 und 25 Räume), Koop, 3D-Ansicht; der Lauf soll in der Rangliste erscheinen.
- [ ] **[Andras: Entscheid]** Kartenset Serie 3 (`docs/konzept-kartenset-3.md`): Bleiglas oder Risodruck, 42 Karten, und auf welchem Rechner mit welcher Grafikkarte erzeugt wird (der Windows-Rechner hat nur integrierte AMD-Grafik).
- [ ] **[Andras]** Läufe sofort prüfen (Token hinterlegt, Start aus der Datenbank geprüft): einmal Crossy oder Snake spielen und schauen, dass der Lauf nach etwa einer Minute bestätigt ist. Läuft der Token ab, ihn mit `vault.update_secret` ersetzen.
- [ ] **[Andras]** v3.35.0 angemeldet ansehen: Hold'em-Startauswahl, Versicherung mit J/N, Tagesbonus bei Wortjagd, Snake, Slot des Tages und Lotto.
- [ ] **[Andras]** v3.34.0 angemeldet ansehen: Tauschfrage bei vollem Speicher (Erfolge, Tagesaufgaben), Aufgaben-Felder, Erfolgsliste im Spiel bis unten scrollen, Zerlegen-Übersicht im Arsenal, Tagesspiel-Bonus nach einem Gewinn (Migration 034 ist ausgeführt).
- [ ] **[Andras]** Erfolg bei vollem Speicher abholen und Tagesaufgaben-Credits ansehen (Migration 031 ist ausgeführt).
- [ ] **[extern ok, Plan zuerst]** Bank mit Zinsen (Spielgeld anlegen, Zins pro Tag, Obergrenze gegen Ausnutzen) und Börse mit Anleihen/Aktien in Betly – vorher Konzept in `docs/` und Ökonomie-Rechnung (economist), dann Migration + UI.
- [ ] **[Andras]** Neue Kartensets (Serie 3 …): Motive, Raritäten, Packs; erstellt Andras selbst.
- [ ] **[Andras]** Die 6 Replay-Spezial-Erfolge testen, Migration 032 ist ausgeführt (Crossy 15 Münzen, 2048 1024/2048, Tetris Vierer-Reihe, Tanks Boss & 100 Abschüsse).
- [ ] **[Andras]** v3.50.0 angemeldet ansehen: Session-Feld bei den Slots, vor allem der erhaltene Bonus beim Slot des Tages (nur mit nachgestelltem Server geprüft).
- [ ] **[Andras]** v3.49.0 angemeldet ansehen: Spezial-Erfolge im Casino und in Party-Spielen (Meldung nach der Runde, Abholen unter «Erfolge»), auch einmal als Gast in einem Raum (Jass, Durak). Im Browser noch nicht gesehen: Blackjack mit 5 Karten, Hold'em, Wortjagd, Schiffe, Stadt Land Fluss, Kritzelpost, Tetris.
- [ ] **[Andras]** Nach Einspielen von Migration 029 im Browser testen: Wortjagd-Erfolg (Tageswort), neue Spezial-Erfolge (`feat`/`multi`/`highwin`/`highstake`), freischaltbare Nametags im Shop anlegen, `CardZoom`-Top-Layer über Konto/Showcase und das Schliessen-X.
- [ ] **[Andras]** Überarbeitete Besitz-/Neu-Abzeichen (Black Market ohne Check, Showroom ohne Marker, dezentes `Neu`), Trade-Log (`Verlauf`-Tab, Kartenklick, Profilklick, Hover-`#Code` kopieren, direkter Freund-Tausch-Link) sowie den `Leertaste`-Hinweis im Pack-Öffnen prüfen.
- [ ] **[Andras]** Zerlegen-Übersicht im Album einmal echt durchlaufen lassen (Fortschritt, Splitter, Sammlung danach; nur mit Testdaten geprüft).
- [ ] **[Andras]** Crossy nach v3.26.3 einmal angemeldet spielen und prüfen, dass der Lauf vom Prüfer bestätigt wird.
- [ ] **[Andras]** «Alle abholen» auf der Erfolge-Seite und die Erfolgsliste im Spiel (Popover) mit echten abholbaren Erfolgen ausprobieren.
- [ ] **[Andras]** Erfolgs-Karte abholen, aufdecken und schliessen am Desktop und Handy durchspielen (Fix v3.26.2 nur aus dem Code abgeleitet, Ablauf braucht Login).
- [ ] **[Andras]** Arcade-Kisten (`Cases`): Lichtstrahlen ab Rarität 2, Schnell-Modus und reduzierte Bewegung noch nicht im Browser gesehen.
- [ ] **[Andras]** Crossy-Vollbild im echten Browser-Vollbild und auf dem Handy ansehen (nur simuliert geprüft).
- [ ] **[Andras]** Auf der Ranglisten-Seite am Wochenturnier teilnehmen und prüfen, Migration 033 ist ausgeführt (Anmeldung, Wertung, Auszahlung am Dienstag).

- Angemeldet prüfen (v3.41.0): Wonder Pick (6 Angebote, Spitzen-Angebot kostet 4, Quelle Freund/Spieler), Kiste öffnen bis zur Walze mit fliegendem Schlüssel, Erfolgskarten-Hinweis mit Erfolgsname.


- v3.47.0 angemeldet prüfen: Tagesaufgaben und Bonus abholen, neue Kartenrücken kaufen, Tausch-Suchleiste, Duell-Ende. Schwierigkeit beobachten: simuliert mit 50 Packs gewinnt man Stufe 11 zu 58–71 %, Stufe 12 zu 15–61 % (je nach Spielweise), das Tagesturnier zu 18–36 %.
- Duell 2.0 angemeldet prüfen: Deck bauen, Kampagne mit Doppel, Turnier bis zum Ende, Platz 5 kaufen.
- v3.48.0 angemeldet prüfen: Tagesturnier spielen (Partien starteten bis v3.47.0 nicht), Preis für den ersten Sieg, Spieler-Turnier mit mindestens zwei Konten (Anmelden, Partie gegen einen Spieler mit Uhr, Abholen), neues Tutorial. Die Partie Spieler gegen Spieler im Turnier ist nur per SQL-Test geprüft, nicht im Browser.
