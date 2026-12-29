export const TAU = Math.PI * 2;
export const clamp = (x: number, lo = 0, hi = 1): number => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Moves `a` towards `b`, closing the gap at `rate` per second whatever the frame time. */
export const damp = (a: number, b: number, rate: number, dt: number): number =>
  b + (a - b) * Math.exp(-rate * dt);
/** Smooth minimum, `k` metres wide. */
export const smin = (a: number, b: number, k: number): number => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k);
  return lerp(b, a, h) - k * h * (1 - h);
};
/** Wraps an angle to (-PI, PI]. */
export const wrapAngle = (a: number): number => {
  const r = ((a % TAU) + TAU) % TAU;
  return r > Math.PI ? r - TAU : r;
};
/** Length of (x, y), rounded the same way everywhere, which Math.hypot is not. */
export const length2 = (x: number, y: number): number => Math.sqrt(x * x + y * y);
/** A bell curve of a squared distance, near exp(-d2), from exactly rounded steps. */
export const bell = (d2: number): number => {
  const b = 1 / (1 + d2 / 4);
  return b * b * b * b;
};
