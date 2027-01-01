import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Fest, FEST_SITES, type FestState, GROUND, newFest, POLES, PYRE, type Reveller, RING } from '../src/game/fest.ts';
import { DAY_SECONDS, heavens } from '../src/game/clock.ts';
import { GUESTS, Guests } from '../src/game/guests.ts';
import { DONE, type HomeState, survey } from '../src/game/homes.ts';
import { blockSolids, Homestead, type HomesteadState, newHomestead } from '../src/game/homestead.ts';
import { Minds, nameOf } from '../src/game/minds.ts';
import { type Footing, Player } from '../src/game/player.ts';
import { readSave } from '../src/game/save.ts';
import { beatsOf, noteAt, SLOW, TUNES, under } from '../src/game/tunes.ts';
import { newWreck, Wreck } from '../src/game/wreck.ts';
import { PATHS } from '../src/world/layout.ts';
import { nearestOnLine } from '../src/core/spline.ts';
import { scatter, Solids } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';

const DT = 1 / 30;
const ground = new Ground(buildTerrain());
const plants = scatter(ground);
const height = (x: number, z: number): number => ground.height(x, z);
const EVERYBODY: Reveller[] = ['juno', ...GUESTS];

class Evening {
  readonly solids = new Solids(plants.solids);
  readonly stead: Homestead;
  readonly fest: Fest;
  readonly guests: Guests;
  readonly you: Player;
  readonly world: Footing;
  hours = 19;
  rain = 0;
  asleep = false;
  party: Reveller[] = EVERYBODY;
  readonly said: string[] = [];

  constructor(fest: Partial<FestState> = {}, stead: Partial<HomesteadState> = {}, home = { x: 70, z: 621 }) {
    blockSolids(this.solids, height);
    this.stead = new Homestead(plants, this.solids, { ...newHomestead(), axe: true, ...stead });
    this.stead.survey(height, (a, b) => ground.mask(a, b, 0));
    const { solids } = this;
    this.world = {
      height: (a, b, y) => Math.max(height(a, b), solids.floor(a, b, y)), made: (a, b, y) => solids.floor(a, b, y) > height(a, b),
      water: (a, b) => (height(a, b) < 2.5 ? heavens(this.hours).sea : -Infinity), push: (a, b, y, r) => solids.push(a, b, y, r),
    };
    this.fest = new Fest({ ...newFest(), ...fest }, height, this.stead);
    solids.shape(this.fest.shape());
    const wreck = new Wreck({ ...newWreck(), spar: 1 }, height, this.stead);
    solids.shape(wreck.shape());
    this.guests = new Guests(this.world, this.stead, wreck, { how: 'home', ...home, day: 1e6 });
    this.fest.find = (who) => (who === 'juno' ? null : ((g) => (g.hidden ? null : g.body))(this.guests.people.find((g) => g.who === who)!));
    this.guests.revel = (who) => this.fest.part(who);
    this.guests.arriving = (i, you) => this.fest.arrival(i, you, this.world);
    const { at } = this.fest;
    this.you = new Player(this.world, at.x + 1, at.z + 3);
  }

  tick(soon = Infinity): void {
    this.hours += (DT * 24) / DAY_SECONDS;
    this.fest.party = this.party;
    this.fest.step(DT, { hours: this.hours, rain: this.rain, wind: { x: 1, z: 0, force: 0.3 }, you: this.you, soon, asleep: this.asleep });
    this.guests.step(DT, { hours: this.hours, you: this.you, mate: new Player(this.world, this.you.x + 30, this.you.z), away: false });
    for (const t of this.fest.tell.splice(0)) this.said.push(t.text);
  }

  wait(seconds: number): void {
    for (let t = 0; t < seconds; t += DT) this.tick();
  }

  deed(id: string): ReturnType<Fest['deeds']>[number] | undefined {
    return this.fest.deeds(this.you, null, nameOf, this.fest.find, () => {}).find((d) => d.id === id);
  }
}
const house = (x: number, z: number, turn = 0): HomeState => ({ x, z, turn, y: survey({ height, path: () => 0, blocked: () => null }, x, z, turn, []).y, built: DONE });
const READY: Partial<FestState> = { built: 1, laid: true, asked: true };

