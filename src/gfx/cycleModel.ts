import * as THREE from 'three';
import { AXLE, WHEEL, type Cycle } from '../game/cycle.ts';
import { Part } from './craft.ts';
import { Kit, type Finish } from './kit.ts';

const PAINT: Finish = { stuff: 'paint', tone: 0.1 };
const STEEL: Finish = { stuff: 'iron', tone: 1 };
const BRASS: Finish = { stuff: 'brass', tone: 0.6 };
const LEATHER: Finish = { stuff: 'wood', tone: 0.18 };
const CLOTH: Finish = { stuff: 'cloth', tone: 0.04 };
const WICKER: Finish = { stuff: 'rope', tone: 0.5 };

/** Where the fork turns: the top of the head tube, and its slope back. */
const HEAD = { y: 0.86, z: -0.44, rake: 0.3 } as const;
const CRANK = { y: 0.31, z: 0.06 } as const;

/** One wheel, turning round x, with its middle at 0. */
function wheel(): Kit {
  const k = new Kit();
  k.turn('z', Math.PI / 2, () => {
    k.lathe([[WHEEL - 0.035, -0.016], [WHEEL - 0.008, -0.02], [WHEEL, 0], [WHEEL - 0.008, 0.02], [WHEEL - 0.035, 0.016]], 30, { stuff: 'iron', tone: 1, sky: 0.75 });
    k.lathe([[WHEEL - 0.05, -0.013], [WHEEL - 0.032, -0.017], [WHEEL - 0.032, 0.017], [WHEEL - 0.05, 0.013], [WHEEL - 0.05, -0.013]], 30, BRASS);
    k.drum(0.027, -0.05, 0.05, 8, STEEL);
  });
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const b = a + (i % 2 ? 0.35 : -0.35);
    k.beam([i % 2 ? 0.035 : -0.035, Math.cos(b) * 0.025, Math.sin(b) * 0.025], [0, Math.cos(a) * (WHEEL - 0.04), Math.sin(a) * (WHEEL - 0.04)], 0.0035, 0.0035, STEEL);
  }
  return k;
}

/** A band of metal over a wheel, from one angle to another, counted from straight ahead over the top. */
function guard(k: Kit, z: number, from: number, to: number): void {
  const at = (a: number): [number, number] => [WHEEL + Math.sin(a) * (WHEEL + 0.045), z - Math.cos(a) * (WHEEL + 0.045)];
  for (let i = 0; i < 9; i++) {
    const [p, q] = [at(from + ((to - from) * i) / 9), at(from + ((to - from) * (i + 1.04)) / 9)];
    k.beam([0, ...p], [0, ...q], 0.062, 0.006, PAINT);
  }
}

function frame(): Kit {
  const k = new Kit();
  const tube = (a: readonly [number, number, number], b: readonly [number, number, number], r = 0.03): void => void k.beam(a, b, r, r, PAINT);
  const back = [0, WHEEL, AXLE] as const;
  const seat = [0, 0.86, 0.23] as const;
  const crank = [0, CRANK.y, CRANK.z] as const;
  tube([0, HEAD.y - 0.2, HEAD.z - 0.055], [0, HEAD.y, HEAD.z], 0.04);
  tube([0, HEAD.y - 0.16, HEAD.z - 0.045], crank, 0.036);
  tube([0, HEAD.y - 0.05, HEAD.z - 0.01], [0, 0.62, 0.155], 0.028);
  tube(crank, seat, 0.03);
  for (const s of [-1, 1]) {
    tube([s * 0.02, CRANK.y, CRANK.z + 0.02], [s * 0.05, back[1], back[2]], 0.02);
    tube([s * 0.02, 0.76, 0.215], [s * 0.05, back[1], back[2]], 0.018);
    // The carrier that holds the second seat, and its two pegs for the feet.
    k.beam([s * 0.09, 0.755, 0.3], [s * 0.11, 0.755, 0.98], 0.016, 0.016, STEEL);
    k.beam([s * 0.06, WHEEL, AXLE], [s * 0.1, 0.755, 0.8], 0.012, 0.012, STEEL);
    k.beam([s * 0.05, WHEEL + 0.02, AXLE - 0.08], [s * 0.2, WHEEL + 0.02, AXLE - 0.08], 0.022, 0.022, STEEL);
    // A rail to hold on to round the seat.
    k.beam([s * 0.17, 0.83, 0.86], [s * 0.16, 1.13, 0.93], 0.014, 0.014, STEEL);
  }
  k.beam([-0.16, 1.13, 0.93], [0.16, 1.13, 0.93], 0.05, 0.02, LEATHER);
  for (const z of [0.36, 0.6, 0.94]) k.beam([-0.11, 0.765, z], [0.11, 0.765, z], 0.014, 0.014, STEEL);
  k.box(0, 0.8, 0.68, 0.3, 0.05, 0.38, LEATHER);
  k.box(0, 0.842, 0.68, 0.32, 0.045, 0.4, CLOTH);
  // The saddle, on its springs.
  k.box(0, 0.925, 0.27, 0.19, 0.045, 0.15, LEATHER);
  k.box(0, 0.92, 0.16, 0.085, 0.035, 0.15, LEATHER);
  for (const s of [-1, 1]) k.beam([s * 0.06, 0.84, 0.26], [s * 0.065, 0.91, 0.3], 0.02, 0.02, STEEL);
  guard(k, AXLE, 0.9, 2.75);
  // Its stand is folded up; a small lamp sits under the carrier.
  k.box(0, 0.7, 1.0, 0.05, 0.05, 0.03, { stuff: 'paint', tone: 0.5 });
  return k;
}

