// Pappkameraden (Cardboard Tanks): cardboard tanks in a big cardboard box. Clear every enemy tank in a mission without
// being hit. Shells bounce off walls, shells shoot each other down, mines go off when an enemy rolls by, when shot
// or after their fuse, and blow up cardboard crates. Holes in the floor stop tanks but not shells.
// Pure game logic: the page feeds inputs, calls step() and draws the world (lib/tankDraw.ts).
import { PLAYER_PAINTS } from '../lib/tanks3d/theme.ts';
export const T = 40, COLS = 20, ROWS = 14, AW = COLS * T, AH = ROWS * T;
export const TANK_R = 15, SHELL_R = 4, SHELL_R_HEAVY = 7, MINE_R = 9, BLAST = 66;
/** The boss tank: bigger body (collision radius in px) and how many hits it takes. */
export const BOSS_R = 23, BOSS_HP = 5;
/** Smallest pause between two shots of a human player (s), whatever happened to the earlier shells: no reloading by hitting or bouncing. */
export const PLAYER_CD = 0.22;
/** The scout: small and quick (collision radius in px) and the first normal mission it shows up in (1-based, as in the encyclopedia). */
export const SCOUT_R = 11, SCOUT_AT = 8;
/** Hits a heavy (boss) shell takes from normal shells before it is gone. */
export const HEAVY_HP = 2;
/** Armour plates of every boss: a hit on an intact plate breaks it (no hp damage) and the boss is safe for ARMOR_INV s (shells bounce off);
 *  a plate grows back after ARMOR_REGEN s without a hit. Only with armor 0 do hits cost hp. */
export const BOSS_ARMOR = 3, ARMOR_REGEN = 7, ARMOR_INV = 0.5;
/** Boss ram: seconds before the same victim can be rammed again. Boss flare: radius (px) in which hostile shells are destroyed, active time and cooldown (s). */
export const RAM_CD = 1, FLARE_R = 110, FLARE_TIME = 0.35, FLARE_CD = 7;
/** Hits a sapper takes. */
export const SAPPER_HP = 2;
/** The plough tank (dozer): hits it takes, first normal mission it shows up in (1-based), half angle (rad) of its front shield (shells from inside the cone clang off),
 *  reach (px, centre distance) in which it defuses mines, sprint speed / time / pause of its ramming run, and how close a player mine must be to be sought out. */
export const DOZER_HP = 3, DOZER_AT = 15, DOZER_SHIELD = 0.96, DOZER_DEFUSE_R = 30, DOZER_SPRINT = 112, DOZER_RUN = 1.2, DOZER_RUN_CD = 3.5, DOZER_MINE_SEEK = 120;
/** A human-driven boss (2vs1): quicker than the AI boss, a steadier gun, a little more armour. Overrides SPEC.boss while `pid` is set. */
export const BOSS_PLAYER = { speed: 62, cd: [0.45, 0.45] as [number, number], max: 3, hp: 6 };

export type Team = 'p' | 'e';
export type Kind = 'player' | 'dummy' | 'rust' | 'patrol' | 'arrow' | 'sapper' | 'hunter' | 'sniper' | 'commander' | 'phantom' | 'shadow' | 'bot' | 'boss' | 'scout' | 'dozer';
type Spec = {
  speed: number; turn: number; cd: [number, number]; max: number; bounce: number; shell: number; rocket?: boolean;
  mines?: number; mineCd?: number; aim: 'direct' | 'lead' | 'bank'; move: 'still' | 'wander' | 'chase'; dodge?: boolean; stealth?: boolean; noise?: number;
};
/** Each enemy kind: how it drives, aims and shoots. */
export const SPEC: Record<Kind, Spec> = {
  player: { speed: 95, turn: 99, cd: [PLAYER_CD, PLAYER_CD], max: 5, bounce: 1, shell: 190, mines: 2, aim: 'direct', move: 'still' },
  dummy: { speed: 0, turn: 0.6, cd: [99, 99], max: 0, bounce: 0, shell: 0, aim: 'direct', move: 'still' },
  rust: { speed: 0, turn: 1.1, cd: [2.8, 4.5], max: 1, bounce: 1, shell: 140, aim: 'direct', move: 'still', noise: 0.22 },
  patrol: { speed: 42, turn: 1.6, cd: [2, 3.4], max: 1, bounce: 1, shell: 150, aim: 'direct', move: 'wander', noise: 0.12 },
  arrow: { speed: 0, turn: 2.2, cd: [1.8, 3], max: 1, bounce: 0, shell: 330, rocket: true, aim: 'direct', move: 'still' },
  sapper: { speed: 70, turn: 1.6, cd: [2.4, 3.8], max: 1, bounce: 1, shell: 150, mines: 4, mineCd: 3.5, aim: 'direct', move: 'wander', noise: 0.1 },
  hunter: { speed: 72, turn: 3, cd: [0.45, 1], max: 3, bounce: 1, shell: 185, aim: 'lead', move: 'chase', dodge: true },
  sniper: { speed: 0, turn: 2.6, cd: [1.8, 2.8], max: 1, bounce: 2, shell: 320, rocket: true, aim: 'bank', move: 'still' },
  commander: { speed: 96, turn: 3.6, cd: [0.35, 0.8], max: 4, bounce: 1, shell: 195, mines: 2, mineCd: 5, aim: 'lead', move: 'chase', dodge: true },
  phantom: { speed: 78, turn: 2.8, cd: [0.9, 1.8], max: 2, bounce: 1, shell: 190, aim: 'lead', move: 'chase', dodge: true, stealth: true },
  /** Armoured plough: slow, shield in front, rams the nearest foe and clears mines; fires rarely, lays none. */
  dozer: { speed: 70, turn: 1.8, cd: [4, 6], max: 1, bounce: 0, shell: 160, aim: 'direct', move: 'chase', noise: 0.1 },
  /** Small, fast and dim: darts about, sprays quick unaimed-ish shots, no mines, no dodging, no bank shots. */
  scout: { speed: 125, turn: 3.2, cd: [0.5, 1], max: 2, bounce: 0, shell: 200, aim: 'direct', move: 'wander', noise: 0.2 },
  /** Boss of every fifth mission: big, slow, heavily armoured (BOSS_HP hits), fires bursts of shells and lays mines. */
  boss: { speed: 38, turn: 1.4, cd: [0.35, 1.6], max: 4, bounce: 1, shell: 160, mines: 3, mineCd: 7, aim: 'lead', move: 'chase', noise: 0.08 },
  /** Versus opponent (not in the campaign): a quick, dodging hunter that also lays a few mines. */
  bot: { speed: 82, turn: 3, cd: [0.6, 1.2], max: 3, bounce: 1, shell: 190, mines: 2, mineCd: 6, aim: 'lead', move: 'chase', dodge: true },
  shadow: { speed: 128, turn: 4.2, cd: [0.5, 1.1], max: 3, bounce: 0, shell: 340, rocket: true, mines: 2, mineCd: 4, aim: 'lead', move: 'chase', dodge: true },
};
export const KIND_OF: Record<string, Kind> = { B: 'boss', d: 'dummy', b: 'rust', g: 'patrol', t: 'arrow', y: 'sapper', r: 'hunter', s: 'sniper', p: 'commander', w: 'phantom', k: 'shadow', f: 'scout', z: 'dozer' };
export const NAMES: Record<Kind, [string, string]> = {
  player: ['Du', 'You'], dummy: ['Zielscheibe', 'Target'], rust: ['Rostlaube', 'Rust Bucket'], patrol: ['Patrouille', 'Patrol'], arrow: ['Pfeil', 'Dart'], sapper: ['Pionier', 'Sapper'],
  hunter: ['Jäger', 'Hunter'], sniper: ['Scharfschütze', 'Marksman'], commander: ['Kommandant', 'Commander'], phantom: ['Phantom', 'Phantom'], shadow: ['Schatten', 'Shadow'], bot: ['Bot', 'Bot'], boss: ['Boss', 'Boss'], scout: ['Flitzer', 'Zippy'], dozer: ['Pflugpanzer', 'Plough'],
};

