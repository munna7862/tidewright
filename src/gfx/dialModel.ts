import * as THREE from 'three';
import { REACH, type Dial } from '../game/dial.ts';
import { MERROW } from '../world/layout.ts';
import type { Ground } from '../world/terrain.ts';
import type { Solids } from '../world/scatter.ts';
import { Part } from './craft.ts';
import { Kit, type Finish } from './kit.ts';

const V = THREE.Vector3;
const iron: Finish = { stuff: 'iron' };
const brass: Finish = { stuff: 'brass' };
const oak = (tone = 0.5): Finish => ({ stuff: 'wood', tone });
const FACE = { y: 3.6, r: 1.5, z: -1.72 } as const;
/** The hand swings this far either way from upright. */
const SWEEP = 2.3;

/** A stout round house with a great dial towards the island. Built round its own foot, dial towards -z. */
function house(): Kit {
  const k = new Kit();
  const lime: Finish = { stuff: 'limewash', tone: 0.9 };
  k.lathe([[1.95, -1.2], [1.9, 0.3], [1.72, 0.42], [1.6, 2.6], [1.56, 5.3]], 36, lime);
  k.lathe([[1.56, 5.3], [1.78, 5.34], [1.78, 5.46], [1.7, 5.5]], 36, { stuff: 'stone', tone: 0.75 });
  k.lathe([[1.86, 5.44], [0.9, 6.35], [0.12, 6.95]], 28, { stuff: 'shingle' });
  k.lathe([[0.12, 6.9], [0.05, 7.1], [0.04, 8.0], [0.001, 8.02]], 8, iron);
  // A brass moon on the roof.
  k.move(0, 8.2, 0, () => {
    for (let i = 0; i < 12; i++) {
      const p = (t: number, r: number, off: number): THREE.Vector3 => new V(Math.cos(t) * r + off, Math.sin(t) * r, 0);
      const [a, b] = [0.75 + (i / 12) * 4.8, 0.75 + ((i + 1) / 12) * 4.8];
      const thin = (t: number): number => 0.34 - 0.17 * Math.sin(((t - 0.75) / 4.8) * Math.PI);
      const c = [p(a, 0.34, 0), p(b, 0.34, 0), p(b, thin(b), 0.02), p(a, thin(a), 0.02)];
      k.face(c, brass);
      k.face(c.slice().reverse(), brass);
    }
  });
  // The dial: a cream face in a stone ring, with a bar for every half metre and a dot between.
  k.move(0, FACE.y, FACE.z, () => k.turn('x', -Math.PI / 2, () => {
    k.lathe([[FACE.r + 0.2, -0.45], [FACE.r + 0.2, 0.06], [FACE.r + 0.02, 0.1], [FACE.r, 0.03]], 44, { stuff: 'stone', tone: 0.7 });
    k.lathe([[FACE.r + 0.02, 0.03], [0.001, 0.03]], 44, { stuff: 'limewash', tone: 1 });
  }));
  for (let i = -12; i <= 12; i++) {
    const a = (i / 12) * SWEEP;
    const big = i % 5 === 0;
    if (!big && Math.abs(i) > 10) continue;
    k.move(0, FACE.y, FACE.z - 0.05, () => k.turn('z', a, () => {
      if (big) k.box(0, FACE.r - 0.24, 0, i === 0 ? 0.15 : 0.085, 0.36, 0.035, { stuff: 'paint', tone: i === 0 ? 0.5 : 0.1 });
      else k.box(0, FACE.r - 0.13, 0, 0.035, 0.09, 0.03, { stuff: 'paint', tone: 0.1 });
    }));
  }
  // A wave under the middle and a brass boss.
  for (let i = 0; i < 14; i++) k.box(-0.52 + i * 0.08, FACE.y - 0.62 + 0.055 * Math.sin(i * 1.35), FACE.z - 0.045, 0.085, 0.045, 0.02, { stuff: 'paint', tone: 0.1 });
  // The works by hand: a wheel on a shaft, and the clutch in its slot.
  k.box(0, 0.98, -1.86, 0.36, 0.42, 0.34, { stuff: 'stone', tone: 0.6 });
  k.box(0.95, 1.0, -1.64, 0.2, 0.6, 0.12, iron);
  // The well that the float hangs in, and a bench on the lee side.
  k.move(-1.05, 0, -1.6, () => {
    k.lathe([[0.36, -0.6], [0.36, 0.62], [0.27, 0.62], [0.27, 0]], 16, { stuff: 'stone', tone: 0.55 });
    k.lathe([[0.27, 0.35], [0.001, 0.35]], 16, { stuff: 'iron' });
    k.beam([0, 0.4, 0], [0.32, 2.9, 0.1], 0.02, 0.02, { stuff: 'rope' });
  });
  k.box(0, 0.44, 2.05, 1.6, 0.07, 0.42, oak(0.65));
  for (const s of [-1, 1]) k.box(s * 0.62, 0.2, 2.05, 0.09, 0.44, 0.38, oak(0.45));
  return k;
}

