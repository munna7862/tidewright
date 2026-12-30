import * as THREE from 'three';
import { makeRng } from '../core/noise.ts';
import { BARGE, DECK, QUAY_LADDER, type Lock } from '../game/lock.ts';
import type { Thing } from '../game/save.ts';
import { LOCK, THING_SPOTS } from '../world/layout.ts';
import { Part } from './craft.ts';
import { Kit, type Finish } from './kit.ts';

const { z: mid, half, wall, top, pool, cut, walls, upperGate, lowerGate, bridge } = LOCK;
const V = THREE.Vector3;
const oak = (tone = 0.45): Finish => ({ stuff: 'wood', tone });
const iron: Finish = { stuff: 'iron' };
/** The leaves meet in a blunt arrow that points at the higher water. */
const MITRE = 0.35;
const LEAF = half / Math.cos(MITRE) + 0.03;

/** Walls, sill, steps, ladder, sluice gear, bridge: everything that never moves. Built round the middle of the canal. */
function masonry(): Kit {
  const k = new Kit();
  const rng = makeRng(63);
  const stone = (): Finish => ({ stuff: 'stone', tone: 0.42 + rng() * 0.36 });
  const h = 0.62;
  for (const side of [-1, 1]) {
    // The face you see from the water: courses of blocks, down to the bed.
    for (let row = 0; row < 13; row++) {
      const y = top - 0.3 - (row + 0.5) * h;
      for (let x = walls.x0 - (row % 2) * 0.8; x < walls.x1; x += 1.6) {
        const [a, b] = [Math.max(x, walls.x0), Math.min(x + 1.575, walls.x1)];
        k.box((a + b) / 2, y, side * (half + 0.45 + rng() * 0.025), b - a, h - 0.025, 0.9, stone());
      }
    }
    // Coping stones, and paving behind them.
    for (let x = walls.x0; x < walls.x1 - 0.1; x += 1.7) k.box(x + 0.84, top - 0.15, side * (half + wall / 2 - 0.02), 1.67, 0.32, wall + 0.04, stone());
    for (let x = walls.x0; x < walls.x1 - 0.1; x += 1.2) k.box(x + 0.59, top - 0.2, side * (half + wall + 0.95), 1.17, 0.3, 1.88, stone());
    // The ends, where the walls turn away into the banks.
    for (const end of [walls.x0, walls.x1]) {
      const rows = end === walls.x0 ? 6 : 13;
      for (let row = 0; row < rows; row++) {
        for (let i = 0; i < 5; i++) k.box(end + (end === walls.x0 ? -0.2 : 0.2), top - 0.3 - (row + 0.5) * h, side * (half + 1.2 + i * 1.62 + (row % 2) * 0.3), 0.8 + rng() * 0.06, h - 0.025, 1.6, stone());
      }
      for (let i = 0; i < 5; i++) k.box(end + (end === walls.x0 ? -0.2 : 0.2), top - 0.17, side * (half + 1.3 + i * 1.62), 0.95, 0.3, 1.6, stone());
    }
    // Iron straps that hold the heel posts, and mooring rings' posts.
    for (const x of [upperGate, lowerGate]) k.box(x + 0.5, top + 0.02, side * (half + 0.5), 1.3, 0.03, 0.12, iron);
    for (const x of [498, 505, 512]) k.move(x, top, side * (half + 0.95), () => k.lathe([[0.16, 0], [0.11, 0.08], [0.1, 0.34], [0.16, 0.4], [0.15, 0.46], [0.001, 0.5]], 10, iron));
  }
  // The step in the floor under the upper gates.
  for (let row = 0; row < 8; row++) for (let i = 0; i < 4; i++) k.box(upperGate - 1.7, pool.bed + 0.1 - (row + 0.5) * h, (i - 1.5) * 1.42, 2.6 + rng() * 0.05, h - 0.02, 1.39, stone());
  // Quoins: hollow posts of stone that the gates turn in.
  for (const x of [upperGate, lowerGate]) for (const s of [-1, 1]) k.box(x + 0.42, 1.4, s * (half + 0.02), 0.5, 7.4, 0.24, stone());

  // A ladder let into the south wall.
  const lx = (upperGate + lowerGate) / 2;
  for (const s of [-1, 1]) k.box(lx + s * 0.22, 1.5, half - 0.05, 0.05, 7.8, 0.05, iron);
  for (let y = -2.1; y < top + 0.1; y += 0.32) k.box(lx, y, half - 0.05, 0.42, 0.035, 0.035, iron);

  // And one on the face of the quay.
  for (const s of [-1, 1]) k.box(QUAY_LADDER.x + 0.07, 0.6, QUAY_LADDER.z - mid + s * 0.22, 0.05, 4.6, 0.05, iron);
  for (let y = -1.5; y < 2.8; y += 0.32) k.box(QUAY_LADDER.x + 0.07, y, QUAY_LADDER.z - mid, 0.035, 0.035, 0.42, iron);

  // Sluice gear: a rack that runs up through an iron frame, by the south wall.
  for (const x of [upperGate + 2.6, lowerGate - 2.6]) {
    k.move(x, top, half + 0.5, () => {
      for (const s of [-1, 1]) k.box(s * 0.17, 0.5, 0, 0.09, 1.0, 0.26, { stuff: 'paint', tone: 0.9 });
      k.box(0, 1.02, 0, 0.5, 0.1, 0.32, { stuff: 'paint', tone: 0.9 });
      k.box(0, 0.75, -0.02, 0.07, 1.6, 0.05, iron);
      for (let i = 0; i < 14; i++) k.box(0.05, 0.1 + i * 0.1, -0.02, 0.05, 0.045, 0.05, iron);
      k.move(0.1, 0.72, 0.03, () => k.turn('x', Math.PI / 2, () => k.gear(9, 0.013, 0.05, iron)));
      k.box(0.1, 0.72, 0.17, 0.045, 0.045, 0.2, iron);
    });
  }

  // The bridge: two stone abutments and an oak deck with rails, high enough for a barge.
  const bx = (bridge.x0 + bridge.x1) / 2;
  const w = bridge.x1 - bridge.x0;
  for (const s of [-1, 1]) {
    for (let row = 0; row < 8; row++) k.box(bx + (rng() - 0.5) * 0.05, bridge.y - 0.4 - (row + 0.5) * h, s * (cut.half + 1.35), w + 0.3, h - 0.02, 1.5, stone());
    for (let z = cut.half + 2.2; z < bridge.reach; z += 1.1) k.box(bx, bridge.y - 0.17, s * (z + 0.5), w, 0.34, 1.07, stone());
    k.beam([bx + s * (w / 2 - 0.25), bridge.y - 0.24, -cut.half - 1.6], [bx + s * (w / 2 - 0.25), bridge.y - 0.24, cut.half + 1.6], 0.3, 0.3, oak(0.35));
    for (let i = 0; i <= 6; i++) {
      const z = -bridge.reach + 0.6 + (i / 6) * (bridge.reach * 2 - 1.2);
      k.box(bx + s * (w / 2 - 0.08), bridge.y + 0.45, z, 0.13, 1.0, 0.13, oak(0.5));
    }
    for (const y of [0.55, 0.98]) k.box(bx + s * (w / 2 - 0.08), bridge.y + y, 0, 0.09, 0.11, bridge.reach * 2 - 1, oak(0.55));
  }
  for (let z = -cut.half - 2; z < cut.half + 2; z += 0.29) k.box(bx, bridge.y - 0.05, z + 0.14, w, 0.1, 0.27, oak(0.4 + rng() * 0.35));

  // The keeper's hut on the south bank, no bigger than it has to be.
  k.move(505, top - 0.2, 9.2, () => {
    k.box(0, 1.0, 0, 2.6, 2.4, 2.0, { stuff: 'limewash' });
    for (const s of [-1, 1]) {
      const c = [new V(-s * 1.55, 2.1, s * 1.25), new V(s * 1.55, 2.1, s * 1.25), new V(s * 1.55, 3.05, 0), new V(-s * 1.55, 3.05, 0)];
      k.face(c, { stuff: 'shingle' });
      k.face([c[1]!, c[0]!, c[3]!, c[2]!].map((v) => v.clone().add(new V(0, -0.08, 0))), oak(0.3));
      k.face([new V(s * 1.3, 2.18, s * 1.0), new V(s * 1.3, 2.18, -s * 1.0), new V(s * 1.3, 2.95, 0), new V(s * 1.3, 2.95, 0)], { stuff: 'limewash' });
    }
    k.box(0.5, 1.05, -1.02, 0.86, 1.95, 0.08, { stuff: 'paint', tone: 0.5 });
    k.box(-0.6, 1.25, -1.01, 0.62, 0.62, 0.08, { stuff: 'paint', tone: 0.9 });
    k.box(-0.6, 1.25, -1.03, 0.48, 0.48, 0.08, { stuff: 'glass', glow: 5 });
    k.box(-0.35, 0.28, -1.5, 1.3, 0.07, 0.36, oak(0.6));
    for (const s of [-1, 1]) k.box(-0.35 + s * 0.5, 0.05, -1.5, 0.08, 0.42, 0.32, oak(0.4));
  });
  return k;
}

