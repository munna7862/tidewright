import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Boat, drive, HULL, newBoat, type Waters } from '../src/game/boat.ts';
import { lockSolids, MOORED, newLock, Lock } from '../src/game/lock.ts';
import { readSave } from '../src/game/save.ts';
import { pickDeed, Story } from '../src/game/story.ts';
import { makeLandmarks } from '../src/gfx/landmarks.ts';
import { BERTHS, HALF, JETTY, LIGHT, MERROW, QUAY } from '../src/world/layout.ts';
import { scatter, Solids } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';

const ground = new Ground(buildTerrain());
const solids = new Solids(scatter(ground).solids);
makeLandmarks(ground, solids);
lockSolids(solids, new Lock(newLock()));
const DT = 1 / 30;
const land = (x: number, z: number): number => (Math.max(Math.abs(x), Math.abs(z)) < HALF ? ground.height(x, z) : -30);
const waters = (sea: number, angle = 0, force = 0.5): Waters => ({
  sea, water: (x, z) => sea + 0.12 * Math.sin(x * 0.4 + z * 0.3), ground: land,
  push: (x, z, y, r) => solids.push(x, z, y, r), wind: { angle, force },
});
const floor = (x: number, z: number): number => Math.max(land(x, z), solids.floor(x, z, 99));
const steer = (forward: number, side = 0): { forward: number; side: number; run: boolean; jump: boolean } => ({ forward, side, run: false, jump: false });
const taken = (): Boat => {
  const b = new Boat();
  b.state.aboard = true;
  return b;
};

test('a sail does nothing dead into the wind, and most with the wind on the side', () => {
  assert.equal(drive(0), 0);
  assert.ok(drive(1.7) > 0.95 && drive(-1.7) > 0.95);
  assert.ok(drive(Math.PI) > 0.6 && drive(Math.PI) < drive(1.7));
  const run = (turn: number, force: number): number => {
    const b = taken();
    Object.assign(b.state, { x: 0, z: 1100, turn });
    for (let i = 0; i < 300; i++) b.step(DT, steer(1), waters(0, 0, force));
    return b.speed;
  };
  const [into, across, gale] = [run(Math.PI, 0.6), run(Math.PI / 2, 0.6), run(Math.PI / 2, 1)];
  assert.ok(into > 2.5 && into < 3.3, `the oars still move her: ${into}`);
  assert.ok(across > 5 && gale > across && gale < 10, `${across} ${gale}`);
});

test('she leans away from the wind, and the boom hangs on the same side', () => {
  const b = taken();
  // Heading south with the wind blowing to the east: it comes over her starboard side.
  Object.assign(b.state, { x: 0, z: 1100, turn: Math.PI / 2 });
  for (let i = 0; i < 200; i++) b.step(DT, steer(1), { ...waters(0, 0, 0.8), water: () => 0 });
  assert.ok(b.roll < -0.05 && b.boom < -0.3, `${b.roll} ${b.boom}`);
  const seat = b.seat();
  assert.ok(seat.z < b.state.z, 'you sit in the stern');
});

test('she floats at both berths at any tide, clear of the piles', () => {
  for (const berth of BERTHS) {
    for (const sea of [-1.02, 0, 1.02]) assert.ok(new Boat().room(waters(sea), berth.x, berth.z, berth.turn) > 0, `${berth.id} at ${sea}: ${new Boat().room(waters(sea), berth.x, berth.z, berth.turn)}`);
  }
});

test('whatever you do at the tiller, she never climbs the land and never sticks fast', () => {
  let seed = 7;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let trip = 0; trip < 24; trip++) {
    const b = taken();
    const w = waters(-1 + 2 * rnd(), rnd() * 6.28, 0.2 + 0.8 * rnd());
    if (trip % 2) Object.assign(b.state, { x: BERTHS[1].x, z: BERTHS[1].z, turn: 0 });
    for (let leg = 0; leg < 40; leg++) {
      const helm = steer(rnd() < 0.85 ? 1 : -1, Math.round(rnd() * 2 - 1) * rnd());
      for (let i = 0; i < 90; i++) {
        b.step(DT, helm, w);
        assert.ok(b.room(w, b.state.x, b.state.z, b.state.turn) > -0.001, `aground at ${b.state.x.toFixed(1)},${b.state.z.toFixed(1)}`);
      }
      assert.ok(Math.abs(b.state.x) < HALF - 40 && Math.abs(b.state.z) < HALF - 40);
    }
    // Wherever that left her, backing and turning gets her away.
    const from = { ...b.state };
    let far = 0;
    for (let k = 0; k < 16 && far < 6; k++) {
      for (let i = 0; i < 150; i++) b.step(DT, steer(k % 2 ? 1 : -1, [0, 0, 1, 1, -1, -1, 1, -1][k % 8]!), w);
      far = Math.max(far, Math.hypot(b.state.x - from.x, b.state.z - from.z));
    }
    assert.ok(far >= 6, `stuck at ${from.x.toFixed(1)},${from.z.toFixed(1)}: only ${far.toFixed(1)} m`);
  }
});

