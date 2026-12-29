import { clamp, lerp, smoothstep, smin } from '../core/math.ts';
import { fbm2, makeRng, noise2, ridged2 } from '../core/noise.ts';
import { nearestOnLine, resample, type Pt } from '../core/spline.ts';
import {
  CAUSEWAY, HALF, PADS, PATHS, PATH_HALF_WIDTH, RIVER, RIVER_HALF_WIDTH, TARN, WORLD_SIZE,
} from './layout.ts';

/** Everything the rest of the game needs to know about the ground. */
export interface Terrain {
  /** Samples along each side, one every 1.25 m by default. Sample (0, 0) sits at world (-HALF, -HALF). */
  size: number;
  height: Float32Array;
  /** Four bytes a sample: path wear, moisture, loose sediment, sky seen from the ground. */
  mask: Uint8Array;
}

const SEED = 7862;

/** The island before any water has worn it. */
export function rawHeight(x: number, z: number): number {
  const wx = x + fbm2(x / 420, z / 420, SEED + 1, 3) * 95;
  const wz = z + fbm2(x / 420, z / 420, SEED + 2, 3) * 95;
  const angle = Math.atan2(wz, wx);
  const r = Math.hypot(wx, wz);

  // Coastline: a wobbly circle, bitten by bays and pushed out by headlands.
  let reach = 790 + 150 * noise2(Math.cos(angle) * 1.7 + 9, Math.sin(angle) * 1.7, SEED + 3)
    + 60 * noise2(Math.cos(angle) * 4.6, Math.sin(angle) * 4.6 + 5, SEED + 4);
  reach += 120 * Math.exp(-(((x + 560) / 210) ** 2) - ((z - 380) / 190) ** 2);
  let d = reach - r;
  const bay = (bx: number, bz: number, br: number): number => Math.hypot(wx - bx, wz - bz) - br;
  d = smin(d, bay(60, 905, 250), 60);
  d = smin(d, bay(770, 420, 165), 90);
  d = smin(d, bay(-900, -60, 190), 90);
  d = smin(d, bay(330, -960, 220), 80);

  // How the land meets the sea: low sand in the south, cliffs in the west and north.
  const cliffy = clamp(
    0.55 * smoothstep(-0.1, 0.8, -x / 700) + 0.75 * smoothstep(0.05, 0.75, -z / 760)
      + 0.45 * noise2(x / 260, z / 260, SEED + 5),
  ) * smoothstep(640, 380, z);
  const beach = 1.5 * smoothstep(-20, 24, d) - 1 + 13 * smoothstep(18, 190, d);
  const cliff = 26 * smoothstep(-5, 26, d) + 14 * smoothstep(20, 180, d);
  let land = lerp(beach, cliff, cliffy);

  const inland = smoothstep(30, 330, d);
  const hills = fbm2(wx / 330, wz / 330, SEED + 6, 5);
  land += inland * (26 * hills + 12 + 13 * Math.max(0, noise2(wx / 150, wz / 150, SEED + 7)));

  const mx = (wx + 78) / 330;
  const mz = (wz + 340) / 270;
  const massif = Math.exp(-(mx * mx + mz * mz));
  const crest = ridged2(wx / 380, wz / 380, SEED + 8, 5);
  land += massif * (84 + 190 * crest) * smoothstep(20, 260, d);

  const shoulder = Math.exp(-(((wx - 420) / 270) ** 2) - ((wz + 260) / 230) ** 2);
  land += shoulder * (34 + 60 * ridged2(wx / 300 + 4, wz / 300, SEED + 9, 4)) * inland;

  if (d < 0) {
    const deep = -d;
    const bed = -1.2 - 26 * smoothstep(0, 420, deep) - 14 * smoothstep(300, 700, deep);
    const drop = -9 * cliffy * smoothstep(0, 40, deep);
    land = Math.min(land, bed + drop + 2.4 * fbm2(x / 70, z / 70, SEED + 10, 3) * smoothstep(20, 90, deep));
  }

  // Sea stacks and skerries off the cliffs, and the islet that carries the light.
  const stacks = noise2(x / 74, z / 74, SEED + 11);
  if (d < -15 && d > -190 && stacks > 0.5) {
    land = Math.max(land, -6 + 60 * (stacks - 0.5) * smoothstep(-190, -90, d) * (0.3 + cliffy));
  }
  const islet = Math.hypot((x - 905) / 1.15, z - 716) + 14 * noise2(x / 34, z / 34, SEED + 12);
  land = Math.max(land, lerp(-14, 13.5, smoothstep(74, 24, islet)));
  return land;
}