/** One leaf, hinged at the origin and reaching along -z, with its balance beam behind it. `bank` is how far that leans to the side that comes to lie over dry land. */
function leaf(tall: number, bank: number): Kit {
  const k = new Kit();
  const foot = top + 0.25 - tall;
  for (let i = 0; i < 9; i++) k.box(0, foot + tall / 2, -0.12 - (i + 0.5) * ((LEAF - 0.2) / 9), 0.12, tall, (LEAF - 0.2) / 9 - 0.015, oak(0.28 + (i % 3) * 0.06));
  k.box(0, foot + tall / 2 + 0.25, -0.08, 0.3, tall + 0.6, 0.26, oak(0.3));
  k.box(0, foot + tall / 2, -LEAF + 0.1, 0.26, tall, 0.2, oak(0.3));
  for (let y = foot + 0.2; y < top; y += 1.15) k.box(0.1, y, -LEAF / 2, 0.14, 0.26, LEAF, oak(0.35));
  // A footboard to cross by, with a rail.
  k.box(0.22, top - 0.06, -LEAF / 2, 0.42, 0.06, LEAF, oak(0.65));
  for (const z of [-0.3, -LEAF + 0.15]) k.box(0.02, top + 0.7, z, 0.05, 1.0, 0.05, iron);
  k.box(0.02, top + 1.16, -LEAF / 2, 0.05, 0.05, LEAF - 0.1, iron);
  // The balance beam, thick at the heavy end, painted white at the tip.
  const out = bank;
  k.beam([0, top + 0.86, -LEAF * 0.72], [out * 0.6, top + 0.86, 1.5], 0.24, 0.26, oak(0.4));
  k.beam([out * 0.6, top + 0.86, 1.5], [out, top + 0.86, 3.7], 0.36, 0.36, oak(0.4));
  k.beam([out, top + 0.86, 3.7], [out * 1.1, top + 0.86, 4.3], 0.38, 0.38, { stuff: 'paint', tone: 0.9 });
  return k;
}

