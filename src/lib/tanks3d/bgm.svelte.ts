// Background music for Cardboard Tanks. Plays the tracks listed in public/audio/bgm/playlist.json; when that list is
// empty (or nothing loads) it plays a built-in military march made with Web Audio, in C minor: tuba and trombone line,
// a slow, solemn horn melody, a big bass drum, taiko-like toms, a tight snare with flams, drags and rolls. Form A B A' with
// a cymbal swell and a crash at every change, a walking bass and a brass answer in B, and a little human jitter.
// It runs for as long as the tanks page is open: mission changes, pauses and full screen never restart it.
// Tuning the built-in march: edit MUSIC below. Instrument = MUSIC.lead ('horn' | 'trumpet' | 'marimba' | 'xylophone' |
// 'glockenspiel' | 'square'), speed = MUSIC.tempo (takes effect at the next start), balance = MUSIC.mix (one factor per voice),
// feel = rolls / ghostNotes / swing / octave. The melody itself lives in A and B further down.
// Everything goes through the music stage of the site's settings (sfx.musicOut), so the music slider and the
// sound switch keep working; the HUD button here only mutes/sets the level of this soundtrack.
import { musicOut } from '../sfx';
import { VERSION } from '../version';
import { settings } from '../state.svelte';

/** Tune the soundtrack here (see public/audio/bgm/LIESMICH.md for a table). */
export const MUSIC = {
  // ---- General ----
  /** Folder (inside public/) with your own tracks and playlist.json. */
  folder: 'audio/bgm/',
  /** Loudness of the soundtrack before the HUD level and the settings slider (0..1). */
  level: 0.4,
  /** Share of the level while a round is being played (after the countdown), so that the effects stay on top. */
  play: 0.6,
  /** Level while the game is paused (share of the normal level). */
  ducked: 0.35,
  /** Seconds of overlap when one of your tracks hands over to the next. */
  crossfade: 1.5,

  // ---- Built-in march ----
  /** Beats per minute (a march is 100-120). The tank countdown ticks on these beats too. */
  tempo: 104,
  /** Lead-Instrument des Marschs (alles per Web Audio synthetisiert, keine Samples). */
  lead: 'horn' as 'horn' | 'trumpet' | 'marimba' | 'xylophone' | 'glockenspiel' | 'square',
  /** Bass: 'brass' = Tuba/Posaune (Sägezahn, gefiltert), 'oompah' = der alte weiche Dreieck-Bass. */
  bass: 'brass' as 'brass' | 'oompah',
  /** Snare: 'military' = straff und kurz mit Rimshot, 'soft' = die alte weiche Snare. */
  snare: 'military' as 'military' | 'soft',
  /** Zweite Trompete eine Terz tiefer auf langen Melodietönen (Harmonie). */
  harmony: true,
  /** Dip of the music (share of the level left) under shots and explosions, and how long it lasts (ms). 1 = no dip. */
  dip: 0.55,
  dipMs: 260,
  /** Transposition des Leads in Oktaven (z. B. -1 eine Oktave tiefer). */
  octave: 0,
  /** Swing 0..0.3: jede zweite Sechzehntel kommt um swing * Sechzehntel später. */
  swing: 0,
  /** Trommelwirbel in Takt 8 jeder Phrase. */
  rolls: true,
  /** Leise Zwischenschläge der Snare. */
  ghostNotes: true,
  /** Lautstärkefaktoren je Stimme (1 = Standard, 0 = stumm). */
  mix: { lead: 1, bass: 1, chords: 1, snare: 1, kick: 1, cymbal: 1, toms: 1 },
};

/** A two-tone alarm siren (about 2 s) for the boss warning. Plays through the music stage; silent when sound is off, the HUD music is muted or the tab is hidden. */
export function siren(sec = 2) {
  if (!settings.sound || bgm.muted || document.hidden) return;
  const { ctx, out } = musicOut(), at = ctx.currentTime + 0.02;
  const o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
  o.type = 'sawtooth'; lp.type = 'lowpass'; lp.frequency.value = 1400;
  o.frequency.setValueAtTime(520, at);
  for (let i = 0; i < 4; i++) o.frequency.linearRampToValueAtTime(i % 2 ? 520 : 820, at + ((i + 1) * sec) / 4);
  g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.2, at + 0.08); g.gain.setValueAtTime(0.2, at + sec - 0.3); g.gain.exponentialRampToValueAtTime(0.0001, at + sec);
  o.connect(lp).connect(g).connect(out);
  o.start(at); o.stop(at + sec + 0.05);
}

