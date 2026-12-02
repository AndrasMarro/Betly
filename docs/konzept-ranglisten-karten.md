# Konzept: Ranglisten und Sammelkarten

Stand: Dezember 2026 (v2.47.0). Nur Konzept, noch nichts umgesetzt. Aufbau auf `docs/konzept-accounts.md`.

**Entscheidungen des Nutzers (Rückfragen vom 1.12.2026):**

| Frage | Entscheid |
|---|---|
| Priorität | Ranglisten zuerst. Die Kartenbilder macht der Nutzer selbst mit Gemini. |
| Anmeldung | Gäste dürfen sich auch eintragen. |
| Handel | Karten auch gegen Credits (Marktplatz), nicht nur Karte gegen Karte. |
| Schutz | Streng: Replays prüfen. Dazu ein Transaktionsbuch: Wer ein Spiel verlässt, verliert den gesetzten Einsatz. |

---

## 1. Ausgangslage

### 1.1 Spiele mit Bestwert

Alles liegt heute nur im `localStorage`. Mit Konto wird es über die Tabelle `saves` gespiegelt, aber niemand ausser dem Besitzer sieht es.

| Spiel | Schlüssel | Bestwert heute | Zufall in `src/games/` | Replay-tauglich? |
|---|---|---|---|---|
| Tetris | `betly:tetris` | `best` (Punkte) | eigener Seed-Generator `rng(seed)`, 7-Bag | ja, Seed + Eingaben; fester Zeitschritt nötig |
| 2048 | `betly:2048` | `best`, `bestTile` | `rnd` übergebbar | ja, sehr billig (Seed + Zugliste) |
| Snake | `betly:snake` | `best.free`, `best.daily` (Tagesrekord) | `rand` übergebbar, schrittbasiert | ja, Seed + Richtung pro Schritt |
| Retro Crossy Run | `betly:crossy` | Zahl (Schritte) | `newWorld(rand)`, `update(w, dt …)` | ja, fester Zeitschritt nötig |
| Minesweeper | `betly:ms` | `best[Schwierigkeit]` in Sekunden | `rand` übergebbar | ja, Seed + Klicks; Zeit misst der Server |
| Memory | `betly:memory` | `best["Grösse-Stufe"]` in Zügen | `rnd` übergebbar | ja, Seed + Aufdeckfolge |
| Pappkameraden | `betly:tanks` | `best` (Missionen), `bestRush` (Wellen) | Karten nach Level geseedet, `step(w, dt, inputs, rnd)` | möglich, aber teuer (Physik, KI, Fliesskomma) |
| Wortjagd | `betly:words` | Serie, Tagesrätsel | Tageswort fest | schwach: Lösung ist im Client bekannt |

Reine Glücksspiele (Rocket, Plinko, Mines, Tower …) haben keinen Geschicklichkeits-Bestwert. Eine Rangliste «grösster Gewinn» ist erst fair, wenn der Server würfelt (Stufe 3 aus dem Accounts-Konzept). Sie kommt deshalb **nicht** in die erste Runde.

### 1.2 Supabase heute

- **Auth:** nur Google-OAuth mit PKCE (`src/lib/account.svelte.ts`). `supabase-js` wird erst beim Anmelden nachgeladen. Gäste haben keinen Server-Benutzer.
- **Tabellen:**
  - `saves (user_id, key, data, updated_at)`: eine Zeile pro `betly:*`-Schlüssel, RLS «nur eigene Zeilen». Ein Trigger prüft das Guthaben (0 bis 100 Mio., Runden nur vorwärts).
  - `lotto_tickets` / `lotto_draws` mit `lotto_draw()`: Gast-Einträge über eine Geräte-ID `pid`. Ein Trigger setzt Server-Zeit und `auth.uid()`. Spalten-Grants verstecken `pid`. **Dieses Muster übernehmen wir für Ranglisten.**
  - `delete_me()` löscht das Konto, alles andere fällt per `cascade` mit.
- **Multiplayer** (`src/lib/net.svelte.ts`): Supabase Realtime, Broadcast-Kanal `betly-<spiel>-<code>` plus Presence. Der Browser des Hosts ist die Autorität. Keine Tabellen.
- **Credits** (`src/lib/state.svelte.ts`): `wallet = { balance, lastBonus, biggestWin, rounds }` im `localStorage`, gegen Handbearbeitung mit Prüfsumme und Salz pro Browser versiegelt. Start 10 000, Bonus 1 000 alle 15 min (unter 100 sofort 5 000). Zwei Buchungsarten:
  - `stake()` (in manchen Seiten als `takeStake` importiert) bucht den Einsatz vorab ab, `settle(back, back)` zahlt am Ende aus. So arbeiten fast alle Seiten.
  - Nur `settle(back - einsatz, back)` am Ende, ohne Vorab-Buchung: **Blackjack, Baccarat, Roulette, Rocket, Slots**. Tetris zahlt nur Gewinne aus und hat keinen Einsatz.
  - **Lücke:** Wer bei diesen 5 mitten in der Runde die Seite verlässt (z. B. während die Walzen drehen), verliert nichts. Genau das soll das Transaktionsbuch (Abschnitt 2) schliessen.

### 1.3 Folgerung

Ranglisten brauchen einen **Server-Benutzer auch für Gäste** und **Runden, die der Server eröffnet** (Seed, Startzeit). Karten und Markt brauchen zusätzlich ein **Guthaben, das nur der Server ändert**. Beides baut auf einem gemeinsamen Fundament auf.

---

## 2. Fundament (für beide Teile)

### 2.1 Gäste als anonyme Supabase-Benutzer

Supabase kann anonym anmelden (`auth.signInAnonymously()`). Der Gast bekommt eine echte `auth.uid()`, RLS funktioniert unverändert, und ein späteres Google-Login hängt die Identität an denselben Benutzer (`linkIdentity`). Dabei geht nichts verloren.

