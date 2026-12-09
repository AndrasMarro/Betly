// One runnable check for the game math: node --experimental-strip-types tests/engine.test.ts
import assert from 'node:assert/strict';
import { spotAt, payout, OUTSIDE, ANNOUNCED } from '../src/games/roulette.ts';
import { MACHINES as BASE_MACHINES, ARMORY, CARDS, CROSSY, SNAKE, strips, spinGrid, evaluate, rtp as exactRtp } from '../src/games/slots.ts';
const MACHINES = [...BASE_MACHINES, CARDS, CROSSY, SNAKE, ...ARMORY];
import { newTable, start, dealOrder, afterDeal, act, settle, total, dealerNeedsCard, PRESETS } from '../src/games/blackjack.ts';

// Roulette: hotspots
const key = (x: number, y: number) => spotAt(x, y)!.key;
assert.equal(key(0.5, 2.5), '1'); // straight
assert.equal(key(1, 2.5), '1-4'); // split across columns
assert.equal(key(0.5, 2), '1-2'); // split across rows
assert.equal(key(1, 2), '1-2-4-5'); // corner
assert.equal(key(0.5, 2.99), '1-2-3'); // street
assert.equal(key(1, 2.99), '1-2-3-4-5-6'); // six line
assert.equal(key(-0.6, 1), '0'); // zero
assert.equal(key(0, 2.5), '0-1'); // split with zero
assert.equal(key(0, 2), '0-1-2'); // trio
assert.equal(key(0, 2.99), '0-1-2-3'); // first four
// Every bet type has house edge 1/37 (EV = 36/37 of stake).
for (const nums of [[7], [1, 4], [1, 2, 3], [1, 2, 4, 5], [1, 2, 3, 4, 5, 6], ...Object.values(OUTSIDE), ...Object.values(ANNOUNCED).flat()]) {
  let ret = 0;
  for (let r = 0; r <= 36; r++) ret += payout({ nums, amt: 1 }, r);
  assert.ok(Math.abs(ret / 37 - 36 / 37) < 1e-9, 'roulette EV ' + nums);
}
assert.equal(payout({ nums: OUTSIDE.red, amt: 10 }, 0, true), 5); // la partage

// Blackjack: totals + a forced round
assert.deepEqual(total([{ r: 1, s: 0 }, { r: 6, s: 0 }]), { t: 17, soft: true });
assert.equal(total([{ r: 1, s: 0 }, { r: 6, s: 0 }, { r: 10, s: 0 }]).t, 17);
const st = newTable(PRESETS.vegas);
st.seats[0] = { ...st.seats[0], owner: 'me', name: 'me', bet: 10 };
// stack the shoe (draw pops from the end): player 10, dealer 9, player 1(A), dealer 7 -> player blackjack
st.shoe.push({ r: 7, s: 0 }, { r: 1, s: 0 }, { r: 9, s: 0 }, { r: 10, s: 0 });
assert.ok(start(st));
for (const deal of dealOrder(st)) deal();
afterDeal(st);
assert.equal(st.phase, 'dealer');
st.hole = false;
while (dealerNeedsCard(st)) st.dealer.push(st.shoe.pop()!);
settle(st);
assert.equal(st.seats[0].net, 15, 'blackjack pays 3:2');
// split + double flow doesn't throw and settles
const s2 = newTable(PRESETS.downtown);
s2.seats[2] = { ...s2.seats[2], owner: 'me', name: 'me', bet: 10 };
s2.shoe.push({ r: 5, s: 1 }, { r: 6, s: 1 }, { r: 8, s: 0 }, { r: 10, s: 1 }, { r: 8, s: 1 });
start(s2);
for (const deal of dealOrder(s2)) deal();
afterDeal(s2);
assert.equal(s2.phase, 'play');
assert.ok(act(s2, 'split'));
assert.equal(s2.seats[2].hands.length, 2);
while (s2.phase === 'play') act(s2, 'stand');
settle(s2);
assert.equal(s2.phase, 'done');

// Slots: every machine pays back 95.5-96.0 % (exact), and a seeded simulation agrees with the exact figure
{
  const seeded = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (const m of MACHINES) {
    const exact = exactRtp(m);
    assert.ok(exact >= 0.955 && exact <= 0.96, `${m.name} exact RTP ${(exact * 100).toFixed(3)} % not in 95.5-96.0`);
    const reels = strips(m), rand = seeded(m.id.length * 31 + 7);
    let bet = 0, won = 0, free = 0;
    const N = 400_000;
    for (let i = 0; i < N; i++) {
      const isFree = free > 0;
      if (isFree) free--; else bet += m.lines.length;
      const r = evaluate(m, spinGrid(m, reels, rand), 1);
      won += r.total * (isFree ? m.scatter!.mult : 1);
      free += r.free;
    }
    // one standard error of 400k spins is about 0.4 %, so 1.6 % is four sigma; the seed is fixed anyway
    assert.ok(Math.abs(won / bet - exact) < 0.016, `${m.name} simulated ${(won / bet * 100).toFixed(2)} % vs exact ${(exact * 100).toFixed(2)} %`);
    console.log(`${m.name}: RTP exact ${(exact * 100).toFixed(2)} %, simulated ${(won / bet * 100).toFixed(2)} %`);
  }
}
console.log('all engine checks passed');

// Arcade: every strategy returns ~97 %
import { MAX_MULT_ARCADE, crashPoint, minesMult, diceMult, diceProb, mineMult, hopMult, LEVELS, TILES } from '../src/games/arcade.ts';
{
  const N = 400_000;
  let ret = 0;
  for (let i = 0; i < N; i++) ret += crashPoint() >= 2 ? 2 : 0;
  console.log('crash cash@2x RTP', (ret / N).toFixed(3));
  assert.ok(Math.abs(ret / N - 0.97) < 0.01);
  // mines: exact expectation = P(survive k picks) * mult
  for (const mines of [1, 3, 10, 24]) for (let k = 1; k <= TILES - mines; k++) {
    let p = 1;
    for (let i = 0; i < k; i++) p *= (TILES - mines - i) / (TILES - i);
    assert.ok(p * minesMult(mines, k) <= 0.97 + 1e-9 && (minesMult(mines, k) === MAX_MULT_ARCADE || p * minesMult(mines, k) > 0.95), `mines ${mines}/${k}`);
  }
  for (const n of [1, 2, 3]) for (const f of [6, 8, 10]) {
    for (const bet of ['under', 'mid', 'over', 'same', ...Array.from({ length: n * f - n + 1 }, (_, i) => 's' + (n + i))]) {
      const p = diceProb(bet, n, f);
      if (!p) continue; // not offered (no exact middle, one die has no doubles)
      const ev = p * diceMult(bet, n, f);
      assert.ok(ev <= 0.97 + 1e-9 && ev > 0.9, `dice ${n}W${f} ${bet} ${ev}`);
    }
    assert.ok(Math.abs(diceProb('under', n, f) - diceProb('over', n, f)) < 1e-9, 'dice symmetric');
  }
  for (let m = 1; m <= 5; m++) for (let n = 1; n <= 3; n++) {
    const ev = ((6 - m) / 6) ** n * mineMult(m, n);
    assert.ok(ev <= 0.97 + 1e-9 && ev > 0.95, `mine dice ${m}/${n}`);
  }
  for (const [lv, q] of Object.entries(LEVELS)) for (let k = 1; k <= 15; k++) {
    const ev = q ** k * hopMult(lv as any, k);
    assert.ok(ev <= 0.97 + 1e-9 && (hopMult(lv as never, k) === MAX_MULT_ARCADE || ev > 0.95), `hop ${lv} ${k}`);
  }
  console.log('arcade checks passed');
}

// New arcade games
import { towerMult, towerSafe, TOWER, CLIMB, planMult, coinMult, hiloMult, pHigher, pLower, plinkoTable, plinkoProb, PLINKO_ROWS, RISKS, WHEELS, wheelLayout, SCRATCH, scratchCard } from '../src/games/arcade.ts';
{
  const near = (ev: number, what: string, lo = 0.95) => assert.ok(ev <= 0.97 + 1e-9 && ev > lo, `${what}: ${ev}`);
  for (const lv of Object.keys(TOWER) as (keyof typeof TOWER)[]) for (let k = 1; k <= 8; k++) near(towerSafe(lv) ** k * towerMult(lv, k), `tower ${lv} ${k}`, towerMult(lv, k) === MAX_MULT_ARCADE ? 0 : 0.95);
  for (let k = 1; k <= CLIMB.length; k++) near(CLIMB.slice(0, k).reduce((a, [t, b]) => (a * (t - b)) / t, 1) * planMult(CLIMB, k), `climb ${k}`, 0.9);
  for (let k = 1; k <= 10; k++) near(0.5 ** k * coinMult(k), `coin ${k}`);
  for (let r = 1; r <= 13; r++) { near(pHigher(r) * hiloMult([pHigher(r)]), `hilo hi ${r}`, 0.9); near(pLower(r) * hiloMult([pLower(r)]), `hilo lo ${r}`, 0.9); }
  for (const rows of PLINKO_ROWS) for (const risk of Object.keys(RISKS) as (keyof typeof RISKS)[]) {
    const t = plinkoTable(rows, risk);
    const ev = t.reduce((a, m, i) => a + m * plinkoProb(rows, i), 0);
    assert.ok(Math.abs(ev - 0.97) < 0.015, `plinko ${rows} ${risk}: ${ev}`);
    console.log(`plinko ${rows} ${risk}`, t.join(' '), '→', ev.toFixed(4));
  }
  for (const [risk, segs] of Object.entries(WHEELS)) {
    assert.ok(Math.abs(segs.reduce((a, b) => a + b, 0) / segs.length - 0.97) < 1e-9, 'wheel ' + risk);
    assert.equal(wheelLayout(risk as any).length, segs.length);
  }
  assert.ok(Math.abs(SCRATCH.reduce((a, x) => a + x.mult * x.p, 0) - 0.97) < 1e-9);
  for (let i = 0; i < 2000; i++) {
    const { cells, prize } = scratchCard();
    const triples = [...new Set(cells)].filter((s) => cells.filter((c) => c === s).length >= 3);
    assert.deepEqual(triples, prize ? [prize.sym] : [], 'scratch layout');
  }
  console.log('new arcade checks passed');
}

import { CASES, caseRtp, RARITIES } from '../src/games/arcade.ts';
{
  assert.ok(Math.abs(RARITIES.reduce((a, r) => a + r.p, 0) - 1) < 1e-9);
  for (const c of CASES) assert.ok(caseRtp(c) <= 0.97 + 1e-9 && caseRtp(c) > 0.96, `case ${c.id} ${caseRtp(c)}`);
  console.log('cases RTP', caseRtp(CASES[0]).toFixed(4));
}

import { newGame, open, flag, chord, neighbours, detect, scan, solvable, tick, hunt, smartAfterFlag, MS_PAYS, customPay, LEVELS as MS_LEVELS } from '../src/games/minesweeper.ts';
import { rng as rngMs } from '../src/lib/daily.ts';
{
  for (let n = 0; n < 200; n++) {
    const ms = newGame(9, 9, 10);
    const first = Math.floor(Math.random() * 81);
    open(ms, first);
    assert.equal(ms.cells.filter((c) => c.mine).length, 10);
    assert.ok(!ms.cells[first].mine && ms.cells[first].n === 0, 'first click is safe and empty');
    assert.notEqual(ms.state, 'lost');
  }
  // play a full game by cheating: open every safe cell -> won
  const ms = newGame(16, 16, 40);
  open(ms, 0);
  ms.cells.forEach((c, i) => !c.mine && open(ms, i));
  assert.equal(ms.state, 'won');
  // chording with correct flags opens neighbours, a wrong flag loses
  const g = newGame(9, 9, 10);
  open(g, 40);
  const num = g.cells.findIndex((c) => c.open && c.n > 0);
  const nb = [-10, -9, -8, -1, 1, 8, 9, 10].map((d) => num + d).filter((j) => j >= 0 && j < 81 && Math.abs((j % 9) - (num % 9)) <= 1);
  nb.forEach((j) => g.cells[j].mine && flag(g, j));
  assert.ok(chord(g, num));
  assert.notEqual(g.state, 'lost');
  // arcade: hex neighbours, lives, shield, double mines, scanner, detector, no-guess, versus
  assert.equal(neighbours({ w: 5, h: 5, hex: true }, 12).length, 6);
  assert.equal(neighbours({ w: 5, h: 5 }, 12).length, 8);
  const a = newGame(10, 10, 15, { lives: 3, doubles: 0.3 });
  open(a, 0);
  assert.ok(a.cells.some((c) => c.mine === 2), 'double mines placed');
  const nsum = a.cells.reduce((x, c) => x + c.mine, 0);
  assert.ok(nsum > 15, 'doubles weigh 2');
  const m1 = a.cells.findIndex((c) => c.mine);
  assert.equal(open(a, m1), 'hit'); assert.equal(a.lives, 2); assert.ok(a.cells[m1].flag);
  a.shield = 1;
  const m2 = a.cells.findIndex((c, i) => c.mine && !c.flag && i !== m1);
  assert.equal(open(a, m2), 'shield'); assert.equal(a.lives, 2);
  const d = detect(a); assert.ok(d >= 0 && a.cells[d].mine && a.cells[d].flag);
  assert.equal(flag(a, d), false, 'game-placed flags are locked'); assert.equal(flag(a, m1), false);
  // gentle smart flagging: flagging the only mine next to a "1" opens that number's other neighbours
  const sm = newGame(9, 9, 10); open(sm, 40);
  const one = sm.cells.findIndex((c, i) => c.open && c.n === 1 && neighbours(sm, i).some((j) => !sm.cells[j].open && !sm.cells[j].mine));
  if (one >= 0) { const mine = neighbours(sm, one).find((j) => sm.cells[j].mine)!; flag(sm, mine); smartAfterFlag(sm, mine); assert.ok(neighbours(sm, one).every((j) => sm.cells[j].open || sm.cells[j].flag)); }
  const sc = newGame(9, 9, 10); open(sc, 40); const hid = sc.cells.findIndex((c) => !c.open);
  scan(sc, hid); assert.notEqual(sc.state, 'lost'); assert.ok(sc.cells[hid].open || sc.cells[hid].flag);
  let ng = 0;
  for (let k = 0; k < 20; k++) { const b = newGame(9, 9, 10, { noGuess: true }); open(b, 40); if (solvable(b, 40)) ng++; }
  assert.ok(ng >= 18, 'no-guess boards are solvable: ' + ng);
  const t = newGame(9, 9, 10, { timers: 1, moving: 2, lives: 3 }); open(t, 40);
  for (let k = 0; k < 30 && t.state === 'play'; k++) tick(t);
  assert.ok(t.state === 'play' || t.state === 'lost');
  const v = newGame(9, 9, 11);
  const mines0 = () => v.cells.findIndex((c) => c.mine && !c.open);
  assert.equal(hunt(v, 0, 'p1') === 'none', false);
  const mi = mines0(); assert.equal(hunt(v, mi, 'p1'), 'mine'); assert.equal(v.cells[mi].by, 'p1');
  // seeded: same seed and first click → same mines (replays), different seed → different layout
  const lay = (seed: number) => { const g = newGame(16, 16, 40); open(g, 0, undefined, rngMs(seed)); return g.cells.map((c) => c.mine).join(''); };
  assert.equal(lay(42), lay(42));
  assert.notEqual(lay(42), lay(43));
  const hs = (seed: number) => { const g = newGame(9, 9, 11); hunt(g, 0, 'p1', rngMs(seed)); return g.cells.map((c) => c.mine).join(''); };
  assert.equal(hs(7), hs(7));
  // stake pays: win rate of the solver (deduce, then the likeliest-safe cell; 4000 games each, scratchpad ms.mts) times the pay stays near 100 %
  const solverWin = { easy: 0.961, medium: 0.803, hard: 0.273 }, proWin = { easy: 0.975, medium: 0.87, hard: 0.38 }; // pro: a perfect odds player, estimated
  for (const k of ['easy', 'medium', 'hard'] as const) {
    assert(solverWin[k] * MS_PAYS[k] <= 1, `${k}: solver returns ${solverWin[k] * MS_PAYS[k]}`);
    assert(proWin[k] * MS_PAYS[k] <= 1.01 && proWin[k] * MS_PAYS[k] >= 0.93, `${k}: perfect play returns ${proWin[k] * MS_PAYS[k]}`);
    const [w, h, m] = MS_LEVELS[k];
    assert(Math.abs(customPay(w, h, m) - MS_PAYS[k]) <= 0.03, `${k}: custom formula matches the preset (${customPay(w, h, m)})`);
  }
  assert(customPay(30, 24, 700) === 10 && customPay(9, 9, 1) === 1, 'custom pay is clamped to 1 … 10');
  // thin boards: pay 1.0 at most, so win chance x pay <= 1 (measured P: 9x9x6 0.995, 12x12x12 0.992)
  assert(customPay(30, 24, 5) <= 1 && customPay(9, 9, 5) <= 1 && 0.995 * customPay(9, 9, 6) <= 1 && 0.992 * customPay(12, 12, 12) <= 1, 'thin boards never pay above the stake');
  assert(customPay(16, 16, 60) > customPay(16, 16, 50) && customPay(20, 20, 80) > customPay(10, 10, 20), 'more mines and bigger boards pay more');
  console.log('minesweeper checks passed');
}

import { coup, payout as bacPay, bankerDraws } from '../src/games/baccarat.ts';
import { newShoe } from '../src/lib/cards.ts';
{
  assert.equal(bankerDraws(3, { r: 8, s: 0 }), false);
  assert.equal(bankerDraws(6, { r: 7, s: 0 }), true);
  assert.equal(bankerDraws(6, null), false);
  let shoe = newShoe(8);
  const draw = () => (shoe.length < 20 ? (shoe = newShoe(8)) : shoe).pop()!;
  const N = 300_000, ret: Record<string, number> = { player: 0, banker: 0, tie: 0 };
  for (let i = 0; i < N; i++) { const c = coup(draw); for (const k of ['player', 'banker', 'tie'] as const) ret[k] += bacPay(k, 1, c); }
  const edge = (k: string) => 1 - ret[k] / N;
  console.log('baccarat edge', Object.keys(ret).map((k) => k + ' ' + (edge(k) * 100).toFixed(2) + '%').join(', '));
  assert.ok(Math.abs(edge('banker') - 0.0106) < 0.008 && Math.abs(edge('player') - 0.0124) < 0.008 && Math.abs(edge('tie') - 0.144) < 0.03);
}

import { score5, bestHand, newTable as pkTable, startHand, act as pkAct, legal as pkLegal, roundDone, nextStreet, botMove, buildPots, chen, equity } from '../src/games/poker.ts';
{
  const C = (s: string) => s.split(' ').map((x) => ({ r: 'A23456789TJQK'.indexOf(x[0]) + 1, s: 'shdc'.indexOf(x[1]) }));
  const order = ['Ah Kh Qh Jh Th', '9c 8c 7c 6c 5c', '5d 4d 3d 2d Ad', 'Qs Qh Qd Qc 2h', 'Ks Kh Kd 2c 2h', 'Ah 9h 7h 4h 2h', 'Ts 9h 8d 7c 6s', '5s 4h 3d 2c As', '7s 7h 7d Kc 2h', 'Js Jh 4d 4c As', 'Js Jh 4d 4c Ks', 'Ts Th Ad Kc 2h', 'As Kh Qd Jc 9h', 'As Kh Qd Jc 8h'];
  for (let i = 1; i < order.length; i++) assert.ok(score5(C(order[i - 1])) > score5(C(order[i])), `${order[i - 1]} beats ${order[i]}`);
  assert.equal(score5(C('As Kh Qd Jc 9h')), score5(C('Ad Kc Qh Js 9s')), 'suits do not matter');
  assert.equal(bestHand(C('Ah Kh 2c 3d Qh Jh Th')).cat, 'royal');
  assert.equal(bestHand(C('2h 2d 2c 9s 9d 9h Ks')).cat, 'fullHouse');
  assert.ok(chen(C('Ah As')) > chen(C('7h 2c')));
  const e = equity(C('Ah As'), [], 1, 600);
  assert.ok(e > 0.78 && e < 0.9, 'AA vs random ~85%: ' + e);

  // side pots: A(100) B(300) C(500) all-in, D folds after putting 50
  const T = pkTable(5, 10);
  [100, 300, 500, 50].forEach((total, i) => Object.assign(T.seats[i], { id: 'p' + i, name: 'p' + i, inHand: true, total, folded: i === 3 }));
  const pots = buildPots(T);
  assert.deepEqual(pots.map((p) => p.amount), [350, 400, 200]);
  assert.deepEqual(pots.map((p) => p.eligible), [[0, 1, 2], [1, 2], [2]]);

  // many random hands: chips are conserved, every hand terminates
  const G = pkTable(5, 10);
  for (let i = 0; i < 6; i++) Object.assign(G.seats[i], { id: 'b' + i, name: 'b' + i, bot: true, style: i, stack: 1000 });
  for (let h = 0; h < 400; h++) {
    for (const s of G.seats) if (s.stack === 0) s.stack = 1000;
    const before = G.seats.reduce((a, s) => a + s.stack, 0);
    assert.ok(startHand(G));
    let guard = 0;
    while (G.street !== 'showdown') {
      assert.ok(guard++ < 200, 'hand terminates');
      if (G.turn >= 0) {
        const m = Math.random() < 0.7 ? botMove(G, G.turn) : (['fold', 'call', 'raise'] as const)[Math.floor(Math.random() * 3)];
        const mv = typeof m === 'string' ? { type: m, to: pkLegal(G, G.turn).minTo + Math.floor(Math.random() * 200) } : m;
        assert.ok(pkAct(G, G.turn, mv as any) || pkAct(G, G.turn, { type: 'call' }), 'move accepted');
      } else {
        assert.ok(roundDone(G));
        nextStreet(G);
      }
    }
    const after = G.seats.reduce((a, s) => a + s.stack, 0);
    assert.equal(after, before, 'chips conserved in hand ' + h);
  }
  console.log('poker checks passed');
}

import { SCRATCH3, pick3Symbols } from '../src/games/arcade.ts';
{
  assert.ok(Math.abs(SCRATCH3.reduce((a, x) => a + x.mult * x.p, 0) - 0.97) < 1e-9, 'pick-3 scratch RTP');
  {
    const { DIAMOND, DIAMOND_BONUS, diamondCard, NUMBERS, numbersCard } = await import('../src/games/arcade.ts');
    const mean = DIAMOND_BONUS.reduce((a, b) => a + b.m * b.p, 0);
    assert.ok(Math.abs(DIAMOND.reduce((a, x) => a + x.mult * x.p, 0) * mean - 0.97) < 1e-9, 'diamond RTP');
    assert.ok(Math.abs(NUMBERS.reduce((a, x) => a + x.mult * x.p, 0) - 0.97) < 1e-9, 'numbers RTP');
    for (let i = 0; i < 3000; i++) {
      const d = diamondCard();
      const triples = [...new Set(d.cells)].filter((s) => d.cells.filter((c) => c === s).length >= 3);
      assert.deepEqual(triples, d.prize ? [d.prize.sym] : [], 'diamond layout');
      const n = numbersCard(), hits = n.yours.filter((y) => n.winning.includes(y.n));
      assert.equal(hits.reduce((a, y) => a + y.mult, 0), n.prize, 'numbers layout');
      assert.equal(new Set(n.yours.map((y) => y.n)).size, 8, 'numbers distinct');
    }
  }
  for (let i = 0; i < 500; i++) { const s = pick3Symbols(null); assert.ok(!(s[0] === s[1] && s[1] === s[2]), 'losing pick never shows a triple'); }
  console.log('pick-3 checks passed');
}

import { CLASSIC_CASES, atLeastOneGold, caseRtp as cr } from '../src/games/arcade.ts';
{
  assert.ok(Math.abs(atLeastOneGold(385) - 0.632) < 0.002, 'geometric: 63.2 % after 385 openings');
  for (const c of CLASSIC_CASES) {
    const ev = cr(c);
    assert.ok(ev > 0.3 && ev < 0.65, 'classic case keeps a strongly negative EV: ' + ev);
    assert.equal(c.items.length, 12);
    console.log('classic', c.id, 'EV', ev.toFixed(4));
  }
  console.log('P(gold in 385)', atLeastOneGold(385).toFixed(4));
}

// Snake: movement, eating, walls/border, portals, daily setup
import { newSnake, step, factor, dailyMods, DEFAULT_MODS, multiplier } from '../src/games/snake.ts';
import { rng, dailyGame } from '../src/lib/daily.ts';
import { take } from '../src/lib/overflow.ts';
// full storage: only what does not fit is exchanged, and several claims fill the storage one after another (energy holds 4, tokens 3)
{ const s = { energy: 3, tokens: 3 }; assert.deepEqual(take(s, { reward_kind: 'energy', reward: 1, extra_kind: 'tokens', extra: 1 }), { energy: 0, tokens: 1 }); assert.deepEqual(take(s, { reward_kind: 'energy', reward: 1 }), { energy: 1, tokens: 0 }); }
{
  const r = rng(1);
  const s = newSnake({ ...DEFAULT_MODS, rare: false }, r);
  const len = s.body.length;
  s.apples = [{ x: s.body[0].x + 1, y: s.body[0].y, kind: 'red', ttl: Infinity }];
  assert.equal(step(s, 'right', r), 'eat');
  assert.equal(s.points, 1);
  step(s, 'right', r);
  assert.equal(s.body.length, len + 1, 'snake grows by one after a red apple');
  assert.equal(step(s, 'left', r), 'move', 'reversing is ignored');
  while (s.alive) step(s, 'right', r);
  assert.ok(s.body[0].x === s.n - 1, 'dies at the right border');
  // portals: stepping onto one exits next to the other
  const p = newSnake({ ...DEFAULT_MODS, portals: true, rare: false }, rng(5));
  const [a, b] = p.portals!;
  p.body = [{ x: a.x - 1, y: a.y }, { x: a.x - 2, y: a.y }];
  p.dir = 'right';
  p.apples = [];
  step(p, 'right', rng(9));
  assert.deepEqual(p.body[0], { x: b.x + 1, y: b.y }, 'portal teleport');
  // walls spawn every third apple
  const w = newSnake({ ...DEFAULT_MODS, walls: true, rare: false }, rng(3));
  for (let i = 0; i < 3; i++) { const h = w.body[0]; w.apples = [{ x: h.x + 1, y: h.y, kind: 'red', ttl: Infinity }]; step(w, 'right', rng(i)); if (w.body[0].x > w.n - 3) break; }
  assert.ok(w.walls.length >= 1, 'a wall appeared');
  assert.ok(factor(dailyMods(rng(7)), true) > factor(DEFAULT_MODS), 'daily pays more');
  assert.deepEqual(dailyMods(rng(20261109)), dailyMods(rng(20261109)), 'daily is deterministic');
  assert.equal(dailyGame(20261109), dailyGame(20261109));
  s.points = 10;
  assert.equal(multiplier({ ...s, mods: DEFAULT_MODS }), 0.4, '10 points = 0.4x on default settings');
  // a BFS bot (apple first, tail as escape) survives with these measured chances to reach k points (100 games each, seed 5,
  // scratchpad snake2.mts); cashing out at the best moment must not beat the stake on default settings
  const bot = { ks: [10, 20, 30, 50, 75, 100, 150, 200, 300], base: [0.99, 0.98, 0.98, 0.95, 0.86, 0.73, 0.5, 0.12, 0.01], hard: [1, 1, 0.99, 0.96, 0.9, 0.82, 0.59, 0.35, 0.02] };
  const best = (mods: typeof DEFAULT_MODS, pr: number[]) => Math.max(...bot.ks.map((k, i) => pr[i] * multiplier({ ...s, points: k, mods })));
  assert.ok(best(DEFAULT_MODS, bot.base) <= 1, 'snake bot RTP on default: ' + best(DEFAULT_MODS, bot.base));
  assert.ok(best({ ...DEFAULT_MODS, walls: true, poison: true, hunger: true, runner: true }, bot.hard) <= 1, 'snake bot RTP with four hard switches');
  // every switch combination incl. mirror/dark/portals (allMid measured: 0.93 0.87 0.78 0.6 0.4 0.16 0.01 0 0) and daily mode, bot must stay <= 1.0
  const allMid = [0.93, 0.87, 0.78, 0.6, 0.4, 0.16, 0.01, 0, 0];
  const everything = { ...DEFAULT_MODS, size: 12 as const, speed: 'turbo' as const, walls: true, poison: true, hunger: true, runner: true, portals: true, mirror: true, dark: true };
  for (const daily of [false, true]) for (const [m, pr] of [[everything, allMid], [{ ...DEFAULT_MODS, walls: true, poison: true, hunger: true, runner: true, mirror: true, dark: true, portals: true }, allMid], [{ ...DEFAULT_MODS, walls: true, poison: true, hunger: true, runner: true }, bot.hard]] as const) {
    const b = Math.max(...bot.ks.map((k, i) => pr[i] * multiplier({ ...s, points: k, mods: m }, daily)));
    assert.ok(b <= 1, 'snake bot RTP full combination, daily=' + daily + ': ' + b);
  }
  // worst case: the best survival profile of any config times the maximal boost
  assert.ok(Math.max(...bot.ks.map((k, i) => Math.max(bot.hard[i], bot.base[i], allMid[i]) * multiplier({ ...s, points: k, mods: everything }, true))) <= 1, 'snake envelope');
  assert.ok(multiplier({ ...s, points: 1000, mods: DEFAULT_MODS }) <= 2 && multiplier({ ...s, points: 60, mods: DEFAULT_MODS }) > multiplier({ ...s, points: 40, mods: DEFAULT_MODS }), 'capped, still rising');
  // wrap: leaving on the right comes back on the left
  const wr = newSnake({ ...DEFAULT_MODS, wrap: true, rare: false }, rng(2));
  wr.apples = []; wr.body = [{ x: wr.n - 1, y: 3 }, { x: wr.n - 2, y: 3 }]; wr.dir = 'right';
  assert.equal(step(wr, 'right', rng(1)), 'move');
  assert.deepEqual(wr.body[0], { x: 0, y: 3 }, 'wrap around');
  // poison: minus 2 points and two pieces shorter
  const po = newSnake({ ...DEFAULT_MODS, poison: true, rare: false }, rng(4));
  po.body = Array.from({ length: 6 }, (_, i) => ({ x: 8 - i, y: 5 })); po.dir = 'right'; po.points = 5;
  po.apples = [{ x: 9, y: 5, kind: 'poison', ttl: 50 }];
  assert.equal(step(po, 'right', rng(1)), 'poison');
  assert.equal(po.points, 3); assert.equal(po.body.length, 4, 'poison shrinks');
  // hunger: without food the snake withers away
  const hu = newSnake({ ...DEFAULT_MODS, hunger: true, wrap: true, rare: false }, rng(6));
  hu.apples = [];
  let res = '';
  for (let i = 0; i < 200 && res !== 'dead'; i++) { hu.apples = []; res = step(hu, 'right', rng(i)); }
  assert.equal(res, 'dead', 'starved');
  // runaway apples stay on free cells inside the board
  const ru = newSnake({ ...DEFAULT_MODS, runner: true, many: true, wrap: true, rare: false }, rng(8));
  for (let i = 0; i < 80; i++) step(ru, 'down', rng(100 + i));
  assert.ok(ru.apples.every((q) => q.x >= 0 && q.y >= 0 && q.x < ru.n && q.y < ru.n && !ru.body.some((bb) => bb.x === q.x && bb.y === q.y)), 'runner apples stay free');
  assert.ok(factor({ ...DEFAULT_MODS, mirror: true }) > factor(DEFAULT_MODS) && factor({ ...DEFAULT_MODS, wrap: true }) < factor(DEFAULT_MODS), 'harder pays more');
  console.log('snake checks passed');
}

