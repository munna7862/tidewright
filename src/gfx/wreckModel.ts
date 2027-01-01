import * as THREE from 'three';
import { clamp, damp } from '../core/math.ts';
import { hash1 } from '../core/noise.ts';
import { CAMP, CRATES, HULL, type Wreck } from '../game/wreck.ts';
import { Part } from './craft.ts';
import type { Engine } from './engine.ts';
import { G } from './globals.ts';
import { makeFlame, makeSmoke } from './homeModel.ts';
import { Kit, type Finish } from './kit.ts';

const V = THREE.Vector3;
const oak = (tone = 0.4, sky = 1): Finish => ({ stuff: 'wood', tone, sky });
const { stern: STERN, half: HALF, deck: DECK, wall: WALL, door: DOOR, fore: FORE } = HULL;
const ROWS = 11;
const LOW = -0.7;
const RAIL = 3.35;
const RUN = 0.82;
/** How she leans on the sand. */
const LIST = 0.05;

/** Half her width, `back` metres behind the break and `u` of the way from the sand to the rail. */
const breadth = (back: number, u: number): number => HALF * (1 - 0.16 * clamp(back / -STERN) ** 2) * (0.8 + 0.27 * Math.sin(Math.min(1, 0.12 + u * 1.15) * Math.PI * 0.62));
const paint = (row: number): Finish => ({ stuff: 'paint', tone: row < 4 ? 0.5 : row < 8 ? 0.1 : 0.9 });

/** One half of a hull: planks on ribs, torn off at the break. `width` says how wide she is at each distance from it. */
function side(k: Kit, s: 1 | -1, long: number, width: (back: number, u: number) => number, rows = ROWS): void {
  const at = (back: number, row: number, inset = 0): THREE.Vector3 => new V(-back, LOW + ((RAIL - LOW) * row) / rows + 0.016 * back * back * 0.35, s * (width(back, row / rows) - inset));
  const n = Math.ceil(long / RUN);
  for (let r = 0; r < rows; r++) {
    // Every plank ends somewhere else.
    const torn = 0.15 + 1.9 * hash1(r * 7 + s * 3 + long) ** 1.6;
    for (let i = 0; i < n; i++) {
      const [a, b] = [Math.max(i * RUN, torn), Math.min((i + 1) * RUN, long)];
      if (b <= a + 0.02) continue;
      // One plank sprang off in the gale.
      if (hash1(r * 31 + i * 17 + s * 5) < 0.035 && r > 3) continue;
      const out = [at(a, r), at(b, r), at(b, r + 1), at(a, r + 1)].map((v, c) => (c < 2 ? v.add(new V(0, 0, s * 0.022)) : v));
      k.face(s > 0 ? out.reverse() : out, paint(r), i);
      const inn = [at(a, r, 0.06), at(a, r + 1, 0.06), at(b, r + 1, 0.06), at(b, r, 0.06)];
      k.face(s > 0 ? inn.reverse() : inn, oak(0.45 + 0.2 * hash1(r + i * 3), 0.62), i);
    }
    const [p, q] = [at(torn, r, 0.03), at(torn, r + 1, 0.03)];
    k.beam([p.x, p.y, p.z], [q.x, q.y, q.z], 0.06, 0.02, oak(0.9));
  }
  for (let i = 0; i * 0.92 < long; i++) {
    const back = 0.12 + i * 0.92;
    for (let r = 0; r < rows; r += 1) {
      const [p, q] = [at(back, r, 0.13), at(back, r + 1, 0.13)];
      if (i === 0 && r > 6 + s * 2) break;
      k.beam([p.x, p.y, p.z], [q.x, q.y, q.z], 0.13, 0.15, oak(0.3, 0.62));
    }
  }
  for (let i = 1; i < n; i++) {
    const [p, q] = [at(i * RUN, rows, 0.02), at(Math.min(long, (i + 1) * RUN), rows, 0.02)];
    k.beam([p.x, p.y + 0.04, p.z], [q.x, q.y + 0.04, q.z], 0.17, 0.09, oak(0.6));
  }
}

const lift = (back: number): number => 0.0056 * back * back;

