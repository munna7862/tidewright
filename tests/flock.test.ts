import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Flock, ROAM } from '../src/game/flock.ts';
import { PASTURES } from '../src/world/layout.ts';
import { scatter, Solids } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';

const ground = new Ground(buildTerrain());
const solids = new Solids(scatter(ground).solids);
const land = {
  height: (x: number, z: number) => ground.height(x, z),
  slope: (x: number, z: number) => ground.slope(x, z, 2),
  push: (x: number, z: number, y: number, r: number) => solids.push(x, z, y, r),
};
const flocks = (): Flock[] => PASTURES.map((p, i) => new Flock(p, p.count, land, i));

test('sheep graze for an hour without straying, sinking, piling up or turning to nonsense', () => {
  for (const [i, f] of flocks().entries()) {
    const home = PASTURES[i]!;
    let grazing = 0;
    let looks = 0;
    let moved = 0;
    const start = f.sheep.map((s) => [s.x, s.z] as const);
    for (let t = 0; t < 3600; t += 0.1) {
      f.step(0.1, 1e4, 1e4);
      if (Math.round(t * 10) % 50) continue;
      for (const s of f.sheep) {
        assert.ok(Number.isFinite(s.x + s.y + s.z + s.yaw + s.gait + s.head + s.pitch));
        assert.ok(Math.hypot(s.x - home.x, s.z - home.z) < ROAM + 8, 'too far from home');
        assert.ok(Math.abs(s.y - ground.height(s.x, s.z)) < 0.01);
        looks++;
        if (s.mind === 'graze') grazing++;
      }
    }
    f.sheep.forEach((s, k) => (moved += Math.hypot(s.x - start[k]![0], s.z - start[k]![1])));
    assert.ok(grazing / looks > 0.4 && grazing / looks < 0.95, `${grazing / looks}`);
    assert.ok(moved / f.sheep.length > 4, 'they wander about');
    for (const a of f.sheep) for (const b of f.sheep) assert.ok(a === b || Math.hypot(a.x - b.x, a.z - b.z) > 0.6);
  }
});

test('they run from someone who walks up, and settle again', () => {
  const f = flocks()[0]!;
  const s = f.sheep[0]!;
  const [px, pz] = [s.x + 2, s.z];
  for (let t = 0; t < 2.5; t += 1 / 60) f.step(1 / 60, px, pz);
  assert.ok(Math.hypot(s.x - px, s.z - pz) > 6, `${Math.hypot(s.x - px, s.z - pz)}`);
  for (let t = 0; t < 60; t += 1 / 60) f.step(1 / 60, 1e4, 1e4);
  assert.notEqual(s.mind, 'run');
});

test('a pause changes nothing', () => {
  const f = flocks()[1]!;
  const before = JSON.stringify(f.sheep);
  for (let i = 0; i < 100; i++) f.step(0, f.sheep[0]!.x, f.sheep[0]!.z);
  assert.equal(JSON.stringify(f.sheep), before);
});

const flat = { height: () => 10, slope: () => 0, push: (x: number, z: number): [number, number] => [x, z] };

test('a sheep never runs through you, wherever home is', () => {
  for (const out of [10, 20, 28, 32, 36, 44]) {
    for (const side of [0, 0.6, 1.5, 3.1]) {
      const f = new Flock({ x: 0, z: 0 }, 1, flat);
      const s = f.sheep[0]!;
      [s.x, s.z] = [out, 0];
      const [px, pz] = [out - Math.cos(side) * 4, Math.sin(side) * 4];
      let nearest = 99;
      for (let t = 0; t < 4; t += 1 / 60) {
        f.step(1 / 60, px, pz);
        nearest = Math.min(nearest, Math.hypot(s.x - px, s.z - pz));
      }
      assert.ok(nearest > 2.5, `${out} m out, from ${side}: came within ${nearest.toFixed(2)} m`);
      assert.ok(Math.hypot(s.x - px, s.z - pz) > 7, `${out} m out, from ${side}: did not get away`);
    }
  }
});

test('chased for minutes, they stay out of reach, do not scream, and come home in the end', () => {
  const f = flocks()[0]!;
  const s = f.sheep[2]!;
  let [px, pz] = [s.x + 8, s.z];
  let cries = 0;
  for (let t = 0; t < 180; t += 1 / 60) {
    const d = Math.hypot(s.x - px, s.z - pz);
    if (d > 1) [px, pz] = [px + ((s.x - px) / d) * (3 / 60), pz + ((s.z - pz) / d) * (3 / 60)];
    f.step(1 / 60, px, pz);
    if (f.bleat) cries++;
    for (const q of f.sheep) assert.ok(Math.hypot(q.x - px, q.z - pz) > 0.5);
  }
  assert.ok(cries < 60, `${cries} bleats in three minutes`);
  for (let t = 0; t < 900; t += 1 / 10) f.step(1 / 10, 1e4, 1e4);
  for (const q of f.sheep) assert.ok(Math.hypot(q.x - PASTURES[0].x, q.z - PASTURES[0].z) < ROAM + 8);
});
