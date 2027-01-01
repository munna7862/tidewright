import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DONE, HAS, HOUSE, homeSolids, inward, outward, PIECES, survey, TOIL, type HomeState, type Plot } from '../src/game/homes.ts';
import { Homestead, newHomestead, type HomesteadState } from '../src/game/homestead.ts';
import { Player } from '../src/game/player.ts';
import { readSave } from '../src/game/save.ts';
import { pickDeed, type Deed } from '../src/game/story.ts';
import { BLOCK, PATHS, PLACES } from '../src/world/layout.ts';
import { scatter, Solids } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';

const ground = new Ground(buildTerrain());
const plants = scatter(ground);
const height = (x: number, z: number): number => ground.height(x, z);
const path = (x: number, z: number): number => ground.mask(x, z, 0);
const open: Plot = { height, path, blocked: () => null };
const still = { forward: 0, side: 0, run: false, jump: false };

/** A finished frame on a spot above the bay. */
function stand(built: number, turn = 0.35, x = 70, z = 622): { home: HomeState; solids: Solids; walk: (x: number, z: number, y?: number) => Player } {
  const site = survey(open, x, z, turn, []);
  assert.equal(site.why, null);
  const home: HomeState = { x, z, y: site.y, turn, built };
  const solids = new Solids();
  homeSolids(solids, home);
  const walk = (px: number, pz: number, y?: number): Player => new Player({
    height: (a, b, h) => Math.max(height(a, b), solids.floor(a, b, h)), made: (a, b, h) => solids.floor(a, b, h) > height(a, b), water: () => -Infinity, push: (a, b, h, r) => solids.push(a, b, h, r),
  }, px, pz, 0, y);
  return { home, solids, walk };
}
const go = (p: Player, home: HomeState, x: number, z: number, seconds: number, run = false): void => {
  const to = outward(home, x, z);
  for (let t = 0; t < seconds; t += 1 / 30) {
    if (Math.hypot(to.x - p.x, to.z - p.z) < 0.15) return;
    p.yaw = Math.atan2(-(to.x - p.x), -(to.z - p.z));
    p.step(1 / 30, { ...still, forward: 1, run });
  }
};
const inside = (p: Player, h: HomeState): boolean => {
  const c = Math.cos(h.turn);
  const s = Math.sin(h.turn);
  const [dx, dz] = [p.x - h.x, p.z - h.z];
  return Math.abs(dx * c - dz * s) < HOUSE.w && Math.abs(dx * s + dz * c) < HOUSE.d;
};

test('you can walk up the steps, through the door, about the room and out again, whichever way the house looks', () => {
  for (let k = 0; k < 8; k++) {
    const { home, walk } = stand(DONE, k * 0.8);
    const from = outward(home, HOUSE.door.x, HOUSE.d + 5);
    const p = walk(from.x, from.z);
    go(p, home, HOUSE.door.x, 0.6, 8);
    assert.ok(inside(p, home), `turn ${k}`);
    assert.ok(Math.abs(p.y - home.y) < 0.01, `feet at ${p.y - home.y}`);
    go(p, home, 1.2, -1.2, 4);
    go(p, home, HOUSE.door.x, 0.6, 4);
    go(p, home, HOUSE.door.x, HOUSE.d + 5, 8);
    assert.ok(!inside(p, home) && Math.abs(p.y - height(p.x, p.z)) < 0.05);
  }
});

test('the steps carry you when you walk along their edge, and let you stand still there', () => {
  for (const [x, z, turn] of [[70, 622, 0.35], [-150, 480, 1.2], [230, 560, 2.8]] as const) {
    for (const off of [-0.45, 0.45]) {
      if (survey(open, x, z, turn, []).why) continue;
      const { home, walk } = stand(DONE, turn, x, z);
      const from = outward(home, HOUSE.door.x + off, HOUSE.d + 5);
      const p = walk(from.x, from.z);
      go(p, home, HOUSE.door.x + off, HOUSE.d + 0.4, 8);
      const y = p.y;
      for (let i = 0; i < 60; i++) p.step(1 / 30, still);
      assert.ok(Math.abs(p.y - y) < 0.12, `slid ${y - p.y} at ${x}`);
      go(p, home, HOUSE.door.x, 0.6, 8);
      assert.ok(inside(p, home), `${x},${off}`);
    }
  }
});

test('the bed and the hearth are solid, and push nobody out through the wall', () => {
  const { home, walk } = stand(DONE);
  for (const [x, z] of [[HOUSE.bed.x - 0.3, HOUSE.bed.z], [2.75, -0.45]] as const) {
    const to = outward(home, x, z);
    const p = walk(to.x, to.z, home.y);
    p.step(1 / 30, still);
    assert.ok(inside(p, home) && Math.hypot(p.x - to.x, p.z - to.z) > 0.2);
  }
});

