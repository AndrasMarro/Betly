// Deterministische Mathematik für Replays. Math.sin/cos/atan2/hypot/exp/pow liefern je nach Browser und Node unterschiedliche
// letzte Bits (gemessen: Chrome, Firefox, Node 22); + - * / und Math.sqrt sind nach IEEE 754 überall bitgleich. Alles hier ist
// daher nur aus diesen Operationen gebaut (Range-Reduktion + Taylor-Reihe, feste Koeffizienten aus Divisionen), ohne Math.sin & Co.
// und ohne FMA. Genauigkeit rund 1e-15 für |Winkel| bis 1e4, geprüft in tests/engine.test.ts.

const PI = 3.141592653589793, HALF_PI = 1.5707963267948966;
// pi/2 in drei Stücken zu je 33 Bit (fdlibm): k * Stück ist für k < 2^20 exakt, die Reduktion verliert kaum etwas.
const P1 = 1.57079632673412561417e+00, P2 = 6.07710050630396597660e-11, P3 = 2.02226624871116645580e-21, P3T = 8.47842766036889956997e-32;

// Taylor-Koeffizienten (-1)^n / (2n+1)! für sin und (-1)^n / (2n)! für cos, nur aus Divisionen.
const SIN_C: number[] = [], COS_C: number[] = [];
{
  let f = 1;
  for (let n = 0; n < 14; n++) {
    if (n) f /= (2 * n) * (2 * n + 1);
    SIN_C.push(n % 2 ? -f : f);
  }
  f = 1;
  for (let n = 0; n < 14; n++) {
    if (n) f /= (2 * n - 1) * (2 * n);
    COS_C.push(n % 2 ? -f : f);
  }
}
const poly = (c: number[], z: number): number => { let s = 0; for (let i = c.length - 1; i >= 0; i--) s = s * z + c[i]; return s; };

/** Quadrant (0-3) und Rest r in [-pi/4, pi/4]: x = k * pi/2 + r. */
function reduce(x: number): [number, number] {
  const k = Math.round(x / HALF_PI);
  const r = (((x - k * P1) - k * P2) - k * P3) - k * P3T;
  return [((k % 4) + 4) % 4, r];
}
const sinT = (r: number) => r * poly(SIN_C, r * r), cosT = (r: number) => poly(COS_C, r * r);

export function sin(x: number): number {
  if (!Number.isFinite(x)) return NaN;
  const [q, r] = reduce(x);
  return q === 0 ? sinT(r) : q === 1 ? cosT(r) : q === 2 ? -sinT(r) : -cosT(r);
}
export function cos(x: number): number {
  if (!Number.isFinite(x)) return NaN;
  const [q, r] = reduce(x);
  return q === 0 ? cosT(r) : q === 1 ? -sinT(r) : q === 2 ? -cosT(r) : sinT(r);
}

const ATAN_C: number[] = [];
for (let n = 0; n < 12; n++) ATAN_C.push((n % 2 ? -1 : 1) / (2 * n + 1));
/** atan für t in [0, 1]: zweimal halbieren (atan t = 2 atan(t / (1 + sqrt(1 + t^2)))), dann Reihe. */
function atan01(t: number): number {
  t = t / (1 + Math.sqrt(1 + t * t));
  t = t / (1 + Math.sqrt(1 + t * t));
  return 4 * t * poly(ATAN_C, t * t);
}

export function atan2(y: number, x: number): number {
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  const ax = Math.abs(x), ay = Math.abs(y);
  if (ay === 0) return x < 0 || Object.is(x, -0) ? (Object.is(y, -0) ? -PI : PI) : y;
  if (ax === 0) return y < 0 ? -HALF_PI : HALF_PI;
  let a: number;
  if (ax === Infinity || ay === Infinity) a = ax === ay ? PI / 4 : ax > ay ? 0 : HALF_PI;
  else a = ax >= ay ? atan01(ay / ax) : HALF_PI - atan01(ax / ay);
  if (x < 0) a = PI - a;
  return y < 0 ? -a : a;
}

export const hypot = (x: number, y: number): number => Math.sqrt(x * x + y * y);
