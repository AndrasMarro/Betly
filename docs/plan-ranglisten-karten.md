# Ranglisten und Sammelkarten: Umsetzungsplan

> **Für Agenten:** Aufgabe für Aufgabe abarbeiten (superpowers:subagent-driven-development oder superpowers:executing-plans). Schritte sind Checkboxen (`- [ ]`). Phase 0 und 1 sind bis auf Schritte ausgeplant. Die Phasen 2–9 stehen auf Aufgabenebene und werden vor ihrem Start auf dieselbe Tiefe gebracht, weil sie von Entscheidungen aus den früheren Phasen abhängen (Replay-Format, Messwerte, Namen).

**Ziel:** Seitenweite Ranglisten mit Replay-Prüfung, danach Server-Guthaben mit Transaktionsbuch, Sammelkarten, Tausch und Markt.

**Architektur:** Supabase bleibt das einzige Backend. Gäste werden anonyme Supabase-Benutzer. Alles, was Credits, Karten oder Ranglisten verändert, läuft über `security definer`-Funktionen in Postgres, nie über direkte Tabellen-Schreibrechte. Die Replay-Prüfung läuft als GitHub Action mit denselben Engines aus `src/games/`.

**Tech-Stack:** Svelte 5 (Runes), Vite, TypeScript, `@supabase/supabase-js` 2, Postgres (Supabase), GitHub Actions, Node 22. Neu nur als devDependency: `@electric-sql/pglite` für SQL-Tests.

**Spec:** `docs/konzept-ranglisten-karten.md` (Abschnittsnummern unten verweisen darauf).

## Globale Vorgaben

- Node 22: `export PATH=$HOME/.local/opt/node22/bin:$PATH`. Agenten-Dev-Server auf Port 5174.
- Checks vor jedem Commit: `npx svelte-check --threshold warning`, `npm test`, `npm run build`, ab Phase 1 zusätzlich `npm run test:sql`.
- Commit: `git -c user.name="Andras Marro" -c user.email="andras@marro.ch" commit`. Die Nachricht beginnt mit `vX.Y.Z: `. Keine Co-Authored-By- oder Session-Trailer. Push auf `main`.
- Pro Release `src/lib/version.ts`, `package.json` und `CHANGELOG.md` gemeinsam anheben. Eine Phase = ein Release (Versionen siehe Konzept, Abschnitt 5).
- Migrationen sind idempotent (`create … if not exists`, `drop policy if exists`, `create or replace`), wie `001_init.sql`. Der Nutzer spielt sie im Supabase SQL Editor ein. Agenten haben keinen Datenbank-Zugang.
- Jede neue SQL-Funktion: `security definer`, `set search_path = ''`, `revoke all … from public`, danach nur gezielt `grant execute`.
- Keine Secrets im Code. Der Service-Key liegt nur in den GitHub-Secrets (`SUPABASE_SERVICE_KEY`).
- Texte immer DE und EN (`L('…', '…')` oder `src/lib/i18n.ts`).
- Keine echten Promi-Namen, keine Namen oder Optik bestehender Spiele. Spielmechanik ändert sich nur dort, wo dieser Plan es sagt.
- Agenten nach `CLAUDE.md`: SQL und `src/games/*.ts` macht `implementer`, Seiten und Komponenten `builder`. Danach prüfen `verifier` und `gendarme`. Nie zwei Agenten an derselben Datei.

## Prüf-Schwerpunkte

Diese Fälle deckt das Konzept nicht ausdrücklich ab, sie treffen Spieler aber am ehesten. Jeder hat einen Test in der genannten Aufgabe.

1. **Doppelt gebuchter Einsatz in der Anzeige:** Nach dem Vorab-Abbuchen zieht Blackjack den offenen Einsatz ein zweites Mal vom freien Guthaben ab (`free = wallet.balance - myExposure`). Erwartet: Das freie Guthaben zählt nur noch den Teil, der nicht schon abgebucht ist. → Aufgabe 0.4
2. **Lauf zweimal abgeschlossen** (Doppelklick, Wiederholung nach Timeout): Der zweite `finish_run` darf weder einen zweiten Eintrag noch einen Fehler beim Spieler erzeugen. Erwartet: Er gibt das gespeicherte Ergebnis zurück. → Aufgabe 1.3
3. **Server nicht erreichbar beim Spielstart:** Das Spiel muss trotzdem laufen, nur ohne Rangliste und mit Hinweis «nicht gewertet». → Aufgabe 1.6 und 1.7
4. **Gleichstand:** Wer den Wert früher erreicht hat, steht vorne, und der Rang ist für alle Betrachter gleich. → Aufgabe 1.3
5. **Gast meldet sich später mit Google an:** Läufe und Name bleiben erhalten. Hat das Google-Konto schon einen Betly-Benutzer, gilt dessen Stand, und das Spiel bricht nicht ab. → Aufgabe 1.5

---

## Phase 0: Einsatz vorab (v2.48.0)

Betrifft nur Blackjack, Baccarat, Roulette, Rocket und Slots (Konzept 1.2). Die anderen Seiten buchen schon vorab ab.

**Regel für alle fünf:** `stake(betrag)` genau in dem Moment, in dem der Einsatz nicht mehr zurückgenommen werden kann. Am Ende `settle(back, back)` mit der Brutto-Auszahlung (`back` = alles, was zurückkommt, Einsatz eingeschlossen; 0 bei Verlust). Für dieses Muster gibt es bereits die Notiz «arcade games pay back via settle(win, win)» in `src/lib/state.svelte.ts`.

### Aufgabe 0.1: Offener Einsatz und Warnung beim Verlassen