/** What turns with the handlebars, hung from the head: y up along the fork, the wheel ahead. */
function fork(): Kit {
  const k = new Kit();
  const top = HEAD.y;
  const at = (y: number): number => HEAD.z - (top - y) * 0.27;
  for (const s of [-1, 1]) {
    k.beam([s * 0.045, 0.72, at(0.72)], [s * 0.05, WHEEL, -AXLE], 0.02, 0.028, PAINT);
    k.beam([s * 0.02, 1.06, at(1.06)], [s * 0.2, 1.1, at(1.06) - 0.02], 0.018, 0.018, STEEL);
    k.beam([s * 0.2, 1.1, at(1.06) - 0.02], [s * 0.29, 1.07, at(1.06) + 0.16], 0.018, 0.018, STEEL);
    k.beam([s * 0.277, 1.074, at(1.06) + 0.135], [s * 0.305, 1.06, at(1.06) + 0.245], 0.03, 0.03, LEATHER);
    k.beam([s * 0.2, 1.085, at(1.06) - 0.03], [s * 0.3, 1.045, at(1.06) + 0.1], 0.008, 0.012, STEEL);
  }
  k.beam([-0.06, 0.72, at(0.72)], [0.06, 0.72, at(0.72)], 0.03, 0.03, PAINT);
  k.beam([0, 0.72, at(0.72)], [0, 1.07, at(1.07)], 0.026, 0.026, STEEL);
  k.move(0.12, 1.115, at(1.06) + 0.01, () => k.lathe([[0.03, 0], [0.027, 0.018], [0.0001, 0.028]], 10, BRASS));
  guard(k, -AXLE, 0.55, 2.35);
  // A wicker basket, with its contents your own affair.
  const [x, y0, y1, z0, z1] = [0.17, 0.82, 1.03, at(1) - 0.34, at(1) - 0.09];
  for (let i = 0; i <= 4; i++) {
    const y = y0 + ((y1 - y0) * i) / 4;
    const w = x * (0.82 + 0.045 * i);
    for (const z of [z0, z1]) k.beam([-w, y, z], [w, y, z], 0.016, 0.03, WICKER);
    for (const s of [-w, w]) k.beam([s, y, z0], [s, y, z1], 0.016, 0.03, WICKER);
  }
  for (let i = 0; i <= 6; i++) {
    const u = -1 + i / 3;
    for (const z of [z0, z1]) k.beam([u * x * 0.82, y0, z], [u * x, y1 + 0.012, z], 0.014, 0.01, WICKER);
  }
  k.box(0, y0, (z0 + z1) / 2, x * 1.64, 0.012, z1 - z0, WICKER);
  k.beam([0, 0.9, z1], [0, 0.9, at(0.9)], 0.02, 0.02, STEEL);
  k.move(0, 0.755, at(0.75) - 0.075, () => k.turn('x', -Math.PI / 2, () => k.lathe([[0.028, -0.04], [0.045, 0.02], [0.05, 0.03], [0.0001, 0.032]], 12, BRASS)));
  return k;
}

