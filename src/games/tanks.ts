// Pappkameraden (Cardboard Tanks): cardboard tanks in a big cardboard box. Clear every enemy tank in a mission without
// being hit. Shells bounce off walls, shells shoot each other down, mines go off when an enemy rolls by, when shot
// or after their fuse, and blow up cardboard crates. Holes in the floor stop tanks but not shells.
// Pure game logic: the page feeds inputs, calls step() and draws the world (lib/tankDraw.ts).
import { PLAYER_PAINTS } from '../lib/tanks3d/theme.ts';
import { rng } from '../lib/daily.ts';
import * as D from './dmath.ts';

const sq = (a: number) => a * a;
/** Tile size and the DEFAULT (normal) arena in tiles / px. A world carries its own `cols`/`rows`: use arenaW(w) / arenaH(w), not AW / AH. */
export const T = 40, COLS = 20, ROWS = 14, AW = COLS * T, AH = ROWS * T;
/** The three arena sizes as [cols, rows]. A grid defines its size itself (newWorld takes cols = row length, rows = number of rows). */
export type SizeKey = 'small' | 'normal' | 'large';
export const SIZES: Record<SizeKey, [number, number]> = { small: [16, 11], normal: [COLS, ROWS], large: [26, 17] };
/** The campaign ends after this mission (displayed number, boss missions counted; the last one is the final boss). */
export const CAMPAIGN_LEN = 30;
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
/** Hits a sapper, dart (arrow) and marksman (sniper) take; the dent event fires at the first hit (KIND_HP: hits per kind, boss/versus excluded). */
export const SAPPER_HP = 2, ARROW_HP = 2, SNIPER_HP = 2;
/** Hunter, weakened: slower fire, only 2 shells at a time, a lazier turret, and a lead that only covers 70 % of the foe's movement (+ a little aim noise). */
export const HUNTER = { cd: [0.8, 1.5] as [number, number], max: 2, turn: 2.6, lead: 0.7, noise: 0.08 };
/** Scout: after the foe came into its line of fire it needs SCOUT_REACT s of steady sight before it shoots, and it never shoots from closer than SCOUT_MIN_FIRE px. */
export const SCOUT_REACT = 0.6, SCOUT_MIN_FIRE = 110;
/** Scout, fair: it announces every shot (event 'aim', `windup` s of standing still, then it fires), turns its turret slowly (rad/s), and keeps SCOUT_KEEP px from the foe (flees when closer, never rushes at it). */
export const SCOUT_AIM_T = 0.35, SCOUT_TURN = 2.2, SCOUT_KEEP = 150;
/** Stealth (phantom, also as a skin): an AI tank cannot see a foe whose `seen` is at most STEALTH_SEEN: its aim gets STEALTH_NOISE rad of extra scatter and it finds no bank shots. */
export const STEALTH_SEEN = 0.3, STEALTH_NOISE = 0.6;
/** Shadow: after this many seconds without a shot it stops standing still and pushes in (flanks the foe at 60 % of its keep distance). */
export const SHADOW_PRESS = 2.5;
/** Sapper mines: pause (s) between two, minimum distance (px) to its own other mines, mines out at a time; it steers clear of its own mines within OWN_MINE_AVOID px. */
export const SAPPER_MINE = { cd: 6, gap: 170, max: 3 };
export const OWN_MINE_AVOID = BLAST + 45;
/** AI boss fire modes: 'salvo' (2-3 shells, short pause) or 'rapid' (single heavy shells). Near foe (< BOSS_RAPID_DIST px) = rapid, far (> BOSS_SALVO_DIST) = salvo,
 *  in between it swaps every BOSS_MODE_T[0..1] s. Pauses: salvo BOSS_SALVO_PAUSE s after a volley, rapid BOSS_RAPID_CD s between shots. */
export const BOSS_RAPID_DIST = 170, BOSS_SALVO_DIST = 260, BOSS_MODE_T: [number, number] = [3.5, 6];
export const BOSS_SALVO_PAUSE: [number, number] = [1.4, 2.2], BOSS_RAPID_CD: [number, number] = [0.5, 0.8];
/** Secret skins (a human drives another kind): kinds that stand still still get this speed (px/s); a killed test enemy is back after TEST_RESPAWN s. */
export const SKIN_MIN_SPEED = 45, TEST_RESPAWN = 2;
/** The plough tank (dozer): hits it takes, first normal mission it shows up in (1-based), half angle (rad) of its front shield (shells from inside the cone clang off),
 *  reach (px, centre distance) in which it defuses mines, sprint speed / time / pause of its ramming run, and how close a player mine must be to be sought out. */
export const DOZER_HP = 3, DOZER_AT = 15, DOZER_SHIELD = 0.96, DOZER_DEFUSE_R = 30, DOZER_SPRINT = 112, DOZER_RUN = 1.2, DOZER_RUN_CD = 3.5, DOZER_MINE_SEEK = 120;
/** Dozer, rounder: DOZER_STUN_HITS shield hits within DOZER_STUN_WINDOW s, and every mine it defuses, stun it for DOZER_STUN s (speed x DOZER_STUN_SLOW, no ram, no shot, no sprint; DOZER_POST_STUN_CD s more
 *  before the next run-up). Defusing takes DOZER_DEFUSE_T s inside DOZER_DEFUSE_R (speed x DOZER_DEFUSE_SLOW meanwhile): a mine shot in that time blows up and hurts the dozer (the shield only covers shells). */
export const DOZER_STUN = 1.2, DOZER_STUN_HITS = 3, DOZER_STUN_WINDOW = 3, DOZER_STUN_SLOW = 0.2, DOZER_DEFUSE_T = 0.7, DOZER_DEFUSE_SLOW = 0.3, DOZER_POST_STUN_CD = 2;
/** Boss against walls: a crate breaks after CRATE_HP s of pushing (BOSS_PUSH_CRATE per s) or at once from a heavy shell; a tin block ('#', not the outer frame) has BLOCK_HP, loses BOSS_PUSH_BLOCK per s of pushing
 *  and BOSS_SHELL_BLOCK per heavy shell, shows a crack every BLOCK_STAGE lost and breaks at 0. */
export const CRATE_HP = 1.2, BLOCK_HP = 8, BLOCK_STAGE = 2, BOSS_PUSH_CRATE = 1, BOSS_PUSH_BLOCK = 0.5, BOSS_SHELL_BLOCK = 1;
/** An AI boss with no route to its foe waits this long (s), then drives straight at it through crates and blocks. */
export const BOSS_SHOVE_WAIT = 3;
/** A human-driven boss (2vs1): quicker than the AI boss, a steadier gun, a little more armour. Overrides SPEC.boss while `pid` is set. */
export const BOSS_PLAYER = { speed: 62, cd: [0.45, 0.45] as [number, number], max: 3, hp: 6 };

