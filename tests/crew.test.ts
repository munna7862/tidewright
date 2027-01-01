import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Crew, newCrew, type CrewState } from '../src/game/crew.ts';
import { DAY_SECONDS, heavens } from '../src/game/clock.ts';
import { BEDS, SEEDS } from '../src/game/farm.ts';
import { DONE, outward, PLANS, survey, whole, within, type Plot } from '../src/game/homes.ts';
import { blockSolids, Homestead, newHomestead, type HomesteadState } from '../src/game/homestead.ts';
import { lightSolids } from '../src/game/light.ts';
import { lockSolids, Lock, canalWater } from '../src/game/lock.ts';
import { millSolids } from '../src/game/mill.ts';
import { readSave } from '../src/game/save.ts';
import { pickDeed } from '../src/game/story.ts';
import { makeLandmarks } from '../src/gfx/landmarks.ts';
import { PATHS } from '../src/world/layout.ts';
import { scatter, Solids } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';
import { freshWaterAt } from '../src/world/waterways.ts';
import type { Pt } from '../src/core/spline.ts';

const DT = 1 / 30;
const ground = new Ground(buildTerrain());
const plants = scatter(ground);
const height = (x: number, z: number): number => ground.height(x, z);
const path = (x: number, z: number): number => ground.mask(x, z, 0);
const still = { forward: 0, side: 0, run: false, jump: false };

class Isle {
  readonly solids = new Solids(plants.solids);
  readonly stead: Homestead;
  readonly crew: Crew;
  readonly lock = new Lock();
  hours = 9;
  readonly heard: string[] = [];
  swam = 0;

  constructor(x: number, z: number, stead: HomesteadState = newHomestead(), crew: CrewState = { ...newCrew(), met: true }) {
    makeLandmarks(ground, this.solids);
    millSolids(this.solids);
    lightSolids(this.solids);
    lockSolids(this.solids, this.lock);
    blockSolids(this.solids, height);
    this.stead = new Homestead(plants, this.solids, stead);
    this.stead.survey(height, path);
    this.stead.farm.meadow = { height: (x, z) => height(x, z), push: (x, z, y, r) => this.solids.push(x, z, y, r), wet: () => false };
    const { solids } = this;
    this.crew = new Crew({
      height: (a, b, y) => Math.max(height(a, b), solids.floor(a, b, y)), made: (a, b, y) => solids.floor(a, b, y) > height(a, b),
      water: (a, b) => this.water(a, b), push: (a, b, y, r) => solids.push(...this.stead.farm.push(a, b, y, r), y, r),
    }, this.stead, { x, z, yaw: 0 }, crew);
  }

  water(x: number, z: number): number {
    const canal = canalWater(this.lock, x, z);
    if (canal > -Infinity) return canal;
    const y = height(x, z);
    const { sea } = heavens(this.hours);
    const fresh = freshWaterAt(ground, x, z, sea);
    return Math.max(fresh > y ? fresh : -Infinity, y < 2.5 ? sea : -Infinity);
  }

  /** You fish, wherever there is water ahead. */
  waters: ((a: { x: number; z: number; yaw: number }) => boolean) | null = null;

  tick(steer = still): void {
    this.hours += (DT * 24) / DAY_SECONDS;
    this.crew.you.body.step(DT, steer);
    this.crew.step(DT, { hours: this.hours, water: (x, z) => this.water(x, z), seat: null, waters: this.waters });
    this.stead.step(DT, this.hours, [this.crew.you.body, this.crew.mate.body]);
    if (this.crew.mate.body.swimming) this.swam += DT;
    for (const t of [...this.crew.tell.splice(0), ...this.stead.tell.splice(0)]) this.heard.push(t.text);
    this.stead.woods.noises.length = 0;
  }

  get apart(): number {
    const [a, b] = [this.crew.you.body, this.crew.mate.body];
    return Math.hypot(a.x - b.x, a.z - b.z);
  }
}

const open: Plot = { height, path, blocked: () => null };
const plot = (x: number, z: number, turn: number, built = 0): HomesteadState['homes'] => {
  const s = survey(open, x, z, turn, []);
  assert.equal(s.why, null);
  return [{ x, z, y: s.y, turn, built }];
};

