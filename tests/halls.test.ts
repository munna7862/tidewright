import assert from 'node:assert/strict';
import { test } from 'node:test';
import { begin, BITS, CELL, Hall, RISE, SORTS, type Bit, type Spec } from '../src/game/halls.ts';
import { comforts, DONE, homeShape, HOUSE, inward, livable, outward, roofed, within, type HomeState, type Plot } from '../src/game/homes.ts';
import { nextSpot } from '../src/game/ways.ts';
import { ANNEX, block, each, HUT, MANOR, rooms } from '../tools/draws.ts';

const flat = (slope = 0): Plot => ({ height: (x) => 10 + x * slope, path: () => 0, blocked: () => null });
// Dry, empty ground inland.
const SPOT = { x: 120, z: 430, turn: 0.4 };

export function raised(specs: readonly Spec[], at = SPOT, plot = flat(), base: HomeState | null = null): Hall {
  const h = new Hall(base ?? begin(plot, at.x, at.z, at.turn), base);
  h.plot = plot;
  for (const p of specs) {
    const why = h.refuses(p) ?? h.ground(p, []);
    assert.equal(why, null, `${p.bit} ${p.l},${p.i},${p.j},${p.d}: ${why}`);
    const m = h.mark(p)!;
    assert.ok(h.ready(m), `${p.bit} ready`);
    h.raise(m);
  }
  return h;
}
const old = (): HomeState => ({ x: 120, z: 430, y: 10.14, turn: 0.4, built: DONE });
/** From cells to the world. */
const spot = (h: Hall, i: number, j: number): { x: number; z: number } => outward(h.at, (i + 0.5) * CELL, -HOUSE.d + (j + 0.5) * CELL);

/** Walks straight at something for a while, with floors and walls as they are. */
function walk(h: Hall, from: { x: number; z: number; y: number }, to: { x: number; z: number }, others: HomeState[] = []): { x: number; y: number; z: number } {
  const shapes = [h.shape(), ...others.map(homeShape)];
  const ground = h.plot!.height;
  const b = { ...from };
  for (let t = 0; t < 30; t += 1 / 60) {
    const far = Math.hypot(to.x - b.x, to.z - b.z);
    if (far < 0.1) break;
    b.x += ((to.x - b.x) / far) * (3 / 60);
    b.z += ((to.z - b.z) / far) * (3 / 60);
    for (const s of shapes) [b.x, b.z] = s.push(b.x, b.z, b.y, 0.32);
    b.y = Math.max(ground(b.x, b.z), ...shapes.map((s) => s.floor(b.x, b.z, b.y)));
  }
  return b;
}
/** Goes the way that a companion would go. */
function wander(all: HomeState[], h: Hall, from: { x: number; z: number; y: number }, to: { x: number; z: number }): { x: number; y: number; z: number } {
  let b = from;
  for (let n = 0; n < 30; n++) {
    const next = nextSpot(all, b, to);
    b = walk(h, b, next ?? to, all.filter((q) => q !== h));
    if (!next) break;
  }
  return b;
}

test('a hut can be put up and lived in, and costs what its pieces cost', () => {
  const h = raised(HUT);
  assert.equal(h.built, HUT.length);
  assert.ok(livable(h));
  const c = comforts(h);
  assert.equal(c.beds.length, 1);
  assert.equal(c.fires.length, 1);
  assert.ok(roofed(h, c.beds[0]!.x, h.y + 0.1, c.beds[0]!.z));
  assert.equal(h.flights.length, 1);
});

