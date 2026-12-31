import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { THROW, type Angling } from '../game/angling.ts';
import type { Crew } from '../game/crew.ts';
import { Copies, Part } from './craft.ts';
import type { CrewModel } from './crewModel.ts';
import { FishModel, flat, long } from './fishModel.ts';
import { Kit } from './kit.ts';

const LONG = 2.5;
const JOINTS = 9;
const STRANDS = 20;
const UP = new THREE.Vector3(0, 1, 0);

/** Cork, a brass reel and the butt of a rod, which points along +y from the hand. */
function handle(k: Kit): void {
  k.lathe([[0.0001, -0.3], [0.017, -0.295], [0.017, -0.27], [0.013, -0.26], [0.0125, 0.2], [0.0001, 0.2]], 8, { stuff: 'wood', tone: 0.35 });
  k.lathe([[0.012, -0.1], [0.0185, -0.09], [0.0185, 0.1], [0.012, 0.115]], 10, { stuff: 'limewash', tone: 0.9 });
  k.move(0, 0.16, 0.045, () => {
    k.turn('z', Math.PI / 2, () => k.lathe([[0.0001, -0.021], [0.036, -0.021], [0.036, -0.017], [0.022, -0.015], [0.022, 0.015], [0.036, 0.017], [0.036, 0.021], [0.0001, 0.021]], 14, { stuff: 'brass', tone: 0.6 }));
    k.beam([0.024, 0, 0], [0.024, 0.03, 0.012], 0.006, 0.008, { stuff: 'brass', tone: 0.6 });
    k.beam([0.024, 0.03, 0.012], [0.05, 0.03, 0.012], 0.011, 0.011, { stuff: 'wood', tone: 0.7 });
  });
  k.beam([0, 0.16, 0], [0, 0.16, 0.03], 0.012, 0.02, { stuff: 'brass', tone: 0.6 });
}

function bobber(k: Kit): void {
  k.lathe([[0.0001, -0.075], [0.004, -0.07], [0.03, -0.02], [0.037, 0.006]], 10, { stuff: 'paint', tone: 0.9 });
  k.lathe([[0.037, 0.006], [0.03, 0.032], [0.006, 0.05], [0.004, 0.12], [0.0001, 0.12]], 10, { stuff: 'paint', tone: 0.5 });
}

interface Drop { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number }