test('left with a pegged-out plot, Juno gathers everything and builds the whole house', (t) => {
  for (const [x, z, turn] of [[70, 622, 0.35], [-150, 480, 1.2], [230, 560, 2.8]] as const) {
    if (survey(open, x, z, turn, []).why) continue;
    const isle = new Isle(x + 9, z + 9, { ...newHomestead(), axe: true, homes: plot(x, z, turn, 1) });
    let minutes = 0;
    for (; minutes < 30 && isle.stead.homes[0]!.built < DONE - 1; minutes += DT / 60) isle.tick();
    t.diagnostic(`${x},${z}: ${isle.stead.homes[0]!.built} pieces in ${minutes.toFixed(1)} min; ${isle.heard.length} lines`);
    assert.equal(isle.stead.homes[0]!.built, DONE - 1, JSON.stringify([isle.stead.stores, isle.crew.job]));
    // The last piece is yours, however long you take over it.
    for (let s = 0; s < 90; s += DT) isle.tick();
    const h = isle.stead.homes[0]!;
    assert.equal(h.built, DONE - 1);
    assert.equal(isle.stead.lacks(h), null, 'she has gathered enough for it');
    while (h.built < DONE) isle.stead.build(h, DT);
    assert.ok(minutes > 4, 'nothing left for you to do');
    assert.equal(isle.swam, 0);
  }
});

test('she keeps up with you along every path, and stays dry', (t) => {
  for (const [i, way] of PATHS.entries()) {
    const [x, z] = way[0]!;
    const isle = new Isle(x, z);
    let worst = 0;
    let sum = 0;
    let n = 0;
    for (const [tx, tz] of [...way.slice(1), ...[...way].reverse()] as Pt[]) {
      for (let s = 0; s < 120; s += DT) {
        const y = isle.crew.you.body;
        if (Math.hypot(tx - y.x, tz - y.z) < 1.2) break;
        y.yaw = Math.atan2(-(tx - y.x), -(tz - y.z));
        isle.tick({ ...still, forward: 1, run: i % 2 === 0 });
        worst = Math.max(worst, isle.apart);
        sum += isle.apart;
        n++;
      }
    }
    for (let s = 0; s < 8; s += DT) isle.tick();
    t.diagnostic(`path ${i}: mean ${(sum / n).toFixed(1)} m, worst ${worst.toFixed(1)}, swam ${isle.swam.toFixed(1)} s, at the end ${isle.apart.toFixed(1)}`);
    assert.ok(isle.apart < 7, `path ${i}: ${isle.apart}`);
    assert.ok(sum / n < 13);
    assert.ok(isle.swam < 4);
  }
});

test('she finds her own way out of a house, and into nobody\'s way', () => {
  const homes = plot(70, 622, 0.35, 13);
  const h = homes[0]!;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const isle = new Isle(h.x + Math.cos(a) * 11, h.z + Math.sin(a) * 11, { ...newHomestead(), homes: [{ ...h, built: DONE }] });
    isle.crew.mate.body.put(h.x + 0.6, h.y, h.z);
    for (let s = 0; s < 25; s += DT) isle.tick();
    assert.ok(isle.apart < 6, `from ${k}: ${isle.apart.toFixed(1)} m away`);
  }
});

test('she comes in and sits by the fire with you, and follows you out again', () => {
  const homes = plot(70, 622, 0.35, 14);
  const h = homes[0]!;
  const isle = new Isle(79, 631, { ...newHomestead(), homes });
  const you = isle.crew.you.body;
  const inside = outward(h, -0.6, 0.8);
  you.put(inside.x, h.y, inside.z);
  for (let s = 0; s < 40; s += DT) isle.tick();
  assert.ok(within(h, isle.crew.mate.body.x, isle.crew.mate.body.z));
  assert.equal(isle.crew.mate.act, 'sit');
  for (const [morning, word] of [[true, /Morning/], [false, /kept the fire/]] as const) {
    isle.heard.length = 0;
    isle.crew.wake(isle.crew.home(), morning);
    isle.tick();
    assert.match(isle.heard.join(), word);
  }
  for (let s = 0; s < 2; s += DT) isle.tick();
  you.put(79, 1e6, 631);
  you.put(79, height(79, 631), 631);
  // Nobody can be spoken to through a wall.
  assert.deepEqual(isle.crew.deeds(), []);
  for (let s = 0; s < 30; s += DT) isle.tick();
  assert.ok(isle.apart < 6, `${isle.apart}`);
  isle.heard.length = 0;
  isle.crew.deeds()[0]!.act(0);
  isle.tick();
  assert.match(isle.heard.join(), /Juno: /, 'she answers when asked');
});