test('a large house with two storeys stands, and every floor of it can be walked', () => {
  const h = raised(MANOR);
  assert.ok(livable(h));
  const foot = spot(h, 6, 3);
  const door = h.flights[0]!;
  assert.equal(h.flights.length, 1);
  // In from the meadow, over the veranda and to the big room.
  const out = outward(h.at, door.x + 0.6, door.z + 9);
  const hall = spot(h, 1, 1);
  const in1 = wander([h], h, { ...out, y: 10 }, hall);
  assert.ok(Math.hypot(in1.x - hall.x, in1.z - hall.z) < 0.3 && Math.abs(in1.y - h.y) < 0.05, JSON.stringify(in1));
  // Through the inner door to the foot of the stairs, and up.
  const mid = wander([h], h, in1, spot(h, 5, 1));
  assert.ok(Math.abs(mid.y - h.y) < 0.05);
  const up = walk(h, { ...foot, y: h.y }, spot(h, 6, 0));
  assert.ok(Math.abs(up.y - h.y - RISE) < 0.05, `upstairs ${up.y - h.y}`);
  const on = walk(h, walk(h, up, spot(h, 5, 0)), spot(h, 5, 2));
  assert.ok(Math.abs(on.y - h.y - RISE) < 0.05);
  assert.ok(roofed(h, on.x, on.y, on.z) && roofed(h, hall.x, h.y, hall.z));
  // The veranda has a roof and no walls: dry, but not indoors.
  const porch = spot(h, 2, 3);
  assert.ok(h.covered(0, 2, 3) && !roofed(h, porch.x, h.y, porch.z));
});

test('walls stop feet and doors let them by', () => {
  const h = raised(HUT);
  const inside = { ...spot(h, 1, 1), y: h.y };
  for (const [i, j] of [[3, 1], [1, -2], [-2, 1]] as const) {
    const b = walk(h, inside, spot(h, i, j));
    assert.ok(within(h, b.x, b.z, 0), `${i},${j}`);
    const c = walk(h, { ...spot(h, i, j), y: 10 }, spot(h, 1, 1));
    assert.ok(!within(h, c.x, c.z, 0), `in ${i},${j}`);
  }
  const way = outward(h.at, h.flights[0]!.x, h.flights[0]!.z + 6);
  assert.ok(!within(h, ...(({ x, z }) => [x, z] as const)(walk(h, { ...spot(h, 0, 2), y: h.y }, way))));
});

test('companions find the way into every room, whichever side they start from', () => {
  const h = raised(MANOR);
  for (const [i, j] of [[0, 1], [3, 1], [5, 1], [5, 3], [1, 3]] as const) for (let a = 0; a < 8; a++) {
    const from = { x: h.x + Math.cos(a) * 13, z: h.z + Math.sin(a) * 13, y: 10 };
    const to = spot(h, i, j);
    const b = wander([h], h, from, to);
    assert.ok(Math.hypot(b.x - to.x, b.z - to.z) < 0.4, `${i},${j} from ${a}: ${JSON.stringify(inward(h.at, b.x, b.z))}`);
    const out = wander([h], h, b, from);
    assert.ok(Math.hypot(out.x - from.x, out.z - from.z) < 0.4, `out of ${i},${j} to ${a}`);
  }
});

test('an old house can be built on to, and a door leads from one into the other', () => {
  const base = old();
  const h = raised(ANNEX, SPOT, flat(), base);
  base.cuts = [{ x: HOUSE.w, z: 1.6, way: 1 }];
  const from = { ...outward(base, 0.4, 0.9), y: base.y };
  const to = spot(h, 2, 1);
  const b = wander([base, h], h, from, to);
  assert.ok(Math.hypot(b.x - to.x, b.z - to.z) < 0.4, JSON.stringify(inward(base, b.x, b.z)));
  const back = wander([base, h], h, b, from);
  assert.ok(Math.hypot(back.x - from.x, back.z - from.z) < 0.4);
  // From the meadow, in by the old door and on into the new room.
  const far = { ...outward(base, 9, 7), y: 10 };
  const c = wander([base, h], h, far, to);
  assert.ok(Math.hypot(c.x - to.x, c.z - to.z) < 0.4, JSON.stringify(inward(base, c.x, c.z)));
  assert.ok(h.refuses({ bit: 'door', l: 0, i: 2, j: 1, d: 1 }), 'the hearth is there');
  assert.ok(h.refuses({ bit: 'wall', l: 0, i: 2, j: 0, d: 1 }), 'the old wall is there');
});

