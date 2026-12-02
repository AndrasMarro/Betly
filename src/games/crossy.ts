// Retro Crossy Run: endless lane world, pure logic. Rows count forward from 0, columns 0..COLS-1.
import { TICK_S } from './fixedStep.ts';
export const COLS = 11;
export const MIN_STAKE = 10, MAX_STAKE = 500;
export const BONUS_EVERY = 50, BONUS = 1.3, MAX_MULT = 50;
const SPAN = COLS + 8; // items wrap within [-4, COLS + 4)
/** weak: a cracked log that breaks once you step on it (breakT counts up from that moment). */
export type Item = { x: number; len: number; c: number; weak?: boolean; breakT?: number; gone?: boolean; px?: number /* x one tick ago, for drawing */ };
export type Blocker = 'tree' | 'rock' | 'bush' | 'stump' | 'crate' | 'shop' | 'fence' | 'barrier' | 'pine' | 'hay' | 'boulder' | 'lamp' | 'house' | 'house2'; // house2: right half of a house
export type Decor = 'flowers' | 'flower1' | 'flowers2' | 'mushroom' | 'tuft' | 'grass' | 'fern' | 'pebble1' | 'pebble2' | 'cone' | 'sign' | 'hydrant';
export type LaneType = 'grass' | 'road' | 'river' | 'rail';
/** trees: blocking cells (trees, rocks, shops via `deco`), flowers: decoration only, coin: column of a collectible coin, pads: a still river with lily pads. */
export type Lane = { type: LaneType; dir: 1 | -1; speed: number; items: Item[]; trees: number[]; deco: Record<number, Blocker>; decor: { c: number; k: Decor }[]; coin: number | null; checkpoint?: number; pads?: boolean; t: number; train: Item | null };
export type World = { lanes: Lane[]; rand: () => number; run: LaneType; left: number; lastRiverDir: 1 | -1; nextCoin: number };

export function newWorld(rand: () => number): World {
  const w: World = { lanes: [], rand, run: 'grass', left: 4, lastRiverDir: 1, nextCoin: 18 + Math.floor(rand() * 20) };
  ensure(w, 30);
  return w;
}

/** Generate lanes up to row `upTo`. Difficulty (speeds, traffic) grows with the row number. */
export function ensure(w: World, upTo: number) {
  while (w.lanes.length <= upTo) {
    const r = w.lanes.length, rand = w.rand;
    if (w.left <= 0) {
      const pick = rand();
      const prev = w.run;
      let next: LaneType = pick < 0.32 ? 'grass' : pick < 0.66 ? 'road' : pick < 0.86 ? 'river' : 'rail';
      if (r < 6 && (next === 'river' || next === 'rail')) next = 'road';
      if (next === prev && next !== 'road') next = 'grass';
      w.run = next;
      w.left = next === 'grass' ? 1 + Math.floor(rand() * 2) : next === 'road' ? 1 + Math.floor(rand() * 4) : next === 'river' ? 1 + Math.floor(rand() * 3) : 1;
    }
    w.left--;
    // every BONUS_EVERY steps a clear checkpoint meadow spans the whole width
    if (r > 2 && (r - 2) % BONUS_EVERY === 0) {
      w.lanes.push({ type: 'grass', dir: 1, speed: 0, items: [], trees: [], deco: {}, decor: [], coin: null, t: 0, train: null, checkpoint: r - 2 });
      w.run = 'grass'; w.left = 0;
      continue;
    }
    w.lanes.push(makeLane(w, r));
  }
}