test('every place for the festival is level dry sand, clear of trees and off the paths', () => {
  const solids = new Solids(plants.solids);
  blockSolids(solids, height);
  for (const s of FEST_SITES) {
    for (const p of PATHS) assert.ok(nearestOnLine(p, s.x, s.z).dist > POLES.far, `a path crosses ${s.x}`);
    const all = Array.from({ length: 60 }, (_, k) => ({ x: s.x + Math.cos(k * 2.4) * 7.2 * Math.sqrt(k / 59), z: s.z + Math.sin(k * 2.4) * 7.2 * Math.sqrt(k / 59) }));
    const high = all.map((p) => height(p.x, p.z));
    assert.ok(Math.min(...high) > 1.42, `${s.x} is wet`);
    assert.ok(Math.max(...high) - Math.min(...high) < 2, `${s.x} is steep`);
    for (const p of all) assert.ok(Math.hypot(...((q) => [q[0] - p.x, q[1] - p.z])(solids.push(p.x, p.z, height(p.x, p.z), 0.5))) < 0.01, `something stands on ${s.x}`);
  }
});

test('the festival moves along the beach when you have built on its place', () => {
  const [a, b] = FEST_SITES;
  assert.equal(new Evening({}, { homes: [house(70, 618)] }).fest.state.site, 0);
  assert.equal(new Evening({}, { homes: [house(a.x + 2, a.z - 3)] }).fest.state.site, 1);
  assert.equal(new Evening({}, { homes: [house(a.x + 2, a.z - 3), house(b.x, b.z)] }).fest.state.site, 2);
  // Not while the fire burns.
  assert.equal(new Evening({ ...READY, lit: 19 }, { homes: [house(a.x + 2, a.z - 3)] }).fest.state.site, 0);
});

test('it takes wood and rope once, a fire in the evening, and wood again for the next', () => {
  const e = new Evening();
  assert.ok(e.deed('fest-build')!.mute);
  e.stead.stores.wood = GROUND.wood + PYRE;
  e.stead.stores.rope = GROUND.rope;
  for (let i = 0; i < 400 && e.fest.state.built < 1; i++) e.deed('fest-build')!.act(DT);
  assert.deepEqual([e.stead.stores.wood, e.stead.stores.rope, e.fest.state.laid], [PYRE, 0, true]);
  e.hours = 12;
  e.tick();
  e.deed('fest-wait')!.act(DT);
  assert.ok(Math.abs(e.stead.wake! - 18.6) < 0.01, `${e.stead.wake}`);
  e.hours = 23.5;
  e.tick();
  e.deed('fest-wait')!.act(DT);
  assert.ok(Math.abs(e.stead.wake! - 42.6) < 0.01);
  e.hours = 20;
  e.rain = 0.8;
  e.tick();
  assert.ok(e.deed('fest-wet')!.mute);
  e.rain = 0;
  e.tick();
  e.deed('fest-light')!.act(DT);
  assert.ok(e.fest.on);
  let over = 0;
  for (let i = 0; i < 30 * 420 && e.fest.on; i++) {
    e.tick();
    over += Number(!!e.fest.over);
  }
  assert.equal(over, 1);
  assert.ok(Math.abs(e.hours - 25) < 0.1, `it ended at ${e.hours}`);
  assert.deepEqual([e.fest.state.held, e.fest.state.laid], [1, false]);
  e.hours = 43;
  e.tick();
  e.deed('fest-pyre')!.act(DT);
  assert.equal(e.stead.stores.wood, 0);
  assert.ok(e.deed('fest-light'));
});