/** Boards overhead, with a hole where the mast came through. */
function decks(k: Kit): void {
  const planks = 17;
  for (let j = 0; j < planks; j++) {
    const z = ((j + 0.5) / planks) * 2 - 1;
    const torn = 0.35 + 1.5 * hash1(j * 13 + 2);
    for (let back = torn; back < -STERN - 0.05;) {
      const next = Math.min(-STERN - 0.02, back + 1.3 + hash1(j + back) * 0.9);
      const hole = Math.abs(z * HALF - 0.55) < 0.62 && back < 3.0 && next > 1.5;
      const [a, b] = hole ? [3.05, Math.max(next, 3.06)] : [back, next];
      const wide = (q: number): number => breadth(q, 0.82) - 0.08;
      const edge = (q: number, c: number): THREE.Vector3 => new V(-q, DECK + lift(q), (((j + c) / planks) * 2 - 1) * wide(q));
      if (b > a + 0.05) {
        const t = 0.45 + 0.3 * hash1(j * 3 + next);
        k.face([edge(b, 0.03), edge(b, 0.97), edge(a, 0.97), edge(a, 0.03)], oak(t), a);
        k.face([edge(a, 0.03), edge(a, 0.97), edge(b, 0.97), edge(b, 0.03)].map((v) => v.add(new V(0, -0.05, 0))), oak(t - 0.1, 0.55), a);
      }
      back = hole ? Math.max(next, 3.05) : next;
    }
  }
  for (let i = 1; i * 0.92 < -STERN; i++) {
    const back = 0.12 + i * 0.92;
    const w = breadth(back, 0.8) - 0.12;
    const y = DECK - 0.13 + lift(back);
    if (back > 1.5 && back < 3) {
      k.beam([-back, y, -w], [-back, y, -0.1], 0.14, 0.15, oak(0.32, 0.6));
      k.beam([-back, y, 1.22], [-back, y, w], 0.14, 0.15, oak(0.32, 0.6));
    } else k.beam([-back, y, -w], [-back, y, w], 0.14, 0.15, oak(0.32, 0.6));
  }
}

