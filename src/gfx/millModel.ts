import * as THREE from 'three';
import { makeRng } from '../core/noise.ts';
import { BRAKE_WHEEL, insideMill, NUT_ANGLE, PITCH, SPINDLE, SPUR_WHEEL, TAIL, type Mill } from '../game/mill.ts';
import { WHEELS } from '../game/save.ts';
import { MILL, WHEEL_SPOTS } from '../world/layout.ts';
import type { Ground } from '../world/terrain.ts';
import { Part } from './craft.ts';
import { Kit, type Finish } from './kit.ts';

const wood = (tone = 0.5, sky = 1): Finish => ({ stuff: 'wood', tone, sky });
const IN = 0.42;
/** Turns the nut so that its teeth fall in the gaps of the great wheel where they meet. */
const MESH = ((0.5 - (NUT_ANGLE * SPUR_WHEEL + (NUT_ANGLE + Math.PI) * 18) / (Math.PI * 2)) * Math.PI * 2) / 18;
const SPUR_Y = 2.72;
const HUB_Y = 1.42;
const HUB_OUT = 4.45;
const TILT = 0.11;

const wall = (y: number): number => MILL.outer - 1.05 * (y / MILL.height);

function tower(): Kit {
  const k = new Kit();
  const lime: Finish = { stuff: 'limewash' };
  const inside: Finish = { stuff: 'limewash', sky: IN };
  const gap = MILL.doorHalf / MILL.outer;
  const { door, height } = MILL;
  const round = { from: door + gap, to: door + Math.PI * 2 - gap };
  k.lathe([[wall(-1.2) + 0.12, -1.2], [wall(0.25) + 0.1, 0.25], [wall(0.4), 0.4], [wall(2.24), 2.24]], 40, lime, round);
  k.lathe([[wall(2.16), 2.16], [wall(6), 6], [wall(height), height]], 44, lime);
  k.lathe([[MILL.inner, 0], [MILL.inner - 0.2, 2.24]], 36, inside, { ...round, inside: true });
  k.lathe([[MILL.inner - 0.19, 2.16], [MILL.inner - 0.75, height]], 36, inside, { inside: true });
  k.lathe([[wall(height), height], [MILL.inner - 0.75, height]], 36, { stuff: 'wood', tone: 0.3 }, { sharp: true });
  // Floor of worn flags.
  k.lathe([[0.001, 0.02], [MILL.inner + 0.02, 0.02]], 32, { stuff: 'stone', tone: 0.4, sky: IN + 0.05 }, { inside: true, sharp: true });
  // The doorway: posts, lintel, step, and a door that stands open.
  k.turn('y', -door, () => {
    const mid = (MILL.inner + MILL.outer) / 2;
    const deep = MILL.outer - MILL.inner + 0.24;
    for (const s of [-1, 1]) k.box(mid, 1.05, s * (MILL.doorHalf + 0.06), deep, 2.5, 0.16, wood(0.32));
    k.box(mid, 2.2, 0, deep + 0.05, 0.2, MILL.doorHalf * 2 + 0.44, wood(0.3));
    k.box(MILL.outer + 0.28, -0.06, 0, 0.75, 0.2, 1.7, { stuff: 'stone', tone: 0.55 });
    k.move(MILL.outer + 0.02, 0, MILL.doorHalf + 0.05, () => k.turn('y', -0.32, () => {
      for (let i = 0; i < 6; i++) k.box(0.05, 1.08, 0.12 + i * 0.215, 0.05, 2.02, 0.2, { stuff: 'paint', tone: 0.1 });
      for (const y of [0.4, 1.7]) k.box(0.09, y, 0.66, 0.035, 0.09, 1.26, { stuff: 'iron' });
    }));
  });
  // Small deep windows, which glow at night once someone is home.
  for (const [angle, y] of [[-0.6, 4.6], [1.9, 5.4], [3.4, 4.2], [4.9, 6.9], [0.7, 7.6]] as const) {
    k.turn('y', -angle, () => {
      const r = wall(y);
      k.box(r + 0.01, y, 0, 0.12, 0.86, 0.66, wood(0.35));
      k.box(r + 0.045, y, 0, 0.1, 0.68, 0.48, { stuff: 'glass', glow: 5 });
      k.box(r + 0.1, y, 0, 0.04, 0.68, 0.045, { stuff: 'paint', tone: 0.9 });
      k.box(r + 0.1, y, 0, 0.04, 0.045, 0.48, { stuff: 'paint', tone: 0.9 });
      k.box(r + 0.12, y - 0.48, 0, 0.3, 0.08, 0.84, { stuff: 'stone', tone: 0.7 });
      k.box(MILL.inner - 0.2 - 0.55 * (y / MILL.height), y, 0, 0.06, 0.66, 0.46, { stuff: 'glass', sky: IN, glow: 1 });
    });
  }
  // Beams that carry the shafts, and the stair-less ladder to the cap.
  for (const y of [2.2, 5.9, 9.4]) {
    for (const s of [-1, 1]) k.box(0, y, s * 0.36, (MILL.inner - 0.08 * y + 0.55) * 2, 0.24, 0.22, wood(0.35, IN));
  }
  // A stone under each end, and an iron strap round it, or the beams seem to stop at the wall.
  for (const y of [2.2, 5.9, 9.4]) {
    const r = MILL.inner - 0.19 - 0.56 * ((y - 2.16) / (MILL.height - 2.16));
    for (const e of [-1, 1]) for (const s of [-1, 1]) {
      k.box(e * r, y - 0.23, s * 0.38, 0.52, 0.22, 0.42, { stuff: 'stone', tone: 0.6, sky: IN });
      k.box(e * (r - 0.02), y - 0.4, s * 0.38, 0.3, 0.14, 0.32, { stuff: 'stone', tone: 0.6, sky: IN });
      k.box(e * (r - 0.36), y, s * 0.36, 0.07, 0.27, 0.25, { stuff: 'iron', sky: IN });
    }
  }
  // The rule cut into the lowest one: eight short strokes to one long, on its side and underneath.
  for (let i = 0; i < 9; i++) {
    const [at, long] = [-1.95 + i * 0.075 + (i === 8 ? 0.09 : 0), i === 8 ? 0.17 : 0.1];
    k.box(at, 2.2, -0.472, 0.022, long, 0.012, { stuff: 'paint', tone: 0.9, sky: IN });
    k.box(at, 2.078, -0.36, 0.022, 0.012, long, { stuff: 'paint', tone: 0.9, sky: IN });
  }
  k.beam([-2.5, 0.05, 1.7], [-1.9, 9.6, 1.05], 0.09, 0.06, wood(0.6, IN));
  k.beam([-2.2, 0.05, 2.1], [-1.6, 9.6, 1.45], 0.09, 0.06, wood(0.6, IN));
  for (let i = 1; i < 26; i++) {
    const t = i / 26;
    k.beam([-2.5 + 0.6 * t, 9.6 * t, 1.7 - 0.65 * t], [-2.2 + 0.6 * t, 9.6 * t, 2.1 - 0.65 * t], 0.045, 0.045, wood(0.7, IN));
  }
  // The stone's frame, its hopper, the meal spout and the bin.
  const { x, z } = SPINDLE;
  k.move(x, 0, z, () => {
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(a * 0.62, 0.36, b * 0.62, 0.17, 0.72, 0.17, wood(0.4, IN));
    k.box(0, 0.74, 0, 1.5, 0.12, 1.5, wood(0.45, IN));
    k.drum(0.6, 0.8, 1.02, 28, { stuff: 'stone', tone: 0.75, sky: IN });
    k.lathe([[0.72, 0.8], [0.72, 1.3]], 28, wood(0.62, IN), {});
    k.lathe([[0.69, 1.3], [0.69, 0.8]], 28, wood(0.5, IN), {});
    k.drum(0.045, 1.0, 3.3, 8, { stuff: 'iron', sky: IN });
    k.turn('y', 0.9, () => {
      k.at(new THREE.Matrix4().makeRotationZ(-0.62).setPosition(0.86, 0.66, 0), () => k.box(0, 0, 0, 0.6, 0.05, 0.26, wood(0.5, IN)));
      k.box(1.32, 0.05, 0, 0.62, 0.06, 0.8, wood(0.4, IN));
      for (const s of [-1, 1]) {
        k.box(1.32 + s * 0.31, 0.26, 0, 0.05, 0.42, 0.8, wood(0.55, IN));
        k.box(1.32, 0.26, s * 0.4, 0.62, 0.42, 0.05, wood(0.55, IN));
      }
    });
  });
  // The brake rope, sacks along the wall, and the miller's beam with its rule.
  k.turn('y', -(door + 0.42), () => k.drum(0.014, 0.9, 9.6, 5, { stuff: 'rope', sky: IN }));
  k.turn('y', -(door - 0.36), () => k.beam([2.86, 1.1, 0], [2.5, 9.9, 0], 0.03, 0.03, { stuff: 'rope', sky: IN }));
  const rng = makeRng(8);
  for (let i = 0; i < 7; i++) {
    const a = door - 1.0 - i * 0.24;
    const r = 2.8 - (i % 2) * 0.12;
    k.move(Math.cos(a) * r, 0.02, Math.sin(a) * r, () => {
      const h = 0.55 + rng() * 0.15;
      k.lathe([[0.001, 0], [0.24, 0.02], [0.29, h * 0.4], [0.24, h * 0.8], [0.09, h], [0.14, h + 0.12]], 10, { stuff: 'cloth', tone: rng(), sky: IN + 0.05 });
    });
  }
  // The lantern on its hook.
  k.move(LANTERN.x, LANTERN.y - 0.1, LANTERN.z, () => {
    k.drum(0.01, 0.2, 0.45, 4, { stuff: 'iron', sky: IN });
    k.drum(0.085, 0.16, 0.2, 8, { stuff: 'iron', sky: IN });
    k.drum(0.06, 0, 0.16, 8, { stuff: 'glass', glow: 60, sky: 0.7 });
    k.drum(0.085, -0.03, 0, 8, { stuff: 'iron', sky: IN });
  });
  return k;
}
export const LANTERN = { x: 0.95, y: 1.84, z: 0.36 } as const;