test('what is taken away brings down what stood on it, and nothing hangs in the air', () => {
  const h = raised(MANOR);
  const wall = h.bits.find((p) => p.bit === 'wall' && p.l === 1)!;
  assert.equal(h.take(wall).length, 1);
  const n = h.bits.length;
  const down = h.take(h.bits.find((p) => p.bit === 'floor' && p.l === 0 && p.i === 4 && p.j === 4)!);
  assert.ok(down.some((p) => p.bit === 'bed' && p.l === 0) && down.some((p) => p.bit === 'floor' && p.l === 1));
  assert.equal(h.bits.length, n - down.length);
  while (h.bits.length) {
    h.take(h.bits[Math.floor(h.bits.length / 2)]!);
    for (const p of h.bits) {
      if (p.bit === 'floor' && p.l > 0) assert.ok(h.floorAt(p.l - 1, p.i, p.j));
      if (SORTS[p.bit].on === 'roof') assert.ok(h.spaceAt(p.l, p.i, p.j));
    }
  }
  assert.equal(livable(h), false);
});

test('a wall can be changed for a door, and a hearth does not hang on a window', () => {
  const h = raised(HUT);
  const wall = h.bits.find((p) => p.bit === 'wall' && p.i === 0 && p.j === 2)!;
  assert.equal(h.swap(wall, 'door').length, 1);
  assert.equal(h.flights.length, 2);
  const behind = h.edgeAt(0, { i: 1, j: 0, d: 0 })!;
  assert.deepEqual(h.swap(behind, 'window').map((p) => p.bit), ['wall', 'hearth']);
});

test('what stands on something that is only marked out becomes a mark, and is paid back', () => {
  const h = raised([...each('floor', block(0, 0, 2, 2)), ...rooms(block(0, 0, 1, 1), 0, { '0,0,1': null, '1,0,1': null, '0,1,0': null })]);
  const wall = h.edgeAt(0, { i: 0, j: 0, d: 0 })!;
  const up = h.mark({ bit: 'roof', l: 0, i: 0, j: 0, d: 0 })!;
  h.raise(up);
  up.cane = 1;
  h.mark({ bit: 'wall', l: 0, i: 0, j: 0, d: 1 });
  const down = h.take(wall);
  assert.deepEqual(down.map((p) => [p.bit, p.up, p.cane]), [['wall', true, undefined], ['roof', true, 1]]);
  assert.deepEqual([up.up, up.cane], [false, undefined]);
});

test('marks and steps keep their ground, and steps stay when a tree grows beside them', () => {
  const h = raised(HUT);
  const f = h.flights[0]!;
  const foot = (out: number): { x: number; z: number } => outward(h.at, f.x + (f.way === 1 ? out : f.way === 3 ? -out : 0), f.z + (f.way === 2 ? out : f.way === 0 ? -out : 0));
  assert.ok(h.claims(foot(1).x, foot(1).z, 0));
  const only = new Hall(begin(flat(), SPOT.x + 40, SPOT.z, 0));
  only.plot = flat();
  only.mark({ bit: 'floor', l: 0, i: 0, j: 0, d: 0 });
  const at = outward(only.at, 0.5 * CELL, -HOUSE.d + 0.5 * CELL);
  assert.ok(only.holds(at.x, at.z, 0) && !only.covers(at.x, at.z));
  const other = new Hall(begin(flat(), at.x, at.z, 0.3));
  other.plot = flat();
  assert.match(other.ground({ bit: 'floor', l: 0, i: 0, j: 0, d: 0 }, [only])!, /marked out/);
  h.plot = { ...flat(), blocked: () => 'A tree is in the way' };
  h.changes++;
  assert.equal(h.flights.length, 1);
});

test('everybody finds a place beside every bed on the ground floor', () => {
  const cells = block(0, 0, 4, 4);
  const h = raised([...each('floor', cells), ...rooms(cells, 0, { '1,4,0': 'door' }), ...each('roof', cells),
    { bit: 'bed', l: 0, i: 0, j: 1, d: 0 }, { bit: 'bed', l: 0, i: 2, j: 1, d: 0 }, { bit: 'bed', l: 0, i: 3, j: 1, d: 0 }]);
  const out = outward(h.at, 12, 9);
  for (const b of h.comforts.beds) {
    const s = h.beside(b)!;
    assert.ok(s && h.covers(s.x, s.z));
    assert.ok(nextSpot([h], out, s), 'a way in');
  }
});