- Im Dashboard «Anonymous sign-ins» einschalten. Gegen Massen-Anmeldungen Captcha (Cloudflare Turnstile, in Supabase eingebaut) nur für die anonyme Anmeldung.
- Anonyme Benutzer laden `supabase-js` erst beim ersten Ranglisten-Eintrag nach. Der schnelle Start bleibt.
- Aufräumen: eine geplante SQL-Funktion löscht anonyme Benutzer ohne Aktivität seit 90 Tagen.
- **Rechte:** Gäste dürfen Ranglisten eintragen und Packs öffnen. **Verkaufen auf dem Markt und Credits empfangen nur mit Google-Konto**, das mindestens 7 Tage alt ist (siehe 4.6). Sonst farmt man mit Wegwerf-Gästen Bonus-Credits und schiebt sie aufs Hauptkonto.

### 2.2 Profile

```sql
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(name) between 2 and 20 and name ~ '^[\p{L}\p{N} ._-]+$'),
  friend_code text not null unique,          -- 6 Zeichen aus ALPHA wie die Raumcodes
  guest boolean not null default true,       -- vom Trigger aus auth.users.is_anonymous gesetzt
  title text,                                -- gekaufter Titel (Abschnitt 5)
  banned boolean not null default false,
  created_at timestamptz not null default now()
);
-- lesen: alle (nur id, name, guest, title); schreiben: nur eigener Name über rename(), mit Sperrliste
```

Namen sind öffentlich. Deshalb gibt es eine Sperrliste (Schimpfwörter, «admin», «betly») und einen «Melden»-Knopf. Echte Promi-Namen werden auf Meldung gesperrt.

### 2.3 Server-Guthaben und Transaktionsbuch

Das ist Stufe 2 aus dem Accounts-Konzept, ergänzt um Runden.

```sql
create table public.wallets (
  user_id uuid primary key references auth.users on delete cascade,
  balance numeric(14,2) not null default 10000 check (balance between 0 and 100000000),
  last_bonus timestamptz, biggest_win numeric(14,2) not null default 0, rounds int not null default 0
);

-- Jede Bewegung, nie geändert, nie gelöscht (ausser per cascade beim Konto-Löschen)
create table public.ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  delta numeric(14,2) not null,
  reason text not null check (reason in ('start','bonus','stake','payout','forfeit','pack','dust','market_buy','market_sell','fee','shop','tournament')),
  ref uuid,                -- Runde, Pack, Angebot …
  created_at timestamptz not null default now()
);

create table public.rounds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  game text not null,
  stake numeric(14,2) not null check (stake >= 0),
  seed bigint not null,                      -- vom Server gewürfelt
  status text not null default 'open' check (status in ('open','settled','forfeit')),
  payout numeric(14,2),
  opened_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index one_open_round on public.rounds (user_id, game) where status = 'open';
```

Funktionen (alle `security definer`, `search_path = ''`, Zeile in `wallets` mit `for update` gesperrt):

| Funktion | Wirkung |
|---|---|
| `open_round(game, stake)` | Prüft `stake <= balance` und Rate (z. B. höchstens 60 Runden pro Minute). Eine noch offene Runde desselben Spiels wird **verfallen** (`forfeit`, Einsatz weg). Bucht `-stake` ins Ledger und gibt `id` und `seed` zurück. |
| `close_round(id, payout, replay?)` | Nur für die eigene, offene Runde. Prüft `payout <= stake × max_mult(game)`. Bei Spielen mit Replay (Abschnitt 3.3) ergibt sich der Gewinn aus der Prüfung, nicht aus dem Client. Bucht `+payout`. |
| `claim_bonus()` | Server-Uhr statt Browser-Uhr. |
| Aufräum-Job (`pg_cron`, alle 10 min) | Offene Runden, die älter als das Zeitlimit des Spiels sind (z. B. 30 min, Panzer 2 h), werden `forfeit`. |

**«Wer geht, verliert den Einsatz»:** Die 5 Seiten ohne Vorab-Buchung werden auf «Einsatz vorab» umgebaut. Das ist eine bewusst verlangte Mechanik-Änderung. Verlassen, Neuladen oder Tab schliessen lässt die Runde offen, der Aufräum-Job oder die nächste Runde verfällt sie. Ein Hinweis beim Verlassen («Laufende Runde: Einsatz verfällt») ist Pflicht.

**Schnelle Anzeige trotz Server:** Der Client bucht sofort lokal (wie heute) und ruft die Funktion im Hintergrund auf. Antwortet der Server mit Fehler, setzt er auf den Serverstand zurück. `localStorage` bleibt nur Zwischenspeicher. Der `betly:wallet`-Eintrag in `saves` fällt weg.

**Offline:** Ohne Verbindung keine Einsätze mehr. Gratis-Modi (Tetris ohne Einsatz usw.) laufen weiter, zählen aber nicht für Ranglisten.

**Multiplayer:** Jeder Spieler eröffnet seine Runde auf dem eigenen Konto. Der Host meldet die Ergebnisse. Ein betrügerischer Host kann einem Gast höchstens `stake × max_mult` zuschieben. Das ist bei Spielgeld vertretbar.

---

## 3. Teil A: Ranglisten

### 3.1 Welche Bretter

| Brett (`board`) | Wert | Sortierung | Prüfung |
|---|---|---|---|
| `tetris` | Punkte (Marathon, Startlevel 1) | absteigend | Replay |
| `g2048` | Punkte | absteigend | Replay |
| `snake` / `snake-daily` | Punkte frei / Tagesherausforderung | absteigend | Replay |
| `crossy` | Schritte | absteigend | Replay |
| `ms-easy`, `ms-medium`, `ms-hard` | Sekunden | aufsteigend | Replay + Serverzeit |
| `memory-<grösse>-<stufe>` | Züge (Solo) | aufsteigend | Replay |
| `tanks-campaign` | höchste Mission | absteigend | Replay pro Mission |
| `tanks-rush` | Wellen | absteigend | Replay |
| `words-daily` | Versuche, dann Zeit | aufsteigend | nur Plausibilität (Lösung ist im Client) |

