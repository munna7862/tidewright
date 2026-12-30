import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ADRIFT, BARGE, canalWater, DECK, HOMEWARD, Lock, lockSolids, MOORED, newLock } from '../src/game/lock.ts';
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
  assert.ok(nose < LOCK.upperGate && nose > LOCK.upperGate - 3.6, `the barge stops at the gate, not ${nose}`);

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
  wait(s, 4);
  assert.equal(s.lock.state.upperGate, 1, 'once it moves it swings on by itself');
  assert.equal(s.tell.filter((t) => /stand wide open/.test(t.text)).length, 1);
  hold(s, 'gate-upper', 1);
  wait(s, 5);
  assert.equal(s.lock.state.upperGate, 0, 'the next push shuts it');
  hold(s, 'gate-upper', 8);
  assert.equal(s.lock.state.upperGate, 1, 'holding on after it stands open does not turn it round');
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

test('the barge can be hauled from dry land all the way, at any tide', () => {
  const look = (from: { x: number; y: number; z: number }, d: Deed): { x: number; y: number; z: number } => {
    const [x, y, z] = [d.x - from.x, d.y - from.y, d.z - from.z];
    const long = Math.hypot(x, y, z);
    return { x: x / long, y: y / long, z: z / long };
  };
  for (const sea of [-1, 0, 1]) {
    for (let b = newLock().barge; b < ADRIFT; b += 1.5) {
      const s = new Story(null);
      Object.assign(s.lock.state, { barge: b, upperGate: b < 500 ? 1 : 0, lowerGate: b < 500 ? 0 : 1, level: b < 500 ? LOCK.pool.level : null });
      s.lock.step(DT, sea);
      const solids = new Solids();
      lockSolids(solids, s.lock);
      const x = b + BARGE.long / 2 - 2.5;
      const spots = [439.4, 441, 442.5, 444].map((z) => {
        const land = ground.height(x, z);
        return { x, z, y: Math.max(land, solids.floor(x, z, 9)) + 1.65 };
      });
      assert.ok(spots.some((eye) => eye.y - 1.65 > Math.max(sea, 0.3) && pickDeed(s.deeds(), eye, look(eye, s.deeds().find((d) => d.id === 'haul')!), () => 0)?.id === 'haul'), `barge ${b}, tide ${sea}`);
    }
  }
});

test('riding the barge home, under the bridge and out to the quay, keeps you dry', () => {
  for (const sea of [-1, 0, 1]) {
    const lock = new Lock({ ...newLock(), lowerGate: 1, barge: 509 });
    lock.step(DT, sea);
    const p = walker(lock, 509, LOCK.z + 1.3, 0);
    p.put(509, lock.float().y + DECK, LOCK.z + 1.3);
    const still = { forward: 0, side: 0, run: false, jump: false };
    for (let i = 0; i < 60 * 120 && !lock.state.mended; i++) {
      const before = lock.float();
      if (lock.state.barge < ADRIFT) lock.haul(1 / 60);
      lock.step(1 / 60, sea);
      p.x += lock.float().x - before.x;
      p.z += lock.float().z - before.z;
      p.step(1 / 60, still);
      assert.ok(!p.swimming && p.y > lock.float().y + 0.4, `overboard at barge ${lock.state.barge.toFixed(1)}, tide ${sea}`);
    }
    assert.ok(lock.state.mended);
  }
});

test('the paving by the lower gate is solid, and the hull is not for swimming through', () => {
  const lock = new Lock(newLock());
  lock.step(DT, 0);
  const solids = new Solids();
  lockSolids(solids, lock);
  for (let x = LOCK.walls.x0 + 0.5; x < LOCK.walls.x1; x += 0.5) {
    for (const z of [439, 440.5, 442]) assert.ok(Math.max(ground.height(x, z), solids.floor(x, z, 6)) > 4.9, `hole at ${x},${z}`);
  }
  lock.state.barge = 505;
  const p = walker(lock, 505, LOCK.z + 2.3, Math.PI);
  p.yaw = -Math.PI / 2;
  for (let i = 0; i < 300; i++) {
    p.step(1 / 60, { ...go, side: -0.6 });
    assert.ok(Math.abs(p.x - 505) > BARGE.long / 2 || Math.abs(p.z - LOCK.z) > BARGE.wide / 2, 'inside the hull');
  }
});

test('the sea is never higher outside the lower gates than in the chamber', () => {
  const lock = new Lock(newLock());
  for (let i = 0; i < 3000; i++) {
    const sea = Math.sin(i / 300);
    lock.step(DT, sea);
    assert.ok(lock.level >= sea);
  }
  assert.ok(lock.level > 0.95, 'and the chamber keeps the last high tide');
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

test('a gate swinging shut stops at the barge, and the doors by the water say something', () => {
  const s = new Story(null);
  s.lock.state.level = LOCK.pool.level;
  hold(s, 'gate-upper', 6);
  wait(s, 1);
  hold(s, 'gate-upper', 0.5);
  s.lock.state.barge = LOCK.upperGate;
  wait(s, 5);
  assert.ok(s.lock.state.upperGate > 0.5, 'it never goes through the barge');
  for (const id of ['hut', 'store']) {
    s.tell.length = 0;
    do_(s, id);
    assert.equal(s.tell.length, 1);
  }
});