function cranks(): Kit {
  const k = new Kit();
  k.turn('z', Math.PI / 2, () => {
    k.lathe([[0.07, -0.062], [0.088, -0.062], [0.088, -0.056], [0.07, -0.056], [0.07, -0.062]], 20, STEEL, { sharp: true });
    k.drum(0.02, -0.085, 0.085, 8, STEEL);
  });
  for (let i = 0; i < 5; i++) k.turn('x', (i / 5) * Math.PI * 2, () => k.beam([0.059, 0, 0], [0.059, 0.078, 0], 0.008, 0.014, STEEL));
  for (const s of [-1, 1]) k.beam([s * 0.085, 0, 0], [s * 0.095, s * 0.165, 0], 0.014, 0.024, STEEL);
  return k;
}

/** The cycle, with everything on it that turns. */
export class CycleModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  private readonly frame = new Part(frame(), 'cycle');
  private readonly fork = new Part(fork(), 'handlebars');
  private readonly wheels: readonly Part[];
  private readonly cranks = new Part(cranks(), 'cranks');
  private readonly pedals: readonly Part[];
  private readonly chain: Part;
  /** Where it is, for whoever sits on it. */
  readonly pose = new THREE.Matrix4();
  private stood = 0;

  constructor() {
    const rim = wheel().build();
    this.wheels = [new Part(rim, 'front wheel'), new Part(rim, 'back wheel')];
    const p = new Kit();
    p.box(0, 0, 0, 0.09, 0.022, 0.075, LEATHER);
    const tread = p.build();
    this.pedals = [new Part(tread, 'pedal'), new Part(tread, 'pedal')];
    const c = new Kit();
    for (const y of [0.083, -0.083]) c.beam([0.059, CRANK.y + y, CRANK.z], [0.059, WHEEL + y * 0.42, AXLE], 0.006, 0.01, STEEL);
    this.chain = new Part(c, 'chain');
    for (const q of [this.frame, this.fork, ...this.wheels, this.cranks, ...this.pedals, this.chain]) {
      this.group.add(q.mesh);
      this.shadows.add(q.shadow);
    }
  }

  update(dt: number, c: Cycle, eye: THREE.Vector3): void {
    const { x, z, yaw, riding } = c.state;
    const far = Math.hypot(x - eye.x, z - eye.z);
    this.group.visible = far < 260;
    this.shadows.visible = far < 90;
    // Left alone it leans on its stand, with the front wheel turned in.
    this.stood += ((riding ? 0 : 1) - this.stood) * (dt > 0 ? Math.min(1, dt * 7) : 1);
    this.pose.makeRotationFromEuler(new THREE.Euler(c.pitch, yaw, c.lean + this.stood * 0.13, 'YXZ')).setPosition(x, c.y, z);
    if (!this.group.visible) return;
    const at = (m: THREE.Matrix4): THREE.Matrix4 => this.pose.clone().multiply(m);
    const turn = (mx: number, my: number, mz: number, a: number): THREE.Matrix4 => new THREE.Matrix4().makeRotationX(a).setPosition(mx, my, mz);
    this.frame.put(this.pose);
    this.chain.put(this.pose);
    const head = new THREE.Vector3(0, HEAD.y, HEAD.z);
    const steer = c.bars * (0.1 + 0.42 / (1 + Math.abs(c.speed) * 0.5)) + this.stood * 0.35;
    const bars = new THREE.Matrix4().makeTranslation(head.x, head.y, head.z)
      .multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(0, 1, 0.27).normalize(), steer))
      .multiply(new THREE.Matrix4().makeTranslation(-head.x, -head.y, -head.z));
    this.fork.put(at(bars));
    // Rolling ahead, towards -z, turns a wheel about -x.
    const round = -c.rolled / WHEEL;
    this.wheels[0]!.put(at(bars.clone().multiply(turn(0, WHEEL, -AXLE, round))));
    this.wheels[1]!.put(at(turn(0, WHEEL, AXLE, round)));
    const crank = -c.pedalled * Math.PI * 2;
    this.cranks.put(at(turn(0, CRANK.y, CRANK.z, crank)));
    this.pedals.forEach((p, i) => {
      const s = i ? -1 : 1;
      p.put(at(new THREE.Matrix4().makeTranslation(s * 0.145, CRANK.y + s * Math.cos(crank) * 0.165, CRANK.z + s * Math.sin(crank) * 0.165)));
    });
  }
}
