// Replay: Eingabeprotokoll eines Laufs, deflate-komprimiert. Rein, kein DOM.
import type { BoardId } from './ranks';

export type Replay = { v: string; board: BoardId; seed: number; ticks: number; inputs: [tick: number, code: number][]; checks?: [tick: number, hash: number][] };

export const MAX_REPLAY = 1024 * 1024; // endless runs are long (about 48 KB per 5 minutes); same limit as the runs table (038)

async function pipe(b: Uint8Array, s: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const w = s.writable.getWriter();
  w.write(b as Uint8Array<ArrayBuffer>).catch(() => {});
  w.close().catch(() => {});
  const r = s.readable.getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    parts.push(value);
    n += value.length;
    if (n > MAX_REPLAY * 64) { await r.cancel(); throw new Error('replay: zu gross'); } // Schutz vor Deflate-Bomben
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export async function encode(r: Replay): Promise<Uint8Array> {
  const out = await pipe(new TextEncoder().encode(JSON.stringify(r)), new CompressionStream('deflate-raw'));
  if (out.length > MAX_REPLAY) throw new Error('replay: zu gross');
  return out;
}

const int = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;
const pairs = (a: unknown, max: number): boolean => {
  if (!Array.isArray(a)) return false;
  let last = 0;
  for (const p of a) {
    if (!Array.isArray(p) || p.length !== 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || !int(p[1]) || !int(p[0]) || p[0] < last || p[0] > max) return false;
    last = p[0];
  }
  return true;
};

export async function decode(b: Uint8Array): Promise<Replay> {
  if (b.length > MAX_REPLAY) throw new Error('replay: zu gross');
  const r = JSON.parse(new TextDecoder().decode(await pipe(b, new DecompressionStream('deflate-raw'))));
  if (!r || typeof r.v !== 'string' || typeof r.board !== 'string' || !int(r.seed) || !int(r.ticks) || !pairs(r.inputs, r.ticks)) throw new Error('replay: ungültig');
  if (r.checks !== undefined && !pairs(r.checks, r.ticks)) throw new Error('replay: ungültig');
  return r;
}

export function recorder(v: string, board: BoardId, seed: number) {
  const inputs: [number, number][] = [];
  return {
    push(tick: number, code: number): void {
      if (inputs.length && tick < inputs[inputs.length - 1][0]) throw new Error('replay: tick sinkt');
      inputs.push([tick, code]);
    },
    done(ticks: number): Replay { return { v, board, seed, ticks, inputs }; },
  };
}
