import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Homestead } from '../src/game/homestead.ts';
import { survey, type Plot } from '../src/game/homes.ts';
import { readSave } from '../src/game/save.ts';
import { Story } from '../src/game/story.ts';
import { resample } from '../src/core/spline.ts';
import { HALF, PADS, PATHS, PLACES, STREAMS, TARN } from '../src/world/layout.ts';
import { scatter } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';
import { freshWaterAt, toStream } from '../src/world/waterways.ts';

const ground = new Ground(buildTerrain());
/** The island as it was before: something stands in the way of every stream. */
const before = new Ground(buildTerrain({ kept: STREAMS.map((s) => ({ x: s.points[3]![0], z: s.points[3]![1], r: 1 })) }));
const { streams } = ground.terrain;

test('streams run downhill in their own beds, and drop only at their falls', () => {
  assert.deepEqual(streams.map((s) => s.id), STREAMS.map((s) => s.id));
  for (const s of streams) {
    assert.equal(s.points.length, s.levels.length);
    let sheer = 0;
    for (let i = 1; i < s.levels.length; i++) {
      const drop = s.levels[i - 1]! - s.levels[i]!;
      assert.ok(drop >= -1e-9, `${s.id} runs uphill at ${i}`);
      if (drop > 3) sheer++;
    }
    assert.equal(sheer, s.falls.length);
    s.points.forEach(([x, z], i) => {
      const fall = s.falls.some((f) => Math.hypot(f.x - x, f.z - z) < 4.5);
      if (fall || s.levels[i]! < 0.4 || (s.id === 'longfall' && s.levels[i]! < 62.1)) return;
      const deep = s.levels[i]! - ground.height(x, z);
      assert.ok(deep > 0.05 && deep < 2.3, `${s.id} is ${deep.toFixed(2)} deep at ${x.toFixed(0)},${z.toFixed(0)}`);
    });
  }
});

test('the falls are worth a walk, and land in a pool', () => {
  const tall = streams.flatMap((s) => s.falls.map((f) => f.top - f.foot));
  assert.ok(Math.max(...tall) > 25);
  for (const f of streams.flatMap((s) => s.falls)) {
    const out = (f.top - f.foot) * 0.11 + 3.5;
    const [x, z] = [f.x + f.dx * out, f.z + f.dz * out];
    const level = freshWaterAt(ground, x, z, 0);
    assert.ok(Math.abs(level - f.foot) < 0.8, `${level} under a fall that ends at ${f.foot}`);
    assert.ok(level - ground.height(x, z) > 0.7, 'no pool');
  }
});

test('no water stands in the air beside a stream', () => {
  for (const s of streams) {
    s.points.forEach(([x, z], i) => {
      if (i < 2 || i > s.points.length - 3 || s.levels[i]! < 1.5) return;
      for (let a = 0; a < 6.28; a += 0.5) {
        for (const r of [3, 4, 5, 6, 8]) {
          const [qx, qz] = [x + Math.cos(a) * r, z + Math.sin(a) * r];
          const level = freshWaterAt(ground, qx, qz, 0);
          if (level === -Infinity || Math.hypot(qx - TARN.x, qz - TARN.z) < TARN.radius + 18 || toStream(ground, qx, qz) < 1.6) continue;
          const near = s.falls.some((f) => Math.hypot(f.x - qx, f.z - qz) < 12);
          assert.ok(near || level - ground.height(qx, qz) < 0.25, `${(level - ground.height(qx, qz)).toFixed(2)} at ${qx.toFixed(0)},${qz.toFixed(0)}`);
        }
      }
    });
  }
});

test('the stream runs on over the edge of the tarn, and its water never hangs over nothing', () => {
  for (const s of streams) {
    s.points.forEach(([x, z], i) => {
      if (i < 2 || i > s.points.length - 2 || s.levels[i]! < 1.5 || s.falls.some((f) => Math.hypot(f.x - x, f.z - z) < 4.5)) return;
      if (Math.hypot(x - TARN.x, z - TARN.z) > TARN.radius) assert.ok(freshWaterAt(ground, x, z, 0) > ground.height(x, z) + 0.05, `dry at ${x.toFixed(0)},${z.toFixed(0)}`);
      const [px, pz] = s.points[i - 1]!;
      const [qx, qz] = s.points[i + 1]!;
      const len = Math.hypot(qx - px, qz - pz);
      for (const side of [-1, 1]) {
        const w = side * s.widths![i]!;
        const over = s.levels[i]! - ground.height(x - ((qz - pz) / len) * w, z + ((qx - px) / len) * w);
        assert.ok(over < 0.2 || Math.abs(w) < s.half, `${over.toFixed(2)} over the bank at ${x.toFixed(0)},${z.toFixed(0)}`);
      }
    });
  }
});

