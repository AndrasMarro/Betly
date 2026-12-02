# Phase 5 (v3.3.0): Sammelkarten – Schnittstelle

Grundlage: Konzept Abschnitt 4.3–4.5, Katalog `src/lib/cardSet1.ts` (86 Karten). Packs kosten Credits aus dem Server-Guthaben (Phase 4). Gewürfelt wird nur im Server.
Nicht in 3.3.0: Album-Belohnungen (`claim_album`), Serien-Pack, `friend_album`, Tausch, Markt.

## Seltenheit

| Client (`cardSet1.ts`) | SQL `rarity` | Zerlegen gibt | Herstellen kostet |
|---|---|---|---|
| common | 0 | 5 | 40 |
| uncommon | 1 | 20 | 160 |
| holo | 2 | 80 | 640 |
| ultra (Full-Art) | 3 | 400 | 3 200 |
| gold (Secret 081–086) | 4 | 2 000 | 16 000 |

## SQL (`supabase/migrations/009_cards.sql`)

- `cards (id text pk, series smallint, number smallint, rarity smallint 0..4, grp text, unique(series, number), check (number > 80) = (rarity = 4))`. Inserts für alle 86 Karten aus `cardSet1.ts` (id, no, rarity, group). `on conflict (id) do update`.
- `packs (id text pk, price integer, odds jsonb, sort smallint)`. odds = Liste von 5 Plätzen, jeder Platz `{"<rarity>": anteil}` mit Summe 1:
  - `basis` 2 500: `[{"0":1},{"0":1},{"0":1},{"1":0.9,"2":0.1},{"1":0.45,"2":0.40,"3":0.12,"4":0.03}]`
  - `sammler` 5 500: `[{"0":1},{"0":1},{"0":1},{"2":1},{"2":0.60,"3":0.32,"4":0.08}]`
- `inventory (user_id → auth.users cascade, card_id → cards, qty int check >= 0, locked int default 0 check 0..qty, pk(user_id, card_id))`.
- `dust (user_id pk → auth.users cascade, amount int default 0 check >= 0, pity smallint default 0)`.
- `pack_opens (id uuid pk default gen_random_uuid(), user_id → auth.users cascade, pack text, request_id uuid unique, cards jsonb, created_at default now())`, Index `(user_id, created_at)`.
- `ledger.reason`: Check um `'pack'` erweitern (Constraint ersetzen).
- RLS an: `cards`, `packs` lesen alle (anon + authenticated); `inventory`, `dust`, `pack_opens` lesen nur eigene Zeilen. Kein Insert/Update/Delete von aussen.
- Zufall: `uuid_send(gen_random_uuid())`, die ersten 4 Bytes als Zahl / 2^32 (kein pgcrypto nötig). Interne Hilfsfunktion, nicht für Clients freigegeben.
- Alle Funktionen `security definer`, `search_path = ''`, revoke von public/anon/authenticated, grant an authenticated. Fehler als `raise exception '<code>'`.

| Funktion | Rückgabe | Regeln |
|---|---|---|
| `open_pack(p_pack text, p_req uuid)` | `jsonb` `{"cards":[ids], "new":[bool], "balance":n, "pity":n, "dust":n}` | `login`; gleiche `p_req` schon da (eigener Benutzer) → dasselbe Ergebnis nochmal liefern, nichts buchen; Pack unbekannt → `pack`; Geldbörse `for update`, `balance < price` → `funds`; mehr als 20 Packs in der letzten Minute → `rate`. Pro Platz Stufe nach odds würfeln, dann Karte gleichverteilt aus `cards` dieser Stufe (Serie 1). Mitleid: `dust` `for update` (Zeile anlegen, falls fehlt); ist `pity >= 25`, wird der letzte Platz mindestens Stufe 3 (Gold mit seiner normalen Rate, sonst 3). Danach `pity := 0`, wenn das Pack eine Karte ≥ 3 hat, sonst `pity + 1`. `new[i]` = Benutzer hatte die Karte vorher nicht (qty 0 oder keine Zeile, Dubletten im selben Pack: nur die erste ist neu). Inventar hochzählen, Ledger `pack` −price mit `ref` = pack_opens.id |
| `disenchant(p_card text, p_n int)` | `int` neue Splitter | `p_n >= 1`; `qty − locked >= p_n` sonst `qty`; qty −p_n, dust + p_n × Wert |
| `disenchant_dupes(p_keep int)` | `int` neue Splitter | `p_keep` 1 oder 2; für jede Karte `n = greatest(0, qty − locked − p_keep)` zerlegen, alles in einer Transaktion |
| `craft(p_card text)` | `int` restliche Splitter | Karte unbekannt → `card`; dust < Kosten → `dust`; dust − Kosten, qty + 1 |

## Tests

- `tests/sql.test.ts`: 2 000 Basis-Packs (Guthaben per SQL erhöhen) → Common-Anteil der Plätze 1–3 = 100 %, Platz 4 Uncommon 90 % ± 3, Hit-Slot ± 3 Prozentpunkte, Gold 1–5 %; jedes Pack hat ≥ 1 Karte ≥ Uncommon; Mitleid: `pity` auf 25 setzen → Hit-Slot ≥ 3 und danach 0; zu wenig Guthaben → `funds`, nichts gebucht; gleiche `request_id` zweimal → ein Pack, eine Ledger-Zeile; Zerlegen mehr als vorhanden → `qty`; Herstellen ohne Splitter → `dust`; nach allem `sum(ledger.delta) = balance`; fremdes Inventar nicht lesbar.
- `tests/card-set1.test.ts`: die ids/Nummern/Stufen in `009_cards.sql` stimmen mit `CARD_SET_1` überein.

## Client

- `src/lib/cards.svelte.ts`: `collection = $state({ qty: Record<string, number>, dust, pity, loaded })`, `loadCollection()` (select `inventory`, `dust`), `openPack(pack): Promise<{cards: string[], isNew: boolean[]}>` (request_id per `crypto.randomUUID()`, danach `syncWallet()`), `disenchant`, `disenchantDupes`, `craft`. Fehler-Codes übersetzt per `say`.
- Seiten: `#/packs` (Pack-Laden: Basis und Sammler, Preis, offene Raten-Tabelle, Mitleids-Zähler «noch n Packs bis sicher Full-Art», Kaufen → Öffnen-Animation, Karten nacheinander aufdecken, «Neu»-Marke), `#/album` (Seiten pro Gruppe aus `CARD_GROUPS`, fehlende Karten als Schatten mit Nummer, Secret 081–086 erst nach Fund sichtbar, Anzahl-Marke, Fortschritt pro Seite und gesamt, Splitter-Anzeige, grosse Ansicht mit Zerlegen/Herstellen, Knopf «Alle Dubletten zerlegen»). Ohne Anmeldung: Hinweis statt Kaufen.
- Karten-Darstellung: `BetlyCard.svelte` wie in `CardsPreview.svelte` (`toCard`) wiederverwenden.
