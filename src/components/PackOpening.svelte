<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { settings, fmt } from '../lib/state.svelte';
  import { ALL_CARDS } from '../lib/cardSet1';
  import { toCard } from '../lib/cards.svelte';
  import { sfx, reveal } from '../lib/sfx';
  import BetlyCard from './BetlyCard.svelte';
  import BoosterPack from './BoosterPack.svelte';

  // Full-screen pack opening: tear the foil (drag), cards slide out as a stack, tap to turn them one by one.
  // The cards are already fixed by the server; everything here is show.
  let { drawn, variant, price = 0, canAgain = true, busy = false, onagain, onclose }: {
    drawn: { cards: string[]; isNew: boolean[] }; variant: 'basis' | 'sammler' | 'ach'; price?: number;
    canAgain?: boolean; busy?: boolean; onagain?: () => void; onclose: () => void;
  } = $props();

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const DEF = Object.fromEntries(ALL_CARDS.map((d) => [d.id, d]));
  const RAR = ['common', 'uncommon', 'holo', 'ultra', 'gold'];
  const RN: Record<string, [string, string]> = { common: ['Common', 'Common'], uncommon: ['Uncommon', 'Uncommon'], holo: ['Holo-Rare', 'Holo Rare'], ultra: ['Full-Art', 'Full Art'], gold: ['Gold / Secret', 'Gold / Secret'] };
  const RC: Record<string, string> = { common: '#b98d55', uncommon: '#4fa36b', holo: '#4da3ff', ultra: '#b06cff', gold: '#f0b429' };
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // svelte-ignore state_referenced_locally
  const N = drawn.cards.length; // 1..5 (achievement pack: one card)
  const mid = (N - 1) / 2;

  let iw = $state(typeof innerWidth === 'number' ? innerWidth : 400);
  let ih = $state(typeof innerHeight === 'number' ? innerHeight : 700);
  const lvl = (i: number) => RAR.indexOf(DEF[drawn.cards[i]].rarity);

  let phase = $state<'tear' | 'deal' | 'stack' | 'end'>('tear');
  let tear = $state(0), tearing = $state(false), fall = $state(false), drop = $state(false), opened = $state(false);
  let cur = $state(0);
  let ups = $state<boolean[]>(Array(N).fill(false));
  let pulse = $state(0), moving = $state(false), building = $state(-1), turning = false;
  let world: HTMLElement | undefined;
  let btn = $state<HTMLButtonElement>();

  // sizes (px)
  const pw = $derived(Math.max(120, Math.min(iw * 0.62, 260, (ih - 240) / 1.5)));
  const cw = $derived(Math.max(110, Math.min(iw * 0.7, 300, (ih - 310) / 1.4)));
  const ch = $derived(cw * 1.4);
  const cy = -28; // centre of pack and stack, relative to the screen centre
  const mw = $derived(Math.max(40, Math.min(64, (iw - 40) / 5.4)));
  const trayY = $derived(ih / 2 - 84 - mw * 0.7);
  const ew = $derived(Math.min(170, (iw - 24) / 3.2));
  const ew1 = $derived(N === 1 ? cw * 0.9 : ew); // end-row card width
  const step = $derived(N === 1 ? 0 : Math.min(ew * 1.08, (iw - 24 - ew) / (N - 1)));

  const timers: ReturnType<typeof setTimeout>[] = [];
  let alive = true;
  const later = (fn: () => void, ms: number) => { timers.push(setTimeout(() => alive && fn(), ms)); };
  onDestroy(() => { alive = false; timers.forEach(clearTimeout); cancelAnimationFrame(raf); cancelAnimationFrame(lraf); });
  onMount(() => {
    const o = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    btn?.focus({ preventScroll: true });
    return () => { document.body.style.overflow = o; };
  });
  const move = () => { moving = true; later(() => (moving = false), 1000); };

  // ---- tearing ----
  let pid: number | null = null, x0 = 0, px = 0, raf = 0, lraf = 0, target = 0, lastStep = 0;
  let samples: [number, number][] = [];
  // rubber band: the first bit of the drag is heavy, then the foil gives way
  const band = (raw: number) => { const r = Math.max(0, Math.min(1, raw)); return r < 0.12 ? r * 0.5 : 0.06 + (r - 0.12) * (0.94 / 0.88); };
  // the shown tear chases the finger (lerp per frame), so the foil follows smoothly instead of jumping
  function chase() {
    if (lraf) return;
    const f = () => {
      lraf = 0;
      if (pid === null) return;
      tear += (target - tear) * 0.22;
      if (Math.abs(target - tear) > 0.0008) lraf = requestAnimationFrame(f); else tear = target;
    };
    lraf = requestAnimationFrame(f);
  }
  function down(e: PointerEvent) {
    if (pid !== null || opened || still || (e.pointerType === 'mouse' && e.button !== 0)) return;
    pid = e.pointerId; x0 = px = e.clientX; samples = [[e.clientX, performance.now()]]; lastStep = 0; target = tear = 0; tearing = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function mv(e: PointerEvent) {
    if (e.pointerId !== pid) return;
    px = e.clientX;
    const t = performance.now();
    samples.push([px, t]);
    while (samples.length > 2 && t - samples[0][1] > 100) samples.shift();
    if (!raf) raf = requestAnimationFrame(() => { // one state write per frame
      raf = 0;
      if (pid === null) return;
      target = band((px - x0) / (pw * 0.9));
      chase();
      const s = Math.floor(target * 14);
      if (s > lastStep) sfx('rip');
      lastStep = s;
      if (target >= 0.88) { pid = null; cancelAnimationFrame(lraf); lraf = 0; finish(); } // pulled all the way: opens by itself
    });
  }
  function up(e: PointerEvent) {
    if (e.pointerId !== pid) return;
    pid = null; cancelAnimationFrame(raf); raf = 0; cancelAnimationFrame(lraf); lraf = 0;
    const [sx, st] = samples[0], v = (px - sx) / Math.max(1, performance.now() - st); // px per ms
    target = band((px - x0) / (pw * 0.9));
    if (Math.abs(px - x0) < 6) { tearing = false; tear = 0; openByButton(); } // plain tap tears it too
    else if (target >= 0.5 || (v > 0.6 && target > 0.08)) finish();
    else { tearing = false; tear = 0; } // springs back (CSS transition)
  }
  function finish() {
    if (opened) return;
    opened = true; tearing = false; tear = 1; sfx('rip');
    later(() => { fall = true; sfx('whoosh'); }, still ? 0 : 380);
    later(() => { drop = true; phase = 'deal'; move(); }, still ? 0 : 560);
    later(() => { phase = 'stack'; btn?.focus({ preventScroll: true }); }, still ? 0 : 1700);
  }
  function openByButton() { // keyboard / reduced motion
    if (opened) return;
    tearing = false; tear = 0.5; sfx('rip');
    later(() => { tear = 0.8; sfx('rip'); }, 90);
    later(finish, 180);
  }

  // ---- revealing ----
  function flip(charged = false) {
    if (turning) return;
    const l = lvl(cur);
    if (l >= 2 && !still && !charged) { // rare: glow and shiver first, then turn
      turning = true; building = cur; sfx('shuffle');
      later(() => { building = -1; turning = false; flip(true); }, 650);
      return;
    }
    turning = true; later(() => (turning = false), still ? 0 : 700);
    ups[cur] = true; move();
    if (l === 0) sfx('card'); else reveal(l);
    if (drawn.isNew[cur]) later(() => sfx('gem'), 380);
    if (l >= 3) {
      pulse++;
      if (!still && l === 4) world?.animate({ transform: ['scale(1)', 'scale(1.025)', 'scale(1)'] }, { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
  }
  function advance() {
    if (phase !== 'stack' || turning) return;
    if (!ups[cur]) return flip();
    if (cur >= N - 1) return end();
    cur++; move(); sfx('card');
  }
  function end() { ups.fill(true); cur = N; phase = 'end'; move(); }
  function revealAll() {
    if (phase !== 'stack' || turning) return;
    const best = Math.max(...drawn.cards.map((_, i) => lvl(i)));
    if (best >= 2) reveal(best); else sfx('shuffle');
    end();
  }
  let sx = 0, sy = 0, swiped = false;
  const stageDown = (e: PointerEvent) => { sx = e.clientX; sy = e.clientY; swiped = false; };
  function stageUp(e: PointerEvent) {
    if (phase !== 'stack' || (e.target as Element).closest('button,a')) return;
    if (Math.hypot(e.clientX - sx, e.clientY - sy) > 40) { swiped = true; advance(); }
  }
  function stageClick(e: MouseEvent) {
    if (phase !== 'stack' || (e.target as Element).closest('button,a')) return;
    if (swiped) { swiped = false; return; }
    advance();
  }

  // Space / Enter: open the pack, then reveal / next card. A focused button handles its own key, so nothing fires twice.
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape') { if (phase === 'end' || variant === 'ach') onclose(); return; }
    if ((e.key !== ' ' && e.key !== 'Enter') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.target as Element | null)?.closest?.('button,a,input,textarea,select')) return;
    if (phase === 'tear' || phase === 'deal') openByButton(); else if (phase === 'stack') advance(); else return;
    e.preventDefault();
  }

  // ---- positions ----
  const sg = (i: number) => (i % 2 ? 1 : -1);
  function place(i: number): { tf: string; z: number; o: number; k: 'in' | 'stack' | 'tray' | 'row' } {
    if (phase === 'tear') return { tf: `translate(0px, ${cy}px) scale(${(pw * 0.74 / cw).toFixed(3)})`, z: 5, o: 0, k: 'in' };
    if (phase === 'end') {
      const r = step < ew ? 2.2 : 0.6;
      return { tf: `translate(${((i - mid) * step).toFixed(1)}px, -8px) rotate(${((i - mid) * r).toFixed(2)}deg) scale(${(ew1 / cw).toFixed(3)})`, z: 10 + i, o: 1, k: 'row' };
    }
    if (i < cur) return { tf: `translate(${((i - mid) * (mw + 8)).toFixed(1)}px, ${trayY.toFixed(1)}px) scale(${(mw / cw).toFixed(3)})`, z: 10 + i, o: 1, k: 'tray' };
    const d = i - cur;
    return { tf: `translate(${sg(i) * d * 3}px, ${cy - d * 4}px) rotate(${sg(i) * d * 1.4}deg)`, z: d === 0 ? 40 : 30 - d, o: 1, k: 'stack' };
  }

  const nNew = $derived(drawn.isNew.filter(Boolean).length);
  const best = $derived(RAR[Math.max(...drawn.cards.map((_, i) => lvl(i)))]);
  const curRar = $derived(phase === 'stack' && ups[cur] ? DEF[drawn.cards[cur]].rarity : '');
  // deterministic scatter, no Math.random in markup
  const rnd = (n: number, m: number) => ((n * 7919 + m * 104729) % 1000) / 1000;
  const GOLD = ['#ffd24a', '#fff2b0', '#ffb81c', '#fff'];
  const DUST = Array.from({ length: 22 }, (_, i) => ({ x: rnd(i, 1) * 100, s: 1.5 + rnd(i, 2) * 2.5, dur: 9 + rnd(i, 3) * 10, dl: -rnd(i, 4) * 14, dx: (rnd(i, 5) - 0.5) * 80 }));
</script>

<svelte:window bind:innerWidth={iw} bind:innerHeight={ih} onkeydown={key} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="stage" role="dialog" tabindex="-1" aria-modal="true" aria-label={L('Pack öffnen', 'Opening a pack')} onpointerdown={stageDown} onpointerup={stageUp} onclick={stageClick}
  style="--cw:{cw}px;--ch:{ch}px;--pw:{pw}px">
  <div class="beam" aria-hidden="true"></div>
  {#if !still}<div class="dust" aria-hidden="true">{#each DUST as d}<i style="left:{d.x}%;--s:{d.s}px;--dur:{d.dur}s;--dl:{d.dl}s;--dx:{d.dx}px"></i>{/each}</div>{/if}
  {#if pulse > 0}{#key pulse}<div class="flash" class:gold={curRar === 'gold'} aria-hidden="true"></div>{/key}{/if}

  <div class="world" bind:this={world}>
    {#if phase === 'tear' || phase === 'deal'}
      <div class="pk" style="transform: translate(-50%, calc(-50% + {cy}px))">
        <div class="bob">
          <BoosterPack {variant} width={pw} {tear} {tearing} {fall} {drop} />
          {#if !opened && !still}
            <div class="zone" role="presentation" onpointerdown={down} onpointermove={mv} onpointerup={up} onpointercancel={up} onlostpointercapture={up}></div>
            <span class="tab" class:drag={tearing} style="transform: translateX({tear * pw}px)" aria-hidden="true">›</span>
            <span class="trail" style:opacity={tear > 0.03 ? 0 : 1} aria-hidden="true"><i>›</i><i>›</i><i>›</i></span>
            <span class="lbl" style:opacity={tear > 0.03 ? 0 : 1}>{L('Ziehen zum Öffnen', 'Pull to open')}</span>
          {/if}
        </div>
      </div>
      {#if fall}<div class="flare" aria-hidden="true"></div>{/if}
    {/if}

    {#if curRar && lvl(cur) >= 1}
      {#key cur}
        <div class="fxb r-{curRar}" style="transform: translate(-50%, calc(-50% + {cy}px))" aria-hidden="true">
          <div class="glow"></div>
          {#if !still && lvl(cur) >= 3}<div class="rays"></div>{/if}
          {#if !still && lvl(cur) === 4}<div class="rays crown"></div>{/if}
        </div>
        {#if !still && lvl(cur) >= 3}
          <div class="fxf" style="transform: translate(-50%, calc(-50% + {cy}px))" aria-hidden="true">
            {#each Array(lvl(cur) === 4 ? 36 : 14) as _, n}
              <i style="--a:{n * (lvl(cur) === 4 ? 10 : 25.7) + (n % 3) * 4}deg;--d:{cw * (0.55 + rnd(n, 7) * 0.7)}px;--t:{(n * 37) % 260}ms;--c:{lvl(cur) === 4 ? GOLD[n % 4] : '#e9d4ff'};--z:{4 + (n % 4) * 2}px"></i>
            {/each}
          </div>
        {/if}
      {/key}
    {/if}

    {#each drawn.cards as id, i}
      {@const p = place(i)}
      {@const l = lvl(i)}
      {@const charge = building === i || (phase === 'stack' && i === N - 1 && cur === N - 1 && !ups[N - 1] && l >= 2)}
      <div class="card {p.k}" class:up={ups[i]} class:moving
        style="transform:{p.tf};z-index:{p.z};opacity:{p.o};--rc:{RC[DEF[id].rarity]};transition-delay:{phase === 'deal' ? i * 70 : 0}ms">
        <div class="flip" class:charge>
          <span class="face back"><BetlyCard card={toCard(DEF[id])} back width={cw} strength={0} /></span>
          {#if i <= cur || phase === 'end'}
            <span class="face front">
              <BetlyCard card={toCard(DEF[id])} width={cw} strength={p.k === 'stack' ? 14 : 0} />
              {#if l >= 1 && ups[i]}<span class="sheen l{l}" aria-hidden="true"><i></i></span>{/if}
            </span>
          {/if}
        </div>
        {#if ups[i] && drawn.isNew[i]}<span class="new" style="--inv:{p.k === 'stack' ? 1 : (0.85 * cw / (p.k === 'row' ? ew1 : mw)).toFixed(2)}">{L('Neu', 'New')}</span>{/if}
      </div>
    {/each}
  </div>

  <div class="top">
    {#if phase === 'tear'}
      <span class="hint">{still ? L('Zum Öffnen drücken', 'Press to open') : L('Zieh die Lasche über die Naht', 'Drag the tab across the seam')}</span>
    {:else if phase === 'stack'}
      <span class="hint">{ups[cur] ? (cur === N - 1 ? L('Tippen zum Abschluss', 'Tap to finish') : L('Tippen für die nächste Karte', 'Tap for the next card')) : L('Tippen zum Aufdecken', 'Tap to reveal')} · <b class="mono">{cur + 1}/{N}</b></span>
    {:else if phase === 'end'}
      <div class="sum">
        <b>{nNew > 0 ? L(`${nNew} neu`, `${nNew} new`) : L('Nur Doppelte', 'Only duplicates')}</b>
        <span style="color:{RC[best]}">{L('Beste Karte', 'Best card')}: {L(RN[best][0], RN[best][1])}</span>
        {#if nNew === 0}<small>{L('Doppelte lassen sich im Album zerlegen.', 'Duplicates can be broken down in the album.')}</small>{/if}
      </div>
    {/if}
  </div>

  <div class="ctl">
    {#if phase === 'tear' || phase === 'deal'}
      <button class="btn" class:primary={still} bind:this={btn} onclick={openByButton} disabled={opened}>{L('Öffnen', 'Open')} <kbd>{L('Leertaste', 'Space')}</kbd></button>
    {:else if phase === 'stack'}
      <button class="btn primary" bind:this={btn} onclick={advance}>{ups[cur] ? L('Weiter', 'Next') : L('Aufdecken', 'Reveal')} <kbd>{L('Leertaste', 'Space')}</kbd></button>
      {#if N > 1}<button class="btn ghost" onclick={revealAll}>{L('Alle aufdecken', 'Reveal all')}</button>{/if}
    {:else}
      {#if variant !== 'ach' && onagain}<button class="btn primary" onclick={onagain} disabled={busy || !canAgain}>{L('Noch ein Pack', 'Another pack')} · {fmt(price)}</button>{/if}
      <a class="btn" href="#/album">{L('Zum Album', 'To album')}</a>
      <button class="btn" class:primary={variant === 'ach'} class:ghost={variant !== 'ach'} onclick={onclose}>{L('Fertig', 'Done')}</button>
    {/if}
  </div>
</div>

<style>
  .stage { position: fixed; inset: 0; z-index: 300; overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none; color: #fff;
    background: radial-gradient(ellipse at 50% 42%, #1b2030 0%, #0b0d14 62%, #040508 100%); animation: fade .5s var(--ease-snap) both; }
  @keyframes fade { from { opacity: 0 } }
  .beam { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(ellipse 55% 60% at 50% -8%, rgba(255, 238, 200, .3), rgba(255, 238, 200, 0) 72%); }
  .dust { position: absolute; inset: 0; pointer-events: none; }
  .dust i { position: absolute; bottom: -10px; width: var(--s); height: var(--s); border-radius: 50%; background: #ffe9b0; opacity: 0; animation: drift var(--dur) var(--dl) linear infinite; }
  @keyframes drift { 0% { transform: translate(0, 0); opacity: 0 } 10% { opacity: .55 } 85% { opacity: .35 } 100% { transform: translate(var(--dx), -105vh); opacity: 0 } }
  .flash { position: absolute; inset: 0; pointer-events: none; z-index: 60; background: radial-gradient(circle at 50% 46%, rgba(255, 255, 255, .55), rgba(255, 255, 255, 0) 65%); animation: flash .7s var(--ease-snap) both; }
  .flash.gold { background: radial-gradient(circle at 50% 46%, rgba(255, 226, 130, .75), rgba(255, 190, 40, .15) 55%, rgba(255, 190, 40, 0) 75%); }
  @keyframes flash { from { opacity: 1 } to { opacity: 0 } }

  .world { position: absolute; inset: 0; }
  .pk { position: absolute; left: 50%; top: 50%; z-index: 10; }
  .bob { position: relative; animation: bob 5s linear infinite; }
  @keyframes bob { 0%, 100% { transform: translateY(0) rotate(-.6deg) } 25% { transform: translateY(-6px) rotate(0) } 50% { transform: translateY(0) rotate(.6deg) } 75% { transform: translateY(6px) rotate(0) } }
  .zone { position: absolute; left: -14px; right: -14px; top: -20px; height: calc(var(--pw) * .225 + 34px); cursor: grab; touch-action: none; z-index: 5; }
  .zone:active { cursor: grabbing; }
  .tab { position: absolute; left: -10px; top: calc(var(--pw) * .225 - 15px); z-index: 6; width: 34px; height: 30px; border-radius: 9px; display: grid; place-items: center; pointer-events: none;
    background: linear-gradient(180deg, #fff, #d8dbe2); color: #20242c; font: 900 22px/1 system-ui; box-shadow: 0 3px 10px #0008; transition: transform .55s var(--spring-smooth); }
  .tab.drag { transition: none; }
  .trail { position: absolute; left: 30px; top: calc(var(--pw) * .225 - 10px); z-index: 6; display: flex; pointer-events: none; transition: opacity .25s var(--ease-snap); }
  .trail i { font: 900 20px/1 system-ui; font-style: normal; color: #fff; opacity: .2; animation: chev 1.5s linear infinite; }
  .trail i:nth-child(2) { animation-delay: .2s } .trail i:nth-child(3) { animation-delay: .4s }
  @keyframes chev { 0%, 100% { opacity: .15; transform: translateX(0) } 40% { opacity: 1; transform: translateX(5px) } 70% { opacity: .15; transform: translateX(8px) } }
  .lbl { position: absolute; left: 0; right: 0; top: -34px; text-align: center; font-size: .78rem; font-weight: 650; letter-spacing: .12em; text-transform: uppercase; color: #ffffffcc; pointer-events: none; transition: opacity .25s var(--ease-snap); white-space: nowrap; }
  .flare { position: absolute; left: 50%; top: 50%; width: calc(var(--pw) * 3); aspect-ratio: 1; margin: calc(var(--pw) * -1.5) 0 0 calc(var(--pw) * -1.5); z-index: 12; pointer-events: none;
    background: radial-gradient(circle, #fff 0, rgba(255, 244, 210, .85) 12%, rgba(255, 220, 140, 0) 60%); transform: translateY(-28px); animation: flare 1s var(--ease-snap) both; }
  @keyframes flare { from { opacity: 1; transform: translateY(-28px) scale(.3) } to { opacity: 0; transform: translateY(-28px) scale(1.4) } }

  .card { position: absolute; left: 50%; top: 50%; width: var(--cw); height: var(--ch); margin: calc(var(--ch) / -2) 0 0 calc(var(--cw) / -2); transition: transform .8s var(--spring-smooth), opacity .35s var(--ease-snap); }
  .card.moving { will-change: transform; }
  .card.in { pointer-events: none; }
  .card { perspective: 1200px; }
  .flip { position: relative; width: 100%; height: 100%; transform-style: preserve-3d; }
  .flip { will-change: transform; }
  /* turn: lift up, tip back over the top (rotateX), come back from above with a little settle */
  .card.up .flip { transform: rotateX(180deg); }
  .card.stack.up .flip { animation: arc 1.1s both; }
  @keyframes arc {
    0% { transform: translateY(0) scale(1) rotateX(0); animation-timing-function: cubic-bezier(.3, 0, .3, 1); }
    38% { transform: translateY(calc(var(--ch) * -.3)) scale(1.1) rotateX(100deg); animation-timing-function: cubic-bezier(.4, 0, .5, 1); }
    72% { transform: translateY(calc(var(--ch) * -.07)) scale(1.03) rotateX(187deg); animation-timing-function: ease-in-out; }
    87% { transform: translateY(calc(var(--ch) * .015)) scale(.995) rotateX(177deg); animation-timing-function: ease-in-out; }
    100% { transform: translateY(0) scale(1) rotateX(180deg); }
  }
  /* BetlyCard has its own 3D context: the hidden side is also switched off halfway through the turn */
  .face { position: absolute; inset: 0; backface-visibility: hidden; transition: visibility 0s .42s; display: block; }
  .face.front { transform: rotateX(180deg); visibility: hidden; }
  .card.up .back { visibility: hidden; }
  .card.up .front { visibility: visible; }
  .flip.charge { animation: shiver .09s linear infinite alternate; }
  .flip.charge::after { content: ''; position: absolute; inset: 0; border-radius: 4.5% / 3.2%; pointer-events: none; box-shadow: 0 0 36px 8px var(--rc), inset 0 0 30px 2px color-mix(in srgb, var(--rc) 55%, transparent); animation: charge .7s linear infinite alternate; }
  @keyframes shiver { from { transform: translate(-2px, 0) rotate(-.7deg) } to { transform: translate(2px, -1px) rotate(.7deg) } }
  @keyframes charge { from { opacity: .25 } to { opacity: 1 } }

  .sheen { position: absolute; inset: 0; overflow: hidden; border-radius: 4.5% / 3.2%; pointer-events: none; z-index: 4; mix-blend-mode: screen; }
  .sheen i { position: absolute; top: -10%; bottom: -10%; left: 0; width: 55%; transform: translateX(-130%) skewX(-18deg); }
  .sheen.l1 i { background: linear-gradient(90deg, #fff0, #ffffff55, #fff0); animation: sweep .9s .35s var(--ease-snap) both; }
  .sheen.l2 i, .sheen.l3 i { background: linear-gradient(90deg, #ff2d9500, #ff2d95aa, #ffd400aa, #2dff8aaa, #19c7ffaa, #8a4dffaa, #8a4dff00); animation: sweep 2.6s .3s var(--ease-snap) infinite; }
  .sheen.l4 i { background: linear-gradient(90deg, #ffd24a00, #fff2b0cc, #ffb81caa, #ffd24a00); animation: sweep 2.2s .3s var(--ease-snap) infinite; }
  @keyframes sweep { 0% { transform: translateX(-130%) skewX(-18deg) } 60%, 100% { transform: translateX(260%) skewX(-18deg) } }

  .new { position: absolute; top: -6px; right: -4px; z-index: 8; scale: var(--inv, 1); transform-origin: top right; background: #ffd24a; color: #1a1405; font-size: .68rem; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; padding: 2px 8px; border-radius: 999px; box-shadow: 0 2px 8px #0008; animation: stamp .4s .25s var(--spring-snappy) both; pointer-events: none; }
  @keyframes stamp { from { transform: scale(1.4); opacity: 0 } }

  /* effects behind / in front of the current card */
  .fxb, .fxf { position: absolute; left: 50%; top: 50%; width: 0; height: 0; pointer-events: none; }
  .fxb { z-index: 5; } .fxf { z-index: 45; }
  .fxb > * { position: absolute; left: 0; top: 0; translate: -50% -50%; }
  .glow { width: calc(var(--cw) * 1.9); height: calc(var(--ch) * 1.5); background: radial-gradient(closest-side, color-mix(in srgb, var(--rc, #fff) 55%, transparent), transparent); animation: glowin .9s var(--ease-snap) both; }
  .r-common { --rc: #b98d55; } .r-uncommon { --rc: #4fa36b; } .r-holo { --rc: #4da3ff; } .r-ultra { --rc: #b06cff; } .r-gold { --rc: #f0b429; }
  @keyframes glowin { from { opacity: 0; transform: scale(.6) } }
  .rays { width: calc(var(--cw) * 3); aspect-ratio: 1; border-radius: 50%; background: repeating-conic-gradient(from 0deg, color-mix(in srgb, var(--rc) 80%, #fff) 0 5deg, transparent 5deg 20deg);
    -webkit-mask: radial-gradient(circle, #000 18%, transparent 66%); mask: radial-gradient(circle, #000 18%, transparent 66%); opacity: .55; animation: rayin .9s var(--ease-snap) both, spin 18s linear infinite; }
  .rays.crown { width: calc(var(--cw) * 3.6); background: repeating-conic-gradient(from 7deg, #ffe38a 0 3deg, transparent 3deg 12deg); opacity: .45; animation: rayin 1.1s var(--ease-snap) both, spin 26s linear infinite reverse; }
  @keyframes rayin { from { opacity: 0 } }
  @keyframes spin { to { rotate: 360deg } }
  .fxf i { position: absolute; left: 0; top: 0; width: var(--z); height: var(--z); margin: calc(var(--z) / -2); border-radius: 1px; background: var(--c); box-shadow: 0 0 8px 1px var(--c); opacity: 0; animation: burst 1.5s var(--t) var(--ease-snap) both; }
  @keyframes burst { 0% { opacity: 1; transform: rotate(var(--a)) translateX(0) } 60% { opacity: 1 } 100% { opacity: 0; transform: rotate(var(--a)) translateX(var(--d)) rotate(calc(var(--a) * -1)) translateY(60px) } }

  .top { position: absolute; left: 0; right: 0; top: 0; padding: max(18px, env(safe-area-inset-top)) 16px 0; display: grid; justify-items: center; text-align: center; pointer-events: none; z-index: 70; }
  .hint { font-size: .85rem; color: #ffffffbb; letter-spacing: .04em; }
  .sum { display: grid; gap: 4px; animation: fade .5s var(--ease-snap) both; }
  .sum b { font-size: 1.35rem; } .sum span { font-weight: 650; } .sum small { color: #ffffffa0; }
  .ctl { position: absolute; left: 0; right: 0; bottom: 0; padding: 0 16px max(16px, env(safe-area-inset-bottom)); display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; z-index: 70; }
  .ctl .btn { min-height: 46px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; text-decoration: none; }
  .ctl .btn:not(.primary) { background: #ffffff14; color: #fff; border-color: #ffffff40; }
  .ctl kbd { padding: 2px 7px; border-radius: 5px; font: 700 .68rem 'Geist Mono Variable', monospace; background: rgba(255, 255, 255, .14); color: inherit; border: 1px solid rgba(255, 255, 255, .18); }
  .ctl .btn.primary kbd { background: rgba(42, 24, 11, .18); border-color: rgba(42, 24, 11, .2); }
  @media (hover: none) and (pointer: coarse) { .ctl kbd { display: none; } }

  @media (prefers-reduced-motion: reduce) {
    .stage, .sum { animation: none; }
    .card.stack.up .flip { animation: none; }
    .face { transition: none; }
    .bob, .flip.charge, .sheen i, .flash, .flare { animation: none !important; }
    .card, .face, .tab { transition: opacity .3s var(--ease-snap); }
    .new { animation: none; }
    .glow { animation: none; }
    .flash { opacity: 0; }
  }
  @media (max-width: 560px) { .ctl { gap: 8px; } .ctl .btn { flex: 1 1 auto; padding-inline: 14px; } }
</style>
