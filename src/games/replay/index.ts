// Wählt play() nach Brett. `day` (JJJJMMTT, Zürcher Tag) braucht nur 'snake-daily'.
import type { Replay } from '../replay.ts';
import { play as g2048 } from './g2048.ts';
import { play as snake } from './snake.ts';
import { play as memory } from './memory.ts';
import { play as ms } from './minesweeper.ts';
import { play as tetris } from './tetris.ts';
import { play as crossy } from './crossy.ts';
import { play as tanks } from './tanks.ts';
import { fail, type Result } from './util.ts';

export function playReplay(r: Replay, day?: number): Result {
  try { return pick(r, day); } catch { return fail('crash'); } // a forged replay must give a verdict, never an exception
}

function pick(r: Replay, day?: number): Result {
  if (r.board === 'tetris') return tetris(r);
  if (r.board === 'crossy') return crossy(r);
  if (r.board === 'tanks-campaign' || r.board === 'tanks-rush' || r.board === 'tanks-endless') return tanks(r);
  if (r.board === 'g2048') return g2048(r);
  if (r.board === 'snake' || r.board === 'snake-daily') return snake(r, day);
  if (r.board.startsWith('memory-')) return memory(r);
  if (r.board.startsWith('ms-')) return ms(r);
  return fail('board');
}
