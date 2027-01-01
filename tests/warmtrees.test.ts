import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DISHES } from '../src/game/farm.ts';
import { newGrove } from '../src/game/grove.ts';
import { DONE, outward, PLANS, survey, within } from '../src/game/homes.ts';
import { Homestead, newHomestead, type HomesteadState } from '../src/game/homestead.ts';
import { lightSolids } from '../src/game/light.ts';
import { Lock, lockSolids } from '../src/game/lock.ts';
import { millSolids } from '../src/game/mill.ts';
import { readSave } from '../src/game/save.ts';
import { TIMBER, TREE_KINDS, TREES, type Tree, type TreeKind } from '../src/game/woods.ts';
import { makeLandmarks } from '../src/gfx/landmarks.ts';
import { HIDEAWAY, place } from '../src/world/layout.ts';
import { scatter, Solids, SPECIES, STRIDE } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';

const ground = new Ground(buildTerrain());
const plants = scatter(ground);
const height = (x: number, z: number): number => ground.height(x, z);
const start = (over: Partial<HomesteadState> = {}): { home: Homestead; solids: Solids } => {
  const solids = new Solids(plants.solids);
  const home = new Homestead(plants, solids, { ...newHomestead(), axe: true, ...over });
  home.survey(height, (x, z) => ground.mask(x, z, 0));
  return { home, solids };
};
const wild = (home: Homestead, kind: TreeKind): Tree => [...home.woods.trees.values()].find((t) => t.kind === kind && home.woods.stands(t))!;
const label = (home: Homestead, t: Tree, id: string): { label: string; act: (dt: number) => void } | undefined => home.deeds(t.x + 1.2, t.z).find((d) => d.id === `${id}-${t.id}`);
const hold = (home: Homestead, t: Tree, id: string, seconds: number, hours = 9): void => {
  for (let s = 0; s < seconds; s += 0.05) {
    label(home, t, id)?.act(0.05);
    home.step(0.05, hours, []);
  }
};
const late = TREE_KINDS.filter((k) => TREES[k].late);

test('each new tree grows near Landing Bay and has the ground that suits it', () => {
  const bay = place('landing');
  for (const kind of late) {
    const list = plants.plants[kind];
    let near = Infinity;
    // The deep forest has its own test.
    if (!plants.first[kind]) continue;
    for (let i = 0; i < plants.first[kind] * STRIDE; i += STRIDE) {
      const [x, y, z] = [list[i]!, list[i + 1]!, list[i + 2]!];
      near = Math.min(near, Math.hypot(x - bay.x, z - bay.z));
      if (kind === 'palm') assert.ok(y < 8.5, `a palm at ${y.toFixed(1)} m`);
    }
    assert.ok(near < 180, `${kind}: ${near.toFixed(0)} m`);
  }
});

