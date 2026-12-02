// Fixed time step: game logic runs in ticks of 1/60 s, independent of the frame rate; graphics interpolate with alpha.
export const TICK_MS = 1000 / 60, TICK_S = 1 / 60;

/** Tick n (1-based) belongs to time t0 + n * TICK_MS; before it all inputs with at <= that time are handed over in order. */
export function fixedStep<I>(tick: (inputs: I[], n: number) => void, maxCatchUp = 3) {
  let t0: number | null = null, n = 0;
  let q: { at: number; input: I }[] = [];
  return {
    push(at: number, input: I) { q.push({ at, input }); },
    run(now: number): number {
      if (t0 === null) t0 = now;
      const due = Math.floor((now - t0) / TICK_MS) - n;
      if (due > maxCatchUp) t0 += (due - maxCatchUp) * TICK_MS; // too far behind: drop the rest
      for (let i = 0; i < maxCatchUp && now >= t0 + (n + 1) * TICK_MS; i++) {
        const time = t0 + (n + 1) * TICK_MS;
        const ins = q.filter((e) => e.at <= time);
        if (ins.length) q = q.filter((e) => e.at > time);
        n++;
        tick(ins.map((e) => e.input), n);
      }
      return Math.max(0, Math.min(1, (now - t0 - n * TICK_MS) / TICK_MS));
    },
    rebase(now: number) { t0 = now - n * TICK_MS; },
    get ticks() { return n; },
  };
}
