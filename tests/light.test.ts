import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHARTED, Light, lightSolids, newLight, NOTCHES, TOWER } from '../src/game/light.ts';
import { newMill } from '../src/game/mill.ts';
import { Player, type Footing } from '../src/game/player.ts';
import { readSave } from '../src/game/save.ts';
import { pickDeed, Story, type Deed } from '../src/game/story.ts';
import { LIGHT, QUAY, THING_SPOTS } from '../src/world/layout.ts';
import { Solids } from '../src/world/scatter.ts';

const solids = new Solids();
lightSolids(solids);
const world: Footing = {
  height: (x, z, y) => Math.max(LIGHT.y - 0.05, solids.floor(x, z, y)), water: () => -Infinity,
  push: (x, z, y, r) => solids.push(x, z, y, r),
};
const reach = (p: Player): number => Math.hypot(p.x - LIGHT.x, p.z - LIGHT.z);
/** Walks so as to keep a distance from the middle while going round it. */
function circle(p: Player, way: 1 | -1, seconds: number, run = false, r = 1.5): void {
  for (let t = 0; t < seconds * 60; t++) {
    const a = Math.atan2(p.z - LIGHT.z, p.x - LIGHT.x) + way * 0.5;
    const [tx, tz] = [LIGHT.x + Math.cos(a) * r - p.x, LIGHT.z + Math.sin(a) * r - p.z];
    p.yaw = Math.atan2(-tx, -tz);
    const y = p.y;
    p.step(1 / 60, { forward: 1, side: 0, run, jump: false });
    assert.ok(Math.abs(p.y - y) < 0.5, `the stair jumps from ${y} to ${p.y}`);
  }
}
const go = (p: Player, x: number, z: number, seconds: number, run = false): void => {
  for (let t = 0; t < seconds * 60 && Math.hypot(p.x - x, p.z - z) > 0.15; t++) {
    p.yaw = Math.atan2(p.x - x, p.z - z);
    p.step(1 / 60, { forward: 1, side: 0, run, jump: false });
  }
};
const at = (angle: number, r: number): [number, number] => [LIGHT.x + Math.cos(angle) * r, LIGHT.z + Math.sin(angle) * r];

test('you can walk in, up to the lamp, out on the gallery, and down again', () => {
  const p = new Player(world, ...at(TOWER.door, 7));
  p.y = LIGHT.y;
  go(p, ...at(TOWER.door, 1.5), 6);
  assert.ok(reach(p) < TOWER.inner, 'through the door');
  circle(p, 1, 45);
  assert.ok(Math.abs(p.y - LIGHT.y - TOWER.deck) < 0.01, `at the top: ${p.y - LIGHT.y}`);
  // Round to the hatch by the way that keeps clear of the stair's opening.
  for (let i = 0; i < 40 && Math.abs(Math.atan2(p.z - LIGHT.z, p.x - LIGHT.x) - (TOWER.hatch - Math.PI * 2)) > 0.2; i++) circle(p, 1, 0.1);
  go(p, ...at(TOWER.hatch, 2.9), 4);
  assert.ok(reach(p) > TOWER.room, `out on the gallery: ${reach(p)}`);
  circle(p, 1, 12, true, 4);
  assert.ok(reach(p) < TOWER.rail && p.y > LIGHT.y + TOWER.deck - 0.01, 'the rail holds');
  go(p, ...at(TOWER.hatch, 2.9), 6);
  for (let i = 0; i < 30 && reach(p) > 1.8; i++) {
    circle(p, 1, 0.3, false, 2.9);
    go(p, ...at(TOWER.hatch, 2.9), 3);
    go(p, ...at(TOWER.hatch, 1.5), 2);
  }
  assert.ok(reach(p) < TOWER.room, 'back in');
  circle(p, -1, 60);
  assert.ok(p.y < LIGHT.y + 0.6, `down again: ${p.y - LIGHT.y}`);
});

test('nobody gets through the wall, on any storey, however they run and jump', () => {
  let seed = 7;
  const rnd = (): number => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let n = 0; n < 60; n++) {
    const p = new Player(world, ...at(rnd() * 6.28, 1.5));
    p.y = p.eye = LIGHT.y + rnd() * TOWER.deck;
    for (let i = 0; i < 600; i++) {
      if (i % 20 === 0) p.yaw = rnd() * 6.28;
      p.step(1 / 30, { forward: 1, side: 0, run: rnd() < 0.6, jump: rnd() < 0.1 });
      const up = p.y - LIGHT.y;
      if (up > 2 && up < TOWER.deck - 1) assert.ok(reach(p) < TOWER.inner && reach(p) > TOWER.shaft, `outside at ${up.toFixed(1)} m`);
      if (up > TOWER.deck - 1) assert.ok(reach(p) < TOWER.rail, 'over the rail');
      assert.ok(up > -0.1);
    }
  }
});