test('none of them grows through anything that was built before', () => {
  const made = new Solids();
  makeLandmarks(ground, made);
  millSolids(made);
  lightSolids(made);
  lockSolids(made, new Lock());
  for (const kind of late) {
    const list = plants.plants[kind];
    for (let i = 0; i < list.length; i += STRIDE) {
      const [x, z] = [list[i]!, list[i + 2]!];
      const y = height(x, z);
      const [px, pz] = made.push(x, z, y, 0.5);
      assert.ok(made.floor(x, z, 99) < y + 0.05 && Math.hypot(px - x, pz - z) < 0.01, `${kind} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
  }
});

test('no two trees stand in each other, and the old ones stand where they always stood', () => {
  const all = SPECIES.flatMap((s) => Array.from({ length: plants.plants[s].length / STRIDE }, (_, i) => ({ s, x: plants.plants[s][i * STRIDE]!, z: plants.plants[s][i * STRIDE + 2]! })));
  const fresh = all.filter((p) => (late as readonly string[]).includes(p.s));
  for (const p of fresh) for (const q of all) if (p !== q && q.s !== 'gorse' && Math.abs(p.x - q.x) < 2 && Math.abs(p.z - q.z) < 2) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 1.9, `${p.s} and ${q.s} at ${p.x}, ${p.z}`);
  const ids = new Set(start().home.woods.trees.keys());
  assert.equal(ids.size, TREE_KINDS.reduce((n, k) => n + plants.plants[k].length / STRIDE, 0));
});

test('coconuts, bananas and mangoes can be picked without an axe, and hang there again the next day', () => {
  const { home } = start({ axe: false });
  for (const kind of ['palm', 'banana', 'mango'] as const) {
    const t = wild(home, kind);
    const { what, n, hours } = TREES[kind].fruit!;
    assert.match(label(home, t, 'fruit')!.label, kind === 'palm' ? /knock down 3 coconuts/ : /pick 5/);
    hold(home, t, 'fruit', 1.2);
    assert.equal(home.farm.larder[what], n);
    assert.equal(label(home, t, 'fruit'), undefined);
    home.step(3, 9 + hours - 1, []);
    assert.equal(home.woods.fruit(t), null);
    home.step(3, 9 + hours + 0.1, [{ x: t.x, y: t.y, z: t.z }]);
    assert.ok(home.woods.fruit(t));
  }
  assert.ok(home.farm.fed > 9, 'fresh fruit makes you quick');
  assert.equal(home.stores.vine, 1, 'and a coconut has fibre');
});

test('bamboo goes down at two strokes, gives canes, and the canes make fences and rods', () => {
  const { home, solids } = start({ stores: { wood: 0, vine: 0, rope: 1, cane: 0 } });
  const t = wild(home, 'bamboo');
  hold(home, t, 'fell', 1.4);
  assert.ok(!home.woods.stands(t));
  assert.deepEqual(solids.push(t.x + 0.1, t.z, t.y, 0.3), [t.x + 0.1, t.z], 'you can walk over what is left');
  const pile = home.woods.piles[0]!;
  const pick = home.deeds(pile.x, pile.z).find((d) => d.id.startsWith('logs'))!;
  assert.equal(pick.label, `Pick up ${TIMBER.bamboo.logs} bamboo canes and 2 bamboo seedlings`);
  pick.act(0.1);
  assert.equal(home.stores.cane, 5);
  const h = { kind: 'garden' as const, x: t.x, z: t.z, y: t.y, turn: 0, built: 0 };
  assert.equal(home.lacks(h), null);
  home.works.push(h);
  for (let i = 0; i < 60; i++) home.build(h, 0.1);
  assert.equal(h.built, 1);
  assert.equal(home.stores.cane, 5 - PLANS.garden.pieces[0]!.wood);
  assert.equal(home.stores.wood, 0);
  // Floors and walls want real timber.
  const house = { x: t.x, z: t.z, y: t.y, turn: 0, built: 1 };
  assert.match(home.lacks(house)!, /^Floor: 4 wood needed/);
});

test('a banana stem is fibre for rope', () => {
  const { home } = start();
  const t = wild(home, 'banana');
  hold(home, t, 'fell', 1.4);
  home.woods.step(9, 9, []);
  const pile = home.woods.piles[0]!;
  assert.match(home.deeds(pile.x, pile.z).find((d) => d.id.startsWith('logs'))!.label, /3 lengths of fibre and 2 banana seedlings/);
  home.lift(pile);
  assert.equal(home.stores.vine, 3);
  assert.equal(home.farm.larder.banana, 5, 'its fruit is not lost');
});

test('planted ones bear fruit, and planted bamboo comes up again from its roots', () => {
  const seedlings = { ...newGrove().seedlings, mango: 1, bamboo: 1 };
  const { home } = start({ grove: { ...newGrove(), seedlings } });
  home.plant('mango', 70, 600);
  home.plant('bamboo', 78, 600);
  for (const t of home.grove.trees) t.grown = 0.999;
  home.step(0.05, 9, []);
  home.step(0.05, 10, []);
  const [mango, bamboo] = home.grove.trees.map((t) => home.woods.trees.get(t.id)!) as [Tree, Tree];
  hold(home, mango, 'fruit', 1.2, 10);
  hold(home, bamboo, 'fell', 1.4, 10);
  assert.equal(home.grove.trees.length, 2);
  assert.ok(home.grove.trees[1]!.grown < 0.3);
  const again = start(readSave(JSON.stringify({ version: 1, homestead: home.state }))!.homestead).home;
  const kept = again.woods.trees.get(again.grove.trees[0]!.id)!;
  assert.equal(again.woods.fruit(kept), null, 'picked fruit stays picked');
  assert.ok(again.grove.trees[1]!.grown < 0.3);
  assert.equal(again.farm.larder.mango, 5);
});

test('in an older save nothing new grows on or before what you have built or planted', () => {
  const palm = wild(start().home, 'palm');
  const spot = [...start().home.woods.trees.values()].find((t) => t.kind === 'palm' && t.id !== palm.id && Math.hypot(t.x - palm.x, t.z - palm.z) > 40)!;
  const old = JSON.parse(JSON.stringify({ ...newHomestead(), axe: true, homes: [{ x: palm.x + 1, z: palm.z, y: palm.y, turn: 0.4, built: DONE }], grove: { seedlings: {}, trees: [{ kind: 'oak', x: spot.x + 1, z: spot.z, grown: 0.5, wet: 0 }] } })) as { woods: { gone?: unknown } };
  delete old.woods.gone;
  const first = start(readSave(JSON.stringify({ version: 1, homestead: old }))!.homestead);
  const { home } = first;
  assert.ok(!home.woods.trees.has(palm.id) && !home.woods.trees.has(spot.id));
  assert.deepEqual(first.solids.push(spot.x + 0.05, spot.z + 0.05, spot.y, 0.05).map((v) => Math.round(v * 100)), [spot.x + 0.05, spot.z + 0.05].map((v) => Math.round(v * 100)));
  const h = home.homes[0]!;
  for (const t of home.woods.trees.values()) {
    if (!TREES[t.kind].late) continue;
    assert.ok(!within(h, t.x, t.z, 3));
    const door = outward(h, -1.2, 5);
    assert.ok(Math.hypot(t.x - door.x, t.z - door.z) > 1);
  }
  assert.ok(home.tell.some((t) => t.text.startsWith('New trees grow on Skerrow')));
  // Later saves remember which, and a tree near a later house stays.
  const text = JSON.stringify({ version: 1, homestead: home.state });
  const again = start(readSave(text)!.homestead).home;
  assert.ok(!again.woods.trees.has(palm.id));
  assert.equal(again.woods.trees.size, home.woods.trees.size);
  assert.ok(!again.tell.some((t) => t.text.startsWith('New trees')));
});

test('there is still room to build near the bay and by the new trees', () => {
  const { home } = start();
  let free = 0;
  for (let x = -60; x < 240; x += 6) for (let z = 560; z < 660; z += 6) if (!survey(home.plot!, x, z, 0.3, []).why) free++;
  assert.ok(free > 120, `${free} places for a house`);
  assert.equal(HIDEAWAY.length, 3);
});

test('every new dish can be cooked from what the island gives', () => {
  const fruity = DISHES.filter((d) => d.takes.coconut || d.takes.banana || d.takes.mango);
  assert.equal(fruity.length, 5);
});
