import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wrapAngle } from '../src/core/math.ts';
import { resample, type Pt } from '../src/core/spline.ts';
import { Cycle, CYCLE_HOME, newCycle, type Road } from '../src/game/cycle.ts';
import { Crew, newCrew } from '../src/game/crew.ts';
import { fenceShape, homeShape, plan, within } from '../src/game/homes.ts';
import { blockSolids, Homestead, newHomestead } from '../src/game/homestead.ts';
import { insideTower, lightSolids } from '../src/game/light.ts';
import { aboard, canalWater, Lock, lockSolids } from '../src/game/lock.ts';
import { insideMill, millSolids } from '../src/game/mill.ts';
import { readSave } from '../src/game/save.ts';
import { makeLandmarks } from '../src/gfx/landmarks.ts';
import { CAUSEWAY, LOCK, PATHS } from '../src/world/layout.ts';
import { scatter, Solids } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';
import { freshWaterAt } from '../src/world/waterways.ts';

const DT = 1 / 30;
const ground = new Ground(buildTerrain());
const plants = scatter(ground);
const solids = new Solids(plants.solids);
const lock = new Lock();
makeLandmarks(ground, solids);
millSolids(solids);
lightSolids(solids);
lockSolids(solids, lock);
blockSolids(solids, (x, z) => ground.height(x, z));
const house = { x: 70.4, z: 621.8, y: 4.55, turn: 0.28, built: 14 };
const stead = new Homestead(plants, solids, { ...newHomestead(), homes: [house] });
stead.survey((x, z) => ground.height(x, z), (x, z) => ground.mask(x, z, 0));
let sea = 0;
const road: Road = {
  height: (x, z, y) => Math.max(ground.height(x, z), solids.floor(x, z, y)),
  made: (x, z, y) => solids.floor(x, z, y) > ground.height(x, z),
  water: (x, z) => {
    const canal = canalWater(lock, x, z);
    if (canal > -Infinity) return canal;
    const y = ground.height(x, z);
    const fresh = freshWaterAt(ground, x, z, sea);
    return Math.max(fresh > y ? fresh : -Infinity, y < 2.5 ? sea : -Infinity);
  },
  push: (x, z, y, r) => solids.push(...stead.farm.push(x, z, y, r), y, r),
  worn: (x, z) => ground.mask(x, z, 0),
  closed: (x, z) => insideMill(x, z) || insideTower(x, ground.height(x, z) + 0.5, z) || aboard(lock, x, z) || stead.homes.some((h) => within(h, x, z, 0.15)),
};

interface Trip { time: number; stalls: number; fast: number; deep: number; shut: number }
/** Somebody who steers at the next spot, and backs off for a moment when it does not go on. */
function drive(c: Cycle, spots: readonly Pt[], near = 2.4, most = 900, DT = 1 / 30): Trip {
  const t: Trip = { time: 0, stalls: 0, fast: 0, deep: 0, shut: 0 };
  let [back, side, slow] = [0, 1, 0];
  for (const [x, z] of spots) {
    for (;;) {
      const s = c.state;
      const far = Math.hypot(x - s.x, z - s.z);
      if (far < near) break;
      const off = wrapAngle(Math.atan2(-(x - s.x), -(z - s.z)) - s.yaw);
      slow = Math.abs(c.speed) < 0.5 && back <= 0 ? slow + DT : 0;
      if (slow > 1) {
        t.stalls++;
        [back, side, slow] = [1.5, -side, 0];
      }
      back -= DT;
      if (back > 0) c.step(DT, { forward: back > 0.9 ? -1 : 0.6, side, run: false, jump: false });
      else c.step(DT, { forward: Math.abs(off) > 1 && c.speed > 3 ? -1 : 1, side: Math.max(-1, Math.min(1, -off * 3)), run: false, jump: false });
      t.time += DT;
      t.fast = Math.max(t.fast, c.speed);
      t.deep = Math.max(t.deep, road.water(s.x, s.z) - c.y);
      if (road.closed!(s.x, s.z)) t.shut++;
      assert.ok(t.time < most, `no way on at ${s.x.toFixed(1)}, ${s.z.toFixed(1)} towards ${x.toFixed(0)}, ${z.toFixed(0)}; ${t.stalls} stalls`);
    }
  }
  return t;
}
const at = (x: number, z: number, to: Pt): Cycle => new Cycle(road, { ...newCycle(), x, z, yaw: Math.atan2(-(to[0] - x), -(to[1] - z)) });

test('the cycle stands free beside the path, with room to climb on', () => {
  const c = new Cycle(road);
  const [px, pz] = road.push!(CYCLE_HOME.x, CYCLE_HOME.z, c.y, 0.5);
  assert.ok(Math.hypot(px - CYCLE_HOME.x, pz - CYCLE_HOME.z) < 0.01);
  assert.ok(ground.mask(CYCLE_HOME.x, CYCLE_HOME.z, 0) < 0.3, 'not on the path');
  const spot = c.aside();
  assert.ok(Math.hypot(spot.x - c.state.x, spot.z - c.state.z) > 0.7);
});

