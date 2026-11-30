# Musik für Cardboard Tanks

Eigene Musikstücke kommen in diesen Ordner und werden dauerhaft mit dem Repo gespeichert und mit ausgeliefert.

1. Die Datei (`.mp3` oder `.ogg`, am besten 44,1 kHz) hier ablegen, z. B. `marsch-1.mp3`.
2. Den Dateinamen in `playlist.json` eintragen:

   ```json
   { "tracks": ["marsch-1.mp3", "marsch-2.ogg"] }
   ```

3. Committen und pushen.

Die Stücke laufen der Reihe nach mit einer kurzen Überblendung. Ein einzelnes Stück läuft als nahtlose Schleife.
Ist die Liste leer oder lädt keine Datei, spielt der eingebaute Militärmarsch (Web Audio, `src/lib/tanks3d/bgm.svelte.ts`).
Lautstärke, Tempo und Überblendung stehen oben in dieser Datei unter `MUSIC`.

## Lautstärke pro Stück (`gain`)

Ein Eintrag in `playlist.json` ist entweder ein Dateiname oder ein Objekt mit `gain` (Faktor, Standard 1):

```json
{ "tracks": ["marsch-1.mp3", { "file": "marsch-2.ogg", "gain": 0.8 }] }
```

## MUSIC-Werte (`src/lib/tanks3d/bgm.svelte.ts`)

| Name | Standard | Wirkung |
| --- | --- | --- |
| `folder` | `audio/bgm/` | Ordner in `public/` mit Stücken und `playlist.json` |
| `level` | 0.75 | Gesamtlautstärke der Musik (0..1) |
| `ducked` | 0.35 | Anteil der Lautstärke während der Pause |
| `crossfade` | 1.5 | Sekunden Überblendung zwischen eigenen Stücken |
| `tempo` | 116 | Marsch: Schläge pro Minute (100 bis 120 marschtypisch); der Countdown tickt im selben Takt (4 Schläge) |
| `lead` | `trumpet` | Marsch: Melodie-Instrument (`trumpet`, `marimba`, `xylophone`, `glockenspiel`, `square`) |
| `bass` | `brass` | Marsch: `brass` = Tuba/Posaune, `oompah` = alter weicher Bass |
| `snare` | `military` | Marsch: `military` = straff mit Rimshot, Flams, Drags; `soft` = alte Snare |
| `harmony` | true | Marsch: zweite Trompete eine Terz tiefer auf langen Tönen |
| `octave` | 0 | Marsch: Melodie um Oktaven verschieben (-1 = tiefer) |
| `swing` | 0 | Marsch: 0..0.3, jede zweite Sechzehntel später |
| `rolls` | true | Marsch: Trommelwirbel in Takt 8 |
| `ghostNotes` | true | Marsch: leise Zwischenschläge der Snare |
| `mix` | alle 1 | Marsch: Faktor je Stimme (`lead`, `bass`, `chords`, `snare`, `kick`, `cymbal`) |

Der Countdown vor jeder Runde richtet den eingebauten Marsch so aus, dass ein Schlag auf seinen Start fällt (`alignBeat`). Bei eigenen Stücken tickt er nur im Tempo von `tempo`.
