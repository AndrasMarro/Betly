<script lang="ts">
  import { onDestroy, onMount, type Snippet } from 'svelte';
  import { settings } from '../lib/state.svelte';
  import { sfx } from '../lib/sfx';

  // Full-screen crate stage: shake, pull the lid up (or press the button), lid opens slowly. Reel and reveal come in as children.
  let { id, color, show = true, onopened, children }: { id: string; color: string; show?: boolean; onopened: () => void; children?: Snippet } = $props();

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FR = 15;
  // loaded only when an opening starts
  const LIDS = import.meta.glob('../assets/crates/*-lid.webp', { query: '?url', import: 'default' }) as Record<string, () => Promise<string>>;

  let url = $state('');
  let stripImg: HTMLImageElement | null = null;
  let frame = $state(0);
  let st = $state<'idle' | 'drag' | 'run' | 'done'>('idle');
  let shake = $state(!still);
  let area = $state<HTMLDivElement>();
  let cvs = $state<HTMLCanvasElement>();
  let btn = $state<HTMLButtonElement>();
  let raf = 0, alive = true, back: HTMLElement | null = null, drawnIdx = -1;

  function drawFrame(idx: number) {
    if (!cvs || !stripImg || !stripImg.naturalWidth) return;
    const fw = stripImg.naturalWidth / 16, fh = stripImg.naturalHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round((area?.clientWidth || 640) * dpr));
    const h = Math.max(1, Math.round((w * 2) / 3));
    if (cvs.width !== w || cvs.height !== h) { cvs.width = w; cvs.height = h; drawnIdx = -1; }
    if (drawnIdx === idx) return;
    drawnIdx = idx;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(stripImg, idx * fw, 0, fw, fh, 0, 0, w, h);
  }

  onMount(() => {
    back = document.activeElement as HTMLElement | null;
    const o = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = setTimeout(() => (shake = false), 650);
    LIDS[`../assets/crates/${id}-lid.webp`]?.().then((u) => {
      const im = new Image();
      const ready = () => {
        if (!alive) return;
        stripImg = im; url = u;
        drawFrame(Math.round(frame));
        btn?.focus({ preventScroll: true });
      };
      im.onerror = () => { if (alive) finish(); };
      im.src = u;
      im.decode().then(ready, () => { im.onload = ready; if (im.complete) ready(); });
    });
    return () => { clearTimeout(t); document.body.style.overflow = o; };
  });
  onDestroy(() => { alive = false; cancelAnimationFrame(raf); back?.focus?.({ preventScroll: true }); });

  const out = (k: number) => 1 - Math.pow(1 - k, 3);
  const fastOut = (k: number) => 1 - Math.pow(1 - k, 2.4);
  function tween(to: number, ms: number, ease = out) {
    cancelAnimationFrame(raf);
    const from = frame, t0 = performance.now();
    return new Promise<void>((res) => {
      const f = (now: number) => {
        const k = Math.min(1, (now - t0) / ms);
        frame = from + (to - from) * ease(k);
        if (k < 1 && alive) raf = requestAnimationFrame(f); else res();
      };
      raf = requestAnimationFrame(f);
    });
  }
  function finish() {
    st = 'done'; frame = FR; sfx('whoosh');
    onopened();
  }
  async function openLid(ms: number) {
    if (st === 'run' || st === 'done') return;
    st = 'run'; sfx('rip');
    if (still) {
      for (const s of [5, 10, FR]) { frame = s; await new Promise((r) => setTimeout(r, 180)); if (!alive) return; }
    } else {
      await tween(FR, ms, fastOut);
      if (!alive) return;
    }
    finish();
  }

  let pid: number | null = null, y0 = 0, f0 = 0, lastStep = 0;
  function down(e: PointerEvent) {
    if (pid !== null || st !== 'idle' || !url || still || (e.pointerType === 'mouse' && e.button !== 0)) return;
    cancelAnimationFrame(raf);
    pid = e.pointerId; y0 = e.clientY; f0 = frame; lastStep = 0; st = 'drag';
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function mv(e: PointerEvent) {
    if (e.pointerId !== pid) return;
    const h = area?.clientHeight || 300;
    frame = Math.max(0, Math.min(FR, f0 + ((y0 - e.clientY) / (h * 0.6)) * FR));
    const s = Math.floor(frame / 3);
    if (s > lastStep) sfx('click');
    lastStep = s;
  }
  function up(e: PointerEvent) {
    if (e.pointerId !== pid) return;
    pid = null;
    if (e.type !== 'pointercancel' && frame / FR > 0.35) { st = 'idle'; openLid(650); return; }
    st = 'idle';
    tween(0, 350);
  }
  function key(e: KeyboardEvent) {
    if (!show || !url || st === 'run' || st === 'done') return;
    if ((e.key !== ' ' && e.key !== 'Enter') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.target as Element | null)?.closest?.('button,a,input,textarea,select')) return;
    e.preventDefault();
    openLid(850);
  }

  const idx = $derived(Math.min(FR, Math.max(0, Math.round(frame))));
  $effect(() => { if (url) drawFrame(idx); });
</script>

<svelte:window onkeydown={key} />