function makeLane(w: World, r: number): Lane {
  // early rows are calm: slow traffic and wide gaps; it tightens with distance
  const rand = w.rand, diff = 0.7 + Math.min(r, 300) / 160, sparse = Math.max(1, 2.8 - r / 18);
  const lane: Lane = { type: w.run, dir: rand() < 0.5 ? 1 : -1, speed: 0, items: [], trees: [], deco: {}, decor: [], coin: null, t: 0, train: null };
  if (lane.type === 'grass') {
    // trees and rocks block cells; the start area stays open
    for (let c = 0; c < COLS; c++) if (rand() < (r < 4 ? 0.08 : 0.2) && !(r < 4 && Math.abs(c - 5) < 2)) lane.trees.push(c);
    if (lane.trees.length > 5) lane.trees.length = 5;
    const pick = <T,>(list: [T, number][]) => { let x = rand() * list.reduce((a, [, n]) => a + n, 0); return list.find(([, n]) => (x -= n) < 0)![0]; };
    for (const c of lane.trees) lane.deco[c] = pick<Blocker>([['tree', 30], ['pine', 14], ['bush', 18], ['rock', 10], ['boulder', 6], ['stump', 10], ['hay', r > 5 ? 6 : 0], ['crate', r > 5 ? 5 : 0], ['fence', r > 5 ? 5 : 0], ['lamp', r > 5 ? 4 : 0], ['shop', r > 8 ? 5 : 0]]);
    // now and then a house that takes two cells
    if (r > 8 && lane.trees.length <= 3 && rand() < 0.12) {
      const c = Math.floor(rand() * (COLS - 1));
      if (!lane.trees.includes(c) && !lane.trees.includes(c + 1)) { lane.trees.push(c, c + 1); lane.trees.sort((a, b) => a - b); lane.deco[c] = 'house'; lane.deco[c + 1] = 'house2'; }
    }
    // a few small things in the grass; never on blocked cells
    const prev = w.lanes[r - 1]?.type, edge = rand() < 0.5 ? 0 : COLS - 1;
    if (prev === 'road' && rand() < 0.3 && !lane.trees.includes(edge)) lane.decor.push({ c: edge, k: pick<Decor>([['cone', 5], ['sign', 3], ['hydrant', 3]]) });
    if (prev === 'rail' && rand() < 0.35 && !lane.trees.includes(edge)) { lane.trees.push(edge); lane.deco[edge] = 'barrier'; }
    for (let c = 0; c < COLS; c++)
      if (!lane.trees.includes(c) && !lane.decor.some((d) => d.c === c) && rand() < 0.09)
        lane.decor.push({ c, k: pick<Decor>([['flowers', 3], ['flower1', 3], ['flowers2', 3], ['tuft', 3], ['grass', 3], ['fern', 2], ['mushroom', 2], ['pebble1', 1], ['pebble2', 1]]) });
  } else if (lane.type === 'road') {
    lane.speed = (1.1 + rand() * 1.7) * diff;
    fill(lane, rand, () => (rand() < 0.25 ? 2 : 1), () => (2.6 + rand() * 3.4) * sparse);
  } else if (lane.type === 'river' && r > 12 && rand() < 0.22) {
    // a still pond: lily pads that do not move, every other cell or so
    lane.pads = true;
    for (let c = 0; c < COLS; c++) if (rand() < 0.42) lane.items.push({ x: c, len: 1, c: 0 });
    if (lane.items.length < 3) for (const c of [1, 5, 9]) if (!lane.items.some((it) => it.x === c)) lane.items.push({ x: c, len: 1, c: 0 });
  } else if (lane.type === 'river') {
    lane.dir = (-w.lastRiverDir) as 1 | -1;
    w.lastRiverDir = lane.dir;
    lane.speed = (0.7 + rand() * 1.1) * Math.min(1.6, diff);
    fill(lane, rand, () => 2 + Math.floor(rand() * 3), () => 1.3 + rand() * 1.6);
    // later on some logs are cracked: they hold you for a moment and then break apart
    const weakChance = r < 15 ? 0 : Math.min(0.4, (r - 15) / 90);
    for (const it of lane.items) if (rand() < weakChance) it.weak = true;
    if (lane.items.every((it) => it.weak) && lane.items.length) lane.items[0].weak = false; // always one solid log
  } else {
    lane.t = 2 + rand() * 4;
  }
  // a coin every 20-60 rows, on a free grass or road cell
  if (r >= w.nextCoin && (lane.type === 'grass' || lane.type === 'road')) {
    const free = Array.from({ length: COLS }, (_, c) => c).filter((c) => !lane.trees.includes(c));
    if (free.length) { lane.coin = free[Math.floor(rand() * free.length)]; w.nextCoin = r + 20 + Math.floor(rand() * 41); }
  }
  return lane;
}

function fill(lane: Lane, rand: () => number, len: () => number, gap: () => number) {
  let x = -4 + rand() * 2;
  while (x < COLS + 4) {
    const l = len();
    if (x + l <= COLS + 4) lane.items.push({ x, len: l, c: Math.floor(rand() * 9) });
    x += l + gap();
  }
}

export const TRAIN_LEN = 12, TRAIN_SPEED = 28, WARN = 1.8;
export const BREAK = 0.85, SINK = 1.5; // seconds from stepping on a cracked log until it breaks / is gone

