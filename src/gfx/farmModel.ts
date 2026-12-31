import * as THREE from 'three';
import { clamp, smoothstep } from '../core/math.ts';
import { hash2, makeRng } from '../core/noise.ts';
import { BEDS, CROP_KINDS, roosting, tilled, TROUGH, type Crop } from '../game/farm.ts';
import { MAKES, type BuiltBoat } from '../game/boat.ts';
import { COOP, floats, inward, outward, plan, QUERN, SHED, TOIL, type HomeState } from '../game/homes.ts';
import type { Homestead } from '../game/homestead.ts';
import { HALF, WORLD_SIZE } from '../world/layout.ts';
import type { Ground } from '../world/terrain.ts';
import { boatPiece } from './boatModel.ts';
import { Herd } from './beastModel.ts';
import { Part } from './craft.ts';
import { G } from './globals.ts';
import { Kit, type Finish } from './kit.ts';
import { Beds, Rows, ROWS, type Plant } from './plants.ts';

const wood = (tone: number): Finish => ({ stuff: 'wood', tone });
const ROPE: Finish = { stuff: 'rope' };

/** Height of the ground at a spot of a plot, measured from the plot's own height. */
type Lie = (x: number, z: number) => number;

/** Where the posts of a fence stand, side by side from the gate round to the gate again. */
function stakes(h: HomeState, gap: number): [number, number][] {
  const { w, d, gate } = plan(h);
  const run = (a: readonly [number, number], b: readonly [number, number]): [number, number][] => {
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / gap));
    return Array.from({ length: n }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
  };
  const [r, l] = [gate.x + gate.half, gate.x - gate.half];
  return [...run([r, d], [w, d]), ...run([w, d], [w, -d]), ...run([w, -d], [-w, -d]), ...run([-w, -d], [-w, d]), ...run([-w, d], [l, d]), [l, d]];
}

/** Metres between the posts. Big plots have open fences of long rails. */
const spacing = (h: HomeState): number => (h.kind === 'field' || h.kind === 'byre' ? 2.25 : 1.45);

function posts(k: Kit, h: HomeState, lie: Lie): void {
  const rng = makeRng(31);
  const list = stakes(h, spacing(h));
  list.forEach(([x, z], i) => {
    const y = lie(x, z);
    const tall = (i === 0 || i === list.length - 1 ? 1.28 : 1.02) + rng() * 0.05;
    k.box(x, y + tall / 2 - 0.25, z, 0.1, tall + 0.5, 0.1, wood(0.36 + rng() * 0.14));
  });
}

