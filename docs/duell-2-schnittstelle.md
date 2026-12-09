# Duell 2.0: Schnittstelle Server ↔ Seite (Migrationen 045, 046)

Regeln (gilt für Kampagne, Freundes-Duell und Turnier):
- **Deck-Budget 18.** Kosten pro Karte nach Seltenheit: common 1, uncommon 2, holo 3, ultra/Full-Art 4, gold 5. Exklusive Erfolgskarten (id `ach-*`) kosten 5. Ein Deck hat 6 verschiedene eigene Karten.
- **Doppel-Marke statt Trumpf.** Nur der Angreifer setzt sie, nur in Runde 4 oder 5, einmal pro Seite. Eine gedoppelte Runde zählt 2 Punkte. Im Bot-Duell greift der Spieler in den ungeraden Runden an (also R5), der Bot in den geraden (R4). Der Bot doppelt in R4, wenn sein Angriffswert inklusive edge ≥ 70 ist.
- **Gleichstand nach Punkten:** Es gewinnt, wer die grössere Summe der Wertvorsprünge (a − b) seiner gewonnenen Runden hat; eine gedoppelte Runde zählt doppelt. Ist auch das gleich, gilt das als Niederlage im Bot-Duell und als Rückzahlung im Freundes-Duell.
- **Deck-Pause:** Ein Deck (Slot 1–5) ruht 15 Minuten nach jedem beendeten Kampagnen-Duell, egal ob gewonnen oder verloren. Im Turnier ruht es nach dem Ausscheiden oder dem Turniersieg. Das Leihdeck (Slot 0) ruht nie. Die Kartenerschöpfung (`duel_tired`) entfällt.
- **Deck-Plätze:** 2 offen. Platz 3 kommt mit dem Sieg in Stufe 4, Platz 4 mit dem Sieg in Stufe 8. Platz 5 kostet 25 000 Credits (`duel_buy_slot`, Ledger-Grund `shop`).
- **Kampagne:** Stufen 10–12 mit neuen Bot-Decks (Kosten 18). edge: Stufe 11 = 3, Stufe 12 = 5, Werte siehe `docs/konzept-duell-2.md` bzw. der Economist-Bericht in der Migration.

## `duel_state()` → jsonb
```
{
  decks:  [{ slot, name, cards: text[], cost: int, rest_until: timestamptz|null }],
  slots:  { open: int, unlock: { "3": 4, "4": 8 }, price: 25000, bought: bool },
  budget: 18,
  cleared: int[], stages: [ {n, name_de, name_en, field, skill, edge, bot, credits, shards, pack} ], loan: text[],
  duel: null | {
    kind: 'campaign' | 'cup', stage, field, edge, loan, deck, hand, round,
    attack: 'me' | 'bot', value: int|null,           // Angriffswert des Bots, wenn er angreift
    bot_double: bool,                                // der Bot hat diese Runde gedoppelt (nur sichtbar, wenn er angreift)
    can_double: bool,                                // ich darf in dieser Runde doppeln
    score: [mine, theirs], margin: [mine, theirs],
    status: 'open' | 'won' | 'lost',
    last: { mine, bot, value, a, b, won: 'me'|'bot'|null, double: bool } | null,
    reward: {...} | null
  }
}
```
Fehler (raise): `login`, `deck`, `budget`, `slot`, `rest`, `stage`, `locked`, `duel`, `card`, `value`, `double`, `funds`, `done`.

## RPCs
- `duel_save_deck(p_slot int, p_name text, p_cards text[])`: `slot` (Platz nicht offen), `budget`, `deck`.
- `duel_buy_slot()` → `{ open, balance }`; `funds`, `done`.
- `duel_start(p_stage int, p_slot int)` → `duel_state`; `rest`, `budget`, `slot`, `locked`.
- `duel_play(p_card text, p_value int, p_double boolean default false)` → `duel_state`; `double` (nicht erlaubt).
- `fd_play(p_id uuid, p_card text, p_value int, p_double boolean default false)`: gleiche Doppel-Regel. Im Freundes-Duell greift A in den ungeraden Runden an (also R5), B in den geraden (R4). Der Verteidiger sieht, ob gedoppelt wurde (`fd_view` → `double: bool`). `fd_view` liefert zusätzlich `margin: [a, b]`.

## Bot-Tagesturnier (046)
- Ein Turnier pro Spieler und Tag (Tag nach `card_day()`). 8er-Bracket mit dem Spieler und 7 Bots. Die Bots haben Namen, ein Deck mit Kosten ≤ 18 aus Serie 1, skill und edge. Sie werden pro Tag deterministisch für alle gleich erzeugt, ihre Stärke steigt mit der Bracket-Hälfte bzw. der Runde.
- Startgeld 1 000 Credits (Ledger `duel`). Preise: Sieger 5 000, Finalist 2 000, Halbfinal 1 000.
- Runde 1 (Viertelfinal), 2 (Halbfinal), 3 (Final). Der Spieler spielt seine Partie als normales Duell (`duels`-Zeile mit `kind = 'cup'`) über `duel_play`. Die übrigen Partien Bot gegen Bot simuliert der Server beim Abschluss jeder Runde deterministisch. Nach einer Niederlage ist das Turnier für den Spieler vorbei.
- `cup_state()` → `{ day, fee: 1000, prizes: {win:5000, final:2000, semi:1000}, entry: null | { slot, round, status: 'playing'|'out'|'won', prize, bracket: [ {name, me: bool, cost} ×8 ], results: [[w0,w1,w2,w3],[w0,w1],[w0]] } }`. `results` sind Indizes der Sieger je Runde, so weit gespielt.
- `cup_enter(p_slot int)` → `cup_state`; `done` (heute schon), `funds`, `rest`, `budget`, `duel` (ein anderes Duell läuft).
- `cup_next()` → startet die nächste eigene Partie als `duel` (`kind: 'cup'`) und gibt `duel_state` zurück; `duel`, `done`.
