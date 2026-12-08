// Quartett-Duell (Konzept 4.7): ten cards each, whoever has the turn picks one of three values, the higher one takes both cards.
// A tie leaves them in the pot for the next winner. Values: power, stat 1, stat 2; cards without stats use their power for all three.
import type { SetCardDef } from '../lib/cardSet1';

export const ROUNDS = 10;
export type Side = 'me' | 'bot';
export type Duel = { me: SetCardDef[]; bot: SetCardDef[]; round: number; turn: Side; won: Record<Side, number>; pot: number };

export const values = (c: SetCardDef): [number, number, number] => [c.power, c.stats?.[0] ?? c.power, c.stats?.[1] ?? c.power];

const shuffled = <T>(a: readonly T[], rand: () => number) => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
};

const RANK = ['common', 'uncommon', 'holo', 'ultra', 'gold'];

/** My deck comes from the owned cards (filled up from all cards); the bot gets the same mix of rarities, or the next closest. */
export function newDuel(all: readonly SetCardDef[], owned: readonly string[], rand: () => number = Math.random): Duel {
  const have = new Set(owned);
  const me = [...shuffled(all.filter((c) => have.has(c.id)), rand), ...shuffled(all.filter((c) => !have.has(c.id)), rand)].slice(0, ROUNDS);
  const pool = shuffled(all.filter((c) => !me.includes(c)), rand);
  const bot = me.map((m) => {
    const gap = (c: SetCardDef) => Math.abs(RANK.indexOf(c.rarity) - RANK.indexOf(m.rarity));
    const i = pool.reduce((best, c, k) => (gap(c) < gap(pool[best]) ? k : best), 0);
    return pool.splice(i, 1)[0];
  });
  return { me: shuffled(me, rand), bot: shuffled(bot, rand), round: 0, turn: 'me', won: { me: 0, bot: 0 }, pot: 0 };
}

export const over = (d: Duel) => d.round >= ROUNDS;
export const winner = (d: Duel): Side | null => (d.won.me === d.won.bot ? null : d.won.me > d.won.bot ? 'me' : 'bot');

/** Play the current round on value k; returns who took the cards (null = tie). */
export function play(d: Duel, k: number): Side | null {
  if (over(d)) return null;
  const a = values(d.me[d.round])[k], b = values(d.bot[d.round])[k];
  const w: Side | null = a === b ? null : a > b ? 'me' : 'bot';
  if (w) { d.won[w] += 2 + d.pot; d.pot = 0; d.turn = w; }
  else d.pot += 2;
  d.round++;
  return w;
}

/** The bot only sees its own card and takes its highest value. */
export const botPick = (c: SetCardDef) => values(c).indexOf(Math.max(...values(c)));
