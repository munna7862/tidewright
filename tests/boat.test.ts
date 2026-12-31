import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Homestead, newHomestead } from '../src/game/homestead.ts';
import { plan, survey, whole, type Site } from '../src/game/homes.ts';
import { Boat, BUILT_BOATS, drive, HULL, MAKES, newBoat, type Waters } from '../src/game/boat.ts';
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

const plants = scatter(ground);
/** Beaches all round the island where a boat may be built. */
function slips(kind: (typeof BUILT_BOATS)[number]): Site[] {
  const h = new Homestead(plants, new Solids(plants.solids), newHomestead());
  h.survey((x, z) => ground.height(x, z), (x, z) => ground.mask(x, z, 0));
  const list: Site[] = [];
  for (let x = -900; x <= 900; x += 9) for (let z = -900; z <= 900; z += 9) {
    if (ground.height(x, z) < 0.9 || ground.height(x, z) > 7) continue;
    for (const turn of [0, 1.57]) {
      const s = survey(h.plot!, x, z, turn, [], kind);
      if (!s.why) list.push(s);
    }
  }
  return list;
}

test('there are beaches to build on, one of them at the bay, and every new boat gets down to the water and floats', (t) => {
  for (const kind of BUILT_BOATS) {
    const all = slips(kind);
    const near = all.filter((s) => Math.hypot(s.x - 50, s.z - 670) < 90);
    t.diagnostic(`${kind}: ${all.length} spots, ${near.length} by the bay`);
    assert.ok(all.length > 40 && near.length > 3);
    const some = all.filter((_, i) => i % Math.ceil(all.length / 40) === 0);
    for (const s of some) for (const sea of [kind === 'skiff' ? -1 : -0.6, 1]) {
      const b = new Boat({ x: s.x, z: s.z, turn: Math.atan2(-Math.cos(s.turn), -Math.sin(s.turn)), kind, aboard: false, known: true });
      const w = waters(sea);
      b.launching = true;
      let seconds = 0;
      for (; seconds < 150 && b.room(w, b.state.x, b.state.z, b.state.turn) < 0; seconds += DT) b.step(DT, steer(0), w);
      assert.ok(seconds < 150, `${kind} stuck on ${s.x},${s.z} at ${sea}`);
    }
  }
});

test('a boat that is finished leaves her plot, and nothing solid stays there', () => {
  const s = new Solids(new Float32Array(0));
  const h = new Homestead(plants, s, { ...newHomestead(), stores: { wood: 99, vine: 0, rope: 99 }, works: [{ x: 36, z: 670, y: 2.5, turn: 3.3, built: 0, kind: 'cutter' }] });
  const lot = h.works[0]!;
  for (let i = 1; i < whole(lot); i++) while (lot.built < i) h.build(lot, 0.5);
  assert.ok(Math.hypot(...((p) => [p[0] - 36, p[1] - 670] as const)(s.push(36, 670, 2.5, 0.3))) > 0.5, 'you can walk through her side');
  while (h.works.length) h.build(lot, 0.5);
  assert.deepEqual(s.push(36, 670, 2.5, 0.3), [36, 670]);
  assert.equal(h.launched.length, 1);
  assert.equal(h.launched[0]!.kind, 'cutter');
  assert.equal(h.stores.wood, 99 - plan({ kind: 'cutter' }).pieces.reduce((n, p) => n + p.wood, 0));
  // Her bow points away from the way in, which is the plot's front.
  const { turn } = h.launched[0]!;
  assert.ok(Math.hypot(Math.cos(turn) + Math.sin(3.3), Math.sin(turn) + Math.cos(3.3)) < 1e-6);
});

test('the bells bring any boat, each to a berth of her own where she floats at any tide and you can step on and off', () => {
  for (const berth of BERTHS) {
    const s = new Story(null);
    for (const kind of ['cutter', 'skiff', 'cutter', 'skiff', 'skiff'] as const) s.launch(kind, 400, 1000, 0);
    for (const b of s.boats) b.call(berth, s.boats);
    s.boats[1]!.call(berth, s.boats);
    s.boats.at(-1)!.call(berth, s.boats);
    for (const sea of [-1.02, 0, 1.02]) {
      const w = { ...waters(sea), others: s.boats };
      for (const [i, b] of s.boats.entries()) {
        const room = b.room(w, b.state.x, b.state.z, b.state.turn);
        assert.ok(room > 0, `${berth.id}, ${i} (${b.make.name}) at ${sea}: ${room.toFixed(2)} at ${b.state.x.toFixed(1)},${b.state.z.toFixed(1)}`);
      }
      s.boats.at(-1)!.ride(0, w);
      assert.ok(s.boats.at(-1)!.ashore(w, floor), `${berth.id}: no way off the one just called`);
    }
  }
});