/** The stern with its windows, the wall with the door in it, and what is in the cabin behind. */
function cabin(k: Kit): void {
  const back = -STERN;
  const w = (u: number): number => breadth(back, u);
  for (let r = 0; r < ROWS; r++) {
    const [y0, y1] = [r, r + 1].map((q) => LOW + ((RAIL - LOW) * q) / ROWS + lift(back)) as [number, number];
    const [a, b] = [w(r / ROWS), w((r + 1) / ROWS)];
    const f = [new V(STERN - 0.02, y0, -a), new V(STERN - 0.02, y0, a), new V(STERN - 0.02, y1, b), new V(STERN - 0.02, y1, -b)];
    k.face(f, paint(r));
    k.face(f.map((v) => v.clone().add(new V(0.07, 0, 0))).reverse(), oak(0.5, 0.5));
  }
  for (const z of [-1.15, 0, 1.15]) {
    k.box(STERN - 0.05, 1.95, z, 0.05, 0.78, 0.82, { stuff: 'paint', tone: 0.9 });
    for (const [dy, dz] of [[-0.16, -0.18], [-0.16, 0.18], [0.17, -0.18], [0.17, 0.18]] as const) k.box(STERN - 0.08, 1.95 + dy, z + dz, 0.02, 0.28, 0.31, { stuff: 'glass', tone: 0.3, glow: 1 });
  }
  k.box(STERN - 0.07, 2.62, 0, 0.1, 0.12, HALF * 1.62, { stuff: 'brass', tone: 0.3 });
  // Boards upright, and a frame for the door.
  const half = breadth(-WALL, 0.5) - 0.08;
  const n = 20;
  for (let i = 0; i < n; i++) {
    const z = ((i + 0.5) / n * 2 - 1) * half;
    const gap = Math.abs(z - DOOR.z) < DOOR.half;
    const [y0, y1] = [gap ? 2.02 : -0.9, DECK + lift(-WALL) - 0.04];
    k.box(WALL, (y0 + y1) / 2, z, 0.05, y1 - y0, (2 * half) / n - 0.012, oak(0.5 + 0.2 * hash1(i * 5), 0.66));
  }
  for (const s of [-1, 1]) k.box(WALL + 0.03, 0.75, DOOR.z + s * (DOOR.half + 0.06), 0.12, 2.9, 0.12, oak(0.3, 0.7));
  k.box(WALL + 0.03, 2.06, DOOR.z, 0.13, 0.13, DOOR.half * 2 + 0.3, oak(0.3, 0.7));
  // The galley: a stove with a pipe, a shelf of pans, a table and three hammocks.
  k.move(-6.6, 0, -1.45, () => {
    k.box(0, 0.45, 0, 0.72, 0.9, 0.6, { stuff: 'iron', tone: 0.4, sky: 0.5 });
    k.box(0.37, 0.5, 0, 0.02, 0.24, 0.3, { stuff: 'glass', tone: 0.1, glow: 2.4, sky: 0.5 });
    k.lathe([[0.1, 0.9], [0.1, 4.9], [0.19, 4.9], [0.19, 5.02], [0.03, 5.2]], 10, { stuff: 'iron', tone: 0.3 }, { sharp: true });
    k.drum(0.17, 0.9, 1.08, 12, { stuff: 'brass', tone: 0.6, sky: 0.5 });
  });
  k.box(-6.9, 1.5, 1.95, 1.9, 0.04, 0.26, oak(0.6, 0.5));
  for (let i = 0; i < 5; i++) k.move(-7.6 + i * 0.36, 1.52, 1.95, () => k.lathe([[0.001, 0.005], [0.07, 0], [0.09, 0.13], [0.08, 0.13], [0.06, 0.015]], 9, { stuff: i % 2 ? 'brass' : 'iron', sky: 0.5 }));
  k.box(-7.1, 0.72, 0.15, 1.1, 0.05, 0.72, oak(0.72, 0.5));
  for (const [x, z] of [[-7.55, -0.1], [-6.65, -0.1], [-7.55, 0.4], [-6.65, 0.4]] as const) k.box(x, 0.2, z, 0.06, 1.0, 0.06, oak(0.4, 0.5));
  for (const z of [0.95, 1.3]) for (let i = 0; i < 8; i++) {
    const sag = (q: number): number => 2.05 - 0.75 * Math.sin((q / 8) * Math.PI);
    k.face([new V(-7.9 + i * 0.37, sag(i), z - 0.2), new V(-7.9 + i * 0.37, sag(i), z + 0.1), new V(-7.9 + (i + 1) * 0.37, sag(i + 1), z + 0.1), new V(-7.9 + (i + 1) * 0.37, sag(i + 1), z - 0.2)], { stuff: 'cloth', tone: 0.6, sky: 0.5 });
  }
  // Two lanterns over the sand.
  for (const [x, z] of [[-3.6, -1.1], [-5.6, 0.4]] as const) k.move(x, 2.0, z, () => {
    k.beam([0, 0.32, 0], [0, 0.55, 0], 0.01, 0.01, { stuff: 'iron' });
    k.drum(0.075, 0, 0.2, 8, { stuff: 'glass', tone: 0.1, glow: 2.6, sky: 0.5 });
    k.lathe([[0.1, 0.2], [0.03, 0.32]], 8, { stuff: 'brass' });
  });
}