test('the light is mended by glass, oil, a flame, a wound weight and the charted time', () => {
  const s = new Story(null);
  const act = (id: string, dt = 0): Deed => {
    const d = s.deeds().find((e) => e.id === id);
    assert.ok(d, `nothing called ${id}`);
    d.act(dt);
    return d;
  };
  const wait = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / 20) s.step(1 / 20, LIGHT.x, LIGHT.z, 0.4, 2);
  };
  const l = s.light.state;
  act('fit-panel');
  act('lamp');
  assert.ok(!l.panel && !l.lit, 'nothing to fit or fill yet');
  act('oil');
  act('panel');
  act('fit-panel');
  act('lamp');
  assert.ok(l.oil && !l.lit);
  act('lamp');
  for (let i = 0; i < 150; i++) act('crank', 1 / 30);
  assert.equal(l.wound, 1);
  wait(60);
  assert.ok(!l.mended, 'it turns too slowly');
  while (NOTCHES[l.notch] !== CHARTED) act('governor');
  wait(40);
  assert.ok(l.mended);
  assert.equal(s.tell.filter((t) => t.good && t.text.includes('ten seconds')).length, 1);
  assert.ok(!s.deeds().some((d) => d.id === 'lamp' || d.id === 'crank'), 'a mended light is left alone');
});

test('flashes come as often as the governor says', () => {
  for (let notch = 0; notch < NOTCHES.length; notch++) {
    const l = new Light({ ...newLight(), panel: true, oil: true, lit: true, wound: 1, notch });
    for (let t = 0; t < 12; t += 1 / 30) l.step(1 / 30);
    const from = l.turn;
    for (let t = 0; t < 60; t += 1 / 30) l.step(1 / 30);
    const flashes = (l.turn - from) / (Math.PI / 2);
    assert.ok(Math.abs(60 / flashes - NOTCHES[notch]!) < NOTCHES[notch]! * 0.05, `${60 / flashes}`);
  }
});

test('every piece of the works can be picked out from the lamp room, and the things from where they lie', () => {
  const s = new Story(null);
  const deck = LIGHT.y + TOWER.deck;
  for (const d of s.deeds().filter((e) => Math.hypot(e.x - LIGHT.x, e.z - LIGHT.z) < 3)) {
    let seen = 0;
    for (let a = 0; a < 6.28; a += 0.05) {
      const [x, z] = at(a, 1.5);
      if (solids.floor(x, z, deck) < deck - 0.1) continue;
      const eye = { x, y: deck + 1.68, z };
      const v = [d.x - x, d.y - eye.y, d.z - z] as const;
      const len = Math.hypot(...v);
      if (pickDeed(s.deeds(), eye, { x: v[0] / len, y: v[1] / len, z: v[2] / len }, () => 0)?.id === d.id) seen++;
    }
    assert.ok(seen > 5, `${d.id}: ${seen}`);
  }
  assert.ok(THING_SPOTS.oil.x < QUAY.pier.x1 && THING_SPOTS.oil.z > QUAY.pier.z0 && THING_SPOTS.oil.z < QUAY.pier.z1);
});

test('the light survives a save, an old save has none, and nonsense is put right', () => {
  const save = (light: unknown, bag: unknown = []): ReturnType<typeof readSave> =>
    readSave(JSON.stringify({ version: 1, hours: 9, x: 0, z: 0, yaw: 0, light, bag, mill: newMill() }));
  assert.deepEqual(save(undefined)!.light, newLight());
  const done = { panel: true, oil: true, lit: true, wound: 0.5, notch: 2, mended: true };
  assert.deepEqual(save(done)!.light, done);
  assert.deepEqual(save(done)!.found, ['oil', 'panel']);
  const odd = save({ lit: true, mended: true, notch: 99, wound: 'x' }, ['panel', 'sword', 'panel'])!;
  assert.deepEqual(odd.light, newLight());
  assert.deepEqual(odd.bag, ['panel']);
});