// Crossy: calm start, crocodiles only later, forgiving hitboxes
import { newWorld, ensure as crEnsure, hit as crHit, update as crUpdate, logAt as crLogAt } from '../src/games/crossy.ts';
{
  const w = newWorld(rng(42));
  crEnsure(w, 200);
  const cars = (from: number, to: number) => { const ls = w.lanes.slice(from, to).filter((l) => l.type === 'road'); return ls.reduce((a, l) => a + l.items.length, 0) / Math.max(1, ls.length); };
  assert.ok(cars(0, 25) < cars(60, 200), 'fewer cars per road early on');
  assert.ok(w.lanes.slice(0, 15).every((l) => l.items.every((it) => !it.weak)), 'no cracked logs early');
  assert.ok(w.lanes.slice(60).some((l) => l.items.some((it) => it.weak)), 'cracked logs later');
  assert.ok(w.lanes.every((l) => l.type !== 'river' || l.pads || l.items.some((it) => !it.weak)), 'every river keeps a solid log');
  const road = { type: 'road' as const, dir: 1 as const, speed: 1, items: [{ x: 3, len: 1, c: 0 }], trees: [], t: 0, train: null };
  assert.ok(crHit(road, 3) && !crHit(road, 3.95) && !crHit(road, 2.1), 'hitbox');
  const river = { ...road, type: 'river' as const, speed: 0, items: [{ x: 2, len: 3, c: 0, weak: true, breakT: 0 }] };
  const rw = { lanes: [river], rand: Math.random } as any;
  assert.ok(crLogAt(river, 3));
  crUpdate(rw, 1, 0, 0);
  assert.ok(!crLogAt(river, 3), 'a cracked log breaks under you');
  console.log('crossy checks passed');
}
import { multAt as crMult, coinShare } from '../src/games/crossy.ts';
{
  assert.equal(crMult(20), 1, 'break-even at 20 steps');
  assert.ok(crMult(50) > crMult(49) * 1.25, 'x1.3 at 50');
  assert.ok(crMult(10000) <= 50 && coinShare(1000) <= 0.3);
  const w = newWorld(rng(9)); crEnsure(w, 400);
  const coins = w.lanes.map((l, i) => (l.coin !== null ? i : -1)).filter((i) => i >= 0);
  for (let i = 1; i < coins.length; i++) assert.ok(coins[i] - coins[i - 1] >= 20, 'coins are spaced');
  assert.ok(coins.length >= 5 && coins.length <= 20, 'coins: ' + coins.length);
  assert.ok(w.lanes.some((l) => l.pads) && w.lanes.some((l) => Object.values(l.deco).includes('shop')));
  console.log('crossy stake checks passed');
}

// Security: lazily decided outcomes keep the same odds as pre-placed ones
import { crashStep, bustAtStart, lazyMine, multAt as rkMult } from '../src/games/arcade.ts';
{
  const N = 60000;
  let over2 = 0, sum = 0;
  for (let k = 0; k < N; k++) {
    let crash = 1;
    if (!bustAtStart()) {
      let prev = 1;
      for (let s = 0.05; ; s += 0.05) { const m = rkMult(s); const c = crashStep(prev, m); prev = m; if (c !== null) { crash = c; break; } }
    }
    if (crash >= 2) over2++;
    sum += crash >= 2 ? 2 : 0; // cash-out at 2x
  }
  assert.ok(Math.abs(over2 / N - 0.485) < 0.012, 'P(crash >= 2) ~ 0.97/2: ' + over2 / N);
  console.log('rocket (progressive) cash@2x RTP', (sum / N).toFixed(3));
  let hits = 0;
  for (let k = 0; k < 100000; k++) if (lazyMine(3, 25)) hits++;
  assert.ok(Math.abs(hits / 100000 - 0.12) < 0.006, 'lazy mine odds');
  console.log('security checks passed');
}

// Three Card Poker: ranking, dealer qualification, house edges
import { rank3, qualifies, shouldPlay, settle3, PAIR_PLUS, deal as deal3 } from '../src/games/threecard.ts';
{
  const h = (...c: [number, number][]) => c.map(([r, s]) => ({ r, s }));
  assert.equal(rank3(h([1, 0], [2, 1], [3, 2])).cat, 'straight', 'A-2-3 straight');
  assert.ok(rank3(h([5, 0], [6, 1], [7, 2])).score > rank3(h([2, 3], [9, 3], [13, 3])).score, 'straight beats flush');
  assert.ok(rank3(h([1, 0], [2, 1], [3, 2])).score < rank3(h([2, 0], [3, 1], [4, 2])).score, 'A-2-3 is the lowest straight');
  assert.ok(qualifies(h([12, 0], [3, 1], [2, 2])) && !qualifies(h([11, 0], [10, 1], [8, 2])));
  assert.ok(shouldPlay(h([12, 0], [6, 1], [4, 2])) && !shouldPlay(h([12, 0], [6, 1], [3, 2])));
  // Pair Plus exactly, over all 22100 hands: house edge 2.32 %
  let ret = 0, n = 0;
  for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) for (let c = b + 1; c < 52; c++) {
    const cs = [a, b, c].map((i) => ({ r: (i % 13) + 1, s: Math.floor(i / 13) }));
    const m = PAIR_PLUS[rank3(cs).cat];
    ret += m ? m + 1 : 0; n++;
  }
  const ppEdge = 1 - ret / n;
  assert.ok(Math.abs(ppEdge - 0.0232) < 0.0005, 'pair plus edge ' + ppEdge);
  // Ante/Play with Q-6-4 strategy: house edge per ante about 3.37 %
  let net = 0;
  const N = 400000;
  for (let k = 0; k < N; k++) { const r = deal3(); const play = shouldPlay(r.player); net += settle3(r, 1, 0, play).back - (play ? 2 : 1); }
  const edge = -net / N;
  assert.ok(edge > 0.02 && edge < 0.047, 'ante edge ' + edge);
  console.log('three card: pair plus edge', (ppEdge * 100).toFixed(2) + '%', 'ante edge', (edge * 100).toFixed(2) + '%');
}

// Jass (Schieber): points, follow/undertrump rules, Weis, and full bot rounds that only make legal moves
import * as J from '../src/games/jass.ts';
{
  const all = Array.from({ length: 36 }, (_, i) => ({ s: Math.floor(i / 9), r: 6 + (i % 9) }));
  for (const m of J.MODES) assert.equal(all.reduce((a, c) => a + J.points(c, m), 0), 152, 'jass points ' + m);
  const c = (s: number, r: number) => ({ s, r });
  // trump Bauer beats Nell beats Ass; in Undenufe the six is highest
  assert.equal(J.trickWinner([{ p: 0, c: c(0, 14) }, { p: 1, c: c(1, 9) }, { p: 2, c: c(1, 11) }, { p: 3, c: c(0, 13) }], 1), 2);
  assert.equal(J.trickWinner([{ p: 0, c: c(0, 14) }, { p: 1, c: c(0, 6) }], 'unde'), 1);
  // must follow suit, but may trump instead
  const hand = [c(0, 7), c(1, 6), c(2, 14)];
  assert.deepEqual(J.legal(hand, [{ p: 3, c: c(0, 10) }], 1), [c(0, 7), c(1, 6)]);
  // no undertrumping when another card is possible
  assert.deepEqual(J.legal([c(1, 6), c(2, 14)], [{ p: 2, c: c(0, 10) }, { p: 3, c: c(1, 14) }], 1), [c(2, 14)]);
  // trump led and only the Bauer in hand: free choice
  assert.equal(J.legal([c(1, 11), c(2, 14)], [{ p: 3, c: c(1, 6) }], 1).length, 2);
  // Weis: Vierblatt beats Dreiblatt, four Bauern 200
  const w = J.weisOf([c(0, 6), c(0, 7), c(0, 8), c(0, 9), c(2, 11), c(1, 11), c(3, 11), c(0, 11), c(2, 12)], 0);
  assert.deepEqual(w.map((x) => x.pts), [200, 50], 'weis ' + JSON.stringify(w));
  const r = J.weisWinner([[{ pts: 20, n: 3, top: 9, s: 0, four: false }], [{ pts: 50, n: 4, top: 9, s: 0, four: false }], [], [{ pts: 20, n: 3, top: 14, s: 1, four: false }]], 2, 0);
  assert.deepEqual(r, { team: 1, pts: 70 });
  // bots play 300 rounds: always legal, 157 points per round (257 with a Match)
  for (let k = 0; k < 300; k++) {
    const hands = J.deal();
    const ch = J.chooseMode(hands[k % 4], true);
    const m = ch === 'push' ? (J.chooseMode(hands[(k + 2) % 4], false) as J.Mode) : ch;
    const played: J.JCard[] = [], tricks: { winner: number; cards: J.JCard[] }[] = [];
    let turn = k % 4;
    for (let n = 0; n < 9; n++) {
      const t: J.Play[] = [];
      for (let i = 0; i < 4; i++) {
        const cc = J.botPlay(hands[turn], t, m, turn, played);
        assert.ok(J.legal(hands[turn], t, m).some((x) => J.same(x, cc)), 'bot plays legal');
        hands[turn] = hands[turn].filter((x) => !J.same(x, cc));
        t.push({ p: turn, c: cc }); played.push(cc);
        turn = (turn + 1) % 4;
      }
      turn = J.trickWinner(t, m);
      tricks.push({ winner: turn, cards: t.map((x) => x.c) });
    }
    const pts = J.roundPoints(tricks, m);
    assert.ok(pts[0] + pts[1] === 157 || pts[0] + pts[1] === 257, 'round total ' + pts);
  }
  console.log('jass checks passed');
}

// Minesweeper: random-shape boards
import { newGame as msNew, open as msOpen, neighbours as msNb } from '../src/games/minesweeper.ts';
{
  for (let k = 0; k < 40; k++) {
    const g = msNew(20, 16, 60, { shape: true });
    const live = g.cells.filter((c) => !c.void).length;
    assert(live >= 0.5 * 320 && live <= 0.9 * 320, 'shape covers a sensible share: ' + live);
    // one connected piece (4-neighbourhood)
    const start = g.cells.findIndex((c) => !c.void), seen = new Set([start]), q = [start];
    while (q.length) { const j = q.pop()!, x = j % 20; for (const n of [x > 0 ? j - 1 : -1, x < 19 ? j + 1 : -1, j - 20, j + 20]) if (n >= 0 && n < 320 && !g.cells[n].void && !seen.has(n)) { seen.add(n); q.push(n); } }
    assert(seen.size === live, 'shape is one piece');
    assert(Math.abs(g.mines - Math.round(60 * live / 320)) <= 1, 'mines scale with the shape');
    msOpen(g, start);
    assert(g.cells.every((c) => !c.void || (!c.mine && !c.open)), 'no mines or openings in the void');
    assert(g.cells.filter((c) => c.mine).length === g.mines, 'all mines placed');
    assert(g.cells.every((_, i) => msNb(g, i).every((j) => !g.cells[j].void)), 'void cells are nobody\'s neighbour');
    // opening every safe cell wins
    g.cells.forEach((c, i) => { if (!c.mine && !c.void) msOpen(g, i); });
    assert(g.state === 'won', 'clearing the shape wins');
  }
  console.log('minesweeper shape checks passed');
}

// Balloon: every cash-out point returns the same ~97 %, the pop chance matches the risk level
import { RISK as BRISK, balloonMult, pops } from '../src/games/balloon.ts';
{
  for (const r of ['low', 'mid', 'high'] as const) {
    const { p, max } = BRISK[r];
    for (const k of [1, 5, max]) {
      const ev = (1 - p) ** k * balloonMult(r, k);
      assert(ev > 0.95 && ev <= 0.97 + 1e-9, `${r} ev at ${k}: ${ev}`);
    }
    let n = 0; for (let i = 0; i < 20000; i++) if (pops(r)) n++;
    assert(Math.abs(n / 20000 - p) < 0.012, `${r} pop rate ${n / 20000}`);
  }
  assert(balloonMult('mid', 0) === 0, 'nothing to cash before the first pump');
  console.log('balloon checks passed');
}

// Horse racing: the same seed gives the same race everywhere, payouts follow the bet rules, odds return ~95 %
import { field as hField, simulate as hSim, odds as hOdds, payout as hPay, timeline as hTl, DIST as H_DIST } from '../src/games/horses.ts';
{
  const h = hField(77);
  assert(h.length === 6 && new Set(h.map((x) => x.name)).size === 6, 'six different horses');
  const a = hSim(h, 1234), b = hSim(h, 1234);
  assert(JSON.stringify(a.order) === JSON.stringify(b.order) && a.finish.every((f, i) => f === b.finish[i]), 'deterministic race');
  assert(a.frames[a.frames.length - 1].some((p) => p >= H_DIST), 'the race reaches the post');
  const tl = hTl(a);
  assert(tl.wall >= a.finish[a.order[0]] && tl.race(tl.wall) >= a.finish[a.order[0]], 'playback covers the finish');
  const o = hOdds(h, 4000, rng(11));
  const order = [2, 4, 0, 1, 3, 5];
  assert(hPay('win', [2], order, o) === o.win[2] && hPay('win', [4], order, o) === 0, 'win pays only the winner');
  assert(hPay('place', [4], order, o) === o.place[4] && hPay('place', [0], order, o) === 0, 'place pays first and second');
  assert(hPay('exacta', [2, 4], order, o) === o.exacta[2][4] && hPay('exacta', [4, 2], order, o) === 0, 'exacta needs the right order');
  // return to player over fresh races, all six horses backed to win: close to 95 %
  let back = 0; const M = 6000;
  for (let k = 0; k < M; k++) { const { order: ord } = hSim(h, 9e6 + k, false); back += o.win[ord[0]]; }
  assert(back / M / 6 > 0.85 && back / M / 6 < 1.02, 'win RTP near 95 %: ' + (back / M / 6).toFixed(3));
  // two seeds: the field (and so the odds) comes from fieldSeed alone, the winner from the later raceSeed
  const winners = new Set(Array.from({ length: 60 }, (_, k) => hSim(h, 5000 + k, false).order[0]));
  assert(winners.size > 1, 'same field, different raceSeeds: different winners');
  assert(JSON.stringify(hField(77)) === JSON.stringify(h), 'field depends on fieldSeed only');
  const o2 = hOdds(h, 4000, rng(12));
  assert(o2.win.every((x, i) => Math.abs(x - o.win[i]) / o.win[i] < 0.35 || o.win[i] > 30), 'odds do not depend on any raceSeed');
  console.log('horse racing checks passed');
}

// Durak: rules, a few hundred bot games, transfers
import { newGame as dkNew, act as dkAct, bot as dkBot, legal as dkLegal, beats as dkBeats, payout as dkPay } from '../src/games/durak.ts';
{
  assert(dkBeats({ s: 0, r: 9 }, { s: 0, r: 7 }, 3) && !dkBeats({ s: 0, r: 7 }, { s: 0, r: 9 }, 3), 'higher same suit beats');
  assert(dkBeats({ s: 3, r: 6 }, { s: 0, r: 14 }, 3) && !dkBeats({ s: 1, r: 14 }, { s: 0, r: 6 }, 3), 'trump beats, other suits do not');
  let losers = 0, draws = 0, transfers = 0;
  for (let k = 0; k < 400; k++) {
    const n = 2 + (k % 5);
    const g = dkNew(n, { transfer: k % 2 === 0, allThrow: k % 3 === 0 });
    let steps = 0;
    while (g.phase === 'play' && steps++ < 3000) {
      let moved = false;
      for (const p of [g.defender, ...Array.from({ length: n }, (_, i) => i)]) {
        const a = dkBot(g, p);
        if (a && dkAct(g, p, a)) { moved = true; if (a.t === 'transfer') transfers++; break; }
      }
      assert(moved, 'someone can always move');
      // invariants: 36 cards in total, nobody over the table limit
      const total = g.hands.reduce((a, h) => a + h.length, 0) + g.deck.length + g.discard + g.table.reduce((a, x) => a + (x.d ? 2 : 1), 0);
      assert(total === 36, 'cards are conserved: ' + total);
      assert(g.table.length <= 6, 'at most six attack cards');
    }
    assert(g.phase === 'over', 'game ends');
    if (g.loser >= 0) { losers++; assert(g.hands[g.loser].length > 0 && (g.out.length === n - 1 || (g.stall ?? 0) >= 40), 'the durak is the one left with cards'); } else draws++;
  }
  assert(transfers > 0, 'bots use transfers');
  // an attacker cannot open with two cards at once or throw a rank that is not on the table
  const g = dkNew(2, { transfer: false, allThrow: false });
  const att = g.attacker, h = g.hands[att];
  const odd = h.find((c) => c.r !== h[0].r);
  assert(dkAct(g, att, { t: 'attack', c: h[0] }), 'open');
  if (odd) assert(!dkLegal(g, att, { t: 'attack', c: odd }), 'throw-in needs a rank on the table');
  assert(dkPay(2) === 1.94 && dkPay(6) === 1.16, 'payout');
  console.log('durak checks passed', { losers, draws, transfers });
}

// ---------- Keno and Lotto ----------
{
  const { kenoTable, KENO_RISK, KENO_N, KENO_D, hyper, LOTTO_TABLE, RANKS, rankProb, lottoRank } = await import('../src/games/lotto.ts');
  for (const risk of Object.keys(KENO_RISK) as (keyof typeof KENO_RISK)[]) for (let k = 1; k <= 10; k++) {
    const tb = kenoTable(k, risk), ev = tb.reduce((a, m, h) => a + m * hyper(KENO_N, KENO_D, k, h), 0);
    assert.ok(ev <= 0.97 + 1e-9 && ev > 0.93, `keno ${risk} ${k}: ${ev}`);
  }
  let p = 0, ev = 0;
  RANKS.forEach((r, i) => { p += rankProb(r); ev += rankProb(r) * LOTTO_TABLE[i]; });
  assert.ok(ev <= 0.97 + 1e-9 && ev > 0.93, 'lotto ev ' + ev);
  assert.equal(lottoRank([1, 2, 3, 4, 5, 6], 3, [1, 2, 3, 4, 5, 6], 3), 0);
  assert.equal(lottoRank([1, 2, 3, 10, 11, 12], 1, [1, 2, 3, 4, 5, 6], 2), 7);
  assert.equal(lottoRank([1, 2, 30, 10, 11, 12], 2, [1, 2, 3, 4, 5, 6], 2), 8);
  assert.equal(lottoRank([1, 2, 30, 10, 11, 12], 1, [1, 2, 3, 4, 5, 6], 2), -1);
  console.log('keno classic 10:', kenoTable(10, 'classic').join(' '), '| lotto:', LOTTO_TABLE.join(' '), '| win chance', p.toFixed(3));
}

// Shell game: the end cup follows from the hidden swaps and is uniform, even for one fixed set of visible moves
import { cupsPlan, cupsMult } from '../src/games/arcade.ts';
{
  for (const n of [3, 4, 5]) {
    const hist = Array(n).fill(0), N = 30000;
    // one fixed visible sequence: replay the same random pairs, vary only what happens after
    let seed = 7;
    const fixed = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const base = cupsPlan(n, 0, 6 + n * 2, fixed).moves;
    for (let k = 0; k < N; k++) {
      let m = 0;
      const rnd = () => (m < 1e9 ? Math.random() : 0);
      const pl = cupsPlan(n, 0, base.length, (() => { let i = 0; const seq = base.flatMap(([a, b]) => [a / n + 1e-9, (b > a ? b - 1 : b) / (n - 1) + 1e-9]); return () => (i < seq.length ? seq[i++] : rnd()); })());
      assert.deepEqual(pl.moves, base, 'same visible moves');
      let p = 0;
      pl.moves.forEach(([a, b], i) => { if (pl.swaps[i] && (p === a || p === b)) p = p === a ? b : a; });
      assert(p === pl.end, 'end follows the swaps');
      hist[p]++;
      m++;
    }
    for (const h of hist) assert(Math.abs(h / N - 1 / n) < 0.015, `cups ${n}: uniform end ` + hist.join(','));
    assert(Math.abs(cupsMult(n) / n - 0.97) < 0.005, 'cups RTP 97 %');
  }
  console.log('shell game checks passed');
}

// 2048: merges once per move, slides to the edge, multiplier tiers
import { slide as s2048, multFor, canMove as can2048, type Tile as T2048 } from '../src/games/g2048.ts';
{
  const row = (vals: number[], y = 0): T2048[] => vals.flatMap((v, x) => (v ? [{ id: x + 1 + y * 10, v, x, y }] : []));
  const read = (ts: T2048[], y = 0) => [0, 1, 2, 3].map((x) => ts.find((t) => !t.gone && t.x === x && t.y === y)?.v ?? 0);
  const L = (v: number[]) => read(s2048(row(v), 'left').tiles);
  assert.deepEqual(L([2, 2, 2, 2]), [4, 4, 0, 0]);
  assert.deepEqual(L([2, 2, 4, 0]), [4, 4, 0, 0]);
  assert.deepEqual(L([4, 0, 4, 8]), [8, 8, 0, 0]);
  assert.deepEqual(L([4, 4, 8, 0]), [8, 8, 0, 0], 'a merged tile does not merge again');
  assert.deepEqual(read(s2048(row([2, 0, 2, 4]), 'right').tiles), [0, 0, 4, 4]);
  assert.equal(s2048(row([2, 4, 8, 16]), 'left').moved, false, 'nothing moves');
  assert.equal(s2048(row([2, 2, 0, 0]), 'left').gained, 4);
  const full = [0, 1, 2, 3].flatMap((y) => row(y % 2 ? [4, 2, 4, 2] : [2, 4, 2, 4], y));
  assert.equal(can2048(full), false, 'checkerboard is stuck');
  assert(multFor(64) === 0 && multFor(128) === 0.1 && multFor(3000) === 1, 'tiers');
  // bots, final top tile -> number of games (scratchpad g2.mjs, seeds 7/5/6): greedy 1-ply (1000 games), expectimax depth 1 (150), depth 2 (24)
  const bots: [string, Record<number, number>, number][] = [
    ['1-ply', { 64: 4, 128: 31, 256: 215, 512: 547, 1024: 199, 2048: 4 }, 0.6],
    ['expectimax 1', { 256: 1, 512: 10, 1024: 45, 2048: 73, 4096: 21 }, 1],
    ['expectimax 2', { 512: 1, 1024: 3, 2048: 15, 4096: 5 }, 0.97],
  ];
  for (const [name, dist, max] of bots) {
    const n = Object.values(dist).reduce((a, b) => a + b, 0);
    const ev = Object.entries(dist).reduce((a, [t, c]) => a + multFor(+t) * c, 0) / n;
    assert(ev <= max && ev > max - 0.2, `2048 ${name} RTP ${ev.toFixed(3)} (limit ${max})`);
  }
  console.log('2048 checks passed');
}

// Tetris: line clears, garbage, same pieces for the same seed, and the bot survives a while
import * as TT from '../src/games/tetris.ts';
{
  const a = TT.newGame(42), b = TT.newGame(42);
  for (let i = 0; i < 20; i++) { assert.equal(a.cur.k, b.cur.k, 'same seed, same pieces'); TT.hardDrop(a); TT.hardDrop(b); if (a.over) break; }
  // fill the bottom row but one cell, then drop an I vertically into the gap
  const g = TT.newGame(1);
  const R = TT.H + TT.HIDDEN;
  for (let x = 0; x < TT.W - 1; x++) g.board[(R - 1) * TT.W + x] = 8;
  g.cur = { k: 'I', r: 1, x: TT.W - 3, y: 0 };
  while (!TT.step(g)) {}
  assert.equal(g.lines, 1, 'one line cleared');
  assert(g.board.filter(Boolean).length === 3 && g.board[(R - 1) * TT.W + TT.W - 1], 'the rest of the I stays and drops');
  // garbage rises after a lock without a clear, and our own clears cancel it first
  const h = TT.newGame(3);
  TT.receive(h, 3);
  TT.hardDrop(h);
  assert(h.board.slice((R - 3) * TT.W).filter((v) => v === TT.GARBAGE).length === 27, 'three garbage rows with one gap each');
  // a bot plays: it should clear plenty of lines before topping out
  let total = 0, coins = 0, pieces = 0;
  for (let s = 0; s < 3; s++) {
    const q = TT.newGame(100 + s);
    for (let i = 0; i < 400 && !q.over; i++) {
      const t = TT.plan(q);
      for (let k = 0; k < 4 && q.cur.r !== t.r; k++) TT.rotate(q, 1);
      for (let k = 0; k < 12 && q.cur.x !== t.x; k++) TT.move(q, Math.sign(t.x - q.cur.x));
      TT.hardDrop(q);
      pieces++;
      if (q.cleared.length) coins += TT.coinsFor(q.cleared.length, q.level);
    }
    total += q.lines;
  }
  assert(total > 300, 'bot clears lines: ' + total);
  // free coins are throttled: the bot (perfect stacking, 120 pieces a minute) earns at most 150 coins a minute; measured ~120
  assert(coins / pieces * 120 <= 150, 'bot coins per minute: ' + Math.round(coins / pieces * 120));
  assert.equal(TT.coinsFor(4, 5), TT.coinsFor(4, 15), 'the level factor stops at 5');
  assert(TT.speed(1) === 800 && TT.speed(30) === 60, 'gravity');
  console.log('tetris checks passed, bot lines', total);
}

// Word game: marks with repeated letters, hard mode, the word lists
import { judge, hardRule, multFor as wordMult, dailyWord, dayNo } from '../src/games/words.ts';
import { readFileSync } from 'node:fs';
{
  const j = (g: string, a: string) => judge(g, a).map((m) => (m === 'hit' ? 'G' : m === 'near' ? 'Y' : '.')).join('');
  assert.equal(j('CRANE', 'CRANE'), 'GGGGG');
  assert.equal(j('SPEED', 'ABIDE'), '..Y.Y', 'one E near, the second E not, D near');
  assert.equal(j('EERIE', 'THEME'), 'Y...G', 'E: one hit at the end, one near, the rest miss');
  assert.equal(j('LLAMA', 'HELLO'), 'YY...');
  assert.equal(j('ÄPFEL', 'APFEL'), '.GGGG', 'umlauts are letters of their own');
  const rows = [{ w: 'CRANE', m: judge('CRANE', 'CAIRN') }];
  assert.equal(hardRule('CRIMN'.replace('M', 'A'), rows), '', 'keeps C and uses R, A, N');
  assert.notEqual(hardRule('BLOOD', rows), '', 'must keep the green C');
  assert.equal(wordMult(1, 0), 0.45);
  assert(wordMult(4, 2) > wordMult(4, 1) && wordMult(8, 0) > wordMult(1, 0));
  // a strong solver (scratchpad words.mts: picks the consistent word that splits the candidates best): guesses left when solved,
  // games, per mode; unsolved games pay 0. Its return must stay near 100 %, never above.
  const solver: [number, number, Record<number, number>][] = [
    [1, 150, { 1: 9, 2: 57, 3: 73, 4: 11 }], [2, 150, { 0: 6, 1: 16, 2: 66, 3: 52, 4: 5 }],
    [4, 150, { 0: 12, 1: 35, 2: 68, 3: 31, 4: 2 }], [8, 100, { 0: 5, 1: 12, 2: 44, 3: 34, 4: 3 }],
  ];
  for (const [b, games, left] of solver) {
    const ev = Object.entries(left).reduce((a, [l, c]) => a + wordMult(b, +l) * c, 0) / games;
    assert(ev <= 1.02 && ev >= 0.9, `words ${b} board(s): solver RTP ${ev.toFixed(3)}`);
  }
  for (const lang of ['de', 'en']) {
    const d = JSON.parse(readFileSync(new URL(`../src/assets/words/${lang}.json`, import.meta.url), 'utf8'));
    assert(d.sol.length % 5 === 0 && d.valid.length % 5 === 0, 'lists are 5-letter blocks');
    const sol = d.sol.match(/.{5}/gu), valid = new Set(d.valid.match(/.{5}/gu));
    assert(sol.length > 800 && new Set(sol).size === sol.length, 'enough solutions, no repeats');
    assert(sol.every((w: string) => valid.has(w) && /^[A-ZÄÖÜ]{5}$/.test(w)), 'solutions are valid guesses');
    const l = { sol, valid };
    assert.notEqual(dailyWord(l, dayNo()), dailyWord(l, dayNo() + 1), 'a new word every day');
  }
  console.log('word game checks passed');
}

// Party pot: side pots by stake, ties share, nothing is created or lost
import { sidePots, ranks as potRanks } from '../src/games/pot.ts';
{
  const p = sidePots([{ id: 'a', stake: 10, rank: 1 }, { id: 'b', stake: 50, rank: 2 }, { id: 'c', stake: 50, rank: 3 }]);
  assert.deepEqual(p, { a: 30, b: 80, c: 0 }, 'a can only win 10 from each; the rest goes to b');
  const q = sidePots([{ id: 'a', stake: 100, rank: 1 }, { id: 'b', stake: 20, rank: 2 }, { id: 'c', stake: 0, rank: 3 }]);
  assert.deepEqual(q, { a: 120, b: 0, c: 0 }, 'a zero stake neither pays nor wins');
  const t = sidePots([{ id: 'a', stake: 25, rank: 1 }, { id: 'b', stake: 25, rank: 1 }, { id: 'c', stake: 25, rank: 3 }]);
  assert.equal(t.a + t.b, 75, 'a tie splits');
  for (let k = 0; k < 300; k++) {
    const seats = Array.from({ length: 2 + (k % 5) }, (_, i) => ({ id: 'p' + i, stake: [0, 5, 10, 33.33, 100][(k + i * 3) % 5], rank: 1 + ((k * 7 + i) % 3) }));
    const out = sidePots(seats);
    const inn = seats.reduce((a, s) => a + s.stake, 0), back = Object.values(out).reduce((a, x) => a + x, 0);
    assert(Math.abs(inn - back) < 0.011, 'pot is conserved');
    for (const s of seats) assert(out[s.id] <= s.stake * seats.length + 0.01, 'nobody wins more than their stake from each');
  }
  assert.deepEqual(potRanks([{ id: 'x', score: 5 }, { id: 'y', score: 7 }, { id: 'z', score: 5 }]), { y: 1, x: 2, z: 2 });
  console.log('party pot checks passed');
}

