import { clamp, wrapAngle } from '../core/math.ts';
import type { HomeState } from './homes.ts';
import type { Footing, Player } from './player.ts';
import { nextSpot, type Spot } from './ways.ts';

/** How near one person walks past another. */
export const ROOM = 0.85;

/** How somebody finds a way by themself: round trees and houses, in by doors and gates. */
export class Walker {
  /** The best distance so far, how long since it got better, and which way to go round. */
  readonly way = { to: '', best: Infinity, since: 0, round: 0, tries: 0, bend: 0, look: 0 };
  moving = false;
  clock = 0;
  private aim = 0;
  private chosen = 0;
  private mark = { x: 0, z: 0, yx: 0, yz: 0 };
  private leg: { x: number; z: number; until: number; next: Spot & { left: number } | null } = { x: 0, z: 0, until: 0, next: null };
  private readonly world: Footing;
  private readonly lots: () => readonly HomeState[];

  /** The next spot round something that is no house, if there is one in the way. */
  via: ((from: Spot, to: Spot) => Spot | null) | null;

  constructor(world: Footing, lots: () => readonly HomeState[], via: ((from: Spot, to: Spot) => Spot | null) | null = null) {
    this.via = via;
    this.world = world;
    this.lots = lots;
  }

  reset(to = ''): void {
    Object.assign(this.way, { to, best: Infinity, since: 0, round: 0, tries: 0, bend: 0, look: 0 });
  }

  still(b: Player, dt: number): void {
    this.moving = false;
    b.step(dt, { forward: 0, side: 0, run: false, jump: false });
  }

  face(b: Player, x: number, z: number, dt: number): boolean {
    const off = wrapAngle(Math.atan2(-(x - b.x), -(z - b.z)) - b.yaw);
    b.yaw = wrapAngle(b.yaw + clamp(off, -5 * dt, 5 * dt));
    return Math.abs(off) < 0.3;
  }

  /** How bad it would be to go this way for a couple of steps, past these people. */
  trouble(b: Player, past: readonly Player[], yaw: number, left = Infinity): number {
    let cost = 0;
    let y = b.y;
    for (const d of [0.7, 1.4, 2.3]) {
      const [x, z] = [b.x - Math.sin(yaw) * d, b.z - Math.cos(yaw) * d];
      const h = this.world.height(x, z, y);
      const p = this.world.push?.(x, z, h, 0.42) ?? [x, z];
      const weight = d < 1 ? 1.6 : 1;
      if (Math.hypot(p[0] - x, p[1] - z) > 0.03) cost += 2.2 * weight;
      if (!this.way.tries && d < left) for (const you of past) if (Math.hypot(you.x - x, you.z - z) < ROOM && Math.abs(you.y - h) < 1.5) cost += 1.8 * weight;
      if (h - y > 0.95) cost += 2.6 * weight;
      if (y - h > 1.1) cost += 3 * weight;
      const deep = this.world.water(x, z) - h;
      if (deep > 0.95) cost += 5 * weight;
      else if (deep > 0.35) cost += 0.5;
      y = h;
    }
    return cost;
  }

  /** Houses are entered by the door and gardens by the gate. Gives the next spot on the way, or null if nothing built lies between. */
  private door(b: Player, x: number, z: number): Spot & { left: number } | null {
    const { leg } = this;
    const same = Math.hypot(leg.x - x, leg.z - z) < 0.5;
    if (same && this.clock < leg.until && !(leg.next && Math.hypot(leg.next.x - b.x, leg.next.z - b.z) < 0.4)) return leg.next;
    const open = (p: Spot): boolean => {
      const [px, pz] = this.world.push?.(p.x, p.z, this.world.height(p.x, p.z, b.y + 1), 0.3) ?? [p.x, p.z];
      return Math.hypot(px - p.x, pz - p.z) < 0.02;
    };
    const round = this.via?.(b, { x, z }) ?? null;
    this.leg = { x, z, until: this.clock + 0.25, next: round ? { ...round, left: Math.hypot(round.x - x, round.z - z) } : nextSpot(this.lots(), b, { x, z }, open) };
    return this.leg.next;
  }

