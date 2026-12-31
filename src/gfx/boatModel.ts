import * as THREE from 'three';
import { makeRng } from '../core/noise.ts';
import type { Boat, BuiltBoat } from '../game/boat.ts';
import { BERTHS, JETTY } from '../world/layout.ts';
import { Part } from './craft.ts';
import { G } from './globals.ts';
import { Kit, type Finish } from './kit.ts';

const V = THREE.Vector3;
const oak = (tone = 0.5): Finish => ({ stuff: 'wood', tone });
interface Lines {
  half: number;
  beam: number;
  /** From the water to the keel, and to the top of the side amidships. */
  deep: number;
  high: number;
  mast: { x: number; top: number; boom: number } | null;
  /** Colours from the paint pot: bottom, sides, and the strake along the top. */
  tones: readonly [number, number, number];
  strakes: number;
}
type Craft = BuiltBoat | 'dinghy';
const LINES: Record<Craft, Lines> = {
  dinghy: { half: 2.6, beam: 0.93, deep: 0.4, high: 0.5, mast: { x: 0.72, top: 5.4, boom: 1.72 }, tones: [0.5, 0.1, 0.9], strakes: 6 },
  skiff: { half: 2.1, beam: 0.78, deep: 0.25, high: 0.4, mast: null, tones: [0.1, 0.9, 0.5], strakes: 5 },
  cutter: { half: 4.3, beam: 1.4, deep: 0.75, high: 0.82, mast: { x: 1.15, top: 9.4, boom: 2.5 }, tones: [0.5, 0.9, 0.1], strakes: 9 },
};

/** The skin of a hull as a surface: `i` runs from stern to bow, `j` from keel to rail. Bow towards +x, afloat at y = 0. */
const RIBS = 20;
function skin(l: Lines): (i: number, j: number, side: number, inset: number, lap?: number) => THREE.Vector3 {
  return (i, j, side, inset, lap = 0) => {
    const t = (i / RIBS) * 2 - 1;
    const beam = l.beam * (t > 0 ? 1 - t ** 2.3 : 1 - 0.3 * Math.abs(t) ** 2.4);
    const u = j / l.strakes;
    const sheer = l.high * (1 + 0.6 * Math.max(0, t) ** 2 + 0.24 * t * t);
    // Each strake overlaps the one below it, and stands a little proud.
    return new V(t * l.half + (t > 0.8 ? 0.054 * l.half * u : 0), -l.deep + 0.4 * l.deep * Math.max(0, t) ** 3 + (l.deep + sheer) * u ** 1.5 + inset * 0.5,
      side * Math.max(0.012, beam * Math.sin(Math.min(1, 0.12 + u * 1.02) * Math.PI * 0.5) - inset + lap));
  };
}

function keel(k: Kit, l: Lines): void {
  const { half: h, deep, high } = l;
  k.beam([h - 0.02, -deep - 0.02, 0], [h + 0.062 * h, high * 1.96, 0], 0.09, 0.11, oak(0.4));
  k.beam([-h, -deep - 0.02, 0], [h, -deep + 0.02, 0], 0.08, 0.12, oak(0.35));
  k.beam([-h, -deep, 0], [-h - 0.02, high * 1.2, 0], 0.08, 0.1, oak(0.4));
}

function frames(k: Kit, l: Lines): void {
  const at = skin(l);
  for (const s of [-1, 1]) for (let i = 0; i < RIBS; i += 2) for (let j = 0; j < l.strakes; j++) {
    const [p, q] = [at(i, j, s, 0.045), at(i, j + 1, s, 0.045)];
    k.beam([p.x, p.y, p.z], [q.x, q.y, q.z], 0.035, 0.03 + 0.008 * l.half, { stuff: 'wood', tone: 0.45, sky: 0.8 });
  }
}