export type Tank = {
  id: number; pid?: string; kind: Kind; team: Team; x: number; y: number; body: number; turret: number; alive: boolean;
  cool: number; mineCool: number; vx: number; vy: number; goal: { x: number; y: number }[]; think: number; want: number; aimOk: boolean;
  odo: number; seen: number; spawn: number; key: number;
  /** Seconds of invulnerability left after a hit (boss). */
  inv?: number;
  /** Boss armour: intact plates now / at most, and seconds since the last hit (regrowth timer). */
  armor?: number; armorMax?: number; armorT?: number;
  /** AI boss salvo: shots still to fire in the current salvo. */
  burst?: number; shots?: number;
  /** Lacquer key in TANK_PAINT (tanks3d/theme.ts) when it is not given by the kind: chosen player colours, versus bots. */
  paint?: string;
  /** Versus: the side (team index) this tank fights for; tanks of the same side are friends. Unset outside versus. */
  side?: number;
  /** Hits left before it is destroyed (boss); unset = one hit. */
  hp?: number; hpMax?: number;
  /** Boss: seconds of flare left (hostile shells within FLARE_R are destroyed) and until it can flare again; ram: seconds until a victim (by id) can be rammed again; lunge: seconds of a deliberate ramming run left / until the next one. */
  flare?: number; flareCd?: number; ram?: Record<number, number>; lunge?: number; lungeCd?: number; sprint?: boolean;
  /** Seconds the current dodge direction is held (scout), and that direction. */
  dodgeT?: number; dmx?: number; dmy?: number;
  /** Lobby practice target: seconds until it is back after being shot. */
  respawn?: number;
  /** AI memory (no jitter): chosen foe id, seconds before it may switch, seconds before the next route plan, side it dodged to last. */
  foeId?: number; foeHold?: number; replan?: number; dsign?: number;
};
/** Collision radius of a tank in px (the boss is bigger). */
export const shellR = (s: { heavy?: boolean }) => (s.heavy ? SHELL_R_HEAVY : SHELL_R);
export const radiusOf = (t: { kind: Kind }) => (t.kind === 'boss' ? BOSS_R : t.kind === 'scout' ? SCOUT_R : TANK_R);
/** Hits the boss of the nth boss mission takes (index of the boss mission, 0 = mission 5): one more every time, at most 8. */
export const bossHp = (bossNo: number) => Math.min(8, BOSS_HP + Math.max(0, bossNo));
export type Shell = { id: number; x: number; y: number; vx: number; vy: number; b: number; owner: number; team: Team; rocket: boolean; age: number; side?: number; heavy?: boolean;
  /** Hits left of a heavy shell (HEAVY_HP at the start); unset = 1. */
  hp?: number };
export type Mine = { id: number; x: number; y: number; owner: number; team: Team; t: number; side?: number };
export type Boom = { x: number; y: number; t: number; big: boolean };
export type Mark = { x: number; y: number; a: number; t: number };
/** What stays on the floor: scraps of a crate or a tank (k: 'crate' or the tank kind). */
export type Scrap = { x: number; y: number; a: number; s: number; k: string };
export type World = {
  mission: number; grid: string[][]; tanks: Tank[]; shells: Shell[]; mines: Mine[]; booms: Boom[]; tracks: Mark[]; scorch: { x: number; y: number; r: number }[];
  t: number; seq: number; events: string[]; dirty: boolean; debris: Scrap[]; shake: number; flag?: { x: number; y: number } | null;
  /** Set in versus matches: enmity is then decided by `side`, not by `team`. */
  versus?: Versus;
  /** Boss Rush wave (1, 2, ...) when this is a rush world. */
  rush?: number;
  /** Lobby playground: the player cannot die, practice targets come back, no cleared/wiped end. */
  lobby?: boolean;
};
/** Versus match state: `wins` per side (2 sides, or 4 in a free-for-all), the round being played, rounds needed to win. */
export type VsMode = '1v1' | '2v2' | 'ffa' | '2v1';
export type Versus = { mode: VsMode; wins: number[]; round: number; target: number };
export type Input = { mx: number; my: number; aim: number; fire: boolean; mine: boolean; alt?: boolean };