**Dateien:**
- Ändern: `src/lib/state.svelte.ts` (`stake`, `settle`, `credit`)
- Ändern: `src/App.svelte` (`<svelte:window>`, `onhash`)
- Ändern: `src/lib/i18n.ts`

**Schnittstellen:**
- Liefert: `export const risk = $state({ amt: 0 })`. `stake(a)` erhöht `risk.amt` um `a`, `settle()` und `credit()` setzen es auf 0.

- [ ] **Schritt 1:** In `state.svelte.ts` `risk` anlegen und in `stake`, `settle` und `credit` pflegen. Kommentar: `// ponytail: credit() mid-round clears the warning too; per-round tracking comes with open_round in phase 4`.
- [ ] **Schritt 2:** In `App.svelte` `onbeforeunload` ergänzen: Ist `risk.amt > 0`, dann `e.preventDefault()`. Der Browser zeigt dann seinen eigenen Dialog.
- [ ] **Schritt 3:** In `onhash`: War `risk.amt > 0`, dann den Toast `t('round.forfeit')` zeigen (DE «Laufende Runde verlassen: Einsatz verfallen», EN «Left a running round: stake forfeited») und `risk.amt = 0` setzen.
- [ ] **Schritt 4:** `npx svelte-check --threshold warning` → 0 Fehler, 0 Warnungen.

### Aufgabe 0.2: Slots und Rocket

**Dateien:** Ändern `src/pages/Slots.svelte` (bei `settle(win - (free ? 0 : cost), win)`) und `src/pages/Rocket.svelte` (bei `settle(back - me.bet, back)`).

- [ ] **Schritt 1:** Slots: `stake(cost)` vor dem Start der Walzen, ausser bei Freispielen. Am Ende `settle(win, win)`. Reicht das Guthaben nicht, startet der Dreh nicht (heute schon durch den Knopf gesperrt, beibehalten).
- [ ] **Schritt 2:** Rocket: `stake(me.bet)`, sobald die Phase von `bet` auf `fly` wechselt und `me` gesetzt ist, einmal pro `share.round`. Am Ende `settle(back, back)`.
- [ ] **Schritt 3:** Im Browser (Port 5174) prüfen, mit Guthaben vorher und nachher:
  - Slots: Dreh starten, während die Walzen laufen neu laden → Guthaben = vorher − Einsatz.
  - Rocket: abheben, mitten im Flug die Seite wechseln → Einsatz weg, Toast sichtbar.
  - Ein normaler Gewinn ergibt dasselbe Endguthaben wie vor dem Umbau.

### Aufgabe 0.3: Roulette und Baccarat

**Dateien:** Ändern `src/pages/Roulette.svelte` (`run()`, bei `settle(back - stake, back)`) und `src/pages/Baccarat.svelte` (bei `settle(back - total, back)`).

- [ ] **Schritt 1:** Roulette: `stake(stake)`, wenn das Setzen schliesst («Nichts geht mehr», vor `animate`). Nur wenn eigene Einsätze liegen. Am Ende `settle(back, back)`. `myNet` bleibt `back - stake` für die Anzeige.
- [ ] **Schritt 2:** Baccarat: `stake(total)` vor dem Austeilen, `settle(back, back)` am Ende.
- [ ] **Schritt 3:** Im Browser prüfen:
  - Roulette, Solo und als Gast an einem Live-Tisch: Neuladen während der Kugel → Einsatz weg.
  - Gewinn mit Einsatz 100 auf Rot ergibt +100 netto wie vorher.
  - Baccarat: Neuladen beim Austeilen → Einsatz weg.

### Aufgabe 0.4: Blackjack

**Dateien:** Ändern `src/pages/Blackjack.svelte` (`free` bei Zeile 127, Buchungs-Effekt bei Zeile 232–243).

- [ ] **Schritt 1:** Lokalen Zähler `staked` pro Runde anlegen. Ein Effekt ausserhalb der Setzphase bucht jede Erhöhung von `myExposure` sofort nach: `if (myExposure > staked) { stake(myExposure - staked); staked = myExposure; }`. Das deckt Austeilen, Verdoppeln, Teilen und Versicherung ab.
- [ ] **Schritt 2:** `free = wallet.balance - (myExposure - staked)` (Prüf-Schwerpunkt 1).
- [ ] **Schritt 3:** Im Buchungs-Effekt `settle(back, back)` statt `settle(net, back)`, danach `staked = 0`.
- [ ] **Schritt 4:** Im Browser prüfen, jeweils Endguthaben gegen vorher:
  - Einsatz 100, verdoppeln, gewinnen → +200.
  - Teilen und eine Hand verlieren → 0.
  - Neuladen nach dem Austeilen → −100.
  - Die Anzeige «frei» stimmt in jeder Phase.

### Aufgabe 0.5: Release

- [ ] Version 2.48.0 in den drei Dateien. CHANGELOG: «Blackjack, Baccarat, Roulette, Rocket und Slots buchen den Einsatz vorab ab; wer eine laufende Runde verlässt, verliert ihn (mit Warnung)».
- [ ] Alle Checks laufen lassen, `gendarme` prüft den Diff, dann committen und pushen.

---

## Phase 1: Ranglisten mit Plausibilitätsprüfung (v2.49.0)

### Aufgabe 1.0: Spielnamen (entschieden)

Der Nutzer hat am 1.12.2026 entschieden: «Tetris» und «Retro Crossy Run» behalten ihre Namen, auch in Ranglisten und auf Karten. Keine Arbeit nötig.

### Aufgabe 1.1: SQL-Testumgebung

