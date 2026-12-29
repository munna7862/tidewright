import { length2 } from './math.ts';

export type Pt = readonly [number, number];

/** Catmull-Rom through 2D points, resampled about every `step` metres. */
export function resample(points: readonly Pt[], step: number): Pt[] {
  if (points.length < 2) return points.slice();
  const out: Pt[] = [];
  const at = (i: number): Pt => {
    if (i < 0) {
      const [a, b] = [points[0]!, points[1]!];
      return [2 * a[0] - b[0], 2 * a[1] - b[1]];
    }
    if (i >= points.length) {
      const [a, b] = [points[points.length - 1]!, points[points.length - 2]!];
      return [2 * a[0] - b[0], 2 * a[1] - b[1]];
    }
    return points[i]!;
  };
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const n = Math.max(1, Math.ceil(length2(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(points[points.length - 1]!);
  return out;
}

/** Nearest point on a polyline: distance, and how far along it from 0 to 1. */
export function nearestOnLine(line: readonly Pt[], x: number, y: number): { dist: number; t: number } {
  let best = Infinity;
  let bestT = 0;
  const segs = line.length - 1;
  for (let i = 0; i < segs; i++) {
    const a = line[i]!;
    const b = line[i + 1]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? ((x - a[0]) * dx + (y - a[1]) * dy) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = x - a[0] - dx * t;
    const ey = y - a[1] - dy * t;
    const d = ex * ex + ey * ey;
    if (d < best) {
      best = d;
      bestT = (i + t) / segs;
    }
  }
  return { dist: Math.sqrt(best), t: bestT };
}
