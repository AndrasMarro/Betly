// Background music for Cardboard Tanks. Plays the tracks listed in public/audio/bgm/playlist.json; when that list is
// empty (or nothing loads) it plays a built-in toy march made with Web Audio: tuba oom-pah, a snare groove with
// little rolls and a friendly marimba lead.
// It runs for as long as the tanks page is open: mission changes, pauses and full screen never restart it.
// Tuning the built-in march: edit MUSIC below. Instrument = MUSIC.lead ('marimba' | 'xylophone' | 'glockenspiel' |
// 'square'), speed = MUSIC.tempo (takes effect at the next start), balance = MUSIC.mix (one factor per voice),
// feel = rolls / ghostNotes / swing / octave. The melody itself lives in A and B further down.
// Everything goes through the music stage of the site's settings (sfx.musicOut), so the music slider and the
// sound switch keep working; the HUD button here only mutes/sets the level of this soundtrack.
import { musicOut } from '../sfx';
import { VERSION } from '../version';

/** Tune the soundtrack here (see public/audio/bgm/LIESMICH.md for a table). */
export const MUSIC = {
  // ---- General ----
  /** Folder (inside public/) with your own tracks and playlist.json. */
  folder: 'audio/bgm/',
  /** Loudness of the soundtrack before the HUD level and the settings slider (0..1). */
  level: 0.75,
  /** Level while the game is paused (share of the normal level). */
  ducked: 0.35,
  /** Seconds of overlap when one of your tracks hands over to the next. */
  crossfade: 1.5,

  // ---- Built-in march ----
  /** Beats per minute (a march is 110-125). */
  tempo: 116,
  /** Lead-Instrument des Marschs (alles per Web Audio synthetisiert, keine Samples). */
  lead: 'marimba' as 'marimba' | 'xylophone' | 'glockenspiel' | 'square',
  /** Transposition des Leads in Oktaven (z. B. -1 eine Oktave tiefer). */
  octave: 0,
  /** Swing 0..0.3: jede zweite Sechzehntel kommt um swing * Sechzehntel später. */
  swing: 0,
  /** Trommelwirbel in Takt 8 jeder Phrase. */
  rolls: true,
  /** Leise Zwischenschläge der Snare. */
  ghostNotes: true,
  /** Lautstärkefaktoren je Stimme (1 = Standard, 0 = stumm). */
  mix: { lead: 1, bass: 1, chords: 1, snare: 1, kick: 1, cymbal: 1 },
};

const saved = (() => { try { return JSON.parse(localStorage.getItem('betly:bgm') ?? '{}'); } catch { return {}; } })();
/** UI state: the HUD button shows and changes this; the page applies it with an $effect. */
export const bgm = $state({ muted: !!saved.muted, volume: typeof saved.volume === 'number' ? saved.volume : 0.8, source: '' as '' | 'tracks' | 'march' });

let master: GainNode | null = null, stopper: (() => void) | null = null, waiting: (() => void) | null = null;
let level = 1, duck = 1;

function applyLevel() {
  if (!master) return;
  master.gain.setTargetAtTime(MUSIC.level * level * duck, master.context.currentTime, 0.25);
}
/** The HUD level (0 = silent). Saved for the next visit. */
export function setBgmLevel(muted: boolean, volume: number) {
  level = muted ? 0 : volume * volume; // feels linear on the slider
  applyLevel();
  try { localStorage.setItem('betly:bgm', JSON.stringify({ muted, volume })); } catch { /* private mode */ }
}
/** Quieter while paused, full again when the game goes on. */
export function duckBgm(on: boolean) {
  duck = on ? MUSIC.ducked : 1;
  applyLevel();
}

/** Start the soundtrack (once; calling again does nothing). The music is built right away; a suspended AudioContext
 *  (browsers allow sound only after a click or key) is resumed by the first interaction, then the march just plays. */
export function startBgm() {
  if (stopper) return;
  const { ctx } = musicOut();
  begin();
  if (ctx.state !== 'running' && !waiting) {
    // capture phase: works even when a button stops the click from bubbling; stays until the context really runs
    const w = () => { ctx.resume().catch(() => {}); };
    waiting = w;
    for (const ev of ['pointerdown', 'pointerup', 'keydown', 'touchend'] as const) addEventListener(ev, w, true);
    ctx.addEventListener('statechange', () => { if (ctx.state === 'running' && waiting === w) forget(); });
  }
}
function forget() {
  if (!waiting) return;
  for (const ev of ['pointerdown', 'pointerup', 'keydown', 'touchend'] as const) removeEventListener(ev, waiting, true);
  waiting = null;
}
export function stopBgm() {
  forget();
  stopper?.();
  stopper = null;
}