test('she finds the door from behind the house too', () => {
  for (const turn of [0, 0.35, 0.8, 1.5, 3.1, 4.5]) {
    const h = { ...plot(70, 622, 0.35, 14)[0]!, turn };
    for (const x of [-3, 0.2, 3]) {
      const isle = new Isle(79, 631, { ...newHomestead(), homes: [h] });
      const p = outward(h, -0.8, 0.6);
      isle.crew.you.body.put(p.x, h.y, p.z);
      const b = outward(h, x, -7);
      isle.crew.mate.body.put(b.x, height(b.x, b.z), b.z);
      let s = 0;
      for (; s < 60 && (isle.crew.mate.act as string) !== 'sit'; s += DT) isle.tick();
      assert.ok(s < 25, `turn ${turn}, from ${x}: ${s.toFixed(0)} s`);
    }
  }
});

test('she never swings a hammer away from the house', () => {
  for (const turn of [0, 0.8, 2.2, 3.4, 5.1]) {
    const h = { ...plot(70, 622, 0.35, 1)[0]!, turn };
    const isle = new Isle(79, 631, { ...newHomestead(), axe: true, stores: { wood: 99, vine: 0, rope: 99 }, homes: [h] });
    let s = 0;
    for (; s < 240 && isle.stead.homes[0]!.built < DONE - 1; s += DT) {
      isle.tick();
      const { act, body } = isle.crew.mate;
      if (act === 'hammer') assert.ok(Math.hypot(body.x - h.x, body.z - h.z) < 5.2, `turn ${turn}`);
    }
    assert.ok(s < 200, `turn ${turn}: ${s.toFixed(0)} s`);
  }
});

test('one walk that fails spoils nothing, and no logs are ever lost', () => {
  const isle = new Isle(79, 631, { ...newHomestead(), axe: true, homes: plot(70, 622, 0.35, 5) });
  for (let i = 0; i < 4; i++) isle.stead.woods.piles.push({ x: 84 + i * 3, z: 618, turn: 0, logs: 4 });
  (isle.crew as unknown as { legs: { way: { tries: number } } }).legs.way.tries = 9;
  let most = 0;
  for (let s = 0; s < 150; s += DT) {
    isle.tick();
    const { stores, woods } = isle.stead;
    most = Math.max(most, stores.wood + isle.crew.mate.logs + woods.piles.reduce((n, p) => n + p.logs, 0));
  }
  assert.ok(isle.stead.homes[0]!.built >= 7, `${isle.stead.homes[0]!.built}`);
  assert.ok(most >= 16);
});

test('she climbs out of the water by herself, and leaves the first beam to you', () => {
  const isle = new Isle(79, 631, { ...newHomestead(), axe: true, stores: { wood: 30, vine: 0, rope: 9 }, homes: plot(70, 622, 0.35) });
  for (let s = 0; s < 40; s += DT) isle.tick();
  assert.equal(isle.stead.homes[0]!.built, 0);
  isle.crew.mate.body.put(485, 4, 433.6);
  for (let s = 0; s < 45; s += DT) isle.tick();
  assert.ok(!isle.crew.mate.body.swimming && isle.apart < 60, `${isle.apart}`);
});

test('she says hello once, waits when asked, and comes when asked', () => {
  const isle = new Isle(40, 672, newHomestead(), newCrew());
  assert.ok(isle.apart > 2 && isle.apart < 12);
  assert.match(isle.crew.deeds()[0]!.label, /hello to Juno/);
  isle.crew.deeds()[0]!.act(0);
  for (let s = 0; s < 3; s += DT) isle.tick();
  assert.equal(isle.heard.filter((l) => l.includes('I am Juno')).length, 1);
  isle.crew.deeds()[0]!.act(0);
  const b = isle.crew.mate.body;
  const at = [b.x, b.z];
  for (let s = 0; s < 20; s += DT) {
    isle.crew.you.body.yaw = 0;
    isle.tick({ ...still, forward: 1 });
  }
  assert.ok(Math.hypot(b.x - at[0]!, b.z - at[1]!) < 0.5);
  assert.match(isle.crew.deeds()[0]!.label, /come along/);
  isle.crew.deeds()[0]!.act(0);
  for (let s = 0; s < 40; s += DT) isle.tick();
  assert.ok(isle.apart < 6);
});

