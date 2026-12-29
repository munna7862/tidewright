import { clamp, lerp, smoothstep, TAU } from '../core/math.ts';
import { makeRng } from '../core/noise.ts';

/**
 * The sea as a sum of plain waves, in three sizes of square that repeat. The
 * graphics card adds them up into textures; the same list is added up here for
 * anything that floats, so what you see is what lifts you.
 */
export const WAVES_PER_BAND = 36;
export interface Band {
  /** Width of the repeating square, metres. */
  tile: number;
  /** Shortest and longest wave, metres. */
  min: number;
  max: number;
}
export const BANDS: readonly Band[] = [
  { tile: 260, min: 24, max: 105 },
  { tile: 58, min: 5.2, max: 24 },
  { tile: 11, min: 0.55, max: 5.2 },
];
const GRAVITY = 9.81;
/** How far crests lean together: more is sharper. */
export const CHOP = 1.15;

export interface WaveSet {
  /** kx, kz, height, phase for every wave, band after band. */
  data: Float32Array;
  /** Typical steepness of each band, for blurring far away. */
  steepness: [number, number, number];
}

/** `wind` in m/s blowing towards `angle` (0 is east, a quarter turn is south). */
export function makeWaves(wind: number, angle: number, seed = 41): WaveSet {
  const data = new Float32Array(BANDS.length * WAVES_PER_BAND * 4);
  const steepness: [number, number, number] = [0, 0, 0];
  const rng = makeRng(seed);
  // A fully grown sea after Pierson and Moskowitz, softened because the shelf is shallow.
  const peak = (0.855 * GRAVITY) / Math.max(wind, 2);
  BANDS.forEach((band, b) => {
    for (let i = 0; i < WAVES_PER_BAND; i++) {
      const t = (i + rng()) / WAVES_PER_BAND;
      const length = band.max * (band.min / band.max) ** t;
      const spread = (rng() + rng() + rng() - 1.5) * (b === 0 ? 0.85 : b === 1 ? 1.5 : 2.4);
      const k0 = TAU / length;
      // Whole numbers of waves per tile, so its edges meet.
      const nx = Math.round((k0 * Math.cos(angle + spread) * band.tile) / TAU);
      let nz = Math.round((k0 * Math.sin(angle + spread) * band.tile) / TAU);
      if (nx === 0 && nz === 0) nz = 1;
      const kx = (nx * TAU) / band.tile;
      const kz = (nz * TAU) / band.tile;
      const k = Math.hypot(kx, kz);
      const w = Math.sqrt(GRAVITY * k);
      const energy = ((0.0081 * GRAVITY * GRAVITY) / w ** 5) * Math.exp(-1.25 * (peak / w) ** 4);
      const dw = (w * Math.log(band.max / band.min)) / (2 * WAVES_PER_BAND);
      const height = Math.sqrt(2 * energy * dw) * 0.8;
      data.set([kx, kz, height, rng() * TAU], (b * WAVES_PER_BAND + i) * 4);
      steepness[b]! += (height * k) ** 2 / 2;
    }
    steepness[b] = Math.sqrt(steepness[b]!);
  });
  return { data, steepness };
}

/** Height of the open sea above its mean level, from the two larger bands. */
export function waveHeight(set: WaveSet, x: number, z: number, time: number): number {
  let px = x;
  let pz = z;
  let y = 0;
  // Crests also move sideways, so look for the water that ends up here.
  for (let pass = 0; pass < 3; pass++) {
    let dx = 0;
    let dz = 0;
    y = 0;
    for (let i = 0; i < 2 * WAVES_PER_BAND; i++) {
      const kx = set.data[i * 4]!;
      const kz = set.data[i * 4 + 1]!;
      const a = set.data[i * 4 + 2]!;
      const k = Math.sqrt(kx * kx + kz * kz);
      const p = kx * px + kz * pz - Math.sqrt(GRAVITY * k) * time + set.data[i * 4 + 3]!;
      const s = Math.sin(p) * a * CHOP;
      dx -= (kx / k) * s;
      dz -= (kz / k) * s;
      y += Math.cos(p) * a;
    }
    px = x - dx;
    pz = z - dz;
  }
  return y;
}

const fract = (v: number): number => v - Math.floor(v);
/** The same hash and noise as the shaders, for the few things both sides must agree on. */
function hash12(x: number, y: number): number {
  let a = fract(x * 0.1031);
  let b = fract(y * 0.1031);
  let c = a;
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d;
  b += d;
  c += d;
  return fract((a + b) * c);
}
function hash11(p: number): number {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
function vnoise(x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  let u = x - i;
  let v = y - j;
  u = u * u * u * (u * (u * 6 - 15) + 10);
  v = v * v * v * (v * (v * 6 - 15) + 10);
  return lerp(lerp(hash12(i, j), hash12(i + 1, j), u), lerp(hash12(i, j + 1), hash12(i + 1, j + 1), u), v);
}
function vfbm(x: number, y: number): number {
  let s = 0;
  let a = 0.5;
  for (let i = 0; i < 4; i++) {
    s += a * vnoise(x, y);
    [x, y] = [1.6 * x - 1.2 * y, 1.2 * x + 1.6 * y];
    a *= 0.5;
  }
  return s / 0.9375;
}

/** How far the tide moves the shoreline on a beach of this slope. */
export const tideShift = (tide: number, slope: number): number => clamp(tide / Math.max(slope, 0.045), -20, 20);

/** Height of the waves that turn to face the beach: `surfAt` in gfx/water.ts, number for number. */
export function surfHeight(x: number, z: number, shore: number, time: number, wind: number): number {
  if (shore > 75 || shore < -14) return 0;
  const vary = vfbm(x * 0.011 + time * 0.006, z * 0.011);
  const phase = shore / 13.5 + time * 0.155 + vary * 2.6;
  const n = Math.floor(phase);
  const f = phase - n;
  const set = 0.35 + 0.85 * hash11(n * 1.7 + 3) * (0.5 + vary);
  const rise = smoothstep(60, 14, shore) * smoothstep(-12, 1.5, shore);
  const crest = Math.exp(-(((f - 0.5) * 5.2) ** 2));
  return set * rise * (0.55 + 0.75 * wind) * (0.5 * crest - 0.1 * Math.sin(Math.PI * f) ** 2);
}
