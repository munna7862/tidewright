import * as THREE from 'three';
import { clamp, lerp } from '../core/math.ts';
import { makeRng } from '../core/noise.ts';
import type { Species } from '../world/scatter.ts';
import { LEAF_TILE } from './leaves.ts';

/** Collects triangles for one plant. `aBend`: sway, flutter, depth inside the crown, leaf or bark. */
class Builder {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly uv: number[] = [];
  readonly bend: number[] = [];
  readonly index: number[] = [];

  get count(): number {
    return this.position.length / 3;
  }

  /** A tapering tube along a line of points. */
  tube(points: THREE.Vector3[], radii: number[], sides: number, sway: (p: THREE.Vector3) => number): void {
    const start = this.count;
    const up = new THREE.Vector3();
    const x = new THREE.Vector3(1, 0, 0);
    const y = new THREE.Vector3();
    let along = 0;
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)]!;
      const b = points[Math.min(points.length - 1, i + 1)]!;
      up.subVectors(b, a).normalize();
      x.addScaledVector(up, -x.dot(up));
      if (x.lengthSq() < 1e-4) x.set(0, 0, 1).addScaledVector(up, -up.z);
      x.normalize();
      y.crossVectors(up, x);
      if (i > 0) along += p.distanceTo(points[i - 1]!);
      for (let k = 0; k <= sides; k++) {
        const t = (k / sides) * Math.PI * 2;
        const nx = x.x * Math.cos(t) + y.x * Math.sin(t);
        const ny = x.y * Math.cos(t) + y.y * Math.sin(t);
        const nz = x.z * Math.cos(t) + y.z * Math.sin(t);
        const r = radii[i]!;
        this.position.push(p.x + nx * r, p.y + ny * r, p.z + nz * r);
        this.normal.push(nx, ny, nz);
        this.uv.push(k / sides, along);
        this.bend.push(sway(p), 0, 1, 0);
      }
    });
    const row = sides + 1;
    for (let i = 0; i < points.length - 1; i++) {
      for (let k = 0; k < sides; k++) {
        const a = start + i * row + k;
        this.index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
      }
    }
  }

  /** A square of leaves. Its light comes from the round shape of the crown, not from the square. */
  card(
    centre: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3, size: number,
    tile: readonly [number, number], round: THREE.Vector3, sway: number, flutter: number, depth: number,
  ): void {
    const s = this.count;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const p = centre.clone().addScaledVector(right, a * size).addScaledVector(up, b * size);
      this.position.push(p.x, p.y, p.z);
      const n = p.clone().sub(centre).multiplyScalar(0.35 / size).add(round).normalize();
      this.normal.push(n.x, n.y, n.z);
      this.uv.push((tile[0] + 0.5 + a * 0.495) / 2, (tile[1] + 0.5 - b * 0.495) / 2);
      this.bend.push(sway, flutter * (b > 0 ? 1 : 0.6), depth, 1);
    }
    this.index.push(s, s + 1, s + 2, s, s + 2, s + 3);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aBend', new THREE.Float32BufferAttribute(this.bend, 4));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    return g;
  }
}

export interface TreeShape {
  near: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
  height: number;
  /** Half the width of the crown. */
  reach: number;
}

const V = THREE.Vector3;
const randomUnit = (rng: () => number): THREE.Vector3 => {
  const y = rng() * 2 - 1;
  const a = rng() * Math.PI * 2;
  const r = Math.sqrt(1 - y * y);
  return new V(Math.cos(a) * r, y, Math.sin(a) * r);
};

interface Trunk { points: THREE.Vector3[]; radii: number[] }

const PINE_TALL = 15.5;
function pineTrunk(): Trunk {
  const points: THREE.Vector3[] = [];
  const radii: number[] = [];
  for (let i = 0; i <= 9; i++) {
    const t = i / 9;
    points.push(new V(Math.sin(t * 3.1) * 0.35 * t, t * PINE_TALL * 0.97, Math.cos(t * 2.3 + 1) * 0.3 * t));
    radii.push(lerp(0.235, 0.03, t ** 0.85) + 0.13 * Math.exp(-t * 30));
  }
  return { points, radii };
}

