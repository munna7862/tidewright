import { clamp, lerp } from '../core/math.ts';

/** Distance to the skin of something soft; below zero is inside. */
export type Field3 = (x: number, y: number, z: number) => number;
export type P3 = readonly [number, number, number];

/** Length of a vector. Much quicker than Math.hypot, and this is asked a million times. */
export const long3 = (x: number, y: number, z = 0): number => Math.sqrt(x * x + y * y + z * z);

export const smin = (a: number, b: number, k: number): number => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k);
  return b + (a - b) * h - k * h * (1 - h);
};
export const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);

/** A limb: thick at one end, thin at the other. */
export function limb(a: P3, b: P3, ra: number, rb: number): Field3 {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const long = dx * dx + dy * dy + dz * dz;
  return (x, y, z) => {
    const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / long);
    return long3(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - lerp(ra, rb, t);
  };
}

export function egg(c: P3, r: P3): Field3 {
  const least = Math.min(...r);
  return (x, y, z) => {
    const [a, b, d] = [(x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]];
    const k = long3(a, b, d);
    const g = long3(a / r[0], b / r[1], d / r[2]);
    return g < 1e-6 ? -least : (k * (k - 1)) / g;
  };
}

/** A trunk given by slices: height, half width, half depth, and how far back its middle lies. */
export function trunk(rows: readonly (readonly [number, number, number, number])[]): Field3 {
  return (x, y, z) => {
    let i = 0;
    while (i < rows.length - 2 && y > rows[i + 1]![0]) i++;
    const [p, q] = [rows[i]!, rows[i + 1]!];
    const t = clamp((y - p[0]) / (q[0] - p[0]));
    const s = t * t * (3 - 2 * t);
    const [w, d, back] = [lerp(p[1], q[1], s), lerp(p[2], q[2], s), lerp(p[3], q[3], s)];
    // A little squarer than an ellipse, as people are.
    const e = (Math.abs(x / w) ** 2.3 + Math.abs((z - back) / d) ** 2.3) ** (1 / 2.3);
    const side = (e - 1) * Math.min(w, d);
    const over = Math.max(rows[0]![0] - y, y - rows.at(-1)![0]);
    return over > 0 ? long3(Math.max(side, 0), over) : Math.max(side, over);
  };
}

export interface Skin { position: number[]; normal: number[]; index: number[] }

/** The same as `mesh`, in many small steps, for while the game runs. */
export function* meshing(f: Field3, lo: P3, hi: P3, cell: number): Generator<void, Skin> {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i]! - lo[i]!) / cell) + 1) as [number, number, number];
  const [nx, ny, nz] = n;
  const v = new Float32Array(nx * ny * nz);
  // Blocks that lie well inside or well outside need no closer look, and that is most of them.
  const B = 3;
  const wide = cell * B * Math.sqrt(3) * 0.5 * 1.55 + cell;
  for (let c = 0; c < nz; c += B) for (let b = 0; b < ny; b += B) for (let a = 0; a < nx; a += B) {
    if (a === 0) yield;
    const mid = f(lo[0] + (a + B / 2) * cell, lo[1] + (b + B / 2) * cell, lo[2] + (c + B / 2) * cell);
    const far = Math.abs(mid) > wide;
    for (let k = c; k < Math.min(nz, c + B); k++) for (let j = b; j < Math.min(ny, b + B); j++) for (let i = a; i < Math.min(nx, a + B); i++) {
      v[i + j * nx + k * nx * ny] = far ? mid : f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
    }
  }
  const out: Skin = { position: [], normal: [], index: [] };
  const id = new Int32Array(nx * ny * nz).fill(-1);
  const step = [1, nx, nx * ny] as const;
  const e = cell * 0.5;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    if (i === 0 && j % 8 === 0) yield;
    const at = i + j * nx + k * nx * ny;
    let [sx, sy, sz, hits] = [0, 0, 0, 0];
    for (let c = 0; c < 8; c++) {
      const a = [c & 1, (c >> 1) & 1, (c >> 2) & 1] as const;
      const va = v[at + a[0] * step[0] + a[1] * step[1] + a[2] * step[2]]!;
      for (let d = 0; d < 3; d++) {
        if (a[d]) continue;
        const vb = v[at + a[0] * step[0] + a[1] * step[1] + a[2] * step[2] + step[d]!]!;
        if (va < 0 === vb < 0) continue;
        const t = va / (va - vb);
        sx += a[0] + (d === 0 ? t : 0);
        sy += a[1] + (d === 1 ? t : 0);
        sz += a[2] + (d === 2 ? t : 0);
        hits++;
      }
    }
    if (!hits) continue;
    let [x, y, z] = [lo[0] + (i + sx / hits) * cell, lo[1] + (j + sy / hits) * cell, lo[2] + (k + sz / hits) * cell];
    // One step along the slope puts the corner right on the skin.
    const slope = (): [number, number, number, number] => {
      const g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)] as const;
      const l = long3(g[0], g[1], g[2]) || 1;
      return [g[0] / l, g[1] / l, g[2] / l, l / cell];
    };
    const g = slope();
    const off = clamp(f(x, y, z) / Math.max(0.3, g[3]), -cell * 0.5, cell * 0.5);
    [x, y, z] = [x - g[0] * off, y - g[1] * off, z - g[2] * off];
    const m = g;
    id[at] = out.position.length / 3;
    out.position.push(x, y, z);
    out.normal.push(m[0], m[1], m[2]);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const at = i + j * nx + k * nx * ny;
    for (let d = 0; d < 3; d++) {
      const [a, b] = [v[at]! < 0, v[at + step[d]!]! < 0];
      if (a === b) continue;
      const [p, q] = [step[(d + 1) % 3]!, step[(d + 2) % 3]!];
      const c = [id[at]!, id[at - p]!, id[at - p - q]!, id[at - q]!];
      if (c.some((w) => w < 0)) continue;
      if (a) out.index.push(c[0]!, c[1]!, c[2]!, c[0]!, c[2]!, c[3]!);
      else out.index.push(c[0]!, c[2]!, c[1]!, c[0]!, c[3]!, c[2]!);
    }
  }
  return out;
}

/** Runs something that was made to go in small steps to its end. */
export function finish<T>(work: Generator<void, T>): T {
  for (;;) {
    const r = work.next();
    if (r.done) return r.value;
  }
}

/** Finds the skin of a field inside a box, with corners `cell` metres apart. Corners are put where the skin passes, so it is smooth. */
export const mesh = (f: Field3, lo: P3, hi: P3, cell: number): Skin => finish(meshing(f, lo, hi, cell));
