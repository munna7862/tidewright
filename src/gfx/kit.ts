import * as THREE from 'three';

/** What a surface is made of. The craft shader knows how each one looks. */
export const STUFF = {
  limewash: 0, wood: 1, iron: 2, cloth: 3, stone: 4, shingle: 5, glass: 6, flour: 7, brass: 8, paint: 9, rope: 10, lens: 11, earth: 12, cane: 13,
} as const;
export type Stuff = keyof typeof STUFF;

export interface Finish {
  stuff: Stuff;
  /** 0 to 1: dark to light, or how weathered. */
  tone?: number;
  /** How much sky this surface sees; low indoors. */
  sky?: number;
  glow?: number;
}

const V = THREE.Vector3;
type P3 = readonly [number, number, number];

/** Builds things out of beams, drums and boards, with texture coordinates in metres. */
export class Kit {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly mat: number[] = [];
  private readonly index: number[] = [];
  private readonly stack: THREE.Matrix4[] = [new THREE.Matrix4()];

  /** Runs `fn` with everything it builds moved by `m`. */
  at(m: THREE.Matrix4, fn: () => void): this {
    this.stack.push(this.stack.at(-1)!.clone().multiply(m));
    fn();
    this.stack.pop();
    return this;
  }

  move(x: number, y: number, z: number, fn: () => void): this {
    return this.at(new THREE.Matrix4().makeTranslation(x, y, z), fn);
  }

  turn(axis: 'x' | 'y' | 'z', angle: number, fn: () => void): this {
    const m = new THREE.Matrix4();
    if (axis === 'x') m.makeRotationX(angle);
    else if (axis === 'y') m.makeRotationY(angle);
    else m.makeRotationZ(angle);
    return this.at(m, fn);
  }

  private vertex(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, f: Finish): number {
    const m = this.stack.at(-1)!;
    const q = p.clone().applyMatrix4(m);
    const k = n.clone().transformDirection(m);
    this.position.push(q.x, q.y, q.z);
    this.normal.push(k.x, k.y, k.z);
    this.uv.push(u, v);
    this.mat.push(STUFF[f.stuff], f.tone ?? 0.5, f.sky ?? 1, f.glow ?? 0);
    return this.position.length / 3 - 1;
  }

  /** Four corners in order around the face. */
  face(corners: readonly THREE.Vector3[], f: Finish, shift = 0): this {
    const [a, b, c, d] = corners as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const n = new V().subVectors(b, a).cross(new V().subVectors(d, a)).normalize();
    const w = a.distanceTo(b);
    const h = a.distanceTo(d);
    const i = this.vertex(a, n, shift, 0, f);
    this.vertex(b, n, shift + w, 0, f);
    this.vertex(c, n, shift + w, h, f);
    this.vertex(d, n, shift, h, f);
    this.index.push(i, i + 1, i + 2, i, i + 2, i + 3);
    return this;
  }