/**
 * Rain wears the island: each drop rolls downhill, picks up soil where it runs
 * fast and drops it where it slows. This is what makes gullies and fans.
 */
export function erode(h: Float32Array, n: number, cell: number, drops: number, sediment: Float32Array): void {
  const rng = makeRng(SEED + 77);
  const radius = 2;
  const brush: { o: number; w: number }[] = [];
  let total = 0;
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      const w = Math.max(0, radius + 0.5 - Math.hypot(x, y));
      if (w > 0) {
        brush.push({ o: y * n + x, w });
        total += w;
      }
    }
  }
  for (const b of brush) b.w /= total;

  for (let i = 0; i < drops; i++) {
    let px = 4 + rng() * (n - 9);
    let py = 4 + rng() * (n - 9);
    if (h[(py | 0) * n + (px | 0)]! < 4) continue;
    let dx = 0;
    let dy = 0;
    let speed = 1;
    let water = 1;
    let load = 0;
    for (let life = 0; life < 48; life++) {
      const xi = px | 0;
      const yi = py | 0;
      const fx = px - xi;
      const fy = py - yi;
      const k = yi * n + xi;
      const a = h[k]!;
      const b = h[k + 1]!;
      const c = h[k + n]!;
      const d = h[k + n + 1]!;
      const gx = (b - a) * (1 - fy) + (d - c) * fy;
      const gy = (c - a) * (1 - fx) + (d - b) * fx;
      const here = a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy;
      dx = dx * 0.08 - gx * 0.92;
      dy = dy * 0.08 - gy * 0.92;
      const len = Math.hypot(dx, dy);
      if (len < 1e-6) break;
      dx /= len;
      dy /= len;
      px += dx;
      py += dy;
      if (px < 4 || py < 4 || px > n - 5 || py > n - 5) break;
      const xj = px | 0;
      const yj = py | 0;
      const gxj = px - xj;
      const gyj = py - yj;
      const m = yj * n + xj;
      const there = h[m]! * (1 - gxj) * (1 - gyj) + h[m + 1]! * gxj * (1 - gyj)
        + h[m + n]! * (1 - gxj) * gyj + h[m + n + 1]! * gxj * gyj;
      const drop = there - here;
      const capacity = Math.max((-drop / cell) * speed * water * 6, 0.01);
      if (load > capacity || drop > 0) {
        const put = drop > 0 ? Math.min(drop, load) : (load - capacity) * 0.3;
        load -= put;
        h[k] = h[k]! + put * (1 - fx) * (1 - fy);
        h[k + 1] = h[k + 1]! + put * fx * (1 - fy);
        h[k + n] = h[k + n]! + put * (1 - fx) * fy;
        h[k + n + 1] = h[k + n + 1]! + put * fx * fy;
        sediment[k] = sediment[k]! + put;
      } else {
        const take = Math.min((capacity - load) * 0.3, -drop);
        for (const s of brush) h[k + s.o] = h[k + s.o]! - take * s.w;
        load += take;
      }
      speed = Math.sqrt(Math.max(0, speed * speed - drop * 1.2));
      water *= 0.985;
      if (there < 0.3) break;
    }
  }
}

