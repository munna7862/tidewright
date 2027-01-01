import * as THREE from 'three';
import { damp } from '../core/math.ts';
import { hash2 } from '../core/noise.ts';
import { BITS, CELL, edgeMid, FLIGHT, Hall, RISE, SORTS, stance, STOREYS, type Bit, type Spec } from '../game/halls.ts';
import { HOUSE, inward, outward, type HomeState } from '../game/homes.ts';
import type { Homestead } from '../game/homestead.ts';
import { Copies, Part } from './craft.ts';
import type { Engine } from './engine.ts';
import { G } from './globals.ts';
import { bedAt, boards, leaf, type Hole } from './homeModel.ts';
import { Kit, STUFF, type Finish } from './kit.ts';
import { log } from './woodsModel.ts';

const { door: DOOR, steps: STEPS } = HOUSE;
const HALF = CELL / 2;
/** Walls reach up to just under the next floor. */
const TOP = RISE - 0.06;
const BACK = -HOUSE.d;
/** How steep a roof is, and how far it hangs over the walls. */
const PITCH = 0.708;
const EAVE = 0.4;
const DIM = 0.44;
const PAINT: Finish = { stuff: 'paint', tone: 0.1 };
const wood = (tone: number, sky = 1): Finish => ({ stuff: 'wood', tone, sky });

/** A wall of one cell, its outside towards +z. `sky` is how light the room behind it is, and `front` how light it is before it. */
function wall(k: Kit, bit: Bit, sky: number, front: number, seed: number, y0: number): void {
  const door = bit === 'door' || bit === 'arch';
  const win = { half: 0.46, y0: 0.95, y1: 1.78 };
  const holes: Hole[] = door ? [{ a: -DOOR.half, b: DOOR.half, y0: -1, y1: DOOR.tall }] : bit === 'window' ? [{ a: -win.half, b: win.half, y0: win.y0, y1: win.y1 }] : [];
  if (front > 0.6) boards(k, 'x', -HALF, HALF, 0, 1, y0, () => TOP, holes, sky, seed);
  else {
    // Between two rooms both faces are smooth.
    for (let i = 0; i < 7; i++) {
      const v = -HALF + (i + 0.5) * (CELL / 7);
      const h = holes[0];
      const spans = h && v > h.a && v < h.b ? [[0, h.y0], [h.y1, TOP]] : [[0, TOP]];
      for (const [a, b] of spans) if (b! - a! > 0.02) for (const [z, light] of [[-0.035, sky], [0.035, front]] as const) k.box(v, (a! + b!) / 2, z, CELL / 7, b! - a!, 0.05, wood(0.6 + 0.2 * hash2(i, seed, z > 0 ? 5 : 6), light));
    }
  }
  k.box(0, TOP - 0.05, 0, CELL + 0.02, 0.14, 0.17, wood(0.4, Math.min(1, sky + 0.25)));
  const frame = wood(0.36);
  if (door) {
    k.box(0, DOOR.tall + 0.05, 0, DOOR.half * 2 + 0.24, 0.12, 0.2, frame);
    for (const s of [-1, 1]) k.box(s * (DOOR.half + 0.05), DOOR.tall / 2, 0, 0.12, DOOR.tall, 0.2, frame);
  }
  if (bit === 'window') {
    const { half, y0: a, y1: b } = win;
    const mid = (a + b) / 2;
    k.box(0, b + 0.05, 0, half * 2 + 0.24, 0.12, 0.2, frame);
    k.box(0, a - 0.04, 0.05, half * 2 + 0.3, 0.07, 0.3, frame);
    for (const s of [-1, 1]) k.box(s * (half + 0.05), mid, 0, 0.12, b - a, 0.2, frame);
    k.face([[-half, a], [half, a], [half, b], [-half, b]].map(([x, y]) => new THREE.Vector3(x!, y!, 0)), { stuff: 'glass', tone: 1, glow: 2.2 });
    k.box(0, mid, 0.02, 0.04, b - a, 0.03, { stuff: 'paint', tone: 0.9 });
    k.box(0, mid, 0.02, half * 2, 0.04, 0.03, { stuff: 'paint', tone: 0.9 });
    if (front > 0.6) for (const e of [-1, 1]) {
      for (let i = 0; i < 2; i++) k.box(e * (half + 0.17 + i * 0.125), mid, 0.115, 0.115, b - a + 0.04, 0.03, PAINT);
      for (const y of [a + 0.14, b - 0.14]) k.box(e * (half + 0.23), y, 0.14, 0.24, 0.06, 0.02, PAINT);
    }
  }
}

function floor(k: Kit, sky: number, seed: number, upper: boolean): void {
  const n = 7;
  for (let i = 0; i < n; i++) k.box(0, -0.022 + 0.003 * hash2(i, seed, 1), -HALF + ((i + 0.5) * CELL) / n, CELL, 0.045, CELL / n - 0.002, wood(0.6 + 0.27 * hash2(i, seed, 2), sky));
  for (const z of [-HALF + 0.06, 0, HALF - 0.06]) k.box(0, -0.105, z, CELL + 0.01, 0.12, 0.11, wood(0.4, upper ? sky : 1));
  for (const x of [-HALF, HALF]) k.box(x, -0.11, 0, 0.1, 0.13, CELL + 0.02, wood(0.36, upper ? sky : 1));
}

/** Rough stones that carry a corner over uneven ground. */
function pier(k: Kit): void {
  for (let n = 0, y = -0.29; y > -3.7; y -= 0.24, n++) k.box((hash2(n, 1, 3) - 0.5) * 0.06, y, (hash2(n, 2, 3) - 0.5) * 0.06, 0.38 + hash2(n, 3, 3) * 0.08, 0.25, 0.38 + hash2(n, 4, 3) * 0.08, { stuff: 'stone', tone: 0.4 + hash2(n, 5, 3) * 0.4 });
}

