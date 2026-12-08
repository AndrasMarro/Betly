// Replay-Prüfung Crossy (Brett 'crossy'). Aufnahme durch die Seite:
//   Vor jedem Aufruf von tick(r, inputs) steht ein Zähler `n` (Start 0). Alle Eingaben dieses Aufrufs werden in Reihenfolge mit
//   push(n, Code) aufgezeichnet, danach n++. Code 0..3 = Index in DIRS, 4 = 'cash'. `ticks` = Anzahl tick()-Aufrufe inklusive desjenigen,
//   in dem das Ereignis `end` (Tod oder Auszahlung) kam. Score = r.score.
//   Spiel: r = newRun(rng(seed)) mit rng aus src/lib/daily.ts, dann r.phase = 'play'.
import type { Replay } from '../replay.ts';
import { rng } from '../../lib/daily.ts';
import { newRun, tick, type Dir, type CInput } from '../crossy.ts';
import { fail, tracker, type Result } from './util.ts';

export const DIRS: Dir[] = ['up', 'down', 'left', 'right'];
const PHASES = ['ready', 'play', 'dead'];

export function play(r: Replay): Result {
  if (r.board !== 'crossy') return fail('board');
  const run = newRun(rng(r.seed));
  run.phase = 'play';
  const T = tracker(r, () => [run.score, run.row, Math.round(run.x * 1000), Math.round(run.cam * 1000), PHASES.indexOf(run.phase)]);
  let k = 0, ended = false, coins = 0;
  for (let t = 0; t < r.ticks; t++) {
    T.at(t);
    if (ended) return fail('tot vor Ende', t, T.hashes);
    const ins: CInput[] = [];
    for (; k < r.inputs.length && r.inputs[k][0] === t; k++) {
      const code = r.inputs[k][1], d = code === 4 ? 'cash' : DIRS[code];
      if (!d) return fail('input', t, T.hashes);
      ins.push(d);
    }
    if (k < r.inputs.length && r.inputs[k][0] < t) return fail('input', t, T.hashes);
    tick(run, ins, (e) => { if (e.k === 'end') ended = true; else if (e.k === 'coin') coins++; });
  }
  if (k !== r.inputs.length) return fail('Eingabe nach Ende', r.ticks, T.hashes);
  if (!ended) return fail('nicht beendet', r.ticks, T.hashes);
  T.at(r.ticks, true);
  return { score: run.score, ticks: r.ticks, hashes: T.hashes, ok: true, ...(coins >= 15 ? { feats: ['crossy-feat-highway'] } : {}) };
}
