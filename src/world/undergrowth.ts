import { clamp, smoothstep } from '../core/math.ts';
import { hash2, noise2 } from '../core/noise.ts';
import { HALF, LOCK, QUAY, TARN } from './layout.ts';
import { shelter, STRIDE, type Scatter } from './scatter.ts';
import type { Ground } from './terrain.ts';
import { freshWaterAt, toStream } from './waterways.ts';

/** Low plants that fill the forest floor and the banks. Nobody bumps into them. */
export const UNDER = ['fern', 'taro', 'hibiscus', 'reed'] as const;
export type Under = (typeof UNDER)[number];

const CELL = 2.3;
const SEED = 6151;

/** Where each low plant grows, as lists like those of the trees. `share` thins them out. */
export function undergrowth(ground: Ground, trees: Scatter, share = 1): Record<Under, Float32Array> {
  const out: Record<Under, number[]> = { fern: [], taro: [], hibiscus: [], reed: [] };
  const river = ground.terrain.river.points;
  // Shade is where trees stand close: counted in squares of 8 m.
  const shade = new Map<number, number>();
  const square = (x: number, z: number): number => Math.floor((z + HALF) / 8) * 1000 + Math.floor((x + HALF) / 8);
  for (const list of Object.values(trees.plants)) for (let i = 0; i < list.length; i += STRIDE) shade.set(square(list[i]!, list[i + 2]!), (shade.get(square(list[i]!, list[i + 2]!)) ?? 0) + 1);
  const wet = (x: number, z: number): number => {
    let best = 1e9;
    for (let i = 0; i < river.length; i += 2) best = Math.min(best, (river[i]![0] - x) ** 2 + (river[i]![1] - z) ** 2);
    return Math.min(Math.sqrt(best) - 7.6, toStream(ground, x, z) - 1.2);
  };
  const n = Math.floor((HALF * 2) / CELL);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const h = (k: number): number => hash2(i, j, SEED + k);
      if (h(0) > share) continue;
      const x = (i + h(1)) * CELL - HALF;
      const z = (j + h(2)) * CELL - HALF;
      const y = ground.height(x, z);
      if (y < 3 || y > 190) continue;
      const moist = ground.mask(x, z, 1);
      // Only the banks reach past this, so most of the island needs no measuring.
      const bank = moist > 0.55 ? wet(x, z) : 99;
      if (bank < 0 || (Math.hypot(x - TARN.x, z - TARN.z) < TARN.radius + 40 && y < TARN.level + 0.15)) continue;
      const dark = clamp((shade.get(square(x, z)) ?? 0) / 2);
      const wants = Math.max(dark * 0.75, shelter(ground, x, z, y)) * (0.5 + 0.5 * dark);
      if (bank < 9 && freshWaterAt(ground, x, z, 0) > y + 0.05) continue;
      const edge = smoothstep(7, 1, bank);
      const chance = 0.85 * wants + 0.5 * edge;
      if (h(3) > chance || ground.slope(x, z, 1.5) > 0.85) continue;
      if (ground.mask(x, z, 0) > 0.04 || (Math.abs(z - LOCK.z) < 16 && x > LOCK.pool.x0 - 14 && x < QUAY.basin.x1)) continue;
      const mild = smoothstep(60, 330, z + 0.25 * x) * smoothstep(-640, -260, x) * smoothstep(70, 45, y);
      const clump = (k: number): number => 0.2 + 1.6 * smoothstep(-0.2, 0.45, noise2(x / 15, z / 15, SEED + 20 + k));
      const weights: [Under, number][] = [
        ['fern', (0.9 - 0.5 * mild) * clump(0) * (1 - 0.6 * edge)], ['taro', mild * (0.35 + 0.8 * edge) * clump(1)],
        ['hibiscus', mild * 0.2 * clump(2) * (1 - 0.7 * edge)], ['reed', 1.5 * edge * smoothstep(3.2, 0.5, bank) * clump(3)],
      ];
      let pick = h(4) * weights.reduce((sum, [, w]) => sum + w, 0);
      const kind = (weights.find(([, w]) => (pick -= w) <= 0) ?? weights[0]!)[0];
      const [gx, gz] = ground.gradient(x, z, 1);
      out[kind].push(x, y - 0.04, z, (kind === 'fern' ? 0.95 : 0.75) + 0.7 * h(5) ** 2, h(6) * Math.PI * 2, h(7), -gx * 0.5, -gz * 0.5);
    }
  }
  return Object.fromEntries(UNDER.map((k) => [k, new Float32Array(out[k])])) as Record<Under, Float32Array>;
}
