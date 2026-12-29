import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BANDS, makeWaves, waveHeight, WAVES_PER_BAND } from '../src/game/waves.ts';
import { CAUSEWAY, HALF, WORLD_SIZE } from '../src/world/layout.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';

test('every wave fits its square a whole number of times', () => {
  const { data } = makeWaves(8, 0.7);
  for (let i = 0; i < data.length / 4; i++) {
    const tile = BANDS[Math.floor(i / WAVES_PER_BAND)]!.tile;
    for (const k of [data[i * 4]!, data[i * 4 + 1]!]) {
      const n = (k * tile) / (2 * Math.PI);
      assert.ok(Math.abs(n - Math.round(n)) < 1e-3);
    }
  }
});

test('more wind makes a higher sea, and it never becomes absurd', () => {
  const height = (wind: number): number => {
    const set = makeWaves(wind, 0.7);
    let s = 0;
    for (let i = 0; i < 400; i++) s += waveHeight(set, i * 13.7, i * 5.1, i * 0.9) ** 2;
    return 4 * Math.sqrt(s / 400);
  };
  const [calm, fresh, storm] = [height(4), height(8), height(14)];
  assert.ok(calm < fresh && fresh < storm, `${calm} ${fresh} ${storm}`);
  assert.ok(calm > 0.05 && storm < 5, `${calm} ${storm}`);
});

test('the distance to the coast is right on both sides of it', () => {
  const terrain = buildTerrain({ size: 1025, erosionSize: 257, drops: 5000 });
  const ground = new Ground(terrain);
  const { size, distance } = terrain.coast;
  const at = (x: number, z: number): number =>
    distance[Math.round(((z + HALF) / WORLD_SIZE) * (size - 1)) * size + Math.round(((x + HALF) / WORLD_SIZE) * (size - 1))]!;
  assert.ok(at(-HALF, -HALF) > 300);
  assert.ok(at(0, 100) < -200);
  let wrong = 0;
  let seen = 0;
  for (let x = -1200; x < 1200; x += 37) {
    for (let z = -1200; z < 1200; z += 37) {
      const y = ground.height(x, z);
      if (Math.abs(y) < 1) continue;
      seen++;
      if (y < 0 !== at(x, z) > 0) wrong++;
    }
  }
  assert.ok(wrong / seen < 0.01, `${wrong} of ${seen}`);
  // Walk along a row: distance can never change faster than you move.
  for (let i = 1; i < size; i++) {
    const row = 700 * size;
    assert.ok(Math.abs(distance[row + i]! - distance[row + i - 1]!) <= (WORLD_SIZE / (size - 1)) * 1.01);
  }
  assert.ok(Math.abs(at(...(CAUSEWAY.points[1]! as [number, number]))) < 60);
});
