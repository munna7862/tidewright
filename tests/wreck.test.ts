import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newHomestead, blockSolids, Homestead, type HomesteadState } from '../src/game/homestead.ts';
import { DAY_SECONDS, heavens } from '../src/game/clock.ts';
import { GUESTS, Guests, newGuests, reachOf, type GuestState } from '../src/game/guests.ts';
import { Minds } from '../src/game/minds.ts';
import { DONE, HAS, inward, outward, plan, survey, wanted, within, type HomeState } from '../src/game/homes.ts';
import { Player, type Footing } from '../src/game/player.ts';
import { pickDeed, type Deed } from '../src/game/story.ts';
import { readSave } from '../src/game/save.ts';
import { CRATES, HULL, newWreck, pickSite, Wreck, type WreckState } from '../src/game/wreck.ts';
import { PATHS, place, WRECK_ROOM, WRECK_SITES } from '../src/world/layout.ts';
import { nearestOnLine } from '../src/core/spline.ts';
import { scatter, Solids } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';
import { freshWaterAt } from '../src/world/waterways.ts';
import { Walker } from '../src/game/walker.ts';

const DT = 1 / 30;
const ground = new Ground(buildTerrain());
const plants = scatter(ground);
const height = (x: number, z: number): number => ground.height(x, z);
const HOUSES = [[70.4, 621.8, 0.28], [-60, 560, 1.4], [230, 560, 2.8], [150, 600, -1.2], [20, 590, 0]] as const;
const house = ([x, z, turn]: readonly [number, number, number], built = DONE): HomeState => ({ x, z, turn, y: survey({ height, path: () => 0, blocked: () => null }, x, z, turn, []).y, built });

class Shore {
  readonly solids = new Solids(plants.solids);
  readonly stead: Homestead;
  readonly wreck: Wreck;
  readonly guests: Guests;
  readonly you: Player;
  readonly mate: Player;
  readonly world: Footing;
  private readonly legs: Walker;
  private readonly heels: Walker;
  hours = 9;
  readonly heard: string[] = [];

  constructor(stead: Partial<HomesteadState> = {}, wreck: WreckState = newWreck(), guests: GuestState = newGuests(), x = 300, z = 700) {
    blockSolids(this.solids, height);
    this.stead = new Homestead(plants, this.solids, { ...newHomestead(), axe: true, ...stead });
    this.stead.survey(height, (a, b) => ground.mask(a, b, 0));
    const { solids } = this;
    this.world = {
      height: (a, b, y) => Math.max(height(a, b), solids.floor(a, b, y)), made: (a, b, y) => solids.floor(a, b, y) > height(a, b),
      water: (a, b) => {
        const y = height(a, b);
        const { sea } = heavens(this.hours);
        const fresh = freshWaterAt(ground, a, b, sea);
        return Math.max(fresh > y ? fresh : -Infinity, y < 2.5 ? sea : -Infinity);
      },
      push: (a, b, y, r) => solids.push(a, b, y, r),
    };
    this.wreck = new Wreck(wreck, height, this.stead);
    solids.shape(this.wreck.shape());
    this.guests = new Guests(this.world, this.stead, this.wreck, guests);
    solids.shape(this.guests.shape());
    this.you = new Player(this.world, x, z);
    this.mate = new Player(this.world, x + 3, z);
    this.legs = new Walker(this.world, () => this.stead.all, (a, b) => this.wreck.way(a, b));
    this.heels = new Walker(this.world, () => this.stead.all, (a, b) => this.wreck.way(a, b));
  }

  tick(to?: { x: number; z: number }, near = 0.5, away = false): boolean {
    this.hours += (DT * 24) / DAY_SECONDS;
    this.legs.clock += DT;
    this.heels.clock += DT;
    let there = true;
    if (to) there = this.legs.go(this.you, this.mate, [], `${to.x},${to.z}`, to.x, to.z, near, DT, true);
    else this.legs.still(this.you, DT);
    this.heels.go(this.mate, this.you, [this.you], 'you', this.you.x, this.you.z, 2.5, DT, true);
    this.wreck.step(DT, this.you, 1e3);
    this.guests.step(DT, { hours: this.hours, you: this.you, mate: this.mate, away });
    for (const t of [...this.wreck.tell.splice(0), ...this.guests.tell.splice(0)]) this.heard.push(t.text);
    return there;
  }

  walk(x: number, z: number, near = 0.6, most = 240): void {
    for (let t = 0; t < most; t += DT) if (this.tick({ x, z }, near)) return;
    assert.fail(`no way to ${x.toFixed(0)}, ${z.toFixed(0)} from ${this.you.x.toFixed(1)}, ${this.you.z.toFixed(1)}`);
  }