test('everybody comes on foot, plays, dances and goes home again', () => {
  for (const home of [{ x: 70, z: 618 }, { x: 230, z: 560 }]) {
    const e = new Evening(READY, { homes: [house(home.x, home.z)] }, home);
    e.wait(2);
    e.deed('fest-light')!.act(DT);
    e.wait(45);
    const { at } = e.fest;
    const far = (g: { body: Player }): number => Math.hypot(g.body.x - at.x, g.body.z - at.z);
    for (const g of e.guests.people) assert.ok(!g.hidden && far(g) < POLES.far, `${g.who} is ${far(g).toFixed(1)} m off`);
    assert.equal(e.guests.people[2]!.act, 'fiddle');
    assert.equal(e.guests.people[1]!.act, 'drum');
    // Nobody is ever in the fire, and nobody jumps from one spot to another.
    const acts = new Set<string>();
    let was = e.guests.people.map((g) => [g.body.x, g.body.z] as const);
    for (let i = 0; i < 30 * 60; i++) {
      e.tick();
      e.guests.people.forEach((g, k) => {
        assert.ok(far(g) > 1.5, `${g.who} walks into the fire`);
        assert.ok(Math.hypot(g.body.x - was[k]![0], g.body.z - was[k]![1]) < 0.4, `${g.who} leaps`);
        acts.add(g.act);
      });
      was = e.guests.people.map((g) => [g.body.x, g.body.z] as const);
    }
    assert.ok(acts.has('dance') && acts.has('clap'), [...acts].join());
    e.hours = 25;
    e.tick();
    assert.ok(!e.fest.on);
    e.hours = 32;
    e.you.put(home.x + 6, height(home.x + 6, home.z + 9), home.z + 9);
    e.wait(120);
    for (const g of e.guests.people) assert.ok(!g.hidden && Math.hypot(g.body.x - home.x, g.body.z - home.z) < 60, `${g.who} did not come home`);
  }
});

test('a dance follows the beat: right steps in time count, others do not', () => {
  const dance = (play: (f: Fest) => void, hours = 20): number => {
    const e = new Evening({ ...READY, lit: hours });
    e.hours = hours;
    e.wait(40);
    const tori = e.guests.people[0]!.body;
    // From outside the ring and from inside it.
    const out = hours > 21 ? 1.15 : 1.3;
    e.you.put(e.fest.at.x + (tori.x - e.fest.at.x) * out, tori.y, e.fest.at.z + (tori.z - e.fest.at.z) * out);
    e.fest.ask('tori', e.you);
    for (let i = 0; i < 30 * 90; i++) {
      play(e.fest);
      const was = [e.you.x, e.you.z] as const;
      e.fest.lead(e.you, DT);
      const r = Math.hypot(e.you.x - e.fest.at.x, e.you.z - e.fest.at.z);
      assert.ok(Math.hypot(e.you.x - was[0], e.you.z - was[1]) < 3.1 * DT && r > 2.3, `step ${i}: ${r}`);
      if (i > 90) assert.ok(r > RING - 1 && r < RING + 1, `${r}`);
      e.tick();
      if (e.fest.danced) return e.fest.danced.score;
    }
    return assert.fail('the dance has no end');
  };
  const well = (f: Fest): void => f.dance!.steps.forEach((s, i) => void (s.got === null && Math.abs(f.beat - f.due(i)) < 0.1 && f.tread(s.want)));
  assert.equal(dance(well), 1);
  // Late in the evening the tune is slow.
  assert.equal(dance(well, 22.5), 1);
  assert.equal(dance(() => {}), 0);
  assert.ok(dance((f) => void f.tread('up')) < 0.8);
});

test('whoever dances with you leaves the band, and the tune goes on', () => {
  const e = new Evening({ ...READY, lit: 20 });
  e.hours = 20;
  e.tick();
  assert.deepEqual(e.fest.band, { tune: 'lyra', drum: 'kira' });
  e.fest.ask('lyra');
  assert.ok(e.fest.band.tune && e.fest.band.tune !== 'lyra' && e.fest.band.drum === 'kira');
  assert.equal(e.fest.part('lyra')!.act, 'dance');
  e.fest.ask('kira');
  assert.equal(e.fest.band.tune, 'lyra');
  e.party = ['juno'];
  e.fest.stop();
  e.tick();
  assert.equal(e.fest.part('juno')!.act, 'pipe');
  e.fest.ask('juno');
  assert.deepEqual(e.fest.band, { tune: null, drum: null });
  assert.equal(e.fest.part('tori'), null);
});