Nur Läufe mit Standard-Einstellungen zählen (z. B. Tetris ohne Bots, Snake mit festen Mods). Sonst bräuchte jede Variante ein eigenes Brett.

### 3.2 Datenmodell und RLS

```sql
create table public.runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  board text not null,
  seed bigint not null,                    -- vom Server
  version text not null,                   -- src/lib/version.ts, Replays gelten nur für ihre Engine
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  score integer,                           -- Client-Angabe
  replay bytea check (octet_length(replay) <= 262144),
  status text not null default 'open' check (status in ('open','pending','verified','rejected')),
  reason text                              -- Ablehnungsgrund für Moderation
);

-- Bestwert pro Brett, Zeitraum und Person; nur der Prüfer schreibt
create table public.best_scores (
  board text not null,
  period text not null,                    -- 'all' oder '2026-W49' oder '2026-12-01' (Tagesbretter)
  user_id uuid not null references auth.users on delete cascade,
  score integer not null,
  run_id uuid not null references public.runs on delete cascade,
  achieved_at timestamptz not null,
  primary key (board, period, user_id)
);
create index on public.best_scores (board, period, score);

create table public.friends (
  user_id uuid references auth.users on delete cascade,
  friend_id uuid references auth.users on delete cascade,
  accepted boolean not null default false,
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);
```

| Tabelle | anon / authenticated | Schreiben |
|---|---|---|
| `runs` | eigene Zeilen lesen; `replay` nur für den Prüfer | nur über `start_run(board)` und `finish_run(id, score, replay)` |
| `best_scores` | alle lesen (über View mit `profiles.name`, ohne gesperrte Profile) | nur der Prüfer (Service-Rolle) |
| `friends` | eigene Zeilen lesen | `add_friend(code)`, `accept_friend(id)`, `remove_friend(id)` |
| `profiles` | `id, name, guest, title` lesen | `rename(name)` |

- `start_run(board)` gibt `id` und `seed` zurück. Das Spiel startet mit diesem Seed statt mit `Math.random`. Höchstens 120 Läufe pro Stunde.
- `finish_run` setzt `finished_at = now()` und `status = 'pending'`. Sofort abgelehnt wird:
  - eine Dauer unter der Mindestdauer (z. B. Minesweeper schwer unter 10 s),
  - ein Wert über der Obergrenze,
  - ein Replay, das grösser als erlaubt ist.

Bei Läufen mit Einsatz verweist `runs.id` auf die Runde aus `rounds`, damit Einsatz und Rangliste zusammenhängen.

### 3.3 Schutz gegen gefälschte Scores

Gestaffelt, jede Stufe fängt mehr ab:

1. **Server-Seed:** Der Client wählt den Zufall nicht selbst. Kein «neu laden, bis die Steine passen».
2. **Server-Zeit:** `started_at` und `finished_at` kommen vom Server. Minesweeper-Zeiten und Mindestdauern lassen sich nicht fälschen.
3. **Grenzen im SQL:** Obergrenze pro Brett, Rate pro Stunde, Version muss aktuell sein.
4. **Replay-Prüfung (streng):** Der Client schickt die Eingaben, kompakt als `[tick, taste]`-Paare, deflate-komprimiert. Ein Prüfer spielt sie mit **demselben Code aus `src/games/*.ts`** und dem Server-Seed nach. Erst wenn der nachgespielte Wert gleich dem gemeldeten ist, gilt der Lauf als `verified` und kommt in `best_scores`.

**Wo der Prüfer läuft:** Empfohlen ist eine **GitHub Action**, alle 10 Minuten plus von Hand auslösbar, in Node 22.

- Sie holt `pending`-Läufe mit dem Service-Key aus den GitHub-Secrets, spielt sie nach und schreibt das Ergebnis.
- Gratis, ohne enges CPU-Limit, und sie importiert die TypeScript-Engines direkt.
- Supabase Edge Functions haben ein knappes CPU-Budget pro Aufruf (aktuelle Grenze vor dem Bau in der Supabase-Doku prüfen). Für einen 5-Minuten-Panzerlauf mit KI reicht das kaum. Eine Edge Function lohnt sich höchstens für billige Spiele (2048, Snake, Memory), wenn der Eintrag sofort erscheinen soll.
- Folge: Ein neuer Rekord erscheint nach bis zu 10 Minuten. In der UI steht «wird geprüft».

**Voraussetzungen im Spielcode (pro Spiel einmalig):**

- **Fester Zeitschritt** für die Echtzeitspiele Tetris, Crossy und Panzer: Die Logik läuft in festen Ticks (z. B. 1/60 s), die Grafik interpoliert. Eingaben werden dem Tick zugeordnet. Das ändert nicht die Spielmechanik, nur die Taktung.
- Jeder Zufall kommt aus dem übergebenen Generator. Kein `Math.random` in der Logik, auch nicht in der KI (`tanks.ts` hat Stellen mit `rnd = Math.random` als Standard).
- **Fliesskomma beim Panzer:** `Math.sin`/`cos`/`atan2` können zwischen Browser-Engines im letzten Bit abweichen. Deshalb:
  - der Client schickt alle 5 s einen Prüfwert des Zustands,
  - weicht das Nachspielen erst spät ab und liegt der Wert im Rahmen, geht der Lauf an die Moderation statt in die Ablehnung,
  - nach Messung entscheiden, ob Firefox und Safari mitspielen dürfen.
- Engine-Version im Replay. Nach einem Spiel-Update werden alte, noch ungeprüfte Replays mit der alten Engine geprüft (der Prüfer checkt die Version per `git worktree` aus) oder verworfen.

