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
  let frame = $state(0);
  let st = $state<'idle' | 'drag' | 'run' | 'done'>('idle');
  let shake = $state(!still);
  let area = $state<HTMLDivElement>();
  let btn = $state<HTMLButtonElement>();
  let raf = 0, alive = true, back: HTMLElement | null = null;

  onMount(() => {
    back = document.activeElement as HTMLElement | null;
    const o = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = setTimeout(() => (shake = false), 750);
    LIDS[`../assets/crates/${id}-lid.webp`]?.().then((u) => {
      const im = new Image();
      const ready = () => { if (alive) { url = u; btn?.focus({ preventScroll: true }); } };
      im.onerror = () => { if (alive) finish(); };
      im.src = u;
      // decode the 9600px strip off-screen so the first lid frame never stalls
      im.decode().then(ready, () => { im.onload = ready; if (im.complete) ready(); });
    });
    return () => { clearTimeout(t); document.body.style.overflow = o; };
  });
  onDestroy(() => { alive = false; cancelAnimationFrame(raf); back?.focus?.({ preventScroll: true }); });

  const out = (k: number) => 1 - Math.pow(1 - k, 3);
  const soft = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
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
      for (const s of [5, 10, FR]) { frame = s; await new Promise((r) => setTimeout(r, 250)); if (!alive) return; }
    } else {
      await tween(FR, ms, soft);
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
    if (e.type !== 'pointercancel' && frame / FR > 0.4) { st = 'idle'; openLid(1500); return; }
    st = 'idle';
    tween(0, 450);
  }

  const lo = $derived(Math.min(FR, Math.floor(frame)));
  const hi = $derived(Math.min(FR, lo + 1));
  const mix = $derived(still ? 0 : frame - lo);
  const tf = (n: number) => `translate3d(${(-n / 16) * 100}%, 0, 0)`;
</script>

<div class="stage" role="dialog" aria-modal="true" aria-label={L('Kiste aufschliessen', 'Unlocking a crate')} style:--c={color}>
  {#if show}
    <div class="crate" class:shake class:lit={st === 'done'}>
      <div class="floor" aria-hidden="true"></div>
      <div class="light" style:opacity={frame / FR} aria-hidden="true"></div>
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="frame" class:ready={!!url && !still && st !== 'run' && st !== 'done'} class:drag={st === 'drag'} bind:this={area} onpointerdown={down} onpointermove={mv} onpointerup={up} onpointercancel={up}>
        {#if url}
          <img src={url} alt="" draggable="false" style:transform={tf(lo)} />
          {#if mix > 0.01}<img src={url} alt="" draggable="false" style:transform={tf(hi)} style:opacity={mix} />{/if}
        {/if}
      </div>
      <span class="hint" style:opacity={frame < 0.5 && st === 'idle' && url && !still ? 1 : 0}>{L('Deckel nach oben ziehen', 'Pull the lid up')}</span>
    </div>
    <button class="btn" class:primary={still} bind:this={btn} onclick={() => openLid(2000)} disabled={!url || st === 'run' || st === 'done'}>{L('Öffnen', 'Open')}</button>
  {/if}
  {@render children?.()}
</div>

<style>
  .stage { position: fixed; inset: 0; z-index: 300; display: grid; align-content: center; justify-items: center; gap: 18px; padding: 16px; overflow-y: auto; color: #f4f2ee; user-select: none; -webkit-user-select: none;
    background: conic-gradient(from 180deg at 50% -8%, transparent 158deg, rgba(255, 255, 255, .09) 180deg, transparent 202deg), radial-gradient(ellipse at 50% 46%, color-mix(in srgb, var(--c) 26%, rgba(8, 9, 14, .86)) 0%, rgba(6, 7, 12, .9) 55%, rgba(3, 4, 7, .96) 100%), radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(0, 0, 0, .55) 100%); backdrop-filter: blur(8px) brightness(.7); animation: fade .35s var(--ease-snap) both; }
  @keyframes fade { from { opacity: 0 } }
  .stage > :global(*) { max-width: 100%; }
  /* reel supplied by the page: darker stage window with a soft lit centre and a pulsing pointer */
  .stage :global(.window) { box-shadow: inset 0 0 0 1px #ffffff14, inset 0 0 60px rgba(0, 0, 0, .55), 0 0 80px -20px var(--c); background: radial-gradient(ellipse at 50% 50%, color-mix(in srgb, var(--c) 14%, #0b0c12), #07080c 80%); }
  .stage :global(.marker) { animation: pulse 1.1s ease-in-out infinite alternate; }
  @keyframes pulse { from { opacity: .75 } }
  .crate { position: relative; width: min(90vw, 640px); }
  .crate.shake { animation: shake .7s var(--ease-snap); }
  @keyframes shake { 15% { transform: rotate(-2.5deg) translateY(-2px) } 30% { transform: rotate(2.5deg) } 45% { transform: rotate(-2deg) translateY(-3px) } 60% { transform: rotate(1.5deg) } 75% { transform: rotate(-1deg) } 90% { transform: scale(1.02) } }
  .frame { position: relative; width: 100%; aspect-ratio: 3 / 2; overflow: hidden; touch-action: none; -webkit-mask-image: radial-gradient(ellipse 50% 50% at 50% 50%, #000 70%, transparent 100%); mask-image: radial-gradient(ellipse 50% 50% at 50% 50%, #000 70%, transparent 100%); }
  .floor { position: absolute; left: 50%; top: 88%; width: 62%; height: 9%; translate: -48% 0; border-radius: 50%; pointer-events: none; background: radial-gradient(closest-side, rgba(0, 0, 0, .62), rgba(0, 0, 0, .28) 60%, transparent); filter: blur(6px); }
  .frame.ready { cursor: grab; }
  .frame.drag { cursor: grabbing; }
  .frame img { position: absolute; left: 0; top: 0; width: 1600%; max-width: none; height: 100%; pointer-events: none; will-change: transform, opacity; transform: translate3d(0, 0, 0); backface-visibility: hidden; }
  .light { position: absolute; left: 50%; top: 30%; width: 90%; aspect-ratio: 1; translate: -50% -50%; border-radius: 50%; pointer-events: none; background: radial-gradient(circle, color-mix(in srgb, var(--c) 80%, #fff) 0%, transparent 62%); mix-blend-mode: screen; }
  .crate.lit .light { animation: bloom .9s var(--ease-snap) both; }
  @keyframes bloom { from { transform: scale(.6) } to { transform: scale(1.35) } }
  .hint { display: block; text-align: center; margin-top: 6px; font-size: .78rem; font-weight: 650; letter-spacing: .12em; text-transform: uppercase; color: #ffffffcc; transition: opacity .25s var(--ease-snap); }
  .btn { min-height: 48px; display: inline-flex; align-items: center; justify-content: center; }
  .btn:not(.primary) { background: #ffffff14; color: #fff; border-color: #ffffff40; }
  @media (prefers-reduced-motion: reduce) {
    .stage { animation: none; }
    .crate.shake, .crate.lit .light, .stage :global(.marker) { animation: none; }
    .hint { transition: none; }
  }
</style>
