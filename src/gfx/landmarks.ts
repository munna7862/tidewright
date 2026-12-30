import * as THREE from 'three';
import { makeRng } from '../core/noise.ts';
import { BERTHS, BOAT, JETTY, QUAY, STONES } from '../world/layout.ts';
import { CAIRNS } from '../world/waymarks.ts';
import type { Solids } from '../world/scatter.ts';
import type { Ground } from '../world/terrain.ts';
import { landing } from './boatModel.ts';
import { Part } from './craft.ts';
import { Kit, type Finish } from './kit.ts';

/** A standing stone: a leaning, uneven slab. */
function menhir(k: Kit, seed: number, height: number, width: number): void {
  const rng = makeRng(seed);
  const rows = 6;
  const sides = 9;
  const V = THREE.Vector3;
  const grid: THREE.Vector3[][] = [];
  const lean = (rng() - 0.5) * 0.3;
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    const row: THREE.Vector3[] = [];
    const w = width * (1 - 0.28 * t ** 2 - (j === rows ? 0.35 : 0)) * (0.92 + rng() * 0.16);
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const r = w * (0.86 + 0.28 * rng());
      row.push(new V(Math.cos(a) * r + lean * t * height * 0.4, -0.6 + t * (height + 0.6) + (j === rows ? rng() * 0.3 : 0), Math.sin(a) * r * 0.5));
    }
    grid.push(row);
  }
  const f: Finish = { stuff: 'stone', tone: 0.45 + rng() * 0.4 };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < sides; i++) {
      const n = (i + 1) % sides;
      k.face([grid[j]![n]!, grid[j]![i]!, grid[j + 1]![i]!, grid[j + 1]![n]!], f, i);
    }
  }
  const top = grid[rows]!;
  const mid = top.reduce((s, p) => s.add(p), new V()).divideScalar(sides).add(new V(0, 0.12, 0));
  for (let i = 0; i < sides; i++) k.face([top[(i + 1) % sides]!, top[i]!, mid, mid], f);
}

/** The boat you came in, drawn up on the sand. */
function boat(): Kit {
  const k = new Kit();
  const V = THREE.Vector3;
  const ribs = 11;
  const strakes = 5;
  const half = 2.1;
  const at = (i: number, j: number, side: number, inset: number): THREE.Vector3 => {
    const t = (i / ribs) * 2 - 1;
    const beam = 0.78 * (1 - Math.abs(t) ** 2.6 * (t > 0 ? 1 : 0.62)) + 0.015;
    const a = (j / strakes) * 1.42;
    const sheer = 0.56 + 0.26 * t * t;
    return new V(t * half * (1 + 0.05 * (j / strakes)), 0.02 + sheer * (1 - Math.cos(a)) * 1.12 + 0.1 * t * t + inset * 0.6, side * (beam * Math.sin(a) - inset));
  };
  for (const side of [-1, 1]) {
    for (let j = 0; j < strakes; j++) {
      for (let i = 0; i < ribs; i++) {
        const out = [at(i, j, side, 0), at(i, j + 1, side, 0), at(i + 1, j + 1, side, 0), at(i + 1, j, side, 0)];
        const inn = [at(i, j, side, 0.03), at(i + 1, j, side, 0.03), at(i + 1, j + 1, side, 0.03), at(i, j + 1, side, 0.03)];
        k.face(side > 0 ? out.reverse() : out, { stuff: 'paint', tone: j === strakes - 1 ? 0.9 : 0.1 }, i);
        k.face(side > 0 ? inn.reverse() : inn, { stuff: 'wood', tone: 0.6, sky: 0.7 }, i);
      }
    }
    for (let i = 0; i < ribs; i++) {
      const a = at(i, strakes, side, 0.01);
      const b = at(i + 1, strakes, side, 0.01);
      k.beam([a.x, a.y, a.z], [b.x, b.y, b.z], 0.07, 0.06, { stuff: 'wood', tone: 0.45 });
    }
  }
  for (const x of [-1.1, 0.1, 1.15]) k.box(x, 0.42, 0, 0.26, 0.045, x > 1 ? 1.0 : 1.36, { stuff: 'wood', tone: 0.7 });
  k.beam([-half, 0.02, 0], [half * 1.02, 0.02, 0], 0.08, 0.12, { stuff: 'wood', tone: 0.3 });
  k.beam([-1.7, 0.55, 0.3], [1.5, 0.62, 0.22], 0.05, 0.05, { stuff: 'wood', tone: 0.85 });
  k.beam([-1.6, 0.53, -0.3], [1.55, 0.6, -0.26], 0.05, 0.05, { stuff: 'wood', tone: 0.8 });
  k.box(1.72, 0.64, 0.22, 0.55, 0.025, 0.16, { stuff: 'wood', tone: 0.85 });
  k.box(1.76, 0.62, -0.26, 0.55, 0.025, 0.16, { stuff: 'wood', tone: 0.85 });
  return k;
}

