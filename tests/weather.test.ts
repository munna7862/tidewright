import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Ears } from '../src/audio/ears.ts';
import { heavens } from '../src/game/clock.ts';
import { Mill, newMill } from '../src/game/mill.ts';
import { airAt, forecast, KINDS, Mood, spell, SPELL, windAngle, type Air } from '../src/game/weather.ts';
import { LIGHT, MILL, place } from '../src/world/layout.ts';
import { scatter } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';

const DAYS = 60;

test('the weather never jumps, and always has enough wind for a mill', () => {
  const range = (k: keyof Air): number => Math.max(...Object.values(KINDS).map((a) => a[k]));
  let before = airAt(0);
  for (let h = 0.02; h < DAYS * 24; h += 0.02) {
    const now = airAt(h);
    for (const k of Object.keys(now) as (keyof Air)[]) {
      assert.ok(Number.isFinite(now[k]) && now[k] >= 0, `${k} at ${h}`);
      assert.ok(Math.abs(now[k] - before[k]) < 0.08 * range(k), `${k} jumps at ${h.toFixed(2)}`);
    }
    assert.ok(now.wind > 0.27, `a dead calm at ${h}`);
    before = now;
  }
});

test('it is dry most of the time, and every kind of weather comes round', () => {
  const seen = new Map<string, number>();
  const n = (DAYS * 24) / SPELL;
  for (let i = 0; i < n; i++) seen.set(spell(i), (seen.get(spell(i)) ?? 0) + 1);
  assert.equal(seen.size, Object.keys(KINDS).length);
  const wet = ((seen.get('rain') ?? 0) + (seen.get('storm') ?? 0)) / n;
  assert.ok(wet > 0.08 && wet < 0.35, `${wet}`);
  assert.equal(airAt(8.4).rain, 0, 'you land on a dry morning');
});

test('the journal never lets a storm come as a surprise', () => {
  for (let i = 3; i < 2000; i++) {
    if (spell(i) !== 'storm' || spell(i - 1) === 'storm') continue;
    assert.match(forecast(i * SPELL - 1), /storm/, `spell ${i}, after ${spell(i - 1)}`);
  }
});

test('rain only falls from thick cloud', () => {
  for (let h = 0; h < DAYS * 24; h += 0.05) {
    const a = airAt(h);
    if (a.rain > 0.02) assert.ok(a.cover > 0.66, `${h}`);
  }
});

test('the ground gets wet and dries again, and a storm brings thunder after its light', () => {
  const m = new Mood(9);
  assert.equal(m.wet, 0);
  m.fixed = 'storm';
  let flashes = 0;
  let claps = 0;
  let lit = false;
  for (let i = 0; i < 3600; i++) {
    m.step(1 / 30, 9);
    if (m.flash > 0.5 && !lit) flashes++;
    lit = m.flash > 0.02;
    if (m.thunder !== null) claps++;
    assert.ok(claps <= flashes, 'light comes first');
  }
  assert.equal(m.wet, 1);
  assert.ok(flashes > 5 && claps >= flashes - 2, `${flashes} ${claps}`);
  m.fixed = 'clear';
  for (let i = 0; i < 30 * 130; i++) m.step(1 / 30, 9);
  assert.equal(m.wet, 0);
  assert.ok(m.flash < 0.01);
});

test('arriving during rain, the ground is already wet', () => {
  assert.ok(new Mood(4 * SPELL + 3).wet > 0.8);
});

test('a mill faced into the wind can always be mended, whatever the hour', () => {
  for (let h = 0; h < 24 * 12; h += 1.7) {
    const from = windAngle(h) + Math.PI;
    const m = new Mill({ ...newMill(), nut: 18, wallower: 32, cloths: true, brake: false, cap: from });
    for (let t = 0; t < 60 && !m.state.mended; t += 1 / 20) m.step(1 / 20, airAt(h).wind, from);
    assert.ok(m.state.mended, `at hour ${h}`);
  }
});

const ground = new Ground(buildTerrain({ size: 1025, erosionSize: 257, drops: 5000 }));
const ears = new Ears(ground, scatter(ground));
const mill = new Mill();
const at = (id: string, hours: number, air: Air = KINDS.fair, yaw = 0) => {
  const p = place(id);
  return ears.hear(p.x, ground.height(p.x, p.z) + 1.7, p.z, yaw, air, heavens(hours).sun[1], mill);
};

test('you hear what is near you', () => {
  const beach = at('landing', 10);
  const top = at('summit', 10);
  assert.ok(beach.surf > 0.3 && top.surf < 0.02, `${beach.surf} ${top.surf}`);
  assert.ok(top.wind > beach.wind);
  assert.ok(at('pines', 10).birds > beach.birds);
  assert.equal(at('pines', 23.9).birds, 0);
  assert.ok(at('mill', 23.9).crickets > 0.2);
  assert.equal(at('mill', 12).crickets, 0);
  assert.equal(at('mill', 23.9, KINDS.storm).crickets, 0);
  assert.equal(at('pines', 10, KINDS.rain).birds, 0);
});

test('left is left: the sea south of the bay changes sides as you turn', () => {
  const east = at('landing', 10, KINDS.fair, -Math.PI / 2);
  const west = at('landing', 10, KINDS.fair, Math.PI / 2);
  assert.ok(east.surfSide > 0.3, `facing east the sea is on the right: ${east.surfSide}`);
  assert.ok(west.surfSide < -0.3, `${west.surfSide}`);
});

test('walls muffle the wind, in the mill and up the tower, but not on the gallery', () => {
  const near = (x: number, y: number, z: number) => ears.hear(x, y, z, 0, KINDS.fair, 0.5, mill);
  assert.equal(near(MILL.x + 1, MILL.y + 1.7, MILL.z).walls, 1);
  assert.equal(near(LIGHT.x + 1.5, LIGHT.y + 11.7, LIGHT.z).walls, 1);
  assert.equal(near(LIGHT.x + 2.9, LIGHT.y + 22.7, LIGHT.z).walls, 0);
  assert.equal(near(LIGHT.x + 5, LIGHT.y + 1.7, LIGHT.z).walls, 0);
  assert.ok(near(LIGHT.x + 1.5, LIGHT.y + 22.7, LIGHT.z).clock > 0.8);
});

test('feet know what they walk on', () => {
  assert.equal(ears.underfoot(MILL.x, MILL.y, MILL.z, -Infinity), 'floor');
  const { x, z } = place('landing');
  assert.equal(ears.underfoot(x, ground.height(x, z), z, -Infinity), 'sand');
  assert.equal(ears.underfoot(x, 0, z, 0.5), 'water');
});