test('walls keep you out and in, at a walk and at a run', () => {
  const { home, walk } = stand(DONE);
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    const from = outward(home, Math.cos(a) * 8, Math.sin(a) * 8);
    const p = walk(from.x, from.z);
    // Straight at the middle of the back half of the room, which no door leads to.
    if (Math.abs(Math.cos(a) * 8 - HOUSE.door.x) < 2.6 && Math.sin(a) > 0) continue;
    go(p, home, Math.cos(a) > 0 ? 1.5 : -1, -1, 6, true);
    assert.ok(!inside(p, home), `came in from ${k}`);
    const q = walk(home.x, home.z, home.y);
    if (Math.sin(a) > 0.3 && Math.cos(a) < 0.2) continue;
    go(q, home, Math.cos(a) * 9, Math.sin(a) * 9, 4, true);
    assert.ok(inside(q, home), `got out at ${k}`);
  }
});

test('nobody walks under the floor or falls through it, at any stage', () => {
  for (let built = 0; built <= DONE; built++) {
    const { home, walk } = stand(built);
    const p = walk(home.x, home.z, home.y + 0.1);
    for (let i = 0; i < 30; i++) p.step(1 / 30, still);
    if (built >= HAS.floor) assert.ok(Math.abs(p.y - home.y) < 0.02, `stage ${built}`);
    const low = outward(home, 0, -7);
    const q = walk(low.x, low.z);
    go(q, home, 0, 0, 5);
    if (built >= 1 && home.y - height(q.x, q.z) > 0.5) assert.ok(!inside(q, home) || Math.abs(q.y - home.y) < 0.02, `under the floor at stage ${built}`);
  }
});

test('the land says where a house can stand', () => {
  assert.equal(survey(open, 70, 622, 0, []).why, null);
  assert.match(survey(open, 40, 740, 0, []).why!, /sea/);
  assert.match(survey(open, 70, 622, 0, [{ x: 76, z: 622, y: 0, turn: 0, built: 3 }]).why!, /stands here already/);
  assert.match(survey({ ...open, height: (x) => 20 + x * 0.6 }, 70, 622, 0, []).why!, /steep|way up/);
  for (const p of PLACES) assert.ok(survey(open, p.x, p.z, 0, []).why, p.name);
  for (const [x, z] of PATHS.flat()) assert.ok(survey(open, x, z, 0, []).why, `on the path at ${x},${z}`);
  // There has to be plenty of good ground, or looking for it is no fun.
  let good = 0;
  let all = 0;
  for (let x = -500; x <= 900; x += 50) for (let z = -300; z <= 650; z += 50) {
    if (height(x, z) < 3) continue;
    all++;
    if ([0, 1.57, 3.14, 4.71].some((t) => !survey(open, x, z, t, []).why)) good++;
  }
  assert.ok(good / all > 0.45, `${good} of ${all}`);
});

test('from an axe in a block to a bed by the fire, with nothing but what the prompts offer', () => {
  const solids = new Solids(plants.solids);
  const home = new Homestead(plants, solids, { ...newHomestead(), axe: true });
  home.survey(height, path);
  home.peg();
  home.aimPegs(70, 628, 0);
  const peg = home.pegDeed!;
  assert.match(peg.label, /Peg out/);
  peg.act(0);
  const h = home.current!;
  assert.equal(h.built, 0);
  const look = (spot: { x: number; y: number; z: number }, from: { x: number; z: number }): Deed | null => {
    const eye = { x: from.x, y: Math.max(height(from.x, from.z), solids.floor(from.x, from.z, 99)) + 1.68, z: from.z };
    const d = [spot.x - eye.x, spot.y - eye.y, spot.z - eye.z] as const;
    const n = Math.hypot(...d);
    return pickDeed(home.deeds(from.x, from.z), eye, { x: d[0] / n, y: d[1] / n, z: d[2] / n }, height);
  };
  const spent = { wood: 0, rope: 0 };
  for (const [i, piece] of PIECES.entries()) {
    const at = outward(h, piece.at[0], piece.at[2]);
    const spot = { ...at, y: h.y + piece.at[1] };
    const from = outward(h, piece.at[0] * 1.5 || 0.01, piece.at[2] + (piece.at[2] < 0 ? -2.5 : 2.5));
    home.stores.wood = home.stores.rope = 0;
    const poor = look(spot, from)!;
    assert.equal(poor.id, 'build', `${piece.id}: ${poor?.label}`);
    assert.match(poor.label, /needed, you have/);
    assert.ok(!poor.hold);
    home.stores.wood = piece.wood;
    home.stores.rope = piece.rope;
    const rich = look(spot, from)!;
    assert.ok(rich.hold && rich.label.includes(piece.name));
    for (let t = 0; t < TOIL + 0.1; t += 0.05) {
      rich.act(0.05);
      home.step(0.05, 12, []);
      if (h.built > i) break;
    }
    assert.equal(h.built, i + 1);
    assert.deepEqual([home.stores.wood, home.stores.rope], [0, 0]);
    spent.wood += piece.wood;
    spent.rope += piece.rope;
  }
  assert.deepEqual(spent, { wood: 36, rope: 7 });
  assert.ok(home.tell.some((t) => t.mended));
  const bed = outward(h, HOUSE.bed.x, HOUSE.bed.z);
  home.step(0.05, 24 * 3 + 21, []);
  const sleep = look({ ...bed, y: h.y + 0.6 }, outward(h, -0.9, -0.4))!;
  assert.equal(sleep.label, 'Sleep until morning');
  sleep.act(0);
  assert.equal(home.wake, 24 * 4 + 6.5);
  home.step(0.05, 24 * 3 + 2, []);
  home.deeds(h.x, h.z).find((d) => d.id === 'bed')!.act(0);
  assert.equal(home.wake, 24 * 3 + 6.5);
  // It is all there after a save.
  const again = readSave(JSON.stringify({ version: 1, homestead: home.state }))!.homestead;
  assert.deepEqual(again.homes, [{ ...h }]);
});