/** The countdown before a round: COUNT_BEATS beats of the march (3, 2, 1, ready), "Go" falls on the next beat. */
export const COUNT_BEATS = 4;
export const beatMs = () => 60000 / MUSIC.tempo;
export const countMs = () => COUNT_BEATS * beatMs();
let aligner: ((atMs: number) => void) | null = null;
/** Count-in of the built-in march: four drum beats starting at `atMs` (performance.now() time), then the song starts over
 *  on the next beat. Own tracks are not touched (the countdown just ticks with the tempo). */
export function alignBeat(atMs: number) { aligner?.(atMs); }
/** True while the march is audible and plays its own count-in (the page then skips its tick sounds). */
export const bgmCounts = () => !!aligner && !!master && !silent && !hidden && level > 0;

const saved = (() => { try { return JSON.parse(localStorage.getItem('betly:bgm') ?? '{}'); } catch { return {}; } })();
/** UI state: the HUD button shows and changes this; the page applies it with an $effect. */
export const bgm = $state({ muted: !!saved.muted, volume: typeof saved.volume === 'number' ? saved.volume : 0.6, source: '' as '' | 'tracks' | 'march' });

let master: GainNode | null = null, stopper: (() => void) | null = null, waiting: (() => void) | null = null;
let level = 1, duck = 1, playV = 1, dipV = 1, dipTimer = 0, silent = false, hidden = typeof document !== 'undefined' && document.hidden;

/** Silent = sound off / music off / muted / tab hidden: gain drops to 0 right away (no fade), the rest fades. */
function applyLevel() {
  if (!master) return;
  const g = master.gain, now = master.context.currentTime;
  if (silent || hidden || level === 0) { g.cancelScheduledValues(now); g.setValueAtTime(0, now); return; }
  g.setTargetAtTime(MUSIC.level * level * duck * playV * dipV, now, dipV < 1 ? 0.02 : 0.25);
}
/** The HUD level (0 = silent). Saved for the next visit. */
export function setBgmLevel(muted: boolean, volume: number) {
  level = muted ? 0 : volume * volume; // feels linear on the slider
  applyLevel();
  try { localStorage.setItem('betly:bgm', JSON.stringify({ muted, volume })); } catch { /* private mode */ }
}
/** Hard mute from outside the HUD (sound switch off, music switch off): not saved. */
export function setBgmSilent(on: boolean) { silent = on; applyLevel(); }
/** Quieter while paused, full again when the game goes on. */
export function duckBgm(on: boolean) {
  duck = on ? MUSIC.ducked : 1;
  applyLevel();
}
/** Quieter while a round is being played (MUSIC.play), full level in the lobby, countdown and between rounds. */
export function setBgmPlay(on: boolean) { playV = on ? MUSIC.play : 1; applyLevel(); }
/** A short dip under a shot or an explosion so that the effects stay on top. */
export function dipBgm() {
  dipV = MUSIC.dip; applyLevel();
  clearTimeout(dipTimer);
  dipTimer = window.setTimeout(() => { dipV = 1; applyLevel(); }, MUSIC.dipMs);
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { hidden = document.hidden; applyLevel(); });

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
    m.gain.cancelScheduledValues(ctx.currentTime); m.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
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