/** Grows one level of detail. The far shape has fewer, larger leaves in the same places. */
function pine(far: boolean): THREE.BufferGeometry {
  const rng = makeRng(71);
  const b = new Builder();
  const height = PINE_TALL;
  const sway = (y: number): number => (y / height) ** 1.7;
  const { points: trunk, radii } = pineTrunk();
  b.tube(trunk, radii, far ? 4 : 9, (p) => sway(p.y));
  const at = (y: number): THREE.Vector3 => {
    const f = clamp(y / (height * 0.97)) * 9;
    const i = Math.min(8, Math.floor(f));
    return trunk[i]!.clone().lerp(trunk[i + 1]!, f - i);
  };
  let y = 3.4;
  let turn = 0;
  while (y < height - 0.4) {
    const t = (y - 3.4) / (height - 3.4);
    // Full shoulders and a rounded top, not a Christmas tree.
    const reach = 3.5 * Math.min(1, 0.45 + t * 2.2) * (1 - t) ** 0.62 + 0.35;
    const n = t > 0.86 ? 4 : 6;
    for (let k = 0; k < n; k++) {
      turn += (Math.PI * 2) / n + (rng() - 0.5) * 0.7;
      const len = reach * (0.7 + rng() * 0.5);
      const base = at(y + (rng() - 0.5) * 0.5);
      const rise = lerp(-0.12, 0.75, t) + (rng() - 0.5) * 0.25;
      const dir = new V(Math.cos(turn), rise, Math.sin(turn)).normalize();
      const tip = base.clone().addScaledVector(dir, len);
      const mid = base.clone().lerp(tip, 0.55).add(new V(0, -len * 0.06, 0));
      if (!far) b.tube([base, mid, tip], [0.055 * (1.25 - t), 0.035, 0.012], 4, (p) => sway(p.y) + 0.05);
      const cards = far ? 1 : Math.max(3, Math.round(len * 2.6));
      for (let c = 0; c < cards; c++) {
        const f = far ? 0.56 : 0.32 + 0.72 * ((c + rng() * 0.5) / cards);
        const p = base.clone().lerp(tip, f).add(new V((rng() - 0.5) * 0.4, (rng() - 0.2) * 0.35, (rng() - 0.5) * 0.4));
        const size = far ? 0.42 + len * 0.27 : 0.44 + rng() * 0.24;
        const forward = dir.clone().add(randomUnit(rng).multiplyScalar(0.35)).normalize();
        const flat = new V(0, 1, 0).add(randomUnit(rng).multiplyScalar(0.75)).normalize();
        const right = new V().crossVectors(forward, flat).normalize();
        const round = new V(p.x * 0.5, 0.75 + t * 0.6, p.z * 0.5).normalize();
        const depth = clamp(0.35 + 0.7 * f * Math.min(1, len / 1.6));
        b.card(p, right, forward, size, LEAF_TILE.pine, round, sway(p.y) + 0.06 * f, 0.5, depth);
        if (far) b.card(p, forward, new V().crossVectors(right, forward), size * 0.8, LEAF_TILE.pine, round, sway(p.y), 0.4, depth);
      }
    }
    y += lerp(0.92, 0.55, t);
  }
  return b.build();
}

interface Crown {
  seed: number;
  height: number;
  trunk: number;
  radius: number;
  /** Where the trunk splits, as a part of the height. */
  fork: number;
  limbs: number;
  spread: number;
  tile: readonly [number, number];
  leaf: number;
  leaves: number;
  droop: number;
  /** Lowest limb, as a part of the trunk, and how long limbs are beside it. */
  from: number;
  limb: number;
}

/** The same first steps that `broadleaf` takes, for things that climb the trunk. */
function trunkLine(o: Crown): Trunk {
  const rng = makeRng(o.seed);
  const d = new V((rng() - 0.5) * 0.16, 1, (rng() - 0.5) * 0.16).normalize();
  const p = new V();
  const points = [p.clone()];
  const radii = [o.trunk * 1.5];
  for (let i = 1; i <= 5; i++) {
    d.add(randomUnit(rng).multiplyScalar(0.1)).add(new V(0, 0.08, 0)).normalize();
    p.addScaledVector(d, (o.height * o.fork) / 5);
    points.push(p.clone());
    radii.push(lerp(o.trunk, o.trunk * 0.55, i / 5));
  }
  return { points, radii };
}

const OAK: Crown = { seed: 23, height: 9.5, trunk: 0.42, radius: 1.25, fork: 0.42, limbs: 6, spread: 0.95, tile: LEAF_TILE.oak, leaf: 0.56, leaves: 9, droop: 0, from: 0.55, limb: 0.66 };

