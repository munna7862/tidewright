import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Crew, newCrew } from '../src/game/crew.ts';
import { DAMP, Grove, GROWTH, MOST_PLANTED, newGrove, ROOM, SHOOTS, stature } from '../src/game/grove.ts';
import { DONE, outward, survey } from '../src/game/homes.ts';
import { Homestead, newHomestead, type HomesteadState } from '../src/game/homestead.ts';
import { readSave } from '../src/game/save.ts';
import { TIMBER, type Tree } from '../src/game/woods.ts';
import { makeLandmarks } from '../src/gfx/landmarks.ts';
import { COPSE } from '../src/world/layout.ts';
import { scatter, Solids } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';

const ground = new Ground(buildTerrain());
const plants = scatter(ground);
const height = (x: number, z: number): number => ground.height(x, z);
const path = (x: number, z: number): number => ground.mask(x, z, 0);
const start = (state: HomesteadState = newHomestead()): { home: Homestead; solids: Solids } => {
  const solids = new Solids(plants.solids);
  const home = new Homestead(plants, solids, state);
  home.survey(height, path);
  return { home, solids };
};
const rich = (): HomesteadState => ({ ...newHomestead(), axe: true, grove: { ...newGrove(), seedlings: { ...newGrove().seedlings, pine: 5, oak: 5, birch: 5 } } });
/** A spot with room for a tree, near some place. */
const room = (home: Homestead, x: number, z: number): { x: number; z: number } => {
  for (let r = 0; r < 60; r += 2) for (let a = 0; a < 12; a++) {
    const p = { x: x + Math.cos(a * 0.52) * r, z: z + Math.sin(a * 0.52) * r };
    if (!home.grove.refuses(p.x, p.z, home.plot!, home.all)) return p;
  }
  throw new Error('no room');
};
/** Lets island hours go by. */
const pass = (home: Homestead, from: number, hours: number, rain = 0): number => {
  for (let h = 0; h <= hours; h += 0.25) home.step(0.05, from + h, [], { rain, night: 0 });
  return from + hours;
};

test('a felled tree leaves two seedlings of its kind, which come up with the logs', () => {
  const { home } = start({ ...newHomestead(), axe: true });
  const tree = [...home.woods.trees.values()].find((t) => t.kind === 'oak' && home.woods.stands(t))!;
  while (home.woods.stands(tree)) home.woods.chop(tree, 0.5, { x: tree.x + 1, z: tree.z }, 9);
  home.woods.step(9, 9, []);
  const pile = home.woods.piles[0]!;
  const deed = home.deeds(pile.x, pile.z).find((d) => d.label.startsWith('Pick up'))!;
  assert.equal(deed.label, `Pick up ${TIMBER.oak.logs} logs and 2 oak seedlings`);
  deed.act(0.1);
  assert.deepEqual(home.grove.seedlings, { ...newGrove().seedlings, oak: SHOOTS });
});

test('T takes a seedling out, holding E sets it ahead of you, and the next press sets another', () => {
  const { home } = start(rich());
  const at = room(home, 60, 600);
  home.seed();
  home.aimSeedling(at.x, at.z + 2.3, 0);
  const deed = home.seedDeed!;
  assert.match(deed.label, /^Hold to plant a pine, 5 left/);
  for (let t = 0; t < 1; t += 0.1) deed.act(0.1);
  assert.equal(home.grove.trees.length, 1);
  assert.equal(home.grove.seedlings.pine, 4);
  home.aimSeedling(at.x, at.z + 2.3, 0);
  assert.notEqual(home.seedDeed!.id, deed.id);
  assert.ok(home.seedDeed!.mute, 'no second tree on the same spot');
  home.seedDeed!.turn!();
  assert.equal(home.planting!.kind, 'oak');
  home.seed();
  assert.equal(home.planting, null);
});

test('a watered seedling is timber after a day and a half, a dry one takes about twice as long, and rain waters it', () => {
  for (const how of ['watered', 'dry', 'rain'] as const) {
    const { home } = start(rich());
    const at = room(home, 60, 600);
    assert.ok(home.plant('birch', at.x, at.z));
    const t = home.grove.trees[0]!;
    let h = 9;
    while (t.grown < 1 && h < 200) {
      if (how === 'watered' && t.wet <= 0) home.grove.water(t);
      h = pass(home, h, 1, how === 'rain' ? 1 : 0);
    }
    const took = h - 9;
    const want = how === 'dry' ? GROWTH * 2 - 6 : GROWTH;
    assert.ok(Math.abs(took - want) < 3, `${how}: ${took} hours`);
  }
  const t = { kind: 'oak', grown: 0, wet: DAMP } as never;
  assert.equal(Grove.left(t), DAMP + (GROWTH - DAMP) * 2);
});

