import * as THREE from 'three';
import { clamp, damp } from '../core/math.ts';
import { makeRng } from '../core/noise.ts';
import { comforts, DONE, HAS, HOUSE, inward, KINDS, outward, PIECES, plan, PLANS, roofed, TOIL, within, type HomeState, type Pegged } from '../game/homes.ts';
import type { Homestead } from '../game/homestead.ts';
import type { Ground } from '../world/terrain.ts';
import { Copies, Part } from './craft.ts';
import type { Engine } from './engine.ts';
import { G, makeMaterial } from './globals.ts';
import { HallModel } from './hallModel.ts';
import { Kit, type Finish } from './kit.ts';
import { heap, log, ropePost } from './woodsModel.ts';

const { w: W, d: D, tall: H, ridge: R, eaves: E, door: DOOR, window: WIN, steps: STEPS, hearth: HEARTH, bed: BED } = HOUSE;
const ROPE: Finish = { stuff: 'rope' };
/** Where the slope of the roof is over some z. */
const slope = (z: number): number => R - ((R - H) / D) * Math.abs(z);

export interface Hole { a: number; b: number; y0: number; y1: number }

/** A wall of upright boards along one axis, with holes left in it, dark inside once there is a roof. */
export function boards(
  k: Kit, along: 'x' | 'z', from: number, to: number, at: number, out: number, y0: number, top: (v: number) => number,
  holes: readonly Hole[], sky: number, seed: number,
): void {
  const rng = makeRng(seed);
  const n = Math.round((to - from) / 0.215);
  const wide = (to - from) / n;
  for (let i = 0; i < n; i++) {
    const v = from + (i + 0.5) * wide;
    const spans: [number, number][] = [[y0, top(v)]];
    for (const h of holes) {
      if (v < h.a || v > h.b) continue;
      const [lo, hi] = spans.pop()!;
      if (h.y0 > lo) spans.push([lo, h.y0]);
      if (h.y1 < hi) spans.push([h.y1, hi]);
    }
    for (const [lo, hi] of spans) {
      if (hi - lo < 0.02) continue;
      const mid = (lo + hi) / 2;
      const long = hi - lo;
      const gap = wide - 0.012;
      const tone = 0.5 + rng() * 0.3;
      const push = rng() * 0.012;
      const outer = at + out * (0.045 + push);
      const inner = at - out * 0.03;
      if (along === 'x') {
        k.box(v, mid, outer, gap, long, 0.035, { stuff: 'wood', tone });
        k.box(v, mid, inner, wide, long, 0.03, { stuff: 'wood', tone: tone + 0.12, sky });
      } else {
        k.box(outer, mid, v, 0.035, long, gap, { stuff: 'wood', tone });
        k.box(inner, mid, v, 0.03, long, wide, { stuff: 'wood', tone: tone + 0.12, sky });
      }
    }
  }
}

/** A few turns of rope round a joint. */
function lashing(k: Kit, x: number, y: number, z: number, r = 0.15): void {
  for (let i = 0; i < 5; i++) {
    k.move(x, y - 0.075 + i * 0.03, z, () => k.turn('y', i * 0.7, () => k.lathe([[r - 0.012, 0], [r + 0.012, 0.015], [r - 0.012, 0.03]], 8, ROPE)));
  }
}

const timber = (tone: number, sky = 1): Finish => ({ stuff: 'wood', tone, sky });

/** One half of the roof with its half of both gables; `s` is the side of z it covers. */
function roofHalf(k: Kit, s: 1 | -1, sky: number): void {
  const V = THREE.Vector3;
  const out = W + 0.35;
  const eave = D + E;
  const at = (x: number, z: number, lift: number): THREE.Vector3 => new V(x, slope(z) + lift, s * z);
  // Rows of split shingles, each lying over the next.
  const rows = 11;
  const rng = makeRng(s > 0 ? 71 : 73);
  for (let i = 0; i < rows; i++) {
    const z0 = (eave * (rows - i)) / rows;
    const z1 = (eave * (rows - i - 1)) / rows - 0.05;
    const c = [at(-out, z0, 0.15), at(out, z0, 0.15), at(out, Math.max(-0.02, z1), 0.095), at(-out, Math.max(-0.02, z1), 0.095)];
    k.face(s > 0 ? c : c.reverse(), { stuff: 'shingle', tone: 0.4 + rng() * 0.2 }, i * 2.3 + (s > 0 ? 0 : 5));
    const lip = [at(-out, z0, 0.095), at(out, z0, 0.095), at(out, z0, 0.15), at(-out, z0, 0.15)];
    k.face(s > 0 ? lip : lip.reverse(), timber(0.3));
  }
  // Boards underneath, seen from the room.
  const under = [at(-out, 0, 0.09), at(out, 0, 0.09), at(out, eave, 0.09), at(-out, eave, 0.09)];
  k.face(s > 0 ? under : under.reverse(), timber(0.75, sky));
  for (const x of [-out, out]) {
    k.beam([x, slope(0) + 0.06, 0], [x, slope(eave) + 0.06, s * eave], 0.045, 0.2, timber(0.42));
  }
  for (const x of [-1, 1]) boards(k, 'z', s > 0 ? 0 : -D, s > 0 ? D : 0, x * (W - 0.06), x, H - 0.05, (z) => slope(z) + 0.05, [], sky, 40 + x + s * 2);
}