// Memory: deals pairs, a perfect brain clears the board quickly, a forgetful one takes longer
import { deal as memDeal, Brain, soloMult, FACES, BOT_STAKE, RAKE, FORGET } from '../src/games/memory.ts';
{
  for (const th of ['symbols', 'cards'] as const) {
    assert(FACES[th] >= 18, th + ' has enough faces for 36 cards');
    const f = memDeal(18, th);
    const count: Record<number, number> = {};
    for (const x of f) count[x] = (count[x] ?? 0) + 1;
    assert(f.length === 36 && Object.values(count).every((c) => c === 2), 'every face exactly twice');
  }
  const play = (forget: number) => {
    let turns = 0, total = 0;
    for (let g = 0; g < 200; g++) {
      const faces = memDeal(8, 'symbols'), b = new Brain(forget);
      let open = faces.map((_, i) => i);
      turns = 0;
      while (open.length) {
        turns++;
        const a = b.first(open); b.see(a, faces[a]);
        const c = b.second(open, a, faces[a]); b.see(c, faces[c]);
        if (faces[a] === faces[c]) { open = open.filter((p) => p !== a && p !== c); b.drop(a); b.drop(c); }
      }
      total += turns;
    }
    return total / 200;
  };
  const good = play(0), bad = play(0.6);
  assert(good < 14 && bad > good, `perfect memory ${good.toFixed(1)} turns, forgetful ${bad.toFixed(1)}`);
  assert(soloMult(8, 8, 16, 'normal') > soloMult(14, 8, 16, 'normal') && soloMult(30, 8, 16, 'normal') === 0);
  // duel against a bot: return = 1 + f * (2 P (1 - rake) - 1). P(win) of a player with perfect memory / 15 % forgetting, per board of
  // 6, 8, 12, 18 pairs, from 8000 duels each (scratchpad mem.mts, ties count half)
  const P: Record<string, [number[], number[]]> = {
    easy: [[0.857, 0.9, 0.957, 0.989], [0.79, 0.839, 0.91, 0.957]],
    normal: [[0.706, 0.756, 0.829, 0.884], [0.613, 0.629, 0.679, 0.736]],
    hard: [[0.526, 0.574, 0.591, 0.635], [0.442, 0.423, 0.42, 0.395]],
  };
  assert.deepEqual(RAKE, { easy: 0.5, normal: 0.45, hard: 0.25 });
  for (const d of ['easy', 'normal', 'hard'] as const) {
    const back = (p: number) => 1 + BOT_STAKE[d] * (2 * p * (1 - RAKE[d]) - 1);
    assert(Math.max(...P[d][0].map(back)) <= 1, `${d}: perfect memory returns ${Math.max(...P[d][0].map(back)).toFixed(3)}`);
    assert(Math.max(...P[d][1].map(back)) <= 1 && Math.max(...P[d][1].map(back)) < Math.max(...P[d][0].map(back)), `${d}: 15 % forgetting is lower`);
  }
  assert(BOT_STAKE.easy < BOT_STAKE.normal && BOT_STAKE.normal < BOT_STAKE.hard && BOT_STAKE.hard <= 1);
  // and a live duel with a fixed seed: perfect memory against the hard bot on 18 pairs wins about 63 %
  let sd = 12345;
  const rnd = () => { sd = (sd + 0x6d2b79f5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let won = 0;
  const N = 2000;
  for (let g = 0; g < N; g++) {
    const faces = Array.from({ length: 36 }, (_, i) => i >> 1);
    for (let i = 35; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [faces[i], faces[j]] = [faces[j], faces[i]]; }
    let open = faces.map((_, i) => i), turn = 0;
    const brains = [new Brain(0, rnd), new Brain(FORGET.hard, rnd)], sc = [0, 0];
    while (open.length) {
      const b = brains[turn], a = b.first(open);
      brains.forEach((x) => x.see(a, faces[a]));
      const c = b.second(open, a, faces[a]);
      brains.forEach((x) => x.see(c, faces[c]));
      if (faces[a] === faces[c]) { sc[turn]++; open = open.filter((p) => p !== a && p !== c); brains.forEach((x) => { x.drop(a); x.drop(c); }); } else turn = 1 - turn;
    }
    won += sc[0] > sc[1] ? 1 : sc[0] === sc[1] ? 0.5 : 0;
  }
  assert(Math.abs(won / N - 0.635) < 0.05, 'live duel P(win) ' + won / N);
  console.log('memory checks passed', good.toFixed(1), bad.toFixed(1));
}

// Battleships: legal fleets, sinking reveals the halo, better bots need fewer shots
import * as SH from '../src/games/ships.ts';
{
  for (let k = 0; k < 200; k++) assert(SH.validFleet(SH.randomFleet()), 'random fleets are legal');
  assert(!SH.validFleet([{ len: 5, x: 0, y: 0, v: false }, { len: 4, x: 0, y: 1, v: false }, { len: 3, x: 0, y: 5, v: false }, { len: 3, x: 5, y: 5, v: false }, { len: 2, x: 0, y: 8, v: false }]), 'touching ships are not allowed');
  assert(!SH.validFleet([{ len: 5, x: 7, y: 0, v: false }, ...SH.randomFleet().slice(1)]), 'ships stay inside');
  const fleet = [{ len: 2, x: 0, y: 0, v: false }], shots = Array(100).fill(0);
  assert.equal(SH.fire(fleet, shots, 0).res, 'hit');
  assert.equal(SH.fire(fleet, shots, 1).res, 'sunk');
  assert(shots[10] === 1 && shots[11] === 1 && shots[2] === 1 && shots[0] === 3, 'water around a sunk ship is revealed');
  const play = (skill: SH.Skill) => {
    let total = 0;
    for (let g = 0; g < 60; g++) {
      const f = SH.randomFleet(), s = Array(100).fill(0);
      let n = 0;
      const sunk: number[] = [];
      while (!SH.sunkAll(f, s) && n < 100) { const c = SH.aim(s, skill, Math.random, sunk); assert(!s[c], 'bots never shoot twice'); const r = SH.fire(f, s, c); if (r.res === 'sunk') sunk.push(r.ship!.len); n++; }
      total += n;
    }
    return total / 60;
  };
  const e = play('easy'), m = play('mid'), h = play('hard');
  assert(h < m && m < e, `hard ${h.toFixed(0)} < mid ${m.toFixed(0)} < easy ${e.toFixed(0)} shots`);
  assert.deepEqual(SH.alive([2]), [5, 4, 3, 3], 'the sunk 2 is no longer alive');
  // side by side when allowed, and then nothing is revealed around a wreck
  const touching = [{ len: 5, x: 0, y: 0, v: false }, { len: 4, x: 0, y: 1, v: false }, { len: 3, x: 0, y: 2, v: false }, { len: 3, x: 0, y: 3, v: false }, { len: 2, x: 0, y: 4, v: false }];
  assert(SH.validFleet(touching, true) && !SH.validFleet(touching), 'touching only with the setting');
  for (let k = 0; k < 100; k++) assert(SH.validFleet(SH.randomFleet(Math.random, true), true));
  const t2 = Array(100).fill(0);
  SH.fire([{ len: 2, x: 0, y: 0, v: false }], t2, 0, true); SH.fire([{ len: 2, x: 0, y: 0, v: false }], t2, 1, true);
  assert(t2[10] === 0 && t2[2] === 0 && t2[0] === 3, 'no halo with touching ships');
  // arcade: armour needs two hits per part, mines, bomb, sonar, direction finder, diving
  const ar = SH.withKinds(SH.randomFleet(rng(31)), true);
  assert(ar.find((x) => x.len === 5)?.k === 'armor' && ar.filter((x) => x.k === 'sub').length === 1, 'arcade roles');
  const bb = ar.find((x) => x.k === 'armor')!, a2 = Array(100).fill(0), c0 = SH.cellsOf(bb)[0];
  assert.equal(SH.fire(ar, a2, c0).res, 'dent');
  assert(SH.open(a2[c0]) && SH.fire(ar, a2, c0).res === 'hit' && !SH.open(a2[c0]), 'second hit goes through');
  const mines = SH.layMines(ar, rng(5));
  assert(mines.length === 2 && !mines.some((m) => ar.some((x) => SH.cellsOf(x).includes(m))), 'mines on water');
  const a3 = Array(100).fill(0);
  assert.equal(SH.fire(ar, a3, mines[0], false, mines).res, 'mine');
  const one = [{ len: 2, x: 4, y: 4, v: false }], a4 = Array(100).fill(0);
  assert.equal(SH.sonar(one, a4, 45).n, 2);
  assert.deepEqual([SH.peil(one, a4, 44).n, SH.peil(one, a4, 44).m], [2, 1]);
  const b = SH.bomb(one, a4, 44);
  assert(b.res === 'sunk' && b.sunk.length === 1 && a4[34] === 1 && a4[54] === 1, 'a bomb hits a cross of five');
  const sub = [{ len: 3, x: 2, y: 2, v: false, k: 'sub' as const }], a5 = Array(100).fill(0);
  assert(SH.canDive(sub, { len: 3, x: 2, y: 4, v: false }, a5, []), 'dive two down');
  assert(!SH.canDive(sub, { len: 3, x: 2, y: 5, v: false }, a5, []), 'not three');
  a5[42] = 1;
  assert(!SH.canDive(sub, { len: 3, x: 2, y: 4, v: false }, a5, []), 'not into explored water');
  a5[22] = 2;
  assert(!SH.canDive(sub, { len: 3, x: 3, y: 2, v: false }, a5, []), 'not once hit');
  console.log('battleship checks passed', e.toFixed(0), m.toFixed(0), h.toFixed(0));
}

// Stadt Land Fluss: scoring, letters with umlauts, votes, bots
import * as SLF from '../src/games/slf.ts';
{
  assert(SLF.fits('Österreich', 'O') && SLF.fits('  Ägypten', 'A') && !SLF.fits('Berlin', 'A'), 'first letter, umlauts count as their base');
  const ans = { a: ['Bern', 'Belgien', 'Bode'], b: ['bern', 'Brasilien', ''], c: ['Basel', 'Belgien', 'Rhein'] };
  const pts = SLF.scoreRound(3, 'B', ans, () => false);
  assert.deepEqual(pts, { a: [5, 5, 20], b: [5, 10, 0], c: [10, 5, 0] }, 'same 5, unique 10, only one 20, wrong letter 0');
  const voted = SLF.scoreRound(3, 'B', ans, (id, ci) => id === 'a' && ci === 2);
  assert.equal(voted.a[2], 0, 'voted down');
  assert(SLF.isRejected(1, 1) && !SLF.isRejected(1, 2) && SLF.isRejected(2, 3), 'more than half of the others');
  for (const lang of ['de', 'en'] as const) for (const c of SLF.CLASSIC) {
    const words = SLF.botWords(lang, c.k);
    assert(words.length >= 30, `${lang} ${c.k} has words`);
    const missing = SLF.letters(false).filter((l) => !words.some((w) => SLF.fits(w, l)));
    assert(missing.length <= 9, `${lang} ${c.k} covers most letters (missing ${missing.join('')})`);
    for (const w of words) assert(/^[A-Za-zÄÖÜäöüéè' .-]+$/.test(w), 'clean word ' + w);
  }
  const b = SLF.botAnswers(SLF.defaultCats('de'), 'S', 'de', 'hard', () => 0.1);
  assert(b.every((w) => !w || SLF.fits(w, 'S')) && b.filter(Boolean).length >= 4, 'bots answer with the letter');
  console.log('stadt land fluss checks passed');
}
// Stadt Land Fluss: what bots vote down
{
  assert(SLF.looksFake('lab0') && SLF.looksFake('Ixyz') && SLF.looksFake('Ksdfgh') && SLF.looksFake('Aaa'), 'mash is fake');
  assert(!SLF.looksFake('Istanbul') && !SLF.looksFake('Ägypten') && !SLF.looksFake('Rio de Janeiro') && !SLF.looksFake(''), 'real words pass');
}

// Kritzelpost: every seat works on a different chain each step, chains pass every seat, drawings are cleaned
import * as DD from '../src/games/doodle.ts';
{
  for (const n of [2, 3, 4, 7]) {
    const steps = DD.stepsFor('normal', n);
    for (let s = 0; s < steps; s++) {
      const chains = Array.from({ length: n }, (_, i) => DD.chainOf(i, s, n));
      assert.equal(new Set(chains).size, n, `step ${s}: every chain has exactly one worker`);
      for (let i = 0; i < n; i++) assert.equal(DD.author(DD.chainOf(i, s, n), s, n), i, 'author and chainOf agree');
    }
    if (n >= 3) for (let c = 0; c < n; c++) assert.equal(new Set(Array.from({ length: n }, (_, s) => DD.author(c, s, n))).size, n, 'a chain visits every seat once');
  }
  assert.deepEqual([0, 1, 2, 3].map((s) => DD.kindOf('normal', s)), ['write', 'draw', 'guess', 'draw']);
  assert.deepEqual([0, 1, 2].map((s) => DD.kindOf('memory', s)), ['draw', 'copy', 'copy']);
  assert.equal(DD.stepsFor('monster', 8), 3);
  assert(DD.timeFor('memory', 'copy', 4, { write: 40, draw: 100 }) < DD.timeFor('memory', 'copy', 1, { write: 40, draw: 100 }), 'memory gets faster');
  const dirty = [{ c: 'red', w: 999, p: [1, 2, 3, 4, 5] }, { c: DD.PAPER, w: 60, p: [10, 10, 20, 20] }, { c: '#e5484d', w: 4, p: [1e9, -1e9] }, 'x'];
  const clean = DD.cleanDrawing(dirty);
  assert(clean.length === 3 && clean[0].c === DD.COLORS[0] && clean[0].w === 10 && clean[0].p.length === 4 && clean[1].c === DD.PAPER && clean[2].p[0] === 850, 'drawings are cleaned');
  assert(DD.simplify([0, 0, 1, 1, 2, 2, 50, 50, 51, 51]).length < 10, 'close points are dropped');
  for (const sk of DD.SKETCHES) assert(DD.cleanDrawing(sk.draw()).length === sk.draw().length, 'bot sketches are valid: ' + sk.en);
  for (const parts of DD.MONSTER_PARTS) for (const d of parts) assert(DD.cleanDrawing(d).length === d.length);
  assert.equal(DD.SKETCHES[DD.pickSketch('Ein Hund kocht Spaghetti')].en, 'A dog');
  console.log('doodle checks passed');
}

// Blechbüchsen: maps, bouncing shells, mines and crates, and every mission runs without errors
import * as TK from '../src/games/tanks.ts';
{
  TK.MISSIONS.forEach((m, i) => {
    assert.equal(m.length, TK.ROWS, `mission ${i + 1} has ${TK.ROWS} rows`);
    m.forEach((r, y) => assert.equal(r.length, TK.COLS, `mission ${i + 1} row ${y} has ${TK.COLS} columns`));
    assert(m.join('').includes('P') && TK.enemyCount(m) > 0, `mission ${i + 1} has a player and enemies`);
  });
  for (let n = 20; n < 30; n++) { const g = TK.genMission(n, rng(n)); assert(g.length === TK.ROWS && g.every((r) => r.length === TK.COLS) && TK.enemyCount(g) >= 4, 'generated mission ' + n); }
  // a shell bounces once off a wall and comes back
  const w = TK.newWorld(0, ['me']);
  const me = w.tanks.find((t) => t.pid === 'me')!;
  w.tanks = [me];
  w.shells.push({ id: 999, x: 100, y: 20, vx: 0, vy: -200, b: 1, owner: -5, team: 'e', rocket: false, age: 1 });
  for (let i = 0; i < 10; i++) TK.step(w, 0.016, {});
  assert(w.shells[0]?.vy > 0, 'the shell turned around at the top wall');
  // a mine blows up a crate and the tank next to it
  const w2 = TK.newWorld(1, ['me']);
  const p2 = w2.tanks.find((t) => t.pid === 'me')!;
  const crate = { x: 8 * TK.T + 20, y: 6 * TK.T + 20 };
  assert.equal(w2.grid[6][8], 'c');
  w2.mines.push({ id: 998, x: crate.x - 30, y: crate.y, owner: p2.id, team: 'p', t: 9.99 });
  TK.step(w2, 0.05, {});
  assert.equal(w2.grid[6][8], '.', 'the crate is gone');
  // the AI plays every mission for a while without errors, and a resting player is in danger sooner or later
  let losses = 0;
  for (let n = 0; n < 22; n++) {
    const sim = TK.newWorld(n, ['me'], [], rng(n + 3));
    for (let i = 0; i < 600 && !TK.wiped(sim); i++) TK.step(sim, 1 / 30, { me: { mx: 0, my: 0, aim: 0, fire: i % 20 === 0, mine: false } }, rng(i));
    if (TK.wiped(sim)) losses++;
  }
  assert(losses >= 5, `enemies are dangerous (${losses} of 22 missions lost by standing still)`);
  assert(TK.multFor(0) === 1 && TK.multFor(10) > TK.multFor(9), 'the run grows with every mission');
  assert(TK.multFor(1) <= 1.06 && TK.multFor(3) < 1.3, 'the easy first missions pay little');
  for (let c = 2; c < 30; c++) assert(TK.multFor(c + 1) - TK.multFor(c) >= TK.multFor(c) - TK.multFor(c - 1), 'every mission adds at least as much as the one before');
  console.log('tanks checks passed', losses);
}

// Pappkameraden Boss: every fifth mission, the 20 hand-built missions all stay, bigger radius, hit points
{
  // 2.46: six hand-built missions play in another arena size (VARIANT_SIZE): the other fourteen are untouched, the six keep their foes
  const letters = (m: string[]) => [...m.join('')].filter((c) => TK.KIND_OF[c] || c === 'P' || c === 'Q').sort().join('');
  for (let k = 0; k < 20; k++) {
    if (!TK.VARIANT_SIZE[k]) assert.deepEqual(TK.missionMap(TK.missionOfNormal(k)), TK.MISSIONS[k], `hand-built mission ${k + 1} is still there`);
    else assert.equal(letters(TK.missionMap(TK.missionOfNormal(k))), letters(TK.MISSIONS[k]), `hand-built mission ${k + 1}: same foes and spawns in the ${TK.VARIANT_SIZE[k]} version`);
  }
  for (const n of [4, 9, 14, 19, 24, 29, 44]) assert(TK.isBossMission(n) && TK.missionMap(n).join('').includes('B'), `mission ${n + 1} is a boss mission`);
  for (let n = 0; n < 40; n++) assert(TK.isBossMission(n) === ((n + 1) % 5 === 0) && (TK.isBossMission(n) || TK.missionOfNormal(TK.normalOf(n)) === n), 'index conversion round-trips ' + n);
  assert.equal(TK.missionOfNormal(4) + 1, 6, 'the 5th normal mission is mission 6');
  const open = (c: string) => c !== '#' && c !== 'c' && c !== 'o';
  for (let b = 0; b < 9; b++) {
    const m = TK.bossMission(b), n = b * 5 + 4;
    assert(m.length === TK.ROWS && m.every((r) => r.length === TK.COLS) && !m.join('').includes('?'), `boss arena ${b} is 20x14`);
    assert.equal(m.join('').split('B').length, 2, 'one boss');
    assert.equal(TK.enemyCount(m), 1 + Math.min(6, 2 + b), 'the escort grows');
    const w = TK.newWorld(n, ['me']), boss = w.tanks.find((t) => t.kind === 'boss')!;
    // 2.46: the boss of mission 30 (b = 5) is the final boss with its own hp and plates (FINAL_BOSS_*); all others as before
    if (TK.isFinalBoss(n)) assert(boss.hp === TK.FINAL_BOSS_HP && boss.armor === TK.FINAL_BOSS_ARMOR && boss.armorMax === TK.FINAL_BOSS_ARMOR);
    else { assert.equal(boss.hp, TK.bossHp(b)); assert(boss.hp! >= 5 && boss.hp! <= 8 && boss.armor === TK.BOSS_ARMOR && boss.armorMax === TK.BOSS_ARMOR); }
    // a path of 2-tile aisles from the player to the boss: every cell the boss may stand on has free 8 neighbours
    const fat = (x: number, y: number) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const c = w.grid[y + dy]?.[x + dx]; if (c === undefined || !open(c)) return false; } return true; };
    const sx = Math.floor(boss.x / TK.T), sy = Math.floor(boss.y / TK.T), me = w.tanks.find((t) => t.pid === 'me')!, seen = new Set<number>(), q = [sy * TK.COLS + sx];
    while (q.length) { const k = q.pop()!; if (seen.has(k)) continue; seen.add(k); const x = k % TK.COLS, y = Math.floor(k / TK.COLS); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (fat(x + dx, y + dy)) q.push((y + dy) * TK.COLS + x + dx); }
    assert(seen.has(Math.floor(me.y / TK.T) * TK.COLS + Math.floor(me.x / TK.T) + 2), `the boss of arena ${b} can drive to the player`);
  }
  assert.equal(TK.bossHp(0), 5); assert.equal(TK.bossHp(1), 6); assert.equal(TK.bossHp(20), 8);
  // normal tanks are exactly as before: a shell within TANK_R + SHELL_R kills, outside it does not
  const row = (c: string) => Array.from({ length: TK.ROWS }, (_, y) => (y === 6 ? '..P.........' + c + '.......' : '....................'));
  for (const [dist, dead] of [[TK.TANK_R + TK.SHELL_R - 0.5, true], [TK.TANK_R + TK.SHELL_R + 0.5, false]] as const) {
    const w = TK.newWorld(0, [], [], Math.random, row('b')), t = w.tanks[0];
    w.shells.push({ id: 900, x: t.x - dist, y: t.y, vx: 0.001, vy: 0, b: 0, owner: -9, team: 'p', rocket: false, age: 1 });
    TK.step(w, 1 / 600, {}); assert.equal(!t.alive, dead, 'normal tank radius unchanged');
  }
  // the boss takes hp hits, flashes ('armor'), is briefly safe, and its bigger radius counts
  const hitBoss = (w: TK.World, boss: TK.Tank, dist: number) => { w.shells.push({ id: w.seq++, x: boss.x - dist, y: boss.y, vx: 0.001, vy: 0, b: 0, owner: -9, team: 'p', rocket: false, age: 1 }); TK.step(w, 1 / 600, {}); };
  const bw = TK.newWorld(0, [], [], Math.random, row('B')), boss = bw.tanks[0];
  boss.cool = 1e9; boss.mineCool = 1e9;
  { // armour: 3 plates break without hp loss, shells bounce off during the armour pause, then hp goes, plates grow back
    const aw = TK.newWorld(0, [], [], Math.random, row('B')), ab = aw.tanks[0];
    ab.cool = 1e9; ab.mineCool = 1e9;
    const d = TK.BOSS_R + TK.SHELL_R - 0.5, hp0 = ab.hp;
    for (let k = 1; k <= TK.BOSS_ARMOR; k++) {
      hitBoss(aw, ab, d);
      assert(ab.armor === TK.BOSS_ARMOR - k && ab.hp === hp0, 'plate ' + k + ' breaks, no hp lost');
      hitBoss(aw, ab, d); assert.equal(ab.armor, TK.BOSS_ARMOR - k, 'a shell during the armour pause does nothing');
      assert(aw.shells.length === 1 && aw.shells[0].vx < 0, 'it bounced back');
      aw.shells = [];
      for (let i = 0; i < 30; i++) { ab.cool = 1e9; TK.step(aw, 1 / 60, {}); }
    }
    assert(aw.events.includes('armor') && aw.events.includes('armorbreak'), 'armor and armorbreak events');
    hitBoss(aw, ab, d); assert.equal(ab.hp, hp0! - 1, 'armour gone: now hp goes');
    for (let i = 0; i < TK.ARMOR_REGEN * 60 + 70; i++) { ab.cool = 1e9; TK.step(aw, 1 / 60, {}); }
    assert(ab.armor! >= 1 && aw.events.includes('armorup'), 'a plate grows back');
  }
  boss.armor = 0;
  hitBoss(bw, boss, TK.BOSS_R + TK.SHELL_R - 0.5);
  assert(boss.alive && boss.hp === TK.BOSS_HP - 1 && bw.events.includes('hurt'), 'one hit costs one hp');
  hitBoss(bw, boss, TK.BOSS_R + TK.SHELL_R - 0.5);
  assert.equal(boss.hp, TK.BOSS_HP - 1, 'invulnerable for a moment');
  for (let i = 0; i < 20; i++) { boss.cool = 1e9; TK.step(bw, 1 / 60, {}); }
  hitBoss(bw, boss, TK.BOSS_R + TK.SHELL_R + 0.5);
  assert.equal(boss.hp, TK.BOSS_HP - 1, 'a shell outside the big radius misses');
  bw.mines.push({ id: 700, x: boss.x + 20, y: boss.y, owner: -9, team: 'p', t: 20 }); TK.step(bw, 1 / 60, {});
  assert.equal(boss.hp, TK.BOSS_HP - 3, 'a mine counts as two hits');
  boss.hp = 1; boss.inv = 0; hitBoss(bw, boss, 5);
  assert(!boss.alive && bw.events.includes('kill'), 'the last hit destroys it');
  // the round is decided: nothing flies on
  const fw = TK.newWorld(0, ['me']); fw.shells.push({ id: 5, x: 100, y: 100, vx: 50, vy: 0, b: 1, owner: -9, team: 'e', rocket: false, age: 1 }); fw.mines.push({ id: 6, x: 300, y: 300, owner: -9, team: 'e', t: 9.9 });
  TK.freezeWorld(fw); fw.events = [];
  for (let i = 0; i < 30; i++) TK.step(fw, 1 / 60, {});
  assert(fw.shells.length === 0 && fw.mines.length === 0 && !fw.events.includes('boom'), 'no shell or mine survives the freeze');
  // boss circle vs block cells: never overlaps a crate, even pressed against it
  const cw = TK.newWorld(0, [], [], Math.random, row('B')), cb = cw.tanks.find((t) => t.kind === 'boss')!;
  cw.grid[6] = cw.grid[6].slice(0, 10) + 'c' + cw.grid[6].slice(11); cw.grid[5] = cw.grid[5].slice(0, 10) + 'c' + cw.grid[5].slice(11);
  cb.cool = 1e9; cb.mineCool = 1e9;
  const bx0 = 10 * TK.T, bx1 = bx0 + TK.T;
  for (let i = 0; i < 600; i++) {
    TK.step(cw, 1 / 60, {});
    for (const gy of [5, 6]) { const dx = cb.x - Math.max(bx0, Math.min(cb.x, bx1)), dy = cb.y - Math.max(gy * TK.T, Math.min(cb.y, (gy + 1) * TK.T)); assert(dx * dx + dy * dy >= (TK.BOSS_R - 1) ** 2 - 1e-6, 'boss never overlaps a block'); }
  }
  // boss shells are heavy with a bigger radius; others are not
  const hw = TK.newWorld(0, ['me'], [], Math.random, row('B')), hb = hw.tanks.find((t) => t.kind === 'boss')!;
  hb.cool = 0; hb.turret = Math.PI; hb.mineCool = 1e9;
  for (let i = 0; i < 600 && !hw.shells.length; i++) TK.step(hw, 1 / 60, {});
  assert(hw.shells.length > 0 && hw.shells.every((x) => x.heavy === true), 'boss shells are heavy');
  assert(TK.SHELL_R_HEAVY > TK.SHELL_R && TK.shellR({ heavy: true }) === TK.SHELL_R_HEAVY && TK.shellR({}) === TK.SHELL_R, 'heavy radius is bigger');
  // a heavy shell hits a player tank at the bigger radius
  const pw = TK.newWorld(0, ['me']), pt = pw.tanks.find((t) => t.pid === 'me')!;
  pw.shells.push({ id: 901, x: pt.x - (TK.TANK_R + TK.SHELL_R + 1.5), y: pt.y, vx: 0.001, vy: 0, b: 0, owner: -9, team: 'e', rocket: false, age: 1, heavy: true }); TK.step(pw, 1 / 600, {});
  assert(!pt.alive, 'heavy shell reaches further than a normal one');
  { // heavy shells take two normal hits
    const hw = TK.newWorld(0, ['me'], [], Math.random, Array.from({ length: TK.ROWS }, (_, y) => (y === 6 ? '..P.................' : '....................')));
    hw.tanks.forEach((t) => { t.x = 40; t.y = 40; t.cool = 1e9; });
    const mkS = (id: number, x: number, extra: object) => ({ id, x, y: 300, vx: 0, vy: 0, b: 0, owner: -9, team: 'e' as const, rocket: false, age: 1, ...extra });
    hw.shells.push(mkS(801, 400, { heavy: true, hp: 2 }), mkS(802, 400, { team: 'p' as const }));
    hw.events = []; TK.step(hw, 1 / 600, {});
    assert(hw.events.includes('shellhit') && hw.shells.length === 1 && hw.shells[0].heavy && hw.shells[0].hp === 1, 'first hit: heavy lives');
    hw.shells.push(mkS(803, 400, { team: 'p' as const })); TK.step(hw, 1 / 600, {});
    assert.equal(hw.shells.length, 0, 'second hit: heavy gone');
    hw.shells.push(mkS(804, 400, { heavy: true, hp: 2 }), mkS(805, 400, { heavy: true, hp: 2, team: 'p' as const })); TK.step(hw, 1 / 600, {});
    assert.equal(hw.shells.length, 0, 'heavy against heavy: both gone');
    // boss shells carry hp 2
    const bw = TK.newWorld(0, ['me'], [], Math.random, Array.from({ length: TK.ROWS }, (_, y) => (y === 6 ? '..P......B..........' : '....................')));
    const bb = bw.tanks.find((t) => t.kind === 'boss')!; bb.cool = 0; bb.turret = Math.PI; bb.mineCool = 1e9;
    for (let i = 0; i < 300 && !bw.shells.length; i++) TK.step(bw, 1 / 60, {});
    assert(bw.shells.length > 0 && bw.shells.every((x) => x.hp === 2), 'boss shells start with 2 hp');
  }
  { // PLAYER_CD: no faster than one shot per PLAYER_CD, even when the shell vanishes at once
    assert.equal(TK.PLAYER_CD, 0.22);
    const w = TK.newWorld(0, ['me'], [], Math.random, Array.from({ length: TK.ROWS }, (_, y) => (y === 6 ? '#P..................' : '....................')));
    const me = w.tanks.find((t) => t.pid === 'me')!; me.x = 200; me.y = 6 * TK.T + 20; // the shell is removed again at once
    let shots = 0;
    for (let i = 0; i < 40; i++) { TK.step(w, 0.01, { me: { mx: 0, my: 0, aim: Math.PI, fire: true, mine: false } }); shots += w.events.filter((e) => e === 'fire').length; w.events = []; w.shells = []; }
    assert.equal(shots, 2, 'two shots in 0.4 s at most (t=0 and after PLAYER_CD)');
  }
  { // scout: small, quick, no mines
    assert.equal(TK.KIND_OF.f, 'scout');
    assert.equal(TK.radiusOf({ kind: 'scout' }), TK.SCOUT_R);
    assert(TK.SCOUT_R < TK.TANK_R && TK.SPEC.scout.speed > TK.SPEC.player.speed + 15 && !TK.SPEC.scout.mines && TK.NAMES.scout[0]);
    const w = TK.newWorld(0, ['me'], [], () => 0.5, Array.from({ length: TK.ROWS }, (_, y) => (y === 6 ? '..P.........f.......' : '....................')));
    for (let i = 0; i < 600; i++) TK.step(w, 1 / 30, {}, () => 0.5);
    assert.equal(w.mines.filter((m) => m.owner !== w.tanks.find((t) => t.pid === 'me')!.id).length, 0, 'scout lays no mines');
    assert(TK.MISSIONS.some((m) => m.join('').includes('f')) && TK.SCOUT_AT >= 1);
  }
  { // dozer: front shield, ramming, defusing mines, never lays mines
    const rows = (m: Record<number, string>) => Array.from({ length: TK.ROWS }, (_, y) => m[y] ?? '....................');
    const mkw = (m: Record<number, string>) => TK.newWorld(0, ['me'], [], () => 0.5, rows(m));
    const quiet = (t: TK.Tank) => { t.cool = 1e9; t.mineCool = 1e9; };
    const pull = (w: TK.World, x: number, y: number, vx: number, vy: number) => w.shells.push({ id: w.seq++, x, y, vx, vy, b: 0, owner: -99, team: 'p', rocket: false, age: 1 });
    const run = (w: TK.World, n: number) => { for (let i = 0; i < n; i++) TK.step(w, 1 / 60, {}, () => 0.5); };
    const hold = (w: TK.World, z: TK.Tank, n: number) => { for (let i = 0; i < n; i++) { z.x = 400; z.y = 200; z.body = 0; z.vx = z.vy = 0; TK.step(w, 1 / 60, {}, () => 0.5); } }; // dozer pinned, facing +x
    assert.equal(TK.KIND_OF.z, 'dozer'); assert.equal(TK.DOZER_HP, 3); assert(TK.NAMES.dozer[0] && TK.SPEC.dozer.speed < TK.SPEC.player.speed && !TK.SPEC.dozer.mines);
    const first = TK.MISSIONS.findIndex((m) => m.join('').includes('z'));
    assert.equal(first + 1, TK.DOZER_AT, 'DOZER_AT is the first mission with a dozer'); assert(TK.MISSIONS.filter((m) => m.join('').includes('z')).length >= 2);
    { // shield: front clangs without damage, side hits dent, third kills
      const w = mkw({ 6: '..P.......z.........', 12: '..................P.' }); // note: P is moved away below
      const z = w.tanks.find((t) => t.kind === 'dozer')!; quiet(z); z.body = 0; z.x = 400; z.y = 200;
      assert.equal(z.hp, 3); assert.equal(z.hpMax, 3);
      pull(w, z.x + 30, z.y, -200, 0); hold(w, z, 20); // from the front (body points to +x)
      assert(z.alive && z.hp === 3 && w.events.includes('clang') && !w.events.includes('dent') && w.shells.length === 0, 'front hit: clang, no damage');
      w.events = []; pull(w, z.x, z.y + 30, 0, -200); hold(w, z, 20);
      assert(z.hp === 2 && w.events.includes('dent') && !w.events.includes('clang'), 'side hit: dent');
      pull(w, z.x - 30, z.y, 200, 0); hold(w, z, 20); assert(z.hp === 1, 'rear hit counts');
      pull(w, z.x, z.y - 30, 0, 200); hold(w, z, 20); assert(!z.alive, 'third side hit destroys it');
      // just outside the cone counts as a side hit
      const w2 = mkw({ 6: '..P.......z.........' }); const z2 = w2.tanks.find((t) => t.kind === 'dozer')!; quiet(z2); z2.body = 0; z2.x = 400; z2.y = 200;
      const a = TK.DOZER_SHIELD + 0.4; pull(w2, z2.x + Math.cos(a) * 30, z2.y + Math.sin(a) * 30, -Math.cos(a) * 200, -Math.sin(a) * 200); hold(w2, z2, 20);
      assert(z2.hp === 2 && w2.events.includes('dent'), 'outside the shield cone: damage');
      const w3 = mkw({ 6: '..P.......z.........' }); const z3 = w3.tanks.find((t) => t.kind === 'dozer')!; quiet(z3); z3.x = 400; z3.y = 200;
      const b = TK.DOZER_SHIELD - 0.4; pull(w3, z3.x + Math.cos(b) * 30, z3.y + Math.sin(b) * 30, -Math.cos(b) * 200, -Math.sin(b) * 200); hold(w3, z3, 20);
      assert(z3.hp === 3 && w3.events.includes('clang'), 'inside the shield cone: clang');
    }
    { // ram: victim dies, dozer unhurt, cooldown
      const w = mkw({ 6: '..P.z...............' }); const me = w.tanks.find((t) => t.pid === 'me')!, z = w.tanks.find((t) => t.kind === 'dozer')!; quiet(z); me.hp = 9;
      const rams = () => w.events.filter((e) => e === 'ram').length, touch = (n: number) => { for (let i = 0; i < n; i++) { me.x = z.x - 30; me.y = z.y; TK.step(w, 1 / 60, {}, () => 0.5); } };
      touch(3); assert(rams() === 1 && me.hp === 8 && z.hp === 3, 'one ram: victim hit, dozer unhurt');
      touch(30); assert.equal(rams(), 1, 'cooldown'); touch(40); assert.equal(rams(), 2, 'again after the cooldown');
      const w2 = mkw({ 6: '..P.z...............' }); const m2 = w2.tanks.find((t) => t.pid === 'me')!, z2 = w2.tanks.find((t) => t.kind === 'dozer')!; quiet(z2);
      m2.x = z2.x - 30; m2.y = z2.y; run(w2, 2); assert(!m2.alive && z2.alive && z2.hp === 3, 'a normal tank dies from the ram');
    }
    { // defuse: no explosion, dozer alive; a hostile mine does not blow it
      const w = mkw({ 6: '..P.......z.........', 12: '..................P.' }); const z = w.tanks.find((t) => t.kind === 'dozer')!; quiet(z);
      w.tanks.find((t) => t.pid === 'me')!.y = 12 * TK.T;
      w.mines.push({ id: w.seq++, x: z.x + 5, y: z.y, owner: w.tanks.find((t) => t.pid === 'me')!.id, team: 'p', t: 2 });
      w.mines.push({ id: w.seq++, x: z.x - 5, y: z.y, owner: z.id, team: 'e', t: 0.1 });
      run(w, Math.ceil(TK.DOZER_DEFUSE_T * 60) + 5); // 2.47: defusing takes DOZER_DEFUSE_T s now (was instant, 3 ticks)
      assert(w.mines.length === 0 && w.events.filter((e) => e === 'defuse').length === 2 && !w.events.includes('boom') && w.booms.every((b) => !b.big) && z.alive && z.hp === 3, 'both mines defused without a bang');
      // control: a normal enemy on the same spot sets it off
      const c = mkw({ 6: '..P.......g.........', 12: '..................P.' }); const g = c.tanks.find((t) => t.kind === 'patrol')!; quiet(g);
      c.tanks.find((t) => t.pid === 'me')!.y = 12 * TK.T;
      c.mines.push({ id: c.seq++, x: g.x + 5, y: g.y, owner: -1, team: 'p', t: 2 }); run(c, 3);
      assert(c.events.includes('boom'), 'control: a patrol sets the mine off');
    }
    { // AI steers to a near player mine; a far one is ignored (it then goes for the foe)
      const setup = (mx: number, my: number) => {
        const w = mkw({ 1: '..P.................', 12: '..................z.' }); const z = w.tanks.find((t) => t.kind === 'dozer')!; quiet(z);
        const me = w.tanks.find((t) => t.pid === 'me')!; me.x = 40; me.y = 40; z.x = 300; z.y = 460; z.lungeCd = 99;
        w.mines.push({ id: w.seq++, x: mx, y: my, owner: me.id, team: 'p', t: 2 });
        return { w, z, me, m: w.mines[0] };
      };
      const near = setup(400, 460); // 100 px east, the foe lies the other way (north west)
      const d0 = 100; let defused = false;
      for (let i = 0; i < 180 && !defused; i++) { near.me.x = 40; near.me.y = 40; TK.step(near.w, 1 / 60, {}, () => 0.5); defused = near.w.mines.length === 0; }
      assert(defused && near.w.events.includes('defuse') && !near.w.events.includes('boom') && near.z.alive, 'dozer drove to the near mine and defused it (d0 ' + d0 + ')');
      const far = setup(600, 460); // 300 px east: out of seek range, the mine stays
      for (let i = 0; i < 60 * 1.5; i++) { far.me.x = 40; far.me.y = 40; TK.step(far.w, 1 / 60, {}, () => 0.5); }
      assert(far.w.mines.length === 1 && far.z.x < 300, 'far mine is not sought out (dozer x ' + far.z.x + ')');
    }
    { // own-team mine is not sought out (hostile filter); control: the same mine as a player mine is
      const go = (team: 'p' | 'e') => {
        const w = mkw({ 1: '..P.................', 12: '..................z.' }); const z = w.tanks.find((t) => t.kind === 'dozer')!; quiet(z);
        const me = w.tanks.find((t) => t.pid === 'me')!; me.x = 40; me.y = 40; z.x = 300; z.y = 460; z.lungeCd = 99;
        w.mines.push({ id: w.seq++, x: 400, y: 460, owner: team === 'p' ? me.id : z.id, team, t: 2 });
        for (let i = 0; i < 180; i++) { me.x = 40; me.y = 40; TK.step(w, 1 / 60, {}, () => 0.5); }
        return { w, z };
      };
      const own = go('e'), foe = go('p');
      assert(own.w.mines.length === 1 && !own.w.events.includes('defuse') && own.z.x < 300, 'own mine ignored by the search (dozer x ' + own.z.x + ')');
      assert(foe.w.mines.length === 0 && foe.w.events.includes('defuse'), 'control: the player mine is sought and defused');
    }
    { // sprint speed: during the run-up the dozer is as fast as DOZER_SPRINT; without a run-up at SPEC speed
      const speeds = (cd: number) => {
        const w = mkw({ 6: '..P..........z......' }); const z = w.tanks.find((t) => t.kind === 'dozer')!, me = w.tanks.find((t) => t.pid === 'me')!; quiet(z);
        me.x = 250; me.y = z.y = 260; z.x = 400; z.lungeCd = cd; let sp = 0, n = 0;
        for (let i = 0; i < 40; i++) { me.x = 250; me.y = 260; TK.step(w, 1 / 60, {}, () => 0.5); if (z.sprint && (z.lunge ?? 0) > 0) { sp = Math.max(sp, Math.hypot(z.vx, z.vy)); n++; } }
        return { sp, n, v: Math.hypot(z.vx, z.vy) };
      };
      const run1 = speeds(0), calm = speeds(99);
      assert(run1.n > 10 && Math.abs(run1.sp - TK.DOZER_SPRINT) < 1 && run1.sp > TK.SPEC.dozer.speed + 20, 'sprint speed ' + run1.sp);
      assert(calm.n === 0 && Math.abs(calm.v - TK.SPEC.dozer.speed) < 1, 'control: without a run-up it drives at SPEC speed (' + calm.v + ')');
    }
    { // a dozer never reverses: with the foe behind it turns round, a normal tank backs up instead
      const trial = (ch: string) => {
        const w = mkw({ 6: '..P..........' + ch + '......' }); const t = w.tanks.find((x) => x.kind !== 'player')!, me = w.tanks.find((x) => x.pid === 'me')!; quiet(t);
        t.lungeCd = 99; me.x = 100; me.y = t.y = 260; t.x = 400; t.body = 0;
        for (let i = 0; i < 60; i++) { me.x = 100; me.y = 260; TK.step(w, 1 / 60, {}, () => 0.5); }
        return t;
      };
      const z = trial('z'), g = trial('r');
      assert(z.vx < 0 && Math.cos(z.body) < -0.9, 'dozer faces the way it drives (body ' + z.body + ', vx ' + z.vx + ')');
      assert(g.vx < 0 && Math.cos(g.body) > 0.9, 'control: a normal tank drives backwards (body ' + g.body + ', vx ' + g.vx + ')');
    }
    { // AI rams a near foe: distance falls and the foe is hit
      const w = mkw({ 6: '..P..........z......' }); const z = w.tanks.find((t) => t.kind === 'dozer')!, me = w.tanks.find((t) => t.pid === 'me')!; quiet(z);
      me.hp = 9; me.x = 100; me.y = z.y = 260; z.x = 400; const d0 = z.x - me.x; let d1 = d0;
      for (let i = 0; i < 90; i++) { me.x = 100; me.y = 260; TK.step(w, 1 / 60, {}, () => 0.5); d1 = Math.hypot(z.x - me.x, z.y - me.y); }
      assert(d1 < d0 - 100, 'distance sinks (' + d0 + ' -> ' + d1 + ')');
      for (let i = 0; i < 200 && w.events.indexOf('ram') < 0; i++) { me.x = 100; me.y = 260; TK.step(w, 1 / 60, {}, () => 0.5); }
      assert(w.events.includes('ram') && me.hp === 8, 'the AI dozer rams');
    }
    { // never lays a mine
      const w = mkw({ 6: '..P.......z.........' }); const z = w.tanks.find((t) => t.kind === 'dozer')!; z.mineCool = 0;
      for (let i = 0; i < 600; i++) { for (const t of w.tanks) if (t.pid) t.vx = t.vy = 0; TK.step(w, 1 / 60, {}, () => 0.01); }
      assert.equal(w.mines.filter((m) => m.owner === z.id).length, 0, 'dozer lays no mines');
    }
  }
  { // lobby playground: targets come back, the player does not die from own bounce
    const w = TK.newLobbyWorld(['me', 'you']);
    assert(w.lobby && w.tanks.filter((t) => t.team === 'p').length === 2 && w.tanks.filter((t) => t.kind === 'dummy').length >= 2);
    const d = w.tanks.find((t) => t.kind === 'dummy')!, me = w.tanks.find((t) => t.pid === 'me')!;
    w.shells.push({ id: 950, x: d.x - 10, y: d.y, vx: 1, vy: 0, b: 0, owner: me.id, team: 'p', rocket: false, age: 1 }); TK.step(w, 1 / 60, {});
    assert(!d.alive && !TK.cleared(w), 'target shot');
    for (let i = 0; i < 200; i++) TK.step(w, 1 / 60, {});
    assert(d.alive, 'target back after about 3 s');
    w.shells.push({ id: 951, x: me.x + 10, y: me.y, vx: -1, vy: 0, b: 1, owner: me.id, team: 'p', rocket: false, age: 1 }); TK.step(w, 1 / 60, {});
    w.mines.push({ id: 952, x: me.x, y: me.y, owner: me.id, team: 'p', t: 20 }); TK.step(w, 1 / 60, {});
    assert(me.alive && !TK.wiped(w), 'player survives own shell and mine');
  }
  console.log('boss checks passed');
}

// Pappkameraden Versus: symmetric maps, seats per mode, sides, bots spare their own side, rounds and match
{
  // the campaign is untouched: player team 'p', enemies 'e', no sides, no versus
  const c = TK.newWorld(0, ['me']);
  assert(!c.versus && c.tanks.every((t) => t.side === undefined && t.paint === undefined && t.team === (t.pid ? 'p' : 'e')), 'campaign world has no sides');
  assert.equal(TK.newWorld(0, ['me'], [], Math.random, undefined, { me: 'player3' }).tanks.find((t) => t.pid === 'me')!.paint, 'player3');

  const open = (c: string) => c !== '#' && c !== 'c' && c !== 'o';
  TK.VS_MAPS.forEach((m, i) => {
    assert(m.length === TK.ROWS && m.every((r) => r.length === TK.COLS), `versus map ${i} is 20x14`);
    // four-fold symmetry (spawn digits aside) and every spawn can reach every other
    const g = m.map((r) => r.replace(/[1-4]/g, '.'));
    for (let y = 0; y < TK.ROWS; y++) for (let x = 0; x < TK.COLS; x++) assert(g[y][x] === g[TK.ROWS - 1 - y][x] && g[y][x] === g[y][TK.COLS - 1 - x], `versus map ${i} symmetric at ${x},${y}`);
    const seen = new Set<number>(), q = [1 * TK.COLS + 1];
    while (q.length) { const k = q.pop()!; if (seen.has(k)) continue; seen.add(k); const x = k % TK.COLS, y = Math.floor(k / TK.COLS); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < TK.COLS && ny < TK.ROWS && open(g[ny][nx])) q.push(ny * TK.COLS + nx); } }
    for (const [x, y] of [[18, 12], [1, 12], [18, 1]]) assert(seen.has(y * TK.COLS + x), `versus map ${i} spawns are connected`);
  });

  const sides = (w: TK.World) => w.tanks.map((t) => t.side);
  const w11 = TK.newVersusWorld('1v1', 0, ['a'], { a: 'player3' });
  assert.deepEqual(sides(w11), [0, 1]);
  assert(w11.tanks[0].pid === 'a' && w11.tanks[0].paint === 'player3' && w11.tanks[1].kind === 'bot' && w11.tanks[1].paint !== 'player3', '1v1: me against a bot in another colour');
  assert.deepEqual(TK.newVersusWorld('1v1', 0, ['a', 'b']).tanks.map((t) => t.pid), ['a', 'b']);
  const w22 = TK.newVersusWorld('2v2', 1, ['a', 'b'], { a: 'player', b: 'player' });
  assert.deepEqual(sides(w22), [0, 0, 1, 1]);
  assert.deepEqual(w22.tanks.map((t) => t.kind), ['player', 'player', 'bot', 'bot'], 'host and guest are one team, bots the other');
  assert.equal(new Set(w22.tanks.map((t) => t.paint)).size, 4, 'four different colours, even when both humans asked for the same');
  const wff = TK.newVersusWorld('ffa', 2, ['a']);
  assert.deepEqual(sides(wff), [0, 1, 2, 3]);
  assert.equal(new Set(wff.tanks.map((t) => t.paint)).size, 4);
  assert(wff.tanks.every((t) => !'1234'.includes(wff.grid[Math.floor(t.y / TK.T)][Math.floor(t.x / TK.T)])) && wff.grid.flat().every((c) => !'1234'.includes(c)), 'spawn digits are gone from the grid');
  assert.equal(w22.versus!.mode, '2v2');

  // enmity: versus by side, otherwise by team
  assert(TK.hostile(w22, w22.tanks[0], w22.tanks[2]) && !TK.hostile(w22, w22.tanks[0], w22.tanks[1]));
  assert(TK.hostile(c, { team: 'p' }, { team: 'e' }) && !TK.hostile(c, { team: 'e' }, { team: 'e' }));

  // a bot never fires into its team mate: the mate stands in the line of fire, the only foe is behind it
  const f = TK.newVersusWorld('2v2', 0, []), [b1, b2, e1] = f.tanks; // all bots; seats 1,3 (side 0), 2,4 (side 1)
  f.grid = f.grid.map((r, y) => r.map(() => (y === 5 ? '.' : '#'))); f.tanks = [b1, b2, e1]; // a one-tile corridor
  b1.x = 100; b1.y = 220; b2.x = 200; b2.y = 220; e1.x = 400; e1.y = 220; b1.turret = 0;
  b2.cool = e1.cool = 1e9; const bank = TK.SPEC.bot.bounce; TK.SPEC.bot.bounce = 0; // no bank shots around the mate
  for (let i = 0; i < 600; i++) { b1.mineCool = b2.mineCool = e1.mineCool = 99; TK.step(f, 1 / 60, {}); b1.x = 100; b1.y = 220; b2.vx = b2.vy = 0; }
  assert(b2.alive && f.shells.every((s) => s.owner !== b1.id || s.x < b2.x), 'a bot does not shoot through its mate');
  TK.SPEC.bot.bounce = bank;
  // with a clear line it does shoot the foe
  f.tanks = [b1, e1]; b1.x = 100; b1.y = 220; e1.x = 400; e1.y = 220; let shots = 0;
  for (let i = 0; i < 600 && e1.alive; i++) { b1.mineCool = b2.mineCool = e1.mineCool = 99; TK.step(f, 1 / 60, {}); b1.x = 100; b1.y = 220; shots += f.shells.filter((s) => s.owner === b1.id && s.age < 0.02).length; }
  assert(shots > 0, 'a bot shoots at a foe it can see');

  // a mine of one side ignores its own side and goes off for the other
  const mw = TK.newVersusWorld('2v2', 0, []); mw.tanks[1].x = mw.tanks[0].x + 10; mw.tanks[1].y = mw.tanks[0].y;
  mw.tanks = mw.tanks.slice(0, 2);
  mw.mines.push({ id: 900, x: mw.tanks[0].x, y: mw.tanks[0].y, owner: 77, team: 'e', t: 1, side: 0 });
  TK.step(mw, 0.05, {});
  assert.equal(mw.mines.length, 1, 'own side does not set the mine off');
  mw.mines[0].side = 1; TK.step(mw, 0.05, {});
  assert.equal(mw.mines.length, 0, 'the other side does');

  // rounds
  const rw = TK.newVersusWorld('2v2', 0, ['a', 'b']);
  assert.equal(TK.roundWinner(rw), null);
  rw.tanks[2].alive = false; assert.equal(TK.roundWinner(rw), null, 'one bot left');
  rw.tanks[3].alive = false; assert.equal(TK.roundWinner(rw), 0, 'team 0 wins 2v2');
  rw.tanks[0].alive = false; assert.equal(TK.roundWinner(rw), 0, 'team mate alone is enough');
  rw.tanks[1].alive = false; assert.equal(TK.roundWinner(rw), -1, 'everybody gone is a draw');
  const r1 = TK.newVersusWorld('1v1', 0, ['a']); r1.tanks[0].alive = false; assert.equal(TK.roundWinner(r1), 1);
  const rf = TK.newVersusWorld('ffa', 0, ['a']); rf.tanks[1].alive = rf.tanks[2].alive = false; assert.equal(TK.roundWinner(rf), null, 'two left in FFA');
  rf.tanks[3].alive = false; assert.equal(TK.roundWinner(rf), 0);
  const v = TK.newVersus('ffa'); assert.equal(v.wins.length, 4);
  v.wins[2] = 2; assert.equal(TK.matchWinner(v), -1); v.wins[2] = 3; assert.equal(TK.matchWinner(v), 2);
  { // aiming aid: a shell fired at a wall bounces once and the path says where
    const w = TK.newWorld(0, ['me'], [], () => 0.5, Array.from({ length: TK.ROWS }, (_, y) => (y === 6 ? '..P.........#.......' : '....................')));
    const me = w.tanks.find((t) => t.pid === 'me')!, p = TK.shellPath(w, me.x + 24, me.y, 0, 1, 900, me.id);
    assert(p.length === 3 && Math.abs(p[1].x - (12 * TK.T - 1)) < 5 && p[2].x < p[1].x, 'shellPath bounces off the wall and comes back');
    assert(TK.shellPath(w, me.x + 24, me.y, 0, 0, 900, me.id).length === 2, 'shellPath without bounces ends at the wall');
  }
  { // boss rush
    const bosses = (n: number) => TK.newRushWorld(n, ['me']).tanks.filter((t) => t.kind === 'boss').length;
    assert.deepEqual([1, 2, 3, 5, 6, 12].map(bosses), [1, 1, 2, 2, 3, 3]);
    for (const n of [1, 2, 3, 6, 9]) {
      const w = TK.newRushWorld(n, ['a', 'b']);
      assert.equal(w.rush, n);
      assert.equal(w.tanks.filter((t) => t.kind === 'boss').length, TK.rushBosses(n));
      assert.equal(w.tanks.filter((t) => t.team === 'e' && t.kind !== 'boss').length, TK.rushEnemies(n));
      assert.equal(w.tanks.filter((t) => t.team === 'p').length, 2);
    }
    assert(TK.rushEnemies(4) > TK.rushEnemies(1) && TK.rushHp(40) === 8 && TK.rushHp(5) > TK.rushHp(1));
    assert.equal(TK.newRushWorld(1, ['me']).tanks.find((t) => t.kind === 'boss')!.hp, TK.rushHp(1));
  }
  { // AI boss: salvo of >= 2 shells within 0.6 s, silent for the first 1.5 s (spawn protection)
    const row = (c: string) => Array.from({ length: TK.ROWS }, (_, y) => (y === 6 ? '..P.........' + c + '.......' : '....................'));
    const w = TK.newWorld(0, ['me'], [], Math.random, row('B')), b = w.tanks.find((t) => t.kind === 'boss')!, me = w.tanks.find((t) => t.pid === 'me')!;
    b.x = 300; b.y = me.y = 300; me.x = 560; b.turret = b.want = 0; b.cool = 0; b.mineCool = 1e9;
    const times: number[] = [], seen = new Set<number>();
    for (let i = 0; i < 60 * 8; i++) {
      TK.step(w, 1 / 60, {}, () => 0.5); me.x = 560; me.y = 300; me.alive = true;
      for (const s of w.shells) if (s.owner === b.id && !seen.has(s.id)) { seen.add(s.id); times.push(w.t); }
    }
    assert(times.length >= 2 && times[0] >= 1.5, 'no shot before 1.5 s');
    assert(times.filter((t) => t - times[0] < 0.6).length >= 2, 'salvo: 2+ shots within 0.6 s');
  }
  { // co-op training
    const w = TK.lessonWorld(0, ['a', 'b']);
    assert.deepEqual(w.tanks.filter((t) => t.team === 'p').map((t) => t.pid), ['a', 'b']);
    assert.equal(TK.lessonWorld(0, 'a').tanks.length, 1);
    assert(!TK.lessonDone(0, w));
    w.tanks[1].x = w.flag!.x; w.tanks[1].y = w.flag!.y;
    assert(TK.lessonDone(0, w), 'one of the team reaching the flag counts');
  }
  { // 2vs1
    const w = TK.newVersusWorld('2v1', 0, ['a', 'b']);
    assert.deepEqual(w.tanks.map((t) => t.side), [0, 0, 1]);
    assert.deepEqual(w.tanks.map((t) => t.kind), ['player', 'player', 'boss']);
    assert(w.tanks[2].team === 'e' && !w.tanks[2].pid && w.tanks[2].hp !== undefined, 'no human: AI boss');
    assert.equal(TK.roundWinner(w), null);
    const hw = TK.newVersusWorld('2v1', 0, ['a', '', 'c']);
    assert.deepEqual(hw.tanks.map((t) => t.kind), ['player', 'bot', 'boss']);
    const boss = hw.tanks[2], x0 = boss.x;
    assert(boss.pid === 'c' && boss.team === 'p' && boss.hp === TK.BOSS_PLAYER.hp && boss.side === 1);
    hw.tanks = [boss]; // alone: only its input moves it
    TK.step(hw, 0.1, { c: { mx: -1, my: 0, aim: Math.PI, fire: true, mine: false } });
    assert(boss.x < x0 - 3 && hw.shells.length === 1 && hw.shells[0].heavy, 'human boss drives and fires heavy shells');
    // AI boss without a human drives towards the team
    const bw = TK.newVersusWorld('2v1', 0, ['a', 'b']), ab = bw.tanks[2];
    for (let i = 0; i < 120; i++) TK.step(bw, 1 / 30, {}, () => 0.5);
    assert(bw.shells.some((s) => s.owner === ab.id) || ab.x !== 740 || ab.y !== 500 || !ab.alive, 'AI boss acts on its own');
    const rw = TK.newVersusWorld('2v1', 0, ['a', 'b']);
    rw.tanks[2].alive = false; assert.equal(TK.roundWinner(rw), 0, 'team wins when the boss falls');
    const rw2 = TK.newVersusWorld('2v1', 0, ['a', 'b']);
    rw2.tanks[0].alive = rw2.tanks[1].alive = false; assert.equal(TK.roundWinner(rw2), 1, 'boss wins when the team falls');
    assert.equal(TK.newVersus('2v1').wins.length, 2);
  }
  { // the AI does not fidget: few direction reversals while it stands in front of a wall or at fighting distance
    const flips = (w: TK.World, bot: TK.Tank) => {
      let last = 0, n = 0;
      for (let i = 0; i < 300; i++) {
        TK.step(w, 1 / 30, {}, () => 0.5);
        const v = Math.sign(bot.vx) * 1 + Math.sign(bot.vy) * 3;
        if (v && last && v !== last) n++;
        if (v) last = v;
      }
      return n;
    };
    // a hunter at about its keep distance from a standing target
    const f = TK.newWorld(0, ['me'], [], () => 0.5, Array.from({ length: TK.ROWS }, (_, y) => (y === 6 ? '..P...r.............' : '....................')));
    const me = f.tanks.find((t) => t.pid === 'me')!, hunter = f.tanks.find((t) => t.kind === 'hunter')!;
    me.alive = true; hunter.cool = 1e9;
    assert(flips(f, hunter) < 6, 'hunter at fighting distance stays calm');
    // a bot behind a block: the target is in a straight line, the route goes around
    const g = TK.newVersusWorld('1v1', 0, ['a']), b = g.tanks[1];
    g.tanks[0].x = b.x - 160; g.tanks[0].y = b.y; g.tanks[0].cool = 1e9; b.cool = 1e9;
    assert(flips(g, b) < 6, 'bot does not zigzag');
  }
  { // boss ram, flare, sapper armour, scout and bank-shot dodging
    const rows = (m: Record<number, string>) => Array.from({ length: TK.ROWS }, (_, y) => m[y] ?? '....................');
    const shell = (w: TK.World, x: number, y: number, vx: number, vy: number, b = 0): TK.Shell => { const s: TK.Shell = { id: w.seq++, x, y, vx, vy, b, owner: -99, team: 'p', rocket: false, age: 1 }; w.shells.push(s); return s; };
    const quiet = (t: TK.Tank) => { t.cool = 1e9; t.mineCool = 1e9; };
    { // ram
      const w = TK.newWorld(0, ['me'], [], () => 0.5, rows({ 6: '..P.B...............' }));
      const me = w.tanks.find((t) => t.pid === 'me')!, b = w.tanks.find((t) => t.kind === 'boss')!;
      quiet(b); const hp0 = b.hp!; me.hp = 9;
      const rams = () => w.events.filter((e) => e === 'ram').length;
      const touch = (n: number) => { for (let i = 0; i < n; i++) { me.x = b.x - 30; me.y = b.y; TK.step(w, 1 / 60, {}, () => 0.5); } };
      touch(3);
      assert.equal(rams(), 1, 'one ram, then the victim cooldown'); assert.equal(me.hp, 8); assert.equal(b.hp, hp0 - 1);
      touch(30); assert.equal(rams(), 1, 'no second ram within 1 s');
      touch(40); assert.equal(rams(), 2, 'a second ram after the cooldown');
      const w2 = TK.newWorld(0, ['me'], [], () => 0.5, rows({ 6: '..P.B...............' }));
      const me2 = w2.tanks.find((t) => t.pid === 'me')!, b2 = w2.tanks.find((t) => t.kind === 'boss')!;
      quiet(b2); b2.hp = 1; me2.x = b2.x - 30; me2.y = b2.y; TK.step(w2, 1 / 60, {}, () => 0.5);
      assert(!me2.alive && w2.events.includes('ram') && b2.alive && b2.hp === 1, 'a normal tank dies, ramming never takes the last boss hp');
    }
    { // boss lunge: ramming run at a near foe without a line of fire, then a cooldown; nothing without a near foe
      const setup = (map: Record<number, string>) => {
        const w = TK.newWorld(0, ['me'], [], () => 0.01, rows(map));
        const b = w.tanks.find((t) => t.kind === 'boss')!; quiet(b);
        return { w, b, me: w.tanks.find((t) => t.pid === 'me')! };
      };
      const walled = { 4: '...#................', 5: '..P#.B..............', 6: '...#................', 7: '...#................' };
      const { w, b, me } = setup(walled);
      me.x = 100; me.y = 5 * TK.T + 20; b.x = 220; b.y = 5 * TK.T + 20;
      const d = () => Math.hypot(me.x - b.x, me.y - b.y);
      const hold = () => { me.x = 100; me.y = 5 * TK.T + 20; me.vx = me.vy = 0; };
      while (w.t < 1.4) { hold(); TK.step(w, 1 / 60, {}, () => 0.01); }
      assert(!(b.lunge! > 0), 'no lunge during the round-start lock');
      let started = false, d0 = 0;
      for (let i = 0; i < 120 && !started; i++) { hold(); TK.step(w, 1 / 60, {}, () => 0.01); started = (b.lunge ?? 0) > 0; }
      assert(started && !b.aimOk && d() < 150, 'lunge starts: near foe, no line of fire');
      assert(Math.abs(b.lungeCd! - 7) < 0.2, 'lunge cooldown set');
      d0 = d(); const x0 = b.x;
      for (let i = 0; i < 20; i++) { hold(); TK.step(w, 1 / 60, {}, () => 0.01); }
      assert(b.x < x0 - 5 && d() < d0 - 5, 'boss drives at the foe during the lunge');
      let starts = 0, prev = b.lunge ?? 0;
      for (let i = 0; i < 60 * 6; i++) { hold(); TK.step(w, 1 / 60, {}, () => 0.01); const l = b.lunge ?? 0; if (l > prev + 0.5) starts++; prev = l; }
      assert.equal(starts, 0, 'no second lunge during the cooldown');
      assert(b.lungeCd! > 0 && b.lungeCd! < 1.5, 'cooldown is running down');
      const far = setup({ 5: '..P#......B.........', 4: '...#................', 6: '...#................' });
      far.me.x = 100; far.me.y = far.b.y = 5 * TK.T + 20; far.b.x = 420;
      for (let i = 0; i < 60 * 6; i++) { far.me.x = 100; far.me.y = 5 * TK.T + 20; TK.step(far.w, 1 / 60, {}, () => 0.01); assert(!(far.b.lunge! > 0), 'no lunge without a near foe'); }
      // just past the 150 px reach, still behind the wall: no lunge (pins the threshold, not only 120 vs 320)
      const edge = setup(walled);
      for (let i = 0; i < 60 * 6; i++) { edge.me.x = 100; edge.me.y = edge.b.y = 5 * TK.T + 20; edge.b.x = 100 + 165; edge.b.vx = edge.b.vy = 0; TK.step(edge.w, 1 / 60, {}, () => 0.01); assert(!(edge.b.lunge! > 0), 'no lunge just beyond the reach'); }
      // near with a clear line of fire: the boss shoots instead of ramming
      const open = setup({ 5: '..P..B..............' });
      let sawAim = false;
      for (let i = 0; i < 60 * 6; i++) { open.me.x = 100; open.me.y = open.b.y = 5 * TK.T + 20; open.b.x = 220; open.b.vx = open.b.vy = 0; TK.step(open.w, 1 / 60, {}, () => 0.01); sawAim ||= !!open.b.aimOk; assert(!(open.b.lunge! > 0), 'no lunge with a line of fire'); }
      assert(sawAim, 'the open case really has a line of fire');
    }
    { // flare: AI reacts to two shells, destroys them, then rests; a human triggers it with alt
      const w = TK.newWorld(0, ['me'], [], () => 0.5, rows({ 6: '..P.B...............', 12: '..................P.' }));
      const b = w.tanks.find((t) => t.kind === 'boss')!; quiet(b); w.tanks.find((t) => t.pid === 'me')!.y = 12 * TK.T;
      shell(w, b.x - 70, b.y - 6, 190, 0); shell(w, b.x - 70, b.y + 6, 190, 0);
      TK.step(w, 1 / 60, {}, () => 0.5);
      assert(w.events.includes('flare') && b.flare! > 0 && w.shells.length === 0, 'two incoming shells: flare, shells gone');
      assert(Math.abs(b.flareCd! - TK.FLARE_CD) < 0.1);
      for (let i = 0; i < 40; i++) TK.step(w, 1 / 60, {}, () => 0.5);
      assert(b.flare === 0 && b.flareCd! > 5);
      w.events = []; shell(w, b.x - 70, b.y - 6, 190, 0); shell(w, b.x - 70, b.y + 6, 190, 0);
      TK.step(w, 1 / 60, {}, () => 0.5);
      assert(!w.events.includes('flare') && w.shells.length === 2, 'no flare during the cooldown');
      const hw = TK.newVersusWorld('2v1', 0, ['a', '', 'c']), hb = hw.tanks[2];
      hw.tanks = [hb];
      const far = shell(hw, hb.x - 60, hb.y, 190, 0); far.side = 0; const out = shell(hw, hb.x - 160, hb.y, 190, 0); out.side = 0;
      TK.step(hw, 1 / 60, { c: { mx: 0, my: 0, aim: 0, fire: false, mine: false, alt: true } });
      assert(hw.events.includes('flare') && hw.shells.length === 1 && hw.shells[0] === out, 'alt: flare destroys the shell inside FLARE_R only');
    }
    { // sapper: two hits
      const w = TK.newWorld(0, ['me'], [], () => 0.5, rows({ 2: '..........y.........', 12: '..P.................' }));
      const y = w.tanks.find((t) => t.kind === 'sapper')!; quiet(y);
      assert.equal(y.hp, 2); assert.equal(y.hpMax, 2);
      const shoot = () => { shell(w, y.x - 40, y.y, 190, 0); for (let i = 0; i < 12; i++) TK.step(w, 1 / 60, {}, () => 0.5); };
      shoot(); assert(y.alive && y.hp === 1 && w.events.includes('dent'), 'first hit: survives with a dent');
      for (let i = 0; i < 20; i++) TK.step(w, 1 / 60, {}, () => 0.5);
      shoot(); assert(!y.alive, 'second hit destroys it');
    }
    { // scout sidesteps a direct shell; a hunter dodges a shell that comes back off the wall
      const w = TK.newWorld(0, ['me'], [], () => 0.5, rows({ 6: '..........f.........', 12: '..P.................' }));
      const f = w.tanks.find((t) => t.kind === 'scout')!; quiet(f);
      shell(w, f.x - 170, f.y, 200, 0);
      for (let i = 0; i < 90; i++) { TK.step(w, 1 / 60, {}, () => 0.5); assert(f.alive, 'scout dodged (tick ' + i + ')'); }
      { // hold time: a second shell from another side does not flip a running sprint for 0.4 s; the flip count over a barrage stays low
        const sprint = (holdOn: boolean) => {
          const h = TK.newWorld(0, ['me'], [], () => 0.5, rows({ 6: '..........f.........', 12: '..P.................' }));
          const sc = h.tanks.find((t) => t.kind === 'scout')!; quiet(sc);
          shell(h, sc.x - 170, sc.y, 200, 0);
          const tick = () => { if (!holdOn) sc.dodgeT = 0; TK.step(h, 1 / 60, {}, () => 0.5); };
          tick();
          const vx0 = sc.vx, vy0 = sc.vy; // sidestep from a shell flying along x
          shell(h, sc.x, sc.y - 170, 0, 200);
          let same = true;
          for (let i = 0; i < 20; i++) { tick(); if (Math.sign(sc.vx) !== Math.sign(vx0) || Math.sign(sc.vy) !== Math.sign(vy0)) same = false; }
          return { same, moved: Math.abs(vx0) + Math.abs(vy0) > 1 };
        };
        const on = sprint(true), off = sprint(false);
        assert(on.moved && on.same, 'scout keeps its sprint direction for 0.4 s');
        assert(!off.same, 'control: without the hold time a second shell changes direction');
        const barrage = (holdOn: boolean) => {
          const h = TK.newWorld(0, ['me'], [], () => 0.5, rows({ 6: '..........f.........', 12: '..P.................' }));
          const sc = h.tanks.find((t) => t.kind === 'scout')!; quiet(sc);
          let last = 0, n = 0;
          for (let i = 0; i < 600; i++) {
            if (i % 12 === 0) { const k = (i / 12) % 4; if (k === 0) shell(h, sc.x - 120, sc.y, 200, 0); else if (k === 1) shell(h, sc.x, sc.y - 120, 0, 200); else if (k === 2) shell(h, sc.x + 120, sc.y, -200, 0); else shell(h, sc.x, sc.y + 120, 0, -200); }
            if (!holdOn) sc.dodgeT = 0;
            sc.hp = 99; TK.step(h, 1 / 60, {}, () => 0.5);
            const v = Math.sign(sc.vx) * 1 + Math.sign(sc.vy) * 3;
            if (v && last && v !== last) n++;
            if (v) last = v;
          }
          return n;
        };
        const nOn = barrage(true), nOff = barrage(false);
        assert(nOn < 30, 'scout does not zigzag under a barrage (' + nOn + ' flips)');
        assert(nOff > nOn * 2, 'control: without the hold time it flips far more (' + nOff + ')');
      }
      const run = (dodge: boolean) => {
        const h = TK.newWorld(0, ['me'], [], () => 0.5, rows({ 2: '...........r........', 12: '..................P.' }));
        const hu = h.tanks.find((t) => t.kind === 'hunter')!; quiet(hu);
        shell(h, 320, 30, 190, -190, 1);
        const old = TK.SPEC.hunter.speed; if (!dodge) TK.SPEC.hunter.speed = 0; // control: a hunter that stands still
        for (let i = 0; i < 120; i++) TK.step(h, 1 / 60, {}, () => 0.5);
        TK.SPEC.hunter.speed = old;
        return hu.alive;
      };
      assert(!run(false), 'control: standing still the rebound hits the hunter');
      assert(run(true), 'with dodge the rebound misses it');
    }
  }
  console.log('versus checks passed');
}