function planks(k: Kit, l: Lines): void {
  const at = skin(l);
  const n = l.strakes;
  const paint = (j: number): Finish => ({ stuff: 'paint', tone: l.tones[j === n - 1 ? 2 : j < n * 0.34 ? 0 : 1] });
  for (const s of [-1, 1]) {
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < RIBS; i++) {
        const out = [at(i, j, s, 0, 0.018), at(i + 1, j, s, 0, 0.018), at(i + 1, j + 1, s, 0), at(i, j + 1, s, 0)];
        k.face(s > 0 ? out : out.reverse(), paint(j), i);
        const inn = [at(i, j, s, 0.03), at(i, j + 1, s, 0.03), at(i + 1, j + 1, s, 0.03), at(i + 1, j, s, 0.03)];
        k.face(s > 0 ? inn : inn.reverse(), { stuff: 'wood', tone: 0.62, sky: 0.8 }, i);
      }
    }
    for (let i = 0; i < RIBS; i++) {
      const [a, b] = [at(i, n, s, 0.012), at(i + 1, n, s, 0.012)];
      k.beam([a.x, a.y, a.z], [b.x, b.y, b.z], 0.075, 0.05, oak(0.55));
    }
  }
  // Along the keel the two sides are joined, inside and out.
  for (let i = 0; i < RIBS; i++) {
    const f = [at(i, 0, -1, 0, 0.018), at(i + 1, 0, -1, 0, 0.018), at(i + 1, 0, 1, 0, 0.018), at(i, 0, 1, 0, 0.018)];
    k.face(f, paint(0), i);
    k.face(f.map((v) => v.clone().add(new V(0, 0.03, 0))).reverse(), { stuff: 'wood', tone: 0.5, sky: 0.7 }, i);
  }
  // The transom closes her stern.
  const stern = (j: number, s: number): THREE.Vector3 => at(0, j, s, 0).add(new V(-0.01, 0, 0));
  for (let j = 0; j < n; j++) {
    const c = [stern(j, -1), stern(j, 1), stern(j + 1, 1), stern(j + 1, -1)];
    k.face(c, { stuff: 'paint', tone: j === n - 1 ? l.tones[2] : l.tones[1] });
    k.face(c.map((v) => v.clone().add(new V(0.04, 0, 0))).reverse(), { stuff: 'wood', tone: 0.6, sky: 0.8 });
  }
}

function rudder(k: Kit, l: Lines, tiller: number): void {
  const { half: h, deep, high } = l;
  k.box(-h - 0.15, (high - deep) / 2 - 0.05, 0, 0.26, deep + high + 0.05, 0.035, oak(0.5));
  k.beam([-h - 0.18, high * 1.04, 0], [-h + tiller, high * 1.32, 0], 0.05, 0.05, oak(0.85));
}

/** Oars along the side, a coil of rope and a bailer. */
function gear(k: Kit): void {
  for (const [z, y] of [[0.62, 0.3], [0.7, 0.33]] as const) {
    k.beam([-1.7, y, z], [1.15, y + 0.02, z - 0.1], 0.045, 0.045, oak(0.9));
    k.box(1.4, y + 0.02, z - 0.11, 0.6, 0.02, 0.14, oak(0.9));
  }
  coil(k, 1.55, -0.08, 0.02);
  k.move(-1.1, -0.11, -0.45, () => k.lathe([[0.001, 0.01], [0.09, 0], [0.12, 0.2], [0.105, 0.2], [0.08, 0.02]], 10, { stuff: 'iron' }));
}
const coil = (k: Kit, x: number, y: number, z: number): void => {
  for (let i = 0; i < 3; i++) k.move(x, y + i * 0.045, z, () => k.lathe([[0.15, -0.025], [0.2, 0], [0.15, 0.025], [0.1, 0], [0.15, -0.025]], 14, { stuff: 'rope' }));
};

function mast(k: Kit, l: Lines): void {
  const m = l.mast!;
  const r = 0.021 * l.half;
  k.move(m.x, 0, 0, () => k.lathe([[r, -l.deep * 0.75], [r, m.boom], [r * 0.64, m.top], [0.001, m.top + 0.05]], 10, oak(0.85)));
  const wide = l.beam * 0.97;
  for (const s of [-1, 1]) for (const back of l.half > 3 ? [0.3, 0.9] : [0.4]) k.beam([m.x, m.top * 0.935, 0], [m.x - back, l.high * 1.08, s * wide], 0.012, 0.012, { stuff: 'rope' });
  k.beam([m.x, m.top * 0.935, 0], [l.half + 0.1, l.high * 1.84, 0], 0.012, 0.012, { stuff: 'rope' });
}