// ---------- missions: 20 x 14, '#' tin block, 'c' cardboard crate, 'o' hole, P/Q players, letters enemies ----------
export const MISSIONS: string[][] = [
  ['....................', '....................', '....................', '....................', '.........###........', '.........#..........', '..P......#.......b..', '.........#..........', '.........###........', '....................', '....................', '....................', '....................', '..Q.................'],
  ['....................', '....................', '....#..........#....', '....#..........#..b.', '....#..........#....', '....................', '..P.....cccc........', '........cccc........', '....................', '....#..........#....', '....#..........#..b.', '....#..........#....', '....................', '..Q.................'],
  ['....................', '.................g..', '......######........', '....................', '....................', '..P.....o..o........', '........o..o........', '........o..o.....b..', '....................', '....................', '......######........', '.................g..', '....................', '..Q.................'],
  ['....................', '..........#.......t.', '..........#.........', '...cc.....#.........', '...cc...............', '....................', '..P.......##........', '..........##.....g..', '....................', '...cc...............', '...cc.....#.........', '..........#.........', '..........#.......t.', '..Q.................'],
  ['....................', '....#.........#.....', '....#..ccc....#...y.', '....#.........#.....', '....######..###.....', '....................', '..P.....oooo........', '........oooo.....g..', '....................', '....###..######.....', '....#.........#.....', '....#....ccc..#...y.', '....#.........#.....', '..Q.................'],
  ['....................', '.......#....#.......', '.......#.ss.#.......', '.......#....#.......', '.......######.......', '....................', '..P................t', '...................b', '....................', '.......######.......', '.......#....#.......', '.......#....#.......', '.......#....#.......', '..Q.................'],
  ['....................', '...######..######...', '...#............#...', '...#..r.....g...#...', '...#............#...', '........cccc........', '..P.....c..c........', '........c..c........', '........cccc........', '...#............#...', '...#..g.....r...#...', '...#............#...', '...######..######...', '..Q.................'],
  ['..........o.........', '..........o......y..', '...###....o.........', '...#......o....###..', '...#...........#....', '.........cc....#....', '..P......cc.........', '.........cc......r..', '...#...........#....', '...#......o....#....', '...###....o....###..', '..........o......f..', '..........o......y..', '..Q.......o.........'],
  ['....................', '..#....#....#....#..', '..#.s..#....#..t.#..', '..#....#....#....#..', '....................', '....................', '..P.....cccc.....r..', '........cccc........', '....................', '....................', '..#....#....#....#..', '..#.t..#....#..s.#..', '..#....#....#....#..', '..Q.................'],
  ['....................', '.....##########.....', '.....#........#.....', '.....#..p..r..#.....', '.....#........#.....', '.....###.cc.###.....', '..P................f', '...................f', '.....###.cc.###.....', '.....#........#.....', '.....#..r.....#.....', '.....#........#.....', '.....##########.....', '..Q.................'],
  ['oooooo........oooooo', '....................', '...g.....##.....g...', '.........##.........', '....ccc......ccc....', '....c..........c....', '..P.c....ww....c....', '....c..........c....', '....ccc......ccc....', '.........##.........', '...g.....##.....y...', '....................', '....................', '..Q...........oooooo'],
  ['...................f', '...#..........#..s..', '...#...####...#.....', '...#...#..#...#.....', '...#...#.p#...#.....', '...........r........', '..P.................', '...........r........', '...#...#..#...#.....', '...#...#..#...#.....', '...#...####...#.....', '...#..........#..s..', '....................', '..Q................f'],
  ['....................', '....######..######..', '....#..y.....y...#..', '....#............#..', '....#..cccccccc..#..', '.......c......c.....', '..P....c..kk..c.....', '.......c......c.....', '....#..cccccccc..#..', '....#............#..', '....#..y.....y...#..', '....######..######..', '....................', '..Q.................'],
  ['.........##.........', '...t.....##.....t...', '.........##.........', '...oooo..##..oooo...', '....................', '.....#........#.....', '..P..#..pwwp..#.....', '.....#........#.....', '....................', '...oooo..##..oooo...', '.........##.........', '...t.....##.....t...', '.........##.........', '..Q.................'],
  ['....................', '..##..##..##..##..##', '....................', '..s.....r.....s.....', '....................', '##..##..##..##..##..', '..P.................', '....................', '..##..##..##..##..##', '....................', '..s.....r..z..k.....', '....................', '##..##..##..##..##..', '..Q.................'],
  ['....................', '....#c#c#c#c#c#c#...', '....c.........w.c...', '....#..........y#...', '....c...#####...c...', '....#...#...#...#...', '..P.c...#.k.#...c...', '....#...#...#...#...', '....c...##.##...c...', '....#..........p#...', '....c.........w.c...', '....#c#c#c#c#c#c#...', '....................', '..Q.................'],
  ['oooo..........oooo..', 'o..o..r....r..o..o..', 'oooo..........oooo..', '......#....#........', '......#.cc.#........', '..........p...z.....', '..P.................', '...........p........', '......#.cc.#........', '......#....#........', 'oooo..........oooo..', 'o..o..s....s..o..o..', 'oooo..........oooo..', '..Q.................'],
  ['....................', '.##.##.##.##.##.##..', '.#k................#', '.#...ccccccccccc...#', '.#...c.........c...#', '.....c..##.##..c....', '..P..c..#.w.#..c..w.', '.....c..##.##..c....', '.#...c.........c...#', '.#...ccccccccccc...#', '.#k................#', '.##.##.##.##.##.##..', '....................', '..Q.................'],
  ['.........#..........', '..s......#......s...', '.........#..........', '...ccc...#...ccc....', '...c.c.......c.c....', '...ccc..k.k..ccc....', '..P......#.....z....', '...ccc..p.p..ccc....', '...c.c.......c.c....', '...ccc...#...ccc....', '.........#..........', '..w......#......w...', '.........#..........', '..Q......#..........'],
  ['....................', '..#######..#######..', '..#..k.........k.#..', '..#..............#..', '..#..##cccccc##..#..', '.....#........#.....', '..P..#..kppk..#.....', '.....#........#.....', '..#..##cccccc##..#..', '..#..............#..', '..#..w.........w.#..', '..#######..#######..', '....................', '..Q.................'],
];
/** Boss arenas: 'B' the boss, '?' the places for its escort (filled from the first, as many as the mission has). Aisles at least 2 tiles wide. */
export const BOSS_ARENAS: string[][] = [
  ['....................', '....................', '...##..........##...', '...#.....?......#...', '....................', '......c..?...?......', '..P...c.....B..?....', '......c..?...?......', '....................', '...#............#...', '...##..........##...', '....................', '....................', '..Q.................'],
  ['....................', '...#................', '...#....?.........?.', '....................', '.......oo...cc......', '.......oo...cc...?..', '..P..............B..', '.......oo...cc...?..', '.......oo...cc......', '....................', '...#....?.........?.', '...#................', '....................', '..Q.................'],
  ['....................', '.....##......##.....', '.....#..?.....#.....', '.........?..........', '..c..........c..?...', '....................', '..P.........B.......', '....................', '..c..........c..?...', '.........?..........', '.....#..?.....#.....', '.....##......##.....', '....................', '..Q.................'],
];
/** Every fifth mission (display number 5, 10, 15 ...) is a boss mission. `n` is the 0-based mission index. */
export const isBossMission = (n: number) => n >= 0 && (n + 1) % 5 === 0;
/** Which boss mission it is (0 for mission 5, 1 for mission 10, ...). */
export const bossNo = (n: number) => Math.floor(n / 5);
/** The 0-based mission index of the normal (non-boss) mission k: the bosses are slotted in after every fourth one. */
export const missionOfNormal = (k: number) => k + Math.floor(k / 4);
/** The normal mission number behind mission index n (n must not be a boss mission). */
export const normalOf = (n: number) => n - Math.floor(n / 5);
/** The boss arena of boss mission b: its escort grows (2, 3, 4, 5, then 6) and gets tougher with every boss. */
export function bossMission(b: number): string[] {
  const pool = b < 1 ? 'gt' : b < 2 ? 'yrs' : b < 3 ? 'rpw' : 'pwk', count = Math.min(6, 2 + b);
  let i = 0;
  return BOSS_ARENAS[b % BOSS_ARENAS.length].map((r) => r.replace(/\?/g, () => (i < count ? pool[i++ % pool.length] : '.')));
}
/** Normal missions after the 20th are built at random, harder every time. */
export function genMission(n: number, rnd = Math.random): string[] {
  const g = Array.from({ length: ROWS }, () => Array(COLS).fill('.'));
  const put = (x: number, y: number, c: string) => { if (x >= 0 && y >= 0 && x < COLS && y < ROWS) { g[y][x] = c; g[ROWS - 1 - y][COLS - 1 - x] = c === 'c' || c === '#' || c === 'o' ? c : g[ROWS - 1 - y][COLS - 1 - x]; } };
  for (let i = 0; i < 9; i++) {
    const x = 4 + Math.floor(rnd() * 14), y = Math.floor(rnd() * ROWS), len = 2 + Math.floor(rnd() * 4), v = rnd() < 0.5, c = rnd() < 0.6 ? '#' : rnd() < 0.6 ? 'c' : 'o';
    for (let k = 0; k < len; k++) put(v ? x : x + k, v ? y + k : y, c);
  }
  for (let y = 4; y <= 9; y++) for (let x = 0; x <= 4; x++) g[y][x] = '.';
  g[6][2] = 'P'; g[13][2] = '.'; g[12][2] = 'Q'; g[12][1] = '.'; g[12][3] = '.'; g[11][2] = '.';
  const pool = 'grtyspfz' + (n > 25 ? 'wk' : 'w');
  const count = Math.min(9, 4 + Math.floor((n - 20) / 3));
  for (let i = 0, tries = 0; i < count && tries < 300; tries++) {
    const x = 9 + Math.floor(rnd() * 11), y = Math.floor(rnd() * ROWS);
    if (g[y][x] === '.') { g[y][x] = pool[Math.floor(rnd() * pool.length)]; i++; }
  }
  return g.map((r) => r.join(''));
}
/** The map of mission index n (0-based): every fifth one is a boss arena, the 20 hand-built missions fill the rest, then random ones. */
export const missionMap = (n: number, rnd = Math.random) => {
  if (isBossMission(n)) return bossMission(bossNo(n));
  const k = normalOf(n);
  return k < MISSIONS.length ? MISSIONS[k] : genMission(k, rnd);
};
export const enemyCount = (rows: string[]) => rows.join('').split('').filter((c) => KIND_OF[c]).length;
/** Lives: 3 to start, one more for every 5 missions cleared. */
export const bonusLife = (cleared: number) => cleared > 0 && cleared % 5 === 0;
/** What a mission run is worth: grows with every cleared mission, slowly while the enemies are harmless and
 *  steeply once they shoot back for real (hunters from mission 7, commanders from 10). Before 2.29.0 it was
 *  1 + 0.22c + 0.018c², which paid ×1.24 for the single slow rust bucket of mission 1.
 *  Now: 1 → ×1.05, 3 → ×1.27, 5 → ×1.65, 10 → ×3.30, 15 → ×5.95, 20 → ×9.60. */
export const multFor = (cleared: number) => Math.round((1 + 0.03 * cleared + 0.02 * cleared * cleared) * 100) / 100;

// ---------- the world ----------
/** A fresh world for mission n. `players`: ids of the human tanks (1 or 2). `gone`: enemy slots already destroyed (kept on a retry). */
export function newWorld(n: number, players: string[], gone: number[] = [], rnd = Math.random, custom?: string[], paints?: Record<string, string>): World {
  const rows = custom ?? missionMap(n, rnd);
  const grid = rows.map((r) => r.split(''));
  const w: World = { mission: n, grid, tanks: [], shells: [], mines: [], booms: [], tracks: [], scorch: [], t: 0, seq: 1, events: [], dirty: true, debris: [], shake: 0, flag: null };
  let slot = 0;
  const pts = { P: null as null | [number, number], Q: null as null | [number, number] };
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const c = grid[y][x];
    if (c === 'P' || c === 'Q') { pts[c] = [x, y]; grid[y][x] = '.'; }
    else if (KIND_OF[c]) {
      grid[y][x] = '.';
      const s = slot++;
      if (!gone.includes(s)) w.tanks.push(mk(w, KIND_OF[c], 'e', x, y, Math.PI, s));
    }
  }
  const P = pts.P ?? [2, 6], Q = pts.Q ?? [P[0], Math.min(ROWS - 1, P[1] + 2)];
  players.forEach((pid, i) => { const t = mk(w, 'player', 'p', ...(i ? Q : P), 0, -1 - i); t.pid = pid; if (paints?.[pid]) t.paint = paints[pid]; w.tanks.push(t); });
  return w;
}
function mk(w: World, kind: Kind, team: Team, gx: number, gy: number, a: number, spawn: number): Tank {
  const t: Tank = { id: w.seq++, kind, team, x: gx * T + T / 2, y: gy * T + T / 2, body: a, turret: a, alive: true, cool: team === 'p' ? 0 : 1 + Math.random(), mineCool: team === 'p' ? 0 : 2, vx: 0, vy: 0, goal: [], think: 0, want: a, aimOk: false, odo: 0, seen: 0, spawn, key: 0 };
  if (kind === 'sapper') t.hp = t.hpMax = SAPPER_HP;
  if (kind === 'dozer') t.hp = t.hpMax = DOZER_HP;
  if (kind === 'boss') { t.hp = bossHp(bossNo(w.mission)); t.hpMax = t.hp; t.armor = t.armorMax = BOSS_ARMOR; t.armorT = 0; t.flare = 0; t.flareCd = 0; }
  return t;
}
const cell = (w: World, x: number, y: number) => { const gx = Math.floor(x / T), gy = Math.floor(y / T); return gx < 0 || gy < 0 || gx >= COLS || gy >= ROWS ? '#' : w.grid[gy][gx]; };
/** Blocks shells: tin blocks and crates. */
export const hard = (w: World, x: number, y: number) => { const c = cell(w, x, y); return c === '#' || c === 'c'; };
/** Blocks tanks: also holes. */
const blocked = (w: World, x: number, y: number) => { const c = cell(w, x, y); return c === '#' || c === 'c' || c === 'o'; };
/** Circle (radius rad-1) against the blocked cells: exact distance to each cell rectangle, not corner samples. */
function tankFits(w: World, x: number, y: number, rad: number) {
  const r = rad - 1;
  for (let gy = Math.floor((y - r) / T); gy <= Math.floor((y + r) / T); gy++) for (let gx = Math.floor((x - r) / T); gx <= Math.floor((x + r) / T); gx++) {
    if (!blocked(w, gx * T + 1, gy * T + 1)) continue;
    const dx = x - Math.max(gx * T, Math.min(x, gx * T + T)), dy = y - Math.max(gy * T, Math.min(y, gy * T + T));
    if (dx * dx + dy * dy < r * r) return false;
  }
  return true;
}
const ang = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const turnTo = (a: number, b: number, max: number) => { const d = ang(b - a); return Math.abs(d) <= max ? b : a + Math.sign(d) * max; };

