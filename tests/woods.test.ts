import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockSolids, Homestead, newHomestead, VINES_A_ROPE } from '../src/game/homestead.ts';
import { readSave } from '../src/game/save.ts';
import { pickDeed, type Deed } from '../src/game/story.ts';
import { REGROW, TIMBER, VINES, VINE_REGROW, Woods, type Tree } from '../src/game/woods.ts';
import { BLOCK, COPSE } from '../src/world/layout.ts';
import { scatter, Solids } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';

const ground = new Ground(buildTerrain());
const plants = scatter(ground);
const start = (state = newHomestead()): { home: Homestead; solids: Solids } => {
  const solids = new Solids(plants.solids);
  return { home: new Homestead(plants, solids, state), solids };
};
const height = (x: number, z: number): number => ground.height(x, z);

/** Stands a stride from a tree, looks at some height of it, and gives what the prompt would offer. */
function offered(home: Homestead, at: { x: number; y: number; z: number }, side = 1.1): { deed: Deed | null; x: number; z: number } {
  const [x, z] = [at.x + side, at.z];
  const eye = { x, y: height(x, z) + 1.68, z };
  const d = [at.x - eye.x, at.y - eye.y, at.z - eye.z] as const;
  const n = Math.hypot(...d);
  return { deed: pickDeed(home.deeds(x, z), eye, { x: d[0] / n, y: d[1] / n, z: d[2] / n }, height), x, z };
}
const work = (home: Homestead, deed: Deed, seconds: number, hours = 10): void => {
  for (let t = 0; t < seconds; t += 0.05) {
    deed.act(0.05);
    home.step(0.05, hours, []);
  }
};
const find = (home: Homestead, want: (t: Tree) => boolean): Tree => {
  let best: Tree | null = null;
  home.woods.near(COPSE.x, COPSE.z, 60, (t) => {
    if (want(t)) best ??= t;
  });
  assert.ok(best);
  return best;
};

test('the little wood by the bay has enough timber and vines for a first house', () => {
  const { home } = start();
  let logs = 0;
  let vines = 0;
  home.woods.near(COPSE.x, COPSE.z, 40, (t) => {
    logs += TIMBER[t.kind].logs;
    vines += t.vine ? VINES : 0;
  });
  assert.ok(logs >= 60, `${logs} logs`);
  assert.ok(vines >= 12, `${vines} vines`);
});

test('no tree falls to bare hands, and the axe is where the words say', () => {
  const { home } = start();
  const tree = find(home, (t) => !t.vine);
  assert.match(offered(home, { ...tree, y: tree.y + 1.3 }).deed!.label, /Look at the tree/);
  const axe = offered(home, { x: BLOCK.x, y: height(BLOCK.x, BLOCK.z) + 0.5, z: BLOCK.z }).deed!;
  assert.equal(axe.label, 'Take the axe');
  axe.act(0);
  assert.match(offered(home, { ...tree, y: tree.y + 1.3 }).deed!.label, /fell/);
});

test('a tree comes down away from you, leaves a stump you can step over, and logs to pick up', () => {
  const { home, solids } = start({ ...newHomestead(), axe: true });
  const tree = find(home, (t) => t.kind === 'oak' && !t.vine);
  const { deed, x, z } = offered(home, { ...tree, y: tree.y + 1.3 });
  assert.notDeepEqual(solids.push(tree.x + 0.1, tree.z, tree.y, 0.3), [tree.x + 0.1, tree.z]);
  work(home, deed!, 2);
  assert.ok(home.woods.stands(tree), 'too soon');
  work(home, deed!, 2.2);
  assert.ok(!home.woods.stands(tree));
  assert.equal(home.stores.wood, 0);
  for (let i = 0; i < 80; i++) home.step(0.05, 10, [{ x, y: 0, z }]);
  const [pile] = home.woods.piles;
  assert.ok(pile && Math.hypot(pile.x - x, pile.z - z) > Math.hypot(tree.x - x, tree.z - z), 'it fell towards the axe');
  assert.deepEqual(solids.push(tree.x + 0.1, tree.z, tree.y + 0.12, 0.3), [tree.x + 0.1, tree.z]);
  offered(home, { x: pile.x, y: height(pile.x, pile.z) + 0.3, z: pile.z }).deed!.act(0);
  assert.equal(home.stores.wood, TIMBER.oak.logs);
  assert.equal(home.woods.piles.length, 0);
});

test('looking up at the vine pulls it down, looking lower swings the axe', () => {
  const { home } = start({ ...newHomestead(), axe: true });
  const tree = find(home, (t) => t.vine && t.kind === 'oak');
  assert.match(offered(home, { ...tree, y: tree.y + 0.7 }).deed!.label, /fell/);
  const { deed } = offered(home, { ...tree, y: tree.y + 2.1 });
  assert.match(deed!.label, /vine/);
  work(home, deed!, 1.1);
  assert.equal(home.stores.vine, VINES);
  assert.ok(home.woods.stands(tree) && !home.woods.hangs(tree));
});