// Pappkameraden 2.46: balance (hunter, scout, shadow, commander, 2-hit dart and marksman, sapper mines, boss fire modes), campaign to 30, arena sizes, test arena, secret skins
{
  const grid = (size: TK.SizeKey, m: Record<number, string> = {}) => { const [c, r] = TK.SIZES[size]; return Array.from({ length: r }, (_, y) => (m[y] ?? '').padEnd(c, '.').slice(0, c)); };
  const quiet = (t: TK.Tank) => { t.cool = 1e9; t.mineCool = 1e9; };
  const mid = () => 0.5;
  const find = (w: TK.World, k: TK.Kind) => w.tanks.find((t) => t.kind === k)!, me = (w: TK.World) => w.tanks.find((t) => t.pid === 'me')!;
  const shot = (w: TK.World, x: number, y: number, vx: number, vy: number): TK.Shell => { const s: TK.Shell = { id: w.seq++, x, y, vx, vy, b: 0, owner: -99, team: 'p', rocket: false, age: 1 }; w.shells.push(s); return s; };

  { // hunter: slower than before and than the commander, never more than 2 shells out; the commander has the hunter's style plus mines
    const H = TK.SPEC.hunter, C = TK.SPEC.commander;
    assert(H.cd[0] >= 0.8 && H.max <= 2 && (H.lead ?? 1) < 1 && TK.HUNTER.cd[0] === H.cd[0], 'hunter spec is the weakened one');
    assert(C.cd[0] < H.cd[0] && C.max > H.max && (C.lead ?? 1) > (H.lead ?? 1), 'the commander is the tougher one');
    assert(C.aim === H.aim && C.move === H.move && C.bounce === H.bounce && C.dodge === H.dodge && C.mines! >= 2, 'commander: hunter style + mines');
    const run = (ch: string, seed: number) => {
      const w = TK.newWorld(0, ['me'], [], mid, grid('normal', { 6: '..P..........' + ch })), h = w.tanks.find((t) => t.kind !== 'player')!; h.mineCool = 1e9;
      const r = rng(seed); let last = -9, minGap = 9, maxOut = 0, n = 0;
      for (let i = 0; i < 1200; i++) {
        me(w).alive = true; me(w).x = 100; me(w).y = 260; TK.step(w, 1 / 30, {}, r);
        if (w.events.includes('fire')) { n++; if (last >= 0) minGap = Math.min(minGap, w.t - last); last = w.t; }
        maxOut = Math.max(maxOut, w.shells.filter((s) => s.owner === h.id).length); w.events = [];
      }
      return { n, minGap, maxOut };
    };
    const hu = run('r', 1), co = run('p', 1);
    assert(hu.n > 5 && hu.minGap >= H.cd[0] - 0.05 && hu.maxOut <= 2, `hunter fires slowly (${hu.n} shots, shortest gap ${hu.minGap.toFixed(2)}, ${hu.maxOut} out)`);
    assert(co.n > hu.n && co.minGap < H.cd[0] - 0.05, `control: the commander fires faster and more (${co.n} shots, gap ${co.minGap.toFixed(2)})`);
    { // lead: a hunter aims at 70 % of the way a moving foe needs (control: with lead 1 the whole way)
      const ratio = (lead: number) => {
        const w = TK.newWorld(0, ['me'], [], mid, grid('normal', { 6: '..P..........r' })), h = find(w, 'hunter'), m = me(w), old = TK.SPEC.hunter.lead;
        TK.SPEC.hunter.lead = lead; h.cool = 1e9; h.mineCool = 1e9; m.x = 100; m.y = 260; h.x = 270; h.y = 260; h.turret = Math.PI;
        const go = { me: { mx: 0, my: 0.158, aim: 0, fire: false, mine: false } };
        TK.step(w, 1 / 60, go, mid); h.think = 0; const fx = m.x, fy = m.y, hx = h.x, hy = h.y, vy = m.vy;
        TK.step(w, 1 / 60, go, mid); TK.SPEC.hunter.lead = old;
        const direct = Math.atan2(fy - hy, fx - hx), ideal = Math.atan2(fy + vy * (Math.hypot(fx - hx, fy - hy) / TK.SPEC.hunter.shell) - hy, fx - hx);
        return (h.want - direct) / (ideal - direct);
      };
      const part = ratio(TK.SPEC.hunter.lead!), full = ratio(1);
      assert(part > 0.5 && part < 0.85, 'hunter leads about 70 % (' + part.toFixed(2) + ')');
      assert(full > 0.92 && full < 1.08, 'control: lead 1 aims at the full lead (' + full.toFixed(2) + ')');
    }
  }
  { // scout: no instant kill when it darts into view: steady sight for SCOUT_REACT s first, and not from closer than SCOUT_MIN_FIRE
    const trial = (dx: number) => {
      const w = TK.newWorld(0, ['me'], [], mid, grid('normal', { 6: '..P.........f' })), f = find(w, 'scout'), m = me(w);
      f.cool = 0; f.mineCool = 1e9; m.x = 300; m.y = 260;
      let first = -1;
      for (let i = 0; i < 180 && first < 0; i++) { m.alive = true; m.x = 300; m.y = 260; f.x = 300 + dx; f.y = 260; f.vx = f.vy = 0; TK.step(w, 1 / 60, {}, mid); if (w.shells.some((s) => s.owner === f.id)) first = w.t; }
      return first;
    };
    const far = trial(200);
    assert(TK.SCOUT_REACT >= 0.5 && far >= 0.5 && far >= TK.SCOUT_REACT - 0.05 && far < 1.5, 'scout shoots only after ' + TK.SCOUT_REACT + ' s of steady sight (first shot at ' + far + ' s)');
    assert.equal(trial(TK.SCOUT_MIN_FIRE - 25), -1, 'scout does not shoot from point-blank range');
    assert(trial(TK.SCOUT_MIN_FIRE + 40) > 0, 'control: just outside the minimum range it does shoot');
    { // the wait starts again every time the line of fire breaks: 3 s behind a wall do not count
      const w = TK.newWorld(0, ['me'], [], mid, grid('normal', { 5: '..........#', 6: '..P.......#.f', 7: '..........#' })), f = find(w, 'scout'), m = me(w);
      f.mineCool = 1e9; let t0 = -1, first = -1;
      for (let i = 0; i < 60 * 8 && first < 0; i++) {
        if (w.t > 3 && t0 < 0) { t0 = w.t; for (const y of [5, 6, 7]) w.grid[y][10] = '.'; }
        m.alive = true; m.x = 300; m.y = 260; f.x = 500; f.y = 260; f.vx = f.vy = 0; TK.step(w, 1 / 60, {}, mid);
        if (w.shells.some((s) => s.owner === f.id)) first = w.t;
      }
      assert(t0 > 0 && first - t0 >= 0.5, 'scout: the wait starts again when the wall falls (first shot ' + (first - t0).toFixed(2) + ' s later)');
    }
  }
  { // shadow: without a shot for SHADOW_PRESS s it leaves its waiting spot behind cover and flanks, until it gets a shot
    const wall = { 3: '......#', 4: '......#', 5: '......#', 6: '......#', 7: '......#' };
    const run = (press: number | undefined) => {
      const w = TK.newWorld(0, ['me'], [], mid, grid('normal', { ...wall, 5: '......#.....k' })), s = find(w, 'shadow'), m = me(w), old = TK.SPEC.shadow.press;
      TK.SPEC.shadow.press = press; s.mineCool = 1e9; m.x = 200; m.y = 5 * TK.T + 20; s.x = 330; s.y = 5 * TK.T + 20; s.cool = 0;
      let shotAt = -1, moved = 0; const x0 = s.x, y0 = s.y;
      for (let i = 0; i < 60 * 12 && shotAt < 0; i++) { m.alive = true; m.x = 200; m.y = 5 * TK.T + 20; TK.step(w, 1 / 60, {}, mid); moved = Math.max(moved, Math.hypot(s.x - x0, s.y - y0)); if (w.events.includes('rocket')) shotAt = w.t; }
      TK.SPEC.shadow.press = old; return { shotAt, moved };
    };
    const act = run(TK.SPEC.shadow.press), idle = run(undefined);
    assert(TK.SPEC.shadow.press === TK.SHADOW_PRESS && act.moved > 60 && act.shotAt > 0, 'shadow goes after its target when it cannot shoot (moved ' + act.moved.toFixed(0) + ' px, shot at ' + act.shotAt.toFixed(1) + ' s)');
    assert(idle.moved < 30 && idle.shotAt < 0, 'control: without the push it waits behind the wall (moved ' + idle.moved.toFixed(0) + ' px)');
  }
  { // dart and marksman take 2 hits (dent at the first), a rust bucket still dies at once
    assert.deepEqual([TK.KIND_HP.arrow, TK.KIND_HP.sniper, TK.KIND_HP.sapper, TK.KIND_HP.dozer, TK.KIND_HP.rust], [2, 2, 2, 3, undefined], 'hits per kind (the encyclopedia reads them from here)');
    for (const [ch, kind] of [['t', 'arrow'], ['s', 'sniper'], ['b', 'rust']] as const) {
      const w = TK.newWorld(0, ['me'], [], mid, grid('normal', { 2: '..........' + ch, 12: '..P' })), t = find(w, kind); quiet(t);
      assert.equal(t.hp, TK.KIND_HP[kind]); assert.equal(t.hpMax, TK.KIND_HP[kind]);
      const shoot = () => { shot(w, t.x - 40, t.y, 190, 0); for (let i = 0; i < 12; i++) TK.step(w, 1 / 60, {}, mid); };
      shoot();
      if (kind === 'rust') { assert(!t.alive && !w.events.includes('dent'), 'control: the rust bucket dies at the first hit'); continue; }
      assert(t.alive && t.hp === 1 && w.events.includes('dent'), kind + ': first hit leaves a dent');
      for (let i = 0; i < 20; i++) TK.step(w, 1 / 60, {}, mid);
      shoot(); assert(!t.alive && w.events.includes('kill'), kind + ': second hit destroys it');
    }
    const mw = TK.newWorld(0, ['me'], [], mid, grid('normal', { 2: '..........t', 12: '..P' })), mt = find(mw, 'arrow'); quiet(mt);
    mw.mines.push({ id: mw.seq++, x: mt.x - 20, y: mt.y, owner: -9, team: 'p', t: 20 }); TK.step(mw, 1 / 60, {}, mid);
    assert(!mt.alive, 'a mine is worth two hits');
  }
  { // sapper mines: a pause, a distance to its own other mines, and it does not die of its own mine
    const S = TK.SPEC.sapper;
    assert(S.mineCd! >= 6 && S.mines! <= 3 && S.mineGap! >= 150 && S.mineCd === TK.SAPPER_MINE.cd, 'sapper spec: fewer, more spaced mines');
    const seal = (m: string[]) => m.map((r, y) => { const a = r.split(''); if (y >= m.length - 2) { a[a.length - 1] = '#'; a[a.length - 2] = '#'; } if (y === m.length - 3) a[a.length - 2] = '#'; return a.join(''); }); // the player sits in a walled corner and takes no part
    const single = (m: string[]) => { let first = true; return m.map((r) => r.replace(/y/g, () => (first ? ((first = false), 'y') : '.'))); };
    const maps: Record<string, string[]> = {
      open: grid('normal', { 6: '.........y' }),
      room: grid('normal', { 1: '.#########', 2: '.#........#', 3: '.#...y....#', 4: '.#........#', 5: '.##########' }),
      mission5: single(TK.MISSIONS[4]).map((r) => r.replace(/[^y#co.]/g, '.')),
      small: grid('small', { 4: '.....y' }),
      closet: grid('normal', { 3: '..####', 4: '..#y.#', 5: '..#..#', 6: '..####' }), // a pocket of 2x2 tiles: no way out of a blast
    };
    const alone = (name: string, seed: number, secs: number) => {
      const m = seal(maps[name]), w = TK.newWorld(0, ['me'], [], mid, m), s = find(w, 'sapper'), p = me(w), r = rng(seed);
      w.lobby = true; s.cool = 1e9; // nobody else is hurt, the sapper does not shoot: only its mines can kill it
      const px = (TK.arenaW(w) - 20), py = (TK.arenaH(w) - 20); let minGap = 1e9, laid = 0; const seen = new Set<number>();
      for (let i = 0; i < secs * 30 && s.alive; i++) {
        p.x = px; p.y = py; p.alive = true; TK.step(w, 1 / 30, {}, r);
        for (const mn of w.mines) if (!seen.has(mn.id)) { seen.add(mn.id); laid++; for (const o of w.mines) if (o !== mn) minGap = Math.min(minGap, Math.hypot(o.x - mn.x, o.y - mn.y)); }
      }
      return { alive: s.alive, laid, minGap };
    };
    for (const name of Object.keys(maps)) for (let seed = 0; seed < 4; seed++) {
      const r = alone(name, seed, 70);
      assert(r.alive, `sapper alone on "${name}" (seed ${seed}) survives 70 s with its own mines`);
      if (name === 'closet') { assert.equal(r.laid, 0, 'closet: it lays no mine where it cannot walk away from it'); continue; }
      assert(r.laid >= 3 && r.laid <= 70 / S.mineCd! + 1, `${name}: it lays mines (${r.laid}), but not constantly`);
      assert(r.minGap >= S.mineGap!, `${name}: own mines at least ${S.mineGap} px apart (${r.minGap.toFixed(0)})`);
    }
  }
  { // AI boss: shoots more often and swaps between salvos and quick single shots (mode: near = rapid, far = salvo, in between by time)
    assert(TK.BOSS_SALVO_PAUSE[1] < 2.6 + 1.4 && TK.BOSS_SALVO_PAUSE[0] < 2.6 && TK.BOSS_RAPID_DIST < TK.BOSS_SALVO_DIST, 'boss pauses are shorter than before (2.6-4 s)');
    const watch = (dist: number, secs: number, seed = 1) => {
      const w = TK.newWorld(0, ['me'], [], mid, grid('normal', { 6: '..P..........B' })), b = find(w, 'boss'), m = me(w), r = rng(seed);
      b.mineCool = 1e9; b.lungeCd = 1e9; b.flareCd = 1e9; m.x = 150; m.y = 260; b.x = 150 + dist; b.y = 260;
      const modes: Record<string, number> = {}, times: number[] = [], seen = new Set<number>(); let salvos = 0; const log: string[] = [];
      for (let i = 0; i < secs * 60; i++) {
        m.alive = true; m.x = 150; m.y = 260; b.x = 150 + dist; b.y = 260; b.vx = b.vy = 0; b.hp = 99; TK.step(w, 1 / 60, {}, r);
        modes[b.mode!] = (modes[b.mode!] ?? 0) + 1; salvos += w.events.filter((e) => e === 'salvo').length; w.events = [];
        for (const s of w.shells) if (s.owner === b.id && !seen.has(s.id)) { seen.add(s.id); times.push(w.t); }
        if (log[log.length - 1] !== b.mode) log.push(b.mode!);
      }
      return { modes, times, salvos, log, rate: times.length / (secs - 1.5) };
    };
    const near = watch(120, 12), far = watch(340, 12), between = watch(210, 30);
    assert(near.modes.salvo === undefined || near.modes.salvo < 10, 'near: rapid mode');
    assert.equal(near.salvos, 0, 'near: no salvo');
    const gaps = near.times.slice(1).map((t, i) => t - near.times[i]);
    assert(near.times.length >= 8 && Math.min(...gaps) >= TK.BOSS_RAPID_CD[0] - 0.05, 'near: single shots, never faster than BOSS_RAPID_CD (' + near.times.length + ' shots)');
    assert(far.modes.rapid === undefined && far.salvos >= 2, 'far: salvo mode, volleys of 2-3');
    assert(between.log.includes('salvo') && between.log.includes('rapid') && between.log.length >= 4, 'in between it swaps modes over time (' + between.log.join('>') + ')');
    assert(between.rate > 1 && far.rate > 0.75 && near.rate > 1.2, `shoots more often than before (0.6-0.7 shots/s at every distance): ${between.rate.toFixed(2)}, ${far.rate.toFixed(2)}, ${near.rate.toFixed(2)} shots/s`);
    { // the distance decides at once: close in = rapid, back off = salvo
      const w = TK.newWorld(0, ['me'], [], mid, grid('normal', { 6: '..P..........B' })), b = find(w, 'boss'), m = me(w);
      b.mineCool = 1e9; b.cool = 1e9; assert.equal(b.mode, 'salvo');
      const at = (d: number) => { m.x = 150; m.y = 260; b.x = 150 + d; b.y = 260; b.vx = b.vy = 0; TK.step(w, 1 / 60, {}, mid); return b.mode; };
      assert.equal(at(120), 'rapid'); assert.equal(at(340), 'salvo'); assert.equal(at(100), 'rapid');
    }
  }
  console.log('balance checks passed');
}

// Pappkameraden 2.46: campaign to 30, three arena sizes, test arena, secret skins
{
  const grid = (size: TK.SizeKey, m: Record<number, string> = {}) => { const [c, r] = TK.SIZES[size]; return Array.from({ length: r }, (_, y) => (m[y] ?? '').padEnd(c, '.').slice(0, c)); };
  const mid = () => 0.5;
  const find = (w: TK.World, k: TK.Kind) => w.tanks.find((t) => t.kind === k)!, me = (w: TK.World) => w.tanks.find((t) => t.pid === 'me')!;
  const shot = (w: TK.World, x: number, y: number, vx: number, vy: number, b = 0): TK.Shell => { const s: TK.Shell = { id: w.seq++, x, y, vx, vy, b, owner: -99, team: 'p', rocket: false, age: 1 }; w.shells.push(s); return s; };
  const free = (c: string) => !'#co'.includes(c);
  const reach = (g: string[], x0: number, y0: number) => { // tiles a tank can walk to (no block, crate or hole)
    const seen = new Set<number>([y0 * g[0].length + x0]), q = [y0 * g[0].length + x0], W = g[0].length;
    while (q.length) { const c = q.pop()!, x = c % W, y = Math.floor(c / W); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < W && ny < g.length && !seen.has(ny * W + nx) && free(g[ny][nx])) { seen.add(ny * W + nx); q.push(ny * W + nx); } } }
    return seen;
  };

  { // the campaign: 30 missions, every one can be started directly, generated ones are the same every time
    assert.equal(TK.CAMPAIGN_LEN, 30);
    assert.deepEqual(TK.SIZES, { small: [16, 11], normal: [20, 14], large: [26, 17] });
    assert(TK.isBossMission(TK.CAMPAIGN_LEN - 1) && TK.isFinalBoss(29) && !TK.isFinalBoss(24) && !TK.isFinalBoss(30), 'mission 30 is the final boss');
    const sizes = new Set<string>(); let prevBosses = 0;
    for (let n = 0; n < TK.CAMPAIGN_LEN; n++) {
      const m = TK.missionMap(n), [c, r] = TK.SIZES[TK.missionSize(n)];
      assert(m.length === r && m.every((row) => row.length === c), `mission ${n + 1} is ${c}x${r}`);
      sizes.add(TK.missionSize(n));
      assert.equal(TK.isBossMission(n), (n + 1) % 5 === 0);
      const w = TK.newWorld(n, ['me']), w2 = TK.newWorld(n, ['me'], [], rng(n + 77));
      assert(w.cols === c && w.rows === r && w.grid.length === r && w.grid.every((row) => row.length === c), 'the world has the size of its map');
      assert.equal(w.tanks.filter((t) => t.team === 'e').length, TK.enemyCount(m), 'every enemy of the map is there');
      assert.deepEqual(w.grid, w2.grid, 'same level, same map (replay)');
      assert.deepEqual(w.tanks.map((t) => [t.kind, t.x, t.y]), w2.tanks.map((t) => [t.kind, t.x, t.y]), 'same level, same tanks');
      assert(me(w).x > 0 && me(w).x < TK.arenaW(w) && me(w).y > 0 && me(w).y < TK.arenaH(w) && free(w.grid[Math.floor(me(w).y / TK.T)][Math.floor(me(w).x / TK.T)]), 'player starts inside, not in a block');
      if (TK.isBossMission(n)) prevBosses++;
    }
    assert.equal(prevBosses, 6, 'a boss every 5 missions: 5, 10, ... 30');
    assert.equal(TK.newWorld(29, ['me']).tanks.filter((t) => t.kind === 'boss').length, 1);
    for (let n = 0; n < 7; n++) assert.equal(TK.missionSize(n), 'normal', `mission ${n + 1}: the early ones are normal`);
    const bySize = (z: string) => [...Array(30).keys()].filter((n) => n >= 7 && TK.missionSize(n) === z).map((n) => n + 1);
    assert(bySize('small').length >= 3 && bySize('large').length >= 3, 'from mission 8 on: at least 3 small and 3 large (small ' + bySize('small') + ', large ' + bySize('large') + ')');
    for (const n of [4, 9, 14, 19, 24, 29]) assert.equal(TK.missionSize(n), 'normal', 'boss arenas stay normal');
    for (let n = 0; n < 30; n++) { // every campaign map: rectangular, the size of missionSize, every foe reachable on foot (crates count as open: a mine clears them)
      const m = TK.missionMap(n), [c, r] = TK.SIZES[TK.missionSize(n)], seen = reach(m.map((row) => row.replace(/c/g, '.')), m.join('').indexOf('P') % c, Math.floor(m.join('').indexOf('P') / c));
      assert(m.length === r && m.every((row) => row.length === c), `mission ${n + 1} is a ${c}x${r} rectangle`);
      m.forEach((row, y) => [...row].forEach((ch, x) => { if (TK.KIND_OF[ch]) assert(seen.has(y * c + x), `mission ${n + 1}: the ${TK.KIND_OF[ch]} at ${x},${y} can be reached`); }));
    }
    assert.notDeepEqual(TK.missionMap(TK.missionOfNormal(6)), TK.MISSIONS[6], 'control: the small version differs from the normal map');
    assert(sizes.has('small') && sizes.has('large') && sizes.has('normal'), 'the late missions change the arena size');
    assert.notDeepEqual(TK.genMission(21, rng(1)), TK.genMission(21, rng(2)), 'control: the seed does decide the map');
    assert.notDeepEqual(TK.missionMap(25), TK.missionMap(27), 'different levels, different maps');
    // generated missions: bigger and harder, foes you can actually reach, shadows only late
    for (const size of ['small', 'normal', 'large'] as const) for (let k = 20; k < 24; k++) for (let seed = 0; seed < 12; seed++) {
      const [c, r] = TK.SIZES[size], g = TK.genMission(k, rng(seed), size), seen = reach(g, 2, (r >> 1) - 1);
      assert(g.length === r && g.every((row) => row.length === c), `generated ${size} ${k}`);
      assert(g.join('').split('P').length === 2 && g.join('').split('Q').length === 2, 'one P, one Q');
      assert(TK.enemyCount(g) >= 5 && TK.enemyCount(g) <= (size === 'small' ? 7 : 9), `${size} ${k}: enemies ${TK.enemyCount(g)}`);
      g.forEach((row, y) => [...row].forEach((ch, x) => { if (TK.KIND_OF[ch]) assert(seen.has(y * c + x), `${size} ${k} seed ${seed}: the ${TK.KIND_OF[ch]} at ${x},${y} can be reached on foot`); }));
      if (k < 22) assert(!g.join('').includes('k'), 'no shadows before the 23rd normal mission');
    }
    assert([...Array(30).keys()].some((s) => TK.genMission(23, rng(s)).join('').includes('k')), 'shadows come late');
    for (const n of [25, 26, 28]) assert(TK.enemyCount(TK.missionMap(n)) >= 6, `mission ${n + 1} (generated) has at least 6 enemies`);
    assert.equal(TK.enemyCount(TK.missionMap(29)), 7, 'the final boss comes with a full escort of 6');
  }

  { // sizes: nobody leaves the arena, shells bounce at its real edge, mines clear crates in the far corner, routes reach the far side
    for (const size of ['small', 'normal', 'large'] as const) {
      const [c, r] = TK.SIZES[size], W = c * TK.T, H = r * TK.T;
      const w = TK.newWorld(0, ['me'], [], mid, grid(size, { 3: '..P', 8: '....g.......f' }));
      w.tanks.forEach((t) => { t.cool = 1e9; t.mineCool = 1e9; });
      const m = me(w), inside = () => w.tanks.every((t) => t.x >= TK.radiusOf(t) - 1 - 1e-6 && t.x <= W - TK.radiusOf(t) + 1 + 1e-6 && t.y >= TK.radiusOf(t) - 1 - 1e-6 && t.y <= H - TK.radiusOf(t) + 1 + 1e-6);
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1]]) for (let i = 0; i < 60 * 12; i++) { TK.step(w, 1 / 60, { me: { mx: dx, my: dy, aim: 0, fire: false, mine: false } }, mid); assert(inside(), `${size}: nobody leaves the arena (${dx},${dy}, tick ${i})`); }
      assert(m.x > W - 40 || m.x < 40 || m.y > H - 40 || m.y < 40, 'control: the player really did go to the wall');
      const s = shot(w, W - 6, 100, 200, 0, 1); s.team = 'e'; w.tanks = []; for (let i = 0; i < 10; i++) TK.step(w, 1 / 60, {}, mid);
      assert(w.shells[0]?.vx < 0, `${size}: the shell turns round at the right wall (x ${W})`);
      const s2 = shot(w, 100, H - 6, 0, 200, 1); s2.team = 'e'; for (let i = 0; i < 10; i++) TK.step(w, 1 / 60, {}, mid);
      assert(w.shells.find((x) => x.id === s2.id)!.vy < 0, `${size}: and at the bottom wall (y ${H})`);
      const cw = TK.newWorld(0, ['me'], [], mid, grid(size, { [r - 1]: '.'.repeat(c - 1) + 'c' })); // crate in the far corner
      cw.mines.push({ id: 5000, x: W - 60, y: H - 20, owner: -9, team: 'p', t: 20 }); TK.step(cw, 1 / 60, {}, mid);
      assert.equal(cw.grid[r - 1][c - 1], '.', `${size}: the mine blows up the crate in the far corner`);
    }
    const lw = TK.newWorld(0, ['me'], [], mid, grid('large', { 8: '.....................g' })), lt = find(lw, 'patrol');
    lt.x = 21 * TK.T + 20; lt.y = 15 * TK.T + 20;
    const path = TK.pathTo(lw, lt, 25 * TK.T + 20, 16 * TK.T + 20);
    assert(path.length === 5 && path[4].x === 25 * TK.T + 20 && path[4].y === 16 * TK.T + 20, 'route to the far corner of the large arena: ' + JSON.stringify(path.at(-1)));
    for (const size of ['small', 'normal', 'large'] as const) { // a hunter finds its way round a wall to the far side (control: not through a closed one)
      const [c, r] = TK.SIZES[size], wx = (c >> 1) - 1;
      const walk = (gap: boolean) => {
        const rows = grid(size, {}).map((row, y) => (y < (gap ? r - 3 : r) ? row.slice(0, wx) + '#' + row.slice(wx + 1) : row));
        const w = TK.newWorld(0, ['me'], [], mid, rows.map((row, y) => (y === 4 ? row.slice(0, 1) + 'P' + row.slice(2, c - 2) + 'r' + row.slice(c - 1) : row)));
        const h = find(w, 'hunter'), m = me(w); h.cool = 1e9; h.mineCool = 1e9; let best = 1e9;
        for (let i = 0; i < 60 * 70; i++) { m.alive = true; m.x = 60; m.y = 4 * TK.T + 20; TK.step(w, 1 / 60, {}, mid); best = Math.min(best, Math.hypot(h.x - m.x, h.y - m.y)); }
        return best;
      };
      assert(walk(true) < 230, `${size}: the hunter comes round the wall (closest ${walk(true).toFixed(0)} px)`);
      assert(walk(false) > 400, `${size}: control: a closed wall keeps it away`);
    }
  }

  { // test arena: you against exactly one enemy of a kind; no end of round, the enemy comes back
    for (const kind of ['boss', 'dozer', 'hunter', 'bot', 'arrow', 'scout', 'commander', 'sapper'] as const) {
      const w = TK.newTestWorld(kind, ['me']);
      assert(w.test && w.tanks.length === 2 && w.tanks.filter((t) => t.team === 'e').length === 1 && w.tanks.find((t) => t.team === 'e')!.kind === kind, kind + ': one player, one enemy');
      assert(w.cols === 16 && w.rows === 11 && !w.grid.flat().some((ch) => ch !== '.'), 'small and open by default');
      const e = w.tanks.find((t) => t.team === 'e')!, p = me(w);
      assert(e.x > p.x + 300 && Math.abs(e.y - p.y) < 90, 'they face each other');
      e.cool = e.mineCool = p.cool = 1e9; if (e.hp !== undefined) e.hp = 1; if (e.armorMax) e.armor = 0; e.inv = 0;
      w.mines.push({ id: w.seq++, x: e.x + 45, y: e.y, owner: -9, team: 'p', t: 20 }); TK.step(w, 1 / 60, {}, mid); // its fuse is out: the blast reaches it (a dozer would defuse a mine under it)
      assert(!e.alive && w.events.includes('kill'), kind + ': killed');
      assert(!TK.cleared(w) && !TK.wiped(w), 'killing it does not end the round');
      for (let i = 0; i < 60 * (TK.TEST_RESPAWN - 0.3); i++) TK.step(w, 1 / 60, {}, mid);
      assert(!e.alive, 'not back yet');
      for (let i = 0; i < 60; i++) TK.step(w, 1 / 60, {}, mid);
      assert(e.alive && e.hp === e.hpMax && e.armor === e.armorMax, kind + ': back at full health');
      p.alive = false; assert(TK.wiped(w) && !TK.cleared(w), 'but if you die, wiped() tells');
    }
    assert.equal(TK.newTestWorld('boss', ['a', 'b'], { size: 'large' }).cols, 26);
    assert.equal(TK.newTestWorld('boss', ['a', 'b']).tanks.filter((t) => t.team === 'p').length, 2);
    const cw = TK.newWorld(0, ['me'], [], mid, grid('small', { 4: '..P......d' })), cd = find(cw, 'dummy'); // control: a campaign mission does end
    cd.alive = false; assert(TK.cleared(cw), 'control: in a campaign world the round ends');
  }

  { // secret skins: a human drives another kind: speed, fire rate, shell, hits, mines, shield, flare - and nothing of the AI
    const only = (as?: TK.Kind) => { const w = TK.newWorld(0, ['me'], [], mid, grid('normal', { 6: '..P' }), undefined, as ? { skins: { me: as } } : {}); return { w, m: me(w) }; };
    const go = (w: TK.World, input: Partial<TK.Input>, secs: number) => { for (let i = 0; i < secs * 60; i++) TK.step(w, 1 / 60, { me: { mx: 0, my: 0, aim: 0, fire: false, mine: false, ...input } }, mid); };
    const base = only(); assert(base.m.as === undefined && TK.skinOf(base.m) === 'player');
    for (const [as, sp] of [['scout', TK.SPEC.scout.speed], ['sapper', 70], ['hunter', 72], ['sniper', TK.SKIN_MIN_SPEED], ['arrow', TK.SKIN_MIN_SPEED], ['boss', TK.BOSS_PLAYER.speed], [undefined, 95]] as const) {
      const { w, m } = only(as), x0 = m.x; go(w, { mx: 1 }, 1);
      assert(Math.abs(m.x - x0 - sp) < 3, `${as ?? 'default'} drives ${sp} px/s (${(m.x - x0).toFixed(1)})`);
      assert.equal(m.kind, 'player'); assert.equal(m.team, 'p'); assert.equal(m.as, as);
    }
    assert(only('dummy').m.as === undefined && only('player').m.as === undefined, 'no skin of a target or of itself');
    { // radius and hits: scout is smaller than a normal tank
      const hitAt = (as: TK.Kind | undefined, d: number) => { const { w, m } = only(as); shot(w, m.x - d, m.y, 0.001, 0); TK.step(w, 1 / 600, {}); return !m.alive; };
      assert.equal(TK.radiusOf(only('scout').m), TK.SCOUT_R); assert.equal(TK.radiusOf(only('boss').m), TK.BOSS_R); assert.equal(TK.radiusOf(only().m), TK.TANK_R);
      assert(hitAt(undefined, TK.TANK_R + TK.SHELL_R - 0.5) && !hitAt('scout', TK.TANK_R + TK.SHELL_R - 0.5) && hitAt('scout', TK.SCOUT_R + TK.SHELL_R - 0.5), 'the scout skin has the scout radius');
    }
    { // shells: rocket, speed, bounce, heavy, rate
      const first = (as?: TK.Kind) => { const { w, m } = only(as); go(w, { fire: true }, 0.05); return { s: w.shells.find((x) => x.owner === m.id)!, ev: w.events, w }; };
      const sc = first('scout'), ar = first('arrow'), bo = first('boss'), df = first();
      assert(Math.abs(sc.s.vx - TK.SPEC.scout.shell) < 1 && sc.s.b === 0 && !sc.s.rocket, 'scout skin: its shell');
      assert(Math.abs(ar.s.vx - 330) < 1 && ar.s.rocket && ar.ev.includes('rocket'), 'arrow skin: rocket');
      assert(bo.s.heavy && bo.s.hp === TK.HEAVY_HP && bo.s.b === 1, 'boss skin: heavy shell');
      assert(!df.s.heavy && df.s.b === 1 && Math.abs(df.s.vx - 190) < 1, 'control: a normal player');
      const count = (as?: TK.Kind) => { const { w, m } = only(as); m.x = 600; let n = 0; for (let i = 0; i < 120; i++) { TK.step(w, 1 / 60, { me: { mx: 0, my: 0, aim: Math.PI / 2, fire: true, mine: false } }, mid); n += w.events.filter((e) => e === 'fire' || e === 'rocket').length; w.events = []; w.shells = []; } return n; };
      assert(count('sniper') <= 2 && count('arrow') <= 2, 'sniper and arrow skins fire slowly like the original');
      assert(count() >= 8, 'control: the normal player fires fast (' + count() + ')');
    }
    { // hits: sapper and arrow skins take 2, the boss skin has plates, the dozer skin a shield; default dies at once
      const hits = (as?: TK.Kind) => { const { w, m } = only(as); let n = 0; for (let k = 0; k < 8 && m.alive; k++) { shot(w, m.x - 40, m.y, 190, 0); go(w, {}, 0.2); if (m.alive) n++; go(w, {}, 0.4); } return { n, ev: w.events, m }; };
      const sa = hits('sapper'), ar = hits('arrow'), df = hits();
      assert(sa.n === 1 && sa.ev.includes('dent') && !sa.m.alive, 'sapper skin: first hit a dent, second kills');
      assert(ar.n === 1 && ar.ev.includes('dent'), 'arrow skin: two hits');
      assert(df.n === 0 && !df.ev.includes('dent'), 'control: the normal player dies at once');
      const bo = hits('boss'); assert(bo.n >= 4 && bo.ev.includes('armor') && bo.ev.includes('armorbreak'), 'boss skin: plates first, then hp (' + bo.n + ' hits)');
      const { w, m } = only('dozer'); m.body = 0; shot(w, m.x + 30, m.y, -200, 0); go(w, {}, 0.2);
      assert(m.alive && w.events.includes('clang'), 'dozer skin: the front shield clangs shells off');
    }
    { // mines: the skin's number (0 for a scout), a flare for the boss skin, a ram for the dozer skin
      const mines = (as?: TK.Kind) => { const { w } = only(as); go(w, { mx: 1, mine: true }, 4); return w.mines.length; };
      assert.deepEqual([mines('scout'), mines('dozer'), mines('sapper'), mines('boss'), mines('commander'), mines()], [0, 0, 3, 3, 2, 2], 'mines per skin');
      const fl = only('boss'); go(fl.w, { alt: true }, 0.1); assert(fl.w.events.includes('flare') && fl.m.flare! > 0, 'boss skin: flare');
      const nf = only(); go(nf.w, { alt: true }, 0.1); assert(!nf.w.events.includes('flare'), 'control: no flare for a normal player');
      const w = TK.newWorld(0, ['me'], [], mid, grid('normal', { 6: '..P.....r' }), undefined, { skins: { me: 'dozer' } }), h = find(w, 'hunter'), m = me(w);
      h.cool = h.mineCool = 1e9; h.x = m.x + 30; h.y = m.y; h.hp = 5; TK.step(w, 1 / 60, {}, mid);
      assert(w.events.includes('ram') && m.alive, 'dozer skin rams');
    }
    { // no AI: a skinned human does nothing on its own (control: the enemy hunter in the same world does)
      const w = TK.newWorld(0, ['me'], [], mid, grid('normal', { 6: '..P.......', 8: '.............r' }), undefined, { skins: { me: 'hunter' } }), m = me(w), h = find(w, 'hunter');
      let hActed = false, mActed = false; const x0 = m.x, y0 = m.y;
      for (let i = 0; i < 60 * 4; i++) { TK.step(w, 1 / 60, {}, mid); hActed ||= !!(h.vx || h.vy) || w.shells.some((s) => s.owner === h.id); mActed ||= !!(m.vx || m.vy) || w.shells.some((s) => s.owner === m.id) || w.mines.some((mn) => mn.owner === m.id); }
      assert(hActed && !mActed && m.x === x0 && m.y === y0 && m.kind === 'player', 'the skinned human stands still without input, the real hunter acts');
    }
  }
  { // skins also work in versus, 2v1, boss rush and the training; only for humans
    const sk = { a: 'scout' as const, c: 'hunter' as const };
    const v = TK.newVersusWorld('1v1', 0, ['a'], {}, mid, undefined, sk), r = TK.newRushWorld(1, ['a'], mid, undefined, sk), l = TK.lessonWorld(0, 'a', undefined, sk);
    assert(v.tanks[0].as === 'scout' && v.tanks[1].as === undefined && v.tanks[1].kind === 'bot', 'versus: the human has the skin, the bot not');
    assert(r.tanks.find((t) => t.pid === 'a')!.as === 'scout' && r.tanks.filter((t) => t.as).length === 1, 'rush: skin for the human only');
    assert(l.tanks[0].as === 'scout', 'training: skin');
    const h = TK.newVersusWorld('2v1', 0, ['a', '', 'c'], {}, mid, undefined, sk), boss = h.tanks[2];
    assert(h.tanks[0].as === 'scout' && boss.pid === 'c' && boss.kind === 'boss' && boss.as === undefined && boss.hp === TK.BOSS_PLAYER.hp, '2v1: a human boss ignores the skin');
    assert(TK.newVersusWorld('1v1', 0, ['a']).tanks[0].as === undefined && TK.newRushWorld(1, ['a']).tanks.every((t) => !t.as) && TK.lessonWorld(0, 'a').tanks[0].as === undefined, 'control: without skins nobody has one');
    assert(TK.newVersusWorld('1v1', 0, ['a'], {}, mid, undefined, { a: 'dummy' }).tanks[0].as === undefined, 'dummy skin ignored');
  }
  { // final boss (mission 30): tougher than mission 25 in hits, plates and escort; rush and custom maps are not affected
    const f = TK.newWorld(29, ['me']), b25 = TK.newWorld(24, ['me']), fb = find(f, 'boss'), b5 = find(b25, 'boss');
    const kinds = (w: TK.World) => new Set(w.tanks.filter((t) => t.team === 'e' && t.kind !== 'boss').map((t) => t.kind));
    assert(TK.isFinalBoss(29) && fb.hp! > b5.hp! && fb.armor! > b5.armor! && fb.hpMax === fb.hp, 'final boss: more hp and plates than mission 25 (' + fb.hp + '/' + fb.armor + ' vs ' + b5.hp + '/' + b5.armor + ')');
    assert(kinds(f).has('dozer') && kinds(f).has('shadow') && !kinds(b25).has('dozer'), 'final boss: dozers and shadows in the escort, mission 25 has none');
    assert.equal(TK.enemyCount(TK.missionMap(29)), 7);
    assert.equal(find(TK.newRushWorld(30, ['me']), 'boss').armor, TK.BOSS_ARMOR, 'control: boss rush wave 30 is no final boss');
  }
  { // only the sapper walks away from its mines: the commander lays where it stands (as in 2.45.0), and only the sapper steers clear of a team mate's mine
    const pocket = grid('normal', { 3: '..####', 4: '..#X.#', 5: '..#..#', 6: '..####' });
    const lay = (ch: string) => {
      const w = TK.newWorld(0, ['me'], [], () => 0.01, pocket.map((r) => r.replace('X', ch)).map((r, y, a) => (y === a.length - 1 ? r.slice(0, 18) + 'P.' : r))), t = w.tanks.find((x) => x.kind === (ch === 'p' ? 'commander' : 'sapper'))!, m = me(w);
      t.mineCool = 0; t.cool = 1e9; for (let i = 0; i < 90; i++) { m.x = 700; m.y = 500; m.alive = true; TK.step(w, 1 / 30, {}, () => 0.01); }
      return w.mines.filter((x) => x.owner === t.id).length;
    };
    assert(lay('p') >= 1, 'commander in a pocket still lays a mine (unchanged)'); assert.equal(lay('y'), 0, 'control: the sapper does not');
    const away = (ch: string, team: 'e' | 'p', d: number) => {
      const w = TK.newWorld(0, ['me'], [], mid, grid('normal', { 6: '..P.' + ch })), t = w.tanks.find((x) => x.team === 'e')!;
      t.cool = t.mineCool = 1e9; t.x = 400; t.y = 260; me(w).x = 100; me(w).y = 500;
      w.mines.push({ id: w.seq++, x: 400 - d, y: 260, owner: -9, team, t: 0 }); let sx = 0;
      for (let i = 0; i < 30; i++) { me(w).x = 100; me(w).y = 500; TK.step(w, 1 / 30, {}, mid); sx = Math.max(sx, t.x - 400); }
      return sx;
    };
    assert(away('y', 'e', 100) > 8, 'sapper steers clear of a team mate\'s mine 100 px away (OWN_MINE_AVOID)');
    assert(away('y', 'e', 130) < 2 && away('y', 'p', 100) < 2, 'control: not from one 130 px away, nor from a player mine at 100 px');
    assert(away('p', 'e', 100) < 2, 'control: a commander does not (as before)');
  }
  { // lobby skins
    const w = TK.newLobbyWorld(['a', 'b'], undefined, { a: 'scout', b: 'dummy' });
    assert(w.tanks.find((t) => t.pid === 'a')!.as === 'scout' && w.tanks.find((t) => t.pid === 'b')!.as === undefined && TK.newLobbyWorld(['a']).tanks.every((t) => !t.as), 'lobby: skins for humans');
  }
  console.log('campaign, sizes, test arena and skin checks passed');
}