/** Move traffic, logs and trains on rows [from, to]; `pace` speeds everything up as the run goes on. */
export function update(w: World, dt: number, from: number, to: number, pace = 1) {
  for (let r = Math.max(0, from); r <= to && r < w.lanes.length; r++) {
    const l = w.lanes[r];
    for (const it of l.items) {
      if (it.breakT !== undefined) { it.breakT += dt; if (it.breakT >= BREAK) it.gone = true; }
      it.px = it.x;
      it.x += l.dir * l.speed * pace * dt;
      if (l.dir > 0 && it.x > COLS + 4) it.x -= SPAN;
      if (l.dir < 0 && it.x + it.len < -4) it.x += SPAN;
    }
    if (l.items.some((it) => (it.breakT ?? 0) >= SINK)) l.items = l.items.filter((it) => (it.breakT ?? 0) < SINK);
    if (l.type === 'rail') {
      if (l.train) {
        l.train.px = l.train.x;
        l.train.x += l.dir * TRAIN_SPEED * dt;
        if (l.train.x > COLS + 6 || l.train.x + l.train.len < -6) { l.train = null; l.t = 3 + w.rand() * 5; }
      } else if ((l.t -= dt) <= 0) {
        l.train = { x: l.dir > 0 ? -TRAIN_LEN - 1 : COLS + 1, len: TRAIN_LEN, c: 0 };
      }
    }
  }
}

export const warning = (l: Lane) => l.type === 'rail' && (!!l.train || l.t < WARN);
// forgiving hitboxes: the duck is the middle 40 % of its cell, vehicles lose a little at both ends
const overlaps = (it: Item, px: number) => it.x + 0.14 < px + 0.7 && it.x + it.len - 0.14 > px + 0.3;
/** Is something on this row hitting a player standing at column px? */
export const hit = (l: Lane, px: number) => (l.type === 'road' && l.items.some((it) => overlaps(it, px))) || (l.type === 'rail' && !!l.train && overlaps(l.train, px));
/** The log carrying a player at px (centre must be on the log), if any. */
// generous ends: the duck's middle may hang 0.3 past either end of the log
export const logAt = (l: Lane, px: number) => l.items.find((it) => !it.gone && it.x - 0.3 <= px + 0.5 && it.x + it.len + 0.3 >= px + 0.5);
export const blocked = (l: Lane | undefined, col: number) => !!l && l.type === 'grass' && l.trees.includes(col);

/** Drawing position of an item between the last and the current tick (a = 0..1); wraps and jumps are not interpolated. */
export const lerpX = (it: Item, a: number) => it.px === undefined || Math.abs(it.x - it.px) > 2 ? it.x : it.px + (it.x - it.px) * a;

// ---------- the run (player + world) in fixed ticks ----------
export type Dir = 'up' | 'down' | 'left' | 'right';
export type Cause = 'car' | 'water' | 'train' | 'eagle' | 'log' | 'cash';
export type CInput = Dir | 'cash';
export type Ev = { k: 'hop' } | { k: 'bump' } | { k: 'weak' } | { k: 'coin'; row: number } | { k: 'score'; score: number } | { k: 'end'; cause: Cause };
export const VIEW_ROWS = 16; // fixed update range above the camera, independent of the screen height
export type Run = {
  w: World; phase: 'ready' | 'play' | 'dead';
  x: number; row: number; fromX: number; fromRow: number; hop: number; face: Dir; onLog: boolean;
  cam: number; camMin: number; runT: number; score: number; queued: Dir | null; lastLog: Item | null;
  prev: { x: number; fromX: number; hop: number; cam: number; row: number }; // state one tick ago, for drawing
};
export function newRun(rand: () => number): Run {
  return { w: newWorld(rand), phase: 'ready', x: 5, row: 2, fromX: 5, fromRow: 2, hop: 1, face: 'up', onLog: false, cam: 0, camMin: 0, runT: 0, score: 0, queued: null, lastLog: null, prev: { x: 5, fromX: 5, hop: 1, cam: 0, row: 2 } };
}

