import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Player, type Footing } from '../src/game/player.ts';
import { readSave } from '../src/game/save.ts';
import { pickDeed, Story, type Deed } from '../src/game/story.ts';
import { MILL, WHEEL_SPOTS } from '../src/world/layout.ts';
import { Solids } from '../src/world/scatter.ts';

const at = { spindle: { x: -1.33, z: -0.93 }, tail: { out: 8.6, y: 1 } };
const do_ = (s: Story, id: string, dt = 0): Deed => {
  const deed = s.deeds().find((d) => d.id === id);
  assert.ok(deed, `nothing called ${id}`);
  deed.act(dt);
  return deed;
};
const hold = (s: Story, teeth: number): void => {
  for (let i = 0; i < 4 && s.inHand !== teeth; i++) s.hand++;
  assert.equal(s.inHand, teeth);
};
const windFrom = 2.2;

test('the mill can be mended from start to finish', () => {
  const s = new Story(null, at);
  for (const teeth of [32, 28, 22, 18]) do_(s, `wheel-${teeth}`);
  assert.equal(s.deeds().filter((d) => d.id.startsWith('wheel')).length, 0);

  hold(s, 32);
  do_(s, 'nut');
  assert.equal(s.mill.state.nut, null, 'too wide a wheel does not go on');
  hold(s, 18);
  do_(s, 'nut');
  assert.equal(s.mill.state.nut, 18);
  hold(s, 32);
  do_(s, 'wallower');
  do_(s, 'cloths');
  do_(s, 'brake');
  for (let i = 0; i < 600; i++) s.step(1 / 30, 0, 0, 0.4, windFrom);
  assert.ok(!s.mill.state.mended, 'the sails face the wrong way');
  for (let i = 0; i < 240; i++) do_(s, 'tail', 1 / 30);
  assert.ok(s.mill.facing(windFrom) > 0.8, `${s.mill.state.cap}`);
  for (let i = 0; i < 1500; i++) s.step(1 / 30, 0, 0, 0.4, windFrom);
  assert.ok(s.mill.state.mended);
  assert.ok(s.tell.some((t) => t.good && t.text.includes('grinding')));
});

test('a wrong wheel can be taken out again, and no wheel is ever lost', () => {
  const s = new Story(null, at);
  do_(s, 'wheel-28');
  do_(s, 'wheel-18');
  hold(s, 18);
  do_(s, 'wallower');
  assert.deepEqual(s.carried, [28]);
  do_(s, 'wallower');
  assert.deepEqual([...s.carried].sort(), [18, 28]);
  const again = readSave(JSON.stringify({
    version: 1, hours: 9, x: 0, z: 0, yaw: 0, carried: s.carried, taken: s.taken, places: [], mill: s.mill.state,
  }))!;
  assert.deepEqual([...again.taken].sort(), [18, 28]);
});

test('every deed can be reached and looked at from somewhere you can stand', () => {
  const s = new Story(null, at);
  for (const teeth of [32, 28, 22, 18]) assert.ok(WHEEL_SPOTS[teeth]);
  do_(s, 'wheel-28');
  for (const d of s.deeds()) {
    const y = Number.isNaN(d.y) ? 0.4 : d.y;
    let found = false;
    for (let a = 0; a < 6.28 && !found; a += 0.3) {
      const eye = { x: d.x + Math.cos(a) * d.near * 0.8, y: y + 0.4, z: d.z + Math.sin(a) * d.near * 0.8 };
      const len = Math.hypot(d.x - eye.x, y - eye.y, d.z - eye.z);
      const look = { x: (d.x - eye.x) / len, y: (y - eye.y) / len, z: (d.z - eye.z) / len };
      found = pickDeed(s.deeds(), eye, look, () => 0)?.id === d.id;
    }
    assert.ok(found, `${d.id} is always hidden by something else`);
  }
});

test('you can walk in at the mill door and not through its wall', () => {
  const solids = new Solids();
  solids.ring({ x: 0, z: 0, inner: MILL.inner, outer: MILL.outer, door: 0, doorHalf: MILL.doorHalf, y: 0.1, top: 10 });
  const world: Footing = {
    height: (x, z, y) => Math.max(0, solids.floor(x, z, y)), water: () => -Infinity, push: (x, z, y, r) => solids.push(x, z, y, r),
  };
  const go = { forward: 1, side: 0, run: true, jump: false };
  const walk = (x: number, z: number, yaw: number, seconds: number): Player => {
    const p = new Player(world, x, z, yaw);
    for (let t = 0; t < seconds * 60; t++) {
      const before = [p.x, p.z] as const;
      p.step(1 / 60, go);
      assert.ok(Math.hypot(p.x - before[0], p.z - before[1]) < 0.35, 'no jumps');
    }
    return p;
  };
  const west = Math.PI / 2;
  const inside = walk(8, 0.15, west, 1.6);
  assert.ok(Math.hypot(inside.x, inside.z) < MILL.inner && inside.y > 0.05, `${inside.x},${inside.z}`);
  const outside = walk(8, 1.6, west, 3);
  assert.ok(Math.hypot(outside.x, outside.z) >= MILL.outer);
  const stuck = walk(0, 0, 0, 3);
  assert.ok(Math.hypot(stuck.x, stuck.z) <= MILL.inner);
});