  /** Walks `b` towards a spot, round whatever is in the way, past `y` and the others. True once it is near enough. */
  go(b: Player, y: Player, others: readonly Player[], name: string, x: number, z: number, near: number, dt: number, run = false): boolean {
    const { way } = this;
    const far = Math.hypot(x - b.x, z - b.z);
    if (way.to !== name) this.reset(name);
    if (far < near) {
      this.still(b, dt);
      return true;
    }
    this.moving = true;
    // Round a house you are getting on, though the spot itself may come no nearer.
    const door = this.door(b, x, z);
    const left = door ? door.left + Math.hypot(door.x - b.x, door.z - b.z) : far;
    if (left < way.best - 0.4) [way.best, way.since] = [left, 0];
    else way.since += dt;
    // Somebody who walks away from you is not a wall: only your own steps count then.
    const { mark } = this;
    if (name === 'you' && Math.hypot(y.x - mark.yx, y.z - mark.yz) > 1 && way.since > 1.3) {
      if (Math.hypot(b.x - mark.x, b.z - mark.z) > 1.2) [way.best, way.since] = [left, 0];
    }
    if (way.since === 0) this.mark = { x: b.x, z: b.z, yx: y.x, yz: y.z };
    if (way.since > 2.6) {
      // No nearer for a while: walk along whatever it is, one way and then the other.
      way.tries++;
      way.round = (way.tries % 2 ? 1 : -1) * (1.3 + 0.25 * way.tries);
      way.since = 0;
      way.best = left + 1.5;
    }
    way.look -= dt;
    if (door) {
      way.round = 0;
      this.aim = Math.atan2(-(door.x - b.x), -(door.z - b.z));
    } else if (way.look <= 0) {
      way.look = 0.12;
      const straight = Math.atan2(-(x - b.x), -(z - b.z));
      if (way.round && way.since > 1.1 + 0.35 * way.tries) way.round = 0;
      let best = Infinity;
      for (const o of [0, 0.4, -0.4, 0.8, -0.8, 1.25, -1.25, 1.8, -1.8, 2.5, -2.5]) {
        const cost = this.trouble(b, others, straight + o, far) + 0.75 * Math.abs(wrapAngle(o - way.round)) + 0.35 * Math.abs(o - way.bend);
        if (cost >= best) continue;
        best = cost;
        this.aim = straight + o;
        this.chosen = o;
      }
      way.bend = this.chosen;
    }
    const off = wrapAngle(this.aim - b.yaw);
    b.yaw = wrapAngle(b.yaw + clamp(off, -6 * dt, 6 * dt));
    // Close to a spot, short steps: nobody walks in circles round where they want to stand.
    const slow = Math.abs(off) > 1.2 ? 0.25 : far < 1.3 && Math.abs(off) > 0.35 ? 0.45 : 1;
    const before = Math.hypot(b.x - y.x, b.z - y.z);
    b.step(dt, { forward: slow, side: 0, run: run && far > 5 && slow === 1, jump: false });
    // They wait for you to move, but not for long: a gate has room for one.
    if (way.since < 1 && !way.tries) this.aside(b, y, before);
    return false;
  }

  /** Nobody walks into your face: a step that would end there slides past instead. */
  private aside(b: Player, y: Player, before: number): void {
    const d = Math.hypot(b.x - y.x, b.z - y.z);
    const min = Math.min(ROOM - 0.15, before);
    if (d >= min || d < 1e-3 || Math.abs(b.y - y.y) > 1.5) return;
    [b.x, b.z] = this.world.push?.(y.x + ((b.x - y.x) / d) * min, y.z + ((b.z - y.z) / d) * min, b.y, 0.32) ?? [b.x, b.z];
  }
}