// ---------- the built-in march ----------
// 2/4 time, sixteenth-note grid (8 steps a bar). Melody: "note:length in sixteenths", '-' is a rest, '#' = sharp (D#4 = Eb4).
// C minor, slow and solemn. Form A B A' (24 bars, about 28 s at 104 bpm), then it starts over.
type Bar = [chord: keyof typeof CHORD, melody: string];
const A: Bar[] = [
  ['Cm', 'G4:6 D#4:2'], ['Cm', 'G4:4 C5:4'], ['Ab', 'G#4:6 G4:2'], ['Bb', 'F4:4 A#4:4'],
  ['Cm', 'G4:6 D#4:2'], ['Fm', 'G#4:4 C5:4'], ['G', 'B4:4 D5:2 B4:2'], ['Cm', 'C5:6 -:2'],
];
const B: Bar[] = [
  ['Fm', 'C5:6 C5:2'], ['Ab', 'D#5:4 C5:4'], ['Bb', 'D5:6 C5:2'], ['G', 'B4:8'],
  ['Cm', 'C5:4 D#5:2 D5:2'], ['Ab', 'C5:4 G#4:4'], ['G', 'G4:4 B4:4'], ['G', 'D5:6 -:2'],
];
const SONG: Bar[] = [...A, ...B, ...A.slice(0, 7), ['Cm', 'C5:8']];
const CHORD = {
  Cm: { root: 36, fifth: 43, pah: [60, 63, 67] },
  Ab: { root: 32, fifth: 39, pah: [60, 63, 68] },
  Bb: { root: 34, fifth: 41, pah: [58, 62, 65] },
  G: { root: 31, fifth: 38, pah: [59, 62, 67] },
  Fm: { root: 41, fifth: 36, pah: [60, 65, 68] },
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
  const hiss = (at: number, peak: number, decay: number, type: BiquadFilterType, f: number, q = 0.7) => {
    const s = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; flt.type = type; flt.frequency.value = f; flt.Q.value = q;
    env(g, at, peak, 0.002, decay);
    s.connect(flt).connect(g).connect(bus);
    s.start(at, Math.random() * 0.5); s.stop(at + decay + 0.05);
  };
  /** A brass note: two slightly detuned saws through a low-pass that opens with the attack, held, then released.
   *  `vib` = vibrato depth in cents (sets in after a short delay on longer notes). */
  const horn = (f: number, at: number, len: number, peak: number, o: { cut: number; open: number; attack: number; vib?: number; rel?: number }) => {
    const rel = o.rel ?? 0.05, end = at + Math.max(len, o.attack + 0.04);
    const g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 1.4;
    lp.frequency.setValueAtTime(o.cut, at);
    lp.frequency.linearRampToValueAtTime(o.cut * o.open, at + o.attack * 1.5);
    lp.frequency.setTargetAtTime(o.cut * (1 + (o.open - 1) * 0.55), at + o.attack * 1.5, 0.12);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + o.attack);
    g.gain.setValueAtTime(peak * 0.85, end);
    g.gain.exponentialRampToValueAtTime(0.0001, end + rel);
    lp.connect(g).connect(bus);
    for (const det of [-6, 6]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth'; osc.frequency.value = f; osc.detune.value = det;
      if (o.vib && len > 0.25) {
        const l = ctx.createOscillator(), lg = ctx.createGain();
        l.frequency.value = 5.4; lg.gain.setValueAtTime(0, at); lg.gain.linearRampToValueAtTime(o.vib, at + 0.22);
        l.connect(lg).connect(osc.detune); l.start(at); l.stop(end + rel + 0.05);
      }
      osc.connect(lp); osc.start(at); osc.stop(end + rel + 0.05);
    }
  };
  /** Human feel: a few ms of timing slack (seconds) and a little spread in strength. */
  const jit = (ms: number) => ((Math.random() * 2 - 1) * ms) / 1000;
  const vel = (spread = 0.12) => 1 + (Math.random() * 2 - 1) * spread;
  /** A cymbal swell: noise that grows and brightens over `len` seconds (into a crash). */
  const swell = (at: number, len: number, peak: number) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; s.loop = true; f.type = 'highpass';
    f.frequency.setValueAtTime(3000, at); f.frequency.linearRampToValueAtTime(8500, at + len);
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(peak, at + len); g.gain.linearRampToValueAtTime(0.0001, at + len + 0.04);
    s.connect(f).connect(g).connect(bus);
    s.start(at, Math.random() * 0.3); s.stop(at + len + 0.06);
  };
  /** Military snare: tight body, snare wires, and a rim click on accents. */
  const snare = (at: number, peak: number, accent = false) => {
    peak *= MUSIC.mix.snare * vel(); at += jit(6);
    if (MUSIC.snare === 'soft') { hiss(at, peak, 0.11, 'highpass', 1400); tone(190, at, 'triangle', peak * 0.6, 0.002, 0.06); return; }
    hiss(at, peak, 0.07, 'highpass', 1800);
    hiss(at, peak * 0.5, 0.05, 'bandpass', 5200, 1.2);
    tone(235, at, 'triangle', peak * 0.7, 0.001, 0.045);
    if (accent) tone(1750, at, 'square', peak * 0.18, 0.001, 0.014, 4000); // rimshot
  };
  const kick = (at: number, v = 1) => { // big bass drum: low thump, long body
    const mx = MUSIC.mix.kick * v * vel(0.08); at += jit(3);
    const o = tone(72, at, 'sine', 0.8 * mx, 0.003, 0.42);
    o.frequency.setValueAtTime(72, at); o.frequency.exponentialRampToValueAtTime(30, at + 0.2);
    hiss(at, 0.05 * mx, 0.025, 'bandpass', 1800, 2); // beater click
  };
  /** Taiko-like tom: pitch drops from f*1.5 to f, dull skin noise on top. */
  const tom = (f: number, at: number, v = 1) => {
    const mx = MUSIC.mix.toms * v * vel(0.1); at += jit(3);
    const o = tone(f * 1.5, at, 'sine', 0.5 * mx, 0.003, 0.4);
    o.frequency.setValueAtTime(f * 1.5, at); o.frequency.exponentialRampToValueAtTime(f, at + 0.12);
    hiss(at, 0.05 * mx, 0.06, 'lowpass', 600);
  };

  const sixteenth = 60 / MUSIC.tempo / 4, total = SONG.length * 8;
  let step = 0, next = ctx.currentTime + 0.1, alive = true;
  const SCALE = new Set([0, 2, 3, 5, 7, 8, 10, 11]); // C minor with the leading tone
  const trumpet = (m: number, at: number, len: number, v: number) => {
    const opt = { cut: 1100, open: 3.2, attack: 0.03, vib: 7 };
    at += jit(4); v *= vel(0.1);
    horn(hz(m) * 2 ** MUSIC.octave, at, Math.max(0.08, len * 0.92), 0.05 * v, opt);
    if (MUSIC.harmony && len >= 4 * sixteenth) { // second horn a third below
      let h = m - 3;
      while (!SCALE.has(((h % 12) + 12) % 12)) h--;
      horn(hz(h) * 2 ** MUSIC.octave, at, len * 0.9, 0.028 * v, { ...opt, cut: 900 });
    }
  };
  /** The main voice: horns, slow and warm, a trombone an octave below and a horn a third under on long notes. */
  const hornLead = (m: number, at: number, len: number, v: number) => {
    at += jit(5); v *= vel(0.1);
    const f = hz(m) * 2 ** MUSIC.octave, l = Math.max(0.1, len * 0.95);
    horn(f, at, l, 0.06 * v, { cut: 900, open: 2.6, attack: 0.07, vib: 6, rel: 0.12 });
    horn(f / 2, at, l, 0.05 * v, { cut: 520, open: 2.2, attack: 0.08, vib: 5, rel: 0.12 });
    if (MUSIC.harmony && len >= 4 * sixteenth) {
      let h = m - 3;
      while (!SCALE.has(((h % 12) + 12) % 12)) h--;
      horn(hz(h) * 2 ** MUSIC.octave, at, l, 0.03 * v, { cut: 760, open: 2.4, attack: 0.08, vib: 5, rel: 0.12 });
    }
  };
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
    const bar = Math.floor(s / 8), pos = s % 8, ch = CHORD[SONG[bar][0]], section = bar % 8, part = Math.floor(bar / 8), nch = CHORD[SONG[(bar + 1) % SONG.length][0]];
    // bass: tuba/trombone line (root on the beat, fifth on the second beat), short and firm; chord stabs on the offbeats
    if (MUSIC.bass === 'brass') {
      if (pos === 0) horn(hz(ch.root + 12), at, 0.2, 0.1 * mx.bass, { cut: 420, open: 2.6, attack: 0.02, rel: 0.06 });
      if (pos === 4) horn(hz(ch.fifth + 12), at, 0.18, 0.085 * mx.bass, { cut: 420, open: 2.6, attack: 0.02, rel: 0.06 });
      if (pos === 0 || pos === 4) tone(hz(pos ? ch.fifth : ch.root), at, 'sine', 0.14 * mx.bass, 0.01, 0.2); // sub
      if (pos === 2 || pos === 6) for (const n of ch.pah) horn(hz(n), at, 0.07, 0.011 * mx.chords, { cut: 900, open: 1.8, attack: 0.012, rel: 0.04 });
      // walking bass: in B and A' the second bar of a pair leads into the next chord (a step below, then a half step)
      if (part > 0 && bar % 2 === 1 && (pos === 6 || pos === 7) && nch !== ch) horn(hz(nch.root + 12 - (pos === 6 ? 2 : 1)), at, 0.1, 0.07 * mx.bass, { cut: 420, open: 2.2, attack: 0.02, rel: 0.05 });
      else if (part === 1 && pos === 3) horn(hz(ch.root + 12 + 7), at, 0.09, 0.05 * mx.bass, { cut: 420, open: 2.2, attack: 0.02, rel: 0.05 }); // an upbeat step in B
    } else {
      if (pos === 0) tone(hz(ch.root), at, 'triangle', 0.2 * mx.bass, 0.01, 0.22, 700);
      if (pos === 4) tone(hz(ch.fifth), at, 'triangle', 0.17 * mx.bass, 0.01, 0.2, 700);
      if (pos === 2 || pos === 6) for (const n of ch.pah) tone(hz(n), at, 'square', 0.014 * mx.chords, 0.004, 0.09, 1600);
    }
    // drums: big bass drum on both beats, rimshot snare on the offbeats, flams and drags, toms in B and A', a roll into every eighth bar
    if (pos === 0) kick(at, 1.1);
    if (pos === 4) kick(at, 0.9);
    if (pos === 2 || pos === 6) {
      if (MUSIC.snare === 'military' && (bar % 4 === 1 || bar % 4 === 3) && pos === 6) snare(at - 0.028, 0.05); // flam
      snare(at, 0.13, true);
    }
    if (part > 0 && (pos === 3 || pos === 7)) tom(pos === 3 ? 96 : 78, at, 0.7);
    if (part > 0 && bar % 4 === 3 && pos >= 5) tom([110, 92, 76][pos - 5], at, 0.9); // a falling run of toms at the phrase end
    if (MUSIC.ghostNotes && part === 1 && (pos === 1 || pos === 5)) snare(at, 0.03);
    if (MUSIC.ghostNotes && (pos === 3 || pos === 7)) {
      if (MUSIC.snare === 'military' && pos === 7 && bar % 4 === 3 && section !== 7) { snare(at - 0.05, 0.04); snare(at - 0.025, 0.05); } // drag into the next bar
      snare(at, 0.04);
    }
    if (MUSIC.snare === 'military' && section === 0 && pos === 0) snare(at - 0.03, 0.06); // flam on the downbeat of a phrase
    if (MUSIC.rolls && section === 7 && pos >= 4) for (let r = 0; r < 3; r++) snare(at + (r * sixteenth) / 3, 0.06 + (pos - 4) * 0.025 + r * 0.008); // closed roll, getting louder
    if (section === 0 && pos === 0) { // crash at every new phrase, a bigger one with a drum hit when the part changes
      hiss(at, 0.07 * mx.cymbal * (bar % 8 === 0 && bar > 0 ? 1.4 : 1), 1.5, 'highpass', 6500);
      if (bar > 0) { kick(at, 1.2); snare(at, 0.16, true); }
    }
    if (section === 7 && pos === 0) swell(at, 8 * sixteenth, 0.05 * mx.cymbal); // the last bar before a change builds up
    if (MUSIC.bass === 'brass' && part > 0 && bar % 4 === 3 && pos >= 5) { // brass answer to the held note: a broken chord, up
      const n = ch.pah[pos - 5] ?? ch.pah[2] + 12;
      horn(hz(n), at + jit(4), 0.08, 0.03 * mx.chords, { cut: 1100, open: 2.2, attack: 0.015, rel: 0.04 });
    }
    // lead: horns by default (see MUSIC.lead)
    const lead = LEAD.get(s);
    if (lead) {
      if (MUSIC.lead === 'horn') hornLead(lead[0], at, lead[1] * sixteenth, mx.lead);
      else if (MUSIC.lead === 'trumpet') trumpet(lead[0], at, lead[1] * sixteenth, mx.lead);
      else mallet(hz(lead[0]) * 2 ** MUSIC.octave, at, lead[1] * sixteenth, mx.lead);
    }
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
  // Countdown: the song starts over on the beat after four count-in beats (drums getting louder, a crash on "Go"),
  // the first beat falls on atMs (performance.now() time). Nothing else is scheduled in between.
  const mine = (atMs: number) => {
    const now = ctx.currentTime, beat = sixteenth * 4, t0 = Math.max(ctx.currentTime + 0.03, now + (atMs - performance.now()) / 1000);
    for (let k = 0; k < COUNT_BEATS; k++) {
      const at = t0 + k * beat, v = 0.55 + 0.15 * k;
      tom(80 + k * 6, at, v);
      if (k >= 2) { snare(at + beat / 2, 0.06 + 0.03 * k); kick(at, v); }
      if (k === COUNT_BEATS - 1) for (let r = 1; r < 4; r++) snare(at + (beat * r) / 4, 0.08 + r * 0.04); // roll into "Go"
    }
    const go = t0 + COUNT_BEATS * beat;
    kick(go, 1.3); tom(60, go, 1.1); snare(go, 0.18, true);
    hiss(go, 0.1 * MUSIC.mix.cymbal, 1.6, 'highpass', 6500);
    horn(hz(CHORD.Cm.root + 12), go, 0.5, 0.1 * MUSIC.mix.bass, { cut: 420, open: 2.6, attack: 0.02, rel: 0.1 });
    step = 0; next = go;
  };
  aligner = mine;
  return () => { alive = false; clearInterval(id); if (aligner === mine) aligner = null; setTimeout(() => bus.disconnect(), 2500); };
}