function rails(k: Kit, h: HomeState, lie: Lie): void {
  const rng = makeRng(47);
  const list = stakes(h, spacing(h));
  const hens = h.kind === 'yard';
  for (let i = 0; i < list.length - 1; i++) {
    const [a, b] = [list[i]!, list[i + 1]!];
    const [ya, yb] = [lie(...a), lie(...b)];
    // Rails run outside the posts, and the pales or the wattle outside those.
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [ox, oz] = [((b[1] - a[1]) / long) * 0.06, (-(b[0] - a[0]) / long) * 0.06];
    const at = (t: number, up: number, out: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t - ox * out, ya + (yb - ya) * t + up, a[1] + (b[1] - a[1]) * t - oz * out];
    if (hens) {
      // Willow woven between the posts, close enough for a hen.
      for (let j = 0; j < 9; j++) {
        const y = 0.06 + j * 0.095;
        const bend = (j % 2 ? 1 : -1) * 0.8;
        for (let s = 0; s < 3; s++) k.beam(at(s / 3 - 0.01, y + rng() * 0.012, s % 2 ? bend : -bend), at((s + 1) / 3 + 0.01, y + rng() * 0.012, s % 2 ? -bend : bend), 0.034, 0.046, wood(0.55 + rng() * 0.35));
      }
      continue;
    }
    if (spacing(h) > 2) {
      for (const y of [0.3, 0.62, 0.92]) k.beam(at(-0.05, y + (rng() - 0.5) * 0.05, 1), at(1.05, y + (rng() - 0.5) * 0.05, 1), 0.05, 0.1 + rng() * 0.03, wood(0.42 + rng() * 0.2));
      continue;
    }
    for (const y of [0.34, 0.74]) k.beam(at(-0.02, y, 1), at(1.02, y, 1), 0.045, 0.085, wood(0.45 + rng() * 0.12));
    const n = Math.max(3, Math.round(long / 0.185));
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n;
      const tall = 0.84 + 0.05 * Math.sin(j * 1.9 + i) + rng() * 0.04;
      const p = at(t, 0.05, 1.7);
      k.beam(p, [p[0], p[1] + tall, p[2]], Math.abs(ox) > Math.abs(oz) ? 0.022 : 0.075, Math.abs(ox) > Math.abs(oz) ? 0.075 : 0.022, wood(0.42 + rng() * 0.32));
    }
  }
  // The gate stands open, folded back against the fence inside.
  const { d, gate } = plan(h);
  const y = lie(gate.x - gate.half, d - 0.5);
  k.move(gate.x - gate.half - 0.02, y, d - 0.08, () => k.turn('y', 1.95, () => {
    const wide = gate.half * 1.7;
    for (const up of [0.24, 0.78]) k.box(wide / 2 + 0.02, up, 0, wide, 0.07, 0.035, wood(0.5));
    for (let i = 0; i < 6; i++) k.box(0.09 + (i * (wide - 0.13)) / 5, 0.52, 0.03, 0.08, 0.86 + 0.09 * Math.sin((i / 5) * Math.PI), 0.022, wood(0.5 + (i % 3) * 0.1));
    k.beam([0.06, 0.24, -0.02], [wide - 0.03, 0.78, -0.02], 0.03, 0.06, wood(0.45));
  }));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) k.move(gate.x + s * gate.half, lie(gate.x + s * gate.half, d) + 0.72 + i * 0.028, d, () => k.turn('y', i * 0.8, () => k.lathe([[0.066, 0], [0.084, 0.014], [0.066, 0.028]], 8, ROPE)));
  }
}

function barrel(k: Kit, h: HomeState, lie: Lie): void {
  const { w, d } = plan(h);
  const [x, z] = [w - 0.55, d + 0.52];
  k.move(x, lie(x, z) - 0.03, z, () => {
    k.lathe([[0.25, 0], [0.3, 0.2], [0.315, 0.4], [0.3, 0.6], [0.26, 0.8], [0.225, 0.8], [0.225, 0.66]], 16, wood(0.38));
    k.lathe([[0.232, 0.7], [0.001, 0.7]], 16, { stuff: 'glass' });
    for (const [y, r] of [[0.13, 0.288], [0.6, 0.303], [0.27, 0.313]] as const) k.move(0, y, 0, () => k.lathe([[r, 0], [r + 0.007, 0.004], [r + 0.007, 0.036], [r, 0.04]], 16, { stuff: 'iron' }));
    // A watering can waits beside it, and the tin of seeds on a stump.
    k.move(-0.55, 0.02, 0.05, () => can(k));
    k.move(-0.02, 0.8, -0.03, () => k.box(0.2, 0.012, 0, 0.12, 0.024, 0.52, wood(0.7)));
    k.move(0.2, 0.825, 0.05, () => k.lathe([[0.001, 0], [0.05, 0], [0.05, 0.085], [0.054, 0.085], [0.054, 0.105], [0.001, 0.108]], 14, { stuff: 'paint', tone: 0.5 }));
  });
}

/** A watering can of beaten tin, standing on y 0, its spout along +x. */
export function can(k: Kit): void {
  const tin: Finish = { stuff: 'iron', tone: 0.95 };
  k.lathe([[0.001, 0], [0.105, 0], [0.11, 0.02], [0.1, 0.2], [0.085, 0.215], [0.075, 0.2]], 16, tin);
  k.beam([0.09, 0.05, 0], [0.31, 0.25, 0], 0.028, 0.028, tin);
  k.move(0.32, 0.262, 0, () => k.turn('z', -0.85, () => k.lathe([[0.016, -0.02], [0.05, 0.03], [0.05, 0.036], [0.001, 0.04]], 12, { stuff: 'brass' })));
  const arc = Array.from({ length: 7 }, (_, i): [number, number, number] => [-0.09 + 0.17 * (i / 6), 0.2 + 0.125 * Math.sin((i / 6) * Math.PI), 0]);
  for (let i = 0; i < 6; i++) k.beam(arc[i]!, arc[i + 1]!, 0.02, 0.012, tin);
}