**Dateien:**
- Neu: `tests/sql/auth-stub.sql` (Schema `auth`, Tabelle `auth.users (id uuid primary key, is_anonymous boolean not null default false, created_at timestamptz not null default now())`, Funktion `auth.uid()` aus `current_setting('request.jwt.claim.sub', true)`, Rollen `anon`, `authenticated`, `service_role`)
- Neu: `tests/sql.test.ts`
- Ändern: `package.json` (devDependency `@electric-sql/pglite`, Skript `"test:sql": "node --experimental-strip-types --no-warnings tests/sql.test.ts"`)

**Schnittstellen:**
- Liefert in `tests/sql.test.ts`:
  - `fresh(): Promise<PGlite>`: Stub plus alle Dateien aus `supabase/migrations/` in Reihenfolge.
  - `as(db, uid: string | null, fn)`: setzt Rolle (`authenticated` oder `anon`) und `request.jwt.claim.sub`, führt `fn` aus und setzt beides zurück.
  - `user(db, { anon?: boolean }): Promise<string>`: legt einen Benutzer in `auth.users` an und gibt die ID zurück.

- [ ] **Schritt 1:** Test schreiben, Stil wie `tests/engine.test.ts` (`node:assert/strict`, top-level `await`):

```ts
// saves: own rows only
const db = await fresh(); const a = await user(db), b = await user(db);
await as(db, a, () => db.query(`insert into public.saves (key, data) values ('betly:snake', '{}')`));
assert.equal((await as(db, b, () => db.query(`select * from public.saves`))).rows.length, 0);
await assert.rejects(as(db, a, () => db.query(`insert into public.saves (key, data) values ('betly:wallet', '{"balance":-1,"rounds":0}')`)));
```

- [ ] **Schritt 2:** `npm run test:sql` → FAIL (Modul fehlt). Dann `npm i -D @electric-sql/pglite`, Stub und Helfer schreiben.
- [ ] **Schritt 3:** `npm run test:sql` → PASS. Laufen `001_init.sql` und `002_daily_lotto.sql` nicht unverändert durch, wird nur der Stub ergänzt, nie die Migrationen.

### Aufgabe 1.2: Profile

**Dateien:** Neu `supabase/migrations/003_ranks.sql` (Teil 1), Test in `tests/sql.test.ts`.

