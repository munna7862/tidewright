import { clamp, smoothstep, wrapAngle } from '../core/math.ts';
import { fbm2, hash2, noise2 } from '../core/noise.ts';
import { nearestOnLine } from '../core/spline.ts';
import { toStream } from './waterways.ts';
import { BLOCK, COPSE, HALF, HIDEAWAY, JETTY, LOCK, MERROW, THING_SPOTS, MILL, PADS, PLACES, QUAY, RIVER_HALF_WIDTH, TARN, LIGHT, PASTURES, STONES } from './layout.ts';
import type { Ground, Terrain } from './terrain.ts';

export const SPECIES = ['pine', 'oak', 'birch', 'thorn', 'gorse', 'palm', 'bamboo', 'banana', 'mango', 'flame', 'treefern'] as const;
export type Species = (typeof SPECIES)[number];

/** One list per kind: x, y, z, size, turn, tint, lean x, lean z for each. */
export const STRIDE = 8;
export interface Scatter {
  plants: Record<Species, Float32Array>;
  /** Boulders in three shapes. */
  rocks: Float32Array[];
  /** How many of each kind came before the deep forest did. */
  first: Record<Species, number>;
  /** Round things you cannot walk through: x, z, radius, top. */
  solids: Float32Array;
}

const SEED = 9041;
export const SPACING = 4.6;

/** Ground that nothing big may stand on. */
function kept(ground: Ground, x: number, z: number, room: number): boolean {
  for (const p of PADS) if (Math.hypot(x - p.x, z - p.z) < p.inner + 5 + room) return true;
  if (Math.hypot(x - TARN.x, z - TARN.z) < TARN.radius + 7) return true;
  if (Math.hypot(x - THING_SPOTS.windlass.x, z - THING_SPOTS.windlass.z) < 5 + room) return true;
  if (Math.hypot(x - BLOCK.x, z - BLOCK.z) < 6 + room) return true;
  if (x > JETTY.x0 - 7 && x < JETTY.x1 + 7 && z > JETTY.z0 - 6 && z < JETTY.z1 + 14) return true;
  if (Math.abs(z - LOCK.z) < 14 + room && x > LOCK.pool.x0 - 10 && x < LOCK.cut.x1 + 8) return true;
  for (let a = 0; a < 6; a++) {
    if (ground.mask(x + Math.cos(a * 1.047) * (1.6 + room), z + Math.sin(a * 1.047) * (1.6 + room), 0) > 0.1) return true;
  }
  return ground.mask(x, z, 0) > 0.05;
}

/** The mill has to be seen from the beach, so no tall trees stand near it or in between. */
function inTheWay(x: number, z: number): boolean {
  if (Math.hypot(x - MILL.x, z - MILL.z) < 55) return true;
  const bay = PLACES.find((p) => p.id === 'landing')!;
  const near = nearestOnLine([[MILL.x, MILL.z], [bay.x, bay.z]], x, z);
  return near.dist < 26 && near.t < 0.75;
}

/** Trees of warm shores and sheltered valleys: how far each stands from others, and the radius of what stops your feet. */
const WARM = {
  palm: { room: 3.4, trunk: 0.2 }, bamboo: { room: 3.0, trunk: 0.62 }, banana: { room: 2.6, trunk: 0.17 }, mango: { room: 6, trunk: 0.38 },
} as const;

/** Keeps trees from standing in each other, and in rocks. */
function crowding(plants: Record<Species, number[]>, rocks: readonly number[][]): { take: (x: number, z: number, r: number) => void; free: (x: number, z: number, room: number) => boolean } {
  const taken = new Map<number, [number, number, number][]>();
  const key = (x: number, z: number): number => Math.floor((z + HALF) / 10) * 1000 + Math.floor((x + HALF) / 10);
  const take = (x: number, z: number, r: number): void => {
    const k = key(x, z);
    const list = taken.get(k);
    if (list) list.push([x, z, r]);
    else taken.set(k, [[x, z, r]]);
  };
  for (const s of SPECIES) for (let i = 0; i < plants[s].length; i += STRIDE) take(plants[s][i]!, plants[s][i + 2]!, s === 'gorse' ? -1 : 0);
  for (const list of rocks) for (let i = 0; i < list.length; i += STRIDE) take(list[i]!, list[i + 2]!, list[i + 3]! - 1.6);
  const free = (x: number, z: number, room: number): boolean => {
    const mid = key(x, z);
    for (const d of [-1001, -1000, -999, -1, 0, 1, 999, 1000, 1001]) for (const [a, b, r] of taken.get(mid + d) ?? []) if (Math.hypot(a - x, b - z) < room + r) return false;
    return true;
  };
  return { take, free };
}