function begin() {
  if (stopper) return;
  const { ctx, out } = musicOut();
  const m = (master = ctx.createGain());
  m.gain.value = 0;
  m.connect(out);
  applyLevel();
  let alive = true;
  let inner: (() => void) | null = null;
  stopper = () => {
    alive = false;
    inner?.();
    m.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
    setTimeout(() => m.disconnect(), 2000);
    if (master === m) master = null;
    bgm.source = '';
  };
  // own tracks first; the march when there are none
  fetch(`${MUSIC.folder}playlist.json?v=${VERSION}`, { signal: AbortSignal.timeout(4000) })
    .then((r) => (r.ok ? r.json() : { tracks: [] }))
    .catch(() => ({ tracks: [] }))
    .then(async (pl: { tracks?: (string | { file?: string; gain?: number })[] }) => {
      const list = (pl.tracks ?? []).map((t) => (typeof t === 'string' ? { file: t, gain: 1 } : { file: t?.file ?? '', gain: typeof t?.gain === 'number' ? t.gain : 1 })).filter((t) => t.file);
      if (!alive) return;
      if (list.length) {
        const first = await Promise.race([decode(ctx, list[0].file), new Promise<null>((ok) => setTimeout(ok, 8000, null))]);
        if (!alive) return;
        if (first) { bgm.source = 'tracks'; inner = playTracks(ctx, m, list, first); return; }
      }
      bgm.source = 'march';
      inner = march(ctx, m);
    })
    .catch((e) => console.warn('bgm', e));
}

// ---------- your tracks: one loops seamlessly, several follow each other with a cross-fade ----------
const decoded = new Map<string, Promise<AudioBuffer | null>>();
function decode(ctx: AudioContext, name: string) {
  if (!decoded.has(name)) decoded.set(name, fetch(MUSIC.folder + name).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((b) => ctx.decodeAudioData(b)).catch(() => null));
  return decoded.get(name)!;
}
function playTracks(ctx: AudioContext, dest: AudioNode, list: { file: string; gain: number }[], first: AudioBuffer) {
  let alive = true, timer = 0;
  let current: { src: AudioBufferSourceNode; g: GainNode } | null = null;
  const play = (buf: AudioBuffer, i: number) => {
    const g = ctx.createGain(), src = ctx.createBufferSource(), now = ctx.currentTime, x = MUSIC.crossfade;
    src.buffer = buf;
    src.loop = list.length === 1;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(list[i].gain, now + (current ? x : 0.6));
    src.connect(g).connect(dest);
    src.start(now);
    if (current) { const old = current; old.g.gain.setTargetAtTime(0, now, x / 3); old.src.stop(now + x * 2); }
    current = { src, g };
    if (list.length > 1) {
      const next = (i + 1) % list.length;
      decode(ctx, list[next].file); // load the next one while this one plays
      timer = window.setTimeout(async () => {
        const b = await decode(ctx, list[next].file);
        if (alive) play(b ?? buf, b ? next : i);
      }, Math.max(1, buf.duration - x) * 1000);
    }
  };
  play(first, 0);
  return () => { alive = false; clearTimeout(timer); current?.src.stop(ctx.currentTime + 1); };
}

// ---------- the built-in toy march ----------
// 2/4 time, sixteenth-note grid (8 steps a bar). Melody: "note:length in sixteenths", '-' is a rest.
// Form A B A' (24 bars, about 25 s at 116 bpm), then it starts over.
type Bar = [chord: 'C' | 'F' | 'G', melody: string];
const A: Bar[] = [
  ['C', 'G4:3 G4:1 C5:2 E5:2'], ['C', 'G5:4 E5:2 C5:2'], ['G', 'D5:3 D5:1 E5:2 F5:2'], ['C', 'E5:4 C5:4'],
  ['F', 'A5:3 G5:1 F5:2 E5:2'], ['G', 'D5:2 E5:2 F5:2 D5:2'], ['G', 'G5:3 F5:1 E5:2 D5:2'], ['C', 'C5:4 -:2 G4:2'],
];
const B: Bar[] = [
  ['C', 'E5:2 E5:2 F5:2 G5:2'], ['F', 'A5:4 G5:4'], ['G', 'F5:2 F5:2 E5:2 D5:2'], ['C', 'E5:4 C5:4'],
  ['G', 'D5:2 D5:2 E5:2 F5:2'], ['C', 'G5:3 A5:1 G5:2 E5:2'], ['F', 'F5:2 E5:2 D5:2 C5:2'], ['G', 'D5:4 -:2 G4:2'],
];
const SONG: Bar[] = [...A, ...B, ...A.slice(0, 7), ['C', 'C5:2 G4:2 C5:4']];
const CHORD = {
  C: { root: 36, fifth: 43, pah: [60, 64, 67] },
  F: { root: 41, fifth: 36, pah: [60, 65, 69] },
  G: { root: 43, fifth: 38, pah: [59, 62, 67] },
};
const NOTE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = (n: string) => 12 * (Number(n.slice(-1)) + 1) + NOTE[n[0]] + (n[1] === '#' ? 1 : 0);
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
/** step in the song → [midi note, length in steps] */
const LEAD = new Map<number, [number, number]>();
SONG.forEach(([, mel], bar) => {
  let at = bar * 8;
  for (const tok of mel.split(' ')) {
    const [n, len] = tok.split(':');
    if (n !== '-') LEAD.set(at, [midi(n), Number(len)]);
    at += Number(len);
  }
});

