# Hinweise für KI-Agenten (Codex, Antigravity u. a.)

Alle Projektregeln stehen in `CLAUDE.md` (gilt für jeden Agenten, nicht nur Claude): Deutsch, Struktur, Checks, Commit-Format mit Version, keine Secrets.
Offene Aufgaben stehen in `TO-DO.md`; nimm Punkte mit **[extern ok]**.

## Arbeitsweise
- **Ein Thema pro Commit/Release.** Nicht mehrere Features in einen Commit packen; was nicht dazugehört, kommt als neuer Punkt in `TO-DO.md`.
- **Push auf `main` geht sofort live** (GitHub Pages). Experimente und «Test-Commits» gehören auf einen eigenen Branch, nicht auf `main`.
- **Vor jedem Commit:** `npx svelte-check --threshold warning` (keine neuen Fehler), `npm test`, `npm run build`; bei Änderungen in `supabase/migrations/` zusätzlich `npm run test:sql`.
- **`TO-DO.md`:** nur streichen, was wirklich umgesetzt **und geprüft** ist. Was nur im Browser/mit Login prüfbar ist, als **[Andras]** stehen lassen bzw. neu eintragen.
- CHANGELOG-Eintrag: ein bis zwei Sätze, was sich für Spieler ändert.

## Sicherheit (Spielgeld, Erfolge, Karten)
- **Nie dem Client vertrauen.** Belohnungen, Erfolge, Ranglisten und Wertungen nur aus Serverdaten: gebuchte Einsätze/Auszahlungen (`ledger`), geprüfte Läufe (`runs` mit `verify_run`/Replay), Server-Spielzustand. Eine RPC, mit der ein Konto selbst «ich habe X geschafft» meldet, ist ein Exploit.
- SQL-Funktionen: `security definer set search_path = ''`, `revoke all … from public, anon, authenticated`, nur nötige `grant`s, idempotent (mehrfach ausführbar).
- Tests pro neuer Server-Funktion: Normalfall **und** wichtigster Missbrauch (fremdes Konto, doppelt abholen, ohne Berechtigung).
- Datenbank-Änderungen nur als neue Datei in `supabase/migrations/`; ausführen tut sie Andras im Supabase SQL Editor.