**Schnittstellen:**
- Liefert:
  - Tabelle `public.profiles` wie Konzept 2.2.
  - Trigger `on_auth_user_created` auf `auth.users`: legt das Profil an, mit `name = 'Player-' || 4 Ziffern`, `guest = new.is_anonymous` und einem `friend_code` aus 6 Zeichen von `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, eindeutig, bei Kollision neu würfeln.
  - Trigger auf `auth.users` für Updates von `is_anonymous`: setzt `profiles.guest` nach.
  - `public.rename(p_name text) returns void`: prüft Länge 2–20, erlaubte Zeichen und Sperrliste (Tabelle `public.blocked_names (word text primary key)`, Vergleich ohne Gross/Klein auf Teilwort; Startliste: `admin`, `betly`, `moderator`, `support`).
  - Spalten-Grant nur `select (id, name, guest, title)` für `anon` und `authenticated`.

- [ ] **Schritt 1:** Tests:
  - Neuer Benutzer → Profil existiert, `friend_code ~ '^[A-HJ-NP-Z2-9]{6}$'`.
  - `rename('Al')` geht, `rename('A')`, `rename('xAdminx')` und `rename('<b>')` werfen.
  - Benutzer `b` kann `a`s Namen lesen, aber nicht ändern.
  - `friend_code` ist für Fremde nicht lesbar.
- [ ] **Schritt 2:** Tests laufen lassen → FAIL. Migration schreiben → PASS.

### Aufgabe 1.3: Läufe, Bretter, Bestwerte

**Dateien:** `supabase/migrations/003_ranks.sql` (Teil 2), Tests.

**Schnittstellen:**
- Liefert:
  - `public.boards (id text primary key, sort text check (sort in ('asc','desc')), timed boolean not null default false, min_secs int not null default 0, max_per_sec numeric not null, max_score int not null, daily boolean not null default false, verify text not null default 'plausible' check (verify in ('plausible','replay')))`
  - `public.runs` und `public.best_scores` wie Konzept 3.2.
  - `public.week_key(t timestamptz default now()) returns text`: `to_char(t at time zone 'Europe/Zurich', 'IYYY-"W"IW')`
  - `public.day_key(t timestamptz default now()) returns text`: `to_char(t at time zone 'Europe/Zurich', 'YYYY-MM-DD')`
  - `public.start_run(p_board text) returns table (id uuid, seed bigint)`:
    - Seed in 1 bis 2^31−1.
    - Höchstens 120 Läufe pro Benutzer und Stunde, sonst Fehler `rate`.
    - Tagesbretter: `seed = abs(hashtext(p_board || day_key()))`, für alle gleich.
  - `public.finish_run(p_id uuid, p_score int, p_replay bytea default null) returns table (status text, reason text, rank int)`
  - `public.top_scores(p_board text, p_period text, p_limit int default 10) returns table (rank int, name text, guest boolean, title text, score int, me boolean)`
  - `public.my_rank(p_board text, p_period text) returns table (rank int, score int)`

**Regeln für `finish_run`:**
1. Nur der eigene Lauf, nur `status = 'open'`.
2. Ist der Lauf schon abgeschlossen, wird das gespeicherte Ergebnis zurückgegeben, ohne Fehler und ohne neuen Eintrag (Prüf-Schwerpunkt 2).
3. `finished_at = now()`, `secs = extract(epoch from finished_at - started_at)`.
4. Ablehnung (`status 'rejected'`, `reason` gesetzt) bei:
   - `secs < min_secs`,
   - `p_score > max_score`,
   - `p_score > max_per_sec * secs + max_per_sec * 5` (5 s Spielraum für den Start),
   - `version` ungleich der aktuellen (Tabelle `public.app_version (v text)`, eine Zeile, setzt der Nutzer beim Release).
5. Bei `timed`-Brettern ersetzt `ceil(secs)` den Client-Wert.
6. `verify = 'plausible'` → `verified`, dann ein Upsert in `best_scores` für `all`, `week_key()` und bei Tagesbrettern `day_key()`. Ersetzt wird nur, wenn der neue Wert besser ist (je nach `sort`).
7. `verify = 'replay'` → `pending` (ab Phase 2).

**Rang:** `rank() over (order by score desc|asc, achieved_at asc)`. Gesperrte Profile (`banned`) werden ausgelassen.

**Bretter (Startwerte):** `tetris`, `g2048`, `snake`, `snake-daily`, `crossy`, `ms-easy`, `ms-medium`, `ms-hard` (Grössen aus `LEVELS` in `src/games/minesweeper.ts`), `memory-<size>-<diff>` für jede Kombination, die `Memory.svelte` anbietet, `tanks-campaign`, `tanks-rush`, `words-daily`.
- `max_per_sec` und `max_score` leitet `implementer` aus den Engine-Konstanten ab (z. B. Tetris: `POINTS[4] * maxLevel` plus Combo- und Fallpunkte pro Sekunde bei höchster Fallgeschwindigkeit) und hält jeden Wert in einem Engine-Test fest (Aufgabe 1.4).
- `min_secs` sind Untergrenzen eines menschlichen Laufs: `ms-easy` 3, `ms-medium` 15, `ms-hard` 40, alle anderen 5.

- [ ] **Schritt 1:** Tests:
  - `week_key('2026-11-29T23:30:00Z') = '2026-W49'` (Montag 00:30 in Zürich).
  - `week_key('2027-01-01T12:00:00Z') = '2026-W53'`.
  - `start_run` 121-mal in einer Stunde → der 121. wirft `rate`.
  - Gleicher Tages-Seed für zwei Benutzer.
  - `finish_run` zweimal → gleiches Ergebnis, eine Zeile in `best_scores`.
  - Fremder Lauf → Fehler.
  - Zu kurz und zu hoch → jeweils `rejected` mit Grund.
  - Schlechterer zweiter Lauf ersetzt den Bestwert nicht.
  - `ms-easy`-Wert = Serverzeit, nicht der Client-Wert.
  - Gleichstand: der frühere hat Rang 1, der spätere Rang 2.
  - Gesperrter Benutzer erscheint nicht in `top_scores`.
  - Direktes `insert into best_scores` als `authenticated` wirft.
  - `replay` ist für `authenticated` nicht lesbar.
  
  Für Zeitabhängiges in Tests `started_at` als `service_role` zurückdatieren.
- [ ] **Schritt 2:** FAIL → Migration → PASS.

### Aufgabe 1.4: Brett-Logik ohne DOM

**Dateien:** Neu `src/games/ranks.ts`, Tests in `tests/engine.test.ts`.

**Schnittstellen:**
- Liefert:
  - `export type BoardId = 'tetris' | 'g2048' | 'snake' | 'snake-daily' | 'crossy' | 'ms-easy' | 'ms-medium' | 'ms-hard' | 'tanks-campaign' | 'tanks-rush' | 'words-daily' | \`memory-${string}\``
  - `export const BOARDS: Record<string, { sort: 'asc' | 'desc'; unit: 'pts' | 'secs' | 'turns' | 'steps' | 'missions' | 'waves' | 'tries'; game: string }>`
  - `export function weekKey(d: Date): string` und `export function dayKey(d: Date): string` (Zürcher Zeit über `Intl.DateTimeFormat`, gleiche Ergebnisse wie SQL)
  - `export function boardFor(game: string, o: Record<string, unknown>): BoardId | null`: `null`, wenn die Einstellungen nicht dem Standard entsprechen. Tetris: `bots === 0 && level === 1`. Snake: Mods gleich `DEFAULT_MODS` oder Tagesmodus. Minesweeper: `level` in `easy | medium | hard` und Klassik ohne Kampagne. Memory: Solo. Tanks: Kampagne oder Rush. Words: Tagesrätsel.

- [ ] **Schritt 1:** Tests:
  - `weekKey(new Date('2026-11-29T23:30:00Z')) === '2026-W49'`
  - `weekKey(new Date('2027-01-01T12:00:00Z')) === '2026-W53'`
  - `dayKey(new Date('2026-12-01T23:30:00Z')) === '2026-12-02'`
  - `boardFor('tetris', { bots: 1, level: 1 }) === null`
  - `boardFor('ms', { level: 'custom' }) === null`
  - die Obergrenzen aus 1.3 als Rechnung aus den Engine-Konstanten
- [ ] **Schritt 2:** FAIL → umsetzen → `npm test` PASS.

### Aufgabe 1.5: Gäste als anonyme Benutzer

**Dateien:** Ändern `src/lib/account.svelte.ts`, Konto-Fenster (die Komponente, die `signIn` aufruft).

**Schnittstellen:**
- Liefert:
  - `account.user.guest: boolean` (aus `s.user.is_anonymous`)
  - `export async function ensureUser(): Promise<string | null>`: vorhandene Session → ID; sonst `signInAnonymously()`; offline oder Fehler → `null`
