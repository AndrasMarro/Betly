// Names and number formats of the leaderboards (shared by the badge, the panel, the overview page and the end screens).
import { settings } from './state.svelte';
import { BOARDS, type BoardId } from '../games/ranks';

const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
const LV: Record<string, [string, string]> = { easy: ['Leicht', 'Easy'], medium: ['Mittel', 'Medium'], hard: ['Schwer', 'Hard'], normal: ['Normal', 'Normal'] };
const lv = (k: string) => L(...(LV[k] ?? [k, k]));

export function boardName(id: string): string {
  if (id.startsWith('ms-')) return `Minesweeper · ${lv(id.slice(3))}`;
  if (id.startsWith('memory-')) { const [, n, d] = id.split('-'); return `Memory · ${n} · ${lv(d)}`; }
  switch (id) {
    case 'tetris': return 'Tetris';
    case 'g2048': return '2048';
    case 'snake': return 'Snake';
    case 'snake-daily': return L('Snake · Tages-Challenge', 'Snake · daily challenge');
    case 'crossy': return 'Retro Crossy Run';
    case 'tanks-campaign': return L('Pappkameraden · Feldzug', 'Cardboard Tanks · campaign');
    case 'tanks-rush': return L('Pappkameraden · Rush', 'Cardboard Tanks · rush');
    case 'tanks-endless': return L('Pappkameraden · Endlos', 'Cardboard Tanks · endless');
    case 'words-daily': return L('Wortjagd · Tageswort', 'Word Hunt · daily word');
  }
  return id;
}

const UNIT: Record<string, [string, string]> = { pts: ['Punkte', 'points'], steps: ['Schritte', 'steps'], turns: ['Züge', 'turns'], missions: ['Missionen', 'missions'], waves: ['Wellen', 'waves'], rooms: ['Räume', 'rooms'], tries: ['Versuche', 'tries'] };
/** '1 234 Punkte', '2:05', '14 Züge' */
export function fmtScore(id: string, v: number): string {
  const u = BOARDS[id]?.unit;
  if (u === 'secs') return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
  return `${v.toLocaleString('de-CH')} ${u ? L(...UNIT[u]) : ''}`.trim();
}
export const isDaily = (id: BoardId | string) => id === 'snake-daily' || id === 'words-daily';