/**
 * They came to the island after everything else, so they stand only where there is
 * room between what was there before.
 */
function warm(ground: Ground, plants: Record<Species, number[]>, rocks: readonly number[][], solids: number[], nearRiver: (x: number, z: number) => number): void {
  const { take, free } = crowding(plants, rocks);
  const n = Math.floor((HALF * 2) / SPACING);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const h = (k: number): number => hash2(i, j, SEED + 200 + k);
      const x = (i + 0.1 + 0.8 * h(1)) * SPACING - HALF;
      const z = (j + 0.1 + 0.8 * h(2)) * SPACING - HALF;
      // The south and the east are out of the cold wind.
      const mild = smoothstep(60, 330, z + 0.25 * x) * smoothstep(-640, -260, x);
      if (mild <= 0) continue;
      const y = ground.height(x, z);
      if (y < 1.95 || y > 60) continue;
      const slope = ground.slope(x, z, 2);
      if (slope > 0.5) continue;
      if (x > QUAY.edge.x0 - 4 && x < QUAY.basin.x1 && z > QUAY.basin.z0 && z < QUAY.edge.z1 + 4) continue;
      const stream = nearRiver(x, z);
      if (stream < 9.5 || toStream(ground, x, z) < 1.6) continue;
      const patch = noise2(x / 34, z / 34, SEED + 201);
      const hide = HIDEAWAY.map((p) => Math.exp(-((Math.hypot(x - p.x, z - p.z) / p.r) ** 4)));
      const rock = Math.hypot(x - MERROW.x, z - MERROW.z) < 46 ? 0.14 : 0;
      const palm = rock + smoothstep(6.5, 4.2, y) * smoothstep(0.32, 0.18, slope) * (0.05 + 0.34 * smoothstep(-0.05, 0.4, patch));
      const bamboo = 0.62 * hide[0]! + smoothstep(44, 30, stream) * smoothstep(48, 30, y) * 0.62 * smoothstep(0.08, 0.2, patch);
      const banana = 0.55 * hide[1]! + smoothstep(70, 46, stream) * smoothstep(40, 26, y) * 0.3 * smoothstep(0.02, 0.2, -patch);
      const mango = 0.5 * hide[2]! + smoothstep(5, 9, y) * smoothstep(50, 34, y) * smoothstep(0.35, 0.2, slope) * 0.02;
      let pick = h(3);
      for (const [kind, chance] of [['palm', palm], ['bamboo', bamboo], ['banana', banana], ['mango', mango]] as const) {
        if (pick >= chance * mild) {
          pick -= chance * mild;
          continue;
        }
        const { room, trunk } = WARM[kind];
        if (toStream(ground, x, z) < 1.4 || (kind !== 'banana' && inTheWay(x, z)) || kept(ground, x, z, 1.2) || !free(x, z, room)) break;
        const size = 0.84 + 0.32 * h(4);
        // Palms lean out over the beach; the others stand straight.
        const [gx, gz] = kind === 'palm' ? ground.gradient(x, z, 6) : [0, 0];
        const lean = kind === 'palm' ? 0.12 / Math.max(0.05, Math.hypot(gx, gz)) : 0;
        plants[kind].push(x, y - 0.08, z, size, h(6) * Math.PI * 2, h(7), -gx * lean + (h(8) - 0.5) * 0.06, -gz * lean + (h(9) - 0.5) * 0.06);
        solids.push(x, z, trunk * size, y + 6);
        take(x, z, 0);
        break;
      }
    }
  }
}

