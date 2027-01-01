import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockSolids, Homestead, newHomestead, type HomesteadState } from '../src/game/homestead.ts';
import { DONE, outward, plan, survey, type HomeState } from '../src/game/homes.ts';
import { choose, LAMP_KINDS, type LampKind, type Shine } from '../src/game/lights.ts';
import { readSave } from '../src/game/save.ts';
import { MILL } from '../src/world/layout.ts';
import { scatter, Solids } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';

const ground = new Ground(buildTerrain());
const plants = scatter(ground);
const height = (x: number, z: number): number => ground.height(x, z);
const site = survey({ height, path: () => 0, blocked: () => null }, 70.4, 621.8, 0.28, []);
const house: HomeState = { x: 70.4, z: 621.8, turn: 0.28, y: site.y, built: DONE };

function settled(state: Partial<HomesteadState> = {}): { h: Homestead; solids: Solids } {
  const solids = new Solids(plants.solids);
  blockSolids(solids, height);
  const h = new Homestead(plants, solids, { ...newHomestead(), axe: true, ...state });
  h.survey(height, () => 0);
  h.kindle();
  h.lights.toggle();
  return { h, solids };
}
const night = { rain: 0, night: 1 };
const pass = (h: Homestead, seconds: number, sky = night): void => {
  for (let t = 0; t < seconds; t += 0.1) h.step(0.1, 22, [], sky);
};
const own = (h: Homestead): number => h.lights.state.list.length;

/** Sets down what you look at, and says what the prompt said. */
function put(h: Homestead, kind: LampKind, x: number, z: number, yaw: number, pitch = 0, y = height(x, z)): string {
  while (h.lights.placing !== kind) h.lights.turn();
  h.lights.aim({ x, y, z, yaw, pitch });
  const deed = h.lights.deed!;
  const { label } = deed;
  const before = own(h);
  for (let i = 0; i < 20 && own(h) === before; i++) {
    h.step(0.1, 22, [], night);
    deed.act(0.1);
  }
  return label;
}

test('every light can be set down, costs what it says and comes back whole', () => {
  const { h } = settled();
  Object.assign(h.stores, { wood: 20, rope: 5 });
  let x = 62;
  for (const kind of LAMP_KINDS) put(h, kind, x += 3, 655, 0, -1);
  assert.equal(own(h), 4);
  assert.deepEqual([h.stores.wood, h.stores.rope], [11, 3]);
  h.lights.placing = null;
  for (const l of h.lights.state.list) {
    const deed = h.lights.deeds(l.x, l.z + 1, height(l.x, l.z + 1))[0]!;
    const before = own(h);
    for (let i = 0; i < 20 && own(h) === before; i++) {
      h.step(0.1, 22, [], night);
      deed.act(0.1);
    }
  }
  assert.equal(own(h), 0);
  assert.deepEqual([h.stores.wood, h.stores.rope], [20, 5]);
});

test('a light says what it lacks and stays out of water and doorways', () => {
  const { h } = settled({ homes: [house] });
  assert.match(put(h, 'post', 65, 655, 0), /needs 3 more wood and 1 more rope/);
  Object.assign(h.stores, { wood: 20, rope: 5 });
  h.wet = () => 99;
  assert.match(put(h, 'torch', 65, 655, 0), /Water/);
  h.wet = () => -Infinity;
  const door = outward(house, 0, 5.5);
  assert.equal(own(h), 0);
  put(h, 'bowl', door.x, door.z, house.turn);
  for (const l of h.lights.state.list) assert.ok(Math.hypot(l.x - outward(house, 0, 3).x, l.z - outward(house, 0, 3).z) > 0.5);
});

test('a lantern hangs on the inside of a wall and lights only that room', () => {
  const { h } = settled({ homes: [house] });
  Object.assign(h.stores, { wood: 20, rope: 5 });
  const at = outward(house, 0.3, -0.6);
  const label = put(h, 'lantern', at.x, at.z, house.turn, 0, house.y);
  assert.match(label, /hang/, label);
  const [l] = h.lights.state.list;
  assert.ok(l!.hung && l!.y > house.y + 1.5);
  pass(h, 3);
  const [s] = h.lights.shining(at.x, at.z, 30).filter((q) => q.room);
  assert.ok(s?.room, 'it knows its room');
  assert.match(put(h, 'bowl', at.x, at.z, house.turn, -1, house.y), /outdoors|stands/);
});

test('lights come on at dusk and go out in the morning', () => {
  const { h } = settled();
  Object.assign(h.stores, { wood: 9, rope: 2 });
  put(h, 'torch', 65, 655, 0);
  pass(h, 4);
  const mine = (): number => h.lights.all.find((l) => !l.public)!.lit;
  assert.equal(mine(), 1);
  pass(h, 4, { rain: 0, night: 0 });
  assert.equal(mine(), 0);
  assert.equal(h.lights.shining(65, 655, 50).length, 0);
});

