# Phase 8b (v3.9.0): Waffenkammer – Sammel-Kisten für die Waffen – Schnittstelle

Wunsch des Nutzers (3.12.2026): Die Waffen aus den Kisten (dieselben, die im Armory-Automaten laufen) sollen sammelbar sein, ähnlich wie die Karten.
Das bestehende Arcade-Spiel `#/cases` (Kiste öffnen, Credits nach Wert zurück) bleibt **unverändert**. Neu ist eine zweite, eigene Art Kiste: die **Sammel-Kiste**. Sie zahlt keine Credits aus, sondern legt die Waffe in die Sammlung.

## Katalog

36 Waffen, 3 Sets zu je 12, Bilder `src/assets/cases/<id>.webp`, Namen und Sets wie `CLASSIC_CASES` in `src/games/arcade.ts`:
- Set `field` (Feld-Kiste), `arsenal` (Arsenal-Kiste), `prototype` (Prototyp-Kiste).
- Stufen pro Set: 0 gewöhnlich (4 Waffen), 1 ungewöhnlich (3), 2 selten (2), 3 episch (2), 4 legendär (1). Zuordnung genau wie in `CLASSIC_CASES` (Index der Tier-Liste = Stufe).

## Kisten und Raten

| Kiste | Preis | Stufe 0 | 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|---|
| `field` | 800 | 60 % | 27 % | 9 % | 3 % | 1 % |
| `arsenal` | 2 000 | 60 % | 27 % | 9 % | 3 % | 1 % |
| `prototype` | 5 000 | 60 % | 27 % | 9 % | 3 % | 1 % |

Jede Kiste zieht 1 Waffe aus **ihrem** Set (Stufe nach Rate, dann gleichverteilt in der Stufe). Mitleid: Zähler pro Person und Kiste; nach 30 Kisten derselben Art ohne Stufe ≥ 3 ist die nächste Stufe ≥ 3 (3 oder 4 im Verhältnis 3:1). Raten stehen in der Tabelle `weapon_cases.odds` (anpassbar per Update).

## Splitter

Dieselben Splitter wie bei den Karten (`dust.amount`). Zerlegen: Stufe 0–4 = 5 / 20 / 80 / 400 / 2000, mal Set-Faktor (field 1, arsenal 2,5, prototype 6,25; `weapon_value`). Höchstens 20 Kisten pro Minute (`rate`). Herstellen kostet das 8-fache. Es bleibt immer mindestens 1 Exemplar (nur Dubletten zerlegen).

## SQL (`supabase/migrations/013_weapons.sql`, Stil wie 009/011/012)

- `weapons (id text pk, set text, rarity smallint 0..4, sort smallint)` mit den 36 Einträgen; RLS lesen für alle.
- `weapon_cases (id text pk, price int, odds jsonb)`; RLS lesen für alle.
- `weapon_inv (user_id → auth.users cascade, weapon_id → weapons, qty int ≥ 0, pk(user_id, weapon_id))`; RLS eigene lesen.
- `weapon_opens (id bigserial, user_id, case_id, weapon_id, request_id uuid unique, created_at)`; RLS eigene lesen.
- `weapon_pity (user_id, case_id, n int, pk(user_id, case_id))`; intern.
- Ledger-Grund `'case'` ergänzen (Constraint ersetzen, alle bisherigen behalten: start, import, bonus, stake, payout, lotto, pack, market, shop).
- `open_case(p_case text, p_req uuid)` → `jsonb {weapon, rarity, new bool, balance}`. Gast erlaubt (wie Packs – prüfe, was `open_pack` in 009 für Gäste tut, und mach es gleich). Fehler `case`, `funds`. Sperren: Geldbörse, dann `weapon_pity`, dann `weapon_inv`. Gleiche `p_req` → dasselbe Ergebnis ohne zweite Buchung. Zufall `public.card_rnd()`.
- `my_weapons()` → `(weapon_id, qty)`.
- `weapon_disenchant(p_weapon text, p_n int)` → `jsonb {dust, qty}`; Fehler `weapon`, `qty`.
- `weapon_disenchant_dupes()` → `jsonb {dust, gained}`.
- `weapon_craft(p_weapon text)` → `jsonb {dust, qty}`; Fehler `weapon`, `dust`.
- Alle: security definer, `search_path = ''`, revoke/grant nur authenticated.

## Tests (`tests/sql.test.ts`, Block «weapons (013)»)

Öffnen bucht −Preis und +1 Waffe aus dem richtigen Set; zu wenig Guthaben → `funds`, nichts gebucht; gleiche `p_req` → eine Buchung; 3 000 Öffnungen einer Kiste: Stufenanteile im Rahmen (±3 Prozentpunkte bei Stufe 0/1, Stufe 4 zwischen 0,4 und 2 %); Mitleid: nach 30 Öffnungen ohne Stufe ≥ 3 (per SQL erzwingen, z. B. Zähler auf 30 setzen) ist die nächste Stufe ≥ 3; Zerlegen lässt 1 Exemplar und bucht Splitter; Herstellen ohne Splitter → `dust`; fremde Zeilen nicht lesbar; anon ausgesperrt; nach allem `sum(ledger.delta) = balance`.

## Client

- `src/lib/weapons.svelte.ts`: `WEAPONS` (Katalog aus `CLASSIC_CASES` abgeleitet: id, name, set, rarity), `WCASES` (Preis, Raten), `armory` (qty-Map, loaded), `loadArmory()`, `openCase(case)`, `disenchantWeapon`, `disenchantWeaponDupes`, `craftWeapon`; Fehlertexte DE/EN; nach Käufen `syncWallet()` und `loadSupplies()` (Splitter).
- Kartenhülle: neuer Reiter **Waffenkammer** (`#/armory`, Icon neu `weapon` in CardIcon) mit Unterreitern **Kisten** (drei Kisten, Öffnen mit Walzen-Animation wie in `src/pages/Cases.svelte`, aber Ergebnis vom Server, danach grosse Enthüllung mit Seltenheits-Effekten; Raten und Mitleid sichtbar) und **Sammlung** (3 Sets × 12, Fortschritt, Silhouetten für Fehlendes, Zerlegen/Herstellen wie im Album).
- Seltenheitsfarben der Waffen wie `RARITIES` in arcade.ts.
