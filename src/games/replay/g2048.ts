// Replay-Prüfung 2048 (Brett 'g2048'). Aufnahme durch die Seite:
//   Tick = laufende Nummer des Zugs (0, 1, 2, …), Code = Richtung, siehe DIRS. Nur Züge, die etwas bewegen (slide().moved),
//   werden aufgezeichnet; `ticks` = Anzahl Züge (auch beim Auszahlen mitten im Spiel). Score = Summe der verschmolzenen Kacheln.
//   Zufall: newBoard(rng(seed)) beim Start, danach spawn(…, rnd) nach jedem Zug, sonst nichts.
import type { Replay } from '../replay.ts';
import { rng } from '../../lib/daily.ts';
import { newBoard, slide, spawn, canMove, top, type Dir } from '../g2048.ts';
import { fail, tracker, type Result } from './util.ts';

export const DIRS: Dir[] = ['left', 'right', 'up', 'down'];

export function play(r: Replay): Result {
  if (r.board !== 'g2048') return fail('board');
  if (r.inputs.length !== r.ticks) return fail('ticks');
  const rnd = rng(r.seed);
  let tiles = newBoard(rnd), score = 0, maxTile = top(tiles);
  const T = tracker(r, () => [score, ...tiles.filter((t) => !t.gone).sort((a, b) => a.y * 4 + a.x - (b.y * 4 + b.x)).flatMap((t) => [t.x, t.y, t.v])]);
  for (let k = 0; k < r.ticks; k++) {
    T.at(k);
    const [t, c] = r.inputs[k], d = DIRS[c];
    if (t !== k || !d) return fail('input', k, T.hashes);
    if (!canMove(tiles)) return fail('nach Spielende', k, T.hashes);
    const s = slide(tiles, d);
    if (!s.moved) return fail('Zug bewegt nichts', k, T.hashes);
    tiles = spawn(s.tiles, rnd);
    maxTile = Math.max(maxTile, top(tiles));
    score += s.gained;
  }
  T.at(r.ticks, true);
  const feats = [...(maxTile >= 1024 ? ['g2048-feat-1024'] : []), ...(maxTile >= 2048 ? ['g2048-feat-2048'] : [])];
  return { score, ticks: r.ticks, hashes: T.hashes, ok: true, ...(feats.length ? { feats } : {}) };
}
