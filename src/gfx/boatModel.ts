import * as THREE from 'three';
import { makeRng } from '../core/noise.ts';
import type { Boat } from '../game/boat.ts';
import { BERTHS, JETTY } from '../world/layout.ts';
import { Part } from './craft.ts';
import { G } from './globals.ts';
import { Kit, type Finish } from './kit.ts';

const V = THREE.Vector3;
const oak = (tone = 0.5): Finish => ({ stuff: 'wood', tone });
const HALF_LONG = 2.6;
const MAST = { x: 0.72, top: 5.4, boom: 1.72 } as const;

/** Clinker-built, bow towards +x, floating with her waterline at y = 0. */
function hull(): Kit {
  const k = new Kit();
  const ribs = 20;
  const strakes = 6;
  const at = (i: number, j: number, side: number, inset: number, lap = 0): THREE.Vector3 => {
    const t = (i / ribs) * 2 - 1;
    const beam = 0.93 * (t > 0 ? 1 - t ** 2.3 : 1 - 0.3 * Math.abs(t) ** 2.4);
    const u = j / strakes;
    const sheer = 0.5 + 0.3 * Math.max(0, t) ** 2 + 0.12 * t * t;
    const rise = u ** 1.5;
    // Each strake overlaps the one below it, and stands a little proud.
    return new V(t * HALF_LONG + (t > 0.8 ? 0.14 * u : 0), -0.4 + 0.16 * Math.max(0, t) ** 3 + (0.4 + sheer) * rise + inset * 0.5,
      side * Math.max(0.012, beam * Math.sin(Math.min(1, 0.12 + u * 1.02) * Math.PI * 0.5) - inset + lap));
  };
  for (const s of [-1, 1]) {
    for (let j = 0; j < strakes; j++) {
      const f: Finish = j === strakes - 1 ? { stuff: 'paint', tone: 0.9 } : j < 2 ? { stuff: 'paint', tone: 0.5 } : { stuff: 'paint', tone: 0.1 };
      for (let i = 0; i < ribs; i++) {
        const out = [at(i, j, s, 0, 0.018), at(i + 1, j, s, 0, 0.018), at(i + 1, j + 1, s, 0), at(i, j + 1, s, 0)];
        k.face(s > 0 ? out : out.reverse(), f, i);
        const inn = [at(i, j, s, 0.03), at(i, j + 1, s, 0.03), at(i + 1, j + 1, s, 0.03), at(i + 1, j, s, 0.03)];
        k.face(s > 0 ? inn : inn.reverse(), { stuff: 'wood', tone: 0.62, sky: 0.8 }, i);
      }
    }
    for (let i = 0; i < ribs; i++) {
      const [a, b] = [at(i, strakes, s, 0.012), at(i + 1, strakes, s, 0.012)];
      k.beam([a.x, a.y, a.z], [b.x, b.y, b.z], 0.075, 0.05, oak(0.55));
      // Ribs show inside.
      if (i % 2 === 0) for (let j = 1; j < strakes; j++) {
        const [p, q] = [at(i, j, s, 0.045), at(i, j + 1, s, 0.045)];
        k.beam([p.x, p.y, p.z], [q.x, q.y, q.z], 0.035, 0.03, { stuff: 'wood', tone: 0.45, sky: 0.8 });
      }
    }
  }
  // Transom, stem, keel, rudder and tiller.
  const stern = (j: number, s: number): THREE.Vector3 => at(0, j, s, 0).add(new V(-0.01, 0, 0));
  for (let j = 0; j < strakes; j++) {
    const c = [stern(j, -1), stern(j, 1), stern(j + 1, 1), stern(j + 1, -1)];
    k.face(c, { stuff: 'paint', tone: j === strakes - 1 ? 0.9 : 0.1 });
    k.face(c.map((v) => v.clone().add(new V(0.04, 0, 0))).reverse(), { stuff: 'wood', tone: 0.6, sky: 0.8 });
  }
  k.beam([HALF_LONG - 0.02, -0.42, 0], [HALF_LONG + 0.16, 0.98, 0], 0.09, 0.11, oak(0.4));
  k.beam([-HALF_LONG, -0.42, 0], [HALF_LONG, -0.38, 0], 0.08, 0.12, oak(0.35));
  k.box(-HALF_LONG - 0.15, -0.02, 0, 0.26, 0.95, 0.035, oak(0.5));
  k.beam([-HALF_LONG - 0.18, 0.52, 0], [-1.98, 0.66, 0], 0.05, 0.05, oak(0.85));
  // Bottom boards, thwarts, and the stern bench you sit on.
  for (let i = -3; i <= 3; i++) k.box(-0.1, -0.13, i * 0.17, 3.7, 0.025, 0.155, { stuff: 'wood', tone: 0.5 + (i & 1) * 0.12, sky: 0.75 });
  for (const [x, w] of [[0.72, 1.66], [-0.55, 1.72]] as const) k.box(x, 0.24, 0, 0.27, 0.04, w, oak(0.7));
  k.box(-2.05, 0.24, 0, 0.75, 0.04, 1.3, oak(0.65));
  // Oars along the side, a coil of rope and a bailer.
  for (const [z, y] of [[0.62, 0.3], [0.7, 0.33]] as const) {
    k.beam([-1.7, y, z], [1.15, y + 0.02, z - 0.1], 0.045, 0.045, oak(0.9));
    k.box(1.4, y + 0.02, z - 0.11, 0.6, 0.02, 0.14, oak(0.9));
  }
  for (let i = 0; i < 3; i++) k.move(1.55, -0.08 + i * 0.045, 0.02, () => k.lathe([[0.15, -0.025], [0.2, 0], [0.15, 0.025], [0.1, 0], [0.15, -0.025]], 14, { stuff: 'rope' }));
  k.move(-1.1, -0.11, -0.45, () => k.lathe([[0.001, 0.01], [0.09, 0], [0.12, 0.2], [0.105, 0.2], [0.08, 0.02]], 10, { stuff: 'iron' }));
  // Mast, shrouds and forestay.
  k.move(MAST.x, 0, 0, () => k.lathe([[0.055, -0.3], [0.055, 1.5], [0.035, MAST.top], [0.001, MAST.top + 0.05]], 9, oak(0.85)));
  for (const s of [-1, 1]) k.beam([MAST.x, MAST.top - 0.35, 0], [MAST.x - 0.4, 0.55, s * 0.9], 0.012, 0.012, { stuff: 'rope' });
  k.beam([MAST.x, MAST.top - 0.35, 0], [HALF_LONG + 0.1, 0.92, 0], 0.012, 0.012, { stuff: 'rope' });
  return k;
}

