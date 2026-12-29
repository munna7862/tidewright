import { clamp, smoothstep, wrapAngle } from '../core/math.ts';
import { RIVER_HALF_WIDTH, TARN } from './layout.ts';
import type { Ground } from './terrain.ts';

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

/** Level of the tarn or the river at a spot, or -Infinity. */
export function freshWaterAt(ground: Ground, x: number, z: number, sea: number): number {
  const tx = x - TARN.x;
  const tz = z - TARN.z;
  const r = Math.hypot(tx, tz);
  if (r < TARN.radius - 6 || (r < TARN.radius + 18 && r < tarnReach(ground, tx, tz))) return TARN.level;
  const { points, levels } = ground.terrain.river;
  let best = RIBBON * RIBBON;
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
    const at = (k: number): number => riverSurface(levels[k]!, ground.height(...points[k]!), sea);
    found = at(i) + (at(i + 1) - at(i)) * t;
  }
  return found;
}