/** The cap faces along +x. Its floor is at the top of the tower. */
function cap(): Kit {
  const k = new Kit();
  const dome: (readonly [number, number])[] = [
    [3.32, -0.22], [3.42, 0.02], [3.28, 0.5], [3.02, 1.15], [2.5, 1.85], [1.75, 2.45], [0.9, 2.82], [0.3, 3.05], [0.05, 3.5],
  ];
  k.lathe(dome, 40, { stuff: 'shingle' });
  k.lathe(dome.slice(1, 8).map(([r, y]) => [r - 0.09, y] as const), 28, wood(0.35, IN), { inside: true });
  // The front boards around the shaft, and a little gable over it.
  k.box(3.02, 1.3, 0, 0.5, 1.7, 1.6, wood(0.5));
  k.beam([2.4, 2.45, -0.95], [3.75, 2.32, -0.95], 0.1, 0.06, wood(0.4));
  for (const s of [-1, 1]) {
    k.at(new THREE.Matrix4().makeRotationX(s * 0.72).setPosition(3.0, 2.3, s * 0.42), () => k.box(0, 0, 0, 1.6, 0.07, 1.22, { stuff: 'shingle' }));
  }
  for (const s of [-1, 1]) k.box(-0.1, 0.12, s * 1.5, 5.6, 0.26, 0.24, wood(0.35, IN));
  // The tail pole and its braces, down to a winch near the ground.
  const drop = TAIL.y - MILL.height;
  k.beam([-2.9, 0.35, 0], [-TAIL.out, drop, 0], 0.24, 0.24, wood(0.55));
  for (const s of [-1, 1]) {
    k.beam([-0.6, 0.1, s * 3.15], [-TAIL.out + 0.5, drop + 0.75, s * 0.12], 0.15, 0.15, wood(0.55));
    k.beam([-2.6, 1.6, s * 1.4], [-6.2, drop * 0.55, s * 0.1], 0.11, 0.11, wood(0.6));
  }
  k.move(-TAIL.out + 0.1, drop + 0.05, 0, () => {
    k.turn('x', Math.PI / 2, () => k.drum(0.11, -0.42, 0.42, 10, wood(0.4)));
    for (let i = 0; i < 4; i++) k.turn('z', (i * Math.PI) / 4, () => k.box(0, 0, 0.36, 0.055, 1.15, 0.055, wood(0.7)));
    for (const s of [-1, 1]) k.box(0.1, -0.35, s * 0.24, 0.12, 1.0, 0.1, wood(0.5));
  });
  return k;
}