/** Four posts, a straw mattress, two pillows and a red blanket. */
export function bedAt(k: Kit, bx: number, bz: number, sky: number): void {
  const [hw, hd] = [BED.w, BED.d];
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(bx + a * (hw - 0.02), b < 0 ? 0.45 : 0.32, bz + b * (hd - 0.04), 0.08, b < 0 ? 0.9 : 0.64, 0.08, timber(0.45, sky));
  k.box(bx, 0.3, bz, hw * 2 - 0.04, 0.12, hd * 2 - 0.06, timber(0.6, sky));
  k.box(bx, 0.68, bz - hd + 0.04, hw * 2 - 0.06, 0.34, 0.045, timber(0.6, sky));
  const soft = (y: number, z0: number, z1: number, wide: number, high: number, tone: number, dx = 0): void => {
    k.move(bx + dx, y, 0, () => k.turn('x', Math.PI / 2, () => {
      const half = wide / 2;
      const p: [number, number][] = [];
      for (let i = 0; i <= 8; i++) p.push([half * Math.cos((i / 8) * Math.PI), high * Math.sin((i / 8) * Math.PI) ** 0.45]);
      const V = THREE.Vector3;
      for (let i = 0; i < 8; i++) {
        const [a, b] = [p[i]!, p[i + 1]!];
        k.face([new V(a[0], z0, -a[1]), new V(b[0], z0, -b[1]), new V(b[0], z1, -b[1]), new V(a[0], z1, -a[1])], { stuff: 'cloth', tone, sky }, i * 0.2);
      }
      for (const [zz, flip] of [[z0, false], [z1, true]] as const) {
        for (let i = 0; i < 4; i++) {
          const q = [p[i]!, p[i + 1]!, p[7 - i]!, p[8 - i]!].map(([a, b]) => new V(a, zz, -b));
          k.face(flip ? q.reverse() : q, { stuff: 'cloth', tone, sky });
        }
      }
    }));
  };
  soft(0.35, bz - hd + 0.06, bz + hd - 0.04, hw * 2 - 0.06, BED.tall - 0.35, 0.6);
  soft(0.37, bz - 0.35, bz + hd - 0.01, hw * 2 + 0.02, 0.2, 0.05);
  for (const side of [-1, 1]) soft(0.48, bz - hd + 0.1, bz - hd + 0.46, 0.58, 0.13, 0.9, side * 0.37);
}