/** Metres between the places where the deep forest tries to grow a tree. */
export const DEEP = 5;
/** Ground where no forest closes in: to build on, to graze, and to see what matters. */
const GLADES: readonly (readonly [number, number, number])[] = [
  [58, 642, 60], [MILL.x, MILL.z, 72], [520, 466, 58], [LIGHT.x, LIGHT.z, 60], [STONES.x, STONES.z, 40], [-6, -356, 46], [MERROW.x, MERROW.z, 90],
  ...PASTURES.map((p) => [p.x, p.z, 40] as const), [-122, 498, 14], [184, -180, 20], [-250, 470, 34], [330, 420, 42], [60, 150, 38], [330, -20, 30],
];
/** How close together each kind stands, and how thick its trunk is. */
const GROWS = {
  pine: { room: 3.1, trunk: 0.32 }, oak: { room: 4.1, trunk: 0.42 }, birch: { room: 3.1, trunk: 0.2 }, palm: { room: 3.2, trunk: 0.2 }, bamboo: { room: 3, trunk: 0.62 },
  banana: { room: 2.7, trunk: 0.17 }, mango: { room: 5.2, trunk: 0.38 }, flame: { room: 4.8, trunk: 0.34 }, treefern: { room: 2.6, trunk: 0.16 },
} as const;
type Grown = keyof typeof GROWS;

/** How much the forest wants a spot, 0 to 1: nothing in the glades and on the moor, all of it in the sheltered valleys. */
export function shelter(ground: Ground, x: number, z: number, y: number): number {
  let open = 1;
  for (const [a, b, r] of GLADES) open = Math.min(open, smoothstep(r, r + 18, Math.hypot(x - a, z - b)));
  if (open <= 0) return 0;
  const patch = smoothstep(-0.48, -0.26, fbm2(x / 130, z / 130, SEED + 400, 3));
  const wind = 0.12 + 0.88 * smoothstep(-700, -430, x);
  return open * patch * wind * smoothstep(3.4, 7, y) * smoothstep(240, 150, y) * (0.7 + 0.3 * smoothstep(0.15, 0.45, ground.mask(x, z, 1)));
}

/**
 * The deep forest, which closed the gaps between the first trees. Each kind keeps to
 * the ground it likes, and gathers in groves. `share` leaves trees out for slow machines.
 */
function deep(ground: Ground, plants: Record<Species, number[]>, rocks: readonly number[][], solids: number[], nearRiver: (x: number, z: number) => number, share: number): void {
  const { take, free } = crowding(plants, rocks);
  const n = Math.floor((HALF * 2) / DEEP);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const h = (k: number): number => hash2(i, j, SEED + 420 + k);
      const x = (i + 0.08 + 0.84 * h(1)) * DEEP - HALF;
      const z = (j + 0.08 + 0.84 * h(2)) * DEEP - HALF;
      const y = ground.height(x, z);
      if (y < 3.4 || y > 240) continue;
      const wants = shelter(ground, x, z, y);
      if (h(3) > wants * 0.86) continue;
      if (ground.slope(x, z, 2) > 0.72) continue;
      const brook = toStream(ground, x, z);
      const water = Math.min(nearRiver(x, z) - 9.5, brook - 1.6);
      if (water < 0) continue;
      const mild = smoothstep(60, 330, z + 0.25 * x) * smoothstep(-640, -260, x);
      const wet = smoothstep(46, 8, water);
      const grove = (k: number): number => 0.25 + 1.6 * smoothstep(-0.25, 0.4, noise2(x / 42, z / 42, SEED + 440 + k));
      const weights: [Grown, number][] = [
        ['pine', (0.05 + smoothstep(48, 100, y)) * grove(0)],
        ['oak', 0.75 * smoothstep(115, 55, y) * smoothstep(5, 14, y) * grove(1)],
        ['birch', 0.42 * smoothstep(160, 90, y) * smoothstep(5, 14, y) * grove(2)],
        ['flame', 0.13 * mild * smoothstep(64, 34, y) * grove(3)],
        ['mango', 0.14 * mild * smoothstep(52, 34, y) * grove(4)],
        ['palm', 1.1 * mild * smoothstep(17, 6, y) * grove(5)],
        ['banana', 0.5 * mild * wet * smoothstep(44, 28, y) * grove(6)],
        ['bamboo', 0.4 * mild * wet * smoothstep(50, 34, y) * grove(7)],
        ['treefern', (0.85 * wet + 0.1) * smoothstep(135, 80, y) * grove(8)],
      ];
      let pick = h(4) * weights.reduce((sum, [, w]) => sum + w, 0);
      const kind = (weights.find(([, w]) => (pick -= w) <= 0) ?? weights[0]!)[0];
      const { room, trunk } = GROWS[kind];
      if ((kind !== 'banana' && kind !== 'treefern' && inTheWay(x, z)) || kept(ground, x, z, 2.1) || !free(x, z, room)) continue;
      // A tree that is left out still keeps its place, so that a thinner forest has no tree of its own.
      take(x, z, 0);
      if (h(10) > share) continue;
      const size = 0.78 + 0.4 * h(5);
      plants[kind].push(x, y - 0.1, z, size, h(6) * Math.PI * 2, h(7), (h(8) - 0.5) * 0.07, (h(9) - 0.5) * 0.07);
      solids.push(x, z, trunk * size, y + 6);
    }
  }
}

