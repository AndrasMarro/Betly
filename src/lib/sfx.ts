// Effects are synthesised with WebAudio; the only recorded sample is the case opening (src/assets/case-open.mp3).
// Everything synthesised runs through one bus: a gentle compressor for punch plus a short room reverb for glue.
import { settings } from './state.svelte';

let ctx: AudioContext | undefined;
let noiseBuf: AudioBuffer | undefined;
let busNode: AudioNode | undefined;
// separate volume stages: effects, music and recorded samples (set from the settings dialog)
let fxNode: GainNode | undefined, musicNode: GainNode | undefined, sampleNode: GainNode | undefined;
const vols = { fx: 0.7, music: 0.5 };
function outs(c: AudioContext) {
  if (!fxNode) {
    fxNode = c.createGain(); musicNode = c.createGain(); sampleNode = c.createGain();
    fxNode.connect(bus(c)); musicNode.connect(bus(c)); sampleNode.connect(c.destination);
    applyVolumes();
  }
  return { fx: fxNode!, music: musicNode!, sample: sampleNode! };
}
function applyVolumes() {
  if (!ctx || !fxNode) return;
  const now = ctx.currentTime, curve = (v: number) => v * v; // perceptual: the slider feels linear
  fxNode.gain.setTargetAtTime(curve(vols.fx), now, 0.03);
  sampleNode!.gain.setTargetAtTime(curve(vols.fx), now, 0.03);
  musicNode!.gain.setTargetAtTime(curve(vols.music) * 1.6, now, 0.03);
}
/** Effect and music volume, 0..1 each. */
export function setVolumes(fx: number, music: number) {
  vols.fx = Math.max(0, Math.min(1, fx));
  vols.music = Math.max(0, Math.min(1, music));
  applyVolumes();
}

function ac() {
  if (!ctx) {
    ctx = new AudioContext();
    // a hidden tab is silent: the whole context sleeps (menu music, soundtrack, effects) and wakes up when it is back
    document.addEventListener('visibilitychange', () => { if (document.hidden) ctx?.suspend(); else if (settings.sound) ctx?.resume().catch(() => {}); });
  }
  if (document.hidden) return ctx;
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

/** Master input: dry + a little reverb, then a compressor. */
function bus(c: AudioContext) {
  if (busNode) return busNode;
  const input = c.createGain(), comp = c.createDynamicsCompressor(), verb = c.createConvolver(), wet = c.createGain();
  comp.threshold.value = -16;
  comp.knee.value = 12;
  comp.ratio.value = 3.5;
  comp.attack.value = 0.003;
  comp.release.value = 0.18;
  // synthetic small room: decaying stereo noise
  const len = Math.floor(c.sampleRate * 0.9), ir = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  verb.buffer = ir;
  wet.gain.value = 0.16;
  input.connect(comp);
  input.connect(verb).connect(wet).connect(comp);
  comp.connect(c.destination);
  return (busNode = input);
}

function noise(c: AudioContext) {
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

const vary = (x: number, amt = 0.04) => x * (1 + (Math.random() * 2 - 1) * amt);

function env(g: GainNode, at: number, d: number, vol: number, attack = 0.003) {
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + d);
}

function tone(c: AudioContext, out: AudioNode, f: number, at: number, d: number, type: OscillatorType = 'triangle', vol = 0.12, slide?: number) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, at);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, at + d * 0.8);
  env(g, at, d, vol);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + d + 0.05);
}

/** Marimba-like pluck: fundamental + quickly fading 4th harmonic. */
function pluck(c: AudioContext, out: AudioNode, f: number, at: number, d = 0.45, vol = 0.12) {
  tone(c, out, f, at, d, 'sine', vol);
  tone(c, out, f * 4, at, d * 0.18, 'sine', vol * 0.35);
  tone(c, out, f * 2, at, d * 0.4, 'triangle', vol * 0.25);
}

/** FM bell: bright, glassy, decays naturally. */
function bell(c: AudioContext, out: AudioNode, f: number, at: number, d = 0.9, vol = 0.08, ratio = 3.5) {
  const car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain();
  car.frequency.value = f;
  mod.frequency.value = f * ratio;
  mg.gain.setValueAtTime(f * 2.2, at);
  mg.gain.exponentialRampToValueAtTime(f * 0.05, at + d);
  mod.connect(mg).connect(car.frequency);
  env(g, at, d, vol, 0.002);
  car.connect(g).connect(out);
  car.start(at); mod.start(at);
  car.stop(at + d + 0.05); mod.stop(at + d + 0.05);
}

function burst(c: AudioContext, out: AudioNode, at: number, d: number, freq: number, q = 1, vol = 0.2, type: BiquadFilterType = 'bandpass', sweep?: number) {
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noise(c);
  f.type = type;
  f.frequency.setValueAtTime(freq, at);
  if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, at + d);
  f.Q.value = q;
  env(g, at, d, vol, 0.0015);
  s.connect(f).connect(g).connect(out);
  s.start(at, Math.random() * 0.5);
  s.stop(at + d + 0.05);
}

