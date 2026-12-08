# Phase 7 (v3.5.0): Schwarzmarkt, Glücksgriff, Tagesaufgaben, Tauschmarken – Schnittstelle

Wunsch des Nutzers (2.12.2026): ein Schwarzmarkt mit seltenen und versteckten Karten im Wechsel, ein «Pick» mit täglicher Energie, und Tauschen nur selten (etwa 1× am Tag oder über Aufgaben). Der offene Spieler-Markt (alter Plan Phase 7) ist zurückgestellt: Der Schwarzmarkt verkauft nur vom Haus, so lassen sich keine Credits zwischen Konten schieben.
Eigene Namen (keine Begriffe anderer Spiele): **Schwarzmarkt**, **Glücksgriff**, **Energie**, **Tauschmarke**, **Tagesaufgaben**.

Tag = `(now() at time zone 'Europe/Zurich')::date`. Alles in `supabase/migrations/011_market.sql`, Stil wie 009/010 (security definer, `search_path = ''`, revoke/grant, `for update`, idempotent). Zufall: `public.card_rnd()` aus 009. Ledger-Grund `'market'` ergänzen (Constraint ersetzen wie in 009).

## Vorräte: Energie und Tauschmarken

- `dust` bekommt Spalten `energy smallint default 1`, `tokens smallint default 1`, `refill_day date`. Interne Funktion `card_refill(u)` (sperrt `dust` for update, legt Zeile an): ist `refill_day` < heute, dann `energy = least(3, energy + tage)`, `tokens = least(3, tokens + tage)` mit `tage = heute − refill_day` (beim ersten Mal 1), `refill_day = heute`. Alle Funktionen unten rufen sie zuerst auf.
- `my_supplies()` → `(energy, tokens, dust, pity, next_refill timestamptz)`.

## Tauschen nur mit Tauschmarke

`offer_trade` und `accept_trade` aus 010 per `create or replace` anpassen (Rest unverändert):
- `offer_trade`: Anbieter braucht `tokens >= 1` sonst Fehler `tokens` (wird noch nicht abgezogen).
- `accept_trade`: beide brauchen `tokens >= 1` sonst `tokens` (Handel bleibt offen); bei Erfolg beiden 1 abziehen. Sperrreihenfolge: Handel, dann `dust` beider Personen nach user_id, dann Inventar wie bisher. Die Grenze «20 Tausche pro Tag» entfällt (Marken begrenzen).

## Tagesaufgaben

3 Aufgaben pro Tag, für alle gleich, deterministisch aus dem Tag gewählt (z. B. `hashtext(heute::text)`), aus diesem Pool (Fortschritt aus Tabellen des heutigen Tages, Zürcher Zeit):

| id | Text DE / EN | Ziel | Quelle |
|---|---|---|---|
| `pack` | 1 Pack öffnen / Open 1 pack | 1 | `pack_opens` |
| `games3` | In 3 verschiedenen Spielen setzen / Bet in 3 different games | 3 | `ledger` reason stake, distinct game |
| `stake5k` | 5 000 Credits einsetzen / Bet 5,000 credits | 5000 | `ledger` stake, Summe −delta |
| `win2k` | 2 000 Credits gewinnen / Win 2,000 credits | 2000 | `ledger` payout, Summe |
| `bonus3` | 3× Bonus abholen / Claim the bonus 3× | 3 | `ledger` bonus |
| `run` | Einen Ranglisten-Lauf beenden / Finish a leaderboard run | 1 | `runs` mit Abschluss heute (Spalte prüfen) |
| `pick` | 1 Glücksgriff machen / Make 1 lucky pick | 1 | `lucky_picks` picked heute |

Belohnung: Aufgabe 1 und 2 des Tages je **1 Energie**, Aufgabe 3 **1 Tauschmarke** (Obergrenze 3 gilt auch hier, Überschuss verfällt; seit 031 zusätzlich je Aufgabe Credits, 500 bis 2000).
- `quest_claims (user_id → auth.users cascade, day date, quest text, pk(user_id, day, quest))`, RLS lesen eigene.
- `my_quests()` → `(quest text, goal int, progress int, reward text 'energy'|'token', claimed bool)` in Tagesreihenfolge.
- `claim_quest(p_quest text)` → `my_supplies`-Zeile; Fehler `quest` (nicht heute), `progress` (Ziel nicht erreicht), `claimed`.

## Glücksgriff

Pro Person ein Angebot aus 5 Karten, sichtbar. Ein Griff kostet 1 Energie: der Server zieht **zufällig** eine der 5 (die Wahl im Client ist nur Show), legt sie ins Inventar und erzeugt sofort ein neues Angebot.
- Angebot erzeugen: Platz 1–2 Common, Platz 3 Uncommon, Platz 4 Holo, Platz 5 nach Hit-Raten des Basis-Packs (`packs.odds` von `basis`, letzter Platz). Karten gleichverteilt aus der Stufe.
- `lucky_picks (id uuid pk, user_id → auth.users cascade, cards text[] (5), picked text, created_at, picked_at)`, höchstens eine offene (picked null) Zeile pro Person (partial unique index). RLS lesen eigene.
- `my_lucky()` → `(id, cards text[])` (legt das Angebot an, falls keins offen).
- `lucky_pick(p_id uuid, p_req uuid)` → `jsonb {card, slot, new, energy}`; Fehler `energy`, `offer` (nicht das eigene offene Angebot). Gleiche `p_req` doppelt → dasselbe Ergebnis (Spalte `request_id uuid unique`).