/** What the sea tore off and threw about. */
function litter(k: Kit, sand: (x: number, z: number) => number): void {
  const lie = (x: number, z: number, turn: number, tilt: number, fn: () => void): void => void k.at(new THREE.Matrix4().makeRotationY(turn).multiply(new THREE.Matrix4().makeRotationZ(tilt)).setPosition(x, sand(x, z), z), fn);
  for (let i = 0; i < 26; i++) {
    const a = hash1(i * 3.1) * Math.PI * 2;
    const r = 3.4 + hash1(i * 7.7) * 7.5;
    const [x, z] = [1.2 + Math.cos(a) * r, Math.sin(a) * r * 0.9];
    if (x < 0.6 && Math.abs(z) < HALF + 0.6) continue;
    lie(x, z, hash1(i) * 6.3, (hash1(i * 2.3) - 0.5) * 0.24, () => k.box(0, 0.02, 0, 0.9 + hash1(i * 5) * 1.9, 0.045, 0.2, i % 3 ? oak(0.5 + hash1(i * 9) * 0.3) : paint(i % 11)));
  }
  for (const [x, z, t] of [[2.6, 2.7, 0.3], [-2.2, 4.2, 1.9]] as const) lie(x, z, t, 0.1, () => k.turn('z', Math.PI / 2, () => {
    k.move(0.27, -0.45, 0, () => k.lathe([[0.24, 0], [0.3, 0.45], [0.24, 0.9], [0.001, 0.9]], 14, oak(0.55)));
    for (const y of [-0.25, 0.25]) k.move(0.27, y, 0, () => k.lathe([[0.285, -0.03], [0.292, 0.03]], 14, { stuff: 'iron' }));
  }));
  for (const [x, z] of [[1.4, 1.9], [0.3, -4.6]] as const) for (let i = 0; i < 4; i++) k.move(x, sand(x, z) + 0.03 + i * 0.05, z, () => k.lathe([[0.2, -0.03], [0.27, 0], [0.2, 0.03], [0.14, 0], [0.2, -0.03]], 16, { stuff: 'rope' }));
  // A sail over the rail, torn and bleached.
  const s = -1;
  const sail = (i: number, j: number): THREE.Vector3 => {
    const [u, v] = [i / 9, j / 8];
    const back = 4.6 + u * 2.9;
    const y = RAIL + 0.12 - v * 3.1 + 0.1 * Math.sin(u * 9);
    return new V(-back, y + lift(back), s * (breadth(back, clamp((y - LOW) / (RAIL - LOW))) + 0.06 + v * v * 1.1 + 0.07 * Math.sin(u * 14 + v * 3)));
  };
  for (let i = 0; i < 9; i++) for (let j = 0; j < 8; j++) if (!(j === 7 && i % 3 === 1)) {
    const f = [sail(i, j), sail(i + 1, j), sail(i + 1, j + 1), sail(i, j + 1)];
    k.face(f, { stuff: 'cloth', tone: 0.75 }, i * 0.3);
    k.face([...f].reverse(), { stuff: 'cloth', tone: 0.6, sky: 0.8 }, i * 0.3);
  }
  // Stones for a fire, and three logs to sit by.
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const [x, z] = [CAMP.x + Math.cos(a) * 0.42, CAMP.z + Math.sin(a) * 0.42];
    k.at(new THREE.Matrix4().makeRotationY(a * 3).setPosition(x, sand(x, z) + 0.05, z), () => k.box(0, 0, 0, 0.2, 0.17, 0.15, { stuff: 'stone', tone: 0.3 + hash1(i) * 0.4 }));
  }
  for (const a of [0.3, 1.4, 2.5]) k.move(CAMP.x, sand(CAMP.x, CAMP.z) + 0.1, CAMP.z, () => k.turn('y', a, () => k.beam([-0.3, 0, 0], [0.3, 0.09, 0], 0.09, 0.09, oak(0.1))));
}

/** The fore part, thrown over on her side, with what is left of the bowsprit. */
function bow(): Kit {
  const k = new Kit();
  const long = FORE.x1 - FORE.x0;
  const narrow = (back: number, u: number): number => Math.max(0.03, HALF * 0.92 * (1 - clamp(back / long) ** 2.2) * (0.72 + 0.36 * Math.sin(Math.min(1, 0.1 + u * 1.15) * Math.PI * 0.62)));
  side(k, 1, long - 0.1, narrow);
  side(k, -1, long - 0.1, narrow);
  const planks = 13;
  for (let j = 0; j < planks; j++) {
    const torn = 0.5 + 1.4 * hash1(j * 11 + 5);
    for (let back = torn; back < long - 0.4; back += 1.1) {
      const to = Math.min(long - 0.4, back + 1.1);
      const edge = (q: number, c: number): THREE.Vector3 => new V(-q, DECK + lift(q), (((j + c) / planks) * 2 - 1) * (narrow(q, 0.82) - 0.07));
      k.face([edge(to, 0.03), edge(to, 0.97), edge(back, 0.97), edge(back, 0.03)], oak(0.5 + 0.2 * hash1(j)), back);
      k.face([edge(back, 0.03), edge(back, 0.97), edge(to, 0.97), edge(to, 0.03)].map((v) => v.add(new V(0, -0.05, 0))), oak(0.4, 0.6), back);
    }
  }
  k.beam([-long + 0.1, -0.7, 0], [-long - 0.5, RAIL + 0.55, 0], 0.16, 0.2, oak(0.35));
  k.beam([-long + 1.2, RAIL - 0.1, 0], [-long - 1.5, RAIL + 0.75, 0], 0.17, 0.17, oak(0.7));
  return k;
}