// Pappkameraden 2.47: phantom skin, rounder dozer (stun, timed defusing), fairer scout, blast-your-way mission, boss against crates and blocks
{
  const grid = (m: Record<number, string> = {}) => Array.from({ length: TK.ROWS }, (_, y) => (m[y] ?? '').padEnd(TK.COLS, '.').slice(0, TK.COLS));
  const mid = () => 0.5, quiet = (t: TK.Tank) => { t.cool = 1e9; t.mineCool = 1e9; };
  const me = (w: TK.World) => w.tanks.find((t) => t.pid === 'me')!, find = (w: TK.World, k: TK.Kind) => w.tanks.find((t) => t.kind === k)!;
  const mk = (m: Record<number, string>, skin?: TK.Kind) => TK.newWorld(0, ['me'], [], mid, grid(m), undefined, skin ? { skins: { me: skin } } : {});
  const run = (w: TK.World, n: number, inp: Record<string, TK.Input> = {}, r = mid) => { for (let i = 0; i < n; i++) TK.step(w, 1 / 60, inp, r); };
  const count = (w: TK.World, e: string) => w.events.filter((x) => x === e).length;
  const idle: TK.Input = { mx: 0, my: 0, aim: 0, fire: false, mine: false };
  const shell = (w: TK.World, x: number, y: number, vx: number, vy: number, heavy = false): TK.Shell => { const s: TK.Shell = { id: w.seq++, x, y, vx, vy, b: 0, owner: -99, team: 'p', rocket: false, age: 1, heavy, hp: heavy ? TK.HEAVY_HP : undefined }; w.shells.push(s); return s; };
  const flood = (g: string[][] | string[], openCrates: boolean, x0: number, y0: number) => { // tiles a tank walks to
    const rows = g.map((r) => [...r]), seen = new Set<number>([y0 * rows[0].length + x0]), q = [[x0, y0]];
    while (q.length) { const [x, y] = q.pop()!; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, c = rows[ny]?.[nx]; if (c !== undefined && !seen.has(ny * rows[0].length + nx) && c !== '#' && c !== 'o' && (openCrates || c !== 'c')) { seen.add(ny * rows[0].length + nx); q.push([nx, ny]); } } }
    return seen;
  };

  { // 1. a human with the phantom skin is cloaked like the AI phantom; the AI has trouble aiming at what it cannot see
    const w = mk({ 6: '..P' }, 'phantom'), c = mk({ 6: '..P' }), h = mk({ 6: '..P' }, 'hunter');
    assert(me(w).as === 'phantom' && me(w).kind === 'player');
    run(w, 260, {}); run(c, 260, {}); run(h, 260, {});
    assert(me(w).seen === 0 && me(c).seen === 1 && me(h).seen === 1, 'the phantom skin fades out after 2.5 s; control: no skin / another skin stays visible (' + me(w).seen + ')');
    run(w, 1, { me: { ...idle, fire: true } });
    assert(me(w).seen === 1, 'firing shows it for a moment');
    run(w, 80, { me: idle }); assert(me(w).seen === 0, 'and it fades again');
    const aimed = (skin: TK.Kind | undefined, seen: number) => { // fraction of ticks a hunter has a shot at a still foe
      const g = mk({ 6: '..P..........r' }, skin), h2 = find(g, 'hunter'), m = me(g); g.t = 3; m.hp = 1e9; m.hpMax = 1e9; quiet(h2); h2.cool = 0;
      const r = rng(5); let ok = 0, n = 0;
      for (let i = 0; i < 600; i++) { m.seen = seen; TK.step(g, 1 / 60, {}, r); m.hp = 1e9; if (h2.alive) { n++; if (h2.aimOk) ok++; } }
      return ok / n;
    };
    const vis = aimed('phantom', 1), hid = aimed('phantom', 0), plain = aimed(undefined, 0);
    assert(vis > 0.6 && hid < vis * 0.4, `a hunter rarely has a shot at a cloaked phantom skin (visible ${vis.toFixed(2)}, cloaked ${hid.toFixed(2)})`);
    assert(plain > 0.6, `control: a foe without the skin is aimed at even with seen 0 (${plain.toFixed(2)})`);
  }

  { // 2a. dozer stun: 3 shield hits in DOZER_STUN_WINDOW s, or a defused mine
    const pull = (w: TK.World, z: TK.Tank) => shell(w, z.x + 30, z.y, -200, 0);
    const hold = (w: TK.World, z: TK.Tank, n: number) => { for (let i = 0; i < n; i++) { z.x = 400; z.y = 200; z.body = 0; z.vx = z.vy = 0; TK.step(w, 1 / 60, {}, mid); } };
    const setup = () => { const w = mk({ 6: '..P.......z.........' }), z = find(w, 'dozer'); quiet(z); me(w).x = 40; me(w).y = 520; z.x = 400; z.y = 200; z.lungeCd = 99; return { w, z }; };
    const a = setup(); pull(a.w, a.z); hold(a.w, a.z, 20); pull(a.w, a.z); hold(a.w, a.z, 20);
    assert(count(a.w, 'clang') === 2 && !a.w.events.includes('stun') && !a.z.stun, 'control: two clangs do not stun');
    pull(a.w, a.z); hold(a.w, a.z, 5);
    assert(count(a.w, 'stun') === 1 && a.z.stun! > 0 && a.z.hp === 3 && a.z.lungeCd! >= TK.DOZER_STUN + TK.DOZER_POST_STUN_CD - 0.2, 'the third clang stuns it (no damage, sprint pause)');
    const b = setup(); pull(b.w, b.z); hold(b.w, b.z, 20); pull(b.w, b.z); hold(b.w, b.z, 20); hold(b.w, b.z, Math.ceil(TK.DOZER_STUN_WINDOW * 60)); pull(b.w, b.z); hold(b.w, b.z, 5);
    assert(!b.w.events.includes('stun'), 'control: clangs spread over more than the window do not add up');
    // what stun does: crawl, no shot, no ram, no run-up; control: the same dozer unstunned
    const speed = (stun: number) => { const { w, z } = setup(); z.stun = stun; me(w).x = 40; me(w).y = 200; z.x = 400; z.y = 200; z.lungeCd = 99; run(w, 3); return Math.hypot(z.vx, z.vy); };
    assert(Math.abs(speed(1) - TK.SPEC.dozer.speed * TK.DOZER_STUN_SLOW) < 1 && Math.abs(speed(0) - TK.SPEC.dozer.speed) < 1, 'stunned: speed x DOZER_STUN_SLOW');
    const shots = (stun: number) => { const { w, z } = setup(); z.stun = stun; z.cool = 0; me(w).hp = 99; let n = 0; for (let i = 0; i < 50; i++) { me(w).x = 100; me(w).y = 200; z.stun = stun ? 1 : 0; TK.step(w, 1 / 60, {}, mid); n += count(w, 'fire'); w.events = []; } return n; };
    assert(shots(0) > 0 && shots(1) === 0, 'stunned: no shot (control: it does shoot)');
    const ram = (stun: number) => { const { w, z } = setup(); z.stun = stun; me(w).hp = 9; for (let i = 0; i < 5; i++) { me(w).x = z.x - 30; me(w).y = z.y; z.stun = stun; TK.step(w, 1 / 60, {}, mid); } return count(w, 'ram'); };
    assert(ram(0) === 1 && ram(1) === 0, 'stunned: no ram (control: it rams)');
    const lunge = (stun: number) => { const { w, z } = setup(); z.lungeCd = 0; z.stun = stun; let n = 0; for (let i = 0; i < 30; i++) { me(w).x = 250; me(w).y = 200; z.x = 400; z.y = 200; z.stun = stun; TK.step(w, 1 / 60, {}, mid); if (z.sprint || (z.lunge ?? 0) > 0) n++; } return n; };
    assert(lunge(0) > 5 && lunge(1) === 0, 'stunned: no sprint run (control: it sprints)');
    const { w: ew, z: ez } = setup(); ez.stun = 0.1; run(ew, 10); assert(!ez.stun, 'stun wears off');
  }
  { // 2b. mines: defusing takes DOZER_DEFUSE_T s in reach; shoot the mine meanwhile and the blast hurts the plough (the shield only stops shells); defusing stuns
    const setup = () => { const w = mk({ 6: '..P.......z.........' }), z = find(w, 'dozer'); quiet(z); me(w).x = 40; me(w).y = 520; z.x = 400; z.y = 200; z.body = 0; z.lungeCd = 99;
      w.mines.push({ id: w.seq++, x: z.x - 28, y: z.y, owner: me(w).id, team: 'p', t: 2 }); return { w, z }; };
    const tick = (w: TK.World, z: TK.Tank) => { z.x = 400; z.y = 200; z.body = 0; TK.step(w, 1 / 60, {}, mid); };
    const { w, z } = setup(); for (let i = 0; i < Math.floor(TK.DOZER_DEFUSE_T * 60) - 6; i++) tick(w, z);
    assert(w.mines.length === 1 && z.hp === 3 && !w.events.includes('defuse'), 'the mine is still armed before DOZER_DEFUSE_T');
    assert(Math.hypot(z.vx, z.vy) <= TK.SPEC.dozer.speed * TK.DOZER_DEFUSE_SLOW + 1, 'the dozer slows down while defusing');
    for (let i = 0; i < 12; i++) tick(w, z);
    assert(w.mines.length === 0 && count(w, 'defuse') === 1 && count(w, 'stun') === 1 && z.stun! > 0 && z.hp === 3 && !w.events.includes('boom'), 'left alone: defused, no damage, but stunned');
    const s = setup(); for (let i = 0; i < 20; i++) tick(s.w, s.z);
    shell(s.w, s.z.x - 28 - 30, s.z.y, 200, 0); for (let i = 0; i < 12; i++) tick(s.w, s.z);
    assert(s.w.events.includes('boom') && s.w.mines.length === 0 && s.z.alive && s.z.hp === 1 && !s.w.events.includes('defuse'), 'shot during the defusing: boom, the plough loses hp (hp ' + s.z.hp + ')');
    const late = setup(); for (let i = 0; i < 60; i++) tick(late.w, late.z); shell(late.w, late.z.x - 58, late.z.y + 30, 200, 0); for (let i = 0; i < 12; i++) tick(late.w, late.z);
    assert(!late.w.events.includes('boom') && late.z.hp === 3, 'control: too late, the mine is gone already');
  }

  { // 2c. two dozers: a far one must not reset the progress of the near one; skin dozers stun and slow like AI ones
    const two = (second: 'z' | 'skin') => {
      const w = mk({ 6: second === 'z' ? '..P.......z.......z.' : '..P.......z.........' }, second === 'skin' ? 'dozer' : undefined);
      const zs = w.tanks.filter((t) => t.kind === 'dozer'); for (const z of zs) { quiet(z); z.lungeCd = 99; }
      const [a, far] = second === 'z' ? [zs[0], zs[1]] : [zs[0], me(w)];
      a.x = 400; a.y = 200; a.body = 0; far.x = 40; far.y = 500; if (far.kind === 'player') far.body = 0;
      w.mines.push({ id: w.seq++, x: a.x - 28, y: a.y, owner: far.kind === 'player' ? far.id : -9, team: 'p', t: 2 });
      for (let i = 0; i < 90; i++) { a.x = 400; a.y = 200; far.x = 40; far.y = 500; TK.step(w, 1 / 60, {}, mid); }
      return { w, a, far };
    };
    const t2 = two('z'); assert(count(t2.w, 'defuse') === 1 && t2.a.stun! > 0 && t2.w.mines.length === 0, 'two plough tanks: the near one defuses the mine and is stunned');
    const t3 = two('skin'); assert(count(t3.w, 'defuse') === 1 && t3.a.stun! > 0, 'an AI plough near the mine with a plough-skin player far away defuses it as well');
    // skin: a human plough is stunned by defusing and by shield hits, and slowed
    const sk = () => { const w = mk({ 6: '..P.......r' }, 'dozer'), m = me(w); find(w, 'hunter').cool = 1e9; m.x = 400; m.y = 200; m.body = 0; return { w, m }; };
    const go = (w: TK.World, m: TK.Tank, n: number, inp: TK.Input = idle) => { for (let i = 0; i < n; i++) { m.x = 400; m.y = 200; m.body = 0; TK.step(w, 1 / 60, { me: inp }, mid); } };
    const d = sk(); for (let k = 0; k < TK.DOZER_STUN_HITS; k++) { shell(d.w, 430, 200, -200, 0); go(d.w, d.m, 15); }
    assert(count(d.w, 'clang') === TK.DOZER_STUN_HITS && count(d.w, 'stun') === 1 && d.m.stun! > 0, 'plough skin: stunned by shield hits');
    go(d.w, d.m, 2, { ...idle, mx: 1 }); assert(Math.abs(Math.hypot(d.m.vx, d.m.vy) - Math.max(TK.SPEC.dozer.speed, TK.SKIN_MIN_SPEED) * TK.DOZER_STUN_SLOW) < 1, 'plough skin: stunned means slow (' + Math.hypot(d.m.vx, d.m.vy) + ')');
    const e = sk(); e.w.mines.push({ id: e.w.seq++, x: 372, y: 200, owner: -9, team: 'e', t: 2 }); e.w.tanks.find((t) => t.kind === 'hunter')!.x = 600; go(e.w, e.m, 50, { ...idle, mx: 1 });
    assert(count(e.w, 'defuse') === 1 && e.m.stun! > 0, 'plough skin: stunned after defusing');
    const f = sk(); go(f.w, f.m, 5, { ...idle, mx: 1 }); assert(Math.abs(Math.hypot(f.m.vx, f.m.vy) - TK.SPEC.dozer.speed) < 1, 'control: not stunned, normal speed');
  }
  { // 3. scout: announces its shot, stands still meanwhile, turns its turret slowly, keeps its distance
    const w = mk({ 6: '..P.........f' }), f = find(w, 'scout'), m = me(w); f.cool = 0; f.mineCool = 1e9;
    let aimAt = -1, shotAt = -1, still = true;
    for (let i = 0; i < 240 && shotAt < 0; i++) {
      m.x = 300; m.y = 260; if (f.windup === undefined) { f.x = 500; f.y = 260; } TK.step(w, 1 / 60, {}, mid);
      if (aimAt < 0 && w.events.includes('aim')) aimAt = w.t;
      if (aimAt >= 0 && f.windup !== undefined && (f.vx || f.vy)) still = false;
      if (w.shells.some((s) => s.owner === f.id)) shotAt = w.t;
      w.events = w.events.filter((e) => e !== 'aim' || aimAt < 0);
    }
    assert(aimAt > 0 && shotAt - aimAt >= TK.SCOUT_AIM_T - 0.03 && shotAt - aimAt < TK.SCOUT_AIM_T + 0.15 && still, `the shot is announced ${(shotAt - aimAt).toFixed(2)} s ahead (SCOUT_AIM_T ${TK.SCOUT_AIM_T}) and the scout holds still`);
    assert(TK.SPEC.scout.turn === TK.SCOUT_TURN && TK.SCOUT_TURN < 2.6, 'slow turret');
    const close = (d0: number, seed: number) => { // it never closes in: distance after the first second, over 25 s
      const g = mk({ 6: '..P........f' }), s = find(g, 'scout'), pl = me(g), r = rng(seed); quiet(s); s.x = 100 + d0; s.y = 260; pl.x = 100; pl.y = 260; let minD = 1e9, d1 = 0;
      for (let i = 0; i < 25 * 60; i++) { pl.x = 100; pl.y = 260; TK.step(g, 1 / 60, {}, r); const d = Math.hypot(s.x - pl.x, s.y - pl.y); if (i === 60) d1 = d; if (i >= 60) minD = Math.min(minD, d); }
      return { minD, d1 };
    };
    const near = close(90, 1);
    assert(near.d1 > TK.SCOUT_KEEP - 25, 'too close: it backs off (' + near.d1.toFixed(0) + ' px after 1 s)');
    for (let seed = 1; seed <= 4; seed++) { const c = close(250, seed); assert(c.minD > TK.SCOUT_KEEP - 60, `seed ${seed}: it never rushes the foe (closest ${c.minD.toFixed(0)} px, keep ${TK.SCOUT_KEEP})`); }
  }

  { // 4. the blast-your-way mission (level 26): chambers behind crates
    const n = 25, m = TK.missionMap(n), p = m.join('').indexOf('P');
    assert(TK.BREAKOUT_AT === TK.normalOf(n) && TK.missionMap(n) === TK.BREAKOUT && TK.missionSize(n) === 'normal' && TK.CAMPAIGN_LEN === 30 && !TK.isBossMission(n), 'level 26 is the hand-built mission');
    assert(m.length === TK.ROWS && m.every((r) => r.length === TK.COLS) && m.join('').split('P').length === 2 && m.join('').split('Q').length === 2 && TK.enemyCount(m) >= 6, 'rectangle, one P and Q, at least 6 foes');
    const seenClosed = flood(m, false, p % TK.COLS, Math.floor(p / TK.COLS)), seenOpen = flood(m, true, p % TK.COLS, Math.floor(p / TK.COLS));
    const foes = [...m.join('')].map((c, i) => [c, i] as const).filter(([c]) => TK.KIND_OF[c]);
    assert(foes.length === TK.enemyCount(m) && foes.every(([, i]) => !seenClosed.has(i)), 'no foe can be reached on foot while the crates stand');
    assert(foes.every(([, i]) => seenOpen.has(i)), 'control: with the crates open every foe can be reached');
    assert(m.join('').split('c').length > 8 && m.join('').split('#').length > 20, 'crate plugs and unbreakable chamber walls');
    const w = TK.newWorld(n, ['me']), mid1 = flood(w.grid, false, 2, 6);
    assert(w.tanks.filter((t) => t.team === 'e').length === foes.length && !mid1.has(3 * TK.COLS + 9), 'the world matches');
    // one mine on the first crate plug opens the way to the middle chamber, not to the right one
    w.mines.push({ id: w.seq++, x: 5 * TK.T + 20, y: 6 * TK.T + 20, owner: me(w).id, team: 'p', t: 11 }); for (const t of w.tanks) quiet(t); run(w, 2);
    const after = flood(w.grid, false, 2, 6);
    assert(after.has(3 * TK.COLS + 9) && !after.has(2 * TK.COLS + 17), 'a mine opens the middle chamber, the right one stays shut');
    assert.notDeepEqual(TK.missionMap(26), TK.missionMap(25), 'the neighbours are still generated');
  }

  { // 5. boss against walls (the garage boss skin follows the same rules: it is decided by skinOf)
    const push = (rows: Record<number, string>, skin: TK.Kind | undefined, mx: number, secs: number, x: number, y = 260) => {
      const w = mk(rows, skin), t = me(w); t.x = x; t.y = y; const log: Record<string, number> = {}; let at = -1;
      for (let i = 0; i < secs * 60; i++) { t.x = Math.min(t.x, x + 40) ; TK.step(w, 1 / 60, { me: { ...idle, mx } }, mid); for (const e of w.events) log[e] = (log[e] ?? 0) + 1; w.events = []; if (at < 0 && (log.crush || log.blockbreak)) at = w.t; }
      return { w, log, at };
    };
    const crate = push({ 6: '..P.c' }, 'boss', 1, 3, 160 - TK.BOSS_R - 0.5);
    assert(crate.log.crush === 1 && crate.w.grid[6][4] === '.' && crate.at >= TK.CRATE_HP - 0.1 && crate.at < TK.CRATE_HP + 0.35, `a crate gives way after ~${TK.CRATE_HP} s of pushing (${crate.at.toFixed(2)} s)`);
    const half = push({ 6: '..P.c' }, 'boss', 1, 0.8, 160 - TK.BOSS_R - 0.5);
    assert(half.w.grid[6][4] === 'c' && !half.log.crush && TK.wallWear(half.w, 4, 6) > 0.4 && TK.wallWear(half.w, 4, 6) < 0.9, 'control: not through yet after 0.8 s, but worn (' + TK.wallWear(half.w, 4, 6).toFixed(2) + ')');
    assert(push({ 6: '..P.c' }, undefined, 1, 3, 160 - TK.TANK_R - 0.5).w.grid[6][4] === 'c', 'control: a normal tank pushing does nothing');
    assert(push({ 6: '..P.c' }, 'boss', 0, 3, 160 - TK.BOSS_R - 0.5).w.grid[6][4] === 'c', 'control: a boss standing next to it does nothing');
    const blk = push({ 6: '..P.#' }, 'boss', 1, 20, 160 - TK.BOSS_R - 0.5);
    const full = TK.BLOCK_HP / TK.BOSS_PUSH_BLOCK;
    assert(blk.log.crack === Math.floor(TK.BLOCK_HP / TK.BLOCK_STAGE) - 1 && blk.log.blockbreak === 1 && blk.w.grid[6][4] === '.' && blk.at > full - 0.3 && blk.at < full + 0.5, `a tin block cracks ${blk.log.crack}x and breaks after ~${full} s (${blk.at.toFixed(1)} s)`);
    const part = push({ 6: '..P.#' }, 'boss', 1, 5, 160 - TK.BOSS_R - 0.5);
    assert(part.w.grid[6][4] === '#' && part.log.crack === 1 && !part.log.blockbreak && TK.wallWear(part.w, 4, 6) > 0.25, 'control: after 5 s: one crack, still standing');
    assert(push({ 6: '..P.#' }, undefined, 1, 20, 160 - TK.TANK_R - 0.5).w.grid[6][4] === '#', 'control: nobody else wears blocks down');
    const frame = push({ 6: '#.P' }, 'boss', -1, 25, 40 + TK.BOSS_R + 0.5);
    assert(frame.w.grid[6][0] === '#' && !frame.log.crack && !frame.log.blockbreak, 'the outer frame stays unbreakable');
    // heavy shells
    const hv = (heavy: boolean, ch: string) => { const w = mk({ 6: '..P.......' + ch }); const s = shell(w, 380, 260, 200, 0, heavy); s.b = 0; run(w, 6); return w; };
    const wc = hv(true, 'c');
    assert(wc.grid[6][10] === '.' && wc.shells.length === 0 && wc.events.includes('crush'), 'a heavy shell breaks a crate on impact');
    const wn = hv(false, 'c'); assert(wn.grid[6][10] === 'c' && wn.shells.length === 0, 'control: a normal shell does not');
    const wb = mk({ 6: '..P.......#' }), cracks: number[] = []; let broke = -1;
    for (let k = 1; k <= TK.BLOCK_HP / TK.BOSS_SHELL_BLOCK; k++) { shell(wb, 380, 260, 200, 0, true); run(wb, 6); cracks.push(count(wb, 'crack')); if (broke < 0 && wb.events.includes('blockbreak')) broke = k; if (k === 7) assert(wb.grid[6][10] === '#', 'still standing after 7 shells'); }
    assert(broke === TK.BLOCK_HP / TK.BOSS_SHELL_BLOCK && wb.grid[6][10] === '.' && cracks[cracks.length - 1] === 3 && cracks[0] === 0 && cracks[1] === 1, 'heavy shells crack a block and break it at the last one (cracks ' + cracks + ')');
    assert(wb.debris.some((d) => d.k === 'wood') && !wb.debris.some((d) => d.k === 'crate') && wc.debris.some((d) => d.k === 'crate') && !wc.debris.some((d) => d.k === 'wood'), 'a broken block leaves wood splinters, a crate cardboard scraps');
    const wl = mk({ 6: '..P.......#' }); for (let k = 0; k < 12; k++) { shell(wl, 380, 260, 200, 0, false); run(wl, 6); } assert(wl.grid[6][10] === '#' && !wl.events.includes('crack'), 'control: normal shells leave blocks alone');
    const wf = mk({ 6: '#.P' }); for (let k = 0; k < 14; k++) { shell(wf, 60, 260, -200, 0, true); run(wf, 6); } assert(wf.grid[6][0] === '#' && !wf.events.includes('blockbreak'), 'the frame survives heavy shells');
    // the AI boss, walled off from its foe, grinds through
    const ai = (ch: string) => { const rows: Record<number, string> = {}; for (let y = 0; y < TK.ROWS; y++) rows[y] = '....' + ch + '..............'; rows[6] = '.B..' + ch + '.P'; const w = mk(rows), b = find(w, 'boss'); b.cool = 1e9; b.mineCool = 1e9; b.hp = 99; me(w).x = 300; me(w).y = 260; let log: Record<string, number> = {};
      for (let i = 0; i < 16 * 60; i++) { me(w).x = 300; me(w).y = 260; TK.step(w, 1 / 60, {}, mid); for (const e of w.events) log[e] = (log[e] ?? 0) + 1; w.events = []; } return { w, log }; };
    const ac = ai('c'), ab = ai('#');
    assert(ac.log.crush >= 1 && ac.w.grid.flat().filter((c) => c === 'c').length < TK.ROWS, 'the AI boss crushes its way through a crate wall');
    assert(ab.log.crack >= 1 && !ab.log.blockbreak && ab.w.grid.flat().filter((c) => c === '#').length === TK.ROWS, 'a block wall: cracks, but 16 s are not enough to break through');
  }
  console.log('2.47 checks passed: phantom skin, dozer stun and defusing, scout, blast-your-way mission, boss against walls');
}