  wait(seconds: number): void {
    for (let t = 0; t < seconds; t += DT) this.tick();
  }

  rescue(): void {
    const at = (x: number, z: number): void => (({ x: a, z: b }) => this.walk(a, b))(this.wreck.spot(x, z));
    at(1.5, 0);
    at(-2.6, 0.3);
    const spar = this.wreck.deeds(this.you, null).find((d) => d.id === 'spar')!;
    assert.ok(Math.hypot(spar.x - this.you.x, spar.z - this.you.z) < spar.near);
    for (let i = 0; i < 300 && !this.wreck.free; i++) {
      spar.act(DT);
      this.tick();
    }
    assert.ok(this.wreck.free);
  }
}

test('both places for the wreck are sand, off the paths, and nothing new is built there', () => {
  for (const s of WRECK_SITES) {
    assert.ok(wanted(s.x, s.z) && wanted(s.x + 10, s.z, 8));
    for (const p of PATHS) assert.ok(nearestOnLine(p, s.x, s.z).dist > 12, `path near ${s.x}`);
    const w = new Shore({}, newWreck(WRECK_SITES.indexOf(s))).wreck;
    // The hold stays dry at the highest tide.
    for (const x of [-1, -3, -6]) assert.ok(w.spot(x, 0).y > 0.95, `${s.x}: ${w.spot(x, 0).y.toFixed(2)}`);
    assert.ok(Math.abs(w.at.pitch) < 0.16);
  }
});

test('a wreck never lands on what you have made', () => {
  const at = (i: number): { x: number; z: number; r: number } => ({ x: WRECK_SITES[i]!.x + 5, z: WRECK_SITES[i]!.z, r: 4 });
  assert.equal(pickSite([]), 0);
  assert.equal(pickSite([at(0)]), 1);
  assert.equal(pickSite([at(1)]), 0);
  const old = (x: number, z: number): WreckState => readSave(JSON.stringify({ version: 1, homestead: { homes: [{ x, z, y: 3, turn: 0, built: 14 }] } }))!.wreck;
  assert.equal(old(70, 622).site, 0);
  assert.equal(old(WRECK_SITES[0]!.x + 15, WRECK_SITES[0]!.z - 10).site, 1);
  assert.ok(WRECK_ROOM > 13);
  // What a save says about her is kept, and rubbish is not.
  const kept = { site: 1, heard: true, seen: true, spar: 1, crates: [true, false, true, false] };
  const back = readSave(JSON.stringify({ version: 1, wreck: kept, guests: { how: 'home', x: 70, z: 620, day: 3 } }))!;
  assert.deepEqual(back.wreck, kept);
  assert.deepEqual(back.guests, { how: 'home', x: 70, z: 620, day: 3 });
  assert.deepEqual(readSave(JSON.stringify({ version: 1, wreck: { ...kept, spar: 0 }, guests: { how: 'home', x: 70, z: 620, day: 3 } }))!.guests, newGuests());
});

test('the mast holds the door until it is lifted, and every crate can be reached and opened once', () => {
  for (const site of [0, 1]) {
    const s = new Shore({}, newWreck(site), newGuests(), WRECK_SITES[site]!.x - 20, WRECK_SITES[site]!.z - 20);
    for (const c of [3, 0, 1, 2]) {
      const p = s.wreck.spot(CRATES[c]!.x + (c === 3 ? 1 : 0.95), CRATES[c]!.z * (c === 3 ? 1 : 0.5));
      if (c === 0) (({ x, z }) => s.walk(x, z))(s.wreck.spot(1.6, 0));
      s.walk(p.x, p.z, 0.7);
      const deed = s.wreck.deeds(s.you, null).find((d) => d.id === `crate-${c}`)!;
      assert.ok(Math.hypot(deed.x - s.you.x, deed.z - s.you.z) < deed.near, `crate ${c}`);
      deed.act(DT);
      assert.ok(!s.wreck.deeds(s.you, null).some((d) => d.id === `crate-${c}`));
    }
    assert.equal(s.stead.stores.wood, 10);
    assert.equal(s.stead.stores.rope, 3);
    assert.ok(s.stead.farm.larder.potato === 6 && s.stead.grove.count === 7);
    // Nobody squeezes past the mast.
    const cabin = s.wreck.spot(-6, 0.5);
    for (let t = 0; t < 12; t += DT) {
      s.tick(cabin);
      assert.ok(!s.wreck.inside(s.you.x, s.you.z) || inward(s.wreck.at, s.you.x, s.you.z).x > HULL.wall);
    }
    s.rescue();
    s.wait(25);
    s.walk(cabin.x, cabin.z, 0.8, 30);
    assert.ok(inward(s.wreck.at, s.you.x, s.you.z).x < HULL.wall);
  }
});