test('you can be either of them, and the other one goes on with the work', () => {
  const isle = new Isle(79, 631, { ...newHomestead(), axe: true, homes: plot(70, 622, 0.35, 1) });
  for (let s = 0; s < 60; s += DT) isle.tick();
  const her = isle.crew.mate.body;
  const him = isle.crew.you.body;
  const [x, z] = [her.x, her.z];
  isle.crew.swap();
  assert.equal(isle.crew.you.body, her);
  assert.deepEqual([her.x, her.z], [x, z]);
  assert.equal(isle.crew.mate.who, 'tam');
  for (let s = 0; s < 200; s += DT) isle.tick();
  assert.ok(Math.hypot(him.x - 79, him.z - 631) > 3 || isle.stead.stores.wood > 3, 'Tam stands about');
  assert.ok(isle.heard.some((l) => l.startsWith('Tam:')));
  const saved = readSave(JSON.stringify({ version: 1, crew: isle.crew.state }))!.crew;
  assert.equal(saved.lead, 'juno');
  assert.ok(Math.abs(saved.x! - him.x) < 1e-6);
});

test('games from before there was a Juno find her close by, and rubbish does no harm', () => {
  assert.deepEqual(readSave('{"version":1}')!.crew, newCrew());
  assert.deepEqual(readSave('{"version":1,"crew":{"lead":7,"order":"stay","x":"a","met":"yes"}}')!.crew, newCrew());
  for (const [x, z] of [[-418, 372], [480, 488], [90, -50]] as const) {
    const isle = new Isle(x, z, newHomestead(), newCrew());
    assert.ok(isle.apart > 1 && isle.apart < 12, `${isle.apart}`);
  }
});

test('she builds a garden and a yard around you, goes in and out by the gate, and keeps the beds', (t) => {
  for (const kind of ['garden', 'yard', 'field', 'byre'] as const) {
    const [x, z, turn] = [61, 640, 0.35];
    const s = survey(open, x, z, turn, [], kind);
    assert.equal(s.why, null);
    const isle = new Isle(x + 9, z + 11, { ...newHomestead(), axe: true, works: [{ x, z, y: s.y, turn, built: 1, kind }] });
    const h = isle.stead.works[0]!;
    let minutes = 0;
    for (; minutes < 20 && h.built < whole(h) - 1; minutes += DT / 60) isle.tick();
    t.diagnostic(`${kind}: ${h.built} pieces in ${minutes.toFixed(1)} min`);
    assert.equal(h.built, whole(h) - 1, JSON.stringify([isle.stead.stores, isle.crew.job]));
    for (let q = 0; q < 9000 && h.built < whole(h); q++) {
      isle.tick();
      if (!isle.stead.lacks(h)) isle.stead.build(h, DT);
    }
    assert.equal(h.built, whole(h), 'she did not gather enough for the last piece');
    if (kind === 'byre') {
      let m = 0;
      for (; m < 4 && !isle.stead.farm.larder.milk; m += DT / 60) isle.tick();
      t.diagnostic(`milked in ${m.toFixed(1)} min`);
      assert.equal(isle.stead.farm.larder.milk, 3);
    }
    if (kind === 'yard' || kind === 'byre') continue;
    const beds = isle.stead.farm.bedsOf(h);
    let m = 0;
    for (; m < 6 && !beds.every((b) => b.crop && b.wet > 0); m += DT / 60) isle.tick();
    t.diagnostic(`eight beds sown and watered in ${m.toFixed(1)} min`);
    assert.ok(beds.every((b) => b.crop && b.wet > 0), JSON.stringify(beds));
    assert.equal(new Set(beds.map((b) => b.crop)).size, SEEDS[kind].length, 'she sows some of everything');
    beds.forEach((b) => (b.grown = 1));
    for (m = 0; m < 6 && !beds.every((b) => b.grown < 1); m += DT / 60) isle.tick();
    assert.ok(beds.every((b) => b.grown < 1), 'something was left unpicked');
    // When you leave she comes too.
    const you = isle.crew.you.body;
    you.put(x + 30, height(x + 30, z), z);
    for (let q = 0; q < 40; q += DT) isle.tick();
    assert.ok(isle.apart < 8 || within(h, isle.crew.mate.body.x, isle.crew.mate.body.z, 1), `${isle.apart}`);
  }
});