function broadleaf(o: Crown, far: boolean): THREE.BufferGeometry {
  const rng = makeRng(o.seed);
  const b = new Builder();
  const sway = (y: number): number => clamp(y / o.height) ** 1.6;
  const tips: { p: THREE.Vector3; r: number }[] = [];
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, length: number, radius: number, level: number): void => {
    const points = [from.clone()];
    const radii = [radius];
    const d = dir.clone();
    const p = from.clone();
    const steps = level === 0 ? 5 : 3;
    for (let i = 1; i <= steps; i++) {
      d.add(randomUnit(rng).multiplyScalar(level === 0 ? 0.1 : 0.24)).add(new V(0, level === 0 ? 0.08 : 0.1 - o.droop * 0.3, 0)).normalize();
      p.addScaledVector(d, length / steps);
      points.push(p.clone());
      radii.push(lerp(radius, radius * 0.55, i / steps));
    }
    if (level === 0) radii[0] = radius * 1.5;
    if (!far || level < 3) b.tube(points, radii, far ? 3 : [9, 6, 4, 3][level]!, (q) => sway(q.y));
    if (level === 3) {
      tips.push({ p, r: 1 });
      return;
    }
    const kids = level === 0 ? o.limbs : 3;
    for (let k = 0; k < kids; k++) {
      const a = (k / kids) * Math.PI * 2 + rng() * 0.9;
      const side = new V(Math.cos(a), 0, Math.sin(a));
      side.addScaledVector(d, -side.dot(d)).normalize();
      const wide = o.spread * (0.65 + rng() * 0.6);
      const f = level === 0 ? (o.from + (1 - o.from) * ((k + 0.5) / kids)) * steps : 2 + (k % 2);
      const i = Math.min(steps - 1, Math.floor(f));
      const start = points[i]!.clone().lerp(points[i + 1]!, f - i);
      // Limbs near the top are shorter, which rounds the crown.
      const taper = level === 0 ? 1.15 - 0.55 * (k / kids) : 1;
      grow(start, d.clone().addScaledVector(side, wide).normalize(), length * (level === 0 ? o.limb * taper : 0.68) * (0.8 + rng() * 0.4), radius * 0.52, level + 1);
    }
  };
  grow(new V(0, 0, 0), new V((rng() - 0.5) * 0.16, 1, (rng() - 0.5) * 0.16).normalize(), o.height * o.fork, o.trunk, 0);
  const centre = tips.reduce((s, t) => s.add(t.p), new V()).divideScalar(tips.length);
  const every = far ? 2 : 1;
  tips.forEach(({ p }, i) => {
    if (i % every) return;
    const n = far ? 1 : o.leaves;
    for (let k = 0; k < n; k++) {
      const q = p.clone().add(randomUnit(rng).multiplyScalar(far ? 0.2 : o.radius * (0.35 + rng() * 0.65)));
      q.y -= o.droop * rng() * 0.8;
      const out = q.clone().sub(centre);
      const depth = clamp(out.length() / (o.height * 0.34)) * 0.75 + 0.25;
      const round = out.normalize().add(new V(0, 0.35, 0)).normalize();
      const face = far ? round.clone().add(randomUnit(rng).multiplyScalar(0.5)).normalize() : randomUnit(rng);
      const up = o.droop > 0.3 ? new V(0, 1, 0) : randomUnit(rng);
      const right = new V().crossVectors(up, face).normalize();
      up.crossVectors(face, right).normalize();
      b.card(q, right, up, o.leaf * (far ? 2 : 0.8 + rng() * 0.4), o.tile, round, sway(q.y) + 0.04, 1, depth);
      if (far) b.card(q, up, face, o.leaf * 1.8, o.tile, round, sway(q.y) + 0.04, 1, depth);
    }
  });
  return b.build();
}

