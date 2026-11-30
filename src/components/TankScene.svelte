<script module lang="ts">
  let owner: object | null = null;
</script>

<script lang="ts">
  // A little looping film for the guide, played by the real game engine: each scene scripts the player's input.
  import { onDestroy, onMount } from 'svelte';
  import { newWorld, step, trace, T, AW, AH, type World, type Input } from '../games/tanks';
  import { drawStatic, drawWorld } from '../lib/tankDraw';
  import { createView, type View3D } from '../lib/tanks3d';
  let { n }: { n: number } = $props();
  const open = (rows: Record<number, string>) => Array.from({ length: 14 }, (_, y) => rows[y] ?? '....................');
  type Scene = { map: string[]; len: number; cx: number; start?: number; setup?: (w: World) => void; input: (t: number, w: World) => Partial<Input> };
  const aimAt = (w: World, x: number, y: number) => { const me = w.tanks.find((t) => t.pid === 'me')!; return Math.atan2(y - me.y, x - me.x); };
  let bank = 0;
  const SCENES: Scene[] = [
    { map: open({ 6: '...P................' }), len: 4, cx: 7, input: (t) => ({ mx: t < 1.4 ? 1 : t < 2.2 ? 0.2 : 1, my: t < 1.4 ? 0 : t < 2.2 ? -1 : 0.4, aim: Math.sin(t * 1.5) * 0.6 }) },
    { map: open({ 6: '...P........d.......' }), len: 3, cx: 8, input: (t, w) => ({ aim: aimAt(w, 12 * T + 20, 6 * T + 20), fire: t > 0.7 && t < 0.72 }) },
    { map: open({ 3: '........#...........', 4: '........#...........', 5: '........#...........', 6: '...P....#....d......', 7: '........#...........', 8: '........#...........', 9: '........#...........' }), len: 3.6, cx: 8.5,
      setup: (w) => { const me = w.tanks.find((t) => t.pid === 'me')!; for (let a = -Math.PI; a < Math.PI; a += 0.004) { const h = trace(w, me.x + Math.cos(a) * 24, me.y + Math.sin(a) * 24, a, 1, 1400, me.id); if (h && h.kind === 'dummy') { bank = a; break; } } },
      input: (t) => ({ aim: bank, fire: t > 0.6 && t < 0.62 }) },
    { map: open({ 4: '..........c.........', 5: '..........c.........', 6: '........P.c.........', 7: '..........c.........', 8: '..........c.........' }), len: 3.4, cx: 8,
      input: (t, w) => { if (w.mines[0] && w.mines[0].t < 8.8) w.mines[0].t = 8.8; return { mine: t > 0.3 && t < 0.32, mx: t > 0.4 && t < 1.6 ? -1 : 0, aim: Math.PI }; } },
    { map: open({ 6: '...P..........b.....' }), len: 3, cx: 8.5,
      setup: (w) => { w.tanks.find((t) => t.kind === 'rust')!.cool = 99; w.shells.push({ id: 9999, x: 14 * T - 10, y: 6 * T + 20, vx: -170, vy: 0, b: 0, owner: -9, team: 'e', rocket: false, age: 1 }); },
      input: (t) => ({ aim: 0, fire: t > 0.5 && t < 0.52 }) },
    { map: open({ 2: '....#.........#.....', 6: '..P.................', 9: '..........w.........', 10: '....#.........#.....' }), len: 6, start: 2, cx: 8,
      input: (t) => ({ aim: Math.sin(t) * 0.5, mx: 0, my: 0 }) },
    // the boss: a bigger tank that soaks up shot after shot (5 shells here, it has 6 hits)
    { map: open({ 6: '..P.......B.........' }), len: 5.4, cx: 6.5,
      setup: (w) => { const b = w.tanks.find((t) => t.kind === 'boss')!; b.mineCool = 99; },
      input: (t, w) => { const b = w.tanks.find((x) => x.kind === 'boss'); return { aim: b ? aimAt(w, b.x, b.y) : 0, fire: t > 0.6 && (t - 0.6) % 0.9 < 0.05 }; } },
  ];
  let cv: HTMLCanvasElement, host: HTMLDivElement, raf = 0, view: View3D | null = null, gone = false;
  const stat = document.createElement('canvas');
  // Only one film renders at a time (module-level owner), only while it is on screen (IntersectionObserver), at ~30 fps.
  // The WebGL context is made on first sight; after 3 s out of view (or on close) it is disposed and a still picture stays.
  const me = {};
  onMount(() => {
    const sc = SCENES[n];
    let w: World, t = 0, last = 0, lastDraw = 0, camY = 6.5 * T, sleepTimer = 0, making = false, vis = false, flatMode = false;
    let ctx: CanvasRenderingContext2D | null = null, W = 0, H = 0, k = 1, dpr = 1;
    const reset = () => {
      w = newWorld(0, ['me'], [], Math.random, sc.map);
      w.t = sc.start ?? 0;
      for (const e of w.tanks) if (e.team === 'e') e.cool = 99;
      sc.setup?.(w);
      if (ctx) { const c = stat.getContext('2d')!; c.setTransform(k * dpr, 0, 0, k * dpr, 0, 0); drawStatic(c, w); w.dirty = false; }
      t = 0;
    };
    const focus = () => ({ focus: { x: sc.cx * T, y: camY, w: 11 * T } });
    const frame = (ts: number) => {
      raf = requestAnimationFrame(frame);
      if (ts - lastDraw < 30) return; // ~30 fps
      lastDraw = ts;
      const dt = Math.min(0.05, (ts - (last || ts)) / 1000); last = ts;
      t += dt;
      const i = sc.input(t, w);
      step(w, dt, { me: { mx: 0, my: 0, aim: 0, fire: false, mine: false, ...i } });
      // the camera looks at the scene's middle and follows the player up and down
      const m = w.tanks.find((x) => x.pid === 'me');
      camY += ((m ? m.y : 6.5 * T) - camY) * 0.08;
      if (view) view.render(w, focus());
      else if (ctx) {
        if (w.dirty) { const c = stat.getContext('2d')!; c.setTransform(k * dpr, 0, 0, k * dpr, 0, 0); drawStatic(c, w); w.dirty = false; }
        const left = Math.max(0, Math.min(AW - W / k, sc.cx * T - W / k / 2)), top = Math.max(0, Math.min(AH - H / k, camY - H / k / 2));
        ctx.setTransform(k * dpr, 0, 0, k * dpr, -left * k * dpr, -top * k * dpr);
        drawWorld(ctx, w, stat);
      }
      if (t > sc.len) reset();
    };
    const wake = async () => {
      if (gone || !vis || raf) return;
      if (!view && !flatMode) {
        if (making) return;
        making = true;
        // the films use the same 3D diorama as the game (lite: cheaper); without WebGL they fall back to the drawings
        try { view = await createView(host, { lite: true }); } catch { view = null; flatMode = true; }
        making = false;
        if (gone) { view?.dispose(); view = null; return; }
        if (view) { cv.width = 1; cv.height = 1; } // clears an old still picture
        else {
          ctx = cv.getContext('2d')!; dpr = devicePixelRatio || 1;
          W = cv.clientWidth || host.clientWidth; H = cv.clientHeight || host.clientHeight; k = W / (11 * T);
          cv.width = W * dpr; cv.height = H * dpr; stat.width = AW * k * dpr; stat.height = AH * k * dpr;
        }
        if (!w) reset();
        if (!vis) { hide(); return; }
      }
      if (!w) reset();
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    const sleep = () => {
      if (!view) return;
      // keep a still picture: render once more and copy it before the context goes
      view.render(w, focus());
      const src = host.querySelector('canvas');
      if (src && src.width) { cv.width = src.width; cv.height = src.height; cv.getContext('2d')?.drawImage(src, 0, 0); }
      view.dispose(); view = null;
    };
    const hide = () => {
      cancelAnimationFrame(raf); raf = 0;
      if (owner === me) owner = null;
      clearTimeout(sleepTimer);
      sleepTimer = window.setTimeout(sleep, 3000);
    };
    const io = new IntersectionObserver((es) => {
      vis = es[es.length - 1].intersectionRatio >= 0.3;
      if (vis) {
        if (owner && owner !== me) return; // another film already runs
        owner = me; clearTimeout(sleepTimer); wake();
      } else hide();
    }, { threshold: [0, 0.3, 0.6, 1] });
    io.observe(host);
    cleanup = () => { io.disconnect(); clearTimeout(sleepTimer); if (owner === me) owner = null; };
  });
  let cleanup = () => {};
  onDestroy(() => { gone = true; cancelAnimationFrame(raf); cleanup(); view?.dispose(); view = null; });
</script>

<div bind:this={host} class="tscene"></div>
<canvas bind:this={cv} class="tscene flat"></canvas>

<style>
  .tscene { position: absolute; inset: 0; width: 100%; height: 100%; }
  .flat { pointer-events: none; }
</style>