/** Down from a door, towards +z. */
function flight(k: Kit): void {
  for (let i = 0; i < STEPS.count; i++) k.box(0, -(i + 1) * STEPS.rise + STEPS.rise * 0.45, 0.06 + (i + 0.5) * STEPS.run, FLIGHT * 2, 0.07, STEPS.run + 0.05, wood(0.55 + 0.2 * hash2(i, 1, 9)));
  for (const s of [-1, 1]) k.beam([s * (FLIGHT - 0.03), -0.12, 0.06], [s * (FLIGHT - 0.03), -STEPS.count * STEPS.rise - 0.12, 0.06 + STEPS.count * STEPS.run], 0.06, 0.18, wood(0.4));
}

/** Up towards -z, over two cells, from the middle of the first. */
function stairs(k: Kit, sky: number): void {
  const n = 12;
  const run = (CELL * 2 - 0.25) / n;
  for (let i = 0; i < n; i++) {
    const z = HALF - 0.1 - (i + 0.5) * run;
    k.box(0, ((i + 1) * RISE) / n - 0.03, z, 1.36, 0.05, run + 0.05, wood(0.6 + 0.2 * hash2(i, 4, 9), sky));
  }
  for (const s of [-1, 1]) {
    k.beam([s * 0.7, -0.02, HALF - 0.08], [s * 0.7, RISE - 0.16, -CELL - HALF + 0.15], 0.06, 0.26, wood(0.42, sky));
    k.beam([s * 0.7, 0.9, HALF - 0.12], [s * 0.7, RISE + 0.8, -CELL - HALF + 0.2], 0.05, 0.06, wood(0.5, sky));
    for (const t of [0.02, 0.34, 0.67, 0.98]) k.box(s * 0.7, t * RISE + 0.42, HALF - 0.12 - t * (CELL * 2 - 0.3), 0.05, 0.95, 0.05, wood(0.45, sky));
  }
}

/** The fireplace, its back against a wall at -z. */
function hearth(k: Kit, sky: number): void {
  const back = -HALF + 0.09;
  const rock = (i: number, j: number, s = sky): Finish => ({ stuff: 'stone', tone: 0.4 + 0.45 * hash2(i, j, 7), sky: s });
  for (let y = 0; y < 11; y++) {
    const deep = 0.56 - y * 0.012;
    const half = y < 5 ? 0.75 : 0.62;
    for (let c = -half, n = 0; c < half - 0.05; c += 0.3, n++) {
      if (y < 4 && Math.abs(c + 0.15) < 0.36) continue;
      k.box(c + 0.15, 0.11 + y * 0.22, back + deep / 2 + 0.03 * (hash2(n, y, 8) - 0.5), 0.285 + 0.02 * hash2(n, y, 9), 0.215, deep, rock(n, y));
    }
  }
  k.box(0, 0.03, back + 0.42, 1.5, 0.07, 0.9, rock(30, 1));
  k.box(0, 0.45, back + 0.03, 0.8, 0.9, 0.06, { stuff: 'stone', tone: 0.05, sky: 0.3 });
  k.box(0, 1.22, back + 0.5, 1.7, 0.1, 0.3, wood(0.4, sky));
  // The fire lies where the flame is drawn.
  const z = -0.33;
  for (let i = 0; i < 3; i++) k.move((i - 1) * 0.13 * (i === 2 ? 0 : 1), 0.13 + (i === 2 ? 0.11 : 0), z, () => k.turn('y', (i - 1) * 0.4, () => log(k, 0.45, 0.05, 0.2)));
  k.box(0, 0.085, z, 0.5, 0.04, 0.34, { stuff: 'glass', sky: 0.7, glow: 2 });
  k.move(-0.5, 1.27, back + 0.52, () => k.lathe([[0.001, 0], [0.07, 0], [0.095, 0.08], [0.06, 0.16], [0.07, 0.19]], 12, { stuff: 'limewash', tone: 0.4, sky }));
  k.move(0.45, 1.27, back + 0.52, () => k.lathe([[0.001, 0], [0.06, 0], [0.09, 0.05], [0.09, 0.12], [0.075, 0.13]], 12, { stuff: 'brass', tone: 0.5, sky }));
}
/** Half a metre of chimney. */
const FLUE = 0.5;
function flue(k: Kit, cap: boolean, sky = 1): void {
  if (cap) return void k.box(0, 0.05, -HALF + 0.36, 0.92, 0.1, 0.72, { stuff: 'stone', tone: 0.6 });
  for (let y = 0; y < 2; y++) for (let n = 0; n < 2; n++) k.box((n - 0.5) * 0.4, 0.125 + y * 0.25, -HALF + 0.36, 0.39 + 0.02 * hash2(n, y, 8), 0.245, 0.56 + 0.03 * hash2(n, y, 9), { stuff: 'stone', tone: 0.4 + 0.45 * hash2(n, y, 7), sky });
}

function table(k: Kit, sky: number): void {
  for (let i = 0; i < 4; i++) k.box(-0.3 + i * 0.2, 0.74, 0, 0.19, 0.045, 0.84, wood(0.65 + 0.2 * hash2(i, 2, 6), sky));
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(x * 0.33, 0.36, z * 0.34, 0.07, 0.72, 0.07, wood(0.45, sky));
  for (const s of [-1, 1]) k.move(s * 0.6, 0, 0, () => {
    k.move(0, 0.42, 0, () => k.drum(0.17, 0, 0.05, 12, wood(0.75, sky)));
    for (let i = 0; i < 3; i++) k.turn('y', i * 2.09, () => k.beam([0.08, 0.43, 0], [0.15, 0, 0], 0.035, 0.035, wood(0.5, sky)));
  });
  k.move(0.1, 0.765, 0.15, () => k.lathe([[0.001, 0], [0.05, 0], [0.075, 0.05], [0.07, 0.06]], 12, { stuff: 'limewash', tone: 0.6, sky }));
  k.move(-0.12, 0.765, -0.12, () => k.lathe([[0.001, 0], [0.045, 0], [0.065, 0.09], [0.04, 0.17], [0.05, 0.2]], 12, { stuff: 'paint', tone: 0.1, sky }));
}

