<script lang="ts">
  import FullscreenButton, { fs } from '../components/FullscreenButton.svelte';
  import { onDestroy, onMount } from 'svelte';
  import { fly } from 'svelte/transition';
  import { newRun, tick as engineTick, ensure, warning, multAt, coinShare, COLS, MIN_STAKE, MAX_STAKE, BONUS_EVERY, BONUS, HOP_UP, type Run as CRun, type CInput, type Ev, type Dir } from '../games/crossy';
  import { fixedStep } from '../games/fixedStep';
  import HowTo from '../components/HowTo.svelte';
  import { settle, stake as takeStake, wallet, skillRoom, settings, fmt } from '../lib/state.svelte';
  import { isDaily as daily } from '../lib/daily';
  import { sfx } from '../lib/sfx';
  import { pop } from '../lib/motion';
  import { t } from '../lib/i18n';
  import RankBadge from '../components/RankBadge.svelte';
  import RankNote from '../components/RankNote.svelte';
  import { startRun, submitRun, type Run, type Outcome } from '../lib/ranks.svelte';
  import { rng } from '../lib/daily';
  import { recorder } from '../games/replay';
  import { VERSION } from '../lib/version';
  import { art, coinShape, drawGround, drawRow, drawDuck as paintDuck } from '../games/crossyDraw';
  import { recordFeat } from '../lib/achievements.svelte';

  let best = $state(+(localStorage.getItem('betly:crossy') || 0));
  let runBest = 0, recordPaid = false, coinHits = 0; // the record at the start of this run; its line pays a coin once
  let phase = $state<'ready' | 'play' | 'dead'>('ready');
  let score = $state(0);
  let cause = $state<'car' | 'water' | 'train' | 'eagle' | 'log' | 'cash' | ''>('');
  let reward = $state(0);
  // stake mode: capped bet, multiplier grows with steps (+30 % at every 50), coins pay back part of the stake
  let betAmt = $state(50);
  let staked = $state(0);
  let coinsGot = $state(0);
  let ranked: Run | null = null; // ranked run: its seed builds the world
  let starting = $state(true); // waiting for the server's seed (fetched when the round is ready)
  let rres = $state<Outcome>(null);
  let rec = $state(false);
  let flash = $state<{ text: string; id: number; big?: boolean } | null>(null);
  const mult = $derived(multAt(score));

  let run: CRun; // player + world, advanced in fixed ticks
  let deadT = 0;
  let cam = 0, shake = 0; // cam: drawn (interpolated) camera
  type Bit = { x: number; y: number; vx: number; vy: number; life: number; c: string };
  let bits: Bit[] = [];
  let recd: ReturnType<typeof recorder> | null = null; // replay of the ranked run
  let cn = 0; // ticks of the ranked run
  const RCODES: CInput[] = ['up', 'down', 'left', 'right', 'cash'];
  const stepper = fixedStep<CInput>((ins) => {
    // before the first hop the world holds still in its start state: the replay check starts the seeded world at tick 0 with that hop
    if (phase === 'ready') return;
    const at = cn++;
    if (recd) for (const i of ins) recd.push(at, RCODES.indexOf(i));
    engineTick(run, ins, onEv);
  });

  function reset(rnd: () => number = Math.random) {
    run = newRun(rnd);
    cam = 0; shake = 0; deadT = 0; bits = [];
    score = 0; cause = ''; reward = 0; staked = 0; coinsGot = 0; flash = null;
    runBest = best; recordPaid = false; coinHits = 0;
  }
  reset();

  /** The engine reports what happened in a tick; the page reacts with sound, money and particles. */
  function onEv(e: Ev) {
    if (e.k === 'hop') sfx('hop');
    else if (e.k === 'bump') bump();
    else if (e.k === 'weak') sfx('tick');
    else if (e.k === 'coin') {
      const amt = Math.round(staked * coinShare(e.row) * 100) / 100;
      coinsGot += amt;
      coinHits++;
      if (coinHits === 15) recordFeat('crossy-feat-highway');
      sfx('cash');
      show('+' + fmt(amt));
      for (let i = 0; i < 14; i++) bits.push({ x: run.x + 0.5, y: run.row + 0.5, vx: (Math.random() - 0.5) * 5, vy: 2 + Math.random() * 5, life: 0.5 + Math.random() * 0.4, c: '#ffd23f' });
    } else if (e.k === 'score') {
      score = e.score;
      if (score % BONUS_EVERY === 0) {
        const pct = Math.round((HOP_UP ** (score / BONUS_EVERY) - 1) * 100);
        show(L('Reihe ' + score + ' · ×' + BONUS + ' · +' + pct + ' % pro Hop', 'Row ' + score + ' · ×' + BONUS + ' · +' + pct + ' % per hop'), true);
        sfx('big');
      }
      // passing the old record pays a record coin (10 % of the stake) once per run
      if (runBest > 0 && score === runBest + 1 && !recordPaid) {
        recordPaid = true;
        const amt = Math.round(staked * 0.1 * 100) / 100;
        coinsGot += amt;
        show(L('Neuer Rekord! +', 'New record! +') + fmt(amt), true);
        sfx('cash');
        for (let i = 0; i < 20; i++) bits.push({ x: run.x + 0.5, y: run.row + 0.5, vx: (Math.random() - 0.5) * 6, vy: 2 + Math.random() * 6, life: 0.6 + Math.random() * 0.5, c: '#ffd23f' });
      }
    } else if (e.cause === 'cash') cashOut();
    else die(e.cause);
  }

  let alive = true;
  /** A direction: in 'ready' it starts the run (stake, ranked seed), in 'play' it goes to the stepper. */
  function move(d: Dir, at = performance.now()) {
    if (phase === 'dead') return;
    if (phase === 'ready') {
      // every run is played for credits: no stake, no reward
      if (starting) return; // the run (seed) is still being fetched: the world is not shown yet
      const amt = Math.min(MAX_STAKE, Math.floor(wallet.balance), Math.max(MIN_STAKE, Math.round(betAmt)));
      if (amt < MIN_STAKE) { bump(); return; }
      cn = 0;
      recd = ranked ? recorder(VERSION, 'crossy', ranked.seed) : null;
      staked = amt;
      takeStake(amt);
      phase = 'play';
      run.phase = 'play';
      stepper.rebase(performance.now());
      stepper.push(performance.now(), d);
      return;
    }
    stepper.push(at, d);
  }
  /** New round: fetch the ranked run up front and build the world from its seed, so the world shown is the one played. */
  let prep = 0;
  function prepare() {
    const me = ++prep;
    starting = true; ranked = null; rres = null; rec = false;
    reset();
    startRun('crossy').then((r) => {
      if (!alive || me !== prep) return;
      if (r) { ranked = r; reset(rng(r.seed)); } // no run (offline/login): keep the local world
      starting = false;
    });
  }
  function again() { reset(); phase = 'ready'; prepare(); }
  function bump() { shake = Math.max(shake, 0.12); }

  function die(c: Exclude<typeof cause, ''>) {
    if (phase !== 'play') return;
    phase = 'dead';
    cause = c;
    deadT = 0;
    shake = 0.45;
    sfx(c === 'water' ? 'bounce' : c === 'train' ? 'boom' : 'splat');
    if (c === 'water') burst('#bfe8ff', 18);
    if (c === 'car' || c === 'train') burst('#ffd23f', 22);
    if (c === 'log') burst('#a8703f', 18);
    reward = coinsGot;
    settle(coinsGot, coinsGot, true); // coins collected on the way are paid with the result, so the stake stays booked as risk
    finish();
    if (score > best) { best = score; localStorage.setItem('betly:crossy', String(best)); }
  }
  /** Button/Enter: only with a stake; the engine pays out at the tick's multiplier. */
  function cash(at = performance.now()) { if (phase === 'play' && staked) stepper.push(at, 'cash'); }
  function cashOut() {
    if (phase !== 'play' || !staked) return;
    phase = 'dead';
    cause = 'cash';
    deadT = 0;
    const win = Math.round(staked * multAt(run.score) * 100) / 100;
    settle(win + coinsGot, win + coinsGot, true);
    reward = win + coinsGot;
    sfx('cash');
    finish();
    if (score > best) { best = score; localStorage.setItem('betly:crossy', String(best)); }
  }
  function finish() {
    rec = score > best;
    const rn = ranked; ranked = null;
    const rp = recd?.done(cn); recd = null;
    submitRun(rn, score, (o) => (rres = o), rp);
  }
  function show(text: string, big = false) { flash = { text, id: performance.now(), big }; }
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  function burst(c: string, n: number) {
    for (let i = 0; i < n; i++) bits.push({ x: run.x + 0.5, y: run.row + 0.5, vx: (Math.random() - 0.5) * 6, vy: Math.random() * 6, life: 0.6 + Math.random() * 0.5, c });
  }

  const KEYS: Record<string, Dir> = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
  function key(e: KeyboardEvent) {
    if ((e.target as HTMLElement).closest('input, select, textarea')) return;
    if (KEYS[e.code]) { e.preventDefault(); if (!e.repeat) move(KEYS[e.code], e.timeStamp); return; }
    if (e.code === 'Enter' && phase === 'play' && staked) { e.preventDefault(); if (!e.repeat) cash(e.timeStamp); return; }
    if ((e.code === 'Space' || e.code === 'Enter') && phase === 'dead' && deadT > 0.6) { e.preventDefault(); again(); }
    else if (e.code === 'Space') e.preventDefault();
  }
  let touch: { x: number; y: number } | null = null;
  function pdown(e: PointerEvent) { touch = { x: e.clientX, y: e.clientY }; }
  function pup(e: PointerEvent) {
    if (!touch) return;
    const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
    touch = null;
    if (phase === 'dead') { if (deadT > 0.6) again(); return; }
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return move('up'); // tap = hop forward
    move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
  }
  let coarse = $state(false);

  // ---------- loop ----------
  let canvas: HTMLCanvasElement;
  let wrap = $state<HTMLDivElement>()!;
  let W = $state(640), H = $state(720);
  let fit = () => {};
  $effect(() => { void fs.on; requestAnimationFrame(() => fit()); });
  let raf = 0, last = performance.now(), clock = 0, warnTick = 0;
  onMount(() => {
    coarse = matchMedia('(pointer: coarse)').matches;
    prepare();
    fit = () => {
      // full screen: as big as the screen allows, keeping the shape
      if (fs.on) { const h = innerHeight - 24; W = Math.round(Math.min(wrap.clientWidth - 24, h / 1.15)); H = Math.round(Math.min(W * 1.15, h)); return; }
      W = Math.min(wrap.clientWidth, 760);
      const top = wrap.getBoundingClientRect().top + scrollY;
      H = Math.round(Math.max(340, Math.min(W * 1.15, innerHeight - top - (coarse ? 150 : 20))));
    };
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    fit();
    raf = requestAnimationFrame(loop);
    return () => ro.disconnect();
  });
  onDestroy(() => { alive = false; cancelAnimationFrame(raf); });

  function loop(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    clock += dt;
    art.clock = clock;
    const rows = Math.ceil(H / (W / COLS)) + 2;
    // the logic runs in fixed ticks; dt below is only for looks and sounds
    const alpha = stepper.run(now);
    art.alpha = alpha;
    cam = run.prev.cam + (run.cam - run.prev.cam) * alpha;
    if (run.phase === 'play') {
      // train warnings for rails on screen
      warnTick -= dt;
      if (warnTick <= 0) {
        for (let r = Math.floor(cam); r < cam + rows; r++) {
          const l = run.w.lanes[r];
          if (l && warning(l) && !l.train) { sfx('tick'); warnTick = 0.28; break; }
        }
      }
    }
    if (phase === 'dead') deadT += dt;
    shake = Math.max(0, shake - dt);
    for (const b of bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy -= 12 * dt; b.life -= dt; }
    bits = bits.filter((b) => b.life > 0);
    draw(rows);
    raf = requestAnimationFrame(loop);
  }

  // ---------- drawing: oblique voxel look ----------
  function draw(rows: number) {
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const dpr = devicePixelRatio || 1, C = W / COLS;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sx = shake > 0 ? (Math.random() - 0.5) * shake * 18 : 0, sy = shake > 0 ? (Math.random() - 0.5) * shake * 18 : 0;
    ctx.translate(sx, sy);
    if (starting && phase === 'ready') { ctx.fillStyle = '#6fbf4a'; ctx.fillRect(-20, -20, W + 40, H + 40); ctx.setTransform(1, 0, 0, 1, 0, 0); return; } // seed not here yet: neutral, not a world that would change
    const Y = (row: number) => H - (row - cam + 1) * C; // top of a row's footprint
    const lo = Math.floor(cam) - 2, hi = Math.floor(cam) + rows;
    // ground
    for (let r = hi; r >= lo; r--) {
      const l = run.w.lanes[r], y = Y(r);
      if (!l) { ctx.fillStyle = '#6fbf4a'; ctx.fillRect(0, y, W, C + 1); continue; }
      drawGround(ctx, l, r, y, W, C, run.w.lanes[r + 1]?.type === 'road');
    }
    // objects, far rows first so nearer things overlap them; the duck is drawn with its row
    // duck: lerp from the last tick, but not across a new row or a new hop
    const pv = run.prev, a = art.alpha, smooth = pv.row === run.row && run.hop >= pv.hop;
    const hop = smooth ? pv.hop + (run.hop - pv.hop) * a : run.hop;
    const cur = run.fromX + (run.x - run.fromX) * run.hop, old = pv.fromX + (pv.x - pv.fromX) * pv.hop;
    const vx = smooth ? old + (cur - old) * a : cur;
    const vrow = run.fromRow + (run.row - run.fromRow) * hop;
    for (let r = hi; r >= lo; r--) {
      const l = run.w.lanes[r];
      if (!l) continue;
      const y = Y(r);
      // your record from earlier runs: a dashed golden line with a trophy coin
      if (runBest > 0 && r === runBest + 2) drawRecord(ctx, y, C, recordPaid);
      drawRow(ctx, l, r, y, C);
      if (Math.round(vrow) === r) drawDuck(ctx, vx, vrow, hop, C, Y);
    }
    for (const b of bits) { ctx.globalAlpha = Math.max(0, b.life * 1.6); ctx.fillStyle = b.c; ctx.fillRect(b.x * C - 3, Y(b.y) - 3, 6, 6); }
    ctx.globalAlpha = 1;
    // the edge that swallows you: a darkening band at the bottom
    const g = ctx.createLinearGradient(0, H - C * 1.4, 0, H);
    g.addColorStop(0, 'rgba(10,8,20,0)'); g.addColorStop(1, 'rgba(10,8,20,.55)');
    ctx.fillStyle = g; ctx.fillRect(0, H - C * 1.4, W, C * 1.4);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  function drawRecord(ctx: CanvasRenderingContext2D, y: number, C: number, taken: boolean) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,214,90,.9)'; ctx.lineWidth = Math.max(2, C * 0.06); ctx.setLineDash([C * 0.3, C * 0.2]);
    ctx.beginPath(); ctx.moveTo(0, y + C); ctx.lineTo(W, y + C); ctx.stroke();
    ctx.setLineDash([]);
    const tx = C * 0.15, ty = y + C * 0.55;
    ctx.fillStyle = 'rgba(20,16,4,.6)'; ctx.beginPath(); ctx.roundRect(tx, ty - C * 0.3, C * 2.4, C * 0.5, C * 0.25); ctx.fill();
    ctx.fillStyle = '#ffd23f'; ctx.font = `700 ${Math.round(C * 0.28)}px Geist Mono Variable, monospace`; ctx.textAlign = 'left';
    ctx.fillText(L('Rekord ', 'Best ') + runBest, tx + C * 0.18, ty + C * 0.05);
    if (!taken) coinShape(ctx, W / 2, y + C * 0.5 + Math.sin(clock * 3) * C * 0.05, C * 0.6, 1);
    ctx.restore();
  }
  function drawDuck(ctx: CanvasRenderingContext2D, vx: number, vrow: number, hop: number, C: number, Y: (r: number) => number) {
    const cx = vx * C + C / 2, base = Y(vrow) + C * 0.8;
    const lift = hop < 1 ? Math.sin(hop * Math.PI) * C * 0.4 : 0;
    let sxk = 1, syk = 1, alpha = 1;
    if (phase === 'dead') {
      if (cause === 'car' || cause === 'train') { syk = 0.25; sxk = 1.5; }
      if (cause === 'water') { alpha = Math.max(0, 1 - deadT * 1.6); syk = Math.max(0.2, 1 - deadT); }
      if (cause === 'eagle') { alpha = Math.max(0, 1 - deadT * 1.2); }
    } else if (hop < 1) { syk = 1 + Math.sin(hop * Math.PI) * 0.12; sxk = 1 - Math.sin(hop * Math.PI) * 0.08; }
    // a soft contact shadow under the feet that shrinks while airborne
    const air = hop < 1 ? Math.sin(hop * Math.PI) : 0;
    ctx.fillStyle = `rgba(0,0,0,${0.32 - air * 0.14})`;
    ctx.beginPath(); ctx.ellipse(cx, base - C * 0.06, C * 0.2 * (1 - air * 0.35), C * 0.07 * (1 - air * 0.35), 0, 0, 7); ctx.fill();
    // squash and stretch around the feet
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, base - lift); ctx.scale(sxk, syk); ctx.translate(-cx, -base);
    paintDuck(ctx, cx, base, C, run.face);
    ctx.restore();
  }

  const isDaily = daily('crossy');
  if (import.meta.env.DEV) (window as any).__cr = { jump(r: number) { ensure(run.w, r + 40); run.row = run.fromRow = r; run.cam = run.camMin = r - 3; for (const l of run.w.lanes) if (l.type === 'rail') l.t = 1; }, world: () => run.w };
