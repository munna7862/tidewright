import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MILL } from '../src/world/layout.ts';
import { SPINDLE } from '../src/game/mill.ts';
import { BEDS, CROPS, DISHES, emptyLarder, Farm, FED, newFarm, WATERING, type FarmState, type Lot } from '../src/game/farm.ts';
import { DONE, fenceShape, inward, outward, PLANS, QUERN, SHED, whole, within, type HomeState } from '../src/game/homes.ts';
import { readSave } from '../src/game/save.ts';
import { pickDeed, type Deed } from '../src/game/story.ts';

const garden = (x = 40, z = 0): HomeState => ({ x, z, y: 0, turn: 0.4, built: whole({ kind: 'garden' }), kind: 'garden' });
const field = (x = 0, z = 60): HomeState => ({ x, z, y: 0, turn: 1.1, built: whole({ kind: 'field' }), kind: 'field' });
const byre = (x = 0, z = -60): HomeState => ({ x, z, y: 0, turn: 2.2, built: whole({ kind: 'byre' }), kind: 'byre' });
const yard = (x = -40, z = 0): HomeState => ({ x, z, y: 0, turn: -0.7, built: whole({ kind: 'yard' }), kind: 'yard' });
const house = (): HomeState => ({ x: 0, z: 0, y: 0, turn: 0, built: DONE });

/** A farm on flat ground, with hands that work as the real ones do. */
class Croft {
  readonly heard: string[] = [];
  private held = '';
  private spent = 0;
  readonly farm: Farm;
  readonly lot: Lot;
  readonly home = house();
  constructor(works: HomeState[], state: FarmState = newFarm()) {
    this.lot = {
      houses: () => [this.home], works,
      labour: (id, dt, seconds) => {
        if (id !== this.held) [this.held, this.spent] = [id, 0];
        this.spent += dt;
        if (this.spent < seconds) return false;
        this.spent = 0;
        return true;
      },
      say: (t) => void this.heard.push(t), once: (_, t) => void this.heard.push(t),
    };
    this.farm = new Farm(this.lot, state);
  }

  /** Does whatever is offered at a spot whose words begin like this. */
  do(at: { x: number; z: number }, words: RegExp): void {
    let id = '';
    for (let i = 0; i < 100; i++) {
      const deed = this.farm.deeds(at.x, at.z).filter((d) => words.test(d.label)).sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0];
      if (!deed) {
        assert.ok(i > 0, `nothing like ${words} among ${this.farm.deeds(at.x, at.z).map((d) => d.label).join('; ')}`);
        return;
      }
      if (id && deed.id !== id) return;
      id = deed.id;
      deed.act(0.1);
      if (!deed.hold) return;
    }
  }

  pass(hours: number, rain = 0, night = 0, who: { x: number; y: number; z: number }[] = []): void {
    const now = (this as { clock?: number }).clock ?? 0;
    for (let h = 0; h <= hours + 1e-9; h += 0.25) this.farm.step(0.05, now + h, rain, night, who);
    (this as { clock?: number }).clock = now + hours;
  }
}
const bed = (h: HomeState, i: number): { x: number; z: number } => outward(h, BEDS[h.kind as 'garden'][i]!.x, BEDS[h.kind as 'garden'][i]!.z);

test('a bed is sown, watered and picked, and water makes it about three times as fast', () => {
  const g = garden();
  const c = new Croft([g]);
  c.pass(0);
  c.do(bed(g, 0), /^Hold to sow carrots/);
  c.do(bed(g, 1), /^Hold to sow carrots/);
  const [wet, dry] = c.farm.bedsOf(g);
  assert.equal(wet!.crop, 'carrot');
  let days = 0;
  while (wet!.grown < 1 && days < 60) {
    if (wet!.wet <= 0) wet!.wet = WATERING;
    c.pass(1);
    days++;
  }
  assert.ok(Math.abs(days - CROPS.carrot.hours) <= 2, `${days} hours`);
  assert.ok(dry!.grown > 0.25 && dry!.grown < 0.45, `${dry!.grown}`);
  c.do(bed(g, 0), /^Hold to pick the carrots/);
  assert.equal(c.farm.larder.carrot, CROPS.carrot.gives);
  assert.equal(wet!.crop, null);
});

