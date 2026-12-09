# Quartett-Duell 2.0: Vorschlag

Stand heute (Migration 039/040):
- Deck aus 6 Karten, 6 Runden.
- Der Angreifer wählt einen Wert, der höhere Wert gewinnt die Runde.
- Boni: Gruppe +6, Feld +10, Trumpf +15 einmal pro Duell.
- Die Karte des Verlierers ist 30 Minuten erschöpft.

Schwächen: Meist gewinnt einfach die stärkere Karte. Viel Taktik bleibt nicht. Die Boni sind unsichtbar, und der Ablauf ist trocken.

Ziel: mehr Entscheidungen pro Runde, faire Decks, klar lesbar, spannender Ablauf. Alles läuft weiter auf dem Server.

## 1. Balance: Deck-Budget
- Jede Karte kostet Punkte nach Seltenheit: Common 1, Uncommon 2, Holo 3, Full-Art 4, Gold 5.
- Ein Deck darf höchstens **18 Punkte** haben (Zahl wird per Simulation festgelegt).
- Wer nur Gold spielt, hat damit nur 3 starke Karten statt 6. Schwache Karten werden wichtig.
- Der Deck-Editor zeigt das Budget als Leiste an.

## 2. Taktik: drei kleine Regeln statt vieler
- **Doppel-Marke (1× pro Duell):** Wer angreift, kann die Runde verdeckt verdoppeln, sie zählt dann 2 Punkte. Der Verteidiger sieht nur, dass gedoppelt wurde. Das ersetzt den Trumpf +15, der heute einfach die Runde kauft.
- **Gleichstand geht in den Topf:** Endet eine Runde unentschieden, wandert ihr Punkt in die nächste Runde. Das macht Bluffs mit mittleren Karten interessant.
- **Gruppen-Fähigkeiten statt pauschal +6:** Drei Karten einer Gruppe geben eine einfache Fähigkeit statt einer Zahl, z. B.:
  - Panzer: «Durchbruch», ein Sieg mit Vorsprung ≥ 15 zählt +1.
  - Arcade: «Wiederholung», 1× eine verlorene Karte zurück auf die Hand.
  - Karten/Casino: «Blick», 1× den gewählten Wert des Gegners vorher sehen.
  - Kritzel: «Tausch», 1× den Wert nach dem Aufdecken wechseln.
  - Pro Gruppe eine Fähigkeit, angezeigt als Symbol auf der Karte.

Die Fähigkeiten sind der grösste Umbau. Machbar ist auch nur 1 und 2 zuerst.

## 3. Ablauf und Spannung
- Beide Karten werden gleichzeitig mit kurzer Spannungspause aufgedeckt. Die Zahlen zählen hoch, der Sieger-Wert leuchtet.
- Punktestand als grosse Anzeige mit 6 Rundenfeldern; der Topf und die Doppel-Marke sind sichtbar.
- Klang beim Aufdecken, Sieg und Niederlage (vorhandene sfx).
- Gegen Bots ein «denkt…»-Moment von etwa 0,6 s.

## 4. Verständlich
- Jede Handkarte zeigt die **endgültige** Zahl pro Wert, Boni als kleine Chips («Feld +10»).
- Kurzes 3-Schritt-Tutorial beim ersten Duell; im Guide ein eigener Abschnitt mit Beispielrunde.
- Erschöpfung: **10 Minuten** statt 30, mit Countdown auf der Karte.

## Umsetzung (Phasen)
1. Economist simuliert Budget, Doppel und Topf gegen die heutigen Bot-Stufen und schlägt Zahlen vor.
2. Migration 045: Budget, Doppel statt Trumpf, Topf, 10 Minuten Erschöpfung, mit SQL-Tests. Kampagne und Freundes-Duell bekommen dieselben Regeln.
3. UI: Deck-Editor mit Budget, Aufdeck-Animation, Anzeige, Tutorial, Guide.
4. Optional: Gruppen-Fähigkeiten als eigene Phase.

## Ergebnis der Simulation (Economist, 2026-12-09)
- **Heute:** Die Stärke entscheidet fast alles. Bei mittlerem Stärke-Abstand gewinnt die stärkere Seite zu 91 %, ein Top-Gold-Deck gegen ein Durchschnittsdeck zu 100 %. Etwa 9 % der Duelle enden 3:3, bei ausgeglichenen Decks 18 bis 22 %. Das ist der grösste Spannungskiller.
- **Budget 18** (Common 1, Uncommon 2, Holo 3, Full-Art 4, Gold 5, Exklusivkarten 5): Höchstens 3 Gold plus 3 Common, und dieses Deck ist nur Mittelfeld. Das beste 18er-Deck schlägt ein Top-6 aus 60 Packs nur noch zu 60 %. Ab etwa 20 Packs bindet das Budget fast jeden.
- **Doppel-Marke nur in Runde 4 und 5** (je Seite einmal, Runde 6 nie): Die stärkere Seite gewinnt so oft wie bisher, es gibt 3 bis 4 Punkte weniger Gleichstände, und Wenden nach Runde 4 verdoppeln sich (5 % → 11 %).
- **Topf streichen:** Er bringt mehr Gleichstände.
- **Gleichstand 3:3:** Es gewinnt, wer die grössere Summe der Wertvorsprünge seiner gewonnenen Runden hat (noch nicht simuliert).
- **Kampagne:** Die Bots 10 bis 12 bekommen Decks mit Kosten 18, edge 3 bzw. 5. Der Bot doppelt in Runde 4 ab Wert 70. Die Stufen bleiben lösbar und werden steigend schwer (Stufe 12 mit 50 Packs etwa 28 %, mit 120 Packs etwa 57 %).
- **Erschöpfung 10 Minuten:** unbedenklich, weil die Belohnung nur beim ersten Sieg kommt.