export function scatter(ground: Ground, share = 1): Scatter {
  const plants: Record<Species, number[]> = { pine: [], oak: [], birch: [], thorn: [], gorse: [], palm: [], bamboo: [], banana: [], mango: [], flame: [], treefern: [] };
  const rocks: number[][] = [[], [], []];
  const solids: number[] = [];
  const wood = PLACES.find((p) => p.id === 'pines')!;
  const river = ground.terrain.river.points;
  const nearRiver = (x: number, z: number): number => {
    let best = 1e9;
    for (let i = 0; i < river.length; i += 2) best = Math.min(best, (river[i]![0] - x) ** 2 + (river[i]![1] - z) ** 2);
    return Math.sqrt(best);
  };

  const n = Math.floor((HALF * 2) / SPACING);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const h = (k: number): number => hash2(i, j, SEED + k);
      const x = (i + 0.1 + 0.8 * h(1)) * SPACING - HALF;
      const z = (j + 0.1 + 0.8 * h(2)) * SPACING - HALF;
      const y = ground.height(x, z);
      if (y < 2.2) continue;
      const slope = ground.slope(x, z, 2);
      if (slope > 0.75) continue;
      const moist = ground.mask(x, z, 1);
      const clump = fbm2(x / 95, z / 95, SEED + 10, 3);
      const stream = nearRiver(x, z);
      if (stream < 9.5 || toStream(ground, x, z) < 1.6) continue;
      const shore = smoothstep(4, 12, y);
      const lee = smoothstep(-650, -100, x);

      const pine = shore * smoothstep(215, 150, y) * clamp(
        1.25 * Math.exp(-(((x - wood.x) / 270) ** 2) - ((z - wood.z) / 210) ** 2)
          + 0.55 * smoothstep(0.12, 0.5, clump) * lee * smoothstep(20, 70, y) - 0.12,
      );
      const valley = Math.exp(-((stream / 70) ** 2));
      const copse = Math.exp(-((Math.hypot(x - COPSE.x, z - COPSE.z) / COPSE.radius) ** 4));
      const oak = 0.75 * copse + shore * smoothstep(95, 50, y) * lee * clamp(0.62 * valley + 0.95 * smoothstep(0.16, 0.46, clump) * smoothstep(0.3, 0.6, moist) - 0.05);
      const birch = 0.3 * copse + shore * smoothstep(150, 90, y) * lee * clamp(0.3 * valley + 0.42 * smoothstep(0.05, 0.4, -clump) * smoothstep(0.35, 0.65, moist));
      const thorn = shore * smoothstep(120, 60, y) * 0.022;
      const gorse = smoothstep(3, 7, y) * smoothstep(130, 70, y) * 0.34 * smoothstep(0.12, 0.5, noise2(x / 60, z / 60, SEED + 11)) * smoothstep(0.6, 0.35, moist);

      let pick = h(3) * 1.12;
      const chances: [Species, number][] = [['pine', pine * 0.8], ['oak', oak * 0.42], ['birch', birch * 0.5], ['thorn', thorn], ['gorse', gorse]];
      for (const [kind, chance] of chances) {
        if (pick >= chance) {
          pick -= chance;
          continue;
        }
        const small = kind === 'gorse' || kind === 'thorn';
        if (!small && inTheWay(x, z)) break;
        if (kept(ground, x, z, small ? 0.4 : 1.2)) break;
        const edge = small ? 1 : 0.72 + 0.4 * h(5);
        const size = edge * (0.82 + 0.36 * h(4));
        // Trees on open ground lean away from the west wind that has blown on them all their lives.
        const open = smoothstep(200, -500, x) * 0.13;
        plants[kind].push(x, y - 0.12, z, size, h(6) * Math.PI * 2, h(7), open + (h(8) - 0.5) * 0.05, (h(9) - 0.5) * 0.06);
        if (kind !== 'gorse') solids.push(x, z, (kind === 'oak' ? 0.42 : kind === 'pine' ? 0.32 : 0.2) * size, y + 6);
        break;
      }
    }
  }

  const cell = 7.5;
  const m = Math.floor((HALF * 2) / cell);
  for (let j = 0; j < m; j++) {
    for (let i = 0; i < m; i++) {
      const h = (k: number): number => hash2(i, j, SEED + 50 + k);
      const x = (i + h(1)) * cell - HALF;
      const z = (j + h(2)) * cell - HALF;
      const y = ground.height(x, z);
      if (y < -7) continue;
      const slope = ground.slope(x, z, 3);
      const scree = smoothstep(0.3, 0.62, slope) * smoothstep(1.4, 0.8, slope);
      const field = smoothstep(0.25, 0.6, noise2(x / 80, z / 80, SEED + 60));
      const shore = smoothstep(-5, 0, y) * smoothstep(3.4, 1, y) * (0.1 + 0.9 * smoothstep(0.12, 0.4, slope));
      const chance = 0.03 + 0.42 * scree * field + 0.16 * field * smoothstep(60, 150, y) + 0.55 * shore;
      if (h(3) > chance) continue;
      const big = h(4) ** 4;
      const size = 0.28 + 1.0 * h(5) ** 2 + 2.3 * big * (0.35 + scree + shore);
      if (kept(ground, x, z, size)) continue;
      const kind = Math.min(2, Math.floor(h(6) * 3));
      rocks[kind]!.push(x, y - size * 0.22, z, size, h(7) * Math.PI * 2, h(8), (h(9) - 0.5) * 0.5, (h(10) - 0.5) * 0.5);
      if (size > 0.75) solids.push(x, z, size * 0.82, y + size * 0.5);
    }
  }
  pebbles(ground, rocks, solids);
  warm(ground, plants, rocks, solids, nearRiver);
  const first = Object.fromEntries(SPECIES.map((s) => [s, plants[s].length / STRIDE])) as Record<Species, number>;
  deep(ground, plants, rocks, solids, nearRiver, share);
  const pack = (a: number[]): Float32Array => new Float32Array(a);
  return {
    plants: Object.fromEntries(SPECIES.map((s) => [s, pack(plants[s])])) as Record<Species, Float32Array>,
    rocks: rocks.map(pack),
    solids: pack(solids),
    first,
  };
}

