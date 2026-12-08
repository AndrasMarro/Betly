// Replay-Prüfung Pappkameraden (Bretter 'tanks-campaign', Start Mission 0, 'tanks-rush', Start Welle 1, und 'tanks-endless', Start Raum 1:
// Räume aus dem Lauf-Seed, Leben wie im Rush). Aufnahme durch die Seite:
//   Solo, ein Spieler mit pid 'a'. Zufall: rnd = rng(seed) einmal für den ganzen Lauf über alle Missionen/Wellen (newWorld/newRushWorld/newEndlessWorld und step).
//   Tick = Index jedes step()-Aufrufs im Lauf (0-basiert, Missionen hintereinander, die Halte-Ticks nach Sieg/Niederlage zählen mit).
//   Eingaben gehen quantisiert (quantize() aus tanks.ts) an step(a, 1/60). Code = type * 16384 + value, in Reihenfolge je Tick:
//     6 next   (value 0)  Spieler startet nach einer geschafften Mission/Welle die nächste; Tick des ersten step() der neuen Mission, vor skin.
//     7 skin   (value 0 = keine, sonst Index in SKINS + 1)  beim ersten Tick jedes Segments (jeder begin()); fehlt der Code, gilt keine Skin.
//     0 aim    value = round(aim * 2048) + 8192;  1 mx, 2 my: value = round(v * 256) + 512   (nur bei Änderung, Start aim 0, mx 0, my 0)
//     3 fire, 4 mine, 5 alt (Leuchtkugel)  value 0, nur im Tick, in dem das Flag true ist.
//   Die Seite nimmt die Aufnahme über inputCodes(prev, cur) (Änderungen und Schüsse) plus NEXT_CODE / skinCode(kind), damit alles gleich aussieht.
//   Ablauf (wie tick()/next() der Seite): Segment = begin(); Phase play: Eingabe + step; danach isCleared (cleared++, Kampagne: bonusLife → lives++) →
//   clear, sonst wiped → boom. clear/boom: genau HOLD_TICKS Schritte step(w, 1/60, {}) ohne Eingaben, dann freezeWorld. boom: lives--, gone = goneSlots;
//   lives > 0 → nächstes Segment gleich (selbe Mission), sonst Ende. clear: letzte Kampagnenmission → Ende, sonst wartet der Lauf auf next.
//   Kein next → der Lauf endet (Auszahlen/Beenden); `ticks` = Anzahl step()-Aufrufe, der Lauf muss sie genau verbrauchen. Score = cleared.
import type { Replay } from '../replay.ts';
import { rng } from '../../lib/daily.ts';
import { newWorld, newRushWorld, newEndlessWorld, step, cleared as isCleared, wiped, freezeWorld, goneSlots, bonusLife, CAMPAIGN_LEN, HOLD_TICKS, type Input, type Kind, type World } from '../tanks.ts';
import { fail, tracker, type Result } from './util.ts';

/** Die Skins, die ein Spieler fahren kann (alle Panzerarten ausser 'player'); der Code speichert Index + 1. */
export const SKINS: Kind[] = ['dummy', 'rust', 'patrol', 'arrow', 'sapper', 'hunter', 'sniper', 'commander', 'phantom', 'shadow', 'bot', 'boss', 'scout', 'dozer'];
export const T_AIM = 0, T_MX = 1, T_MY = 2, T_FIRE = 3, T_MINE = 4, T_ALT = 5, T_NEXT = 6, T_SKIN = 7;
const SPAN = 16384;
export const code = (type: number, value = 0) => type * SPAN + value;
export const NEXT_CODE = code(T_NEXT);
export const skinCode = (kind?: Kind | ''): number => code(T_SKIN, kind ? SKINS.indexOf(kind) + 1 : 0);
export const MAX_TICKS = 60 * 3600 * 2; // 2 Stunden: Schutz vor erfundenen Riesenläufen
const DT = 1 / 60;

const aimV = (i: Input) => Math.round(i.aim * 2048) + 8192, mV = (v: number) => Math.round(v * 256) + 512;
/** Codes eines Ticks im Spiel: Änderungen von aim/mx/my gegenüber `prev` (beide quantisiert) und die Flags fire/mine/alt. */
export function inputCodes(prev: Input, cur: Input): number[] {
  const o: number[] = [];
  if (aimV(cur) !== aimV(prev)) o.push(code(T_AIM, aimV(cur)));
  if (mV(cur.mx) !== mV(prev.mx)) o.push(code(T_MX, mV(cur.mx)));
  if (mV(cur.my) !== mV(prev.my)) o.push(code(T_MY, mV(cur.my)));
  if (cur.fire) o.push(code(T_FIRE));
  if (cur.mine) o.push(code(T_MINE));
  if (cur.alt) o.push(code(T_ALT));
  return o;
}

const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer);
const bits = (o: number[], x: number) => { f64[0] = x; o.push(u32[0], u32[1]); };

