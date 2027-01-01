import * as THREE from 'three';
import type { Make } from '../game/boat.ts';
import type { Crew, Person, Who } from '../game/crew.ts';
import { HOUSE, type Berth } from '../game/homes.ts';
import { Part } from './craft.ts';
import { quilt, SIDE } from './quilt.ts';
import { Figure, IDLE, type Doing } from './figure.ts';
import { Kit, type Finish } from './kit.ts';
import { can } from './farmModel.ts';
import { axe, log } from './woodsModel.ts';

/** How long each of them is, lying down. */
const LYING: Record<Who, number> = { juno: 1.7, tam: 1.79 };

const WOOD: Finish = { stuff: 'wood', tone: 0.85 };

export function hammer(k: Kit): void {
  k.beam([0, -0.05, 0], [0, 0.3, 0], 0.026, 0.032, WOOD);
  k.box(0.012, 0.31, 0, 0.12, 0.04, 0.04, { stuff: 'iron', tone: 1 });
}

/** A folding rule, half open: four yellow lengths with brass between them. */
function rule(k: Kit): void {
  const joint = [[0, 0], [0.23, 0.05], [0.46, -0.02], [0.69, 0.03], [0.9, 0]] as const;
  for (let i = 0; i < 4; i++) {
    const [a, b] = [joint[i]!, joint[i + 1]!];
    k.beam([a[0], a[1], i * 0.004], [b[0], b[1], i * 0.004], 0.005, 0.026, { stuff: 'limewash', tone: 0.9 });
    k.box(b[0], b[1], i * 0.004, 0.02, 0.03, 0.012, { stuff: 'brass', tone: 0.6 });
  }
}

function load(): Kit {
  const k = new Kit();
  for (const [y, z] of [[0, -0.09], [0, 0.09], [0.15, 0]] as const) k.move(0, y, z, () => log(k, 1.5, 0.082, 0.3));
  return k;
}