/** The sails turn in the plane of x and y; the shaft runs back along -z into the cap. */
function sails(): Kit {
  const k = new Kit();
  k.turn('x', Math.PI / 2, () => {
    k.lathe([[0.24, -5.4], [0.27, -4.6], [0.3, -1.4], [0.33, -0.2]], 10, wood(0.4));
    k.drum(0.4, -0.35, 0.35, 8, { stuff: 'iron' });
    k.drum(0.18, 0.35, 0.5, 8, { stuff: 'iron' });
  });
  // The brake wheel, with its pegs towards the upright shaft.
  k.move(0, 0, -3.62, () => k.turn('x', -Math.PI / 2, () => k.gear(BRAKE_WHEEL, PITCH, 0.16, wood(0.5, IN), true)));
  for (let i = 0; i < 4; i++) {
    k.turn('z', (i * Math.PI) / 2, () => {
      k.move(0, 0, i % 2 ? 0.13 : -0.13, () => {
        k.beam([0, 0, 0], [0, 8.7, 0], 0.24, 0.2, wood(0.75));
        k.turn('y', 0.2, () => {
          for (let y = 1.9; y < 8.65; y += 0.56) k.box(0.62, y, 0.1, 1.95, 0.06, 0.05, wood(0.8));
          for (const x of [-0.32, 0.63, 1.57]) k.box(x, 5.22, 0.14, 0.06, 6.75, 0.045, wood(0.8));
        });
      });
    });
  }
  return k;
}

