import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Angling, bites, FISH, FISH_KINDS, meals, newAngling, placeOf, type Angler, type Pools, type Spot } from '../src/game/angling.ts';
import { Homestead, newHomestead } from '../src/game/homestead.ts';
import { readSave } from '../src/game/save.ts';
import { BLOCK, TARN } from '../src/world/layout.ts';
import { scatter, Solids } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';
import { makeRng as random } from '../src/core/noise.ts';

/** Sand behind z 0, and before it a sea that gets deeper. */
const sea = (over: Partial<Pools> = {}): Pools => ({ water: (_x, z) => (z < 0 ? 0 : -Infinity), still: (_x, z) => (z < 0 ? 0 : -Infinity), river: () => false, ground: (_x, z) => (z < 0 ? z * 0.3 : 0.2 + z * 0.1), sea: 0, hours: 12, rain: 0, covered: () => false, ...over });
const you: Angler = { x: 0, y: 1.9, z: 1, yaw: 0, pitch: -0.1 };
const DT = 1 / 30;
const spot = (s: Partial<Spot>): Spot => ({ place: 'shore', depth: 2, hour: 12, rain: 0, tide: 0, ...s });

/** Fishes the way somebody would who reads the prompt. `heavy` never lets go. */
function play(a: Angling, w: Pools, seconds: number, heavy = false): void {
  for (let t = 0; t < seconds; t += DT) {
    const d = a.deed(you, w);
    if (d && d.id !== 'rod-in' && (heavy || !a.running)) d.act(DT);
    a.step(DT, you, w);
  }
}

test('every kind of fish bites somewhere, at some hour, and only where it lives', () => {
  const rnd = random(5);
  const seen = new Set<string>();
  for (const place of ['shore', 'deep', 'river', 'tarn'] as const) {
    for (const hour of [1, 6, 12, 19]) {
      for (const rain of [0, 0.8]) {
        for (const tide of [-0.8, 0.8]) {
          for (let i = 0; i < 120; i++) {
            const c = bites(spot({ place, hour, rain, tide }), rnd)!;
            assert.ok((FISH[c.kind].in as readonly string[]).includes(place), `${c.kind} in the ${place}`);
            const [small, big] = FISH[c.kind].kg;
            assert.ok(c.kg >= small && c.kg <= big && meals(c.kg) >= 1);
            seen.add(c.kind);
          }
        }
      }
    }
  }
  assert.equal(seen.size, FISH_KINDS.length);
  for (let i = 0; i < 300; i++) assert.notEqual(bites(spot({ place: 'tarn', hour: 12 }), rnd)!.kind, 'lantern');
});

test('a float lands where you look, on water and nowhere else', () => {
  const a = new Angling({ rods: true, caught: {} });
  const w = sea();
  const near = a.landing({ ...you, pitch: -0.4 }, w)!;
  const far = a.landing({ ...you, pitch: 0 }, w)!;
  assert.ok(near.z < 0 && far.z < near.z - 6, `${near.z} ${far.z}`);
  assert.equal(a.landing({ ...you, yaw: Math.PI }, w), null, 'behind you is a beach');
  assert.equal(a.landing(you, sea({ covered: () => true })), null, 'not into a boat');
  assert.equal(a.landing({ ...you, y: 15 }, w), null, 'not from a cliff');
  assert.equal(placeOf(w, 0, -20, 0), 'deep');
  assert.equal(placeOf(w, 0, -5, 0), 'shore');
  assert.equal(placeOf(w, 0, -5, 9), 'river');
  assert.equal(placeOf({ ...w, ground: () => 55 }, TARN.x, TARN.z, TARN.level), 'tarn');
});

test('whoever does what the prompt says catches fish, and whoever never lets go loses the strong ones', () => {
  const run = (heavy: boolean, hours: number): { a: Angling; lost: number; food: number } => {
    const a = new Angling({ rods: true, caught: {} }, random(11));
    let food = 0;
    a.take = (n) => (food += n);
    a.toggle();
    play(a, sea({ hours }), 900, heavy);
    return { a, food, lost: a.tell.filter((t) => t.text.startsWith('The line parted')).length };
  };
  const good = run(false, 19);
  const n = [...good.a.caught.values()].reduce((s, c) => s + c.n, 0);
  assert.ok(n >= 18 && n < 60, `${n} fish in a quarter of an hour`);
  assert.equal(good.lost, 0);
  assert.ok(good.food >= n);
  assert.ok(run(true, 19).lost > 4);
});