test('a floor can be dug into a slope, and boards hold the bank back', () => {
  const slope = flat(0.25);
  const at = { ...SPOT, turn: 0 };
  const h = raised(each('floor', block(0, 0, 4, 2)), at, slope);
  assert.ok(h.dug.size > 0);
  assert.ok(h.banks.length > 0);
  const inside = spot(h, 3, 0);
  assert.ok(h.dugAt(inside.x, inside.z) && slope.height(inside.x, inside.z) > h.y);
  // From the floor nobody walks up through the bank, and from the slope you can step down.
  const s = h.shape();
  const edge = outward(h.at, 4 * CELL, -HOUSE.d + 0.8);
  const [x] = s.push(edge.x - 0.1, edge.z, h.y, 0.3);
  assert.ok(x <= edge.x - 0.3 && x > edge.x - 0.6);
  assert.equal(s.push(edge.x + 0.5, edge.z, slope.height(edge.x + 0.5, edge.z), 0.3)[0], edge.x + 0.5);
});

test('a house comes back from a save as it was, marks and all, and nonsense is left out', () => {
  const h = raised(MANOR);
  h.mark({ bit: 'table', l: 0, i: 0, j: 1, d: 1 });
  const s = JSON.parse(JSON.stringify(h.state));
  const g = Hall.read(s, null, flat());
  assert.deepEqual(g.state, h.state);
  assert.equal(g.marks.length, 1);
  assert.ok(livable(g));
  assert.equal(Hall.read({ ...s, bits: 'what 99!9zz9 0!0ii0 0!0ii0 6!0aa0 1!7ii0' }, null, flat()).bits.length, 1);
});

test('the land has its say: slopes, water, paths and neighbours', () => {
  const steep = new Hall(begin(flat(0.3), 120, 430, 0));
  steep.plot = flat(0.3);
  const f = (i: number, j = 0): Spec => ({ bit: 'floor', l: 0, i, j, d: 0 });
  assert.equal(steep.ground(f(0), []), null);
  steep.raise(steep.mark(f(0))!);
  assert.match(steep.ground(f(3), [])!, /touch/);
  for (let i = 1; i < 9; i++) {
    const why = steep.ground(f(i), []);
    if (why) {
      assert.match(why, /too high/);
      assert.ok(i >= 2);
      break;
    }
    steep.raise(steep.mark(f(i))!);
    assert.ok(i < 8);
  }
  const h = raised(HUT);
  const near = { x: h.x + 6.2, z: h.z, y: 10, turn: 0, built: DONE };
  assert.ok([2, 3].some((i) => /Too close/.test(h.ground(f(i, 1), [near]) ?? '')));
  const path: Plot = { ...flat(), path: () => 1 };
  h.plot = path;
  assert.match(h.ground(f(2, 1), [])!, /path/);
});

test('looking about offers a place that can take the piece', () => {
  const h = raised(each('floor', block(0, 0, 3, 3)));
  const at = spot(h, 1, 1);
  const eye = { ...at, y: h.y + 1.62 };
  for (const bit of BITS) {
    for (let a = 0; a < 12; a++) {
      const aim = h.aim(bit as Bit, eye, h.y, (a * Math.PI) / 6, -0.5, []);
      const want = bit === 'roof' || bit === 'hearth' || bit === 'shelf';
      if (want) assert.ok(aim.why, `${bit} needs a wall`);
      else if (bit !== 'floor') assert.equal(aim.why, null, `${bit} ${a}: ${aim.why}`);
    }
  }
  for (const p of rooms(block(0, 0, 3, 3), 0, { '1,3,0': 'door' })) h.raise(h.mark(p)!);
  for (let a = 0; a < 12; a++) {
    for (const bit of ['roof', 'hearth', 'shelf'] as const) assert.equal(h.aim(bit, eye, h.y, (a * Math.PI) / 6, -0.4, []).why, null, `${bit} ${a}`);
    // Looking up with walls round you, the next floor is offered.
    const up = h.aim('floor', eye, h.y, (a * Math.PI) / 6, 0.6, []);
    assert.equal(up.l, 1);
    assert.equal(up.why, null);
    const seen = h.look(eye, h.y, (a * Math.PI) / 6, -0.3);
    assert.ok(seen);
  }
});