function shelf(k: Kit, sky: number): void {
  const z = -HALF + 0.22;
  for (const s of [-1, 1]) k.box(s * 0.66, 0.95, z, 0.045, 1.9, 0.26, wood(0.45, sky));
  for (const y of [0.12, 0.62, 1.12, 1.62]) k.box(0, y, z, 1.3, 0.035, 0.26, wood(0.7, sky));
  for (let i = 0; i < 11; i++) {
    const y = [0.14, 0.64, 1.14, 1.64][i % 4]!;
    const x = -0.52 + 0.5 * (i % 3) + 0.1 * hash2(i, 1, 2);
    const r = 0.06 + 0.04 * hash2(i, 2, 2);
    k.move(x, y, z, () => (i % 2 ? k.lathe([[0.001, 0], [r, 0], [r * 1.2, r], [r * 0.7, r * 2.2], [r * 0.85, r * 2.5]], 10, i % 4 === 1 ? { stuff: 'paint', tone: 0.1, sky } : { stuff: 'limewash', tone: 0.4, sky }) : k.box(0, r * 1.1, 0, r * 2.6, r * 2.2, 0.2, wood(0.5 + 0.4 * hash2(i, 3, 2), sky))));
  }
}

function rug(k: Kit, sky: number): void {
  k.box(0, 0.008, 0, 1.3, 0.014, 1.3, { stuff: 'cloth', tone: 0.05, sky });
  k.box(0, 0.011, 0, 1.02, 0.014, 1.02, { stuff: 'cloth', tone: 0.6, sky });
  k.box(0, 0.014, 0, 0.6, 0.014, 0.6, { stuff: 'cloth', tone: 0.05, sky });
}

function rail(k: Kit): void {
  for (const x of [-HALF, HALF]) k.box(x, 0.48, 0, 0.09, 1.0, 0.09, wood(0.42));
  k.box(0, 0.94, 0, CELL, 0.06, 0.09, wood(0.5));
  k.box(0, 0.2, 0, CELL, 0.05, 0.05, wood(0.45));
  for (let i = 0; i < 6; i++) k.box(-HALF + ((i + 0.5) * CELL) / 6, 0.57, 0, 0.04, 0.72, 0.04, wood(0.55 + 0.2 * hash2(i, 1, 1)));
}

/** Boards on edge with stakes, as high as the bank behind them. */
function bank(k: Kit, tall: number): void {
  const rows = Math.round(tall / 0.25);
  for (let i = 0; i < rows; i++) k.box(0, ((i + 0.5) * tall) / rows, 0, CELL + 0.04, tall / rows - 0.012, 0.07, wood(0.34 + 0.16 * hash2(i, 4, 2)));
  for (const x of [-HALF + 0.12, 0, HALF - 0.12]) for (const z of [-0.06, 0.06]) k.box(x, tall / 2, z, 0.09, tall + 0.04, 0.06, wood(0.3));
}

/** Strings along the edges of a piece that is not there yet. */
function strings(k: Kit, bit: Bit, cord: Finish, thick: number): void {
  const line = (...p: [number, number, number][]): void => {
    for (let i = 1; i < p.length; i++) k.beam(p[i - 1]!, p[i]!, thick, thick, cord);
  };
  const ring = (w: number, d: number, y: number, x = 0, z = 0): void => line([x - w, y, z - d], [x + w, y, z - d], [x + w, y, z + d], [x - w, y, z + d], [x - w, y, z - d]);
  const a = HALF - 0.05;
  const { on } = SORTS[bit];
  if (on === 'floor' || on === 'rug') {
    ring(a, a, 0.05);
    line([-a, 0.05, -a], [a, 0.05, a]);
    return;
  }
  if (on === 'roof') {
    ring(a, a, RISE);
    line([-a, RISE, -a], [0, RISE + 0.6, 0], [a, RISE, a]);
    line([a, RISE, -a], [0, RISE + 0.6, 0], [-a, RISE, a]);
    return;
  }
  if (on === 'edge') {
    const h = bit === 'rail' ? 0.95 : TOP;
    line([-a, 0.04, 0], [-a, h, 0], [a, h, 0], [a, 0.04, 0], [-a, 0.04, 0]);
    if (bit === 'door' || bit === 'arch') line([-DOOR.half, 0.04, 0], [-DOOR.half, DOOR.tall, 0], [DOOR.half, DOOR.tall, 0], [DOOR.half, 0.04, 0]);
    if (bit === 'door') line([-DOOR.half, 0.04, 0], [DOOR.half, DOOR.tall, 0]);
    if (bit === 'window') line([-0.46, 0.95, 0], [0.46, 0.95, 0], [0.46, 1.78, 0], [-0.46, 1.78, 0], [-0.46, 0.95, 0]);
    return;
  }
  if (bit === 'stairs') {
    for (const s of [-0.7, 0.7]) line([s, 0.04, HALF - 0.1], [s, RISE, -CELL - HALF + 0.15], [s, 0.04, -CELL - HALF + 0.15], [s, 0.04, HALF - 0.1]);
    for (let i = 1; i < 6; i++) line([-0.7, (i * RISE) / 6, HALF - 0.1 - i * 0.49], [0.7, (i * RISE) / 6, HALF - 0.1 - i * 0.49]);
    return;
  }
  const [w, d, h, z] = bit === 'bed' ? [HOUSE.bed.w, HOUSE.bed.d, 0.55, 0] : bit === 'table' ? [0.42, 0.42, 0.76, 0] : bit === 'hearth' ? [0.75, 0.3, 1.9, -HALF + 0.39] : [0.68, 0.14, 1.9, -HALF + 0.22];
  for (const y of [0.04, h]) ring(w, d, y, 0, z);
  for (const s of [-1, 1]) for (const t of [-1, 1]) line([s * w, 0.04, z + t * d], [s * w, h, z + t * d]);
  // Where its head or its back is.
  line([-w, h, z - d], [w, 0.04, z - d]);
}