/** Rods, lines, floats, and what hangs on them. */
export class RodModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  private readonly wood: Copies;
  private readonly strand: Copies;
  private readonly drops: Copies;
  private readonly hold: [Part, Part];
  private readonly float: [Part, Part];
  private readonly fish = [new FishModel(), new FishModel()] as const;
  private spray: Drop[] = [];
  private raised = 0;
  private was = '';
  private shown = 0;
  /** Where your line hangs when nothing holds it, so that it swings. */
  private readonly swing = new THREE.Vector3();

  constructor() {
    const kit = (make: (k: Kit) => void): Kit => {
      const k = new Kit();
      make(k);
      return k;
    };
    // One metre of rod and one of line, stretched to fit.
    this.wood = new Copies(kit((k) => k.lathe([[0.01, 0], [0.0086, 1]], 6, { stuff: 'wood', tone: 0.35 })), 'rod', JOINTS * 2);
    this.strand = new Copies(kit((k) => k.lathe([[1, 0], [1, 1]], 3, { stuff: 'limewash', tone: 0.9 })), 'line', STRANDS * 2);
    this.drops = new Copies(kit((k) => k.lathe([[0.0001, -1], [0.8, -0.5], [0.8, 0.5], [0.0001, 1]], 6, { stuff: 'paint', tone: 0.95 })), 'spray', 60);
    const part = (make: (k: Kit) => void, name: string): Part => {
      const p = new Part(kit(make), name);
      p.put(null);
      p.mesh.frustumCulled = false;
      return p;
    };
    this.hold = [part(handle, 'your rod'), part(handle, 'the other rod')];
    this.float = [part(bobber, 'your float'), part(bobber, 'the other float')];
    this.group.add(this.wood.mesh, this.strand.mesh, this.drops.mesh);
    for (const p of [...this.hold, ...this.float, ...this.fish]) this.group.add(p.mesh);
    // Your own hands throw no shadow, so your rod has none.
    this.shadows.add(this.hold[1].shadow, this.float[0].shadow, this.float[1].shadow, this.fish[1].shadow);
  }

  private idle = false;

  update(dt: number, a: Angling, camera: THREE.Camera, crew: Crew, people: CrewModel): void {
    // Most of the time nobody fishes, and then this costs nothing.
    const idle = !a.out && this.raised < 0.02 && crew.mate.act !== 'fish' && !a.mate.fishing && !this.spray.length;
    if (idle && this.idle) return;
    this.idle = idle;
    const wood: THREE.Matrix4[] = [];
    const line: THREE.Matrix4[] = [];
    const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    this.yours(dt, a, camera, eye, wood, line);
    this.theirs(a, crew, people, eye, wood, line);
    this.wood.place(wood);
    this.strand.place(line);
    this.splash(dt, a);
  }

  /** A tapered rod from `butt` along `dir`, drawn down towards `pull` at the tip. Gives the tip. */
  private rod(out: THREE.Matrix4[], butt: THREE.Vector3, dir: THREE.Vector3, pull: THREE.Vector3, bend: number, size = 1): THREE.Vector3 {
    const p = butt.clone().addScaledVector(dir, 0.18 * size);
    const step = ((LONG - 0.18) * size) / JOINTS;
    for (let i = 0; i < JOINTS; i++) {
      const s = (i + 1) / JOINTS;
      const d = dir.clone().addScaledVector(pull, bend * s * s).normalize();
      const thick = lerp(0.0105, 0.0026, i / JOINTS) * size;
      out.push(stretch(p, d, step, thick * 100));
      p.addScaledVector(d, step);
    }
    return p;
  }

  /** A line that sags between two points. */
  private string(out: THREE.Matrix4[], from: THREE.Vector3, to: THREE.Vector3, sag: number, eye: THREE.Vector3, n = STRANDS): void {
    let a = from.clone();
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const b = from.clone().lerp(to, t);
      b.y -= sag * 4 * t * (1 - t);
      const d = b.clone().sub(a);
      const far = d.length();
      // Never thinner than the picture can show.
      if (far > 1e-4) out.push(stretch(a, d.divideScalar(far), far, Math.max(0.0007, a.distanceTo(eye) * 0.0006)));
      a = b;
    }
  }

  private yours(dt: number, a: Angling, camera: THREE.Camera, eye: THREE.Vector3, wood: THREE.Matrix4[], line: THREE.Matrix4[]): void {
    this.raised += (Number(a.out) - this.raised) * Math.min(1, dt * 7);
    if (dt === 0) this.raised = Number(a.out);
    const [hold] = this.hold;
    const [float] = this.float;
    const [fish] = this.fish;
    if (this.raised < 0.02) {
      hold.put(null);
      float.put(null);
      return fish.put(null, null);
    }
    const { phase, t, tension } = a;
    // Back over the shoulder, and then forward fast.
    let lift = 0;
    if (phase === 'cast') lift = t < 0.5 ? Math.sin((t / 0.5) * Math.PI * 0.5) : t < 0.7 ? 1 - ((t - 0.5) / 0.2) * 1.45 : lerp(-0.45, 0, smoothstep(0.7, THROW, t));
    else if (phase === 'fight') lift = 0.22 + tension * 0.18;
    else if (phase === 'landed') lift = 0.62 * smoothstep(0, 0.5, t);
    const tilt = -0.92 + lift * 0.8;
    const local = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(tilt, 0, -0.05 + (phase === 'landed' ? 0.12 : 0), 'YXZ'));
    const butt = new THREE.Vector3(0.24, -0.36 - (1 - this.raised) * 0.9 + lift * 0.06, -0.5).applyMatrix4(camera.matrixWorld);
    const dir = local.transformDirection(camera.matrixWorld);
    hold.put(upright(butt, dir, new THREE.Vector3(0, -1, 0).transformDirection(camera.matrixWorld)));
    const f = new THREE.Vector3(a.float.x, a.float.y, a.float.z);
    const out = phase === 'wait' || phase === 'bite' || phase === 'fight';
    const draw = out ? f.clone().sub(butt).normalize() : new THREE.Vector3(0, -1, 0);
    const whip = phase === 'cast' && t > 0.5 && t < 0.8 ? 0.5 * Math.sin(((t - 0.5) / 0.3) * Math.PI) : 0;
    const weight = phase === 'landed' && a.fish ? Math.min(0.55, 0.12 + a.fish.kg * 0.07) : 0;
    const bend = phase === 'fight' ? 0.35 + tension * 1.15 : phase === 'bite' ? 0.3 * a.dip : whip + weight + 0.04;
    const tip = this.rod(wood, butt, dir, draw, bend);

    if (phase === 'landed' && a.fish) {
      float.put(null);
      // It is swung in and hangs before you, turning on the line.
      const c = a.fish;
      const size = long(c);
      const k = smoothstep(0, 0.7, t);
      const near = new THREE.Vector3(-0.08, 0.10 + size * 0.42, -0.75 - size * 0.75).applyMatrix4(camera.matrixWorld);
      const mouth = f.clone().lerp(near, k);
      const turn = Math.atan2(eye.x - mouth.x, eye.z - mouth.z);
      fish.put(c.kind, hang(mouth, turn + 0.35 * Math.sin(t * 2.1) + (flat(c.kind) ? 0.1 : 0.25), size, 0.10 * Math.sin(t * 5) * (1 - k * 0.6)), 0.55 * smoothstep(3.4, 0.4, t) + 0.05);
      this.string(line, tip, mouth, 0.02, eye, 8);
      return;
    }
    fish.put(null, null);
    if (out) {
      const sunk = phase === 'fight' ? 0.09 : 0.02 + a.dip * 0.1;
      const top = f.clone().setY(f.y - sunk + 0.1);
      const lean = phase === 'fight' ? 0.9 : 0.12;
      float.put(grown(upright(f.clone().setY(f.y - sunk), new THREE.Vector3(-draw.x * lean, 1, -draw.z * lean).normalize(), draw), f.distanceTo(eye)));
      const far = tip.distanceTo(top);
      this.string(line, tip, top, phase === 'fight' ? far * 0.03 * (1 - clamp(tension * 1.6)) : Math.min(1.5, far * 0.075) * (1 - 0.7 * a.dip), eye);
      this.swing.copy(top);
      return;
    }
    if (phase === 'cast' && t > 0.62) {
      const k = (t - 0.62) / (THROW - 0.62);
      const at = tip.clone().lerp(f, k);
      at.y += Math.sin(k * Math.PI) * 2.2;
      float.put(upright(at, UP, draw));
      this.string(line, tip, at, 0.15, eye);
      this.swing.copy(at);
      return;
    }
    // At rest the float hangs a short way below the tip.
    const rest = tip.clone().setY(tip.y - 0.55);
    if (this.swing.distanceTo(rest) > 1.2 || dt === 0) this.swing.copy(rest);
    this.swing.lerp(rest, Math.min(1, dt * 6));
    const rope = this.swing.clone().sub(tip).normalize();
    float.put(upright(this.swing.clone(), rope.clone().negate(), draw));
    this.string(line, tip, this.swing.clone().addScaledVector(rope, -0.1), 0, eye, 2);
  }

  private theirs(a: Angling, crew: Crew, people: CrewModel, eye: THREE.Vector3, wood: THREE.Matrix4[], line: THREE.Matrix4[]): void {
    const { mate } = a;
    const [, hold] = this.hold;
    const [, float] = this.float;
    const [, fish] = this.fish;
    const b = crew.mate.body;
    const figure = people.figures[crew.mate.who];
    const show = figure.mesh.visible && (crew.mate.act === 'fish' || mate.fishing) && Math.hypot(b.x - eye.x, b.z - eye.z) < 90;
    if (!show) {
      hold.put(null);
      float.put(null);
      return fish.put(null, null);
    }
    const butt = new THREE.Vector3().setFromMatrixPosition(figure.right);
    const f = new THREE.Vector3(mate.float.x, mate.float.y, mate.float.z);
    const ahead = mate.fishing ? f.clone().sub(butt).setY(0).normalize() : new THREE.Vector3(-Math.sin(b.yaw), 0, -Math.cos(b.yaw));
    const up = mate.show > 0 ? 1.7 : 0.85;
    const dir = ahead.clone().multiplyScalar(1).setY(up).normalize();
    hold.put(upright(butt, dir, new THREE.Vector3(0, -1, 0)));
    const draw = mate.fishing && mate.show <= 0 ? f.clone().sub(butt).normalize() : new THREE.Vector3(0, -1, 0);
    const tip = this.rod(wood, butt, dir, draw, mate.show > 0 ? 0.3 : 0.06 + mate.dip * 0.7);
    if (mate.show > 0 && mate.fish) {
      float.put(null);
      const mouth = tip.clone().setY(tip.y - 0.75);
      fish.put(mate.fish.kind, hang(mouth, b.yaw + Math.PI / 2 + 0.5 * Math.sin(mate.show * 3), long(mate.fish), 0.1 * Math.sin(mate.show * 6)), 0.4);
      return this.string(line, tip, mouth, 0, eye, 2);
    }
    fish.put(null, null);
    if (!mate.fishing) return float.put(null);
    float.put(grown(upright(f.clone().setY(f.y - 0.02 - mate.dip * 0.1), new THREE.Vector3(-draw.x * 0.12, 1, -draw.z * 0.12).normalize(), draw), f.distanceTo(eye)));
    this.string(line, tip, f.clone().setY(f.y + 0.08), Math.min(1.2, tip.distanceTo(f) * 0.07) * (1 - 0.7 * mate.dip), eye);
  }

  /** Drops fly where a float lands or a fish turns. */
  private splash(dt: number, a: Angling): void {
    const burst = (x: number, y: number, z: number, n: number, up: number): void => {
      for (let i = 0; i < n; i++) {
        const [q, v] = [Math.random() * Math.PI * 2, 0.3 + Math.random() * 0.9];
        this.spray.push({ x, y, z, vx: Math.cos(q) * v, vy: up * (0.5 + Math.random() * 0.7), vz: Math.sin(q) * v, t: 0 });
      }
    };
    const now = `${a.phase}${a.running}`;
    if (now !== this.was) {
      const { x, y, z } = a.float;
      if (a.phase === 'wait' && this.was.startsWith('cast')) burst(x, y, z, 8, 1.3);
      else if (a.phase === 'bite' || a.phase === 'landed') burst(x, y, z, 16, 2);
      else if (a.phase === 'fight' && a.running) burst(x, y, z, 18, 2.4);
      this.was = now;
    }
    if (a.mate.show > this.shown) burst(a.mate.float.x, a.mate.float.y, a.mate.float.z, 14, 2);
    this.shown = a.mate.show;
    this.spray = this.spray.filter((d) => (d.t += dt) < 0.9).slice(-60);
    const all: THREE.Matrix4[] = [];
    for (const d of this.spray) {
      d.vy -= 9 * dt;
      [d.x, d.y, d.z] = [d.x + d.vx * dt, d.y + d.vy * dt, d.z + d.vz * dt];
      const s = 0.014 * (1 - d.t);
      all.push(new THREE.Matrix4().makeScale(s, s, s).setPosition(d.x, d.y, d.z));
    }
    this.drops.place(all);
  }
}

