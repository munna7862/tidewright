import { bell, clamp, length2, lerp, smin, smoothstep } from '../core/math.ts';
import { GRAD_X, GRAD_Y, fbm2, makeRng, noise2, ridged2 } from '../core/noise.ts';
import { nearestOnLine, resample, type Pt } from '../core/spline.ts';
import {
  CAUSEWAY, HALF, PADS, PATHS, LOCK, MERROW, PATH_HALF_WIDTH, QUAY, RIVER, RIVER_HALF_WIDTH, TARN, WORLD_SIZE,
} from './layout.ts';
import { digStreams, type Spot, type Stream } from './streams.ts';

/** Everything the rest of the game needs to know about the ground. */
export interface Terrain {
  /** Samples along each side, one every 1.25 m by default. Sample (0, 0) sits at world (-HALF, -HALF). */
  size: number;
  height: Float32Array;
  /** Four bytes a sample: path wear, moisture, covered by a rock, sky seen from the ground. */
  mask: Uint8Array;
  river: River;
  streams: Stream[];
  /** Metres to the mean-tide shoreline on a coarser grid: above 0 at sea, below on land. */
  coast: { size: number; distance: Float32Array };
}

export interface River {
  points: Pt[];
  /** Height of the water at each point. */
  levels: number[];
  /** Half the width of the sheet of water at each point, where it changes. */
  widths?: number[];
}

const SEED = 7862;
const sq = (v: number): number => v * v;

/** The island before any water has worn it. */
export function rawHeight(x: number, z: number): number {
  const wx = x + fbm2(x / 420, z / 420, SEED + 1, 3) * 95;
  const wz = z + fbm2(x / 420, z / 420, SEED + 2, 3) * 95;
  const r = length2(wx, wz) + 1e-6;
  const ex = wx / r;
  const ez = wz / r;

  // Coastline: a wobbly circle, bitten by bays and pushed out by headlands.
  let reach = 790 + 150 * noise2(ex * 1.7 + 9, ez * 1.7, SEED + 3)
    + 60 * noise2(ex * 4.6, ez * 4.6 + 5, SEED + 4);
  reach += 120 * bell(sq((x + 560) / 210) + sq((z - 380) / 190));
  let d = reach - r;
  const bay = (bx: number, bz: number, br: number): number => length2(wx - bx, wz - bz) - br;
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
  const massif = bell(mx * mx + mz * mz);
  const crest = ridged2(wx / 380, wz / 380, SEED + 8, 5);
  land += massif * (84 + 190 * crest) * smoothstep(20, 260, d);

  const shoulder = bell(sq((wx - 420) / 270) + sq((wz + 260) / 230));
  land += shoulder * (34 + 60 * ridged2(wx / 300 + 4, wz / 300, SEED + 9, 4)) * inland;

  if (d < 0) {
    const deep = -d;
    const bed = -1.2 - 26 * smoothstep(0, 420, deep) - 14 * smoothstep(300, 700, deep)
      - 45 * smoothstep(HALF - 330, HALF - 30, Math.max(Math.abs(x), Math.abs(z)));
    const drop = -9 * cliffy * smoothstep(0, 40, deep);
    land = Math.min(land, bed + drop + 2.4 * fbm2(x / 70, z / 70, SEED + 10, 3) * smoothstep(20, 90, deep));
  }

  // Sea stacks and skerries off the cliffs, and the islet that carries the light.
  const stacks = noise2(x / 74, z / 74, SEED + 11);
  const offshore = smoothstep(-14, -40, d) * smoothstep(-190, -90, d);
  if (offshore > 0 && stacks > 0.42) {
    land = Math.max(land, lerp(land, -6 + 60 * (stacks - 0.5) * (0.3 + cliffy), offshore));
  }
  const islet = length2((x - 905) / 1.15, z - 716) + 14 * noise2(x / 34, z / 34, SEED + 12);
  land = Math.max(land, lerp(-14, 13.5, smoothstep(74, 24, islet)));
  const merrow = length2((x - MERROW.x) / 1.25, z - MERROW.z) + 11 * noise2(x / 30, z / 30, SEED + 14);
  land = Math.max(land, lerp(-14, 7.5, smoothstep(82, 18, merrow)));
  return land;
}

/**
 * Rain wears the island: each drop rolls downhill, picks up soil where it runs
 * fast and drops it where it slows. This is what makes gullies and fans.
 */