/** Follows a shell from (x, y) at angle a: the first tank it would hit (or null), checking up to `len` pixels. */
export function trace(w: World, x: number, y: number, a: number, bounces: number, len = 1400, skip = -1): Tank | null {
  let vx = Math.cos(a) * 4, vy = Math.sin(a) * 4, b = bounces;
  for (let d = 0; d < len; d += 4) {
    const nx = x + vx;
    if (hard(w, nx, y)) { if (b-- <= 0) return null; vx = -vx; } else x = nx;
    const ny = y + vy;
    if (hard(w, x, ny)) { if (b-- <= 0) return null; vy = -vy; } else y = ny;
    for (const t of w.tanks) if (t.alive && t.id !== skip && (x - t.x) ** 2 + (y - t.y) ** 2 < (radiusOf(t) + 2) ** 2) return t;
  }
  return null;
}
/** The flight path of a shell from (x, y) at angle a, as the same wall bounces as trace(): start, every bounce point and the end
 *  (first tank touched, the wall where it pops, or after `len` pixels). For the aiming aid; does not change the world. */
export function shellPath(w: World, x: number, y: number, a: number, bounces: number, len = 900, skip = -1): { x: number; y: number }[] {
  let vx = Math.cos(a) * 4, vy = Math.sin(a) * 4, b = bounces;
  const pts = [{ x, y }];
  for (let d = 0; d < len; d += 4) {
    const nx = x + vx;
    if (hard(w, nx, y)) { if (b-- <= 0) break; vx = -vx; pts.push({ x, y }); } else x = nx;
    const ny = y + vy;
    if (hard(w, x, ny)) { if (b-- <= 0) break; vy = -vy; pts.push({ x, y }); } else y = ny;
    if (w.tanks.some((t) => t.alive && t.id !== skip && (x - t.x) ** 2 + (y - t.y) ** 2 < (radiusOf(t) + 2) ** 2)) break;
  }
  pts.push({ x, y });
  return pts;
}
const muzzle = (t: Tank) => ({ x: t.x + Math.cos(t.turret) * (radiusOf(t) + 9), y: t.y + Math.sin(t.turret) * (radiusOf(t) + 9) });

/** SPEC of a tank; a boss with a human at the wheel uses the BOSS_PLAYER values. */
const specOf = (t: Tank): Spec => (t.kind === 'boss' && t.pid ? { ...SPEC.boss, speed: BOSS_PLAYER.speed, cd: BOSS_PLAYER.cd, max: BOSS_PLAYER.max } : SPEC[t.kind]);
function fire(w: World, t: Tank) {
  const s = specOf(t);
  if (t.cool > 0 || w.shells.filter((x) => x.owner === t.id).length >= s.max) return false;
  const m = muzzle(t);
  if (hard(w, m.x, m.y)) return false; // barrel in a wall
  w.shells.push({ id: w.seq++, x: m.x, y: m.y, vx: Math.cos(t.turret) * s.shell, vy: Math.sin(t.turret) * s.shell, b: s.bounce, owner: t.id, team: t.team, rocket: !!s.rocket, age: 0, side: t.side, heavy: t.kind === 'boss', hp: t.kind === 'boss' ? HEAVY_HP : undefined });
  t.cool = s.cd[0] + Math.random() * (s.cd[1] - s.cd[0]);
  w.events.push(s.rocket ? 'rocket' : 'fire');
  return true;
}
function layMine(w: World, t: Tank) {
  const s = specOf(t);
  if (t.mineCool > 0 || w.mines.filter((m) => m.owner === t.id).length >= (s.mines ?? 0)) return;
  if (w.mines.some((m) => (m.x - t.x) ** 2 + (m.y - t.y) ** 2 < 30 * 30)) return;
  w.mines.push({ id: w.seq++, x: t.x, y: t.y, owner: t.id, team: t.team, t: 0, side: t.side });
  t.mineCool = t.team === 'p' ? 0.4 : (s.mineCd ?? 4);
  w.events.push('mine');
}
function explode(w: World, x: number, y: number) {
  w.booms.push({ x, y, t: 0, big: true });
  w.scorch.push({ x, y, r: BLAST * 0.7 });
  w.events.push('boom');
  w.shake = Math.max(w.shake, 0.35);
  for (const t of w.tanks) if (t.alive && (t.x - x) ** 2 + (t.y - y) ** 2 < (BLAST + radiusOf(t) * 0.4) ** 2) hit(w, t, 2, t.x, t.y);
  w.shells = w.shells.filter((s) => (s.x - x) ** 2 + (s.y - y) ** 2 > BLAST * BLAST);
  // cardboard crates inside the blast are gone
  for (let gy = 0; gy < ROWS; gy++) for (let gx = 0; gx < COLS; gx++) {
    if (w.grid[gy][gx] !== 'c') continue;
    const cx = Math.max(gx * T, Math.min(x, gx * T + T)), cy = Math.max(gy * T, Math.min(y, gy * T + T));
    if ((cx - x) ** 2 + (cy - y) ** 2 < BLAST * BLAST * 0.8) { w.grid[gy][gx] = '.'; w.dirty = true; w.booms.push({ x: gx * T + T / 2, y: gy * T + T / 2, t: 0.1, big: false }); scraps(w, gx * T + T / 2, gy * T + T / 2, 'crate', 9, 22); }
  }
  // other mines nearby go off too
  const chain = w.mines.filter((m) => (m.x - x) ** 2 + (m.y - y) ** 2 < BLAST * BLAST);
  w.mines = w.mines.filter((m) => !chain.includes(m));
  for (const m of chain) explode(w, m.x, m.y);
}
/** A hit of `n` points at (x, y). Ordinary tanks die at once; the boss (hp set) loses hp, flashes and is safe for a moment. Returns true when it was destroyed. */
function hit(w: World, t: Tank, n: number, x: number, y: number) {
  if (w.lobby && t.team === 'p') return false; // lobby: nobody is hurt
  if (t.hp === undefined) { kill(w, t); return true; }
  if (!t.alive || (t.inv ?? 0) > 0) return false;
  t.armorT = 0;
  if (t.armor) { // an intact plate takes the hit: no hp lost
    t.armor = Math.max(0, t.armor - n); t.inv = ARMOR_INV;
    w.booms.push({ x, y, t: 0, big: false });
    w.shake = Math.max(w.shake, 0.2);
    w.events.push('armor');
    if (!t.armor) w.events.push('armorbreak');
    return false;
  }
  t.hp -= n;
  if (t.hp <= 0) { t.hp = 0; kill(w, t); return true; }
  t.inv = t.kind === 'boss' ? 0.15 : 0.1;
  w.booms.push({ x, y, t: 0, big: false });
  w.shake = Math.max(w.shake, 0.15);
  w.events.push(t.kind === 'boss' ? 'hurt' : 'dent'); // hp lost (boss: armour gone; others: a dent, still alive)
  return false;
}
function kill(w: World, t: Tank) {
  if (!t.alive) return;
  t.alive = false;
  const boss = t.kind === 'boss';
  w.booms.push({ x: t.x, y: t.y, t: 0, big: true });
  if (boss) for (const [dx, dy] of [[-18, -10], [16, 12], [4, -20]]) w.booms.push({ x: t.x + dx, y: t.y + dy, t: 0.12, big: true });
  w.scorch.push({ x: t.x, y: t.y, r: boss ? 48 : 30 });
  scraps(w, t.x, t.y, t.paint ?? (t.kind === 'player' && t.spawn === -2 ? 'player2' : t.kind), boss ? 34 : 12, boss ? 46 : 30);
  w.shake = Math.max(w.shake, boss ? 0.9 : t.team === 'p' ? 0.7 : 0.4);
  if (w.lobby && t.kind === 'dummy') t.respawn = 3;
  w.events.push(t.team === 'p' ? 'lost' : 'kill');
}
/** Leaves n scraps of kind k scattered within r around (x, y). */
function scraps(w: World, x: number, y: number, k: string, n: number, r: number) {
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, d = Math.random() * r; w.debris.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, a: Math.random() * 6.3, s: 3 + Math.random() * 6, k }); }
  if (w.debris.length > 500) w.debris.splice(0, w.debris.length - 500);
}