/** Cubic B-spline sampling on a square grid. Smooth, so slopes never show the grid. */
export function sampleGrid(h: Float32Array, n: number, u: number, v: number): number {
  u = clamp(u, 1, n - 3);
  v = clamp(v, 1, n - 3);
  const xi = Math.floor(u);
  const yi = Math.floor(v);
  const fx = u - xi;
  const fy = v - yi;
  const w = (f: number): [number, number, number, number] => {
    const g = 1 - f;
    return [(g * g * g) / 6, (4 - 6 * f * f + 3 * f * f * f) / 6, (4 - 6 * g * g + 3 * g * g * g) / 6, (f * f * f) / 6];
  };
  const wx = w(fx);
  const wy = w(fy);
  let s = 0;
  for (let j = 0; j < 4; j++) {
    const row = (yi - 1 + j) * n + xi - 1;
    s += wy[j]! * (wx[0] * h[row]! + wx[1] * h[row + 1]! + wx[2] * h[row + 2]! + wx[3] * h[row + 3]!);
  }
  return s;
}

/** Runs `fn` over every sample within `reach` metres of a line's bounding box. */
function nearLine(
  line: readonly Pt[], reach: number, n: number,
  fn: (k: number, x: number, z: number, dist: number, t: number) => void,
): void {
  const cell = WORLD_SIZE / (n - 1);
  const block = 24;
  const segs = line.length - 1;
  // Work in short stretches so each sample only looks at nearby segments.
  const best = new Map<number, [number, number]>();
  for (let s = 0; s < segs; s += block) {
    const part = line.slice(s, Math.min(segs, s + block) + 1);
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const [x, z] of part) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    const i0 = Math.max(0, Math.floor((x0 - reach + HALF) / cell));
    const i1 = Math.min(n - 1, Math.ceil((x1 + reach + HALF) / cell));
    const j0 = Math.max(0, Math.floor((z0 - reach + HALF) / cell));
    const j1 = Math.min(n - 1, Math.ceil((z1 + reach + HALF) / cell));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const near = nearestOnLine(part, i * cell - HALF, j * cell - HALF);
        if (near.dist > reach) continue;
        const k = j * n + i;
        const old = best.get(k);
        if (!old || near.dist < old[0]) best.set(k, [near.dist, (s + near.t * (part.length - 1)) / segs]);
      }
    }
  }
  for (const [k, [dist, t]] of best) fn(k, (k % n) * cell - HALF, Math.floor(k / n) * cell - HALF, dist, t);
}

