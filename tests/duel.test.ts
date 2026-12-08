// Quartett-Duell rules. Run: npm test
import assert from 'node:assert/strict';
import { CARD_SET_1 } from '../src/lib/cardSet1.ts';
import { newDuel, play, over, winner, botPick, values, ROUNDS } from '../src/games/duel.ts';
import { rng } from '../src/lib/daily.ts';

const owned = CARD_SET_1.slice(0, 4).map((c) => c.id);
for (let seed = 1; seed < 200; seed++) {
  const d = newDuel(CARD_SET_1, owned, rng(seed));
  assert.equal(new Set([...d.me, ...d.bot].map((c) => c.id)).size, 2 * ROUNDS); // no card twice
  for (const id of owned) assert.ok(d.me.some((c) => c.id === id), 'owned cards come first');
  const ranks = (a: typeof d.me) => a.map((c) => ['common', 'uncommon', 'holo', 'ultra', 'gold'].indexOf(c.rarity)).sort();
  ranks(d.bot).forEach((r, i) => assert.ok(Math.abs(r - ranks(d.me)[i]) <= 1, 'bot deck about as rare as mine'));
  while (!over(d)) play(d, d.turn === 'me' ? 0 : botPick(d.bot[d.round]));
  assert.equal(d.won.me + d.won.bot + d.pot, 2 * ROUNDS);
  assert.equal(winner(d), d.won.me === d.won.bot ? null : d.won.me > d.won.bot ? 'me' : 'bot');
  assert.equal(play(d, 0), null); // nothing after the last round
  assert.equal(d.round, ROUNDS);
}

// a tie goes into the pot and the next winner takes it
const [lo, hi] = [CARD_SET_1.find((c) => c.power === Math.min(...CARD_SET_1.map((x) => x.power)))!, CARD_SET_1.find((c) => c.power === Math.max(...CARD_SET_1.map((x) => x.power)))!];
const t = { me: [lo, hi], bot: [lo, lo], round: 0, turn: 'bot' as const, won: { me: 0, bot: 0 }, pot: 0 };
assert.equal(play(t, 0), null);
assert.equal(play(t, 0), 'me');
assert.equal(t.won.me, 4);
assert.equal(botPick(hi), values(hi).indexOf(Math.max(...values(hi))));
console.log('duel checks passed');