export function erode(h: Float32Array, n: number, cell: number, drops: number): void {
  const rng = makeRng(SEED + 77);
  const radius = 2;
  const brush: { o: number; w: number }[] = [];
  let total = 0;
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      const w = Math.max(0, radius + 0.5 - length2(x, y));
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
      const len = length2(dx, dy);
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
  const gx = 1 - fx;
  const gy = 1 - fy;
  const x0 = (gx * gx * gx) / 6;
  const x1 = (4 - 6 * fx * fx + 3 * fx * fx * fx) / 6;
  const x2 = (4 - 6 * gx * gx + 3 * gx * gx * gx) / 6;
  const x3 = (fx * fx * fx) / 6;
  const row = (k: number): number => x0 * h[k]! + x1 * h[k + 1]! + x2 * h[k + 2]! + x3 * h[k + 3]!;
  const k = (yi - 1) * n + xi - 1;
  return ((gy * gy * gy) * row(k) + (4 - 6 * fy * fy + 3 * fy * fy * fy) * row(k + n)
    + (4 - 6 * gy * gy + 3 * gy * gy * gy) * row(k + 2 * n) + (fy * fy * fy) * row(k + 3 * n)) / 6;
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

/**
 * The river's course and its water level at each point. Water finds its own level:
 * just under the lowest ground met so far, never uphill, and never above the tarn.
 */
export function riverLine(h: Float32Array, n: number): River {
  const cell = WORLD_SIZE / (n - 1);
  const points = resample(RIVER, 6);
  const at = (x: number, z: number): number => sampleGrid(h, n, (x + HALF) / cell, (z + HALF) / cell);
  const levels: number[] = [];
  let level = TARN.level - 0.1;
  for (const [i, [x, z]] of points.entries()) {
    if (length2(x - TARN.x, z - TARN.z) > TARN.radius) {
      const [px, pz] = points[Math.max(0, i - 1)]!;
      const [qx, qz] = points[Math.min(points.length - 1, i + 1)]!;
      const len = length2(qx - px, qz - pz);
      const sx = -(qz - pz) / len;
      const sz = (qx - px) / len;
      for (const side of [-26, -18, -10, 0, 10, 18, 26]) {
        level = Math.min(level, at(x + sx * side, z + sz * side) - 0.7);
      }
    }
    levels.push(Math.max(level, 0));
  }
  // Ease the steps into rapids, still never uphill.
  for (let pass = 0; pass < 6; pass++) {
    for (let i = 1; i < levels.length - 1; i++) {
      levels[i] = Math.min(levels[i]!, (levels[i - 1]! + levels[i + 1]!) / 2);
    }
  }
  return { points, levels };
}

function carve(h: Float32Array, n: number, mask: Uint8Array): River {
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
      const r = length2(x - TARN.x, z - TARN.z) * (1 + 0.16 * noise2(x / 46, z / 46, SEED + 20));
      if (r > reach) continue;
      const k = j * n + i;
      const bowl = r < TARN.radius
        ? TARN.level - TARN.depth * (1 - sq(r / TARN.radius))
        : TARN.level + 0.6 + (r - TARN.radius) * 0.08;
      h[k] = lerp(bowl, h[k]!, smoothstep(TARN.radius + 6, reach, r));
    }
  }

  const river = riverLine(h, n);
  /** Water level where the river runs, and beside it out to 20 m; NaN elsewhere. */
  const riverLevel = new Float32Array(h.length).fill(NaN);
  const inRiver = new Uint8Array(h.length);
  nearLine(river.points, 60, n, (k, x, z, dist, t) => {
    const f = t * (river.levels.length - 1);
    const i = Math.min(river.levels.length - 2, Math.floor(f));
    const level = lerp(river.levels[i]!, river.levels[i + 1]!, f - i);
    const w = RIVER_HALF_WIDTH + 1.6 * noise2(x / 24, z / 24, SEED + 21) + 16 * smoothstep(0.82, 1, t);
    mask[k * 4 + 1] = Math.max(mask[k * 4 + 1]!, 255 * smoothstep(40, 4, dist));
    const inTarn = length2(x - TARN.x, z - TARN.z) < TARN.radius - 6;
    if (inTarn) return;
    if (dist < 20) riverLevel[k] = level;
    if (dist < w + 1.5) inRiver[k] = 1;
    if (dist < w) {
      const bed = level - 0.25 - 1.3 * (1 - smoothstep(0, w, dist)) - 2 * smoothstep(0.9, 1, t);
      h[k] = level > 0.05 ? bed : Math.min(h[k]!, bed);
    } else {
      const bank = level - 0.25 + 0.85 * smoothstep(w, w + 3.5, dist) + (dist - w) * 0.12;
      if (h[k]! > bank) h[k] = lerp(bank, h[k]!, smoothstep(w + 6, 60, dist));
      else if (level > 0.05) h[k] = lerp(bank, h[k]!, smoothstep(w + 5, w + 14, dist));
    }
  });

  for (const pad of PADS) {
    const s = Math.ceil(pad.outer / cell);
    const pi = Math.round((pad.x + HALF) / cell);
    const pj = Math.round((pad.z + HALF) / cell);
    for (let j = pj - s; j <= pj + s; j++) {
      for (let i = pi - s; i <= pi + s; i++) {
        const r = length2(i * cell - HALF - pad.x, j * cell - HALF - pad.z);
        if (r > pad.outer) continue;
        const k = j * n + i;
        if (pad.bare) {
          const edge = r + 1.4 * noise2(i / 2.4, j / 2.4, SEED + 24);
          mask[k * 4] = Math.max(mask[k * 4]!, 255 * smoothstep(pad.bare + 1.2, pad.bare - 0.6, edge));
        }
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
    for (let pass = 0; pass < 1500; pass++) {
      let moved = 0;
      for (let i = 1; i < ys.length; i++) {
        const rise = ys[i]! - ys[i - 1]!;
        const over = Math.abs(rise) - climb;
        if (over <= 0) continue;
        // The ends stay where they are: they join other paths, or lead to the top of something.
        const last = i === ys.length - 1;
        const share = i === 1 ? 1 : last ? 0 : 0.5;
        ys[i] = ys[i]! - Math.sign(rise) * over * share;
        ys[i - 1] = ys[i - 1]! + Math.sign(rise) * over * (1 - share);
        moved = Math.max(moved, over);
      }
      if (moved < 0.02) break;
    }
    nearLine(line, 9, n, (k, x, z, dist, t) => {
      const f = t * (ys.length - 1);
      const i = Math.min(ys.length - 2, Math.floor(f));
      const y = lerp(ys[i]!, ys[i + 1]!, f - i);
      const level = riverLevel[k]!;
      if (inRiver[k]) {
        // A ford: stones raise the bed until the water is only ankle deep.
        if (dist < 3.2) h[k] = Math.max(h[k]!, level - 0.22);
      } else {
        const dry = Number.isNaN(level) ? y : Math.max(y, level + 0.4);
        h[k] = lerp(dry, h[k]!, smoothstep(PATH_HALF_WIDTH, 9, dist));
      }
      const edge = dist + 0.7 * noise2(x / 2.6, z / 2.6, SEED + 23);
      mask[k * 4] = Math.max(mask[k * 4]!, 255 * smoothstep(PATH_HALF_WIDTH + 1.1, 0.3, edge));
    });
  }
  return river;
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

/** How much open sky each spot sees, from the horizon in 16 directions. */
function skyView(h: Float32Array, n: number, coarse: number): Float32Array {
  const step = (n - 1) / (coarse - 1);
  const cell = WORLD_SIZE / (coarse - 1);
  const c = new Float32Array(coarse * coarse);
  for (let j = 0; j < coarse; j++) {
    for (let i = 0; i < coarse; i++) c[j * coarse + i] = h[Math.round(j * step) * n + Math.round(i * step)]!;
  }
  const out = new Float32Array(coarse * coarse);
  const dirs = 16;
  for (let j = 0; j < coarse; j++) {
    for (let i = 0; i < coarse; i++) {
      const y = c[j * coarse + i]!;
      let open = 0;
      for (let d = 0; d < dirs; d++) {
        const cx = GRAD_X[d * 4]!;
        const cz = GRAD_Y[d * 4]!;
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

/** Squared distance to the nearest marked sample along one line (Felzenszwalb and Huttenlocher). */
function spread(f: Float64Array, n: number, out: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = 0;
    for (;;) {
      const p = v[k]!;
      s = (f[q]! + q * q - (f[p]! + p * p)) / (2 * q - 2 * p);
      if (s > z[k]! || k === 0) break;
      k--;
    }
    if (s <= z[k]!) k = -1;
    k++;
    v[k] = q;
    z[k] = k === 0 ? -Infinity : s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k++;
    out[q] = (q - v[k]!) * (q - v[k]!) + f[v[k]!]!;
  }
}

function coastDistance(h: Float32Array, n: number, m: number): { size: number; distance: Float32Array } {
  const step = (n - 1) / (m - 1);
  const cell = WORLD_SIZE / (m - 1);
  const wet = new Uint8Array(m * m);
  for (let j = 0; j < m; j++) {
    for (let i = 0; i < m; i++) wet[j * m + i] = h[Math.round(j * step) * n + Math.round(i * step)]! < 0 ? 1 : 0;
  }
  const line = new Float64Array(m);
  const out = new Float64Array(m);
  const v = new Int32Array(m);
  const z = new Float64Array(m + 1);
  const to = (what: 0 | 1): Float64Array => {
    const d = new Float64Array(m * m);
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < m; j++) line[j] = wet[j * m + i] === what ? 0 : 1e9;
      spread(line, m, out, v, z);
      for (let j = 0; j < m; j++) d[j * m + i] = out[j]!;
    }
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < m; i++) line[i] = d[j * m + i]!;
      spread(line, m, out, v, z);
      for (let i = 0; i < m; i++) d[j * m + i] = out[i]!;
    }
    return d;
  };
  const land = to(0);
  const sea = to(1);
  const distance = new Float32Array(m * m);
  // The shoreline runs half-way between a wet sample and its dry neighbour.
  for (let k = 0; k < distance.length; k++) {
    distance[k] = (wet[k] ? Math.sqrt(land[k]!) - 0.5 : 0.5 - Math.sqrt(sea[k]!)) * cell;
  }
  soften(distance, m);
  soften(distance, m);
  return { size: m, distance };
}

/** Digs the basin in front of the quay: sheer at the stone edge, sloping everywhere else. */
function dredge(h: Float32Array, n: number): void {
  const cell = WORLD_SIZE / (n - 1);
  const { x0, x1, z0, z1, y } = QUAY.basin;
  for (let j = Math.ceil((z0 - 14 + HALF) / cell); j <= (z1 + 14 + HALF) / cell; j++) {
    for (let i = Math.ceil((x0 + HALF) / cell); i <= (x1 + 14 + HALF) / cell; i++) {
      const x = i * cell - HALF;
      const z = j * cell - HALF;
      const off = Math.max(0, z0 - z, z - z1, x - x1);
      const k = j * n + i;
      h[k] = Math.min(h[k]!, lerp(y + 0.25 * noise2(x / 6, z / 6, SEED + 36), h[k]!, smoothstep(0, 14, off)));
    }
  }
}

/** Digs the canal and banks up the ground beside it: pool, lock chamber, and the cut down to the river. */
function canal(h: Float32Array, n: number, mask: Uint8Array): void {
  const cell = WORLD_SIZE / (n - 1);
  const { z: mid, half, wall, top, pool, cut, walls, upperGate, bridge } = LOCK;
  const west = pool.x0 - 14;
  const east = cut.x1 + 18;
  for (let j = Math.ceil((mid - 20 + HALF) / cell); j <= (mid + 20 + HALF) / cell; j++) {
    for (let i = Math.ceil((west + HALF) / cell); i <= (east + HALF) / cell; i++) {
      const x = i * cell - HALF;
      const d = Math.abs(j * cell - HALF - mid);
      const k = j * n + i;
      // The towpath stands level with the walls, then slopes down to the bridge.
      const path = lerp(top - 0.08, bridge.y - 0.1, smoothstep(walls.x1 - 3, bridge.x0, x));
      const near = smoothstep(18, 8, d) * smoothstep(pool.x0 - 12, pool.x0 - 2, x) * smoothstep(548, 534, x);
      let y = lerp(h[k]!, path, near);
      const stone = x > walls.x0 && x < walls.x1;
      const wide = x < walls.x0 ? lerp(pool.half, half + 0.6, smoothstep(walls.x0 - 7, walls.x0, x)) : stone ? half + 0.6 : cut.half;
      const bed = x < upperGate - 1.6 ? pool.bed : cut.bed;
      const off = Math.max(d - wide, pool.x0 - x, 0);
      // Stone walls stand sheer; earth banks slope as steeply as you can still climb.
      if (off === 0) y = Math.min(y, bed);
      else if (!stone) y = Math.min(y, bed + off * 0.95);
      h[k] = y;
      // Mud on the bed, where grass would drown.
      if (off < 5 && x < 548) mask[k * 4] = 255;
      if (stone && d > half - 0.4 && d < half + wall + 0.5) mask[k * 4 + 2] = 255;
      if (x > walls.x0 - 6 && x < bridge.x1 + 1 && d > half + wall - 0.4 && d < half + wall + 2.6) mask[k * 4] = Math.max(mask[k * 4]!, 200);
    }
  }
}

export interface TerrainOptions {
  /** Ground that the streams have to leave alone. */
  kept?: readonly Spot[];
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
  erode(base, small, cell, drops);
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
      if (y > 0.5) {
        const gx = sampleGrid(base, small, u + 1, v) - sampleGrid(base, small, u - 1, v);
        const gz = sampleGrid(base, small, u, v + 1) - sampleGrid(base, small, u, v - 1);
        const slope = length2(gx, gz) / (2 * cell);
        // Broken rock on steep ground, gentle tussocks elsewhere.
        const steep = smoothstep(0.55, 1.15, slope) * smoothstep(1, 9, y);
        const crag = ridged2(x / 46, z / 46, SEED + 33, 4);
        y += steep * (9 * (crag - 0.42) + 3.2 * (ridged2(x / 13, z / 13, SEED + 30, 2) - 0.45));
        // Beds of harder rock stand out as ledges, tilted a little like the real thing.
        const bed = 8.5;
        const t = (y + x * 0.09 - z * 0.05 + 5 * noise2(x / 90, z / 90, SEED + 34)) / bed;
        const part = t - Math.floor(t);
        y += steep * bed * 0.62 * (smoothstep(0.3, 0.72, part) - part);
        y += (1 - steep) * 0.5 * smoothstep(1.5, 9, y) * noise2(x / 11, z / 11, SEED + 31);
      }
      h[k] = y;
      const wet = 0.5 + 0.6 * fbm2(x / 190, z / 190, SEED + 32, 3) - 0.0016 * Math.max(0, y - 60);
      // Brighter than this means a bed of pebbles.
      mask[k * 4 + 1] = Math.min(240, 255 * clamp(wet));
    }
    if (j % 128 === 0) progress(0.6 + 0.25 * (j / size));
  }

  const river = carve(h, size, mask);
  soften(h, size);
  dredge(h, size);
  const streams = digStreams(h, size, mask, options.kept ?? []);
  // No surf breaks in the canal, so the shoreline is measured before it is dug.
  const coast = coastDistance(h, size, Math.min(1025, size));
  canal(h, size, mask);
  // Nor in its tail or along the quay: as far as the surf knows, that is deep water.
  const m = WORLD_SIZE / (coast.size - 1);
  for (const [x0, z0, x1, z1] of [[LOCK.walls.x0, LOCK.z - 13, LOCK.cut.x1, LOCK.z + 13], [QUAY.edge.x1 - 6, LOCK.z + 13, QUAY.edge.x1 + 28, QUAY.edge.z1]] as const) {
    for (let j = Math.ceil((z0 + HALF) / m); j <= (z1 + HALF) / m; j++) {
      for (let i = Math.ceil((x0 + HALF) / m); i <= (x1 + HALF) / m; i++) coast.distance[j * coast.size + i] = 200;
    }
  }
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
  progress(0.97);
  progress(1);
  return { size, height: h, mask, river, streams, coast };
}