/** The pile of stones that walkers have left on the top of Old Skerrow, with a flat one to eat lunch on. */
function cairn(): Kit {
  const k = new Kit();
  const rng = makeRng(17);
  for (let row = 0; row < 7; row++) {
    const r = 0.72 - row * 0.1;
    const n = Math.max(1, Math.round(r * 9));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + row * 1.3;
      k.move(Math.cos(a) * r, row * 0.2 - 0.05, Math.sin(a) * r, () => k.turn('y', -a + (rng() - 0.5) * 0.5, () => k.turn('z', (rng() - 0.5) * 0.25, () =>
        k.box(0, 0, 0, 0.34 + rng() * 0.16, 0.19 + rng() * 0.05, 0.36 + rng() * 0.16, { stuff: 'stone', tone: 0.25 + rng() * 0.4 }))));
    }
    if (r > 0.3) k.drum(r - 0.05, row * 0.2 - 0.15, row * 0.2 + 0.06, 8, { stuff: 'stone', tone: 0.2 });
  }
  k.move(-1.45, 0.05, 0.1, () => k.turn('y', 0.3, () => k.box(0, 0, 0, 0.9, 0.24, 0.6, { stuff: 'stone', tone: 0.6 })));
  return k;
}

function handle(): Kit {
  const k = new Kit();
  k.box(0, 0, 0.03, 0.09, 0.09, 0.07, iron);
  k.box(0.17, 0, 0.05, 0.4, 0.05, 0.03, iron);
  k.box(0.35, 0, 0.15, 0.035, 0.035, 0.22, iron);
  k.box(0.35, 0, 0.17, 0.055, 0.055, 0.13, oak(0.75));
  return k;
}

