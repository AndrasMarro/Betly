# Betly

Spielgeld-Casino im Browser: Svelte 5 (Runes) + Vite + TypeScript, three.js r170, Supabase (Multiplayer). Deploy: GitHub Pages über `.github/workflows/deploy.yml` bei Push auf `main`.

## Struktur
- `src/games/*.ts`: reine Spiellogik, kein DOM. `src/pages/*.svelte`: Seiten. `src/components/`, `src/lib/` (Panzer-3D: `lib/tanks3d/`, Look in `theme.ts`).
- `tests/engine.test.ts`: Tests. Musik: `public/audio/bgm/`.
- Checks: `npx svelte-check --threshold warning`, `npm test`, `npm run build`.

## Regeln
- Antworten auf Deutsch.
- Commits: `git -c user.name="Andras Marro" -c user.email="andras@marro.ch" commit`, keine Co-Authored-By- oder Session-Trailer, keine Modellnamen; Push auf `main`.
- Jeder Commit beginnt mit der Version (`vX.Y.Z: …`, SemVer). Bei jedem Release `src/lib/version.ts`, `package.json` und `CHANGELOG.md` gemeinsam anheben.
- Keine Secrets (Supabase service key, DB-Passwort, OAuth-Secret) und keine private E-Mail in Code, Commits oder Chat.
- Keine echten Promi-Namen; keine Nachbauten bestehender Spiele (Namen, Figuren, Look), nur eigene Designs.
- Spielmechanik nur ändern, wenn ausdrücklich verlangt.
- To-Dos: Was aus einem Auftrag nicht umgesetzt wird (zu viele Wünsche auf einmal, wartet auf Entscheid, ungeprüft), kommt in `TO-DO.md`; Erledigtes dort streichen. Am Ende jeder Antwort die offenen To-Dos als Vorschläge nennen, oder sagen: «Keine Vorschläge, keine offenen To-Dos.» Phasen nebenbei mit ansprechen.

## Delegation
- Opus (Hauptsitzung): Architektur, Plan, schwierige Entscheidungen, Review der Ergebnisse, Commit.
- `scanner` (Haiku): Suchen, Fundstellen, Log- und Fehleranalyse. Zuerst ihn fragen, statt selbst viele Dateien zu lesen.
- `world-3d` (Sonnet): Three.js-Szene, Materialien, Licht, Effekte, Einbau von GLB/Texturen.
- `blender-artist` (Sonnet): Blender (MCP/bpy), Poly-Haven-Texturen/HDRIs, Web-Optimierung, GLB-Export nach `src/assets/tanks/`. Kontext: `docs/blender-kontext.md`.
- `builder` (Sonnet): UI, Svelte-Seiten/Komponenten, CSS, Klänge, Verdrahtung der Spiellogik in der Seite.
- `implementer` (Sonnet): Spiellogik in `src/games/*.ts` samt Tests, sonstige Code-/Config-Änderungen.
- `economist` (Sonnet): Auszahlungsquoten, Exploits, Bonus- und später Karten-Ökonomie nachrechnen; ändert nichts.
- `verifier` (Haiku): Checks, Build, Playwright-Screenshots. Echte Browser-/Sound-Tests mit der Chrome-Extension macht die Hauptsitzung.
- `gendarme` (Sonnet, knapp): einmal pro Phase vor dem Commit, liest nur den Diff, meldet nur Kritisches (DB-Sicherheit, Geld/Wertung, fehlende/aufgeweichte Tests, Ausgelassenes); keine Checks, keine Mutationen. Urteil steht in der ersten Zeile.
- Tempo: ein Release pro Phase; Tests pro neuer Funktion: Normalfall plus wichtigster Missbrauch (bei Geld, Tausch, Markt auch Gleichzeitigkeit); Browser nur ein kurzer Rauchtest pro Release durch die Hauptsitzung (Chrome-Extension); SQL und UI parallel, wenn die Schnittstelle vorher feststeht.
- Node 22 liegt unter `~/.local/opt/node22` (System-Node 18 ist zu alt): `export PATH=$HOME/.local/opt/node22/bin:$PATH`. Agenten-Dev-Server auf Port 5174.
- Nie zwei Agenten gleichzeitig an derselben Datei. Parallel nur bei getrennten Dateien.
- Aufträge an Agenten kurz und vollständig: Ziel, Dateien, was nicht angefasst wird, wie geprüft wird.