function march(ctx: AudioContext, dest: AudioNode) {
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const bus = ctx.createGain();
  bus.gain.value = 1.5; // the march is built quiet, this brings it level with the effects
  bus.connect(dest);

  const env = (g: GainNode, at: number, peak: number, attack: number, decay: number) => {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  };
  const tone = (f: number, at: number, type: OscillatorType, peak: number, attack: number, decay: number, cut = 0) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = f;
    env(g, at, peak, attack, decay);
    if (cut) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cut; o.connect(lp).connect(g); } else o.connect(g);
    g.connect(bus);
    o.start(at); o.stop(at + attack + decay + 0.05);
    return o;
  };
  const hiss = (at: number, peak: number, decay: number, type: BiquadFilterType, f: number) => {
    const s = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; flt.type = type; flt.frequency.value = f;
    env(g, at, peak, 0.002, decay);
    s.connect(flt).connect(g).connect(bus);
    s.start(at, Math.random() * 0.5); s.stop(at + decay + 0.05);
  };
  const snare = (at: number, peak: number) => { peak *= MUSIC.mix.snare; hiss(at, peak, 0.11, 'highpass', 1400); tone(190, at, 'triangle', peak * 0.6, 0.002, 0.06); };
  const kick = (at: number) => { const o = tone(110, at, 'sine', 0.5 * MUSIC.mix.kick, 0.003, 0.16); o.frequency.setValueAtTime(110, at); o.frequency.exponentialRampToValueAtTime(42, at + 0.12); };

  const sixteenth = 60 / MUSIC.tempo / 4, total = SONG.length * 8;
  let step = 0, next = ctx.currentTime + 0.1, alive = true;
  const mallet = (f: number, at: number, len: number, v: number) => {
    switch (MUSIC.lead) {
      case 'marimba': // soft strike, warm fundamental, a quick high partial
        tone(f, at, 'sine', 0.075 * v, 0.003, 0.5);
        tone(f * 4, at, 'sine', 0.015 * v, 0.002, 0.08);
        break;
      case 'xylophone': // brighter, shorter, a bit harder attack
        tone(f, at, 'sine', 0.07 * v, 0.002, 0.25);
        tone(f * 3, at, 'sine', 0.03 * v, 0.002, 0.1);
        tone(f * 6.27, at, 'sine', 0.015 * v, 0.002, 0.05);
        break;
      case 'glockenspiel':
        tone(f * 2, at, 'sine', 0.06 * v, 0.002, 0.9);
        tone(f * 5.4, at, 'sine', 0.012 * v, 0.002, 0.3);
        break;
      default: // 'square': the old soft square with a bell an octave up
        tone(f, at, 'square', 0.05 * v, 0.008, Math.max(0.12, len * 0.95), 2600);
        tone(f * 2, at, 'sine', 0.035 * v, 0.002, 0.45);
    }
  };
  const play = (s: number, at0: number) => {
    const at = at0 + (s % 2 ? Math.min(0.3, Math.max(0, MUSIC.swing)) * sixteenth : 0), mx = MUSIC.mix;
    const bar = Math.floor(s / 8), pos = s % 8, ch = CHORD[SONG[bar][0]], section = bar % 8;
    // tuba oom-pah and offbeat chord stabs
    if (pos === 0) tone(hz(ch.root), at, 'triangle', 0.2 * mx.bass, 0.01, 0.22, 700);
    if (pos === 4) tone(hz(ch.fifth), at, 'triangle', 0.17 * mx.bass, 0.01, 0.2, 700);
    if (pos === 2 || pos === 6) for (const n of ch.pah) tone(hz(n), at, 'square', 0.014 * mx.chords, 0.004, 0.09, 1600);
    // drums: bass drum on the beats, snare on the offbeats, ghost notes, a roll into every eighth bar
    if (pos === 0 || pos === 4) kick(at);
    if (pos === 2 || pos === 6) snare(at, 0.16);
    if (MUSIC.ghostNotes && (pos === 3 || pos === 7)) snare(at, 0.045);
    if (MUSIC.rolls && section === 7 && pos >= 4) { snare(at, 0.07 + (pos - 4) * 0.025); snare(at + sixteenth / 2, 0.05 + (pos - 4) * 0.02); }
    if (section === 0 && pos === 0) hiss(at, 0.07 * mx.cymbal, 1.1, 'highpass', 6000); // a soft cymbal at every new section
    // lead: marimba by default (see MUSIC.lead)
    const lead = LEAD.get(s);
    if (lead) mallet(hz(lead[0]) * 2 ** MUSIC.octave, at, lead[1] * sixteenth, mx.lead);
  };
  const tick = () => {
    if (!alive) return;
    if (next < ctx.currentTime - 0.1) next = ctx.currentTime + 0.05; // the tab was asleep: carry on, do not catch up
    while (next < ctx.currentTime + 0.35) {
      play(step, next);
      step = (step + 1) % total;
      next += sixteenth;
    }
  };
  const id = setInterval(tick, 60);
  tick();
  return () => { alive = false; clearInterval(id); setTimeout(() => bus.disconnect(), 2500); };
}
