import * as THREE from 'three';
import { makeRng } from '../core/noise.ts';
import { BOAT, STONES } from '../world/layout.ts';
import type { Solids } from '../world/scatter.ts';
import type { Ground } from '../world/terrain.ts';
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

/** Things that stand still: the boat on the beach and the ring of stones. */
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
