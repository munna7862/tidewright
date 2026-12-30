import { clamp, damp, smoothstep, wrapAngle } from '../core/math.ts';
import { BERTHS, HALF, LOCK } from '../world/layout.ts';
import type { Steer } from './player.ts';

/** A small sailing boat. Plain numbers and no graphics, so tests can take her out. */
export interface BoatState {
  x: number;
  z: number;
  /** Which way she points: 0 is east, a quarter turn is south. */
  turn: number;
  /** You are at her tiller. */
  aboard: boolean;
  /** You have sailed her before. */
  known: boolean;
}

export const newBoat = (): BoatState => ({ x: BERTHS[0].x, z: BERTHS[0].z, turn: BERTHS[0].turn, aboard: false, known: false });

export const HULL = { long: 5.2, wide: 1.86, draught: 0.38 } as const;
/** Where you sit, measured from her middle, and how high your eyes are above the water she floats on. */
/** Where a companion sits: how far ahead of the middle, and how far to the right. */
export const BENCH = { x: -0.55, z: 0.46 } as const;
export const SEAT = { back: 1.55, eye: 1.5 } as const;
/** She will not go out further than this. */
const LIMIT = HALF - 60;
const ROW = 3.1;
const KEEL = 0.65;

/** What she needs to know about the world. */
export interface Waters {
  /** Level of the sea without its waves, and with them at a spot. */
  sea: number;
  water(x: number, z: number): number;
  ground(x: number, z: number): number;
  /** Moves a point out of piles, quays and barges. */
  push(x: number, z: number, y: number, radius: number): [number, number];
  /** Wind: the way it blows, as an angle, and its strength from 0 to 1. */
  wind: { angle: number; force: number };
}

/** How well she sails at an angle to where the wind comes from: not at all into it, best across it. */
export const drive = (off: number): number =>
  smoothstep(0.55, 1.25, Math.abs(off)) * (1 - 0.25 * smoothstep(2.1, Math.PI, Math.abs(off)));

const POINTS = [[2.5, 0], [1.3, 0.75], [1.3, -0.75], [0, 0.95], [0, -0.95], [-1.6, 0.85], [-1.6, -0.85], [-2.5, 0]] as const;

export class Boat {
  state: BoatState;
  /** Metres a second through the water; below zero when you back her. */
  speed = 0;
  /** Height of the water under her, and how she leans: bow up, and starboard down. */
  y = 0;
  pitch = 0;
  roll = 0;
  /** Swing of the boom out from the middle line; positive is to starboard. */
  boom = 0.3;
  /** How full the sail is, 0 to 1, and whether the oars are out. */
  fill = 0;
  rowing = false;
  /** Set for one step when she first hits something, to how hard. Scraping along is quiet. */
  bump = 0;
  private scrape = 0;

  constructor(state: BoatState = newBoat()) {
    this.state = state;
  }

  /** Metres of water to spare under the shallowest part of her. Below zero she touches something. */
  room(w: Waters, x: number, z: number, turn: number): number {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    let least = Infinity;
    for (const [along, across] of POINTS) {
      const px = x + along * c - across * s;
      const pz = z + along * s + across * c;
      least = Math.min(least, w.sea - w.ground(px, pz) - HULL.draught);
      // Feet can step over a low thing, and a hull cannot: so she asks from below the water.
      const [qx, qz] = w.push(px, pz, w.sea - KEEL, 0.12);
      const pushed = Math.hypot(qx - px, qz - pz);
      if (pushed > 0.001) least = Math.min(least, -1 - pushed);
      // Her mast is taller than the bridge over the canal.
      if (px < LOCK.bridge.x1 + 2 && px > LOCK.pool.x0 - 10 && Math.abs(pz - LOCK.z) < 9) least = Math.min(least, -3 - (LOCK.bridge.x1 + 2 - px));
    }
    return least;
  }

  /**
   * The nearest spot where she floats, looked for once each time she goes aground.
   * The tide leaves her dry on rough beaches, and nobody should be stranded by a small rock.
   */
  private slip: { x: number; z: number } | null = null;