export type Team = 'p' | 'e';
export type Kind = 'player' | 'dummy' | 'rust' | 'patrol' | 'arrow' | 'sapper' | 'hunter' | 'sniper' | 'commander' | 'phantom' | 'shadow' | 'bot' | 'boss' | 'scout' | 'dozer';
type Spec = {
  speed: number; turn: number; cd: [number, number]; max: number; bounce: number; shell: number; rocket?: boolean;
  mines?: number; mineCd?: number; aim: 'direct' | 'lead' | 'bank'; move: 'still' | 'wander' | 'chase'; dodge?: boolean; stealth?: boolean; noise?: number;
  /** Share (0-1) of the foe's movement the lead aim covers (1 = perfect). Min px to its own other mines when laying one. Seconds without a shot before it pushes in. */
  lead?: number; mineGap?: number; press?: number;
};
/** What hunter and commander share: they hunt, lead their shots, bank them once and dodge. */
const HUNT = { bounce: 1, aim: 'lead', move: 'chase', dodge: true } as const;
/** Each enemy kind: how it drives, aims and shoots. */
export const SPEC: Record<Kind, Spec> = {
  player: { speed: 95, turn: 99, cd: [PLAYER_CD, PLAYER_CD], max: 5, bounce: 1, shell: 190, mines: 2, aim: 'direct', move: 'still' },
  dummy: { speed: 0, turn: 0.6, cd: [99, 99], max: 0, bounce: 0, shell: 0, aim: 'direct', move: 'still' },
  rust: { speed: 0, turn: 1.1, cd: [2.8, 4.5], max: 1, bounce: 1, shell: 140, aim: 'direct', move: 'still', noise: 0.22 },
  patrol: { speed: 42, turn: 1.6, cd: [2, 3.4], max: 1, bounce: 1, shell: 150, aim: 'direct', move: 'wander', noise: 0.12 },
  arrow: { speed: 0, turn: 2.2, cd: [1.8, 3], max: 1, bounce: 0, shell: 330, rocket: true, aim: 'direct', move: 'still' },
  sapper: { speed: 70, turn: 1.6, cd: [2.4, 3.8], max: 1, bounce: 1, shell: 150, mines: SAPPER_MINE.max, mineCd: SAPPER_MINE.cd, mineGap: SAPPER_MINE.gap, aim: 'direct', move: 'wander', noise: 0.1 },
  hunter: { ...HUNT, speed: 72, turn: HUNTER.turn, cd: HUNTER.cd, max: HUNTER.max, shell: 185, lead: HUNTER.lead, noise: HUNTER.noise },
  sniper: { speed: 0, turn: 2.6, cd: [1.8, 2.8], max: 1, bounce: 2, shell: 320, rocket: true, aim: 'bank', move: 'still' },
  /** The hunter's style (hunts, leads, dodges, fires several shells) but quicker, tougher on the trigger and with a few mines. */
  commander: { ...HUNT, speed: 90, turn: 3.6, cd: [0.4, 0.9], max: 4, shell: 195, lead: 0.85, noise: 0.04, mines: 2, mineCd: 5 },
  phantom: { speed: 78, turn: 2.8, cd: [0.9, 1.8], max: 2, bounce: 1, shell: 190, aim: 'lead', move: 'chase', dodge: true, stealth: true },
  /** Armoured plough: slow, shield in front, rams the nearest foe and clears mines; fires rarely, lays none. */
  dozer: { speed: 70, turn: 1.8, cd: [4, 6], max: 1, bounce: 0, shell: 160, aim: 'direct', move: 'chase', noise: 0.1 },
  /** Small, fast and dim: darts about, sprays quick unaimed-ish shots, no mines, no dodging, no bank shots. */
  scout: { speed: 125, turn: SCOUT_TURN, cd: [0.5, 1], max: 2, bounce: 0, shell: 200, aim: 'direct', move: 'wander', noise: 0.2 },
  /** Boss of every fifth mission: big, slow, heavily armoured (BOSS_HP hits), fires bursts of shells and lays mines. */
  boss: { speed: 38, turn: 1.4, cd: [0.35, 1.6], max: 5, bounce: 1, shell: 160, mines: 3, mineCd: 7, aim: 'lead', move: 'chase', noise: 0.08 },
  /** Versus opponent (not in the campaign): a quick, dodging hunter that also lays a few mines. */
  bot: { speed: 82, turn: 3, cd: [0.6, 1.2], max: 3, bounce: 1, shell: 190, mines: 2, mineCd: 6, aim: 'lead', move: 'chase', dodge: true },
  shadow: { speed: 128, turn: 4.2, cd: [0.5, 1.1], max: 3, bounce: 0, shell: 340, rocket: true, mines: 2, mineCd: 4, aim: 'lead', move: 'chase', dodge: true, press: SHADOW_PRESS },
};
/** Hits an enemy of this kind takes before it dies (the dent event fires on every hit that does not kill); all other kinds die at once, the boss has its own hp. */
export const KIND_HP: Partial<Record<Kind, number>> = { sapper: SAPPER_HP, dozer: DOZER_HP, arrow: ARROW_HP, sniper: SNIPER_HP };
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
  /** Secret skin: a human at the wheel (kind stays 'player': no AI) that plays and looks like this kind (speed, fire rate, shell, hits, mines, shield, flare ...). The renderer draws the model of `as`. */
  as?: Kind;
  /** AI boss fire mode ('salvo' or 'rapid') and seconds until it may swap; world time of the last own shot; scout: seconds of steady line of fire. */
  mode?: 'salvo' | 'rapid'; modeT?: number; shotAt?: number; lock?: number;
  /** Dozer: seconds of stun left, shield hits in the current window and seconds until that window closes. Scout: seconds of its announced shot left (unset = not aiming). */
  stun?: number; clangs?: number; clangT?: number; windup?: number;
  /** AI boss: seconds without a route to its goal (unset = it has one); after BOSS_SHOVE_WAIT s it pushes straight at the foe through crates and blocks. */
  shove?: number;
  /** AI: waypoints out of the blast of the mine it just laid. */
  flee?: { x: number; y: number }[];
};
/** The kind that decides how a tank plays and looks: the skin if it has one. */
export const skinOf = (t: { kind: Kind; as?: Kind }): Kind => t.as ?? t.kind;
/** Collision radius of a tank in px (the boss is bigger). */
export const shellR = (s: { heavy?: boolean }) => (s.heavy ? SHELL_R_HEAVY : SHELL_R);
export const radiusOf = (t: { kind: Kind; as?: Kind }) => { const k = skinOf(t); return k === 'boss' ? BOSS_R : k === 'scout' ? SCOUT_R : TANK_R; };
/** Hits the boss of the nth boss mission takes (index of the boss mission, 0 = mission 5): one more every time, at most 8. */
export const bossHp = (bossNo: number) => Math.min(8, BOSS_HP + Math.max(0, bossNo));
export type Shell = { id: number; x: number; y: number; vx: number; vy: number; b: number; owner: number; team: Team; rocket: boolean; age: number; side?: number; heavy?: boolean;
  /** Hits left of a heavy shell (HEAVY_HP at the start); unset = 1. */
  hp?: number };
/** `def`: seconds a dozer has been defusing it (DOZER_DEFUSE_T). */
export type Mine = { id: number; x: number; y: number; owner: number; team: Team; t: number; side?: number; def?: number };
export type Boom = { x: number; y: number; t: number; big: boolean };
export type Mark = { x: number; y: number; a: number; t: number };
/** What stays on the floor: scraps of a crate, a broken tin block or a tank (k: 'crate', 'wood' = splinters of a broken '#' block, or the tank kind). */
export type ScrapKind = 'crate' | 'wood' | (string & {});
export type Scrap = { x: number; y: number; a: number; s: number; k: ScrapKind };
export type World = {
  /** Arena size in tiles (the grid is rows x cols). */
  cols: number; rows: number;
  mission: number; grid: string[][]; tanks: Tank[]; shells: Shell[]; mines: Mine[]; booms: Boom[]; tracks: Mark[]; scorch: { x: number; y: number; r: number }[];
  t: number; seq: number; events: string[]; dirty: boolean; debris: Scrap[]; shake: number; flag?: { x: number; y: number } | null;
  /** Set in versus matches: enmity is then decided by `side`, not by `team`. */
  versus?: Versus;
  /** Boss Rush wave (1, 2, ...) when this is a rush world. */
  rush?: number;
  /** Lobby playground: the player cannot die, practice targets come back, no cleared/wiped end. */
  lobby?: boolean;
  /** Test arena (newTestWorld): a killed enemy is back after TEST_RESPAWN s at full health and cleared() is never true; wiped() still works. */
  test?: boolean;
  /** Boss wear on walls, per cell (row * cols + col): hp left of a crate (CRATE_HP) or tin block (BLOCK_HP); a cell without an entry is intact. See wallWear(). */
  blockHp?: Record<number, number>;
};
/** Arena size in px of a world. */
export const arenaW = (w: { cols: number }) => w.cols * T;
export const arenaH = (w: { rows: number }) => w.rows * T;
/** Versus match state: `wins` per side (2 sides, or 4 in a free-for-all), the round being played, rounds needed to win. */
export type VsMode = '1v1' | '2v2' | 'ffa' | '2v1';
export type Versus = { mode: VsMode; wins: number[]; round: number; target: number };
export type Input = { mx: number; my: number; aim: number; fire: boolean; mine: boolean; alt?: boolean };
/** Input as the replay stores it: mx, my in steps of 1/256, aim in steps of 1/2048 rad (normalised to (-pi, pi] first). The page only feeds quantised inputs to step(). */
export function quantize(i: Input): Input {
  let a = D.atan2(D.sin(i.aim), D.cos(i.aim));
  if (a <= -Math.PI) a = Math.PI;
  const qa = Math.round(a * 2048);
  return { ...i, mx: Math.round(i.mx * 256) / 256, my: Math.round(i.my * 256) / 256, aim: (qa === -6434 ? 6434 : qa) / 2048 };
}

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
/** The hand-built "blast your way" mission (campaign level 26, normal mission BREAKOUT_AT, replacing the generated one): three chambers walled off by tin blocks ('#', unbreakable) with crate plugs ('c'):
 *  you start on the left, the foes sit behind the crates; mines and shots have to clear the way. Every foe is only reachable once crates are gone. */
export const BREAKOUT_AT = 20;
export const BREAKOUT: string[] = [
  '......#......#......', '......#......#......', '......#......#...r..', '......#..g...#......', '......#......c......', '......c......c...s..', '..P...c......#......',
  '......c...w..#..p...', '......c......#......', '......#......#......', '......#..y...c......', '......#......c...r..', '......#......#......', '..Q...#......#......',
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
export function bossMission(b: number, escort?: string): string[] {
  const pool = escort ?? (b < 1 ? 'gt' : b < 2 ? 'yrs' : b < 3 ? 'rpw' : 'pwk'), count = Math.min(6, 2 + b);
  let i = 0;
  return BOSS_ARENAS[b % BOSS_ARENAS.length].map((r) => r.replace(/\?/g, () => (i < count ? pool[i++ % pool.length] : '.')));
}
/** The final mission of the campaign (0-based index CAMPAIGN_LEN - 1): a boss mission with the toughest boss and escort. */
export const isFinalBoss = (n: number) => n === CAMPAIGN_LEN - 1;
/** The final boss (mission 30, campaign map only): more hits and plates than any other boss, and an escort with shadows and plough tanks too. */
export const FINAL_BOSS_HP = 11, FINAL_BOSS_ARMOR = 5, FINAL_ESCORT = 'pwkz';
/** Hand-built missions (normal index k, 0-based) that play in another arena size from mission 8 on: the same foes and cover, the map stretched or trimmed (fitMap). */
export const VARIANT_SIZE: Record<number, SizeKey> = { 6: 'small', 9: 'large', 11: 'small', 13: 'large', 15: 'small', 17: 'large' };
/** Arena size of campaign mission n (0-based): boss arenas and missions 1-7 are normal, six hand-built ones are small or large (VARIANT_SIZE), the generated ones alternate large and small. */
export const missionSize = (n: number): SizeKey => (isBossMission(n) || (normalOf(n) === BREAKOUT_AT) ? 'normal' : normalOf(n) < MISSIONS.length ? VARIANT_SIZE[normalOf(n)] ?? 'normal' : (normalOf(n) - MISSIONS.length) % 2 === 0 ? 'large' : 'small');
/** Can the player (P) walk to every foe? Crates count as open (a mine clears them), blocks and holes do not. Maps without a P count as fine. */
function foesReachable(g: string[][]): boolean {
  const cols = g[0].length, p = g.flat().indexOf('P');
  if (p < 0) return true;
  const seen = new Set<number>([p]), q = [p];
  while (q.length) { const c = q.pop()!, x = c % cols, y = Math.floor(c / cols); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, id = ny * cols + nx; if (nx >= 0 && ny >= 0 && nx < cols && ny < g.length && !seen.has(id) && !'#o'.includes(g[ny][nx])) { seen.add(id); q.push(id); } } }
  return g.every((r, y) => r.every((c, x) => !KIND_OF[c] || seen.has(y * cols + x)));
}
/** Makes the list of lines n long: duplicates the middle line (tanks and spawns left out) or drops the emptiest line without tanks/spawns that keeps every foe reachable. */
function fitLines(g: string[][], n: number, ok: (h: string[][]) => boolean): string[][] {
  g = g.map((r) => [...r]);
  while (g.length < n) { const i = g.length >> 1; g.splice(i, 0, g[i].map((c) => (KIND_OF[c] || c === 'P' || c === 'Q' ? '.' : c))); }
  while (g.length > n) {
    const mid = g.length / 2, free = g.map((r, i) => i).filter((i) => !g[i].some((c) => KIND_OF[c] || c === 'P' || c === 'Q'))
      .sort((a, b) => g[a].filter((c) => c !== '.').length - g[b].filter((c) => c !== '.').length || Math.abs(a - mid) - Math.abs(b - mid));
    const i = free.find((k) => ok(g.filter((_, j) => j !== k)));
    if (i === undefined) throw new Error('mission cannot be trimmed');
    g.splice(i, 1);
  }
  return g;
}
/** A hand-built map in another size: same foes, spawns and cover, with open ground added in the middle or empty strips cut out; every foe stays reachable. */
export function fitMap(src: string[], size: SizeKey): string[] {
  const [cols, rows] = SIZES[size], need = foesReachable(src.map((r) => [...r])), tr = (g: string[][]) => g[0].map((_, x) => g.map((r) => r[x]));
  let g = fitLines(src.map((r) => [...r]), rows, (h) => !need || foesReachable(h));
  g = tr(fitLines(tr(g), cols, (h) => !need || foesReachable(tr(h))));
  return g.map((r) => r.join(''));
}
const variants = new Map<number, string[]>();
/** Normal missions after the 20th are built from a seed, harder every time (k = normal mission number, 20 = the 21st).
 *  Size: SIZES[size]; the player starts at the left, the foes at the right; every foe can be reached on foot. Same rnd = same map. */