function hand(): Kit {
  const k = new Kit();
  k.face([new V(-0.07, -0.42, 0), new V(-0.035, 1.22, 0), new V(0.035, 1.22, 0), new V(0.07, -0.42, 0)], { stuff: 'paint', tone: 0.5 });
  k.face([new V(0.12, 1.05, 0), new V(-0.12, 1.05, 0), new V(-0.001, 1.36, 0), new V(0.001, 1.36, 0)].reverse(), { stuff: 'paint', tone: 0.5 });
  k.turn('x', -Math.PI / 2, () => k.lathe([[0.16, -0.02], [0.15, 0.05], [0.07, 0.09], [0.001, 0.1]], 18, brass));
  return k;
}

function wheel(): Kit {
  const k = new Kit();
  k.turn('x', -Math.PI / 2, () => {
    k.lathe([[0.4, -0.025], [0.44, 0], [0.4, 0.025], [0.36, 0], [0.4, -0.025]], 24, oak(0.6));
    k.lathe([[0.08, -0.12], [0.08, 0.06], [0.001, 0.07]], 12, brass);
  });
  for (let i = 0; i < 6; i++) k.turn('z', (i / 6) * Math.PI * 2, () => k.beam([0, 0.05, 0], [0, 0.56, 0], 0.035, 0.035, oak(0.6)));
  return k;
}

function lever(): Kit {
  const k = new Kit();
  k.beam([0, 0, 0], [0, 0.55, 0], 0.04, 0.05, iron);
  k.box(0, 0.6, 0, 0.07, 0.16, 0.07, { stuff: 'paint', tone: 0.5 });
  return k;
}

/** The staff in the water, banded every half metre: white and dark, with a red band at the mean sea. */
function staff(): Kit {
  const k = new Kit();
  k.box(0, -0.9, 0, 0.26, 4.2, 0.2, oak(0.3));
  for (let i = -3; i <= 3; i++) k.box(0, i * 0.5, -0.03, 0.34, i === 0 ? 0.12 : 0.24, 0.24, { stuff: 'paint', tone: i === 0 ? 0.5 : i % 2 ? 0.1 : 0.9 });
  k.box(0, 1.9, 0, 0.36, 0.1, 0.3, oak(0.4));
  k.beam([0, 1.2, 0.08], [0, -1.6, 1.4], 0.1, 0.1, oak(0.3));
  return k;
}

export class DialModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  private readonly hand = new Part(hand(), 'dial hand', { twoSided: true });
  private readonly wheel = new Part(wheel(), 'dial wheel');
  private readonly lever = new Part(lever(), 'dial clutch');
  private readonly m = new THREE.Matrix4();

  constructor(ground: Ground, solids: Solids) {
    const { x, z, staff: s } = MERROW;
    const y = ground.height(x, z);
    const still = [new Part(house(), 'tide dial', { twoSided: false }), new Part(staff(), 'tide staff')];
    still[0]!.put(new THREE.Matrix4().makeTranslation(x, y, z));
    still[1]!.put(new THREE.Matrix4().makeTranslation(s.x, 0, s.z));
    for (const p of [...still, this.hand, this.wheel, this.lever]) {
      this.group.add(p.mesh);
      this.shadows.add(p.shadow);
    }
    solids.add(x, z, 1.95, y + 8);
    solids.add(x - 1.05, z - 1.6, 0.4, y + 0.62);
    solids.add(s.x, s.z, 0.2, 2);
    this.base = y;
  }

  private readonly base: number;

  update(dial: Dial): void {
    const { x, z } = MERROW;
    const { m, base } = this;
    this.hand.put(m.makeRotationZ((dial.shown / REACH) * SWEEP).setPosition(x, base + FACE.y, z + FACE.z - 0.1));
    this.wheel.put(m.makeRotationZ(dial.shown * 6).setPosition(x, base + 1.02, z - 2.1));
    this.lever.put(m.makeRotationZ(dial.state.mended ? 0.5 : -0.5).setPosition(x + 0.95, base + 1.1, z - 1.74));
  }
}
