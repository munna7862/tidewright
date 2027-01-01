import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { resample } from '../src/core/spline.ts';
import { CAUSEWAY, HALF, LOCK, PADS, PATHS, PLACES, TARN, WORLD_SIZE, STREAMS } from '../src/world/layout.ts';
import { Ground, buildTerrain } from '../src/world/terrain.ts';

const terrain = buildTerrain();
const ground = new Ground(terrain);

test('the same seed always makes the same island', () => {
  const small = { size: 257, erosionSize: 129, drops: 4000 };
  const a = buildTerrain(small);
  const b = buildTerrain(small);
  assert.deepEqual(a.height, b.height);
  assert.deepEqual(a.mask, b.mask);
  // A fixed print of the ground: a different one here means a different island for someone.
  // Changing the island on purpose changes this line.
  assert.equal(createHash('sha256').update(new Uint8Array(a.height.buffer)).digest('hex').slice(0, 16), '0c40db400d14426a');
  // Without the streams it is still the island that the oldest saves were made on.
  const dry = buildTerrain({ ...small, kept: STREAMS.map((s) => ({ x: s.points[3]![0], z: s.points[3]![1], r: 1 })) });
  assert.equal(createHash('sha256').update(new Uint8Array(dry.height.buffer)).digest('hex').slice(0, 16), '90dc85302a0a7d4d');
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

test('Old Skerrow is the top of the island', () => {
  const top = terrain.height.reduce((a, b) => Math.max(a, b));
  const p = PLACES.find((q) => q.id === 'summit')!;
  assert.ok(top - ground.height(p.x, p.z) < 4, `${top - ground.height(p.x, p.z)} m below the top`);
});

/** The canal is dug through whatever was there. */
const byCanal = (x: number, z: number): boolean => Math.abs(z - LOCK.z) < 19 && x > LOCK.pool.x0 - 12 && x < LOCK.cut.x1 + 18;

test('building ground is level', () => {
  for (const pad of PADS) {
    for (let a = 0; a < 6.28; a += 0.4) {
      const [x, z] = [pad.x + Math.cos(a) * pad.inner * 0.7, pad.z + Math.sin(a) * pad.inner * 0.7];
      if (byCanal(x, z)) continue;
      const y = ground.height(x, z);
      assert.ok(Math.abs(y - pad.y) < 0.6, `pad at ${pad.x},${pad.z}: ${y}`);
    }
  }
});

const river = terrain.river;
const nearRiver = (x: number, z: number): number => Math.min(...river.points.map(([rx, rz]) => Math.hypot(x - rx, z - rz)));

test('footpaths stay above the tide and are never too steep to walk', () => {
  PATHS.forEach((path, n) => {
    const line = resample(path, 2);
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[i]!;
      const [px, pz] = line[i - 1]!;
      const y = ground.height(x, z);
      const where = `path ${n} at ${x.toFixed(0)},${z.toFixed(0)}`;
      assert.ok(y > 1.2, `${where} is ${y.toFixed(2)} m`);
      const grade = Math.abs(y - ground.height(px, pz)) / Math.hypot(x - px, z - pz);
      assert.ok(grade < 1, `${where} climbs ${grade.toFixed(2)}`);
    }
  });
});

test('where a path meets the river it can be waded, and beside the river it is dry', () => {
  let fords = 0;
  for (const path of PATHS) {
    for (const [x, z] of resample(path, 1)) {
      if (nearRiver(x, z) > 16) continue;
      const i = river.points.reduce((best, [rx, rz], k) =>
        Math.hypot(x - rx, z - rz) < Math.hypot(x - river.points[best]![0], z - river.points[best]![1]) ? k : best, 0);
      const depth = river.levels[i]! - ground.height(x, z);
      if (nearRiver(x, z) < 4) fords++;
      assert.ok(depth < 0.9, `${depth.toFixed(2)} m deep at ${x.toFixed(0)},${z.toFixed(0)}`);
    }
  }
  assert.ok(fords > 0);
});

test('the causeway is covered at high water and clear at low water', () => {
  const line = resample(CAUSEWAY.points, 2);
  const low = line.filter(([x, z]) => ground.height(x, z) < 0.15);
  assert.ok(low.length > 25, `${low.length} samples lie between the tides`);
  for (const [x, z] of low) assert.ok(ground.height(x, z) > -0.45);
});

test('the river falls from the tarn to the sea, inside its own banks', () => {
  const { points, levels } = river;
  assert.equal(points.length, levels.length);
  assert.ok(Math.abs(levels[0]! - TARN.level) < 0.5);
  assert.equal(levels.at(-1), 0);
  assert.ok(levels[Math.floor(levels.length / 2)]! < TARN.level - 15);
  for (let i = 1; i < levels.length; i++) assert.ok(levels[i]! <= levels[i - 1]!);
  for (let i = 1; i < points.length - 1; i++) {
    const [x, z] = points[i]!;
    const level = levels[i]!;
    assert.ok(Math.abs(x) < HALF && Math.abs(z) < HALF);
    if (level < 0.5 || Math.hypot(x - TARN.x, z - TARN.z) < TARN.radius + 4) continue;
    assert.ok(ground.height(x, z) < level - 0.1, `bed at ${x.toFixed(0)},${z.toFixed(0)}`);
    assert.ok(ground.height(x, z) > level - 3, `bottomless at ${x.toFixed(0)},${z.toFixed(0)}`);
    const [px, pz] = points[i - 1]!;
    const [qx, qz] = points[i + 1]!;
    const len = Math.hypot(qx - px, qz - pz);
    for (const side of [-17, 17]) {
      const bx = x - ((qz - pz) / len) * side;
      const bz = z + ((qx - px) / len) * side;
      if (nearRiver(bx, bz) < 14 || byCanal(bx, bz)) continue;
      const over = ground.height(bx, bz) - level;
      assert.ok(over > -0.9, `bank ${over.toFixed(1)} m at ${bx.toFixed(0)},${bz.toFixed(0)}`);
    }
  }
});

test('the tarn has no dry land in the middle', () => {
  for (let a = 0; a < 6.28; a += 0.1) {
    for (let r = 0; r < TARN.radius * 0.78; r += 3) {
      const y = ground.height(TARN.x + Math.cos(a) * r, TARN.z + Math.sin(a) * r);
      assert.ok(y < TARN.level - 0.3, `${y.toFixed(1)} m at ${r.toFixed(0)} m from the middle`);
    }
  }
});
