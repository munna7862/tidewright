import { clamp, lerp, smoothstep } from '../core/math.ts';
import { noise2 } from '../core/noise.ts';
import { nearestOnLine, resample, type Pt } from '../core/spline.ts';
import { HALF, STREAMS, TARN, WORLD_SIZE } from './layout.ts';
import type { River } from './terrain.ts';

/** Ground that has to stay as it was, because something was built there before the streams came. */
export interface Spot { x: number; z: number; r: number }

/** Where water drops: from `top` to `foot`, over an edge `half` wide to either side, towards (dx, dz). */
export interface Fall { x: number; z: number; dx: number; dz: number; top: number; foot: number; half: number }

export interface Stream extends River {
  id: string;
  half: number;
  falls: Fall[];
}

/** How far out the foot of a fall lies from its edge. */
export const lean = (drop: number): number => Math.max(1, drop * 0.11);

const SEED = 9137;
const REACH = 26;
/** Metres between two points of a stream's course. */
const STEP = 2;

/** A stream that would run through something built is not dug at all. */
export const spares = (line: readonly Pt[], half: number, kept: readonly Spot[]): boolean =>
  kept.every((k) => nearestOnLine(line, k.x, k.z).dist > k.r + half + 2.5);

/** Water never runs straight for long. It does so only where it falls. */
function winding(line: readonly Pt[], plan: (typeof STREAMS)[number]): Pt[] {
  return line.map(([x, z], i) => {
    const [a, b] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const calm = plan.falls.reduce((c, f) => Math.min(c, smoothstep(6, 34, Math.hypot(x - f.x, z - f.z))), smoothstep(0, 12, Math.min(i, line.length - 1 - i)));
    const off = calm * plan.wind * (noise2(i * STEP / 17, 3, SEED + 7) + 0.45 * noise2(i * STEP / 7, 9, SEED + 8));
    return [x - ((b[1] - a[1]) / len) * off, z + ((b[0] - a[0]) / len) * off];
  });
}

/**
 * Digs the streams into finished ground. Water keeps its level until the ground
 * drops under it, and at a fall it drops at once, so a gorge opens below.
 */