const C5 = 523.25;
const note = (semis: number) => C5 * 2 ** (semis / 12);
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

/** Military brass note: two detuned saws through a low-pass that opens with the attack. */
function brass(c: AudioContext, out: AudioNode, f: number, at: number, d: number, v: number) {
  const g = c.createGain(), lp = c.createBiquadFilter();
  lp.type = 'lowpass'; lp.Q.value = 1.2;
  lp.frequency.setValueAtTime(f * 1.6, at); lp.frequency.linearRampToValueAtTime(f * 5, at + 0.08); lp.frequency.exponentialRampToValueAtTime(f * 2, at + d);
  g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(v, at + 0.03); g.gain.setValueAtTime(v * 0.8, at + d * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, at + d);
  for (const det of [-7, 7]) { const os = c.createOscillator(); os.type = 'sawtooth'; os.frequency.value = f; os.detune.value = det; os.connect(lp); os.start(at); os.stop(at + d + 0.05); }
  lp.connect(g).connect(out);
}
/** Countdown tick: a clear wood-block click, `v` = loudness (quieter while the march drums along). */
const countTick = (v: number) => (c: AudioContext, o: AudioNode, t: number) => { tone(c, o, 1050, t, 0.05, 'sine', 0.2 * v, 780); tone(c, o, 2300, t, 0.02, 'triangle', 0.07 * v); burst(c, o, t, 0.012, 4200, 3, 0.16 * v); };
/** Bounce counter: consecutive bounces alternate deep / high / deep ("toc tic toc"); a pause starts over. */
let bounceN = 0, bounceAt = -9;