/** Harrow Quay: a stone edge, a pier on oak piles, a store, and what was left behind. */
function quay(solids: Solids): Kit {
  const k = new Kit();
  const { y, edge, pier, shed } = QUAY;
  const rng = makeRng(41);
  const stone = (): Finish => ({ stuff: 'stone', tone: 0.45 + rng() * 0.35 });
  // Courses of cut stone, each block its own shade.
  const { x0, x1, z0, z1 } = edge;
  for (let row = 0; row < 7; row++) {
    const h = 0.56;
    const top = y - row * h;
    for (let z = z0 - (row % 2) * 0.7; z < z1; z += 1.4) {
      const a = Math.max(z, z0);
      const b = Math.min(z + 1.37, z1);
      k.box(x1 - 0.55 + rng() * 0.03, top - h / 2, (a + b) / 2, 1.1, h - 0.03, b - a, stone());
    }
    for (const z of [z0 + 0.5, z1 - 0.5]) for (let x = x0 + 0.7; x < x1 - 1.2; x += 1.4) k.box(x, top - h / 2, z, 1.37, h - 0.03, 1.0 + rng() * 0.03, stone());
  }
  for (let x = x0 + 0.65; x < x1 - 1.1; x += 1.3) for (let z = z0 + 1.6; z < z1 - 1; z += 1.3) k.box(x, y - 0.13 + rng() * 0.02, z, 1.26, 0.24, 1.26, stone());
  solids.block(x0, z0, x1, z1, y);

  const oak = (): Finish => ({ stuff: 'wood', tone: 0.45 + rng() * 0.4 });
  const wide = pier.z1 - pier.z0;
  const mid = (pier.z0 + pier.z1) / 2;
  for (let x = pier.x0 + 1.2; x < pier.x1; x += 0.27) k.box(x, y - 0.05, mid + (rng() - 0.5) * 0.08, 0.25, 0.09, wide, oak());
  for (const z of [pier.z0 + 0.4, mid, pier.z1 - 0.4]) k.box((pier.x0 + pier.x1) / 2, y - 0.22, z, pier.x1 - pier.x0, 0.24, 0.22, { stuff: 'wood', tone: 0.35 });
  for (let x = pier.x0 + 5; x <= pier.x1; x += 5.8) {
    for (const z of [pier.z0 + 0.25, pier.z1 - 0.25]) {
      const tall = rng() < 0.6 ? 0.75 : 0.02;
      k.move(x, 0, z, () => k.drum(0.17, -5, y + tall, 9, { stuff: 'wood', tone: 0.3 }));
      if (tall > 0.5) solids.add(x, z, 0.2, y + tall);
    }
    k.beam([x, y - 0.3, pier.z0 + 0.25], [x, -2.4, pier.z1 - 0.25], 0.13, 0.13, { stuff: 'wood', tone: 0.35 });
    k.beam([x, y - 0.3, pier.z1 - 0.25], [x, -2.4, pier.z0 + 0.25], 0.13, 0.13, { stuff: 'wood', tone: 0.35 });
  }
  solids.block(pier.x0, pier.z0, pier.x1, pier.z1, y);

  for (const z of [452, 459, 480, 488]) {
    k.move(x1 - 0.7, y, z, () => k.lathe([[0.2, 0], [0.13, 0.1], [0.12, 0.4], [0.2, 0.48], [0.19, 0.56], [0.001, 0.6]], 12, { stuff: 'iron' }));
    solids.add(x1 - 0.7, z, 0.2, y + 0.6);
  }
  const crate = (x: number, z: number, size: number, turn: number, up: number = y): void => {
    k.move(x, up + size / 2, z, () => k.turn('y', turn, () => {
      k.box(0, 0, 0, size * 0.94, size * 0.94, size * 0.94, oak());
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        k.box((a * size) / 2 * 0.93, 0, (b * size) / 2 * 0.93, size * 0.12, size, size * 0.12, oak());
        k.box(0, (a * size) / 2 * 0.94, (b * size) / 2 * 0.94, size, size * 0.11, size * 0.11, oak());
      }
    }));
    if (up === y) solids.add(x, z, size * 0.6, y + size);
  };
  const barrel = (x: number, z: number): void => {
    k.move(x, y, z, () => {
      k.lathe([[0.25, 0], [0.31, 0.22], [0.33, 0.45], [0.31, 0.68], [0.25, 0.9], [0.24, 0.87], [0.001, 0.87]], 14, { stuff: 'wood', tone: 0.45 });
      for (const [r, h] of [[0.293, 0.13], [0.33, 0.34], [0.33, 0.56], [0.293, 0.77]] as const) k.lathe([[r + 0.008, h - 0.025], [r + 0.012, h + 0.025]], 14, { stuff: 'iron' });
    });
    solids.add(x, z, 0.33, y + 0.9);
  };
  // The keeper's oil stands on the last crate of the pier.
  crate(607.6, 471.2, 0.63, 0.3);
  crate(608.9, 470.1, 0.8, -0.2);
  crate(609.0, 470.2, 0.5, 0.5, y + 0.8);
  crate(560.4, 455.2, 0.9, 0.1);
  crate(561.6, 455.8, 0.7, 0.5);
  crate(560.5, 455.3, 0.6, 0.7, y + 0.9);
  for (const [x, z] of [[559.6, 484], [560.4, 484.4], [559.9, 485.1], [609.5, 471.7]] as const) barrel(x, z);
  // A coil of rope.
  for (let i = 0; i < 4; i++) k.move(562.8, y + 0.03 + i * 0.055, 477, () => k.lathe([[0.3 - i * 0.012, -0.03], [0.36 - i * 0.012, 0], [0.3 - i * 0.012, 0.03], [0.24 - i * 0.012, 0], [0.3 - i * 0.012, -0.03]], 18, { stuff: 'rope' }));

  // The store: tarred boards on a stone foot, under a shingle roof.
  const { x: sx, z: sz, w, d } = shed;
  k.move(sx, y, sz, () => {
    const h = 2.6;
    const V = THREE.Vector3;
    k.box(0, 0.1, 0, w + 0.2, 0.9, d + 0.2, { stuff: 'stone', tone: 0.5 });
    for (let i = 0; i < 9; i++) {
      const at = 0.55 + (i + 0.5) * ((h - 0.55) / 9);
      for (const s of [-1, 1]) {
        k.box(0, at, (s * d) / 2, w, 0.235, 0.05, { stuff: 'wood', tone: 0.16 + rng() * 0.12 });
        k.box((s * w) / 2, at, 0, 0.05, 0.235, d, { stuff: 'wood', tone: 0.16 + rng() * 0.12 });
      }
    }
    for (const s of [-1, 1]) {
      const c = [new V(-s * (w / 2 + 0.3), h - 0.12, s * (d / 2 + 0.35)), new V(s * (w / 2 + 0.3), h - 0.12, s * (d / 2 + 0.35)), new V(s * (w / 2 + 0.3), h + 1.75, 0), new V(-s * (w / 2 + 0.3), h + 1.75, 0)];
      k.face(c, { stuff: 'shingle' });
      k.face([c[1]!, c[0]!, c[3]!, c[2]!].map((v) => v.clone().add(new V(0, -0.1, 0))), { stuff: 'wood', tone: 0.3 });
      k.face([new V((s * w) / 2, h - 0.05, (s * d) / 2), new V((s * w) / 2, h - 0.05, (-s * d) / 2), new V((s * w) / 2, h + 1.66, 0), new V((s * w) / 2, h + 1.66, 0)], { stuff: 'wood', tone: 0.2 });
    }
    for (const s of [-1, 1]) k.box(1.2 + s * 0.62, 1.2, d / 2 + 0.05, 1.2, 2.1, 0.07, { stuff: 'paint', tone: 0.1 });
    for (const s of [-1, 1]) k.box(1.2 + s * 1.27, 1.25, d / 2 + 0.05, 0.12, 2.3, 0.12, { stuff: 'paint', tone: 0.9 });
    k.box(1.2, 2.42, d / 2 + 0.05, 2.7, 0.12, 0.14, { stuff: 'paint', tone: 0.9 });
    k.box(-1.9, 1.5, d / 2 + 0.04, 0.86, 0.8, 0.09, { stuff: 'paint', tone: 0.9 });
    k.box(-1.9, 1.5, d / 2 + 0.07, 0.7, 0.64, 0.07, { stuff: 'glass', glow: 5 });
    // A beam and tackle over the doors.
    k.beam([1.2, h + 0.95, d / 2 - 1.5], [1.2, h + 0.95, d / 2 + 1.1], 0.16, 0.18, { stuff: 'wood', tone: 0.35 });
    k.beam([1.2, h + 0.9, d / 2 + 0.95], [1.2, 1.7, d / 2 + 0.95], 0.03, 0.03, { stuff: 'rope' });
    k.move(1.2, 1.62, d / 2 + 0.95, () => k.drum(0.05, -0.08, 0.08, 8, { stuff: 'iron' }));
  });
  solids.block(sx - w / 2 - 0.1, sz - d / 2 - 0.1, sx + w / 2 + 0.1, sz + d / 2 + 0.1, y + 5);
  return k;
}

