import { clamp, damp, wrapAngle } from '../core/math.ts';
import { HALF } from '../world/layout.ts';
import type { Footing, Steer } from './player.ts';

/** Where it stands on your first morning: beside the path, a few steps up from the beach. */
export const CYCLE_HOME = { x: 44.6, z: 660.4, yaw: 1.1 } as const;
/** From the middle to each axle, and the size of the wheels. */
export const AXLE = 0.62;
export const WHEEL = 0.34;
/** The saddle and the seat behind it, in the cycle's own metres: -z is ahead. */
export const PERCH = { x: 0, y: 0.9, z: 0.66 } as const;
/** How high your eyes are on the saddle, and how far behind the middle. */
export const SADDLE = { eye: 1.66, back: 0.3 } as const;

const CRUISE = 7.4;
const SPRINT = 10.6;
const FASTEST = 13;
/** Ground that rises or falls more than this for each metre is not for wheels. */
const STEEP = 0.95;
/** Water deeper than this stops you. */
const DEEP = 0.5;

export interface CycleState {
  x: number;
  y: number | null;
  z: number;
  yaw: number;
  riding: boolean;
  /** You have sat on it once, and can whistle for it. */
  known: boolean;
}
export const newCycle = (): CycleState => ({ x: CYCLE_HOME.x, y: null, z: CYCLE_HOME.z, yaw: CYCLE_HOME.yaw, riding: false, known: false });

export interface Road extends Footing {
  /** Rooms and other places that wheels do not go into. */
  closed?(x: number, z: number): boolean;
  /** How worn the ground is, 0 to 1: paths roll better than grass. */
  worn?(x: number, z: number): number;
}

/** A pedal cycle with a second seat. Plain numbers, like everything that moves here. */
export class Cycle {
  state: CycleState;
  y = 0;
  /** Metres a second, below 0 when you back up. */
  speed = 0;
  /** How far the handlebars are turned, and how the whole thing leans and points up. */
  bars = 0;
  lean = 0;
  pitch = 0;
  /** How far the wheels and the pedals have gone round, in metres and in turns. */
  rolled = 0;
  pedalled = 0;
  /** Seconds on the move without pedalling. */
  coasting = 0;
  /** How hard it ran into something in the last step. */
  bump = 0;
  private readonly road: Road;

  constructor(road: Road, state: CycleState = newCycle()) {
    this.road = road;
    this.state = state;
    this.y = this.floor(state.x, state.z, state.y ?? 1e6);
    this.settle();
  }

  private floor(x: number, z: number, y: number): number {
    return this.road.height(x, z, y + 0.1);
  }

  /** Takes up the slope it stands on. */
  private settle(dt = 1): void {
    const { x, z, yaw } = this.state;
    const [sx, sz] = [-Math.sin(yaw) * AXLE, -Math.cos(yaw) * AXLE];
    const rise = (this.floor(x + sx, z + sz, this.y + 0.3) - this.floor(x - sx, z - sz, this.y + 0.3)) / (2 * AXLE);
    this.pitch = damp(this.pitch, Math.atan(clamp(rise, -1.2, 1.2)), 12, dt);
  }

  step(dt: number, steer: Steer): void {
    this.bump = 0;
    const n = Math.max(1, Math.ceil(dt / 0.02));
    for (let i = 0; i < n; i++) this.tick(dt / n, steer);
  }

  /** It stands where wheels do not go, because something was built there. */
  get shut(): boolean {
    return this.road.closed?.(this.state.x, this.state.z) ?? false;
  }