function hearthAndBed(k: Kit, sky: number): void {
  const rng = makeRng(29);
  const rock = (inside: boolean): Finish => ({ stuff: 'stone', tone: 0.4 + rng() * 0.45, sky: inside ? sky : 1 });
  const { x, z } = HEARTH;
  // Rough courses round a fire place, and a stack that goes out through the roof.
  const course = (y: number, x0: number, x1: number, half: number, inside: boolean, hole: number): void => {
    for (let c = -half; c < half - 0.05; c += 0.3) {
      if (Math.abs(c + 0.15) < hole) continue;
      const deep = x1 - x0;
      k.box((x0 + x1) / 2 + (rng() - 0.5) * 0.03, y, z + c + 0.15, deep + rng() * 0.03, 0.215, 0.285 + rng() * 0.02, rock(inside));
    }
  };
  for (let i = 0; i < 12; i++) course(0.11 + i * 0.22, x - 0.4 + i * 0.012, W - 0.1, i < 5 ? 0.75 : 0.62, true, i < 4 ? 0.36 : 0);
  k.box(x - 0.05, 0.03, z, 1.15, 0.07, 1.5, rock(true));
  k.box(x + 0.5, 0.5, z, 0.1, 1.0, 0.8, { stuff: 'stone', tone: 0.05, sky: 0.3 });
  k.box(x - 0.36, 1.22, z, 0.3, 0.1, 1.7, timber(0.4, sky));
  for (let i = 0; i < 12; i++) course(2.6 + i * 0.22, x + 0.1, x + 0.62, 0.38, i < 3, 0);
  k.box(x + 0.36, 5.22, z, 0.72, 0.09, 0.96, rock(false));
  for (let i = 0; i < 3; i++) k.move(x + 0.06, 0.13 + (i === 2 ? 0.11 : 0), z + (i - 1) * 0.13 * (i === 2 ? 0 : 1), () => k.turn('y', Math.PI / 2 + (i - 1) * 0.4, () => log(k, 0.52, 0.055, 0.2)));
  k.box(x + 0.02, 0.085, z, 0.4, 0.04, 0.5, { stuff: 'glass', sky: 0.7, glow: 2 });
  // A pot, two jars and a lantern on the shelf.
  k.move(x - 0.38, 1.27, z - 0.5, () => k.lathe([[0.001, 0], [0.07, 0], [0.095, 0.08], [0.06, 0.16], [0.07, 0.19]], 12, { stuff: 'limewash', tone: 0.4, sky }));
  k.move(x - 0.38, 1.27, z - 0.25, () => k.lathe([[0.001, 0], [0.05, 0], [0.065, 0.09], [0.045, 0.14]], 12, { stuff: 'paint', tone: 0.1, sky }));
  k.move(x - 0.38, 1.27, z + 0.45, () => k.lathe([[0.001, 0], [0.06, 0], [0.09, 0.05], [0.09, 0.12], [0.075, 0.13]], 12, { stuff: 'brass', tone: 0.5, sky }));

  bedAt(k, BED.x, BED.z, sky);
  // A stool, a rug before the fire, and an oar over the bed, because this is an island.
  k.move(HOUSE.stool.x, 0, HOUSE.stool.z, () => {
    k.move(0, 0.42, 0, () => k.drum(0.19, 0, 0.05, 14, timber(0.75, sky)));
    for (let i = 0; i < 3; i++) k.turn('y', i * 2.09, () => k.beam([0.09, 0.43, 0], [0.18, 0, 0], 0.035, 0.035, timber(0.5, sky)));
  });
  k.box(1.25, 0.012, -0.35, 0.95, 0.02, 1.5, { stuff: 'cloth', tone: 0.05, sky });
  k.box(1.25, 0.017, -0.35, 0.7, 0.02, 1.2, { stuff: 'cloth', tone: 0.6, sky });
  k.beam([-2.9, 1.55, -D + 0.22], [-1.0, 1.75, -D + 0.22], 0.045, 0.045, timber(0.9, sky));
  k.box(-0.82, 1.77, -D + 0.22, 0.5, 0.15, 0.025, timber(0.9, sky));
}

