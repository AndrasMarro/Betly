<script lang="ts">
  // Pappkameraden: toy tanks in a tabletop diorama (drawn in 3D by lib/tanks3d.ts, 2D drawings as fallback). Clear every enemy tank of a mission without being hit; 20 missions,
  // then random ones (endless mode: random rooms only, ranked). 3 lives, one more every 5 missions. Every round starts with a countdown; when you are hit your
  // tank blows up and the round starts over. The stake grows with every cleared mission and can be cashed out between
  // missions. Training: five short lessons to try the controls. Co-op: a friend in the room drives the orange tank;
  // the host's browser runs the battle, the friend sends steering and sees snapshots. Friendly fire is on.
  import { onDestroy, onMount, untrack } from 'svelte';
  import { fly, scale, fade } from 'svelte/transition';
  import HowTo from '../components/HowTo.svelte';
  import RoomBar from '../components/RoomBar.svelte';
  import BetInput from '../components/BetInput.svelte';
  import MiniTank from '../components/MiniTank.svelte';
  import TankIcon from '../components/TankIcon.svelte';
  import FullscreenButton, { fs, toggleFullscreen, canFullscreen } from '../components/FullscreenButton.svelte';
  import { Room } from '../lib/net.svelte';
  import type { ComponentProps } from 'svelte';
  import { newWorld, step, isFinalBoss, FINAL_BOSS_HP, cleared as isCleared, wiped, goneSlots, enemyCount, missionMap, multFor, bonusLife, lessonWorld, lessonDone, newEndlessWorld, LESSONS, NAMES, SPEC, KIND_HP, AW, AH, arenaW, arenaH, CAMPAIGN_LEN, missionSize, newTestWorld, isBossMission, bossNo, rushHp, newRushWorld, rushBosses, BOSS_PLAYER, bossHp, missionOfNormal, freezeWorld, HOLD_TICKS, quantize, newVersus, newVersusWorld, newLobbyWorld, SCOUT_AT, DOZER_AT, HEAVY_HP, FLARE_CD, roundWinner, matchWinner, VS_MAPS, type World, type Input, type Kind, type Versus, type VsMode } from '../games/tanks';
  import { PLAYER_PAINTS, TANK_PAINT } from '../lib/tanks3d/theme';
  import { drawStatic, drawWorld, drawAim, drawTank } from '../lib/tankDraw';
  import { createView, tankPictures, type View3D } from '../lib/tanks3d';
  import { wallet, settle, stake as takeStake, fmt, settings } from '../lib/state.svelte';
  import { sfx, treads } from '../lib/sfx';
  import RankBadge from '../components/RankBadge.svelte';
  import RankNote from '../components/RankNote.svelte';
  import { startRun, submitRun, type Run, type Outcome } from '../lib/ranks.svelte';
  import { boardFor } from '../games/ranks';
  import { recorder } from '../games/replay';
  import { inputCodes, skinCode, NEXT_CODE } from '../games/replay/tanks';
  import { VERSION } from '../lib/version';
  import { rng } from '../lib/daily';
  import { bgm, startBgm, stopBgm, setBgmLevel, setBgmSilent, setBgmPlay, dipBgm, bgmCounts, duckBgm, alignBeat, beatMs, countMs, siren, COUNT_BEATS } from '../lib/tanks3d/bgm.svelte';

  /** Stakes, credits and pay-out multipliers: off = the campaign is free play (stake 0, no pay-out, no cash-out). The code stays for later. */
  const STAKES = false;
  /** Multiplayer sync (host -> guest). The host sends a snapshot about every SNAP_MS; the guest eases between the last two over the interval it actually measured. */
  const SNAP_MS = 50;
  /** A 60 Hz frame is 16.7 ms: a strict "> 50" sent every 4th frame (67 ms). Sending when the next frame would overshoot keeps the real interval at ~50 ms. */
  const SNAP_SLACK = 8;
  /** Guest easing window is clamped to this range (ms) so a stall or a burst never freezes or whips the tanks. */
  const SNAP_DT: [number, number] = [30, 140];
  /** Grid, scorch marks and scrap hardly change: they go out on change and in any case every GRID_EVERY snapshots (a lost packet heals). */
  const GRID_EVERY = 40;
  /** Status bar: up to this many enemy tank icons (more: one icon and the number), fewer on narrow screens. */
  const ICONS_MAX = 8, ICONS_MAX_NARROW = 4;
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const saved = (() => { try { return JSON.parse(localStorage.getItem('betly:tanks') || '{}'); } catch { return {}; } })();
  let best = $state<number>(saved.best ?? 0);
  let bestRush = $state<number>(saved.bestRush ?? 0); // boss rush: most waves cleared
  let bestEndless = $state<number>(saved.bestEndless ?? 0); // endless: most rooms cleared
  let fsPref = $state<boolean>(saved.fs ?? true);
  let trained = $state<boolean>(saved.trained ?? false);
  let bet = $state(10);
  let myPaint = $state<string | null>(saved.paint ?? null); // my chosen tank colour (null: the default of my seat)
  let garage = $state<boolean>(saved.garage ?? false); // the secret: found by typing "garage" in the lobby (nothing hints at it before)
  let skin = $state<string>(saved.skin ?? ''); // the enemy kind I drive as ('' = the standard tank)
  let lvl = $state(0); // campaign: level to start at (0-based)
  $effect(() => { const s = { best, bestRush, bestEndless, fs: fsPref, trained, paint: myPaint, garage, skin }; untrack(() => { try { localStorage.setItem('betly:tanks', JSON.stringify(s)); } catch {} }); });

  type Phase = 'lobby' | 'warn' | 'count' | 'play' | 'boom' | 'clear' | 'between' | 'over';
  /** Versus match: the rules state of the games module plus, per side, the colours of its tanks and who took the last round (-1 draw). */
  type Vs = Versus & { keys: string[][]; last: number };
  const share = $state({ phase: 'lobby' as Phase, vs: null as Vs | null, pHost: (saved.paint as string | undefined) ?? 'player', pGuest: '', roster: [] as [string, string, number, string, number][], rush: 0, endless: false, lobbyPick: '', lobbyBoss: 'ai', test: '', won: false, run: 0, mission: 0, lives: 3, cleared: 0, coop: false, tut: false, lesson: 0, hostPid: '', enemies: 0, left: 0, stakes: {} as Record<string, number>, cashed: false });
  let world: World | null = null;
  let gone: number[] = [];
  let phaseAt = $state(0);
  let clock = $state(0);

  // ---------- room (co-op) ----------
  let guest = $state<{ id: string; name: string; stake: number } | null>(null);
  const room = new Room('tanks', onMsg, (id) => {
    if (guest?.id !== id) return;
    guest = null; syncPaints();
    // versus: the seat of the one who left is taken over by a bot (same colour and side); co-op: the tank is just gone
    if (world) for (const t of world.tanks) if (t.pid === id) { if (share.vs) Object.assign(t, { kind: t.kind === 'boss' ? 'boss' : 'bot', team: 'e', pid: undefined, cool: 1 + Math.random(), mineCool: 2, goal: [], think: 0 }); else t.alive = false; }
  });
  const isHost = $derived(room.role !== 'guest');
  let guestIn: Input & { f: number; m: number; a: number } = { mx: 0, my: 0, aim: 0, fire: false, mine: false, f: 0, m: 0, a: 0 };
  let seenF = 0, seenM = 0, seenA = 0;
  let snap: any = null, prevSnap: any = null, snapAt = 0, snapDt = SNAP_MS;
  let gDebris: any[] = [], gScorch: any[] = [];
  function onMsg(m: any, from: string) {
    if (room.role === 'guest') {
      if (m.t === 'state') { const run = share.run, ph = share.phase, ms = share.mission; Object.assign(share, m.s); if (share.run !== run) paid = false; if (share.run !== run || share.mission !== ms) { gTracks.length = 0; lastMark.clear(); } if (ph !== share.phase) { phaseAt = performance.now(); onPhase(); } afterState(); }
      else if (m.t === 'snap') {
        const now = performance.now(), w = m.w;
        prevSnap = snap; snapDt = prevSnap ? Math.max(SNAP_DT[0], Math.min(SNAP_DT[1], now - snapAt)) : SNAP_MS; snapAt = now;
        w.u = w.tanks.map(unpack); w.byId = new Map(w.u.map((t: any) => [t.id, t])); // unpacked once here, not in every frame
        snap = w;
        if (w.grid) { gridCopy = w.grid; gBlockHp = undefined; }
        if (w.bhp) gBlockHp = Object.fromEntries(w.bhp.map((b: number[]) => [b[0], b[1]]));
        if (w.debris) gDebris = w.debris.map((d: any[]) => ({ x: d[0], y: d[1], a: d[2], s: d[3], k: d[4] }));
        if (w.scorch) gScorch = w.scorch.map((s: any[]) => ({ x: s[0], y: s[1], r: s[2] }));
        for (const e of w.ev ?? []) sound(e);
      }
      return;
    }
    if (m.t === 'hello') { guest = { id: from, name: String(m.name || 'Guest').slice(0, 20), stake: Math.max(0, Math.min(100000, Number(m.stake) || 0)) }; guestWant = String(m.paint || ''); guestSkin = okSkin(m.skin); syncPaints(); }
    else if (m.t === 'in' && from === guest?.id) guestIn = { mx: clamp(m.mx), my: clamp(m.my), aim: Number(m.aim) || 0, fire: false, mine: false, f: Number(m.f) || 0, m: Number(m.m) || 0, a: Number(m.a) || 0 };
  }
  const clamp = (v: unknown) => Math.max(-1, Math.min(1, Number(v) || 0));
  function push() { if (room.role === 'host') untrack(() => room.broadcast({ t: 'state', s: $state.snapshot(share) })); }
  $effect(() => { if (room.role === 'guest' && room.status === 'open') room.send({ t: 'hello', name: settings.name, stake: STAKES ? bet : 0, paint: myPaint ?? 'player2', skin: mySkin }); });

  // ---------- tank colours: every human picks one of PLAYER_PAINTS, never the same as the other ----------
  let guestWant = '', guestSkin = '';
  /** Host: the guest gets the wanted colour, or the next free one when the host has it. */
  function syncPaints() {
    if (room.role === 'guest') return;
    share.pHost = myPaint ?? 'player';
    const i = Math.max(0, PLAYER_PAINTS.indexOf(guestWant as any)), free = PLAYER_PAINTS.map((_, k) => PLAYER_PAINTS[(i + k) % PLAYER_PAINTS.length]).find((k) => k !== share.pHost)!;
    share.pGuest = guest ? free : '';
    push();
  }
  function choose(k: string) { myPaint = k; syncPaints(); }
  /** the colour I drive in, and the one the other human has taken */
  const myKey = $derived(isHost ? share.pHost : share.pGuest || 'player2');
  const takenKey = $derived(isHost ? (guest ? share.pGuest : '') : share.pHost);
  /** a skin I may play: an unlocked, known enemy kind (never trusted from a guest without this check) */
  const okSkin = (k: unknown) => (typeof k === 'string' && k in SPEC && k !== 'player' && k !== 'dummy' ? k : '');
  const skinsNow = (): Record<string, Kind> => ({ ...(mySkin ? { [room.myId]: mySkin as Kind } : {}), ...(guest && guestSkin ? { [guest.id]: guestSkin as Kind } : {}) });
  const paintsNow = () => ({ [room.myId]: share.pHost, ...(guest ? { [guest.id]: share.pGuest } : {}) });
  const colourName = (k: string) => ({ player: L('Blau', 'Blue'), player2: L('Orange', 'Orange'), player3: L('Grün', 'Green'), player4: L('Pink', 'Pink'), player5: L('Gelb', 'Yellow'), player6: L('Weiss', 'White') } as Record<string, string>)[k] ?? k;

  // ---------- running a campaign or the training (host or solo) ----------
  let stage = $state<HTMLElement>();
  // ranked run: one per campaign / rush / endless session, from the start to game over or quitting; its seed drives the enemies' dice
  let run: Run | null = null;
  let rnd: () => number = Math.random;
  let roomSeed = 0; // endless: the rooms of this run are built from it (ranked: the run's seed)
  let starting = $state(false);
  let rres = $state<Outcome>(null);
  let rec = $state(false);
  let bestAtStart = 0;
  // replay of the ranked run: n = step() calls so far (the tick), prevIn = last quantised input, segFirst = the next step() opens a segment, nextPend = it follows next()
  let recd: ReturnType<typeof recorder> | null = null, n = 0, prevIn: Input = { mx: 0, my: 0, aim: 0, fire: false, mine: false, alt: false }, segFirst = false, nextPend = false, hold = 0;
  /** Closes the ranked run with the missions (campaign), waves (rush) or rooms (endless) cleared. Zero is not worth a score. */
  function finishRanked() {
    const rn = run;
    if (!rn) return;
    run = null;
    const rp = recd?.done(n); recd = null;
    const score = share.cleared; // missions (campaign, ranked only from mission 1), waves (rush) or rooms (endless) actually cleared
    if (score < 1) { rres = null; return; }
    rec = score > bestAtStart;
    submitRun(rn, score, (o) => (rres = o), rp);
  }
  async function start(coop: boolean, tut = false, rush = false, level = 0, endless = false) {
    if (!isHost || starting || (coop && !guest) || (STAKES && !tut && bet > wallet.balance)) return;
    run = null; rnd = Math.random; rres = null; rec = false;
    // ranked only from the first mission: a campaign picked up at level 30 would otherwise score 30 at once
    const b = !tut && !coop && !guest && room.role === 'solo' && (rush || endless || level === 0) ? boardFor('tanks', { mode: rush ? 'rush' : endless ? 'endless' : 'campaign' }) : null;
    if (b) {
      starting = true;
      run = await startRun(b);
      starting = false;
      if (run) rnd = rng(run.seed);
      bestAtStart = rush ? bestRush : endless ? bestEndless : best;
    }
    roomSeed = run ? run.seed : Math.floor(Math.random() * 2 ** 31);
    recd = run ? recorder(VERSION, b!, run.seed) : null;
    n = 0; nextPend = false; prevIn = { mx: 0, my: 0, aim: 0, fire: false, mine: false, alt: false };
    if (fsPref) toggleFullscreen(stage, true);
    gone = [];
    Object.assign(share, { vs: null, rush: rush ? 1 : 0, endless, run: share.run + 1, hostPid: room.myId, mission: tut || rush || endless ? 0 : level, lesson: 0, tut, test: '', won: false, lives: 3, cleared: 0, coop, cashed: false, stakes: tut || !STAKES ? {} : { [room.myId]: bet, ...(coop && guest ? { [guest.id]: guest.stake } : {}) } });
    paid = false;
    payStake();
    begin();
    if (!fsPref) stage?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  /** Versus: no stake, no pay-out; bots fill the empty seats. The map changes with every round. */
  let vsMap = 0;
  function startVersus(mode: VsMode) {
    if (!isHost) return;
    if (fsPref) toggleFullscreen(stage, true);
    gone = [];
    vsMap = Math.floor(Math.random() * VS_MAPS.length);
    Object.assign(share, { rush: 0, endless: false, run: share.run + 1, hostPid: room.myId, mission: 0, lesson: 0, tut: false, test: '', won: false, lives: 3, cleared: 0, coop: false, cashed: false, stakes: {}, vs: { ...newVersus(mode), keys: [], last: -2 } });
    paid = true;
    begin();
    if (!fsPref) stage?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  /** Encyclopedia: a private test arena against one tank of this kind (the normal round machinery, no stake, ends via menu / Esc). */
  function startTest(kind: Kind) {
    if (!isHost || kind === 'player') return;
    rosterOpen = false;
    if (fsPref) toggleFullscreen(stage, true);
    gone = [];
    Object.assign(share, { vs: null, rush: 0, endless: false, run: share.run + 1, hostPid: room.myId, mission: 0, lesson: 0, tut: false, test: kind, won: false, lives: 3, cleared: 0, coop: !!guest, cashed: false, stakes: {} });
    paid = true;
    begin();
    if (!fsPref) stage?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function begin() {
    dropLobby();
    const ids = [room.myId, ...((share.coop || share.vs) && guest ? [guest.id] : [])], v = share.vs;
    if (v) {
      // 2 vs 1 seats: team, team, boss ('' = a bot / the AI boss)
      const role = vsBoss === 'friend' && !guest ? 'ai' : vsBoss, g = guest?.id ?? '';
      const seats = v.mode !== '2v1' ? ids : role === 'me' ? [g, '', room.myId] : role === 'friend' ? [room.myId, '', g] : [room.myId, g, ''];
      world = newVersusWorld(v.mode, vsMap + v.round - 1, seats, paintsNow(), Math.random, v, skinsNow());
      share.mission = v.round - 1; v.last = -2;
      v.keys = v.wins.map((_, s) => world!.tanks.filter((t) => t.side === s).map((t) => t.paint!));
      share.enemies = share.left = 0;
    } else if (share.test) {
      world = newTestWorld(share.test as Exclude<Kind, 'player'>, ids, { paints: paintsNow(), skins: skinsNow() });
      share.enemies = share.left = 1;
    } else if (share.rush) {
      world = newRushWorld(share.rush, ids, rnd, paintsNow(), skinsNow());
      share.enemies = share.left = world.tanks.filter((t) => t.team === 'e').length;
    } else if (share.endless) {
      world = newEndlessWorld(share.mission + 1, roomSeed, ids, rnd, paintsNow(), skinsNow());
      share.enemies = share.left = world.tanks.filter((t) => t.team === 'e').length;
    } else {
      world = share.tut ? lessonWorld(share.lesson, share.coop ? ids : room.myId, paintsNow(), skinsNow()) : newWorld(share.mission, ids, gone, rnd, undefined, paintsNow(), { skins: skinsNow() });
      share.enemies = share.tut ? world.tanks.filter((t) => t.team === 'e').length : enemyCount(missionMap(share.mission));
      share.left = world.tanks.filter((t) => t.team === 'e').length;
    }
    segFirst = true;
    share.roster = world.tanks.map((t) => [t.kind, t.team, t.side ?? -1, t.paint ?? '', t.id]);
    sentDeb = sentSc = null; sentDebN = sentScN = -1;
    sentGrid = -1;
    // a boss mission starts with a 2 s warning (once per try of the mission series, not again after every lost life)
    const warnKey = share.run + ':' + share.mission + ':' + share.rush, warn = !share.tut && !v && !share.test && (share.rush > 0 || isBossMission(share.mission)) && warned !== warnKey;
    if (warn) warned = warnKey;
    setPhase(warn ? 'warn' : 'count');
  }
  function setPhase(p: Phase) {
    if (world && (p === 'between' || p === 'over')) freezeWorld(world); // nothing keeps flying once the round is decided
    hold = 0;
    share.phase = p; phaseAt = performance.now(); onPhase(); push();
    if (p === 'over') finishRanked();
  }
  // countdown 3 · 2 · 1 · ready, one beat of the march each (host and guest use the same formula), "Go" on the next beat
  let warned = '';
  let lastBeat = -1;
  const beat = $derived(share.phase === 'count' ? Math.floor((clock - phaseAt) / beatMs()) : -1);
  $effect(() => { if (beat >= 0 && beat !== lastBeat) { lastBeat = beat; untrack(() => { const march = bgmCounts(); sfx(march ? 'countsoft' : 'count'); /* the march drums along: a quieter tick on top */ if (!march && beat === COUNT_BEATS - 1) setTimeout(() => sfx('drill'), beatMs() / 2); }); } if (beat < 0) lastBeat = -1; });
  let goAt = $state(0);
  const WARN_MS = 2000;
  function onPhase() {
    if (share.phase !== 'lobby') dropLobby(); // a guest sees the round start: the local playground goes
    if (share.phase === 'count') alignBeat(phaseAt); // a beat of the march falls on the start of the countdown
    if (share.phase === 'warn') siren(WARN_MS / 1000);
    if (share.phase === 'play') { goAt = performance.now(); sfx('drillgo'); }
    if (share.phase === 'clear' && share.vs) { sfx('round'); duckFor(1200); } // versus: a short round jingle, not the mission finale
    else if (share.phase === 'clear' && !share.tut) { sfx('clear'); duckFor(1800); }
    setBgmPlay(share.phase === 'play'); // the music steps back while a round is on
    if (share.phase === 'boom') { setTimeout(() => sfx('defeat'), 350); duckFor(2200); }
    if (share.phase !== 'play') stopHum();
  }
  function tick(dt: number) {
    if (!world) return;
    const now = performance.now();
    if (share.phase === 'warn' && now - phaseAt > WARN_MS) setPhase('count');
    if (share.phase === 'count' && now - phaseAt > countMs()) setPhase('play');
    if (share.phase === 'play') {
      const mine = quantize(myInput());
      if (recd) {
        if (segFirst) { if (nextPend) recd.push(n, NEXT_CODE); recd.push(n, skinCode(skinsNow()[room.myId])); nextPend = false; }
        for (const c of inputCodes(prevIn, mine)) recd.push(n, c);
        prevIn = mine;
      }
      segFirst = false;
      const inputs: Record<string, Input> = { [room.myId]: mine };
      if ((share.coop || share.vs) && guest) { inputs[guest.id] = { ...guestIn, fire: guestIn.f > seenF, mine: guestIn.m > seenM, alt: guestIn.a > seenA }; seenF = guestIn.f; seenM = guestIn.m; seenA = guestIn.a; }
      step(world, dt, inputs, rnd); n++;
      fireQueued = mineQueued = flareQueued = false;
      share.left = world.tanks.filter((t) => t.team === 'e' && t.alive).length;
      const won = share.vs ? roundWinner(world) : null;
      if (share.test) { if (wiped(world)) begin(); } // test arena: no round end, a lost try just starts over
      else if (share.vs) {
        if (won !== null) { share.vs.last = won; if (won >= 0) share.vs.wins[won]++; setPhase('clear'); }
      } else if (share.tut ? lessonDone(share.lesson, world) : isCleared(world)) {
        if (share.rush) { share.cleared++; if (share.cleared > bestRush) bestRush = share.cleared; }
        else if (share.endless) { share.cleared++; if (share.cleared > bestEndless) bestEndless = share.cleared; }
        else if (!share.tut) {
          share.cleared++;
          if (bonusLife(share.cleared)) { share.lives++; sfx('big'); }
          if (share.mission + 1 > best) best = share.mission + 1; // a replayed level never lowers it
        }
        setPhase('clear');
        if (share.tut) sfx('win');
      } else if (wiped(world)) setPhase('boom');
    } else if (share.phase === 'boom' || share.phase === 'clear') {
      if (hold < HOLD_TICKS) { step(world, dt, {}, rnd); hold++; n++; } // let the explosion play out, then the scene holds still: no shell, no mine, no step
      else freezeWorld(world);
    }
    if (share.phase === 'boom' && hold >= HOLD_TICKS && now - phaseAt > 1900) { // the hold is counted in ticks: a slow frame rate may not cut it short
      if (share.tut) begin();
      else {
        share.lives--;
        gone = goneSlots(world, gone);
        if (share.lives > 0) begin(); else { setPhase('over'); afterState(); }
      }
    }
    if (share.phase === 'clear' && hold >= HOLD_TICKS && share.vs && now - phaseAt > 2400) {
      if (matchWinner(share.vs) >= 0) setPhase('over'); else { share.vs.round++; begin(); }
    } else if (share.phase === 'clear' && hold >= HOLD_TICKS && now - phaseAt > 2000) {
      if (share.tut && share.lesson + 1 >= LESSONS.length) { trained = true; setPhase('over'); }
      else if (!share.tut && !share.rush && !share.endless && !share.vs && share.mission + 1 >= CAMPAIGN_LEN) { share.won = true; share.cashed = true; setPhase('over'); afterState(); } // the last level: the campaign is won (a stake is paid out)
      else setPhase('between');
    }
  }
  function next() {
    if (!isHost || share.phase !== 'between') return;
    if (share.tut) share.lesson++; else if (share.rush) { share.rush++; share.mission = share.rush - 1; } else { share.mission++; gone = []; }
    nextPend = true;
    begin();
  }
  function cashOut() {
    if (!isHost || share.phase !== 'between' || share.tut) return;
    share.cashed = true;
    setPhase('over');
    afterState();
  }
  /** Back to the lobby (training, free play, or after a campaign is over). */
  function quit() {
    if (!isHost) return;
    if (share.phase !== 'over' && !share.tut && (share.stakes[room.myId] ?? 0)) return;
    finishRanked();
    world = null; share.tut = false; share.test = ''; share.vs = null; share.coop = false; share.rush = 0; share.endless = false; share.roster = [];
    paused = menuOpen = armFlash = false; release(); stopHum(); gone = []; fireQueued = mineQueued = false; dropLobby();
    setPhase('lobby');
    toggleFullscreen(null, false);
  }
  /** Guest: leave the room and drop everything of the match that is still on the screen. */
  function leaveMatch() {
    room.leave();
    snap = prevSnap = gridCopy = guestW = null; gDebris = []; gScorch = []; gTracks.length = 0; lastMark.clear();
    Object.assign(share, { phase: 'lobby', vs: null, tut: false, test: '', coop: false, rush: 0, endless: false, roster: [], pHost: myPaint ?? 'player', pGuest: '' });
    paused = menuOpen = false; release(); stopHum(); setBgmPlay(false); dropLobby();
    toggleFullscreen(null, false);
  }
  /** The host went away (or the connection broke) while a match was on: back to a clean lobby. */
  $effect(() => { if (room.role === 'solo') untrack(() => { if (!world && share.phase !== 'lobby') leaveMatch(); }); });
  const value = (stakeAmt: number) => Math.round(stakeAmt * multFor(share.cleared) * 100) / 100;

  // ---------- money ----------
  let paid = false, settledRun = -1;
  function payStake() {
    const mine = share.stakes[room.myId] ?? 0;
    if (paid || !mine) { paid = true; return; }
    paid = true;
    takeStake(mine);
  }
  function afterState() {
    if (share.phase !== 'lobby' && share.phase !== 'over') payStake();
    if (share.phase === 'over' && settledRun !== share.run && paid) {
      settledRun = share.run;
      const mine = share.stakes[room.myId] ?? 0;
      if (!mine) return;
      const back = share.cashed ? value(mine) : 0;
      settle(back, back);
      if (share.cashed) { sfx('cash'); if (back > mine) setTimeout(() => sfx('big'), 350); duckFor(2200); } // a lost campaign already sounded its defeat when the last tank blew up
    }
  }

  // ---------- controls ----------
  const keys = new Set<string>();
  // the cross hair in arena pixels, always kept inside the arena (no matter where the pointer is)
  let aimPt = { x: AW / 2, y: AH / 2 };
  /** size of the arena on show in px (changes with the level: small / normal / large); set in render() */
  let arena = $state({ w: AW, h: AH });
  let fireQueued = false, mineQueued = false, flareQueued = false, fireN = 0, mineN = 0, flareN = 0;
  let joy = $state({ on: false, x: 0, y: 0 });
  let touchUi = $state(false);
  let paused = $state(false);
  /** Menu (to the lobby / carry on) in a room: the battle keeps running, so nothing freezes; alone `paused` does the same job. */
  let menuOpen = $state(false);
  let rosterOpen = $state(false); // the enemy encyclopedia
  const menu = $derived(paused || menuOpen);
  $effect(() => { if (share.phase !== 'play' && share.phase !== 'count') menuOpen = false; });
  // soundtrack: runs for as long as this page is open (missions, pauses and full screen never restart it)
  // the HUD button works even when the music is off in the settings: a click turns it on for this game only
  let bgmForced = $state(false);
  const bgmOn = $derived(settings.sound && ((settings.music) || bgmForced) && !bgm.muted);
  let bgmOpen = $state(false);
  // sound off, music off (and not switched on here) or muted: the soundtrack is silent at once, not just faded
  $effect(() => setBgmSilent(!settings.sound || !(settings.music || bgmForced)));
  $effect(() => { if ((settings.music && settings.sound) || bgmForced) { startBgm(); return stopBgm; } });
  /** short dip of the soundtrack under a jingle, then back to normal (or to the pause level) */
  function duckFor(ms: number) { duckBgm(true); setTimeout(() => duckBgm(paused), ms); }
  $effect(() => setBgmLevel(bgm.muted, bgm.volume));
  $effect(() => duckBgm(paused));
  // a pause does not eat into the countdown or the "Go!" flash
  let pausedAt = 0;
  $effect(() => {
    if (paused) pausedAt = performance.now();
    else if (pausedAt) { const d = performance.now() - pausedAt; pausedAt = 0; untrack(() => { phaseAt += d; goAt += d; clock = performance.now(); }); }
  });
  function myInput(): Input {
    let mx = 0, my = 0;
    if (keys.has('a') || keys.has('arrowleft')) mx--;
    if (keys.has('d') || keys.has('arrowright')) mx++;
    if (keys.has('w') || keys.has('arrowup')) my--;
    if (keys.has('s') || keys.has('arrowdown')) my++;
    if (joy.on) { mx = joy.x; my = joy.y; }
    if (menu) mx = my = 0; // a menu in a room does not stop the battle, but the tank stands
    const me = ((world ?? lobbyW)?.tanks ?? []).find((t) => t.pid === room.myId) ?? snapMe();
    const aim = me ? Math.atan2(aimPt.y - me.y, aimPt.x - me.x) : 0;
    return { mx, my, aim, fire: fireQueued, mine: mineQueued, alt: flareQueued };
  }
  const snapMe = () => snap?.u?.find((t: any) => t.pid === room.myId);
  /** reactive twin of practising() for the template (the lobby playground runs) */
  const lobbyOn = $derived(share.phase === 'lobby' && !rosterOpen);
  const playing = () => share.phase !== 'lobby' && share.phase !== 'over';
  /** The lobby playground takes the keys and clicks (not while a dialog is open) */
  const practising = () => !!lobbyW && share.phase === 'lobby' && !rosterOpen && !dialogOpen;
  let typed = '', toast = $state(''), toastT: ReturnType<typeof setTimeout> | undefined;
  function key(e: KeyboardEvent, down: boolean) {
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    const k = e.key.toLowerCase();
    if (down && !e.repeat && share.phase === 'lobby' && k.length === 1) { typed = (typed + k).slice(-6); if (typed === 'garage' && !garage) { garage = true; toast = L('Garage entdeckt', 'Garage discovered'); clearTimeout(toastT); toastT = setTimeout(() => (toast = ''), 3200); } }
    const onBtn = !!(e.target as HTMLElement).closest('button, a, select');
    if (['w', 'a', 's', 'd', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k) && (playing() || (practising() && !onBtn))) e.preventDefault();
    if (down && !e.repeat && card && (k === 'enter' || k === 'escape') && !document.querySelector('dialog[open]')) {
      if (k === 'enter' && !(e.target as HTMLElement).closest('button, a')) { e.preventDefault(); if (!card.pOff) card.pf(); }
      else if (k === 'escape' && card.esc) card.sf?.();
    }
    if (down && !e.repeat && k === 'escape' && share.test && ['play', 'count'].includes(share.phase) && !menu) { openMenu(); return; }
    if (down && !e.repeat && k === 'p' && ['play', 'count'].includes(share.phase)) { if (menu) closeMenu(); else openMenu(); return; }
    if (down && (menu || !(playing() || practising()))) return; // nothing to steer: no key stays pressed behind a menu
    if (down) keys.add(k); else keys.delete(k);
    if (!down || e.repeat) return;
    // the shot counters are for the host's tick only (a guest's lobby shots stay local)
    if (k === ' ' || k === 'k' || k === 'shift') { mineQueued = true; if (playing()) mineN++; }
    if (k === 'f') { flareQueued = true; if (playing()) flareN++; }
    if (k === 'j') { fireQueued = true; if (playing()) fireN++; }
  }

  // ---------- pointer: the whole stage listens, the aim is clamped to the arena ----------
  // In full screen the mouse is locked to the game (pointer lock): it moves a virtual cross hair that can never
  // leave the arena or wander onto another monitor. Esc, leaving full screen, switching tabs or losing focus
  // gives the mouse back, lets go of all keys and pauses a solo game; a click carries on.
  let locked = $state(false);
  const clampPt = (p: { x: number; y: number }) => ({ x: Math.max(4, Math.min(arena.w - 4, p.x)), y: Math.max(4, Math.min(arena.h - 4, p.y)) });
  function toWorld(e: { clientX: number; clientY: number }) {
    if (view) return view.pick(e.clientX, e.clientY);
    // 2D fallback: the canvas is letterboxed (object-fit: contain), so map through the drawn area
    const r = (canvas ?? stage!).getBoundingClientRect(), k = Math.min(r.width / arena.w, r.height / arena.h);
    return clampPt({ x: (e.clientX - r.left - (r.width - arena.w * k) / 2) / k, y: (e.clientY - r.top - (r.height - arena.h * k) / 2) / k });
  }
  function openMenu() { if (!['play', 'count'].includes(share.phase)) return; release(); unlockPointer(); if (room.role === 'solo') paused = true; else menuOpen = true; }
  function closeMenu() { paused = menuOpen = false; lockPointer(); }
  /** "To the lobby": alone and as host the round ends (for everybody in the room); a guest leaves the match */
  function toLobby() { if (isHost) quit(); else leaveMatch(); }
  const onUi = (e: Event) => !!(e.target as HTMLElement).closest?.('button, a, input, label, dialog, .card, .stick');
  function smove(e: PointerEvent) {
    if (locked) {
      const k = view ? view.unitsPerPx() : arena.w / Math.max(1, (canvas ?? stage!).clientWidth);
      aimPt = clampPt({ x: aimPt.x + e.movementX * k, y: aimPt.y + e.movementY * k });
    } else if (e.pointerType !== 'touch' || e.isPrimary) aimPt = toWorld(e);
  }
  function sdown(e: PointerEvent) {
    if ((!playing() && !practising()) || onUi(e)) return;
    if (e.pointerType === 'touch') touchUi = true;
    if (menu) { closeMenu(); return; } // a click carries on
    if (!locked) aimPt = toWorld(e);
    if (e.pointerType === 'mouse') lockPointer();
    if (e.button === 2) { mineQueued = true; if (playing()) mineN++; } else { fireQueued = true; if (playing()) fireN++; }
  }
  function lockPointer() {
    if (!fs.on || touchUi || !stage || document.pointerLockElement === stage || !['play', 'count'].includes(share.phase)) return;
    try { const p = stage.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => (locked = false)); } catch { locked = false; }
  }
  function unlockPointer() { if (document.pointerLockElement) document.exitPointerLock(); }
  /** Let go of everything that is held: keys, the stick, queued shots. */
  function release() { keys.clear(); joy = { on: false, x: 0, y: 0 }; fireQueued = mineQueued = flareQueued = false; }
  function pauseSolo() { if (room.role === 'solo' && ['play', 'count'].includes(share.phase)) paused = true; }
  $effect(() => {
    const lockChange = () => {
      const was = locked;
      locked = !!stage && document.pointerLockElement === stage;
      if (was && !locked) { release(); pauseSolo(); }
    };
    const hidden = () => { if (document.hidden) { release(); unlockPointer(); pauseSolo(); } };
    const blur = () => { release(); pauseSolo(); };
    const lockErr = () => (locked = false);
    document.addEventListener('pointerlockchange', lockChange);
    document.addEventListener('pointerlockerror', lockErr);
    document.addEventListener('visibilitychange', hidden);
    addEventListener('blur', blur);
    return () => {
      document.removeEventListener('pointerlockchange', lockChange);
      document.removeEventListener('pointerlockerror', lockErr);
      document.removeEventListener('visibilitychange', hidden);
      removeEventListener('blur', blur);
      unlockPointer();
    };
  });
  // leaving full screen (Esc or the button) gives the mouse back and lets go of all keys
  $effect(() => { if (!fs.on) untrack(() => { unlockPointer(); release(); }); });
  // between rounds the mouse is free again
  $effect(() => { if (share.phase !== 'play' && share.phase !== 'count') untrack(unlockPointer); });
  let stickEl = $state<HTMLElement>();
  function stick(e: PointerEvent) {
    if (e.type === 'pointerup' || e.type === 'pointercancel') { joy = { on: false, x: 0, y: 0 }; return; }
    if (e.type === 'pointerdown') stickEl?.setPointerCapture(e.pointerId);
    if (e.type === 'pointermove' && !joy.on) return;
    const r = stickEl!.getBoundingClientRect(), dx = (e.clientX - r.left - r.width / 2) / (r.width / 2), dy = (e.clientY - r.top - r.height / 2) / (r.height / 2), l = Math.hypot(dx, dy);
    joy = { on: true, x: l > 1 ? dx / l : dx, y: l > 1 ? dy / l : dy };
  }

  // ---------- the loop: the game ticks at 60 Hz, then one picture ----------
  let gBlockHp: Record<number, number> | undefined, sentBhp = '';
  let raf = 0, last = 0, acc = 0, lastSend = 0, sentGrid = -1, gridCopy: string[] | null = null, frames = 0;
  let hum: ReturnType<typeof treads> | null = null, still = 0;
  const stopHum = () => { hum?.stop(); hum = null; still = 0; };
  // the main view is not drawn while a dialog (guide, enemies) is open or the tab is hidden; the game itself keeps ticking
  let dialogOpen = false;
  $effect(() => {
    const mo = new MutationObserver(() => { dialogOpen = !!document.querySelector('dialog[open]'); });
    mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'], childList: true });
    return () => mo.disconnect();
  });
  let armFlash = $state(false), armFlashT: ReturnType<typeof setTimeout> | undefined;
  function sound(e: string) {
    const map: Record<string, string> = { fire: 'pop', rocket: 'pump', bounce: 'bounce', pop: 'tick', boom: 'boom', kill: 'boom', mine: 'chip', hurt: 'bounce', armor: 'armor', shellhit: 'shellhit', clang: 'clang', defuse: 'defuse', armorbreak: 'armorbreak', armorup: 'armorup', salvo: 'salvo', ram: 'ram', flare: 'flare', dent: 'dent', stun: 'stun', aim: 'aim', crush: 'crush', crack: 'crack', blockbreak: 'blockbreak' };
    if (map[e]) sfx(map[e] as any);
    if (e === 'armorbreak') { armFlash = true; clearTimeout(armFlashT); armFlashT = setTimeout(() => (armFlash = false), 1800); dipBgm(); }
    if (e === 'fire' || e === 'rocket' || e === 'boom' || e === 'kill' || e === 'mine') dipBgm();
  }
  let myMoving = false;
  function loop(ts: number) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (ts - (last || ts)) / 1000);
    last = ts;
    // the clock only feeds the countdown and the "Go!" flash: it stops ticking (and stops waking the screen every frame) once they are over
    if (!paused && (share.phase === 'count' || performance.now() - goAt < 800)) clock = performance.now(); // the countdown stands still, too
    if (isHost && world && !paused) {
      acc += dt;
      while (acc >= 1 / 60) { tick(1 / 60); acc -= 1 / 60; }
      const ev = world?.events.splice(0) ?? [];
      const heard = new Set<string>();
      for (const e of ev) {
        if (!heard.has(e)) { heard.add(e); sound(e); }
      }
      if (room.role === 'host' && (share.coop || share.vs) && world && ts - lastSend >= SNAP_MS - SNAP_SLACK) { lastSend = ts; room.broadcast({ t: 'snap', w: pack(world, [...heard]) }); }
    }
    lobbyTick(dt);
    if (room.role === 'guest' && ts - lastSend > 33 && playing()) {
      lastSend = ts;
      const i = myInput();
      room.send({ t: 'in', mx: i.mx, my: i.my, aim: i.aim, f: fireN, m: mineN, a: flareN });
    }
    if (!dialogOpen && !rosterOpen && !document.hidden) render();
    // soft rolling sound: mostly my own tank, a little for the others
    const lw = practising() && !document.hidden ? lobbyW : null, w = lw ?? (isHost ? world : guestW);
    if (w && (share.phase === 'play' || lw) && !paused && !dialogOpen && !rosterOpen && !document.hidden) {
      const me = w.tanks.find((t) => t.pid === room.myId && t.alive);
      const mine = me ? (isHost || lw ? Math.hypot(me.vx, me.vy) / 95 : myMoving ? 1 : 0) : 0;
      const others = w.tanks.filter((t) => t.alive && t !== me && (t.vx || t.vy)).length;
      const v = Math.min(1, mine * 0.8 + others * 0.06);
      if (v < 0.03) { if (hum) { hum.set(0); if (++still > 60) stopHum(); } } // standing still: fade out, then let go
      else { still = 0; hum ??= treads(); hum.set(v); }
    } else if (hum) stopHum();
  }
  // ---------- lobby playground: every browser drives its own tank in a private world; it is never packed, sent or shared ----------
  let lobbyW: World | null = null, lobbyKey = '', lobbyAcc = 0;
  function dropLobby() { if (!lobbyW) return; lobbyW = null; lobbyAcc = 0; release(); stopHum(); }
  function lobbyTick(dt: number) {
    if (share.phase !== 'lobby' || world) { dropLobby(); return; }
    if (rosterOpen || dialogOpen || document.hidden) return;
    const key = room.myId + '|' + myKey + '|' + takenKey + '|' + (mySkin || '');
    if (!lobbyW || key !== lobbyKey) {
      lobbyKey = key; release();
      lobbyW = newLobbyWorld(takenKey ? [room.myId, 'other'] : [room.myId], { [room.myId]: myKey, ...(takenKey ? { other: takenKey } : {}) }, mySkin ? { [room.myId]: mySkin as Kind } : undefined);
    }
    lobbyAcc += dt;
    while (lobbyAcc >= 1 / 60) { step(lobbyW, 1 / 60, { [room.myId]: myInput() }); fireQueued = mineQueued = flareQueued = false; lobbyAcc -= 1 / 60; }
    const heard = new Set<string>();
    for (const e of lobbyW.events.splice(0)) if (!heard.has(e)) { heard.add(e); sound(e); }
  }
  let sentDeb: unknown = null, sentDebN = -1, sentSc: unknown = null, sentScN = -1;
  function pack(w: World, ev: string[]) {
    frames++;
    const r = (v: number) => Math.round(v * 10) / 10, i0 = Math.round;
    const DEF: unknown[] = [-1, -1, -1, -1, 0, 0, '', 0, -1]; // defaults of the optional tank fields (hp, armor, armorMax, hpMax, flare, flareCd, skin, stun, windup): trailing ones are left out
    const out: any = {
      t: r(w.t), sh: r(w.shake), tanks: w.tanks.filter((t) => t.alive).map((t) => {
        // pid: 'h' = the host, 'g' = the guest (the only two humans; the ids themselves are long)
        const a: unknown[] = [t.id, t.kind, t.team, r(t.x), r(t.y), r(t.body * 100) / 100, r(t.turret * 100) / 100, r(t.key), Math.round(t.seen * 10) / 10, t.pid ? (t.pid === room.myId ? 'h' : 'g') : '', t.paint ?? '', t.side ?? -1, t.hp ?? -1, t.armor ?? -1, t.armorMax ?? -1, t.hpMax ?? -1, r(t.flare ?? 0), r(t.flareCd ?? 0), t.as ?? '', r(t.stun ?? 0), t.windup === undefined ? -1 : r(t.windup)];
        while (a.length > 12 && a[a.length - 1] === DEF[a.length - 13]) a.pop();
        return a;
      }),
      shells: w.shells.map((s) => [r(s.x), r(s.y), i0(s.vx), i0(s.vy), s.rocket ? 1 : 0, s.team, s.heavy ? 1 : 0, s.hp ?? (s.heavy ? HEAVY_HP : 1)]), mines: w.mines.map((m) => [i0(m.x), i0(m.y), r(m.t)]),
      booms: w.booms.map((b) => [i0(b.x), i0(b.y), r(b.t), b.big ? 1 : 0]), ev,
    };
    const gid = w.mission * 1e6 + w.grid.flat().reduce((n, c) => n + (c === 'c' ? 1 : c === '#' ? 1000 : 0), 0), full = gid !== sentGrid || frames % GRID_EVERY === 0;
    if (full) { out.grid = w.grid.map((row) => row.join('')); sentGrid = gid; }
    // block damage: a small [cell, hp] list, only when it changes (and with every full snapshot)
    const bhp = Object.entries(w.blockHp ?? {}).map(([k, v]) => [+k, v]), bs = JSON.stringify(bhp);
    if (full || bs !== sentBhp) { out.bhp = bhp; sentBhp = bs; }
    // scorch marks and scrap never move once they lie: only their set changes (a new mark, a new scrap, one dropped)
    const lastDeb = w.debris[w.debris.length - 1];
    if (full || lastDeb !== sentDeb || w.debris.length !== sentDebN) { out.debris = w.debris.slice(-160).map((d) => [i0(d.x), i0(d.y), r(d.a), r(d.s), d.k]); sentDeb = lastDeb; sentDebN = w.debris.length; }
    const lastSc = w.scorch[w.scorch.length - 1]; // the list is capped, so its length alone stops changing
    if (full || lastSc !== sentSc || w.scorch.length !== sentScN) { out.scorch = w.scorch.slice(-30).map((s) => [i0(s.x), i0(s.y), i0(s.r)]); sentSc = lastSc; sentScN = w.scorch.length; }
    return out;
  }
  const unpack = (a: any[]) => ({ id: a[0], kind: a[1], team: a[2], x: a[3], y: a[4], body: a[5], turret: a[6], key: a[7], seen: a[8], pid: a[9] === 'h' ? share.hostPid : a[9] === 'g' ? room.myId : '', paint: a[10] || undefined, side: a[11] >= 0 ? a[11] : undefined, hp: a[12] >= 0 ? a[12] : undefined, armor: a[13] >= 0 ? a[13] : undefined, armorMax: a[14] >= 0 ? a[14] : undefined, hpMax: a[15] >= 0 ? a[15] : undefined, flare: a[16] || 0, flareCd: a[17] || 0, as: a[18] || undefined, stun: a[19] || undefined, windup: a[20] >= 0 ? a[20] : undefined, alive: true, odo: 0, vx: 0, vy: 0 });
  const gTracks: { x: number; y: number; a: number; t: number }[] = [];
  const lastMark = new Map<number, { x: number; y: number }>();
  let guestW: World | null = null;
  function guestWorld(): World | null {
    if (share.phase === 'lobby') { snap = prevSnap = gridCopy = null; gDebris = []; gScorch = []; return null; } // the host is back in the lobby: show the lobby, not the last snapshot
    if (!snap || !gridCopy) return null;
    const k = prevSnap ? Math.min(1, (performance.now() - snapAt) / snapDt) : 1, before: Map<number, any> | undefined = prevSnap?.byId;
    const lerp = (a: number, b: number) => a + (b - a) * k;
    const lerpA = (a: number, b: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
    const tanks = snap.u.map((t: any) => { const p = before?.get(t.id); return p ? { ...t, x: lerp(p.x, t.x), y: lerp(p.y, t.y), body: lerpA(p.body, t.body), turret: t.pid === room.myId ? t.turret : lerpA(p.turret, t.turret), vx: t.x - p.x, vy: t.y - p.y } : t; });
    for (const t of tanks) {
      const m = lastMark.get(t.id);
      if (!m || Math.hypot(m.x - t.x, m.y - t.y) > 9) { lastMark.set(t.id, { x: t.x, y: t.y }); if (m) gTracks.push({ x: t.x, y: t.y, a: t.body, t: snap.t }); }
    }
    myMoving = !!tanks.find((t: any) => t.pid === room.myId && (Math.abs(t.vx) > 0.2 || Math.abs(t.vy) > 0.2));
    if (gTracks.length > 900) gTracks.splice(0, gTracks.length - 900);
    return (guestW = {
      mission: share.mission, cols: gridCopy[0].length, rows: gridCopy.length, grid: gridCopy.map((r) => r.split('')), tanks, blockHp: gBlockHp, events: [], dirty: false, seq: 0, t: snap.t, tracks: gTracks, shake: snap.sh ?? 0, flag: null,
      shells: snap.shells.map((s: any[], i: number) => ({ id: i, x: s[0] + s[2] * (k * snapDt / 1000), y: s[1] + s[3] * (k * snapDt / 1000), vx: s[2], vy: s[3], rocket: !!s[4], team: s[5], heavy: !!s[6], hp: s[7] ?? (s[6] ? HEAVY_HP : 1), b: 0, owner: 0, age: 1 })),
      mines: snap.mines.map((m: any[], i: number) => ({ id: i, x: m[0], y: m[1], t: m[2], owner: 0, team: 'e' })),
      booms: snap.booms.map((b: any[]) => ({ x: b[0], y: b[1], t: b[2], big: !!b[3] })), scorch: gScorch,
      debris: gDebris,
    } as World);
  }

  // ---------- drawing: the three.js diorama, or the 2D drawings when WebGL is not available ----------
  let glHost = $state<HTMLDivElement>();
  let view: View3D | null = null;
  let flat = $state(false);
  $effect(() => {
    const el = glHost;
    if (!el) return;
    let gone = false;
    createView(el).then((v) => { if (gone) v.dispose(); else view = v; }).catch(() => { if (!gone) flat = true; });
    return () => { gone = true; view?.dispose(); view = null; };
  });
  // the lobby shows an empty tabletop with my tank (front, middle) in my colour and, in a room, the other player's next to it
  let preview: World | null = null, previewKey = '';
  function lobbyWorld() {
    const key = myKey + '|' + takenKey + '|' + mySkin;
    if (!preview || key !== previewKey) {
      previewKey = key;
      const two = !!takenKey, rows = Array.from({ length: 14 }, (_, y) => {
        const r = Array<string>(20).fill('.');
        if (y === 2 || y === 3) { r[2] = '#'; r[17] = '#'; }
        if (y === 11 || y === 12) { r[4] = 'c'; r[15] = 'c'; }
        if (y === 9) { r[two ? 9 : 10] = 'P'; if (two) r[11] = 'Q'; }
        return r.join('');
      });
      preview = newWorld(0, two ? ['a', 'b'] : ['a'], [], Math.random, rows, { a: myKey, b: takenKey }, { skins: mySkin ? { a: mySkin as Kind } : {} });
      for (const t of preview.tanks) t.body = -Math.PI / 2;
    }
    preview.t += 0.016;
    for (const t of preview.tanks) t.turret = t.body + Math.sin(preview.t * 0.3 + t.id * 2) * 0.5; // slow, calm look-around
    return preview;
  }
  /** Boss hit points for the bar at the top (0 = no boss alive) */
  let bossNow = $state(0);
  /** Boss armour plates (sum over the living bosses; 0 = no armour) and the one-time hint "break the armour" */
  let armNow = $state(0), armMax = $state(0), armHint = $state(false), armHinted = false;
  const bossMax = $derived(share.vs ? BOSS_PLAYER.hp : share.rush ? rushHp(share.rush) * rushBosses(share.rush) : share.test ? bossHp(bossNo(0)) : !share.endless && isFinalBoss(share.mission) ? FINAL_BOSS_HP : bossHp(bossNo(share.mission)));
  /** my own boss (human boss in 2vs1): flare readiness 0..1 (1 = ready) */
  let flareRdy = $state(-1);
  /** Tanks alive (their ids, "3,4,9,"): the status bar greys out the others. Written only when it changes. */
  let aliveKey = $state('');
  const alive = $derived(new Set(aliveKey.split(',')));
  function render() {
    const w = isHost ? world : guestWorld();
    const lw = !w && practising() ? lobbyW : null;
    const shown = w ?? lw ?? lobbyWorld();
    if (arena.w !== arenaW(shown) || arena.h !== arenaH(shown)) { arena = { w: arenaW(shown), h: arenaH(shown) }; aimPt = clampPt(aimPt); } // another level size: the cross hair stays inside the new arena
    // one pass over the tanks for everything the HUD shows (values are only written when they changed)
    let bh = 0, an = 0, am = 0, ak = ',';
    let mb: World['tanks'][number] | undefined;
    if (w) for (const t of w.tanks) {
      if (!t.alive) continue;
      ak += t.id + ',';
      if (t.kind !== 'boss') continue;
      bh += Math.max(1, t.hp ?? 1); an += t.armor ?? 0; am += t.armorMax ?? 0; // rush: all bosses together
      if (t.pid === room.myId) mb = t;
    }
    if (w && ak !== aliveKey) aliveKey = ak;
    if (bh !== bossNow) bossNow = bh;
    const fr = mb ? Math.round((1 - (mb.flareCd ?? 0) / FLARE_CD) * 20) / 20 : -1;
    if (fr !== flareRdy) flareRdy = fr;
    if (an !== armNow) armNow = an;
    if (am !== armMax) armMax = am;
    if (an > 0 && !armHinted && share.phase === 'play') { armHinted = true; armHint = true; setTimeout(() => (armHint = false), 4200); }
    const orange = w?.tanks.find((t) => t.team === 'p' && t.pid && t.pid !== share.hostPid);
    const me = (w ?? lw)?.tanks.find((t) => t.pid === room.myId && t.alive);
    const ph = share.phase, freeze = ph === 'between' || ph === 'over' || ((ph === 'clear' || ph === 'boom') && performance.now() - phaseAt > 350) || paused; // the round is decided: the scene holds still
    const aiming = !!me && (share.phase === 'play' || !!lw) && !touchUi && !menu;
    if (view) { view.render(shown, { meId: me?.id, p2Id: orange?.id ?? -1, aim: aiming ? { x: aimPt.x, y: aimPt.y, from: me } : null, idle: !w && !lw, freeze }); return; }
    if (!ctx) return;
    ctx.setTransform(scaleK, 0, 0, scaleK, 0, 0);
    ensureStatic(shown, w ? (isHost ? w : JSON.stringify(w.grid)) : lw ? lw : 'preview' + previewKey);
    drawWorld(ctx, shown, stat, orange?.id ?? -1, menu);
    if (aiming && me) drawAim(ctx, me, aimPt.x, aimPt.y);
  }
  // 2D fallback: canvas sized to the arena shape inside the box, static layer drawn at that resolution
  let canvas = $state<HTMLCanvasElement>();
  let ctx: CanvasRenderingContext2D | null = null;
  const stat = document.createElement('canvas');
  let statFor: unknown = null, statScale = 0, scaleK = 1;
  let boxW = $state(800), boxH = $state(560);
  function ensureStatic(w: World, key: unknown) {
    if (statScale !== scaleK * arena.w + arena.h) { stat.width = Math.round(arena.w * scaleK); stat.height = Math.round(arena.h * scaleK); statScale = scaleK * arena.w + arena.h; statFor = null; }
    if (key === statFor && !w.dirty) return;
    const c = stat.getContext('2d')!;
    c.setTransform(scaleK, 0, 0, scaleK, 0, 0);
    drawStatic(c, w);
    statFor = key; w.dirty = false;
  }
  $effect(() => {
    void [boxW, boxH];
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    const dpr = devicePixelRatio || 1, wpx = Math.min(boxW, (boxH * arena.w) / arena.h);
    canvas.width = Math.round(wpx * dpr); canvas.height = Math.round((wpx * arena.h) / arena.w * dpr);
    scaleK = canvas.width / arena.w;
  });
  onMount(() => { raf = requestAnimationFrame(loop); touchUi = matchMedia('(pointer: coarse)').matches; });
  onDestroy(() => { setBgmPlay(false); cancelAnimationFrame(raf); stopHum(); room.leave(); unlockPointer(); if (fs.on) toggleFullscreen(null, false); });

  // ---------- bits for the screen ----------
  // the enemy encyclopedia: one entry per kind (first mission it shows up in as the displayed number: the hand-built mission
  // number n sits at position missionOfNormal(n - 1) because the boss missions are slotted in), values come from SPEC
  const ENTRIES: { k: Kind; at: number; de: [string, string]; en: [string, string] }[] = [
    { k: 'rust', at: 1, de: ['Steht still, dreht langsam und schiesst selten.', 'Gut zum Üben: komm von der Seite, dann dreht sie zu langsam.'], en: ['Stands still, turns slowly and rarely fires.', 'Good for practice: come in from the side, it turns too slowly.'] },
    { k: 'patrol', at: 3, de: ['Fährt gemächlich Streife und schiesst einfache Geschosse.', 'Fahr hinter ihr her und schiess aus der Entfernung.'], en: ['Patrols slowly and fires plain shells.', 'Follow it from behind and fire from a distance.'] },
    { k: 'arrow', at: 4, de: ['Steht still und feuert schnelle Raketen, die nicht abprallen.', 'Geh hinter einen Block: die Rakete platzt an der Wand.'], en: ['Stands still and fires fast rockets that do not bounce.', 'Duck behind a block: the rocket bursts on the wall.'] },
    { k: 'sapper', at: 5, de: ['Fährt umher und legt fleissig Minen. Hält 2 Treffer aus.', 'Schau auf den Boden, bevor du abbiegst. Minen kannst du aus der Ferne anschiessen.', ], en: ['Roams around and lays mines everywhere. Takes 2 hits.', 'Watch the floor before you turn. You can shoot mines from afar.'] },
    { k: 'sniper', at: 6, de: ['Rührt sich nicht, trifft aber über zwei Banden.', 'Meide lange freie Linien, auch um die Ecke. Eine Bande ist keine Deckung.'], en: ['Never moves, but hits off two walls.', 'Avoid long open lines, even around corners. A wall is no cover.'] },
    { k: 'hunter', at: 7, de: ['Jagt dich, zielt voraus und schiesst mehrmals hintereinander.', 'Bleib in Bewegung und wechsle oft die Richtung, dann geht sein Vorhalt daneben.'], en: ['Hunts you, leads its aim and fires several shells in a row.', 'Keep moving and change direction often: its lead aim then misses.'] },
    { k: 'scout', at: SCOUT_AT, de: ['Klein, flach und flink: flitzt kreuz und quer und schiesst schnelle Geschosse, die nicht abprallen.', 'Er kündigt jeden Schuss kurz an (Warnton) und hält Abstand. Sein Schuss prallt nicht ab: bleib hinter Wänden und nutze die Pause nach dem Warnton zum Ausweichen.'], en: ['Small, low and quick: darts about and fires fast shells that do not bounce.', 'It announces every shot with a short beep and keeps its distance. Its shots do not bounce: stay behind walls and dodge during the pause after the beep.'] },
    { k: 'commander', at: 10, de: ['Schneller und klüger als der Jäger und legt Minen.', 'Lock ihn über deine eigenen Minen, statt ihn zu umkreisen.'], en: ['Faster and smarter than the hunter, and lays mines.', 'Lure it over your own mines instead of circling it.'] },
    { k: 'phantom', at: 11, de: ['Wird unsichtbar und zeigt sich nur kurz, wenn er schiesst.', 'Achte auf seine Kettenspuren am Boden: sie verraten, wo er fährt.'], en: ['Turns invisible and shows itself only when it fires.', 'Watch the tread marks on the floor: they show where it drives.'] },
    { k: 'shadow', at: 13, de: ['Der Schnellste: Raketen, Minen und Ausweichen.', 'Nicht weglaufen. Schiess mehrere Geschosse gleichzeitig, dann hat er kaum Platz zum Ausweichen.'], en: ['The fastest: rockets, mines and dodging.', 'Do not run. Fire several shells at once and it has little room to dodge.'] },
    { k: 'dozer', at: DOZER_AT, de: ['Pflugpanzer mit Rammschild vorn: frontal ist er kugelfest. Er rammt dich, entschärft Minen und hält 3 Treffer aus. Nach mehreren Schildtreffern oder einer entschärften Mine ist er kurz betäubt.', 'Schiess von der Seite oder von hinten. Schiess eine Mine an, während er sie entschärft: sie explodiert und verletzt ihn. Betäubt ist er langsam und rammt nicht.'], en: ['A plough tank with a ram shield in front: head-on it is bulletproof. It rams you, defuses mines and takes 3 hits. After several shield hits or a defused mine it is briefly stunned.', 'Shoot it from the side or from behind. Shoot a mine while it is defusing it: the mine blows up and hurts it. Stunned, it is slow and cannot ram.'] },
  ];
  const BOSS_ENTRY = { k: 'boss' as Kind, at: 5, de: ['Gross, langsam und gepanzert. Hält mehrere Treffer aus, rammt dich, feuert Salven, legt Minen und wehrt mit einem Schutzimpuls Geschosse ab. Er zerstört Kartons und knackt mit der Zeit sogar Holzblöcke. Kommt jede 5. Mission mit Eskorte.', 'Deckung aus Karton und Holz hält gegen ihn nicht ewig. Halt Abstand zum Rammen. Schalte zuerst die Eskorte aus, dann beschiess den Boss, wenn sein Schutzimpuls ruht. Eine Mine zählt doppelt.'] as [string, string], en: ['Big, slow and armoured. Takes several hits, rams you, fires bursts, lays mines and swats shells away with a flare. It smashes cardboard crates and, given time, even cracks wooden blocks. Comes every 5th mission with an escort.', 'Cover of cardboard and wood will not last against it. Take out the escort first, keep your distance so it cannot ram you, then shoot the boss while its flare recharges. A mine counts double.'] as [string, string] };
  /** Entries with their numbers: the mission it first shows up in, how far you got (locked until reached), the stat bars and chips */
  const roster = $derived([...ENTRIES.map((e) => ({ ...e, from: missionOfNormal(e.at - 1) + 1 })), { ...BOSS_ENTRY, from: BOSS_ENTRY.at }].map((e) => {
    const sp = SPEC[e.k], rate = 2 / (sp.cd[0] + sp.cd[1]), hits = e.k === 'boss' ? `${bossHp(0)}-${FINAL_BOSS_HP}` : String(KIND_HP[e.k] ?? 1);
    return {
      ...e, boss: e.k === 'boss', open: best + 1 >= e.from,
      speed: sp.speed / 130, fire: Math.min(1, rate / 1.6), hits,
      chips: [['bounce', sp.bounce ? L(`${sp.bounce}× Abpraller`, `${sp.bounce}× bounce`) : L('Kein Abpraller', 'No bounce'), sp.bounce ? L(`Geschosse prallen ${sp.bounce}× von Wänden ab.`, `Shells bounce off walls ${sp.bounce}×.`) : L('Geschosse platzen an der ersten Wand.', 'Shells burst on the first wall.')], ['hit', L(`${hits} Treffer`, `${hits} ${hits === '1' ? 'hit' : 'hits'}`), L(`Hält ${hits} Treffer aus, bevor er explodiert.`, `Takes ${hits} hits before it blows up.`)], sp.mines ? ['mine', L('Minen', 'Mines'), L(`Legt bis zu ${sp.mines} Minen.`, `Lays up to ${sp.mines} mines.`)] : null, sp.rocket ? ['rocket', L('Rakete', 'Rocket'), L('Feuert schnelle Raketen, die nicht abprallen.', 'Fires fast rockets that do not bounce.')] : null, sp.stealth ? ['stealth', L('Tarnung', 'Stealth'), L('Wird unsichtbar und zeigt sich nur beim Schuss.', 'Turns invisible and shows only when firing.')] : null, e.k === 'dozer' ? ['shield', L('Schild', 'Shield'), L('Frontal kugelfest: Geschosse prallen am Rammschild ab.', 'Bulletproof from the front: shells bounce off the ram shield.')] : null, e.k === 'boss' ? ['flare', L('Flare', 'Flare'), L('Schutzimpuls: wehrt Geschosse in der Nähe ab, dann lädt er nach.', 'Protective pulse: swats nearby shells away, then recharges.')] : null, e.k === 'boss' ? ['plates', L('Panzerplatten', 'Armour plates'), L('Platten schützen den Boss: zuerst abschiessen, sie wachsen nach.', 'Plates shield the boss: shoot them off first, they grow back.')] : null].filter(Boolean) as string[][],
    };
  }));
  const skinChoices = $derived(roster.filter((e) => e.open).map((e) => e.k));
  const mySkin = $derived(skinChoices.includes(skin as Kind) ? skin : '');
  // the encyclopedia shows the 3D models, rendered once as large pictures; a quiet skeleton shows until they are there,
  // drawings only come in when WebGL is missing
  let pics = $state<Record<string, string>>({});
  /** Locked entries: everything that differs from the flat picture background becomes a dark shape */
  async function silhouette(src: string) {
    const im = new Image(); im.src = src; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const g = c.getContext('2d')!; g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height), px = d.data, [r0, g0, b0] = [px[0], px[1], px[2]];
    for (let i = 0; i < px.length; i += 4) {
      const diff = Math.abs(px[i] - r0) + Math.abs(px[i + 1] - g0) + Math.abs(px[i + 2] - b0);
      px[i] = 74; px[i + 1] = 60; px[i + 2] = 46; px[i + 3] = Math.min(1, Math.max(0, (diff - 75) / 35)) * 170;
    }
    g.putImageData(d, 0, 0); return c.toDataURL();
  }
  let picsState = $state<'idle' | 'loading' | 'done'>('idle');
  $effect(() => {
    if (rosterOpen && picsState === 'idle') untrack(() => {
      picsState = 'loading';
      tankPictures(roster.map((r) => r.k), 256).then(async (p) => { for (const r of roster) if (!r.open && p[r.k]) p[r.k] = await silhouette(p[r.k]); pics = p; picsState = 'done'; }).catch(() => (picsState = 'done'));
    });
  });
  function modal(d: HTMLDialogElement) {
    d.showModal();
    const click = (e: MouseEvent) => { if (e.target === d) d.close(); };
    d.addEventListener('click', click);
    return { destroy: () => d.removeEventListener('click', click) };
  }
  function rosterArt(node: HTMLCanvasElement, kind: Kind) {
    const c = node.getContext('2d')!, dpr = devicePixelRatio || 1;
    node.width = 200 * dpr; node.height = 150 * dpr;
    let a = 0, id = 0;
    const draw = () => { c.setTransform(dpr * 2.4, 0, 0, dpr * 2.4, 0, 0); c.clearRect(0, 0, 200, 150); drawTank(c, { x: 41.5, y: 31, body: -0.5, turret: -0.5 + Math.sin(a) * 0.7, kind, key: a * 3 }); a += 0.03; id = requestAnimationFrame(draw); };
    draw();
    return { destroy: () => cancelAnimationFrame(id) };
  }
  const myStake = $derived(share.stakes[room.myId] ?? 0);
  const countNum = $derived(share.phase === 'count' ? Math.max(1, 3 - Math.floor((clock - phaseAt) / beatMs())) : 0);
  const showGo = $derived(share.phase === 'play' && clock - goAt < 650);
  const lesson = $derived(share.tut ? LESSONS[share.lesson] : null);
  const inGame = $derived(share.phase !== 'lobby' && share.phase !== 'over');
  // ---------- status bar: tank icons in the real lacquer of each tank, lost ones greyed out ----------
  type Seat = [string, string, number, string, number]; // kind, team, side, paint, id (share.roster)
  const lacquer = (r: Seat) => TANK_PAINT[r[3]]?.body ?? TANK_PAINT[r[0]]?.body ?? '#8a8a8a';
  /** unknown (no world yet) counts as alive, so the bar never flashes grey */
  const up = (r: Seat) => !aliveKey || alive.has(String(r[4]));
  const narrow = $derived(touchUi || boxW <= 560);
  const crew = $derived((share.roster as Seat[]).filter((r) => r[1] === 'p'));
  const foeSeats = $derived((share.roster as Seat[]).filter((r) => r[1] !== 'p'));
  const foeLeft = $derived(foeSeats.filter(up).length);
  const sideSeats = (sd: number) => (share.roster as Seat[]).filter((r) => r[2] === sd);
  /** most lives of this run: the ones used up stay in the bar as grey tanks (a bonus life raises it) */
  let livesCap = $state(3), capRun = -1;
  $effect(() => { const r = share.run, l = share.lives; untrack(() => { if (r !== capRun) { capRun = r; livesCap = 3; } if (l > livesCap) livesCap = l; }); });
  const myCol = $derived(TANK_PAINT[myKey]?.body ?? '#0d6bff');
  // ---------- cards between missions and at the end: one primary action (Enter), one calm secondary (Esc where harmless) ----------
  type IconName = ComponentProps<typeof TankIcon>['name'];
  type CardAct = { p: string; pi: IconName; pf: () => void; pOff?: boolean; s?: string; si?: IconName; sf?: () => void; esc?: boolean };
  const card = $derived.by((): CardAct | null => {
    const ph = share.phase;
    if (!isHost || (ph !== 'between' && ph !== 'over')) return null;
    const lobby = { s: L('Zur Lobby', 'To the lobby'), si: 'home' as IconName, sf: quit, esc: true };
    if (ph === 'between') {
      if (share.tut) return { p: L('Weiter', 'Next'), pi: 'arrow-right', pf: next, s: L('Beenden', 'Stop'), si: 'exit', sf: quit, esc: true };
      if (share.endless) return { p: `${L('Weiter zu Raum', 'On to room')} ${share.mission + 2}`, pi: 'arrow-right', pf: next, s: L('Aufhören', 'Stop'), si: 'exit', sf: quit, esc: true };
      if (share.rush) return { p: `${L('Weiter zu Welle', 'On to wave')} ${share.rush + 1}`, pi: 'arrow-right', pf: next, s: L('Aufhören', 'Stop'), si: 'exit', sf: quit, esc: true };
      const p = { p: `${L('Weiter zu Mission', 'On to mission')} ${share.mission + 2}`, pi: 'arrow-right' as IconName, pf: next };
      return myStake ? { ...p, s: `${L('Auszahlen', 'Cash out')} ${fmt(value(myStake))}`, si: 'coin', sf: cashOut } : { ...p, s: L('Aufhören', 'Stop'), si: 'exit', sf: quit, esc: true };
    }
    if (share.vs) return { p: L('Nochmal', 'Play again'), pi: 'replay', pf: () => startVersus(share.vs!.mode), ...lobby };
    if (share.tut) return { p: L('Feldzug starten', 'Start campaign'), pi: 'flag', pf: () => start(false), pOff: broke, ...lobby };
    if (share.rush) return { p: L('Nochmal', 'Play again'), pi: 'replay', pf: () => start(share.coop && !!guest, false, true), ...lobby };
    if (share.endless) return { p: L('Nochmal', 'Play again'), pi: 'replay', pf: () => start(share.coop && !!guest, false, false, 0, true), ...lobby };
    return { p: L('Nochmal', 'Play again'), pi: 'replay', pf: () => start(share.coop && !!guest), pOff: broke, ...lobby };
  });
  const focusMe = (n: HTMLElement) => n.focus({ preventScroll: true });
  // ---------- the start menu ----------
  type Pick = 'camp' | 'coop' | 'train' | 'versus' | 'rush' | 'two' | 'endless';
  let pick = $state<Pick>('camp');
  let vsMode = $state<VsMode>('1v1');
  /** 2 vs 1: who drives the boss (host chooses) */
  let vsBoss = $state<'me' | 'friend' | 'ai'>('ai');
  // the guest sees what the host has picked (lobby chips)
  $effect(() => { const a = pick, b = vsBoss; if (isHost) untrack(() => { if (share.lobbyPick !== a || share.lobbyBoss !== b) { share.lobbyPick = a; share.lobbyBoss = b; push(); } }); });
  const broke = $derived(STAKES && bet > wallet.balance);
  const MODES: { k: Pick; icon: 'flag' | 'users' | 'target' | 'versus' | 'crown' | 'duel' | 'replay'; de: string; en: string; soon?: boolean }[] = [
    { k: 'camp', icon: 'flag', de: 'Feldzug', en: 'Campaign' }, { k: 'coop', icon: 'users', de: 'Koop', en: 'Co-op' }, { k: 'train', icon: 'target', de: 'Training', en: 'Training' },
    { k: 'versus', icon: 'versus', de: 'Versus', en: 'Versus' }, { k: 'rush', icon: 'crown', de: 'Boss Rush', en: 'Boss Rush' }, { k: 'two', icon: 'duel', de: '2 gegen 1', en: '2 vs 1' },
    { k: 'endless', icon: 'replay', de: 'Endlos', en: 'Endless' },
  ];
  /** the level the campaign starts at: only levels reached so far (best + 1 is the next one) */
  const lvlNow = $derived(Math.min(lvl, best, CAMPAIGN_LEN - 1));
  const goLabel = $derived(!isHost ? L('Host wählt', 'Host chooses')
    : pick === 'coop' ? (guest ? L(`Koop mit ${guest.name}`, `Co-op with ${guest.name}`) : L('Koop: Freund in den Raum holen', 'Co-op: get a friend into the room'))
    : pick === 'train' ? (guest ? L(`Training mit ${guest.name}`, `Training with ${guest.name}`) : L('Training starten', 'Start training'))
    : pick === 'rush' ? (guest ? L('Boss Rush zu zweit', 'Boss Rush together') : L('Boss Rush starten', 'Start Boss Rush'))
    : pick === 'two' ? L('2 gegen 1 starten', 'Start 2 vs 1')
    : pick === 'endless' ? (guest ? L('Endlos zu zweit', 'Endless together') : L('Endlos starten', 'Start endless'))
    : pick === 'versus' ? L(`Versus ${vsMode === 'ffa' ? '1v1v1v1' : vsMode} starten`, `Start versus ${vsMode === 'ffa' ? '1v1v1v1' : vsMode}`)
    : share.phase === 'over' && !share.tut && !share.vs ? L('Neuer Feldzug', 'New campaign') : lvlNow > 0 ? L(`Feldzug ab Level ${lvlNow + 1}`, `Campaign from level ${lvlNow + 1}`) : L('Feldzug starten', 'Start campaign'));
  const goOff = $derived(!isHost || starting || broke && (pick === 'camp' || pick === 'coop') || pick === 'coop' && !guest);
  function go() {
    if (goOff) return;
    if (pick === 'train') start(!!guest, true); else if (pick === 'versus') startVersus(vsMode); else if (pick === 'two') startVersus('2v1'); else if (pick === 'rush') start(!!guest, false, true); else if (pick === 'endless') start(!!guest, false, false, 0, true); else start(pick === 'coop', false, false, lvlNow);
  }
  /** 2vs1 role cards: who sits where (me / friend / AI); the friend seat is an AI if nobody joined */
  const ROLES = $derived<{ k: 'me' | 'friend' | 'ai'; de: string; en: string; sde: string; sen: string; team: ('me' | 'fr' | 'ai')[]; boss: 'me' | 'fr' | 'ai' }[]>([
    { k: 'me', de: 'Ich bin Boss', en: 'I am boss', sde: 'Du steuerst den Boss gegen 2 Panzer.', sen: 'You drive the boss against 2 tanks.', team: [guest ? 'fr' : 'ai', 'ai'], boss: 'me' },
    { k: 'friend', de: 'Freund ist Boss', en: 'Friend is boss', sde: 'Du und eine KI jagt den Boss deines Freundes.', sen: 'You and an AI hunt your friend\'s boss.', team: ['me', 'ai'], boss: 'fr' },
    { k: 'ai', de: 'KI ist Boss', en: 'AI is boss', sde: guest ? 'Du und dein Freund gegen den KI-Boss.' : 'Du und eine KI gegen den KI-Boss.', sen: guest ? 'You and your friend against the AI boss.' : 'You and an AI against the AI boss.', team: ['me', guest ? 'fr' : 'ai'], boss: 'ai' },
  ]);
  const vsHint = $derived(guest
    ? vsMode === '1v1' ? L(`${guest.name} ist dein Gegner.`, `${guest.name} is your opponent.`) : vsMode === '2v2' ? L(`${guest.name} ist dein Teamkollege.`, `${guest.name} is your teammate.`) : L(`${guest.name} spielt mit, jeder gegen jeden.`, `${guest.name} joins, every tank for itself.`)
    : L('Freie Plätze füllt die KI.', 'Empty seats are filled by bots.'));
  /** Who is on the other side of this round: the tanks of the world just built, grouped (campaign: by kind, versus: by colour of the other sides) */
  const foes = $derived.by(() => {
    const v = share.vs, mine = v ? v.keys.findIndex((ks) => ks.includes(myKey)) : -1, g = new Map<string, { k: string; n: number; c: string; boss: boolean; label: string }>();
    for (const [kind, team, side, paint] of share.roster) {
      if (v ? side === mine : team !== 'e') continue;
      const id = v ? paint : kind;
      const e = g.get(id) ?? { k: id, n: 0, c: TANK_PAINT[v ? paint : kind]?.body ?? '#888', boss: kind === 'boss', label: v ? colourName(paint) + (kind === 'boss' ? ' (Boss)' : kind === 'bot' ? ' (KI)' : '') : NAMES[kind as Kind]?.[settings.lang === 'de' ? 0 : 1] ?? kind };
      e.n++; g.set(id, e);
    }
    return [...g.values()];
  });
  /** the name chips under the lobby scene: me and, in a room, the other player, each in their colour */
  const lobbyChips = $derived.by(() => {
    const two = share.lobbyPick === 'two', ai = share.lobbyBoss, tag = (boss: boolean) => (two ? (boss ? 'Boss' : 'Team') : '');
    const mine = { n: settings.name || L('Du', 'You'), c: TANK_PAINT[myKey]?.body, t: tag(ai === (isHost ? 'me' : 'friend')) || colourName(myKey), boss: two && ai === (isHost ? 'me' : 'friend') };
    const other = takenKey ? [{ n: isHost ? guest?.name ?? '' : L('Gastgeber', 'Host'), c: TANK_PAINT[takenKey]?.body, t: tag(ai === (isHost ? 'friend' : 'me')) || colourName(takenKey), boss: two && ai === (isHost ? 'friend' : 'me') }] : [];
    return [mine, ...other, ...(two && ai === 'ai' ? [{ n: L('KI-Boss', 'AI boss'), c: '#c8381f', t: 'Boss', boss: true }] : [])];
  });
  /** "Blue" in 1v1 and free-for-all, "Team Blue" in 2v2: the colour of the side's first tank */
  const sideName = (s: number) => { const v = share.vs, c = colourName(v?.keys[s]?.[0] ?? ''); return v?.mode === '2v1' ? (s === 1 ? 'Boss' : 'Team ' + c) : v?.mode === '2v2' ? L('Team ', 'Team ') + c : c; };