// ---------- enemy brains ----------
type Camp = { team: Team; side?: number };
/** Who fights whom: in versus every side for itself (same side = friends), otherwise player team against enemies. */
export const hostile = (w: World, a: Camp, b: Camp) => (w.versus ? a.side !== b.side : a.team !== b.team);
function pathTo(w: World, from: Tank, tx: number, ty: number): { x: number; y: number }[] {
  const rad = radiusOf(from), wide = rad > T / 2 - 1; // a fat tank only takes cells it fits into
  const sx = Math.floor(from.x / T), sy = Math.floor(from.y / T), gx = Math.floor(tx / T), gy = Math.floor(ty / T);
  const prev = new Map<number, number>(), q = [sy * COLS + sx];
  prev.set(q[0], -1);
  // ties: keep going the way the tank already drives (no flip-flopping between equal routes)
  const last = Math.abs(from.vx) > Math.abs(from.vy) ? (from.vx > 0 ? 0 : 1) : from.vy > 0 ? 2 : from.vy < 0 ? 3 : -1;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  if (last > 0) dirs.unshift(dirs.splice(last, 1)[0]);
  while (q.length) {
    const c = q.shift()!;
    if (c === gy * COLS + gx) break;
    const x = c % COLS, y = Math.floor(c / COLS);
    for (const [dx, dy] of dirs) {
      const nx = x + dx, ny = y + dy, k = ny * COLS + nx;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || prev.has(k) || '#co'.includes(w.grid[ny][nx]) || (wide && !tankFits(w, nx * T + T / 2, ny * T + T / 2, rad))) continue;
      if (from.kind !== 'dozer' && w.mines.some((m) => Math.abs(m.x - (nx * T + T / 2)) < T && Math.abs(m.y - (ny * T + T / 2)) < T)) continue;
      prev.set(k, c); q.push(k);
    }
  }
  if (!prev.has(gy * COLS + gx)) return [];
  const out: { x: number; y: number }[] = [];
  for (let c = gy * COLS + gx; c !== -1 && c !== sy * COLS + sx; c = prev.get(c)!) out.unshift({ x: (c % COLS) * T + T / 2, y: Math.floor(c / COLS) * T + T / 2 });
  return out.slice(0, 6);
}
/** AI boss: a salvo of 2-3 heavy shells in a small fan, then a long pause. Silent in the first 1.5 s of a round (spawn protection). */
function salvo(w: World, t: Tank, rnd: () => number) {
  if (w.t < 1.5 || t.cool > 0) return;
  if (!t.burst) { t.burst = rnd() < 0.5 ? 2 : 3; t.shots = t.burst; w.events.push('salvo'); }
  const a = t.turret;
  t.turret = a + (t.shots! - t.burst - (t.shots! - 1) / 2) * 0.16;
  const ok = fire(w, t);
  t.turret = a;
  if (!ok) return;
  t.burst--;
  t.cool = t.burst ? 0.2 : 2.6 + rnd() * 1.4;
}
/** Boss flare: shells of the other camp within FLARE_R are destroyed for FLARE_TIME s; then FLARE_CD s of rest. */
function flareOn(w: World, t: Tank) {
  if (t.kind !== 'boss' || (t.flareCd ?? 0) > 0 || (t.flare ?? 0) > 0) return;
  t.flare = FLARE_TIME; t.flareCd = FLARE_CD; w.events.push('flare');
}
/** Looks `reach` px along the flight of shell `sh` (wall bounces included, as trace()): where it would pass tank t,
 *  as the distance flown and the direction it has there; null when it does not come close. */
function incoming(w: World, t: Tank, sh: Shell, reach: number): { d: number; x: number; y: number; dx: number; dy: number } | null {
  const sp = Math.hypot(sh.vx, sh.vy) || 1;
  let x = sh.x, y = sh.y, vx = (sh.vx / sp) * 4, vy = (sh.vy / sp) * 4, b = sh.b;
  const r2 = (radiusOf(t) + shellR(sh) + 14) ** 2;
  for (let d = 0; d < reach; d += 4) {
    if (hard(w, x + vx, y)) { if (b-- <= 0) return null; vx = -vx; } else x += vx;
    if (hard(w, x, y + vy)) { if (b-- <= 0) return null; vy = -vy; } else y += vy;
    if ((x - t.x) ** 2 + (y - t.y) ** 2 < r2) return { d, x, y, dx: vx / 4, dy: vy / 4 };
  }
  return null;
}
function brain(w: World, t: Tank, dt: number, rnd: () => number) {
  const s = SPEC[t.kind];
  const foes = w.tanks.filter((x) => x.alive && hostile(w, t, x));
  if (!foes.length) return;
  const dist = (x: Tank) => Math.hypot(x.x - t.x, x.y - t.y);
  const near = foes.reduce((a, b) => (dist(a) < dist(b) ? a : b));
  // stick to a foe for at least 2 s and only switch when the other one is clearly closer
  let foe = foes.find((x) => x.id === t.foeId);
  t.foeHold = (t.foeHold ?? 0) - dt;
  if (!foe || (t.foeHold <= 0 && near !== foe && dist(near) < dist(foe) * 0.7)) { foe = near; t.foeId = near.id; t.foeHold = 2; }
  if (t.kind === 'boss') { // flare against shells arriving within half a second: at once against two, now and then against one
    let n = 0;
    for (const sh of w.shells) if (hostile(w, t, sh) && incoming(w, t, sh, Math.hypot(sh.vx, sh.vy) * 0.5)) n++;
    if (n >= 2 || (n === 1 && rnd() < dt * 2)) flareOn(w, t);
  }
  t.think -= dt;
  // aiming
  if (t.think <= 0) {
    t.think = s.aim === 'bank' ? 0.45 : 0.25;
    const hitsFoe = (a: number) => { const r = radiusOf(t) + 9, m = { x: t.x + Math.cos(a) * r, y: t.y + Math.sin(a) * r }; const h = trace(w, m.x, m.y, a, s.bounce, 1400, t.id); return !!h && hostile(w, t, h); };
    let want = Math.atan2(foe.y - t.y, foe.x - t.x);
    if (s.aim === 'lead') {
      const d = Math.hypot(foe.x - t.x, foe.y - t.y), time = d / s.shell;
      want = Math.atan2(foe.y + foe.vy * time - t.y, foe.x + foe.vx * time - t.x);
    }
    if (s.noise) want += (rnd() - 0.5) * s.noise * 2;
    let ok = hitsFoe(want);
    if (!ok && (s.aim === 'bank' || s.bounce > 0)) {
      // look for a bank shot around the walls
      const tries = s.aim === 'bank' ? 90 : 24;
      for (let i = 0; i < tries && !ok; i++) {
        const a = s.aim === 'bank' ? (i / tries) * Math.PI * 2 : want + (rnd() - 0.5) * 1.6;
        if (hitsFoe(a)) { want = a; ok = true; }
      }
    }
    t.want = want; t.aimOk = ok;
    // otherwise idle the turret around a little
    if (!ok && s.aim !== 'bank') t.want = t.turret + (rnd() - 0.5) * 1.2;
  }
  t.turret = turnTo(t.turret, t.want, s.turn * dt);
  if (t.aimOk && Math.abs(ang(t.turret - t.want)) < 0.06) {
    // never fire into a friend
    const m = muzzle(t), h = trace(w, m.x, m.y, t.turret, s.bounce, 1400, t.id);
    if (h && hostile(w, t, h)) { if (t.kind === 'boss') salvo(w, t, rnd); else fire(w, t); }
  }
  // mines
  t.mineCool -= dt;
  if (s.mines && t.mineCool <= 0 && rnd() < dt * 0.6) layMine(w, t);
  // driving
  if (!s.speed) { t.vx = t.vy = 0; return; }
  if (t.kind === 'boss') { // now and then a ramming run at a near foe it cannot shoot at
    t.lungeCd = (t.lungeCd ?? 0) - dt;
    if ((t.lunge ?? 0) > 0) { t.lunge! -= dt; const d = dist(foe) || 1; t.vx = ((foe.x - t.x) / d) * 62; t.vy = ((foe.y - t.y) / d) * 62; return; }
    if (w.t > 1.5 && !t.aimOk && t.lungeCd <= 0 && dist(foe) < 150 && rnd() < dt * 0.8) { t.lunge = 1.2; t.lungeCd = 7; }
  }
  let mx = 0, my = 0;
  // dodge incoming shells (flight path incl. wall bounces, so also after a rebound) and keep away from mines (dodge side remembered: no jitter)
  let dodging = false;
  if (t.kind === 'scout' && (t.dodgeT ?? 0) > 0) { t.dodgeT! -= dt; mx += t.dmx!; my += t.dmy!; dodging = true; } // a scout holds its sprint for 0.4 s
  else if (s.dodge || t.kind === 'scout') {
    for (const sh of w.shells) {
      if (!hostile(w, t, sh)) continue;
      const h = incoming(w, t, sh, 240);
      if (!h) continue;
      const side = (t.x - h.x) * h.dy - (t.y - h.y) * h.dx; // which side of the flight line (at the point where it comes close)
      if (Math.abs(side) > 4) t.dsign = Math.sign(side);
      const sg = t.dsign ?? 1;
      mx += h.dy * sg * 2; my += -h.dx * sg * 2; dodging = true;
    }
    if (dodging && t.kind === 'scout') { t.dodgeT = 0.4; t.dmx = mx; t.dmy = my; }
  }
  for (const m of w.mines) if (t.kind !== 'dozer') { const d = Math.hypot(t.x - m.x, t.y - m.y) || 1; if (d < BLAST + 20) { const k = 2 * Math.min(1, (BLAST + 20 - d) / 25); mx += (t.x - m.x) / d * k; my += (t.y - m.y) / d * k; dodging = true; } }
  let hold = false;
  if (!dodging) {
    t.replan = (t.replan ?? 0) - dt;
    let want: { x: number; y: number } | null = null;
    let sprint = false;
    if (t.kind === 'dozer') { // ram the nearest foe (run-up with a sprint, started at a distance and kept to its end: no dithering); a near player mine first if it is closer
      t.lungeCd = (t.lungeCd ?? 0) - dt;
      if ((t.lunge ?? 0) > 0) { t.lunge! -= dt; sprint = true; }
      else if (t.lungeCd <= 0 && dist(near) > 60 && dist(near) < 240) { t.lunge = DOZER_RUN; t.lungeCd = DOZER_RUN_CD; }
      let tx = near.x, ty = near.y, best = dist(near);
      for (const m of w.mines) { const d = Math.hypot(m.x - t.x, m.y - t.y); if (hostile(w, t, m) && d < DOZER_MINE_SEEK && d < best) { best = d; tx = m.x; ty = m.y; } }
      want = { x: tx, y: ty }; t.sprint = sprint;
      if (best < 60) { t.goal = [{ x: tx, y: ty }]; t.replan = 0.3; } // close: straight at it
    } else if (s.move === 'chase') {
      // close in, but stop at a fighting distance; inside the band [0.75, 1.15] x keep it stands still
      const d = dist(foe), keep = t.kind === 'shadow' ? 120 : t.kind === 'boss' ? 230 : 170;
      // the boss only stands still with a clear line of fire; otherwise it creeps on to find one
      if (d >= keep * 0.75 && d <= keep * 1.15 && (t.kind !== 'boss' || t.aimOk)) { t.goal = []; hold = true; }
      else {
        const k = d > keep || (t.kind === 'boss' && !t.aimOk) ? 1 : -0.6;
        want = { x: t.x + (foe.x - t.x) * 0.6 * k + (rnd() - 0.5) * 80, y: t.y + (foe.y - t.y) * 0.6 * k + (rnd() - 0.5) * 80 };
      }
    } else if (t.kind === 'scout' && rnd() < 0.35) want = { x: foe.x + (rnd() - 0.5) * 60, y: foe.y + (rnd() - 0.5) * 60 }; // now and then it rushes at you
    else want = { x: t.x + (rnd() - 0.5) * 320, y: t.y + (rnd() - 0.5) * 320 };
    if (want && t.replan <= 0) {
      t.goal = pathTo(w, t, Math.max(T, Math.min(AW - T, want.x)), Math.max(T, Math.min(AH - T, want.y)));
      t.replan = t.kind === 'dozer' ? 0.5 : t.goal.length ? 2 + rnd() * 2 : 0.6; // no route: wait before trying again
    }
    const g = hold ? undefined : t.goal[0];
    if (g) { const d = Math.hypot(g.x - t.x, g.y - t.y); if (d < 6) { t.goal.shift(); if (!t.goal.length) t.replan = Math.min(t.replan, 0.2); } else { mx += (g.x - t.x) / d; my += (g.y - t.y) / d; } }
  }
  const len = Math.hypot(mx, my);
  if (len < 0.15) { t.vx = t.vy = 0; return; } // dead zone: impulses cancel out, stand still
  const sp = t.kind === 'dozer' && t.sprint ? DOZER_SPRINT : s.speed;
  t.vx = (mx / len) * sp; t.vy = (my / len) * sp;
}