/** Boards from side to side, bow of the cutter to the mast, and a low cabin behind it. */
function deck(k: Kit, l: Lines): void {
  const at = skin(l);
  const top = l.strakes - 0.55;
  // The deck follows the side of the hull.
  for (let i = 9; i < RIBS; i++) {
    const [a, b, c, d] = [at(i, top, -1, 0.05), at(i, top, 1, 0.05), at(i + 1, top, 1, 0.05), at(i + 1, top, -1, 0.05)];
    k.face([a, b, c, d], { stuff: 'wood', tone: 0.72 }, i);
  }
  // Side decks, narrower, run aft to the stern.
  for (const s of [-1, 1]) for (let i = 1; i < 9; i++) {
    const [a, b] = [at(i, top, s, 0.05), at(i + 1, top, s, 0.05)];
    const [c, d] = [b.clone(), a.clone()];
    c.z *= 0.72;
    d.z *= 0.72;
    const f = [d, a, b, c];
    k.face(s > 0 ? f : f.reverse(), { stuff: 'wood', tone: 0.7 }, i);
    for (const [p, q] of [[c, d]] as const) {
      const w = [q, p, p.clone().setY(0.02), q.clone().setY(0.02)];
      k.face(s > 0 ? w : w.reverse(), { stuff: 'wood', tone: 0.55, sky: 0.7 }, i);
    }
  }
  const [y, h] = [l.high * 0.86, 0.44];
  const [x0, x1, w] = [-1.35, 0.72, 0.8];
  for (const s of [-1, 1]) {
    k.box((x0 + x1) / 2, y + h / 2, s * w, x1 - x0, h, 0.05, { stuff: 'paint', tone: 0.9 });
    for (const x of [-0.95, -0.3, 0.35]) k.at(new THREE.Matrix4().makeRotationX((s * Math.PI) / 2).setPosition(x, y + h * 0.55, s * (w + 0.026)), () => {
      k.lathe([[0.1, 0], [0.13, 0.012], [0.1, 0.022]], 16, { stuff: 'brass' });
      k.lathe([[0.001, 0.008], [0.1, 0.008]].reverse() as [number, number][], 16, { stuff: 'glass', tone: 0.2 });
    });
  }
  k.box(x1, y + h / 2, 0, 0.05, h, w * 2, { stuff: 'paint', tone: 0.9 });
  // The wall towards the well goes down to its floor, with a pair of small doors in it.
  const wall = y + h - 0.02;
  k.box(x0, wall / 2 + 0.02, 0, 0.05, wall - 0.02, l.beam * 1.5, { stuff: 'paint', tone: 0.9 });
  for (const s of [-1, 1]) {
    k.box(x0 - 0.035, wall / 2 + 0.05, s * 0.17, 0.03, wall - 0.16, 0.325, oak(0.78));
    k.box(x0 - 0.06, wall / 2 + 0.12, s * 0.05, 0.03, 0.12, 0.025, { stuff: 'brass' });
  }
  // The cabin top is a little round, and has a hatch.
  const n = 6;
  for (let i = 0; i < n; i++) {
    const p = (q: number): readonly [number, number] => [(q / n) * 2 - 1, 0.1 * (1 - ((q / n) * 2 - 1) ** 2)];
    const [[za, ya], [zb, yb]] = [p(i), p(i + 1)];
    const f = (x: number, z: number, up: number): THREE.Vector3 => new V(x, y + h + up, z * (w + 0.06));
    k.face([f(x0 - 0.07, za, ya), f(x0 - 0.07, zb, yb), f(x1 + 0.07, zb, yb), f(x1 + 0.07, za, ya)], { stuff: 'wood', tone: 0.66 }, i);
    for (const x of [x0 - 0.07, x1 + 0.07]) k.beam([x, y + h + ya - 0.02, za * (w + 0.06)], [x, y + h + yb - 0.02, zb * (w + 0.06)], 0.05, 0.05, oak(0.5));
  }
  k.box(x0 + 0.35, y + h + 0.12, 0, 0.72, 0.06, 0.66, oak(0.8));
  // The floor of the well that you steer from, with benches round it.
  for (let i = -5; i <= 5; i++) k.box(-2.75, 0.02, i * 0.18, 2.9, 0.03, 0.165, { stuff: 'wood', tone: 0.5 + (i & 1) * 0.12, sky: 0.8 });
  for (const s of [-1, 1]) k.box(-2.45, 0.42, s * 0.84, 2.1, 0.05, 0.42, oak(0.7));
  k.box(-3.75, 0.42, 0, 0.5, 0.05, 1.7, oak(0.68));
}