</script>

<svelte:window onkeydown={(e) => key(e, true)} onkeyup={(e) => key(e, false)} onblur={() => keys.clear()} />

<section class="tk">
  <header class="head">
    <div class="h1row"><h1>{L('Pappkameraden', 'Cardboard Tanks')}</h1><span class="eyebrow">{share.tut ? L('Training', 'Training') : share.test && share.phase !== 'lobby' ? L('Test', 'Test') : share.vs && share.phase !== 'lobby' ? 'Versus' : share.phase === 'lobby' ? 'Arcade' : share.rush ? `Boss Rush · ${L('Welle', 'Wave')} ${share.rush}` : share.endless ? `${L('Endlos', 'Endless')} · ${L('Raum', 'Room')} ${share.mission + 1}` : `Mission ${share.mission + 1}${isBossMission(share.mission) ? ' · Boss' : ''}`}</span><HowTo id="tanks" /></div>
    <div></div>
    <div class="right"><RoomBar {room} /></div>
  </header>

  <div class="layout">
    <aside class="panel">
      {#if !inGame}
        {#if STAKES}<div class="field">{L('Einsatz', 'Stake')}<BetInput bind:value={bet} /></div>{/if}
        <button class="btn primary big go" disabled={goOff} onclick={go}>{starting ? '…' : goLabel}{#if pick === 'train' && !trained && isHost}<em class="new">{L('neu hier?', 'new?')}</em>{/if}</button>
        <div class="modes" role="group" aria-label={L('Spielmodus', 'Game mode')}>
          {#each MODES as m}
            <button class="mode" class:on={pick === m.k} disabled={!isHost || m.soon} aria-pressed={pick === m.k} onclick={() => (pick = m.k)}>
              <TankIcon name={m.icon} size={22} /><span>{L(m.de, m.en)}</span>{#if m.soon}<em>{L('bald', 'soon')}</em>{/if}
            </button>
          {/each}
        </div>
        {#if touchUi}<p class="muted small mobhint"><TankIcon name="target" size={14} /> {L('Fahr dich warm: Stick fährt, tippen schiesst die Ziele.', 'Warm up: the stick drives, tap to shoot the targets.')}</p>{/if}
        {#if !isHost}<p class="muted small">{L('Der Gastgeber wählt den Modus und startet.', 'The host picks the mode and starts.')}</p>
        {:else if pick === 'versus'}
          <div class="versus">
            <div class="row3" role="group" aria-label="Versus">
              {#each [['1v1', '1v1'], ['2v2', '2v2'], ['ffa', '1v1v1v1']] as [k, n]}<button class="btn" class:on={vsMode === k} aria-pressed={vsMode === k} onclick={() => (vsMode = k as VsMode)}>{n}</button>{/each}
            </div>
            <small class="muted">{vsHint} {L('Ohne Einsatz. Wer zuerst 3 Runden gewinnt.', 'No stake. First to win 3 rounds.')}</small>
          </div>
        {:else if pick === 'two'}
          <div class="versus">
            <div class="roles" role="group" aria-label={L('Wer ist der Boss', 'Who is the boss')}>
              {#each ROLES as r (r.k)}
                {@const off = r.k === 'friend' && !guest}
                <button class="role" class:on={vsBoss === r.k} aria-pressed={vsBoss === r.k} disabled={off} onclick={() => (vsBoss = r.k)}>
                  <b>{L(r.de, r.en)}</b>
                  <small>{off ? L('Raum öffnen und Freund einladen', 'Open a room to invite a friend') : L(r.sde, r.sen)}</small>
                  <span class="teams" aria-hidden="true">
                    <span class="team">{#each r.team as c}{@render seat(c)}{/each}</span>
                    <em>vs</em>
                    <span class="team boss">{@render seat(r.boss, true)}</span>
                  </span>
                </button>
              {/each}
            </div>
            <small class="muted">{L('Ohne Einsatz. Wer zuerst 3 Runden gewinnt.', 'No stake. First to win 3 rounds.')}</small>
          </div>
        {:else if pick === 'rush'}<p class="muted small">{L('Welle um Welle Bosse, ab Welle 3 mehrere. Drei Leben, ohne Einsatz.', 'Wave after wave of bosses, several from wave 3. Three lives, no stake.')}</p>
        {:else if pick === 'endless'}<p class="muted small">{L('Immer neue Zufallsräume, jeder 5. mit Boss. Drei Leben, ohne Einsatz.', 'Ever new random rooms, a boss in every 5th. Three lives, no stake.')}</p>
        {:else if pick === 'coop' && !guest}<p class="muted small">{L('Teile den Raumcode (oben rechts) mit einem Freund.', 'Share the room code (top right) with a friend.')}</p>
        {:else if pick === 'train'}<p class="muted small">{L(guest ? 'Fünf kurze Lektionen, ihr beide zusammen.' : 'Fünf kurze Lektionen: fahren, zielen, Abpraller, Minen.', guest ? 'Five short lessons, the two of you together.' : 'Five short lessons: driving, aiming, bank shots, mines.')}</p>
        {:else if pick === 'camp' || pick === 'coop'}<p class="muted small">{pick === 'coop' ? L('Gemeinsam durch den Feldzug. Eigenbeschuss ist an.', 'Through the campaign together. Friendly fire is on.') : L(`${CAMPAIGN_LEN} Missionen, alle 5 ein Boss. Drei Leben.`, `${CAMPAIGN_LEN} missions, a boss every 5th. Three lives.`)}</p>
          {#if best > 0}
            <div class="lvls" role="group" aria-label={L('Level wählen', 'Pick a level')}>
              {#each Array(CAMPAIGN_LEN) as _, i}
                {@const sz = missionSize(i)}
                <button class="lv" class:on={lvlNow === i} class:boss={isBossMission(i)} disabled={i > best} aria-pressed={lvlNow === i} aria-label="{L('Level', 'Level')} {i + 1}{isBossMission(i) ? ' (Boss)' : ''}" title="{L('Level', 'Level')} {i + 1} · {sz === 'small' ? L('klein', 'small') : sz === 'large' ? L('gross', 'large') : 'normal'}" onclick={() => (lvl = i)}>{i + 1}<small aria-hidden="true">{sz === 'small' ? 'S' : sz === 'large' ? 'L' : 'M'}</small></button>
              {/each}
            </div>
          {/if}
        {/if}
        <div class="row2">
          <button class="btn" onclick={() => (rosterOpen = true)}><TankIcon name="book" /> {L('Gegner', 'Enemies')}</button>
          {#if canFullscreen()}<label class="switch"><span>{L('Vollbild', 'Full screen')}</span><input type="checkbox" bind:checked={fsPref} /></label>{/if}
        </div>
        <div class="paints" role="group" aria-label={L('Panzerfarbe', 'Tank colour')}>
          <span>{L('Deine Farbe', 'Your colour')}: <b>{colourName(myKey)}</b></span>
          <div class="dots">{#each PLAYER_PAINTS as k}<button class="pt" class:on={myKey === k} style="--c:{TANK_PAINT[k].body}" disabled={takenKey === k} aria-pressed={myKey === k} aria-label={colourName(k) + (takenKey === k ? L(' (vergeben)', ' (taken)') : '')} title={colourName(k)} onclick={() => choose(k)}></button>{/each}</div>
        </div>
        {#if garage}
          <div class="garage" role="group" aria-label="Garage">
            <span>Garage: <b>{mySkin ? NAMES[mySkin as Kind][settings.lang === 'de' ? 0 : 1] : L('Standard', 'Standard')}</b></span>
            <div class="skins">{#each ['', ...skinChoices] as k}<button class="sk" class:on={mySkin === k} aria-pressed={mySkin === k} onclick={() => (skin = k)}>{k ? NAMES[k as Kind][settings.lang === 'de' ? 0 : 1] : L('Standard', 'Standard')}</button>{/each}</div>
          </div>
        {/if}
        <div class="stats"><span>{L('Rekord', 'Best')}</span><b class="mono">{pick === 'rush' ? `${bestRush} ${L('Wellen', 'waves')}` : pick === 'endless' ? `${bestEndless} ${L('Räume', 'rooms')}` : `${best} ${L('Missionen', 'missions')}`}</b>{#if pick === 'rush' || pick === 'endless' || pick === 'camp'}<RankBadge board={pick === 'rush' ? 'tanks-rush' : pick === 'endless' ? 'tanks-endless' : 'tanks-campaign'} />{/if}</div>
        {#if STAKES}
          <div class="ladder">
            {#each [1, 3, 5, 10, 15, 20] as k}<span><small>{k}×</small><b class="mono">×{multFor(k).toFixed(2)}</b></span>{/each}
          </div>
          <small class="muted">{L('Jede geschaffte Mission erhöht deinen Gewinn. Zwischen den Missionen kannst du auszahlen. Sind alle Leben weg, ist der Einsatz verloren.', 'Every cleared mission raises your win. Cash out between missions. Lose all lives and the stake is gone.')}</small>
        {/if}
      {:else}
        {#if touchUi}<p class="muted small">{L('Stick unten links fährt, Tippen schiesst,', 'Stick bottom left drives, tap fires,')} <TankIcon name="bomb" size={15} /> {L('legt eine Mine.', 'lays a mine.')}{#if flareRdy >= 0} <TankIcon name="spark" size={15} /> {L('Schutzimpuls wehrt Geschosse ab.', 'Flare destroys shells nearby.')}{/if}</p>
        {:else}
          <div class="keys">
            <span><kbd>WASD</kbd> {L('fahren', 'drive')}</span><span><kbd><TankIcon name="mouse" size={13} label={L('Maus', 'Mouse')} /></kbd> {L('zielen, Klick schiesst', 'aim, click fires')}</span>
            <span><kbd>{L('Leertaste', 'Space')}</kbd> / <kbd>{L('Rechtsklick', 'Right click')}</kbd> {L('Mine', 'mine')}</span>
            {#if flareRdy >= 0}<span><kbd>F</kbd> {L('Schutzimpuls (wehrt Geschosse ab)', 'flare (destroys shells nearby)')}</span>{/if}
            <span><kbd>P</kbd> {room.role === 'solo' ? L('Pause', 'pause') : L('Menü', 'menu')}</span>
          </div>
        {/if}
        {#if share.tut}<button class="btn" onclick={quit}>{L('Training beenden', 'Leave training')}</button>{:else if share.test && isHost}<button class="btn" onclick={quit}>{L('Test beenden', 'End test')}</button>{:else if share.vs && isHost}<button class="btn" onclick={quit}>{L('Match beenden', 'End match')}</button>{:else if room.role === 'guest'}<button class="btn" onclick={leaveMatch}><TankIcon name="exit" /> {share.vs ? L('Match verlassen', 'Leave match') : L('Raum verlassen', 'Leave room')}</button>{/if}
      {/if}
    </aside>

    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="stage" class:full={fs.on} class:aiming={share.phase === 'play' && !touchUi && !paused} bind:this={stage}
      onpointermove={smove} onpointerdown={sdown} oncontextmenu={(e) => playing() && e.preventDefault()}>
      <div class="arena" bind:clientWidth={boxW} bind:clientHeight={boxH}>
        <div class="gl" bind:this={glHost}></div>
        {#if flat}<canvas class="flat" bind:this={canvas}></canvas>{/if}

        {#if toast}<div class="gtoast" role="status" in:fly={{ y: -10 }} out:fade>{toast}</div>{/if}
        <div class="hud">
          <div class="bgmctl" class:open={bgmOpen} title={L('Musik', 'Music')}>
            <input type="range" min="0" max="1" step="0.05" bind:value={bgm.volume} aria-label={L('Musik-Lautstärke', 'Music volume')} aria-valuetext="{Math.round(bgm.volume * 100)} %" oninput={() => { bgm.muted = false; bgmForced = true; }} />
            <button class="vol" onclick={() => (bgmOpen = !bgmOpen)} aria-label={L('Lautstärke-Regler', 'Volume slider')} aria-expanded={bgmOpen} title={L('Lautstärke', 'Volume')}>
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" /><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
            </button>
            <button onclick={() => { if (bgmOn) bgm.muted = true; else { bgm.muted = false; bgmForced = true; } }} aria-label={bgmOn ? L('Musik pausieren', 'Pause music') : L('Musik abspielen', 'Play music')} title={bgmOn ? L('Musik pausieren', 'Pause music') : L('Musik abspielen', 'Play music')} aria-pressed={bgmOn}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">{#if bgmOn}<path d="M8 5v14M16 5v14" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" />{:else}<path d="M7 4.5v15l12-7.5z" fill="currentColor" />{/if}</svg>
            </button>
          </div>
          {#if inGame && (share.phase === 'play' || share.phase === 'count') && !menu}<button class="menubtn" onclick={openMenu} aria-label={L('Menü', 'Menu')} title={L('Menü (P)', 'Menu (P)')}><TankIcon name="menu" size={18} /></button>{/if}
          <FullscreenButton target={stage} />
        </div>

        {#if inGame}
          <div class="infobar" class:touch={touchUi}>
            {#if share.vs}
              <span class="pill"><span class="k">{touchUi ? 'R' : L('Runde', 'Round')}</span><b class="n">{share.vs.round}</b></span>
              {#each share.vs.keys as _, s}<span class="pill side" role="group" aria-label="{sideName(s)}: {share.vs.wins[s]}">{#each sideSeats(s) as r (r[4])}<MiniTank color={lacquer(r)} lost={!up(r)} />{/each}<b class="n">{share.vs.wins[s]}</b></span>{/each}
            {:else}
              <span class="pill" role="group" aria-label={share.tut ? L('Übung', 'Lesson') : L(`Leben: ${share.lives}`, `Lives: ${share.lives}`)}>
                {#if share.tut}<TankIcon name="target" size={14} /><b class="n">{share.lesson + 1}<i>/{LESSONS.length}</i></b>
                {:else if livesCap > (narrow ? 3 : 5)}<MiniTank color={myCol} /><b class="n">×{share.lives}</b>
                {:else}{#each Array(livesCap) as _, i (i)}<MiniTank color={myCol} lost={i >= share.lives} />{/each}{/if}
              </span>
              {#if crew.length > 1}<span class="pill" role="group" aria-label={L('Team', 'Team')}>{#each crew as r (r[4])}<MiniTank color={lacquer(r)} lost={!up(r)} />{/each}</span>{/if}
              {#if share.test}<span class="pill"><span class="k">Test</span></span>{:else if !share.tut}<span class="pill"><span class="k">{share.rush ? (touchUi ? 'W' : L('Welle', 'Wave')) : share.endless ? (touchUi ? 'R' : L('Raum', 'Room')) : touchUi ? 'M' : 'Mission'}</span><b class="n">{share.mission + 1}</b></span>{/if}
              {#if !lesson || lesson.goal === 'kill'}
                <span class="pill" role="group" aria-label="{L('Gegner', 'Enemies')} {foeLeft}/{share.enemies}">
                  {#if touchUi}<TankIcon name="target" size={14} />{:else}<span class="k">{L('Gegner', 'Enemies')}</span>{/if}
                  {#if foeSeats.length > 0 && foeSeats.length <= (narrow ? ICONS_MAX_NARROW : ICONS_MAX)}{#each foeSeats as r (r[4])}<MiniTank color={lacquer(r)} lost={!up(r)} />{/each}{/if}
                  <b class="n">{foeLeft}<i>/{share.enemies}</i></b>
                </span>
              {/if}
              {#if myStake}<span class="pill gold"><span class="k">{L('Wert', 'Worth')}</span><b class="n">{fmt(value(myStake))}</b></span>{/if}
            {/if}
          </div>
        {/if}

        {#if bossNow > 0 && inGame && (!share.vs || share.vs.mode === '2v1') && !share.tut && share.phase !== 'between'}
          <div class="bossbar" class:touch={touchUi} role="meter" aria-label={L('Boss-Leben', 'Boss health')} aria-valuemin="0" aria-valuemax={bossMax} aria-valuenow={bossNow}>
            <b>BOSS</b><span class="segs">{#each Array(Math.max(bossMax, bossNow)) as _, i (i)}<i class:on={i < bossNow}></i>{/each}</span>
            {#if armMax > 0}<span class="plates" role="img" aria-label={L(`Panzerung ${armNow} von ${armMax}`, `Armour ${armNow} of ${armMax}`)}>{#if armMax <= 8}{#each Array(armMax) as _, i (i)}<span class:gone={i >= armNow}><TankIcon name={i < armNow ? 'shield' : 'shield-broken'} size={15} /></span>{/each}{:else}<TankIcon name="shield" size={15} /><span class="pn">{armNow}/{armMax}</span>{/if}</span>{/if}
          </div>
          {#if flareRdy >= 0}<div class="flarehud" class:ready={flareRdy >= 1} class:touch={touchUi} role="meter" aria-label={L('Schutzimpuls', 'Flare')} aria-valuemin="0" aria-valuemax="1" aria-valuenow={flareRdy}><TankIcon name="spark" size={15} /><span>{L('Schutzimpuls', 'Flare')}</span><span class="fbar"><i style="width:{flareRdy * 100}%"></i></span>{#if !touchUi}<kbd>F</kbd>{/if}</div>{/if}
          {#if armHint && armNow > 0}<div class="armhint" class:touch={touchUi} role="status" in:fly={{ y: -8 }} out:fade><TankIcon name="shield" size={16} /> {L('Panzerung brechen!', 'Break the armour!')}</div>{/if}
          {#if armFlash}<div class="armflash" role="status" in:scale={{ start: 0.8, duration: 250 }} out:fade><TankIcon name="shield-broken" size={22} /> {L('Panzerung gebrochen', 'Armour broken')}</div>{/if}
        {/if}
        {#if lesson && (share.phase === 'play' || share.phase === 'count')}
          <div class="lesson" in:fly={{ y: -10 }}><b>{share.lesson + 1}. {lesson[settings.lang === 'de' ? 'de' : 'en'][0]}</b><span>{lesson[settings.lang === 'de' ? 'de' : 'en'][1]}</span></div>
        {/if}
        {#if (share.phase === 'warn' || share.phase === 'count') && foes.length}
          <div class="brief" in:fade aria-label={L('Gegner dieser Runde', 'Enemies of this round')}>
            <TankIcon name="tank" size={16} />
            {#each foes as f, i (f.k)}{#if i}<span class="sep" aria-hidden="true">·</span>{/if}<span class="fchip" class:boss={f.boss}><i class="dot" style="background:{f.c}"></i>{f.n}× {f.label}</span>{/each}
          </div>
        {/if}
        {#if share.phase === 'warn'}
          <div class="alarm"></div>
          <div class="banner boss" role="alert" in:scale={{ start: 0.8, duration: 350 }}><b><TankIcon name="warn" size={30} /> {L('Boss im Anmarsch', 'Boss incoming')}</b><span>{share.rush ? `${L('Welle', 'Wave')} ${share.rush} · ${rushBosses(share.rush)}× Boss` : share.endless ? `${L('Raum', 'Room')} ${share.mission + 1}` : `Mission ${share.mission + 1}`} · {L('hält mehrere Treffer aus', 'takes several hits')}</span></div>
        {:else if share.phase === 'count'}
          {#key countNum}<div class="count" in:scale={{ start: 1.8, duration: 400 }}>{countNum}</div>{/key}
          {#if share.vs}<div class="sub" in:fade>{L('Runde', 'Round')} {share.vs.round} · {share.vs.mode === '2v1' ? (share.vs.keys.findIndex((ks) => ks.includes(myKey)) === 1 ? L('Du bist der Boss', 'You are the boss') : L('Zu zweit gegen den Boss', 'Two against the boss')) : L('Wer zuerst 3 Runden gewinnt', 'First to 3 rounds')}</div>
          {:else if !share.tut}<div class="sub" in:fade>{share.rush ? `${L('Welle', 'Wave')} ${share.rush}` : `${share.endless ? L('Raum', 'Room') : 'Mission'} ${share.mission + 1}${isBossMission(share.mission) ? ' · Boss' : ''}`} · {L('Gegner', 'Enemies')} × {share.left}</div>{/if}
        {:else if showGo}
          <div class="count go" out:fade={{ duration: 200 }}>{L('Los!', 'Go!')}</div>
        {:else if share.phase === 'boom'}
          <div class="banner lose" in:scale={{ start: 0.85, duration: 450, delay: 600 }}><b>{L('Getroffen!', 'Hit!')}</b><span>{share.tut ? L('Nochmal', 'Again') : share.lives > 1 ? L(`Noch ${share.lives - 1} Leben`, `${share.lives - 1} lives left`) : L('Letztes Leben verloren', 'Last life lost')}</span></div>
        {:else if share.phase === 'clear' && share.vs}
          <div class="banner win" style="--ac:{share.vs.last >= 0 ? TANK_PAINT[share.vs.keys[share.vs.last]?.[0]]?.body : '#f0c98a'}" in:scale={{ start: 0.85, duration: 450 }}><b>{share.vs.last >= 0 ? sideName(share.vs.last) : L('Unentschieden', 'Draw')}</b><span>{L(`Runde ${share.vs.round}`, `Round ${share.vs.round}`)} · {share.vs.wins.join(' : ')}</span></div>
        {:else if share.phase === 'clear'}
          <div class="banner win" in:scale={{ start: 0.85, duration: 450 }}><b>{share.tut ? L('Geschafft!', 'Done!') : share.rush ? L('Welle geschafft!', 'Wave cleared!') : share.endless ? L('Raum geschafft!', 'Room cleared!') : L('Mission geschafft!', 'Mission cleared!')}</b>{#if !share.tut && !share.rush && !share.endless && bonusLife(share.cleared)}<span>+1 {L('Leben', 'life')} <TankIcon name="spark" size={16} /></span>{/if}</div>
        {:else if share.phase === 'between'}
          <div class="card" in:fly={{ y: 16 }}>
            {#if share.tut}
              {@render head('check', `${L('Lektion', 'Lesson')} ${share.lesson + 1} ${L('geschafft', 'done')}`, 'win')}
              {@render stats([['target', L('Lektion', 'Lesson'), `${share.lesson + 1}/${LESSONS.length}`]])}
              <p>{L('Als Nächstes:', 'Next up:')} <b>{LESSONS[share.lesson + 1][settings.lang === 'de' ? 'de' : 'en'][0]}</b></p>
            {:else if share.endless}
              {@render head('replay', L(`Raum ${share.mission + 1} geschafft`, `Room ${share.mission + 1} cleared`), 'win')}
              {@render stats([['flag', L('Räume', 'Rooms'), share.cleared], ['tank', L('Leben', 'Lives'), '×' + share.lives], ['trophy', L('Rekord', 'Best'), bestEndless]])}
              {#if isBossMission(share.mission + 1)}<p class="bosswarn"><TankIcon name="warn" size={16} /> {L('Nächster Raum: Boss!', 'Next room: Boss!')} <small>{L('Gross, gepanzert, hält mehrere Treffer aus.', 'Big, armoured, takes several hits.')}</small></p>{/if}
            {:else if share.rush}
              {@render head('crown', L(`Welle ${share.rush} geschafft`, `Wave ${share.rush} cleared`), 'win')}
              {@render stats([['crown', L('Welle', 'Wave'), share.rush], ['tank', L('Leben', 'Lives'), '×' + share.lives], ['trophy', L('Rekord', 'Best'), bestRush]])}
              <p class="bosswarn"><TankIcon name="warn" size={16} /> {L(`Nächste Welle: ${rushBosses(share.rush + 1)}× Boss`, `Next wave: ${rushBosses(share.rush + 1)}× boss`)} <small>{L('Gegner und Boss-Leben nehmen zu.', 'More enemies and tougher bosses.')}</small></p>
            {:else}
              {@render head('flag', L(`${share.cleared} ${share.cleared === 1 ? 'Mission' : 'Missionen'} geschafft`, `${share.cleared} mission${share.cleared === 1 ? '' : 's'} cleared`), 'win')}
              {@render stats([['flag', 'Mission', share.mission + 1], ['tank', L('Leben', 'Lives'), '×' + share.lives], ['trophy', L('Rekord', 'Best'), best]])}
              {#if myStake}<p>{L('Dein Einsatz ist jetzt', 'Your stake is now worth')} <b class="mono gold">{fmt(value(myStake))}</b> <small class="mono">(×{multFor(share.cleared).toFixed(2)})</small>. {L('Nächste Mission:', 'Next mission:')} <b class="mono">×{multFor(share.cleared + 1).toFixed(2)}</b></p>{/if}
              {#if isBossMission(share.mission + 1)}<p class="bosswarn"><TankIcon name="warn" size={16} /> {L('Nächste Mission: Boss!', 'Next mission: Boss!')} <small>{L('Gross, gepanzert, hält mehrere Treffer aus.', 'Big, armoured, takes several hits.')}</small></p>{/if}
            {/if}
            {@render foot()}
          </div>
        {:else if share.phase === 'over'}
          <div class="card" in:fly={{ y: 16 }}>
            {#if share.vs}
              {@const win = matchWinner(share.vs)}
              {@render head('trophy', `${L('Match vorbei', 'Match over')}${win >= 0 ? ': ' + sideName(win) : ''}`, 'win')}
              {@render stats([['trophy', L('Rundenstand', 'Rounds'), share.vs.wins.join(' : ')], ['flag', L('Runden', 'Rounds played'), share.vs.round]])}
            {:else if share.tut}
              {@render head('medal', L('Training geschafft!', 'Training complete!'), 'win')}
              {@render stats([['target', L('Lektionen', 'Lessons'), `${LESSONS.length}/${LESSONS.length}`]])}
              <p>{L('Du kannst fahren, zielen, über Banden schiessen und Minen legen. Bereit für den Feldzug.', 'You can drive, aim, bank shots and lay mines. Ready for the campaign.')}</p>
            {:else if share.endless}
              {@render head('replay', L('Endlos vorbei', 'Endless over'), 'lose')}
              {@render stats([['flag', L('Erreicht', 'Reached'), `${L('Raum', 'Room')} ${share.mission + 1}`], ['check', L('Geschafft', 'Cleared'), share.cleared], ['trophy', L('Rekord', 'Best'), bestEndless]])}
              <RankNote res={rres} record={rec} />
            {:else if share.rush}
              {@render head('crown', L('Boss Rush vorbei', 'Boss Rush over'), 'lose')}
              {@render stats([['crown', L('Erreicht', 'Reached'), `${L('Welle', 'Wave')} ${share.rush}`], ['flag', L('Geschafft', 'Cleared'), share.cleared], ['trophy', L('Rekord', 'Best'), bestRush]])}
              <RankNote res={rres} record={rec} />
            {:else if share.won}
              {@render head('trophy', L('Feldzug gewonnen!', 'Campaign won!'), 'win')}
              {@render stats([['flag', L('Level', 'Levels'), `${CAMPAIGN_LEN}/${CAMPAIGN_LEN}`], ['tank', L('Leben', 'Lives'), '×' + share.lives], ['trophy', L('Rekord', 'Best'), best]])}
              <RankNote res={rres} record={rec} />
              <p>{L('Alle 30 Level geschafft, auch den letzten Boss. Die Level kannst du im Menü einzeln nochmal spielen.', 'All 30 levels cleared, the last boss included. You can replay any level from the menu.')}</p>
            {:else}
              {@render head(share.cashed ? 'coin' : 'shield-broken', share.cashed ? L('Ausgezahlt!', 'Cashed out!') : L('Feldzug vorbei', 'Campaign over'), share.cashed ? 'win' : 'lose')}
              {@render stats([['flag', L('Geschafft', 'Cleared'), `${share.cleared} ${L('Missionen', 'missions')}`], ['trophy', L('Rekord', 'Best'), best], ...(myStake ? [['coin', share.cashed ? L('Gewinn', 'Win') : L('Einsatz verloren', 'Stake lost'), fmt(share.cashed ? value(myStake) : myStake)] as [IconName, string, string | number]] : [])])}
              <RankNote res={rres} record={rec} />
            {/if}
            {@render foot()}
          </div>
        {:else if share.phase === 'lobby'}
          <div class="lobbycta">
            <b class="cta-t">{L('Pappkameraden', 'Cardboard Tanks')}</b>
            <span class="cta-t">{L('Räum jede Mission, ohne getroffen zu werden.', 'Clear every mission without being hit.')}</span>
            {#if lobbyOn}<span class="warm cta-t"><TankIcon name="target" size={14} /> {touchUi ? L('Fahr dich warm: Stick fährt, tippen schiesst die Ziele.', 'Warm up: the stick drives, tap to shoot the targets.') : L('Fahr dich warm: WASD fahren, Klick schiesst die Ziele.', 'Warm up: WASD drives, click shoots the targets.')}</span>{/if}
            <div class="chipsrow">{#each lobbyChips as c}<span class="pchip" class:boss={c.boss}><i class="dot" style="background:{c.c}"></i>{c.n}<small>{c.t}</small></span>{/each}</div>
          </div>
        {/if}
        {#if menu}
          <div class="banner menu" role="dialog" aria-label={paused ? L('Pause', 'Paused') : L('Menü', 'Menu')} in:scale={{ start: 0.9, duration: 300 }}>
            <b>{paused ? L('Pause', 'Paused') : L('Menü', 'Menu')}</b>
            <span>{touchUi ? L('Tippen zum Weiterspielen', 'Tap to carry on') : L('Klick oder P zum Weiterspielen', 'Click or P to carry on')}</span>
            <div class="macts">
              <button class="btn primary" onclick={closeMenu}><TankIcon name="arrow-right" size={18} /> {L('Weiter', 'Carry on')}</button>
              {#if !myStake}<button class="btn" onclick={toLobby}><TankIcon name={isHost ? 'home' : 'exit'} size={18} /> {isHost ? (room.role === 'host' ? L('Zur Lobby (für alle)', 'To the lobby (all)') : L('Zur Lobby', 'To the lobby')) : share.vs ? L('Match verlassen', 'Leave match') : L('Raum verlassen', 'Leave room')}</button>{/if}
            </div>
          </div>
        {/if}
        {#if touchUi && (share.phase === 'play' || lobbyOn)}
          <div class="stick" bind:this={stickEl} onpointerdown={stick} onpointermove={stick} onpointerup={stick} onpointercancel={stick} role="presentation"><i style="transform: translate({joy.x * 30}px, {joy.y * 30}px)"></i></div>
          {#if flareRdy >= 0}<button class="minebtn flarebtn" class:ready={flareRdy >= 1} aria-label={L('Schutzimpuls', 'Flare')} onpointerdown={(e) => { e.stopPropagation(); flareQueued = true; if (playing()) flareN++; }}><TankIcon name="spark" size={32} /></button>{/if}
          <button class="minebtn" aria-label={L('Mine legen', 'Lay a mine')} onpointerdown={(e) => { e.stopPropagation(); mineQueued = true; if (playing()) mineN++; }}><TankIcon name="bomb" size={34} /></button>
        {/if}
      </div>
    </div>
  </div>
</section>

{#snippet seat(c: 'me' | 'fr' | 'ai', boss = false)}
  <span class="seat {c}" class:boss>{#if boss}<span class="crown"><TankIcon name="crown" size={13} /></span>{/if}<TankIcon name={c === 'me' ? 'tank' : c === 'fr' ? 'users' : 'spark'} size={boss ? 26 : 22} /><small>{c === 'me' ? L('Du', 'You') : c === 'fr' ? L('Freund', 'Friend') : L('KI', 'AI')}</small></span>
{/snippet}
{#snippet head(icon: IconName, title: string, tone: 'win' | 'lose')}
  <div class="chead {tone}"><span class="badge"><TankIcon name={icon} size={26} /></span><h2>{title}</h2></div>
{/snippet}
{#snippet stats(items: [IconName, string, string | number][])}
  <div class="kpis">{#each items as [ic, lab, val]}<span class="kpi"><TankIcon name={ic} size={15} /><small>{lab}</small><b class="mono">{val}</b></span>{/each}</div>
{/snippet}
{#snippet foot()}
  {#if card}
    <div class="acts">
      <button class="btn primary big" use:focusMe disabled={card.pOff} onclick={card.pf}><TankIcon name={card.pi} size={20} /> {card.p}{#if !touchUi}<kbd>Enter</kbd>{/if}</button>
      {#if card.s && card.sf}<button class="btn ghost" onclick={card.sf}><TankIcon name={card.si ?? 'exit'} size={16} /> {card.s}</button>{/if}
    </div>
  {:else if room.role === 'guest'}
    <p class="wait"><i></i>{L('Warte auf Host', 'Waiting for the host')}</p>
    <div class="acts"><button class="btn ghost" onclick={leaveMatch}><TankIcon name="exit" size={16} /> {share.vs ? L('Match verlassen', 'Leave match') : L('Raum verlassen', 'Leave room')}</button></div>
  {/if}
{/snippet}

{#if rosterOpen}
  <dialog class="roster" use:modal onclose={() => (rosterOpen = false)} aria-labelledby="enc-h">
    <header><h2 id="enc-h">{L('Die Gegner', 'The enemies')}</h2><button class="x" onclick={() => (rosterOpen = false)} aria-label={L('Schliessen', 'Close')}>×</button></header>
    {#each [roster.filter((e) => !e.boss), roster.filter((e) => e.boss)] as group}<div class="enc">
      {#each group as e, i (e.k)}
        {@const lang = settings.lang === 'de' ? e.de : e.en}
        <article class="ec" class:boss={e.boss} class:locked={!e.open} style="--i:{i}">
          <div class="pic">
            {#if pics[e.k]}<img src={pics[e.k]} alt={e.open ? NAMES[e.k][settings.lang === 'de' ? 0 : 1] : ''} />
            {:else if picsState === 'done'}<canvas use:rosterArt={e.k}></canvas>
            {:else}<span class="skel" aria-hidden="true"></span>{/if}
            {#if !e.open}<span class="q" aria-hidden="true">?</span>{/if}
          </div>
          <div class="body">
            <h3>{e.open ? NAMES[e.k][settings.lang === 'de' ? 0 : 1] : '???'}{#if e.boss}<span class="tag">{L('Boss', 'Boss')}</span>{/if}<em class="mono">{L('ab Mission', 'from mission')} {e.from}</em></h3>
            {#if e.open}
              <p>{lang[0]}</p>
              <p class="tip"><b>{L('Tipp', 'Tip')}</b> {lang[1]}</p>
              <div class="bars">
                <span>{L('Tempo', 'Speed')}<i class="bar" style="--v:{e.speed}"></i></span>
                <span>{L('Feuerrate', 'Fire rate')}<i class="bar" style="--v:{e.fire}"></i></span>
              </div>
              <div class="foot"><div class="chips">{#each e.chips as [k, a, b]}<span class="stat" class:hp={k === 'hit'} title={b} aria-label="{a}: {b}"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">{#if k === 'bounce'}<path d="M2 3l5 8 2-4 5 6" /><circle cx="7" cy="12.5" r="1" fill="currentColor" stroke="none" />{:else if k === 'hit'}<circle cx="8" cy="8" r="5.5" /><circle cx="8" cy="8" r="2" fill="currentColor" />{:else if k === 'mine'}<circle cx="8" cy="9" r="3.6" fill="currentColor" /><path d="M8 3.5V2M3.5 4.5l1 1M12.5 4.5l-1 1M2 9h1.5M12.5 9H14" />{:else if k === 'shield'}<path d="M8 1.8l5 1.8v4c0 3-2.2 5-5 6.4C5.2 12.6 3 10.600 3 7.600v-4z" />{:else if k === 'flare'}<circle cx="8" cy="8" r="2.2" fill="currentColor" /><path d="M8 1.5v2M8 12.5v2M1.500 8h2M12.500 8h2M3.400 3.400l1.400 1.400M11.200 11.200l1.400 1.400M12.600 3.400l-1.400 1.400M4.800 11.200l-1.400 1.400" />{:else if k === 'plates'}<path d="M2 5.500l6-3 6 3M2 8.500l6-3 6 3M2 11.500l6-3 6 3" />{:else if k === 'rocket'}<path d="M3 13l3-1M8 2c3 1.5 4 5 3 8l-3 2-3-3c-1-3 0-6 3-7z" /><circle cx="8.4" cy="6.4" r="1" fill="currentColor" stroke="none" />{:else}<path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" stroke-dasharray="2 1.6" /><circle cx="8" cy="8" r="1.6" />{/if}</svg><b>{a}</b></span>{/each}</div>
              {#if isHost}<button class="btn test" onclick={() => startTest(e.k)}><TankIcon name="target" size={15} /> {L('Testen', 'Test')}</button>{/if}</div>
            {:else}<p class="muted2">{L(`Noch nicht getroffen. Erreiche Mission ${e.from}.`, `Not met yet. Reach mission ${e.from}.`)}</p>{/if}
          </div>
        </article>
      {/each}
    </div>{/each}
  </dialog>
{/if}

<style>
  .tk { width: min(100%, 1400px); margin-inline: auto; padding: 0 20px 48px; display: grid; gap: 14px; }
  .head { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 10px 16px; padding: 12px 4px 0; min-height: 64px; }
  .right { display: flex; justify-content: flex-end; min-width: 0; }
  @media (max-width: 1100px) { .head { grid-template-columns: 1fr; } .right { justify-content: flex-start; } }
  .h1row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  h1 { margin: 0; font-size: clamp(1.7rem, 3vw, 2.4rem); letter-spacing: -0.04em; line-height: 1; }
  .muted { color: var(--muted); } .small { font-size: 0.82rem; } .gold { color: var(--gold); }
  .layout { display: grid; grid-template-columns: 300px minmax(0, 1fr); gap: 18px; align-items: start; }
  @media (max-width: 960px) { .layout { grid-template-columns: 1fr; } .panel { order: 2; } }
  .panel { display: grid; gap: 12px; padding: 16px; border-radius: 24px; background: var(--surface); box-shadow: inset 0 0 0 1px var(--line); }
  .panel > * { min-width: 0; }
  .field { display: grid; gap: 6px; font-size: 0.85rem; }
  .big { min-height: 50px; width: 100%; }
  .go { position: relative; min-height: 58px; font-size: 1.05rem; white-space: normal; line-height: 1.2; }
  .go .new { top: -9px; right: 8px; }
  .modes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .mode { position: relative; display: grid; justify-items: center; align-content: center; gap: 4px; min-height: 66px; padding: 8px 4px; border-radius: 14px; border: 1px solid var(--line); background: var(--surface-2); color: var(--text); font-size: 0.8rem; font-weight: 600; cursor: pointer; transition: transform 0.2s var(--ease-snap), box-shadow 0.2s, background 0.2s; }
  .mode:last-child:nth-child(3n + 1) { grid-column: 1 / -1; }
  .mode:hover:not(:disabled) { transform: translateY(-1px); }
  .mode.on { box-shadow: 0 0 0 2px var(--gold); background: var(--surface); }
  .mode:disabled { opacity: .5; cursor: not-allowed; }
  .mode em { position: absolute; top: 4px; right: 4px; font-style: normal; font-size: 0.58rem; padding: 1px 5px; border-radius: 999px; background: var(--line); color: var(--muted); }
  .row3 .btn.on { box-shadow: 0 0 0 2px var(--gold); }
  @media (max-width: 560px) { .modes { grid-template-columns: repeat(3, 1fr); gap: 6px; } .mode { min-height: 58px; font-size: 0.74rem; } }
  .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .row2 .btn { position: relative; min-height: 44px; padding-inline: 8px; font-size: 0.85rem; }
  .new { position: absolute; top: -8px; right: -4px; font-style: normal; font-size: 0.62rem; padding: 2px 6px; border-radius: 999px; background: var(--gold); color: #2b1d05; font-weight: 700; }
  .paints { display: grid; gap: 6px; font-size: 0.85rem; }
  .dots { display: flex; gap: 8px; flex-wrap: wrap; }
  .pt { width: 34px; height: 34px; padding: 0; border-radius: 50%; border: 3px solid var(--surface); background: var(--c); box-shadow: 0 0 0 1px var(--line); cursor: pointer; transition: transform 0.2s var(--ease-snap), box-shadow 0.2s; }
  .pt:hover:not(:disabled) { transform: scale(1.1); }
  .pt.on { box-shadow: 0 0 0 3px var(--text); transform: scale(1.1); }
  .pt:disabled { opacity: 0.3; cursor: not-allowed; }
  .versus { display: grid; gap: 6px; padding: 10px; border-radius: 14px; background: var(--surface-2); }
  .roles { display: grid; gap: 8px; }
  .role { display: grid; gap: 2px; text-align: left; padding: 10px 12px; border-radius: 14px; border: 2px solid transparent; background: var(--surface); color: var(--text); cursor: pointer; transition: transform .2s var(--ease-snap), border-color .2s; }
  .role:hover:not(:disabled) { transform: translateY(-1px); }
  .role.on { border-color: var(--gold); box-shadow: 0 0 0 2px var(--gold), 0 4px 14px rgba(0,0,0,.18); }
  .role:disabled { opacity: .45; cursor: not-allowed; }
  .role b { font-size: .95rem; }
  .role small { color: var(--muted); font-size: .78rem; line-height: 1.25; }
  .role .teams { display: flex; align-items: center; gap: 6px; margin-top: 6px; }
  .role .teams em { font-style: normal; font-weight: 800; font-size: .7rem; color: var(--muted); }
  .role .team { display: flex; gap: 4px; padding: 4px; border-radius: 10px; background: var(--surface-2); }
  .role .team.boss { background: rgba(214,54,31,.16); }
  .seat { position: relative; display: grid; justify-items: center; gap: 1px; min-width: 38px; padding: 3px 4px; border-radius: 8px; color: var(--muted); }
  .seat small { font-size: .62rem; font-weight: 800; line-height: 1; color: inherit; }
  .seat.me { background: var(--gold); color: #2a180b; }
  .seat.fr { color: #3d8fd1; }
  .seat.ai { color: #8a8f98; }
  .seat.boss .crown { position: absolute; top: -9px; right: -4px; color: #d6361f; }
  .lvls { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; }
  .lv { position: relative; display: grid; place-items: center; min-height: 36px; padding: 0; border-radius: 9px; border: 1px solid var(--line); background: var(--surface-2); color: var(--text); font: 700 0.78rem 'Geist Mono Variable', monospace; cursor: pointer; }
  .lv small { position: absolute; right: 3px; bottom: 1px; font-size: 0.5rem; font-weight: 600; opacity: .6; }
  .lv.boss { border-color: #d6361f; color: #d6361f; }
  .lv.on { box-shadow: 0 0 0 2px var(--gold); }
  .lv:disabled { opacity: .3; cursor: not-allowed; filter: grayscale(1); }
  .garage { display: grid; gap: 6px; font-size: 0.82rem; opacity: .9; }
  .skins { display: flex; flex-wrap: wrap; gap: 4px; }
  .sk { padding: 4px 9px; border-radius: 999px; border: 1px solid var(--line); background: var(--surface-2); color: var(--text); font-size: 0.74rem; cursor: pointer; }
  .sk.on { box-shadow: 0 0 0 2px var(--gold); }
  .gtoast { position: absolute; top: 14px; left: 50%; transform: translateX(-50%); z-index: 6; padding: 8px 16px; border-radius: 999px; background: rgba(20,16,10,.88); color: var(--gold); font-weight: 700; font-size: 0.9rem; box-shadow: 0 6px 18px rgba(0,0,0,.4); pointer-events: none; }
  .btn.test { min-height: 34px; padding: 4px 12px; font-size: 0.8rem; justify-self: start; display: inline-flex; align-items: center; gap: 6px; background: #3a2414; color: #fff3df; border-color: transparent; }
  .btn.test:hover:not(:disabled) { background: #5a3a20; border-color: transparent; }
  .row3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .row3 .btn { min-height: 44px; padding-inline: 4px; font-size: 0.85rem; }
  .stats { display: flex; justify-content: space-between; padding: 10px 14px; border-radius: 14px; background: var(--surface-2); font-size: 0.88rem; }
  .ladder { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .ladder span { display: grid; padding: 6px 8px; border-radius: 10px; background: var(--surface-2); }
  .ladder small { font-size: 0.68rem; color: var(--muted); }
  .ladder b { font-size: 0.88rem; color: var(--gold); }
  .keys { display: grid; gap: 6px; font-size: 0.8rem; color: var(--muted); }
  kbd { font: 600 0.68rem 'Geist Mono Variable', monospace; padding: 2px 6px; border-radius: 5px; background: var(--surface-2); color: var(--text); }

  /* the stage is what goes full screen. In full screen it covers the whole screen without any border: the 3D
     camera fits the arena into any screen shape and the table fills the rest, so the pointer is always over the game */
  .stage { position: relative; border-radius: 26px; overflow: hidden; background: #1e2740; box-shadow: 0 30px 60px -30px rgba(0,0,0,.7), inset 0 0 0 1px rgba(255,255,255,.06); touch-action: none; user-select: none; }
  .stage.full { position: fixed; inset: 0; width: 100vw; height: 100vh; max-width: none; border-radius: 0; box-shadow: none; overflow: hidden; }
  .stage:fullscreen::backdrop { background: #1e2740; }
  .stage.aiming { cursor: none; }
  .stage.aiming :global(button) { cursor: pointer; }
  .arena { position: relative; width: 100%; aspect-ratio: 16 / 10; overflow: hidden; }
  .stage.full .arena { width: 100%; height: 100%; aspect-ratio: auto; }
  .gl { position: absolute; inset: 0; }
  .gl :global(canvas) { display: block; }
  .flat { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; touch-action: none; }
  .hud { position: absolute; left: 10px; right: 10px; top: 10px; display: flex; gap: 8px; align-items: center; pointer-events: none; z-index: 2; }
  .hud > :global(*) { pointer-events: auto; }
  .hud { justify-content: flex-end; }
  .bgmctl { display: flex; align-items: center; gap: 6px; }
  .bgmctl button { width: 34px; height: 34px; display: grid; place-items: center; padding: 0; border-radius: 12px; border: 1px solid rgba(255,228,184,.22); background: rgba(32,20,12,.72); color: #fff3df; backdrop-filter: blur(8px); box-shadow: inset 0 1px 0 rgba(246,207,134,.35); transition: transform 0.25s var(--spring-snappy), border-color 0.25s var(--ease-snap); }
  .bgmctl button:hover { border-color: #f6cf86; transform: scale(1.06); }
  .bgmctl button:active { transform: scale(0.92); }
  .bgmctl button[aria-pressed='false'] { opacity: 0.6; }
  /* the level slider only shows while the pointer or focus is on the music button */
  .bgmctl input { width: 0; opacity: 0; accent-color: #f2b544; transition: width 0.25s var(--ease-snap), opacity 0.2s; }
  .bgmctl:hover input, .bgmctl:focus-within input, .bgmctl.open input { width: 84px; opacity: 1; }
  .bgmctl button.vol { width: 28px; height: 34px; border-radius: 10px; }
  .bgmctl button.vol[aria-expanded='true'] { border-color: #f6cf86; }
  /* status bar: separate glass pills, tank icons in the lacquer of their tank, numbers tabular */
  .infobar { position: absolute; left: 50%; bottom: 8px; translate: -50% 0; width: max-content; max-width: calc(100% - 16px); display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 6px; color: #fff3df; font-size: 0.84rem; pointer-events: none; z-index: 2; }
  .pill { display: inline-flex; align-items: center; gap: 5px; height: 30px; box-sizing: border-box; padding: 0 12px; border-radius: 999px; white-space: nowrap; border: 1px solid rgba(255,243,223,.2); background: linear-gradient(180deg, rgba(255,255,255,.12), rgba(255,255,255,0) 60%), rgba(24,15,9,.66); backdrop-filter: blur(10px) saturate(1.3); box-shadow: 0 4px 14px rgba(0,0,0,.32), inset 0 1px 0 rgba(255,255,255,.22); font-variant-numeric: tabular-nums; }
  .pill .k { font-size: .66rem; font-weight: 700; letter-spacing: .09em; text-transform: uppercase; color: rgba(255,243,223,.62); }
  .pill .n { font-family: 'Geist Mono Variable', monospace; font-weight: 700; font-size: .95rem; font-variant-numeric: tabular-nums; }
  .pill .n i { font-style: normal; font-weight: 500; opacity: .55; }
  .pill.gold .n { color: #f2c06b; }
  .pill.side .n { margin-left: 3px; padding-left: 7px; border-left: 1px solid rgba(255,243,223,.22); }
  .pill :global(svg.mt) { width: 24px; height: 17px; animation: none; }
  .pill :global(svg.mt.lost) { opacity: .3; }
  /* touch: joystick and mine button sit in the bottom corners, the music/full-screen buttons top right */
  .infobar.touch { bottom: auto; top: 10px; left: 10px; translate: none; max-width: calc(100% - 184px); justify-content: flex-start; gap: 4px; }
  .infobar.touch .pill :global(svg.mt) { width: 18px; height: 13px; }
  .stage.full .infobar { font-size: 0.94rem; } .stage.full .pill { height: 34px; }
  @media (max-width: 560px) { .infobar { font-size: 0.74rem; gap: 4px; } .pill { height: 26px; padding: 0 9px; gap: 4px; } .pill .n { font-size: .84rem; } .pill :global(svg.mt) { width: 17px; height: 12px; } .pill :global(svg) { height: 12px; } .stage.full .pill { height: 28px; } }
  .lesson { position: absolute; left: 50%; top: 56px; translate: -50% 0; width: min(560px, 86%); box-sizing: border-box; display: grid; gap: 2px; padding: 12px 16px 10px; border-radius: 14px; border: 1px solid rgba(255,228,184,.22); background: rgba(32,20,12,.78); backdrop-filter: blur(10px); color: #fff3df; box-shadow: 0 14px 30px -10px rgba(0,0,0,.6), inset 0 3px 0 #f0c98a; text-align: center; pointer-events: none; z-index: 2; }
  .lesson b { font-size: 1rem; } .lesson span { font-size: 0.88rem; color: #e6cfa8; }
  .count { position: absolute; inset: 0; display: grid; place-items: center; font: 800 clamp(5rem, 16vw, 11rem) 'Geist Variable', system-ui, sans-serif; color: #f6cf86; text-shadow: 0 6px 0 #3a2310, 0 0 40px rgba(255,180,90,.45); pointer-events: none; -webkit-text-stroke: 4px #3a2310; paint-order: stroke fill; }
  .count.go { color: #ffd98a; }
  .sub { position: absolute; left: 0; right: 0; bottom: 96px; text-align: center; font: 700 1.1rem 'Geist Mono Variable', monospace; color: #fff3df; text-shadow: 0 2px 0 #2a180b, 0 0 8px #2a180b; pointer-events: none; }
  .brief { position: absolute; left: 50%; bottom: 48px; translate: -50% 0; max-width: calc(100% - 16px); box-sizing: border-box; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 4px 8px; padding: 7px 14px; border-radius: 12px; border: 1px solid rgba(255,228,184,.22); background: rgba(32,20,12,.78); backdrop-filter: blur(8px); color: #fff3df; font: 700 0.85rem 'Geist Mono Variable', monospace; pointer-events: none; z-index: 2; }
  .brief .sep { opacity: .5; }
  .fchip { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
  .fchip .dot, .pchip .dot { width: 11px; height: 11px; border-radius: 50%; box-shadow: 0 0 0 1.5px rgba(255,243,223,.85); flex: none; }
  .fchip.boss { color: #ffb4a8; padding: 1px 8px; border-radius: 8px; background: rgba(200,56,31,.4); box-shadow: 0 0 0 1px rgba(255,110,90,.7); }
  @media (max-width: 560px) { .brief { bottom: 38px; font-size: 0.72rem; padding: 5px 9px; } .sub { bottom: 82px; font-size: 0.9rem; } }
  .banner { position: absolute; left: 50%; top: 50%; translate: -50% -50%; box-sizing: border-box; max-width: 92%; display: grid; justify-items: center; gap: 6px; padding: 18px 40px; text-align: center; border-radius: 18px; border: 1px solid rgba(255,228,184,.22); background: rgba(32,20,12,.78); backdrop-filter: blur(10px); color: #fff3df; box-shadow: 0 24px 60px -12px rgba(0,0,0,.7), inset 0 3px 0 var(--ac, #f0c98a); pointer-events: none; z-index: 3; }
  .banner b { font-size: clamp(1.7rem, 5vw, 3rem); font-weight: 800; letter-spacing: -0.02em; line-height: 1.05; color: #fff3df; -webkit-text-stroke: 1px #2a180b; paint-order: stroke fill; text-shadow: 0 3px 0 #2a180b, 0 0 22px var(--ac, #f0c98a); }
  .banner span { font: 600 0.95rem 'Geist Mono Variable', monospace; color: #e6cfa8; }
  .banner.menu { pointer-events: auto; }
  .macts { display: grid; gap: 8px; margin-top: 6px; width: min(280px, 100%); }
  .macts .btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 46px; font: 700 0.95rem inherit; }
  .macts .btn.primary { background: linear-gradient(180deg, #f6cf86, #e0a050); color: #2a180b; border: 1px solid #ffe3ac; }
  .menubtn { width: 34px; height: 34px; display: grid; place-items: center; padding: 0; border-radius: 12px; border: 1px solid rgba(255,228,184,.22); background: rgba(32,20,12,.72); color: #fff3df; backdrop-filter: blur(8px); cursor: pointer; }
  .menubtn:hover { border-color: #f6cf86; }
  .mobhint { display: none; }
  .lobbycta .warm { display: inline-flex; align-items: center; gap: 6px; margin-top: 4px; color: #f6cf86; }
  @media (max-width: 560px) { .lobbycta .cta-t { display: none; } .mobhint { display: block; } }
  .banner.boss { --ac: #ff4a3a; border-color: rgba(255,90,70,.6); background: rgba(60,10,8,.84); animation: bosspulse 0.5s ease-in-out infinite alternate; }
  .banner.boss b { color: #ffb4a8; }
  @keyframes bosspulse { from { box-shadow: 0 24px 60px -12px rgba(0,0,0,.7), 0 0 0 0 rgba(255,60,40,.0), inset 0 3px 0 var(--ac); } to { box-shadow: 0 24px 60px -12px rgba(0,0,0,.7), 0 0 44px 8px rgba(255,60,40,.55), inset 0 3px 0 var(--ac); } }
  .alarm { position: absolute; inset: 0; pointer-events: none; z-index: 2; box-shadow: inset 0 0 90px 10px rgba(255,40,30,.55); animation: alarm 0.5s ease-in-out infinite alternate; }
  @keyframes alarm { from { opacity: .15; } to { opacity: 1; } }
  .bossbar { position: absolute; left: 50%; top: 12px; translate: -50% 0; display: flex; align-items: center; gap: 8px; max-width: calc(100% - 150px); box-sizing: border-box; padding: 5px 12px; border-radius: 10px; border: 1px solid rgba(255,120,100,.5); background: rgba(50,10,8,.78); backdrop-filter: blur(8px); color: #ffd2c8; font: 800 0.72rem 'Geist Mono Variable', monospace; letter-spacing: .12em; pointer-events: none; z-index: 2; }
  .bossbar.touch { top: 44px; }
  .bossbar .plates { display: flex; align-items: center; gap: 2px; margin-left: 4px; padding-left: 8px; border-left: 1px solid rgba(255,160,140,.35); color: #e7edf3; }
  .bossbar .plates .gone { color: #8b6a62; opacity: .75; }
  .bossbar .pn { margin-left: 3px; }
  .armhint { position: absolute; left: 50%; top: 52px; translate: -50% 0; display: flex; align-items: center; gap: 6px; padding: 6px 14px; border-radius: 999px; background: rgba(40,48,58,.88); color: #e7edf3; border: 1px solid rgba(190,210,230,.55); font-weight: 800; font-size: 0.85rem; pointer-events: none; z-index: 2; animation: armpulse .6s ease-in-out infinite alternate; }
  .armhint.touch { top: 84px; }
  @keyframes armpulse { from { box-shadow: 0 0 0 0 rgba(190,210,230,0); } to { box-shadow: 0 0 20px 3px rgba(190,210,230,.55); } }
  .armflash { position: absolute; left: 50%; top: 30%; translate: -50% 0; display: flex; align-items: center; gap: 8px; padding: 10px 20px; border-radius: 14px; background: rgba(40,48,58,.9); color: #fff; border: 1px solid rgba(255,200,170,.6); font-weight: 800; font-size: 1.05rem; box-shadow: 0 0 40px 6px rgba(255,150,90,.4); pointer-events: none; z-index: 2; }
  .bossbar .segs { display: flex; gap: 3px; }
  .bossbar i { width: 22px; height: 10px; border-radius: 3px; background: rgba(255,255,255,.12); transition: background .15s, transform .15s; }
  .bossbar i.on { background: linear-gradient(180deg, #ff7a5c, #d6361f); box-shadow: 0 0 6px rgba(255,80,50,.6); }
  @media (max-width: 560px) { .bossbar { padding: 4px 8px; gap: 5px; } .bossbar i { width: 14px; height: 8px; } .bossbar b { display: none; } }
  .card .bosswarn { padding: 8px 12px; border-radius: 10px; background: rgba(200,56,31,.28); border: 1px solid rgba(255,110,90,.5); color: #ffd2c8; font-weight: 700; display: grid; gap: 2px; }
  .card .bosswarn small { font-weight: 500; color: #f0c7bd; font-size: 0.8rem; }
  .banner.win { --ac: #8be28b; } .banner.win b { color: #d6f5a8; }
  .banner.lose { --ac: #ff7a5c; } .banner.lose b { color: #ffb9a6; }
  .card { position: absolute; left: 50%; top: 50%; translate: -50% -50%; width: min(520px, 90%); box-sizing: border-box; display: grid; gap: 12px; padding: 24px 22px 22px; border-radius: 18px; border: 1px solid rgba(255,228,184,.22); background: rgba(32,20,12,.78); backdrop-filter: blur(10px); color: #fff3df; box-shadow: 0 30px 70px -16px rgba(0,0,0,.75), inset 0 3px 0 #f0c98a; z-index: 3; }
  .card h2 { margin: 0; letter-spacing: -0.03em; }
  .card p { margin: 0; color: #e6cfa8; line-height: 1.4; }
  .card p b { color: #fff3df; }
  .card .mono { font-family: 'Geist Mono Variable', monospace; }
  .card .gold { color: #f2c06b; }
  .card .muted { color: #e6cfa8; }
  .card .row { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 8px; }
  .card .btn { min-height: 50px; height: auto; white-space: normal; text-align: center; line-height: 1.2; font-weight: 700; transition: transform 0.2s var(--ease-snap), filter 0.2s, background 0.2s; }
  .card .btn.primary { background: linear-gradient(180deg, #f6cf86, #e0a050); color: #2a180b; font-weight: 800; border: 1px solid #ffe3ac; box-shadow: 0 6px 16px -6px rgba(224,160,80,.7), inset 0 1px 0 rgba(255,255,255,.5); }
  .card .btn.primary:hover:not(:disabled) { filter: brightness(1.08); transform: translateY(-1px); }
  .card .btn.primary:active:not(:disabled) { transform: translateY(1px) scale(.98); filter: brightness(.96); }
  .card .chead { display: flex; align-items: center; gap: 12px; }
  .card .chead h2 { font-size: 1.45rem; line-height: 1.15; }
  .card .badge { flex: none; display: grid; place-items: center; width: 46px; height: 46px; border-radius: 14px; background: rgba(240,201,138,.16); color: #f2c06b; box-shadow: inset 0 0 0 1px rgba(240,201,138,.45); }
  .card .chead.lose .badge { background: rgba(200,56,31,.22); color: #ffb4a8; box-shadow: inset 0 0 0 1px rgba(255,110,90,.5); }
  .card .kpis { display: flex; flex-wrap: wrap; gap: 6px; }
  .card .kpi { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 999px; background: rgba(255,243,223,.08); color: #e6cfa8; }
  .card .kpi small { font-size: 0.74rem; letter-spacing: .04em; text-transform: uppercase; } .card .kpi b { color: #fff3df; font-size: 0.9rem; }
  .card .acts { display: grid; gap: 8px; margin-top: 4px; }
  .card .acts .btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
  .card .acts .btn.primary { min-height: 56px; font-size: 1.05rem; }
  .card .acts kbd { margin-left: 4px; padding: 1px 6px; border-radius: 5px; background: rgba(42,24,11,.18); font: 700 0.7rem 'Geist Mono Variable', monospace; }
  .card .btn.ghost { background: transparent; border-color: transparent; color: #e6cfa8; min-height: 40px; font-weight: 600; }
  .card .btn.ghost:hover:not(:disabled) { background: rgba(255,243,223,.1); color: #fff3df; }
  .card .wait { display: flex; align-items: center; justify-content: center; gap: 8px; font-weight: 700; }
  .card .wait i { width: 9px; height: 9px; border-radius: 50%; background: #f2c06b; animation: armpulse .7s ease-in-out infinite alternate; }
  @media (max-width: 560px) { .card .chead h2 { font-size: 1.1rem; } .card .badge { width: 38px; height: 38px; } .card .kpi { padding: 3px 8px; } .card .acts .btn.primary { min-height: 48px; font-size: 0.95rem; } }
  .card .btn:not(.primary):not(.ghost) { background: rgba(255,243,223,.08); color: #fff3df; border: 1px solid rgba(255,228,184,.4); }
  .card .btn:not(.primary):not(.ghost):hover:not(:disabled) { background: rgba(255,243,223,.16); transform: translateY(-1px); }
  .card .btn:not(.primary):active:not(:disabled) { transform: translateY(1px) scale(.98); }
  @media (max-width: 560px) { .card { gap: 8px; padding: 14px 12px 12px; width: 94%; } .card h2 { font-size: 1.05rem; } .card p { font-size: 0.78rem; line-height: 1.3; } .card .row { grid-template-columns: 1fr 1fr; gap: 6px; } .card .btn { min-height: 44px; padding: 6px 8px; font-size: 0.8rem; } .banner { padding: 12px 20px; } .lesson { top: 52px; padding: 8px 12px 6px; } .lesson b { font-size: 0.88rem; } .lesson span { font-size: 0.78rem; } .lobbycta { bottom: 12px; padding: 8px 14px 6px; } }
  .lobbycta { position: absolute; left: 50%; bottom: 22px; translate: -50% 0; max-width: calc(100% - 24px); box-sizing: border-box; display: grid; justify-items: center; gap: 2px; padding: 12px 24px 10px; border-radius: 16px; border: 1px solid rgba(255,228,184,.22); background: rgba(32,20,12,.78); backdrop-filter: blur(10px); color: #fff3df; box-shadow: 0 16px 36px -12px rgba(0,0,0,.65), inset 0 3px 0 #f0c98a; text-align: center; pointer-events: none; }
  .lobbycta b { font-size: 1.2rem; }
  .chipsrow { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; margin-top: 6px; }
  .pchip { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; background: rgba(255,243,223,.1); color: #fff3df; font-size: 0.8rem; font-weight: 700; }
  .pchip.boss { box-shadow: 0 0 0 1px rgba(255,110,90,.7); background: rgba(200,56,31,.35); }
  .pchip small { font-weight: 500; color: #e6cfa8; }
  .lobbycta span { font-size: 0.85rem; color: #e6cfa8; }
  .stick { position: absolute; left: 18px; bottom: 18px; width: 120px; height: 120px; border-radius: 50%; background: rgba(243,230,207,.12); box-shadow: inset 0 0 0 2px rgba(243,230,207,.4); display: grid; place-items: center; touch-action: none; z-index: 3; }
  .stick i { width: 52px; height: 52px; border-radius: 50%; background: rgba(243,230,207,.85); box-shadow: 0 4px 10px rgba(0,0,0,.3); }
  .minebtn { position: absolute; right: 18px; bottom: 18px; width: 72px; height: 72px; border-radius: 50%; border: 0; background: rgba(245,217,10,.9); color: #2a180b; display: grid; place-items: center; padding: 0; box-shadow: 0 6px 14px rgba(0,0,0,.35); z-index: 3; }
  .minebtn.flarebtn { right: 100px; bottom: 30px; width: 58px; height: 58px; background: rgba(120,140,160,.8); color: #fff; opacity: .7; }
  .minebtn.flarebtn.ready { background: rgba(120,220,255,.95); color: #06303f; opacity: 1; }
  .flarehud { position: absolute; left: 50%; top: 50px; translate: -50% 0; display: flex; align-items: center; gap: 7px; padding: 4px 10px; border-radius: 10px; border: 1px solid rgba(140,210,255,.4); background: rgba(8,24,36,.78); color: #cfeeff; font-size: .8rem; font-weight: 800; pointer-events: none; z-index: 2; }
  .flarehud.touch { top: 84px; }
  .flarehud .fbar { width: 70px; height: 7px; border-radius: 4px; background: rgba(255,255,255,.14); overflow: hidden; }
  .flarehud .fbar i { display: block; height: 100%; background: #6cc8ee; transition: width .1s linear; }
  .flarehud.ready { border-color: #8fe0ff; box-shadow: 0 0 10px rgba(120,210,255,.55); }
  .flarehud.ready .fbar i { background: #bff0ff; }
  .flarehud kbd { font-size: .7rem; }
  .minebtn:active { transform: scale(0.92); }

  .roster { width: min(980px, calc(100vw - 24px)); max-height: 86dvh; padding: 0; border: 0; border-radius: 18px; background: rgba(32,20,12,.94); backdrop-filter: blur(10px); color: #fff3df; box-shadow: 0 40px 80px -20px rgba(0,0,0,.7), inset 0 0 0 1px rgba(255,228,184,.22), inset 0 3px 0 #f0c98a; }
  .roster::backdrop { background: rgba(20,12,6,.6); backdrop-filter: blur(4px); }
  .roster[open] { animation: pop 0.45s var(--spring-snappy); }
  @keyframes pop { from { opacity: 0; transform: translateY(10px) scale(0.97); } }
  .roster header { display: flex; justify-content: space-between; align-items: center; padding: 18px 20px 8px; }
  .roster h2 { margin: 0; letter-spacing: -0.03em; }
  .roster .x { width: 36px; height: 36px; border-radius: 50%; border: 1px solid rgba(255,228,184,.4); background: rgba(255,243,223,.08); color: inherit; font-size: 1.3rem; }
  .roster .x:hover { background: rgba(255,243,223,.18); }
  .roster header { position: sticky; top: 0; z-index: 1; background: rgba(32,20,12,.97); }
  .enc { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; padding: 8px 20px 22px; }
  .ec { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; border-radius: 16px; overflow: hidden; background: linear-gradient(180deg, #f6e3bd, #ecd29a); color: #2a180b; box-shadow: 0 8px 18px -10px rgba(0,0,0,.6); animation: rise 0.45s var(--spring-snappy) calc(var(--i) * 40ms) backwards; }
  .enc { grid-auto-rows: 1fr; }
  .ec { grid-template-rows: auto 1fr; }
  .ec .pic { position: relative; aspect-ratio: 4 / 3; background: #d7cdbc; display: grid; place-items: center; }
  .ec .pic img, .ec .pic canvas { position: absolute; inset: 9%; width: 82%; height: 82%; object-fit: contain; display: block; }
  .ec .skel { width: 52%; aspect-ratio: 1; border-radius: 18px; background: rgba(42,24,11,.1); animation: pulse 1.4s ease-in-out infinite; }
  .ec .q { position: absolute; right: 10px; top: 10px; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; background: #2a180b; color: #f6e3bd; font-weight: 800; font-size: 0.9rem; }
  .ec .body { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px 14px; }
  .ec .foot { margin-top: auto; display: grid; gap: 8px; }
  .ec .foot .btn.test { min-height: 34px; }
  .stat { display: inline-flex; align-items: center; gap: 4px; }
  .stat svg { flex: none; }
  .ec h3 { margin: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; font-size: 1.05rem; letter-spacing: -0.02em; }
  .ec h3 em { margin-left: auto; font-style: normal; font-size: 0.68rem; font-weight: 600; color: #8a6a3a; }
  .ec .tag { font-size: 0.62rem; padding: 2px 7px; border-radius: 999px; background: #c8381f; color: #fff; text-transform: uppercase; letter-spacing: .06em; }
  .ec p { margin: 0; font-size: 0.82rem; line-height: 1.35; color: #4a3a28; }
  .ec .tip { padding: 6px 8px; border-radius: 9px; background: rgba(255,255,255,.4); }
  .ec .tip b { color: #2a180b; }
  .ec .muted2 { color: #7a6548; }
  .bars { display: grid; gap: 5px; }
  .bars span { display: grid; grid-template-columns: 76px 1fr; align-items: center; gap: 8px; font-size: 0.72rem; color: #5b4a38; }
  .bar { height: 7px; border-radius: 4px; background: rgba(42,24,11,.15); overflow: hidden; display: block; }
  .bar::after { content: ''; display: block; height: 100%; width: calc(var(--v) * 100%); min-width: 3px; border-radius: 4px; background: linear-gradient(90deg, #e0a050, #c8381f); }
  .chips { display: flex; flex-wrap: wrap; gap: 5px; }
  .stat { font-size: 0.68rem; padding: 3px 8px; border-radius: 999px; background: rgba(42,24,11,.1); color: #4a3a28; }
  .stat b { color: #2a180b; margin-left: 2px; }
  .stat.hp { background: rgba(200,56,31,.15); }
  .ec.boss { grid-column: 1 / -1; grid-template-rows: auto; grid-template-columns: minmax(0, 0.55fr) minmax(0, 1.45fr); background: linear-gradient(180deg, #f3d3b6, #e7b88f); box-shadow: 0 0 0 2px #c8381f, 0 14px 30px -12px rgba(200,56,31,.6); }
  .ec.boss .pic { aspect-ratio: 1; max-height: 300px; background: #d7cdbc; }
  .ec.boss .body { align-content: center; padding: 18px 20px; }
  .ec.boss h3 { font-size: 1.4rem; }
  @media (max-width: 640px) { .enc { grid-template-columns: 1fr; padding: 8px 12px 18px; } .ec.boss { grid-template-columns: 1fr; } .ec.boss .pic { aspect-ratio: 4 / 3; } }
  @keyframes pulse { 50% { opacity: .45; } }
  @keyframes rise { from { opacity: 0; transform: translateY(10px); } }
  @media (prefers-reduced-motion: reduce) { .armhint, .wait i, .ec, .roster[open], .skel, .banner.boss, .alarm { animation: none !important; } }
</style>