function cloths(furled: boolean): Kit {
  const k = new Kit();
  const V = THREE.Vector3;
  for (let i = 0; i < 4; i++) {
    k.turn('z', (i * Math.PI) / 2, () => k.move(0, 0, i % 2 ? 0.13 : -0.13, () => k.turn('y', 0.2, () => {
      if (furled) {
        k.beam([0.06, 1.95, 0.24], [0.06, 8.5, 0.24], 0.17, 0.15, { stuff: 'cloth', tone: 0.3 });
        return;
      }
      const columns = 5;
      for (let c = 0; c < columns; c++) {
        const u = (c / columns) * 1.86;
        const w = 1.86 / columns;
        for (let r = 0; r < 3; r++) {
          const y = 1.95 + r * 2.19;
          const f: Finish = { stuff: 'cloth', tone: 0.6 };
          k.face([new V(-0.3 + u, y, 0.2), new V(-0.3 + u + w, y, 0.2), new V(-0.3 + u + w, y + 2.19, 0.2), new V(-0.3 + u, y + 2.19, 0.2)], f, u);
        }
      }
    })));
  }
  return k;
}

function upright(): Kit {
  const k = new Kit();
  k.drum(0.17, 0.1, 10.55, 8, wood(0.42, IN));
  k.move(0, SPUR_Y, 0, () => k.gear(SPUR_WHEEL, PITCH, 0.15, wood(0.5, IN)));
  k.drum(0.2, 0.02, 0.16, 8, { stuff: 'iron', sky: IN });
  return k;
}

const T = (x: number, y: number, z: number): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(x, y, z);
const RX = (a: number): THREE.Matrix4 => new THREE.Matrix4().makeRotationX(a);
const RY = (a: number): THREE.Matrix4 => new THREE.Matrix4().makeRotationY(a);
const RZ = (a: number): THREE.Matrix4 => new THREE.Matrix4().makeRotationZ(a);