function coop(k: Kit, lie: Lie): void {
  const { x, z, w, d } = COOP;
  const y = Math.max(lie(x - w, z - d), lie(x + w, z + d), lie(x + w, z - d), lie(x - w, z + d)) + 0.3;
  const rng = makeRng(53);
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const [px, pz] = [x + a * (w - 0.12), z + b * (d - 0.12)];
    k.box(px, (y + lie(px, pz)) / 2 - 0.1, pz, 0.11, y - lie(px, pz) + 0.25, 0.11, wood(0.35));
  }
  k.box(x, y, z, w * 2, 0.07, d * 2, wood(0.5));
  const tall = (dz: number): number => 1.12 - Math.abs(dz) * 0.42;
  const n = 11;
  for (let i = 0; i < n; i++) {
    const bx = x - w + ((i + 0.5) * 2 * w) / n;
    for (const s of [-1, 1]) {
      const door = s > 0 && Math.abs(bx - x) < 0.22;
      const top = tall(d) - 0.02;
      const from = door ? 0.5 : 0;
      k.box(bx, y + (top + from) / 2, z + s * (d - 0.02), (2 * w) / n - 0.008, top - from, 0.03, { stuff: 'paint', tone: 0.45 + rng() * 0.06 });
    }
  }
  const m = 9;
  for (let i = 0; i < m; i++) {
    const dz = -d + ((i + 0.5) * 2 * d) / m;
    for (const s of [-1, 1]) k.box(x + s * (w - 0.02), y + tall(dz) / 2, z + dz, 0.03, tall(dz), (2 * d) / m - 0.008, { stuff: 'paint', tone: 0.45 + rng() * 0.06 });
  }
  // Dark inside, with a ramp up to the little door.
  k.box(x, y + 0.27, z + d - 0.09, 0.46, 0.5, 0.02, { stuff: 'wood', tone: 0, sky: 0.1 });
  for (const a of [-1, 1]) k.box(x + a * 0.25, y + 0.27, z + d + 0.012, 0.05, 0.54, 0.05, wood(0.8));
  k.box(x, y + 0.53, z + d + 0.012, 0.56, 0.05, 0.05, wood(0.8));
  const foot = [x, lie(x, z + d + 0.72) + 0.02, z + d + 0.72] as const;
  k.beam([x, y + 0.02, z + d], [foot[0], foot[1], foot[2]], 0.34, 0.03, wood(0.6));
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    k.box(x, y + 0.045 + (foot[1] - y) * t, z + d + 0.72 * t, 0.32, 0.022, 0.03, wood(0.85));
  }
}

function coopRoof(k: Kit, lie: Lie): void {
  const { x, z, w, d } = COOP;
  const y = Math.max(lie(x - w, z - d), lie(x + w, z + d), lie(x + w, z - d), lie(x - w, z + d)) + 0.3;
  const V = THREE.Vector3;
  const [out, eave] = [w + 0.16, d + 0.2];
  const top = (dz: number): number => y + 1.17 - Math.abs(dz) * 0.42;
  for (const s of [1, -1]) {
    const c = [new V(x - out, top(eave), z + s * eave), new V(x + out, top(eave), z + s * eave), new V(x + out, top(0), z), new V(x - out, top(0), z)];
    k.face(s > 0 ? c : [...c].reverse(), { stuff: 'shingle', tone: 0.5 }, s);
    const u = c.map((p) => new V(p.x, p.y - 0.045, p.z));
    k.face(s > 0 ? [...u].reverse() : u, wood(0.5));
    const lip = [u[0]!, u[1]!, c[1]!, c[0]!];
    k.face(s > 0 ? lip : lip.reverse(), wood(0.4));
    for (const a of [-1, 1]) k.beam([x + a * out, top(0) - 0.03, z], [x + a * out, top(eave) - 0.03, z + s * eave], 0.035, 0.09, wood(0.45));
  }
  k.box(x, top(0) + 0.012, z, out * 2 + 0.04, 0.05, 0.12, wood(0.42));
  // Nest boxes on the side, with a lid.
  k.box(x + w + 0.19, y + 0.3, z, 0.38, 0.36, d * 1.5, { stuff: 'paint', tone: 0.46 });
  k.move(x + w + 0.2, y + 0.5, z, () => k.turn('z', -0.22, () => k.box(0, 0, 0, 0.5, 0.035, d * 1.5 + 0.1, wood(0.6))));
  // A trough of grain in the open.
  const { x: tx, z: tz } = TROUGH;
  k.move(tx, lie(tx, tz), tz, () => {
    for (const s of [-1, 1]) k.beam([-0.45, 0.13, s * 0.1], [0.45, 0.13, s * 0.1], 0.03, 0.16, wood(0.45));
    k.box(0, 0.075, 0, 0.9, 0.03, 0.2, wood(0.5));
    for (const s of [-1, 1]) k.box(s * 0.45, 0.12, 0, 0.03, 0.2, 0.24, wood(0.4));
    k.box(0, 0.12, 0, 0.86, 0.02, 0.17, { stuff: 'limewash', tone: 0.9 });
  });
}

