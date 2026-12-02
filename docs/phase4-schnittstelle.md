# Phase 4 (v3.0.0): Server-Guthaben – Schnittstelle

Entscheide des Nutzers (2.12.2026): erst nur Guthaben (Server-Würfeln kommt später). Gewinnfenster pro Stunde: Casino 10 Mio., Skill/Pot 6 000. Tagesbonus +20 % entfällt. Bonus bleibt 1 000 alle 15 min (kein «sofort 5 000»). Tageslotto wird über den Server ausgezahlt. Klammern: 10 000× bei Rocket, Coin Flip, Hi-Lo, Mines, Hop, Tower; Minesweeper-Eigenbrett 10×; Slf höchstens 10 Spieler.

## Modell

Eine Runde pro (Benutzer, Spiel) sammelt Einsätze und Auszahlungen, solange gespielt wird. Sie schliesst, wenn sie länger als `timeout` ruht (Aufräum-Job). Damit passen alle 35 Seiten ohne Umbau: `stake()` → `bet`, `settle()`/`credit()` mit Betrag > 0 → `pay`.
Prüfung bei `pay`: `round.paid + amt <= round.staked * max_mult + free_max`, danach Klammer auf das Stunden-Gewinnfenster der Spielart und auf das Kontomaximum 100 Mio.

## SQL (`supabase/migrations/007_wallet.sql`)

- `games (id text pk, kind text check in ('casino','skill'), max_mult numeric, free_max numeric default 0, timeout interval)`. id = Routen-id aus `src/lib/games.ts`. Werte aus der Tabelle unten.
- `wallets (user_id pk → auth.users cascade, balance numeric(14,2) check 0..100000000, last_bonus timestamptz, imported boolean default false)`. Trigger auf `auth.users` insert legt 10 000 an + Ledger `start`; Nachtrag für bestehende Benutzer.
- `ledger (id, user_id, delta numeric(14,2), reason check in ('start','import','bonus','stake','payout','lotto'), game text, ref uuid, created_at)`. Index `(user_id, created_at)`.
- `rounds (id uuid, user_id, game → games, staked, paid, status 'open'|'closed', opened_at, last_at)`, unique open pro (user_id, game).
- Alle Funktionen `security definer`, `search_path = ''`, `revoke … from public, anon, authenticated`, `grant execute … to authenticated` (Gäste sind anonyme authenticated). Geldbörse immer `for update`.

| Funktion | Rückgabe | Regeln |
|---|---|---|
| `my_wallet()` | `(balance, last_bonus, imported)` | Fehler `login` ohne auth.uid() |
| `bet(p_game text, p_amt numeric)` | `numeric` neues Guthaben | `p_amt = round(p_amt,2)`, `>= 1`, `<= balance`; höchstens 120 `stake`-Zeilen pro Minute (`rate`); offene Runde des Spiels holen, ist sie älter als timeout seit `last_at` → schliessen, neue öffnen; Ledger `stake` (−). Fehler: `game`, `amount`, `funds`, `rate` |
| `pay(p_game text, p_amt numeric)` | `(paid numeric, balance numeric)` | `p_amt >= 0`, gerundet; offene, nicht abgelaufene Runde nötig (sonst neue mit staked 0, nur wenn `free_max > 0`, sonst Fehler `round`); `paid + amt > staked*max_mult + free_max` → Fehler `payout`; Klammer: `amt := least(amt, greatest(0, cap(kind) − netto der letzten Stunde dieser kind), 100000000 − balance)`; netto = Summe ledger.delta mit reason in (stake,payout) und game dieser kind, letzte 60 min; Ledger `payout` (+), `last_at = now()` |
| `claim_bonus()` | `(balance, last_bonus)` | 1 000, Server-Uhr, 15 min; Fehler `early` |
| `import_wallet(p_local numeric)` | `numeric` | nur einmal (`imported`), nur wenn noch keine stake/payout-Zeile; Wert = Guthaben aus `saves` key `betly:wallet` (falls vorhanden) sonst `p_local`; auf 0..1 000 000 geklemmt; setzt balance, Ledger `import` mit Differenz |
| `claim_daily_lotto(p_day date)` | `numeric` Preis | eigener frühester Schein des Tages (`lotto_tickets.user_id`), Ziehung muss existieren; einmal pro (user, day) über Tabelle `lotto_claims`; Preis wie `DAILY_PRIZE`/`lottoRank` in `src/games/lotto.ts`; Ledger `lotto` |
| `expire_rounds()` | int | pg_cron alle 10 min, schliesst ruhende Runden |
| `audit_ledger()` | int | pg_cron nachts, `sum(delta) <> balance` → `audit_log` |

`saves_check` per `create or replace`: Schreiben von `betly:wallet` wird ignoriert (Trigger gibt null zurück).

### games-Werte

casino (timeout 30 min, ausser angegeben): roulette 36, blackjack 2.5, baccarat 12, threecard 41, slots 1000, derby 1000, lotto 468150 (60 min), rocket 10000, coinflip 10000, hilo 10000, mines 10000, hop 10000, tower 10000, plinko 2635, dice 970, wheel 29.1, keno 226448, scratch 500, cases 90, cups 4.85, balloon 673.
skill (free_max 6000): holdem 60 (720 min), jass 1.9 (90), durak 1.94 (60), crossy 60 (60), snake 2 (60), minesweeper 50 (90), words 2.47 (60), g2048 1.5 (120), memory 6 (60), ships 4 (60), slf 10 (60), doodle 10 (90), tanks 19.9 (120), tetris 1 (60).
(Ids an `src/lib/games.ts` anpassen, falls sie dort anders heissen.)

## Client (`src/lib/state.svelte.ts`)

- Öffentliche API bleibt: `stake(amt)`, `settle(net, won, skill)`, `credit(amt, skill)`, `claimBonus()`, `wallet`, `risk`.
- Spiel-id = erstes Segment der Route (`location.hash`).
- Lokal sofort buchen, RPCs in einer seriellen Warteschlange; bei Fehler `my_wallet()` holen, Guthaben übernehmen, Toast.
- Ohne Sitzung oder offline: `stake` wirft (Einsätze gesperrt, Hinweis); Gratis-Modi laufen.
- Start: nach Anmeldung einmal `import_wallet(lokales Guthaben)`, dann `my_wallet()`; bei Fokus erneut `my_wallet()`.
- Siegel, Salz, `tampered`, `resetWallet` und der Tagesbonus +20 % entfallen; `betly:wallet` nicht mehr in `saves` synchronisieren.