test('stages, piers and barges stop her at every tide', () => {
  const moored = new Solids();
  const lock = new Lock({ ...newLock(), windlass: true, barge: MOORED, mended: true });
  lockSolids(moored, lock);
  for (const sea of [-1, -0.4, 0, 0.5, 1.02]) {
    lock.step(DT, sea);
    const w = waters(sea);
    const b = taken();
    Object.assign(b.state, { x: 75, z: 712, turn: Math.PI });
    for (let i = 0; i < 600; i++) b.step(DT, steer(1), w);
    assert.ok(b.state.x > JETTY.x1 + HULL.long / 2 - 0.3, `through the stage at ${sea}: ${b.state.x}`);
    const c = taken();
    Object.assign(c.state, { x: 580, z: lock.float().z, turn: Math.PI });
    const hard = { ...w, push: (x: number, z: number, y: number, r: number): [number, number] => moored.push(x, z, y, r) };
    for (let i = 0; i < 600; i++) c.step(DT, steer(1), hard);
    assert.ok(c.state.x > lock.float().x + 1.6 + HULL.long / 2 - 0.4, `through the barge at ${sea}: ${c.state.x} ${lock.float().x}`);
  }
});

test('she stays where you leave her, and knocks once when she hits', () => {
  const s = new Story(null);
  const b = s.boat;
  b.state.aboard = true;
  Object.assign(b.state, { x: 75, z: 712, turn: Math.PI });
  let knocks = 0;
  for (let i = 0; i < 600; i++) {
    b.step(DT, steer(1), waters(0));
    if (b.bump > 1.2) knocks++;
  }
  assert.ok(knocks >= 1 && knocks < 4, `${knocks} knocks`);
  Object.assign(b.state, { x: 75, z: 712 });
  b.speed = 2.5;
  b.leave();
  for (let i = 0; i < 300; i++) b.step(DT, steer(0), waters(0));
  assert.ok(Math.hypot(b.state.x - 75, b.state.z - 712) < 0.5);
  assert.ok(s.deeds().some((d) => d.id === 'bell-landing'), 'and the bell can call her from ten metres off');
});

test('a boat left dry by the tide can still be shoved off or called', () => {
  const b = taken();
  // Run her up the beach at high water, then let the tide go.
  Object.assign(b.state, { x: 20, z: 712, turn: -Math.PI / 2 });
  for (let i = 0; i < 400; i++) b.step(DT, steer(1), waters(1, 0, 0.6));
  const dry = waters(-0.6, 0, 0.6);
  assert.ok(b.room(dry, b.state.x, b.state.z, b.state.turn) < 0);
  for (let i = 0; i < 900; i++) b.step(DT, steer(-1), dry);
  assert.ok(b.room(dry, b.state.x, b.state.z, b.state.turn) >= 0, 'backed into the water');
  const s = new Story(null);
  Object.assign(s.boat.state, { x: 700, z: -700 });
  const bell = s.deeds().find((d) => d.id === 'bell-landing')!;
  bell.act(0);
  assert.equal(s.boat.state.x, BERTHS[0].x);
  assert.ok(!s.deeds().some((d) => d.id === 'bell-landing') && s.deeds().some((d) => d.id === 'bell-quay'));
});

