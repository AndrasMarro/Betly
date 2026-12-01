// Replay-Prüfung Memory solo (Bretter 'memory-<Karten>-<easy|normal|hard>'). Aufnahme durch die Seite (nur Solo mit Lauf):
//   Tick = laufende Nummer der Karte, die umgedreht wird (0, 1, 2, …; zwei Karten = ein Zug), Code = Kartenindex (Identität, nicht
//   die Anzeigeposition: das Tauschen im Modus «hard» ist rein optisch). Aufgezeichnet wird nur, was flip() annimmt. `ticks` = Anzahl Karten.
//   Zufall: deal(Karten / 2, 'symbols', rng(seed)). Das Thema ist fest 'symbols' (sonst ändert sich der Verbrauch des Generators);
//   die Seite muss im gewerteten Lauf so mischen. Score = Züge (turns), der Lauf muss alle Paare finden.
import type { Replay } from '../replay.ts';
import { rng } from '../../lib/daily.ts';
import { deal, SIZES } from '../memory.ts';
import { fail, tracker, type Result } from './util.ts';

export function play(r: Replay): Result {
  const m = /^memory-(\d+)-(easy|normal|hard)$/.exec(r.board);
  if (!m || !SIZES.some((s) => s.n === +m[1])) return fail('board');
  if (r.inputs.length !== r.ticks) return fail('ticks');
  const n = +m[1], faces = deal(n / 2, 'symbols', rng(r.seed));
  const owned = new Set<number>();
  let first = -1, turns = 0;
  const T = tracker(r, () => [turns, first, owned.size, ...[...owned].sort((a, b) => a - b)]);
  for (let k = 0; k < r.ticks; k++) {
    T.at(k);
    const [t, i] = r.inputs[k];
    if (t !== k || i >= n || owned.has(i) || i === first) return fail('input', k, T.hashes);
    if (first < 0) { first = i; continue; }
    turns++;
    if (faces[first] === faces[i]) { owned.add(first); owned.add(i); }
    first = -1;
  }
  if (first >= 0 || owned.size !== n) return fail('nicht fertig', r.ticks, T.hashes);
  T.at(r.ticks, true);
  return { score: turns, ticks: r.ticks, hashes: T.hashes, ok: true };
}
