import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Player, type Footing } from '../src/game/player.ts';
import { resample } from '../src/core/spline.ts';
import { PADS, PATHS, TARN } from '../src/world/layout.ts';
import { scatter, Solids, SPECIES, STRIDE } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';
import { freshWaterAt } from '../src/world/waterways.ts';

const ground = new Ground(buildTerrain());
const began = performance.now();
const all = scatter(ground);
const took = performance.now() - began;

test('the island is planted, richly but not absurdly, and quickly', (t) => {
  const counts = Object.fromEntries(SPECIES.map((s) => [s, all.plants[s].length / STRIDE]));
  const rocks = all.rocks.reduce((n, r) => n + r.length / STRIDE, 0);
  t.diagnostic(`${JSON.stringify(counts)} rocks ${rocks}, ${took.toFixed(0)} ms`);
  for (const s of SPECIES) assert.ok(counts[s]! > (s === 'banana' ? 50 : 90), `${s}: ${counts[s]}`);
  const trees = counts.pine! + counts.oak! + counts.birch!;
  assert.ok(trees > 16000 && trees < 32000, `${trees} trees`);
  assert.ok(rocks > 1500 && rocks < 9000, `${rocks} rocks`);
  assert.ok(took < 5000);
});

test('nothing grows in water, on paths or on building ground', () => {
  for (const s of SPECIES) {
    const list = all.plants[s];
    for (let i = 0; i < list.length; i += STRIDE) {
      const [x, y, z] = [list[i]!, list[i + 1]!, list[i + 2]!];
      assert.ok(y > 1.5);
      assert.ok(freshWaterAt(ground, x, z, 0) < y + 0.4, `${s} in water at ${x.toFixed(0)},${z.toFixed(0)}`);
      assert.ok(Math.hypot(x - TARN.x, z - TARN.z) > TARN.radius);
      for (const p of PADS) assert.ok(Math.hypot(x - p.x, z - p.z) > p.inner);
      assert.ok(ground.mask(x, z, 0) < 0.3, `${s} on a path at ${x.toFixed(0)},${z.toFixed(0)}`);
    }
  }
});

test('rocks can be walked around and stood on, and never throw you about', () => {
  const solids = new Solids(all.solids);
  const world: Footing = {
    height: (x, z, y) => Math.max(ground.height(x, z), solids.floor(x, z, y)),
    water: () => -Infinity,
    push: (x, z, y, r) => solids.push(x, z, y, r),
  };
  let worst = 0;
  let stood = 0;
  for (let i = 0; i < all.solids.length; i += 4 * 7) {
    const [sx, sz, r] = [all.solids[i]!, all.solids[i + 1]!, all.solids[i + 2]!];
    if (r < 0.6) continue;
    for (let a = 0; a < 6.28; a += 1.57) {
      const p = new Player(world, sx + Math.cos(a) * (r + 2), sz + Math.sin(a) * (r + 2));
      p.yaw = Math.atan2(Math.cos(a), Math.sin(a));
      for (let t = 0; t < 180; t++) {
        const { x, z } = p;
        p.step(1 / 60, { forward: 1, side: 0, run: false, jump: t % 60 === 20 });
        worst = Math.max(worst, Math.hypot(p.x - x, p.z - z));
        if (p.grounded && solids.floor(p.x, p.z, p.y) >= p.y - 0.01) stood++;
      }
    }
  }
  assert.ok(worst < 0.4, `moved ${worst.toFixed(2)} m in one frame`);
  assert.ok(stood > 100);
});

test('every path can be walked without bumping into anything', () => {
  const solids = new Solids(all.solids);
  for (const path of PATHS) {
    for (const [x, z] of resample(path, 0.5)) {
      const [px, pz] = solids.push(x, z, ground.height(x, z), 0.32);
      assert.ok(Math.hypot(px - x, pz - z) < 0.05, `blocked at ${x.toFixed(0)},${z.toFixed(0)}`);
    }
  }
});

test('solid things push you out sideways, unless you stand on top', () => {
  const s = new Solids(new Float32Array([10, 10, 1, 3]));
  const [x, z] = s.push(10.5, 10, 0, 0.3);
  assert.ok(Math.abs(Math.hypot(x - 10, z - 10) - 1.3) < 1e-6);
  assert.deepEqual(s.push(10.5, 10, 2.9, 0.3), [10.5, 10]);
  assert.deepEqual(s.push(20, 10, 0, 0.3), [20, 10]);
  const wide = new Solids(new Float32Array([7.9, 0, 0.6, 3]));
  assert.notDeepEqual(wide.push(8.3, 0, 0, 0.3), [8.3, 0]);
});