/** A canal barge, bow towards +x, with its waterline at y = 0. */
function barge(): Kit {
  const k = new Kit();
  const rows = 26;
  const lines = [[-BARGE.draught, 0.72], [-0.4, 0.95], [0.05, 1], [0.55, 1.03], [0.8, 1.04]] as const;
  const L = BARGE.long / 2;
  const wide = (t: number): number => {
    const bow = Math.max(0, (t - 0.68) / 0.32);
    const stern = Math.max(0, (-t - 0.78) / 0.22);
    return (BARGE.wide / 2) * (1 - bow ** 2.2 * 0.93) * (1 - stern ** 2 * 0.62);
  };
  const at = (i: number, j: number, s: number): THREE.Vector3 => {
    const t = (i / rows) * 2 - 1;
    const [y, f] = lines[j]!;
    const rise = 0.42 * Math.max(0, Math.abs(t) - 0.6) ** 2 * 6;
    return new V(t * L, y + (j > 1 ? rise : 0), s * wide(t) * f);
  };
  for (const s of [-1, 1]) {
    for (let j = 0; j < lines.length - 1; j++) {
      const f: Finish = j < 2 ? { stuff: 'wood', tone: 0.12 } : j === 2 ? { stuff: 'paint', tone: 0.1 } : { stuff: 'paint', tone: 0.5 };
      for (let i = 0; i < rows; i++) {
        const c = [at(i, j, s), at(i + 1, j, s), at(i + 1, j + 1, s), at(i, j + 1, s)];
        k.face(s > 0 ? c : c.reverse(), f, i);
        k.face((s > 0 ? c.slice().reverse() : c.slice().reverse()).map((v) => v.clone().multiply(new V(1, 1, 0.96))), oak(0.4), i);
      }
    }
    for (let i = 0; i < rows; i++) {
      const [a, b] = [at(i, lines.length - 1, s), at(i + 1, lines.length - 1, s)];
      k.beam([a.x, a.y, a.z], [b.x, b.y, b.z], 0.14, 0.09, oak(0.35));
    }
  }
  // Decks, and the hold between them under a tarred cloth on hoops.
  for (let i = 0; i < rows; i++) {
    const [a, b] = [at(i, 3, 1), at(i + 1, 3, 1)];
    k.face([new V(a.x, DECK, a.z), new V(b.x, DECK, b.z), new V(b.x, DECK, -b.z), new V(a.x, DECK, -a.z)], oak(0.6), i);
  }
  const hoops = 9;
  const arch = 8;
  const from = -1.6;
  const to = 3.6;
  const p = (i: number, j: number): THREE.Vector3 => {
    const a = (j / arch) * Math.PI;
    const sag = 0.05 * Math.sin(((i % 2) + 0.0) * Math.PI);
    return new V(from + ((to - from) * i) / hoops, DECK + 0.02 + Math.sin(a) ** 0.8 * (0.72 - sag), Math.cos(a) * 1.12);
  };
  for (let i = 0; i < hoops; i++) for (let j = 0; j < arch; j++) k.face([p(i, j), p(i, j + 1), p(i + 1, j + 1), p(i + 1, j)], { stuff: 'cloth', tone: 0.45 }, i);
  for (const i of [0, hoops]) {
    for (let j = 0; j < arch; j++) {
      const c = [new V(p(i, 0).x, DECK, 0), p(i, j), p(i, j + 1), p(i, j + 1)];
      k.face(i === 0 ? c.reverse() : c, { stuff: 'cloth', tone: 0.3 });
    }
  }
  // The cabin aft: painted panels, a chimney with brass bands, a tiller striped like a barber's pole.
  k.box(-3.75, DECK + 0.42, 0, 2.5, 0.86, 2.0, { stuff: 'paint', tone: 0.5 });
  k.box(-3.75, DECK + 0.88, 0, 2.66, 0.07, 2.16, { stuff: 'paint', tone: 0.1 });
  for (const s of [-1, 1]) {
    for (const x of [-4.45, -3.1]) {
      k.box(x, DECK + 0.45, s * 1.0, 0.46, 0.4, 0.05, { stuff: 'paint', tone: 0.9 });
      k.box(x, DECK + 0.45, s * 1.02, 0.34, 0.28, 0.05, { stuff: 'glass', glow: 3 });
    }
    k.box(-3.77, DECK + 0.45, s * 1.0, 0.5, 0.5, 0.05, { stuff: 'paint', tone: 0.1 });
  }
  k.move(-2.85, DECK + 0.9, 0.55, () => {
    k.drum(0.075, 0, 0.62, 10, iron);
    for (const y of [0.42, 0.52]) k.lathe([[0.08, y], [0.085, y + 0.04]], 10, { stuff: 'brass' });
    k.lathe([[0.075, 0.62], [0.1, 0.66], [0.001, 0.74]], 10, iron);
  });
  k.box(-L + 0.05, 0.25, 0, 0.1, 2.0, 0.5, oak(0.3));
  k.beam([L - 0.03, -0.7, 0], [L + 0.05, 1.4, 0], 0.3, 0.2, oak(0.3));
  for (let i = 0; i < 6; i++) k.beam([-L + 0.05 + i * 0.27, 1.25 + i * 0.012, 0], [-L + 0.32 + i * 0.27, 1.262 + i * 0.012, 0], 0.055, 0.055, { stuff: 'paint', tone: i % 2 ? 0.9 : 0.5 });
  // Mooring post, a coil of rope, two buckets.
  k.drum(0.08, DECK, DECK + 0.5, 8, oak(0.35));
  k.move(L - 1.7, DECK, 0, () => k.drum(0.08, 0, 0.5, 8, oak(0.35)));
  for (let i = 0; i < 3; i++) k.move(L - 2.4, DECK + 0.03 + i * 0.05, 0.35, () => k.lathe([[0.24, -0.03], [0.29, 0], [0.24, 0.03], [0.19, 0], [0.24, -0.03]], 16, { stuff: 'rope' }));
  for (const [x, z] of [[-2.2, -0.9], [-2.5, 0.95]] as const) k.move(x, DECK, z, () => k.lathe([[0.001, 0.02], [0.1, 0], [0.14, 0.27], [0.12, 0.27], [0.09, 0.05]], 10, { stuff: 'paint', tone: 0.1 }));
  return k;
}