test('a young tree lets you by until it is stiff, and the grown one can be felled, and is then gone', () => {
  const { home, solids } = start(rich());
  const at = room(home, 60, 600);
  home.plant('oak', at.x, at.z);
  const t = home.grove.trees[0]!;
  const y = height(at.x, at.z);
  const stopped = (): boolean => {
    const [x, z] = solids.push(at.x + 0.1, at.z, y, 0.3);
    return Math.hypot(x - at.x - 0.1, z - at.z) > 0.05;
  };
  assert.equal(stopped(), false);
  t.grown = 0.999;
  const h = pass(home, 9, 2);
  assert.equal(t.grown, 1);
  assert.equal(stopped(), true);
  const timber = home.woods.trees.get(t.id)!;
  assert.ok(home.woods.stands(timber));
  while (home.woods.stands(timber)) home.woods.chop(timber, 0.5, { x: at.x + 1, z: at.z }, h);
  // A game kept while it comes down has its logs, and no tree.
  const kept = readSave(JSON.stringify({ version: 1, homestead: home.state }))!.homestead;
  assert.equal(kept.grove!.trees.length, 0);
  assert.equal(kept.woods.felled.length, 0);
  assert.deepEqual(kept.woods.piles.map((p) => p.shoots), ['oak']);
  home.woods.step(9, h, []);
  pass(home, h, 1);
  assert.equal(home.grove.trees.length, 0);
  assert.equal(stopped(), false);
  assert.equal(home.woods.trees.has(t.id), false);
  assert.equal(home.woods.piles[0]!.logs, TIMBER.oak.logs);
  assert.equal(home.grove.refuses(at.x, at.z, home.plot!, home.all), null, 'there is room again');
});

test('trees want dry, level, free ground', () => {
  const { home } = start(rich());
  const why = (x: number, z: number): string | null => home.grove.refuses(x, z, home.plot!, home.all);
  const at = room(home, 60, 600);
  home.plant('pine', at.x, at.z);
  assert.match(why(at.x + ROOM - 0.3, at.z)!, /another tree/);
  assert.match(why(0, 1990)!, /Salt water/);
  const wild = [...home.woods.trees.values()].find((t) => t.y > 4 && Math.hypot(t.x - COPSE.x, t.z - COPSE.z) < 60)!;
  assert.ok(why(wild.x + 0.5, wild.z));
  const site = survey(home.plot!, 70, 622, 0.35, []);
  home.homes.push({ x: 70, z: 622, y: site.y, turn: 0.35, built: DONE });
  const door = outward(home.homes[0]!, 0, 4.4);
  assert.match(why(door.x, door.z)!, /stands here already/);
});

test('no tree goes into the stone circle or the shed on the quay', () => {
  const { home, solids } = start(rich());
  makeLandmarks(ground, solids);
  for (const [x0, z0] of [[-497, -298], [541, 451]] as const) {
    for (let x = x0 - 14; x < x0 + 14; x += 0.5) for (let z = z0 - 14; z < z0 + 14; z += 0.5) {
      if (home.grove.refuses(x, z, home.plot!, home.all)) continue;
      const y = height(x, z);
      const [px, pz] = solids.push(x, z, y, 0.4);
      assert.ok(Math.hypot(px - x, pz - z) < 0.02 && solids.floor(x, z, 99) <= y + 0.05, `${x}, ${z}`);
    }
  }
});

test('a tree that somebody else plants does not take yours out of your hands', () => {
  const { home } = start(rich());
  const at = room(home, 60, 600);
  const far = room(home, 90, 600);
  home.seed();
  home.aimSeedling(at.x, at.z + 2.3, 0);
  const { id } = home.seedDeed!;
  home.plant('oak', far.x, far.z);
  assert.equal(home.seedDeed!.id, id);
});

test('a house cannot be pegged out over a young tree', () => {
  const { home } = start(rich());
  let spot: { x: number; z: number } | null = null;
  for (let x = -100; x < 200 && !spot; x += 4) for (let z = 560; z < 700 && !spot; z += 4) if (!survey(home.plot!, x, z, 0, []).why && !home.grove.refuses(x, z, home.plot!, [])) spot = { x, z };
  assert.ok(spot);
  home.plant('birch', spot.x, spot.z);
  assert.match(survey(home.plot!, spot.x, spot.z, 0, []).why!, /young tree/);
  home.grove.lift(home.grove.trees[0]!);
  assert.equal(home.grove.seedlings.birch, 5);
  assert.equal(survey(home.plot!, spot.x, spot.z, 0, []).why, null);
});