test('where a path meets a stream you get no more than wet feet', () => {
  let fords = 0;
  for (const path of PATHS) {
    for (const [x, z] of resample(path, 1)) {
      const level = freshWaterAt(ground, x, z, 0);
      if (toStream(ground, x, z) > 0) continue;
      fords++;
      assert.ok(level - ground.height(x, z) < 0.45, `${(level - ground.height(x, z)).toFixed(2)} at ${x.toFixed(0)},${z.toFixed(0)}`);
    }
  }
  assert.ok(fords > 2);
});

test('away from the streams the ground is just as it was', () => {
  assert.equal(before.terrain.streams.length, 0);
  for (let z = -HALF + 20; z < HALF - 20; z += 17) {
    for (let x = -HALF + 20; x < HALF - 20; x += 17) {
      if (toStream(ground, x, z) > 27) assert.equal(ground.height(x, z), before.height(x, z));
    }
  }
  for (const p of PADS) assert.ok(toStream(ground, p.x, p.z) > p.inner + 10, `a stream runs by the building at ${p.x},${p.z}`);
});

test('what stood beside a stream before it came keeps its ground, and a stream never runs through it', () => {
  const near = { x: -98, z: 520, r: 9 };
  const g = new Ground(buildTerrain({ kept: [near] }));
  assert.equal(g.terrain.streams.length, 2);
  for (let a = 0; a < 6.28; a += 0.4) {
    for (const r of [0, 4, 8]) assert.ok(Math.abs(g.height(near.x + Math.cos(a) * r, near.z + Math.sin(a) * r) - before.height(near.x + Math.cos(a) * r, near.z + Math.sin(a) * r)) < 1e-4);
  }
  const on = new Ground(buildTerrain({ kept: [{ x: -118, z: 560, r: 4 }] }));
  assert.deepEqual(on.terrain.streams.map((s) => s.id), ['longfall']);
  assert.equal(on.height(-118, 560), before.height(-118, 560));
});

test('an older save keeps the ground under what was built and planted, and later ones remember which', () => {
  const old = readSave(JSON.stringify({ version: 1, homestead: { axe: true, homes: [{ x: -98, z: 520, y: 18, turn: 0, built: 14 }], works: [{ kind: 'garden', x: 10, z: 600, y: 5, turn: 1, built: 2 }], grove: { trees: [{ kind: 'oak', x: 50, z: 600, grown: 0.5, wet: 0 }] } } }))!;
  assert.equal(old.kept.length, 3);
  assert.deepEqual(readSave(JSON.stringify(old))!.kept, old.kept);
  const fresh = readSave(JSON.stringify({ ...old, kept: [] }))!;
  assert.deepEqual(fresh.kept, [], 'what was built since the streams came stands on the new ground');
  assert.equal(readSave(JSON.stringify({ ...old, kept: [{ x: 'a' }, { x: 1, z: 2, r: 3 }] }))!.kept.length, 1);
});

test('a place that belongs to a stream is only found where that stream runs', () => {
  const kettle = PLACES.find((p) => p.id === 'kettle')!;
  for (const [dry, found] of [[[], true], [['beck'], false]] as const) {
    const s = new Story(null, dry);
    s.step(0.1, kettle.x, kettle.z, 0.4, 0);
    assert.equal(s.places.has('kettle'), found);
  }
});

test('nothing is built or planted in a stream, and no tree grows there', () => {
  const plants = scatter(ground);
  for (const [kind, list] of Object.entries(plants.plants)) {
    for (let i = 0; i < list.length; i += 8) assert.ok(toStream(ground, list[i]!, list[i + 2]!) > 1.3, `${kind} in a stream`);
  }
  const open: Plot = { height: (x, z) => ground.height(x, z), path: () => 0, blocked: () => null, stream: (x, z) => toStream(ground, x, z) };
  for (const kind of ['house', 'garden', 'field'] as const) assert.equal(survey(open, -119, 540, 0, [], kind).why, 'Too close to the water');
  const h = new Homestead(plants, { add: () => 0, cut: () => {}, shape: () => 0, push: () => {}, floor: () => 0 } as never);
  assert.ok(h.grove.refuses(-119, 540, open, []));
  for (const f of streams.flatMap((s) => s.falls)) {
    for (let a = 0; a < 6.28; a += 0.2) {
      for (let r = 0; r < 14; r++) {
        const [x, z] = [f.x + Math.cos(a) * r, f.z + Math.sin(a) * r];
        if (freshWaterAt(ground, x, z, 0) - ground.height(x, z) > 0.25) assert.ok(h.grove.refuses(x, z, open, []), `a tree could stand in the pool at ${x.toFixed(0)},${z.toFixed(0)}`);
      }
    }
  }
  h.waters(['beck', 'longfall'], true);
  assert.equal(h.tell.length, 0, 'streams are no news in a new game');
  h.waters(['longfall'], false);
  assert.equal(h.tell.length, 0);
});
