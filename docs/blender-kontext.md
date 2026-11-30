# Blender-Kontext für Cardboard Tanks

Für einen lokalen Claude-Chat mit Zugriff auf Blender (Blender-MCP auf `localhost:9876`). Ziel: hochwertigere Modelle in Blender bauen und als GLB ins Spiel bringen, ohne die Spielmechanik anzufassen.

## Projekt in Kürze
- Betly: Svelte 5 + Vite + TypeScript, three.js r170. Regeln stehen in `CLAUDE.md`, also Antworten auf Deutsch, Commits als Andras Marro, jeder Commit mit Version (`vX.Y.Z: …`), CHANGELOG, `package.json` und `src/lib/version.ts` gemeinsam anheben.
- Panzerspiel: Logik in `src/games/tanks.ts`. Nicht ändern: Spielmechanik, Hitboxen, KI, Missionen, Cursor/Vollbild.
- 3D-Renderer: `src/lib/tanks3d.ts` (Szene, Blöcke, Geschosse, Minen, Effekte), `src/lib/tanks3d/arena.ts` (Rahmen, Boden, Tisch, Licht), `tank.ts` (Panzer, heute prozedural im Code), `materials.ts` (prozedurale Holz/Karton-Texturen), `theme.ts` (alle Masse, Farben, Effektwerte).
- Prüfen: `npx svelte-check --threshold warning`, `npm test`, `npm run build`, `npm run dev` (Spiel unter `/Betly/#/tanks`).

## Look
Hochwertige Holz-Spielzeugkiste, eigenes Design (keine Kopie bestehender Spiele):
- Spielfeld aus Honig-Ahorn-Dielen, Rahmen aus Naturholz-Bauklötzen (Buche/Ahorn) auf dunklem Holztablett, Nussbaumtisch im Hintergrund.
- Feste Hindernisse: gestapelte Holzklötze mit Fasen. Zerstörbare: kantige Pappkartons mit Klebeband.
- Panzer: lackiertes Spielzeug mit Klarlack, matte Gummiketten, metallische Rohre, satte Farben.
- Kamera schaut mit 55° schräg von oben. Kleine Details müssen von oben lesbar sein.

## Einheiten und Achsen
- **1 Blender-Einheit = 1 Kachel** (40 Spielpixel). Spielfeld 20 × 14 Kacheln.
- Blender ist Z-up, der glTF-Export dreht auf Y-up: Blender +X bleibt +X, Blender +Z wird oben, Blender −Y wird Spiel +Z (nach unten im Bild). Export mit `export_yup=True` (Standard).
- **Vorne = +X.** Ein Panzer mit Winkel 0 schaut im Spiel nach rechts.
- Ursprung jedes Modells: Mitte der Grundfläche auf dem Boden (Z = 0).

## Masse (aktuelle Werte aus `theme.ts`)
| Objekt | Grundfläche | Höhe | Hinweise |
|---|---|---|---|
| Panzer | ca. 1.08 × 1.0 (Skalierung 1.1 eingerechnet) | Deck 0.46, Turmdach ca. 0.85 | Trefferkreis nur 0.75 Kacheln Ø. Breiter als ~1.0 ragt in Wände. |
| Turm | Radius ca. 0.31, dreht um die Panzermitte | | Pivot genau über dem Ursprung |
| Rohr | Höhe 0.66, Mündung endet ca. 0.6–0.68 vor der Mitte | | Dort starten die Geschosse |
| Holzwand-Block | max. 0.98 × 0.98 | 1.3 | zwei gestapelte Klötze mit Fuge |
| Karton | max. 0.94 × 0.94 | 1.2 | kantig, Fase ~0.03 |
| Granate | Radius 0.12, Länge 0.4 | fliegt auf 0.66 | Rakete: Radius 0.1, Länge 0.56 |
| Mine | Radius ~0.22 | flach | Lampe oben, blinkt |

Die Grundfläche darf nie grösser als eine Kachel sein. Die Kollision rechnet in 2D und weiss nichts von der Optik.