export function digStreams(h: Float32Array, n: number, mask: Uint8Array, kept: readonly Spot[]): Stream[] {
  const cell = WORLD_SIZE / (n - 1);
  const at = (x: number, z: number): number => {
    const u = clamp((x + HALF) / cell, 0, n - 1.001);
    const v = clamp((z + HALF) / cell, 0, n - 1.001);
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const k = j * n + i;
    return lerp(lerp(h[k]!, h[k + 1]!, u - i), lerp(h[k + n]!, h[k + n + 1]!, u - i), v - j);
  };
  const out: Stream[] = [];
  for (const plan of STREAMS) {
    const line = winding(resample(plan.points, STEP), plan);
    if (!spares(line, plan.half, kept)) continue;
    const lips = plan.falls.map((f) => {
      let best = 1;
      line.forEach(([x, z], i) => {
        if (Math.hypot(x - f.x, z - f.z) < Math.hypot(line[best]![0] - f.x, line[best]![1] - f.z)) best = i;
      });
      return { i: best, drop: f.drop };
    });
    const points: Pt[] = [];
    const levels: number[] = [];
    const middle: number[] = [];
    const falls: Fall[] = [];
    const feet: number[] = [];
    const floor = plan.into === 'tarn' ? TARN.level + 0.02 : 0;
    let level = Infinity;
    let past: Pt | null = null;
    for (const [i, p] of line.entries()) {
      // The face of a fall leans out a little, so the next stretch begins below it.
      if (past && Math.hypot(p[0] - past[0], p[1] - past[1]) < lean(lips.find((l) => l.i < i && l.i > i - 4)?.drop ?? 0) + 0.8) continue;
      past = null;
      const [a, b] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [dx, dz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const ground = at(...p);
      for (const side of [-plan.half - 1.5, 0, plan.half + 1.5]) level = Math.min(level, at(p[0] - dz * side, p[1] + dx * side) - 0.3);
      level = Math.max(level, floor);
      points.push(p);
      levels.push(level);
      middle.push(ground);
      const lip = lips.find((l) => l.i === i);
      if (!lip) continue;
      const top = level;
      level = Math.max(floor, top - lip.drop);
      feet.push(points.length);
      points.push([p[0] + dx * lean(lip.drop), p[1] + dz * lean(lip.drop)]);
      past = p;
      levels.push(level);
      middle.push(ground);
      falls.push({ x: p[0], z: p[1], dx, dz, top, foot: level, half: plan.half });
    }
    // Steps become rapids, but the falls stay sheer.
    for (let pass = 0; pass < 8; pass++) {
      for (let i = 1; i < levels.length - 1; i++) {
        if (feet.includes(i) || feet.includes(i + 1)) continue;
        levels[i] = Math.min(levels[i]!, (levels[i - 1]! + levels[i + 1]!) / 2);
      }
    }
    const run: number[] = [0];
    for (let i = 1; i < points.length; i++) run.push(run[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]));

    // The water digs itself a pool where it lands.
    const poolAt = (s: number): number => feet.reduce((most, q) => (s >= run[q]! - 0.3 ? Math.max(most, Math.exp(-(((s - run[q]! - 3.5) / 5) ** 2))) : most), 0);

    for (const [k, d, t] of around(points, n, cell)) {
      const x = (k % n) * cell - HALF;
      const z = Math.floor(k / n) * cell - HALF;
      const i = Math.min(points.length - 2, Math.floor(t));
      const f = t - i;
      const water = lerp(levels[i]!, levels[i + 1]!, f);
      const s = lerp(run[i]!, run[i + 1]!, f);
      const pool = poolAt(s);
      const w = plan.half * (1 + 0.3 * noise2(x / 8, z / 8, SEED) + 0.16 * noise2(x / 2.6, z / 2.6, SEED + 5)) + pool * 4.2;
      const cut = Math.max(0, lerp(middle[i]!, middle[i + 1]!, f) - water);
      const was = h[k]!;
      let y: number;
      if (d < w) {
        const deep = water - 0.12 - (0.34 + 1.5 * pool) * (1 - (d / w) ** 2) - 0.08 * noise2(x / 2.1, z / 2.1, SEED + 1);
        // Where a path crosses, stones make the way shallow.
        const ford = smoothstep(60, 130, mask[k * 4]!);
        y = Math.min(lerp(deep, water - 0.14, ford), water > floor + 0.05 ? Infinity : was);
      } else {
        const steep = lerp(0.42, 2.2, clamp((cut - 1.5) / 7)) * (1 + 0.55 * noise2(x / 7, z / 7, SEED + 2));
        const high = water + 0.22 + (d - w) * steep;
        const low = water + 0.28 - Math.max(0, d - w - 2.2) * 0.45;
        // Rounded at the top, where grass hangs over the edge.
        y = was > high ? high + Math.min(was - high, 0.8) * smoothstep(1.2, 0, was - high) : Math.max(was, water > floor + 0.05 ? low : was);
      }
      // Things that were here first keep their ground.
      const free = kept.reduce((least, q) => Math.min(least, smoothstep(q.r, q.r + 5, Math.hypot(x - q.x, z - q.z))), 1);
      y = lerp(was, y, free);
      h[k] = lerp(y, was, smoothstep(REACH - 6, REACH, d));
      const wet = d < w + 1.1 + 1.3 * noise2(x / 4, z / 4, SEED + 3) ? 255 : 238 * smoothstep(20, w, d);
      mask[k * 4 + 1] = Math.max(mask[k * 4 + 1]!, wet * free);
    }
    const widths = run.map((s) => plan.half * 1.2 + 1.5 + 4 * poolAt(s));
    for (const f of falls) weather(h, n, cell, f, kept);
    // The sheet of water ends where its bank does, and hangs over nothing.
    points.forEach(([x, z], i) => {
      const [a, b] = [points[Math.max(0, i - 1)]!, points[Math.min(points.length - 1, i + 1)]!];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [sx, sz] = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
      if (levels[i]! < 1.5) return;
      while (widths[i]! > plan.half * 0.8 && Math.min(at(x + sx * widths[i]!, z + sz * widths[i]!), at(x - sx * widths[i]!, z - sz * widths[i]!)) < levels[i]! - 0.04) widths[i]! -= 0.2;
    });
    out.push({ id: plan.id, half: plan.half, points, levels, widths, falls });
  }
  return out;
}