  /** Shoves her over the ground towards the water. */
  private shove(dt: number, pace: number, w: Waters): void {
    const s = this.state;
    if (!this.slip || this.room(w, this.slip.x, this.slip.z, s.turn) < 0) {
      this.slip = null;
      // First a way with nothing tall across it, like the landing stage; failing that, any way.
      for (const clear of [true, false]) {
        const shut = new Set<number>();
        for (let far = 0.5; far < 90 && !this.slip; far += 0.5) {
          for (let i = 0; i < 24 && !this.slip; i++) {
            if (shut.has(i)) continue;
            const a = s.turn + Math.PI + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 12);
            const [x, z] = [s.x + Math.cos(a) * far, s.z + Math.sin(a) * far];
            const [qx, qz] = w.push(x, z, w.sea - 0.15, HULL.wide / 2);
            if (clear && Math.hypot(qx - x, qz - z) > 0.001) shut.add(i);
            else if (this.room(w, x, z, s.turn) >= 0.02) this.slip = { x, z };
          }
        }
      }
      if (!this.slip) return;
    }
    const [dx, dz] = [this.slip.x - s.x, this.slip.z - s.z];
    const far = Math.hypot(dx, dz);
    const k = Math.min(1, (pace * dt) / (far || 1));
    s.x += dx * k;
    s.z += dz * k;
  }

  step(dt: number, steer: Steer, w: Waters): void {
    const n = Math.max(1, Math.ceil(dt / 0.034));
    this.bump = 0;
    this.scrape = Math.max(0, this.scrape - dt);
    for (let i = 0; i < n; i++) this.tick(dt / n, steer, w);
    this.ride(dt, w);
  }

  private tick(dt: number, steer: Steer, w: Waters): void {
    const s = this.state;
    const from = w.wind.angle + Math.PI;
    const off = wrapAngle(s.turn - from);
    const sailing = drive(off) * (2 + 7.5 * w.wind.force);
    const ahead = s.aboard ? steer.forward : 0;
    this.rowing = s.aboard && ahead > 0.05 && sailing < ROW;
    const want = ahead > 0.05 ? ahead * Math.max(sailing, ROW) : ahead < -0.05 ? ahead * 1.2 : 0;
    this.speed = damp(this.speed, want, ahead < -0.05 && this.speed > 0 ? 1.1 : want > this.speed ? 0.55 : 0.35, dt);
    if (!s.aboard && Math.abs(this.speed) < 0.02) this.speed = 0;
    this.fill = damp(this.fill, s.aboard && ahead > 0.05 ? ahead * smoothstep(0, 0.4, drive(off)) : 0, 1.6, dt);

    const here = this.room(w, s.x, s.z, s.turn);
    if (here >= 0) this.slip = null;
    else if (ahead < -0.05 || !s.aboard) {
      this.speed = 0;
      this.shove(dt, s.aboard ? 1.1 : 0.5, w);
      return;
    }
    const helm = s.aboard ? steer.side * (this.speed < -0.1 ? -1 : 1) * (0.34 + 0.26 * clamp(Math.abs(this.speed) / 5)) : 0;
    if (helm !== 0) {
      const turn = wrapAngle(s.turn + helm * dt);
      const room = this.room(w, s.x, s.z, turn);
      if (room >= 0 || room >= here) s.turn = turn;
      else {
        // Hard against something she fends off a little, and comes round.
        for (let i = 0; i < 8; i++) {
          const [x, z] = [s.x + Math.cos(i * 0.785) * 2.5 * dt, s.z + Math.sin(i * 0.785) * 2.5 * dt];
          if (this.room(w, x, z, turn) < 0) continue;
          [s.x, s.z, s.turn] = [x, z, turn];
          break;
        }
      }
    }
    if (this.speed === 0) return;
    let [mx, mz] = [Math.cos(s.turn) * this.speed * dt, Math.sin(s.turn) * this.speed * dt];
    // The current far out sets back towards the island.
    if (Math.abs(s.x + mx) > LIMIT && mx * s.x > 0) mx = 0;
    if (Math.abs(s.z + mz) > LIMIT && mz * s.z > 0) mz = 0;
    const room = this.room(w, s.x + mx, s.z + mz, s.turn);
    if (room >= 0 || room >= here) {
      s.x += mx;
      s.z += mz;
      return;
    }
    // Slide along whatever is in the way, or stop.
    if (this.scrape === 0) this.bump = Math.abs(this.speed);
    this.scrape = 0.7;
    for (const [ax, az] of [[mx, 0], [0, mz]] as const) {
      if (this.room(w, s.x + ax, s.z + az, s.turn) < Math.min(0, here)) continue;
      s.x += ax;
      s.z += az;
      this.speed *= 1 - 1.5 * dt;
      return;
    }
    this.speed *= -0.12;
  }

  /** Floats her on the waves. */
  ride(dt: number, w: Waters): void {
    const { x, z, turn } = this.state;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const at = (along: number, across: number): number =>
      Math.max(w.water(x + along * c - across * s, z + along * s + across * c), w.ground(x, z) + 0.2);
    const [bow, stern, port, starboard] = [at(1.9, 0), at(-1.9, 0), at(0, -0.8), at(0, 0.8)];
    const off = wrapAngle(turn - (w.wind.angle + Math.PI));
    const lean = this.fill * w.wind.force * Math.sin(off) * 0.2;
    const quick = dt === 0 ? 1 : 1 - Math.exp(-5 * dt);
    this.y += ((bow + stern + port + starboard) / 4 - this.y) * (this.y === 0 ? 1 : quick);
    this.pitch += (Math.atan2(bow - stern, 3.8) + 0.012 * clamp(this.speed / 6) - this.pitch) * quick;
    this.roll += (Math.atan2(port - starboard, 1.6) * 0.8 + lean - this.roll) * quick;
    // The boom hangs out on the side away from the wind, further the more the wind is behind.
    const side = Math.sin(off) >= 0 ? 1 : -1;
    const out = 0.22 + 1.05 * smoothstep(0.6, 2.9, Math.abs(off));
    this.boom = damp(this.boom, side * out, 2.2, dt);
  }

  /** You get out and hold her where she is. */
  leave(): void {
    this.state.aboard = false;
    this.speed = 0;
  }

  /** Where your body is when you sit at the tiller. */
  seat(): { x: number; y: number; z: number } {
    const { x, z, turn } = this.state;
    return { x: x - Math.cos(turn) * SEAT.back, y: this.y - 0.18 - this.pitch * SEAT.back, z: z - Math.sin(turn) * SEAT.back };
  }

  /** Where a companion's feet are, on the bench before the mast. */
  bench(): { x: number; y: number; z: number } {
    const { x, z, turn } = this.state;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    return { x: x + c * BENCH.x - s * BENCH.z, y: this.y - 0.18, z: z + s * BENCH.x + c * BENCH.z };
  }

  /** The nearest dry spot you could step to, if she lies close enough to one. */
  ashore(w: Waters, floor: (x: number, z: number) => number): { x: number; y: number; z: number } | null {
    const { x, z, turn } = this.state;
    let best: { x: number; y: number; z: number } | null = null;
    let score = Infinity;
    for (let i = 0; i < 24; i++) {
      const a = turn + (i / 24) * Math.PI * 2;
      const [ex, ez] = [Math.cos(a - turn) * (HULL.long / 2), Math.sin(a - turn) * (HULL.wide / 2)];
      const edge = Math.hypot(ex, ez);
      for (const more of [0.7, 1.4, 2.2]) {
        const [px, pz] = [x + Math.cos(a) * (edge + more), z + Math.sin(a) * (edge + more)];
        const y = floor(px, pz);
        if (y < w.sea + 0.12 || y > w.sea + 3.6) continue;
        const [qx, qz] = w.push(px, pz, y, 0.32);
        if (Math.hypot(qx - px, qz - pz) > 0.01) continue;
        // Level enough to stand on.
        if (Math.abs(floor(px + 0.4, pz) - y) > 0.4 || Math.abs(floor(px, pz + 0.4) - y) > 0.4) continue;
        const cost = more + Math.abs(y - w.sea) * 0.2;
        if (cost < score) [best, score] = [{ x: px, y, z: pz }, cost];
      }
    }
    return best;
  }

  /** Brings her to a berth, as if she had come in on a long line. */
  call(berth: (typeof BERTHS)[number]): void {
    Object.assign(this.state, { x: berth.x, z: berth.z, turn: berth.turn, aboard: false });
    this.speed = this.fill = 0;
    this.y = 0;
  }
}