export function play(r: Replay): Result {
  if (r.board !== 'tanks-campaign' && r.board !== 'tanks-rush' && r.board !== 'tanks-endless') return fail('board');
  if (r.ticks > MAX_TICKS) return fail('zu lang');
  const camp = r.board === 'tanks-campaign', rnd = rng(r.seed), ins = r.inputs;
  let t = 0, k = 0, lives = 3, cleared = 0, mission = camp ? 0 : 1, gone: number[] = [], waiting = false, w: World | null = null;
  let kills = 0, bossCleared = false;
  const drainKills = (world: World) => { for (const e of world.events.splice(0)) if (e === 'kill') kills++; };
  const cur: Input = { mx: 0, my: 0, aim: 0, fire: false, mine: false, alt: false };
  const T = tracker(r, () => {
    const o: number[] = [];
    for (const x of w?.tanks ?? []) { bits(o, x.x); bits(o, x.y); bits(o, x.body); bits(o, x.turret); o.push(x.alive ? 1 : 0); }
    o.push(w?.shells.length ?? 0, w?.mines.length ?? 0, mission, lives, cleared);
    return o;
  });
  const bad = (why: string) => fail(why, t, T.hashes);
  const end = (): Result => {
    if (k < ins.length) return bad('Eingabe nach Ende');
    T.at(t, true);
    return {
      score: cleared, ticks: t, hashes: T.hashes, ok: true,
      ...(kills > 0 ? { kills } : {}),
      ...(bossCleared ? { feats: ['tanks-feat-boss'] } : {}),
    };
  };
  /** Ende nach Sieg oder letztem Leben: der Lauf muss genau hier aufhören. */
  const over = () => (t === r.ticks ? end() : bad('Ticks nach Ende'));
  // Die Tick-Reihenfolge der Eingaben prüft jede Entnahme; unbenutzte Eingaben früherer Ticks sind Fehler.
  const at = (i: number) => k < ins.length && ins[k][0] === i;
  for (;;) {
    if (t >= r.ticks) return end();
    // ---- Segmentbeginn: next (nur wartend), skin, dann die Welt
    if (waiting) {
      if (!at(t) || ins[k][1] !== NEXT_CODE) return bad('next fehlt');
      k++; waiting = false; gone = [];
      mission++;
    } else if (at(t) && ins[k][1] === NEXT_CODE) return bad('next ohne Wartezustand');
    let skin = 0;
    if (at(t) && Math.floor(ins[k][1] / SPAN) === T_SKIN) {
      skin = ins[k][1] % SPAN;
      if (skin > SKINS.length) return bad('skin');
      k++;
    }
    const skins: Record<string, Kind> = skin ? { a: SKINS[skin - 1] } : {};
    w = camp ? newWorld(mission, ['a'], gone, rnd, undefined, undefined, { skins })
      : r.board === 'tanks-rush' ? newRushWorld(mission, ['a'], rnd, undefined, skins) : newEndlessWorld(mission, r.seed, ['a'], rnd, undefined, skins);
    // ---- Phase play
    let out: 'clear' | 'boom' | null = null;
    while (t < r.ticks && !out) {
      T.at(t);
      const i: Input = { ...cur, fire: false, mine: false, alt: false };
      while (at(t)) {
        const c = ins[k][1], type = Math.floor(c / SPAN), v = c % SPAN;
        if (!Number.isInteger(c) || c < 0) return bad('code');
        if (type === T_AIM) { if (v < 8192 - 6435 || v > 8192 + 6435) return bad('aim'); i.aim = cur.aim = (v - 8192) / 2048; }
        else if (type === T_MX || type === T_MY) {
          if (v < 256 || v > 768) return bad('mx/my');
          if (type === T_MX) i.mx = cur.mx = (v - 512) / 256; else i.my = cur.my = (v - 512) / 256;
        } else if (type >= T_FIRE && type <= T_ALT && v === 0) { if (type === T_FIRE) i.fire = true; else if (type === T_MINE) i.mine = true; else i.alt = true; }
        else return bad('code');
        k++;
      }
      if (k < ins.length && ins[k][0] < t) return bad('tick');
      step(w, DT, { a: i }, rnd); t++;
      drainKills(w);
      if (isCleared(w)) {
        cleared++;
        if (w.tanks.some((x) => x.team === 'e' && x.kind === 'boss')) bossCleared = true;
        if (camp && bonusLife(cleared)) lives++;
        out = 'clear';
      } else if (wiped(w)) out = 'boom';
    }
    if (!out) return end(); // Lauf mitten im Spiel beendet
    // ---- Halten: ohne Eingaben, die Ticks zählen
    for (let h = 0; h < HOLD_TICKS; h++) {
      if (t >= r.ticks) return end();
      T.at(t);
      if (k < ins.length && ins[k][0] <= t) return bad('Eingabe im Halt');
      step(w, DT, {}, rnd); t++;
      drainKills(w);
    }
    freezeWorld(w);
    if (out === 'boom') {
      lives--; gone = goneSlots(w, gone);
      if (lives <= 0) return over();
    } else if (camp && mission + 1 >= CAMPAIGN_LEN) return over();
    else waiting = true;
  }
}