function die(r: Run, c: Cause, on?: (e: Ev) => void) {
  if (r.phase !== 'play') return;
  r.phase = 'dead';
  on?.({ k: 'end', cause: c });
}
function move(r: Run, d: Dir, on?: (e: Ev) => void) {
  if (r.phase !== 'play') return;
  if (r.hop < 1) { r.queued = d; return; }
  r.face = d;
  let tx = r.x, tr = r.row;
  if (d === 'up') tr++;
  if (d === 'down') tr--;
  if (d === 'left') tx--;
  if (d === 'right') tx++;
  ensure(r.w, tr + 30);
  const target = r.w.lanes[tr];
  // land on whole cells except on rivers, where you keep riding your offset
  if ((d === 'up' || d === 'down') && (target?.type !== 'river' || target.pads)) tx = Math.round(tx);
  // hopping forward or back from a log near the edge pulls you back onto the board instead of blocking
  if (d === 'up' || d === 'down') tx = Math.max(-0.3, Math.min(COLS - 0.7, tx));
  if (tr < 0 || tx < -0.3 || tx > COLS - 0.7 || blocked(target, Math.round(tx)) || tr < Math.floor(r.cam) - 1) { on?.({ k: 'bump' }); return; }
  r.fromX = r.x; r.fromRow = r.row; r.x = tx; r.row = tr; r.hop = 0; r.onLog = false;
  on?.({ k: 'hop' });
}
function land(r: Run, on?: (e: Ev) => void) {
  if (r.phase !== 'play') return;
  const lane = r.w.lanes[r.row];
  if (lane.type === 'river') {
    const log = logAt(lane, r.x);
    if (!log) { die(r, 'water', on); return; }
    // a near miss at the end of a log counts: step the duck fully onto it
    r.x = r.fromX = Math.max(log.x - 0.1, Math.min(log.x + log.len - 0.9, r.x));
    if (log.weak && log.breakT === undefined) { log.breakT = 0; on?.({ k: 'weak' }); }
    r.lastLog = log;
    r.onLog = true;
  }
  if (lane.coin !== null && lane.type !== 'river' && Math.round(r.x) === lane.coin) {
    lane.coin = null;
    on?.({ k: 'coin', row: r.row });
  }
  if (r.row - 2 > r.score) { r.score = r.row - 2; on?.({ k: 'score', score: r.score }); }
}

/** One tick of 1/60 s: inputs, world, hop, collisions, camera. In 'ready' only the traffic moves. */
export function tick(r: Run, inputs: CInput[], on?: (e: Ev) => void) {
  const dt = TICK_S;
  r.prev = { x: r.x, fromX: r.fromX, hop: r.hop, cam: r.cam, row: r.row };
  for (const i of inputs) {
    if (i === 'cash') { if (r.phase === 'play' && r.hop === 1) { r.phase = 'dead'; on?.({ k: 'end', cause: 'cash' }); } }
    else move(r, i, on);
  }
  ensure(r.w, Math.floor(r.cam) + VIEW_ROWS + 2);
  // the whole world speeds up the longer you survive
  const pace = Math.min(2, 1 + r.runT / 70);
  update(r.w, dt, Math.floor(r.cam) - 2, Math.floor(r.cam) + VIEW_ROWS, pace);
  if (r.hop < 1) {
    r.hop = Math.min(1, r.hop + dt / 0.11);
    if (r.hop === 1) {
      land(r, on);
      if (r.queued) { const q = r.queued; r.queued = null; move(r, q, on); }
    }
  }
  if (r.phase === 'play') {
    r.runT += dt;
    const lane = r.w.lanes[r.row];
    if (r.onLog && lane.type === 'river') {
      r.x += lane.dir * lane.speed * pace * dt;
      r.fromX = r.x;
      const it = logAt(lane, r.x);
      if (r.x < -0.55 || r.x > COLS - 0.45) die(r, 'water', on); // only once the duck's middle leaves the screen
      else if (!it) die(r, r.lastLog?.gone ? 'log' : 'water', on);
      else { if (it.weak && it.breakT === undefined) { it.breakT = 0; on?.({ k: 'weak' }); } r.lastLog = it; }
    }
    // collisions use where the duck visibly is, not where it is heading
    const vx = r.fromX + (r.x - r.fromX) * r.hop;
    const here = r.w.lanes[r.hop < 0.5 ? r.fromRow : r.row];
    if (here && hit(here, vx)) die(r, here.type === 'rail' ? 'train' : 'car', on);
    // the screen keeps creeping forward, faster over time; fall behind and the eagle takes you
    r.camMin += Math.min(1.1, 0.25 + r.runT / 240 + r.score / 400) * dt;
    if (r.row < r.camMin - 0.6) die(r, 'eagle', on);
  }
  const target = Math.max(r.camMin, r.row - 3);
  r.cam += (target - r.cam) * Math.min(1, dt * 6);
  r.camMin = Math.max(r.camMin, r.cam - 0.01);
}

// ---------- stakes ----------

/** Multiplier when cashing out after `steps` forward steps: break-even at 20, then x1.3 on top at every 50 steps. */
/** Per-hop gain grows by HOP_UP at every checkpoint. */
export const HOP_UP = 1.1;
export function multAt(steps: number) {
  let base = 0.5;
  for (let k = 0; k < steps; k++) base += 0.025 * HOP_UP ** Math.floor(k / BONUS_EVERY);
  return Math.min(MAX_MULT, Math.round(base * BONUS ** Math.floor(steps / BONUS_EVERY) * 100) / 100);
}
/** A coin pays back a share of the stake that grows with distance (5 % early, up to 30 %). */
export const coinShare = (row: number) => Math.min(0.3, 0.05 + row * 0.0012);