test('wherever the tide strands her, she follows it out, and can be shoved back into the water', () => {
  let beached = 0;
  const lost: string[] = [];
  for (const [cx, cz, far] of [[0, 0, 1150], [MERROW.x, MERROW.z, 110]] as const) {
    for (let k = 0; k < 240; k++) {
      const a = (k / 240) * Math.PI * 2;
      const b = taken();
      Object.assign(b.state, { x: cx + Math.cos(a) * far, z: cz + Math.sin(a) * far, turn: a + Math.PI });
      const high = waters(0.9, 0, 0.5);
      for (let i = 0; i < 12000 && !(i > 60 && b.speed < 0.2); i++) b.step(DT, steer(1), high);
      if (b.room(high, b.state.x, b.state.z, b.state.turn) < 0) continue;
      const low = waters(-0.9, 0, 0.5);
      if (b.room(low, b.state.x, b.state.z, b.state.turn) >= 0) continue;
      beached++;
      const from = `${b.state.x.toFixed(0)},${b.state.z.toFixed(0)}`;
      const leave = k % 2 === 0;
      if (leave) b.leave();
      for (let i = 0; i < 5400 && b.room(low, b.state.x, b.state.z, b.state.turn) < 0; i++) b.step(DT, steer(leave ? 0 : -1), low);
      if (b.room(low, b.state.x, b.state.z, b.state.turn) < 0) lost.push(`${from} to ${b.state.x.toFixed(0)},${b.state.z.toFixed(0)}`);
    }
  }
  assert.ok(beached > 30, `${beached} beached`);
  assert.deepEqual(lost, []);
});

test('she is never shoved through the landing stage', () => {
  for (const sea of [-0.2, -0.6, -0.9]) {
    for (let k = 0; k < 90; k++) {
      const b = taken();
      Object.assign(b.state, { x: k % 2 ? 58.3 : 65.7, z: 688 + (k % 15) * 1.2, turn: k * 0.7 });
      const w = waters(sea);
      if (b.room(waters(0.95), b.state.x, b.state.z, b.state.turn) < 0) continue;
      const side = b.state.x < 62;
      b.leave();
      for (let i = 0; i < 3000; i++) b.step(DT, steer(0), w);
      assert.ok(b.state.x < 62 === side || b.state.z > JETTY.z1, `through it from ${k} at ${sea}`);
    }
  }
});

test('you can step on and off at the stage, the pier and the lighthouse rock', () => {
  for (const sea of [-1, 0, 1]) {
    const w = waters(sea);
    for (const [berth, top] of [[BERTHS[0], JETTY.y], [BERTHS[1], QUAY.y]] as const) {
      const s = new Story(null);
      s.boat.call(berth);
      s.boat.ride(0, w);
      const spot = s.boat.ashore(w, floor);
      assert.ok(spot && Math.abs(spot.y - top) < 0.1, `${berth.id} at ${sea}: ${JSON.stringify(spot)}`);
      const eye = { x: spot.x, y: spot.y + 1.68, z: spot.z };
      const board = s.deeds().find((d) => d.id === 'board')!;
      const [dx, dy, dz] = [board.x - eye.x, board.y - eye.y, board.z - eye.z];
      const long = Math.hypot(dx, dy, dz);
      assert.equal(pickDeed(s.deeds(), eye, { x: dx / long, y: dy / long, z: dz / long }, land)?.id, 'board', `${berth.id} at ${sea}`);
      board.act(0);
      assert.ok(s.boat.state.aboard && !s.deeds().some((d) => d.id === 'board'));
    }
  }
  const b = taken();
  Object.assign(b.state, { x: LIGHT.x - 95, z: LIGHT.z + 20, turn: 0 });
  for (let i = 0; i < 1500; i++) b.step(DT, steer(1), waters(0.2, 0, 0.5));
  const spot = b.ashore(waters(0.2), floor);
  assert.ok(spot, `no landing at ${b.state.x.toFixed(1)},${b.state.z.toFixed(1)}`);
});

test('the boat is kept in a saved game, and old games find her at the stage', () => {
  const s = new Story(null);
  const base = { version: 1, hours: 9, x: 1, y: 0, z: 2, yaw: 0, carried: [], taken: [], places: [], mill: s.mill.state, found: [], bag: [], light: s.light.state };
  assert.deepEqual(readSave(JSON.stringify(base))!.boat, newBoat());
  const boat = { x: 300, z: 900, turn: 1, aboard: true, known: true };
  assert.deepEqual(readSave(JSON.stringify({ ...base, boat }))!.boat, boat);
  assert.deepEqual(readSave(JSON.stringify({ ...base, boat: { x: 1e9, z: null, aboard: true } }))!.boat, newBoat());
});