/** Water level of the river, `t` from the tarn (0) to the sea (1). */
export function riverLine(): { points: Pt[]; levels: number[] } {
  const flat = resample(RIVER.map(([x, z]) => [x, z] as const), 6);
  const coarse = RIVER.length;
  // Resampling keeps the order of the control points, so levels can follow their index.
  const levels: number[] = [];
  let at = 0;
  for (let i = 0; i < flat.length; i++) {
    const p = flat[i]!;
    while (at < coarse - 2) {
      const next = RIVER[at + 1]!;
      const prev = RIVER[at]!;
      const along = (p[0] - prev[0]) * (next[0] - prev[0]) + (p[1] - prev[1]) * (next[1] - prev[1]);
      const len2 = (next[0] - prev[0]) ** 2 + (next[1] - prev[1]) ** 2;
      if (along / len2 >= 1) at++;
      else break;
    }
    const a = RIVER[at]!;
    const b = RIVER[at + 1]!;
    const len2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
    const t = clamp(((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / len2);
    const level = lerp(a[2], b[2], t);
    levels.push(i === 0 ? level : Math.min(levels[i - 1]!, level));
  }
  return { points: flat, levels };
}

function carve(h: Float32Array, n: number, mask: Uint8Array): void {
  const cell = WORLD_SIZE / (n - 1);

  // The tarn: a round basin with a low lip where the river leaves it.
  const reach = TARN.radius + 90;
  const span = Math.ceil(reach / cell);
  const ci = Math.round((TARN.x + HALF) / cell);
  const cj = Math.round((TARN.z + HALF) / cell);
  for (let j = cj - span; j <= cj + span; j++) {
    for (let i = ci - span; i <= ci + span; i++) {
      const x = i * cell - HALF;
      const z = j * cell - HALF;
      const r = Math.hypot(x - TARN.x, z - TARN.z) * (1 + 0.16 * noise2(x / 46, z / 46, SEED + 20));
      if (r > reach) continue;
      const k = j * n + i;
      const bowl = r < TARN.radius
        ? TARN.level - TARN.depth * (1 - (r / TARN.radius) ** 2) ** 0.8
        : TARN.level + 0.6 + (r - TARN.radius) * 0.08;
      h[k] = lerp(bowl, h[k]!, smoothstep(TARN.radius + 6, reach, r));
    }
  }

  const river = riverLine();
  const inRiver = new Uint8Array(h.length);
  nearLine(river.points, 78, n, (k, x, z, dist, t) => {
    const f = t * (river.levels.length - 1);
    const i = Math.min(river.levels.length - 2, Math.floor(f));
    const level = lerp(river.levels[i]!, river.levels[i + 1]!, f - i);
    const w = RIVER_HALF_WIDTH + 1.6 * noise2(x / 24, z / 24, SEED + 21) + 16 * smoothstep(0.82, 1, t);
    const bed = level - 1.5 * (1 - smoothstep(0, w, dist)) - 0.15;
    const bank = level + 0.55 * smoothstep(w, w + 3.5, dist) + (dist - w) * 0.14;
    const cut = dist < w ? bed : bank;
    const out = smoothstep(w + 8, 78, dist);
    if (h[k]! > cut) h[k] = lerp(cut, h[k]!, out);
    else if (dist >= w && dist < w + 9 && t < 0.72) h[k] = lerp(cut, h[k]!, smoothstep(w + 4, w + 9, dist));
    mask[k * 4 + 1] = Math.max(mask[k * 4 + 1]!, 255 * smoothstep(40, 4, dist));
    if (dist < w + 1.5) inRiver[k] = 1;
  });

  for (const pad of PADS) {
    const s = Math.ceil(pad.outer / cell);
    const pi = Math.round((pad.x + HALF) / cell);
    const pj = Math.round((pad.z + HALF) / cell);
    for (let j = pj - s; j <= pj + s; j++) {
      for (let i = pi - s; i <= pi + s; i++) {
        const r = Math.hypot(i * cell - HALF - pad.x, j * cell - HALF - pad.z);
        if (r > pad.outer) continue;
        const k = j * n + i;
        if (!inRiver[k]) h[k] = lerp(pad.y, h[k]!, smoothstep(pad.inner, pad.outer, r));
      }
    }
  }

  const way = resample(CAUSEWAY.points, 2);
  nearLine(way, 16, n, (k, x, z, dist) => {
    const top = CAUSEWAY.y + 0.12 * noise2(x / 2.2, z / 2.2, SEED + 22);
    const side = top - Math.max(0, dist - CAUSEWAY.halfWidth) * 0.55;
    if (dist < CAUSEWAY.halfWidth && h[k]! < 1.4) h[k] = Math.max(top, Math.min(h[k]!, top + 0.35));
    else h[k] = Math.max(h[k]!, side);
    if (dist < CAUSEWAY.halfWidth) mask[k * 4] = 190;
  });

  for (const path of PATHS) {
    const line = resample(path, 3);
    const ys = line.map(([x, z]) => sampleGrid(h, n, (x + HALF) / cell, (z + HALF) / cell));
    for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i]!, 1.9);
    for (let pass = 0; pass < 14; pass++) {
      for (let i = 1; i < ys.length - 1; i++) ys[i] = (ys[i - 1]! + 2 * ys[i]! + ys[i + 1]!) / 4;
    }
    // Where the hill is steeper than legs like, cut and bank until the climb is fair.
    const climb = 1.5;
    for (let pass = 0; pass < 400; pass++) {
      let moved = 0;
      for (let i = 1; i < ys.length; i++) {
        const rise = ys[i]! - ys[i - 1]!;
        const over = Math.abs(rise) - climb;
        if (over <= 0) continue;
        const shift = (Math.sign(rise) * over) / 2;
        ys[i] = ys[i]! - shift;
        ys[i - 1] = ys[i - 1]! + shift;
        moved = Math.max(moved, over);
      }
      if (moved < 0.02) break;
    }
    nearLine(line, 9, n, (k, x, z, dist, t) => {
      if (inRiver[k]) return; // A ford: the stream keeps its bed.
      const f = t * (ys.length - 1);
      const i = Math.min(ys.length - 2, Math.floor(f));
      const y = lerp(ys[i]!, ys[i + 1]!, f - i);
      h[k] = lerp(y, h[k]!, smoothstep(PATH_HALF_WIDTH, 9, dist));
      const edge = dist + 0.7 * noise2(x / 2.6, z / 2.6, SEED + 23);
      mask[k * 4] = Math.max(mask[k * 4]!, 255 * smoothstep(PATH_HALF_WIDTH + 1.1, 0.3, edge));
    });
  }
}

