/** Draws the island from above, to check its shape without opening the game. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { clamp } from '../src/core/math.ts';
import { HALF, PLACES, WORLD_SIZE } from '../src/world/layout.ts';
import { Ground, buildTerrain } from '../src/world/terrain.ts';
import { encodePng } from './png.ts';

const started = performance.now();
const ground = new Ground(buildTerrain());
console.log(`Built in ${((performance.now() - started) / 1000).toFixed(1)} s`);
const px = 1024;
const out = new Uint8Array(px * px * 3);
let top = -Infinity;
let landCells = 0;
for (let j = 0; j < px; j++) {
  for (let i = 0; i < px; i++) {
    const x = (i / px) * WORLD_SIZE - HALF;
    const z = (j / px) * WORLD_SIZE - HALF;
    const y = ground.height(x, z);
    top = Math.max(top, y);
    if (y > 0) landCells++;
    const [gx, gz] = ground.gradient(x, z, 2);
    const inv = 1 / Math.hypot(gx, gz, 1);
    const light = clamp((-gx * -0.6 - gz * -0.6 + 0.62) * inv);
    const slope = Math.hypot(gx, gz);
    let c: [number, number, number];
    if (y < 0) c = [30 + y, 90 + y * 1.6, 130 + y * 1.4];
    else if (y < 2.6) c = [214, 196, 150];
    else if (slope > 0.85) c = [130, 122, 112];
    else c = [96 + y * 0.35, 128 + y * 0.1, 70 + y * 0.3];
    const p = ground.mask(x, z, 0);
    if (p > 0.4) c = [170, 130, 90];
    const s = (0.35 + 0.85 * light) * (y > 0 ? ground.mask(x, z, 3) : 1);
    for (let q = 0; q < 3; q++) out[(j * px + i) * 3 + q] = clamp(c[q]! * s, 0, 255);
  }
}
for (const p of PLACES) {
  const i = Math.round(((p.x + HALF) / WORLD_SIZE) * px);
  const j = Math.round(((p.z + HALF) / WORLD_SIZE) * px);
  for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) out.set([230, 40, 40], ((j + b) * px + i + a) * 3);
  console.log(p.name.padEnd(18), ground.height(p.x, p.z).toFixed(1));
}
mkdirSync('shots', { recursive: true });
writeFileSync('shots/map.png', encodePng(px, px, out));
console.log(`Highest ${top.toFixed(0)} m, land ${((landCells / px / px) * (WORLD_SIZE / 1000) ** 2).toFixed(2)} km²`);
{
  const { height, size } = ground.terrain;
  let best = 0;
  height.forEach((h, k) => { if (h > height[best]!) best = k; });
  console.log('Summit at', (best % size) * 1.25 - HALF, Math.floor(best / size) * 1.25 - HALF);
  const { points, levels } = ground.terrain.river;
  console.log('River', points.filter((_, i) => i % 6 === 0).map(([x, z], i) => `${x.toFixed(0)},${z.toFixed(0)}:${levels[i * 6]!.toFixed(1)}`).join(' '));
}