test('with no house they camp by the wreck, and come along once there is one', () => {
  const s = new Shore();
  s.rescue();
  s.wait(30);
  assert.equal(s.guests.state.how, 'wait');
  for (const g of s.guests.people) {
    assert.ok(!g.hidden);
    assert.ok(!s.wreck.inside(g.body.x, g.body.z), `${g.who} is still in the hold`);
  }
  assert.ok(s.heard.some((t) => /camp here until there is a roof/.test(t)));
  s.stead.homes.push(house(HOUSES[0]));
  s.wait(1);
  assert.ok(s.heard.some((t) => /still wait by the wreck/.test(t)));
  const g = s.guests.people[1]!;
  s.walk(g.body.x + 1.5, g.body.z, 1.2);
  const ask = s.guests.deeds(s.you).find((d) => d.label === 'Ask them to come along')!;
  ask.act(DT);
  assert.equal(s.guests.state.how, 'along');
});

test('they follow you home on foot from the wreck, live there, sleep in the loft and come down in the morning', (t) => {
  for (const at of HOUSES) {
    const h = house(at);
    const s = new Shore({ homes: [h] });
    s.rescue();
    s.wait(12);
    assert.equal(s.guests.state.how, 'along');
    const door = outward(h, -1.2, 7);
    s.walk(door.x, door.z, 2, 400);
    s.wait(20);
    assert.equal(s.guests.state.how, 'home', `${at}`);
    s.wait(40);
    const { posts } = s.guests;
    // Somebody may be over at a friend's for a word, but everybody works at some time.
    const works = (when: string): void => {
      const seen = new Set<string>();
      for (let sec = 0; sec < 60 && seen.size < 3; sec++) {
        s.wait(1);
        for (const [i, g] of s.guests.people.entries()) if (Math.hypot(g.body.x - posts[i]!.x, g.body.z - posts[i]!.z) < 0.6) seen.add(g.who);
      }
      assert.equal(seen.size, 3, `${when} at ${at} only ${[...seen].join(', ')} got to work`);
    };
    works('by day');
    for (const [i, g] of s.guests.people.entries()) {
      assert.ok(posts[i]!.prop, `${g.who} has nothing to do at ${at}`);
      const p = inward(h, posts[i]!.x, posts[i]!.z);
      assert.ok(!(p.z > 2 && Math.abs(p.x + 1.2) < 1.8 && p.z < 8), 'in front of the door');
    }
    // Evening: you stand outside and watch them go in.
    s.hours = 44.9;
    s.wait(1);
    let longest = 0;
    for (let sec = 0; sec < 150 && s.guests.people.some((g) => g.bed === null); sec += 1) [longest] = [sec, s.wait(1)];
    t.diagnostic(`${at}: all in bed after ${longest} s`);
    for (const g of s.guests.people) assert.notEqual(g.bed, null, `${g.who} is not in bed at ${at}`);
    assert.ok(longest < 100);
    s.hours = 53.9;
    s.wait(1);
    s.wait(60);
    for (const g of s.guests.people) {
      assert.equal(g.bed, null);
      assert.ok(!within(h, g.body.x, g.body.z), `${g.who} is still indoors at ${at}`);
    }
    works('in the morning');
    assert.ok(s.heard.some((w) => /Kira put by/.test(w)), 'nothing laid by');
    assert.equal(s.stead.stores.wood % 5, 0);
  }
});

test('they wait ashore while you sail or ride, catch up afterwards, and are never lost', () => {
  const h = house(HOUSES[0]);
  const s = new Shore({ homes: [h] }, { ...newWreck(), spar: 1 }, { how: 'along', x: 330, z: 700, day: 0 });
  s.wait(6);
  for (let i = 0; i < 300; i++) {
    s.you.put(300 - i * 0.6, 1e6, 690);
    s.tick(undefined, 0, true);
  }
  s.you.put(120, height(120, 660), 660);
  s.wait(25);
  for (const g of s.guests.people) assert.ok(Math.hypot(g.body.x - s.you.x, g.body.z - s.you.z) < 30, `${g.who} was left behind`);
});