- Ändert:
  - `ui.signedIn` ist nur bei Nicht-Gästen `true`.
  - `signIn()` ruft für Gäste `linkIdentity({ provider: 'google' })` auf. Schlägt das fehl, weil das Google-Konto schon existiert, wird `signInWithOAuth` aufgerufen. Dann gilt der Stand des Kontos, die Gast-Läufe bleiben beim alten Gast (Prüf-Schwerpunkt 5).
  - `initAccount()` startet auch bei einer Gast-Session.
  - Der `saves`-Sync läuft für Gäste nicht (`account.user.guest` → `push` und `pull` sofort beenden).

- [ ] **Schritt 1:** Umsetzen.
- [ ] **Schritt 2:** `svelte-check` sauber.
- [ ] **Schritt 3:** Browserprüfung erst nach dem Einspielen der Migration und dem Einschalten von «Anonymous sign-ins» durch den Nutzer (Aufgabe 1.9):
  - Gast spielt einen gewerteten Lauf.
  - Danach mit Google anmelden → derselbe Name steht in der Rangliste.

### Aufgabe 1.6: Ranglisten-Client

**Dateien:** Neu `src/lib/ranks.svelte.ts`.

**Schnittstellen:**
- Verwendet: `sb()`, `ensureUser()` (1.5), `BoardId`, `weekKey`, `dayKey` (1.4), die RPCs aus 1.3.
- Liefert:
  - `startRun(board: BoardId): Promise<{ id: string; seed: number } | null>`: `null` bei Fehler, ohne Ausnahme (Prüf-Schwerpunkt 3).
  - `finishRun(id: string, score: number, replay?: Uint8Array): Promise<{ status: 'verified' | 'pending' | 'rejected'; reason?: string; rank?: number } | null>`
  - `topScores(board: BoardId, period: 'all' | 'week' | 'day', limit = 10)` und `myRank(board, period)`: rechnen `period` mit `weekKey` oder `dayKey` in den Schlüssel um.
  - Beim ersten `startRun` eines Geräts `rename(settings.name)`. Danach bei jeder Namensänderung (Effekt auf `settings.name`, 1 s Verzögerung).

- [ ] **Schritt 1:** Umsetzen. `supabase-js` wird erst beim ersten Aufruf geladen.
- [ ] **Schritt 2:** `svelte-check` sauber.

### Aufgabe 1.7: Seeds und Abschluss in den Spielen

**Dateien:** Ändern `src/pages/Tetris.svelte`, `Game2048.svelte`, `Snake.svelte`, `Crossy.svelte`, `Minesweeper.svelte`, `Memory.svelte`, `Tanks.svelte`, `Words.svelte`. Agent: `builder`. Die Seiten werden nacheinander bearbeitet, nicht parallel.

**Schnittstellen:**
- Verwendet: `boardFor` (1.4), `startRun` und `finishRun` (1.6), `rng(seed)` aus `src/lib/daily.ts`. Tetris verwendet seinen eigenen `newGame(seed)`.

**Regel pro Seite:**
1. Beim Rundenstart `board = boardFor(…)`. Ist es nicht `null`, `run = await startRun(board)`; während des Wartens zeigt der Start-Knopf eine Ladeanzeige, höchstens 3 s, danach ungewertet.
2. Mit `run` wird der Zufall `rng(run.seed)` statt `Math.random`. Bei Tetris ist `run.seed` der Seed. Panzer-Kampagnen sind schon nach Level geseedet, dort geht `rng(run.seed)` an `step(…, rnd)`.
3. Am Rundenende `finishRun(run.id, score)`. Das Ergebnis geht an den Endbildschirm (1.8).
4. Ohne `run` läuft alles wie heute, der Endbildschirm zeigt «nicht gewertet».
5. Der Punktwert, der gemeldet wird, ist derselbe, den die Seite schon als Bestwert speichert (Tabelle in Konzept 1.1).

- [ ] **Schritt 1:** Seite für Seite umsetzen. Nach jeder Seite `svelte-check`.
- [ ] **Schritt 2:** Im Browser pro Spiel: ein gewerteter Lauf (Netzwerk-Tab: `start_run` und `finish_run`) und ein Lauf mit blockiertem Netz (Spiel läuft, «nicht gewertet»).

### Aufgabe 1.8: Ranglisten-UI

**Dateien:**
- Neu: `src/components/RankBadge.svelte`
- Neu: `src/components/RankPanel.svelte`
- Neu: `src/pages/Ranks.svelte`
- Ändern: `src/App.svelte` (Route `#/ranks` in `pages`), `src/pages/Home.svelte` (Streifen neben `TodayStrip`) und die acht Spielseiten aus 1.7 (Badge neben der Rekord-Anzeige, Endbildschirm)

**Schnittstellen:**
- Verwendet: `topScores` und `myRank` (1.6), `BOARDS` (1.4).
- Liefert:
  - `<RankBadge board={BoardId} />`: Pokal und «#14 · Woche», ohne Rang «–». Klick öffnet das Panel.
  - `<RankPanel board={BoardId} bind:open />`: Reiter «Woche» und «Gesamt» (Freunde folgen in Phase 3), Top 10 mit Gast-Zeichen, eigene Zeile hervorgehoben, auch ausserhalb der Top 10 als Zeile 11.
  - Endbildschirm: «Neuer Rekord · Platz 3 diese Woche» / «nicht gewertet» / «abgelehnt: zu schnell» (Gründe aus `reason`, übersetzt).

- [ ] **Schritt 1:** Umsetzen im bestehenden Stil (`ArcadeLayout`, Theme-Variablen, `prefers-reduced-motion`). Mit Tastatur bedienbar (Reiter als Buttons, Escape schliesst das Panel).
- [ ] **Schritt 2:** Screenshots in den Themes noir, midnight und ivory, Desktop und 375 px breit.