/** One pass of a small blur, so straight interpolation between samples looks smooth. */
function soften(h: Float32Array, n: number): void {
  const tmp = new Float32Array(h.length);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const a = i > 0 ? h[k - 1]! : h[k]!;
      const b = i < n - 1 ? h[k + 1]! : h[k]!;
      tmp[k] = (a + 4 * h[k]! + b) / 6;
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const a = j > 0 ? tmp[k - n]! : tmp[k]!;
      const b = j < n - 1 ? tmp[k + n]! : tmp[k]!;
      h[k] = (a + 4 * tmp[k]! + b) / 6;
    }
  }
}

/** How much open sky each spot sees, from the horizon in 12 directions. */
function skyView(h: Float32Array, n: number, coarse: number): Float32Array {
  const step = (n - 1) / (coarse - 1);
  const cell = WORLD_SIZE / (coarse - 1);
  const c = new Float32Array(coarse * coarse);
  for (let j = 0; j < coarse; j++) {
    for (let i = 0; i < coarse; i++) c[j * coarse + i] = h[Math.round(j * step) * n + Math.round(i * step)]!;
  }
  const out = new Float32Array(coarse * coarse);
  const dirs = 12;
  for (let j = 0; j < coarse; j++) {
    for (let i = 0; i < coarse; i++) {
      const y = c[j * coarse + i]!;
      let open = 0;
      for (let d = 0; d < dirs; d++) {
        const a = (d / dirs) * Math.PI * 2;
        const cx = Math.cos(a);
        const cz = Math.sin(a);
        let slope = 0;
        for (let s = 1; s < 60; s = Math.ceil(s * 1.5)) {
          const x = Math.round(i + cx * s);
          const z = Math.round(j + cz * s);
          if (x < 0 || z < 0 || x >= coarse || z >= coarse) break;
          slope = Math.max(slope, (c[z * coarse + x]! - y) / (s * cell));
        }
        const sin = slope / Math.sqrt(1 + slope * slope);
        open += 1 - sin * sin;
      }
      out[j * coarse + i] = open / dirs;
    }
  }
  return out;
}

export interface TerrainOptions {
  /** Samples per side of the finished ground. */
  size?: number;
  /** Samples per side while the rain runs. */
  erosionSize?: number;
  drops?: number;
  onProgress?: (done: number) => void;
}