test('a dry young tree asks for water, a wet one can be dug up', () => {
  const { home } = start(rich());
  const at = room(home, 60, 600);
  home.plant('oak', at.x, at.z);
  const t = home.grove.trees[0]!;
  const deed = (): { label: string; act: (dt: number) => void } => home.deeds(at.x + 1, at.z).find((d) => d.id.startsWith('young'))!;
  assert.match(deed().label, /^Hold to dig up the young oak {2}\(tall in about \d+ hours\)$/);
  t.wet = 0;
  const water = deed();
  assert.equal(water.label, 'Hold to water the young oak');
  for (let i = 0; i < 12; i++) water.act(0.1);
  assert.equal(t.wet, DAMP);
});

test('planted trees and seedlings are kept, and nonsense in a save is dropped', () => {
  const { home } = start(rich());
  const at = room(home, 60, 600);
  home.plant('oak', at.x, at.z);
  Object.assign(home.grove.trees[0]!, { grown: 0.4, wet: 3 });
  const kept = readSave(JSON.stringify({ version: 1, homestead: home.state }))!.homestead;
  const again = start(kept).home.grove;
  assert.deepEqual(again.state, home.grove.state);
  assert.equal(again.trees[0]!.y, height(at.x, at.z));
  const odd = readSave(JSON.stringify({ version: 1, homestead: { grove: { seedlings: { oak: -3, pine: 'x', birch: 2.7 }, trees: [{ kind: 'cactus', x: 1, z: 1 }, { kind: 'oak', x: 'a', z: 1 }, { kind: 'oak', x: 10, z: 600, grown: 9, wet: -4 }, null, ...Array(300).fill({ kind: 'pine', x: 1, z: 2 })] } } }))!.homestead.grove!;
  assert.deepEqual(odd.seedlings, { ...newGrove().seedlings, birch: 2 });
  assert.ok(odd.trees.length <= MOST_PLANTED);
  assert.deepEqual(odd.trees[0], { kind: 'oak', x: 10, z: 600, grown: 0, wet: 0 });
  // A game from before there were seedlings.
  const old = readSave(JSON.stringify({ version: 1, homestead: { axe: true } }))!.homestead;
  assert.equal(start(old).home.grove.count, 0);
});

test('a grown planted tree is still timber after a reload', () => {
  const { home } = start(rich());
  const at = room(home, 60, 600);
  home.plant('pine', at.x, at.z);
  home.grove.trees[0]!.grown = 0.999;
  pass(home, 9, 1);
  const again = start(readSave(JSON.stringify({ version: 1, homestead: home.state }))!.homestead).home;
  const t = again.woods.trees.get(again.grove.trees[0]!.id)! as Tree;
  assert.ok(again.woods.stands(t) && t.planted);
  assert.equal(t.y, height(at.x, at.z));
  assert.equal(stature(1), 1);
});

const isle = (): { home: Homestead; crew: Crew; at: { x: number; z: number }; tick: (seconds: number) => void } => {
  const { home, solids } = start(rich());
  const at = room(home, 60, 600);
  const crew = new Crew({
    height: (x, z, y) => Math.max(height(x, z), solids.floor(x, z, y)), made: () => false, water: () => -Infinity,
    push: (x, z, y, r) => solids.push(x, z, y, r),
  }, home, { x: at.x, z: at.z + 2.3, yaw: 0 }, { ...newCrew(), met: true });
  let hours = 9;
  const tick = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / 30) {
      hours += 1 / 30 / 60;
      const { body } = crew.you;
      if (home.planting) home.aimSeedling(body.x, body.z, body.yaw);
      crew.step(1 / 30, { hours, water: () => -Infinity, seat: null, waters: null });
      home.step(1 / 30, hours, [body, crew.mate.body]);
    }
  };
  return { home, crew, at, tick };
};

test('whoever comes along plants the next tree beside yours, and leaves you a seedling', () => {
  const { home, crew, at, tick } = isle();
  home.seed();
  tick(6);
  assert.equal(home.grove.trees.length, 0, 'you plant the first');
  home.plant('pine', at.x, at.z);
  home.sincePlant = 0;
  home.yours = 1;
  tick(25);
  assert.equal(home.grove.trees.length, 2, `one for each of yours; ${crew.mate.act}`);
  for (let i = 0; i < 16; i++) {
    home.sincePlant = 0;
    home.yours++;
    tick(10);
  }
  assert.ok(home.grove.count >= 1, 'one is left for you');
  const gaps = home.grove.trees.flatMap((a, i) => home.grove.trees.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.z - b.z)));
  assert.ok(Math.min(...gaps) >= ROOM);
});

test('a companion waters young trees that have gone dry', () => {
  const { home, at, tick } = isle();
  const spot = room(home, at.x + 9, at.z);
  home.plant('birch', spot.x, spot.z);
  home.grove.trees[0]!.wet = 0;
  tick(25);
  assert.ok(home.grove.trees[0]!.wet > 20, `${home.grove.trees[0]!.wet}`);
});