export function genMission(k: number, rnd = seeded(k), size: SizeKey = 'normal', count = Math.min(size === 'small' ? 7 : 9, 6 + (k - 20)), pool = 'grtyspfz' + (k >= 22 ? 'wk' : 'w')): string[] {
  const [cols, rows] = SIZES[size], py = (rows >> 1) - 1, qy = rows - 2;
  let g: string[][] = [];
  for (let attempt = 0, placed = 0; attempt < 30 && placed < count; attempt++) { // a layout that walls the player in leaves no room for the foes: draw another one
    g = Array.from({ length: rows }, () => Array(cols).fill('.'));
    const put = (x: number, y: number, c: string) => { if (x >= 0 && y >= 0 && x < cols && y < rows) { g[y][x] = c; g[rows - 1 - y][cols - 1 - x] = c === 'c' || c === '#' || c === 'o' ? c : g[rows - 1 - y][cols - 1 - x]; } };
    for (let i = 0; i < Math.round((9 * cols * rows) / (COLS * ROWS)); i++) {
      const x = 4 + Math.floor(rnd() * (cols - 6)), y = Math.floor(rnd() * rows), len = 2 + Math.floor(rnd() * 4), v = rnd() < 0.5, c = rnd() < 0.6 ? '#' : rnd() < 0.6 ? 'c' : 'o';
      for (let j = 0; j < len; j++) put(v ? x : x + j, v ? y + j : y, c);
    }
    for (let y = py - 2; y <= py + 3; y++) for (let x = 0; x <= 4; x++) g[y][x] = '.';
    for (const [x, y] of [[2, rows - 1], [1, qy], [3, qy], [2, qy - 1]]) g[y][x] = '.';
    g[py][2] = 'P'; g[qy][2] = 'Q';
    // foes only where the player can walk to (blocks, crates and holes stop a tank)
    const seen = new Set<number>([py * cols + 2]), q = [py * cols + 2];
    while (q.length) { const c = q.pop()!, x = c % cols, y = Math.floor(c / cols); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, id = ny * cols + nx; if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && !seen.has(id) && '.PQ'.includes(g[ny][nx])) { seen.add(id); q.push(id); } } }
    placed = 0;
    for (let tries = 0; placed < count && tries < 400; tries++) {
      const x = 9 + Math.floor(rnd() * (cols - 9)), y = Math.floor(rnd() * rows);
      if (g[y][x] === '.' && seen.has(y * cols + x)) { g[y][x] = pool[Math.floor(rnd() * pool.length)]; placed++; }
    }
  }
  return g.map((r) => r.join(''));
}
/** Seeded random for the generated missions: a mission looks the same every time (replay, retry, "play level n"). */
const seeded = (k: number) => rng(k * 7919 + 4242);
/** The map of mission index n (0-based, display number n + 1): every fifth one is a boss arena, the 20 hand-built missions fill the rest, then generated ones (the same map every time). */
export const missionMap = (n: number, rnd?: () => number, size: SizeKey = missionSize(n)) => {
  if (isBossMission(n)) return bossMission(bossNo(n), isFinalBoss(n) ? FINAL_ESCORT : undefined);
  const k = normalOf(n);
  if (k === BREAKOUT_AT) return BREAKOUT;
  if (k < MISSIONS.length && VARIANT_SIZE[k]) { if (!variants.has(k)) variants.set(k, fitMap(MISSIONS[k], VARIANT_SIZE[k])); return variants.get(k)!; }
  return k < MISSIONS.length ? MISSIONS[k] : genMission(k, rnd, size);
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
/** A fresh world for mission n (0-based; display number n + 1). Works for any n, so a cleared level can be started directly: newWorld(level - 1, ...).
 *  `players`: ids of the human tanks (1 or 2). `gone`: enemy slots already destroyed (kept on a retry). `rnd` rolls the start cooldowns of the enemies (the generated maps are seeded by the level: the same every time).
 *  `custom`: own grid rows - its size (row length x number of rows) is the arena size. `opts.size` picks the size of a GENERATED mission (hand-built and boss arenas keep theirs);
 *  `opts.skins`: secret skins per player id (the human drives the tank but plays and looks like that kind, see Tank.as). */
export function newWorld(n: number, players: string[], gone: number[] = [], rnd = Math.random, custom?: string[], paints?: Record<string, string>, opts: { size?: SizeKey; skins?: Record<string, Kind> } = {}): World {
  const rows = custom ?? missionMap(n, undefined, opts.size);
  const grid = rows.map((r) => r.split(''));
  const w: World = { cols: grid[0].length, rows: grid.length, mission: n, grid, tanks: [], shells: [], mines: [], booms: [], tracks: [], scorch: [], t: 0, seq: 1, events: [], dirty: true, debris: [], shake: 0, flag: null };
  let slot = 0;
  const pts = { P: null as null | [number, number], Q: null as null | [number, number] };
  for (let y = 0; y < w.rows; y++) for (let x = 0; x < w.cols; x++) {
    const c = grid[y][x];
    if (c === 'P' || c === 'Q') { pts[c] = [x, y]; grid[y][x] = '.'; }
    else if (KIND_OF[c]) {
      grid[y][x] = '.';
      const s = slot++;
      if (!gone.includes(s)) w.tanks.push(mk(w, KIND_OF[c], 'e', x, y, Math.PI, s, rnd));
    }
  }
  if (!custom && isFinalBoss(n)) for (const t of w.tanks) if (t.kind === 'boss') { t.hp = t.hpMax = FINAL_BOSS_HP; t.armor = t.armorMax = FINAL_BOSS_ARMOR; }
  const P = pts.P ?? [2, (w.rows >> 1) - 1], Q = pts.Q ?? [P[0], Math.min(w.rows - 1, P[1] + 2)];
  players.forEach((pid, i) => {
    const t = mk(w, 'player', 'p', ...(i ? Q : P), 0, -1 - i); t.pid = pid; if (paints?.[pid]) t.paint = paints[pid];
    if (opts.skins?.[pid]) skin(t, opts.skins[pid]);
    w.tanks.push(t);
  });
  return w;
}
/** The secret: tank t (a human) plays and looks like kind `as`: speed, fire rate, shell, hits, armour, mines, shield, flare. Not 'player'/'dummy'. */
function skin(t: Tank, as: Kind) {
  if (as === 'player' || as === 'dummy') return;
  t.as = as;
  const hp = as === 'boss' ? BOSS_PLAYER.hp : KIND_HP[as];
  if (hp) t.hp = t.hpMax = hp;
  if (as === 'boss') { t.armor = t.armorMax = BOSS_ARMOR; t.armorT = 0; t.flare = 0; t.flareCd = 0; }
}
function mk(w: World, kind: Kind, team: Team, gx: number, gy: number, a: number, spawn: number, rnd = Math.random): Tank {
  const t: Tank = { id: w.seq++, kind, team, x: gx * T + T / 2, y: gy * T + T / 2, body: a, turret: a, alive: true, cool: team === 'p' ? 0 : 1 + rnd(), mineCool: team === 'p' ? 0 : 2, vx: 0, vy: 0, goal: [], think: 0, want: a, aimOk: false, odo: 0, seen: 0, spawn, key: 0 };
  const hp = KIND_HP[kind];
  if (hp) t.hp = t.hpMax = hp;
  if (kind === 'boss') { t.hp = bossHp(bossNo(w.mission)); t.hpMax = t.hp; t.armor = t.armorMax = BOSS_ARMOR; t.armorT = 0; t.flare = 0; t.flareCd = 0; t.mode = 'salvo'; t.modeT = BOSS_MODE_T[0]; }
  return t;
}
const cell = (w: World, x: number, y: number) => { const gx = Math.floor(x / T), gy = Math.floor(y / T); return gx < 0 || gy < 0 || gx >= w.cols || gy >= w.rows ? '#' : w.grid[gy][gx]; };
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
const ang = (a: number) => D.atan2(D.sin(a), D.cos(a));
const turnTo = (a: number, b: number, max: number) => { const d = ang(b - a); return Math.abs(d) <= max ? b : a + Math.sign(d) * max; };

/** Follows a shell from (x, y) at angle a: the first tank it would hit (or null), checking up to `len` pixels. */
export function trace(w: World, x: number, y: number, a: number, bounces: number, len = 1400, skip = -1): Tank | null {
  let vx = D.cos(a) * 4, vy = D.sin(a) * 4, b = bounces;
  for (let d = 0; d < len; d += 4) {
    const nx = x + vx;
    if (hard(w, nx, y)) { if (b-- <= 0) return null; vx = -vx; } else x = nx;
    const ny = y + vy;
    if (hard(w, x, ny)) { if (b-- <= 0) return null; vy = -vy; } else y = ny;
    for (const t of w.tanks) if (t.alive && t.id !== skip && sq(x - t.x) + sq(y - t.y) < sq(radiusOf(t) + 2)) return t;
  }
  return null;
}
/** The flight path of a shell from (x, y) at angle a, as the same wall bounces as trace(): start, every bounce point and the end
 *  (first tank touched, the wall where it pops, or after `len` pixels). For the aiming aid; does not change the world. */
export function shellPath(w: World, x: number, y: number, a: number, bounces: number, len = 900, skip = -1): { x: number; y: number }[] {
  let vx = D.cos(a) * 4, vy = D.sin(a) * 4, b = bounces;
  const pts = [{ x, y }];
  for (let d = 0; d < len; d += 4) {
    const nx = x + vx;
    if (hard(w, nx, y)) { if (b-- <= 0) break; vx = -vx; pts.push({ x, y }); } else x = nx;
    const ny = y + vy;
    if (hard(w, x, ny)) { if (b-- <= 0) break; vy = -vy; pts.push({ x, y }); } else y = ny;
    if (w.tanks.some((t) => t.alive && t.id !== skip && sq(x - t.x) + sq(y - t.y) < sq(radiusOf(t) + 2))) break;
  }
  pts.push({ x, y });
  return pts;
}
const muzzle = (t: Tank) => ({ x: t.x + D.cos(t.turret) * (radiusOf(t) + 9), y: t.y + D.sin(t.turret) * (radiusOf(t) + 9) });

/** SPEC of a tank; a boss with a human at the wheel uses the BOSS_PLAYER values; a human with a skin plays the skin's SPEC (at least SKIN_MIN_SPEED fast). */
const specOf = (t: Tank): Spec => {
  const k = skinOf(t);
  if (k === 'boss' && t.pid) return { ...SPEC.boss, speed: BOSS_PLAYER.speed, cd: BOSS_PLAYER.cd, max: BOSS_PLAYER.max };
  return t.as && t.pid ? { ...SPEC[k], speed: Math.max(SPEC[k].speed, SKIN_MIN_SPEED) } : SPEC[t.kind];
};
function fire(w: World, t: Tank, rnd: () => number) {
  const s = specOf(t);
  if (t.cool > 0 || (t.stun ?? 0) > 0 || w.shells.filter((x) => x.owner === t.id).length >= s.max) return false;
  const m = muzzle(t);
  if (hard(w, m.x, m.y)) return false; // barrel in a wall
  w.shells.push({ id: w.seq++, x: m.x, y: m.y, vx: D.cos(t.turret) * s.shell, vy: D.sin(t.turret) * s.shell, b: s.bounce, owner: t.id, team: t.team, rocket: !!s.rocket, age: 0, side: t.side, heavy: skinOf(t) === 'boss', hp: skinOf(t) === 'boss' ? HEAVY_HP : undefined });
  t.shotAt = w.t;
  t.cool = s.cd[0] + rnd() * (s.cd[1] - s.cd[0]);
  w.events.push(s.rocket ? 'rocket' : 'fire');
  return true;
}
/** Route (cell centres) from t to the nearest cell at least r px from (x, y), a bit further than a blast from every mine already there; the route keeps out of those blasts; null when there is none. */
function escapeRoute(w: World, t: Tank, x: number, y: number, r: number): { x: number; y: number }[] | null {
  const start = Math.floor(t.y / T) * w.cols + Math.floor(t.x / T), prev = new Map<number, number>([[start, -1]]), q = [start];
  while (q.length) {
    const c = q.shift()!, cx = c % w.cols, cy = Math.floor(c / w.cols);
    const near = (d: number) => w.mines.some((m) => D.hypot(cx * T + T / 2 - m.x, cy * T + T / 2 - m.y) < d);
    if (c !== start && near(BLAST + 10)) continue;
    if (D.hypot(cx * T + T / 2 - x, cy * T + T / 2 - y) >= r && !near(BLAST + 25)) {
      const out: { x: number; y: number }[] = [];
      for (let k = c; k !== -1 && k !== start; k = prev.get(k)!) out.unshift({ x: (k % w.cols) * T + T / 2, y: Math.floor(k / w.cols) * T + T / 2 });
      return out;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy, k = ny * w.cols + nx;
      if (nx >= 0 && ny >= 0 && nx < w.cols && ny < w.rows && !prev.has(k) && !'#co'.includes(w.grid[ny][nx])) { prev.set(k, c); q.push(k); }
    }
  }
  return null;
}
function layMine(w: World, t: Tank) {
  const s = specOf(t);
  if (t.mineCool > 0 || w.mines.filter((m) => m.owner === t.id).length >= (s.mines ?? 0)) return;
  if (w.mines.some((m) => sq(m.x - t.x) + sq(m.y - t.y) < 30 * 30)) return;
  if (s.mineGap && !t.pid && w.mines.some((m) => m.owner === t.id && sq(m.x - t.x) + sq(m.y - t.y) < sq(s.mineGap!))) return; // keeps its mines apart
  const careful = t.kind === 'sapper' && !t.pid, out = careful ? escapeRoute(w, t, t.x, t.y, OWN_MINE_AVOID + 10) : null;
  if (careful && !out) return; // a sapper only lays a mine it can walk away from (other AI minelayers as ever)
  w.mines.push({ id: w.seq++, x: t.x, y: t.y, owner: t.id, team: t.team, t: 0, side: t.side });
  t.flee = out ?? undefined;
  t.mineCool = t.team === 'p' ? 0.4 : (s.mineCd ?? 4);
  w.events.push('mine');
}
function explode(w: World, x: number, y: number) {
  w.booms.push({ x, y, t: 0, big: true });
  w.scorch.push({ x, y, r: BLAST * 0.7 });
  w.events.push('boom');
  w.shake = Math.max(w.shake, 0.35);
  for (const t of w.tanks) if (t.alive && sq(t.x - x) + sq(t.y - y) < sq(BLAST + radiusOf(t) * 0.4)) hit(w, t, 2, t.x, t.y);
  w.shells = w.shells.filter((s) => sq(s.x - x) + sq(s.y - y) > BLAST * BLAST);
  // cardboard crates inside the blast are gone
  for (let gy = 0; gy < w.rows; gy++) for (let gx = 0; gx < w.cols; gx++) {
    if (w.grid[gy][gx] !== 'c') continue;
    const cx = Math.max(gx * T, Math.min(x, gx * T + T)), cy = Math.max(gy * T, Math.min(y, gy * T + T));
    if (sq(cx - x) + sq(cy - y) < BLAST * BLAST * 0.8) breakCell(w, gx, gy);
  }
  // other mines nearby go off too
  const chain = w.mines.filter((m) => sq(m.x - x) + sq(m.y - y) < BLAST * BLAST);
  w.mines = w.mines.filter((m) => !chain.includes(m));
  for (const m of chain) explode(w, m.x, m.y);
}
/** A crate or block cell is gone: floor, scraps, redraw. */
function breakCell(w: World, gx: number, gy: number) {
  const k: ScrapKind = w.grid[gy][gx] === '#' ? 'wood' : 'crate';
  w.grid[gy][gx] = '.'; w.dirty = true; if (w.blockHp) delete w.blockHp[gy * w.cols + gx];
  w.booms.push({ x: gx * T + T / 2, y: gy * T + T / 2, t: 0.1, big: false }); scraps(w, gx * T + T / 2, gy * T + T / 2, k, k === 'wood' ? 14 : 9, 22);
}
/** Boss damage `n` to a crate (CRATE_HP) or an inner tin block (BLOCK_HP; the outer frame never breaks). Events: 'crush' (crate gone), 'crack' (a new crack stage of a block), 'blockbreak'. True when the cell broke. */
function wallDamage(w: World, gx: number, gy: number, n: number): boolean {
  const c = w.grid[gy]?.[gx];
  if (c !== 'c' && !(c === '#' && gx > 0 && gy > 0 && gx < w.cols - 1 && gy < w.rows - 1)) return false;
  const full = c === 'c' ? CRATE_HP : BLOCK_HP, bh = (w.blockHp ??= {}), k = gy * w.cols + gx, before = bh[k] ?? full, after = before - n;
  if (after <= 1e-9) {
    breakCell(w, gx, gy); w.events.push(c === 'c' ? 'crush' : 'blockbreak'); w.shake = Math.max(w.shake, c === 'c' ? 0.25 : 0.5);
    return true;
  }
  bh[k] = after;
  if (c === '#' && Math.floor((full - after) / BLOCK_STAGE) > Math.floor((full - before) / BLOCK_STAGE)) { w.events.push('crack'); w.shake = Math.max(w.shake, 0.2); }
  return false;
}
/** How worn the crate / block at (gx, gy) is: 0 intact ... 1 about to go (for the cracks of the renderer); for a block also the crack stage = floor(wear * BLOCK_HP / BLOCK_STAGE). */
export function wallWear(w: World, gx: number, gy: number): number {
  const full = w.grid[gy]?.[gx] === 'c' ? CRATE_HP : BLOCK_HP, hp = w.blockHp?.[gy * w.cols + gx];
  return hp === undefined ? 0 : 1 - hp / full;
}
/** A boss pushing against a wall (it wanted to move along an axis but did not): its pressure wears down the crates and blocks in front of it. */
function press(w: World, t: Tank, dt: number, ox: number, oy: number) {
  const r = radiusOf(t) + 3, seen = new Map<string, [number, number]>();
  for (const ax of ['x', 'y'] as const) {
    const v = ax === 'x' ? t.vx : t.vy, d = ax === 'x' ? t.x - ox : t.y - oy;
    if (Math.abs(v) < 1 || Math.abs(d) > Math.abs(v * dt) * 0.5) continue; // not held back
    for (const o of [-0.6, 0, 0.6]) {
      const px = ax === 'x' ? t.x + Math.sign(v) * r : t.x + o * BOSS_R, py = ax === 'x' ? t.y + o * BOSS_R : t.y + Math.sign(v) * r;
      if (hard(w, px, py)) { const gx = Math.floor(px / T), gy = Math.floor(py / T); seen.set(gx + ',' + gy, [gx, gy]); }
    }
  }
  for (const [gx, gy] of seen.values()) wallDamage(w, gx, gy, dt * (w.grid[gy]?.[gx] === 'c' ? BOSS_PUSH_CRATE : BOSS_PUSH_BLOCK));
}
/** A heavy (boss) shell at a wall: a crate breaks at once (true: the shell is spent); a tin block takes BOSS_SHELL_BLOCK (the shell bounces as ever). */
function heavyHit(w: World, x: number, y: number): boolean {
  const gx = Math.floor(x / T), gy = Math.floor(y / T);
  if (w.grid[gy]?.[gx] === 'c') return wallDamage(w, gx, gy, CRATE_HP);
  wallDamage(w, gx, gy, BOSS_SHELL_BLOCK); return false;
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
  t.inv = skinOf(t) === 'boss' ? 0.15 : 0.1;
  w.booms.push({ x, y, t: 0, big: false });
  w.shake = Math.max(w.shake, 0.15);
  w.events.push(skinOf(t) === 'boss' ? 'hurt' : 'dent'); // hp lost (boss: armour gone; others: a dent, still alive)
  return false;
}
function kill(w: World, t: Tank) {
  if (!t.alive) return;
  t.alive = false;
  const boss = skinOf(t) === 'boss';
  w.booms.push({ x: t.x, y: t.y, t: 0, big: true });
  if (boss) for (const [dx, dy] of [[-18, -10], [16, 12], [4, -20]]) w.booms.push({ x: t.x + dx, y: t.y + dy, t: 0.12, big: true });
  w.scorch.push({ x: t.x, y: t.y, r: boss ? 48 : 30 });
  scraps(w, t.x, t.y, t.paint ?? (t.kind === 'player' && t.spawn === -2 ? 'player2' : skinOf(t)), boss ? 34 : 12, boss ? 46 : 30);
  w.shake = Math.max(w.shake, boss ? 0.9 : t.team === 'p' ? 0.7 : 0.4);
  if (w.lobby && t.kind === 'dummy') t.respawn = 3;
  if (w.test && t.team === 'e') t.respawn = TEST_RESPAWN;
  w.events.push(t.team === 'p' ? 'lost' : 'kill');
}
/** Leaves n scraps of kind k scattered within r around (x, y). */
function scraps(w: World, x: number, y: number, k: string, n: number, r: number) {
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, d = Math.random() * r; w.debris.push({ x: x + D.cos(a) * d, y: y + D.sin(a) * d, a: Math.random() * 6.3, s: 3 + Math.random() * 6, k }); }
  if (w.debris.length > 500) w.debris.splice(0, w.debris.length - 500);
}