test('pegs can be moved until the first beam lies, and only one house goes up at a time', () => {
  const home = new Homestead(plants, new Solids(plants.solids), { ...newHomestead(), axe: true });
  home.survey(height, path);
  home.peg();
  home.aimPegs(70, 628, 0);
  home.pegDeed!.act(0);
  home.peg();
  home.aimPegs(20, 640, 0.4);
  assert.equal(home.site!.why, null);
  home.pegDeed!.act(0);
  assert.equal(home.homes.length, 1);
  assert.ok(Math.abs(home.homes[0]!.x - 20) < 7);
  home.homes[0]!.built = 1;
  home.peg();
  assert.equal(home.pegging, null);
  assert.match(home.tell.at(-1)!.text, /waiting to be finished/);
});

test('a tree in the way is named, and gone once it is felled', () => {
  const home = new Homestead(plants, new Solids(plants.solids), { ...newHomestead(), axe: true });
  home.survey(height, path);
  const tree = [...home.woods.trees.values()].find((t) => t.kind === 'oak' && !survey(open, t.x, t.z, 0, []).why)!;
  home.peg();
  home.aimPegs(tree.x, tree.z + 6.2, 0);
  assert.match(home.site!.why!, /tree/);
  home.woods.near(tree.x, tree.z, 9, (t) => {
    for (let i = 0; i < 20; i++) home.woods.chop(t, 0.5, { x: 0, z: 0 }, 9);
  });
  home.aimPegs(tree.x, tree.z + 6.2, 0);
  assert.ok(!/tree/.test(home.site!.why ?? ''));
});

test('whoever comes back to a finished house hears once what can come next', () => {
  // The island is the same for everybody.
  const at = { x: 70, z: 622, y: 12, turn: 0.35, built: DONE };
  const said = (over: Partial<ReturnType<typeof newHomestead>>): string[] => {
    const h = new Homestead(plants, new Solids(plants.solids), { ...newHomestead(), axe: true, homes: [at], ...over });
    for (let t = 0; t < 40; t += 0.1) h.step(0.1, 9, []);
    return h.tell.map((t) => t.text).filter((t) => t.startsWith('There is more'));
  };
  assert.equal(said({}).length, 1);
  assert.equal(said({ homes: [{ ...at, built: 3 }] }).length, 0);
  assert.equal(said({ works: [{ x: 90, z: 622, y: 12, turn: 0, built: 4, kind: 'garden' }] }).length, 0);
});

