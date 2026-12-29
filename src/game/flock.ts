import { clamp, damp, smoothstep, wrapAngle } from '../core/math.ts';
import { hash2 } from '../core/noise.ts';

/** What sheep need to know about the land. */
export interface Pasture {
  height(x: number, z: number): number;
  slope(x: number, z: number): number;
  push(x: number, z: number, y: number, radius: number): [number, number];
}

type Mind = 'graze' | 'look' | 'walk' | 'run';

export interface Sheep {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  mind: Mind;
  /** Seconds until it thinks again. */
  wait: number;
  /** Where it is walking to. */
  tx: number;
  tz: number;
  /** Turns of the legs, and how far the head is down, 0 to 1. */
  gait: number;
  head: number;
  size: number;
  /** 1 for the odd dark one. */
  dark: number;
  pitch: number;
  /** Seconds until it may bleat again, and until it will try to run again after being stopped. */
  quiet: number;
  balk: number;
}

const WALK = 0.7;
const RUN = 5.2;
/** They wander this far from the middle of their pasture. */
export const ROAM = 46;
const SHY = 5.5;

/**
 * A few sheep. Each grazes, looks up, and wanders on; together they stay
 * loosely in company, and they trot off when someone walks up to them.
 */
export class Flock {
  readonly sheep: Sheep[] = [];
  /** Set for one step when one of them bleats: which. */
  bleat: Sheep | null = null;
  private readonly home: { x: number; z: number };
  private readonly land: Pasture;
  private turn = 0;

  constructor(home: { x: number; z: number }, count: number, land: Pasture, seed = 0) {
    this.turn = seed * 1000;
    this.home = home;
    this.land = land;
    for (let i = 0; i < count; i++) {
      let [x, z] = [home.x, home.z];
      for (let k = 0; k < 20; k++) {
        const a = hash2(i + seed * 50, k, 61) * Math.PI * 2;
        const r = Math.sqrt(hash2(i + seed * 50, k, 62)) * ROAM * 0.75;
        [x, z] = [home.x + Math.cos(a) * r, home.z + Math.sin(a) * r];
        if (this.fits(x, z)) break;
      }
      this.sheep.push({
        x, z, y: land.height(x, z), yaw: hash2(i + seed * 50, 3, 63) * Math.PI * 2, speed: 0, mind: 'graze', wait: hash2(i + seed * 50, 4, 63) * 9,
        tx: x, tz: z, gait: hash2(i + seed * 50, 5, 63), head: 1, size: 0.86 + hash2(i + seed * 50, 6, 63) * 0.26, dark: hash2(i + seed * 50, 7, 63) > 0.86 ? 1 : 0, pitch: 0, quiet: 0, balk: 0,
      });
    }
  }

  private rnd(): number {
    return hash2(++this.turn, 9, 64);
  }

  private fits(x: number, z: number): boolean {
    if (this.land.slope(x, z) > 0.42 || this.land.height(x, z) < 3) return false;
    const [px, pz] = this.land.push(x, z, this.land.height(x, z), 0.7);
    return Math.hypot(px - x, pz - z) < 0.01;
  }

  private cry(s: Sheep): void {
    if (s.quiet > 0) return;
    s.quiet = 4;
    this.bleat = s;
  }

  /** Picks a new spot to stroll to, drawn a little towards the others. */
  private choose(s: Sheep): void {
    for (let k = 0; k < 8; k++) {
      const a = this.rnd() * Math.PI * 2;
      const r = 3 + this.rnd() * 9;
      const friend = this.sheep[Math.floor(this.rnd() * this.sheep.length) % this.sheep.length]!;
      const x = s.x + Math.cos(a) * r + (friend.x - s.x) * 0.18;
      const z = s.z + Math.sin(a) * r + (friend.z - s.z) * 0.18;
      if (Math.hypot(x - this.home.x, z - this.home.z) > Math.max(ROAM, Math.hypot(s.x - this.home.x, s.z - this.home.z) - 1) || !this.fits(x, z)) continue;
      [s.tx, s.tz] = [x, z];
      s.mind = 'walk';
      s.wait = 20;
      return;
    }
    s.mind = 'look';
    s.wait = 2;
  }

  private think(s: Sheep): void {
    const roll = this.rnd();
    if (s.mind === 'graze' && roll < 0.35) {
      s.mind = 'look';
      s.wait = 1.5 + this.rnd() * 4;
      if (roll < 0.09) this.cry(s);
    } else if (roll < 0.7 && s.mind !== 'walk') this.choose(s);
    else {
      s.mind = 'graze';
      s.wait = 5 + this.rnd() * 14;
    }
  }

