import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Homestead, newHomestead } from '../src/game/homestead.ts';
import { within } from '../src/game/homes.ts';
import { readSave } from '../src/game/save.ts';
import { HAUNTS, Wild, type Land } from '../src/game/wild.ts';
import { isDeep } from '../src/game/woods.ts';
import { PASTURES, PATHS, place } from '../src/world/layout.ts';
import { resample } from '../src/core/spline.ts';
import { scatter, shelter, Solids, SPECIES, STRIDE } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';
import { UNDER, undergrowth } from '../src/world/undergrowth.ts';
import { freshWaterAt, toStream } from '../src/world/waterways.ts';

const ground = new Ground(buildTerrain());
const full = scatter(ground);
const thin = scatter(ground, 0.4);
const count = (s: typeof full): number => SPECIES.reduce((n, k) => n + s.plants[k].length / STRIDE, 0);
const height = (x: number, z: number): number => ground.height(x, z);

test('the forest is deep, and leaves the first trees where they stood', () => {
  const first = SPECIES.reduce((n, k) => n + full.first[k], 0);
  assert.ok(count(full) > first * 2.8, `${count(full)} beside ${first}`);
  for (const k of SPECIES) assert.deepEqual(thin.plants[k].subarray(0, thin.first[k] * STRIDE), full.plants[k].subarray(0, full.first[k] * STRIDE), k);
  for (const k of ['flame', 'treefern'] as const) assert.ok(full.plants[k].length / STRIDE > 200, k);
});

test('a slower picture has fewer trees, all of them in the same places', () => {
  const extra = (s: typeof full): number => count(s) - SPECIES.reduce((n, k) => n + s.first[k], 0);
  assert.ok(extra(thin) < extra(full) * 0.6, `${extra(thin)} of ${extra(full)}`);
  const spots = new Set(SPECIES.flatMap((k) => Array.from({ length: full.plants[k].length / STRIDE }, (_, i) => `${k} ${full.plants[k][i * STRIDE]},${full.plants[k][i * STRIDE + 2]}`)));
  for (const k of SPECIES) for (let i = 0; i < thin.plants[k].length; i += STRIDE) assert.ok(spots.has(`${k} ${thin.plants[k][i]},${thin.plants[k][i + 2]}`), `a ${k} that only a slow picture has`);
  const low = Object.values(undergrowth(ground, thin, 0.4)).reduce((n, l) => n + l.length, 0);
  const all = Object.values(undergrowth(ground, full)).reduce((n, l) => n + l.length, 0);
  assert.ok(low < all * 0.5);
});

test('there is room left to build on, to graze, and to walk', () => {
  const bay = place('landing');
  assert.equal(shelter(ground, bay.x + 20, bay.z - 40, 5), 0);
  for (const p of PASTURES) assert.equal(shelter(ground, p.x, p.z, height(p.x, p.z)), 0);
  const solids = new Solids(full.solids);
  for (const path of PATHS) {
    for (const [x, z] of resample(path, 1.5)) {
      const [px, pz] = solids.push(x, z, height(x, z), 0.4);
      assert.ok(Math.hypot(px - x, pz - z) < 0.5, `something stands on a path at ${x.toFixed(0)},${z.toFixed(0)}`);
    }
  }
});

test('low plants keep out of the water and off the paths', () => {
  for (const [kind, list] of Object.entries(undergrowth(ground, full))) {
    assert.ok((UNDER as readonly string[]).includes(kind) && list.length > 300 * STRIDE, kind);
    for (let i = 0; i < list.length; i += STRIDE) {
      const [x, z] = [list[i]!, list[i + 2]!];
      const y = height(x, z);
      if (freshWaterAt(ground, x, z, 0) > y + 0.3) assert.fail(`${kind} under water at ${x.toFixed(0)},${z.toFixed(0)}`);
      if (ground.mask(x, z, 0) > 0.1) assert.fail(`${kind} on a path`);
    }
  }
});