const recipes = {
  // clay chip: two crisp clacks with a short ceramic ring
  chip: (c: AudioContext, o: AudioNode, t: number) => {
    burst(c, o, t, 0.025, vary(4200), 6, 0.22);
    tone(c, o, vary(3150, 0.03), t, 0.06, 'sine', 0.04);
    burst(c, o, t + 0.045, 0.022, vary(3600), 6, 0.14);
  },
  // card: a snappy flick off the shoe
  card: (c: AudioContext, o: AudioNode, t: number) => { burst(c, o, t, 0.07, vary(3800), 0.9, 0.22, 'highpass'); burst(c, o, t, 0.05, vary(1400), 1.2, 0.12, 'bandpass', 700); },
  shuffle: (c: AudioContext, o: AudioNode, t: number) => {
    for (let i = 0; i < 40; i++) burst(c, o, t + i * 0.019 + Math.random() * 0.005, 0.026, 1800 + Math.random() * 2200, 1.4, 0.12 - i * 0.0015);
    burst(c, o, t + 0.82, 0.12, 1100, 0.8, 0.28, 'bandpass', 380);
    tone(c, o, 140, t + 0.82, 0.12, 'sine', 0.12, 80);
  },
  // woodblock tick
  tick: (c: AudioContext, o: AudioNode, t: number) => { tone(c, o, vary(1900, 0.05), t, 0.035, 'sine', 0.07, 1300); burst(c, o, t, 0.01, 5000, 4, 0.12); },
  // military snare tap for the tank countdown: tight, short, with a rim click
  drill: (c: AudioContext, o: AudioNode, t: number) => { burst(c, o, t, 0.07, 1600, 0.8, 0.2, 'highpass'); tone(c, o, 210, t, 0.05, 'triangle', 0.12); tone(c, o, 1250, t, 0.02, 'square', 0.04); },
  // the go: a firm flam, bass drum and a short brassy stab
  drillgo: (c: AudioContext, o: AudioNode, t: number) => {
    burst(c, o, t, 0.1, 1500, 0.8, 0.26, 'highpass'); burst(c, o, t + 0.035, 0.12, 1500, 0.8, 0.3, 'highpass');
    tone(c, o, 190, t + 0.035, 0.07, 'triangle', 0.16); tone(c, o, 1250, t + 0.035, 0.025, 'square', 0.06);
    tone(c, o, 120, t, 0.22, 'sine', 0.3, 45);
    for (const f of [130.8, 261.6, 392, 523.25]) brass(c, o, f, t + 0.035, 0.5, 0.06); // C major stab
    burst(c, o, t + 0.035, 0.5, 7000, 0.7, 0.05, 'highpass');
  },
  stop: (c: AudioContext, o: AudioNode, t: number) => { tone(c, o, 190, t, 0.16, 'sine', 0.2, 85); burst(c, o, t, 0.04, 900, 1, 0.12, 'lowpass'); },
  spin: (c: AudioContext, o: AudioNode, t: number) => burst(c, o, t, 0.5, 400, 1.2, 0.14, 'bandpass', 3200),
  click: (c: AudioContext, o: AudioNode, t: number) => { tone(c, o, vary(1500), t, 0.03, 'sine', 0.06, 1100); },
  win: (c: AudioContext, o: AudioNode, t: number) => [0, 4, 7, 12].forEach((s, i) => pluck(c, o, note(s), t + i * 0.075, 0.5, 0.11)),
  big: (c: AudioContext, o: AudioNode, t: number) => {
    [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => pluck(c, o, note(s), t + i * 0.065, 0.6, 0.1));
    [12, 16, 19].forEach((s) => tone(c, o, note(s), t + 0.5, 0.9, 'triangle', 0.035));
    for (let i = 0; i < 12; i++) bell(c, o, note(24 + PENTA[Math.floor(Math.random() * 6)]), t + 0.45 + i * 0.05, 0.4, 0.025);
  },
  // playful "bwomp"
  lose: (c: AudioContext, o: AudioNode, t: number) => { tone(c, o, 330, t, 0.22, 'triangle', 0.11, 250); tone(c, o, 247, t + 0.16, 0.38, 'triangle', 0.11, 150); },
  // ka-ching: two metallic pings and a shimmer
  cash: (c: AudioContext, o: AudioNode, t: number) => {
    burst(c, o, t, 0.05, 1800, 1.5, 0.16, 'bandpass'); tone(c, o, 160, t, 0.08, 'sine', 0.1, 90); // drawer clack
    bell(c, o, 1568, t + 0.06, 0.35, 0.07, 2.76); bell(c, o, 2093, t + 0.13, 0.9, 0.08, 2.76); bell(c, o, 2637, t + 0.2, 0.9, 0.05, 2.76);
    for (let i = 0; i < 5; i++) bell(c, o, vary(3200 + i * 300, 0.05), t + 0.3 + i * 0.07, 0.25, 0.03, 2.4); // coins
    burst(c, o, t + 0.13, 0.4, 7000, 0.7, 0.05, 'highpass');
  },
  // toy trumpet fanfare: quick triplet up, then a bright held chord with a xylophone on top (about 1 s)
  fanfare: (c: AudioContext, o: AudioNode, t: number) => {
    const horn = (s: number, at: number, d: number, v = 0.05) => { tone(c, o, note(s), at, d, 'sawtooth', v); tone(c, o, note(s) * 2, at, d * 0.7, 'square', v * 0.25); };
    [0, 0, 0, 4].forEach((s, i) => horn(s, t + i * 0.11, i < 3 ? 0.14 : 0.3));
    [7, 12, 16].forEach((s) => horn(s, t + 0.46, 0.55));
    [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => pluck(c, o, note(s + 12), t + 0.46 + i * 0.04, 0.5, 0.07));
    burst(c, o, t + 0.46, 0.35, 8000, 0.7, 0.05, 'highpass');
  },
  // falling "wah wah wah womp" for a lost round (about 0.8 s)
  defeat: (c: AudioContext, o: AudioNode, t: number) => {
    [-1, -3, -5].forEach((s, i) => tone(c, o, note(s), t + i * 0.16, 0.2, 'sawtooth', 0.05, note(s - 1.5)));
    tone(c, o, note(-12), t + 0.5, 0.35, 'sawtooth', 0.07, note(-19));
    tone(c, o, 90, t + 0.5, 0.3, 'sine', 0.2, 40);
    burst(c, o, t + 0.5, 0.2, 500, 0.8, 0.12, 'lowpass', 120);
  },
  gem: (c: AudioContext, o: AudioNode, t: number) => { const f = note(PENTA[4 + Math.floor(Math.random() * 5)]); bell(c, o, f, t, 0.7, 0.07); bell(c, o, f * 1.5, t + 0.05, 0.5, 0.04); },
  // punchy explosion: sub drop + noise body + crackle tail
  boom: (c: AudioContext, o: AudioNode, t: number) => {
    tone(c, o, 120, t, 0.7, 'sine', 0.3, 32);
    burst(c, o, t, 0.9, 2400, 0.6, 0.32, 'lowpass', 90);
    for (let i = 0; i < 14; i++) burst(c, o, t + 0.08 + Math.random() * 0.6, 0.02, 2000 + Math.random() * 3000, 3, 0.12);
  },
  // cartoony boing
  hop: (c: AudioContext, o: AudioNode, t: number) => { tone(c, o, vary(300), t, 0.16, 'sine', 0.12, 720); tone(c, o, vary(600), t, 0.08, 'triangle', 0.04, 1300); },
  splat: (c: AudioContext, o: AudioNode, t: number) => { burst(c, o, t, 0.3, 1200, 0.7, 0.28, 'lowpass', 120); tone(c, o, 260, t, 0.3, 'triangle', 0.1, 60); },
  flip: (c: AudioContext, o: AudioNode, t: number) => { bell(c, o, 2637, t, 0.5, 0.05, 2.4); burst(c, o, t, 0.12, 6000, 0.8, 0.06, 'highpass'); },
  // plinko: glassy pentatonic pings
  peg: (c: AudioContext, o: AudioNode, t: number) => bell(c, o, note(12 + PENTA[Math.floor(Math.random() * PENTA.length)]), t, 0.18, 0.025, 2),
  scratch: (c: AudioContext, o: AudioNode, t: number) => burst(c, o, t, 0.07, vary(3600, 0.2), 1.1, 0.08, 'bandpass'),
  // case reel: hard, short mechanical click
  // tank shell off a wall: short wood-block knock, deep "toc" and high "tic" in turn
  bounce: (c: AudioContext, o: AudioNode, t: number) => {
    if (t - bounceAt > 1.2) bounceN = 0;
    bounceAt = t;
    const hi = bounceN++ % 2 === 1, f = vary(hi ? 1500 : 540, 0.02);
    tone(c, o, f, t, hi ? 0.06 : 0.1, 'sine', 0.32, f * 0.72);
    tone(c, o, f * 2.4, t, 0.025, 'triangle', 0.1);
    burst(c, o, t, 0.015, hi ? 4800 : 2400, 3, hi ? 0.18 : 0.24);
  },
  // boss armour plate hit: metallic clonk with ringing overtones and a hiss of sparks (clearly not wood)
  armor: (c: AudioContext, o: AudioNode, t: number) => {
    tone(c, o, 190, t, 0.12, 'square', 0.12, 110);
    bell(c, o, vary(920, 0.02), t, 0.35, 0.09, 3.1); bell(c, o, vary(1480, 0.02), t, 0.25, 0.05, 2.7);
    burst(c, o, t, 0.012, 3000, 2, 0.3);
    burst(c, o, t + 0.02, 0.4, 7000, 0.8, 0.09, 'highpass'); // spark hiss
  },
  // last plate gone: heavy crack, falling thud, rattling scrap
  armorbreak: (c: AudioContext, o: AudioNode, t: number) => {
    burst(c, o, t, 0.05, 2600, 1, 0.4, 'highpass');
    tone(c, o, 150, t, 0.6, 'sine', 0.4, 36);
    burst(c, o, t, 0.5, 1400, 0.7, 0.3, 'lowpass', 100);
    bell(c, o, 640, t, 0.6, 0.08, 3);
    for (let i = 0; i < 8; i++) burst(c, o, t + 0.12 + Math.random() * 0.5, 0.025, 1800 + Math.random() * 3500, 4, 0.1);
  },
  // a heavy boss shell takes a hit but survives: short metal clink over a dull knock (not the airy pop)
  shellhit: (c: AudioContext, o: AudioNode, t: number) => {
    tone(c, o, 120, t, 0.09, 'sine', 0.3, 70);
    burst(c, o, t, 0.02, 1500, 1.4, 0.28, 'lowpass');
    bell(c, o, vary(1250, 0.03), t + 0.01, 0.22, 0.07, 3.4); bell(c, o, vary(1900, 0.03), t + 0.01, 0.16, 0.04, 2.6);
  },
  // boss rams a tank: dull metal crash, low thud and scraping scrap
  ram: (c: AudioContext, o: AudioNode, t: number) => {
    tone(c, o, 95, t, 0.35, 'sine', 0.42, 40);
    burst(c, o, t, 0.12, 900, 0.8, 0.34, 'lowpass', 150);
    bell(c, o, vary(310, 0.03), t, 0.4, 0.09, 2.3);
    for (let i = 0; i < 5; i++) burst(c, o, t + 0.05 + Math.random() * 0.25, 0.03, 1200 + Math.random() * 2200, 3, 0.1);
  },
  // boss flare: rising hiss with a bright ping
  flare: (c: AudioContext, o: AudioNode, t: number) => {
    burst(c, o, t, 0.35, 5500, 0.9, 0.16, 'highpass', 1500);
    tone(c, o, 500, t, 0.3, 'sawtooth', 0.05, 1500);
    bell(c, o, 2400, t + 0.04, 0.4, 0.08, 3); bell(c, o, 3600, t + 0.04, 0.25, 0.04, 2.5);
  },
  // sapper takes a non-fatal hit: tinny rattle, higher and shorter than the shell hit
  dent: (c: AudioContext, o: AudioNode, t: number) => {
    tone(c, o, 260, t, 0.06, 'square', 0.1, 180);
    burst(c, o, t, 0.02, 2800, 2, 0.26, 'bandpass');
    bell(c, o, vary(1700, 0.04), t, 0.18, 0.06, 4.1); bell(c, o, vary(2300, 0.04), t + 0.03, 0.12, 0.04, 3.7);
  },
  // shell glances off a dozer's shield: sharp high ping with a short scrape, brighter and ringing longer than dent and shellhit
  clang: (c: AudioContext, o: AudioNode, t: number) => {
    burst(c, o, t, 0.012, 4500, 2.5, 0.22, 'highpass', 2500);
    bell(c, o, vary(2650, 0.03), t, 0.34, 0.1, 5.2); bell(c, o, vary(3980, 0.03), t, 0.22, 0.06, 4.4); bell(c, o, vary(5300, 0.03), t + 0.01, 0.12, 0.03, 3.2);
    tone(c, o, 700, t, 0.04, 'triangle', 0.07, 1500);
  },
  // a mine is defused: ratchet clicks, then a short hiss of escaping air
  defuse: (c: AudioContext, o: AudioNode, t: number) => {
    for (let i = 0; i < 3; i++) { tone(c, o, 1700 + i * 140, t + i * 0.07, 0.025, 'square', 0.05); burst(c, o, t + i * 0.07, 0.015, 3200, 2, 0.1, 'bandpass'); }
    burst(c, o, t + 0.24, 0.4, 6500, 0.8, 0.09, 'highpass', 2500);
    tone(c, o, 520, t + 0.26, 0.12, 'sine', 0.04, 260);
  },
  // dozer stunned: dull thud, then a dizzy ringing that sags in pitch
  stun: (c: AudioContext, o: AudioNode, t: number) => {
    tone(c, o, 140, t, 0.14, 'sine', 0.16, 70);
    bell(c, o, 1500, t + 0.02, 0.5, 0.07, 3); bell(c, o, 1130, t + 0.14, 0.5, 0.05, 3);
    tone(c, o, 900, t + 0.1, 0.45, 'sine', 0.04, 380);
  },
  // scout announces its shot: two quiet rising charge beeps
  aim: (c: AudioContext, o: AudioNode, t: number) => { tone(c, o, 1500, t, 0.05, 'sine', 0.035, 1900); tone(c, o, 1900, t + 0.09, 0.06, 'sine', 0.035, 2400); },
  // cardboard crate crushed: papery crunch and a soft flop
  crush: (c: AudioContext, o: AudioNode, t: number) => {
    for (let i = 0; i < 4; i++) burst(c, o, t + i * 0.045 + Math.random() * 0.02, 0.05, vary(1800, 0.3), 1.2, 0.14, 'bandpass');
    burst(c, o, t, 0.3, 700, 0.8, 0.12, 'lowpass', 250); tone(c, o, 110, t + 0.03, 0.15, 'sine', 0.1, 60);
  },
  // wooden block cracks: dry snap with a short creak
  crack: (c: AudioContext, o: AudioNode, t: number) => {
    burst(c, o, t, 0.02, vary(2200, 0.1), 2, 0.22, 'bandpass'); tone(c, o, vary(320, 0.1), t, 0.09, 'square', 0.05, 180);
    tone(c, o, 240, t + 0.05, 0.12, 'sawtooth', 0.025, 330);
  },
  // wooden block breaks: heavy crack, low thump, flying splinters
  blockbreak: (c: AudioContext, o: AudioNode, t: number) => {
    burst(c, o, t, 0.03, 2000, 2, 0.3, 'bandpass'); burst(c, o, t, 0.4, 600, 0.8, 0.22, 'lowpass', 150);
    tone(c, o, 95, t, 0.3, 'sine', 0.3, 45);
    for (let i = 0; i < 6; i++) burst(c, o, t + 0.04 + i * 0.05 + Math.random() * 0.03, 0.025, vary(2800, 0.3), 2.5, 0.12 - i * 0.012, 'bandpass');
  },
  // a plate grows back: soft latch
  armorup: (c: AudioContext, o: AudioNode, t: number) => { tone(c, o, 330, t, 0.05, 'triangle', 0.08, 260); burst(c, o, t + 0.05, 0.02, 2200, 3, 0.07); tone(c, o, 520, t + 0.07, 0.07, 'sine', 0.06); },
  // boss salvo warning: a short double click
  salvo: (c: AudioContext, o: AudioNode, t: number) => { tone(c, o, 1300, t, 0.03, 'square', 0.05); tone(c, o, 1300, t + 0.09, 0.03, 'square', 0.05); },
  count: countTick(1),
  countsoft: countTick(0.5),
  // mission cleared: dominant stab, then a C major chord of brass with timpani and snare (resolving the C minor march)
  clear: (c: AudioContext, o: AudioNode, t: number) => {
    for (const f of [196, 246.9, 293.7]) brass(c, o, f, t, 0.2, 0.05);
    tone(c, o, 100, t, 0.25, 'sine', 0.25, 55); burst(c, o, t, 0.05, 1700, 0.8, 0.14, 'highpass');
    const r = t + 0.24;
    for (const f of [130.8, 261.6, 329.6, 392, 523.25]) brass(c, o, f, r, 0.95, 0.055);
    tone(c, o, 110, r, 0.5, 'sine', 0.4, 48); burst(c, o, r, 0.3, 500, 0.8, 0.2, 'lowpass', 120);
    burst(c, o, r, 0.1, 1700, 0.8, 0.26, 'highpass'); tone(c, o, 230, r, 0.06, 'triangle', 0.14);
    burst(c, o, r, 0.8, 7000, 0.7, 0.05, 'highpass');
  },
  // versus round won: a short snare flam and a two-chord brass answer
  round: (c: AudioContext, o: AudioNode, t: number) => {
    burst(c, o, t, 0.06, 1700, 0.8, 0.2, 'highpass'); burst(c, o, t + 0.035, 0.08, 1700, 0.8, 0.24, 'highpass');
    for (const f of [196, 246.9]) brass(c, o, f, t + 0.04, 0.2, 0.05);
    for (const f of [261.6, 329.6, 392]) brass(c, o, f, t + 0.24, 0.5, 0.055);
    tone(c, o, 110, t + 0.24, 0.35, 'sine', 0.35, 50);
  },
  // balloon: a puff of air through the pump, and the pop
  pump: (c: AudioContext, o: AudioNode, t: number) => { burst(c, o, t, 0.22, vary(900, 0.15), 1.4, 0.16, 'bandpass', 2200); tone(c, o, vary(140), t + 0.02, 0.12, 'sine', 0.05, 220); },
  pop: (c: AudioContext, o: AudioNode, t: number) => { burst(c, o, t, 0.12, 6000, 0.6, 0.5, 'highpass'); burst(c, o, t, 0.25, 1600, 0.8, 0.3, 'lowpass', 200); tone(c, o, 520, t, 0.08, 'square', 0.06, 90); },
  // lotto: a ball leaves the drum (clack), rolls down the tube and lands in its cup with a little chime
  ball: (c: AudioContext, o: AudioNode, t: number) => {
    burst(c, o, t, 0.03, vary(3000), 2, 0.22); tone(c, o, vary(1300), t, 0.05, 'sine', 0.05, 900);
    burst(c, o, t + 0.05, 0.4, 900, 1.6, 0.07, 'bandpass', 350);
    for (let i = 0; i < 3; i++) burst(c, o, t + 0.42 + i * (0.09 - i * 0.02), 0.025, vary(2400), 2.5, 0.16 / (i + 1));
    tone(c, o, 170, t + 0.42, 0.14, 'sine', 0.13, 95);
    bell(c, o, note(12 + PENTA[Math.floor(Math.random() * 6)]), t + 0.45, 0.7, 0.045);
  },
  // the golden lucky ball: same landing, then a bright chord
  lucky: (c: AudioContext, o: AudioNode, t: number) => {
    burst(c, o, t, 0.03, 3000, 2, 0.22);
    burst(c, o, t + 0.05, 0.4, 900, 1.6, 0.07, 'bandpass', 350);
    tone(c, o, 170, t + 0.42, 0.14, 'sine', 0.13, 95);
    [12, 16, 19, 24].forEach((s, i) => bell(c, o, note(s), t + 0.45 + i * 0.07, 1.1, 0.06));
    burst(c, o, t + 0.45, 0.9, 8000, 0.7, 0.04, 'highpass');
  },
  // filling in a ticket: a soft pen tick
  // foil tearing: one short crackle per progress step of the pack opening
  rip: (c: AudioContext, o: AudioNode, t: number) => { burst(c, o, t, 0.05, vary(5200, 0.25), 1.2, 0.16, 'highpass'); burst(c, o, t + 0.015, 0.03, vary(2400, 0.3), 2, 0.09); },
  // light burst + cards sliding out of the opened pack
  whoosh: (c: AudioContext, o: AudioNode, t: number) => { burst(c, o, t, 0.5, 500, 0.9, 0.16, 'bandpass', 4200); tone(c, o, 220, t, 0.35, 'sine', 0.07, 520); [12, 19, 24].forEach((s, i) => bell(c, o, note(s), t + 0.1 + i * 0.06, 0.8, 0.035)); },
  mark: (c: AudioContext, o: AudioNode, t: number) => { burst(c, o, t, 0.035, vary(2600, 0.1), 3, 0.09); tone(c, o, vary(900), t, 0.04, 'sine', 0.04, 700); },
  dice: (c: AudioContext, o: AudioNode, t: number) => {
    for (let i = 0; i < 10; i++) { const at = t + i * 0.05 + Math.random() * 0.03; burst(c, o, at, 0.02, 1800 + Math.random() * 2600, 3, 0.26 - i * 0.02); tone(c, o, vary(900, 0.2), at, 0.03, 'sine', 0.04); }
  },
};
export type Sfx = keyof typeof recipes;