/** Builds one piece. `sky` is how light it is inside by now. */
function piece(k: Kit, id: string, sky: number, cuts: NonNullable<HomeState['cuts']> = []): void {
  const rng = makeRng(id.length * 31 + id.charCodeAt(0));
  const hole: Hole[] = [{ a: DOOR.x - DOOR.half, b: DOOR.x + DOOR.half, y0: -1, y1: DOOR.tall }, { a: WIN.x - WIN.half, b: WIN.x + WIN.half, y0: WIN.y0, y1: WIN.y1 }];
  const back: Hole[] = [{ a: 0.35 - 0.4, b: 0.35 + 0.4, y0: 1.05, y1: 1.7 }];
  const wall = (): number => H;
  // Doorways to what has been built on.
  const cut = (way: number): Hole[] => cuts.filter((c) => c.way === way).map((c) => ({ a: (way === 0 ? c.x : c.z) - DOOR.half, b: (way === 0 ? c.x : c.z) + DOOR.half, y0: -1, y1: DOOR.tall }));
  if (id === 'sills') {
    for (const z of [-D + 0.1, 0, D - 0.1]) k.box(0, -0.13, z, W * 2 + 0.16, 0.2, 0.2, timber(0.35));
    for (const x of [-W + 0.1, W - 0.1]) k.box(x, -0.14, 0, 0.2, 0.2, D * 2 + 0.16, timber(0.38));
    // Stones under the corners and the middle carry it over uneven ground.
    for (const x of [-W + 0.15, 0, W - 0.15]) for (const z of [-D + 0.15, D - 0.15]) {
      for (let y = -0.32; y > -2.2; y -= 0.24) k.box(x + (rng() - 0.5) * 0.06, y, z + (rng() - 0.5) * 0.06, 0.42 + rng() * 0.08, 0.25, 0.42 + rng() * 0.08, { stuff: 'stone', tone: 0.4 + rng() * 0.4 });
    }
  } else if (id === 'floor') {
    const n = 22;
    for (let i = 0; i < n; i++) k.box(0, -0.018 + rng() * 0.003, -D + ((i + 0.5) * 2 * D) / n, W * 2, 0.045, (2 * D) / n - 0.001, timber(0.62 + rng() * 0.25, sky));
    k.box(0, -0.03, D + 0.02, W * 2 + 0.05, 0.09, 0.05, timber(0.45));
    // Treads run on into the ground as far as anybody could need them.
    for (let i = 0; i < STEPS.count; i++) k.box(DOOR.x, -(i + 1) * STEPS.rise + STEPS.rise * 0.45, D + (i + 0.5) * STEPS.run, STEPS.half * 2, 0.07, STEPS.run + 0.05, timber(0.55 + rng() * 0.2));
    for (const s of [-1, 1]) k.beam([DOOR.x + s * (STEPS.half - 0.03), -0.12, D + 0.02], [DOOR.x + s * (STEPS.half - 0.03), -STEPS.count * STEPS.rise - 0.12, D + STEPS.count * STEPS.run + 0.02], 0.06, 0.18, timber(0.4));
  } else if (id === 'back-posts' || id === 'front-posts') {
    const z = id === 'back-posts' ? -D + 0.1 : D - 0.1;
    for (const x of [-W + 0.1, W - 0.1]) {
      k.box(x, H / 2, z, 0.2, H, 0.2, timber(0.42));
      lashing(k, x, 0.12, z);
      // A brace keeps each post upright until the walls are on.
      k.beam([x, 1.5, z], [x - Math.sign(x) * 0.95, 0.02, z], 0.07, 0.07, timber(0.55, sky));
    }
  } else if (id === 'plates') {
    for (const z of [-D + 0.1, D - 0.1]) k.box(0, H - 0.08, z, W * 2 + 0.24, 0.18, 0.18, timber(0.4, Math.max(sky, 0.7)));
    for (const x of [-W + 0.1, 0, W - 0.1]) k.box(x, H + 0.04, 0, 0.16, 0.16, D * 2 + 0.1, timber(0.44, sky));
    for (const x of [-W + 0.1, W - 0.1]) for (const z of [-D + 0.1, D - 0.1]) lashing(k, x, H - 0.24, z);
  } else if (id === 'back') boards(k, 'x', -W, W, -D + 0.06, -1, -0.2, wall, [...back, ...cut(0)], sky, 3);
  else if (id === 'left') boards(k, 'z', -D, D, -W + 0.06, -1, -0.2, wall, cut(3), sky, 5);
  else if (id === 'right') boards(k, 'z', -D, D, W - 0.06, 1, -0.2, wall, cut(1), sky, 7);
  else if (id === 'front') boards(k, 'x', -W, W, D - 0.06, 1, -0.2, wall, hole, sky, 9);
  else if (id === 'rafters') {
    for (let i = 0; i < 6; i++) {
      const x = -W + 0.12 + (i * (2 * W - 0.24)) / 5;
      for (const s of [-1, 1]) k.beam([x, R + 0.02, 0], [x, slope(D + E - 0.06), s * (D + E - 0.06)], 0.1, 0.1, timber(0.5, sky));
      if (i % 5 === 0) lashing(k, x, R - 0.08, 0, 0.12);
    }
    k.box(0, R - 0.06, 0, W * 2 + 0.6, 0.15, 0.09, timber(0.42, sky));
    for (const x of [-W + 0.1, W - 0.1]) k.beam([x, H, 0], [x, R, 0], 0.13, 0.13, timber(0.44, Math.max(sky, 0.7)));
  } else if (id === 'back-roof') roofHalf(k, -1, sky);
  else if (id === 'front-roof') {
    roofHalf(k, 1, sky);
    k.box(0, R + 0.15, 0, W * 2 + 0.76, 0.08, 0.24, timber(0.38));
  } else if (id === 'door') {
    const frame = timber(0.36);
    const side = (x0: number, x1: number, y0: number, y1: number, z: number, sill: boolean): void => {
      k.box((x0 + x1) / 2, y1 + 0.05, z, x1 - x0 + 0.24, 0.12, 0.2, frame);
      for (const x of [x0 - 0.05, x1 + 0.05]) k.box(x, (y0 + y1) / 2, z, 0.12, y1 - y0, 0.2, frame);
      if (sill) k.box((x0 + x1) / 2, y0 - 0.04, z + Math.sign(z) * 0.05, x1 - x0 + 0.3, 0.07, 0.3, frame);
    };
    side(DOOR.x - DOOR.half, DOOR.x + DOOR.half, 0, DOOR.tall, D - 0.06, false);
    const pane = (x: number, half: number, y0: number, y1: number, z: number): void => {
      side(x - half, x + half, y0, y1, z, true);
      const mid = (y0 + y1) / 2;
      const s = Math.sign(z);
      // The glass shows only from outside. From the room you look straight through it.
      const glass = [[-half, y0], [half, y0], [half, y1], [-half, y1]].map(([a, b]) => new THREE.Vector3(x + a!, b!, z));
      k.face(s > 0 ? glass : glass.reverse(), { stuff: 'glass', tone: 1, glow: 2.2 });
      k.box(x, mid, z + s * 0.02, 0.04, y1 - y0, 0.03, { stuff: 'paint', tone: 0.9 });
      k.box(x, mid, z + s * 0.02, half * 2, 0.04, 0.03, { stuff: 'paint', tone: 0.9 });
      // Shutters, folded back against the wall.
      for (const e of [-1, 1]) {
        for (let i = 0; i < 3; i++) k.box(x + e * (half + 0.19 + i * 0.13), mid, z + s * 0.13, 0.12, y1 - y0 + 0.04, 0.03, { stuff: 'paint', tone: 0.1 });
        for (const y of [y0 + 0.14, y1 - 0.14]) k.box(x + e * (half + 0.32), y, z + s * 0.155, 0.38, 0.06, 0.02, { stuff: 'paint', tone: 0.1 });
      }
    };
    pane(WIN.x, WIN.half, WIN.y0, WIN.y1, D - 0.06);
    pane(0.35, 0.4, 1.05, 1.7, -D + 0.06);
  } else hearthAndBed(k, sky);
}