export class MillModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  private readonly tower = new Part(tower(), 'mill tower');
  private readonly cap = new Part(cap(), 'mill cap');
  private readonly sails = new Part(sails(), 'mill sails');
  private readonly set = new Part(cloths(false), 'sail cloth', { twoSided: true, billow: 0.16 });
  private readonly furled = new Part(cloths(true), 'furled cloth');
  private readonly upright = new Part(upright(), 'mill shaft');
  private readonly runner: Part;
  private readonly meal: Part;
  private readonly wheels = new Map<number, Part>();
  private readonly ground: Ground;
  private readonly base = T(MILL.x, MILL.y, MILL.z);

  constructor(ground: Ground) {
    this.ground = ground;
    const stone = new Kit();
    stone.drum(0.6, 1.05, 1.27, 28, { stuff: 'stone', tone: 0.85, sky: IN });
    stone.box(0.33, 1.29, 0, 0.3, 0.05, 0.09, { stuff: 'iron', sky: IN });
    stone.box(-0.33, 1.29, 0, 0.3, 0.05, 0.09, { stuff: 'iron', sky: IN });
    this.runner = new Part(stone, 'runner stone');
    const heap = new Kit();
    heap.lathe([[0.001, 0.36], [0.12, 0.31], [0.3, 0.1], [0.34, 0]], 14, { stuff: 'flour', sky: IN + 0.12 });
    this.meal = new Part(heap, 'meal');
    for (const teeth of WHEELS) this.wheels.set(teeth, new Part(new Kit().gear(teeth, PITCH, 0.13, wood(0.95, 1)), `wheel ${teeth}`));
    for (const p of [
      this.tower, this.cap, this.sails, this.set, this.furled, this.upright, this.runner, this.meal, ...this.wheels.values(),
    ]) {
      this.group.add(p.mesh);
      this.shadows.add(p.shadow);
    }
    this.tower.put(this.base);
  }

  /** `free` lists the wheels still lying where they were found; the rest are carried or fitted. */
  update(mill: Mill, taken: readonly number[], night: number): void {
    const s = mill.state;
    const cap = this.base.clone().multiply(T(0, MILL.height, 0)).multiply(RY(-s.cap));
    this.cap.put(cap);
    const hub = cap.clone().multiply(T(HUB_OUT, HUB_Y, 0)).multiply(RZ(TILT)).multiply(RY(Math.PI / 2)).multiply(RZ(-mill.sails));
    this.sails.put(hub);
    this.set.put(s.cloths ? hub : null);
    this.furled.put(s.cloths ? null : hub);
    const shaft = s.wallower ? (mill.sails * BRAKE_WHEEL) / s.wallower : 0;
    this.upright.put(this.base.clone().multiply(RY(shaft)));
    const stone = s.nut ? MESH - (shaft * SPUR_WHEEL) / s.nut : 0;
    const spindle = this.base.clone().multiply(T(SPINDLE.x, 0, SPINDLE.z)).multiply(RY(stone));
    this.runner.put(spindle);
    // The heap sits in the bin and grows out of its floor.
    this.meal.put(mill.flour > 0.01
      ? this.base.clone().multiply(T(SPINDLE.x, 0, SPINDLE.z)).multiply(RY(0.9)).multiply(T(1.32, 0.09, 0))
        .multiply(new THREE.Matrix4().makeScale(0.55 + 0.4 * mill.flour, 0.3 + 0.9 * mill.flour, 0.6 + 0.5 * mill.flour))
      : null);
    for (const [teeth, part] of this.wheels) {
      const spot = WHEEL_SPOTS[teeth]!;
      part.shelter(taken.includes(teeth) || insideMill(spot.x, spot.z) ? IN : 1);
      if (s.wallower === teeth) {
        part.put(this.base.clone().multiply(T(0, MILL.height + HUB_Y - 0.92, 0)).multiply(RY(shaft)));
      } else if (s.nut === teeth) part.put(spindle.clone().multiply(T(0, SPUR_Y, 0)));
      else if (taken.includes(teeth)) part.put(null);
      else part.put(this.lying(teeth));
    }
    this.tower.lit(s.mended ? 0.15 + night * 0.6 : 0.12);
  }

  private lying(teeth: number): THREE.Matrix4 {
    const spot = WHEEL_SPOTS[teeth]!;
    const indoors = insideMill(spot.x, spot.z);
    const y = indoors ? MILL.y : this.ground.height(spot.x, spot.z);
    return T(spot.x, y + spot.lift, spot.z).multiply(RY(spot.turn)).multiply(RX(spot.lean));
  }
}