/** Draws the one who is not you, with whatever is in the hands. */
export class CrewModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  readonly figures: Record<Who, Figure> = { juno: new Figure('juno'), tam: new Figure('tam') };
  private readonly axe: Part;
  private readonly hammer: Part;
  private readonly can: Part;
  private readonly rule: Part;
  private readonly load = new Part(load(), 'logs on the shoulder');
  /** The blanket over one sleeper, and over two. */
  private readonly quilts = [new Part(quilt([1]), 'blanket over one', { twoSided: true }), new Part(quilt([1, -1]), 'blanket over two', { twoSided: true })] as const;
  private speed = 0;

  constructor() {
    const part = (make: (k: Kit) => void, name: string): Part => {
      const k = new Kit();
      make(k);
      return new Part(k, name);
    };
    this.axe = part(axe, 'the other axe');
    this.hammer = part(hammer, 'hammer');
    this.can = part(can, 'the other can');
    this.rule = part(rule, 'folding rule');
    for (const p of [this.axe, this.hammer, this.can, this.rule, this.load, ...this.quilts]) {
      p.put(null);
      this.group.add(p.mesh);
      this.shadows.add(p.shadow);
    }
    for (const f of Object.values(this.figures)) {
      f.hide();
      this.group.add(f.mesh);
      this.shadows.add(f.shadow);
    }
  }

  /** Whoever sleeps lies on the back under the blanket, head to the wall, the first of them next to the room. */
  sleep(dt: number, { bed: at, who }: { bed: Berth; who: readonly Who[] }): void {
    for (const p of [this.axe, this.hammer, this.can, this.rule, this.load]) p.put(null);
    const { bed } = HOUSE;
    // The blanket and the pillows were made for the bed of a pegged-out house, so any other bed is moved there.
    const house = new THREE.Matrix4().makeRotationY(at.turn).setPosition(at.x, at.y, at.z).multiply(new THREE.Matrix4().makeTranslation(-bed.x, 0, -bed.z));
    for (const f of Object.values(this.figures)) f.hide();
    who.forEach((name, i) => {
      const root = house.clone()
        .multiply(new THREE.Matrix4().makeTranslation(bed.x + (i ? -1 : 1) * SIDE, bed.tall + 0.115, bed.z - bed.d + 0.1 + LYING[name]))
        .multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
      this.figures[name].stand(dt, 0, 0, 0, Math.PI, { ...IDLE, asleep: true, look: [i ? -0.22 : 0.3, 0] }, root);
    });
    this.quilts.forEach((q, i) => q.put(i === who.length - 1 ? house : null));
  }

  /** Whoever you are, seen from behind, on a bench. */
  seat(dt: number, who: Who, at: { x: number; y: number; z: number; yaw: number }, look: number): void {
    this.figures[who].stand(dt, at.x, at.y + HOUSE.stool.tall, at.z, at.yaw, { ...IDLE, act: 'sit', look: [look, 0] });
  }

  /** `boat` is where the boat or the cycle is, if the two of you sit on one. */
  update(dt: number, crew: Crew, eye: THREE.Vector3, boat: { pose: THREE.Matrix4; bench: Pick<Make['bench'], 'x' | 'y' | 'z'>; yaw?: number } | null): void {
    for (const q of this.quilts) q.put(null);
    const { mate, you } = crew;
    this.figures[you.who].hide();
    const f = this.figures[mate.who];
    const b = mate.body;
    const tools = [this.axe, this.hammer, this.can, this.rule, this.load];
    // Nobody looks out from inside a head.
    if (Math.hypot(b.x - eye.x, b.z - eye.z) > 500 || Math.hypot(b.x - eye.x, b.y + 1.55 - eye.y, b.z - eye.z) < 0.6) {
      f.hide();
      for (const t of tools) t.put(null);
      return;
    }
    const now = Math.hypot(b.vx, b.vz);
    this.speed = dt > 0 ? this.speed + (now - this.speed) * Math.min(1, dt * 10) : now;
    const doing: Doing = {
      ...IDLE, stride: b.stride, speed: this.speed, act: mate.act, phase: mate.phase, carry: mate.logs > 0, swimming: b.swimming, look: this.glance(mate, eye),
    };
    if (boat) f.stand(dt, boat.bench.x, boat.bench.y, boat.bench.z, boat.yaw ?? -Math.PI / 2, doing, boat.pose);
    else f.stand(dt, b.x, b.y + (mate.act === 'sit' ? HOUSE.stool.tall : 0), b.z, b.yaw, doing);
    const near = Math.hypot(b.x - eye.x, b.z - eye.z) < 120;
    const act = near ? mate.act : 'none';
    const held = (part: Part, on: boolean, m: () => THREE.Matrix4): void => part.put(on ? m() : null);
    held(this.axe, act === 'chop', () => f.right.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI)).multiply(new THREE.Matrix4().makeTranslation(0, -0.16, 0)));
    held(this.hammer, act === 'hammer', () => f.right.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI)));
    // The can hangs level from the hand, its spout ahead and tipped down.
    held(this.can, act === 'water', () => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, b.yaw + Math.PI / 2, -0.5, 'YXZ')).multiply(new THREE.Matrix4().makeTranslation(0, -0.31, 0)).premultiply(new THREE.Matrix4().makeTranslation(...new THREE.Vector3().setFromMatrixPosition(f.right).toArray())));
    // The rule is held between both hands.
    held(this.rule, act === 'measure', () => {
      const [r, l] = [new THREE.Vector3().setFromMatrixPosition(f.right), new THREE.Vector3().setFromMatrixPosition(f.left)];
      const x = l.clone().sub(r);
      const long = x.length();
      x.normalize();
      const y = new THREE.Vector3(0, 1, 0).addScaledVector(x, -x.y).normalize();
      return new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)).scale(new THREE.Vector3(long / 0.9 + 0.12, 1, 1)).setPosition(r.addScaledVector(x, -0.05));
    });
    held(this.load, near && mate.logs > 0, () => f.back.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2 + 0.12).setPosition(0.165, 1.5, 0.05)));
  }

  /** People look at whoever is close, as far as a neck goes. */
  private glance(p: Person, eye: THREE.Vector3): [number, number] {
    if (p.act !== 'none' && p.act !== 'wave' && p.act !== 'talk' && p.act !== 'sit' && p.act !== 'ride') return [0, 0];
    const b = p.body;
    const [dx, dy, dz] = [eye.x - b.x, eye.y - b.y - 1.55, eye.z - b.z];
    const far = Math.hypot(dx, dz);
    if (far > 7 || far < 0.3) return [0, 0];
    const yaw = Math.atan2(-dx, -dz) - (p.act === 'sit' ? b.yaw : b.yaw);
    const off = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    if (Math.abs(off) > 1.5) return [0, 0];
    return [Math.max(-0.95, Math.min(0.95, off)), Math.max(-0.4, Math.min(0.4, Math.atan2(dy, far)))];
  }
}
