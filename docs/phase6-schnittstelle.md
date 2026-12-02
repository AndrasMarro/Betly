# Phase 6 (v3.4.0): Direkt-Tausch – Schnittstelle

Karte gegen Karte unter Freunden (Konzept 4.6). Keine Credits im Tausch. Grundlage: `009_cards.sql` (`inventory.locked` reserviert Karten), Freunde aus `006_social.sql`.

**Schutz gegen Farm-Konten** (Nachrechnung Phase 5): Tauschen dürfen nur Google-Konten (`profiles.guest = false`), die seit mindestens 7 Tagen bestehen (`profiles.created_at`), nicht gesperrt sind, und das für beide Seiten. Höchstens 10 offene Angebote pro Anbieter, höchstens 20 abgeschlossene Tauschgeschäfte pro Person und Tag.

## SQL (`supabase/migrations/010_trades.sql`)

- `trades (id uuid pk default gen_random_uuid(), from_user → profiles cascade, to_user → profiles cascade, give jsonb, take jsonb, status text default 'open' check in ('open','done','declined','cancelled','expired'), request_id uuid unique, created_at default now(), expires_at default now() + 3 days, done_at timestamptz)`, `check (from_user <> to_user)`, Index `(to_user, status)` und `(from_user, status)`.
  - `give`/`take`: `[{"card": "<id>", "qty": n}]`, je 0–5 Positionen, `qty` 1–10, jede Karte höchstens einmal pro Liste, beide zusammen mindestens 1 Position, Karten müssen in `cards` stehen.
- RLS an, lesen nur, wenn `auth.uid()` in (from_user, to_user). Kein Schreiben von aussen.
- Hilfsfunktion `trade_ok(uid)` (intern): Profil vorhanden, nicht guest, nicht banned, `created_at <= now() - 7 days`.
- Alle Funktionen `security definer`, `search_path = ''`, revoke von public/anon/authenticated, grant an authenticated. Fehler als `raise exception '<code>'`.
- **Sperren immer in fester Reihenfolge:** Handel (`for update`), dann die `inventory`-Zeilen beider Personen sortiert nach `(user_id, card_id)` mit einem einzigen `select … order by user_id, card_id for update`.

| Funktion | Rückgabe | Regeln |
|---|---|---|
| `offer_trade(p_to uuid, p_give jsonb, p_take jsonb)` | `uuid` | `login`; `p_to` = eigene id → `self`; keine angenommene Freundschaft → `friend`; `trade_ok` für beide sonst `account`; Listen ungültig → `items`; mehr als 10 offene eigene Angebote → `limit`; `give` beim Anbieter reservieren: `qty − locked >= n` sonst `qty`, dann `locked += n` |
| `accept_trade(p_id uuid, p_req uuid)` | `text` Status | `login`; Handel sperren; nicht Empfänger → `trade`; gleiche `p_req` hat diesen Handel schon abgeschlossen → `'done'` zurück, nichts tun; `status <> 'open'` → `state`; abgelaufen → auf `expired` setzen, Reservierung freigeben, Fehler `expired`; `trade_ok` für beide sonst `account`; 20 abgeschlossene am Tag (einer der beiden) → `limit`; Inventar beider sperren (Reihenfolge oben); Anbieter hat `give` noch reserviert (`locked >= n`, `qty >= n`), Empfänger hat `take` frei (`qty − locked >= n`) sonst `qty` (nichts verschoben); verschieben: Anbieter `qty −= n, locked −= n`, Empfänger `qty += n` (Zeile anlegen falls fehlt); umgekehrt für `take`; `status = 'done'`, `request_id = p_req`, `done_at = now()` |
| `decline_trade(p_id uuid)` | void | nur Empfänger, nur `open` → `declined`, Reservierung frei |
| `cancel_trade(p_id uuid)` | void | nur Anbieter, nur `open` → `cancelled`, Reservierung frei |
| `my_trades()` | `table (id, dir text 'in'/'out', other uuid, other_name text, other_code text, give jsonb, take jsonb, status, created_at, expires_at)` | eigene Handel der letzten 14 Tage, neueste zuerst |
| `friend_album(p_friend uuid)` | `table (card_id text, qty int, free int)` | nur bei angenommener Freundschaft, sonst `friend`; `free = qty − locked`; nur Zeilen mit qty > 0 |
| `trade_status()` | `table (ok boolean, reason text)` | für die UI: kann ich tauschen? reason `guest`, `young` (mit Tagen bis frei im Client aus `created_at` berechenbar: zusätzlich Spalte `ready_at timestamptz`), `banned` |
| `expire_trades()` | int | intern, pg_cron alle 15 min (`betly-expire-trades`): offene, abgelaufene → `expired`, Reservierung frei |

Reservierung freigeben = für jede `give`-Position `locked = greatest(0, locked − n)` beim Anbieter.

## Tests (`tests/sql.test.ts`, Block «trades (010)»)

Normalfall: Angebot reserviert, Annehmen verschiebt genau die Karten, Summe aller `inventory.qty` pro Karte unverändert, `locked` danach 0. Zweites Annehmen (gleiche und andere `p_req`) ändert nichts. Reservierte Karte lässt sich nicht zerlegen (`disenchant` → `qty`) und nicht zweimal anbieten. Empfänger hat `take` nicht mehr → `qty`, nichts verschoben, Handel bleibt offen. Nicht-Freund → `friend`; Gast oder Konto jünger als 7 Tage → `account`; fremder Handel annehmen/ablehnen → `trade`; Ablehnen/Zurückziehen/Ablauf geben frei; Liste mit 6 Positionen oder doppelter Karte → `items`; 11. offenes Angebot → `limit`; RLS: Dritter sieht den Handel nicht; `friend_album` eines Nicht-Freunds → `friend`. Gleichzeitigkeit: zwei Handel kreuzweise (A→B und B→A mit denselben Karten) nacheinander in beliebiger Reihenfolge annehmen → Summen stimmen, kein negativer Bestand.

## Client

- `src/lib/trades.svelte.ts`: `trades = $state({ list, status, loaded })`, `loadTrades()`, `offerTrade(to, give, take)`, `acceptTrade(id)` (request_id per `crypto.randomUUID()`, danach `loadCollection()`), `declineTrade`, `cancelTrade`, `friendAlbum(id)`, `tradeStatus()`. Fehler-Codes per `say` übersetzt (DE/EN).
- `src/pages/Trades.svelte` (`#/trades`): Reiter «Eingang» und «Ausgang» mit Status, Annehmen/Ablehnen/Zurückziehen; Knopf «Neuer Tausch» → Freund wählen (aus `my_friends()`, nur `state = 'friend'`), dann zwei Spalten: «Ich gebe» aus eigenem Album (nur freie Dubletten und Karten, `qty − locked`), «Ich will» aus `friend_album`; je höchstens 5 Karten, Anzahl wählbar; Kartenbilder klein mit `BetlyCard`. Kann man nicht tauschen (`trade_status`), Hinweis statt Knöpfen: Gast → «Mit Google anmelden», zu jung → «Tauschen ab <Datum>».
- Zugänge: Link «Tausch» auf `#/packs` und `#/album`; im Album Zahl offener eingehender Angebote als Marke. Im Freundes-Bereich (`Friends.svelte`) pro Freund ein Knopf «Tauschen» → `#/trades?to=<uid>`.
