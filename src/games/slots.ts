// Slot machine engine: reel strips, paylines, evaluation. Machines are data, so new ones are just new entries.
export type Machine = {
  id: string;
  name: string;
  rows: number;
  weights: Record<string, number>[]; // per reel
  lines: number[][]; // row index per reel
  pays: Record<string, Record<number, number>>; // symbol -> count -> x line bet
  wild?: string;
  scatter?: { sym: string; pays: Record<number, number>; free: number; mult: number }; // pays x total bet
  bets: number[]; // line bet options
};

function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic reel strips from weights (seeded shuffle, so the RTP test sees the same strips as the game). */
export function strips(m: Machine): string[][] {
  const r = rng(m.id.length * 7919);
  return m.weights.map((w) => {
    const s = Object.entries(w).flatMap(([sym, n]) => Array(n).fill(sym));
    for (let i = s.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [s[i], s[j]] = [s[j], s[i]];
    }
    return s;
  });
}

export function spinGrid(m: Machine, reels: string[][], rand = Math.random): string[][] {
  return reels.map((s) => {
    const stop = Math.floor(rand() * s.length);
    return Array.from({ length: m.rows }, (_, row) => s[(stop + row) % s.length]);
  });
}

export type Win = { line: number; sym: string; count: number; amount: number };

/** Win of one payline (symbols left to right): the first non-wild symbol decides, wilds count for it. */
function lineWin(m: Machine, syms: string[]) {
  const target = syms.find((s) => s !== m.wild) ?? m.wild!;
  if (target === m.scatter?.sym) return { sym: target, count: 0, mult: 0 };
  let count = 0;
  while (count < syms.length && (syms[count] === target || syms[count] === m.wild)) count++;
  return { sym: target, count, mult: m.pays[target]?.[count] ?? 0 };
}

export function evaluate(m: Machine, grid: string[][], lineBet: number) {
  const wins: Win[] = [];
  m.lines.forEach((ln, line) => {
    const w = lineWin(m, ln.map((row, reel) => grid[reel][row]));
    if (w.mult) wins.push({ line, sym: w.sym, count: w.count, amount: w.mult * lineBet });
  });
  const scat = m.scatter ? grid.flat().filter((s) => s === m.scatter!.sym).length : 0;
  const scatterPay = m.scatter ? (m.scatter.pays[scat] ?? 0) * lineBet * m.lines.length : 0;
  const free = m.scatter && scat >= 3 ? m.scatter.free : 0;
  return { wins, scat, scatterPay, free, total: wins.reduce((a, w) => a + w.amount, 0) + scatterPay };
}

/**
 * Exact return to player (1 = 100 %), no simulation. Lines are independent across reels, so their expectation is a
 * product over the symbol weights; scatters come from the real strips. Free spins (re-triggerable) pay `scatter.mult` times.
 */
export function rtp(m: Machine): number {
  const per = m.weights.map((w) => { const t = Object.values(w).reduce((a, b) => a + b, 0); return Object.entries(w).map(([s, n]) => [s, n / t] as const); });
  let base = 0;
  for (let l = 0; l < m.lines.length; l++) {
    const walk = (reel: number, p: number, syms: string[]) => {
      if (reel === per.length) { base += p * lineWin(m, syms).mult; return; }
      for (const [s, q] of per[reel]) walk(reel + 1, p * q, [...syms, s]);
    };
    walk(0, 1, []);
  }
  base /= m.lines.length;
  if (!m.scatter) return base;
  let dist = [1]; // P(total scatters = i)
  for (const s of strips(m)) {
    const c: number[] = [];
    for (let stop = 0; stop < s.length; stop++) {
      const k = Array.from({ length: m.rows }, (_, r) => s[(stop + r) % s.length]).filter((x) => x === m.scatter!.sym).length;
      c[k] = (c[k] ?? 0) + 1 / s.length;
    }
    const next: number[] = [];
    dist.forEach((a, i) => c.forEach((b, k) => { next[i + k] = (next[i + k] ?? 0) + a * b; }));
    dist = next;
  }
  const pFree = dist.reduce((a, d, i) => (i >= 3 ? a + d : a), 0);
  base += dist.reduce((a, d, i) => a + d * (m.scatter!.pays[i] ?? 0), 0);
  const spins = m.scatter.free / (1 - pFree * m.scatter.free); // expected free spins per trigger, incl. re-triggers
  return base * (1 + pFree * spins * m.scatter.mult);
}

