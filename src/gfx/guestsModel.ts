import * as THREE from 'three';
import { GUESTS, LOFT, type Guest, type GuestName, type Guests } from '../game/guests.ts';
import { HOUSE, type HomeState } from '../game/homes.ts';
import { hash1 } from '../core/noise.ts';
import { Part } from './craft.ts';
import { hammer } from './crewModel.ts';
import { can } from './farmModel.ts';
import { Figure, IDLE, type Doing } from './figure.ts';
import { Kit, type Finish } from './kit.ts';
import { quilt } from './quilt.ts';

const oak = (tone = 0.5, sky = 1): Finish => ({ stuff: 'wood', tone, sky });
/** How long each of them is, lying down. */
const LYING: Record<GuestName, number> = { tori: 1.77, kira: 1.62, lyra: 1.7 };
/** Milliseconds a frame for drawing somebody new. */
const SLICE = 3;

/** A loft over the bed: boards on two beams, a ladder, and straw under each blanket. */
function loft(): Kit {
  const k = new Kit();
  const { x0, x1, beds, foot, y } = LOFT;
  const deep = HOUSE.d - 0.36;
  const n = 9;
  for (let i = 0; i < n; i++) k.box(x0 + ((i + 0.5) * (x1 - x0)) / n, y - 0.03, 0, (x1 - x0) / n - 0.01, 0.045, deep * 2 - 0.35, oak(0.55 + 0.2 * hash1(i * 3), 0.5));
  for (const x of [x1 - 0.06, (x0 + x1) / 2]) k.beam([x, y - 0.12, -deep - 0.05], [x, y - 0.12, deep + 0.05], 0.1, 0.13, oak(0.35, 0.5));
  // A low board along the edge, open at the ladder.
  for (const [a, b] of [[-deep + 0.2, foot.z - 0.3], [foot.z + 0.3, deep - 0.2]] as const) if (b > a + 0.1) k.box(x1 - 0.02, y + 0.13, (a + b) / 2, 0.035, 0.2, b - a, oak(0.7, 0.5));
  for (const s of [-1, 1]) k.beam([foot.x + 0.08, 0, foot.z + s * 0.2], [x1 - 0.02, y + 0.5, foot.z + s * 0.2], 0.055, 0.07, oak(0.65, 0.5));
  for (let i = 1; i < 9; i++) {
    const t = i / 9;
    k.beam([foot.x + 0.08 + (x1 - 0.1 - foot.x) * t, (y + 0.5) * t, foot.z - 0.2], [foot.x + 0.08 + (x1 - 0.1 - foot.x) * t, (y + 0.5) * t, foot.z + 0.2], 0.035, 0.035, oak(0.8, 0.5));
  }
  for (const z of beds) {
    k.box((x0 + x1) / 2, y + 0.05, z, x1 - x0 - 0.12, 0.1, 0.7, { stuff: 'cloth', tone: 0.45, sky: 0.5 });
    k.box(x0 + 0.24, y + 0.14, z, 0.3, 0.1, 0.46, { stuff: 'cloth', tone: 0.95, sky: 0.5 });
  }
  return k;
}

/** Somewhere to sleep on a floor. */
function straw(k: Kit): void {
  k.box(0, 0.05, 0, 0.7, 0.1, 2.0, { stuff: 'cloth', tone: 0.45, sky: 0.5 });
  k.box(0, 0.14, -0.8, 0.46, 0.1, 0.3, { stuff: 'cloth', tone: 0.95, sky: 0.5 });
}

/** A trestle with a plank in the making. */
function bench(k: Kit): void {
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) k.beam([s * 0.5, 0.72, 0], [s * 0.56, -0.25, t * 0.3], 0.06, 0.06, oak(0.45));
    k.box(s * 0.5, 0.74, 0, 0.09, 0.08, 0.5, oak(0.5));
  }
  k.box(0, 0.8, 0, 1.55, 0.045, 0.3, oak(0.9));
  k.box(0.15, 0.845, 0.12, 0.9, 0.04, 0.16, oak(0.75));
  k.box(-0.52, 0.85, -0.05, 0.28, 0.07, 0.07, oak(0.3));
  k.box(-0.45, 0.91, -0.05, 0.05, 0.06, 0.03, { stuff: 'iron', tone: 0.9 });
  for (let i = 0; i < 7; i++) k.at(new THREE.Matrix4().makeRotationY(i * 2).setPosition(-0.3 + hash1(i) * 0.8, 0.0, 0.1 + hash1(i * 3) * 0.4), () => k.box(0, 0.01, 0, 0.12, 0.012, 0.03, oak(1)));
}