test('every footpath of the island can be ridden both ways, faster than anybody runs', () => {
  for (const [i, path] of PATHS.entries()) {
    // The last scramble to the top of Old Skerrow is for feet.
    const line = resample(path, 5).filter(([x, z]) => Math.hypot(x + 9, z + 356) > 34);
    for (const way of [line, line.slice().reverse()]) {
      const c = at(...way[0]!, way[3]!);
      const long = line.length * 5;
      const t = drive(c, way.slice(1), 2.4, long / 2 + 60);
      assert.ok(t.stalls <= 1, `path ${i}: ${t.stalls} stalls in ${t.time.toFixed(0)} s`);
      assert.ok(t.deep < 0.55, `path ${i}: ${t.deep}`);
      if (long > 300) assert.ok(long / t.time > 4, `path ${i}: ${(long / t.time).toFixed(1)} m/s`);
    }
  }
});

test('a rider gets through the deep forest in any direction, on slow screens and fast ones', () => {
  for (const dt of [1 / 30, 1 / 144]) {
    let [all, stalls, time] = [0, 0, 0];
    for (let i = 0; i < 40; i++) {
      const a = i * 2.39996;
      const from: Pt = [230 + Math.cos(a) * 60, 560 + Math.sin(a) * 45];
      const to: Pt = [230 - Math.cos(a) * 60, 560 - Math.sin(a) * 45];
      const t = drive(at(...from, to), [to], 4, 120, dt);
      all++;
      stalls += t.stalls;
      time += t.time;
    }
    assert.ok(stalls / all < 1.8, `${stalls} stalls in ${all} rides at ${dt}`);
    assert.ok(time / all < 32, `${(time / all).toFixed(0)} s a ride at ${dt}`);
  }
});

test('nobody gets off through a fence or a wall, and a whistle never brings it through one', () => {
  const yard = { x: 60, z: 600, y: 0, turn: 0, built: 4, kind: 'garden' as const };
  const rails = fenceShape(yard);
  const walls = homeShape({ x: 100, z: 600, y: 0, turn: 0, built: 14 });
  const flat: Road = {
    height: (x, z, y) => Math.max(0, walls.floor(x, z, y)), water: () => -Infinity,
    push: (x, z, y, r) => walls.push(...rails.push(x, z, y, r), y, r),
  };
  let offs = 0;
  for (let i = 0; i < 3000; i++) {
    const h = i % 2 ? yard : { ...yard, x: 100, kind: undefined };
    const [x, z] = [h.x + Math.sin(i * 1.7) * 6, 600 + Math.sin(i * 2.3) * 6];
    const [px, pz] = flat.push!(x, z, 0.1, 0.34);
    if (Math.hypot(px - x, pz - z) > 0.01) continue;
    const c = new Cycle(flat, { ...newCycle(), x, z, yaw: i * 0.7, y: 0 });
    const inside = within(h, x, z);
    // Through the gate or the door is the way in.
    const gate = (p: { x: number; z: number }): boolean => Math.hypot(p.x - h.x - plan(h).gate.x, p.z - h.z - plan(h).d) < 2.2;
    const off = c.aside();
    offs++;
    if (!gate(off)) assert.equal(within(h, off.x, off.z), inside, `off at ${off.x}, ${off.z} from ${x}, ${z}`);
    if (c.fetch({ x, y: 0, z, yaw: i }) && !gate(c.state) && !gate({ x, z })) assert.equal(within(h, c.state.x, c.state.z), inside);
  }
  assert.ok(offs > 1000);
});

test('a house begun over a parked cycle does not hold it', () => {
  let begun = false;
  const c = new Cycle({ ...road, closed: (x, z) => begun && Math.hypot(x - 40, z - 660) < 3 }, { ...newCycle(), x: 40, z: 660, yaw: Math.PI });
  begun = true;
  assert.ok(c.shut);
  for (let i = 0; i < 90; i++) c.step(DT, { forward: 1, side: 0, run: false, jump: false });
  assert.ok(!c.shut && c.state.z > 663);
});

