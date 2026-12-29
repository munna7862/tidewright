import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clockText, heavens } from '../src/game/clock.ts';
import { THUMB, thumb } from '../src/game/input.ts';
import { EYE, Player, type Footing, type Steer } from '../src/game/player.ts';

const flat: Footing = { height: () => 0, water: () => -Infinity };
const go = (over: Partial<Steer> = {}): Steer => ({ forward: 0, side: 0, run: false, jump: false, ...over });

test('walking forwards at yaw 0 goes north at walking pace', () => {
  const p = new Player(flat, 0, 0);
  for (let i = 0; i < 120; i++) p.step(1 / 60, go({ forward: 1 }));
  assert.ok(p.z < -4.8 && p.z > -5.5, `${p.z}`);
  assert.ok(Math.abs(p.x) < 1e-9);
});

test('turning left faces west, and going diagonally is not faster', () => {
  const p = new Player(flat, 0, 0, Math.PI / 2);
  for (let i = 0; i < 120; i++) p.step(1 / 60, go({ forward: 1 }));
  assert.ok(p.x < -4.8);
  const q = new Player(flat, 0, 0);
  for (let i = 0; i < 120; i++) q.step(1 / 60, go({ forward: 1, side: 1 }));
  assert.ok(Math.abs(Math.hypot(q.x, q.z) - Math.hypot(p.x, p.z)) < 1e-6);
});

test('a slow frame takes you as far as many quick ones', () => {
  const a = new Player(flat, 0, 0);
  const b = new Player(flat, 0, 0);
  for (let i = 0; i < 100; i++) a.step(0.01, go({ forward: 1, run: true }));
  for (let i = 0; i < 10; i++) b.step(0.1, go({ forward: 1, run: true }));
  assert.ok(Math.abs(a.z - b.z) < 0.12, `${a.z} ${b.z}`);
});

test('a jump leaves the ground and lands again', () => {
  const p = new Player(flat, 0, 0);
  p.step(1 / 60, go({ jump: true }));
  let top = 0;
  for (let i = 0; i < 90; i++) {
    p.step(1 / 60, go());
    top = Math.max(top, p.y);
  }
  assert.ok(top > 0.5 && top < 1.1, `${top}`);
  assert.equal(p.y, 0);
  assert.ok(p.grounded);
});

test('a cliff cannot be climbed but a hill can', () => {
  const ramp = (k: number): Footing => ({ height: (_x, z) => Math.max(0, -z) * k, water: () => -Infinity });
  const hill = new Player(ramp(0.6), 0, 0);
  const cliff = new Player(ramp(2.5), 0, 0);
  for (let i = 0; i < 300; i++) {
    hill.step(1 / 60, go({ forward: 1 }));
    cliff.step(1 / 60, go({ forward: 1 }));
  }
  assert.ok(hill.y > 3, `${hill.y}`);
  assert.ok(cliff.y < 1, `${cliff.y}`);
});

test('deep water carries you and the shore lets you out again', () => {
  const beach: Footing = { height: (_x, z) => -z * -0.25, water: () => 0 };
  const p = new Player(beach, 0, 4);
  for (let i = 0; i < 1200; i++) p.step(1 / 60, go({ forward: 1 }));
  assert.ok(p.swimming);
  assert.ok(p.y + EYE > 0.15, 'eyes stay above water');
  for (let i = 0; i < 2400 && p.y < 0.5; i++) p.step(1 / 60, go({ forward: -1 }));
  assert.ok(!p.swimming && p.y >= 0.5);
});

test('the sun rises in the east, is high in the south at noon and sets in the west', () => {
  assert.ok(heavens(5).sun[0] > 0.7);
  const noon = heavens(12).sun;
  assert.ok(noon[1] > 0.6 && noon[2] > 0.5 && Math.abs(noon[0]) < 1e-6);
  assert.ok(heavens(19).sun[0] < -0.7);
  assert.ok(heavens(0).sun[1] < -0.3);
  assert.equal(heavens(12).night, 0);
  assert.equal(heavens(0).night, 1);
});

test('the tide covers and clears the causeway twice a day', () => {
  let turns = 0;
  for (let h = 0; h < 24 * 12; h += 0.05) {
    const a = heavens(h).sea;
    const b = heavens(h + 0.05).sea;
    assert.ok(Math.abs(a) < 1.03);
    if (a >= -0.15 !== b >= -0.15) turns++;
  }
  assert.ok(turns > 12 * 3.5 && turns < 12 * 4.5, `${turns}`);
});

test('the moon is full when it stands opposite the sun', () => {
  for (let h = 0; h < 24 * 12; h += 7) {
    const { sun, moon, moonLit } = heavens(h);
    const dot = sun[0] * moon[0] + sun[1] * moon[1] + sun[2] * moon[2];
    assert.ok(Math.abs(moonLit - (1 - dot) / 2) < 0.2);
  }
});

test('the clock reads like a clock', () => {
  assert.equal(clockText(8.5), '08:30');
  assert.equal(clockText(24 + 23.999), '23:59');
});

test('a thumb walks at the pace it asks for', () => {
  assert.deepEqual(thumb(3, -4), { forward: 0, side: 0, run: false, jump: false });
  const half = thumb(0, -THUMB / 2);
  assert.ok(Math.abs(half.forward - 0.5) < 1e-9 && !half.run);
  const far = thumb(THUMB * 3, 0);
  assert.ok(Math.abs(far.side - 1) < 1e-9 && far.run && Math.abs(far.forward) < 1e-9);
  const down = thumb(-30, 30);
  assert.ok(down.forward < 0 && down.side < 0);
});