/** A barrel with a chart spread on it, a compass and a shell to hold it down. */
function chart(k: Kit): void {
  k.lathe([[0.23, -0.15], [0.29, 0.33], [0.235, 0.76], [0.001, 0.76]], 16, oak(0.5));
  for (const y of [0.1, 0.56]) k.lathe([[0.287, y - 0.03], [0.283, y + 0.03]], 16, { stuff: 'iron' });
  k.box(0, 0.775, 0, 0.62, 0.012, 0.46, { stuff: 'cloth', tone: 1 });
  for (let i = 0; i < 6; i++) k.at(new THREE.Matrix4().makeRotationY(i * 0.9).setPosition(-0.12 + i * 0.05, 0.783, 0.02 * i - 0.04), () => k.box(0, 0, 0, 0.16, 0.003, 0.008, { stuff: 'paint', tone: 0.1 }));
  k.move(0.2, 0.78, -0.13, () => k.drum(0.05, 0, 0.035, 14, { stuff: 'brass', tone: 0.8 }));
}
/** The crate she sits on. */
function seat(k: Kit): void {
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    k.box(0, 0.05 + i * 0.16, s * 0.22, 0.52, 0.14, 0.03, oak(0.55 + i * 0.06));
    k.box(s * 0.26, 0.05 + i * 0.16, 0, 0.03, 0.14, 0.42, oak(0.5 + i * 0.06));
  }
  for (let i = 0; i < 3; i++) k.box(0, HOUSE.stool.tall - 0.02, -0.16 + i * 0.16, 0.58, 0.035, 0.15, oak(0.7));
}

/** Pots on a board, with something green in each. */
function pots(k: Kit): void {
  k.box(0, 0.26, 0, 1.5, 0.045, 0.36, oak(0.6));
  for (const x of [-0.6, 0.6]) k.box(x, 0.0, 0, 0.08, 0.5, 0.3, oak(0.4));
  for (let i = 0; i < 4; i++) k.move(-0.57 + i * 0.38, 0.28, 0, () => {
    k.lathe([[0.09, 0], [0.125, 0.19], [0.14, 0.19], [0.14, 0.225], [0.11, 0.225], [0.1, 0.18], [0.001, 0.18]], 14, { stuff: 'paint', tone: 0.5 });
    k.drum(0.11, 0.17, 0.19, 12, { stuff: 'earth' });
    for (let j = 0; j < 9; j++) {
      const a = j * 2.4 + i;
      const [r, h] = [0.05 + 0.11 * hash1(j + i * 9), 0.16 + 0.24 * hash1(j * 3 + i)];
      k.beam([0, 0.18, 0], [Math.cos(a) * r, 0.2 + h, Math.sin(a) * r], 0.012, 0.012, { stuff: 'cane' });
      k.at(new THREE.Matrix4().makeRotationY(-a).multiply(new THREE.Matrix4().makeRotationZ(0.5)).setPosition(Math.cos(a) * r, 0.2 + h, Math.sin(a) * r), () => k.box(0.04, 0, 0, 0.13, 0.006, 0.055, { stuff: 'cane' }));
      if (j % 3 === 0) k.move(Math.cos(a) * r, 0.22 + h, Math.sin(a) * r, () => k.drum(0.026, 0, 0.02, 7, { stuff: 'paint', tone: i % 2 ? 0.9 : 0.5 }));
    }
  });
}

