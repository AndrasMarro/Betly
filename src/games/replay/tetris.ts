// Replay-Prüfung Tetris (Brett 'tetris'). Aufnahme durch die Seite:
//   Vor jedem Aufruf von tick(g, ctl, inputs) steht ein Zähler `n` (Start 0). Alle Eingaben dieses Aufrufs werden in Reihenfolge mit
//   push(n, Code) aufgezeichnet, danach n++. Code = KEYS.indexOf(k) + (up ? 8 : 0) + (touch ? 16 : 0), KEYS siehe unten.
//   `ticks` = Anzahl tick()-Aufrufe inklusive desjenigen, in dem das Spiel endete (g.over). Score = g.score.
//   Spiel: newGame(seed, 1) + newCtl(); kein Versus, kein Garbage.
import type { Replay } from '../replay.ts';
import { newGame, newCtl, tick, type Key, type Input } from '../tetris.ts';
import { fail, tracker, type Result } from './util.ts';

export const KEYS: Key[] = ['left', 'right', 'down', 'cw', 'ccw', 'drop', 'hold'];

export function play(r: Replay): Result {
  if (r.board !== 'tetris') return fail('board');
  const g = newGame(r.seed, 1), c = newCtl();
  const T = tracker(r, () => [g.score, g.lines, g.level, g.cur.x, g.cur.y, g.cur.r, g.board.reduce((a, b) => a + b, 0)]);
  let k = 0, quad = false;
  for (let t = 0; t < r.ticks; t++) {
    T.at(t);
    if (g.over) return fail('tot vor Ende', t, T.hashes);
    const ins: Input[] = [];
    for (; k < r.inputs.length && r.inputs[k][0] === t; k++) {
      const code = r.inputs[k][1], key = KEYS[code & 7];
      if (!key || code >= 32) return fail('input', t, T.hashes);
      ins.push({ k: key, ...(code & 8 ? { up: true } : {}), ...(code & 16 ? { touch: true } : {}) });
    }
    if (k < r.inputs.length && r.inputs[k][0] < t) return fail('input', t, T.hashes);
    tick(g, c, ins);
    if (g.cleared.length === 4) quad = true;
  }
  if (k !== r.inputs.length) return fail('Eingabe nach Ende', r.ticks, T.hashes);
  if (!g.over) return fail('nicht beendet', r.ticks, T.hashes);
  T.at(r.ticks, true);
  return { score: g.score, ticks: r.ticks, hashes: T.hashes, ok: true, ...(quad ? { feats: ['tetris-feat-quad'] } : {}) };
}