test('wheels go nowhere they should not: deep water, rooms, or over an edge', () => {
  sea = 0;
  // Straight out to sea from the beach.
  const c = at(40, 672, [40, 800]);
  for (let i = 0; i < 900; i++) c.step(DT, { forward: 1, side: 0, run: true, jump: false });
  assert.ok(road.water(c.state.x, c.state.z) - c.y < 0.56, 'rode into the sea');
  // And back again.
  for (let i = 0; i < 300; i++) c.step(DT, { forward: i < 90 ? -1 : 1, side: 1, run: false, jump: false });
  const z = c.state.z;
  drive(c, [[40, 668]], 3, 120);
  assert.ok(c.state.z < z + 1);
  // At the house, from every side.
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const h = at(house.x + Math.cos(a) * 12, house.z + Math.sin(a) * 12, [house.x, house.z]);
    for (let k = 0; k < 200; k++) {
      h.step(DT, { forward: 1, side: 0, run: true, jump: false });
      assert.ok(!road.closed!(h.state.x, h.state.z));
    }
  }
  // Off the landing stage: its planks end, and so does the ride.
  const s = at(62, 690, [62, 740]);
  for (let i = 0; i < 400; i++) s.step(DT, { forward: 1, side: Math.sin(i / 9) * 0.5, run: false, jump: false });
  assert.ok(s.y > 1, `in the water at ${s.state.x}, ${s.state.z}, ${s.y}`);
  assert.ok(LOCK.bridge.y > 0 && CAUSEWAY.y < 0);
});

test('a tide that rises round a parked cycle does not hold it', () => {
  sea = -0.8;
  const c = at(40, 700, [40, 660]);
  while (road.water(c.state.x, c.state.z) - c.y < 0.1 && c.state.z < 760) c.state.z += 0.5;
  c.y = ground.height(c.state.x, c.state.z);
  sea = 0.5;
  assert.ok(road.water(c.state.x, c.state.z) - c.y > 0.6);
  drive(c, [[40, 668]], 4, 120);
  sea = 0;
});

test('a whistle brings it beside you, and never into a house', () => {
  const c = new Cycle(road);
  let came = 0;
  for (let i = 0; i < 60; i++) {
    const a = i * 2.39996;
    const [x, z] = [230 + Math.cos(a) * i, 560 + Math.sin(a) * i];
    const y = road.height(x, z, 1e6);
    if (!c.fetch({ x, y, z, yaw: a })) continue;
    came++;
    assert.ok(Math.hypot(c.state.x - x, c.state.z - z) < 4.5);
    const spot = c.aside();
    assert.ok(Math.hypot(spot.x - c.state.x, spot.z - c.state.z) > 0.5, 'room to climb on and off');
  }
  assert.ok(came > 50, `${came} of 60`);
  assert.equal(c.fetch({ x: house.x, y: house.y, z: house.z, yaw: 0 }), false);
});

test('a companion beside you climbs on behind, and gets off when you do', () => {
  const crew = new Crew(road, stead, { x: 46, z: 662, yaw: 0 }, { ...newCrew(), met: true });
  const c = new Cycle(road, { ...newCycle(), riding: true });
  const go = (n: number, riding: boolean): void => {
    for (let i = 0; i < n; i++) {
      if (riding) {
        c.step(DT, { forward: crew.riding ? 1 : 0, side: 0.1, run: false, jump: false });
        [crew.you.body.x, crew.you.body.y, crew.you.body.z] = [c.state.x, c.y, c.state.z];
        crew.you.body.vx = -Math.sin(c.state.yaw) * c.speed;
        crew.you.body.vz = -Math.cos(c.state.yaw) * c.speed;
      }
      crew.step(DT, { hours: 9, water: () => -Infinity, seat: riding ? c.perch() : null, cycle: riding ? c.state.yaw : null });
    }
  };
  go(400, true);
  assert.ok(crew.riding, 'she came and sat down');
  assert.equal(crew.mate.act, 'ride');
  const seat = c.perch();
  assert.ok(Math.hypot(crew.mate.body.x - seat.x, crew.mate.body.z - seat.z) < 0.5);
  const off = c.aside();
  crew.you.body.put(off.x, off.y, off.z);
  go(30, false);
  assert.ok(!crew.riding && !crew.sailing);
  assert.ok(Math.hypot(crew.mate.body.x - off.x, crew.mate.body.z - off.z) < 11);
  // Asked to stay, she stays.
  crew.order = 'stay';
  crew.mate.body.put(c.state.x + 2, c.y, c.state.z);
  go(60, true);
  assert.ok(!crew.riding);
});

test('games from before there was a cycle find one at the bay, and a ride is kept', () => {
  const old = readSave(JSON.stringify({ version: 1, hours: 30, x: 10, z: 600 }))!;
  assert.deepEqual(old.cycle, newCycle());
  const kept = { x: 5, y: 3, z: 9, yaw: 1, riding: true, known: true };
  assert.deepEqual(readSave(JSON.stringify({ version: 1, cycle: kept }))!.cycle, kept);
  assert.deepEqual(readSave(JSON.stringify({ version: 1, cycle: { x: 1e9, z: 3, known: true } }))!.cycle, newCycle());
  // Nobody sits on a cycle in a boat.
  assert.equal(readSave(JSON.stringify({ version: 1, cycle: kept, boat: { x: 60, z: 720, turn: 0, aboard: true, known: true } }))!.cycle.riding, false);
});