export function sfx(kind: Sfx) {
  if (!settings.sound) return;
  try {
    const c = ac();
    recipes[kind](c, outs(c).fx, c.currentTime + 0.005);
  } catch {
    /* audio unavailable */
  }
}

/** Reveal fanfare scaled by rarity: 0 = common ... 4 = legendary. */
export function reveal(level: number) {
  if (!settings.sound) return;
  try {
    const c = ac(), t = c.currentTime + 0.01, o = outs(c).fx;
    const steps = [[0, 7], [0, 4, 7], [0, 4, 7, 12], [0, 4, 7, 12, 16, 19], [0, 4, 7, 12, 16, 19, 24, 28]][level];
    steps.forEach((s, i) => pluck(c, o, note(s), t + i * (0.08 - level * 0.008), 0.5 + level * 0.12, 0.11));
    if (level >= 2) for (let i = 0; i < 6 * level; i++) bell(c, o, note(24 + PENTA[Math.floor(Math.random() * 8)]), t + 0.25 + i * 0.045, 0.45, 0.025);
    if (level >= 3) { burst(c, o, t, 1.1, 7000, 0.6, 0.09, 'highpass'); tone(c, o, note(-12), t, 1.2, 'triangle', 0.06); }
    if (level >= 4) [0, 4, 7].forEach((s) => tone(c, o, note(s - 12), t + 0.6, 1.6, 'sawtooth', 0.025));
  } catch { /* audio unavailable */ }
}