test('three kinds of food make a stew, each goes in once, and it keeps you quick', () => {
  const e = new Evening({ ...READY, lit: 20 });
  e.hours = 20;
  const { larder } = e.stead.farm;
  e.tick();
  assert.ok(e.deed('fest-pot')!.mute);
  Object.assign(larder, { potato: 2, fish: 1, carrot: 1, sunflower: 3 });
  for (let i = 0; i < 3; i++) e.deed('fest-pot')!.act(DT);
  assert.deepEqual([larder.potato, larder.fish, larder.carrot, larder.sunflower], [1, 0, 0, 3]);
  assert.match(e.deed('fest-pot')!.label, /bowl/);
  e.deed('fest-pot')!.act(DT);
  assert.ok(e.stead.farm.fed > e.hours + 5);
  assert.equal(e.deed('fest-pot'), undefined);
});

test('paper lanterns rise, drift with the wind and are gone in the end', () => {
  const e = new Evening({ ...READY, lit: 20 });
  e.hours = 20;
  e.tick();
  for (let i = 0; i < 20; i++) e.deed('fest-paper')?.act(DT);
  assert.equal(e.deed('fest-paper'), undefined);
  e.wait(20);
  // The others let theirs go too.
  assert.ok(e.fest.papers.length > 8);
  const p = e.fest.papers[0]!;
  assert.ok(p.y > e.fest.at.y + 15 && p.x > e.fest.at.x - 2, `${p.y} ${p.x}`);
  e.wait(190);
  assert.equal(e.fest.papers.length, 0);
});

test('going off or to sleep ends the evening', () => {
  for (const leave of [(e: Evening): void => e.you.put(e.you.x, 5, e.you.z - 160), (e: Evening): void => void (e.asleep = true)]) {
    const e = new Evening({ ...READY, lit: 20 });
    e.hours = 20;
    e.wait(1);
    leave(e);
    e.tick();
    assert.ok(!e.fest.on);
  }
});

test('the idea comes once, from somebody who lives with you', () => {
  const e = new Evening({}, { homes: [house(70, 612)] }, { x: 70, z: 612 });
  e.hours = 10;
  for (let i = 0; i < 30 * 70; i++) e.tick(60);
  assert.equal(e.said.length, 0, 'nobody calls across the island');
  const lyra = e.guests.people[2]!.body;
  e.you.put(lyra.x + 4, lyra.y, lyra.z);
  for (let i = 0; i < 30 * 5; i++) e.tick(60);
  assert.equal(e.said.filter((t) => t.includes('Lyra')).length, 1);
  assert.match(e.fest.aim!, /12 logs/);
  assert.equal(new Evening().fest.aim, null);
});

test('the tunes are whole: the same length everywhere, and every note has a pitch', () => {
  TUNES.forEach((t, i) => {
    assert.equal(beatsOf(i), 32 * t.bar, t.name);
    for (const s of [t.a, t.b]) for (const bar of s.split(' ')) assert.equal(bar.length, t.split * t.bar, `${t.name}: ${bar}`);
    for (let n = 0; n < beatsOf(i) * t.split; n++) {
      const note = noteAt(i, n);
      if (note) assert.ok(note.hz > 250 && note.hz < 1100 && note.long >= 1, `${t.name} ${n}`);
      assert.ok(under(i, n) > 100 && under(i, n) < 250);
    }
  });
  assert.ok(TUNES[SLOW]!.bpm < 90);
});

