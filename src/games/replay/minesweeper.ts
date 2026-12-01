// Replay-Prüfung Minesweeper klassisch (Bretter 'ms-easy|medium|hard'). Der Wert ist eine Zeit, und die misst der Server ab start_run:
// play() beweist deshalb nur, dass die Eingaben das Brett regelkonform gelöst haben (ok), und liefert als score die in der Aufnahme
// behauptete Zeit in ganzen Sekunden. Der Prüfer vergleicht sie mit der Serverzeit; der Rangwert bleibt die Serverzeit.
// Aufnahme durch die Seite:
//   Tick = Math.floor(performance.now() - t0) in ms seit dem ersten Zug (der erste Zug hat Tick 0). Code = Zelle * 4 + Aktion:
//   MS_OPEN (Zelle öffnen, nur geschlossen und ohne Flagge), MS_FLAG (Flagge umschalten), MS_CHORD (offene Zahl), nur wenn die Aktion
//   wirkte. Ist das Brett hochkant (Handy, tall() in der Seite: Breite und Höhe vertauscht), kommt als erster Eintrag push(0, MS_PORTRAIT).
//   `ticks` = Tick des letzten (gewinnenden) Zugs, danach darf nichts mehr kommen. Zufall: Minen werden beim ersten open() mit
//   rng(seed) gelegt, also muss der Lauf (Seed) vor dem ersten Klick bekannt sein und open(ms, i, by, rand) bekommen den Generator.
import type { Replay } from '../replay.ts';
import { rng } from '../../lib/daily.ts';
import { newGame, open, flag, chord, LEVELS, type MsLevel } from '../minesweeper.ts';
import { fail, tracker, type Result } from './util.ts';

export const MS_OPEN = 0, MS_FLAG = 1, MS_CHORD = 2, MS_PORTRAIT = 3;

export function play(r: Replay): Result {
  const lv = /^ms-(easy|medium|hard)$/.exec(r.board)?.[1] as MsLevel | undefined;
  if (!lv) return fail('board');
  let [w, h, mines] = LEVELS[lv] as readonly number[];
  let k = 0;
  if (r.inputs[0]?.[1] === MS_PORTRAIT) { [w, h] = [h, w]; k = 1; }
  const ms = newGame(w, h, mines), rand = rng(r.seed);
  const T = tracker(r, () => [ms.cells.reduce((a, c) => a + (c.open ? 1 : 0) + (c.flag ? 1000 : 0), 0)]);
  let last = 0, won = -1;
  for (; k < r.inputs.length; k++) {
    const [t, code] = r.inputs[k], i = code >> 2, a = code & 3;
    if (won >= 0) return fail('Eingabe nach Sieg', t);
    if (t < last || i >= w * h) return fail('input', t);
    last = t;
    if (a === MS_FLAG) { if (!flag(ms, i)) return fail('Flagge', t); continue; }
    if (a === MS_OPEN) { if (ms.cells[i].open || ms.cells[i].flag || open(ms, i, undefined, rand) === 'none') return fail('open', t); }
    else if (a === MS_CHORD) { if (!chord(ms, i)) return fail('chord', t); }
    else return fail('Aktion', t);
    if (ms.state === 'lost') return fail('Mine getroffen', t);
    if (ms.state === 'won') won = t;
  }
  if (won < 0) return fail('nicht gelöst', last);
  if (r.ticks !== won) return fail('ticks', won);
  T.at(won, true);
  return { score: Math.floor(won / 1000), ticks: won, hashes: T.hashes, ok: true };
}