/** Stones that the water has brought down, in the beds of the river and the streams and along their edges. */
function pebbles(ground: Ground, rocks: readonly number[][], solids: number[]): void {
  const { river, streams } = ground.terrain;
  [river, ...streams].forEach((line, w) => {
    const half = w ? streams[w - 1]!.half : RIVER_HALF_WIDTH;
    for (let i = 1; i < line.points.length - 1; i++) {
      if (line.levels[i]! < 0.4) break;
      const [ax, az] = line.points[i]!;
      const [bx, bz] = line.points[i + 1]!;
      const len = Math.hypot(bx - ax, bz - az);
      const steep = clamp((line.levels[i - 1]! - line.levels[i + 1]!) / len / 2);
      for (let k = 0; k < (w ? 2 : 6); k++) {
        const h = (q: number): number => hash2(i * 8 + k, w, SEED + 300 + q);
        if (h(1) > 0.5 + 0.4 * steep) continue;
        // Most lie along the edges, where the water drops them.
        const side = (h(2) < 0.5 ? -1 : 1) * half * (h(3) < 0.3 ? h(4) * 0.8 : 0.85 + 0.5 * h(4));
        const t = h(5);
        const x = ax + (bx - ax) * t - ((bz - az) / len) * side;
        const z = az + (bz - az) * t + ((bx - ax) / len) * side;
        const size = (0.16 + 0.34 * h(6) ** 2 + (h(7) > 0.86 ? 0.5 + 0.5 * h(8) : 0)) * (w ? 0.9 : 1.15);
        if (Math.hypot(x - TARN.x, z - TARN.z) < TARN.radius || kept(ground, x, z, size)) continue;
        const y = ground.height(x, z);
        rocks[Math.min(2, Math.floor(h(9) * 3))]!.push(x, y - size * 0.3, z, size, h(10) * Math.PI * 2, h(11), (h(12) - 0.5) * 0.4, (h(13) - 0.5) * 0.4);
        if (size > 0.75) solids.push(x, z, size * 0.82, y + size * 0.5);
      }
    }
  });
}