test('a bite that nobody answers is lost, and walking off brings the line in', () => {
  const a = new Angling({ rods: true, caught: {} }, random(3));
  a.toggle();
  const w = sea();
  a.deed(you, w)!.act(DT);
  for (let i = 0; i < 60 / DT; i++) a.step(DT, you, w);
  assert.equal(a.caught.size, 0);
  assert.ok(a.phase === 'wait' || a.phase === 'bite');
  a.step(DT, { ...you, x: 9 }, w);
  assert.equal(a.phase, 'idle');
  assert.ok(a.out);
  a.toggle();
  assert.equal(a.out, false);
});

test('a nibble costs nothing, and a float that the tide leaves dry comes in', () => {
  const a = new Angling({ rods: true, caught: {} }, random(4));
  a.toggle();
  a.deed(you, sea())!.act(DT);
  while (a.dip < 0.1) a.step(DT, you, sea());
  a.deed(you, sea())!.act(DT);
  assert.equal(a.phase, 'wait');
  assert.match(a.tell.at(-1)!.text, /nibble/);
  const low = sea({ still: () => -40 });
  a.step(DT, you, low);
  assert.equal(a.phase, 'idle');
  for (let t = 0; t < 200; t += DT) assert.equal(a.beside(DT, you, low), null);
});

test('no cast goes through a dune', () => {
  const a = new Angling({ rods: true, caught: {} });
  const w = sea();
  assert.equal(a.landing(you, { ...w, ground: (x, z) => (z < 0.2 && z > -1.5 ? 3 : w.ground(x, z)) }), null);
});

test('a companion catches fish beside you now and then', () => {
  const a = new Angling({ rods: true, caught: {} }, random(8));
  let n = 0;
  for (let t = 0; t < 600; t += DT) if (a.beside(DT, you, sea())) n++;
  assert.ok(n >= 8 && n <= 20, `${n}`);
  assert.equal(a.beside(DT, null, sea()), null);
  assert.equal(a.mate.fishing, false);
});

test('rods are made at a rope post, from two logs and a rope, once', () => {
  const plants = scatter(new Ground(buildTerrain()));
  const h = new Homestead(plants, new Solids(plants.solids), { ...newHomestead(), stores: { wood: 3, vine: 2, rope: 1 } });
  const at = (): ReturnType<Homestead['deeds']>[number] => h.deeds(BLOCK.post.x, BLOCK.post.z).find((d) => /^rope-|^rods-/.test(d.id))!;
  assert.match(at().label, /twist rope.*Q: fishing rods/);
  at().turn!();
  assert.match(at().label, /two fishing rods/);
  for (let i = 0; i < 200 && !h.angling.rods; i++) {
    at().act(DT);
    h.step(DT, 9, []);
  }
  assert.ok(h.angling.rods);
  assert.deepEqual(h.stores, { wood: 1, vine: 2, rope: 0, cane: 0 });
  assert.ok(!/fishing/.test(at().label));
  h.angling.toggle();
  assert.ok(h.angling.out);
});

test('catches are kept in a save, and a save from before there was fishing opens', () => {
  const s = { version: 1, hours: 9, homestead: { angling: {} as unknown } };
  s.homestead.angling = { rods: true, caught: { bass: { n: 3, best: 2.4 } } };
  assert.deepEqual(readSave(JSON.stringify(s))!.homestead.angling, s.homestead.angling);
  const old = JSON.parse(JSON.stringify(s)) as { homestead: Record<string, unknown> };
  delete old.homestead.angling;
  assert.deepEqual(readSave(JSON.stringify(old))!.homestead.angling, newAngling());
  old.homestead.angling = { rods: 1, caught: { bass: { n: -4 }, whale: { n: 2, best: 9 }, cod: { n: 2, best: 1e9 } } };
  assert.deepEqual(readSave(JSON.stringify(old))!.homestead.angling, { rods: false, caught: { cod: { n: 2, best: FISH.cod.kg[0] } } });
});