/** A flowering vine that winds up a trunk. It has to know how the trunk bends. */
function vine(kind: 'oak' | 'pine', far: boolean): THREE.BufferGeometry {
  const rng = makeRng(kind === 'oak' ? 131 : 137);
  const b = new Builder();
  const tall = kind === 'oak' ? 9.5 : 15.5;
  const line = kind === 'oak' ? trunkLine(OAK) : pineTrunk();
  const top = kind === 'oak' ? 3.7 : 5.6;
  const at = (y: number): { p: THREE.Vector3; r: number } => {
    let i = 0;
    while (i < line.points.length - 2 && line.points[i + 1]!.y < y) i++;
    const [p, q] = [line.points[i]!, line.points[i + 1]!];
    const f = clamp((y - p.y) / (q.y - p.y));
    return { p: p.clone().lerp(q, f), r: lerp(line.radii[i]!, line.radii[i + 1]!, f) };
  };
  const sway = (y: number): number => clamp(y / tall) ** (kind === 'oak' ? 1.6 : 1.7);
  const tiles = [LEAF_TILE.birch, LEAF_TILE.oak, LEAF_TILE.gorse] as const;
  for (let s = 0; s < 3; s++) {
    const start = (s / 3) * 6.283 + rng();
    const wind = 2.3 + rng() * 0.9;
    const steps = far ? 8 : 26;
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= steps; i++) {
      const y = 0.05 + (i / steps) * top * (0.8 + 0.1 * s);
      const { p, r } = at(y);
      const a = start + y * wind * 0.62;
      points.push(p.add(new V(Math.cos(a) * (r + 0.03), 0, Math.sin(a) * (r + 0.03))));
    }
    b.tube(points, points.map((_, i) => lerp(0.034, 0.014, i / steps)), far ? 3 : 5, (p) => sway(p.y));
    const each = far ? 1 : 3;
    points.forEach((p, i) => {
      if (i < 2) return;
      const { p: mid } = at(p.y);
      const out = p.clone().sub(mid).setY(0).normalize();
      for (let k = 0; k < each; k++) {
        const flower = rng() < 0.3;
        const q = p.clone().addScaledVector(out, 0.04 + rng() * 0.12).add(randomUnit(rng).multiplyScalar(0.16));
        const face = out.clone().add(randomUnit(rng).multiplyScalar(0.7)).normalize();
        const right = new V().crossVectors(new V(0, 1, 0), face).normalize();
        const up = new V().crossVectors(face, right).normalize();
        const size = (flower ? 0.15 : 0.24) * (far ? 1.7 : 0.8 + rng() * 0.5);
        b.card(q, right, up, size, flower ? tiles[2] : tiles[k % 2]!, out.clone().add(new V(0, 0.4, 0)).normalize(), sway(q.y) + 0.03, 0.9, 0.62 + 0.38 * rng());
      }
    });
    // Loose ends hang down from the first branches.
    if (far) continue;
    const { p, r } = at(top * (0.72 + 0.08 * s));
    const a = start + 1.3;
    const out = new V(Math.cos(a), 0, Math.sin(a));
    const hang = [0, 1, 2, 3, 4].map((i) => p.clone().addScaledVector(out, r + 0.05 + 0.34 * Math.sin(i * 0.55)).add(new V(0, -i * 0.42, 0)));
    b.tube(hang, [0.016, 0.015, 0.013, 0.011, 0.006], 4, (q) => sway(q.y) + 0.05);
    for (const q of hang.slice(1)) {
      const right = new V().crossVectors(new V(0, 1, 0), out).normalize();
      b.card(q, right, new V(0, 1, 0), 0.2, LEAF_TILE.birch, out, sway(q.y) + 0.07, 1.2, 0.9);
      if (rng() < 0.6) b.card(q.clone().addScaledVector(out, 0.05), right, new V(0, 1, 0), 0.13, LEAF_TILE.gorse, out, sway(q.y) + 0.07, 1.2, 1);
    }
  }
  return b.build();
}

export const growVines = (): Record<'oak' | 'pine', { near: THREE.BufferGeometry; far: THREE.BufferGeometry }> => ({
  oak: { near: vine('oak', false), far: vine('oak', true) }, pine: { near: vine('pine', false), far: vine('pine', true) },
});

function gorse(far: boolean): THREE.BufferGeometry {
  const rng = makeRng(97);
  const b = new Builder();
  const n = far ? 9 : 34;
  for (let k = 0; k < n; k++) {
    const out = randomUnit(rng);
    out.y = Math.abs(out.y) * 0.9;
    const p = new V(out.x * 0.85, 0.12 + out.y * 0.95, out.z * 0.85).multiplyScalar(0.6 + rng() * 0.4);
    const face = out.clone().add(randomUnit(rng).multiplyScalar(0.55)).normalize();
    const right = new V().crossVectors(new V(0, 1, 0), face).normalize();
    const up = new V().crossVectors(face, right).normalize();
    const round = new V(out.x, out.y + 0.45, out.z).normalize();
    b.card(p, right, up, (far ? 0.72 : 0.44) * (0.85 + rng() * 0.3), LEAF_TILE.gorse, round, 0.05 * p.y, 0.35, clamp(0.35 + p.y * 0.7));
  }
  return b.build();
}

export function growAll(): Record<Species, TreeShape> {
  const birch: Crown = { seed: 47, height: 10.5, trunk: 0.15, radius: 0.7, fork: 0.92, limbs: 9, spread: 0.85, tile: LEAF_TILE.birch, leaf: 0.46, leaves: 4, droop: 0.4, from: 0.3, limb: 0.2 };
  const thorn: Crown = { seed: 59, height: 4.2, trunk: 0.15, radius: 0.5, fork: 0.42, limbs: 4, spread: 1.05, tile: LEAF_TILE.oak, leaf: 0.32, leaves: 6, droop: 0, from: 0.5, limb: 0.7 };
  const shape = (make: (far: boolean) => THREE.BufferGeometry): TreeShape => {
    const near = make(false);
    near.computeBoundingBox();
    const box = near.boundingBox!;
    return {
      near, far: make(true), height: box.max.y,
      reach: Math.max(box.max.x, box.max.z, -box.min.x, -box.min.z),
    };
  };
  return {
    pine: shape(pine),
    oak: shape((f) => broadleaf(OAK, f)),
    birch: shape((f) => broadleaf(birch, f)),
    thorn: shape((f) => broadleaf(thorn, f)),
    gorse: shape(gorse),
  };
}