test('the lamps of a machine burn once it is mended', () => {
  const { h } = settled();
  pass(h, 4);
  const at = (): number => h.lights.shining(MILL.x, MILL.z, 30).length;
  assert.equal(at(), 0);
  h.lights.mended.mill = true;
  pass(h, 4);
  assert.equal(at(), 2);
  assert.equal(own(h), 0, 'they are not yours to keep in a save');
});

test('a lantern comes back to you when its tree is felled', () => {
  const { h, solids } = settled();
  Object.assign(h.stores, { wood: 9, rope: 2 });
  const tree = [...h.woods.trees.values()].find((t) => Math.hypot(t.x - 100, t.z - 560) < 60 && height(t.x, t.z + 1.5) > 2)!;
  put(h, 'lantern', tree.x, tree.z + 1.6, 0, 0);
  const l = h.lights.state.list[0]!;
  assert.ok(l.hung, 'it hangs');
  const rope = h.stores.rope;
  h.woods.felled.set(tree.id, 22);
  solids.cut(tree.solid, -Infinity);
  h.woods.changes++;
  pass(h, 0.3);
  assert.equal(own(h), 0);
  assert.equal(h.stores.rope, rope + 1);
});

test('lights are kept in a save, and nonsense is left out', () => {
  const { h } = settled();
  Object.assign(h.stores, { wood: 20, rope: 5 });
  put(h, 'post', 65, 655, 0);
  put(h, 'torch', 69, 655, 0);
  const raw = { version: 1, hours: 9, x: 0, y: 5, z: 600, yaw: 0, homestead: JSON.parse(JSON.stringify(h.state)) };
  raw.homestead.lights.list.push({ kind: 'sun', x: 1, y: 1, z: 1 }, { kind: 'torch', x: 'here' });
  const kept = readSave(JSON.stringify(raw))!.homestead!.lights!;
  assert.deepEqual(kept, h.lights.state);
  delete raw.homestead.lights;
  assert.equal(readSave(JSON.stringify(raw))!.homestead!.lights, undefined);
});

test('the nearest lights are chosen, and none goes out in a jump', () => {
  const list: Shine[] = Array.from({ length: 20 }, (_, i) => ({ x: i * 5, y: 0, z: 0, reach: 10, power: 5, room: null }));
  let last = new Map<number, number>();
  for (let x = 0; x < 60; x += 0.05) {
    const now = new Map(choose(list, { x, y: 0, z: 3 }, 8).map((s) => [s.x, s.power]));
    assert.ok(now.size <= 8);
    if (x > 0) for (const k of new Set([...now.keys(), ...last.keys()])) assert.ok(Math.abs((now.get(k) ?? 0) - (last.get(k) ?? 0)) < 0.25, `light ${k} at ${x}`);
    last = now;
  }
});

test('a lantern hangs on walls and trees only, and stands in nobody\'s way', () => {
  const at = outward(house, 9, 2);
  const garden: HomeState = { kind: 'garden', x: at.x, z: at.z, turn: 0, y: height(at.x, at.z), built: 99 };
  garden.built = plan(garden).pieces.length;
  const { h, solids } = settled({ homes: [house], works: [garden] });
  Object.assign(h.stores, { wood: 20, rope: 5 });
  const { d } = plan(garden);
  put(h, 'lantern', garden.x + 1, garden.z - d - 1.2, Math.PI, 0);
  assert.ok(!h.lights.state.list.some((l) => l.hung), 'not on a fence');
  const floor = outward(house, 0.2, 0.4);
  put(h, 'lantern', floor.x, floor.z, house.turn + Math.PI / 2, -1.2, house.y);
  const l = h.lights.state.list.find((q) => q.y > house.y - 0.3 && !q.hung && Math.hypot(q.x - house.x, q.z - house.z) < 3)!;
  assert.ok(l, 'one stands on the floor');
  assert.deepEqual(solids.push(l.x, l.z, l.y, 0.3), [l.x, l.z]);
});

test('nothing is set down where something will be built, and no more than there is room for', () => {
  const pegs: HomeState = { ...house, built: 0 };
  const { h } = settled({ homes: [pegs] });
  Object.assign(h.stores, { wood: 999, rope: 999 });
  const p = outward(pegs, 0, 2.1);
  assert.match(put(h, 'post', p.x, p.z, pegs.turn), /built here/);
  const b = settled({ lights: { held: false, list: Array.from({ length: 150 }, (_, i) => ({ kind: 'torch' as const, x: 300 + i, y: 1, z: 900, turn: 0, hung: false })) } }).h;
  b.lights.held = true;
  const tree = [...b.woods.trees.values()].find((t) => Math.hypot(t.x - 100, t.z - 560) < 60 && height(t.x, t.z + 1.5) > 2)!;
  assert.match(put(b, 'lantern', tree.x, tree.z + 1.6, 0), /as many lights/);
});