## Schwarzmarkt

Täglich neu um Mitternacht (Zürich), für alle gleich (deterministisch aus dem Tag). Jede Ware kann jede Person einmal pro Tag kaufen.
- `market_prices (rarity smallint pk, credits int, dust int)` mit Startwerten (Preise prüft der economist, sind per Update anpassbar):
  - 2 Holo: 15 000 Credits oder 560 Splitter
  - 3 Full-Art: 60 000 oder 2 800
  - 4 Gold/Secret: 250 000 oder 14 000
- Tagesangebot `market_today()` → `(slot smallint, kind text 'buy'|'swap', card_id text, rarity smallint, credits int, dust int, swap_rarity smallint, swap_n smallint, bought boolean)`:
  - Slot 1: Holo, Slot 2: Holo, Slot 3: Full-Art, Slot 4 «Geheimfach»: an jedem 3. Tag (Tageszahl seit 2026-01-01 mod 3 = 0) eine Gold/Secret-Karte, sonst Full-Art.
  - Slot 5 Tauschhandel (`swap`): eine Full-Art gegen 3 beliebige eigene Holo-Dubletten (`swap_rarity 2`, `swap_n 3`).
  - Karten gleichverteilt per deterministischem Zufall aus dem Tag (gleich für alle), Slots 1–4 ohne Doppel.
- `market_buys (user_id → auth.users cascade, day date, slot smallint, pk(user_id, day, slot))`, RLS eigene.
- `market_buy(p_slot int, p_pay text 'credits'|'dust')` → `jsonb {card, balance, dust}`; Fehler `slot`, `bought`, `funds`, `dust`. Credits: Geldbörse for update, Ledger `market` −Preis. Splitter: `dust` for update.
- `market_swap(p_slot int, p_cards text[])` → `jsonb {card}`; die genannten Karten müssen von Stufe `swap_rarity` sein, zusammen `swap_n` Stück, und je Karte muss danach mindestens 1 Exemplar frei bleiben (nur Dubletten, `qty − locked − n >= 1`); sonst `cards`. Sperren: `dust`, dann Inventar sortiert nach card_id.
- Secret-Karten (081–086), die die Person nicht hat, zeigt der Client im Schwarzmarkt verhüllt («???», nur Seltenheit Gold), Kauf ist trotzdem möglich.

## Tests (`tests/sql.test.ts`, Block «market (011)»)

Auffüllen: nach 2 Tagen (refill_day per SQL zurücksetzen) +2, nie über 3. Tauschen: ohne Marke `tokens` (Angebot und Annahme), Annahme zieht beiden 1 ab, misslungene Annahme zieht nichts ab. Aufgaben: Fortschritt aus Ledger, `progress` vor Ziel, zweites Abholen `claimed`, fremde Aufgabe `quest`, Belohnung kappt bei 3. Glücksgriff: ohne Energie `energy`, Griff legt genau eine der 5 Karten ins Inventar, neues Angebot entsteht, gleiche `p_req` → ein Griff; 2 000 Griffe → jede der 5 Positionen 20 % ± 3. Schwarzmarkt: gleiches Angebot für zwei Personen am selben Tag, anderes am nächsten Tag; Kauf zweimal → `bought`; zu wenig Credits/Splitter → nichts gebucht; Tauschhandel mit Nicht-Dubletten oder falscher Stufe → `cards`; nach allem `sum(ledger.delta) = balance`. RLS: fremde Zeilen nicht lesbar.

## Client

- `src/lib/market.svelte.ts`: `supplies`, `loadSupplies()`, `quests`, `loadQuests()`, `claimQuest`, `lucky`, `loadLucky()`, `luckyPick(slot)`, `market`, `loadMarket()`, `marketBuy(slot, pay)`, `marketSwap(slot, cards)`. Fehler-Codes per `say` (DE/EN). Nach Käufen `syncWallet()` und `loadCollection()`.
- Seiten:
  - `#/market` **Schwarzmarkt**: dunkle Hinterhof-Stimmung (eigener Look: Wellblech, Neonschild «Schwarzmarkt», Kreide-Preisschilder), 5 Waren, Countdown bis Mitternacht, Kauf mit Credits oder Splittern, Tauschhandel mit Auswahl der Dubletten.
  - `#/lucky` **Glücksgriff**: 5 Karten offen zeigen, «Mischen» → verdeckt gemischt, Spieler tippt eine, sie dreht sich um. Energie-Anzeige (⚡ n/3) und «nächste Energie in …».
  - Tagesaufgaben als Block auf `#/packs` (oder eigene kleine Leiste): 3 Aufgaben mit Fortschrittsbalken, «Abholen».
- Reiter-Leiste der Kartenseiten (Packs, Album, Tausch, Schwarzmarkt, Glücksgriff) einheitlich; Tauschseite zeigt Tauschmarken und den Fehler `tokens` verständlich («Keine Tauschmarke. Morgen gibt es eine neue, oder hol dir eine über die Tagesaufgaben.»).