/** Advances the world by dt seconds. inputs: per player id. */
export function step(w: World, dt: number, inputs: Record<string, Input>, rnd = Math.random) {
  w.t += dt;
  w.shake = Math.max(0, w.shake - dt);
  for (const t of w.tanks) {
    if (!t.alive) {
      if (w.lobby && t.respawn !== undefined && (t.respawn -= dt) <= 0) { t.respawn = undefined; t.alive = true; t.cool = 1; }
      continue;
    }
    t.cool -= dt;
    if (t.inv) t.inv = Math.max(0, t.inv - dt);
    if (t.flare) t.flare = Math.max(0, t.flare - dt);
    if (t.flareCd) t.flareCd = Math.max(0, t.flareCd - dt);
    if (t.ram) for (const k in t.ram) t.ram[k] = Math.max(0, t.ram[k] - dt);
    if (t.armorMax && t.armor! < t.armorMax && (t.armorT = (t.armorT ?? 0) + dt) >= ARMOR_REGEN) { t.armor!++; t.armorT = 0; w.events.push('armorup'); }
    if (t.team === 'p') {
      const i = inputs[t.pid ?? ''];
      t.mineCool -= dt;
      if (i) {
        const l = Math.hypot(i.mx, i.my);
        const sp = specOf(t).speed;
        t.vx = l > 0.1 ? (i.mx / Math.max(1, l)) * sp : 0; t.vy = l > 0.1 ? (i.my / Math.max(1, l)) * sp : 0;
        t.turret = i.aim;
        if (i.fire) fire(w, t);
        if (i.mine) layMine(w, t);
        if (i.alt) flareOn(w, t);
      } else t.vx = t.vy = 0;
    } else brain(w, t, dt, rnd);
    // drive: the body turns towards where it goes, the tread links roll along (key)
    if (t.vx || t.vy) {
      const a = Math.atan2(t.vy, t.vx);
      const d = ang(a - t.body);
      // a tank can drive backwards: pick the nearer of both ends
      const target = Math.abs(d) > Math.PI / 2 ? a + Math.PI : a;
      t.body = turnTo(t.body, t.kind === 'dozer' ? a : target, 7 * dt); // a dozer never reverses: the shield stays in front
      const nx = t.x + t.vx * dt, ny = t.y + t.vy * dt;
      const ox = t.x, oy = t.y;
      const rad = radiusOf(t);
      if (tankFits(w, nx, t.y, rad)) t.x = nx;
      if (tankFits(w, t.x, ny, rad)) t.y = ny;
      const moved = Math.hypot(t.x - ox, t.y - oy);
      t.odo += moved; t.key += moved * 0.08;
      if (t.odo > 9) { t.odo = 0; w.tracks.push({ x: t.x, y: t.y, a: t.body, t: w.t }); }
      if (moved < 0.01 && t.team === 'e') { t.goal = []; t.replan = Math.min(t.replan ?? 0, 0.3); }
    }
    t.seen = SPEC[t.kind].stealth && w.t > 2.5 ? Math.max(0, t.seen - dt) : 1;
  }
  // a boss or dozer that touches a foe rams it: one hit for the foe; the boss pays one hp (never its last one), the dozer is shielded
  if (!w.lobby) for (const b of w.tanks) {
    if (!b.alive || (b.kind !== 'boss' && b.kind !== 'dozer')) continue;
    for (const v of w.tanks) {
      if (v === b || !v.alive || !hostile(w, b, v) || (b.ram?.[v.id] ?? 0) > 0 || Math.hypot(v.x - b.x, v.y - b.y) > radiusOf(b) + radiusOf(v) + 2) continue;
      (b.ram ??= {})[v.id] = RAM_CD;
      w.events.push('ram'); w.shake = Math.max(w.shake, 0.3);
      hit(w, v, 1, (v.x + b.x) / 2, (v.y + b.y) / 2);
      if (b.kind === 'boss' && b.hp! > 1) { b.hp!--; w.events.push('hurt'); }
    }
  }
  // a dozer rolling over a mine defuses it: gone without a bang
  for (const d of w.tanks) if (d.alive && d.kind === 'dozer') {
    const keep = w.mines.filter((m) => (m.x - d.x) ** 2 + (m.y - d.y) ** 2 >= DOZER_DEFUSE_R ** 2);
    for (let i = keep.length; i < w.mines.length; i++) w.events.push('defuse');
    w.mines = keep;
  }
  // tanks push each other apart
  for (const a of w.tanks) for (const b of w.tanks) {
    if (a.id >= b.id || !a.alive || !b.alive) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = radiusOf(a) + radiusOf(b);
    if (d > 0 && d < min) {
      const p = (min - d) / 2, ux = dx / d, uy = dy / d;
      if (tankFits(w, a.x - ux * p, a.y - uy * p, radiusOf(a))) { a.x -= ux * p; a.y -= uy * p; }
      if (tankFits(w, b.x + ux * p, b.y + uy * p, radiusOf(b))) { b.x += ux * p; b.y += uy * p; }
    }
  }
  // shells
  const dead = new Set<number>();
  for (const b of w.tanks) if (b.alive && (b.flare ?? 0) > 0) for (const s of w.shells) { // flare: hostile shells close to the boss are destroyed
    if (dead.has(s.id) || !hostile(w, b, s) || (s.x - b.x) ** 2 + (s.y - b.y) ** 2 > FLARE_R * FLARE_R) continue;
    dead.add(s.id); w.booms.push({ x: s.x, y: s.y, t: 0, big: false }); w.events.push('pop');
  }
  for (const s of w.shells) {
    s.age += dt;
    const n = Math.ceil((Math.hypot(s.vx, s.vy) * dt) / 3);
    for (let k = 0; k < n && !dead.has(s.id); k++) {
      const sx = (s.vx * dt) / n, sy = (s.vy * dt) / n;
      if (hard(w, s.x + sx, s.y)) { if (s.b-- <= 0) { dead.add(s.id); w.booms.push({ x: s.x, y: s.y, t: 0, big: false }); w.events.push('pop'); break; } s.vx = -s.vx; w.events.push('bounce'); } else s.x += sx;
      if (hard(w, s.x, s.y + sy)) { if (s.b-- <= 0) { dead.add(s.id); w.booms.push({ x: s.x, y: s.y, t: 0, big: false }); w.events.push('pop'); break; } s.vy = -s.vy; w.events.push('bounce'); } else s.y += sy;
      for (const t of w.tanks) {
        if (!t.alive || (t.id === s.owner && s.age < 0.25)) continue;
        if ((t.x - s.x) ** 2 + (t.y - s.y) ** 2 < (radiusOf(t) + shellR(s)) ** 2) {
          if (t.armorMax && hostile(w, t, s) && (t.inv ?? 0) > 0) { // armour still ringing: the shell glances off
            const nx = s.x - t.x, ny = s.y - t.y, d = Math.hypot(nx, ny) || 1, dot = (s.vx * nx + s.vy * ny) / d;
            if (dot < 0) { s.vx -= 2 * dot * nx / d; s.vy -= 2 * dot * ny / d; }
            const r = radiusOf(t) + shellR(s) + 1; s.x = t.x + nx / d * r; s.y = t.y + ny / d * r; s.age = 0;
            w.events.push('bounce'); break;
          }
          if (t.kind === 'dozer' && Math.abs(ang(Math.atan2(s.y - t.y, s.x - t.x) - t.body)) < DOZER_SHIELD) { // front shield: the shell is swallowed
            dead.add(s.id); w.booms.push({ x: s.x, y: s.y, t: 0, big: false }); w.events.push('clang'); break;
          }
          if (t.kind !== 'boss' || s.team === 'p' || w.versus) hit(w, t, 1, s.x, s.y);
          dead.add(s.id); break;
        } // the boss shrugs off its escort's shells
      }
      for (const m of w.mines) if ((m.x - s.x) ** 2 + (m.y - s.y) ** 2 < (MINE_R + shellR(s)) ** 2) { dead.add(s.id); m.t = 1e9; }
    }
    // a tank with stealth shows itself for a moment when it fires
    if (s.age < dt * 1.5) { const o = w.tanks.find((t) => t.id === s.owner); if (o) o.seen = 1; }
  }
  // shells shoot each other down
  for (const a of w.shells) for (const b of w.shells) {
    if (a.id >= b.id || dead.has(a.id) || dead.has(b.id)) continue;
    if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 < (shellR(a) + shellR(b) + 2) ** 2) {
      if (!a.heavy !== !b.heavy) { // a normal shell against a heavy one: the normal one is gone, the heavy one takes a hit
        const [n, h] = a.heavy ? [b, a] : [a, b];
        dead.add(n.id); h.hp = (h.hp ?? HEAVY_HP) - 1;
        w.booms.push({ x: n.x, y: n.y, t: 0, big: false });
        if (h.hp > 0) { h.vx *= 0.92; h.vy *= 0.92; w.events.push('shellhit'); continue; }
        dead.add(h.id); w.events.push('pop'); continue;
      }
      dead.add(a.id); dead.add(b.id); w.booms.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, t: 0, big: false }); w.events.push('pop'); }
  }
  w.shells = w.shells.filter((s) => !dead.has(s.id));
  // mines: armed after a moment, go off when an enemy rolls close, when shot or when the fuse runs out (10 s)
  const going: Mine[] = [];
  for (const m of w.mines) {
    m.t += dt;
    const near = m.t > 0.6 && w.tanks.some((t) => t.alive && hostile(w, t, m) && t.kind !== 'dozer' && (t.x - m.x) ** 2 + (t.y - m.y) ** 2 < (42 + radiusOf(t) - TANK_R) ** 2);
    if (near || m.t > 10) going.push(m);
  }
  if (going.length) { w.mines = w.mines.filter((m) => !going.includes(m)); for (const m of going) explode(w, m.x, m.y); }
  for (const b of w.booms) b.t += dt;
  w.booms = w.booms.filter((b) => b.t < (b.big ? 0.9 : 0.4));
  if (w.tracks.length > 900) w.tracks.splice(0, w.tracks.length - 900);
  if (w.scorch.length > 60) w.scorch.splice(0, w.scorch.length - 60);
}
/** The round is decided and the scene holds still (after HOLD_S): nothing may fly or blow up any more. */
export const HOLD_S = 0.35;
export function freezeWorld(w: World) { w.shells = []; w.mines = []; }
export const cleared = (w: World) => !w.lobby && !w.tanks.some((t) => t.alive && t.team === 'e');
export const wiped = (w: World) => !w.lobby && !w.tanks.some((t) => t.alive && t.team === 'p');
/** Enemy slots destroyed so far (they stay destroyed when the mission is tried again). */
export const goneSlots = (w: World, before: number[]) => [...before, ...w.tanks.filter((t) => t.team === 'e' && !t.alive).map((t) => t.spawn)];