/** Harrow Lock and its barge. */
export class LockModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  /** The pool's still water and the chamber's, which rises and falls. */
  readonly water: THREE.BufferGeometry;
  private readonly stones = new Part(masonry(), 'lock walls', { twoSided: false });
  private readonly leaves: Part[] = [];
  private readonly barge = new Part(barge(), 'barge', { twoSided: true });
  private readonly cairn = new Part(cairn(), 'cairn');
  private readonly loose = new Part(handle(), 'loose windlass');
  private readonly fitted = new Part(handle(), 'windlass');
  private readonly base = new THREE.Matrix4().makeTranslation(0, 0, mid);
  private wound = 0;
  private level = NaN;
  private rushing = false;
  private boilsAt: number = lowerGate;
  private readonly ledge: number;

  /** `ground` gives the height of the land, for what lies on the summit. */
  constructor(ground: (x: number, z: number) => number) {
    const spot = THING_SPOTS.windlass;
    this.ledge = ground(spot.x, spot.z) + 0.17;
    for (const tall of [2.9, 7.7]) for (let i = 0; i < 2; i++) this.leaves.push(new Part(leaf(tall, i === 1 ? 0.42 : tall < 5 ? -0.14 : -0.42), `lock gate ${this.leaves.length}`));
    for (const p of [this.stones, this.cairn, ...this.leaves, this.barge, this.loose, this.fitted]) {
      this.group.add(p.mesh);
      this.shadows.add(p.shadow);
    }
    this.stones.put(this.base);
    this.cairn.put(new THREE.Matrix4().makeTranslation(spot.x + 1.45, ground(spot.x + 1.45, spot.z - 0.1) - 0.05, spot.z - 0.1));
    const at: number[] = [];
    const index: number[] = [];
    const sheet = (x0: number, x1: number, wide: number, y: number): void => {
      const [nx, b] = [8, at.length / 3];
      for (let i = 0; i <= nx; i++) for (const s of [-1, 0, 1]) at.push(x0 + ((x1 - x0) * i) / nx, y, mid + s * wide);
      for (let i = 0; i < nx; i++) for (let j = 0; j < 2; j++) {
        const q = b + i * 3 + j;
        index.push(q, q + 1, q + 3, q + 1, q + 4, q + 3);
      }
    };
    sheet(upperGate - 0.6, lowerGate - 0.6, half + 0.15, 0);
    sheet(walls.x0, upperGate - 0.6, half + 0.15, pool.level);
    sheet(pool.x0 - 3, walls.x0, pool.half + 2.8, pool.level);
    this.water = new THREE.BufferGeometry();
    const position = new THREE.Float32BufferAttribute(at, 3);
    position.setUsage(THREE.DynamicDrawUsage);
    this.water.setAttribute('position', position);
    this.water.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 2).fill(0.5), 2));
    this.water.setAttribute('aFlow', new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 4).map((_, i) => (i % 4 === 3 ? -1000 : 0)), 4));
    this.water.setIndex(index);
  }

  update(lock: Lock, found: readonly Thing[], time: number): void {
    const s = lock.state;
    // Where the tide stands in the chamber, the sea itself is drawn there.
    const level = lock.level - lock.sea < 0.01 ? -20 : lock.level;
    if (Math.abs(level - this.level) > 0.0005 || Number.isNaN(this.level)) {
      this.level = level;
      const p = this.water.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < 27; i++) p.setY(i, this.level);
      p.needsUpdate = true;
    }
    // The chamber boils white near whichever sluice is running.
    if (lock.rush > 0.01 || this.rushing) {
      this.rushing = lock.rush > 0.01;
      const flow = this.water.getAttribute('aFlow') as THREE.BufferAttribute;
      // The water runs on for a moment after a sluice drops, still from the same end.
      if (s.upper || s.lower) this.boilsAt = s.upper ? upperGate : lowerGate;
      const from = this.boilsAt;
      for (let i = 0; i < 27; i++) {
        const near = Math.max(0, 1 - Math.abs(this.water.getAttribute('position').getX(i) - from) / 15);
        flow.setXYZ(i, 1, 0, this.rushing ? lock.rush * 5 * near : 0);
      }
      flow.needsUpdate = true;
    }
    const m = new THREE.Matrix4();
    [[upperGate, s.upperGate], [lowerGate, s.lowerGate]].forEach(([x, open], pair) => {
      // Slow at both ends, like anything that weighs three tons.
      const t = open! * open! * (3 - 2 * open!);
      const turn = MITRE + t * (Math.PI / 2 - MITRE);
      for (const [i, side] of [[0, 1], [1, -1]] as const) {
        // The far leaf is the same leaf seen in a mirror, so it is turned over end by end instead.
        const place = new THREE.Matrix4().makeTranslation(x!, 0, mid + side * half);
        place.multiply(m.makeRotationY(side > 0 ? turn : Math.PI - turn));
        this.leaves[pair * 2 + i]!.put(place);
      }
    });
    const f = lock.float();
    const bob = Math.sin(time * 0.9) * 0.012;
    this.barge.put(new THREE.Matrix4().makeTranslation(f.x, f.y + bob, f.z).multiply(new THREE.Matrix4().makeRotationY(-f.turn))
      .multiply(new THREE.Matrix4().makeRotationX(Math.sin(time * 0.7) * 0.006)));
    this.barge.lit(s.mended ? 0.4 : 0.05);
    this.stones.lit(s.mended ? 0.4 : 0.05);
    const { windlass } = THING_SPOTS;
    this.loose.put(found.includes('windlass') ? null
      : new THREE.Matrix4().makeTranslation(windlass.x, this.ledge, windlass.z).multiply(new THREE.Matrix4().makeRotationX(-1.45)));
    // The handle sits on whichever sluice was used last, and spins while the rack runs.
    if (s.windlass) {
      const lower = s.lower || s.lowerGate > 0;
      const want = (s.upper ? 1 : 0) + (s.lower ? 1 : 0);
      this.wound += (want - this.wound) * 0.05;
      const x = lower ? lowerGate - 2.6 : upperGate + 2.6;
      this.fitted.put(new THREE.Matrix4().makeTranslation(x + 0.1, top + 0.72, mid + half + 0.74).multiply(new THREE.Matrix4().makeRotationZ(this.wound * 19)));
    } else this.fitted.put(null);
  }

}
