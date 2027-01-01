import * as THREE from 'three';
import { HOUSE } from '../game/homes.ts';
import { Part } from './craft.ts';
import type { Figure } from './figure.ts';
import { Kit, type Finish } from './kit.ts';

const oak = (tone: number): Finish => ({ stuff: 'wood', tone });

/** The bench by the mill. Whoever sits there looks along -z. */
export function bench(k: Kit): void {
  const y = HOUSE.stool.tall;
  for (const s of [-1, 1]) {
    k.beam([s * 0.74, -0.35, -0.16], [s * 0.74, y - 0.03, -0.16], 0.09, 0.09, oak(0.35));
    k.beam([s * 0.74, -0.35, 0.2], [s * 0.74, y + 0.46, 0.33], 0.09, 0.08, oak(0.35));
    k.beam([s * 0.74, y - 0.06, -0.24], [s * 0.74, y - 0.06, 0.26], 0.06, 0.08, oak(0.4));
  }
  for (let i = 0; i < 3; i++) k.box(0, y - 0.005, -0.17 + i * 0.165, 1.78, 0.045, 0.15, oak(0.62 + i * 0.07));
  for (let i = 0; i < 2; i++) k.box(0, y + 0.21 + i * 0.19, 0.255 + i * 0.045, 1.78, 0.14, 0.035, oak(0.6 + i * 0.1));
}

/** A hibiscus: five petals and a long yellow middle. It looks along +x. */
function flower(k: Kit): void {
  const petal = new THREE.Matrix4();
  for (let i = 0; i < 5; i++) {
    petal.makeRotationX((i / 5) * Math.PI * 2).multiply(new THREE.Matrix4().makeRotationZ(-0.42)).multiply(new THREE.Matrix4().makeTranslation(0, 0.023, 0)).multiply(new THREE.Matrix4().makeScale(0.12, 1, 0.82));
    k.at(petal, () => k.lathe([[0.001, -0.024], [0.013, -0.012], [0.0205, 0.006], [0.017, 0.019], [0.001, 0.024]], 9, { stuff: 'paint', tone: 0.5 }));
  }
  k.beam([0, 0, 0], [0.036, 0.008, 0], 0.005, 0.005, { stuff: 'brass', tone: 1 });
}

/** The bench that looks west, and the flower in the hair of somebody who is walking out with Tam. */
export class HeartModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  private readonly flower: Part;
  private readonly m = new THREE.Matrix4();

  constructor(at: { x: number; y: number; z: number; yaw: number }) {
    const seat = new Kit();
    bench(seat);
    const part = new Part(seat, 'bench by the mill');
    part.put(new THREE.Matrix4().makeRotationY(at.yaw).setPosition(at.x, at.y, at.z));
    const k = new Kit();
    flower(k);
    this.flower = new Part(k, 'flower in her hair');
    this.flower.put(null);
    this.group.add(part.mesh, this.flower.mesh);
    this.shadows.add(part.shadow);
  }

  /** Behind her right ear, if she wears it and can be seen. */
  update(who: Figure | null): void {
    if (!who?.mesh.visible) return void this.flower.put(null);
    this.flower.put(this.m.copy(who.head).multiply(SPOT));
  }
}

const SPOT = new THREE.Matrix4().makeRotationY(0.35).scale(new THREE.Vector3(0.8, 0.8, 0.8)).setPosition(0.113, 1.566, -0.008);