/** Draws Tori, Kira and Lyra, and what they have put up at the house. */
export class GuestsModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  private readonly figures = new Map<GuestName, Figure>();
  private readonly speeds = new Map<GuestName, number>();
  private work: Generator<void, Figure> | null = null;
  private readonly hammer: Part;
  private readonly can: Part;
  private things: { loft: Part; quilts: Part[]; straw: Part[]; bench: Part; chart: Part; pots: Part; seat: Part } | null = null;

  constructor() {
    const part = (make: (k: Kit) => void, name: string): Part => {
      const k = new Kit();
      make(k);
      return this.add(new Part(k, name));
    };
    this.hammer = part(hammer, 'her hammer');
    this.can = part(can, 'her can');
  }

  private add(p: Part): Part {
    p.put(null);
    this.group.add(p.mesh);
    this.shadows.add(p.shadow);
    return p;
  }

  /** Makes the next of them, a little in each frame, or all at once for a picture. */
  prepare(all = false): void {
    const until = all ? Infinity : performance.now() + SLICE;
    do {
      const who = GUESTS.find((g) => !this.figures.has(g));
      if (!who) return;
      this.work ??= Figure.drawn(who);
      const r = this.work.next();
      if (!r.done) continue;
      const f = r.value;
      f.hide();
      this.figures.set(who, f);
      this.group.add(f.mesh);
      this.shadows.add(f.shadow);
      this.work = null;
    } while (performance.now() < until);
  }

  private furnish(): NonNullable<GuestsModel['things']> {
    const part = (make: (k: Kit) => void, name: string): Part => {
      const k = new Kit();
      make(k);
      return this.add(new Part(k, name));
    };
    const cover = quilt([0], 0.37);
    return {
      loft: this.add(new Part(loft(), 'loft')), quilts: LOFT.beds.map(() => this.add(new Part(cover, 'blanket in the loft', { twoSided: true }))),
      straw: GUESTS.map(() => part(straw, 'straw and a pillow')),
      bench: part(bench, 'work bench'), chart: part(chart, 'chart on a barrel'), pots: part(pots, 'pots'), seat: part(seat, 'seat'),
    };
  }

  /** One of them as she is drawn, or null before that. */
  figure(who: GuestName): Figure | null {
    const f = this.figures.get(who);
    return f?.mesh.visible ? f : null;
  }

  /** Where the free hand of one of them is, or null before she has been drawn. */
  hand(who: GuestName): THREE.Matrix4 | null {
    const f = this.figures.get(who);
    return f?.mesh.visible ? f.left : null;
  }

  /** `near` says whether they will soon be met. */
  update(dt: number, guests: Guests, eye: THREE.Vector3, near: boolean, ground: (x: number, z: number) => number): void {
    if (near || guests.out) this.prepare();
    const { home } = guests;
    this.furniture(guests, home, eye, ground);
    for (const t of [this.hammer, this.can]) t.put(null);
    for (const g of guests.people) {
      const f = this.figures.get(g.who);
      if (f) this.show(dt, f, g, home, eye, guests);
    }
  }

  private show(dt: number, f: Figure, g: Guest, home: HomeState | null, eye: THREE.Vector3, guests: Guests): void {
    const b = g.body;
    const far = Math.hypot(b.x - eye.x, b.z - eye.z);
    // Nobody looks out from inside a head, and nobody sees into a loft from across the meadow.
    if (!guests.out || g.hidden || far > 260 || Math.hypot(b.x - eye.x, b.y + 1.55 - eye.y, b.z - eye.z) < 0.55 || (g.bed !== null && far > 30)) return f.hide();
    if (g.bed !== null && home) {
      f.stand(dt, 0, 0, 0, Math.PI, { ...IDLE, asleep: true, look: [0.2 - 0.2 * g.bed, 0] }, this.berth(guests, home, g.bed)
        .multiply(new THREE.Matrix4().makeTranslation(HOUSE.bed.x, HOUSE.bed.tall + 0.115, HOUSE.bed.z - HOUSE.bed.d + 0.1 + LYING[g.who])).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)));
      return;
    }
    const now = Math.hypot(b.vx, b.vz);
    const was = this.speeds.get(g.who) ?? now;
    const speed = dt > 0 ? was + (now - was) * Math.min(1, dt * 10) : now;
    this.speeds.set(g.who, speed);
    const doing: Doing = { ...IDLE, stride: b.stride, speed, act: g.act, phase: g.phase, swimming: b.swimming, look: this.glance(g, eye) };
    f.stand(dt, b.x, b.y + (g.act === 'sit' ? HOUSE.stool.tall : 0), b.z, b.yaw, doing);
    if (far > 90) return;
    if (g.act === 'hammer') this.hammer.put(f.right.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI)));
    if (g.act === 'water') this.can.put(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, b.yaw + Math.PI / 2, -0.5, 'YXZ')).multiply(new THREE.Matrix4().makeTranslation(0, -0.31, 0)).premultiply(new THREE.Matrix4().makeTranslation(...new THREE.Vector3().setFromMatrixPosition(f.right).toArray())));
  }

  /** From the frame of the big bed to one place in the loft, head to the gable. */
  private berth(guests: Guests, h: HomeState, i: number): THREE.Matrix4 {
    const { bed } = HOUSE;
    const own = guests.berth(h, i);
    // In a house of your own it is a spare bed, or straw on the floor.
    if (own) return new THREE.Matrix4().makeRotationY(own.turn).setPosition(own.x, own.y + (own.flat ? 0.1 - bed.tall : 0), own.z).multiply(new THREE.Matrix4().makeTranslation(-bed.x, 0, -bed.z));
    return new THREE.Matrix4().makeRotationY(h.turn).setPosition(h.x, h.y, h.z)
      .multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition((LOFT.x0 + LOFT.x1) / 2, LOFT.y + 0.1, LOFT.beds[i]!))
      .multiply(new THREE.Matrix4().makeTranslation(-bed.x, -bed.tall, -bed.z));
  }

  private furniture(guests: Guests, h: HomeState | null, eye: THREE.Vector3, ground: (x: number, z: number) => number): void {
    if (!h) {
      if (this.things) for (const p of Object.values(this.things).flat()) p.put(null);
      return;
    }
    const t = (this.things ??= this.furnish());
    const far = Math.hypot(h.x - eye.x, h.z - eye.z);
    const drawn = guests.berth(h, 0) !== null;
    t.straw.forEach((q, i) => {
      const own = far < 40 && guests.people[i]!.bed !== null ? guests.berth(h, i) : null;
      q.put(own?.flat ? new THREE.Matrix4().makeRotationY(own.turn).setPosition(own.x, own.y, own.z) : null);
    });
    t.loft.put(far < 60 && !drawn ? new THREE.Matrix4().makeRotationY(h.turn).setPosition(h.x, h.y, h.z) : null);
    t.quilts.forEach((q, i) => q.put(far < 40 && guests.people[i]!.bed !== null ? this.berth(guests, h, i) : null));
    for (const p of [t.bench, t.chart, t.pots, t.seat]) p.put(null);
    if (far > 220) return;
    for (const post of guests.posts) {
      if (!post.prop) continue;
      const at = (x: number, z: number): THREE.Matrix4 => new THREE.Matrix4().makeRotationY(post.yaw).setPosition(x, ground(x, z), z);
      t[post.prop].put(at(...guests.ahead(post)));
      if (post.act === 'sit') t.seat.put(at(post.x, post.z));
    }
  }

  private glance(g: Guest, eye: THREE.Vector3): [number, number] {
    if (!['none', 'wave', 'talk', 'sit'].includes(g.act)) return [0, 0];
    const b = g.body;
    const [dx, dy, dz] = [eye.x - b.x, eye.y - b.y - 1.55, eye.z - b.z];
    const far = Math.hypot(dx, dz);
    if (far > 7 || far < 0.3) return [0, 0];
    const yaw = Math.atan2(-dx, -dz) - b.yaw;
    const off = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    return Math.abs(off) > 1.5 ? [0, 0] : [Math.max(-0.95, Math.min(0.95, off)), Math.max(-0.4, Math.min(0.4, Math.atan2(dy, far)))];
  }
}