**Was trotzdem bleibt:** Bots, die echte Eingaben erzeugen (z. B. ein Tetris-Solver). Gegenmittel: Moderation per «Melden», ein Ausreisser-Alarm (neuer Rekord mehr als doppelt so hoch wie Platz 2 → von Hand prüfen) und ein Bann über `profiles.banned`.

### 3.4 Ranglisten-Arten

- **Global (`period = 'all'`):** Bestwert pro Person.
- **Wöchentlich:** Zeitraum nach ISO-Woche in Zürcher Zeit, `to_char(now() at time zone 'Europe/Zurich', 'IYYY-"W"IW')`, Wechsel am Montag um 00:00. Der Prüfer schreibt jeden verifizierten Lauf in `all` **und** in die laufende Woche. Alte Wochen bleiben als Archiv («Sieger KW 48»).
- **Täglich:** nur für Tagesherausforderungen (`snake-daily`, `words-daily`). Alle haben denselben Tages-Seed, der vom Server kommt (dieselbe Formel wie `daily.ts`, aber serverseitig).
- **Freunde:** dieselbe Abfrage, gefiltert auf `friends` mit `accepted`. Freunde fügt man über den 6-stelligen Freundescode hinzu, nicht über E-Mail-Suche (Datenschutz). Der Code steht im Profil und lässt sich als Link `#/friend/ABC123` teilen.
- **Gäste** stehen in allen Listen, mit kleinem «Gast»-Zeichen. Ein Filter «nur Konten» ist möglich.

### 3.5 UI

