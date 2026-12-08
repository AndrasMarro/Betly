// Daily features: one arcade and one classic game per day are in the spotlight, and seeded randomness for daily challenges.
const POOL = ['rocket', 'cases', 'mines', 'minesweeper', 'dice', 'hop', 'plinko', 'wheel', 'hilo', 'tower', 'coinflip', 'scratch', 'snake', 'crossy', 'balloon', 'keno', 'cups'];

/** Local calendar day as a number, e.g. 20261109. */
export const today = (d = new Date()) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();

/** The day of the daily games: Zurich time, because the server pays their bonus (migration 035, keep the lists there in step). */
const ZH = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich' });
export const zurichDay = (d = new Date()) => Number(ZH.format(d).replaceAll('-', ''));

/** Small deterministic PRNG (mulberry32) so everybody gets the same daily setup. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const dailyGame = (day = zurichDay()) => POOL[Math.floor(rng(day * 7 + 3)() * POOL.length)];
// and one classic game per day
const CLASSICS = ['roulette', 'blackjack', 'slots', 'holdem', 'baccarat', 'threecard', 'jass', 'derby', 'durak'];
export const dailyClassic = (day = zurichDay()) => CLASSICS[Math.floor(rng(day * 13 + 5)() * CLASSICS.length)];
export const isDaily = (id: string) => id === dailyGame() || id === dailyClassic();
/** Bonus in percent on the day's net winnings: 8 up to a balance of 50 000, proportionally less above (server: daily_bonus). */
export const dailyPct = (balance: number) => Math.round(80 * Math.min(1, 50000 / Math.max(balance, 1))) / 10;
// and one slot machine (ids from games/slots.ts)
const SLOTS = ['classic', 'gems', 'cosmic', 'clover', 'cards', 'crossy', 'snake', 'arm-field', 'arm-arsenal', 'arm-proto'];
export const dailySlot = (day = zurichDay()) => SLOTS[Math.floor(rng(day * 17 + 11)() * SLOTS.length)];