/** The mast from its lower end, which lies at the middle, up through the hole in the deck. */
function spar(): Kit {
  const k = new Kit();
  k.turn('z', -Math.PI / 2, () => k.lathe([[0.001, 0], [0.13, 0.02], [0.135, 2.6], [0.105, 6.6], [0.001, 6.65]], 12, oak(0.82)));
  for (const x of [0.5, 1.5]) k.move(x, 0, 0, () => k.turn('z', -Math.PI / 2, () => k.lathe([[0.139, -0.05], [0.143, 0.05]], 12, { stuff: 'iron' })));
  k.beam([4.4, 0.05, -1.5], [4.7, 0.1, 1.3], 0.09, 0.09, oak(0.7));
  for (const [z, y] of [[-1.3, -1.2], [1.1, -1.4]] as const) k.beam([4.5, 0.05, z * 0.9], [3.2, y, z * 1.25], 0.014, 0.014, { stuff: 'rope' });
  return k;
}

/** Her two halves, the door, the mast, the crates and the fire. */
export class WreckModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  /** Fire and smoke, drawn after solid things. */
  readonly airs = new THREE.Group();
  private readonly after: Part;
  private readonly fore: Part;
  private readonly door: Part;
  private readonly mast: Part;
  private readonly crates: { box: Part; lid: Part; open: number }[];
  private readonly flame = makeFlame();
  private readonly smoke = [...makeSmoke(1, 44), ...makeSmoke(1)];
  private readonly base: THREE.Matrix4;
  private readonly wreck: Wreck;
  private swing = 0;
  private up = 0;

  constructor(wreck: Wreck) {
    this.wreck = wreck;
    const { at } = wreck;
    this.base = new THREE.Matrix4().makeRotationY(at.turn).multiply(new THREE.Matrix4().makeRotationZ(at.pitch)).setPosition(at.x, at.y, at.z);
    const lean = this.base.clone().multiply(new THREE.Matrix4().makeRotationX(LIST));
    const back = this.base.clone().invert();
    const sand = (x: number, z: number): number => {
      const p = wreck.spot(x, z);
      return new V(p.x, p.y, p.z).applyMatrix4(back).y;
    };
    const k = new Kit();
    k.turn('x', LIST, () => {
      side(k, 1, -STERN, breadth);
      side(k, -1, -STERN, breadth);
      decks(k);
      cabin(k);
    });
    litter(k, sand);
    this.after = new Part(k, 'wreck', { twoSided: true });
    this.fore = new Part(bow(), 'bow of the wreck', { twoSided: true });
    const d = new Kit();
    for (let i = 0; i < 6; i++) d.box(0, 0.98, ((i + 0.5) / 6) * DOOR.half * 2, 0.045, 1.98, (DOOR.half * 2) / 6 - 0.01, oak(0.62, 0.7));
    for (const y of [0.35, 1.6]) d.box(0.035, y, DOOR.half, 0.03, 0.12, DOOR.half * 2 - 0.08, oak(0.4, 0.7));
    d.box(0.05, 1.0, DOOR.half * 2 - 0.12, 0.05, 0.16, 0.03, { stuff: 'brass' });
    this.door = new Part(d, 'wreck door', { twoSided: true });
    this.mast = new Part(spar(), 'fallen mast');
    const box = new Kit();
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
      box.box(0, 0.08 + i * 0.14, s * 0.3, 0.8, 0.13, 0.03, oak(0.6 + 0.05 * i));
      box.box(s * 0.39, 0.08 + i * 0.14, 0, 0.03, 0.13, 0.58, oak(0.55 + 0.05 * i));
    }
    for (const a of [-1, 1]) for (const b of [-1, 1]) box.box(a * 0.37, 0.29, b * 0.315, 0.09, 0.58, 0.035, oak(0.35));
    box.box(0, 0.2, 0, 0.76, 0.02, 0.56, { stuff: 'cloth', tone: 0.5, sky: 0.5 });
    const lid = new Kit();
    for (let i = 0; i < 4; i++) lid.box(0, 0.02, -0.24 + i * 0.16, 0.84, 0.035, 0.15, oak(0.68));
    for (const s of [-1, 1]) lid.box(s * 0.28, 0.05, 0, 0.09, 0.03, 0.62, oak(0.4));
    this.crates = CRATES.map(() => ({ box: new Part(box, 'crate'), lid: new Part(lid, 'lid of a crate'), open: 0 }));
    for (const p of [this.after, this.fore, this.door, this.mast, ...this.crates.flatMap((c) => [c.box, c.lid])]) {
      this.group.add(p.mesh);
      this.shadows.add(p.shadow);
    }
    this.after.put(this.base);
    this.fore.put(this.base.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI - 0.2).setPosition(FORE.x0, sand(6.5, FORE.z) - 0.15, FORE.z)).multiply(new THREE.Matrix4().makeRotationX(-0.62)));
    this.lean = lean;
    this.crates.forEach((c, i) => {
      const at2 = CRATES[i]!;
      c.box.put(this.base.clone().multiply(new THREE.Matrix4().makeRotationY(at2.turn).setPosition(at2.x, sand(at2.x, at2.z) - 0.04, at2.z)));
      c.open = wreck.state.crates[i] ? 1 : 0;
    });
    this.swing = this.up = wreck.free ? 1 : 0;
    // From the stove the column stands high enough to be seen from Landing Bay.
    this.smoke[0]!.scale.setScalar(4.5);
    this.airs.add(this.flame, ...this.smoke);
  }
  private readonly lean: THREE.Matrix4;

  update(dt: number, engine: Engine): void {
    const { wreck } = this;
    const eye = engine.camera.position;
    const far = Math.hypot(eye.x - wreck.at.x, eye.z - wreck.at.z);
    const shown = far < 900;
    for (const o of [this.group, this.shadows]) o.visible = shown;
    const move = (x: number, y: number, z: number): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(x, y, z);
    this.up = damp(this.up, wreck.state.spar, 9, dt);
    this.swing = damp(this.swing, wreck.free ? 1 : 0, 2.2, dt);
    // The lower end comes up off the door, and then goes over to the side.
    const u = this.up;
    const low = new V(WALL + 0.24 + 0.25 * u, 0.62 + 1.55 * u, DOOR.z - 0.42 - 1.25 * this.swing);
    const high = new V(-2.1, DECK + 0.1, 0.55);
    const dir = high.clone().sub(low).normalize();
    const side2 = new V(0, 1, 0).cross(dir).normalize();
    this.mast.put(this.lean.clone().multiply(new THREE.Matrix4().makeBasis(dir, dir.clone().cross(side2).negate(), side2).setPosition(low)));
    this.door.put(this.lean.clone().multiply(move(WALL, 0, DOOR.z - DOOR.half)).multiply(new THREE.Matrix4().makeRotationY(-1.9 * this.swing)));
    this.crates.forEach((c, i) => {
      c.open = damp(c.open, wreck.state.crates[i] ? 1 : 0, 5, dt);
      const m = c.box.mesh.matrix.clone();
      c.lid.put(m.multiply(move(0, 0.58 - 0.5 * c.open, -0.33 - 0.06 * c.open)).multiply(new THREE.Matrix4().makeRotationX(-1.25 * c.open)).multiply(move(0, 0, 0.33)));
    });
    const night = G.uNight.value;
    this.after.lit(wreck.free ? 0.15 + 0.3 * night : 0.35 + 0.65 * night);
    const camp = wreck.free && far < 160;
    this.flame.visible = camp;
    const [pipe, fire] = this.smoke as [THREE.Mesh, THREE.Mesh];
    pipe.visible = far < 1300 && !wreck.free;
    fire.visible = wreck.free && far < 500;
    if (pipe.visible) pipe.position.copy(new V(-6.6, 5.1, -1.45).applyMatrix4(this.lean));
    const p = wreck.spot(CAMP.x, CAMP.z);
    fire.position.set(p.x, p.y + 0.6, p.z);
    if (far > 60) return;
    const flicker = 0.88 + 0.12 * Math.sin(G.uTime.value * 9) * Math.sin(G.uTime.value * 5.3 + 1);
    // The mill's lantern cannot be seen from here, so its light serves the wreck.
    if (camp) {
      this.flame.position.set(p.x, p.y + 0.08, p.z);
      (this.flame.material as THREE.ShaderMaterial).uniforms.uBright!.value = 2.4 * (0.8 / engine.post.exposure) ** 0.8;
      engine.lamp(0, p.x, p.y + 0.6, p.z, 12, (5 + 8 * night) * flicker);
    } else {
      const q = new V(-3.6, 1.95, -1.1).applyMatrix4(this.lean);
      engine.lamp(0, q.x, q.y, q.z, 9, (3 + 5 * night) * flicker);
    }
  }
}
