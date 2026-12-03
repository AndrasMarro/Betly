<script lang="ts">
  import { settings } from '../lib/state.svelte';
  import { CARD_ACH } from '../lib/cardSet1';
  const ART = Object.fromEntries(
    Object.entries(import.meta.glob('../assets/cards/tank-{hunter,fog}.webp', { eager: true, import: 'default' }))
      .map(([k, v]) => [k.split('/').pop()!.replace('.webp', ''), v as string])
  );
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  // play: shake, tear the top seal off, then the pouch drops away (timing is mirrored in Packs.svelte)
  // tear (0..1): the top seal peels off from the left, driven by PackOpening; tearing = finger is down (no easing);
  // fall = peeled strip flies off; drop = the empty pouch sinks away
  let { variant, price = '', width = 150, play = false, tilt = false, tear = 0, tearing = false, fall = false, drop = false }:
    { variant: 'basis' | 'sammler' | 'soon' | 'ach'; price?: string; width?: number; play?: boolean; tilt?: boolean; tear?: number; tearing?: boolean; fall?: boolean; drop?: boolean } = $props();

  const sam = $derived(variant === 'sammler'), soon = $derived(variant === 'soon'), ach = $derived(variant === 'ach');
  const img = $derived(ART[sam ? 'tank-fog' : 'tank-hunter']);
  const N = 24, TEAR = 15; // crimp teeth, tear line in %
  const zig = (y0: number, amp: number, n: number, rev = false) => {
    const pts = Array.from({ length: n + 1 }, (_, i) => `${(i / n * 100).toFixed(2)}% ${(y0 + (i % 2 ? 0 : amp)).toFixed(2)}%`);
    return rev ? pts.reverse() : pts;
  };
  const bodyClip = `polygon(${[...zig(TEAR, 0.8, N), ...zig(98.8, 0.8, N, true)].join(',')})`;
  const stripClip = `polygon(${[...zig(0, 0.8, N), ...zig(TEAR, 0.8, N, true)].join(',')})`;
  // soft, fibrous tear edge: fine deterministic wobble along the seam, fades in with the first bit of tear
  const edge = (t: number) => Array.from({ length: 41 }, (_, i) => {
    const y = i * 0.45, w = Math.sin(i * 2.3) * 0.55 + Math.sin(i * 5.1 + 1) * 0.35 + Math.sin(i * 11.7) * 0.15;
    return [Math.max(0, Math.min(100, t * 100 + w * Math.min(1, t * 25) * 1.1)), y] as const;
  });
  const keepRight = (t: number) => `polygon(${[...edge(t).map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`), `${(t * 100).toFixed(2)}% 100%`, '100% 100%', '100% 0'].join(',')})`;
  const keepLeft = (t: number) => `polygon(${['0 0', ...edge(t).map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`), `${(t * 100).toFixed(2)}% 100%`, '0 100%'].join(',')})`;
</script>

{#snippet face()}
  <div class="foil"></div>
  <div class="crimp top"></div><div class="crimp bot"></div>
  <div class="win"><i class="tape a"></i><i class="tape b"></i>{#if soon}<span class="q" aria-hidden="true">?</span>{:else if ach}<span class="q tro" aria-hidden="true">★</span>{:else}<img src={img} alt="" />{/if}</div>
  {#if price}<div class="price">{price}</div>{/if}
  <div class="label">
    <b>{soon ? '???' : ach ? L('Erfolge', 'Awards') : sam ? L('Sammler', 'Collector') : L('Basis', 'Basic')}</b>
    <small>{soon ? L('Kommt bald', 'Coming soon') : ach ? L('Exklusiv · nicht käuflich', 'Exclusive · not for sale') : `${L('Serie', 'Series')} 1 · ${L('Eröffnungsnacht', 'Opening Night')}`}</small>
    <em>{ach ? CARD_ACH.length : 5} {L('Karten', 'Cards')}</em>
  </div>
  <div class="gloss"></div>
{/snippet}

<div class="bp" class:sam class:soon class:ach class:play class:tilt style="--w:{width}px">
  <div class="layer body" class:drop style:clip-path={bodyClip}>{@render face()}</div>
  {#if tear > 0 || fall}
    <div class="cut" class:drag={tearing} style:clip-path={keepRight(tear)}><div class="layer" style:clip-path={stripClip}>{@render face()}</div></div>
    <div class="cut peel" class:drag={tearing} class:fall style:--rot="{(tear * 14).toFixed(1)}deg" style:clip-path={keepLeft(tear)}
      style:transform-origin="{(tear * 100).toFixed(2)}% {TEAR}%" style:transform="rotate({(tear * 14).toFixed(1)}deg) translateY(-{(tear * 3).toFixed(2)}cqw)"><div class="layer" style:clip-path={stripClip}>{@render face()}</div></div>
  {:else}
    <div class="layer strip" style:clip-path={stripClip}>{@render face()}</div>
  {/if}
</div>

<style>
  .bp { position: relative; width: var(--w); aspect-ratio: 2/3; container-type: inline-size; transition: transform .25s ease-out; filter: drop-shadow(0 2cqw 3cqw #0008);
    --f1: #8a9a4c; --f2: #4a5629; --f3: #232a16; --ink: #f4eecb; --acc: #e7d792; font-family: 'Trebuchet MS', system-ui, sans-serif; }
  .bp.soon { --f1: #2a2d33; --f2: #15171b; --f3: #08090b; --ink: #c9ced6; --acc: #8b93a0; filter: saturate(.4); }
  .soon .win { display: grid; place-items: center; border-color: #5b616b; background: repeating-linear-gradient(-45deg, #1b1d22 0 6cqw, #22252b 6cqw 12cqw); }
  .q { font: 900 40cqw/1 system-ui, sans-serif; color: #c9ced6; text-shadow: 0 0 6cqw #fff3, 1cqw 1cqw 0 #0008; }
  .bp.ach { --f1: #3b2a5c; --f2: #1a1030; --f3: #07040e; --ink: #ffe9a8; --acc: #f2c94c; }
  .ach .win { display: grid; place-items: center; border-color: #f2c94c; background: radial-gradient(circle at 50% 40%, #f2c94c33, #0000 70%), #120a22; }
  .q.tro { color: #f2c94c; text-shadow: 0 0 8cqw #f2c94c88, 1cqw 1cqw 0 #0008; }
  .bp.sam { --f1: #3a3326; --f2: #14110a; --f3: #050403; --ink: #f6dd93; --acc: #d8ad45; }
  .bp.tilt:hover { transform: perspective(700px) rotateY(-9deg) rotateX(5deg) translateY(-1.5%); }
  .layer { position: absolute; inset: 0; overflow: hidden; }
  .foil { position: absolute; inset: 0; background:
    repeating-linear-gradient(82deg, #fff0 0 3cqw, #ffffff12 3cqw 3.6cqw, #0000001a 3.6cqw 4.4cqw, #fff0 4.4cqw 7cqw),
    linear-gradient(160deg, var(--f1), var(--f2) 55%, var(--f3)); }
  .sam .foil { background:
    repeating-linear-gradient(82deg, #fff0 0 3cqw, #ffe9a010 3cqw 3.6cqw, #0000002a 3.6cqw 4.4cqw, #fff0 4.4cqw 7cqw),
    linear-gradient(160deg, var(--f1), var(--f2) 55%, var(--f3)); }
  .sam .foil::after { content: ''; position: absolute; inset: 3cqw; border: .7cqw solid #d8ad4588; border-radius: 3cqw; }
  .crimp { position: absolute; left: 0; right: 0; height: 10cqw; background: repeating-linear-gradient(90deg, #0003 0 1cqw, #fff2 1cqw 2cqw); box-shadow: inset 0 -1cqw 2cqw #0003; }
  .crimp.top { top: 0; } .crimp.bot { bottom: 0; transform: scaleY(-1); }
  .win { position: absolute; left: 13cqw; right: 13cqw; top: 25cqw; height: 62cqw; border: 2.4cqw solid #b98d55; border-radius: 2cqw; background: #222; box-shadow: 0 0 0 .7cqw #0006, inset 0 0 3cqw #000a; }
  .sam .win { border-color: #d8ad45; box-shadow: 0 0 0 .7cqw #000a, 0 0 4cqw #d8ad4555, inset 0 0 3cqw #000a; }
  .win img { width: 100%; height: 100%; object-fit: cover; display: block; border-radius: .5cqw; }
  .tape { position: absolute; width: 17cqw; height: 6cqw; background: #f0e2a8d0; border: .3cqw solid #0001; z-index: 2; }
  .tape.a { top: -4cqw; left: -7cqw; transform: rotate(-38deg); } .tape.b { bottom: -4cqw; right: -7cqw; transform: rotate(-38deg); }
  .sam .tape { background: #d8ad45cc; }
  .price { position: absolute; right: 4cqw; top: 76cqw; z-index: 3; min-width: 17cqw; padding: 3cqw 2.4cqw; border-radius: 999px; text-align: center; transform: rotate(8deg);
    background: #b8302a; color: #fff; font: 900 5.6cqw/1 'Courier New', monospace; border: .8cqw dashed #fff8; box-shadow: 0 1cqw 2cqw #0006; }
  .sam .price { background: #f6dd93; color: #1a1405; border-color: #1a140599; }
  .label { position: absolute; left: 6cqw; right: 6cqw; top: 93cqw; text-align: center; color: var(--ink); display: grid; gap: 1.4cqw; }
  .label b { font-size: 15cqw; font-weight: 900; letter-spacing: .03em; line-height: 1; text-transform: uppercase; text-shadow: .8cqw .8cqw 0 #0007; }
  .label small { font-size: 4.4cqw; letter-spacing: .14em; text-transform: uppercase; color: var(--acc); font-weight: 800; }
  .label em { font-style: normal; font-size: 3.8cqw; letter-spacing: .1em; text-transform: uppercase; opacity: .8; }
  .gloss { position: absolute; inset: 0; background: linear-gradient(108deg, #0000 28%, #ffffff30 40%, #ffffff0a 48%, #0000 56%, #ffffff18 70%, #0000 78%); pointer-events: none; mix-blend-mode: screen; }

  /* play */
  .bp.play { animation: shake .7s ease-in-out; }
  .bp.play .strip { animation: tear .8s .75s cubic-bezier(.4, 0, 1, 1) forwards; transform-origin: 0 100%; }
  .bp.play .body { animation: drop .6s 2s ease-in forwards; }
  @keyframes shake { 0%, 100% { transform: translateX(0) } 15% { transform: translateX(-3%) rotate(-3deg) } 35% { transform: translateX(3%) rotate(3deg) } 55% { transform: translateX(-2.4%) rotate(-2deg) } 75% { transform: translateX(2%) rotate(2deg) } }
  @keyframes tear { 30% { transform: rotate(-9deg) translateY(-3%) } to { transform: translate(60cqw, -50cqw) rotate(55deg); opacity: 0 } }
  @keyframes drop { to { transform: translateY(40cqw) scale(.9); opacity: 0 } }
  /* tear / opening */
  .cut { position: absolute; inset: 0; transition: clip-path .55s var(--spring-smooth), transform .55s var(--spring-smooth), transform-origin .55s var(--spring-smooth); }
  .cut.drag { transition: none; }
  .cut.peel.fall { animation: away .9s var(--spring-smooth) forwards; }
  @keyframes away { from { transform: rotate(var(--rot)) } 35% { transform: translate(14cqw, -12cqw) rotate(28deg); opacity: 1 } to { transform: translate(46cqw, 70cqw) rotate(110deg); opacity: 0 } }
  .body { transition: transform .7s var(--spring-smooth), opacity .5s var(--ease-snap); }
  .body.drop { transform: translateY(14cqw) scale(.94); opacity: 0; }
  @media (prefers-reduced-motion: reduce) {
    .cut, .body { transition: opacity .3s var(--ease-snap); }
    .cut.peel.fall { animation: none; opacity: 0; }
    .body.drop { transform: none; }
    .bp, .bp.play, .bp.play .strip, .bp.play .body { animation: none !important; transition: none; }
    .bp.tilt:hover { transform: none; }
  }
</style>