/** Roulette ball rolling on the rim: filtered noise whose pitch and level follow the ball speed (0..1). */
export function rolling() {
  if (!settings.sound) return { set() {}, stop() {} };
  const c = ac();
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
  s.buffer = noise(c);
  s.loop = true;
  f.type = 'bandpass';
  f.Q.value = 1.4;
  f.frequency.value = 1400;
  g.gain.value = 0.0001;
  // a fast wobble gives the rattle of the ball over the frets
  lfo.frequency.value = 18;
  lg.gain.value = 0.02;
  lfo.connect(lg).connect(g.gain);
  s.connect(f).connect(g).connect(outs(c).fx);
  s.start();
  lfo.start();
  return {
    set(speed: number) {
      f.frequency.setTargetAtTime(500 + speed * 2200, c.currentTime, 0.05);
      g.gain.setTargetAtTime(0.012 + speed * 0.07, c.currentTime, 0.05);
      lfo.frequency.setTargetAtTime(6 + speed * 26, c.currentTime, 0.05);
    },
    stop() {
      g.gain.cancelScheduledValues(c.currentTime);
      g.gain.setTargetAtTime(0.0001, c.currentTime, 0.08);
      s.stop(c.currentTime + 0.5);
      lfo.stop(c.currentTime + 0.5);
    },
  };
}

