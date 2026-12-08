// Gemeinsames für die play()-Module: Ergebnisform und Prüfwert-Hash. Rein, kein DOM.
import type { Replay } from '../replay.ts';

export type Result = { score: number; ticks: number; hashes: [number, number][]; ok: boolean; reason?: string; feats?: string[]; kills?: number };

export const fail = (reason: string, ticks = 0, hashes: [number, number][] = []): Result => ({ score: 0, ticks, hashes, ok: false, reason });

/** FNV-1a über ganze Zahlen. */
export const hash = (a: number[]): number => {
  let h = 0x811c9dc5;
  for (const x of a) h = Math.imul(h ^ (x | 0), 0x01000193);
  return h >>> 0;
};

/** Sammelt den Prüfwert des Zustands bei jedem Tick aus `r.checks` und (mit `at(t, true)`) am Ende. */
export function tracker(r: Replay, state: () => number[]) {
  const want = new Set((r.checks ?? []).map((c) => c[0]));
  const hashes: [number, number][] = [];
  return {
    hashes,
    at(t: number, force = false) {
      if ((want.has(t) || force) && !hashes.some((h) => h[0] === t)) hashes.push([t, hash(state())]);
    },
  };
}