/** The pieces a boat is made of, in the order in which they go up. */
export function boatPiece(k: Kit, kind: Craft, id: string): void {
  const l = LINES[kind];
  if (id === 'keel') keel(k, l);
  else if (id === 'ribs') frames(k, l);
  else if (id === 'planks') planks(k, l);
  else if (id === 'deck') deck(k, l);
  else if (id === 'mast') mast(k, l);
  else if (kind === 'skiff') {
    for (let i = -2; i <= 2; i++) k.box(-0.25, -0.08, i * 0.19, Math.abs(i) > 1 ? 1.7 : 2.4, 0.025, 0.175, { stuff: 'wood', tone: 0.5 + (i & 1) * 0.12, sky: 0.75 });
    for (const [x, w] of [[1.05, 1.08], [-0.35, 1.44]] as const) k.box(x, 0.19, 0, 0.27, 0.04, w, oak(0.7));
    k.box(-1.6, 0.19, 0, 0.6, 0.04, 1.08, oak(0.65));
    coil(k, 1.45, -0.02, 0);
    for (const s of [-1, 1]) for (const dx of [-0.05, 0.05]) k.box(0.12 + dx, 0.47, s * 0.76, 0.025, 0.14, 0.025, oak(0.4));
  } else if (kind === 'dinghy') {
    rudder(k, l, 0.62);
    // Bottom boards, thwarts, and the stern bench you sit on.
    for (let i = -3; i <= 3; i++) k.box(-0.1, -0.13, i * 0.17, 3.7, 0.025, 0.155, { stuff: 'wood', tone: 0.5 + (i & 1) * 0.12, sky: 0.75 });
    for (const [x, w] of [[0.72, 1.66], [-0.55, 1.72]] as const) k.box(x, 0.24, 0, 0.27, 0.04, w, oak(0.7));
    k.box(-2.05, 0.24, 0, 0.75, 0.04, 1.3, oak(0.65));
    gear(k);
    mast(k, l);
  } else {
    rudder(k, l, 1.15);
    // A bowsprit with its stay, coils of rope, and the headsail rolled up along the rail.
    k.beam([l.half - 0.9, l.high * 1.5, 0], [l.half + 1.15, l.high * 2.15, 0], 0.1, 0.1, oak(0.8));
    k.beam([l.half + 1.1, l.high * 2.13, 0], [l.half + 0.1, -0.1, 0], 0.012, 0.012, { stuff: 'rope' });
    coil(k, 2.6, l.high * 1.02, 0.35);
    coil(k, 2.2, l.high * 0.99, -0.45);
  }
}
/** One oar, its handle at the middle and its blade towards +z. */
function oar(): Kit {
  const k = new Kit();
  k.beam([0, 0, -0.62], [0, 0, 1.45], 0.045, 0.045, oak(0.9));
  k.box(0, 0, 1.72, 0.15, 0.022, 0.6, oak(0.95));
  return k;
}

/** The cutter's headsail, from the end of the bowsprit to the mast. */
function jib(l: Lines): Kit {
  const k = new Kit();
  const m = l.mast!;
  const [tack, clew, head] = [new V(l.half + 1.05, l.high * 2.2, 0), new V(m.x + 0.45, m.boom + 0.1, 0), new V(m.x + 0.12, m.top * 0.9, 0)];
  const at = (i: number, j: number): THREE.Vector3 => {
    const [u, v] = [i / 7, j / 7];
    const p = tack.clone().lerp(clew, u).lerp(head, v);
    p.z = 0.55 * Math.sin(Math.PI * u) * (1 - v) * Math.min(1, v * 4 + 0.4);
    return p;
  };
  for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) k.face([at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)], { stuff: 'cloth', tone: 0.7 }, i * 0.4);
  return k;
}

const whole = (kind: Craft): Kit => {
  const k = new Kit();
  for (const id of ['keel', 'ribs', 'planks', ...(kind === 'cutter' ? ['deck', 'mast'] : []), 'fit']) boatPiece(k, kind, id);
  return k;
};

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