/** A house in the middle of what is now forest. */
const spot = (() => {
  const list = full.plants.oak;
  for (let i = full.first.oak * STRIDE; i < list.length; i += STRIDE) if (shelter(ground, list[i]!, list[i + 2]!, list[i + 1]!) > 0.9 && ground.slope(list[i]!, list[i + 2]!, 4) < 0.15) return { x: list[i]!, z: list[i + 2]! };
  throw new Error('no oak');
})();
const older = { ...newHomestead(), axe: true, homes: [{ ...spot, y: height(spot.x, spot.z) + 0.3, turn: 0.4, built: 14 }] };

test('what was built before the forest came keeps its clearing, and the forest does not come back into it', () => {
  const { deep: _, ...woods } = older.woods;
  const save = readSave(JSON.stringify({ version: 1, homestead: { ...older, woods } }))!.homestead;
  const home = new Homestead(full, new Solids(full.solids), save);
  const close = (h: Homestead): number => [...h.woods.trees.values()].filter((t) => isDeep(t) && within(h.homes[0]!, t.x, t.z, 6)).length;
  assert.equal(close(home), 0);
  assert.ok(home.woods.gone.length > 0);
  assert.equal(home.tell.filter((t) => /forest has grown/.test(t.text)).length, 1);
  const again = new Homestead(full, new Solids(full.solids), readSave(JSON.stringify({ version: 1, homestead: home.state }))!.homestead);
  assert.equal(close(again), 0);
  assert.equal(again.tell.filter((t) => /forest has grown/.test(t.text)).length, 0);
});

test('going to a slower picture and back loses nothing that was built', () => {
  const at = (plants: typeof full, share: number, state: unknown): Homestead => new Homestead(plants, new Solids(plants.solids), readSave(JSON.stringify({ version: 1, homestead: state }))!.homestead, share);
  const fell = at(full, 1, newHomestead());
  const slow = at(thin, 0.4, { ...newHomestead(), axe: true, woods: { ...newHomestead().woods, deep: 1 } });
  assert.equal(slow.woods.state.deep, 0.4);
  const gone = [...fell.woods.trees.values()].filter(isDeep).slice(0, 300);
  for (const t of gone) fell.woods.felled.set(t.id, 9);
  const back = at(full, 1, at(thin, 0.4, fell.state).state);
  assert.equal(back.woods.felled.size, 300, 'felled trees stood up again');
  const fast = at(full, 1, { ...slow.state, homes: older.homes });
  assert.ok(![...fast.woods.trees.values()].some((t) => isDeep(t) && within(fast.homes[0]!, t.x, t.z, 2)), 'a tree in the house');
});

test('deer and rabbits live in the forest, and run from you without leaving dry land', () => {
  const solids = new Solids(full.solids);
  const land: Land = {
    height, push: (x, z, y, r) => solids.push(x, z, y, r),
    free: (x, z) => height(x, z) > 3 && ground.slope(x, z, 2) < 0.6 && toStream(ground, x, z) > 0.8 && freshWaterAt(ground, x, z, 0) < height(x, z),
  };
  const wild = new Wild(land);
  assert.equal(wild.beasts.length, HAUNTS.reduce((n, h) => n + h.n, 0));
  for (const b of wild.beasts) assert.ok(land.free(b.x, b.z), `${b.kind} at ${b.x.toFixed(0)},${b.z.toFixed(0)}`);
  for (const b of wild.beasts) {
    const you = { x: b.x + 4, z: b.z };
    const was = { x: b.x, z: b.z };
    for (let t = 0; t < 4; t += 1 / 30) wild.step(1 / 30, 0, [you], land);
    assert.ok(Math.hypot(b.x - you.x, b.z - you.z) > 6, `${b.kind} ${b.id} stayed at ${b.x.toFixed(0)},${b.z.toFixed(0)} from ${was.x.toFixed(0)},${was.z.toFixed(0)}`);
    assert.ok(height(b.x, b.z) > 2.5);
  }
});