/** The lotto drum: rushing air plus balls clattering against the glass, while it mixes. */
export function drumNoise() {
  if (!settings.sound) return { stop() {} };
  const c = ac(), out = outs(c).fx;
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noise(c); s.loop = true;
  f.type = 'bandpass'; f.frequency.value = 650; f.Q.value = 0.8;
  g.gain.setValueAtTime(0.0001, c.currentTime);
  g.gain.setTargetAtTime(0.05, c.currentTime, 0.25);
  s.connect(f).connect(g).connect(out);
  s.start();
  const clatter = setInterval(() => {
    const t = c.currentTime;
    for (let i = 0; i < 3; i++) if (Math.random() < 0.7) burst(c, out, t + Math.random() * 0.12, 0.018, vary(2600, 0.3), 3, 0.03 + Math.random() * 0.05);
  }, 120);
  return {
    stop() {
      clearInterval(clatter);
      g.gain.cancelScheduledValues(c.currentTime);
      g.gain.setTargetAtTime(0.0001, c.currentTime, 0.2);
      s.stop(c.currentTime + 1);
    },
  };
}

/** Continuous rising engine tone (crash game). */
export function engine() {
  if (!settings.sound) return { set() {}, stop() {} };
  const c = ac();
  const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
  o.type = 'sawtooth';
  o.frequency.value = 70;
  f.type = 'lowpass';
  f.frequency.value = 500;
  g.gain.setValueAtTime(0.0001, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.035, c.currentTime + 0.4);
  o.connect(f).connect(g).connect(outs(c).fx);
  o.start();
  return {
    set(m: number) {
      o.frequency.setTargetAtTime(70 + Math.log(m) * 90, c.currentTime, 0.1);
      f.frequency.setTargetAtTime(500 + Math.log(m) * 600, c.currentTime, 0.1);
    },
    stop() {
      g.gain.setTargetAtTime(0.0001, c.currentTime, 0.05);
      o.stop(c.currentTime + 0.3);
    },
  };
}