/** A tan lugsail with its yard and boom, swung about the mast. Aft is -x, and the belly goes towards +z. */
function sail(): Kit {
  const k = new Kit();
  const [n, m] = [8, 8];
  // Corners: tack and clew on the boom, throat and peak on the yard.
  const [tack, clew, peak, throat] = [new V(0.42, 0, 0), new V(-2.75, 0.12, 0), new V(-1.75, 3.75, 0), new V(0.5, 2.5, 0)];
  const at = (i: number, j: number): THREE.Vector3 => {
    const [u, v] = [i / n, j / m];
    const p = tack.clone().lerp(clew, u).lerp(throat.clone().lerp(peak, u), v);
    p.z = 0.52 * Math.sin(Math.PI * Math.min(1, u * 1.05) ** 0.8) * Math.sin(Math.PI * (0.12 + v * 0.8)) * (1 - 0.25 * v);
    return p;
  };
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) k.face([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], { stuff: 'cloth', tone: 0.05 }, i * 0.4);
  k.beam([0.5, -0.03, 0], [-2.85, 0.09, 0], 0.055, 0.055, oak(0.8));
  k.beam([0.62, 2.45, 0], [-1.9, 3.85, 0], 0.05, 0.05, oak(0.8));
  for (let i = 1; i < 6; i++) k.beam([at(i, 3).x, at(i, 3).y, at(i, 3).z - 0.012], [at(i, 3).x + 0.02, at(i, 3).y - 0.22, at(i, 3).z + 0.02], 0.01, 0.01, { stuff: 'rope' });
  return k;
}

/** The same sail lowered and rolled along the boom. */
function furled(): Kit {
  const k = new Kit();
  for (let i = 0; i < 9; i++) {
    const [a, b] = [0.4 - i * 0.35, 0.05 - i * 0.35];
    k.beam([a, 0.1 + 0.02 * (i % 2), 0], [b, 0.12, 0], 0.17 + 0.03 * ((i * 5) % 3), 0.2, { stuff: 'cloth', tone: 0.05 });
    k.box(b + 0.1, 0.11, 0, 0.03, 0.24, 0.22, { stuff: 'rope' });
  }
  k.beam([0.5, -0.03, 0], [-2.85, 0.09, 0], 0.055, 0.055, oak(0.8));
  return k;
}

/** The strip of cloth at the masthead that tells you where the wind blows. */
function pennant(): Kit {
  const k = new Kit();
  for (let i = 0; i < 6; i++) {
    const [a, b] = [i / 6, (i + 1) / 6];
    const p = (t: number, s: number): THREE.Vector3 => new V(t * 0.85, s * 0.09 * (1 - t), 0.06 * Math.sin(t * 7));
    k.face([p(a, -1), p(b, -1), p(b, 1), p(a, 1)], { stuff: 'paint', tone: 0.5 });
  }
  return k;
}