/** Two crossed poles in somebody's old coat, and the quern under the fence. */
function scarecrow(k: Kit, lie: Lie): void {
  k.move(0, lie(0, -0.2), -0.2, () => {
    k.box(0, 0.95, 0, 0.075, 2.1, 0.075, wood(0.35));
    k.beam([-0.85, 1.48, 0], [0.85, 1.42, 0], 0.05, 0.05, wood(0.35));
    // The coat hangs open, its sleeves stuffed with straw.
    k.lathe([[0.27, 0.72], [0.235, 1.1], [0.22, 1.42], [0.09, 1.58], [0.04, 1.6]], 9, { stuff: 'cloth', tone: 0.05 });
    for (const s of [-1, 1]) {
      k.beam([s * 0.16, 1.47, 0], [s * 0.72, 1.45 - 0.03 * s, 0], 0.15, 0.13, { stuff: 'cloth', tone: 0.05 });
      for (let i = 0; i < 5; i++) k.beam([s * 0.72, 1.43, 0], [s * (0.86 + 0.02 * i), 1.4 - 0.05 * i, 0.06 * (i - 2)], 0.014, 0.014, { stuff: 'rope' });
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      k.beam([Math.cos(a) * 0.23, 0.76, Math.sin(a) * 0.23], [Math.cos(a) * 0.27, 0.58, Math.sin(a) * 0.27], 0.018, 0.018, { stuff: 'rope' });
    }
    k.lathe([[0.001, 1.58], [0.11, 1.63], [0.14, 1.74], [0.11, 1.86], [0.001, 1.9]], 12, { stuff: 'cloth', tone: 0.6 });
    k.lathe([[0.3, 1.83], [0.31, 1.845], [0.14, 1.87], [0.12, 2.02], [0.001, 2.05]], 14, { stuff: 'rope' });
    for (const s of [-1, 1]) k.box(s * 0.05, 1.77, 0.128, 0.026, 0.026, 0.02, { stuff: 'iron' });
    k.beam([-0.05, 1.69, 0.128], [0.06, 1.7, 0.128], 0.012, 0.014, { stuff: 'iron' });
  });
  const { x, z } = QUERN;
  k.move(x, lie(x, z), z, () => {
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(a * 0.22, 0.2, b * 0.22, 0.09, 0.62, 0.09, wood(0.4));
    k.box(0, 0.5, 0, 0.66, 0.06, 0.66, wood(0.5));
    k.lathe([[0.001, 0.53], [0.27, 0.53], [0.27, 0.63], [0.26, 0.64], [0.001, 0.64]], 22, { stuff: 'stone', tone: 0.6 });
    k.lathe([[0.001, 0.645], [0.25, 0.645], [0.25, 0.73], [0.23, 0.76], [0.06, 0.745], [0.05, 0.7], [0.001, 0.7]], 22, { stuff: 'stone', tone: 0.8 });
    k.box(0.18, 0.84, 0, 0.032, 0.2, 0.032, wood(0.7));
    k.lathe([[0.001, 0], [0.1, 0.01], [0.13, 0.14], [0.11, 0.24], [0.05, 0.29], [0.075, 0.34]], 10, { stuff: 'cloth', tone: 0.7 });
  });
}

