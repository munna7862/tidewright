import assert from 'node:assert/strict';
import { test } from 'node:test';
import { heavens, DAY_SECONDS } from '../src/game/clock.ts';
import { BERTHS, HALF, JETTY, LIGHT as TOWER_AT, LOCK, MERROW, MILL, PATHS, CAUSEWAY, THING_SPOTS, WHEEL_SPOTS } from '../src/world/layout.ts';
import { dialSolids } from '../src/game/dial.ts';
import type { Waters } from '../src/game/boat.ts';
import { lightSolids, TOWER } from '../src/game/light.ts';
import { ADRIFT, canalWater, lockSolids, walkAlong } from '../src/game/lock.ts';
import { millSolids } from '../src/game/mill.ts';
import { Player } from '../src/game/player.ts';
import { pickDeed, Story, type Deed } from '../src/game/story.ts';
import { Mood } from '../src/game/weather.ts';
import { makeLandmarks } from '../src/gfx/landmarks.ts';
import { resample, type Pt } from '../src/core/spline.ts';
import { scatter, Solids } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';
import { freshWaterAt } from '../src/world/waterways.ts';

const DT = 1 / 30;
const still = { forward: 0, side: 0, run: false, jump: false };

/** Someone who plays the game with nothing but legs, eyes and one key. */
class Walker {
  readonly ground = new Ground(buildTerrain());
  readonly solids = new Solids(scatter(this.ground).solids);
  readonly story = new Story(null);
  readonly player: Player;
  readonly mood: Mood;
  hours = 8.4;
  time = 0;
  swam = 0;
  readonly heard: string[] = [];
  readonly log: string[] = [];

  constructor() {
    makeLandmarks(this.ground, this.solids);
    millSolids(this.solids);
    lightSolids(this.solids);
    lockSolids(this.solids, this.story.lock);
    dialSolids(this.solids, this.ground.height(MERROW.x, MERROW.z));
    this.mood = new Mood(this.hours);
    this.player = new Player({
      height: (x, z, y) => Math.max(this.ground.height(x, z), this.solids.floor(x, z, y)),
      made: (x, z, y) => this.solids.floor(x, z, y) > this.ground.height(x, z),
      water: (x, z) => {
        const canal = canalWater(this.story.lock, x, z);
        if (canal > -Infinity) return canal;
        const y = this.ground.height(x, z);
        const fresh = freshWaterAt(this.ground, x, z, this.sea);
        return Math.max(fresh > y ? fresh : -Infinity, y < 2.5 ? this.sea : -Infinity);
      },
      push: (x, z, y, r) => this.solids.push(x, z, y, r),
    }, 40, 672, 0.62);
  }

  get sea(): number {
    return heavens(this.hours).sea;
  }

  tick(steer = still): void {
    this.time += DT;
    this.hours += (DT * 24) / DAY_SECONDS;
    this.mood.step(DT, this.hours);
    const p = this.player;
    p.step(DT, steer);
    if (p.swimming) this.swam += DT;
    this.story.step(DT, p.x, p.z, this.mood.air.wind, this.mood.angle + Math.PI, this.sea);
    if (this.story.lift) {
      p.put(this.story.lift.x, this.story.lift.y, this.story.lift.z);
      this.story.lift = null;
    }
    for (const t of this.story.tell.splice(0)) this.heard.push(t.text);
  }

  wait(seconds: number): void {
    for (let t = 0; t < seconds; t += DT) this.tick();
  }

  /** Walks through each spot in turn, stepping round whatever stands in the way. */
  go(spots: readonly Pt[], run = true, near = 1): void {
    const p = this.player;
    for (const [x, z] of spots) {
      let best = Infinity;
      let since = 0;
      let round = 0;
      for (let t = 0; ; t += DT) {
        const d = Math.hypot(x - p.x, z - p.z);
        if (d < near) break;
        if (d < best - 0.3) [best, since] = [d, 0];
        since += DT;
        // Something is in the way: go round it, one side and then the other.
        if (since > 1) [round, since, best] = [round > 0 ? -1.4 : 1.4, 0, d];
        else if (since > 0.6) round = 0;
        assert.ok(t < 240, `stuck at ${p.x.toFixed(1)},${p.z.toFixed(1)},${p.y.toFixed(1)} on the way to ${x},${z}`);
        p.yaw = Math.atan2(-(x - p.x), -(z - p.z)) + round;
        this.tick({ forward: 1, side: 0, run: run && d > 3, jump: false });
      }
    }
  }