/** The door itself, hinged on z at x 0. */
export function leaf(k = new Kit()): Kit {
  const n = 5;
  const wide = DOOR.half * 2 - 0.02;
  for (let i = 0; i < n; i++) k.box(((i + 0.5) * wide) / n, DOOR.tall / 2, 0, wide / n - 0.008, DOOR.tall - 0.05, 0.045, { stuff: 'paint', tone: 0.1 });
  for (const y of [0.35, 1.6]) {
    k.box(wide / 2, y, -0.035, wide - 0.1, 0.12, 0.03, timber(0.45));
    k.box(0.3, y, 0.032, 0.6, 0.05, 0.02, { stuff: 'iron' });
  }
  k.box(wide - 0.12, 1.0, 0.06, 0.03, 0.18, 0.05, { stuff: 'iron' });
  return k;
}

/** Pegs with a string round them, where a house will stand. */
function pegs(good: boolean, kind: Pegged): Kit {
  const k = new Kit();
  const { w: W, d: D, gate: DOOR } = PLANS[kind];
  const cord: Finish = good ? { stuff: 'paint', tone: 0.9 } : { stuff: 'paint', tone: 0.5 };
  const corner = [[-W, -D], [W, -D], [W, D], [DOOR.x + DOOR.half, D], [DOOR.x - DOOR.half, D], [-W, D]] as const;
  corner.forEach(([x, z], i) => {
    k.box(x, -0.55, z, 0.07, 2.2, 0.07, timber(0.85));
    const [a, b] = corner[(i + 1) % corner.length]!;
    // No string across the door.
    if (i !== 3) for (const y of [0.3, 0.42]) k.beam([x, y, z], [a, y, b], 0.03, 0.03, cord);
  });
  for (const s of [-1, 1]) k.beam([DOOR.x + s * DOOR.half, 0.36, D], [DOOR.x + s * DOOR.half * 0.4, 0.36, D + 0.9], 0.03, 0.03, cord);
  return k;
}