test('rain waters every bed, and strawberries bear again', () => {
  const g = garden();
  const c = new Croft([g]);
  c.pass(0);
  c.farm.bedsOf(g).forEach((b) => Object.assign(b, { crop: 'strawberry', grown: 0.9 }));
  c.pass(4, 1);
  assert.ok(c.farm.bedsOf(g).every((b) => b.grown === 1 && b.wet > 0));
  c.do(bed(g, 3), /^Hold to pick the strawberries/);
  assert.equal(c.farm.bedsOf(g)[3]!.crop, 'strawberry');
  assert.equal(c.farm.bedsOf(g)[3]!.grown, CROPS.strawberry.again);
});

test('from any path in the garden each bed can be picked out, and the seed changes with Q', () => {
  const g = garden();
  const c = new Croft([g]);
  c.pass(0);
  const eye = outward(g, 0, 0);
  for (let i = 0; i < 8; i++) {
    const at = bed(g, i);
    const from = outward(g, Math.sign(BEDS.garden[i]!.x) * (Math.abs(BEDS.garden[i]!.x) > 1 ? 1.63 : 0), BEDS.garden[i]!.z);
    const [dx, dy, dz] = [at.x - from.x, -1.5, at.z - from.z];
    const long = Math.hypot(dx, dy, dz);
    const deed = pickDeed(c.farm.deeds(from.x, from.z), { x: from.x, y: 1.68, z: from.z }, { x: dx / long, y: dy / long, z: dz / long }, () => 0, null);
    assert.ok(deed && Math.hypot(deed.x - at.x, deed.z - at.z) < 0.01, `bed ${i}: ${deed?.label}`);
  }
  const first = c.farm.deeds(eye.x, eye.z).find((d) => /sow/.test(d.label))!;
  first.turn!();
  assert.match(c.farm.deeds(eye.x, eye.z).find((d) => /sow/.test(d.label))!.label, /sow cabbages/);
});

test('hens lay while you are busy elsewhere, stay in their yard, and go home at dusk', () => {
  const y = yard();
  const c = new Croft([y]);
  c.pass(24);
  const eggs = c.farm.nestOf(y).eggs;
  assert.ok(eggs >= 2 && eggs <= 4, `${eggs} eggs`);
  for (let s = 0; s < 240; s += 0.05) c.farm.step(0.05, 24 + s / 60, 0, 0, [{ x: y.x + 3 * Math.sin(s / 9), y: 0, z: y.z + 3 * Math.cos(s / 7) }]);
  const hens = c.farm.beasts.filter((b) => b.kind === 'hen');
  assert.equal(hens.length, 4);
  assert.ok(hens.every((b) => within(y, b.x, b.z)));
  for (let s = 0; s < 60; s += 0.05) c.farm.step(0.05, 30, 0, 1, []);
  assert.ok(hens.every((b) => b.rest > 0.7), hens.map((b) => b.rest.toFixed(2)).join(' '));
  const door = outward(y, -2, -0.6);
  c.do(door, /^Collect/);
  assert.equal(c.farm.nestOf(y).eggs, 0);
  assert.ok(c.farm.larder.egg >= eggs);
});

