import { newWreck } from '../src/game/wreck.ts';
import { newCrew } from '../src/game/crew.ts';
import { newHomestead } from '../src/game/homestead.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newDial } from '../src/game/dial.ts';
import { newBoat } from '../src/game/boat.ts';
import { newLock } from '../src/game/lock.ts';
import { newLight } from '../src/game/light.ts';
import { Mill, newMill, WANTED } from '../src/game/mill.ts';
import { readSave, WHEELS } from '../src/game/save.ts';

const run = (m: Mill, seconds: number, wind = 0.5, from = m.state.cap): string[] => {
  const events: string[] = [];
  for (let t = 0; t < seconds; t += 1 / 30) {
    const e = m.step(1 / 30, wind, from);
    if (e) events.push(e);
  }
  return events;
};
const ready = (over: object): Mill => new Mill({ ...newMill(), nut: 18, wallower: 32, cloths: true, brake: false, ...over });

test('the right wheels, cloth, wind and no brake mend the mill', () => {
  const m = ready({});
  assert.equal(m.ratio, WANTED);
  assert.deepEqual(run(m, 40), ['mended']);
  assert.ok(m.state.mended && m.flour > 0.5);
});

test('exactly one pair of the wheels on the island works', () => {
  const good: string[] = [];
  for (const nut of WHEELS) {
    if (!Mill.nutFits(nut)) continue;
    for (const wallower of WHEELS) {
      if (wallower === nut) continue;
      const m = ready({ nut, wallower });
      if (run(m, 40).includes('mended')) good.push(`${wallower}/${nut}`);
    }
  }
  assert.deepEqual(good, ['32/18']);
});

test('a wheel that is too small drives the stone too fast, and the brake drops', () => {
  const m = ready({ wallower: 22 });
  assert.deepEqual(run(m, 30), ['too-fast']);
  assert.ok(m.state.brake);
  assert.ok(m.speed < 0.05);
});

test('nothing turns with the brake on, no wind, or the sails turned away', () => {
  for (const m of [ready({ brake: true })]) assert.equal((run(m, 30), m.speed), 0);
  const calm = ready({});
  run(calm, 30, 0.05);
  assert.equal(calm.speed, 0);
  const away = ready({});
  run(away, 30, 0.6, away.state.cap + Math.PI);
  assert.equal(away.speed, 0);
});

test('bare sails only creep', () => {
  const m = ready({ cloths: false });
  run(m, 60);
  assert.ok(!m.state.mended);
  assert.ok(m.speed > 0 && m.speed < 0.3, `${m.speed}`);
});

test('a mended mill follows the wind round', () => {
  const m = ready({ mended: true });
  const from = m.state.cap + 1.2;
  run(m, 60, 0.5, from);
  assert.ok(m.facing(from) > 0.99);
});

test('a save survives the trip, and rubbish does not break the game', () => {
  const good = {
    version: 1, hours: 30.5, x: 1, y: 7.5, z: 2, yaw: 0.5, carried: [28], taken: [28, 18], places: ['mill'],
    found: ['oil'], bag: ['oil'], light: newLight(), lock: newLock(), boat: newBoat(), fleet: { boats: [], mine: 0 }, dial: newDial(), beam: true, homestead: newHomestead(), crew: newCrew(), kept: [], cycle: { x: 3, y: 4, z: 5, yaw: 1, riding: false, known: true }, wreck: { ...newWreck(1), seen: true, spar: 1 }, guests: { how: 'wait', x: 3, z: 4, day: 2 },
    mill: { ...newMill(), nut: 18 },
  };
  assert.deepEqual(readSave(JSON.stringify(good)), good);
  for (const bad of [null, '', '{', '[]', 'null', '3', '{"version":2}']) assert.equal(readSave(bad), null);
  const odd = readSave('{"version":1,"hours":"x","x":1e99,"carried":[28,28,7,32],"mill":{"wallower":32,"nut":28,"mended":true}}')!;
  assert.equal(odd.x, 40);
  const swimmer = readSave('{"version":1,"x":1210,"z":-356}')!;
  assert.deepEqual([swimmer.x, swimmer.z], [1210, -356]);
  const lost = readSave('{"version":1,"x":9999,"z":-356}')!;
  assert.deepEqual([lost.x, lost.z], [40, 672], 'back to the landing, not half way');
  assert.deepEqual(odd.carried, [28]);
  assert.equal(odd.mill.nut, null);
  assert.equal(odd.mill.mended, false);
  assert.deepEqual(odd.taken, [32, 28]);
});