/** The highest ground under the shed. Its roof is measured from there. */
const shedBase = (lie: Lie): number => Math.max(...[[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => lie(SHED.x + a! * SHED.w, SHED.z + b! * SHED.d)));

/** Posts, back and sides of the cow's shed. */
function shed(k: Kit, lie: Lie): void {
  const { x, z, w, d, tall } = SHED;
  const rng = makeRng(61);
  const base = shedBase(lie);
  const top = (dz: number): number => base + tall - 0.2 - 0.16 * ((d - dz) / (2 * d)) * 2;
  for (const a of [-1, 0, 1]) for (const b of [-1, 1]) {
    if (a === 0 && b === 1) continue;
    const [px, pz] = [x + a * w, z + b * d];
    const g = lie(px, pz);
    k.box(px, (g + top(b * d)) / 2 - 0.1, pz, 0.14, top(b * d) - g + 0.2, 0.14, wood(0.35));
  }
  for (const b of [-1, 1]) k.beam([x - w - 0.12, top(b * d), z + b * d], [x + w + 0.12, top(b * d), z + b * d], 0.13, 0.15, wood(0.38));
  const board = (px: number, pz: number, wide: number, deep: number, to: number): void => {
    const g = lie(px, pz) - 0.05;
    k.box(px, (g + to) / 2, pz, wide, to - g, deep, wood(0.5 + rng() * 0.3));
  };
  const n = 19;
  for (let i = 0; i < n; i++) board(x - w + ((i + 0.5) * 2 * w) / n, z - d - 0.05, (2 * w) / n - 0.012, 0.028, top(-d) - 0.04 * rng());
  const m = 12;
  for (let i = 0; i < m; i++) {
    const dz = -d + ((i + 0.5) * 2 * d) / m;
    for (const s of [-1, 1]) board(x + s * (w + 0.05), z + dz, 0.028, (2 * d) / m - 0.012, top(dz) - 0.03 * rng());
  }
}

function shedRoof(k: Kit, lie: Lie): void {
  const { x, z, w, d, tall } = SHED;
  const V = THREE.Vector3;
  const [out, deep] = [w + 0.28, d + 0.32];
  const base = shedBase(lie);
  const y = (dz: number): number => base + tall - 0.1 - 0.16 * ((d - dz) / (2 * d)) * 2;
  const c = [new V(x - out, y(deep), z + deep), new V(x + out, y(deep), z + deep), new V(x + out, y(-deep), z - deep), new V(x - out, y(-deep), z - deep)];
  k.face(c, { stuff: 'shingle', tone: 0.5 }, 1);
  const u = c.map((p) => new V(p.x, p.y - 0.06, p.z));
  k.face([...u].reverse(), wood(0.4));
  for (let i = 0; i < 4; i++) k.face([u[i]!, u[(i + 1) % 4]!, c[(i + 1) % 4]!, c[i]!], wood(0.42));
  for (let i = 0; i < 5; i++) k.beam([x - w + (i * w) / 2, y(deep) - 0.12, z + deep - 0.03], [x - w + (i * w) / 2, y(-deep) - 0.12, z - deep + 0.03], 0.07, 0.1, wood(0.36));
  // Straw underfoot, a manger full of hay, and a milking stool with its pail.
  k.move(x, Math.max(lie(x, z), lie(x + w, z), lie(x - w, z)) + 0.015, z, () => k.lathe([[0.001, 0.05], [0.8, 0.035], [1.25, 0]], 16, { stuff: 'rope' }));
  const [mx, mz] = [x, z - d + 0.42];
  k.move(mx, lie(mx, mz), mz, () => {
    for (const s of [-1, 1]) {
      k.box(s * 1.3, 0.3, 0, 0.08, 0.62, 0.42, wood(0.4));
      k.beam([-1.3, 0.52, s * 0.2], [1.3, 0.52, s * 0.2], 0.035, 0.24, wood(0.5));
    }
    k.box(0, 0.42, 0, 2.6, 0.04, 0.38, wood(0.45));
    for (let i = 0; i < 26; i++) k.beam([-1.2 + i * 0.096, 0.55, (i % 5) * 0.07 - 0.14], [-1.12 + i * 0.09 + (i % 3) * 0.1, 0.68 + (i % 4) * 0.035, ((i * 3) % 5) * 0.08 - 0.16], 0.03, 0.02, { stuff: 'rope' });
  });
  const [sx, sz] = [x + w + 0.75, z + d - 0.2];
  k.move(sx, lie(sx, sz), sz, () => {
    k.lathe([[0.001, 0.27], [0.16, 0.27], [0.16, 0.31], [0.001, 0.31]], 12, wood(0.6));
    for (let i = 0; i < 3; i++) k.beam([Math.cos(i * 2.1) * 0.08, 0.28, Math.sin(i * 2.1) * 0.08], [Math.cos(i * 2.1) * 0.15, 0, Math.sin(i * 2.1) * 0.15], 0.03, 0.03, wood(0.4));
    k.move(0.42, 0, 0.1, () => {
      k.lathe([[0.001, 0], [0.12, 0], [0.155, 0.27], [0.14, 0.27], [0.13, 0.2]], 14, wood(0.55));
      k.lathe([[0.13, 0.2], [0.001, 0.2]], 14, { stuff: 'limewash', tone: 1 });
      for (const yy of [0.05, 0.21]) k.move(0, yy, 0, () => k.lathe([[0.125 + yy * 0.13, 0], [0.13 + yy * 0.13, 0.025]], 14, { stuff: 'iron' }));
    });
  });
}

/** A boat going up on her blocks, her bow away from the way in. */
function hullPiece(k: Kit, kind: BuiltBoat, id: string, lie: Lie): void {
  const { long, wide, draught } = MAKES[kind];
  const half = long / 2;
  const spots = [-0.8, -0.4, 0, 0.4, 0.8].map((t) => t * half);
  const base = Math.max(...spots.flatMap((z) => [lie(0, z), lie(wide * 0.3, z), lie(-wide * 0.3, z)])) + 0.34;
  if (id === 'keel') {
    for (const z of spots) {
      const g = lie(0, z);
      for (let y = g - 0.05, i = 0; y < base - 0.03; y += 0.13, i++) k.turn('y', (i % 2) * 0.14 - 0.07, () => k.box(0, Math.min(y + 0.065, base - 0.07), z, 0.62 + 0.07 * ((i * 7) % 3), 0.13, 0.2, wood(0.35 + 0.1 * (i % 3))));
    }
    // Props hold her upright, and logs lie ready to roll her down.
    for (const s of [-1, 1]) for (const z of [-0.45, 0.45]) {
      const [x, zz] = [s * (wide / 2 + 0.35), z * half];
      k.beam([x, lie(x, zz), zz], [s * wide * 0.4, base + draught + 0.12, zz], 0.07, 0.07, wood(0.5));
    }
  }
  k.move(0, base + draught + 0.02, 0, () => k.turn('y', Math.PI / 2, () => boatPiece(k, kind, id)));
}

function piece(k: Kit, h: HomeState, id: string, lie: Lie): void {
  if (floats(h.kind)) return hullPiece(k, h.kind, id, lie);
  if (id === 'posts') posts(k, h, lie);
  else if (id === 'rails') rails(k, h, lie);
  else if (id === 'barrel') barrel(k, h, lie);
  else if (id === 'coop') coop(k, lie);
  else if (id === 'scare') scarecrow(k, lie);
  else if (id === 'shed') shed(k, lie);
  else if (id === 'roof') (h.kind === 'byre' ? shedRoof : coopRoof)(k, lie);
}

interface View { h: HomeState; built: number; body: Part; rising: { part: Part; full: number } | null }

/** Gardens and yards, with all that grows and lives in them. */
export class FarmModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  private readonly views: View[] = [];
  private readonly rows: Record<Crop, Rows>;
  private readonly beds = new Beds(64);
  private readonly herds = [new Herd('hen', 16), new Herd('goat', 2), new Herd('cat', 2), new Herd('cow', 4), new Herd('calf', 4)];
  private readonly inHand: Part;
  private readonly ground: Ground;
  private readonly base: Uint8Array;
  private painted = '';
  private last = 0;
  private raised = 0;
  private tilt = 0;

  constructor(ground: Ground) {
    this.ground = ground;
    this.base = ground.terrain.mask;
    this.rows = Object.fromEntries(CROP_KINDS.map((c) => [c, new Rows(c, c === 'wheat' ? 2600 : 600)])) as Record<Crop, Rows>;
    const c = new Kit();
    can(c);
    this.inHand = new Part(c, 'can in the hand');
    this.inHand.put(null);
    this.group.add(this.beds.mesh, this.inHand.mesh);
    for (const r of [...Object.values(this.rows), ...this.herds]) {
      this.group.add(r.mesh);
      this.shadows.add(r.shadow);
    }
  }

  private lie(h: HomeState): Lie {
    return (x, z) => {
      const p = outward(h, x, z);
      return this.ground.height(p.x, p.z) - h.y;
    };
  }

  private shape(h: HomeState, built: number): THREE.BufferGeometry {
    const k = new Kit();
    const lie = this.lie(h);
    for (const p of plan(h).pieces.slice(0, built)) piece(k, h, p.id, lie);
    return k.build();
  }

  update(dt: number, stead: Homestead, camera: THREE.Camera): void {
    const eye = camera.position;
    for (const h of stead.works) this.show(h, (stead.toil.get(h) ?? 0) / TOIL, eye);
    for (const v of this.views.filter((q) => !stead.works.includes(q.h))) {
      this.settle(v);
      this.drop(v.body);
      this.views.splice(this.views.indexOf(v), 1);
    }
    this.paint(stead.works);
    const { farm } = stead;
    for (const herd of this.herds) herd.set(farm.beasts.filter((b) => !roosting(b)), eye);
    this.last -= dt;
    if (this.last <= 0 || dt === 0) {
      this.last = 0.25;
      this.sow(stead, eye);
    }
    this.pour(dt, stead, camera);
  }

  private show(h: HomeState, done: number, eye: THREE.Vector3): void {
    let v = this.views.find((q) => q.h === h);
    if (!v) {
      v = { h, built: h.built, body: new Part(this.shape(h, h.built), h.kind!, { twoSided: floats(h.kind) }), rising: null };
      this.group.add(v.body.mesh);
      this.shadows.add(v.body.shadow);
      this.views.push(v);
    }
    const m = new THREE.Matrix4().makeRotationY(h.turn).setPosition(h.x, h.y, h.z);
    if (v.built !== h.built) {
      this.settle(v);
      v.built = h.built;
      v.body.mesh.geometry.dispose();
      v.body.reshape(this.shape(h, h.built));
    }
    const next = plan(h).pieces[h.built];
    if (done > 0 && next && !v.rising) {
      const k = new Kit();
      piece(k, h, next.id, this.lie(h));
      const part = new Part(k, 'piece going up', { twoSided: floats(h.kind) });
      this.group.add(part.mesh);
      this.shadows.add(part.shadow);
      v.rising = { part, full: part.mesh.geometry.index?.count ?? 0 };
    }
    if (v.rising) {
      v.rising.part.mesh.geometry.setDrawRange(0, Math.ceil((v.rising.full * clamp(done)) / 36) * 36);
      v.rising.part.put(m);
    }
    v.body.put(h.built > 0 && Math.hypot(h.x - eye.x, h.z - eye.z) < 700 ? m : null);
  }

  private settle(v: View): void {
    if (!v.rising) return;
    this.drop(v.rising.part);
    v.rising = null;
  }

  private drop(part: Part): void {
    this.group.remove(part.mesh);
    this.shadows.remove(part.shadow);
    part.mesh.geometry.dispose();
    part.material.dispose();
  }

  /** Bare earth inside the fences. The ground shader draws it, as it draws the paths. */
  private paint(works: readonly HomeState[]): void {
    const lots = works.filter((h) => h.built >= 2 && !floats(h.kind));
    const now = lots.map((h) => `${h.x},${h.z},${h.built >= 3}`).join(' ');
    if (now === this.painted) return;
    this.painted = now;
    const texture = G.uMaskMap.value as THREE.DataTexture;
    const n = this.ground.terrain.size;
    const cell = WORLD_SIZE / (n - 1);
    const data = lots.length ? this.base.slice() : this.base;
    for (const h of lots) {
      const { w, d } = plan(h);
      const reach = Math.ceil(Math.hypot(w, d) / cell) + 1;
      const [ci, cj] = [Math.round((h.x + HALF) / cell), Math.round((h.z + HALF) / cell)];
      for (let j = cj - reach; j <= cj + reach; j++) for (let i = ci - reach; i <= ci + reach; i++) {
        if (i < 0 || j < 0 || i >= n || j >= n) continue;
        const p = inward(h, i * cell - HALF, j * cell - HALF);
        const edge = Math.min(w - Math.abs(p.x), d - Math.abs(p.z));
        // Hens leave some grass standing. A gardener does not.
        const worn = !tilled(h) ? (h.kind === 'byre' ? 0.18 : 0.42) + 0.3 * hash2(i, j, 5) : h.built >= 3 ? 1 : 0.35;
        const at = (j * n + i) * 4;
        data[at] = Math.max(data[at]!, 255 * worn * smoothstep(-0.25, 0.7, edge));
      }
    }
    texture.image = { data, width: n, height: n };
    texture.needsUpdate = true;
  }

  /** Puts out all the plants that are near. */
  private sow(stead: Homestead, eye: THREE.Vector3): void {
    const { farm } = stead;
    const beds: { x: number; z: number; turn: number; w: number; d: number; wet: number }[] = [];
    const plants = Object.fromEntries(CROP_KINDS.map((c) => [c, [] as Plant[]])) as Record<Crop, Plant[]>;
    for (const h of stead.works) {
      if (Math.hypot(h.x - eye.x, h.z - eye.z) > 120) continue;
      const sparse = Math.hypot(h.x - eye.x, h.z - eye.z) > 45;
      const seed = Math.abs(Math.round(h.x * 7 + h.z * 13));
      if (tilled(h) && h.built >= 3) {
        farm.bedsOf(h).forEach((b, i) => {
          const at = BEDS[h.kind as 'garden' | 'field'][i]!;
          beds.push({ ...outward(h, at.x, at.z), turn: h.turn, w: at.w, d: at.d, wet: smoothstep(0, 1.5, b.wet) });
          if (!b.crop) return;
          const { across, along, size } = ROWS[b.crop];
          for (let r = 0; r < across; r++) for (let q = 0; q < along; q++) {
            // From further off half the wheat looks like all of it.
            if (sparse && b.crop === 'wheat' && (r + q) % 2) continue;
            const luck = hash2(seed + i * 31 + r, q, 91);
            const p = outward(h, at.x + ((r + 0.5) / across * 2 - 1) * at.w * 0.86 + (luck - 0.5) * 0.07, at.z + ((q + 0.5) / along * 2 - 1) * at.d * 0.88 + (hash2(seed + i, r * 9 + q, 92) - 0.5) * 0.08);
            plants[b.crop].push({ ...p, turn: b.crop === 'sunflower' ? 0.35 * (luck - 0.5) : luck * 6.28, size: size * (0.86 + 0.28 * luck), grown: clamp(b.grown * (0.9 + 0.2 * luck)), seed: luck });
          }
        });
      }
    }
    for (const c of CROP_KINDS) this.rows[c].set(plants[c], eye);
    this.beds.set(beds);
  }

  /** The can comes up while you water. */
  private pour(dt: number, stead: Homestead, camera: THREE.Camera): void {
    const pouring = stead.busy?.with === 'can';
    this.raised += (Number(pouring) - this.raised) * Math.min(1, dt * 9);
    this.tilt += ((pouring ? Math.min(1, stead.busy!.phase * 3) : 0) - this.tilt) * Math.min(1, dt * 10);
    if (this.raised < 0.02) return this.inHand.put(null);
    const m = new THREE.Matrix4().makeTranslation(0.3, -0.42 - (1 - this.raised) * 0.5, -0.62)
      .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, 1.95, -0.15 - 0.62 * this.tilt, 'YXZ')));
    this.inHand.put(m.premultiply(camera.matrixWorld));
  }
}