## Anforderungen an Modelle für das Spiel
- **Low-Poly mit Fasen:** Bevel-Modifier, Ziel unter ~3 000 Dreiecke pro Panzer, unter ~500 pro Block. Viele Instanzen gleichzeitig.
- **Benannte Teile**, damit der Code sie bewegen kann:
  - `hull`: alles Starre am Rumpf.
  - `turret`: Gruppe mit Pivot über dem Ursprung, dreht um Z.
  - `gun`: Kind von `turret`, Rohr entlang +X, wird für den Rückstoss entlang X verschoben.
  - `wheel_*`, `sprocket_*`: Räder mit Pivot in der Radmitte (drehen sich beim Fahren).
  - `tracks`: Kettenband. Die UV-Mapping-Richtung sollte entlang der Kette laufen, damit eine Texturverschiebung das Laufen zeigt.
- **Materialnamen** für die Einfärbung je Gegnertyp:
  - `paint_body`: Hauptfarbe.
  - `paint_shade`: dunklere Zweitfarbe.
  - `paint_trim`: helle Akzentfarbe.
  - `rubber`, `steel`, `gun_metal`.

  Farben je Typ stehen in `TANK_PAINT` in `theme.ts` und werden im Code gesetzt. Im Modell genügen neutrale Platzhalterfarben.
- **PBR:** Principled BSDF mit Base Color, Roughness und Metallic. Texturen klein halten (≤ 512 px) oder ganz ohne Texturen arbeiten, Farbe kommt dann aus dem Material. Nichts backen, was sich per Typ ändern soll.
- **Export:** glTF Binary (`.glb`), „Apply Modifiers“ an, keine Kameras und Lichter, +Y up. Ablage in `src/assets/tanks/<name>.glb`. Die Blender-Quelle als Skript `scripts/blender/<name>.py` (bevorzugt, damit reproduzierbar) oder `.blend` daneben.

## Einbau ins Spiel (Hinweise für den Code-Teil)
- Der Panzer kommt heute aus `src/lib/tanks3d/tank.ts` (`tankKit().make(kind, p2)` liefert `{ root, pose(), fire(), setOpacity(), dispose() }`). Ein GLB-Panzer muss dieselbe Schnittstelle erfüllen:
  - GLB einmal laden (`GLTFLoader`) und pro Panzer klonen.
  - `paint_*`-Materialien pro Typ einfärben. Das Phantom braucht eigene Materialien für die Transparenz.
  - Nodes `turret`, `gun` und die Räder für `pose()`/`fire()` übernehmen.
- Blöcke und Kartons sind `InstancedMesh` in `tanks3d.ts`. Für GLB-Varianten die Geometrie aus dem GLB als Instanz-Geometrie nehmen, nicht pro Block ein Mesh.
- Alles Geladene beim Aufräumen `dispose()`n. Vorschau-Renderer (`createView(host, { lite: true })`) für Anleitung und Gegnerliste dürfen nicht spürbar langsamer werden.
- Neue Werte (Pfad, Skalierung, Versatz) in `theme.ts` eintragen, mit Kurzkommentar.

## Vorhandene Assets und Skripte
- `scripts/blender/fetch-polyhaven.sh`: lädt die Poly-Haven-Texturen (CC0) und das Studio-HDRI, rechnet sie aufs Web-Budget herunter (`src/assets/tanks/tex/`).
- `scripts/blender/hdri.py`: HDRI auf 512×256 (`src/assets/tanks/studio.hdr`), ohne die Lichter zu beschneiden.
- `scripts/blender/carton.py`: Karton mit gebackener Wellpappe und Packband → `src/assets/tanks/carton.glb`.
- Ausführen per Blender-MCP oder `blender -b -P <skript>`. Laden im Spiel: `src/lib/tanks3d/assets.ts`.

## Vorgehen im lokalen Chat
1. In Blender per MCP modellieren, Zwischenstände per Viewport-Screenshot prüfen. Besonders die Ansicht schräg von oben (55°) beurteilen.
2. Masse gegen die Tabelle oben prüfen, vor allem Grundfläche ≤ 1 Kachel und Rohrhöhe 0.66.
3. Als GLB exportieren, das erzeugende Skript bzw. die `.blend` mit ablegen.
4. Einbauen, `npm run dev` starten, im Spiel ansehen, Checks laufen lassen, committen.