/** Copies of one shape, which make room for more as they are wanted. */
class Many {
  private copies: Copies | null = null;
  private room = 0;
  private glow = 0;
  private readonly make: (k: Kit) => void;
  private readonly name: string;
  private readonly at: { group: THREE.Group; shadows: THREE.Group };
  private geometry: THREE.BufferGeometry | null = null;

  constructor(name: string, at: { group: THREE.Group; shadows: THREE.Group }, make: (k: Kit) => void) {
    [this.name, this.at, this.make] = [name, at, make];
  }

  place(all: readonly THREE.Matrix4[]): void {
    if (!all.length && !this.copies) return;
    if (all.length > this.room) {
      if (!this.geometry) {
        const k = new Kit();
        this.make(k);
        this.geometry = k.build();
      }
      if (this.copies) {
        this.at.group.remove(this.copies.mesh);
        this.at.shadows.remove(this.copies.shadow);
        (this.copies.mesh.material as THREE.Material).dispose();
        this.copies.mesh.dispose();
      }
      this.room = Math.max(8, all.length * 2);
      this.copies = new Copies(this.geometry, this.name, this.room);
      this.copies.lit(this.glow);
      this.at.group.add(this.copies.mesh);
      this.at.shadows.add(this.copies.shadow);
    }
    this.copies!.place(all);
  }

  lit(amount: number): void {
    this.glow = amount;
    this.copies?.lit(amount);
  }
}

interface Roof { hall: Hall; changes: number; part: Part | null }
type Lists = Map<string, { make: (k: Kit) => void; all: THREE.Matrix4[] }>;
interface Leaf { hall: Hall; x: number; y: number; z: number; along: 0 | 1; swing: number }

const SIZE = 384;
/** Metres across the picture of floors and roofs, as the shaders have it. */
const WIDE = 96;

