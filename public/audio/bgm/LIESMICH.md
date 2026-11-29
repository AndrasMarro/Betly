# Musik für Cardboard Tanks

Eigene Musikstücke kommen in diesen Ordner und werden dauerhaft mit dem Repo gespeichert und mit ausgeliefert.

1. Die Datei (`.mp3` oder `.ogg`, am besten 44,1 kHz) hier ablegen, z. B. `marsch-1.mp3`.
2. Den Dateinamen in `playlist.json` eintragen:

   ```json
   { "tracks": ["marsch-1.mp3", "marsch-2.ogg"] }
   ```

3. Committen und pushen.

Die Stücke laufen der Reihe nach mit einer kurzen Überblendung. Ein einzelnes Stück läuft als nahtlose Schleife.
Ist die Liste leer oder lädt keine Datei, spielt der eingebaute Spielzeugmarsch (Web Audio, `src/lib/tanks3d/bgm.svelte.ts`).
Lautstärke, Tempo und Überblendung stehen oben in dieser Datei unter `MUSIC`.