### Aufgabe 1.9: Datenschutz, Einrichtung, Release

**Dateien:** Ändern `src/pages/Legal.svelte` (DE und EN), Release-Dateien.

- [ ] **Schritt 1:** Datenschutz ergänzen:
  - öffentlicher Spielername in Ranglisten,
  - anonyme Gast-Kennung bei Supabase, die nach 90 Tagen ohne Aktivität gelöscht wird,
  - gespeicherte Läufe (Punkte, Zeiten, ab Phase 2 Eingaben).
- [ ] **Schritt 2:** Dem Nutzer schreiben, was er selbst einrichten muss:
  - `003_ranks.sql` im SQL Editor einspielen.
  - Authentication → «Allow anonymous sign-ins» einschalten.
  - `insert into public.app_version values ('2.49.0')`. Bei jedem künftigen Release ersetzt ein `update public.app_version set v = '…'` den Wert. Das wird in Phase 2 per Action automatisiert.
  - Captcha (Turnstile) für anonyme Anmeldungen vorerst nicht. Erst einschalten, wenn die Zahl anonymer Benutzer auffällig steigt (Konzept 2.1). Dann braucht `ensureUser()` das Captcha-Token.
- [ ] **Schritt 3:** Version 2.49.0, alle Checks, `gendarme`, Commit, Push. Danach Prüf-Schwerpunkte 2–5 live im Browser nachspielen.

---

## Phase 2: Replay-Prüfung (v2.50.0–2.52.0)

**Gemeinsame Schnittstelle (Aufgabe 2.1):**
- `src/games/replay.ts`:
  - `export type Replay = { v: string; board: BoardId; seed: number; ticks: number; inputs: [tick: number, code: number][]; checks?: [tick: number, hash: number][] }`
  - `encode(r: Replay): Promise<Uint8Array>` (JSON + `CompressionStream('deflate-raw')`) und `decode(b: Uint8Array): Promise<Replay>`
  - Grenze 256 KB.
- Pro Spiel `src/games/replay/<spiel>.ts` mit `export function play(r: Replay): { score: number; ticks: number; hashes: [number, number][] }`: rein, ohne DOM, nutzt die Engine aus `src/games/`.
- Die Seiten zeichnen beim gewerteten Lauf `inputs` auf und übergeben `encode(…)` an `finishRun`.

| Aufgabe | Inhalt | Test, der es beweist |
|---|---|---|
| 2.1 | `replay.ts` und Aufnahme-Helfer `recorder()` für Seiten | Runde trip `decode(encode(r))` deepEqual `r`; 256 KB-Grenze wirft |
| 2.2 | 2048, Snake, Memory, Minesweeper: `play()`. Minesweeper zuerst: `open()` in `src/games/minesweeper.ts` legt die Minen noch mit `Math.random`, der Server-Seed muss als `rand` bis dorthin durchgereicht werden (in Phase 1 nicht geseedet, nur die Serverzeit zählt) | Je ein aufgezeichneter Beispiel-Lauf aus dem Browser (als JSON-Fixture in `tests/replays/`) ergibt exakt den gemeldeten Wert; ein manipulierter Zug ergibt einen anderen |
| 2.3 | Fester Zeitschritt für Tetris und Crossy (Logik in Ticks zu 1/60 s, Grafik interpoliert). Spielgefühl bleibt gleich, also keine Mechanik-Änderung | Engine-Test: gleiche Eingaben bei 30, 60 und 144 Hz Bildrate → gleicher Zustand |
| 2.4 | Tetris und Crossy: `play()` | wie 2.2 |
| 2.5 | Messung Panzer: dasselbe Replay in Chrome, Firefox und Safari, Prüfwert alle 300 Ticks | Bericht mit Abweichungen; **danach Entscheid des Nutzers**: Replay oder nur Plausibilität fürs Panzer-Brett |
| 2.6 | Panzer: fester Zeitschritt, `Math.random` aus Logik und KI entfernen, `play()` | wie 2.2, plus Prüfwerte |
| 2.7 | Prüfer `scripts/verify-runs.ts` und `.github/workflows/verify-runs.yml` (`*/10 * * * *` und `workflow_dispatch`, Secret `SUPABASE_SERVICE_KEY`). Holt `pending`-Läufe, wählt `play()` nach `board`, spielt mit der Engine der Version `v` (`git worktree` auf den Tag `v<version>`; fehlt er, wird der Lauf mit `reason 'old version'` abgelehnt), schreibt per neuer Funktion `public.verify_run(id, ok, score, reason)` (nur `service_role`) | SQL-Test: `verify_run` als `authenticated` wirft; ok → `best_scores` aktualisiert; Node-Test mit gemocktem Client: Fixture ok → `verify_run(id, true, …)` |
| 2.8 | Bretter auf `verify = 'replay'` umstellen (Migration `004`), UI zeigt «wird geprüft», Ausreisser-Alarm (mehr als 2 × Platz 2 → `status 'pending'` mit `reason 'review'`, nicht automatisch freigegeben), alte Replays nach 30 Tagen löschen (`pg_cron`), Action setzt `app_version` beim Deploy | SQL-Tests für Alarm und Aufräumen |

---

## Phase 3: Wochen, Freunde, Moderation (v2.53.0)