test('E is for whoever you look at, and the hold is opened from inside', () => {
  const at = (id: string, x: number): Deed => ({ id, x, y: 1.6, z: -2, near: 3.4, faint: true, aim: 0.8, label: id, act: () => undefined });
  const eye = { x: 0, y: 1.6, z: 0 };
  for (const list of [[at('a', 0), at('b', 0.7)], [at('b', 0.7), at('a', 0)]]) assert.equal(pickDeed(list, eye, { x: 0, y: 0, z: -1 }, () => 0)?.id, 'a');
  const s = new Shore();
  for (const [x, z] of [[-3.7, 2.95], [-1.5, 2.95], [-2.9, -2.95]] as const) assert.deepEqual(s.wreck.deeds(s.wreck.spot(x, z), null).map((d) => d.id), ['crate-3']);
});

test('a save puts everybody where they belong, and a house that is gone makes them guests again', () => {
  const h = house(HOUSES[0]);
  const noon = new Shore({ homes: [h] }, { ...newWreck(), spar: 1 }, { how: 'home', x: h.x, z: h.z, day: 99 }, 80, 640);
  noon.wait(0.2);
  assert.ok(noon.guests.people.every((g) => !g.hidden && Math.hypot(g.body.x - h.x, g.body.z - h.z) < 14));
  const night = new Shore({ homes: [h] }, { ...newWreck(), spar: 1 }, { how: 'home', x: h.x, z: h.z, day: 99 }, 80, 640);
  night.hours = 46;
  night.wait(0.2);
  assert.ok(night.guests.people.every((g) => g.bed !== null));
  night.stead.homes.length = 0;
  night.wait(0.2);
  assert.ok(night.guests.people.every((g) => g.bed === null && !g.hidden));
  assert.equal(night.guests.state.how, 'along');
  // Nobody is told twice about the same roof.
  const waits = new Shore({ homes: [h] }, { ...newWreck(), spar: 1 }, { how: 'wait', x: 120, z: 650, day: 0 });
  waits.wait(1);
  assert.equal(waits.heard.length, 0);
  assert.equal(GUESTS.length, 3);
  assert.ok(HAS.inside === DONE);
});

test('whoever forgets the wreck is told about it once more, and plainer', () => {
  const said: string[] = [];
  const s = new Shore({}, newWreck(), newGuests(), -300, 400);
  for (let t = 0; t < 1400; t += 1) {
    s.wreck.step(1, { x: -300, z: 400 }, 200);
    said.push(...s.wreck.tell.splice(0).map((q) => q.text));
  }
  assert.equal(said.length, 2);
  assert.match(said[1]!, /broken ship/);
  assert.match(s.wreck.aim!, /help/);
});

/** A house with a garden and a hen yard, and three in it who plan their days. */
function settled(h: HomeState, hours: number): { s: Shore; minds: Minds; back: string[] } {
  const garden = [[9, 2], [-9, 2], [0, -9], [10, -4]].map(([x, z]) => ({ kind: 'garden' as const, ...outward(h, x!, z!), turn: h.turn, built: 99, y: 0 })).map((g) => ({ ...g, y: height(g.x, g.z), built: plan(g).pieces.length }))[0]!;
  const s = new Shore({ homes: [h], works: [garden] }, { ...newWreck(), spar: 1 }, { how: 'home', x: h.x, z: h.z, day: 99 }, ...(({ x, z }) => [x, z] as const)(outward(h, 3, 13)));
  s.hours = hours;
  const back: string[] = [];
  const minds: Minds = new Minds({
    get hours() { return s.hours; }, rain: 0, storm: false, night: 0, facts: () => [], beside: () => [], along: () => [], runs: () => true, you: () => 'tam' as const, line: () => null, known: () => [...GUESTS], has: () => 0, gain: () => {}, advice: () => null, here: () => [], requests: () => [], work: () => null,
  }, { memories: [], lost: [], friends: {} });
  minds.needs = (who) => s.guests.needs(who);
  s.guests.minds = minds;
  const tick = s.tick.bind(s);
  s.tick = (...a) => {
    const r = tick(...a);
    back.push(...minds.tell.splice(0).map((t) => t.text));
    return r;
  };
  return { s, minds, back };
}