test('the cutter is the fastest, the rowing boat turns best and needs no wind, and only she fits under the bridge', () => {
  const run = (kind: 'skiff' | 'cutter' | undefined, turn: number, force: number): Boat => {
    const b = new Boat({ x: 0, z: 1100, turn, aboard: true, known: true, ...(kind ? { kind } : {}) });
    for (let i = 0; i < 400; i++) b.step(DT, steer(1), waters(0, 0, force));
    return b;
  };
  const speeds = [run('cutter', 1.57, 0.6), run(undefined, 1.57, 0.6), run('skiff', 1.57, 0.6)].map((b) => b.speed);
  assert.ok(speeds[0]! > speeds[1]! * 1.3 && speeds[1]! > speeds[2]!, speeds.join(' '));
  assert.ok(run('skiff', Math.PI, 0.9).speed > run('cutter', Math.PI, 0.9).speed + 1.5);
  assert.ok(MAKES.skiff.helm > MAKES.dinghy.helm);
  const w = waters(0);
  const under = (kind: 'skiff' | 'cutter'): number => new Boat({ x: 540, z: 436, turn: Math.PI, aboard: true, known: true, kind }).room(w, 527, 435.5, Math.PI);
  assert.ok(under('cutter') < -2);
});

test('boats do not sail through each other, and all of them are kept in a saved game', () => {
  const s = new Story(null);
  s.launch('skiff', 20, 1000, 0);
  s.launch('cutter', 0, 1000, 0);
  s.boat.state.aboard = true;
  const w = { ...waters(0, -0.8, 0.8), others: s.boats };
  for (let i = 0; i < 400; i++) {
    s.boat.step(DT, steer(1), w);
    for (const [px, pz] of [[s.boat.state.x + 4.1, s.boat.state.z]] as const) assert.equal(s.boats[1]!.covers(px, pz), 0);
  }
  const base = { version: 1, hours: 9, x: 1, y: 0, z: 2, yaw: 0, carried: [], taken: [], places: [], mill: s.mill.state, found: [], bag: [], light: s.light.state, boat: s.boats[0]!.state };
  const back = readSave(JSON.stringify({ ...base, fleet: s.fleet }))!;
  assert.deepEqual(back.fleet, s.fleet);
  assert.equal(new Story(back).boat.make.name, 'cutter');
  assert.deepEqual(readSave(JSON.stringify(base))!.fleet, { boats: [], mine: 0 });
  assert.deepEqual(readSave(JSON.stringify({ ...base, fleet: { boats: [{ x: 1, z: 1, turn: 0, kind: 'raft' }], mine: 4 } }))!.fleet, { boats: [], mine: 0 });
});

test('a boat finished while you are out sailing leaves you in the one you sail', () => {
  const s = new Story(null);
  s.boat.state.aboard = true;
  s.launch('skiff', 24, 676, 0);
  assert.equal(s.boat, s.boats[0]);
  assert.ok(s.boat.state.aboard && s.boats[1]!.launching);
  s.boat.leave();
  s.launch('skiff', 24, 676, 0);
  assert.equal(s.boat, s.boats[2]);
  const labels = s.deeds().filter((d) => d.id.startsWith('board')).map((d) => d.label);
  assert.deepEqual(labels, ['Climb into the boat', 'Climb into the rowing boat', 'Climb into the second rowing boat']);
  assert.ok(s.deeds().some((d) => d.label.startsWith('Ring for the second rowing boat')), 'the bell calls the newest');
});

test('she goes on down the beach when you climb in on the way, and keeps her keel out of the sand', () => {
  const s = new Story(null);
  s.launch('cutter', 24, 672, 2);
  const w = waters(0);
  for (let i = 0; i < 20; i++) s.boat.step(DT, steer(0), w);
  s.boat.state.aboard = true;
  let q = 0;
  for (; q < 60 && s.boat.room(w, s.boat.state.x, s.boat.state.z, s.boat.state.turn) < 0; q += DT) {
    s.boat.step(DT, steer(1), w);
    if (q > 1) assert.ok(s.boat.y > land(s.boat.state.x, s.boat.state.z) + 0.35, `${s.boat.y} over ${land(s.boat.state.x, s.boat.state.z)}`);
  }
  assert.ok(q < 60);
});

test('whichever boat the bell calls can be sailed straight off, with three others about', () => {
  for (const berth of BERTHS) {
    for (let mine = 0; mine < 4; mine++) {
      const all = [new Boat(), ...(['skiff', 'cutter', 'skiff'] as const).map((kind) => new Boat({ ...newBoat(), kind }))];
      for (const b of all) b.call(berth, all);
      const b = all[mine]!;
      b.call(berth, all);
      b.state.aboard = true;
      const from = { ...b.state };
      const w = { ...waters(0.4), others: all, wind: { angle: berth.turn, force: 0.4 } };
      for (let t = 0; t < 14; t += DT) b.step(DT, steer(1), w);
      const far = Math.hypot(b.state.x - from.x, b.state.z - from.z);
      assert.ok(far > 9, `${b.make.name} at the ${berth.id} came ${far.toFixed(1)} m`);
    }
  }
});

test('a boat saved half way down the beach goes on to the water', () => {
  const s = new Story(null);
  s.launch('skiff', 24, 676, 0);
  const base = { version: 1, hours: 9, x: 1, y: 0, z: 2, yaw: 0, carried: [], taken: [], places: [], mill: s.mill.state, found: [], bag: [], light: s.light.state };
  const back = new Story(readSave(JSON.stringify({ ...base, fleet: s.fleet })));
  assert.ok(back.boat.launching);
  assert.equal('launching' in back.boat.state, false);
});