// ---------- background music: a soft procedural lounge loop ----------
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const CHORDS = [
  { bass: 45, notes: [60, 64, 67, 71] }, // Am9
  { bass: 50, notes: [65, 69, 72, 76] }, // Dm9
  { bass: 43, notes: [65, 71, 76, 74] }, // G13
  { bass: 48, notes: [64, 67, 71, 74] }, // Cmaj9
];
const SCALE = [69, 72, 74, 76, 79, 81, 84]; // A minor pentatonic
const BEAT = 60 / 78;
let music: { stop(): void } | null = null;

function startMusic() {
  if (music) return;
  const c = ac();
  const master = c.createGain();
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1800;
  master.gain.setValueAtTime(0.0001, c.currentTime);
  master.gain.exponentialRampToValueAtTime(0.5, c.currentTime + 2.5);
  lp.connect(master).connect(outs(c).music);

  let next = c.currentTime + 0.1, step = 0; // step = eighth notes
  const pad = (f: number, at: number, d: number) => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(0.022, at + 0.8);
    g.gain.linearRampToValueAtTime(0.0001, at + d);
    o.connect(g).connect(lp);
    o.start(at);
    o.stop(at + d + 0.1);
  };
  const tick = () => {
    while (next < c.currentTime + 0.4) {
      const bar = Math.floor(step / 8) % CHORDS.length, e = step % 8, ch = CHORDS[bar];
      if (e === 0) for (const n of ch.notes) pad(hz(n), next, BEAT * 4 + 0.4);
      if (e === 0 || e === 4 || (e === 7 && Math.random() < 0.5)) tone(c, lp, hz(ch.bass), next, BEAT * 1.4, 'sine', 0.09);
      if (e % 2 === 1) burst(c, lp, next, 0.04, 8000, 1, 0.015, 'highpass');
      if (Math.random() < 0.22) tone(c, lp, hz(SCALE[Math.floor(Math.random() * SCALE.length)]), next, BEAT * 1.2, 'sine', 0.035);
      next += BEAT / 2;
      step++;
    }
  };
  const id = setInterval(tick, 100);
  tick();
  music = {
    stop() {
      clearInterval(id);
      master.gain.setTargetAtTime(0.0001, c.currentTime, 0.4);
      setTimeout(() => master.disconnect(), 2500);
      music = null;
    },
  };
}