const FLAME_VERTEX = /* glsl */ `out vec2 vAt; flat out float vBig; void main(){ vAt=uv; vec4 c=modelMatrix*vec4(0.,0.,0.,1.); vec3 v=normalize(vec3(uCamPos.x-c.x,0.,uCamPos.z-c.z)); vec3 x=vec3(v.z,0.,-v.x); float big=.62*length(modelMatrix[1].xyz); vBig=big>1.?c.x:0.; vec3 p=c.xyz+x*(uv.x-.5)*big+vec3(0.,uv.y*big,0.); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const FLAME_FRAGMENT = /* glsl */ `in vec2 vAt; flat in float vBig; layout(location=0) out vec4 o; uniform float uBright; void main(){ vec2 p=vec2((vAt.x-.5)*2.,vAt.y); float n=vfbm(vec2(p.x*2.2+vBig*9.,p.y*2.4-uTime*2.1)); float w=(1.-p.y)*(.72+.35*sin(uTime*7.+p.y*4.)*.2); float body=1.-abs(p.x+(n-.5)*.9*p.y)/max(w,.02); float f=smoothstep(.0,.75,body+ (n-.55)*1.3)*smoothstep(0.,.08,p.y)*smoothstep(1.,.55,p.y); vec3 c=mix(vec3(1.,.22,.02),vec3(1.,.72,.25),f*f); o=vec4(c*f*uBright,f*.6); }`;
const SMOKE_VERTEX = /* glsl */ `uniform float uPuffs; out vec2 vAt; out float vAge; flat out float vBig; void main(){ float n=float(gl_InstanceID); float t=fract(uTime*.045+n/uPuffs); vAge=t; vAt=uv*2.-1.; vec4 c=modelMatrix*vec4(0.,0.,0.,1.); vec3 p=c.xyz; float blow=uWind.z,big=length(modelMatrix[1].xyz); vBig=big; p.xz+=uWind.xy*(t*t*(4.+16.*blow)+t*1.5)*mix(1.,big,.35)+vec2(sin(n*2.4+t*5.),cos(n*1.7+t*4.))*.35*t*big; p.y+=big*t*(9.-4.*blow);
  vec3 v=normalize(uCamPos-p); vec3 x=normalize(cross(vec3(0.,1.,0.),v)),y=cross(v,x); float r=(.16+2.1*t)*mix(1.,big,.7); float a=n*1.9+t*2.; vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*vAt; p+=(x*q.x+y*q.y)*r; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const SMOKE_FRAGMENT = /* glsl */ `in vec2 vAt; in float vAge; flat in float vBig; layout(location=0) out vec4 o; void main(){ float d=1.-dot(vAt,vAt); if(d<=0.) discard; float n=vfbm(vAt*1.6+vAge*9.); vec3 c=(skyLight(vec3(0.,1.,0.))*.17+uKeyColor*.05)*vec3(.92,.95,1.)*mix(1.,.2+.25*vAge,step(1.5,vBig)); o=vec4(c,d*d*smoothstep(.2-.25*step(1.5,vBig),vBig>1.5?.35:.7,n)*.95*smoothstep(0.,.04,vAge)*(1.-vAge)*(vBig>1.5?1.:1.-vAge)); }`;

const AIR = { transparent: true, depthWrite: false, side: THREE.DoubleSide } as const;
const light = (m: THREE.Mesh): THREE.Mesh => {
  m.frustumCulled = false;
  m.visible = false;
  m.renderOrder = 8;
  return m;
};
/** A small fire. It is drawn after solid things. */
export const makeFlame = (): THREE.Mesh => light(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), makeMaterial({
  name: 'hearth fire', vertex: FLAME_VERTEX, fragment: FLAME_FRAGMENT, uniforms: { uBright: { value: 3 } },
  params: { ...AIR, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor },
})));
/** Columns of smoke, as many as there are chimneys to draw. One that is scaled up is dark, to be seen against the sky. */
export function makeSmoke(many: number, count = 14): THREE.Mesh[] {
  const quad = new THREE.PlaneGeometry(1, 1);
  const puffs = new THREE.InstancedBufferGeometry();
  puffs.setAttribute('position', quad.attributes.position!);
  puffs.setAttribute('uv', quad.attributes.uv!);
  puffs.setIndex(quad.index);
  puffs.instanceCount = count;
  const material = makeMaterial({ name: 'chimney smoke', vertex: SMOKE_VERTEX, fragment: SMOKE_FRAGMENT, uniforms: { uPuffs: { value: count } }, params: AIR });
  return Array.from({ length: many }, () => light(new THREE.Mesh(puffs, material)));
}

/** Shapes are the same for every house at the same stage, so they are made once. */
const stages = new Map<string, THREE.BufferGeometry>();
const named = (h: HomeState): string => `${h.built} ${(h.cuts ?? []).map((c) => `${c.way}${c.x}${c.z}`).join()}`;
function stage(h: HomeState): THREE.BufferGeometry {
  const { built } = h;
  const name = named(h);
  let g = stages.get(name);
  if (!g) {
    const k = new Kit();
    const sky = built >= HAS.roof ? 0.44 : 1;
    for (let i = 0; i < built; i++) piece(k, PIECES[i]!.id, sky, h.cuts);
    stages.set(name, g = k.build());
  }
  return g;
}

interface View { home: HomeState; built: string; body: Part; door: Part; swing: number; rising: { part: Part; full: number } | null }