test('a goat comes after the first picking, takes a carrot, stays, and gives milk each day', () => {
  const g = garden();
  const c = new Croft([g]);
  c.pass(2);
  assert.equal(c.farm.beasts.length, 0);
  Object.assign(c.farm.bedsOf(g)[0]!, { crop: 'carrot', grown: 1 });
  c.do(bed(g, 0), /^Hold to pick/);
  for (let s = 0; s < 60; s += 0.05) c.farm.step(0.05, 3, 0, 0, []);
  const goat = c.farm.beasts.find((b) => b.kind === 'goat')!;
  const p = inward(g, goat.x, goat.z);
  assert.ok(p.z > PLANS.garden.d && p.z < PLANS.garden.d + 3 && Math.abs(p.x) < 3.5, `the goat is at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
  c.do(goat, /^Give the goat a carrot/);
  assert.ok(c.farm.goat.tame);
  assert.equal(c.farm.larder.carrot, CROPS.carrot.gives - 1);
  c.do(goat, /^Hold to milk/);
  assert.equal(c.farm.larder.milk, 1);
  assert.ok(!c.farm.deeds(goat.x, goat.z).some((d) => /milk the goat/.test(d.label)));
  for (let h = 0; h < 25; h += 0.02) {
    c.farm.step(0.05, 3 + h, 0, 0, []);
    assert.ok(!within(g, goat.x, goat.z, -0.1), 'she is in the beds');
  }
  assert.ok(c.farm.deeds(goat.x, goat.z).some((d) => /milk the goat/.test(d.label)));
});

test('every dish can be cooked at the hearth, once its parts are there, and a meal lasts a while', () => {
  const c = new Croft([]);
  c.pass(1);
  const hearth = { x: 0.6, z: 0 };
  const offer = (): Deed => c.farm.deeds(hearth.x, hearth.z).find((d) => d.id.startsWith('cook'))!;
  assert.match(offer().label, /^Look at/);
  for (const d of DISHES) {
    Object.assign(c.farm.larder, emptyLarder(), d.takes);
    // What it takes may be enough for something simpler too. Q goes on to the next.
    for (let i = 0; i < DISHES.length && !offer().label.startsWith(`Hold to cook ${d.name}`); i++) offer().turn?.();
    assert.match(offer().label, new RegExp(`^Hold to cook ${d.name}`));
    c.do(hearth, /^Hold to cook/);
    assert.ok(Object.values(c.farm.larder).every((n) => n === 0), d.name);
    assert.equal(c.farm.fed, 1 + FED);
  }
  assert.equal(c.farm.cooked.size, DISHES.length);
});

test('the goat never starts inside a house, and a roosting hen is left in peace', () => {
  for (let k = 0; k < 24; k++) {
    const g = garden(0, 0);
    const c = new Croft([g], { ...newFarm(), picked: true });
    const near = outward(g, Math.sin(k / 3.8) * 10, Math.cos(k / 3.8) * 10);
    Object.assign(c.home, { ...near, turn: k });
    for (let s = 0; s < 40; s += 0.05) {
      c.farm.step(0.05, 3, 0, 0, []);
      const goat = c.farm.beasts[0]!;
      assert.ok(!within(c.home, goat.x, goat.z), `house ${k}`);
    }
  }
  const y = yard();
  const c = new Croft([y]);
  for (let s = 0; s < 90; s += 0.05) c.farm.step(0.05, 30, 0, 1, []);
  for (const b of c.farm.beasts) assert.ok(!c.farm.deeds(b.x, b.z).some((d) => /hen/.test(d.label)));
});

test('the hours a bed still needs are told truly, watered or not', () => {
  const g = garden();
  const c = new Croft([g]);
  c.pass(0);
  const b = c.farm.bedsOf(g)[0]!;
  Object.assign(b, { crop: 'sunflower', grown: 0, wet: 0.5 });
  c.do(bed(g, 0), /sunflowers have just come up/);
  const told = Number(/About (\d+)/.exec(c.heard.at(-1)!)![1]);
  let took = 0;
  for (; b.grown < 1; took++) c.pass(1);
  assert.ok(Math.abs(told - took) < 3, `${told} told, ${took} taken`);
  assert.match(c.heard.at(-1)!, /far fewer/);
});

test('a field grows its own crops, and wheat becomes flour at the quern and at the mill', () => {
  const f = field();
  const c = new Croft([f]);
  c.pass(0);
  c.do(bed(f, 0), /^Hold to sow wheat/);
  assert.equal(c.farm.bedsOf(f)[0]!.crop, 'wheat');
  c.farm.bedsOf(f).forEach((b) => Object.assign(b, { crop: 'wheat', grown: 1 }));
  for (const [i, at] of BEDS.field.entries()) {
    // From the path beside it, with no other strip in the way.
    const p = bed(f, i);
    c.do(p, /^Hold to pick the wheat/);
    assert.equal(c.farm.larder.wheat, CROPS.wheat.gives * (i + 1), JSON.stringify(at));
  }
  const quern = outward(f, QUERN.x, QUERN.z + 0.6);
  c.farm.larder.wheat = 4;
  c.do(quern, /^Hold to grind wheat at the quern/);
  assert.deepEqual([c.farm.larder.wheat, c.farm.larder.flour], [0, 2]);
  c.farm.larder.wheat = 2;
  const stones = { x: MILL.x + SPINDLE.x, z: MILL.z + SPINDLE.z };
  c.do(stones, /^Look at the millstone/);
  c.farm.mill = () => true;
  c.do(stones, /^Hold to grind wheat at the mill/);
  assert.deepEqual([c.farm.larder.wheat, c.farm.larder.flour], [0, 4]);
});

test('the cow and her calf keep to the paddock, go into the shed at night, and give milk each day', () => {
  const h = byre();
  const c = new Croft([h]);
  c.farm.meadow = { height: () => 0, wet: () => false, push: (x, z, y, r) => fenceShape(h).push(x, z, y, r) };
  for (let s = 0; s < 400; s += 0.05) c.farm.step(0.05, s / 60, 0, 0, []);
  const [cow, calf] = [c.farm.beasts.find((b) => b.kind === 'cow')!, c.farm.beasts.find((b) => b.kind === 'calf')!];
  assert.ok(within(h, cow.x, cow.z) && within(h, calf.x, calf.z));
  assert.ok(Math.hypot(cow.x - calf.x, cow.z - calf.z) < 6);
  c.do(cow, /^Hold to milk the cow/);
  assert.equal(c.farm.larder.milk, 3);
  for (let round = 0; round < 6; round++) {
    for (let s = 0; s < 90; s += 0.05) c.farm.step(0.05, 7, 0, 1, []);
    for (const b of [cow, calf]) {
      const p = inward(h, b.x, b.z);
      assert.ok(Math.abs(p.x - SHED.x) < SHED.w && p.z < SHED.z + SHED.d && b.rest > 0.8, `${b.kind} ${round}: ${p.x.toFixed(1)}, ${p.z.toFixed(1)}, ${b.rest.toFixed(1)}`);
    }
    let out = 0;
    for (let s = 0; s < 150 + round * 37; s += 0.05) {
      c.farm.step(0.05, 8, 0, 0, []);
      if (inward(h, cow.x, cow.z).z > 0) out++;
    }
    assert.ok(out > 60, `the cow stayed in on morning ${round}`);
  }
});

test('a farm comes back from a save, and an old save without one still opens', () => {
  const [g, y, f, w] = [garden(), yard(), field(), byre()];
  const c = new Croft([g, y, f, w], { ...newFarm(), cat: true });
  c.pass(10);
  Object.assign(c.farm.bedsOf(g)[2]!, { crop: 'cabbage', grown: 0.5, wet: 3 });
  Object.assign(c.farm.bedsOf(f)[7]!, { crop: 'pumpkin', grown: 0.25, wet: 1 });
  c.farm.gain('egg', 3);
  const base = { version: 1, hours: 9, player: { x: 0, z: 0, y: 0, yaw: 0, pitch: 0 } };
  const homes = { homes: [house()], works: [g, y, f, w], farm: c.farm.state };
  const back = readSave(JSON.stringify({ ...base, homestead: homes }));
  assert.ok(back, 'the save was refused');
  assert.deepEqual(back.homestead.farm, c.farm.state);
  assert.deepEqual(back.homestead.works, [g, y, f, w]);
  const old = readSave(JSON.stringify({ ...base, homestead: { homes: [house()] } }))!;
  assert.deepEqual(old.homestead.farm, newFarm());
  assert.equal(old.homestead.homes.length, 1);
  const bad = readSave(JSON.stringify({ ...base, homestead: { homes: [], works: [{ ...g, kind: 'castle' }], farm: { larder: { egg: 'many' }, gardens: 7 } } }))!;
  assert.deepEqual(bad.homestead.farm, newFarm());
});