/** Houses that were drawn piece by piece. */
export class HallModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  private readonly kinds = new Map<string, Many>();
  private readonly roofs: Roof[] = [];
  private leaves: Leaf[] = [];
  private readonly door: Many;
  private shown = '';
  private around = { x: Infinity, z: 0 };
  private readonly picture = new Uint8Array(SIZE * SIZE * 2);
  private readonly plan: THREE.DataTexture;
  private used = new Set<string>();
  private readonly made = new WeakMap<Hall, { changes: number; lists: Lists; leaves: Leaf[] }>();
  private readonly tops = new WeakMap<Hall, { changes: number; at: Map<string, number> }>();

  constructor() {
    this.door = new Many('doors', this, (k) => leaf(k));
    this.plan = new THREE.DataTexture(this.picture, SIZE, SIZE, THREE.RGFormat, THREE.UnsignedByteType);
    this.plan.minFilter = this.plan.magFilter = THREE.NearestFilter;
    this.plan.needsUpdate = true;
    G.uPlan.value = this.plan;
  }

  private kind(name: string, make: (k: Kit) => void): Many {
    let m = this.kinds.get(name);
    if (!m) this.kinds.set(name, m = new Many(name, this, make));
    return m;
  }

  update(dt: number, stead: Homestead, eye: THREE.Vector3, people: readonly { x: number; y: number; z: number }[], engine: Engine): void {
    const { halls } = stead;
    const near = halls.filter((h) => Math.hypot(h.x - eye.x, h.z - eye.z) < 800);
    const now = near.map((h) => `${halls.indexOf(h)}:${h.changes}`).join(' ') + halls.length;
    if (now !== this.shown) {
      this.shown = now;
      this.build(near);
      this.around.x = Infinity;
    }
    if (halls.length ? Math.hypot(eye.x - this.around.x, eye.z - this.around.z) > 8 : this.around.x !== 1e9) this.draw(halls, eye, engine);
    this.ghost(stead);
    this.swing(dt, eye, people);
    for (const [name, m] of this.kinds) if (name.startsWith('window')) m.lit(0.05 + 0.75 * G.uNight.value);
    for (const [name, m] of this.kinds) if (name.startsWith('hearth')) m.lit(0.8);
  }

  /** Lays everything out again. The shapes themselves are made once. */
  private build(halls: readonly Hall[]): void {
    const lists: Lists = new Map();
    this.leaves = [];
    for (const h of halls) {
      let made = this.made.get(h);
      if (!made || made.changes !== h.changes) this.made.set(h, made = { changes: h.changes, ...this.lay(h, made?.leaves ?? []) });
      this.leaves.push(...made.leaves);
      for (const [name, { make, all }] of made.lists) {
        const l = lists.get(name);
        if (l) l.all.push(...all);
        else lists.set(name, { make, all: [...all] });
      }
    }
    this.raise(halls, lists);
  }

  /** Everything that one house is made of, and where. */
  private lay(h: Hall, before: readonly Leaf[]): { lists: Lists; leaves: Leaf[] } {
    const lists: Lists = new Map();
    const leaves: Leaf[] = [];
    const put = (name: string, make: (k: Kit) => void, m: THREE.Matrix4): void => {
      const l = lists.get(name);
      if (l) l.all.push(m);
      else lists.set(name, { make, all: [m] });
    };
    {
      const frame = new THREE.Matrix4().makeRotationY(h.turn).setPosition(h.at.x, h.y, h.at.z);
      const at = (x: number, y: number, z: number, turn = 0): THREE.Matrix4 => frame.clone().multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z));
      const sky = (l: number, i: number, j: number): number => (h.ownAt(l, i, j) || h.inside(l, i, j) ? DIM : h.covered(l, i, j) ? 0.72 : 1);
      const posts = new Set<string>();
      const piers = new Set<string>();
      // Boards hold the slope back where a floor is dug into it and no wall stands.
      for (const b of h.banks) {
        const m = edgeMid(b);
        put(`bank ${b.top > 0.5}`, (k) => bank(k, b.top > 0.5 ? 1 : 0.5), at(m.x, 0, m.z, b.d ? Math.PI / 2 : 0).multiply(new THREE.Matrix4().makeScale(1, b.top / (b.top > 0.5 ? 1 : 0.5), 1)));
      }
      for (const p of h.bits) {
        const y = p.l * RISE;
        const { on } = SORTS[p.bit];
        const seed = Math.floor(hash2(p.i, p.j, p.l + p.d * 7) * 3);
        if (!p.up) {
          const m = on === 'edge' ? edgeMid(p) : on === 'room' ? stance(p) : { x: (p.i + 0.5) * CELL, z: BACK + (p.j + 0.5) * CELL };
          const turn = on === 'edge' ? (p.d ? Math.PI / 2 : 0) : on === 'room' ? stance(p).turn : 0;
          put(`marked ${p.bit}`, (k) => strings(k, p.bit, { stuff: 'paint', tone: 0.9 }, 0.022), at(m.x, y, m.z, turn));
          continue;
        }
        if (on === 'floor') {
          const s = sky(p.l, p.i, p.j);
          const low = p.l > 0 ? sky(p.l - 1, p.i, p.j) : 1;
          const light = p.l > 0 ? Math.min(s, low) : s;
          put(`floor ${light} ${seed} ${p.l > 0}`, (k) => floor(k, light, seed, p.l > 0), at((p.i + 0.5) * CELL, y, BACK + (p.j + 0.5) * CELL));
          if (p.l === 0) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) piers.add(`${p.i + a},${p.j + b}`);
        } else if (on === 'edge') {
          const m = edgeMid(p);
          const [a, b] = p.d === 0 ? [sky(p.l, p.i, p.j - 1), sky(p.l, p.i, p.j)] : [sky(p.l, p.i - 1, p.j), sky(p.l, p.i, p.j)];
          const [fa, fb] = p.d === 0 ? [h.spaceAt(p.l, p.i, p.j - 1), h.spaceAt(p.l, p.i, p.j)] : [h.spaceAt(p.l, p.i - 1, p.j), h.spaceAt(p.l, p.i, p.j)];
          // The side that looks out is turned to +z: the front of an edge along x, and the right of one along z.
          const [back, front] = fa ? [a, fb ? b : 1] : [b, 1];
          const turn = (p.d ? Math.PI / 2 : 0) + (fa ? 0 : Math.PI);
          const low = p.l === 0 && !(fa && fb) ? -0.2 : 0;
          if (p.bit === 'rail') {
            put('rail', rail, at(m.x, y, m.z, turn));
            continue;
          }
          const old = p.l === 0 && (h.ownAt(0, p.i, p.j) || h.ownAt(0, p.d ? p.i - 1 : p.i, p.d ? p.j : p.j - 1));
          // A door through an old wall is only a frame: the boards round it are there.
          if (old) put('old frame', (k) => {
            k.box(0, DOOR.tall + 0.05, 0, DOOR.half * 2 + 0.24, 0.12, 0.26, wood(0.36));
            for (const s of [-1, 1]) k.box(s * (DOOR.half + 0.05), DOOR.tall / 2, 0, 0.12, DOOR.tall, 0.26, wood(0.36));
          }, at(m.x, y, m.z, turn));
          else {
            put(`${p.bit} ${back} ${front} ${seed} ${low}`, (k) => wall(k, p.bit, back, front, 11 + seed, low), at(m.x, y, m.z, turn));
            for (const s of [0, 1]) posts.add(p.d === 0 ? `${p.l},${p.i + s},${p.j}` : `${p.l},${p.i},${p.j + s}`);
          }
          if (p.bit === 'door') {
            const was = before.find((l) => l.x === m.x && l.z === m.z);
            leaves.push({ hall: h, x: m.x, y, z: m.z, along: p.d ? 1 : 0, swing: was?.swing ?? 0 });
          }
        } else if (on === 'room' || on === 'rug') {
          const s = sky(p.l, p.i, p.j);
          const where = on === 'rug' ? { x: (p.i + 0.5) * CELL, z: BACK + (p.j + 0.5) * CELL, turn: 0 } : stance(p);
          const make: Partial<Record<Bit, (k: Kit) => void>> = {
            stairs: (k) => stairs(k, s), bed: (k) => bedAt(k, 0, 0, s), hearth: (k) => hearth(k, s), table: (k) => table(k, s), shelf: (k) => shelf(k, s), rug: (k) => rug(k, s),
          };
          const m = at(where.x, y, where.z, where.turn);
          put(`${p.bit} ${s}`, make[p.bit]!, m);
          if (p.bit === 'hearth') {
            // The stack goes up past every floor and out through the roof.
            const top = this.stack(h, where, p.l);
            const n = Math.ceil((top - y - 2.42) / FLUE);
            for (let i = 0; i < n; i++) put(y + 2.42 + i * FLUE < top - 1.3 ? 'flue indoors' : 'flue', y + 2.42 + i * FLUE < top - 1.3 ? (k) => flue(k, false, DIM) : (k) => flue(k, false), at(where.x, y + 2.42 + i * FLUE, where.z, where.turn));
            put('flue top', (k) => flue(k, true), at(where.x, y + 2.42 + n * FLUE, where.z, where.turn));
          }
        }
      }
      for (const p of posts) {
        const [l, i, j] = p.split(',').map(Number) as [number, number, number];
        put('corner post', (k) => k.box(0, TOP / 2, 0, 0.19, TOP, 0.19, wood(0.42, 0.62)), at(i * CELL, l * RISE, BACK + j * CELL));
      }
      for (const p of piers) {
        const [i, j] = p.split(',').map(Number) as [number, number];
        // Every other corner inside is enough.
        if ((i + j) % 2 && [[0, 0], [1, 0], [0, 1], [1, 1]].every(([a, b]) => h.floorAt(0, i - a!, j - b!))) continue;
        put('pier', pier, at(i * CELL, 0, BACK + j * CELL, hash2(i, j, 3) * 6));
      }
      for (const f of h.flights) put('flight', flight, at(f.x, 0, f.z, [Math.PI, Math.PI / 2, 0, -Math.PI / 2][f.way]!));
    }
    return { lists, leaves };
  }

  private raise(halls: readonly Hall[], lists: Lists): void {
    for (const name of this.used) if (!lists.has(name)) this.kinds.get(name)?.place([]);
    for (const [name, { make, all }] of lists) this.kind(name, make).place(all);
    this.used = new Set(lists.keys());
    for (const r of this.roofs.filter((q) => !halls.includes(q.hall))) {
      this.drop(r);
      this.roofs.splice(this.roofs.indexOf(r), 1);
    }
    for (const h of halls) {
      let r = this.roofs.find((q) => q.hall === h);
      if (!r) this.roofs.push(r = { hall: h, changes: -1, part: null });
      if (r.changes === h.changes) continue;
      r.changes = h.changes;
      this.drop(r);
      const g = roofOf(h);
      if (!g) continue;
      r.part = new Part(g, 'roof');
      r.part.put(new THREE.Matrix4().makeRotationY(h.turn).setPosition(h.at.x, h.y, h.at.z));
      this.group.add(r.part.mesh);
      this.shadows.add(r.part.shadow);
    }
  }

  private drop(r: Roof): void {
    if (!r.part) return;
    this.group.remove(r.part.mesh);
    this.shadows.remove(r.part.shadow);
    r.part.mesh.geometry.dispose();
    r.part.material.dispose();
    r.part = null;
  }

  /** How high a chimney has to be here to clear the roof, over the floor of the house. */
  private stack(h: Hall, s: { x: number; z: number; turn: number }, l: number): number {
    const back = { x: s.x - Math.sin(s.turn) * (HALF - 0.36), z: s.z - Math.cos(s.turn) * (HALF - 0.36) };
    let top = l * RISE + 3.2;
    for (let k = l; k < STOREYS; k++) {
      if (h.cellsAt(k + 1).some((c) => Math.abs((c.i + 0.5) * CELL - s.x) < 0.1 && Math.abs(BACK + (c.j + 0.5) * CELL - s.z) < 0.1)) top = Math.max(top, k * RISE + 3.4);
      top = Math.max(top, heightOf(h, k, back.x, back.z) + 0.9);
    }
    return top;
  }

  /** Where the smoke of a fire comes out, in the world. */
  chimney(home: HomeState, fire: { x: number; y: number; z: number }): number {
    if (!(home instanceof Hall)) return home.y + 5.3;
    let tops = this.tops.get(home);
    if (!tops || tops.changes !== home.changes) this.tops.set(home, tops = { changes: home.changes, at: new Map() });
    const key = `${fire.x},${fire.y},${fire.z}`;
    let top = tops.at.get(key);
    if (top === undefined) tops.at.set(key, top = this.smoke(home, fire));
    return top;
  }

  private smoke(home: Hall, fire: { x: number; y: number; z: number }): number {
    const l = home.storey(fire.y + 0.1);
    const p = inward(home.at, fire.x, fire.z);
    const q = home.bits.find((b) => b.bit === 'hearth' && b.l === l && Math.hypot((b.i + 0.5) * CELL - p.x, BACK + (b.j + 0.5) * CELL - p.z) < 0.5);
    if (!q) return home.y + 5.3;
    const y = l * RISE + 2.42;
    return home.y + y + Math.ceil((this.stack(home, stance(q), l) - y) / FLUE) * FLUE + 0.1;
  }

  /** The piece in your hands, in string: white where it can go, red where it cannot, or round what would be taken away. */
  private ghost(stead: Homestead): void {
    const { drawing } = stead;
    const hall = drawing?.hall ?? drawing?.fresh;
    const p: Spec | null = drawing ? drawing.seen ?? drawing.aim : null;
    const good = !!drawing?.aim && (!drawing.aim.why || (!!hall?.there(drawing.aim) && !hall.there(drawing.aim)!.up));
    for (const bit of BITS) for (const ok of [true, false]) {
      const name = `ghost ${bit} ${ok}`;
      if (hall && p && p.bit === bit && ok === good) {
        const { on } = SORTS[bit];
        const s = on === 'edge' ? { ...edgeMid(p), turn: p.d ? Math.PI / 2 : 0 } : on === 'room' ? stance(p) : { x: (p.i + 0.5) * CELL, z: BACK + (p.j + 0.5) * CELL, turn: 0 };
        const m = new THREE.Matrix4().makeRotationY(hall.turn).setPosition(hall.at.x, hall.y, hall.at.z).multiply(new THREE.Matrix4().makeRotationY(s.turn).setPosition(s.x, p.l * RISE, s.z));
        this.kind(name, (k) => strings(k, bit, { stuff: 'paint', tone: ok ? 0.9 : 0.5 }, 0.045)).place([m]);
      } else this.kinds.get(name)?.place([]);
    }
  }

  /** Floors that lie in a slope, the nearest houses first. */
  holes(halls: readonly Hall[], eye: THREE.Vector3): { x: number; z: number; turn: number; squares: readonly [number, number][] }[] {
    return halls.filter((h) => h.dug.size > 0).sort((a, b) => Math.hypot(a.x - eye.x, a.z - eye.z) - Math.hypot(b.x - eye.x, b.z - eye.z)).slice(0, 4)
      .map((h) => ({ x: h.at.x, z: h.at.z, turn: h.turn, squares: h.dugSquares }));
  }

  private swing(dt: number, eye: THREE.Vector3, people: readonly { x: number; y: number; z: number }[]): void {
    const all: THREE.Matrix4[] = [];
    for (const l of this.leaves) {
      const { hall: h } = l;
      const w = outward(h.at, l.x, l.z);
      if (Math.hypot(w.x - eye.x, w.z - eye.z) > 300) continue;
      const wanted = people.some((p) => Math.abs(p.y - h.y - l.y) < 1.8 && Math.hypot(p.x - w.x, p.z - w.z) < 1.9);
      l.swing = damp(l.swing, wanted ? 1.75 : 0, 5, dt);
      const turn = l.along ? Math.PI / 2 : 0;
      all.push(new THREE.Matrix4().makeRotationY(h.turn).setPosition(h.at.x, h.y, h.at.z)
        .multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(l.x, l.y + 0.02, l.z))
        .multiply(new THREE.Matrix4().makeRotationY(-l.swing).setPosition(-DOOR.half + 0.01, 0, 0)));
    }
    this.door.place(all);
  }

  /** Paints the floors and the dry places near you from above, for grass, rain and the light of the fire. */
  private draw(halls: readonly Hall[], eye: THREE.Vector3, engine: Engine): void {
    const { picture } = this;
    picture.fill(0);
    this.around = halls.length ? { x: eye.x, z: eye.z } : { x: 1e9, z: 0 };
    const step = WIDE / SIZE;
    const [x0, z0] = [eye.x - WIDE / 2, eye.z - WIDE / 2];
    for (const h of halls) {
      if (Math.hypot(h.x - eye.x, h.z - eye.z) > WIDE) continue;
      for (const p of h.bits) {
        if (p.bit !== 'floor' || !p.up || p.l !== 0) continue;
        const c = outward(h.at, (p.i + 0.5) * CELL, BACK + (p.j + 0.5) * CELL);
        const dry = h.covered(0, p.i, p.j) ? 255 : 0;
        const r = 1.35;
        for (let b = Math.max(1, Math.floor((c.z - r - z0) / step)); b <= Math.min(SIZE - 2, Math.ceil((c.z + r - z0) / step)); b++) {
          for (let a = Math.max(1, Math.floor((c.x - r - x0) / step)); a <= Math.min(SIZE - 2, Math.ceil((c.x + r - x0) / step)); a++) {
            const q = inward(h.at, x0 + (a + 0.5) * step, z0 + (b + 0.5) * step);
            const [u, v] = [Math.abs(q.x - (p.i + 0.5) * CELL), Math.abs(q.z - BACK - (p.j + 0.5) * CELL)];
            const k = (b * SIZE + a) * 2;
            if (u < HALF + 0.08 && v < HALF + 0.08) picture[k] = 255;
            if (dry && u < HALF + 0.35 && v < HALF + 0.35) picture[k + 1] = 255;
          }
        }
      }
    }
    engine.ground.dig(this.holes(halls, eye));
    G.uPlanAt.value.set(eye.x, eye.z);
    this.plan.needsUpdate = true;
  }
}

