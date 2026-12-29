import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resample } from '../src/core/spline.ts';
import { CAUSEWAY, HALF, PADS, PATHS, PLACES, RIVER, TARN, WORLD_SIZE } from '../src/world/layout.ts';
import { Ground, buildTerrain, riverLine } from '../src/world/terrain.ts';

const terrain = buildTerrain();
const ground = new Ground(terrain);

test('the same seed always makes the same island', () => {
  const small = { size: 257, erosionSize: 129, drops: 4000 };
  const a = buildTerrain(small);
  const b = buildTerrain(small);
  assert.deepEqual(a.height, b.height);
  assert.deepEqual(a.mask, b.mask);
});

test('every height is a real number and the edge of the world is deep water', () => {
  const { size, height } = terrain;
  assert.ok(height.every(Number.isFinite));
  for (let i = 0; i < size; i++) {
    for (const k of [i, (size - 1) * size + i, i * size, i * size + size - 1]) assert.ok(height[k]! < -12);
  }
});

test('the island has a real mountain and a walkable amount of land', () => {
  let top = 0;
  let land = 0;
  for (const h of terrain.height) {
    if (h > top) top = h;
    if (h > 0) land++;
  }
  const km2 = (land / terrain.height.length) * (WORLD_SIZE / 1000) ** 2;
  assert.ok(top > 180 && top < 340, `summit ${top}`);
  assert.ok(km2 > 1.4 && km2 < 2.6, `land ${km2}`);
});

test('places stand on dry land, apart from the tarn and the lock', () => {
  for (const p of PLACES) {
    if (p.id === 'tarn' || p.id === 'lock') continue;
    assert.ok(ground.height(p.x, p.z) > 1, p.name);
  }
  assert.ok(ground.height(TARN.x, TARN.z) < TARN.level - 6);
});

test('building ground is level', () => {
  for (const pad of PADS) {
    for (let a = 0; a < 6.28; a += 0.4) {
      const y = ground.height(pad.x + Math.cos(a) * pad.inner * 0.7, pad.z + Math.sin(a) * pad.inner * 0.7);
      assert.ok(Math.abs(y - pad.y) < 0.6, `pad at ${pad.x},${pad.z}: ${y}`);
    }
  }
});

const river = riverLine().points;

test('footpaths stay above the tide and are never too steep to walk', () => {
  PATHS.forEach((path, n) => {
    const line = resample(path, 2);
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[i]!;
      const [px, pz] = line[i - 1]!;
      const y = ground.height(x, z);
      const ford = river.some(([rx, rz]) => Math.hypot(x - rx, z - rz) < 14);
      if (ford) continue;
      assert.ok(y > 1.2, `path ${n} at ${x.toFixed(0)},${z.toFixed(0)} is ${y.toFixed(2)} m`);
      const grade = Math.abs(y - ground.height(px, pz)) / Math.hypot(x - px, z - pz);
      assert.ok(grade < 1, `path ${n} at ${x.toFixed(0)},${z.toFixed(0)} climbs ${grade.toFixed(2)}`);
    }
  });
});

test('the causeway is covered at high water and clear at low water', () => {
  for (const [x, z] of resample(CAUSEWAY.points, 2).slice(8, -8)) {
    const y = ground.height(x, z);
    assert.ok(y > -0.6 && y < 1.6, `causeway at ${x.toFixed(0)},${z.toFixed(0)} is ${y.toFixed(2)} m`);
  }
});

test('the river only runs downhill and its bed lies under its water', () => {
  const { points, levels } = riverLine();
  assert.equal(points.length, levels.length);
  for (let i = 1; i < levels.length; i++) assert.ok(levels[i]! <= levels[i - 1]!);
  assert.equal(levels[0], RIVER[0]![2]);
  points.forEach(([x, z], i) => {
    assert.ok(Math.abs(x) < HALF && Math.abs(z) < HALF);
    assert.ok(ground.height(x, z) < levels[i]! - 0.3, `bed at ${x.toFixed(0)},${z.toFixed(0)}`);
  });
});
