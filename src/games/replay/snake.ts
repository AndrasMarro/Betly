// Replay-Prüfung Snake (Bretter 'snake' und 'snake-daily'). Aufnahme durch die Seite:
//   Tick = Engine-Schritt (step() zählt 0, 1, 2, …, unabhängig von der Echtzeit). Wird im Schritt `t` eine Richtung aus der Warteschlange
//   genommen (queue.shift()), kommt push(t, Code) mit Code = Index in DIRS (die tatsächliche Richtung, nach Spiegelung). Schritte ohne Eingabe
//   laufen in der aktuellen Richtung weiter. `ticks` = Anzahl step()-Aufrufe inklusive des tödlichen; beim Auszahlen die bis dahin gelaufenen.
//   Zufall: newSnake(mods, rng(seed)), danach step(…, rand) mit demselben Generator. Tagesbrett: Mods = dailyMods(rng(day * 13 + 1)),
//   `day` als Zahl JJJJMMTT (Zürcher Tag des Laufs) wird als zweites Argument übergeben.
import type { Replay } from '../replay.ts';
import { rng } from '../../lib/daily.ts';
import { newSnake, step, dailyMods, DEFAULT_MODS, type Dir } from '../snake.ts';
import { fail, tracker, type Result } from './util.ts';

export const DIRS: Dir[] = ['up', 'down', 'left', 'right'];

export function play(r: Replay, day?: number): Result {
  if (r.board !== 'snake' && r.board !== 'snake-daily') return fail('board');
  if (r.board === 'snake-daily' && !Number.isInteger(day)) return fail('day fehlt');
  const rand = rng(r.seed);
  const s = newSnake(r.board === 'snake' ? DEFAULT_MODS : dailyMods(rng(day! * 13 + 1)), rand);
  const T = tracker(r, () => [s.points, s.body.length, s.body[0].x, s.body[0].y, s.apples.length]);
  let k = 0, last = -1;
  for (let t = 0; t < r.ticks; t++) {
    T.at(t);
    if (!s.alive) return fail('tot vor Ende', t, T.hashes);
    let d: Dir = s.dir;
    if (k < r.inputs.length && r.inputs[k][0] === t) {
      d = DIRS[r.inputs[k][1]];
      if (!d || t <= last) return fail('input', t, T.hashes);
      last = t; k++;
    }
    step(s, d, rand);
  }
  if (k !== r.inputs.length) return fail('Eingabe nach Ende', r.ticks, T.hashes);
  T.at(r.ticks, true);
  return { score: s.points, ticks: r.ticks, hashes: T.hashes, ok: true };
}