/** Marks where big rocks lie, so that no grass grows through them. */
export function stampRocks(terrain: Terrain, all: Scatter): void {
  const { size: n, mask } = terrain;
  const cell = (HALF * 2) / (n - 1);
  for (const list of all.rocks) {
    for (let i = 0; i < list.length; i += STRIDE) {
      const r = list[i + 3]! * 0.95;
      const u = (list[i]! + HALF) / cell;
      const v = (list[i + 2]! + HALF) / cell;
      const span = Math.ceil(r / cell) + 1;
      for (let b = Math.floor(v) - span; b <= v + span; b++) {
        for (let a = Math.floor(u) - span; a <= u + span; a++) {
          if (a < 0 || b < 0 || a >= n || b >= n) continue;
          // Fades over one sample, which keeps small rocks from marking too much.
          const cover = clamp((r - Math.hypot(a - u, b - v) * cell) / cell + 0.5);
          const k = (b * n + a) * 4 + 2;
          mask[k] = Math.max(mask[k]!, cover * 255);
        }
      }
    }
  }
}

/** A round wall with one doorway. */
export interface Ring {
  x: number;
  z: number;
  inner: number;
  outer: number;
  /** Direction of the door, and half its width in metres. */
  door: number;
  doorHalf: number;
  /** Floor inside, and the top of the wall. */
  y: number;
  top: number;
}

/** Feet can step up this much without jumping. */
export const STEP = 0.45;

/** Anything that is neither round nor a ring: it answers for itself. */
export interface Shape {
  x: number;
  z: number;
  /** It matters to nobody further away than this. */
  reach: number;
  floor(x: number, z: number, y: number): number;
  push(x: number, z: number, y: number, radius: number): [number, number];
}

/** Finds and pushes against round obstacles quickly. */
export class Solids {
  private readonly cells = new Map<number, number[]>();
  private readonly data: number[] = [];

  private readonly rings: Ring[] = [];
  private readonly shapes: Shape[] = [];

  constructor(list: Float32Array = new Float32Array()) {
    for (let i = 0; i < list.length; i += 4) this.add(list[i]!, list[i + 1]!, list[i + 2]!, list[i + 3]!);
  }

  /** Changes how tall a round thing is; -Infinity takes it away. `id` counts them in the order they were added. */
  cut(id: number, top: number): void {
    this.data[id * 4 + 3] = top;
  }

  /** Gives its number, for `cut`. */
  add(x: number, z: number, radius: number, top: number): number {
    const id = this.data.length;
    this.data.push(x, z, radius, top);
    const r = radius + 0.5;
    for (let j = Math.floor((z - r) / 8); j <= Math.floor((z + r) / 8); j++) {
      for (let i = Math.floor((x - r) / 8); i <= Math.floor((x + r) / 8); i++) {
        const key = (j + 500) * 1000 + i + 500;
        const list = this.cells.get(key);
        if (list) list.push(id);
        else this.cells.set(key, [id]);
      }
    }
    return id / 4;
  }