<div class="stage" role="dialog" aria-modal="true" aria-label={L('Kiste aufschliessen', 'Unlocking a crate')} style:--c={color}>
  <div class="beam" aria-hidden="true"></div>
  {#if show}
    <div class="crate" class:shake class:lit={st === 'done'}>
      <div class="light" style:opacity={0.18 + (frame / FR) * 0.82} aria-hidden="true"></div>
      <div class="floor" aria-hidden="true"></div>
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="frame" class:ready={!!url && !still && st !== 'run' && st !== 'done'} class:drag={st === 'drag'} bind:this={area} onpointerdown={down} onpointermove={mv} onpointerup={up} onpointercancel={up}>
        <canvas bind:this={cvs} aria-hidden="true"></canvas>
      </div>
      <span class="hint" style:opacity={frame < 0.5 && st === 'idle' && url && !still ? 1 : 0}>{L('Deckel nach oben ziehen', 'Pull the lid up')}</span>
    </div>
    <button class="btn primary" bind:this={btn} onclick={() => openLid(850)} disabled={!url || st === 'run' || st === 'done'}>{L('Öffnen', 'Open')} <kbd>{L('Leertaste', 'Space')}</kbd></button>
  {/if}
  {@render children?.()}
</div>

<style>
  .stage { position: fixed; inset: 0; z-index: 300; display: grid; align-content: center; justify-items: center; gap: 18px; padding: 16px; overflow-y: auto; color: #f4f2ee; user-select: none; -webkit-user-select: none;
    background: radial-gradient(ellipse 68% 58% at 50% 44%, color-mix(in srgb, var(--c) 20%, #171a26) 0%, #090b12 58%, #040508 100%); animation: fade .3s var(--ease-snap) both; }
  .beam { position: fixed; inset: 0; pointer-events: none; background: radial-gradient(ellipse 52% 55% at 50% -6%, color-mix(in srgb, var(--c) 22%, rgba(255, 240, 210, .2)), transparent 72%); }
  @keyframes fade { from { opacity: 0 } }
  .stage > :global(*) { max-width: 100%; position: relative; z-index: 1; }
  /* reel supplied by the page: darker stage window with a soft lit centre and a pulsing pointer */
  .stage :global(.window) { box-shadow: inset 0 0 0 1px #ffffff14, inset 0 0 60px rgba(0, 0, 0, .55), 0 0 80px -20px var(--c); background: radial-gradient(ellipse at 50% 50%, color-mix(in srgb, var(--c) 14%, #0b0c12), #07080c 80%); }
  .stage :global(.marker) { animation: pulse 1.1s ease-in-out infinite alternate; }
  @keyframes pulse { from { opacity: .75 } }
  .crate { position: relative; width: min(90vw, 640px); transition: transform .4s var(--spring-snappy); }
  .crate.lit { transform: scale(1.02); }
  .crate.shake { animation: shake .6s var(--ease-snap); }
  @keyframes shake { 15% { transform: rotate(-2deg) translateY(-2px) } 30% { transform: rotate(2deg) } 45% { transform: rotate(-1.6deg) translateY(-3px) } 60% { transform: rotate(1.2deg) } 75% { transform: rotate(-.8deg) } 90% { transform: scale(1.015) } }
  .frame { position: relative; width: 100%; aspect-ratio: 3 / 2; overflow: hidden; touch-action: none; }
  .frame.ready { cursor: grab; }
  .frame.drag { cursor: grabbing; }
  .frame canvas { width: 100%; height: 100%; display: block; pointer-events: none; }
  .floor { position: absolute; left: 16%; right: 16%; bottom: 6%; height: 34px; border-radius: 50%; pointer-events: none; background: radial-gradient(ellipse, rgba(0, 0, 0, .72), transparent 70%); filter: blur(6px); }
  .light { position: absolute; left: 50%; top: 38%; width: 88%; aspect-ratio: 1; translate: -50% -50%; border-radius: 50%; pointer-events: none; background: radial-gradient(circle, color-mix(in srgb, var(--c) 65%, #fff) 0%, color-mix(in srgb, var(--c) 25%, transparent) 40%, transparent 68%); mix-blend-mode: screen; transition: opacity .15s linear; }
  .crate.lit .light { animation: bloom .75s var(--ease-snap) both; }
  @keyframes bloom { from { transform: scale(.7) } to { transform: scale(1.3) } }
  .hint { display: block; text-align: center; margin-top: 6px; font-size: .78rem; font-weight: 650; letter-spacing: .12em; text-transform: uppercase; color: #ffffffcc; transition: opacity .25s var(--ease-snap); }
  .btn { min-height: 48px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
  .btn kbd { padding: 2px 7px; border-radius: 5px; font: 700 .68rem 'Geist Mono Variable', monospace; background: rgba(42, 24, 11, .18); color: inherit; border: 1px solid rgba(42, 24, 11, .2); }
  @media (hover: none) and (pointer: coarse) { .btn kbd { display: none; } }
  @media (prefers-reduced-motion: reduce) {
    .stage { animation: none; }
    .crate.shake, .crate.lit .light, .stage :global(.marker) { animation: none; }
    .hint, .crate { transition: none; }
  }
</style>