// --- Roofs ---

/** A roof over any shape of house: it rises from every edge at the same slope, so that hips and valleys come by themselves. */
interface Slope { n0: number; m0: number; w: number; d: number; rise: Float32Array; drawn: Uint8Array; base: number }
const QUADS = Math.round(CELL / EAVE);

function slopeOf(h: Hall, l: number): Slope | null {
  const cells = h.bits.filter((p) => p.bit === 'roof' && p.up && p.l === l);
  if (!cells.length) return null;
  const upper = h.cellsAt(l + 1);
  const shape = [...cells, ...upper];
  const [i0, i1] = [Math.min(...shape.map((p) => p.i)), Math.max(...shape.map((p) => p.i))];
  const [j0, j1] = [Math.min(...shape.map((p) => p.j)), Math.max(...shape.map((p) => p.j))];
  const pad = 2;
  const [w, d] = [(i1 - i0 + 1) * QUADS + pad * 2, (j1 - j0 + 1) * QUADS + pad * 2];
  const inside = new Uint8Array(w * d);
  const drawn = new Uint8Array(w * d);
  const fill = (p: { i: number; j: number }, into: Uint8Array, out: number, v: number): void => {
    const [a, b] = [(p.i - i0) * QUADS + pad, (p.j - j0) * QUADS + pad];
    for (let m = b - out; m < b + QUADS + out; m++) for (let n = a - out; n < a + QUADS + out; n++) into[m * w + n] = v;
  };
  for (const p of shape) fill(p, inside, 1, 1);
  for (const p of cells) fill(p, drawn, 1, 1);
  // Nothing is drawn where a wall of the floor above or of the old house stands.
  for (const p of upper) fill(p, drawn, 0, 0);
  for (let i = i0 - 1; i <= i1 + 1; i++) for (let j = j0 - 1; j <= j1 + 1; j++) if (h.ownAt(l, i, j)) {
    const [a, b] = [(i - i0) * QUADS + pad, (j - j0) * QUADS + pad];
    for (let m = Math.max(0, b); m < Math.min(d, b + QUADS); m++) for (let n = Math.max(0, a); n < Math.min(w, a + QUADS); n++) drawn[m * w + n] = 0;
  }
  // Steps of one quad from the nearest outside, for every corner of the net.
  const W = w + 1;
  const rise = new Float32Array(W * (d + 1)).fill(-1);
  let edge: number[] = [];
  for (let m = 0; m <= d; m++) for (let n = 0; n <= w; n++) {
    const open = [[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([a, b]) => n + a! < 0 || m + b! < 0 || n + a! >= w || m + b! >= d || !inside[(m + b!) * w + n + a!]);
    if (open) {
      rise[m * W + n] = 0;
      edge.push(m * W + n);
    }
  }
  const most = (upper.length ? 2.1 : 5) / (EAVE * PITCH);
  for (let far = 1; edge.length; far++) {
    const next: number[] = [];
    for (const k of edge) {
      const [n, m] = [k % W, Math.floor(k / W)];
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        if (n + a < 0 || n + a > w || m + b < 0 || m + b > d) continue;
        const q = (m + b) * W + n + a;
        if (rise[q]! >= 0) continue;
        rise[q] = Math.min(far, most);
        next.push(q);
      }
    }
    edge = next;
  }
  return { n0: i0 * QUADS - pad, m0: j0 * QUADS - pad, w, d, rise, drawn, base: (l + 1) * RISE + 0.02 - EAVE * PITCH };
}