  ring(ring: Ring): void {
    this.rings.push(ring);
  }

  shape(shape: Shape): void {
    this.shapes.push(shape);
  }

  /** A block with straight sides, square to the map. You can stand on it. */
  block(x0: number, z0: number, x1: number, z1: number, top: number): void {
    const x = (x0 + x1) / 2;
    const z = (z0 + z1) / 2;
    this.shape({
      x, z, reach: Math.hypot(x1 - x0, z1 - z0) / 2 + 0.6,
      floor: (px, pz, y) => (px > x0 && px < x1 && pz > z0 && pz < z1 && y > top - STEP ? top : -Infinity),
      push: (px, pz, y, r) => {
        if (y > top - STEP || px < x0 - r || px > x1 + r || pz < z0 - r || pz > z1 + r) return [px, pz];
        const out = [px - (x0 - r), x1 + r - px, pz - (z0 - r), z1 + r - pz];
        const least = out.indexOf(Math.min(...out));
        if (least === 0) return [x0 - r, pz];
        if (least === 1) return [x1 + r, pz];
        return [px, least === 2 ? z0 - r : z1 + r];
      },
    });
  }

  /** The top of anything low enough to stand on here, or -Infinity. */
  floor(x: number, z: number, y: number): number {
    const list = this.cells.get((Math.floor(z / 8) + 500) * 1000 + Math.floor(x / 8) + 500);
    let best = -Infinity;
    for (const r of this.rings) {
      if (Math.hypot(x - r.x, z - r.z) < r.outer && y > r.y - STEP) best = Math.max(best, r.y);
    }
    for (const s of this.shapes) {
      if (Math.abs(x - s.x) < s.reach && Math.abs(z - s.z) < s.reach) best = Math.max(best, s.floor(x, z, y));
    }
    for (const id of list ?? []) {
      const top = this.data[id + 3]!;
      const d2 = (x - this.data[id]!) ** 2 + (z - this.data[id + 1]!) ** 2;
      if (d2 < this.data[id + 2]! ** 2 && y > top - STEP && top > best) best = Math.max(best, top);
    }
    return best;
  }

  push(x: number, z: number, y: number, radius: number): [number, number] {
    for (const w of this.rings) {
      const dx = x - w.x;
      const dz = z - w.z;
      const r = Math.hypot(dx, dz);
      if (r > w.outer + radius || r < w.inner - radius || y > w.top) continue;
      const off = wrapAngle(Math.atan2(dz, dx) - w.door) * r;
      const room = w.doorHalf - radius * 0.8;
      if (Math.abs(off) < room) continue;
      let to = r > (w.inner + w.outer) / 2 ? w.outer + radius : w.inner - radius;
      let angle = Math.atan2(dz, dx);
      if (Math.abs(off) < w.doorHalf + radius && r > w.inner && r < w.outer) {
        // Brushing a door post: stay in the doorway.
        to = r;
        angle = w.door + (Math.sign(off) * room) / r;
      }
      x = w.x + Math.cos(angle) * to;
      z = w.z + Math.sin(angle) * to;
    }
    for (const s of this.shapes) {
      if (Math.abs(x - s.x) < s.reach && Math.abs(z - s.z) < s.reach) [x, z] = s.push(x, z, y, radius);
    }
    const list = this.cells.get((Math.floor(z / 8) + 500) * 1000 + Math.floor(x / 8) + 500);
    if (!list) return [x, z];
    for (const id of list) {
      const dx = x - this.data[id]!;
      const dz = z - this.data[id + 1]!;
      const min = this.data[id + 2]! + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min || y > this.data[id + 3]! - STEP) continue;
      const d = Math.sqrt(d2);
      if (d < 1e-4) x += min;
      else {
        x = this.data[id]! + (dx / d) * min;
        z = this.data[id + 1]! + (dz / d) * min;
      }
    }
    return [x, z];
  }
}