test('nobody who can be seen vanishes, before the festival or after it', () => {
  for (const how of ['home', 'wait'] as const) {
    const e = new Evening({ ...READY }, { homes: [house(70, 600)] }, { x: 70, z: 600 });
    Object.assign(e.guests.state, { how });
    e.hours = 20;
    const look = (): void => {
      const g = e.guests.people.find((p) => !p.hidden);
      if (g) e.you.yaw = Math.atan2(e.you.x - g.body.x, e.you.z - g.body.z);
    };
    e.wait(2);
    let was = e.guests.people.map((g) => ({ x: g.body.x, z: g.body.z, seen: false }));
    const watch = (seconds: number): void => {
      for (let t = 0; t < seconds; t += DT) {
        look();
        const now = e.guests.people.map((g) => {
          const [dx, dz] = [g.body.x - e.you.x, g.body.z - e.you.z];
          const far = Math.hypot(dx, dz);
          return { x: g.body.x, z: g.body.z, seen: !g.hidden && far < 88 && (dx * -Math.sin(e.you.yaw) + dz * -Math.cos(e.you.yaw)) / far > 0.37 };
        });
        e.tick();
        e.guests.people.forEach((g, i) => assert.ok(!now[i]!.seen || Math.hypot(g.body.x - now[i]!.x, g.body.z - now[i]!.z) < 0.5, `${how}: ${g.who} leaps ${Math.hypot(g.body.x - now[i]!.x, g.body.z - now[i]!.z)}`));
        was = now;
      }
    };
    watch(2);
    e.fest.light();
    watch(60);
    assert.ok(e.fest.here.size >= 3 || was.length === 0, `${how}: ${[...e.fest.here]}`);
    // Lit long ago, so that it goes out without the clock leaping.
    e.fest.state.lit = -30;
    watch(25);
    assert.ok(!e.fest.on);
  }
});

test('an evening that was hardly begun is not one to remember, and alone nobody plays', () => {
  const e = new Evening({ ...READY });
  e.party = [];
  e.tick();
  e.fest.light();
  e.wait(3);
  assert.deepEqual(e.fest.playing, { tune: null, drum: null, voice: false });
  e.asleep = true;
  e.tick();
  assert.deepEqual(e.fest.over, { whole: false, here: [] });
});

test('the festival ground says so when it moves', () => {
  const e = new Evening({ ...READY });
  e.stead.homes.push(house(FEST_SITES[0].x, FEST_SITES[0].z));
  e.wait(2);
  assert.equal(e.fest.state.site, 1);
  assert.match(e.said.join(), /moved along the beach/);
});

test('a festival is kept in the save, and rubbish is not', () => {
  const kept: FestState = { site: 2, built: 1, laid: false, lit: 20.5, held: 3, last: 18, asked: true, pot: ['fish', 'potato'], served: false, let: 3 };
  assert.deepEqual(readSave(JSON.stringify({ version: 1, fest: kept }))!.fest, kept);
  assert.equal(readSave('{"version":1}')!.fest, undefined);
  assert.deepEqual(readSave(JSON.stringify({ version: 1, fest: { site: 99, lit: 5, pot: ['mud', 'fish', 'fish'], held: 'x' } }))!.fest, { ...newFest(), pot: ['fish'] });
});

test('a dance brings you closer once an evening, and the day after they speak of it', () => {
  const world = { hours: 20, rain: 0, storm: false, night: 1, facts: () => [], beside: () => EVERYBODY, along: () => [], runs: () => true, you: () => 'tam' as const, line: () => null, known: () => EVERYBODY, has: () => 0, gain: () => {}, advice: () => null, here: () => [], requests: () => [], work: () => null };
  const m = new Minds(world);
  const before = m.friends.tori.bond;
  assert.match(m.danced('tori', 1, 1), /Tori: “You steer/);
  const after = m.friends.tori.bond;
  assert.ok(after > before + 2);
  m.danced('tori', 1, 1);
  assert.equal(m.friends.tori.bond, after);
  m.remember('fest:1', EVERYBODY);
  world.hours = 40;
  for (const f of EVERYBODY) for (const q of m.memories) if (q.key.startsWith('fest') || q.key.startsWith(`dance:${f}`)) assert.ok(m.recall(f, q).length > 20 && !/[{}]/.test(m.recall(f, q)), `${f} ${q.key}`);
});
