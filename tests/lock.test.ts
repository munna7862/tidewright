import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ADRIFT, BARGE, canalWater, HOMEWARD, Lock, lockSolids, MOORED, newLock } from '../src/game/lock.ts';
import { Player, type Footing } from '../src/game/player.ts';
import { readSave } from '../src/game/save.ts';
import { pickDeed, Story, type Deed } from '../src/game/story.ts';
import { LOCK, QUAY } from '../src/world/layout.ts';
import { Solids } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';

const ground = new Ground(buildTerrain());
const DT = 1 / 30;

const do_ = (s: Story, id: string, dt = 0): Deed => {
  const deed = s.deeds().find((d) => d.id === id);
  assert.ok(deed, `nothing called ${id}`);
  deed.act(dt);
  return deed;
};
const wait = (s: Story, seconds: number, sea = 0.4): void => {
  for (let t = 0; t < seconds; t += DT) s.step(DT, 505, 445, 0.4, 0, sea);
};
const hold = (s: Story, id: string, seconds: number, sea = 0.4): void => {
  for (let t = 0; t < seconds; t += DT) {
    if (!s.deeds().some((d) => d.id === id)) return;
    do_(s, id, DT);
    s.step(DT, 505, 445, 0.4, 0, sea);
  }
};

test('a barge goes down through the lock, one gate at a time', () => {
  const s = new Story(null);
  const { state } = s.lock;
  wait(s, 1);
  assert.match(s.aims.join(' '), /canal|lock/i);

  // Without a windlass nothing gives.
  do_(s, 'sluice-upper');
  assert.equal(state.upper, false);
  hold(s, 'gate-upper', 2);
  assert.equal(state.upperGate, 0, 'four metres of water hold the gate shut');
  assert.ok(s.tell.some((t) => /higher/.test(t.text)));
  hold(s, 'haul', 30);
  const nose = state.barge + BARGE.long / 2;
  assert.ok(nose < LOCK.upperGate && nose > LOCK.upperGate - 3, `the barge stops at the gate, not ${nose}`);

  do_(s, 'windlass');
  do_(s, 'sluice-upper');
  assert.ok(state.windlass && state.upper && !s.bag.includes('windlass'));
  wait(s, 20);
  assert.ok(Math.abs(s.lock.level - LOCK.pool.level) < 0.01, `full: ${s.lock.level}`);
  hold(s, 'gate-lower', 2);
  assert.equal(state.lowerGate, 0, 'now the lower gate is held');
  hold(s, 'gate-upper', 5);
  assert.equal(state.upperGate, 1);

  hold(s, 'haul', 12);
  hold(s, 'gate-upper', 2);
  assert.equal(state.upperGate, 1, 'not on the barge');
  hold(s, 'haul', 12);
  wait(s, 3);
  hold(s, 'gate-upper', 5);
  assert.equal(state.upperGate, 0);
  do_(s, 'sluice-upper');
  do_(s, 'sluice-lower');
  wait(s, 20);
  assert.ok(Math.abs(s.lock.level - 0.4) < 0.01);
  assert.ok(Math.abs(s.lock.float().y - 0.4) < 0.01, 'the barge goes down with the water');
  hold(s, 'gate-lower', 5);
  assert.equal(state.lowerGate, 1);
  hold(s, 'haul', 60);
  assert.ok(state.barge >= ADRIFT);
  assert.ok(!state.mended);
  wait(s, 70);
  assert.ok(state.mended && state.barge === MOORED);
  assert.ok(s.tell.some((t) => /quay/.test(t.text)));
});

test('leaning on a gate again turns it round, and lets it finish', () => {
  const s = new Story(null);
  s.lock.state.level = LOCK.pool.level;
  hold(s, 'gate-upper', 2);
  const half = s.lock.state.upperGate;
  assert.ok(half > 0.3 && half < 0.6);
  wait(s, 1);
  hold(s, 'gate-upper', 5);
  assert.equal(s.lock.state.upperGate, 1, 'a pause does not turn it round');
  hold(s, 'gate-upper', 2);
  assert.equal(s.lock.state.upperGate, 1, 'nor does holding on after it stands open');
  wait(s, 0.2);
  hold(s, 'gate-upper', 5);
  assert.equal(s.lock.state.upperGate, 0);
});

test('water never climbs above the pool or runs both ways', () => {
  const lock = new Lock({ ...newLock(), windlass: true, upper: true, lower: true });
  for (let i = 0; i < 900; i++) lock.step(DT, 0.3);
  assert.ok(lock.level > 0.3 && lock.level < LOCK.pool.level);
  assert.ok(lock.rush > 0.5, 'and it is loud');
  assert.equal(lock.push('upper', true, DT), 'water');
  assert.equal(lock.push('lower', true, DT), 'water');
});