/** Things that stand still: the boat on the beach, the ring of stones and the quay. */
export function makeLandmarks(ground: Ground, solids: Solids): { group: THREE.Group; shadows: THREE.Group } {
  const group = new THREE.Group();
  const shadows = new THREE.Group();
  const add = (part: Part, m: THREE.Matrix4): void => {
    part.put(m);
    group.add(part.mesh);
    shadows.add(part.shadow);
  };

  const ring = new Kit();
  const rng = makeRng(77);
  for (let i = 0; i < STONES.count; i++) {
    const a = (i / STONES.count) * Math.PI * 2 + 0.2 + (rng() - 0.5) * 0.12;
    const x = Math.cos(a) * STONES.radius;
    const z = Math.sin(a) * STONES.radius;
    const y = ground.height(STONES.x + x, STONES.z + z);
    const tall = 2.4 + rng() * 1.9;
    ring.move(x, y, z, () => ring.turn('y', -a + Math.PI / 2 + (rng() - 0.5) * 0.3, () => menhir(ring, 900 + i, tall, 0.72 + rng() * 0.3)));
    solids.add(STONES.x + x, STONES.z + z, 0.62, y + tall);
  }
  const middle = ground.height(STONES.x, STONES.z);
  ring.move(0, middle, 0, () => {
    ring.lathe([[0.001, 0.68], [1.0, 0.66], [1.12, 0.5], [1.2, -0.3]], 11, { stuff: 'stone', tone: 0.7 }, { inside: false });
    ring.lathe([[1.0, 0.66], [0.001, 0.68]], 11, { stuff: 'stone', tone: 0.7 });
  });
  solids.add(STONES.x, STONES.z, 1.1, middle + 0.68);
  add(new Part(ring, 'standing stones'), new THREE.Matrix4().makeTranslation(STONES.x, 0, STONES.z));

  add(new Part(quay(solids), 'quay'), new THREE.Matrix4());

  add(new Part(landing(), 'landing stage'), new THREE.Matrix4());
  solids.block(JETTY.x0, JETTY.z0, JETTY.x1, JETTY.z1, JETTY.y);
  for (const b of BERTHS) solids.add(b.bell.x, b.bell.z, 0.12, (b.id === 'landing' ? JETTY.y : QUAY.y) + 1.6);

  // Cairns along the two paths that are easy to lose: up the mountain, and round the lighthouse rock.
  const marks = new Kit();
  for (const { x, z } of CAIRNS) {
    const y = ground.height(x, z);
    marks.move(x, y, z, () => {
      for (let row = 0; row < 5; row++) {
        const r = 0.42 - row * 0.075;
        for (let i = 0; i < 5 - Math.floor(row / 2); i++) {
          const a = (i / (5 - Math.floor(row / 2))) * Math.PI * 2 + row * 1.1;
          marks.move(Math.cos(a) * r * 0.6, 0.06 + row * 0.2, Math.sin(a) * r * 0.6, () => marks.turn('y', -a + rng() - 0.5, () =>
            marks.box(0, 0, 0, r * 0.9 + rng() * 0.08, 0.2, r * 0.95 + rng() * 0.08, { stuff: 'stone', tone: 0.3 + rng() * 0.4 })));
        }
      }
      // A white stone on top shows from far off, and at dusk.
      marks.move(0, 1.12, 0, () => marks.turn('y', rng() * 3, () => marks.box(0, 0, 0, 0.26, 0.24, 0.22, { stuff: 'paint', tone: 0.9 })));
    });
    solids.add(x, z, 0.4, y + 1.1);
  }
  add(new Part(marks, 'cairns'), new THREE.Matrix4());

  const [gx, gz] = ground.gradient(BOAT.x, BOAT.z, 2);
  const up = new THREE.Vector3(-gx, 1, -gz).normalize();
  const lie = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up)
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.16, BOAT.turn, 0, 'YXZ')));
  add(new Part(boat(), 'boat', { twoSided: true }), new THREE.Matrix4().compose(
    new THREE.Vector3(BOAT.x, ground.height(BOAT.x, BOAT.z) + 0.06, BOAT.z), lie, new THREE.Vector3(1, 1, 1),
  ));
  for (const t of [-1.2, 0, 1.2]) {
    const x = BOAT.x + Math.cos(BOAT.turn) * t;
    const z = BOAT.z - Math.sin(BOAT.turn) * t;
    solids.add(x, z, 0.72, ground.height(x, z) + 0.75);
  }
  return { group, shadows };
}