test('the chopping block and the post stand in your way', () => {
  const { solids } = start();
  blockSolids(solids, height);
  for (const { x, z } of [BLOCK, BLOCK.post]) assert.notDeepEqual(solids.push(x + 0.1, z, height(x, z), 0.3), [x + 0.1, z]);
});

test('a tree that falls uphill comes to rest sooner', () => {
  const { home } = start({ ...newHomestead(), axe: true });
  home.woods.ground = (x) => x * 0.5;
  const tree = find(home, (t) => t.kind === 'oak');
  for (let i = 0; i < 20; i++) home.woods.chop(tree, 0.5, { x: tree.x - 1, z: tree.z }, 10);
  assert.ok(home.woods.falling[0]!.rest < 1.1);
});

test('two lengths of vine make a rope, and holding on makes as many as there is vine for', () => {
  const { home } = start({ ...newHomestead(), stores: { wood: 0, vine: 5, rope: 0 } });
  for (let i = 0; i < 200; i++) {
    const { deed } = offered(home, { x: BLOCK.post.x, y: height(BLOCK.post.x, BLOCK.post.z) + 0.4, z: BLOCK.post.z });
    if (!deed!.hold) break;
    work(home, deed!, 0.05);
  }
  assert.deepEqual(home.stores, { wood: 0, vine: 5 % VINES_A_ROPE, rope: 2, cane: 0 });
});

test('trees and vines grow back when nobody is near, and not where something stands', () => {
  const { home, solids } = start({ ...newHomestead(), axe: true });
  const { woods } = home;
  const [a, b] = [find(home, (t) => t.kind === 'birch'), find(home, (t) => t.vine)];
  for (let i = 0; i < 20; i++) woods.chop(a, 0.5, { x: 0, z: 0 }, 10);
  woods.strip(b, 10);
  woods.step(5, 10 + REGROW - 1, []);
  assert.ok(!woods.stands(a) && woods.hangs(b) === (VINE_REGROW < REGROW));
  const near = [{ x: a.x + 60, z: a.z }];
  woods.step(5, 10 + REGROW, near);
  woods.step(5, 11 + REGROW, near);
  assert.ok(!woods.stands(a), 'it grew while you looked');
  woods.taken = () => true;
  woods.step(5, 11 + REGROW, []);
  assert.ok(!woods.stands(a), 'it grew through a floor');
  woods.taken = () => false;
  woods.step(5, 11 + REGROW, []);
  assert.ok(woods.stands(a) && woods.hangs(b));
  assert.notDeepEqual(solids.push(a.x + 0.05, a.z, a.y, 0.3), [a.x + 0.05, a.z]);
});

test('the woods are as you left them after a save, also in the middle of a fall', () => {
  const { home } = start({ ...newHomestead(), axe: true, stores: { wood: 3, vine: 2, rope: 1 } });
  const tree = find(home, (t) => t.kind === 'oak');
  for (let i = 0; i < 20; i++) home.woods.chop(tree, 0.5, { x: 0, z: 0 }, 30);
  const text = JSON.stringify({ version: 1, homestead: home.state });
  const again = start(readSave(text)!.homestead);
  assert.ok(!again.home.woods.stands(tree));
  assert.equal(again.home.woods.piles.length, 1);
  assert.deepEqual(again.home.stores, { wood: 3, vine: 2, rope: 1, cane: 0 });
  assert.ok(again.home.axe);
  assert.deepEqual(again.solids.push(tree.x + 0.1, tree.z, tree.y + 0.12, 0.3), [tree.x + 0.1, tree.z]);
});

test('older saves and rubbish give an untouched wood', () => {
  const { gone: _, deep: __, ...woods } = newHomestead().woods;
  assert.deepEqual(readSave('{"version":1}')!.homestead, { ...newHomestead(), woods });
  const odd = readSave(JSON.stringify({ version: 1, homestead: {
    axe: 'yes', stores: { wood: -4, vine: 1e99, rope: 'x' }, woods: { felled: [[1, null], 'a', [2.5, 3]], bare: 7, piles: [{ x: 'a' }, null, { x: 1, z: 1, logs: 4 }] },
  } }))!.homestead;
  assert.deepEqual(odd.stores, { wood: 0, vine: 0, rope: 0, cane: 0 });
  assert.deepEqual(odd.woods, { felled: [], bare: [], piles: [{ x: 1, z: 1, turn: 0, logs: 4 }] });
  assert.ok(new Woods(plants, new Solids(plants.solids), { felled: [[123456789, 1]], bare: [[-1, 1]], piles: [] }).felled.size === 0);
});

test('a night asleep lets the wood round the house grow back', () => {
  const woods = new Woods(plants, new Solids(plants.solids));
  const t = [...woods.trees.values()][0]!;
  while (woods.stands(t)) woods.chop(t, 0.5, { x: t.x + 1, z: t.z }, 10);
  woods.step(5, 10, []);
  const here = [{ x: t.x + 20, z: t.z }];
  for (let h = 10; h < 13 + REGROW; h += 0.5) woods.step(4, h, here);
  assert.ok(!woods.stands(t), 'it grew while you looked');
  woods.step(0.1, 22 + REGROW, here);
  assert.ok(woods.stands(t));
});
