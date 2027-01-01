/**
 * Seeded randomness. The whole island comes out of these functions, and rain
 * erosion blows the smallest difference up into another valley. So everything up
 * to the finished ground uses only operations that every JavaScript engine must
 * round the same way: + - * /, Math.sqrt and integer maths. No sin, exp or hypot.
 */

/** A small, fast generator (mulberry32). Returns numbers in [0, 1). */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hashes a grid cell to [0, 1). */
export function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 64 directions around a circle, made by turning (1, 0) a little at a time. */
export const GRAD_X = new Float64Array(64);
export const GRAD_Y = new Float64Array(64);
for (let i = 0, x = 1, y = 0; i < 64; i++) {
  GRAD_X[i] = x;
  GRAD_Y[i] = y;
  const nx = x * 0.9951847266721969 - y * 0.0980171403295606;
  y = x * 0.0980171403295606 + y * 0.9951847266721969;
  x = nx;
}

/** Gradient noise, roughly in [-1, 1], with continuous second derivatives. */
export function noise2(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const g = (cx: number, cy: number, dx: number, dy: number): number => {
    const i = (hash2(cx, cy, seed) * 64) | 0;
    return GRAD_X[i]! * dx + GRAD_Y[i]! * dy;
  };
  const a = g(xi, yi, fx, fy);
  const b = g(xi + 1, yi, fx - 1, fy);
  const c = g(xi, yi + 1, fx, fy - 1);
  const d = g(xi + 1, yi + 1, fx - 1, fy - 1);
  return (a + (b - a) * u + (c - a + (a - b - c + d) * u) * v) * 1.5;
}

/** Layered noise, roughly in [-1, 1]. Each octave is rotated to hide the grid. */
export function fbm2(x: number, y: number, seed: number, octaves: number, gain = 0.5): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise2(x, y, seed + o * 101);
    norm += amp;
    amp *= gain;
    const nx = x * 1.616 - y * 1.176;
    y = x * 1.176 + y * 1.616;
    x = nx;
  }
  return sum / norm;
}

/** Ridged noise in [0, 1], with sharp crests like a mountain chain. */
export function ridged2(x: number, y: number, seed: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let prev = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    let n = 1 - Math.abs(noise2(x, y, seed + o * 137));
    n *= n;
    sum += n * amp * prev;
    norm += amp;
    prev = n;
    amp *= 0.5;
    const nx = x * 1.616 - y * 1.176;
    y = x * 1.176 + y * 1.616;
    x = nx;
  }
  return sum / norm;
}

/** A number from 0 to 1 for anything that only has to look scattered. */
export const hash1 = (n: number): number => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};
