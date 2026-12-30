import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Player, type Footing } from '../src/game/player.ts';
import { goRound, insideMill, millSolids } from '../src/game/mill.ts';
import { readSave, WHEELS } from '../src/game/save.ts';
import { airAt, Mood } from '../src/game/weather.ts';
import { pickDeed, Story, type Deed } from '../src/game/story.ts';
import { MILL } from '../src/world/layout.ts';
import { Solids } from '../src/world/scatter.ts';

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
  const s = new Story(null);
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
  const s = new Story(null);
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

const looking = (from: { x: number; y: number; z: number }, d: Deed, y: number) => {
  const len = Math.hypot(d.x - from.x, y - from.y, d.z - from.z);
  return { x: (d.x - from.x) / len, y: (y - from.y) / len, z: (d.z - from.z) / len };
};
/** Spots around a deed where the real walls and stones let you stand, and what is offered there. */
function* offers(s: Story, d: Deed, solids: Solids): Generator<{ x: number; z: number; got: string | undefined }> {
  const y = Number.isNaN(d.y) ? MILL.y + 0.4 : d.y;
  for (let r = 0.3; r < d.near + 3; r += 0.3) {
    for (let a = 0; a < 6.28; a += 0.2) {
      const eye = { x: d.x + Math.cos(a) * r, y: MILL.y + 1.66, z: d.z + Math.sin(a) * r };
      const [x, z] = solids.push(eye.x, eye.z, MILL.y, 0.32);
      if (Math.hypot(x - eye.x, z - eye.z) > 0.001) continue;
      yield { x, z, got: pickDeed(s.deeds(), eye, looking(eye, d, y), () => MILL.y)?.id };
    }
  }
}

test('every deed can be done from somewhere you can really stand, and none through the wall', () => {
  const solids = new Solids();
  millSolids(solids);
  const s = new Story(null);
  const check = (): void => {
    for (const d of s.deeds()) {
      if (Math.hypot(d.x - MILL.x, d.z - MILL.z) > 700 || d.x > 0 && !d.id.startsWith('wheel')) continue; // The light has its own test.
      const all = [...offers(s, d, solids)].filter((o) => o.got === d.id);
      assert.ok(all.length > 2, `${d.id} is always out of reach or hidden by something else`);
      if (d.indoors === undefined) continue;
      const near = Math.hypot(d.x - MILL.x, d.z - MILL.z) < 12;
      if (near) for (const o of all) assert.equal(insideMill(o.x, o.z), d.indoors, `${d.id} works through the wall`);
    }
  };
  check();
  for (const teeth of WHEELS) do_(s, `wheel-${teeth}`);
  check();
  hold(s, 18);
  do_(s, 'nut');
  hold(s, 32);
  do_(s, 'wallower');
  check();
});

test('sails that cannot drive the stone say why', () => {
  const s = new Story(null);
  Object.assign(s.mill.state, { nut: 18, wallower: 32, cloths: true, brake: false, cap: windFrom + 0.95 });
  s.places.add('mill');
  for (let i = 0; i < 900; i++) s.step(1 / 30, 0, 0, 0.4, windFrom);
  assert.ok(!s.mill.state.mended && s.mill.speed > 0.1, 'the sails turn, only too weakly');
  assert.ok(s.tell.some((t) => t.text.includes('winch')));
  assert.match(s.aim, /winch/);
  for (let i = 0; i < 300; i++) do_(s, 'tail', 1 / 30);
  assert.ok(s.mill.facing(windFrom) > 0.99, 'the winch stops square to the wind');
});

test('a mended mill keeps its wheels', () => {
  const s = new Story(null);
  Object.assign(s.mill.state, { nut: 18, wallower: 32, mended: true });
  assert.ok(!s.deeds().some((d) => d.id === 'nut' || d.id === 'wallower' || d.id === 'tail'));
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

test('the journal follows the mill part by part, and the wind gets up once it waits for nothing else', () => {
  const s = new Story(null);
  s.places.add('mill');
  const st = s.mill.state;
  assert.match(s.aim, /Two wheels are missing/);
  st.wallower = 32;
  assert.match(s.aim, /shaft head has a wheel of 32 teeth.*spindle still needs one/);
  st.nut = 18;
  st.cap = windFrom + Math.PI;
  s.step(1 / 30, 0, 0, 0.1, windFrom);
  assert.match(s.aim, /cloths.*winch.*rope/);
  st.cloths = true;
  st.cap = windFrom;
  assert.match(s.aim, /Now the rope inside/);
  assert.ok(!s.wantsWind);
  do_(s, 'brake');
  assert.ok(s.wantsWind && /hardly any wind/.test(s.tell.at(-1)!.text));
  // The breeze is real weather: it gets up, mends the mill, and dies away.
  let hours = 0;
  while (airAt(hours).wind > 0.35) hours += 0.5;
  const mood = new Mood(hours);
  let waited = 0;
  while (!st.mended && waited < 60) {
    mood.coax = s.wantsWind;
    mood.step(1 / 30, hours);
    s.step(1 / 30, 0, 0, mood.air.wind, windFrom);
    waited += 1 / 30;
  }
  assert.ok(waited < 40, `${waited} s`);
  for (let i = 0; i < 1200; i++) {
    mood.coax = s.wantsWind;
    mood.step(1 / 30, hours);
  }
  assert.ok(Math.abs(mood.air.wind - airAt(hours).wind) < 0.01);
});

test('the winch takes you round with it', () => {
  const s = new Story(null);
  s.step(1 / 30, 0, 0, 0.4, s.mill.state.cap + 1.5);
  const before = s.mill.state.cap;
  for (let i = 0; i < 90; i++) s.deeds().find((d) => d.id === 'tail')!.act(1 / 30);
  assert.ok(Math.abs(s.swing - 0.66) < 0.01 && Math.abs(s.mill.state.cap - before - s.swing) < 1e-6);
  // Wherever it goes, you stand as far from the pole as before, and look at it.
  const p = { x: MILL.x + 10, z: MILL.z, yaw: Math.PI / 2 };
  for (const by of [0.4, -1.1, 2.9]) {
    goRound(p, by);
    assert.ok(Math.abs(Math.hypot(p.x - MILL.x, p.z - MILL.z) - 10) < 1e-9);
    const look = [-Math.sin(p.yaw), -Math.cos(p.yaw)];
    assert.ok(look[0]! * (MILL.x - p.x) + look[1]! * (MILL.z - p.z) > 9.99);
  }
});

test('a job in hand is kept while you look where you walk, and wrong gearing is written down', () => {
  const s = new Story(null);
  const d = s.deeds().find((q) => q.id === 'tail')!;
  const eye = { x: d.x + 1.5, y: d.y + 0.6, z: d.z };
  const away = { x: 1, y: 0, z: 0 };
  assert.notEqual(pickDeed(s.deeds(), eye, away, () => 53)?.id, 'tail');
  assert.equal(pickDeed(s.deeds(), eye, away, () => 53, 'tail')?.id, 'tail');
  assert.notEqual(pickDeed(s.deeds(), { ...eye, x: d.x + 4 }, away, () => 53, 'tail')?.id, 'tail');
  s.places.add('mill');
  Object.assign(s.mill.state, { nut: 18, wallower: 22, cloths: true, brake: false, cap: windFrom });
  for (let i = 0; i < 1800; i++) s.step(1 / 30, 0, 0, 0.6, windFrom);
  assert.ok(s.mill.state.brake);
  assert.match(s.aim, /geared wrong/);
  s.mill.state.wallower = 32;
  assert.doesNotMatch(s.aim, /geared wrong/);
});