| Aufgabe | Inhalt | Test |
|---|---|---|
| 3.1 | `friends` wie Konzept 3.2, `add_friend(code)`, `accept_friend(id)`, `remove_friend(id)`; `top_scores` bekommt `p_scope text default 'all'` (`'friends'` = ich und angenommene Freunde) | SQL: nicht angenommene Anfrage zählt nicht; sich selbst hinzufügen wirft; Fremde sehen Freundeslisten nicht |
| 3.2 | `periods(p_board) returns setof text` für das Wochen-Archiv; `Ranks.svelte` mit Archiv «Sieger KW …» | SQL: liefert Wochen absteigend |
| 3.3 | UI: Reiter «Freunde» im Panel, Freundescode und Freundesliste im Konto-Fenster, Route `#/friend/<code>` fügt nach Bestätigung hinzu | Browser: zwei Profile in zwei Fenstern befreunden sich |
| 3.4 | `reports (id, reporter, target, reason, created_at)`, Funktion `report(target, reason)` (höchstens 10 pro Tag), Admin-Ansicht `#/admin` nur für eine feste `user_id` (Policy, kein Service-Key), `ban(user)` und `unban(user)` nur für diese ID | SQL: Nicht-Admin kann nicht bannen; gebannter Benutzer verschwindet aus `top_scores` |
| 3.5 | `pg_cron`: anonyme Benutzer ohne Lauf und ohne Anmeldung seit 90 Tagen löschen | SQL: Funktion löscht nur passende Benutzer |

---

## Phase 4: Server-Guthaben und Transaktionsbuch (v3.0.0)

Grösster Eingriff: alle Spielseiten hängen dann am Server. Vor dem Ausplanen festlegen: `max_mult` pro Spiel (aus `src/games/arcade.ts`, `slots.ts`, `roulette.ts` …) und die Zeitlimits pro Spiel.

| Aufgabe | Inhalt | Test |
|---|---|---|
| 4.1 | Migration `005_wallet.sql`: `wallets`, `ledger`, `rounds`, `games (id, max_mult, timeout interval)` wie Konzept 2.3; Trigger legt bei neuem Benutzer eine Geldbörse mit 10 000 und einer Ledger-Zeile `start` an | SQL: Startguthaben und Ledger-Summe gleich |
| 4.2 | `open_round`, `close_round`, `claim_bonus` (1 000 alle 15 min, unter 100 sofort 5 000, wie `state.svelte.ts`) | SQL: Einsatz > Guthaben wirft; zweite offene Runde im selben Spiel verfällt die erste; Auszahlung > `stake × max_mult` wirft; Bonus zu früh wirft; 61. Runde in einer Minute wirft; zwei gleichzeitige `open_round` (zwei Verbindungen) können das Guthaben nicht unter 0 drücken |
| 4.3 | `expire_rounds()` per `pg_cron` alle 10 min; `audit_ledger()` nachts: `sum(delta) = balance` für alle, Abweichungen in `audit_log` | SQL für beide |
| 4.4 | Einmalige Übernahme: `import_wallet()` liest `saves` `betly:wallet` (höchstens 1 Mio., einmal pro Benutzer) | SQL: zweiter Aufruf ändert nichts |
| 4.5 | `state.svelte.ts`: `stake` → `openRound(game, amt)`, `settle`/`credit` → `closeRound(payout)`. Lokal sofort buchen, Server im Hintergrund, bei Fehler auf den Serverstand zurücksetzen und Toast zeigen; `risk` aus Phase 0 entfällt (der Server kennt offene Runden); Offline → Einsatz-Knöpfe gesperrt mit Hinweis | Browser: Netz im Flug kappen → Rücksetzung sichtbar; zwei Tabs gleichzeitig → kein Minus |
| 4.6 | Alle Seiten mit `stake`/`settle`/`credit` auf die neue Schnittstelle (eine Spielfamilie pro Teilaufgabe, nacheinander) | pro Familie: ein Gewinn, ein Verlust, ein Abbruch im Browser |
| 4.7 | `saves`-Trigger: `betly:wallet` wird ignoriert; Datenschutz-Text; Release 3.0.0 (inkompatibel: alte Clients können nicht mehr buchen) | SQL-Test |

---

## Phase 5: Sammelkarten-Grundlage (v3.1.0)

Parallel liefert der Nutzer die Bilder (Gemini, Vorgaben in Konzept 4.1) nach `src/assets/cards/<id>.webp`. Fehlt ein Bild, zeigt die Karte eine Silhouette.

| Aufgabe | Inhalt | Test |
|---|---|---|
| 5.1 | `src/games/cards.ts`: Katalog Serie 1 (120 Karten: id, series, rarity, game, stats [Tempo, Glück, Köpfchen, Panzerung], Namen und Kurztexte DE/EN), Seltenheiten und Packs wie Konzept 4.3; `scripts/cards-sql.ts` erzeugt daraus die Inserts für die Migration | Engine-Test: 60/30/18/9/3 pro Seltenheit, IDs eindeutig, keine Namen aus einer Sperrliste realer Spiele und Personen |
| 5.2 | Migration `006_cards.sql`: `cards`, `inventory`, `packs`, `pack_opens`, `dust` wie Konzept 4.5; `open_pack(pack, request_id)` mit `gen_random_bytes`, Garantie-Platz und Mitleids-Zähler 40 | SQL: 2 000 Basis-Packs → Raten im Toleranzband (±2 Prozentpunkte bei Gewöhnlich, Legendär 0,05–0,5 %); jedes Basis-Pack hat ≥ 1 Ungewöhnlich; nach 40 Packs ohne Legendär ist das 41. legendär; Glanz-Anteil 0,5–1,5 %; Guthaben zu klein wirft; gleiche `request_id` zweimal → ein Pack |
| 5.3 | `disenchant(card, shiny, n)` und `craft(card)` | SQL: Splitter-Werte aus Konzept 4.3; mehr zerlegen als vorhanden wirft; reservierte Karten zerlegen wirft |
| 5.4 | `src/components/Card.svelte`: Rahmen aus SVG/CSS in fünf Materialien, Glanz-Effekt, Neigen per Maus und Gyro, `prefers-reduced-motion` | Screenshots aller fünf Stufen in drei Themes |
| 5.5 | Seiten: Pack-Laden mit offenen Raten und Mitleids-Zähler, Öffnungs-Animation, Album `#/album` mit Seiten pro Gruppe, Fortschritt, «Alle Dubletten zerlegen», Belohnungen für volle Seiten und Serien (`claim_album(page)`) | SQL für `claim_album` (einmalig); Browser: Pack öffnen bis Album-Seite voll (Testdaten per SQL) |