// Ranks (2.49): week/day keys in Zurich time, which settings count for a board, the plausibility limits per board
{
  const { weekKey, dayKey, boardFor, BOARDS, LIMITS } = await import('../src/games/ranks.ts');
  const { DEFAULT_MODS } = await import('../src/games/snake.ts');
  const { POINTS, speed, H, HIDDEN } = await import('../src/games/tetris.ts');
  const { LEVELS } = await import('../src/games/minesweeper.ts');
  const { CAMPAIGN_LEN } = await import('../src/games/tanks.ts');
  assert.equal(weekKey(new Date('2026-11-29T23:30:00Z')), '2026-W49'); // Monday 00:30 in Zurich
  assert.equal(weekKey(new Date('2026-11-29T22:30:00Z')), '2026-W48'); // Sunday 23:30 in Zurich
  assert.equal(weekKey(new Date('2027-01-01T12:00:00Z')), '2026-W53');
  assert.equal(weekKey(new Date('2026-06-30T22:30:00Z')), '2026-W27'); // summer time (UTC+2): already Wednesday 1 July
  assert.equal(dayKey(new Date('2026-12-01T23:30:00Z')), '2026-12-02');
  assert.equal(dayKey(new Date('2026-12-01T22:30:00Z')), '2026-12-01');
  assert.equal(boardFor('tetris', { bots: 1, level: 1 }), null);
  assert.equal(boardFor('tetris', { bots: 0, level: 5 }), null);
  assert.equal(boardFor('tetris', { bots: 0, level: 1 }), 'tetris');
  assert.equal(boardFor('ms', { level: 'custom' }), null);
  assert.equal(boardFor('ms', { level: 'hard' }), 'ms-hard');
  assert.equal(boardFor('minesweeper', { level: 'easy', campaign: true }), null);
  assert.equal(boardFor('minesweeper', { level: 'easy', mode: 'arcade' }), null);
  assert.equal(boardFor('snake', { mods: { ...DEFAULT_MODS } }), 'snake');
  assert.equal(boardFor('snake', { mods: { ...DEFAULT_MODS, walls: true } }), null);
  assert.equal(boardFor('snake', { daily: true, mods: { ...DEFAULT_MODS, walls: true } }), 'snake-daily');
  assert.equal(boardFor('memory', { mode: 'solo', size: 16, diff: 'hard' }), 'memory-16-hard');
  assert.equal(boardFor('memory', { mode: 'versus', size: 16, diff: 'hard' }), null);
  assert.equal(boardFor('memory', { mode: 'solo', size: 10, diff: 'hard' }), null);
  assert.equal(boardFor('tanks', { mode: 'rush' }), 'tanks-rush');
  assert.equal(boardFor('tanks', { mode: 'endless' }), 'tanks-endless');
  assert.equal(boardFor('tanks', { mode: 'coop' }), null);
  assert.equal(boardFor('words', { mode: 'daily' }), 'words-daily');
  assert.equal(boardFor('roulette', {}), null);
  // every board id boardFor can return has limits, and the sort direction matches the unit
  for (const id of Object.keys(LIMITS)) assert.ok(BOARDS[id] && LIMITS[id].maxPerSec > 0 && LIMITS[id].maxScore >= LIMITS[id].minScore, id);
  for (const lv of Object.keys(LEVELS)) assert.ok(BOARDS[`ms-${lv}`].sort === 'asc' && LIMITS[`ms-${lv}`].timed);
  assert.equal(Object.keys(BOARDS).filter((k) => k.startsWith('memory-')).length, 12);
  // limits follow from the engine constants: a change to them has to change the seeds in 003_ranks.sql too
  assert.equal(speed(16), 60); assert.ok(speed(15) > 60); // gravity is at its fastest from level 16 on
  assert.equal(LIMITS.tetris.maxPerSec, 6 * Math.ceil(2 * (H + HIDDEN) + 16 * (0.4 * (POINTS[4] / 4) + 0.4 * 50 * 33))); // 71304
  assert.equal(LIMITS.tetris.maxPerSec, 71304);
  assert.deepEqual([LIMITS.g2048.maxPerSec, LIMITS.g2048.maxScore], [768, 4194272]);
  assert.deepEqual([LIMITS.snake.maxPerSec, LIMITS.snake.maxScore, LIMITS['snake-daily'].maxPerSec, LIMITS['snake-daily'].maxScore], [80, 1070, 152, 3820]);
  assert.deepEqual([LIMITS.crossy.maxPerSec, LIMITS.crossy.maxScore], [10, 36000]);
  assert.deepEqual(['easy', 'medium', 'hard'].map((l) => LIMITS[`ms-${l}`].minSecs), [3, 15, 40]);
  assert.equal(LIMITS['memory-36-normal'].maxScore, 1296); assert.equal(LIMITS['memory-36-normal'].minScore, 18);
  assert.equal(LIMITS['tanks-campaign'].maxScore, CAMPAIGN_LEN);
  assert.equal(LIMITS['words-daily'].maxScore, 6);
  // the seeds in the migration are the same numbers (so the SQL and the engines cannot drift apart)
  const { readFileSync } = await import('node:fs');
  const sql = ['003_ranks', '038_tanks_endless'].map((f) => readFileSync(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')).join('\n');
  const seeds = [...sql.matchAll(/^\s*\('([a-z0-9-]+)', '(asc|desc)', (true|false), (\d+), (\d+), ([\d.]+), (\d+), (true|false)\)/gm)];
  assert.equal(seeds.length, Object.keys(BOARDS).length, 'one seed row per board');
  for (const [, id, sort, timed, minSecs, minScore, perSec, maxScore, daily] of seeds) {
    const l = LIMITS[id];
    assert.deepEqual([sort, timed === 'true', +minSecs, +minScore, +perSec, +maxScore, daily === 'true'], [BOARDS[id].sort, l.timed, l.minSecs, l.minScore, l.maxPerSec, l.maxScore, l.daily], 'seed ' + id);
  }
  console.log('ranks checks passed: week/day keys, board settings, limits and seeds');
}

// replay: Roundtrip, Grössenlimit, kaputte Daten, Recorder
{
  const RP = await import('../src/games/replay.ts');
  const rec = RP.recorder('1.0.0', 'tetris', 42);
  rec.push(1, 3); rec.push(1, 4); rec.push(9, 7);
  const r = rec.done(20);
  assert.deepEqual(await RP.decode(await RP.encode(r)), r, 'roundtrip');
  assert.throws(() => rec.push(5, 1), 'tick sinkt');
  let t = 0;
  const big = { ...r, ticks: 1e9, inputs: Array.from({ length: 200000 }, () => [(t += 1 + Math.floor(Math.random() * 1e3)), Math.floor(Math.random() * 1e6)] as [number, number]) };
  await assert.rejects(RP.encode(big), 'zu gross');
  await assert.rejects(RP.decode(new Uint8Array([1, 2, 3, 4, 5])), 'kaputt');
  await assert.rejects(RP.decode(new Uint8Array(RP.MAX_REPLAY + 1)), 'Eingabe zu gross');
  await assert.rejects(RP.decode(await RP.encode({ ...r, inputs: [[5, 1], [2, 1]] })), 'tick absteigend');
  await assert.rejects(RP.decode(await RP.encode({ ...r, ticks: 3 })), 'tick > ticks');
  await assert.rejects(RP.decode(await RP.encode({ ...r, seed: 1.5 })), 'seed');
  console.log('replay checks passed');
}

// replay play() (2.2): 2048, Snake, Memory, Minesweeper. Die Läufe entstehen mit einem Bot, der die Engine in der Reihenfolge der Seite treibt
{
  const RP = await import('../src/games/replay.ts');
  const { rng } = await import('../src/lib/daily.ts');
  const G = await import('../src/games/replay/g2048.ts');
  const SN = await import('../src/games/replay/snake.ts');
  const ME = await import('../src/games/replay/memory.ts');
  const MI = await import('../src/games/replay/minesweeper.ts');
  const { playReplay } = await import('../src/games/replay/index.ts');
  const E48 = await import('../src/games/g2048.ts');
  const ESN = await import('../src/games/snake.ts');
  const EME = await import('../src/games/memory.ts');
  const EMS = await import('../src/games/minesweeper.ts');
  type Rp = import('../src/games/replay.ts').Replay;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  /** Prüft: play() gibt den Score des Bots, ein geänderter Zug, ein falscher Seed und ein kaputter Tick ändern das Ergebnis, und die Datei übersteht encode/decode. */
  async function check(name: string, r: Rp, score: number, play: (r: Rp) => ReturnType<typeof G.play>, bad: (r: Rp) => Rp) {
    const res = play(r);
    assert.ok(res.ok, name + ' ok: ' + res.reason);
    assert.equal(res.score, score, name + ' score');
    assert.equal(res.ticks, r.ticks, name + ' ticks');
    assert.ok(same(play(r), res), name + ' deterministisch');
    const t = play(bad(r));
    assert.ok(!t.ok || !same(t, res), name + ' manipulierter Zug');
    const w = play({ ...r, seed: r.seed + 1 });
    assert.ok(!w.ok || !same(w, res), name + ' falscher Seed');
    assert.ok(same(play(await RP.decode(await RP.encode(r))), res), name + ' Roundtrip');
  }
  const setIn = (r: Rp, k: number, code: number): Rp => ({ ...r, inputs: r.inputs.map((x, j) => (j === k ? [x[0], code] : x)) as Rp['inputs'] });

  // 2048: Bot probiert die Richtungen reihum, bis eine etwas bewegt
  {
    const seed = 12345, rnd = rng(seed), rec = RP.recorder('t', 'g2048', seed);
    let tiles = E48.newBoard(rnd), score = 0, k = 0;
    for (; k < 400 && E48.canMove(tiles); k++) {
      for (let j = 0; j < 4; j++) {
        const c = (k + j) % 4, s = E48.slide(tiles, G.DIRS[c]);
        if (!s.moved) continue;
        rec.push(k, c); tiles = E48.spawn(s.tiles, rnd); score += s.gained;
        break;
      }
    }
    const r = rec.done(k);
    assert.ok(score > 100 && k > 100, '2048 Bot spielt');
    await check('2048', r, score, G.play, (x) => setIn(x, 7, (x.inputs[7][1] + 1) % 4));
    assert.ok(!G.play({ ...r, board: 'tetris' }).ok, '2048 falsches Brett');
    assert.ok(!G.play({ ...r, inputs: [...r.inputs.slice(0, 5), [5, 9], ...r.inputs.slice(6)] }).ok, '2048 unbekannter Code');
    const hit = G.play({ ...r, checks: [[10, 0]] });
    assert.equal(hit.hashes.length, 2, '2048 Prüfwerte bei Check-Tick und Ende');
  }

  // Snake: Bot läuft zum nächsten Apfel und weicht Körper und Rand aus; Tagesbrett mit Tageszahl
  const snakeRun = (board: 'snake' | 'snake-daily', seed: number, day?: number): [Rp, number] => {
    const rand = rng(seed), rec = RP.recorder('t', board, seed);
    const s = ESN.newSnake(board === 'snake' ? ESN.DEFAULT_MODS : ESN.dailyMods(rng(day! * 13 + 1)), rand);
    let t = 0;
    for (; t < 500 && s.alive; t++) {
      const h = s.body[0], a = s.apples.find((p) => p.kind !== 'poison') ?? s.apples[0];
      const ok = (d: ESN.Dir) => {
        const q = { x: h.x + ESN.DIRS[d].x, y: h.y + ESN.DIRS[d].y };
        return d !== ESN.OPPOSITE[s.dir] && q.x >= 0 && q.y >= 0 && q.x < s.n && q.y < s.n && !s.body.some((b) => b.x === q.x && b.y === q.y) && !s.walls.some((b) => b.x === q.x && b.y === q.y);
      };
      const dist = (d: ESN.Dir) => Math.abs(h.x + ESN.DIRS[d].x - a.x) + Math.abs(h.y + ESN.DIRS[d].y - a.y);
      const opts = SN.DIRS.filter(ok).sort((p, q) => dist(p) - dist(q));
      const d = opts.includes(s.dir) && dist(s.dir) <= dist(opts[0]) ? s.dir : opts[0] ?? s.dir;
      if (d !== s.dir) rec.push(t, SN.DIRS.indexOf(d));
      ESN.step(s, d, rand);
    }
    return [rec.done(t), s.points];
  };
  {
    const [r, score] = snakeRun('snake', 777);
    assert.ok(score >= 3 && r.ticks > 40 && r.inputs.length > 5, 'Snake Bot spielt: ' + score);
    await check('snake', r, score, SN.play, (x) => setIn(x, 3, (x.inputs[3][1] + 1) % 4));
    const [d, ds] = snakeRun('snake-daily', 4242, 20261201);
    assert.ok(d.inputs.length > 3);
    await check('snake-daily', d, ds, (x) => SN.play(x, 20261201), (x) => setIn(x, 2, (x.inputs[2][1] + 2) % 4));
    assert.ok(!SN.play(d).ok, 'Tagesbrett ohne Tag');
    assert.ok(!same(SN.play(d, 20261202), SN.play(d, 20261201)), 'anderer Tag gibt andere Mods');
    assert.ok(!SN.play({ ...r, ticks: r.ticks + 5 }).ok, 'Snake: tot vor Ende');
    assert.ok(!SN.play({ ...r, ticks: r.inputs.at(-1)![0] }).ok, 'Snake: Eingabe nach Ende');
  }

  // Memory: Bot merkt sich, was er sieht, und spielt jeden Zug mit einem bekannten Paar, sonst mit der nächsten unbekannten Karte
  const memRun = (board: string, seed: number): [Rp, number] => {
    const n = +board.split('-')[1], faces = EME.deal(n / 2, 'symbols', rng(seed)), rec = RP.recorder('t', board as Rp['board'], seed);
    const seen = new Map<number, number>(), done = new Set<number>();
    let flips = 0, turns = 0;
    const flip = (i: number) => { rec.push(flips++, i); seen.set(i, faces[i]); };
    while (done.size < n) {
      const pair = [...seen].find(([i, f]) => !done.has(i) && [...seen].some(([j, g]) => j !== i && g === f && !done.has(j)));
      let a: number, b: number;
      if (pair) { a = pair[0]; flip(a); b = [...seen].find(([j, g]) => j !== a && g === pair[1] && !done.has(j))![0]; flip(b); }
      else {
        a = faces.findIndex((_, i) => !done.has(i) && !seen.has(i)); flip(a);
        const m = [...seen].find(([j, g]) => j !== a && g === faces[a] && !done.has(j));
        b = m ? m[0] : faces.findIndex((_, i) => i !== a && !done.has(i) && !seen.has(i));
        flip(b);
      }
      turns++;
      if (faces[a] === faces[b]) { done.add(a); done.add(b); }
    }
    return [rec.done(flips), turns];
  };
  for (const [board, seed] of [['memory-16-normal', 99], ['memory-36-hard', 5]] as const) {
    const [r, turns] = memRun(board, seed);
    assert.ok(turns >= r.ticks / 2 - 0.5 && turns < (+board.split('-')[1]) ** 2, board + ' Bot spielt');
    await check(board, r, turns, ME.play, (x) => setIn(x, x.inputs.length - 1, x.inputs[0][1])); // letzte Karte durch eine schon gespielte ersetzt
    assert.ok(!ME.play({ ...r, ticks: r.ticks - 2, inputs: r.inputs.slice(0, -2) }).ok, board + ' unfertig');
    assert.ok(!ME.play({ ...r, board: 'memory-10-easy' }).ok, 'unbekannte Grösse');
  }

  // Minesweeper: Bot mit Löser; Aktionen mit 350 ms Abstand. Seed suchen, den er gewinnt (der Server-Seed ist beliebig).
  const msRun = (board: 'ms-easy' | 'ms-medium' | 'ms-hard', seed: number, portrait: boolean): [Rp, number] | null => {
    const lv = board.slice(3) as keyof typeof EMS.LEVELS, [w0, h0, m] = EMS.LEVELS[lv];
    const [w, h] = portrait ? [h0, w0] : [w0, h0];
    const ms = EMS.newGame(w, h, m), rand = rng(seed), guess = rng(seed ^ 0x5bd1e995), rec = RP.recorder('t', board, seed);
    let t = 0;
    if (portrait) rec.push(0, MI.MS_PORTRAIT);
    const act = (i: number, a: number) => { rec.push(t, i * 4 + a); t += 350; };
    const first = Math.floor(w / 2) + Math.floor(h / 2) * w;
    act(first, MI.MS_OPEN); EMS.open(ms, first, undefined, rand);
    for (let g = 0; g < 2000 && ms.state === 'play'; g++) {
      const known = EMS.deduce(ms);
      const mine = [...known].find(([i, v]) => v === 'm' && !ms.cells[i].flag && !ms.cells[i].open);
      if (mine) { act(mine[0], MI.MS_FLAG); EMS.flag(ms, mine[0]); continue; }
      const ch = ms.cells.findIndex((c, i) => c.open && c.n && EMS.neighbours(ms, i).some((j) => !ms.cells[j].open && !ms.cells[j].flag) && EMS.neighbours(ms, i).filter((j) => ms.cells[j].flag).length === c.n);
      if (ch >= 0) { act(ch, MI.MS_CHORD); EMS.chord(ms, ch); continue; }
      let safe = [...known].find(([i, v]) => v === 's' && !ms.cells[i].open && !ms.cells[i].flag)?.[0];
      if (safe === undefined) { const hid = ms.cells.map((_, i) => i).filter((i) => !ms.cells[i].open && !ms.cells[i].flag); safe = hid[Math.floor(guess() * hid.length)]; }
      act(safe, MI.MS_OPEN); EMS.open(ms, safe, undefined, rand);
    }
    if (ms.state !== 'won') return null;
    return [rec.done(t - 350), Math.floor((t - 350) / 1000)];
  };
  for (const [board, portrait] of [['ms-easy', false], ['ms-easy', true], ['ms-medium', false], ['ms-hard', true]] as const) {
    let found: [Rp, number] | null = null;
    for (let seed = 1; seed < 400 && !found; seed++) found = msRun(board, seed, portrait);
    assert.ok(found, board + ' Bot gewinnt irgendwo');
    const [r, secs] = found!;
    const nf = r.inputs.filter((x) => (x[1] & 3) === MI.MS_FLAG).length, nc = r.inputs.filter((x) => (x[1] & 3) === MI.MS_CHORD).length;
    assert.ok(nf > 0, board + ' Flaggen vorhanden ' + nc);
    await check(board + (portrait ? ' hochkant' : ''), r, secs, MI.play, (x) => setIn(x, 1 + (portrait ? 1 : 0), x.inputs[1 + (portrait ? 1 : 0)][1] ^ 4));
    assert.ok(!MI.play({ ...r, inputs: r.inputs.slice(0, -1), ticks: r.inputs.at(-2)![0] }).ok, board + ' nicht gelöst');
    assert.ok(!MI.play({ ...r, inputs: [...r.inputs, [r.ticks + 1, 0]], ticks: r.ticks + 1 }).ok, board + ' Eingabe nach Sieg');
    if (board === 'ms-hard') assert.ok(!MI.play({ ...r, inputs: r.inputs.slice(1) }).ok, 'hard hochkant ohne Kennung ist ein anderes Brett');
  }
  assert.ok(!MI.play({ v: 't', board: 'ms-easy', seed: 1, ticks: 0, inputs: [] }).ok, 'leerer Lauf');

  // Tetris: Skript aus Zufallseingaben (fester Seed) fährt tick() bis zum Ende, aufgezeichnet wie die Seite es tut
  const TE = await import('../src/games/tetris.ts');
  const TR = await import('../src/games/replay/tetris.ts');
  const tetrisRun = (seed: number): [Rp, number] => {
    const rnd = rng(seed ^ 77), rec = RP.recorder('t', 'tetris', seed), g = TE.newGame(seed, 1), c = TE.newCtl();
    let n = 0;
    for (; n < 20000 && !g.over; n++) {
      const ins: import('../src/games/tetris.ts').Input[] = [];
      const x = rnd();
      if (n % 12 === 0) ins.push({ k: x < 0.5 ? 'left' : 'right', touch: x < 0.1 });
      if (n % 12 === 3) ins.push({ k: x < 0.5 ? 'cw' : 'ccw' });
      if (n % 12 === 4) ins.push({ k: 'left', up: true }, { k: 'right', up: true });
      if (n % 12 === 5 && x < 0.2) ins.push({ k: 'hold' });
      if (n % 12 === 6) ins.push({ k: 'down' });
      if (n % 12 === 7) ins.push({ k: 'down', up: true });
      if (n % 12 === 9) ins.push({ k: 'drop' });
      for (const i of ins) rec.push(n, ['left', 'right', 'down', 'cw', 'ccw', 'drop', 'hold'].indexOf(i.k) + (i.up ? 8 : 0) + (i.touch ? 16 : 0));
      TE.tick(g, c, ins);
    }
    assert.ok(g.over, 'Tetris Bot endet');
    return [rec.done(n), g.score];
  };
  {
    const [r, score] = tetrisRun(31337);
    assert.ok(score > 20 && r.inputs.length > 30, 'Tetris Bot spielt: ' + score);
    const fi = r.inputs.findIndex((x) => x[1] === 5);
    await check('tetris', r, score, TR.play, (x) => setIn(x, fi, 0));
    assert.ok(!same(TR.play({ ...r, inputs: r.inputs.map((x) => [x[0] + 1, x[1]]) as Rp['inputs'] }), TR.play(r)), 'Tetris verschobener Tick');
    assert.ok(!TR.play({ ...r, ticks: r.ticks - 1 }).ok, 'Tetris nicht beendet');
    assert.ok(!TR.play({ ...r, ticks: r.ticks + 3 }).ok, 'Tetris tot vor Ende');
    assert.ok(!TR.play({ ...r, inputs: [...r.inputs, [r.ticks, 0]], ticks: r.ticks + 1 }).ok, 'Tetris Eingabe nach Ende');
    for (const bad of [7, 15, 32, -1, 0.5]) assert.ok(!TR.play({ ...r, inputs: [[0, bad], ...r.inputs] }).ok, 'Tetris ungültiger Code ' + bad);
    assert.ok(!TR.play({ ...r, board: 'crossy' }).ok, 'Tetris falsches Brett');
    assert.equal(TR.play({ ...r, checks: [[10, 0]] }).hashes.length, 2, 'Tetris Prüfwerte');
    assert.ok(same(playReplay(r), TR.play(r)), 'Dispatcher Tetris');
  }

  // Crossy: Skript hüpft nach oben mit Seitenschritten (fester Seed) bis zum Tod; zweiter Lauf zahlt aus
  const CE = await import('../src/games/crossy.ts');
  const CR = await import('../src/games/replay/crossy.ts');
  const crossyRun = (seed: number, cashAt: number): [Rp, number] => {
    const rnd = rng(seed ^ 99), rec = RP.recorder('t', 'crossy', seed), run = CE.newRun(rng(seed));
    run.phase = 'play';
    let n = 0, ended = false;
    for (; n < 30000 && !ended; n++) {
      const ins: import('../src/games/crossy.ts').CInput[] = [];
      if (n % 10 === 0) { const x = rnd(); ins.push(x < 0.7 ? 'up' : x < 0.85 ? 'left' : 'right'); }
      if (cashAt && run.score >= cashAt && run.hop === 1) ins.push('cash');
      for (const i of ins) rec.push(n, i === 'cash' ? 4 : ['up', 'down', 'left', 'right'].indexOf(i));
      CE.tick(run, ins, (e) => { if (e.k === 'end') ended = true; });
    }
    assert.ok(ended, 'Crossy Bot endet');
    return [rec.done(n), run.score];
  };
  {
    const [r, score] = crossyRun(4711, 0);
    assert.ok(score >= 3 && r.inputs.length > 10, 'Crossy Bot spielt: ' + score);
    await check('crossy', r, score, CR.play, (x) => setIn(x, 2, (x.inputs[2][1] + 2) % 4));
    assert.ok(!CR.play({ ...r, ticks: r.ticks - 1 }).ok, 'Crossy nicht beendet');
    assert.ok(!CR.play({ ...r, ticks: r.ticks + 3 }).ok, 'Crossy tot vor Ende');
    assert.ok(!CR.play({ ...r, inputs: [...r.inputs, [r.ticks, 0]], ticks: r.ticks + 1 }).ok, 'Crossy Eingabe nach Ende');
    for (const bad of [5, -1, 0.5]) assert.ok(!CR.play({ ...r, inputs: [[0, bad], ...r.inputs] }).ok, 'Crossy ungültiger Code ' + bad);
    assert.ok(!CR.play({ ...r, board: 'tetris' }).ok, 'Crossy falsches Brett');
    assert.equal(CR.play({ ...r, checks: [[10, 0]] }).hashes.length, 2, 'Crossy Prüfwerte');
    assert.ok(same(playReplay(r), CR.play(r)), 'Dispatcher Crossy');
    const [c, cs] = crossyRun(4711, 3);
    assert.ok(c.inputs.at(-1)![1] === 4 && cs >= 3, 'Crossy Auszahlung aufgezeichnet');
    const cres = CR.play(c);
    assert.ok(cres.ok && cres.score === cs, 'Crossy Auszahlung ok');
    assert.ok(!CR.play({ ...c, inputs: c.inputs.slice(0, -1) }).ok, 'Crossy ohne Auszahlung nicht beendet');
    assert.ok(!same(CR.play(setIn(c, 1, (c.inputs[1][1] + 1) % 4)), cres), 'Crossy Auszahlung manipulierter Zug');
    assert.ok(same(CR.play(await RP.decode(await RP.encode(c))), cres), 'Crossy Auszahlung Roundtrip');
  }

  // echte Browser-Läufe: tests/replays/*.json = { replay, score, day? }
  {
    const { readdirSync, readFileSync, existsSync } = await import('node:fs');
    const dir = new URL('./replays/', import.meta.url);
    const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : [];
    for (const f of files) {
      const fx = JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as { replay: Rp; score: number; day?: number };
      const res = playReplay(fx.replay, fx.day);
      assert.ok(res.ok, f + ': ' + res.reason);
      assert.equal(res.score, fx.score, f + ' Score');
    }
    console.log('replay fixtures:', files.length);
  }
  // forged codes: fractional memory index (faces[0.5] === faces[1.5] === undefined) and negative minesweeper cell
  const forged = { v: 't', board: 'memory-12-normal' as const, seed: 1, ticks: 12, inputs: Array.from({ length: 12 }, (_, k) => [k, 0.5 + k] as [number, number]) };
  await assert.rejects(RP.decode(await RP.encode(forged)), 'decode lehnt Bruchzahl-Codes ab');
  assert.equal(playReplay({ v: 't', board: 'ms-easy', seed: 1, ticks: 1, inputs: [[0, -3]] }).ok, false, 'negativer Code: Urteil statt Exception');
  console.log('replay play() checks passed: 2048, snake, memory, minesweeper, tetris, crossy');
}

// Fester Zeitschritt: dieselben Eingaben mit ms-Zeitstempeln ergeben bei jeder Aufrufrate dieselbe Tick-Folge
import { fixedStep, TICK_MS } from '../src/games/fixedStep.ts';
import * as FT from '../src/games/tetris.ts';
import { newRun as crNewRun, tick as crTick, type CInput, type Run as CrRun } from '../src/games/crossy.ts';
{
  /** Fährt fixedStep mit Aufrufrate hz über ms Millisekunden; Eingaben werden gepusht, sobald ihre Zeit erreicht ist. */
  function drive<I>(script: { at: number; i: I }[], tick: (ins: I[], n: number) => void, hz: number, ms: number) {
    const fs = fixedStep<I>(tick);
    let k = 0;
    fs.run(0);
    for (let f = 1; f * (1000 / hz) <= ms; f++) {
      const now = f * (1000 / hz);
      while (k < script.length && script[k].at <= now) { fs.push(script[k].at, script[k].i); k++; }
      fs.run(now);
    }
    return fs;
  }
  const log = (hz: number) => { const out: string[] = []; const fs = drive([{ at: 50, i: 'a' }, { at: 333.3, i: 'b' }, { at: 333.4, i: 'c' }, { at: 9000, i: 'd' }], (ins, n) => ins.forEach((i) => out.push(n + i)), hz, 10000); return { out, n: fs.ticks }; };
  const a30 = log(30), a60 = log(60), a144 = log(144);
  assert.deepEqual(a30.out, a60.out); assert.deepEqual(a60.out, a144.out);
  assert.equal(a60.out.length, 4);
  assert.ok(Math.abs(a60.n - 600) <= 1 && Math.abs(a144.n - 600) <= 1 && Math.abs(a30.n - 600) <= 1, 'ticks über 10 s');
  // Catch-up-Grenze: nach 1 s Pause nur 3 Ticks, danach geht es regulär weiter
  { let c = 0; const fs = fixedStep(() => c++); fs.run(0); fs.run(1005); assert.equal(c, 3, "maxCatchUp"); fs.run(1005 + TICK_MS * 2.01); assert.equal(c, 5, 'kein Rückstau'); }
  // rebase: keine Aufholjagd nach Pause
  { let c = 0; const fs = fixedStep(() => c++); fs.run(0); fs.run(100); const n0 = c; fs.rebase(5000); fs.run(5000); assert.equal(c, n0, 'rebase'); const al = fs.run(5000 + TICK_MS * 1.5); assert.equal(c, n0 + 1); assert.ok(Math.abs(al - 0.5) < 1e-6, 'alpha'); }
  // Tetris
  const tScript = (seed: number) => {
    const r = rng(seed), s: { at: number; i: FT.Input }[] = [];
    let at = 200;
    while (at < 30000) {
      const x = r(), touch = r() < 0.3, ks = ['left', 'right', 'down'] as const;
      if (x < 0.45) { const k = ks[Math.floor(r() * 3)]; s.push({ at, i: { k, touch } }); s.push({ at: at + 60 + Math.floor(r() * 900), i: { k, up: true } }); }
      else if (x < 0.75) s.push({ at, i: { k: r() < 0.5 ? 'cw' : 'ccw' } });
      else if (x < 0.82) s.push({ at, i: { k: 'drop' } });
      else if (x < 0.9) s.push({ at, i: { k: 'hold' } });
      at += 100 + Math.floor(r() * 300);
    }
    return s.sort((p, q) => p.at - q.at);
  };
  const tRun = (script: { at: number; i: FT.Input }[], hz: number) => {
    const g = FT.newGame(5), c = FT.newCtl();
    drive(script, (ins) => FT.tick(g, c, ins), hz, 30000);
    return JSON.stringify([g.board, g.cur, g.score, g.lines, g.level, g.over]);
  };
  const ts = tScript(1), t30 = tRun(ts, 30);
  assert.equal(t30, tRun(ts, 60)); assert.equal(t30, tRun(ts, 144));
  assert.ok(JSON.parse(t30)[2] > 0, 'Tetris-Skript bewegt etwas');
  assert.notEqual(t30, tRun(tScript(2), 60), 'anderes Skript, anderer Zustand');
  // Tetris: Steuerung in Ticks
  {
    const g = FT.newGame(3), c = FT.newCtl(), x0 = g.cur.x;
    FT.tick(g, c, [{ k: 'left' }]); assert.equal(g.cur.x, x0 - 1, 'sofort');
    for (let i = 0; i < 8; i++) FT.tick(g, c, []);
    assert.equal(g.cur.x, x0 - 1, 'vor DAS nichts');
    FT.tick(g, c, []); assert.equal(g.cur.x, x0 - 2, 'DAS nach 9 Ticks');
    for (let i = 0; i < 3; i++) FT.tick(g, c, []);
    assert.equal(g.cur.x, x0 - 3, 'ARR alle 3 Ticks');
    FT.tick(g, c, [{ k: 'left', up: true }]);
    const g2 = FT.newGame(3), c2 = FT.newCtl(); let locks = 0;
    FT.tick(g2, c2, [{ k: 'drop' }], { lock: () => locks++ }); assert.equal(locks, 1); assert.ok(g2.score > 0);
    const g3 = FT.newGame(3), c3 = FT.newCtl(), y0 = g3.cur.y;
    for (let i = 0; i < 47; i++) FT.tick(g3, c3, []); // 800 ms = 48 Ticks bei Level 1
    assert.equal(g3.cur.y, y0, '47 Ticks: noch keine Schwerkraft');
    FT.tick(g3, c3, []); assert.equal(g3.cur.y, y0 + 1, 'Schwerkraft beim 48. Tick fällig');
  }
  // Tetris: jeder Tastendruck verzögert die laufende Seitwärts-Wiederholung neu um DAS
  {
    const g = FT.newGame(3), c = FT.newCtl(); g.cur = { k: 'T', r: 0, x: 3, y: 5 };
    FT.tick(g, c, [{ k: 'left' }]); assert.equal(g.cur.x, 2, 't1 sofort');
    for (let i = 2; i <= 12; i++) FT.tick(g, c, []);
    assert.equal(g.cur.x, 1, 'Wiederholung bei Tick 10');
    FT.tick(g, c, [{ k: 'cw' }]); // Tick 13: drehen verzögert bis Tick 22
    const x = g.cur.x;
    for (let i = 14; i <= 21; i++) { FT.tick(g, c, []); assert.equal(g.cur.x, x, 'Tick ' + i + ' keine Wiederholung'); }
    FT.tick(g, c, []); assert.equal(g.cur.x, x - 1, 'Tick 22: Wiederholung');
  }
  // Tetris: Soft-Drop-Halten (8 Ticks Halten, 3 Ticks Abstand)
  {
    const g = FT.newGame(3), c = FT.newCtl(); g.cur = { k: 'T', r: 0, x: 3, y: 2 };
    const y0 = g.cur.y;
    FT.tick(g, c, [{ k: 'down' }]); assert.equal(g.cur.y, y0 + 1, 'sofort'); assert.equal(g.score, 1);
    for (let t = 2; t <= 8; t++) { FT.tick(g, c, []); assert.equal(g.cur.y, y0 + 1, 'Tick ' + t); }
    FT.tick(g, c, []); assert.equal(g.cur.y, y0 + 2, 'Tick 9: Wiederholung');
    FT.tick(g, c, []); FT.tick(g, c, []); assert.equal(g.cur.y, y0 + 2, 'Tick 10/11: Abstand');
    FT.tick(g, c, []); assert.equal(g.cur.y, y0 + 3, 'Tick 12');
  }
  // Tetris: Touch-Halten (11 Ticks, dann alle 4)
  {
    const g = FT.newGame(3), c = FT.newCtl(); g.cur = { k: 'T', r: 0, x: 4, y: 5 };
    FT.tick(g, c, [{ k: 'left', touch: true }]); assert.equal(g.cur.x, 3);
    for (let t = 2; t <= 11; t++) { FT.tick(g, c, []); assert.equal(g.cur.x, 3, 'Tick ' + t); }
    FT.tick(g, c, []); assert.equal(g.cur.x, 2, 'Tick 12');
    for (let t = 13; t <= 15; t++) { FT.tick(g, c, []); assert.equal(g.cur.x, 2, 'Tick ' + t); }
    FT.tick(g, c, []); assert.equal(g.cur.x, 1, 'Tick 16');
    const h = FT.newGame(3), d = FT.newCtl(); h.cur = { k: 'T', r: 0, x: 3, y: 2 };
    FT.tick(h, d, [{ k: 'down', touch: true }]); assert.equal(h.cur.y, 3);
    for (let t = 2; t <= 11; t++) FT.tick(h, d, []);
    assert.equal(h.cur.y, 3, 'Touch-Soft vor Tick 12 nichts');
    FT.tick(h, d, []); assert.equal(h.cur.y, 4, 'Tick 12');
    for (let t = 13; t <= 15; t++) FT.tick(h, d, []);
    assert.equal(h.cur.y, 4); FT.tick(h, d, []); assert.equal(h.cur.y, 5, 'Tick 16');
  }
  // Crossy
  /** Sichere Welt: nur leere Wiese; alle 7. Reihe ein Fluss mit einem langen Stamm (langsam, wechselnde Richtung). */
  const safe = (r: CrRun, rivers = false) => {
    crEnsure(r.w, 160);
    for (let i = 0; i < 160; i++) {
      const river = rivers && i >= 7 && i % 7 === 0, dir = (i / 7) % 2 ? 1 : -1;
      r.w.lanes[i] = { type: river ? 'river' : 'grass', dir: river ? (dir as 1 | -1) : 1, speed: river ? 0.2 : 0, items: river ? [{ x: dir > 0 ? -3 : -1, len: 14, c: 0 }] : [], trees: [], deco: {}, decor: [], coin: null, t: 0, train: null };
    }
  };
  const cScript = (seed: number) => {
    const r = rng(seed), s: { at: number; i: CInput }[] = [];
    let k = 0;
    for (let at = 100; at < 20000; at += 300 + Math.floor(r() * 150)) {
      s.push({ at, i: ++k % 9 === 0 ? 'left' : k % 9 === 1 ? 'right' : 'up' });
      if (k % 3 === 0) s.push({ at: at + 20, i: 'up' }); // zweite Taste mitten im Hop: Warteschlange
    }
    return s;
  };
  const cRun = (script: { at: number; i: CInput }[], hz: number) => {
    const r: CrRun = crNewRun(rng(11)); safe(r, true); r.phase = 'play';
    let onLog = 0, queued = 0;
    drive(script, (ins) => { crTick(r, ins); if (r.onLog) onLog++; if (r.queued) queued++; }, hz, 20000);
    return { state: JSON.stringify([r.x, r.row, r.score, r.phase, r.cam, r.w.lanes.map((l) => l.items.map((it) => it.x))]), onLog, queued, phase: r.phase, row: r.row };
  };
  const cs = cScript(1), c30 = cRun(cs, 30), c60 = cRun(cs, 60), c144 = cRun(cs, 144);
  assert.equal(c30.state, c60.state); assert.equal(c30.state, c144.state);
  assert.equal(c60.phase, 'play', 'Ente lebt bis zum Schluss'); assert.ok(c60.row > 40, 'Reihe ' + c60.row);
  assert.ok(c60.onLog > 20, 'Baumstamm-Fahrt kam vor'); assert.ok(c60.queued > 0, 'Warteschlange kam vor');
  assert.notEqual(c30.state, cRun(cScript(2), 60).state, 'anderes Hüpf-Skript, anderer Zustand');
  // Crossy: Ereignisse
  {
    const r = crNewRun(rng(4)); safe(r);
    crTick(r, ['up']); assert.equal(r.row, 2, 'ready: Eingaben ignoriert');
    r.phase = 'play';
    // Cash-out nicht mitten im Hop, danach schon
    let ev: string[] = [];
    crTick(r, ['up'], (e) => ev.push(e.k)); assert.equal(r.row, 3); assert.ok(ev.includes('hop'));
    crTick(r, ['cash'], (e) => ev.push(e.k)); assert.equal(r.phase, 'play', 'kein Cash-out im Hop'); assert.ok(!ev.includes('end'));
    for (let i = 0; i < 6; i++) crTick(r, [], (e) => ev.push(e.k));
    assert.equal(r.hop, 1);
    crTick(r, ['cash'], (e) => ev.push(e.k + (e.k === 'end' ? e.cause : '')));
    assert.equal(r.phase, 'dead'); assert.ok(ev.includes('endcash'));
    const q = crNewRun(rng(4)); safe(q);
    const e2: string[] = []; crTick(q, ['cash'], (e) => e2.push(e.k)); assert.deepEqual(e2, [], 'ready: kein Cash-out');
    // Münze + Punkt
    const m = crNewRun(rng(4)); safe(m); m.w.lanes[3].coin = 5; m.phase = 'play';
    const em: any[] = [];
    crTick(m, ['up'], (e) => em.push(e));
    for (let i = 0; i < 8; i++) crTick(m, [], (e) => em.push(e));
    assert.deepEqual(em.filter((e) => e.k === 'coin'), [{ k: 'coin', row: 3 }]); assert.equal(m.w.lanes[3].coin, null);
    assert.deepEqual(em.filter((e) => e.k === 'score'), [{ k: 'score', score: 1 }]); assert.equal(m.score, 1);
    // Münze auf anderer Zelle bleibt liegen
    const n = crNewRun(rng(4)); safe(n); n.w.lanes[3].coin = 8; n.phase = 'play';
    crTick(n, ['up']); for (let i = 0; i < 8; i++) crTick(n, []);
    assert.equal(n.w.lanes[3].coin, 8);
    // Adler
    const ea: string[] = [], z = crNewRun(rng(4)); safe(z); z.phase = 'play';
    for (let i = 0; i < 3000 && z.phase === 'play'; i++) crTick(z, [], (e) => e.k === 'end' && ea.push(e.cause));
    assert.deepEqual(ea, ['eagle'], 'wer stehen bleibt, wird vom Adler geholt');
  }
  console.log('fixed step checks passed');
}

// dmath: deterministische sin/cos/atan2/hypot nur aus + - * / und sqrt
{
  const D = await import('../src/games/dmath.ts');
  let s = 12345;
  const R = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  let worst = 0;
  const near = (a: number, b: number, what: string) => { const e = Math.abs(a - b); worst = Math.max(worst, e); assert.ok(e < 1e-12, what + ' ' + a + ' vs ' + b); };
  for (let i = 0; i < 100000; i++) {
    const a = (R() - 0.5) * 2e4, x = (R() - 0.5) * 2e4, y = (R() - 0.5) * 2e4;
    near(D.sin(a), Math.sin(a), 'sin ' + a); near(D.cos(a), Math.cos(a), 'cos ' + a);
    near(D.atan2(y, x), Math.atan2(y, x), 'atan2 ' + y + ',' + x);
    assert.ok(Math.abs(D.hypot(x, y) - Math.hypot(x, y)) <= 4e-16 * Math.hypot(x, y), 'hypot ' + x + ',' + y); // Grösse bis 1e4: ein ulp ist schon 1.8e-12, daher relativ
  }
  for (const a of [0, Math.PI, -Math.PI, Math.PI / 2, -Math.PI / 2, 1e4, -1e4, 1e-9, 7 * Math.PI, 1e6]) { near(D.sin(a), Math.sin(a), 'sin ' + a); near(D.cos(a), Math.cos(a), 'cos ' + a); }
  for (const [y, x] of [[0, 1], [0, -1], [1, 0], [-1, 0], [0, 0], [1, 1], [-1, -1], [1, -1], [-1, 1], [1e-9, 1], [1e4, 1e-4], [1e-4, -1e4], [-0, -1], [5, Infinity], [Infinity, 5]]) near(D.atan2(y, x), Math.atan2(y, x), 'atan2 ' + y + ',' + x);
  assert.ok(Object.is(D.atan2(-0, -1), -Math.PI) && D.atan2(0, 0) === 0 && Number.isNaN(D.sin(Infinity)) && Number.isNaN(D.atan2(NaN, 1)), 'dmath Sonderfälle');
  console.log('dmath checks passed, worst error ' + worst.toExponential(2));
}

// Panzer-Replays (2.6): Bot-Läufe wie die Seite (Kampagne und Rush), play() muss denselben Score und Zustand liefern
{
  const RP = await import('../src/games/replay.ts');
  const { rng } = await import('../src/lib/daily.ts');
  const D = await import('../src/games/dmath.ts');
  const TK = await import('../src/games/tanks.ts');
  const TR = await import('../src/games/replay/tanks.ts');
  const { playReplay } = await import('../src/games/replay/index.ts');
  type Rp = import('../src/games/replay.ts').Replay;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

  // quantize: Raster und Normierung
  {
    const q = TK.quantize({ mx: 0.3333, my: -0.7, aim: 7, fire: false, mine: false });
    assert.equal(q.mx * 256, Math.round(q.mx * 256)); assert.equal(q.aim * 2048, Math.round(q.aim * 2048));
    assert.ok(Math.abs(q.aim - (7 - 2 * Math.PI)) < 1 / 2048, 'aim normiert');
    assert.deepEqual(TK.quantize(q), q, 'quantize idempotent');
    assert.equal(TK.HOLD_TICKS, 21);
  }

  /** Treibt die Engine wie die Seite (Segmente, Halten, next, Leben) mit einem Bot und zeichnet auf; `quit` = Tick, an dem der Spieler beendet. */
  function botRun(board: 'tanks-campaign' | 'tanks-rush' | 'tanks-endless', seed: number, quit: number, skin?: TK.Kind): { r: Rp; score: number } {
    const camp = board === 'tanks-campaign', rnd = rng(seed), rec = RP.recorder('t', board, seed);
    let t = 0, lives = 3, cleared = 0, mission = camp ? 0 : 1, gone: number[] = [], prev: TK.Input = { mx: 0, my: 0, aim: 0, fire: false, mine: false };
    const skins = skin ? { a: skin } : {};
    for (;;) {
      if (t >= quit) break;
      if (skin) rec.push(t, TR.skinCode(skin));
      const w = camp ? TK.newWorld(mission, ['a'], gone, rnd, undefined, undefined, { skins })
        : board === 'tanks-rush' ? TK.newRushWorld(mission, ['a'], rnd, undefined, skins) : TK.newEndlessWorld(mission, seed, ['a'], rnd, undefined, skins);
      let out = '';
      while (t < quit && !out) {
        const me = w.tanks.find((x) => x.team === 'p')!, foe = w.tanks.filter((x) => x.team === 'e' && x.alive).sort((a, b) => D.hypot(a.x - me.x, a.y - me.y) - D.hypot(b.x - me.x, b.y - me.y))[0];
        // zielt auf den Gegner oder, wenn er nicht frei steht, auf den ersten Winkel, dessen Schuss (mit einem Abprall) einen Gegner trifft
        let aim = foe ? D.atan2(foe.y - me.y, foe.x - me.x) : 0, hit = false;
        for (let i = 0; foe && i < 90 && !hit; i++) { const a = i === 0 ? aim : (i * Math.PI) / 45 - Math.PI, f = TK.trace(w, me.x, me.y, a, 1, 1400, me.id); if (f && f.team === 'e') { aim = a; hit = true; } }
        const cur = TK.quantize({ mx: Math.sin(t / 40), my: Math.cos(t / 55), aim, fire: hit, mine: t % 211 === 0 });
        for (const c of TR.inputCodes(prev, cur)) rec.push(t, c);
        prev = { ...cur, fire: false, mine: false };
        TK.step(w, 1 / 60, { a: cur }, rnd); t++;
        if (TK.cleared(w)) { cleared++; if (camp && TK.bonusLife(cleared)) lives++; out = 'clear'; } else if (TK.wiped(w)) out = 'boom';
      }
      if (!out) break;
      for (let h = 0; h < TK.HOLD_TICKS && t < quit; h++) { TK.step(w, 1 / 60, {}, rnd); t++; }
      if (t >= quit) break;
      if (out === 'boom') { lives--; gone = TK.goneSlots(w, gone); if (lives <= 0) break; } else {
        if (camp && mission + 1 >= TK.CAMPAIGN_LEN) break;
        rec.push(t, TR.NEXT_CODE); mission++; gone = [];
      }
    }
    return { r: rec.done(t), score: cleared };
  }
  const setCode = (r: Rp, k: number, c: number): Rp => ({ ...r, inputs: r.inputs.map((x, j) => (j === k ? [x[0], c] : x)) as Rp['inputs'] });
  const last = (x: ReturnType<typeof TR.play>) => x.hashes[x.hashes.length - 1][1];

  for (const [board, seed0] of [['tanks-campaign', 4242], ['tanks-rush', 2], ['tanks-endless', 7]] as const) {
    let seed: number = seed0;
    const skin = board === 'tanks-rush' ? 'boss' : undefined; // die erste Welle ist ein Boss: nur ein Boss-Skin schafft sie mit dem einfachen Bot
    let { r, score } = botRun(board, seed, 9000, skin);
    for (let sd = seed + 1; score < 2 && sd < seed + 60; sd++) ({ r, score } = botRun(board, sd, 9000, skin)); // ein Seed, bei dem der Bot mehrere Missionen/Wellen schafft
    seed = r.seed;
    assert.ok(score >= 2 && r.inputs.some((x) => x[1] === TR.NEXT_CODE), board + ' Bot schafft mehrere Missionen: ' + score);
    const res = TR.play(r);
    assert.ok(res.ok, board + ' ok: ' + res.reason);
    assert.equal(res.score, score, board + ' Score'); assert.equal(res.ticks, r.ticks);
    assert.ok((res.kills ?? 0) > 0, board + ' kills tracked in replay: ' + res.kills);
    if (board === 'tanks-rush') assert.deepEqual(res.feats, ['tanks-feat-boss'], 'tanks-rush clears boss');
    else if (board === 'tanks-campaign') assert.equal(res.feats, undefined, 'tanks-campaign < 5 has no boss feat yet');
    else assert.equal(res.feats, score >= 5 ? res.feats : undefined, 'endless: no boss feat before room 5');
    assert.ok(same(TR.play(r), res) && same(playReplay(r), res), board + ' deterministisch, Dispatcher');
    assert.ok(same(TR.play(await RP.decode(await RP.encode(r))), res), board + ' Roundtrip');
    assert.equal(TR.play({ ...r, checks: [[100, 0], [r.ticks >> 1, 0]] }).hashes.length, 3, board + ' Prüfwerte');
    // manipulierte Züge ändern Score oder Prüfwert
    const noShot = TR.play({ ...r, inputs: r.inputs.filter((x, j) => j < 20 || x[1] !== TR.code(TR.T_FIRE)) });
    assert.ok(!noShot.ok || noShot.score !== res.score || last(noShot) !== last(res), board + ' fehlende Schüsse');
    const turned = TR.play({ ...r, inputs: r.inputs.map((x) => (Math.floor(x[1] / 16384) === TR.T_AIM ? [x[0], x[1] + 40] : x)) as Rp['inputs'] });
    assert.ok(!turned.ok || turned.score !== res.score || last(turned) !== last(res), board + ' manipuliertes Zielen');
    const one = TR.play(setCode(r, r.inputs.length - 1 - [...r.inputs].reverse().findIndex((x) => Math.floor(x[1] / 16384) === TR.T_MX), TR.code(TR.T_MX, 700)));
    assert.ok(!one.ok || last(one) !== last(res), board + ' ein geänderter Zug im letzten Segment ändert den Prüfwert');
    const wrongSeed = TR.play({ ...r, seed: r.seed + 1 });
    assert.ok(!wrongSeed.ok || !same(wrongSeed, res), board + ' falscher Seed');
    // next ohne Wartezustand, Eingabe im Halt, next fehlt, Eingabe nach Ende, ungültige Codes
    assert.ok(!TR.play({ ...r, inputs: [[5, TR.NEXT_CODE], ...r.inputs] }).ok, board + ' next ohne Wartezustand');
    const nx = r.inputs.findIndex((x) => x[1] === TR.NEXT_CODE), tn = r.inputs[nx][0];
    assert.ok(!TR.play({ ...r, inputs: [...r.inputs.slice(0, nx), [tn - 5, TR.code(TR.T_FIRE)], ...r.inputs.slice(nx)] }).ok, board + ' Eingabe im Halt');
    assert.ok(!TR.play({ ...r, inputs: r.inputs.filter((_, j) => j !== nx) }).ok, board + ' next fehlt');
    assert.ok(!TR.play({ ...r, inputs: [...r.inputs, [r.ticks, TR.code(TR.T_FIRE)]] }).ok, board + ' Eingabe nach Ende');
    assert.ok(!TR.play({ ...r, inputs: [[0, TR.code(TR.T_SKIN, 99)], ...r.inputs] }).ok, board + ' unbekannte Skin');
    assert.ok(!TR.play({ ...r, inputs: [[0, TR.code(TR.T_FIRE, 1)], ...r.inputs] }).ok, board + ' ungültiger Code');
    assert.ok(!TR.play({ ...r, board: 'tetris' }).ok, board + ' falsches Brett');
    // Abbruch mitten im Halt (Auszahlen) ist erlaubt, der Score bleibt
    const cut = TR.play({ ...r, ticks: tn - 5, inputs: r.inputs.filter((x) => x[0] < tn - 5) });
    assert.ok(cut.ok && cut.score >= 1, board + ' Abbruch im Halt ok');
    // 5 Minuten Spiel (18000 Ticks, ständig wechselnde Fahrt und Zielrichtung, alle 17 Ticks ein Schuss): Grösse. Nur die Aufnahme, nicht abgespielt.
    {
      const rec = RP.recorder('t', board, seed);
      let prev: TK.Input = { mx: 0, my: 0, aim: 0, fire: false, mine: false };
      for (let t = 0; t < 18000; t++) {
        const cur = TK.quantize({ mx: Math.sin(t / 40), my: Math.cos(t / 55), aim: Math.sin(t / 23) * 3, fire: t % 17 === 0, mine: t % 211 === 0 });
        for (const c of TR.inputCodes(prev, cur)) rec.push(t, c);
        prev = { ...cur, fire: false, mine: false };
      }
      const size = (await RP.encode(rec.done(18000))).length;
      assert.ok(size < RP.MAX_REPLAY, board + ' Replay-Grösse ' + size);
      // Tastatur + Maus: Fahrtrichtung wechselt alle ~40 Ticks, das Ziel bewegt sich in der Hälfte der Ticks
      const rk = RP.recorder('t', board, seed);
      prev = { mx: 0, my: 0, aim: 0, fire: false, mine: false };
      for (let t = 0; t < 18000; t++) {
        const cur = TK.quantize({ mx: Math.sign(Math.sin(t / 40)), my: Math.sign(Math.cos(t / 55)), aim: Math.floor(t / 2) / 100, fire: t % 17 === 0, mine: t % 211 === 0 });
        for (const c of TR.inputCodes(prev, cur)) rk.push(t, c);
        prev = { ...cur, fire: false, mine: false };
      }
      console.log(board + ' replay 5 min: ' + (await RP.encode(rk.done(18000))).length + ' B (Tastatur+Maus), ' + size + ' B (alles jeden Tick)');
    }
  }
  // Skin im Lauf
  {
    const { r, score } = botRun('tanks-campaign', 31, 3000, 'hunter');
    assert.ok(r.inputs.some((x) => x[1] === TR.skinCode('hunter')));
    const res = TR.play(r);
    assert.ok(res.ok && res.score === score, 'Skin ok ' + res.reason);
    assert.ok(!same(TR.play({ ...r, inputs: r.inputs.map((x) => (x[1] === TR.skinCode('hunter') ? [x[0], TR.skinCode('dozer')] : x)) as Rp['inputs'] }), res), 'andere Skin ändert den Lauf');
  }
  // Wer nichts tut, stirbt dreimal und das Ende liegt vor `ticks`: der Lauf ist nach dem letzten Leben zu Ende
  {
    const idle = TR.play({ v: 't', board: 'tanks-campaign', seed: 9, ticks: 20000, inputs: [] });
    assert.ok(!idle.ok && /Ticks nach Ende/.test(idle.reason!), 'Leerlauf: ' + idle.reason);
  }
  // Endlos-Räume: gleicher Seed = gleiche Räume, und jeder Raum ist spielbar (viele Seeds)
  {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 150; seed++) for (const room of [1, 2, 3, 4, 5, 7, 10, 12, 15, 20, 31, 60]) {
      const map = TK.endlessMap(seed * 14353, room), id = `Raum ${room}, Seed ${seed}`;
      assert.deepEqual(TK.endlessMap(seed * 14353, room), map, id + ' deterministisch');
      seen.add(map.join(''));
      const cols = map[0].length, rows = map.length, all = map.join(''), p = all.indexOf('P');
      assert.ok(Object.values(TK.SIZES).some(([c, r]) => c === cols && r === rows) && map.every((r) => r.length === cols), id + ' Grösse');
      assert.equal(all.split('B').length - 1, room % 5 === 0 ? 1 : 0, id + ' Boss');
      assert.ok(TK.enemyCount(map) >= 2 && TK.enemyCount(map) <= 9, id + ' Anzahl');
      const px = p % cols, py = Math.floor(p / cols);
      for (let y = py - 2; y <= py + 2; y++) for (let x = 0; x <= 4; x++) assert.equal(map[y][x], x === px && y === py ? 'P' : '.', id + ' Start frei');
      // zu Fuss erreichbar (ohne Kartons zu sprengen): alle Gegner und der zweite Start; keiner vor Spalte 9
      const q = [p], done = new Set([p]);
      while (q.length) { const c = q.pop()!; for (const n of [c % cols ? c - 1 : -1, c % cols < cols - 1 ? c + 1 : -1, c - cols, c + cols]) if (n >= 0 && n < all.length && !done.has(n) && !'#co'.includes(all[n])) { done.add(n); q.push(n); } }
      [...all].forEach((c, i) => { if (TK.KIND_OF[c]) assert.ok(done.has(i) && i % cols >= 9, id + ' Gegner ' + c); else if (c === 'Q') assert.ok(done.has(i), id + ' Q'); });
      if (room % 5 === 0) { const b = all.indexOf('B'); for (const d of [-cols - 1, -cols, -cols + 1, -1, 1, cols - 1, cols, cols + 1]) assert.equal(all[b + d], '.', id + ' Platz um den Boss'); }
    }
    assert.ok(seen.size > 1700, 'Räume wiederholen sich kaum: ' + seen.size);
    const kinds = (room: number) => new Set(Array.from({ length: 60 }, (_, s) => TK.endlessMap(s + 1, room).join('')).join('').split('').filter((c) => TK.KIND_OF[c]));
    assert.deepEqual([...kinds(1)].sort(), ['b', 'g'], 'Raum 1 nur harmlose Gegner');
    assert.ok(kinds(16).has('k') && kinds(16).has('p') && !kinds(16).has('b'), 'später andere Gegner');
    const w = TK.newEndlessWorld(10, 5, ['a'], rng(1));
    assert.equal(w.tanks.find((t) => t.kind === 'boss')!.hp, TK.bossHp(1));
  }
  console.log('tanks replay checks passed');
}

// Auszahlungsfaktor der Arcade-Spiele ist auf 10 000 geklemmt
{
  assert.equal(MAX_MULT_ARCADE, 10000);
  assert.equal(crashPoint(1 - 1e-12), 10000);
  assert.equal(rkMult(1e6), 10000);
  assert.equal(crashStep(9999, 1e9, 0, 0.999999999), 10000);
  assert.equal(crashStep(10000, 10000), 10000, 'der Flug endet an der Grenze, sonst fliegt die Rakete ewig');
  assert.equal(coinMult(60), 10000);
  assert.equal(hopMult('extreme', 15), 10000);
  assert.equal(hiloMult(Array(30).fill(0.5)), 10000);
  assert.equal(planMult(Array(40).fill([4, 3]) as never, 40), 10000);
  assert.ok(towerMult('master', 8) <= 10000 && minesMult(24, 24) <= 10000);
  assert.equal(minesMult(24, 24), 10000);
}