// ---------- versus: no stake, no campaign; first side to win 3 rounds takes the match ----------
/** Four-fold symmetric maps (so every corner is as good as every other), built from the top left quarter (10 x 7).
 *  Spawns: 1 top left, 2 bottom right, 3 bottom left, 4 top right. */
const quad4 = (q: string[]) => {
  const top = q.map((r) => r + [...r].reverse().join('')), g = [...top, ...[...top].reverse()].map((r) => r.split(''));
  g[1][1] = '1'; g[12][18] = '2'; g[12][1] = '3'; g[1][18] = '4';
  return g.map((r) => r.join(''));
};
export const VS_MAPS: string[][] = [
  ['..........', '..........', '...#..cc..', '...#......', '.......o..', '..cc......', '......####'], // the slab
  ['..........', '.....#....', '.....#....', '..oo......', '..oo..cc..', '..........', '#.......oo'], // the pits
  ['..........', '..........', '.####.....', '.........c', '....#.....', '....#..cc.', '..........'], // the walls
].map(quad4);
/** Who sits where, in the order humans take the seats (host first): 1v1 host vs guest, 2v2 host and guest as a team
 *  against two bots, free-for-all everybody on their own. Empty seats are bots. */
const VS_SEATS: Record<VsMode, { slot: string; side: number }[]> = {
  '1v1': [{ slot: '1', side: 0 }, { slot: '2', side: 1 }],
  '2v2': [{ slot: '1', side: 0 }, { slot: '3', side: 0 }, { slot: '2', side: 1 }, { slot: '4', side: 1 }],
  ffa: [{ slot: '1', side: 0 }, { slot: '2', side: 1 }, { slot: '3', side: 2 }, { slot: '4', side: 3 }],
  // two against the boss: seats 0 and 1 are the team (side 0), seat 2 is the boss (side 1; AI unless a human takes the seat)
  '2v1': [{ slot: '1', side: 0 }, { slot: '3', side: 0 }, { slot: '2', side: 1 }],
};
export const newVersus = (mode: VsMode): Versus => ({ mode, wins: Array(mode === 'ffa' ? 4 : 2).fill(0), round: 1, target: 3 });
/** A fresh versus round on map `map`. `humans`: ids of the human tanks, one entry per seat in VS_SEATS order (host first);
 *  an empty string '' leaves that seat to a bot (so in '2v1' ['a', '', 'c'] = a plays the team, c drives the boss, the second team seat is a bot;
 *  ['a', 'b'] = two humans against the AI boss). `paints`: their chosen colours.
 *  Everybody gets a different colour from PLAYER_PAINTS (humans keep theirs where possible, bots take what is free). */