/** Height of the roof over a storey at a spot of the grid, over the floor of the house; -Infinity where there is none. */
function heightOf(h: Hall, l: number, x: number, z: number): number {
  const s = slopeOf(h, l);
  if (!s) return -Infinity;
  const [u, v] = [x / EAVE - s.n0, (z - BACK) / EAVE - s.m0];
  const [n, m] = [Math.floor(u), Math.floor(v)];
  if (n < 0 || m < 0 || n >= s.w || m >= s.d || !s.drawn[m * s.w + n]) return -Infinity;
  return s.base + Math.max(s.rise[m * (s.w + 1) + n]!, s.rise[(m + 1) * (s.w + 1) + n + 1]!) * EAVE * PITCH;
}

const THICK = 0.11;
function roofOf(h: Hall): THREE.BufferGeometry | null {
  const at: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const mat: number[] = [];
  const index: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, stuff: number, tone: number, sky: number): void => {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    const flat = Math.hypot(n.x, n.z);
    const [gx, gz] = flat > 0.01 ? [n.x / flat, n.z / flat] : [0, 1];
    for (const p of [a, b, c]) {
      index.push(at.length / 3);
      at.push(p.x, p.y, p.z);
      normal.push(n.x, n.y, n.z);
      // Rows of shingles run level, and the grain of the boards below runs along them.
      const down = -(p.x * gx + p.z * gz) / Math.max(0.3, Math.abs(n.y));
      uv.push(stuff === STUFF.wood ? down : p.x * gz - p.z * gx, stuff === STUFF.wood ? p.x * gz - p.z * gx : down);
      mat.push(stuff, tone, sky, 0);
    }
  };
  for (let l = 0; l < STOREYS; l++) {
    const s = slopeOf(h, l);
    if (!s) continue;
    const W = s.w + 1;
    const point = (n: number, m: number, lift: number): THREE.Vector3 => new THREE.Vector3((n + s.n0) * EAVE, s.base + s.rise[m * W + n]! * EAVE * PITCH + lift, BACK + (m + s.m0) * EAVE);
    for (let m = 0; m < s.d; m++) for (let n = 0; n < s.w; n++) {
      if (!s.drawn[m * s.w + n]) continue;
      const r = (a: number, b: number): number => s.rise[(m + b) * W + n + a]!;
      const cross = Math.abs(r(0, 0) - r(1, 1)) >= Math.abs(r(1, 0) - r(0, 1));
      const [i, j] = [Math.floor((n + s.n0) / QUADS), Math.floor((m + s.m0) / QUADS)];
      const under = h.inside(l, i, j) ? DIM : 0.75;
      for (const [lift, stuff, tone, sky, up] of [[THICK, STUFF.shingle, 0.5, 1, true], [0, STUFF.wood, 0.72, under, false]] as const) {
        const [a, b, c, d] = [point(n, m, lift), point(n + 1, m, lift), point(n + 1, m + 1, lift), point(n, m + 1, lift)];
        for (const [p, q, t] of cross ? [[a, c, b], [a, d, c]] as const : [[a, d, b], [b, d, c]] as const) if (up) tri(p, q, t, stuff, tone, sky); else tri(p, t, q, stuff, tone, sky);
      }
      // A board closes every open edge.
      for (const [dn, dm, p, q] of [[0, -1, [1, 0], [0, 0]], [1, 0, [1, 1], [1, 0]], [0, 1, [0, 1], [1, 1]], [-1, 0, [0, 0], [0, 1]]] as const) {
        const [u, v] = [n + dn, m + dm];
        if (u >= 0 && v >= 0 && u < s.w && v < s.d && s.drawn[v * s.w + u]) continue;
        const [a0, b0, a1, b1] = [point(n + p[0], m + p[1], -0.05), point(n + q[0], m + q[1], -0.05), point(n + p[0], m + p[1], THICK), point(n + q[0], m + q[1], THICK)];
        tri(a0, b0, b1, STUFF.wood, 0.38, 1);
        tri(a0, b1, a1, STUFF.wood, 0.38, 1);
      }
    }
  }
  if (!at.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aMat', new THREE.Float32BufferAttribute(mat, 4));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}