---

## Phase 6: Direkt-Tausch (v3.2.0)

| Aufgabe | Inhalt | Test |
|---|---|---|
| 6.1 | `trades` wie Konzept 4.6, `offer_trade`, `accept_trade(id, request_id)`, `decline_trade`, `cancel_trade`, Ablauf per `pg_cron`; Sperren in fester Reihenfolge | SQL: Annehmen verschiebt genau die Karten; zweites Annehmen ändert nichts; Anbieter hat die Karte inzwischen nicht mehr → Fehler, nichts verschoben; Nicht-Freund wirft; zwei gleichzeitige Annahmen kreuzweise (zwei Verbindungen) → kein Deadlock, Summe der Karten unverändert |
| 6.2 | UI: Tausch-Fenster aus dem Album eines Freundes, Eingang und Ausgang mit Status | Browser mit zwei Profilen |

## Phase 7: Markt (v3.3.0)

| Aufgabe | Inhalt | Test |
|---|---|---|
| 7.1 | `listings` wie Konzept 4.6, `list_card` (Google-Konto, 7 Tage alt, Preisband, höchstens 20 offen), `buy_listing(id, request_id)` mit 5 % Gebühr, `cancel_listing`; Schiebe-Regel (3 Käufe in 24 h zwischen denselben Konten → Meldung an `reports`) | SQL: Gast kann nicht verkaufen; Preis ausserhalb des Bands wirft; Kauf bucht −Preis / +95 %; eigenes Angebot kaufen wirft; zwei Käufer gleichzeitig → genau einer bekommt die Karte; Ledger-Prüfung nach 500 zufälligen Käufen ohne Abweichung |
| 7.2 | UI: Markt pro Karte (günstigstes Angebot, letzte 10 Verkäufe, Median), eigene Angebote | Browser |

## Phase 8 (optional): Kosmetik-Shop (v3.4.0)

| Aufgabe | Inhalt | Test |
|---|---|---|
| 8.1 | `shop_items (id, kind, price)`, `owned_items`, `buy_item(id, request_id)`; Artikel aus Konzept 4.8 (Lackierungen, Skins, Titel, Rahmen, Kartenrücken, Themes, Tracks, Emotes, Namensänderung) | SQL: doppelt kaufen wirft; zu wenig Guthaben wirft |
| 8.2 | Freischaltungen in den bestehenden Auswahlen (`myPaint`, `skin`, `settings.theme`, `settings.cards`, BGM) prüfen `owned_items`; das Garage-Geheimnis bleibt zusätzlich gültig | Browser |

## Phase 9 (optional): Quartett-Duell und Turniere (v3.5.0+)

| Aufgabe | Inhalt | Test |
|---|---|---|
| 9.1 | `src/games/duel.ts`: Regeln aus Konzept 4.7, Bot | Engine-Tests: Gleichstand-Regel, Ende nach 10 Zügen, Bot wählt den stärksten Wert |
| 9.2 | `src/pages/Duel.svelte` mit `Room`, Einsatz über `openRound`/`closeRound`, Decks aus `inventory` (Server prüft den Besitz beim Rundenstart) | Browser mit zwei Profilen |
| 9.3 | Wochen-Turniere: `tournaments (id, board, week, fee)`, `join_tournament`, Topf 70 %, Auszahlung 50/30/20 per `pg_cron` am Montag; nur geprüfte Läufe | SQL: Auszahlung genau einmal, Summe = 70 % der Startgelder |

## Phase 10: Erfolge pro Spiel (erledigt: 10.1/10.3 in v3.18.0, 10.2 in v3.23.0–v3.25.0, Mehrspieler-Erfolge in v3.19.0 und v3.25.0 aus dem Ledger; Panzer-Abschüsse offen, der Server kennt keine Abschüsse)

Ziel: Jeder soll auch andere Spiele ausprobieren. Jedes Spiel bekommt einige Erfolge, z. B. 100 Panzer zerstören in Pappkameraden, 3 Siege nacheinander im Jass, 2 Siege nacheinander im Blackjack.

| Aufgabe | Inhalt | Test |
|---|---|---|
| 10.1 | `achievements (id, game, goal)`, `achievement_progress (user_id, id, n, done_at)`; Fortschritt nur vom Server (aus `ledger`/`runs`/Raum-Ergebnissen), Serien («nacheinander») über den letzten Ausgang je Spiel | SQL: Serie bricht bei Niederlage ab; doppelt gutschreiben geht nicht |
| 10.2 | Pro Spiel eine exklusive Karte, die es nur über die Erfolge dieses Spiels gibt (nicht in Packs, Schwarzmarkt, Wonder Pick, nicht herstellbar) | SQL: Karte kommt in keiner Pack-/Markt-Ziehung vor |
| 10.3 | Erfolgs-Übersicht im Tresor und im Spiel (Fortschrittsbalken, Hinweis auf noch nicht gespielte Spiele) | Browser |