export function buildTerrain(options: TerrainOptions = {}): Terrain {
  const size = options.size ?? 2049;
  const small = options.erosionSize ?? 768;
  const drops = options.drops ?? 170_000;
  const progress = options.onProgress ?? (() => {});
  const cell = WORLD_SIZE / (small - 1);

  const base = new Float32Array(small * small);
  for (let j = 0; j < small; j++) {
    for (let i = 0; i < small; i++) base[j * small + i] = rawHeight(i * cell - HALF, j * cell - HALF);
    if (j % 64 === 0) progress(0.4 * (j / small));
  }
  const silt = new Float32Array(small * small);
  erode(base, small, cell, drops, silt);
  progress(0.6);

  const h = new Float32Array(size * size);
  const mask = new Uint8Array(size * size * 4);
  const scale = (small - 1) / (size - 1);
  const fine = WORLD_SIZE / (size - 1);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = i * fine - HALF;
      const z = j * fine - HALF;
      const k = j * size + i;
      let y = sampleGrid(base, small, i * scale, j * scale);
      const u = i * scale;
      const v = j * scale;
      const ku = clamp(Math.round(v), 0, small - 1) * small + clamp(Math.round(u), 0, small - 1);
      if (y > 0.5) {
        const gx = sampleGrid(base, small, u + 1, v) - sampleGrid(base, small, u - 1, v);
        const gz = sampleGrid(base, small, u, v + 1) - sampleGrid(base, small, u, v - 1);
        const slope = Math.hypot(gx, gz) / (2 * cell);
        // Broken rock on steep ground, gentle tussocks elsewhere.
        const steep = smoothstep(0.55, 1.2, slope);
        y += steep * 3.4 * (ridged2(x / 17, z / 17, SEED + 30, 3) - 0.45)
          + (1 - steep) * 0.5 * smoothstep(1.5, 9, y) * noise2(x / 11, z / 11, SEED + 31);
      }
      h[k] = y;
      const wet = 0.5 + 0.6 * fbm2(x / 190, z / 190, SEED + 32, 3) - 0.0016 * Math.max(0, y - 60);
      mask[k * 4 + 1] = 255 * clamp(wet);
      mask[k * 4 + 2] = 255 * clamp(silt[ku]! * 0.45);
    }
    if (j % 128 === 0) progress(0.6 + 0.25 * (j / size));
  }

  carve(h, size, mask);
  soften(h, size);
  progress(0.92);

  const coarse = 512;
  const sky = skyView(h, size, coarse);
  const toCoarse = (coarse - 1) / (size - 1);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = Math.min(coarse - 1.001, i * toCoarse);
      const v = Math.min(coarse - 1.001, j * toCoarse);
      const a = Math.floor(u);
      const b = Math.floor(v);
      const fu = u - a;
      const fv = v - b;
      const q = b * coarse + a;
      const s = lerp(lerp(sky[q]!, sky[q + 1]!, fu), lerp(sky[q + coarse]!, sky[q + coarse + 1]!, fu), fv);
      mask[(j * size + i) * 4 + 3] = 255 * clamp(s);
    }
  }
  progress(1);
  return { size, height: h, mask };
}

/** Fast lookups on finished ground: what the player, the trees and the tests stand on. */
export class Ground {
  readonly terrain: Terrain;
  private readonly scale: number;

  constructor(terrain: Terrain) {
    this.terrain = terrain;
    this.scale = (terrain.size - 1) / WORLD_SIZE;
  }

  /** Height of the drawn ground: straight interpolation, exactly as the graphics card does it. */
  height(x: number, z: number): number {
    const { size: n, height: h } = this.terrain;
    const u = clamp((x + HALF) * this.scale, 0, n - 1.001);
    const v = clamp((z + HALF) * this.scale, 0, n - 1.001);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fu = u - i;
    const fv = v - j;
    const k = j * n + i;
    return lerp(lerp(h[k]!, h[k + 1]!, fu), lerp(h[k + n]!, h[k + n + 1]!, fu), fv);
  }

  /** Rise per metre in x and z. */
  gradient(x: number, z: number, reach = 1): [number, number] {
    return [
      (this.height(x + reach, z) - this.height(x - reach, z)) / (2 * reach),
      (this.height(x, z + reach) - this.height(x, z - reach)) / (2 * reach),
    ];
  }

  slope(x: number, z: number, reach = 1): number {
    const [gx, gz] = this.gradient(x, z, reach);
    return Math.hypot(gx, gz);
  }

  /** One of the mask channels, 0 to 1: 0 path, 1 moisture, 2 sediment, 3 sky. */
  mask(x: number, z: number, channel: 0 | 1 | 2 | 3): number {
    const n = this.terrain.size;
    const i = clamp(Math.round((x + HALF) * this.scale), 0, n - 1);
    const j = clamp(Math.round((z + HALF) * this.scale), 0, n - 1);
    return this.terrain.mask[(j * n + i) * 4 + channel]! / 255;
  }
}