/** Rounds the rock beside a fall, which would else show the squares it is made of. */
function weather(h: Float32Array, n: number, cell: number, f: Fall, kept: readonly Spot[]): void {
  const reach = 9 + (f.top - f.foot) * 0.6;
  const [ci, cj, span] = [Math.round((f.x + HALF) / cell), Math.round((f.z + HALF) / cell), Math.ceil(reach / cell)];
  const free = (x: number, z: number): number => kept.reduce((least, q) => Math.min(least, smoothstep(q.r, q.r + 5, Math.hypot(x - q.x, z - q.z))), 1);
  for (let pass = 0; pass < 3; pass++) {
    const old = new Map<number, number>();
    for (let j = cj - span; j <= cj + span; j++) {
      for (let i = ci - span; i <= ci + span; i++) {
        const k = j * n + i;
        const sides = (h[k - 1]! + h[k + 1]! + h[k - n]! + h[k + n]!) / 4;
        const steep = Math.hypot(h[k + 1]! - h[k - 1]!, h[k + n]! - h[k - n]!) / (2 * cell);
        // Only the walls: the lip and the pool stay as they were dug.
        const [dx, dz] = [i * cell - HALF - f.x, j * cell - HALF - f.z];
        const aside = Math.abs(dx * f.dz - dz * f.dx);
        old.set(k, lerp(h[k]!, sides, 0.6 * free(f.x + dx, f.z + dz) * smoothstep(0.9, 1.6, steep) * smoothstep(reach, reach - 5, Math.hypot(dx, dz)) * smoothstep(f.half * 0.5, f.half + 1, aside)));
      }
    }
    for (const [k, y] of old) h[k] = y;
  }
}

/** Every sample near a line: its number, its distance, and how far along, counted in points. */
function around(line: readonly Pt[], n: number, cell: number): [number, number, number][] {
  const best = new Map<number, [number, number]>();
  const span = Math.ceil(REACH / cell);
  for (let s = 0; s < line.length - 1; s++) {
    const [ax, az] = line[s]!;
    const [bx, bz] = line[s + 1]!;
    const [dx, dz] = [bx - ax, bz - az];
    const len2 = dx * dx + dz * dz;
    const i0 = Math.round(((ax + bx) / 2 + HALF) / cell);
    const j0 = Math.round(((az + bz) / 2 + HALF) / cell);
    for (let j = Math.max(0, j0 - span); j <= Math.min(n - 1, j0 + span); j++) {
      for (let i = Math.max(0, i0 - span); i <= Math.min(n - 1, i0 + span); i++) {
        const [x, z] = [i * cell - HALF, j * cell - HALF];
        const t = clamp(((x - ax) * dx + (z - az) * dz) / len2);
        const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
        if (d > REACH) continue;
        const k = j * n + i;
        const old = best.get(k);
        // On a tie the later stretch wins, so the ground under a fall is the lower one.
        if (!old || d <= old[0] + 1e-6) best.set(k, [d, s + t]);
      }
    }
  }
  return [...best].map(([k, [d, t]]) => [k, d, t]);
}