/** The landing stage in the bay, and a bell on a post at each berth. */
export function landing(): Kit {
  const k = new Kit();
  const rng = makeRng(91);
  const { x0, x1, z0, z1, y } = JETTY;
  const mid = (x0 + x1) / 2;
  for (let z = z0; z < z1; z += 0.26) k.box(mid + (rng() - 0.5) * 0.07, y - 0.04, z + 0.13, x1 - x0, 0.08, 0.235, oak(0.42 + rng() * 0.4));
  for (const x of [x0 + 0.25, x1 - 0.25]) k.box(x, y - 0.18, (z0 + z1) / 2, 0.16, 0.2, z1 - z0, oak(0.35));
  for (let z = z0 + 3; z <= z1; z += 4.6) {
    for (const x of [x0 + 0.12, x1 - 0.12]) k.move(x, 0, z, () => k.drum(0.12, -3.4, y + (rng() < 0.55 ? 0.6 : 0.03), 8, oak(0.3)));
    k.beam([x0 + 0.12, y - 0.25, z], [x1 - 0.12, y - 1.6, z], 0.09, 0.09, oak(0.35));
  }
  // A ladder on either side, for whoever falls in.
  for (const x of [x0 - 0.06, x1 + 0.06]) {
    for (const side of [-0.24, 0.24]) k.box(x, -0.35, z1 - 9 + side, 0.07, y * 2 + 1.1, 0.07, oak(0.5));
    for (let h = -1.7; h < y; h += 0.32) k.box(x, h, z1 - 9, 0.05, 0.05, 0.46, oak(0.7));
  }
  for (const b of BERTHS) {
    const foot = b.id === 'landing' ? y : 2.46;
    k.move(b.bell.x, foot, b.bell.z, () => {
      k.box(0, 0.85, 0, 0.12, 1.7, 0.12, oak(0.4));
      k.beam([0, 1.62, 0], [0.42, 1.62, 0], 0.07, 0.08, oak(0.45));
      k.move(0.32, 1.3, 0, () => k.lathe([[0.14, 0], [0.11, 0.05], [0.085, 0.17], [0.05, 0.23], [0.001, 0.25]], 14, { stuff: 'brass' }));
      k.beam([0.32, 1.32, 0], [0.32, 1.02, 0], 0.012, 0.012, { stuff: 'rope' });
    });
  }
  return k;
}

/** The boat on the water. */
export class BoatModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  private readonly hull = new Part(hull(), 'boat hull', { twoSided: true });
  private readonly sail = new Part(sail(), 'sail', { twoSided: true });
  private readonly furled = new Part(furled(), 'furled sail');
  private readonly pennant = new Part(pennant(), 'pennant', { twoSided: true });
  private readonly m = new THREE.Matrix4();
  private readonly pose = new THREE.Matrix4();
  private readonly place = new THREE.Matrix4();
  private readonly euler = new THREE.Euler();

  constructor() {
    for (const p of [this.hull, this.sail, this.furled, this.pennant]) {
      this.group.add(p.mesh);
      this.shadows.add(p.shadow);
    }
  }

  update(boat: Boat, time: number): void {
    const { x, z, turn, aboard } = boat.state;
    // Yaw first, then the bow up, then the lean to starboard.
    this.pose.makeRotationFromEuler(this.euler.set(boat.roll, -turn, boat.pitch, 'YZX')).setPosition(x, boat.y, z);
    this.hull.put(this.pose);
    const swing = Math.tanh(boat.boom * 5);
    const flap = (1 - boat.fill) * 0.05 * Math.sin(time * 9);
    this.place.copy(this.pose).multiply(this.m.makeTranslation(MAST.x, MAST.boom, 0));
    this.place.multiply(this.m.makeRotationY(boat.boom + flap));
    this.furled.put(aboard ? null : this.place);
    if (aboard) this.place.multiply(this.m.makeScale(1, 1, swing * (0.3 + 0.7 * boat.fill) || 0.01));
    this.sail.put(aboard ? this.place : null);
    const wind = G.uWind.value;
    const blows = Math.atan2(wind.y, wind.x) - turn;
    this.place.copy(this.pose).multiply(this.m.makeTranslation(MAST.x, MAST.top - 0.05, 0));
    this.pennant.put(this.place.multiply(this.m.makeRotationY(-blows + 0.12 * Math.sin(time * 6) + 0.06 * Math.sin(time * 14.3))));
    G.uHull.value.set(x, z, Math.cos(turn), Math.sin(turn));
    G.uWake.value = boat.speed;
  }
}
