import assert from 'node:assert/strict';
import { test } from 'node:test';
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
  for (const s of SPECIES) assert.ok(counts[s]! > 100, `${s}: ${counts[s]}`);
  const trees = counts.pine! + counts.oak! + counts.birch!;
  assert.ok(trees > 4000 && trees < 16000, `${trees} trees`);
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
    }
  }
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