  /** Whether somebody can step straight from one spot to the other, with no wall or fence between. */
  open(a: { x: number; z: number }, b: { x: number; z: number }, y: number): boolean {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.12);
    for (let i = 1; i < n; i++) {
      const [x, z] = [a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n];
      const [px, pz] = this.road.push?.(x, z, this.floor(x, z, y + 0.5), 0.12) ?? [x, z];
      if (Math.hypot(px - x, pz - z) > 0.01) return false;
    }
    return true;
  }

  private depth(x: number, z: number, y: number): number {
    return this.road.water(x, z) - y;
  }

  /** Whether the wheels can go to a spot from where they are. */
  private barred(x: number, z: number, y: number): boolean {
    if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 20) return true;
    const { state: s } = this;
    // Whatever was begun over a parked cycle lets it roll out.
    if (this.road.closed?.(x, z) && !this.shut) return true;
    const deep = this.depth(x, z, y);
    // Whoever stands in the tide may still ride out of it.
    const now = this.depth(s.x, s.z, this.y);
    return deep > DEEP && (now <= DEEP || deep > now + 0.002);
  }

  private tick(dt: number, steer: Steer): void {
    const { state: s, road } = this;
    const push = clamp(steer.forward, -1, 1);
    const ahead = { x: -Math.sin(s.yaw), z: -Math.cos(s.yaw) };
    const here = this.floor(s.x, s.z, this.y);
    const wet = this.depth(s.x, s.z, here);
    const way = this.speed < -0.05 || (push < 0 && this.speed < 0.3) ? -1 : 1;
    const climb = clamp((this.floor(s.x + ahead.x * AXLE, s.z + ahead.z * AXLE, this.y + 0.4) - this.floor(s.x - ahead.x * AXLE, s.z - ahead.z * AXLE, this.y + 0.4)) / (2 * AXLE), -1.5, 1.5);

    // Legs: a hill makes you slow, and never stops you on ground that wheels can hold.
    const worn = road.worn?.(s.x, s.z) ?? 1;
    let top = (steer.run ? SPRINT : CRUISE) * (0.84 + 0.16 * worn) / (1 + 2.1 * Math.max(0, climb));
    if (wet > 0.04) top = Math.min(top, 2.6);
    if (push > 0) {
      const want = Math.max(2.1, top) * push;
      if (this.speed < want) this.speed = Math.min(want, this.speed + (this.speed < 0 ? 8 : 3.6) * dt);
      else this.speed -= 1.4 * dt;
      this.pedalled += (Math.max(0, this.speed) / 4.6) * dt;
      this.coasting = 0;
    } else if (push < 0) {
      this.speed = this.speed > 0 ? Math.max(0, this.speed - 9 * dt) : Math.max(-1.7, this.speed + push * 3 * dt);
      this.coasting = 0;
    } else {
      this.speed = this.speed > 0 ? Math.max(0, this.speed - 0.9 * dt) : Math.min(0, this.speed + 5 * dt);
      this.coasting = this.speed > 0.8 ? this.coasting + dt : 0;
    }
    if (push >= 0 && this.speed > 0.2 && climb < -0.03) this.speed += Math.min(2.4, -climb * 5.5) * dt;
    if (wet > 0.04 && this.speed > 2.6) this.speed = damp(this.speed, 2.6, 5, dt);
    this.speed = Math.min(FASTEST, this.speed);

    // Handlebars: wide turns at speed, and a turn on the spot with a foot down.
    this.bars = damp(this.bars, -clamp(steer.side, -1, 1), 9, dt);
    const v = Math.abs(this.speed);
    const rate = v < 0.6 ? 1.5 : Math.min(v / 1.35, 7.5 / v, 2.3);
    const swing = this.bars * rate * way;
    s.yaw = wrapAngle(s.yaw + swing * dt);
    this.lean = damp(this.lean, v > 0.6 ? clamp(Math.atan((swing * this.speed) / 9.8), -0.45, 0.45) : 0, 7, dt);

    const [fx, fz] = [-Math.sin(s.yaw), -Math.cos(s.yaw)];
    const going = this.speed * dt;
    if (going === 0) {
      this.y = here;
      this.settle(dt);
      return;
    }
    let [x, z] = [s.x + fx * going, s.z + fz * going];
    // The front wheel and the middle both keep clear of trunks and walls.
    if (road.push) {
      const lead = way * AXLE;
      const [ax, az] = road.push(x + fx * lead, z + fz * lead, this.y + 0.1, 0.24);
      const [ox, oz] = [ax - x - fx * lead, az - z - fz * lead];
      x += ox;
      z += oz;
      const [bx, bz] = road.push(x, z, this.y + 0.1, 0.34);
      const off = Math.hypot(ox + bx - x, oz + bz - z);
      [x, z] = [bx, bz];
      if (off > 1e-4) {
        const [mx, mz] = [x - s.x, z - s.z];
        const made = (mx * fx + mz * fz) / going;
        this.bump = Math.max(this.bump, v * (1 - clamp(made, 0, 1)));
        this.speed *= clamp(made + 0.02, 0.1, 1) ** (dt * 60);
        // Along a trunk the front wheel finds its own way round.
        const side = ox * Math.cos(s.yaw) - oz * Math.sin(s.yaw);
        if (way > 0) s.yaw = wrapAngle(s.yaw - Math.sign(side || 1) * Math.min(3 * dt, 0.9 * dt + Math.abs(side) * 0.4));
      }
    }
    const y = this.floor(x, z, this.y);
    const nose = this.floor(x + fx * way * 0.5, z + fz * way * 0.5, y + 0.3);
    const run = Math.hypot(x - s.x, z - s.z);
    const up = y - this.y;
    const stops = this.barred(x, z, y) || up > 0.14 + run * 1.3 || up < -0.3 - run * 1.6 || (nose - y > 0.5 * STEEP && nose > y + 0.2) || nose - y < -0.5 * 1.25;
    if (stops) {
      // Sideways along it, if there is room, or not at all.
      this.bump = Math.max(this.bump, v);
      this.speed = Math.abs(this.speed) > 1 ? -this.speed * 0.12 : 0;
      this.y = here;
      this.settle(dt);
      return;
    }
    [s.x, s.z, this.y] = [x, z, y];
    this.rolled += Math.sign(going) * run;
    this.settle(dt);
  }

  /** From the cycle's own metres to the world, upright. */
  out(x: number, z: number): { x: number; z: number } {
    const { x: px, z: pz, yaw } = this.state;
    return { x: px + x * Math.cos(yaw) + z * Math.sin(yaw), z: pz - x * Math.sin(yaw) + z * Math.cos(yaw) };
  }

  /** The seat behind you. */
  perch(): { x: number; y: number; z: number } {
    return { ...this.out(PERCH.x, PERCH.z), y: this.y + PERCH.y };
  }

  /** Somewhere to put your feet: beside it, behind it, or where it stands. */
  aside(): { x: number; y: number; z: number } {
    for (const [dx, dz] of [[-0.85, 0], [0.85, 0], [-0.85, 0.7], [0.85, 0.7], [0, 1.4], [0, -1.5]] as const) {
      const p = this.out(dx, dz);
      if (this.clear(p.x, p.z, this.y, 0.33) && this.open(this.state, p, this.y)) return { ...p, y: this.floor(p.x, p.z, this.y + 0.5) };
    }
    return { x: this.state.x, y: this.y, z: this.state.z };
  }

  private clear(x: number, z: number, y: number, room: number): boolean {
    const h = this.floor(x, z, y + 0.5);
    const [px, pz] = this.road.push?.(x, z, h, room) ?? [x, z];
    return Math.hypot(px - x, pz - z) < 0.01 && Math.abs(h - y) < 0.8 && this.depth(x, z, h) < 0.45;
  }

  stop(): void {
    this.speed = this.bars = this.lean = this.coasting = 0;
  }

  /** Brings it to somebody. False if there is no room for it near them. */
  fetch(to: { x: number; y: number; z: number; yaw: number }): boolean {
    for (const far of [2.2, 3, 4.2]) {
      for (const a of [1.35, -1.35, 0.8, -0.8, 2.2, -2.2, 0, 3.1]) {
        const [x, z] = [to.x - Math.sin(to.yaw + a) * far, to.z - Math.cos(to.yaw + a) * far];
        if (this.road.closed?.(x, z) || this.road.closed?.(to.x, to.z) || !this.clear(x, z, to.y, 0.5)) continue;
        if (!this.open(to, { x, z }, to.y)) continue;
        const y = this.floor(x, z, to.y + 0.5);
        const fit = [AXLE, -AXLE].every((d) => this.clear(x - Math.sin(to.yaw) * d, z - Math.cos(to.yaw) * d, y, 0.24) && Math.abs(this.floor(x - Math.sin(to.yaw) * d, z - Math.cos(to.yaw) * d, y + 0.5) - y) < 0.5);
        if (!fit) continue;
        Object.assign(this.state, { x, z, yaw: to.yaw });
        this.y = y;
        this.stop();
        this.settle();
        return true;
      }
    }
    return false;
  }

  /** What is kept between visits. */
  get kept(): CycleState {
    return { ...this.state, y: this.y };
  }
}