test('asked to stay she keeps the garden while you are far away or indoors', () => {
  const [x, z, turn] = [61, 640, 0.35];
  const s = survey(open, x, z, turn, [], 'garden');
  const isle = new Isle(x + 5, z + 7, { ...newHomestead(), homes: plot(70, 622, 0.35, DONE), works: [{ x, z, y: s.y, turn, built: 4, kind: 'garden' }] });
  const h = isle.stead.works[0]!;
  isle.crew.order = 'stay';
  const you = isle.crew.you.body;
  you.put(-300, height(-300, 480), 480);
  for (let q = 0; q < 60; q += DT) isle.tick();
  assert.ok(isle.apart > 250, 'she was carried off');
  assert.ok(isle.stead.farm.bedsOf(h).every((b) => b.crop && b.wet > 0));
  isle.stead.farm.bedsOf(h).forEach((b) => (b.grown = 1));
  you.put(70, isle.stead.homes[0]!.y, 622);
  for (let q = 0; q < 60; q += DT) isle.tick();
  assert.ok(isle.stead.farm.bedsOf(h).every((b) => b.grown < 1), 'she stood still while you were indoors');
});

test('she finds her way between a house, a garden and a yard set as close as they may be', (t) => {
  let done = 0;
  let all = 0;
  for (let k = 0; k < 6; k++) {
    const turn = 0.35 + k * 0.5;
    const house = { x: 70, z: 622, y: survey(open, 70, 622, turn, []).y, turn, built: DONE };
    const works: HomesteadState['works'] = [];
    for (const [kind, side] of [['garden', 1], ['yard', -1]] as const) {
      for (let far = 6; far < 16; far += 0.2) {
        const p = outward(house, side * far, 0);
        const q = survey(open, p.x, p.z, turn, [house, ...works], kind);
        if (q.why?.startsWith('Too close')) continue;
        works.push({ x: p.x, z: p.z, y: q.y, turn, built: 4, kind });
        break;
      }
    }
    const at = outward(house, 0, 12);
    const isle = new Isle(at.x, at.z, { ...newHomestead(), homes: [house], works });
    const g = isle.stead.works.find((w) => w.kind === 'garden')!;
    for (let q = 0; q < 110; q += DT) isle.tick();
    all++;
    if (isle.stead.farm.bedsOf(g).every((b) => b.crop)) done++;
  }
  t.diagnostic(`${done} of ${all}`);
  assert.equal(done, all);
});

test('with five plots side by side she still reaches every bed and the cow', (t) => {
  const probe = new Homestead(plants, new Solids(plants.solids), newHomestead());
  probe.survey(height, path);
  for (const k of [1, 3, 4]) {
    const turn = 0.35 + k * 0.7;
    const house = { x: 66, z: 628, y: survey(open, 66, 628, turn, []).y, turn, built: DONE };
    const works: HomesteadState['works'] = [];
    for (const kind of ['garden', 'yard', 'field', 'byre'] as const) {
      const spots = Array.from({ length: 24 * 30 }, (_, i) => ({ x: 66 + Math.cos(i * 0.2618) * (8 + Math.floor(i / 24)), z: 628 + Math.sin(i * 0.2618) * (8 + Math.floor(i / 24)), turn: turn + ((i % 24) % 4) * (Math.PI / 2) }));
      const at = spots.find((p) => !survey(probe.plot!, p.x, p.z, p.turn, [house, ...works], kind).why);
      if (at) works.push({ ...at, y: survey(open, at.x, at.z, at.turn, [], kind).y, built: 4, kind });
    }
    assert.equal(works.length, 4);
    const from = outward(house, -1.2, 8);
    const isle = new Isle(from.x, from.z, { ...newHomestead(), homes: [house], works });
    const { farm } = isle.stead;
    const you = isle.crew.you.body;
    // What you stand beside is left to you.
    const beds = isle.stead.works.flatMap((h) => (h.kind === 'garden' || h.kind === 'field' ? farm.bedsOf(h).filter((_, i) => {
      const p = outward(h, BEDS[h.kind as 'garden'][i]!.x, BEDS[h.kind as 'garden'][i]!.z);
      return Math.hypot(p.x - you.x, p.z - you.z) > 3;
    }) : []));
    let s = 0;
    for (; s < 330 && !(farm.larder.milk && beds.every((b) => b.crop)); s += DT) isle.tick();
    t.diagnostic(`layout ${k}: ${beds.length} beds and the cow in ${s.toFixed(0)} s`);
    assert.ok(farm.larder.milk && beds.every((b) => b.crop), `layout ${k}`);
  }
});