export function newVersusWorld(mode: VsMode, map: number, humans: string[], paints: Record<string, string> = {}, rnd = Math.random, v: Versus = newVersus(mode)): World {
  const grid = VS_MAPS[map % VS_MAPS.length].map((r) => r.split(''));
  const w: World = { mission: v.round - 1, grid, tanks: [], shells: [], mines: [], booms: [], tracks: [], scorch: [], t: 0, seq: 1, events: [], dirty: true, debris: [], shake: 0, flag: null, versus: { ...v, wins: [...v.wins] } };
  const at: Record<string, [number, number]> = {};
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (grid[y][x] >= '1' && grid[y][x] <= '4') { at[grid[y][x]] = [x, y]; grid[y][x] = '.'; }
  const seats = VS_SEATS[mode], used = new Set<string>();
  const pick = (want?: string) => { const k = want && !used.has(want) && (PLAYER_PAINTS as readonly string[]).includes(want) ? want : PLAYER_PAINTS.find((p) => !used.has(p))!; used.add(k); return k; };
  const mine = humans.slice(0, seats.length).map((pid) => (pid ? pick(paints[pid]) : ''));
  seats.forEach(({ slot, side }, i) => {
    const [gx, gy] = at[slot], human = !!mine[i], boss = mode === '2v1' && side === 1;
    const t = mk(w, boss ? 'boss' : human ? 'player' : 'bot', human ? 'p' : 'e', gx, gy, Math.atan2(AH / 2 - (gy * T + T / 2), AW / 2 - (gx * T + T / 2)), human ? -1 - i : i);
    if (human) t.pid = humans[i];
    if (boss) t.hp = t.hpMax = BOSS_PLAYER.hp; // armour comes from mk()
    t.paint = human ? mine[i] : pick(); t.side = side;
    w.tanks.push(t);
  });
  return w;
}
/** The side that wins the round: null while two or more sides are alive, -1 when everybody is gone (draw). */
export function roundWinner(w: World): number | null {
  const alive = new Set(w.tanks.filter((t) => t.alive).map((t) => t.side));
  return alive.size > 1 ? null : alive.size ? [...alive][0]! : -1;
}
/** The side that has won enough rounds, or -1. */
export const matchWinner = (v: Versus) => v.wins.findIndex((n) => n >= v.target);

// ---------- boss rush: wave after wave of bosses ----------
/** Bosses in a wave: 1, from wave 3 two, from wave 6 three (maximum). */
export const rushBosses = (wave: number) => (wave >= 6 ? 3 : wave >= 3 ? 2 : 1);
/** Escort tanks in a wave (without the bosses): grows with the wave; the arena has room for 6 slots in all. */
export const rushEnemies = (wave: number) => Math.min(7 - rushBosses(wave), wave + 1);
/** Hits a boss takes in a wave: 5, one more every second wave, at most 8. */
export const rushHp = (wave: number) => Math.min(8, BOSS_HP + Math.floor((wave - 1) / 2));
/** A fresh boss rush world for wave `wave` (1, 2, ...); `players` as in the campaign. Arenas rotate through BOSS_ARENAS. */
export function newRushWorld(wave: number, players: string[], rnd = Math.random, paints?: Record<string, string>): World {
  const nb = rushBosses(wave), ne = rushEnemies(wave), pool = wave < 3 ? 'gft' : wave < 5 ? 'yrs' : wave < 8 ? 'rpwz' : 'pwkz';
  let i = 0, e = 0;
  const rows = BOSS_ARENAS[(wave - 1) % BOSS_ARENAS.length].map((r) => r.replace(/\?/g, () => (i++ < nb - 1 ? 'B' : e < ne ? pool[e++ % pool.length] : '.')));
  const w = newWorld(wave - 1, players, [], rnd, rows, paints);
  w.rush = wave;
  for (const t of w.tanks) if (t.kind === 'boss') t.hp = t.hpMax = rushHp(wave);
  return w;
}

// ---------- the lobby playground: a small open arena to practise in while waiting ----------
const LOBBY_MAP = open2({ 3: '..P.......cc....d....', 5: '..........cc........', 7: '..................d.', 8: '..........cc........', 10: '..........cc....d...' });
function open2(rows: Record<number, string>) { return Array.from({ length: ROWS }, (_, y) => (rows[y] ?? '....................').slice(0, COLS)); }
/** The lobby world: everybody's tank (only the own one gets input), a few crates and three targets that come back 3 s after being shot.
 *  Nobody dies here, and cleared()/wiped() never end it. */
export function newLobbyWorld(players: string[], paints?: Record<string, string>): World {
  const w = newWorld(0, players, [], Math.random, LOBBY_MAP, paints);
  w.lobby = true;
  const rows = [6, 8, 4, 10, 2, 12];
  w.tanks.filter((t) => t.team === 'p').forEach((t, i) => { t.x = 2 * T + T / 2; t.y = rows[i % rows.length] * T + T / 2; t.spawn = -1 - i; });
  return w;
}

// ---------- the training: five short lessons ----------
export type Lesson = { map: string[]; goal: 'reach' | 'kill' | 'crates'; flag?: [number, number]; de: [string, string]; en: [string, string] };
const open = (rows: Record<number, string>) => Array.from({ length: ROWS }, (_, y) => rows[y] ?? '....................');
export const LESSONS: Lesson[] = [
  { map: open({ 6: '..P.................' }), goal: 'reach', flag: [16, 6], de: ['Fahren', 'Fahr mit WASD oder den Pfeiltasten zur Fahne. Am Handy mit dem Stick unten links.'], en: ['Driving', 'Drive to the flag with WASD or the arrow keys. On a phone use the stick bottom left.'] },
  { map: open({ 6: '..P...........d.....' }), goal: 'kill', de: ['Schiessen', 'Der Turm folgt der Maus. Ziel auf die Zielscheibe und klick (am Handy: tippen).'], en: ['Shooting', 'The turret follows the mouse. Aim at the target and click (on a phone: tap).'] },
  { map: open({ 2: '........#...........', 3: '........#...........', 4: '........#...........', 5: '........#...........', 6: '..P.....#.....d.....', 7: '........#...........', 8: '........#...........', 9: '........#...........', 10: '........#...........', 11: '........#...........' }), goal: 'kill', de: ['Abpraller', 'Die Wand ist im Weg. Schiess schräg an den oberen oder unteren Rand: Geschosse prallen einmal ab.'], en: ['Bank shots', 'The wall is in the way. Fire at an angle off the top or bottom edge: shells bounce once.'] },
  { map: open({ 4: '..........cc........', 5: '..........cc........', 6: '..P.......cc........', 7: '..........cc........', 8: '..........cc........' }), goal: 'crates', de: ['Minen', 'Fahr an die Kartons, leg mit Leertaste (oder Rechtsklick, 💣) eine Mine und fahr schnell weg. Sprenge alle Kartons.'], en: ['Mines', 'Drive up to the cardboard boxes, lay a mine with Space (or right click, 💣) and get away fast. Blow up all boxes.'] },
  { map: open({ 3: '......#.....#.......', 6: '..P...........b.....', 9: '......#.....#.......' }), goal: 'kill', de: ['Ernstfall', 'Diese Rostlaube schiesst zurück. Schiess ihre Geschosse ab oder weich aus, dann erwisch sie.'], en: ['For real', 'This one shoots back. Shoot its shells down or dodge them, then get it.'] },
];
/** `players`: one id or two (co-op: both spawn, the lesson goal counts for the team). */
export function lessonWorld(i: number, players: string | string[], paints?: Record<string, string>): World {
  const l = LESSONS[i];
  const w = newWorld(0, [players].flat().slice(0, 2), [], Math.random, l.map, paints);
  if (l.flag) w.flag = { x: l.flag[0] * T + T / 2, y: l.flag[1] * T + T / 2 };
  for (const t of w.tanks) if (t.kind === 'rust') t.cool = 3;
  return w;
}
export function lessonDone(i: number, w: World) {
  const l = LESSONS[i];
  if (l.goal === 'reach') return !!w.flag && w.tanks.some((t) => t.team === 'p' && t.alive && Math.hypot(t.x - w.flag!.x, t.y - w.flag!.y) < 26);
  if (l.goal === 'crates') return !w.grid.some((r) => r.includes('c'));
  return cleared(w);
}