/** The shared audio context and the music volume stage (settings dialog), for game soundtracks (tanks3d/bgm). */
export function musicOut() {
  const c = ac();
  return { ctx: c, out: outs(c).music };
}

/** Turn menu music on or off. Browsers only allow audio after a user gesture, so we wait for one if needed. */
let waiting: (() => void) | null = null;
export function menuMusic(on: boolean) {
  if (waiting) { removeEventListener('pointerdown', waiting); removeEventListener('keydown', waiting); waiting = null; }
  if (!on) return music?.stop();
  if (ctx?.state === 'running') return startMusic();
  waiting = () => { menuMusic(false); startMusic(); };
  addEventListener('pointerdown', waiting, { once: true });
  addEventListener('keydown', waiting, { once: true });
}

/** A recorded sound file, decoded once; play(from, dur) plays a slice of it. Load early with preload(). */
export function sampler(url: string, vol = 1) {
  let buf: Promise<AudioBuffer | null> | undefined;
  const load = () => (buf ??= fetch(url).then((r) => r.arrayBuffer()).then((b) => ac().decodeAudioData(b)).catch(() => null));
  return {
    preload: () => void load(),
    async play(from = 0, dur?: number, gain = 1) {
      if (!settings.sound) return;
      const b = await load();
      if (!b || !settings.sound) return;
      const c = ac(), src = c.createBufferSource(), g = c.createGain();
      src.buffer = b;
      g.gain.value = vol * gain;
      src.connect(g).connect(outs(c).sample);
      src.start(c.currentTime, from, dur);
    },
  };
}

/** Cardboard tanks rolling (0..1 = how much is moving): a low engine hum, a soft rustle of the tracks and a rhythmic
 *  clack of track links whose rate follows the speed. Quiet on purpose. set() fades in and out; stop() fades out and frees everything. */
export function treads() {
  const none = { set(_: number) {}, stop() {} };
  if (!settings.sound) return none;
  try {
    const c = ac(), o = outs(c).fx, now = c.currentTime;
    const m = c.createGain();
    m.gain.value = 0.0001;
    m.connect(o);
    // track rustle: filtered noise
    const s = c.createBufferSource(), f = c.createBiquadFilter(), gr = c.createGain();
    s.buffer = noise(c); s.loop = true;
    f.type = 'bandpass'; f.frequency.value = 320; f.Q.value = 0.6;
    gr.gain.value = 0.5;
    s.connect(f).connect(gr).connect(m);
    // engine: two detuned low saws through a low-pass, a little wobble
    const e1 = c.createOscillator(), e2 = c.createOscillator(), ef = c.createBiquadFilter(), ge = c.createGain();
    e1.type = 'sawtooth'; e2.type = 'square'; e1.frequency.value = 42; e2.frequency.value = 21.4;
    ef.type = 'lowpass'; ef.frequency.value = 150; ef.Q.value = 1.2;
    ge.gain.value = 0.55;
    e1.connect(ef); e2.connect(ef); ef.connect(ge).connect(m);
    s.start(now); e1.start(now); e2.start(now);
    // track link clacks: scheduled a little ahead; the faster the tank, the faster they come
    let k = 0, nextClack = now, alive = true;
    const clack = (at: number) => {
      burst(c, m, at, 0.03, vary(950, 0.15), 3, 0.5 * (0.6 + k * 0.4));
      tone(c, m, vary(105, 0.1), at, 0.05, 'sine', 0.35, 70);
    };
    const id = setInterval(() => {
      if (!alive) return;
      if (nextClack < c.currentTime) nextClack = c.currentTime + 0.01;
      while (nextClack < c.currentTime + 0.12) {
        if (k > 0.04) clack(nextClack);
        nextClack += 1 / (3 + k * 9);
      }
    }, 40);
    return {
      set(v: number) {
        if (!alive) return;
        k = Math.max(0, Math.min(1, v));
        const t = c.currentTime;
        m.gain.setTargetAtTime(k < 0.04 ? 0.0001 : 0.012 + k * 0.05, t, 0.18); // fades in and out softly
        e1.frequency.setTargetAtTime(40 + k * 14, t, 0.2);
        e2.frequency.setTargetAtTime(20 + k * 7, t, 0.2);
        f.frequency.setTargetAtTime(260 + k * 320, t, 0.15);
      },
      stop() {
        if (!alive) return;
        alive = false; clearInterval(id);
        const t = c.currentTime;
        m.gain.cancelScheduledValues(t); m.gain.setTargetAtTime(0.0001, t, 0.08);
        setTimeout(() => { try { s.stop(); e1.stop(); e2.stop(); } catch { /* already stopped */ } m.disconnect(); }, 600);
      },
    };
  } catch { return none; }
}