test('B offers what you have none of, and boats first only on the beach', () => {
  const done = (x: number, z: number): HomesteadState['homes'] => [{ x, z, y: survey(open, x, z, 0, []).y, turn: 0, built: DONE }];
  const first = (x: number, z: number, works: HomesteadState['works'] = []): string[] => {
    const home = new Homestead(plants, new Solids(plants.solids), { ...newHomestead(), axe: true, homes: done(70, 622), works });
    home.survey(height, path);
    home.aimPegs(x, z, 0);
    const list: string[] = [];
    for (home.peg(); home.pegging; home.peg()) list.push(home.pegging.kind);
    return list;
  };
  assert.deepEqual(first(40, 600), ['garden', 'yard', 'field', 'byre', 'house']);
  // On grass above the sea boats can wait.
  assert.ok(height(-380, 600) > 3);
  assert.deepEqual(first(-380, 600), ['garden', 'yard', 'field', 'byre', 'skiff', 'cutter', 'house']);
  const beach = [30, 684] as const;
  assert.ok(height(...beach) < 3);
  assert.deepEqual(first(...beach).slice(0, 3), ['skiff', 'cutter', 'garden']);
  const plotted = { x: 20, z: 600, y: height(20, 600), turn: 0, built: 4, kind: 'garden' } as const;
  assert.deepEqual(first(40, 600, [plotted]).slice(0, 2), ['yard', 'field']);
});

test('the rope post and the axe are on offer from a few steps away', () => {
  const home = new Homestead(plants, new Solids(plants.solids), newHomestead());
  home.survey(height, path);
  for (const [id, at, high] of [['rope-block', BLOCK.post, 0.9], ['axe', BLOCK, 0.5]] as const) {
    for (const far of [0.9, 2.7]) for (const a of [0.4, 2, 3.6, 5.2]) {
      const from = { x: at.x + Math.cos(a) * far, z: at.z + Math.sin(a) * far };
      const eye = { ...from, y: height(from.x, from.z) + 1.68 };
      const d = [at.x - eye.x, height(at.x, at.z) + high - eye.y, at.z - eye.z] as const;
      const n = Math.hypot(...d);
      assert.equal(pickDeed(home.deeds(from.x, from.z), eye, { x: d[0] / n, y: d[1] / n, z: d[2] / n }, height)?.id, id, `${id} from ${far} m`);
    }
  }
});

test('the bed is wide enough for two, and whoever slept beside the old one still has room to stand', () => {
  const { bed, door } = HOUSE;
  assert.ok(bed.w * 2 >= 1.5 && bed.d * 2 >= 2);
  const { home, walk } = stand(DONE);
  // Nobody is left standing in it, and the way from the door to the fire stays open.
  for (let x = -3; x < -1; x += 0.2) for (let z = -2.2; z < 0.2; z += 0.2) {
    const to = outward(home, x, z);
    const p = walk(to.x, to.z, home.y);
    for (let i = 0; i < 5; i++) p.step(1 / 30, still);
    const at = inward(home, p.x, p.z);
    assert.ok(Math.abs(at.x) < HOUSE.w && Math.abs(at.z) < HOUSE.d, `out of the house from ${x.toFixed(1)}, ${z.toFixed(1)}`);
    const clear = Math.hypot(Math.max(0, at.x - bed.x - bed.w), Math.max(0, at.z - bed.z - bed.d));
    assert.ok(clear > 0.3, `in the bed at ${at.x.toFixed(2)}, ${at.z.toFixed(2)}`);
  }
  const from = outward(home, door.x, 1.9);
  const p = walk(from.x, from.z, home.y);
  go(p, home, 1.2, -0.3, 5);
  const at = inward(home, p.x, p.z);
  assert.ok(Math.hypot(at.x - 1.2, at.z + 0.3) < 0.6);
});

test('from either side of the bed a look at pillow or blanket offers sleep, and a look at the fire does not', () => {
  const solids = new Solids(plants.solids);
  const site = survey(open, 70, 622, 0.35, []);
  const h = { x: 70, z: 622, y: site.y, turn: 0.35, built: DONE };
  const home = new Homestead(plants, solids, { ...newHomestead(), axe: true, homes: [h] });
  const { bed, hearth } = HOUSE;
  const at = (from: readonly [number, number], to: readonly [number, number, number]): string | undefined => {
    const [f, t] = [outward(h, ...from), outward(h, to[0], to[2])];
    const eye = { ...f, y: h.y + 1.68 };
    const d = [t.x - eye.x, h.y + to[1] - eye.y, t.z - eye.z] as const;
    const n = Math.hypot(...d);
    return pickDeed(home.deeds(f.x, f.z), eye, { x: d[0] / n, y: d[1] / n, z: d[2] / n }, height)?.id;
  };
  const beside = bed.x + bed.w + 0.36;
  for (const from of [[beside, -1.9], [beside + 0.4, -1.5], [beside, -0.8], [beside + 0.2, -0.2], [bed.x + 0.3, bed.z + bed.d + 0.36]] as const) {
    for (const dz of [-0.75, 0, 0.6]) assert.equal(at(from, [bed.x + 0.35, 0.6, bed.z + dz]), 'bed', `from ${from}, at ${dz}`);
    assert.notEqual(at(from, [hearth.x, 0.7, hearth.z]), 'bed', `the fire from ${from}`);
  }
});