</script>

<svelte:window onkeydown={key} />

<section class="wrap page">
  <header class="head">
    <div>
      <p class="eyebrow">Arcade · {t('cr.eyebrow')}{#if isDaily}<span class="daily">{t('daily.badge')}</span>{/if}</p>
      <h1>Retro Crossy Run</h1>
    </div>
    <div class="tools">
      <div class="score"><span class="eyebrow">{t('cr.score')}</span><strong class="mono">{score}</strong></div>
      <div class="score"><span class="eyebrow">{t('sn.best')}</span><strong class="mono">{best}</strong></div>
      <RankBadge board="crossy" />
      <HowTo id="crossy" />
    </div>
  </header>

  <!-- stake bar: choose before the run, cash out during it -->
  <div class="bar">
    {#if phase === 'play' && staked}
      <span class="m"><span class="eyebrow">×</span><strong class="mono">{mult.toFixed(2)}</strong></span>
      <span class="m"><span class="eyebrow">{t('cr.next')}</span><strong class="mono">{BONUS_EVERY - (score % BONUS_EVERY)}</strong></span>
      <button class="btn primary cash" onclick={() => cash()}>{t('a.cashout')} <span class="mono">{fmt(Math.round(staked * mult * 100) / 100)}</span>{#if !coarse}<kbd>Enter</kbd>{/if}</button>
    {:else if phase !== 'play'}
      <span class="lbl">{t('a.bet')}</span>
      <div class="amts" role="radiogroup">
        {#each [MIN_STAKE, 50, 100, 250, MAX_STAKE] as a}<button class:on={betAmt === a} disabled={a > wallet.balance} onclick={() => (betAmt = a)}>{a}</button>{/each}
      </div>
      <span class="hint">{wallet.balance < MIN_STAKE ? t('notEnough') : skillRoom() <= 0 ? L('Stundenlimit erreicht: nur Einsatz zurück', 'Hourly limit reached: stake back only') : t('cr.stakeHint')}</span>
    {/if}
  </div>

  <div class="stage" class:full={fs.on} bind:this={wrap}>
    <span class="fsb"><FullscreenButton target={wrap} /></span>
    {#if fs.on}
      <!-- full screen only the stage is shown: steps and cash-out live in here (siblings of .screen, so they never start a hop) -->
      <span class="fshud mono" aria-hidden="true">{score}</span>
      {#if phase === 'play' && staked}
        <button class="btn primary cash fscash" onclick={() => cash()}>{t('a.cashout')} <span class="mono">{fmt(Math.round(staked * mult * 100) / 100)}</span> <span class="mono x">×{mult.toFixed(2)}</span></button>
      {/if}
    {/if}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="screen" style="width:{W}px; height:{H}px" onpointerdown={pdown} onpointerup={pup}>
      <canvas bind:this={canvas} style="width:{W}px; height:{H}px"></canvas>
      {#if flash}{#key flash.id}<span class="flash mono" class:big={flash.big} in:fly={{ y: 16, duration: 260 }}>{flash.text}</span>{/key}{/if}
      {#if phase === 'ready'}
        <div class="overlay soft" in:fly={{ y: 10, duration: 250 }}>
          <strong>{t('cr.ready')}</strong>
          <span>{starting ? '…' : coarse ? t('cr.touch') : t('cr.keys')}</span>
        </div>
      {:else if phase === 'dead'}
        <div class="overlay" in:fly={{ y: 10, duration: 300, delay: 250 }}>
          <span class="eyebrow light">{t(('cr.' + cause) as any)}</span>
          <strong class="mono big">{score}</strong>
          {#if staked && cause !== 'cash'}<span class="mono minus">−{fmt(staked)}</span>{/if}
          {#if reward}<span class="mono plus" in:pop={{ delay: 400 }}>+{fmt(reward)} Credits{#if cause === 'cash'} · ×{mult.toFixed(2)}{/if}</span>{/if}
          <RankNote res={rres} record={rec} />
          <span>{coarse ? t('cr.again.touch') : t('cr.again')}</span>
        </div>
      {/if}
    </div>
    {#if coarse}
      <div class="pad">
        <button aria-label="up" onclick={() => move('up')}>▲</button>
        <button aria-label="left" onclick={() => move('left')}>◀</button>
        <button aria-label="down" onclick={() => move('down')}>▼</button>
        <button aria-label="right" onclick={() => move('right')}>▶</button>
      </div>
    {/if}
  </div>
</section>

<style>
  .page { padding-bottom: 60px; }
  .head { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 12px; padding: 22px 0 14px; }
  h1 { margin: 6px 0 0; font-size: clamp(2rem, 4.6vw, 3.2rem); letter-spacing: -0.04em; line-height: 0.95; }
  .daily { margin-left: 10px; padding: 3px 8px; border-radius: 999px; background: var(--gold); color: #1d1505; letter-spacing: 0.06em; }
  .tools { display: flex; align-items: center; gap: 14px; }
  .score { display: grid; gap: 2px; justify-items: end; }
  .score strong { font-size: 1.4rem; }
  .stage { position: relative; display: grid; justify-items: center; gap: 12px; }
  .stage.full { place-content: center; background: radial-gradient(ellipse at 50% 30%, #1d3a2a, #07120c 80%); }
  .fsb { position: absolute; top: 10px; right: 10px; z-index: 5; }
  .fshud { position: absolute; top: 10px; left: 14px; z-index: 5; pointer-events: none; font-size: clamp(2rem, 8vw, 3.4rem); font-weight: 800; line-height: 1; color: #fff; letter-spacing: -0.02em; text-shadow: 0 3px 0 rgba(0,0,0,.45), 0 0 14px rgba(0,0,0,.5); }
  .fscash { position: absolute; top: 10px; right: 62px; z-index: 5; min-height: 40px; padding: 0 12px; gap: 8px; font-size: 0.85rem; }
  .fscash .x { opacity: 0.7; font-size: 0.75rem; }
  .stage:not(.full) .fsb { right: max(10px, calc(50% - 380px + 10px)); }
  .screen { position: relative; border-radius: 24px; overflow: hidden; box-shadow: 0 0 0 1px var(--line-2), 0 40px 80px -30px rgba(0,0,0,.7); touch-action: none; user-select: none; }
  canvas { display: block; }
  .overlay { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 8px; text-align: center; color: #fff; background: rgba(12, 10, 24, 0.55); backdrop-filter: blur(3px); padding: 20px; }
  .overlay.soft { backdrop-filter: none; background: linear-gradient(transparent 40%, rgba(12,10,24,.6)); place-content: end center; padding-bottom: 12%; }
  .overlay strong { font-size: clamp(1.4rem, 4vw, 2.2rem); letter-spacing: -0.03em; text-shadow: 0 2px 0 rgba(0,0,0,.3); }
  .overlay .big { font-size: clamp(3rem, 10vw, 5rem); }
  .overlay span { color: rgba(255,255,255,.85); }
  .eyebrow.light { color: #ffd23f; }
  .plus { color: #8ff0bf !important; font-size: 1.1rem; }
  .bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px 16px; min-height: 52px; margin: 0 auto 10px; max-width: 760px; }
  .amts { display: flex; gap: 4px; padding: 3px; border-radius: 999px; border: 1px solid var(--line-2); }
  .amts button { border: 0; background: none; min-width: 44px; height: 32px; border-radius: 999px; font: 500 0.8rem 'Geist Mono Variable', monospace; }
  .amts button.on { background: var(--text); color: var(--bg); }
  .amts button:disabled { opacity: 0.35; }
  .hint { font-size: 0.78rem; color: var(--muted); }
  .lbl { font-size: 0.88rem; }
  .m { display: grid; justify-items: center; gap: 2px; }
  .m strong { font-size: 1.2rem; }
  .cash { min-height: 46px; background: #2fbf71; color: #062a16; gap: 10px; }
  .cash kbd { font: 500 0.68rem 'Geist Mono Variable', monospace; opacity: 0.6; border: 1px solid rgba(0,0,0,.25); border-radius: 4px; padding: 0 4px; }
  .flash { position: absolute; left: 50%; top: 14%; translate: -50% 0; padding: 6px 14px; border-radius: 999px; background: #ffd23f; color: #3a2a06; font-weight: 700; pointer-events: none; animation: fl 1.4s forwards; box-shadow: 0 8px 20px rgba(0,0,0,.3); }
  .flash.big { top: 30%; font-size: 1.1rem; padding: 10px 20px; animation-duration: 2.6s; box-shadow: 0 0 0 3px rgba(255,255,255,.6), 0 12px 30px rgba(0,0,0,.35); }
  @keyframes fl { 70% { opacity: 1; } to { opacity: 0; transform: translateY(-14px); } }
  .minus { color: #ff9a9d !important; }
  .pad { display: grid; grid-template-columns: repeat(3, 68px); grid-template-rows: repeat(2, 58px); gap: 6px; }
  .pad button { border: 0; border-radius: 16px; background: var(--surface-2); color: var(--text); font-size: 1.2rem; touch-action: manipulation; }
  .pad button:active { background: var(--line-2); }
  .pad button:nth-child(1) { grid-column: 2; }
  .pad button:nth-child(2) { grid-column: 1; grid-row: 2; }
  .pad button:nth-child(3) { grid-column: 2; grid-row: 2; }
  .pad button:nth-child(4) { grid-column: 3; grid-row: 2; }
</style>