// ---------- enemy brains ----------
type Camp = { team: Team; side?: number };
/** Who fights whom: in versus every side for itself (same side = friends), otherwise player team against enemies. */
export const hostile = (w: World, a: Camp, b: Camp) => (w.versus ? a.side !== b.side : a.team !== b.team);
/** Up to 6 waypoints (cell centres) of the shortest route from `from` to (tx, ty) around blocks, crates, holes and (not for a dozer) mines; [] when there is none. */
export function pathTo(w: World, from: Tank, tx: number, ty: number): { x: number; y: number }[] {
  const rad = radiusOf(from), wide = rad > T / 2 - 1; // a fat tank only takes cells it fits into
  const sx = Math.floor(from.x / T), sy = Math.floor(from.y / T), gx = Math.floor(tx / T), gy = Math.floor(ty / T);
  const prev = new Map<number, number>(), q = [sy * w.cols + sx];
  prev.set(q[0], -1);
  // ties: keep going the way the tank already drives (no flip-flopping between equal routes)
  const last = Math.abs(from.vx) > Math.abs(from.vy) ? (from.vx > 0 ? 0 : 1) : from.vy > 0 ? 2 : from.vy < 0 ? 3 : -1;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  if (last > 0) dirs.unshift(dirs.splice(last, 1)[0]);
  while (q.length) {
    const c = q.shift()!;
    if (c === gy * w.cols + gx) break;
    const x = c % w.cols, y = Math.floor(c / w.cols);
    for (const [dx, dy] of dirs) {
      const nx = x + dx, ny = y + dy, k = ny * w.cols + nx;
      if (nx < 0 || ny < 0 || nx >= w.cols || ny >= w.rows || prev.has(k) || '#co'.includes(w.grid[ny][nx]) || (wide && !tankFits(w, nx * T + T / 2, ny * T + T / 2, rad))) continue;
      if (from.kind !== 'dozer' && w.mines.some((m) => Math.abs(m.x - (nx * T + T / 2)) < T && Math.abs(m.y - (ny * T + T / 2)) < T)) continue;
      prev.set(k, c); q.push(k);
    }
  }
  if (!prev.has(gy * w.cols + gx)) return [];
  const out: { x: number; y: number }[] = [];
  for (let c = gy * w.cols + gx; c !== -1 && c !== sy * w.cols + sx; c = prev.get(c)!) out.unshift({ x: (c % w.cols) * T + T / 2, y: Math.floor(c / w.cols) * T + T / 2 });
  return out.slice(0, 6);
}
/** AI boss: a salvo of 2-3 heavy shells in a small fan, then a long pause. Silent in the first 1.5 s of a round (spawn protection). */
function salvo(w: World, t: Tank, rnd: () => number) {
  if (w.t < 1.5 || t.cool > 0) return;
  if (!t.burst) { t.burst = rnd() < 0.5 ? 2 : 3; t.shots = t.burst; w.events.push('salvo'); }
  const a = t.turret;
  t.turret = a + (t.shots! - t.burst - (t.shots! - 1) / 2) * 0.16;
  const ok = fire(w, t, rnd);
  t.turret = a;
  if (!ok) return;
  t.burst--;
  t.cool = t.burst ? 0.2 : BOSS_SALVO_PAUSE[0] + rnd() * (BOSS_SALVO_PAUSE[1] - BOSS_SALVO_PAUSE[0]);
}
/** AI boss, rapid mode: single heavy shells, one every BOSS_RAPID_CD s. */
function rapid(w: World, t: Tank, rnd: () => number) {
  if (w.t < 1.5 || t.cool > 0) return;
  if (fire(w, t, rnd)) t.cool = BOSS_RAPID_CD[0] + rnd() * (BOSS_RAPID_CD[1] - BOSS_RAPID_CD[0]);
}
/** AI boss: rapid when the foe is close, salvo when it is far, swapping every BOSS_MODE_T s in between (a running salvo is always finished). */
function bossMode(t: Tank, d: number, dt: number, rnd: () => number) {
  t.modeT = (t.modeT ?? 0) - dt;
  const forced = d < BOSS_RAPID_DIST ? 'rapid' : d > BOSS_SALVO_DIST ? 'salvo' : undefined, again = BOSS_MODE_T[0] + rnd() * (BOSS_MODE_T[1] - BOSS_MODE_T[0]);
  if (forced && t.mode !== forced) { t.mode = forced; t.modeT = BOSS_MODE_T[0]; }
  else if (t.modeT <= 0) { if (!forced) t.mode = t.mode === 'rapid' ? 'salvo' : 'rapid'; t.modeT = again; }
}
/** Boss flare: shells of the other camp within FLARE_R are destroyed for FLARE_TIME s; then FLARE_CD s of rest. */
function flareOn(w: World, t: Tank) {
  if (skinOf(t) !== 'boss' || (t.flareCd ?? 0) > 0 || (t.flare ?? 0) > 0) return;
  t.flare = FLARE_TIME; t.flareCd = FLARE_CD; w.events.push('flare');
}
/** Looks `reach` px along the flight of shell `sh` (wall bounces included, as trace()): where it would pass tank t,
 *  as the distance flown and the direction it has there; null when it does not come close. */
