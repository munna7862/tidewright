import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EYE, Player } from '../src/game/player.ts';
import { BANDS, makeWaves, surfHeight, waveHeight, WAVES_PER_BAND } from '../src/game/waves.ts';
import { CAUSEWAY, HALF, TARN, WORLD_SIZE } from '../src/world/layout.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';
import { freshWaterAt, riverSurface, tarnReach } from '../src/world/waterways.ts';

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
  // The canal's tail and the berth at the quay count as deep water, so that no surf breaks there.
  assert.ok(at(540, 436) === 200 && at(575, 460) === 200);
  // Walk along a row clear of them: distance can never change faster than you move.
  for (let i = 1; i < size; i++) {
    const row = 640 * size;
    assert.ok(Math.abs(distance[row + i]! - distance[row + i - 1]!) <= (WORLD_SIZE / (size - 1)) * 1.01);
  }
  assert.ok(Math.abs(at(...(CAUSEWAY.points[1]! as [number, number]))) < 60);
});

test('waves travel with the wind and their crests go up', () => {
  const data = new Float32Array(BANDS.length * WAVES_PER_BAND * 4).fill(0);
  const k = (2 * Math.PI * 4) / BANDS[0]!.tile;
  for (let i = 0; i < data.length; i += 4) data[i] = k;
  data[2] = 1; // One wave, one metre high, running east.
  const set = { data, steepness: [0, 0, 0] as [number, number, number] };
  assert.ok(Math.abs(waveHeight(set, 0, 0, 0) - 1) < 1e-6);
  const speed = Math.sqrt(9.81 * k) / k;
  assert.ok(Math.abs(waveHeight(set, speed * 1.7, 0, 1.7) - 1) < 1e-3);
  assert.ok(waveHeight(set, Math.PI / k, 0, 0) < -0.9);
  const { data: real } = makeWaves(8, 0.7);
  let along = 0;
  for (let i = 0; i < 2 * WAVES_PER_BAND; i++) {
    along += (real[i * 4]! * Math.cos(0.7) + real[i * 4 + 1]! * Math.sin(0.7)) * real[i * 4 + 2]! ** 2;
  }
  assert.ok(along > 0);
});

test('surf is smooth, stops far out and high up the sand', () => {
  assert.equal(surfHeight(0, 0, 80, 5, 0.4), 0);
  assert.equal(surfHeight(0, 0, -15, 5, 0.4), 0);
  let top = 0;
  for (let d = -14; d < 75; d += 0.05) {
    const h = surfHeight(d, 0, d, 20, 0.4);
    top = Math.max(top, h);
    assert.ok(Math.abs(h - surfHeight(d + 0.05, 0, d + 0.05, 20, 0.4)) < 0.03, `step at ${d}`);
  }
  assert.ok(top > 0.15 && top < 1.2, `${top}`);
});

const island = new Ground(buildTerrain());

test('at the river mouth the sea decides the level', () => {
  const { points, levels } = island.terrain.river;
  for (const sea of [-1, 0, 1]) {
    points.forEach(([x, z], i) => {
      if (levels[i]! > 0.04) return;
      const y = Math.max(freshWaterAt(island, x, z, sea), sea);
      const bed = island.height(x, z);
      assert.ok(y <= Math.max(sea, bed + 0.23) + 0.01, `${y.toFixed(2)} at ${x.toFixed(0)},${z.toFixed(0)} with the sea at ${sea}`);
    });
  }
  assert.equal(riverSurface(20, 18, 0), 20);
});

test('the water never jumps where the tarn becomes the river', () => {
  const { points } = island.terrain.river;
  let last: number = TARN.level;
  for (const [x, z] of points) {
    if (Math.hypot(x - TARN.x, z - TARN.z) > 98) break;
    const y = freshWaterAt(island, x, z, 0);
    assert.ok(last - y < 1 && y <= last + 1e-6, `${last} to ${y}`);
    last = y;
  }
  assert.ok(tarnReach(island, -1, 0) > TARN.radius + 10);
});

test('a swimmer on real waves keeps swimming and keeps their eyes dry', () => {
  for (const wind of [7, 13.5]) {
    const set = makeWaves(wind, 0.7);
    let time = 0;
    const p = new Player({ height: () => -30, water: (x, z) => waveHeight(set, x, z, time) }, 0, 0);
    p.y = -1.35;
    let dry = 0;
    let lost = 0;
    for (let i = 0; i < 3600; i++) {
      time += 1 / 60;
      p.step(1 / 60, { forward: 0, side: 0, run: false, jump: false });
      if (i < 120) continue;
      if (!p.swimming) lost++;
      if (p.y + EYE > waveHeight(set, p.x, p.z, time)) dry++;
    }
    assert.equal(lost, 0);
    assert.ok(dry / 3480 > 0.995, `${dry / 3480}`);
  }
});