test('on the beach she helps with a boat, and finds something else to do when it is gone', () => {
  const s = survey(open, 24, 676, 3.3, [], 'skiff');
  assert.equal(s.why, null);
  const isle = new Isle(32, 666, { ...newHomestead(), axe: true, homes: plot(70, 622, 0.35, DONE), works: [{ x: 24, z: 676, y: s.y, turn: 3.3, built: 1, kind: 'skiff' }] });
  let q = 0;
  for (; q < 600 && isle.stead.works.length; q += DT) isle.tick();
  assert.equal(isle.stead.launched.length, 1, JSON.stringify([isle.stead.stores, isle.crew.job]));
  for (let i = 0; i < 40; i += DT) isle.tick();
  assert.ok(isle.apart < 8, `${isle.apart}`);
});

test('she casts a line beside you, comes along when you walk on, and stops when you do', () => {
  const isle = new Isle(30, 672);
  const { you, mate } = isle.crew;
  isle.waters = (a) => { const [x, z] = [a.x - Math.sin(a.yaw) * 16, a.z - Math.cos(a.yaw) * 16]; return isle.water(x, z) - height(x, z) > 0.4; };
  let z = 672;
  while (height(30, z) > heavens(9).sea + 0.4) z += 0.5;
  you.body.put(30, height(30, z), z);
  you.body.yaw = Math.PI;
  for (let s = 0; s < 14; s += DT) isle.tick();
  assert.equal(mate.act, 'fish');
  assert.ok(isle.apart > 1 && isle.apart < 5);
  for (const yaw of [Math.PI / 2, -Math.PI / 2]) {
    you.body.yaw = yaw;
    for (let s = 0; s < 6; s += DT) isle.tick({ ...still, forward: 1 });
    you.body.yaw = Math.PI;
    for (let s = 0; s < 16; s += DT) isle.tick();
    assert.ok(isle.apart < 9, `${isle.apart.toFixed(1)} m behind`);
  }
  isle.waters = null;
  for (let s = 0; s < 3; s += DT) isle.tick();
  assert.notEqual(mate.act, 'fish');
});

test('asked to stay, she goes on building while you are far away', () => {
  const isle = new Isle(79, 631, { ...newHomestead(), axe: true, homes: plot(70, 622, 0.35, 1) }, { ...newCrew(), met: true, order: 'stay', x: 78, z: 632, y: null });
  isle.crew.you.body.put(-300, height(-300, 480), 480);
  for (let s = 0; s < 600; s += DT) isle.tick();
  assert.ok(isle.stead.homes[0]!.built > 4, `${isle.stead.homes[0]!.built} pieces`);
});

test('pegs that nobody has begun on do not keep her from fishing, and B takes them up', () => {
  const isle = new Isle(30, 672, { ...newHomestead(), axe: true, stores: { wood: 60, vine: 0, rope: 9 }, homes: plot(70, 622, 0.35, 0) });
  isle.waters = () => true;
  for (let s = 0; s < 12; s += DT) isle.tick();
  assert.equal(isle.crew.mate.act, 'fish');
  isle.stead.peg();
  isle.stead.peg();
  assert.equal(isle.stead.pegging, null);
  assert.equal(isle.stead.homes.length, 0);
});

const planted = (x: number, z: number, kind: 'garden' | 'byre', turn = 0.35): HomesteadState => ({
  ...newHomestead(), axe: true, works: [{ x, z, y: survey(open, x, z, turn, [], kind).y, turn, built: 4, kind }],
});