/** One boat on the water. */
export class BoatModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  private readonly lines: Lines;
  private readonly hull: Part;
  private readonly rig: { sail: Part; furled: Part; pennant: Part; jib: Part | null; size: number } | null = null;
  private readonly oars: readonly Part[] = [];
  private readonly m = new THREE.Matrix4();
  readonly pose = new THREE.Matrix4();
  private readonly place = new THREE.Matrix4();
  private readonly euler = new THREE.Euler();
  /** Her width where the water meets her, as a part of the whole. */
  private readonly girth: number;
  private stroke = 0;
  private last = 0;

  constructor(boat: Boat) {
    const kind = boat.state.kind ?? 'dinghy';
    const l = this.lines = LINES[kind];
    this.hull = new Part(whole(kind), 'boat hull', { twoSided: true });
    this.girth = Math.sin((0.12 + 1.02 * (l.deep / (l.deep + l.high)) ** (2 / 3)) * Math.PI * 0.5) + 0.02;
    const parts = [this.hull];
    if (l.mast) {
      this.rig = {
        sail: new Part(sail(), 'sail', { twoSided: true }), furled: new Part(furled(), 'furled sail'), pennant: new Part(pennant(), 'pennant', { twoSided: true }),
        jib: kind === 'cutter' ? new Part(jib(l), 'jib', { twoSided: true }) : null, size: kind === 'cutter' ? 1.72 : 1,
      };
      parts.push(this.rig.sail, this.rig.furled, this.rig.pennant, ...(this.rig.jib ? [this.rig.jib] : []));
    } else parts.push(...(this.oars = [new Part(oar(), 'oar'), new Part(oar(), 'oar')]));
    for (const p of parts) {
      this.group.add(p.mesh);
      this.shadows.add(p.shadow);
    }
  }

  /** `i` is her place in the list of hulls that the sea keeps out of. */
  update(boat: Boat, time: number, i: number): void {
    const { x, z, turn, aboard } = boat.state;
    // Yaw first, then the bow up, then the lean to starboard.
    this.pose.makeRotationFromEuler(this.euler.set(boat.roll, -turn, boat.pitch, 'YZX')).setPosition(x, boat.y, z);
    this.hull.put(this.pose);
    if (this.rig) this.set(boat, time, turn, aboard);
    else this.pull(boat, time);
    (G.uHulls.value as THREE.Vector4[])[i]!.set(x, z, Math.cos(turn), Math.sin(turn));
    (G.uHullSize.value as THREE.Vector2[])[i]!.set(this.lines.half * 0.985, this.lines.beam * this.girth);
  }

  private set(boat: Boat, time: number, turn: number, aboard: boolean): void {
    const { sail, furled, pennant, jib, size } = this.rig!;
    const mast = this.lines.mast!;
    const swing = Math.tanh(boat.boom * 5);
    const flap = (1 - boat.fill) * 0.05 * Math.sin(time * 9);
    this.place.copy(this.pose).multiply(this.m.makeTranslation(mast.x, mast.boom, 0));
    this.place.multiply(this.m.makeRotationY(boat.boom * (size > 1 ? 0.85 : 1) + flap)).multiply(this.m.makeScale(size, size, size));
    furled.put(aboard ? null : this.place);
    if (aboard) this.place.multiply(this.m.makeScale(1, 1, swing * (0.3 + 0.7 * boat.fill) || 0.01));
    sail.put(aboard ? this.place : null);
    jib?.put(aboard ? this.place.copy(this.pose).multiply(this.m.makeScale(1, 1, swing * (0.35 + 0.65 * boat.fill) || 0.01)) : null);
    const wind = G.uWind.value;
    const blows = Math.atan2(wind.y, wind.x) - turn;
    this.place.copy(this.pose).multiply(this.m.makeTranslation(mast.x, mast.top - 0.05, 0));
    pennant.put(this.place.multiply(this.m.makeRotationY(-blows + 0.12 * Math.sin(time * 6) + 0.06 * Math.sin(time * 14.3))));
  }

  /** The blades go aft through the water and forward through the air while she is rowed, and lie along her sides when nobody rows. */
  private pull(boat: Boat, time: number): void {
    const dt = Math.min(0.1, Math.max(0, time - this.last));
    this.last = time;
    const at = boat.state.aboard;
    if (at && boat.rowing) this.stroke += dt * 4.2;
    const [swing, dip] = boat.rowing ? [Math.cos(this.stroke) * 0.55, Math.sin(this.stroke) * 0.15] : [0.12, -0.13];
    this.oars.forEach((o, i) => {
      const s = i ? 1 : -1;
      this.place.copy(this.pose);
      if (at) this.place.multiply(this.m.makeTranslation(0.12, 0.47, s * 0.76)).multiply(this.m.makeRotationFromEuler(this.euler.set(0.2 + dip, s > 0 ? swing : Math.PI - swing, 0, 'YXZ')));
      else this.place.multiply(this.m.makeTranslation(-0.3, 0.24, s * 0.42)).multiply(this.m.makeRotationY(Math.PI / 2));
      o.put(this.place);
    });
  }
}