function incoming(w: World, t: Tank, sh: Shell, reach: number): { d: number; x: number; y: number; dx: number; dy: number } | null {
  const sp = D.hypot(sh.vx, sh.vy) || 1;
  let x = sh.x, y = sh.y, vx = (sh.vx / sp) * 4, vy = (sh.vy / sp) * 4, b = sh.b;
  const r2 = sq(radiusOf(t) + shellR(sh) + 14);
  for (let d = 0; d < reach; d += 4) {
    if (hard(w, x + vx, y)) { if (b-- <= 0) return null; vx = -vx; } else x += vx;
    if (hard(w, x, y + vy)) { if (b-- <= 0) return null; vy = -vy; } else y += vy;
    if (sq(x - t.x) + sq(y - t.y) < r2) return { d, x, y, dx: vx / 4, dy: vy / 4 };
  }
  return null;
}
/** Scout: announces its shot ('aim' event), stands still for SCOUT_AIM_T s, then true = fire now. Only starts when the gun is loaded. */
function scoutAim(w: World, t: Tank, dt: number): boolean {
  if (t.windup === undefined) { if (t.cool > 0) return false; t.windup = SCOUT_AIM_T; w.events.push('aim'); return false; }
  t.windup -= dt;
  if (t.windup > 0) return false;
  t.windup = undefined; return true;
}
function brain(w: World, t: Tank, dt: number, rnd: () => number) {
  const s = SPEC[t.kind];
  const foes = w.tanks.filter((x) => x.alive && hostile(w, t, x));
  if (!foes.length) return;
  const dist = (x: Tank) => D.hypot(x.x - t.x, x.y - t.y);
  const near = foes.reduce((a, b) => (dist(a) < dist(b) ? a : b));
  // stick to a foe for at least 2 s and only switch when the other one is clearly closer
  let foe = foes.find((x) => x.id === t.foeId);
  t.foeHold = (t.foeHold ?? 0) - dt;
  if (!foe || (t.foeHold <= 0 && near !== foe && dist(near) < dist(foe) * 0.7)) { foe = near; t.foeId = near.id; t.foeHold = 2; }
  if (t.kind === 'boss') { // flare against shells arriving within half a second: at once against two, now and then against one
    let n = 0;
    for (const sh of w.shells) if (hostile(w, t, sh) && incoming(w, t, sh, D.hypot(sh.vx, sh.vy) * 0.5)) n++;
    if (n >= 2 || (n === 1 && rnd() < dt * 2)) flareOn(w, t);
  }
  t.think -= dt;
  // aiming
  if (t.think <= 0) {
    t.think = s.aim === 'bank' ? 0.45 : 0.25;
    const hitsFoe = (a: number) => { const r = radiusOf(t) + 9, m = { x: t.x + D.cos(a) * r, y: t.y + D.sin(a) * r }; const h = trace(w, m.x, m.y, a, s.bounce, 1400, t.id); return !!h && hostile(w, t, h); };
    let want = D.atan2(foe.y - t.y, foe.x - t.x);
    if (s.aim === 'lead') {
      const d = D.hypot(foe.x - t.x, foe.y - t.y), time = d / s.shell;
      const lead = s.lead ?? 1;
      want = D.atan2(foe.y + foe.vy * time * lead - t.y, foe.x + foe.vx * time * lead - t.x);
    }
    if (s.noise) want += (rnd() - 0.5) * s.noise * 2;
    const hidden = !!SPEC[skinOf(foe)].stealth && foe.seen <= STEALTH_SEEN; // a cloaked foe: only a guess
    if (hidden) want += (rnd() - 0.5) * STEALTH_NOISE * 2;
    let ok = hitsFoe(want);
    if (!ok && !hidden && (s.aim === 'bank' || s.bounce > 0)) {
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
  // a scout needs a moment of steady sight (SCOUT_REACT) and some room (SCOUT_MIN_FIRE) before it shoots: no instant kill when it darts into view
  if (t.kind === 'scout') t.lock = t.aimOk ? (t.lock ?? 0) + dt : 0;
  const ready = t.kind !== 'scout' || ((t.lock ?? 0) >= SCOUT_REACT && dist(foe) >= SCOUT_MIN_FIRE);
  if (t.kind === 'boss') bossMode(t, dist(foe), dt, rnd);
  if (ready && t.aimOk && Math.abs(ang(t.turret - t.want)) < 0.06) {
    // never fire into a friend
    const m = muzzle(t), h = trace(w, m.x, m.y, t.turret, s.bounce, 1400, t.id);
    if (h && hostile(w, t, h)) { if (t.kind === 'scout') { if (scoutAim(w, t, dt)) fire(w, t, rnd); } else if (t.kind !== 'boss') fire(w, t, rnd); else if (t.mode === 'rapid' && !t.burst) rapid(w, t, rnd); else salvo(w, t, rnd); }
    else t.windup = undefined;
  } else t.windup = undefined;
  // mines
  t.mineCool -= dt;
  if (s.mines && t.mineCool <= 0 && rnd() < dt * 0.6) layMine(w, t);
  // driving
  if (!s.speed || t.windup !== undefined) { t.vx = t.vy = 0; return; } // a scout standing still while it announces its shot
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
  for (const m of w.mines) if (t.kind !== 'dozer') { // stay away from mines; the sapper from friendly ones further (the fuse of an own or a team mate's mine blows up whoever stands near) and it flees from its own along a route
    const sap = t.kind === 'sapper', d = D.hypot(t.x - m.x, t.y - m.y), r = sap && !hostile(w, t, m) ? OWN_MINE_AVOID : BLAST + 20;
    if (d < r && sap && m.owner === t.id && t.flee?.length) {
      const g = t.flee[0], gd = D.hypot(g.x - t.x, g.y - t.y);
      if (gd < 8) t.flee.shift(); else { mx += ((g.x - t.x) / gd) * 2; my += ((g.y - t.y) / gd) * 2; }
      dodging = true;
    } else if (d < r) { const k = 2 * Math.min(1, (r - d) / 25), on = sap && d < 0.5, dd = d || 1; mx += (on ? D.cos(t.body) : (t.x - m.x) / dd) * k; my += (on ? D.sin(t.body) : (t.y - m.y) / dd) * k; dodging = true; }
  }
  let hold = false, press = false;
  if (!dodging) {
    t.replan = (t.replan ?? 0) - dt;
    let want: { x: number; y: number } | null = null;
    let sprint = false;
    if (t.kind === 'dozer') { // ram the nearest foe (run-up with a sprint, started at a distance and kept to its end: no dithering); a near player mine first if it is closer
      t.lungeCd = (t.lungeCd ?? 0) - dt;
      if ((t.stun ?? 0) > 0) t.lunge = 0;
      if ((t.lunge ?? 0) > 0) { t.lunge! -= dt; sprint = true; }
      else if (t.lungeCd <= 0 && !(t.stun ?? 0) && dist(near) > 60 && dist(near) < 240) { t.lunge = DOZER_RUN; t.lungeCd = DOZER_RUN_CD; }
      let tx = near.x, ty = near.y, best = dist(near);
      for (const m of w.mines) { const d = D.hypot(m.x - t.x, m.y - t.y); if (hostile(w, t, m) && d < DOZER_MINE_SEEK && d < best) { best = d; tx = m.x; ty = m.y; } }
      want = { x: tx, y: ty }; t.sprint = sprint;
      if (best < 60) { t.goal = [{ x: tx, y: ty }]; t.replan = 0.3; } // close: straight at it
    } else if (s.move === 'chase') {
      // close in, but stop at a fighting distance; inside the band [0.75, 1.15] x keep it stands still
      const d = dist(foe), keep = t.kind === 'shadow' ? 120 : t.kind === 'boss' ? 230 : 170;
      press = !!s.press && w.t - (t.shotAt ?? 0) > s.press; // no shot for a while: stop waiting, go for its flank
      // the boss only stands still with a clear line of fire; otherwise it creeps on to find one
      if (!press && d >= keep * 0.75 && d <= keep * 1.15 && (t.kind !== 'boss' || t.aimOk)) { t.goal = []; hold = true; }
      else if (press) { // a free spot beside the foe, on the side this tank prefers (wider and wider if cover is in the way)
        const a0 = D.atan2(t.y - foe.y, t.x - foe.x), side = t.id % 2 ? 1 : -1;
        for (const k of [0.9, 1.6, 2.4, -0.9, -1.6, -2.4]) {
          const x = foe.x + D.cos(a0 + side * k) * keep * 0.6, y = foe.y + D.sin(a0 + side * k) * keep * 0.6;
          if (!blocked(w, x, y)) { want = { x, y }; break; }
        }
      }
      else {
        const k = d > keep || (t.kind === 'boss' && !t.aimOk) ? 1 : -0.6;
        want = { x: t.x + (foe.x - t.x) * 0.6 * k + (rnd() - 0.5) * 80, y: t.y + (foe.y - t.y) * 0.6 * k + (rnd() - 0.5) * 80 };
      }
    } else if (t.kind === 'scout' && dist(foe) < SCOUT_KEEP) { want = { x: t.x + (t.x - foe.x) * 2, y: t.y + (t.y - foe.y) * 2 }; t.replan = Math.min(t.replan, 0.3); } // too close: away from the foe, never at it
    else want = { x: t.x + (rnd() - 0.5) * 320, y: t.y + (rnd() - 0.5) * 320 };
    if (want && t.replan <= 0) {
      t.goal = pathTo(w, t, Math.max(T, Math.min(arenaW(w) - T, want.x)), Math.max(T, Math.min(arenaH(w) - T, want.y)));
      if (t.kind === 'boss') t.shove = t.goal.length ? undefined : t.shove ?? 0; // walled off: the boss drives straight at the foe and grinds through the crates / blocks in between
      t.replan = t.kind === 'dozer' ? 0.5 : press ? 1 : t.goal.length ? 2 + rnd() * 2 : 0.6; // no route: wait before trying again
    }
    const g = hold ? undefined : t.goal[0];
    if (t.shove !== undefined) t.shove += dt;
    if (!g && !hold && (t.shove ?? 0) >= BOSS_SHOVE_WAIT) { const d = dist(foe) || 1; mx += (foe.x - t.x) / d; my += (foe.y - t.y) / d; }
    else if (g) { const d = D.hypot(g.x - t.x, g.y - t.y); if (d < 6) { t.goal.shift(); if (!t.goal.length) t.replan = Math.min(t.replan, 0.2); } else { mx += (g.x - t.x) / d; my += (g.y - t.y) / d; } }
  }
  const len = D.hypot(mx, my);
  if (len < 0.15) { t.vx = t.vy = 0; return; } // dead zone: impulses cancel out, stand still
  const sp = t.kind === 'dozer' && t.sprint ? DOZER_SPRINT : s.speed;
  t.vx = (mx / len) * sp; t.vy = (my / len) * sp;
}

/** The dozer is dazed: DOZER_STUN s of crawling, no ram, no shot, no run-up; DOZER_POST_STUN_CD s more before it may sprint again. */
function stunDozer(w: World, d: Tank) {
  d.stun = DOZER_STUN; d.clangs = 0; d.clangT = 0; d.lunge = 0; d.sprint = false;
  d.lungeCd = Math.max(d.lungeCd ?? 0, DOZER_STUN + DOZER_POST_STUN_CD);
  w.events.push('stun');
}
/** Advances the world by dt seconds. inputs: per player id. */
export function step(w: World, dt: number, inputs: Record<string, Input>, rnd = Math.random) {
  w.t += dt;
  w.shake = Math.max(0, w.shake - dt);
  for (const t of w.tanks) {
    if (!t.alive) {
      if ((w.lobby || w.test) && t.respawn !== undefined && (t.respawn -= dt) <= 0) { t.respawn = undefined; t.alive = true; t.cool = 1; if (t.hpMax) t.hp = t.hpMax; if (t.armorMax) t.armor = t.armorMax; }
      continue;
    }
    t.cool -= dt;
    if (t.inv) t.inv = Math.max(0, t.inv - dt);
    if (t.flare) t.flare = Math.max(0, t.flare - dt);
    if (t.flareCd) t.flareCd = Math.max(0, t.flareCd - dt);
    if (t.stun) t.stun = Math.max(0, t.stun - dt);
    if (t.clangT && (t.clangT -= dt) <= 0) { t.clangT = 0; t.clangs = 0; }
    if (t.ram) for (const k in t.ram) t.ram[k] = Math.max(0, t.ram[k] - dt);
    if (t.armorMax && t.armor! < t.armorMax && (t.armorT = (t.armorT ?? 0) + dt) >= ARMOR_REGEN) { t.armor!++; t.armorT = 0; w.events.push('armorup'); }
    if (t.team === 'p') {
      const i = inputs[t.pid ?? ''];
      t.mineCool -= dt;
      if (i) {
        const l = D.hypot(i.mx, i.my);
        const sp = specOf(t).speed;
        t.vx = l > 0.1 ? (i.mx / Math.max(1, l)) * sp : 0; t.vy = l > 0.1 ? (i.my / Math.max(1, l)) * sp : 0;
        t.turret = i.aim;
        if (i.fire) fire(w, t, rnd);
        if (i.mine) layMine(w, t);
        if (i.alt) flareOn(w, t);
      } else t.vx = t.vy = 0;
    } else brain(w, t, dt, rnd);
    if (skinOf(t) === 'dozer') { // stunned or busy defusing: slow
      const k = ((t.stun ?? 0) > 0 ? DOZER_STUN_SLOW : 1) * (w.mines.some((m) => m.def && sq(m.x - t.x) + sq(m.y - t.y) < sq(DOZER_DEFUSE_R)) ? DOZER_DEFUSE_SLOW : 1);
      t.vx *= k; t.vy *= k;
    }
    // drive: the body turns towards where it goes, the tread links roll along (key)
    if (t.vx || t.vy) {
      const a = D.atan2(t.vy, t.vx);
      const d = ang(a - t.body);
      // a tank can drive backwards: pick the nearer of both ends
      const target = Math.abs(d) > Math.PI / 2 ? a + Math.PI : a;
      t.body = turnTo(t.body, skinOf(t) === 'dozer' ? a : target, 7 * dt); // a dozer never reverses: the shield stays in front
      const nx = t.x + t.vx * dt, ny = t.y + t.vy * dt;
      const ox = t.x, oy = t.y;
      const rad = radiusOf(t);
      if (tankFits(w, nx, t.y, rad)) t.x = nx;
      if (tankFits(w, t.x, ny, rad)) t.y = ny;
      const moved = D.hypot(t.x - ox, t.y - oy);
      t.odo += moved; t.key += moved * 0.08;
      if (t.odo > 9) { t.odo = 0; w.tracks.push({ x: t.x, y: t.y, a: t.body, t: w.t }); }
      if (skinOf(t) === 'boss') press(w, t, dt, ox, oy);
      if (moved < 0.01 && t.team === 'e') { t.goal = []; t.replan = Math.min(t.replan ?? 0, 0.3); }
    }
    t.seen = SPEC[skinOf(t)].stealth && w.t > 2.5 ? Math.max(0, t.seen - dt) : 1;
  }
  // a boss or dozer that touches a foe rams it: one hit for the foe; the boss pays one hp (never its last one), the dozer is shielded
  if (!w.lobby) for (const b of w.tanks) {
    if (!b.alive || (b.stun ?? 0) > 0 || (skinOf(b) !== 'boss' && skinOf(b) !== 'dozer')) continue;
    for (const v of w.tanks) {
      if (v === b || !v.alive || !hostile(w, b, v) || (b.ram?.[v.id] ?? 0) > 0 || D.hypot(v.x - b.x, v.y - b.y) > radiusOf(b) + radiusOf(v) + 2) continue;
      (b.ram ??= {})[v.id] = RAM_CD;
      w.events.push('ram'); w.shake = Math.max(w.shake, 0.3);
      hit(w, v, 1, (v.x + b.x) / 2, (v.y + b.y) / 2);
      if (skinOf(b) === 'boss' && b.hp! > 1) { b.hp!--; w.events.push('hurt'); }
    }
  }
  // a dozer within reach of a mine defuses it in DOZER_DEFUSE_T s (gone without a bang, the dozer is stunned); a mine shot meanwhile still blows up
  w.mines = w.mines.filter((m) => {
    const ds = w.tanks.filter((d) => d.alive && skinOf(d) === 'dozer' && sq(m.x - d.x) + sq(m.y - d.y) < sq(DOZER_DEFUSE_R));
    if (!ds.length) { m.def = 0; return true; } // progress only resets when no dozer at all is in reach
    m.def = (m.def ?? 0) + dt;
    if (m.def < DOZER_DEFUSE_T) return true;
    w.events.push('defuse'); for (const d of ds) stunDozer(w, d);
    return false;
  });
  // tanks push each other apart
  for (const a of w.tanks) for (const b of w.tanks) {
    if (a.id >= b.id || !a.alive || !b.alive) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = D.hypot(dx, dy), min = radiusOf(a) + radiusOf(b);
    if (d > 0 && d < min) {
      const p = (min - d) / 2, ux = dx / d, uy = dy / d;
      if (tankFits(w, a.x - ux * p, a.y - uy * p, radiusOf(a))) { a.x -= ux * p; a.y -= uy * p; }
      if (tankFits(w, b.x + ux * p, b.y + uy * p, radiusOf(b))) { b.x += ux * p; b.y += uy * p; }
    }
  }
  // shells
  const dead = new Set<number>();
  for (const b of w.tanks) if (b.alive && (b.flare ?? 0) > 0) for (const s of w.shells) { // flare: hostile shells close to the boss are destroyed
    if (dead.has(s.id) || !hostile(w, b, s) || sq(s.x - b.x) + sq(s.y - b.y) > FLARE_R * FLARE_R) continue;
    dead.add(s.id); w.booms.push({ x: s.x, y: s.y, t: 0, big: false }); w.events.push('pop');
  }
  for (const s of w.shells) {
    s.age += dt;
    const n = Math.ceil((D.hypot(s.vx, s.vy) * dt) / 3);
    for (let k = 0; k < n && !dead.has(s.id); k++) {
      const sx = (s.vx * dt) / n, sy = (s.vy * dt) / n;
      if (hard(w, s.x + sx, s.y)) { if (s.heavy && heavyHit(w, s.x + sx, s.y)) { dead.add(s.id); w.booms.push({ x: s.x, y: s.y, t: 0, big: false }); w.events.push('pop'); break; } if (s.b-- <= 0) { dead.add(s.id); w.booms.push({ x: s.x, y: s.y, t: 0, big: false }); w.events.push('pop'); break; } s.vx = -s.vx; w.events.push('bounce'); } else s.x += sx;
      if (hard(w, s.x, s.y + sy)) { if (s.heavy && heavyHit(w, s.x, s.y + sy)) { dead.add(s.id); w.booms.push({ x: s.x, y: s.y, t: 0, big: false }); w.events.push('pop'); break; } if (s.b-- <= 0) { dead.add(s.id); w.booms.push({ x: s.x, y: s.y, t: 0, big: false }); w.events.push('pop'); break; } s.vy = -s.vy; w.events.push('bounce'); } else s.y += sy;
      for (const t of w.tanks) {
        if (!t.alive || (t.id === s.owner && s.age < 0.25)) continue;
        if (sq(t.x - s.x) + sq(t.y - s.y) < sq(radiusOf(t) + shellR(s))) {
          if (t.armorMax && hostile(w, t, s) && (t.inv ?? 0) > 0) { // armour still ringing: the shell glances off
            const nx = s.x - t.x, ny = s.y - t.y, d = D.hypot(nx, ny) || 1, dot = (s.vx * nx + s.vy * ny) / d;
            if (dot < 0) { s.vx -= 2 * dot * nx / d; s.vy -= 2 * dot * ny / d; }
            const r = radiusOf(t) + shellR(s) + 1; s.x = t.x + nx / d * r; s.y = t.y + ny / d * r; s.age = 0;
            w.events.push('bounce'); break;
          }
          if (skinOf(t) === 'dozer' && Math.abs(ang(D.atan2(s.y - t.y, s.x - t.x) - t.body)) < DOZER_SHIELD) { // front shield: the shell is swallowed
            dead.add(s.id); w.booms.push({ x: s.x, y: s.y, t: 0, big: false }); w.events.push('clang');
            t.clangs = (t.clangs ?? 0) + 1; t.clangT = DOZER_STUN_WINDOW;
            if (t.clangs >= DOZER_STUN_HITS) stunDozer(w, t);
            break;
          }
          if (t.kind !== 'boss' || s.team === 'p' || w.versus) hit(w, t, 1, s.x, s.y);
          dead.add(s.id); break;
        } // the boss shrugs off its escort's shells
      }
      for (const m of w.mines) if (sq(m.x - s.x) + sq(m.y - s.y) < sq(MINE_R + shellR(s))) { dead.add(s.id); m.t = 1e9; }
    }
    // a tank with stealth shows itself for a moment when it fires
    if (s.age < dt * 1.5) { const o = w.tanks.find((t) => t.id === s.owner); if (o) o.seen = 1; }
  }
  // shells shoot each other down
  for (const a of w.shells) for (const b of w.shells) {
    if (a.id >= b.id || dead.has(a.id) || dead.has(b.id)) continue;
    if (sq(a.x - b.x) + sq(a.y - b.y) < sq(shellR(a) + shellR(b) + 2)) {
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
    const near = m.t > 0.6 && w.tanks.some((t) => t.alive && hostile(w, t, m) && skinOf(t) !== 'dozer' && sq(t.x - m.x) + sq(t.y - m.y) < sq(42 + radiusOf(t) - TANK_R));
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
/** HOLD_S in fixed ticks of 1/60 s (the replay steps exactly this many times after a decided round). */
export const HOLD_TICKS = Math.round(HOLD_S * 60);
export function freezeWorld(w: World) { w.shells = []; w.mines = []; }
export const cleared = (w: World) => !w.lobby && !w.test && !w.tanks.some((t) => t.alive && t.team === 'e');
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
export function newVersusWorld(mode: VsMode, map: number, humans: string[], paints: Record<string, string> = {}, rnd = Math.random, v: Versus = newVersus(mode), skins?: Record<string, Kind>): World {
  const grid = VS_MAPS[map % VS_MAPS.length].map((r) => r.split(''));
  const w: World = { cols: grid[0].length, rows: grid.length, mission: v.round - 1, grid, tanks: [], shells: [], mines: [], booms: [], tracks: [], scorch: [], t: 0, seq: 1, events: [], dirty: true, debris: [], shake: 0, flag: null, versus: { ...v, wins: [...v.wins] } };
  const at: Record<string, [number, number]> = {};
  for (let y = 0; y < w.rows; y++) for (let x = 0; x < w.cols; x++) if (grid[y][x] >= '1' && grid[y][x] <= '4') { at[grid[y][x]] = [x, y]; grid[y][x] = '.'; }
  const seats = VS_SEATS[mode], used = new Set<string>();
  const pick = (want?: string) => { const k = want && !used.has(want) && (PLAYER_PAINTS as readonly string[]).includes(want) ? want : PLAYER_PAINTS.find((p) => !used.has(p))!; used.add(k); return k; };
  const mine = humans.slice(0, seats.length).map((pid) => (pid ? pick(paints[pid]) : ''));
  seats.forEach(({ slot, side }, i) => {
    const [gx, gy] = at[slot], human = !!mine[i], boss = mode === '2v1' && side === 1;
    const t = mk(w, boss ? 'boss' : human ? 'player' : 'bot', human ? 'p' : 'e', gx, gy, D.atan2(arenaH(w) / 2 - (gy * T + T / 2), arenaW(w) / 2 - (gx * T + T / 2)), human ? -1 - i : i, rnd);
    if (human) t.pid = humans[i];
    if (human && !boss && skins?.[humans[i]]) skin(t, skins[humans[i]]); // a human boss in 2v1 keeps being the boss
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
export function newRushWorld(wave: number, players: string[], rnd = Math.random, paints?: Record<string, string>, skins?: Record<string, Kind>): World {
  const nb = rushBosses(wave), ne = rushEnemies(wave), pool = wave < 3 ? 'gft' : wave < 5 ? 'yrs' : wave < 8 ? 'rpwz' : 'pwkz';
  let i = 0, e = 0;
  const rows = BOSS_ARENAS[(wave - 1) % BOSS_ARENAS.length].map((r) => r.replace(/\?/g, () => (i++ < nb - 1 ? 'B' : e < ne ? pool[e++ % pool.length] : '.')));
  const w = newWorld(wave - 1, players, [], rnd, rows, paints, { skins });
  w.rush = wave;
  for (const t of w.tanks) if (t.kind === 'boss') t.hp = t.hpMax = rushHp(wave);
  return w;
}

// ---------- endless: room after room, built from the run seed ----------
/** Foe kinds from room `from` on (the first match counts). */
const ENDLESS_POOLS: [from: number, pool: string][] = [[15, 'yrsfpzwk'], [10, 'tyrsfpz'], [7, 'gtyrsf'], [4, 'bgty'], [1, 'bg']];
/** Every fifth room holds a boss. */
export const isEndlessBoss = (room: number) => isBossMission(room - 1);
/** The map of endless room `room` (1, 2, ...) of the run with this seed: same seed and room = same map, whatever happened before.
 *  Spawns at the left with free ground around them, foes only from column 9 on, every foe and both spawns connected on foot (no crate to blow up).
 *  Foes: 2 in room 1, one more every second room (at most 7 small / 9 otherwise); a boss room has one boss and at most 5 others. */
export function endlessMap(seed: number, room: number): string[] {
  const rnd = rng((seed + Math.imul(room, 0x9e3779b1)) >>> 0), boss = isEndlessBoss(room);
  const size: SizeKey = room < 3 ? 'small' : (['small', 'normal', 'large'] as const)[Math.floor(rnd() * 3)];
  const [cols, rows] = SIZES[size], count = boss ? Math.min(5, 1 + room / 5) : Math.min(size === 'small' ? 7 : 9, 2 + Math.floor((room - 1) / 2));
  const pool = ENDLESS_POOLS.find(([from]) => room >= from)![1];
  for (;;) { // a layout that does not hold what is promised is drawn again from the same dice
    const g = genMission(20, rnd, size, count, pool).map((r) => [...r]);
    if (boss) { // the boss is wider than a tile: it gets 3 x 3 free cells, away from the other foes
      const x = 10 + Math.floor(rnd() * (cols - 11)), y = 1 + Math.floor(rnd() * (rows - 2));
      const around = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [x + dx, y + dy]));
      if (around.some(([ax, ay]) => KIND_OF[g[ay][ax]])) continue;
      for (const [ax, ay] of around) g[ay][ax] = '.';
      g[y][x] = 'B';
    }
    const map = g.map((r) => r.join(''));
    // for the way check crates count as walls and the second spawn like a foe
    if (enemyCount(map) === count + (boss ? 1 : 0) && foesReachable(map.map((r) => [...r.replace('Q', 'd').replace(/c/g, '#')]))) return map;
  }
}
/** A fresh endless world for room `room` (1, 2, ...) of the run with this seed; `rnd` is the dice of the battle (as in the boss rush). */
export function newEndlessWorld(room: number, seed: number, players: string[], rnd = Math.random, paints?: Record<string, string>, skins?: Record<string, Kind>): World {
  return newWorld(room - 1, players, [], rnd, endlessMap(seed, room), paints, { skins });
}

// ---------- the lobby playground: a small open arena to practise in while waiting ----------
const LOBBY_MAP = open2({ 3: '..P.......cc....d....', 5: '..........cc........', 7: '..................d.', 8: '..........cc........', 10: '..........cc....d...' });
function open2(rows: Record<number, string>) { return Array.from({ length: ROWS }, (_, y) => (rows[y] ?? '....................').slice(0, COLS)); }
/** The lobby world: everybody's tank (only the own one gets input), a few crates and three targets that come back 3 s after being shot.
 *  Nobody dies here, and cleared()/wiped() never end it. */
export function newLobbyWorld(players: string[], paints?: Record<string, string>, skins?: Record<string, Kind>): World {
  const w = newWorld(0, players, [], Math.random, LOBBY_MAP, paints, { skins });
  w.lobby = true;
  const rows = [6, 8, 4, 10, 2, 12];
  w.tanks.filter((t) => t.team === 'p').forEach((t, i) => { t.x = 2 * T + T / 2; t.y = rows[i % rows.length] * T + T / 2; t.spawn = -1 - i; });
  return w;
}

// ---------- the test arena: players against exactly one enemy of a chosen kind ----------
/** An open arena (default small, no blocks) with the players on the left and ONE enemy of `kind` on the right (also boss, dozer, bot ...).
 *  No round end: cleared() is never true, a killed enemy is back after TEST_RESPAWN s at full health (same place, kills still count as events 'kill');
 *  wiped() still works (the page decides whether to restart). `skins`: secret skins per player id, `paints`: colours as in newWorld. */
export function newTestWorld(kind: Exclude<Kind, 'player'>, players: string[], opts: { size?: SizeKey; skins?: Record<string, Kind>; paints?: Record<string, string> } = {}): World {
  const [cols, rows] = SIZES[opts.size ?? 'small'], py = (rows >> 1) - 1;
  const map = Array.from({ length: rows }, (_, y) => '.'.repeat(cols).split('').map((c, x) => (y === py && x === 2 ? 'P' : y === py + 2 && x === 2 ? 'Q' : c)).join(''));
  const w = newWorld(0, players, [], Math.random, map, opts.paints, { skins: opts.skins });
  w.test = true;
  w.tanks.push(mk(w, kind, 'e', cols - 3, py, Math.PI, 0));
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
export function lessonWorld(i: number, players: string | string[], paints?: Record<string, string>, skins?: Record<string, Kind>): World {
  const l = LESSONS[i];
  const w = newWorld(0, [players].flat().slice(0, 2), [], Math.random, l.map, paints, { skins });
  if (l.flag) w.flag = { x: l.flag[0] * T + T / 2, y: l.flag[1] * T + T / 2 };
  for (const t of w.tanks) if (t.kind === 'rust') t.cool = 3;
  return w;
}
export function lessonDone(i: number, w: World) {
  const l = LESSONS[i];
  if (l.goal === 'reach') return !!w.flag && w.tanks.some((t) => t.team === 'p' && t.alive && D.hypot(t.x - w.flag!.x, t.y - w.flag!.y) < 26);
  if (l.goal === 'crates') return !w.grid.some((r) => r.includes('c'));
  return cleared(w);
}