test('while you stand in the garden the seed is yours to choose, and she waters what you sow', () => {
  const isle = new Isle(61, 640, planted(61, 640, 'garden'));
  const beds = isle.stead.farm.bedsOf(isle.stead.works[0]!);
  for (let q = 0; q < 20; q += DT) isle.tick();
  assert.ok(beds.every((b) => !b.crop), 'she sowed before you could');
  // You sow one, and she looks after it and leaves the others a while longer.
  const last = beds[7]!;
  const { x, z } = outward(isle.stead.works[0]!, BEDS.garden[7]!.x, BEDS.garden[7]!.z);
  const sow = isle.stead.farm.deeds(x, z).filter((d) => /sow/.test(d.label)).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0]!;
  for (let i = 0; i < 30 && !last.crop; i++) {
    sow.act(DT);
    isle.stead.step(DT, isle.hours, [isle.crew.you.body]);
  }
  assert.ok(last.crop);
  const at = outward(isle.stead.works[0]!, BEDS.garden[0]!.x, BEDS.garden[0]!.z);
  isle.crew.you.body.put(at.x, height(at.x, at.z), at.z);
  for (let q = 0; q < 20; q += DT) isle.tick();
  assert.ok(last.wet > 0, 'nobody watered it');
  assert.equal(beds.filter((b) => b.crop).length, 1);
  // With nothing more from you she gets on with it.
  for (let q = 0; q < 60; q += DT) isle.tick();
  assert.ok(beds.filter((b) => b.crop).length > 4);
});

test('nobody walks through the cow, and she milks her all the same', () => {
  const isle = new Isle(61, 640, planted(61, 640, 'byre'));
  const { farm } = isle.stead;
  let nearest = Infinity;
  for (let q = 0; q < 240; q += DT) {
    const you = isle.crew.you.body;
    const cow = farm.beasts.find((b) => b.kind === 'cow');
    if (cow) {
      you.yaw = Math.atan2(-(cow.x - you.x), -(cow.z - you.z));
      for (const p of [you, isle.crew.mate.body]) nearest = Math.min(nearest, Math.hypot(p.x - cow.x, p.z - cow.z));
    }
    // You push at her for a while, and then step back.
    isle.tick({ ...still, forward: q < 30 ? 1 : q < 33 ? -1 : 0 });
  }
  assert.ok(nearest > 0.5, `${nearest}`);
  assert.equal(farm.larder.milk, 3);
});

test('she walks round you, never into your face', () => {
  let nearest = Infinity;
  for (const [x, z] of [[61, 640], [30, 660], [70, 622]] as const) {
    const isle = new Isle(x, z);
    const you = isle.crew.you.body;
    const { crew } = isle;
    crew.order = 'stay';
    // Something to fetch on the far side of you.
    const a = crew.mate.body;
    a.put(x + 7, height(x + 7, z), z);
    const pile = { x: x - 7, z, logs: 4 };
    isle.stead.woods.piles.push(pile as never);
    crew.job = { kind: 'haul', pile: pile as never };
    for (let q = 0; q < 12; q += DT) {
      isle.tick();
      nearest = Math.min(nearest, Math.hypot(a.x - you.x, a.z - you.z));
    }
    assert.ok(a.x < x, 'she never got past');
  }
  assert.ok(nearest > 0.6, `${nearest}`);
});

test('small talk that has waited too long is never said', () => {
  const isle = new Isle(61, 640);
  isle.crew.tell.push({ text: 'old news', at: 0 }, { text: 'kept', keep: true });
  for (let q = 0; q < 8; q += DT) isle.crew.step(DT, { hours: 9, water: () => -Infinity, seat: null });
  assert.deepEqual(isle.crew.tell.filter((t) => t.text === 'old news' || t.text === 'kept').map((t) => t.text), ['kept']);
});

test('asking her to wait takes a look at her, however near she stands', () => {
  const isle = new Isle(61, 640);
  const { you, mate } = isle.crew;
  const [x, y, z] = [you.body.x, you.body.y, you.body.z];
  mate.body.put(x + 1, y, z);
  const eye = { x, y: y + 1.68, z };
  const offered = (look: { x: number; y: number; z: number }): string | undefined => pickDeed(isle.crew.deeds(), eye, look, height)?.id;
  assert.equal(offered({ x: 0, y: 0, z: -1 }), undefined);
  assert.equal(offered({ x: 0.93, y: -0.36, z: 0 }), 'mate');
});