test('the canal is dug deep enough, and the barge touches nothing on its way', () => {
  const low = -1;
  const lock = new Lock({ ...newLock(), lowerGate: 1 });
  const cos = Math.cos, sin = Math.sin;
  for (let b = newLock().barge; b < MOORED; b += 0.5) {
    lock.state.barge = b;
    const f = lock.float();
    for (const [u, v] of [[0, 0], [5.6, 0], [-5.6, 0], [2, 1.4], [2, -1.4], [-4, 1.3], [-4, -1.3]] as const) {
      const x = f.x + u * cos(f.turn) - v * sin(f.turn);
      const z = f.z + u * sin(f.turn) + v * cos(f.turn);
      const water = x < LOCK.upperGate ? LOCK.pool.level : low;
      assert.ok(ground.height(x, z) < water - BARGE.draught, `aground at ${x.toFixed(1)},${z.toFixed(1)}: ${ground.height(x, z).toFixed(2)}`);
      if (x > 550) assert.ok(!(x < QUAY.edge.x1 && z > QUAY.edge.z0), 'into the quay');
    }
  }
  const [, z] = HOMEWARD.at(-1)!;
  assert.ok(z + BARGE.long / 2 < 467, 'clear of the pier');
});

const walker = (lock: Lock, x: number, z: number, yaw: number): Player => {
  const solids = new Solids();
  lockSolids(solids, lock);
  const world: Footing = {
    height: (px, pz, y) => Math.max(ground.height(px, pz), solids.floor(px, pz, y)),
    water: (px, pz) => Math.max(0.2, canalWater(lock, px, pz)),
    push: (px, pz, y, r) => solids.push(px, pz, y, r),
  };
  return new Player(world, x, z, yaw);
};
const go = { forward: 1, side: 0, run: false, jump: false };

test('you can cross by the bridge and by a shut gate, but not by an open one', () => {
  const north = 0;
  for (const [x, open] of [[(LOCK.bridge.x0 + LOCK.bridge.x1) / 2, 0], [LOCK.upperGate - 0.4, 0], [LOCK.lowerGate - 0.4, 0], [LOCK.lowerGate - 0.4, 1]] as const) {
    const lock = new Lock({ ...newLock(), lowerGate: open, upperGate: open });
    lock.step(DT, 0.2);
    const p = walker(lock, x, LOCK.z + 11, north);
    for (let i = 0; i < 60 * 12 && p.z > LOCK.z - 9; i++) p.step(1 / 60, go);
    if (open) assert.ok(p.swimming, 'an open gate is no bridge');
    else assert.ok(p.z <= LOCK.z - 9 && !p.swimming, `stuck at ${p.x.toFixed(1)},${p.z.toFixed(1)},${p.y.toFixed(1)}`);
  }
});

test('nobody is trapped: a ladder leads out of the chamber, and the banks out of the rest', () => {
  const s = new Story(null);
  s.lock.step(DT, 0.2);
  const p = walker(s.lock, 505, LOCK.z, 0);
  for (let i = 0; i < 120; i++) p.step(1 / 60, { ...go, forward: 0 });
  assert.ok(p.swimming);
  const look = { x: 0, y: 0.1, z: 1 };
  const offered = s.deeds().find((d) => d.id === 'ladder')!;
  assert.ok(pickDeed([offered], { x: 505, y: p.eye, z: 437 }, look, () => 0), 'seen from the water');
  assert.ok(!pickDeed([offered], { x: 505, y: LOCK.top + 1.65, z: 440 }, { x: 0, y: -0.7, z: -0.7 }, () => 0), 'not from the wall');
  offered.act(0);
  assert.ok(s.lift && s.lift.y === LOCK.top);
  p.put(s.lift.x, s.lift.y, s.lift.z);
  for (let i = 0; i < 60; i++) p.step(1 / 60, { ...go, forward: 0 });
  assert.ok(!p.swimming && p.y > 5);

  // Swim to a bank of the pool, and of the cut, and walk out.
  for (const x of [475, 540]) {
    const q = walker(s.lock, x, LOCK.z, Math.PI);
    for (let i = 0; i < 60 * 25; i++) q.step(1 / 60, go);
    assert.ok(!q.swimming && q.z > LOCK.z + 9, `still at ${q.x.toFixed(1)},${q.z.toFixed(1)},${q.y.toFixed(1)}`);
  }
});

test('the lock comes back from a save, and old saves still open', () => {
  const s = new Story(null);
  const base = { version: 1, hours: 9, x: 1, y: 0, z: 2, yaw: 0, carried: [], taken: [], places: [], mill: s.mill.state, found: [], bag: [], light: s.light.state };
  const old = readSave(JSON.stringify(base))!;
  assert.deepEqual(old.lock, newLock());
  const lock = { ...newLock(), windlass: true, upper: true, level: 3.2, upperGate: 0.5, barge: 480 };
  const back = readSave(JSON.stringify({ ...base, lock, bag: ['windlass'] }))!;
  assert.deepEqual(back.lock, lock);
  assert.ok(back.found.includes('windlass') && !back.bag.includes('windlass'), 'one windlass, not two');
  const odd = readSave(JSON.stringify({ ...base, lock: { upper: true, barge: 'far', level: 1e9, upperGate: -4, mended: 1 } }))!;
  assert.deepEqual(odd.lock, newLock());
});
