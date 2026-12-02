# Phase 8 (v3.7.0): Kosmetik-Shop – Schnittstelle

Reine Spielgeld-Senke, nichts davon beeinflusst Gewinnchancen. Besitz liegt auf dem Server; die Auswahl (Theme, Kartenrücken) ist Anzeige im Browser und prüft nur, ob der Artikel gekauft ist. Titel und Rahmen sieht man öffentlich, deshalb setzt sie nur der Server.

Alles in `supabase/migrations/012_shop.sql`, Stil wie 009–011 (security definer, `search_path = ''`, revoke/grant, `for update`, idempotent). Ledger-Grund `'shop'` ergänzen (Constraint ersetzen wie in 011).

## Tabellen

- `shop_items (id text pk, kind text check in ('theme','cardback','title','frame'), price int > 0, sort smallint, active bool default true)`. RLS: alle dürfen lesen (anon, authenticated).
- `owned_items (user_id → auth.users cascade, item_id → shop_items, bought_at timestamptz default now(), request_id uuid unique, pk(user_id, item_id))`. RLS: eigene lesen.
- `profiles` bekommt `frame text` (null = kein Rahmen); `grant select (frame)` wie `title` an anon/authenticated.

Startartikel (Preise aus Konzept 4.8):

| id | kind | Preis | DE / EN |
|---|---|---|---|
| `theme-ember` | theme | 20 000 | Glut / Ember |
| `theme-jade` | theme | 20 000 | Jade / Jade |
| `back-copper` | cardback | 8 000 | Kupferblech / Copper plate |
| `back-night` | cardback | 8 000 | Nachtblau / Night blue |
| `back-gold` | cardback | 8 000 | Goldprägung / Gold stamp |
| `title-collector` | title | 10 000 | Sammler / Collector |
| `title-highroller` | title | 10 000 | Hochstapler / High roller |
| `title-lucky` | title | 10 000 | Glückspilz / Lucky one |
| `title-dealer` | title | 10 000 | Kartengeber / Dealer |
| `frame-silver` | frame | 15 000 | Silberrahmen / Silver frame |
| `frame-gold` | frame | 15 000 | Goldrahmen / Gold frame |
| `frame-neon` | frame | 15 000 | Neonrahmen / Neon frame |

Der angezeigte Titeltext ist der DE/EN-Text im Client; in `profiles.title` steht die Artikel-id (`title-collector`). Der Client übersetzt bekannte ids und zeigt unbekannte Werte wie bisher roh an.

## Funktionen (authenticated)

- `shop_list()` → `(id, kind, price, owned bool)` sortiert nach kind, sort; nur aktive Artikel.
- `buy_item(p_item text, p_req uuid)` → `jsonb {item, balance}`. Gast (anonymes Konto) → Fehler `guest`. Unbekannt/inaktiv → `item`. Schon gekauft → `owned`. Zu wenig Credits → `funds` (nichts gebucht). Geldbörse `for update`, Ledger `shop` −Preis, `owned_items` einfügen. Gleiche `p_req` erneut → dasselbe Ergebnis ohne zweite Buchung.
- `set_cosmetic(p_kind text, p_item text)` → void. `p_kind` in ('title','frame'); `p_item` null entfernt; sonst muss der Artikel dieser Art gehören, sonst `item`. Schreibt `profiles.title` bzw. `profiles.frame`.
- Ranglisten/Freundeslisten, die heute `title` liefern, liefern zusätzlich `frame` (Funktionen per `create or replace` anpassen, Rückgabetyp nur erweitern, wenn nötig drop+create mit gleichen Grants).

## Tests (`tests/sql.test.ts`, Block «shop (012)»)

Kauf bucht −Preis und legt Besitz an; zweiter Kauf → `owned`, nichts gebucht; zu wenig Guthaben → `funds`, nichts gebucht; gleiche `p_req` zweimal → eine Buchung; Gast → `guest`; `set_cosmetic` mit nicht gekauftem Titel → `item`; fremde `owned_items` nicht lesbar; nach allem `sum(ledger.delta) = balance`.

## Client

- `src/lib/shop.svelte.ts`: `shop` (Liste, owned-Set), `loadShop()`, `buyItem(id)`, `setCosmetic(kind, id|null)`, Fehlertexte DE/EN, nach Kauf `syncWallet()`.
- Seite `#/shop` **Laden**: Reiter nach Art (Themes, Kartenrücken, Titel, Rahmen) mit Vorschau (Theme-Farbfelder, Kartenrücken als `BetlyCard`-Rückseite, Titel als Namensschild, Rahmen um einen Avatar), Preis mit Credits-Icon, «Kaufen» → Bestätigung, danach «Anlegen». Link im Konto-Menü und auf der Kartenhülle.
- Themes: `Theme` um `'ember' | 'jade'` erweitern (`src/app.css` `[data-theme]`-Blöcke, Auswahl in `Dialogs.svelte`; nicht gekaufte mit Schloss und Link zum Laden).
- Kartenrücken: `settings.cardback` (`'tin' | 'copper' | 'night' | 'gold'`, Standard `'tin'`), `BetlyCard.svelte` Rückseite je Variante.
- Rahmen: `RankPanel.svelte` und Freundesliste zeigen den Rahmen als Ring um das Initial/Avatar.