/** Fast lookups on finished ground: what the player, the trees and the tests stand on. */
export class Ground {
  readonly terrain: Terrain;
  private readonly scale: number;

  constructor(terrain: Terrain) {
    this.terrain = terrain;
    this.scale = (terrain.size - 1) / WORLD_SIZE;
  }

  /** Height of the finest drawn mesh, whose squares are split from top right to bottom left. */
  height(x: number, z: number): number {
    const { size: n, height: h } = this.terrain;
    const u = clamp((x + HALF) * this.scale, 0, n - 1.001);
    const v = clamp((z + HALF) * this.scale, 0, n - 1.001);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fu = u - i;
    const fv = v - j;
    const k = j * n + i;
    const right = h[k + 1]!;
    const below = h[k + n]!;
    if (fu + fv < 1) return h[k]! + (right - h[k]!) * fu + (below - h[k]!) * fv;
    const far = h[k + n + 1]!;
    return far + (below - far) * (1 - fu) + (right - far) * (1 - fv);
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

  /** One of the mask channels, 0 to 1: 0 path, 1 moisture, 2 rock, 3 sky. */
  mask(x: number, z: number, channel: 0 | 1 | 2 | 3): number {
    const n = this.terrain.size;
    const i = clamp(Math.round((x + HALF) * this.scale), 0, n - 1);
    const j = clamp(Math.round((z + HALF) * this.scale), 0, n - 1);
    return this.terrain.mask[(j * n + i) * 4 + channel]! / 255;
  }
}