const same = (w: Record<string, number>, n: number) => Array.from({ length: n }, () => w);

export const MACHINES: Machine[] = [
  {
    id: 'classic',
    name: 'Lucky Sevens',
    rows: 3,
    weights: same({ cherry: 7, lemon: 7, plum: 6, bell: 5, bar: 3, seven: 2 }, 3),
    lines: [[1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0]],
    pays: { seven: { 3: 195 }, bar: { 3: 100 }, bell: { 3: 40 }, plum: { 3: 22 }, lemon: { 3: 15 }, cherry: { 2: 2, 3: 13 } },
    bets: [1, 2, 5, 10, 20, 50, 100],
  },
  {
    id: 'gems',
    name: 'Midnight Gems',
    rows: 3,
    weights: [
      { amethyst: 10, emerald: 9, sapphire: 8, ruby: 6, crown: 4, wild: 1, star: 1 },
      { amethyst: 10, emerald: 9, sapphire: 8, ruby: 6, crown: 4, wild: 2, star: 1 },
      { amethyst: 10, emerald: 9, sapphire: 8, ruby: 6, crown: 4, wild: 2, star: 1 },
      { amethyst: 10, emerald: 9, sapphire: 8, ruby: 6, crown: 4, wild: 2, star: 1 },
      { amethyst: 10, emerald: 9, sapphire: 8, ruby: 6, crown: 4, wild: 1, star: 1 },
    ],
    lines: [[1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2], [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [1, 0, 1, 2, 1]],
    pays: {
      amethyst: { 3: 4, 4: 12, 5: 40 }, emerald: { 3: 5, 4: 15, 5: 60 }, sapphire: { 3: 8, 4: 24, 5: 80 },
      ruby: { 3: 12, 4: 38, 5: 115 }, crown: { 3: 19, 4: 76, 5: 400 }, wild: { 3: 37, 4: 185, 5: 800 },
    },
    wild: 'wild',
    scatter: { sym: 'star', pays: { 3: 2, 4: 10, 5: 50 }, free: 8, mult: 2 },
    bets: [1, 2, 5, 10, 20, 50],
  },
  {
    id: 'cosmic',
    name: 'Cosmic Cash',
    rows: 3,
    weights: [
      { comet: 11, moon: 10, planet: 8, ufo: 6, sun: 3, wild: 1, star: 1 },
      { comet: 11, moon: 10, planet: 8, ufo: 6, sun: 3, wild: 2, star: 1 },
      { comet: 11, moon: 10, planet: 8, ufo: 6, sun: 3, wild: 2, star: 1 },
      { comet: 11, moon: 10, planet: 8, ufo: 6, sun: 3, wild: 2, star: 1 },
      { comet: 11, moon: 10, planet: 8, ufo: 6, sun: 3, wild: 1, star: 1 },
    ],
    lines: [
      [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2], [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [1, 0, 1, 2, 1],
      [1, 2, 1, 0, 1], [0, 1, 0, 1, 0], [2, 1, 2, 1, 2], [0, 1, 1, 1, 0], [2, 1, 1, 1, 2], [1, 1, 0, 1, 1], [1, 1, 2, 1, 1], [0, 2, 0, 2, 0], [2, 0, 2, 0, 2], [0, 2, 2, 2, 0],
    ],
    pays: {
      comet: { 3: 4, 4: 11, 5: 36 }, moon: { 3: 5, 4: 14, 5: 53 }, planet: { 3: 7, 4: 22, 5: 89 },
      ufo: { 3: 11, 4: 36, 5: 140 }, sun: { 3: 22, 4: 89, 5: 445 }, wild: { 3: 45, 4: 215, 5: 1095 },
    },
    wild: 'wild',
    scatter: { sym: 'star', pays: { 3: 2, 4: 10, 5: 50 }, free: 10, mult: 2 },
    bets: [1, 2, 5, 10, 20],
  },
  {
    id: 'clover',
    name: 'Lucky Clover',
    rows: 4,
    weights: same({ horseshoe: 12, coin: 10, hat: 8, pot: 5, clover: 3, wild: 2 }, 5),
    lines: [
      [0, 0, 0, 0, 0], [1, 1, 1, 1, 1], [2, 2, 2, 2, 2], [3, 3, 3, 3, 3], [0, 1, 2, 1, 0], [1, 2, 3, 2, 1], [3, 2, 1, 2, 3], [2, 1, 0, 1, 2], [0, 1, 0, 1, 0], [1, 0, 1, 0, 1],
      [2, 3, 2, 3, 2], [3, 2, 3, 2, 3], [1, 2, 1, 2, 1], [2, 1, 2, 1, 2], [0, 0, 1, 2, 3], [3, 3, 2, 1, 0], [0, 1, 2, 3, 3], [3, 2, 1, 0, 0], [1, 1, 2, 3, 3], [2, 2, 1, 0, 0],
    ],
    pays: {
      horseshoe: { 3: 3.5, 4: 8, 5: 25 }, coin: { 3: 5, 4: 13, 5: 39 }, hat: { 3: 7, 4: 20, 5: 64 },
      pot: { 3: 13, 4: 39, 5: 160 }, clover: { 3: 24, 4: 95, 5: 495 }, wild: { 3: 49, 4: 245, 5: 1245 },
    },
    wild: 'wild',
    bets: [1, 2, 5, 10, 20],
  },
];

// ---------- Armory: the case weapons on a 5x3 machine; three sets with the same maths and different stakes ----------
const ARMORY_LINES = MACHINES[1].lines;
const armory = (id: string, name: string, syms: [string, string, string, string, string, string], bets: number[]): Machine => {
  const [a, b, c, d, e, w] = syms;
  const reel = (wild: number) => ({ [a]: 10, [b]: 9, [c]: 8, [d]: 6, [e]: 4, [w]: wild, star: 1 });
  return {
    id, name, rows: 3,
    weights: [reel(1), reel(2), reel(2), reel(2), reel(1)],
    lines: ARMORY_LINES,
    pays: { [a]: { 3: 4, 4: 12, 5: 40 }, [b]: { 3: 5, 4: 15, 5: 60 }, [c]: { 3: 8, 4: 24, 5: 80 }, [d]: { 3: 12, 4: 38, 5: 115 }, [e]: { 3: 19, 4: 76, 5: 400 }, [w]: { 3: 37, 4: 185, 5: 800 } },
    wild: w,
    scatter: { sym: 'star', pays: { 3: 2, 4: 10, 5: 50 }, free: 8, mult: 2 },
    bets,
  };
};
/** The rarest weapon of each set is the wild. */
export const ARMORY: Machine[] = [
  armory('arm-field', 'Armory · Field', ['steel-basic', 'veteran', 'old-west', 'longshot', 'tiger-claw', 'silver-wing'], [1, 2, 5, 10, 20]),
  armory('arm-arsenal', 'Armory · Arsenal', ['field-kit', 'night-ops', 'blackout', 'deep-tide', 'crimson-web', 'golden-edge'], [5, 10, 25, 50, 100]),
  armory('arm-proto', 'Armory · Prototype', ['rust-tech', 'glitch-trigger', 'night-phantom', 'cyber-sting', 'void-pulse', 'quantum-edge'], [25, 50, 100, 250, 500]),
];

// ---------- Royal Cards: playing cards in the chosen deck, the joker is wild; same maths as Midnight Gems ----------
const reskin = (base: Machine, id: string, name: string, map: Record<string, string>): Machine => {
  const r = (o: Record<string, any>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [map[k] ?? k, v]));
  const scatter = base.scatter && { ...base.scatter, sym: map[base.scatter.sym] ?? base.scatter.sym };
  return { ...base, id, name, weights: base.weights.map(r), pays: r(base.pays), wild: map[base.wild!] ?? base.wild, scatter };
};
/** Card symbols are 'card-<rank>-<suit>' (rank 1 = ace, suit 0♠ 1♥ 2♦ 3♣). */
export const CARDS: Machine = reskin(MACHINES[1], 'cards', 'Royal Cards', {
  amethyst: 'card-10-3', emerald: 'card-11-2', sapphire: 'card-12-1', ruby: 'card-13-0', crown: 'card-1-0', wild: 'joker',
});

// ---------- the arcade games as machines, drawn with the games' own art (see lib/slotArt.ts) ----------
export const CROSSY: Machine = reskin(MACHINES[2], 'crossy', 'Crossy Run', {
  comet: 'cr-tree', moon: 'cr-car', planet: 'cr-taxi', ufo: 'cr-police', sun: 'cr-fire', wild: 'cr-duck', star: 'cr-coin',
});
export const SNAKE: Machine = reskin(MACHINES[1], 'snake', 'Snake Bite', {
  amethyst: 'sn-wall', emerald: 'sn-poison', sapphire: 'sn-red', ruby: 'sn-gold', crown: 'sn-cosmic', wild: 'sn-head',
});
