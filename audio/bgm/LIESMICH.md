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
| `level` | 0.4 | Gesamtlautstärke der Musik (0..1), bewusst deutlich unter den Effekten |
| `ducked` | 0.35 | Anteil der Lautstärke während der Pause |
| `crossfade` | 1.5 | Sekunden Überblendung zwischen eigenen Stücken |
| `play` | 0.6 | Anteil der Lautstärke während einer laufenden Runde (nach dem Countdown) |
| `dip` | 0.55 | Anteil der Lautstärke, der bei Schüssen und Explosionen kurz übrig bleibt (1 = kein Ducking) |
| `dipMs` | 260 | Dauer dieses Absenkens in Millisekunden |
| `tempo` | 104 | Marsch: Schläge pro Minute (100 bis 120 marschtypisch); der Countdown läuft im selben Takt (4 Schläge) |
| `lead` | `horn` | Marsch: Melodie-Instrument (`horn` = tiefe Hörner mit Posaune, `trumpet`, `marimba`, `xylophone`, `glockenspiel`, `square`) |
| `bass` | `brass` | Marsch: `brass` = Tuba/Posaune, `oompah` = alter weicher Bass |
| `snare` | `military` | Marsch: `military` = straff mit Rimshot, Flams, Drags; `soft` = alte Snare |
| `harmony` | true | Marsch: zweite Stimme eine Terz tiefer auf langen Tönen |
| `octave` | 0 | Marsch: Melodie um Oktaven verschieben (-1 = tiefer) |
| `swing` | 0 | Marsch: 0..0.3, jede zweite Sechzehntel später |
| `rolls` | true | Marsch: Trommelwirbel in Takt 8 |
| `ghostNotes` | true | Marsch: leise Zwischenschläge der Snare |
| `mix` | alle 1 | Marsch: Faktor je Stimme (`lead`, `bass`, `chords`, `snare`, `kick`, `cymbal`, `toms`) |

Der Marsch ist eine eigene Komposition in c-Moll (A B A', 24 Takte): tiefe Hörner, Posaune und Tuba, grosse Trommel, Taiko-Toms und Snare mit Wirbeln.

Der Countdown vor jeder Runde (`alignBeat`): vier Trommelschläge mit Crescendo und Wirbel, ein Becken auf „Los“, dann beginnt der Marsch neu auf dem Schlag danach. Bei eigenen Stücken tickt er nur im Tempo von `tempo`.

Stumm ist die Musik sofort (ohne Ausblenden), wenn Ton aus, Musik aus oder der HUD-Knopf auf Pause steht oder der Tab versteckt ist (dann schläft auch der AudioContext).