/** A unit rod from `at` along `d`. */
function stretch(at: THREE.Vector3, d: THREE.Vector3, length: number, thick: number): THREE.Matrix4 {
  return new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d)).scale(new THREE.Vector3(thick, length, thick)).setPosition(at);
}

/** A float far away is drawn larger than life, or nobody would see it go under. */
const grown = (m: THREE.Matrix4, far: number): THREE.Matrix4 => m.scale(new THREE.Vector3(1, 1, 1).multiplyScalar(clamp(far / 6, 1, 3.2)));

/** Stands something with its y along `up` and its z towards `face`. */
function upright(at: THREE.Vector3, up: THREE.Vector3, face: THREE.Vector3): THREE.Matrix4 {
  const x = new THREE.Vector3().crossVectors(up, face);
  if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
  x.normalize();
  return new THREE.Matrix4().makeBasis(x, up, new THREE.Vector3().crossVectors(x, up)).setPosition(at);
}

/** A fish of a certain length, its mouth at a spot and its tail down. */
function hang(mouth: THREE.Vector3, turn: number, size: number, sway: number): THREE.Matrix4 {
  return new THREE.Matrix4().makeRotationY(turn).multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2 + sway)).scale(new THREE.Vector3(size, size, size)).setPosition(mouth);
}