test('wherever you stand she gets past: in a gate, on her spot, and on the way to the fire', () => {
  for (const kind of ['garden', 'byre'] as const) for (const off of [1.2, 0, -0.75]) {
    const isle = new Isle(61, 640, planted(61, 640, kind));
    const h = isle.stead.works[0]!;
    const { gate, d } = PLANS[kind];
    const [you, out] = [outward(h, gate.x, d + off), outward(h, gate.x + 0.3, d + 4)];
    isle.crew.you.body.put(you.x, height(you.x, you.z), you.z);
    isle.crew.mate.body.put(out.x, height(out.x, out.z), out.z);
    isle.crew.order = 'stay';
    let q = 0;
    for (; q < 60 && !within(h, isle.crew.mate.body.x, isle.crew.mate.body.z, -0.3); q += DT) isle.tick();
    assert.ok(q < 60, `${kind}, ${off} m from the gate`);
  }
  for (const [x, z] of [[1.5, 3.4], [1.5, 3.05]] as const) {
    const homes = plot(70, 622, 0.35, 1);
    const at = outward(homes[0]!, x, z);
    const isle = new Isle(at.x, at.z, { ...newHomestead(), axe: true, homes, stores: { wood: 99, vine: 0, rope: 20 } });
    for (let q = 0; q < 200 && isle.stead.homes[0]!.built < DONE - 1; q += DT) isle.tick();
    assert.equal(isle.stead.homes[0]!.built, DONE - 1, `you at ${x}, ${z}`);
  }
  const homes = plot(70, 622, 0.35, DONE);
  const home = homes[0]!;
  const at = outward(home, 2.1, 1.5);
  const isle = new Isle(at.x, at.z, { ...newHomestead(), homes });
  isle.crew.you.body.put(at.x, home.y, at.z);
  let sat = 0;
  for (let q = 0; q < 40; q += DT) {
    isle.tick();
    if (isle.crew.mate.act === 'sit') sat += DT;
  }
  assert.ok(sat > 15, `she sat for ${sat.toFixed(0)} s`);
});

test('a bed that you have picked is yours to sow again', () => {
  const isle = new Isle(61, 640, planted(61, 640, 'garden'));
  const h = isle.stead.works[0]!;
  const beds = isle.stead.farm.bedsOf(h);
  for (let q = 0; q < 90; q += DT) isle.tick();
  beds.forEach((b) => Object.assign(b, { crop: 'carrot', grown: 0.2, wet: 12 }));
  beds[7]!.grown = 1;
  const { x, z } = outward(h, BEDS.garden[7]!.x, BEDS.garden[7]!.z);
  const pick = isle.stead.farm.deeds(x, z).find((d) => /pick/.test(d.label))!;
  for (let i = 0; i < 60 && beds[7]!.crop; i++) {
    pick.act(DT);
    isle.stead.step(DT, isle.hours, [isle.crew.you.body]);
  }
  assert.equal(beds[7]!.crop, null);
  for (let q = 0; q < 20; q += DT) isle.tick();
  assert.equal(beds[7]!.crop, null);
});

test('the cow does not walk into people who stand still', () => {
  const isle = new Isle(61, 640, planted(61, 640, 'byre'));
  isle.crew.order = 'stay';
  let moved = 0;
  const you = isle.crew.you.body;
  for (let q = 0; q < 400; q += DT) {
    const { x, z } = you;
    isle.tick();
    moved += Math.hypot(you.x - x, you.z - z);
  }
  assert.ok(moved < 1, `she moved you ${moved.toFixed(1)} m`);
});

test('she goes to bed when you do, unless she waits somewhere else', () => {
  const homes = plot(70, 622, 0.35, DONE);
  const home = homes[0]!;
  const at = outward(home, -0.7, 0.6);
  const isle = new Isle(at.x, at.z, { ...newHomestead(), homes });
  const { crew } = isle;
  const h = isle.stead.homes[0]!;
  assert.ok(crew.retires(h));
  crew.order = 'stay';
  crew.mate.body.put(h.x + 30, height(h.x + 30, h.z), h.z);
  assert.ok(!crew.retires(h));
  // Asked to wait in the house, she still does not sit up all night.
  const stool = outward(h, 1.2, 0.75);
  crew.mate.body.put(stool.x, h.y, stool.z);
  assert.ok(crew.retires(h));
  crew.met = false;
  assert.ok(!crew.retires(h));
  assert.ok(!crew.retires(null));
});