  /** Looks at a deed from where the feet are, and does it if that is what the prompt would offer. */
  do(id: string, seconds = 0): void {
    const p = this.player;
    const look = (): { deed: Deed; seen: boolean; far: number } | null => {
      const deeds = this.story.deeds();
      const deed = deeds.find((d) => d.id === id);
      if (!deed) return null;
      const y = Number.isNaN(deed.y) ? this.ground.height(deed.x, deed.z) + 0.4 : deed.y;
      const [dx, dy, dz] = [deed.x - p.x, y - p.eye, deed.z - p.z];
      const long = Math.hypot(dx, dy, dz) || 1;
      p.yaw = Math.atan2(-dx, -dz);
      const to = { x: dx / long, y: dy / long, z: dz / long };
      return { deed, far: long, seen: pickDeed(deeds, { x: p.x, y: p.eye, z: p.z }, to, (a, b) => this.ground.height(a, b))?.id === id };
    };
    // Steps closer until the prompt comes up.
    for (let t = 0; t < 2.5; t += DT) {
      const found = look();
      if (!found || found.seen) break;
      this.tick({ ...still, forward: 1 });
    }
    for (let t = 0; t < Math.max(seconds, DT); t += DT) {
      const found = look();
      if (!found && seconds > 0) return;
      // What you hold may move away, so keep up with it.
      if (t > 0 && found && !found.seen && found.far < 6) {
        this.tick({ ...still, forward: 1 });
        continue;
      }
      assert.ok(found?.seen, `no ${id} offered at ${p.x.toFixed(1)},${p.z.toFixed(1)},${p.y.toFixed(1)}; it is ${found?.far.toFixed(1)} m off`);
      const line = found.deed.label;
      if (t === 0 && !this.log.at(-1)?.endsWith(line)) this.log.push(`${this.minutes} ${line}`);
      found.deed.act(DT);
      this.tick();
    }
  }

  get minutes(): string {
    return `${(this.time / 60).toFixed(1)} min`;
  }
}

const back = (path: readonly Pt[]): Pt[] => path.slice().reverse();

