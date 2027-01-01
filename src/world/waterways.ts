import { clamp, smoothstep, wrapAngle } from '../core/math.ts';
import { nearestOnLine } from '../core/spline.ts';
import { RIVER_HALF_WIDTH, TARN } from './layout.ts';
import { lean } from './streams.ts';
import type { Ground, River } from './terrain.ts';

/** Half the width of the drawn river, a little more than its bed so the banks hide its edge. */
export const RIBBON = RIVER_HALF_WIDTH + 5;

/** How far the tarn's sheet of water reaches in one direction. It stops short where the river takes over. */
export function tarnReach(ground: Ground, dx: number, dz: number): number {
  const out = ground.terrain.river.points.find(([x, z]) => Math.hypot(x - TARN.x, z - TARN.z) > TARN.radius)!;
  const off = Math.abs(wrapAngle(Math.atan2(dz, dx) - Math.atan2(out[1] - TARN.z, out[0] - TARN.x)));
  return TARN.radius + 1 + 17 * smoothstep(0.17, 0.34, off);
}

/** Near the sea the river's own level gives way to the tide, and at low water to its bed. */
export function riverSurface(level: number, bed: number, sea: number): number {
  const own = smoothstep(0.05, 1.4, level);
  return own * level + (1 - own) * Math.min(level, Math.max(bed + 0.22, sea - 0.04));
}

/** Metres from the nearest stream's edge; below zero is in its bed. */
export function toStream(ground: Ground, x: number, z: number): number {
  let best = Infinity;
  for (const s of ground.terrain.streams) {
    const [x0, x1, z0, z1] = boxOf(s);
    if (x < x0 - 60 || x > x1 + 60 || z < z0 - 60 || z > z1 + 60) continue;
    // Pools are wider than the stream that fills them.
    const pool = s.falls.reduce((most, f) => {
      const out = lean(f.top - f.foot) + 3.5;
      return Math.max(most, 5.5 * Math.exp(-(((x - f.x - f.dx * out) ** 2 + (z - f.z - f.dz * out) ** 2) / 50)));
    }, 0);
    best = Math.min(best, nearestOnLine(s.points, x, z).dist - s.half - pool);
  }
  return best;
}

/** Level of the tarn, the river or a stream at a spot, or -Infinity. */
export function freshWaterAt(ground: Ground, x: number, z: number, sea: number): number {
  const tx = x - TARN.x;
  const tz = z - TARN.z;
  const r = Math.hypot(tx, tz);
  if (r < TARN.radius - 6 || (r < TARN.radius + 18 && r < tarnReach(ground, tx, tz))) {
    // A stream still runs above the tarn where it comes in.
    return r > TARN.radius - 25 ? Math.max(TARN.level, streamAt(ground, x, z, sea)) : TARN.level;
  }
  const river = alongLine(ground, ground.terrain.river, RIBBON, x, z, sea);
  return river > -Infinity ? river : streamAt(ground, x, z, sea);
}

function streamAt(ground: Ground, x: number, z: number, sea: number): number {
  for (const s of ground.terrain.streams) {
    const level = alongLine(ground, s, s.half + 8, x, z, sea);
    if (level > -Infinity) return level;
  }
  return -Infinity;
}

/** The boxes round each course, so that most of the island is ruled out at once. */
const boxes = new WeakMap<River, readonly [number, number, number, number]>();
function boxOf(line: River): readonly [number, number, number, number] {
  let b = boxes.get(line);
  if (!b) {
    const [xs, zs] = [line.points.map((p) => p[0]), line.points.map((p) => p[1])];
    boxes.set(line, b = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]);
  }
  return b;
}

/** Level of one water at a spot no further than `reach` from its middle, or -Infinity. */
function alongLine(ground: Ground, line: River, reach: number, x: number, z: number, sea: number): number {
  const [x0, x1, z0, z1] = boxOf(line);
  if (x < x0 - reach || x > x1 + reach || z < z0 - reach || z > z1 + reach) return -Infinity;
  const { points, levels } = line;
  let best = reach * reach;
  let found = -Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i]!;
    const [bx, bz] = points[i + 1]!;
    if (Math.abs(ax - x) > 20 || Math.abs(az - z) > 20) continue;
    const dx = bx - ax;
    const dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
    const d = (ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2;
    if (d >= best) continue;
    best = d;
    if (line.widths && d > (line.widths[i]! + (line.widths[i + 1]! - line.widths[i]!) * t) ** 2) {
      found = -Infinity;
      continue;
    }
    const at = (k: number): number => riverSurface(levels[k]!, ground.height(...points[k]!), sea);
    found = at(i) + (at(i + 1) - at(i)) * t;
  }
  return found;
}