  /** A box. The grain of wood runs along its longest side. */
  box(cx: number, cy: number, cz: number, w: number, h: number, d: number, f: Finish): this {
    const x = w / 2;
    const y = h / 2;
    const z = d / 2;
    const c = (sx: number, sy: number, sz: number): THREE.Vector3 => new V(cx + sx * x, cy + sy * y, cz + sz * z);
    const shift = Math.abs(cx * 3.7 + cy * 1.3 + cz * 2.9) % 7;
    const faces: [THREE.Vector3[], 0 | 1 | 2, 0 | 1 | 2][] = [
      [[c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)], 0, 1],
      [[c(1, -1, -1), c(-1, -1, -1), c(-1, 1, -1), c(1, 1, -1)], 0, 1],
      [[c(1, -1, 1), c(1, -1, -1), c(1, 1, -1), c(1, 1, 1)], 2, 1],
      [[c(-1, -1, -1), c(-1, -1, 1), c(-1, 1, 1), c(-1, 1, -1)], 2, 1],
      [[c(-1, 1, 1), c(1, 1, 1), c(1, 1, -1), c(-1, 1, -1)], 0, 2],
      [[c(-1, -1, -1), c(1, -1, -1), c(1, -1, 1), c(-1, -1, 1)], 0, 2],
    ];
    const size = [w, h, d];
    const long = size.indexOf(Math.max(w, h, d));
    for (const [corners, across] of faces) {
      // Turn the face so that its v runs along the grain.
      this.face(across === long ? [corners[1]!, corners[2]!, corners[3]!, corners[0]!] : corners, f, shift);
    }
    return this;
  }

  /** A squared timber or rod from one point to another. */
  beam(from: P3, to: P3, w: number, h: number, f: Finish): this {
    const a = new V(...from);
    const b = new V(...to);
    const dir = b.clone().sub(a);
    const len = dir.length();
    dir.normalize();
    const side = Math.abs(dir.y) > 0.98 ? new V(1, 0, 0) : new V(0, 1, 0).cross(dir).normalize();
    // Right-handed, or the timber is drawn inside out.
    const up = side.clone().cross(dir);
    const m = new THREE.Matrix4().makeBasis(side, dir, up).setPosition(a.add(b).multiplyScalar(0.5));
    return this.at(m, () => this.box(0, 0, 0, w, len, h, f));
  }

  /** A shape turned on a lathe: pairs of radius and height, drawn from the outside unless `inside`. */
  lathe(profile: readonly (readonly [number, number])[], sides: number, f: Finish, options: {
    inside?: boolean; from?: number; to?: number; sharp?: boolean;
  } = {}): this {
    const from = options.from ?? 0;
    const to = options.to ?? Math.PI * 2;
    const flip = options.inside ? -1 : 1;
    let along = 0;
    for (let i = 0; i < profile.length - 1; i++) {
      const [r0, y0] = profile[i]!;
      const [r1, y1] = profile[i + 1]!;
      const len = Math.hypot(r1 - r0, y1 - y0);
      const slope = (a: readonly [number, number], b: readonly [number, number]): [number, number] => {
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
      };
      const own = slope(profile[i]!, profile[i + 1]!);
      const before = i > 0 && !options.sharp ? slope(profile[i - 1]!, profile[i]!) : own;
      const after = i < profile.length - 2 && !options.sharp ? slope(profile[i + 1]!, profile[i + 2]!) : own;
      const mean = (a: [number, number], b: [number, number]): [number, number] =>
        a[0] * b[0] + a[1] * b[1] < 0.5 ? own : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const n0 = mean(before, own);
      const n1 = mean(own, after);
      const base = this.position.length / 3;
      const wide = Math.max(r0, r1);
      for (let k = 0; k <= sides; k++) {
        const a = from + ((to - from) * k) / sides;
        const c = Math.cos(a);
        const s = Math.sin(a);
        this.vertex(new V(c * r0, y0, s * r0), new V(c * n0[0], n0[1], s * n0[0]).multiplyScalar(flip), a * wide, along, f);
        this.vertex(new V(c * r1, y1, s * r1), new V(c * n1[0], n1[1], s * n1[0]).multiplyScalar(flip), a * wide, along + len, f);
      }
      for (let k = 0; k < sides; k++) {
        const a = base + k * 2;
        if (flip > 0) this.index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        else this.index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
      along += len;
    }
    return this;
  }

  /** A solid drum standing on y, with both ends closed. */
  drum(r: number, y0: number, y1: number, sides: number, f: Finish): this {
    return this.lathe([[0.0001, y0], [r, y0], [r, y1], [0.0001, y1]], sides, f, { sharp: true });
  }

  /** A wooden gear lying flat: rim, spokes and pegs. `up` puts the pegs on its face, as brake wheels have them. */
  gear(teeth: number, pitch: number, thick: number, f: Finish, face = false): this {
    const r = teeth * pitch;
    const t = thick / 2;
    const rim = Math.min(0.16, r * 0.3);
    const depth = pitch * 2.6;
    const out = face ? r : r - depth * 0.5;
    this.lathe([[out - rim, -t], [out, -t], [out, t], [out - rim, t], [out - rim, -t]], Math.max(24, teeth), f, { sharp: true });
    const n = r > 0.5 ? 6 : 4;
    for (let i = 0; i < n / 2; i++) {
      this.turn('y', (i / n) * Math.PI * 2, () => this.box(0, 0, 0, (out - rim * 0.6) * 2, thick * 0.62, Math.min(0.15, r * 0.3), f));
    }
    this.drum(Math.min(0.17, r * 0.4), -t * 1.25, t * 1.25, 10, { ...f, tone: 0.3 });
    const peg: Finish = { stuff: 'wood', tone: 0.85, sky: f.sky ?? 1 };
    const wide = Math.PI * pitch * 0.9;
    for (let i = 0; i < teeth; i++) {
      this.turn('y', (i / teeth) * Math.PI * 2, () => {
        if (face) this.box(r - rim * 0.45, t + depth * 0.5, 0, rim * 0.6, depth, wide, peg);
        else this.box(r, 0, 0, depth, thick * 0.8, wide, peg);
      });
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.mat, 4));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    return g;
  }
}