/** Every house on the island, the pegs in your hands, and the fire in the hearth. */
export class HomeModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  /** Smoke and flames are light and air, so they are drawn after solid things. */
  readonly airs = new THREE.Group();
  private readonly views: View[] = [];
  private readonly strings = KINDS.map((kind) => ({ kind, good: new Part(pegs(true, kind), 'pegs'), bad: new Part(pegs(false, kind), 'pegs that cannot stay') }));
  private readonly posts: Copies;
  private readonly heaps = new Copies(heap(), 'wood by the house', 4);
  private readonly door = leaf().build();
  private readonly flame = makeFlame();
  private readonly smoke = makeSmoke(6);
  private readonly halls: HallModel;
  private readonly ground: Ground;
  private laid = '';
  private cleared = '';
  private most = 0;
  private readonly grown = new WeakMap<HomeState, string>();

  constructor(ground: Ground) {
    this.ground = ground;
    this.halls = new HallModel();
    this.group.add(this.halls.group);
    this.shadows.add(this.halls.shadows);
    const k = new Kit();
    ropePost(k);
    this.posts = new Copies(k, 'rope post', 1);
    for (const { good, bad } of this.strings) {
      good.put(null);
      bad.put(null);
      this.group.add(good.mesh, bad.mesh);
      this.shadows.add(good.shadow, bad.shadow);
    }
    this.airs.add(this.flame, ...this.smoke);
    this.group.add(this.posts.mesh, this.heaps.mesh);
    this.shadows.add(this.posts.shadow, this.heaps.shadow);
  }

  private static place(h: { x: number; y: number; z: number; turn: number }): THREE.Matrix4 {
    return new THREE.Matrix4().makeRotationY(h.turn).setPosition(h.x, h.y, h.z);
  }

  private view(home: HomeState): View {
    const body = new Part(stage(home), 'house', {});
    const door = new Part(this.door, 'house door');
    this.group.add(body.mesh, door.mesh);
    this.shadows.add(body.shadow, door.shadow);
    door.put(null);
    const v = { home, built: named(home), body, door, swing: 0, rising: null };
    this.views.push(v);
    return v;
  }

  /** `people` are all who may want a door opened. */
  update(dt: number, stead: Homestead, engine: Engine, people: readonly { x: number; y: number; z: number }[]): void {
    const eye = engine.camera.position;
    const { site } = stead;
    // Pegs stay in the ground until the first beams lie there.
    const laid = [...stead.homes, ...stead.works].find((h) => h.built === 0);
    const kind = site ? stead.pegging?.kind : laid ? (laid.kind ?? 'house') as Pegged : null;
    for (const p of this.strings) {
      const at = p.kind === kind ? site ?? laid! : null;
      const m = at && HomeModel.place({ ...at, y: at.y + (kind === 'house' ? 0 : this.rise(at, p.kind)) });
      p.good.put(site?.why ? null : m);
      p.bad.put(site?.why ? m : null);
    }
    for (const h of stead.homes) this.show(this.views.find((v) => v.home === h) ?? this.view(h), dt, eye, people, (stead.toil.get(h) ?? 0) / TOIL);
    for (const v of this.views.filter((q) => !stead.homes.includes(q.home))) {
      this.settle(v);
      this.drop(v.body);
      this.drop(v.door);
      this.views.splice(this.views.indexOf(v), 1);
    }
    this.yard(stead);
    this.halls.update(dt, stead, eye, people, engine);
    const near = [...stead.homes].sort((a, b) => Math.hypot(a.x - eye.x, a.z - eye.z) - Math.hypot(b.x - eye.x, b.z - eye.z));
    const four = (v: THREE.Vector4, h: HomeState | undefined): void => {
      if (h) v.set(h.x, h.z, Math.cos(h.turn), Math.sin(h.turn));
      else v.set(1e6, 1e6, 1, 0);
    };
    const floors = near.filter((h) => h.built > 0);
    // A house that is gone altogether gives its ground back.
    this.most = Math.max(this.most, stead.halls.length);
    if (stead.halls.length < this.most) [this.most, this.cleared] = [stead.halls.length, ''];
    const lots = stead.all.filter((h) => h.built > 0 && h.kind !== 'hall').map((h) => `${h.x},${h.z}`).join(' ') + '.';
    if (lots !== this.cleared) {
      this.cleared = lots;
      engine.forest.clear((x, z) => stead.all.some((h) => h.built > 0 && within(h, x, z, 0.5)));
    }
    // A house that grows piece by piece clears only what is round it.
    for (const h of stead.halls) {
      if (this.grown.get(h) === h.ground0) continue;
      this.grown.set(h, h.ground0);
      engine.forest.clear((x, z) => stead.all.some((q) => q.built > 0 && Math.hypot(q.x - x, q.z - z) < 40 && within(q, x, z, 0.5)), { x: h.x, z: h.z, reach: Math.hypot(h.lot.w, h.lot.d) + 4 });
    }
    G.uHomes.value.forEach((v, i) => four(v, floors[i]));
    four(G.uRoof.value, near.find((h) => h.built >= HAS.roof));
    this.warm(stead.dwellings, engine);
  }

  /** How far the string has to be lifted to clear the ground all round. */
  private rise(at: { x: number; y: number; z: number; turn: number }, kind: Pegged): number {
    const { w, d } = PLANS[kind];
    let most = -Infinity;
    for (const [x, z] of [[-w, -d], [w, -d], [w, d], [-w, d], [0, d], [0, -d]] as const) {
      const p = outward(at, x, z);
      most = Math.max(most, this.ground.height(p.x, p.z));
    }
    return Math.max(0, most - at.y);
  }

  private show(v: View, dt: number, eye: THREE.Vector3, people: readonly { x: number; y: number; z: number }[], done: number): void {
    const { home: h } = v;
    const m = HomeModel.place(h);
    const far = Math.hypot(h.x - eye.x, h.z - eye.z);
    if (named(h) !== v.built) {
      this.settle(v);
      v.built = named(h);
      v.body.reshape(stage(h));
    }
    if (done > 0 && h.built < DONE && !v.rising) {
      const k = new Kit();
      piece(k, PIECES[h.built]!.id, h.built + 1 >= HAS.roof ? 0.44 : 1);
      const part = new Part(k, 'piece going up');
      this.group.add(part.mesh);
      this.shadows.add(part.shadow);
      v.rising = { part, full: part.mesh.geometry.index!.count };
    }
    if (v.rising) {
      // Board after board, as the work goes on. A board is a box of twelve triangles.
      const { part, full } = v.rising;
      part.mesh.geometry.setDrawRange(0, Math.ceil((full * clamp(done)) / 36) * 36);
      part.put(m);
    }
    v.body.put(h.built === 0 || far > 1600 ? null : m);
    if (h.built === 0) v.body.put(null);
    v.body.lit(h.built === DONE ? 0.05 + 0.75 * G.uNight.value : 0);
    if (h.built < HAS.door || far > 400) return v.door.put(null);
    const wanted = people.some((p) => {
      const q = inward(h, p.x, p.z);
      return Math.abs(p.y - h.y) < 1.8 && Math.hypot(q.x - DOOR.x, q.z - D) < 2.3;
    });
    v.swing = damp(v.swing, wanted ? 1.75 : 0, 5, dt);
    v.door.put(m.multiply(new THREE.Matrix4().makeRotationY(-v.swing).setPosition(DOOR.x - DOOR.half + 0.01, 0.02, D - 0.02)));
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

  /** The rope post, and as much wood as there is. */
  private yard(stead: Homestead): void {
    const h = stead.yard;
    const heaps = h ? Math.min(4, Math.ceil(stead.stores.wood / 6)) : 0;
    const now = h ? `${h.x},${h.z},${h.turn},${heaps},${h.kind === 'hall' ? `${plan(h).post.x},${plan(h).stack.x},${plan(h).post.z},${plan(h).stack.z}` : ''}` : '';
    if (now === this.laid) return;
    this.laid = now;
    if (!h) {
      this.posts.place([]);
      this.heaps.place([]);
      return;
    }
    const at = (x: number, z: number, turn: number, lift = 0): THREE.Matrix4 => {
      const p = outward(h, x, z);
      return new THREE.Matrix4().makeRotationY(h.turn + turn).setPosition(p.x, this.ground.height(p.x, p.z) + lift, p.z);
    };
    const lot = plan(h);
    this.posts.place([at(lot.post.x, lot.post.z, 0.4)]);
    const { x, z } = lot.stack;
    this.heaps.place([at(x, z, 0), at(x + 0.05, z + 1.05, 0.06), at(x, z + 0.5, -0.05, 0.42), at(x + 2.1, z + 0.4, 0.1)].slice(0, heaps));
  }

  private warm(done: readonly HomeState[], engine: Engine): void {
    const eye = engine.camera.position;
    const far = (p: { x: number; z: number }): number => Math.hypot(p.x - eye.x, p.z - eye.z);
    const fires = done.flatMap((home) => comforts(home).fires.map((at) => ({ home, at }))).sort((a, b) => far(a.at) + Math.abs(a.at.y + 1 - eye.y) - far(b.at) - Math.abs(b.at.y + 1 - eye.y));
    const fire = fires[0] && far(fires[0].at) < 60 ? fires[0] : null;
    this.flame.visible = fire !== null;
    if (fire) {
      const { home, at } = fire;
      const p = outward(at, 0, -0.02);
      this.flame.position.set(p.x, at.y + 0.12, p.z);
      const flicker = 0.88 + 0.12 * Math.sin(G.uTime.value * 9) * Math.sin(G.uTime.value * 5.3 + 1);
      const glow = outward(at, 0, 0.55);
      const { w, d } = plan(home);
      G.uRoom.value.set(home.x, home.z, Math.cos(home.turn), Math.sin(home.turn));
      G.uRoomFloor.value = at.y;
      G.uRoomSize.value.set(w, d, home.kind === 'hall' ? 1 : 0);
      engine.lamp(3, glow.x, at.y + 0.75, glow.z, 9.5, (6 + 5 * G.uNight.value) * flicker);
      (this.flame.material as THREE.ShaderMaterial).uniforms.uBright!.value = 2.4 * (0.8 / engine.post.exposure) ** 0.8;
    } else engine.lamp(3, 0, -999, 0, 0.001, 0);
    this.smoke.forEach((m, i) => {
      const f = fires[i];
      m.visible = !!f && far(f.at) < 700 && !roofed(f.home, eye.x, eye.y - 1.6, eye.z);
      if (!m.visible) return;
      const p = outward(f!.at, 0, -0.36);
      m.position.set(p.x, f!.home.kind === 'hall' ? this.halls.chimney(f!.home, f!.at) : f!.home.y + 5.3, p.z);
    });
  }
}