test('they live the days that they plan, and are in bed at night', () => {
  let walks = 0;
  for (const [n, spot] of [HOUSES[0], HOUSES[3]].entries()) {
    const h = house(spot);
    const { s, minds, back } = settled(h, 31.2 + n * 24);
    const there: Record<string, number> = {};
    const all: Record<string, number> = {};
    for (let t = 0; t < 1440 * (14.7 / 24); t += DT) {
      s.tick();
      if (Math.round(t / DT) % 30) continue;
      for (const g of s.guests.people) {
        const { do: what } = minds.slot(g.who);
        all[what] = (all[what] ?? 0) + 1;
        const still = Math.hypot(g.body.vx, g.body.vz) < 0.3;
        if (what === 'trip' ? g.away !== null : still) there[what] = (there[what] ?? 0) + 1;
      }
    }
    for (const k of Object.keys(all)) assert.ok(there[k]! / all[k]! > 0.5, `${k} at ${spot.join(' ')}: ${there[k]} of ${all[k]}`);
    walks += back.filter((t) => t.includes('back from a walk')).length;
    s.hours = Math.floor(s.hours / 24) * 24 + 20.95;
    s.wait(150);
    assert.ok(s.guests.people.every((g) => g.bed !== null), `in bed at ${spot.join(' ')}`);
    assert.ok(!s.guests.people.some((g) => g.away));
  }
  assert.ok(walks > 0, 'somebody has been for a walk and come back');
});

test('one of them comes out with you and goes home again', () => {
  const h = house(HOUSES[0]);
  const { s } = settled(h, 33);
  s.wait(3);
  s.guests.requests('lyra')[0]!.act();
  assert.equal(s.guests.state.out, 'lyra');
  const lyra = s.guests.people[2]!.body;
  s.walk(150, 590);
  s.wait(20);
  assert.ok(Math.hypot(lyra.x - s.you.x, lyra.z - s.you.z) < 9, `${Math.hypot(lyra.x - s.you.x, lyra.z - s.you.z)}`);
  assert.ok(Math.hypot(s.guests.people[0]!.body.x - h.x, s.guests.people[0]!.body.z - h.z) < 115, 'the others stay');
  const yard = outward(h, 2, 12);
  s.walk(yard.x, yard.z, 1);
  s.wait(2);
  assert.equal(s.guests.state.out, null);
  assert.ok(s.heard.some((t) => t.includes('Here we are again')));
});

test('whoever walks out alone is met at the place, walks off when the time is up, and stands still for a talk', () => {
  const h = house(HOUSES[0]);
  for (const id of ['tarn', 'mill', 'kettle', 'lock', 'harbour']) {
    const { s, minds } = settled(h, 34);
    const p = place(id);
    const tori = s.guests.people[0]!;
    minds.slot = () => ({ from: 7, to: 15.5, do: s.hours % 24 < 15.5 ? 'trip' : 'craft', place: id });
    // Dry land on the near side.
    let at = { x: p.x, z: p.z };
    for (let d = 0; d < reachOf(id) && (s.world.water(at.x, at.z) > height(at.x, at.z) || Math.hypot(...(([a, b]) => [a - at.x, b - at.z] as const)(s.solids.push(at.x, at.z, height(at.x, at.z), 0.5))) > 0.01); d += 2) at = { x: p.x + ((h.x - p.x) / Math.hypot(h.x - p.x, h.z - p.z)) * d, z: p.z + ((h.z - p.z) / Math.hypot(h.x - p.x, h.z - p.z)) * d };
    assert.ok(Math.hypot(at.x - p.x, at.z - p.z) < reachOf(id) && s.world.water(at.x, at.z) <= height(at.x, at.z), `${id} has dry ground`);
    s.you.put(at.x, height(at.x, at.z), at.z);
    s.wait(2);
    for (let a = 0; a < 7 && tori.hidden; a++) {
      s.you.yaw = a;
      s.wait(0.5);
    }
    assert.ok(!tori.hidden && Math.hypot(tori.body.x - p.x, tori.body.z - p.z) < p.radius + 15, `she is at ${id}`);
    const b = tori.body;
    s.you.put(b.x + 2.4, height(b.x + 2.4, b.z), b.z);
    s.you.yaw = Math.PI / 2;
    s.guests.talking = 'tori';
    const from = { x: b.x, z: b.z };
    s.hours = 39.6;
    s.wait(4);
    assert.ok(Math.hypot(b.x - from.x, b.z - from.z) < 1.5 && !tori.hidden, `${id}: she stays for the talk`);
    s.guests.talking = null;
    let last = { x: b.x, z: b.z };
    for (let t = 0; t < 12; t += DT) {
      s.tick();
      assert.ok(tori.hidden || Math.hypot(b.x - last.x, b.z - last.z) < 1, `${id}: nobody jumps in front of you`);
      last = { x: b.x, z: b.z };
    }
  }
});