test('the whole game can be played on foot from the first beach to the last machine', () => {
  const w = new Walker();
  const { story } = w;
  const [toMill, toQuay, bridge, up, moor, summit, toCauseway, toLight] = PATHS.map((path) => resample(path, 6));
  const quayFrom = toQuay!.findIndex(([x]) => x > 485);

  const hold = (teeth: number): void => {
    for (let i = 0; i < 3 && story.inHand !== teeth; i++) story.hand++;
    assert.equal(story.inHand, teeth);
  };

  // The mill. Its hint is on the beam, one wheel is at your feet, and one is a long walk away.
  w.go([[46.5, 669.2]]);
  w.do('wheel-32');
  w.go(toMill!.slice(1));
  const door: Pt = [MILL.x + Math.cos(MILL.door) * 6, MILL.z + Math.sin(MILL.door) * 6];
  const sill: Pt = [MILL.x + Math.cos(MILL.door) * 2.4, MILL.z + Math.sin(MILL.door) * 2.4];
  w.go([door, sill], false, 0.6);
  w.do('wheel-28');
  w.go([door], false);
  w.go(moor!.slice(1));
  w.go([[WHEEL_SPOTS[18]!.x + 1.9, WHEEL_SPOTS[18]!.z + 0.4]]);
  w.do('wheel-18');
  w.go(back(moor!));
  w.go([door, sill], false, 0.6);
  hold(32);
  w.go([[MILL.x + 1, MILL.z + 0.6]], false, 0.5);
  w.do('wallower');
  hold(18);
  w.go([[MILL.x - 0.8, MILL.z + 0.9]], false, 0.6);
  w.do('nut');
  assert.ok(story.mill.state.nut === 18 && story.mill.state.wallower === 32);
  w.go([sill, door], false, 0.6);
  // Round to the tail pole to face the wind, then to the front for the cloths.
  const round = (angle: number, far = 9.5): void => {
    const p = w.player;
    let a = Math.atan2(p.z - MILL.z, p.x - MILL.x);
    const turn = Math.atan2(Math.sin(angle - a), Math.cos(angle - a));
    const n = Math.max(1, Math.ceil(Math.abs(turn) / 0.4));
    for (let i = 1; i <= n; i++) w.go([[MILL.x + Math.cos(a + (turn * i) / n) * far, MILL.z + Math.sin(a + (turn * i) / n) * far]], false, 1);
    a = angle;
  };
  round(story.mill.state.cap + Math.PI);
  for (let i = 0; i < 40 && story.mill.facing(w.mood.angle + Math.PI) < 0.98; i++) {
    round(story.mill.state.cap + Math.PI);
    w.do('tail', 1.5);
  }
  round(story.mill.state.cap, 7);
  w.do('cloths');
  round(MILL.door, 7);
  w.go([sill], false, 0.6);
  w.do('brake');
  for (let i = 0; i < 90 && !story.mill.state.mended; i++) w.wait(5);
  assert.ok(story.mill.state.mended, `the mill waits: ${story.aim}`);
  w.log.push(`${w.minutes} MILL`);

  // The quay: oil from the pier, and a look at the lock.
  w.go([door]);
  w.go(back(toMill!));
  w.go(toQuay!.slice(1, quayFrom));
  w.go([[552, 478], [563, 469.7], [604.5, 469.7]]);
  w.do('oil');
  w.go([[563, 469.7], [552, 478], [516, 462]]);
  w.go(toQuay!.slice(-3));
  w.go([[525.75, 436]]);
  w.go(bridge!);
  assert.match(story.aims.join(' '), /top of Old Skerrow/);

  // Up the river to the tarn for the glass, and on to the summit for the windlass.
  w.go(up!.slice(1));
  w.go([[THING_SPOTS.panel.x - 1, THING_SPOTS.panel.z - 1.6]]);
  w.do('panel');
  w.go(summit!);
  w.go([[THING_SPOTS.windlass.x - 1.6, THING_SPOTS.windlass.z + 0.6]]);
  w.do('windlass');
  w.go(back(summit!));
  w.go(back(up!));
  w.go(back(bridge!));

  // The lock, from the towpath on its south side.
  w.go([[525.75, 436], [525.75, 448.5], [517, 448], [511, 442]]);
  const side = LOCK.z + LOCK.half;
  w.go([[LOCK.upperGate + 3, side + 1.6]], false, 0.5);
  w.do('sluice-upper');
  w.wait(18);
  w.go([[LOCK.upperGate + 1.2, side + 4.6]], false, 0.6);
  w.do('gate-upper', 6);
  assert.equal(story.lock.state.upperGate, 1);
  const haul = (to: number): void => {
    for (let t = 0; t < 120 && story.lock.state.barge < to; t += 1) {
      const bow = story.lock.state.barge + 4.25;
      w.go([[bow, bow < 490 ? LOCK.z + 7.4 : side + 1.4 + 7.8 * Math.max(0, Math.min(1, (bow - 509) / 7))]], false, 1.2);
      w.do('haul', 1);
    }
    assert.ok(story.lock.state.barge >= to, `the barge stops at ${story.lock.state.barge.toFixed(1)}`);
  };
  haul(505.5);
  w.wait(2);
  w.go([[LOCK.upperGate + 1.2, side + 4.6]], false, 0.6);
  w.do('gate-upper', 6);
  assert.equal(story.lock.state.upperGate, 0);
  w.go([[LOCK.upperGate + 3, side + 1.6]], false, 0.5);
  w.do('sluice-upper');
  w.go([[LOCK.lowerGate - 2.4, side + 1.6]], false, 0.5);
  w.do('sluice-lower');
  w.wait(18);
  w.go([[LOCK.lowerGate + 1.4, side + 4.4]], false, 0.6);
  w.do('gate-lower', 6);
  assert.equal(story.lock.state.lowerGate, 1);
  haul(520);
  haul(548);
  w.wait(80);
  assert.ok(story.lock.state.mended);
  w.log.push(`${w.minutes} LOCK`);

  // The light, when the tide lets you.
  w.go([[549, 446], [533, 445.6], [531, 456], [520, 464], [492, 478]]);
  w.go(toCauseway!.slice(1));
  for (let i = 0; i < 800 && w.sea > -0.5; i++) w.wait(1);
  w.go(resample(CAUSEWAY.points, 6).slice(1));
  w.go(toLight!.slice(1));
  const [cx, cz] = [TOWER_AT.x, TOWER_AT.z];
  const ring = (a: number, r: number): Pt => [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
  w.go([ring(TOWER.door, 5.4), ring(TOWER.door, 2.2)], false, 0.5);
  const top = TOWER_AT.y + TOWER.deck;
  // Up the stair, always a little further round the shaft.
  let a = TOWER.door;
  for (let i = 0; i < 400 && w.player.y < top - 0.05; i++) {
    a = Math.atan2(w.player.z - cz, w.player.x - cx) + 0.5;
    w.go([ring(a, 1.55)], false, 0.3);
  }
  assert.ok(w.player.y > top - 0.1, `only ${w.player.y.toFixed(1)} m up`);
  for (const id of ['fit-panel', 'lamp', 'lamp', 'crank', 'governor'] as const) {
    const deed = story.deeds().find((d) => d.id === id)!;
    const from = Math.atan2(deed.z - cz, deed.x - cx);
    for (let k = 0; k < 14; k++) {
      const here = Math.atan2(w.player.z - cz, w.player.x - cx);
      const left = Math.atan2(Math.sin(from - here), Math.cos(from - here));
      if (Math.abs(left) < 0.3) break;
      w.go([ring(here + Math.max(-0.4, Math.min(0.4, left)), 1.6)], false, 0.3);
    }
    w.do(id, id === 'crank' ? 5 : 0);
  }
  for (let i = 0; i < 6 && !story.light.state.mended; i++) {
    w.wait(16);
    if (!story.light.state.mended) w.do('governor');
  }
  assert.ok(story.light.state.mended, 'one flash every ten seconds');
  w.log.push(`${w.minutes} LIGHT, swam ${w.swam.toFixed(0)} s`);
  assert.match(story.aims.join(' '), /all of Skerrow is awake/);
  w.wait(12);
  assert.equal(w.heard.filter((t) => /you woke it/.test(t)).length, 1, 'the ending is spoken once');
  assert.ok(!story.deeds().some((d) => d.id === 'governor'), 'and the governor is left alone');
  if (process.env.TALK) console.log(w.log.join('\n'), '\n' + w.heard.join('\n'));
});

test('whoever hauls the barge without looking stays dry', () => {
  const w = new Walker();
  const { lock } = w.story;
  const p = w.player;
  const floor = (x: number, z: number, y: number): number => Math.max(w.ground.height(x, z), w.solids.floor(x, z, y));
  for (const hours of [8.4, 12, 18.4]) {
    for (const [x, z] of [[472, 443.5], [505, 439.3], [505, 441.5], [505, 443], [542, 444], [542, 446]] as const) {
      w.hours = hours;
      Object.assign(lock.state, { windlass: true, upperGate: 1, lowerGate: x > 500 ? 1 : 0, level: x > 500 ? w.sea : LOCK.pool.level, barge: x < 500 ? 469 : x - 2, mended: false });
      p.put(x, floor(x, z, 99), z);
      w.wait(0.5);
      w.swam = 0;
      const top = p.y;
      let held = true;
      for (let i = 0; i < 2400; i++) {
        const deed = w.story.deeds().find((d) => d.id === 'haul');
        held &&= !!deed && Math.hypot(deed.x - p.x, deed.z - p.z) < deed.near;
        const before = lock.float().x;
        if (held) deed!.act(DT);
        w.tick();
        if (held && lock.state.barge < ADRIFT) walkAlong(p, lock.float().x - before, floor, (a, b, c, r) => w.solids.push(a, b, c, r), w.sea);
      }
      assert.equal(w.swam, 0, `from ${x},${z} at ${hours} to ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
      assert.ok(p.y > top - 3, `fell from ${x},${z}`);
      if (x < 500) assert.ok(p.x > 490, 'and goes a good way with it');
    }
  }
});

test('you can sail to Merrow Rock, set the dial by the staff, and sail home', () => {
  const w = new Walker();
  const { story, player: p } = w;
  const { boat } = story;
  const waters = (): Waters => ({
    sea: w.sea, water: () => w.sea, ground: (x, z) => (Math.max(Math.abs(x), Math.abs(z)) < HALF ? w.ground.height(x, z) : -30),
    push: (x, z, y, r) => w.solids.push(x, z, y, r), wind: { angle: w.mood.angle, force: w.mood.air.wind },
  });
  const sail = (x: number, z: number, near: number): void => {
    const b = boat.state;
    for (let t = 0; Math.hypot(x - b.x, z - b.z) > near; t += DT) {
      assert.ok(t < 420, `she lies at ${b.x.toFixed(0)},${b.z.toFixed(0)} on the way to ${x},${z}`);
      // Once she touches the beach you can step off.
      if (near > 20 && boat.speed < 2 && boat.ashore(waters(), floor)) return;
      const off = Math.atan2(z - b.z, x - b.x) - b.turn;
      boat.step(DT, { ...still, forward: 1, side: Math.max(-1, Math.min(1, 2 * Math.atan2(Math.sin(off), Math.cos(off)))) }, waters());
      const seat = boat.seat();
      [p.x, p.y, p.z, p.vx, p.vy, p.vz] = [seat.x, seat.y, seat.z, 0, 0, 0];
      w.time += DT;
      w.hours += (DT * 24) / DAY_SECONDS;
      w.mood.step(DT, w.hours);
      story.step(DT, p.x, p.z, w.mood.air.wind, w.mood.angle + Math.PI, w.sea);
    }
  };
  const floor = (x: number, z: number): number => Math.max(w.ground.height(x, z), w.solids.floor(x, z, 99));
  const ashore = (): void => {
    const spot = boat.ashore(waters(), floor);
    assert.ok(spot, `nowhere to step from ${boat.state.x.toFixed(1)},${boat.state.z.toFixed(1)}`);
    boat.leave();
    p.put(spot.x, spot.y, spot.z);
  };
  const board = (): void => {
    boat.ride(0, waters());
    w.go([[boat.state.x, boat.state.z]], false, 3);
    w.do('board');
    assert.ok(boat.state.aboard);
  };
  boat.ride(0, waters());
  w.go([[JETTY.x0 + 1, JETTY.z0 - 1], [JETTY.x0 + 1, 718]]);
  board();
  sail(130, 760, 12);
  sail(MERROW.x, MERROW.z - 60, 8);
  sail(MERROW.x, MERROW.z, 30);
  ashore();
  assert.ok(story.places.has('merrow'));
  w.go([[MERROW.staff.x + 3, MERROW.staff.z + 13]]);
  w.do('staff');
  // The staff is read once, and the hand is set to that, as you would.
  const [, sign, metres] = /stands at (?:(minus|plus) )?([\d.]+|nought)/.exec(w.heard.join(' '))!;
  const read = metres === 'nought' ? 0 : Number(metres) * (sign === 'minus' ? -1 : 1);
  w.go([[MERROW.x, MERROW.z - 3.6]], false, 0.6);
  for (let t = 0; t < 12 && Math.abs(story.dial.state.hand - read) > 0.05; t += DT) w.do('dial');
  w.do('clutch');
  assert.ok(story.dial.state.mended);
  board();
  for (let i = 0; i < 300; i++) boat.step(DT, { ...still, forward: -1 }, waters());
  sail(130, 760, 12);
  sail(JETTY.x1, BERTHS[0].z, 3.4);
  ashore();
  assert.ok(Math.abs(p.y - JETTY.y) < 0.1, 'back on the stage');
  if (process.env.TALK) console.log(w.log.join('\n'), w.minutes);
});

test('every footpath can be walked both ways', () => {
  const w = new Walker();
  // Low water, so that the causeway is dry.
  while (w.sea > -0.6) w.hours += 0.1;
  const { hours } = w;
  for (const path of [...PATHS, CAUSEWAY.points]) {
    for (const line of [resample(path, 5), back(resample(path, 5))]) {
      w.hours = hours;
      const [x, z] = line[0]!;
      w.player.put(x, w.ground.height(x, z), z);
      w.swam = 0;
      w.go(line);
      assert.ok(w.swam === 0, `a swim on the path from ${x},${z}`);
    }
  }
});