1. **Im Spiel:** Neben der bestehenden «Rekord»-Anzeige ein kleines Pokal-Symbol mit dem eigenen Rang («#14 diese Woche»). Ein Klick öffnet ein Seitenfenster mit den Top 10, dem eigenen Platz und den Reitern Woche / Global / Freunde.
2. **Nach der Runde:** Im Endbildschirm steht «Neuer Rekord, wird geprüft …» und danach der Rang. Wer zum ersten Mal einträgt, wird nach dem Namen gefragt (der bestehende `askName`-Dialog).
3. **Eigene Seite `#/ranks`:** Kacheln pro Brett mit dem Wochensieger, darin die volle Liste und das Archiv der Wochen. In der Lobby (`Home.svelte`) ein Streifen «Diese Woche vorne» neben dem `TodayStrip`.
4. **Profil-Fenster** (bestehendes Konto-Fenster): Name, Freundescode, Freundesliste, eigene Bestwerte mit Status (geprüft / abgelehnt mit Grund).
5. **Datenschutzerklärung** (`Legal.svelte`) ergänzen: öffentlicher Spielername, Gast-Benutzer, Replays (Eingaben, keine Personendaten).

---

## 4. Teil B: Credits verwenden, Sammelkarten

Voraussetzung ist das Server-Guthaben aus 2.3. Ohne das lassen sich Packs und Markt per Konsole fälschen.

### 4.1 Idee und eigener Stil

«Betly-Karten»: Sammelkarten zu den eigenen Betly-Spielen. Der Aufbau folgt dem allgemeinen Sammelkarten-Standard (Kopfzeile, Bildfenster, Werte, Fusszeile). Der Look ist eigen: **Pappe und Blech**, passend zu den Pappkameraden.

**Abgrenzung (Projektregel «keine Nachbauten»):**

- Kein «KP/HP», keine Lebenspunkte oben rechts, keine Energie- oder Element-Symbole.
- Keine bekannten Rahmenformen, Logos, Kartenrücken oder Markennamen. Rahmen, Stempel, Schriften und Symbole sind eigene Entwürfe.
- Die Typ-Namen (Panzer, Arcade, Slot, Derby, Karten, Kritzel, Ort) sind Betly-Spiele, keine fremden Typen.

**Aufbau einer Karte (5:7, von oben nach unten):**

| Zone | Inhalt |
|---|---|
| Kopfzeile | Name links, **Stärke** als gestempelte Zahl rechts, daneben der **Typ-Stempel** in der Farbwelt des Typs |
| Bildfenster | 5:7-Motiv (Bild 600 × 840 px), bei Full-Art vollflächig hinter dem Rahmen |
| Werte | **Tempo, Glück, Köpfchen, Panzerung** (je 0 bis 9, gestempelt) und ein **Kurztext** (1 bis 2 Zeilen) |
| Fusszeile | Nummer (`014/080`), Set-Kürzel `BTL-01`, Seltenheits-Symbol |

**Typ-Farbwelten:**

| Typ | Farbwelt | Spiele |
|---|---|---|
| Panzer | oliv | Pappkameraden |
| Arcade | neon-türkis | Crossy, Snake, Rocket, Tower, Hop, Mines u. a. |
| Slot | rot-gold | Spielautomaten |
| Derby | grasgrün | Pferderennen |
| Karten | bordeaux | Kartentische, Würfel, Chips |
| Kritzel | tinte-blau | Kritzelpost, Memory |
| Ort | grau | Lobby, Arena, Lotto, Rangliste |

**Seltenheits-Symbole:** Kreis (Common), Raute (Uncommon), Stern (Holo-Rare), Doppelstern (Full-Art), Krone (Gold/Secret).

**Seltenheit und Neige-Effekt:** Der Rahmen zeigt das Material, das Bild den Effekt. Alles per SVG/CSS, Neigung per Maus (3D-Tilt) und Gyro. Bei `prefers-reduced-motion` entfällt die Neigung, der Glanz steht fest.

| Stufe (`rarity`) | Rahmen | Effekt beim Neigen |
|---|---|---|
| 0 Common | Wellpappe, matt | keiner, nur leichte Neigung |
| 1 Uncommon | Packpapier | dezenter Lichtstreifen über dem Rahmen |
| 2 Holo-Rare | Blechrahmen | Regenbogen- und Metall-Holo im Bildfenster |
| 3 Full-Art / Ultra-Rare | Bild läuft vollflächig, schmaler Blechsteg | kräftiges Holo über das ganze Bild, dazu Relief (Prägung per Normalen-Verlauf) |
| 4 Gold / Secret | Goldrahmen | Goldglanz, wandernder Lichtreflex, Secret-Nummer (z. B. `081/080`) |

Rahmen, Name, Werte, Kurztext und Seltenheit zeichnet **der Code**. Gemini liefert nur das Bild im Fenster. So bleiben alle Karten einheitlich, und Übersetzung DE/EN läuft über i18n.

**Vorgaben für die Gemini-Bilder** (Stil-Satz und Motivliste in `docs/karten-motive.md`):

- Format 5:7 hochkant, Export 600 × 840 px, WebP mit Qualität 80, Ziel unter 60 KB.
- Ablage `src/assets/cards/<id>.webp`, geladen über `import.meta.glob` wie bei `Cases.svelte`.
- Ein fester Stil-Satz für alle Bilder, keine Schrift im Bild.
- Keine echten Personen, keine Figuren oder Logos fremder Spiele. Jedes Bild vor dem Einbau von Hand ansehen.

### 4.2 Kartenthemen (Serie 1 «Eröffnung», 80 + 6 Karten)

Serie 1 hat **80 reguläre Karten** (Nummern 001 bis 080) und **6 Secret-Gold-Karten** (081 bis 086, zählen nicht zu «/080»). Alles sind eigene Betly-Inhalte. Die Einzelkarten stehen in `docs/karten-motive.md`.

| Gruppe | Nummern | Typ | Common | Uncommon | Holo-Rare | Full-Art | Summe | Secret-Gold |
|---|---|---|---|---|---|---|---|---|
| Panzer | 001–014 | Panzer | 6 | 4 | 2 | 2 | 14 | 1 |
| Arcade | 015–026 | Arcade | 6 | 3 | 2 | 1 | 12 | 0 |
| Slot | 027–038 | Slot | 6 | 3 | 2 | 1 | 12 | 1 |
| Derby | 039–046 | Derby | 4 | 2 | 1 | 1 | 8 | 1 |
| Kartentische | 047–056 | Karten | 6 | 2 | 1 | 1 | 10 | 1 |
| Kritzelpost und Memory | 057–066 | Kritzel | 6 | 2 | 1 | 1 | 10 | 1 |
| Orte | 067–072 | Ort | 3 | 2 | 1 | 0 | 6 | 1 |
| Ranglisten-Spezial | 073–080 | Ort (eine Arcade) | 3 | 2 | 2 | 1 | 8 | 0 |
| **Summe** | | | **40** | **20** | **12** | **8** | **80** | **6** |

Prüfung: 40 + 20 + 12 + 8 = 80. Spalte Summe: 14 + 12 + 12 + 8 + 10 + 10 + 6 + 8 = 80. Secret: 1 + 0 + 1 + 1 + 1 + 1 + 1 + 0 = 6.

Ranglisten-Spezialkarten (Pokale, Medaillen, Stoppuhr) kommen wie alle anderen aus Packs. Ein Wochensieger-Bonus (zusätzliche Karte oder Pack) ist später möglich.

Spätere Serien (je 60 bis 80 Karten, Kürzel `BTL-02` …) kommen mit neuen Spielen. Alte Serien bleiben im Album und kommen weiter aus dem Basis-Pack.

### 4.3 Seltenheiten, Raten, Packs

**Zerlegen und Herstellen** (Splitter, Herstellen kostet das 8-fache):

| Stufe | Karten in Serie 1 | Zerlegen gibt | Herstellen kostet |
|---|---|---|---|
| Common | 40 | 5 | 40 |
| Uncommon | 20 | 20 | 160 |
| Holo-Rare | 12 | 80 | 640 |
| Full-Art | 8 | 400 | 3 200 |
| Gold / Secret | 6 | 2 000 | 16 000 |

**Pack-Aufbau (5 Karten):**

| Platz | Inhalt |
|---|---|
| 1 bis 3 | je 1 × Common |
| 4 | mindestens Uncommon |
| 5 (Hit-Slot) | Raten siehe unten |

Platz 4 (Basis-Pack): 90 % Uncommon, 10 % Holo-Rare.

**Hit-Slot, Basis-Pack:**

| Ergebnis | Rate |
|---|---|
| Uncommon | 45 % |
| Holo-Rare | 40 % |
| Full-Art | 12 % |
| Gold / Secret | 3 % |
| **Summe** | **100 %** |

Innerhalb einer Stufe wird gleichverteilt gezogen. Secret-Karten gibt es nur über den Hit-Slot und Herstellen.

| Pack | Preis (Vorschlag) | Karten | Besonderheit |
|---|---|---|---|
| Basis | 2 500 Credits | 5 | Raten wie oben |
| Sammler | 10 000 | 5 | Platz 4 mindestens Holo-Rare, Hit-Slot: Holo 60 %, Full-Art 32 %, Gold 8 % |
| Serien-Pack | 6 000 | 5 | nur aktuelle Serie, Platz 4 mindestens Holo-Rare, sonst Basis-Raten |

- **Mitleids-Zähler** (pro Person, im Server): Nach **25 Packs ohne Full-Art oder Gold** ist der Hit-Slot des nächsten Packs mindestens Full-Art (Rate Gold bleibt, der Rest wird Full-Art). Der Zähler steht sichtbar im Album und wird bei Full-Art oder Gold auf 0 gesetzt.
- **Raten offen zeigen:** Die Tabellen stehen im Pack-Fenster. Jede Öffnung wird in `pack_opens` protokolliert.
- **Server würfelt:** `open_pack` in der Datenbank mit `pgcrypto` (`gen_random_bytes`), nie im Client.
- **Einordnung:** Ein Basis-Pack kostet 2,5 Bonus-Abholungen, also etwa 40 Minuten Bonus. Die Raten stehen in `packs.odds jsonb` und lassen sich ohne Client-Code anpassen.
- Keine Echtgeld-Käufe, nie. Credits gibt es nur durchs Spielen und über den Bonus.

**Erwartungswert (grobe Rechnung, `economist` rechnet vor Phase 5 genau nach):**

Pro Basis-Pack im Mittel: 3,0 Common, 1,35 Uncommon, 0,50 Holo, 0,12 Full-Art, 0,03 Gold. Chance pro Pack für eine bestimmte Karte: Common 7,5 %, Uncommon 6,8 %, Holo 4,2 %, Full-Art 1,5 %, Gold 0,5 %. Nach der Sammelformel (Gleichverteilung, n Karten, Chance p: etwa (ln n + 0,58) / p Packs):

| Ziel | Ohne Splitter | Mit Splitter (Annahme: alle Dubletten werden zerlegt, im Mittel 120 bis 150 Splitter je Pack) |
|---|---|---|
| 80 reguläre Karten | etwa 180 Packs (450 000 Credits), die 8 Full-Art bremsen | etwa 80 bis 90 Packs (200 000 bis 225 000 Credits) |
| alle 86 inkl. Secret | etwa 480 Packs (1,2 Mio. Credits), die 6 Gold bremsen | etwa 230 bis 250 Packs (rund 600 000 Credits) |

Annahmen: Pity wirkt kaum (Chance, 25 Packs ohne Full-Art/Gold zu bleiben, ist 1,7 %). Splitter kaufen zuerst die fehlenden Full-Art, am Ende eine bis zwei Gold. Fazit: Die Serie ist erreichbar, aber ein Langzeitziel, und Gold bleibt Prestige.

### 4.4 Dubletten und Sammelalbum

- **Zerlegen:** Eine Dublette wird zu Splittern (Tabelle in 4.3). Mit Splittern stellt man eine fehlende Karte gezielt her. Knopf «Alle Dubletten zerlegen» (behält 1 Stück, auf Wunsch 2 fürs Tauschen).
- **Album** (`#/album`): Seiten pro Gruppe. Fehlende Karten erscheinen als **Schatten-Umriss** mit Nummer (z. B. `014/080`), ohne Bild, damit man sieht, was fehlt. Fortschritt pro Seite und Serie. Secret-Plätze (081 bis 086) zeigen erst nach dem ersten Fund einen Umriss.
- **Belohnungen fürs Vervollständigen** (einmalig):
  - Seite voll: Titel (z. B. «Panzerkommandant»),
  - Serie voll (80 reguläre): animierter Profilrahmen und 50 000 Credits. Die Secret-Karten sind eine eigene Zugabe (Gold-Rahmen-Variante).
- **Tauschen:** späterer 1:1-Tausch unter Freunden, Details in 4.6 und Phase 6.
- Karten lassen sich anklicken: grosse Ansicht mit Neigen, Kurztext, Link «Spiel öffnen».

### 4.5 Datenmodell Karten

```sql
create table public.cards (            -- Katalog, per Migration befüllt
  id text primary key,                 -- 'tank-hunter'
  series smallint not null,
  number smallint not null,            -- 1..86; Secret ab 81
  secret boolean not null default false,
  rarity smallint not null check (rarity between 0 and 4),  -- 0 common, 1 uncommon, 2 holo, 3 fullart, 4 gold
  type text not null,                  -- 'tank','arcade','slot','derby','cards','doodle','place'
  game text,                           -- 'tanks', für «Spiel öffnen»
  power smallint not null,             -- Stärke (Kopfzeile)
  stats smallint[] not null,           -- {Tempo, Glück, Köpfchen, Panzerung}, für das Duell (4.7)
  unique (series, number),
  check (secret = (rarity = 4))
);                                     -- Namen und Kurztexte stehen in i18n im Client

create table public.inventory (
  user_id uuid references auth.users on delete cascade,
  card_id text references public.cards,
  qty integer not null check (qty >= 0),
  locked integer not null default 0 check (locked between 0 and qty),  -- in Angeboten reserviert
  primary key (user_id, card_id)
);

create table public.packs (id text primary key, price integer not null, slots smallint not null, odds jsonb not null, series smallint);
create table public.pack_opens (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade,
  pack text, cards jsonb, created_at timestamptz default now());
create table public.dust (user_id uuid primary key references auth.users on delete cascade, amount integer not null default 0 check (amount >= 0), pity smallint not null default 0);
```

Die Glanz-Variante (`shiny`) entfällt: Der Effekt gehört jetzt zur Seltenheit. `power` und `stats` sind feste Katalogwerte (Stärke 10 bis 99, Spanne wächst mit der Seltenheit).

RLS: `cards` und `packs` lesen alle. `inventory`, `dust` und `pack_opens` lesen nur die eigenen Zeilen. Für Album-Vergleiche unter Freunden gibt es die Funktion `friend_album(id)`. **Schreiben** geht nur über die Funktionen `open_pack(pack)`, `disenchant(card, n)` und `craft(card)`. Jede läuft in einer Transaktion, sperrt `wallets` und `dust` mit `for update` und bucht ins `ledger`. Gewürfelt wird mit `pgcrypto` `gen_random_bytes` statt `random()`.

### 4.6 Tauschen und Markt (sicher)

**Grundsätze:**

- Alles in **einer** SQL-Funktion = eine Transaktion.
- Zeilen in fester Reihenfolge sperren (nach `user_id`, dann `card_id`), damit sich zwei gleichzeitige Tauschgeschäfte nicht gegenseitig blockieren.
- Angebotene Karten sind ab dem Angebot **reserviert** (`locked`). So kann man dieselbe Karte nicht zweimal verkaufen oder zerlegen.
- `check (qty >= 0)` und `check (locked <= qty)` in der Tabelle sind die letzte Sperre gegen Duplikate, auch bei einem Fehler in einer Funktion.
- Doppelklick-Schutz: Jede Annahme trägt eine vom Client erzeugte `request_id`, die eindeutig sein muss (`unique`).

**Karte gegen Karte (Direkt-Tausch):**

```sql
create table public.trades (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references auth.users on delete cascade,
  to_user uuid not null references auth.users on delete cascade,
  give jsonb not null,      -- [{card, qty}], max. 5 Positionen
  take jsonb not null,
  status text not null default 'open' check (status in ('open','done','declined','cancelled','expired')),
  created_at timestamptz default now(), expires_at timestamptz default now() + interval '3 days'
);
```

- `offer_trade(to_friend_code, give, take)`: Nur unter Freunden. Reserviert `give` beim Anbietenden.
- `accept_trade(id, request_id)`:
  1. Sperrt den Handel (`for update`) und prüft `status = 'open'` und die Frist.
  2. Sperrt beide Inventare in fester Reihenfolge und prüft die Bestände.
  3. Verschiebt die Karten, gibt die Reservierung frei, setzt `done` und schreibt ins `trade_log`.
  
  Wirft ein Schritt einen Fehler, rollt Postgres alles zurück.
- Ablehnen, Zurückziehen und Ablauf (`pg_cron`) geben die Reservierung frei.

**Karte gegen Credits (Markt):**

```sql
create table public.listings (
  id uuid primary key default gen_random_uuid(),
  seller uuid not null references auth.users on delete cascade,
  card_id text not null references public.cards,
  price integer not null,
  status text not null default 'open' check (status in ('open','sold','cancelled','expired')),
  buyer uuid references auth.users, created_at timestamptz default now(), sold_at timestamptz
);
```

- `list_card(card, price)`:
  - Nur Google-Konten, mindestens 7 Tage alt, nicht gesperrt.
  - Preis muss im **Preisband** der Seltenheit liegen, z. B. Common 50 bis 2 000, Gold 20 000 bis 500 000. Das verhindert, dass man Credits als «Karte für 5 Mio.» an ein Zweitkonto verschiebt.
  - Reserviert die Karte. Höchstens 20 offene Angebote pro Person.
- `buy_listing(id, request_id)`: sperrt das Angebot, dann die Geldbörsen von Käufer und Verkäufer (feste Reihenfolge) und das Inventar. Danach:
  - prüft das Guthaben des Käufers,
  - bucht `-price` beim Käufer und `+price × 0,95` beim Verkäufer,
  - die **5 % Gebühr verschwinden** (Geldsenke gegen Inflation),
  - verschiebt die Karte und setzt `sold`. Alles ins Ledger.
- Nicht beim eigenen Angebot kaufen. Kein Kauf zwischen zwei Konten, die schon 3-mal in 24 h miteinander gehandelt haben (Hinweis auf Schieberei → Moderation).
- Marktansicht: pro Karte das günstigste Angebot, der Verlauf der letzten 10 Verkäufe und der Median als Preis-Orientierung.

**Prüfbarkeit:** Jede Credit-Bewegung steht im `ledger`. Eine nächtliche Prüfung (`sum(delta)` pro Person = `balance`, Summe aller Karten = Summe aus Packs + Herstellen − Zerlegen) meldet Abweichungen. So fällt ein Duplikat-Fehler auf, bevor er sich verbreitet.

### 4.7 Optional: Spielmodus «Quartett-Duell»

Ein kleiner Vergleichsspiel-Modus nach dem bekannten Quartett-Prinzip (gemeinfreie Spielart, eigenes Design):

- Jede Karte hat 4 Werte aus ihrem Spiel: **Tempo, Glück, Köpfchen, Panzerung** (`cards.stats`).
- 2 Spieler bringen je ein Deck aus 10 eigenen Karten mit. Wer am Zug ist, wählt einen Wert, der höhere gewinnt beide Karten. Wer nach 10 Zügen mehr Karten hat, gewinnt.
- Multiplayer über das bestehende `Room` (`net.svelte.ts`) und gegen einen Bot.
- Einsatz in Credits über `open_round`/`close_round`, wie bei den anderen Spielen. **Karten wechseln nicht den Besitzer** (kein Verlust der Sammlung).
- Logik in `src/games/duel.ts` mit Tests, Seite `src/pages/Duel.svelte`.

### 4.8 Weitere Ideen für Credits

Alles reine Spielgeld-Senken. Sie halten die Credits knapp und damit wertvoll.

| Idee | Anknüpfung im Code | Preisidee |
|---|---|---|
| **Panzer-Lackierungen** | `myPaint` und die Paint-Liste gibt es schon | 5 000 bis 50 000 |
| **Panzer-Skins** | `skin`/`garage` (heute geheim und gratis): das Geheimnis bleibt, dazu ein käuflicher Weg | 25 000 |
| **Titel** neben dem Namen in Ranglisten und Tischen | `profiles.title` | 10 000; manche nur über Album oder Ranglisten |
| **Profilrahmen** | Ranglisten, Multiplayer-Sitze | 15 000 |
| **Kartenrücken und Tischfilz** | `settings.cards`, `cards52`, `decks.ts` | 8 000 |
| **Zusätzliche Themes** | `Theme = 'noir' \| 'midnight' \| 'ivory'` | 20 000 |
| **Musik-Tracks** | `public/audio/bgm/` | 5 000 |
| **Emotes am Tisch** (Daumen, Lachen, «Gut gespielt») | Broadcast in `Room` | 3 000 pro Satz |
| **Wochen-Turniere** mit Startgeld (z. B. Tetris, 5 000 Startgeld; 70 % in den Topf, 30 % verschwinden; Top 3 teilen 50/30/20) | `best_scores` mit eigenem `period = 'T-2026-49-tetris'`; nur geprüfte Läufe | Startgeld |
| **Private Tische** mit Mindesteinsatz | `Room` | Tischgebühr 1 % |
| **Namensänderung** | `rename()` | erste gratis, danach 10 000 |

Ausdrücklich **nicht**: Credits gegen Echtgeld oder Echtgeld gegen Credits, Werbung gegen Credits, Auszahlung irgendeiner Art.

---

## 5. Phasenplan und Aufwand

Ein «Tag» entspricht einem Arbeitstag mit der Agenten-Aufteilung aus `CLAUDE.md` (Opus plant und prüft, Sonnet setzt um). Die Zahlen sind grob geschätzt.

| Phase | Inhalt | Aufwand | Version |
|---|---|---|---|
| **0** | Einsatz vorab bei Blackjack, Baccarat, Roulette, Rocket und Slots, Warnung beim Verlassen. Noch lokal, schliesst die Lücke sofort. | 1 Tag | v2.48 |
| **1** | Anonyme Gäste, `profiles` mit Freundescode und Namensprüfung, `runs`, `best_scores`, `start_run`/`finish_run`, Server-Seed in Tetris, 2048, Snake, Crossy, Minesweeper, Memory und Panzer. Ranglisten-UI (Pokal im Spiel, `#/ranks`). Zuerst nur Plausibilität, Status `verified` nach Grenzen. Datenschutz-Text. | 4–5 Tage | v2.49 |
| **2** | Replay-Aufnahme und Prüfer als GitHub Action. Reihenfolge nach Aufwand: 2048, Snake, Memory, Minesweeper (zusammen 2 Tage) → Tetris, Crossy mit festem Zeitschritt (2–3 Tage) → Panzer mit Prüfwerten (4–6 Tage). Ab hier ist der Status `verified` echt. | 8–11 Tage | v2.50–2.52 |
| **3** | Wochen- und Tagesbretter, Archiv, Freundesliste und Freundes-Rangliste, Lobby-Streifen, Melden und Bann. | 2–3 Tage | v2.53 |
| **4** | Server-Guthaben: `wallets`, `ledger`, `rounds`, `open_round`/`close_round`/`claim_bonus`, Umbau von `stake`/`settle`/`credit` in `state.svelte.ts`, Aufräum-Job, Übernahme des alten `saves`-Guthabens, nächtliche Ledger-Prüfung. Betrifft alle 35 Spielseiten. | 5–7 Tage | v3.0 |
| **5** | Karten-Grundlage (80+6 Karten): Katalog, Packs, Album, Zerlegen und Herstellen, Kartenrahmen in SVG/CSS. **Parallel:** Kartenbilder mit Gemini (Nutzer). | 5–6 Tage + Bilder | v3.1 |
| **6** | Direkt-Tausch unter Freunden. | 2–3 Tage | v3.2 |
| **7** | Markt mit Preisbändern, Gebühr und Schiebe-Erkennung. | 3–4 Tage | v3.3 |
| **8** (optional) | Kosmetik-Shop (Lackierungen, Titel, Rahmen, Themes) | 3–4 Tage | v3.4 |
| **9** (optional) | Quartett-Duell, Wochen-Turniere | je 3–4 Tage | v3.5+ |

**Summe:** Ranglisten komplett (Phasen 0–3) etwa 15–21 Tage, davon die Hälfte für die Replay-Prüfung. Karten bis Markt (Phasen 4–7) etwa 15–20 Tage.

**Abkürzung, falls es schneller gehen soll:** Phase 1 und 3 zuerst ausliefern (Ranglisten mit Plausibilität, etwa 7 Tage). Die Replay-Prüfung folgt Spiel für Spiel. Bis dahin tragen nicht geprüfte Bretter den Hinweis «vorläufig».

---

## 6. Risiken und offene Punkte

- **Spielnamen in öffentlichen Ranglisten:** «Tetris» ist ein geschützter Name, «Retro Crossy Run» ist nah an einem bestehenden Spiel. `CLAUDE.md` verbietet Namen bestehender Spiele. Öffentliche Ranglisten und Karten («Arcade-Helden») machen das sichtbarer. **Entscheid des Nutzers (1.12.2026): Die Namen bleiben.** Das Risiko trägt der Betreiber bewusst.
- **Supabase-Gratisplan:**
  - Anonyme Gäste zählen zu den aktiven Nutzern pro Monat (Grenze 50 000).
  - `pg_cron` ist verfügbar.
  - Speicher: Replays bis 256 KB × viele Läufe. Deshalb Replays nicht geprüfter oder abgelöster Läufe nach 30 Tagen löschen. Nur Rekord-Replays bleiben.
- **Fliesskomma-Determinismus beim Panzer:** vor Phase 2 messen (dasselbe Replay in Chrome, Firefox und Safari). Fällt das schlecht aus, bekommt das Panzer-Brett nur die Plausibilitätsprüfung und Moderation.
- **Phase 4 ist ein grosser Eingriff:** Das Guthaben hängt dann vom Netz ab. Vorher prüfen, wie oft Leute offline spielen. Der Gast-Start muss auch ohne Captcha-Hürde flüssig bleiben (Captcha erst beim ersten Server-Aufruf, unsichtbar).
- **Lootbox-Charakter:** Weil es nie Echtgeld gibt, ist das rechtlich unkritisch. Trotzdem: Raten offen zeigen, Mitleids-Zähler einbauen und gezieltes Herstellen anbieten, damit es fair wirkt.
- **Moderation:** Spielernamen, Meldungen und Ausreisser brauchen jemanden, der schaut. Vorschlag: eine kleine Admin-Ansicht, nur für deine `user_id` (Policy auf eine feste ID, kein Service-Key im Browser).