  /** `px` and `pz` are where the player is. */
  step(dt: number, px: number, pz: number): void {
    this.bleat = null;
    if (dt <= 0) return;
    for (const s of this.sheep) {
      s.wait -= dt;
      s.quiet -= dt;
      s.balk -= dt;
      const dx = s.x - px;
      const dz = s.z - pz;
      const away = Math.hypot(dx, dz) || 1;
      if (away < SHY && s.mind !== 'run' && s.balk <= 0) {
        s.mind = 'run';
        s.wait = 1.4 + this.rnd() * 1.6;
        if (this.rnd() < 0.3) this.cry(s);
        // Away from you, and round towards home when it is far out, but never by way of where you stand.
        const [ax, az] = [dx / away, dz / away];
        let hx = (this.home.x - s.x) / ROAM;
        let hz = (this.home.z - s.z) / ROAM;
        const at = Math.min(0, hx * ax + hz * az);
        hx -= at * ax;
        hz -= at * az;
        const [wx, wz] = [ax * 0.8 + hx * 1.4, az * 0.8 + hz * 1.4];
        const w = Math.hypot(wx, wz);
        s.tx = s.x + (wx / w) * 14;
        s.tz = s.z + (wz / w) * 14;
      } else if (s.wait <= 0) {
        if (s.mind === 'run') {
          s.mind = 'look';
          s.wait = 2 + this.rnd() * 3;
        } else this.think(s);
      }
      const goX = s.tx - s.x;
      const goZ = s.tz - s.z;
      const left = Math.hypot(goX, goZ);
      if (s.mind === 'walk' && left < 0.6) {
        s.mind = 'graze';
        s.wait = 5 + this.rnd() * 14;
      }
      const moving = s.mind === 'walk' || s.mind === 'run';
      const want = moving && left > 0.4 ? (s.mind === 'run' ? RUN : WALK) : 0;
      s.speed = damp(s.speed, want, s.mind === 'run' ? 5 : 3, dt);
      if (want > 0) {
        const aim = Math.atan2(-goX, -goZ);
        const off = wrapAngle(aim - s.yaw);
        s.yaw = wrapAngle(s.yaw + clamp(off, -1, 1) * Math.min(1, dt * (s.mind === 'run' ? 6 : 2.2)));
        // They do not walk sideways: a sheep that faces the wrong way turns first.
        s.speed *= 1 - 0.6 * dt * 8 * clamp((Math.abs(off) - 0.9) / 1.5);
      }
      if (s.speed > 0.01) {
        let x = s.x - Math.sin(s.yaw) * s.speed * dt;
        let z = s.z - Math.cos(s.yaw) * s.speed * dt;
        for (const o of this.sheep) {
          if (o === s) continue;
          const [ox, oz] = [x - o.x, z - o.z];
          const d = Math.hypot(ox, oz);
          if (d < 1.15 && d > 1e-3) {
            x += (ox / d) * (1.15 - d) * 0.5;
            z += (oz / d) * (1.15 - d) * 0.5;
          }
        }
        // Nor does it push past you.
        const [ox, oz] = [x - px, z - pz];
        const you = Math.hypot(ox, oz);
        if (you < 0.95 && you > 1e-3) [x, z] = [px + (ox / you) * 0.95, pz + (oz / you) * 0.95];
        [x, z] = this.land.push(x, z, s.y, 0.45);
        const y = this.land.height(x, z);
        const run = Math.hypot(x - s.x, z - s.z);
        if (y < 2.4 || (run > 1e-4 && Math.abs(y - s.y) / run > 0.9)) {
          // Too steep, or the sea: think of something else.
          s.mind = 'look';
          s.wait = 1;
          s.balk = 1.2;
          s.speed = 0;
        } else [s.x, s.z] = [x, z];
        s.gait += (s.speed * dt) / (s.mind === 'run' ? 1.5 : 0.75);
      }
      s.y = this.land.height(s.x, s.z);
      const ahead = this.land.height(s.x - Math.sin(s.yaw) * 0.45, s.z - Math.cos(s.yaw) * 0.45);
      const behind = this.land.height(s.x + Math.sin(s.yaw) * 0.45, s.z + Math.cos(s.yaw) * 0.45);
      s.pitch = damp(s.pitch, Math.atan2(ahead - behind, 0.9), 8, dt);
      s.head = damp(s.head, s.mind === 'graze' ? 1 : s.mind === 'walk' ? 0.25 * smoothstep(1, 0, s.speed) : 0, 2.6, dt);
    }
  }
}
