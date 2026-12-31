import { clamp, damp, wrapAngle } from '../core/math.ts';

/** What the player's feet need to know about the world. */
export interface Footing {
  /** Height of the ground or floor at a spot, for someone whose feet are at `y`. */
  height(x: number, z: number, y: number): number;
  /** Moves a body out of walls. Returns the corrected spot. */
  push?(x: number, z: number, y: number, radius: number): [number, number];
  /** Whether this height is a floor that somebody made. Its edges are edges, not slopes to slide down. */
  made?(x: number, z: number, y: number): boolean;
  /** Height of any water surface here, or -Infinity. */
  water(x: number, z: number): number;
}

export interface Steer {
  /** Forwards and sideways, each -1 to 1. */
  forward: number;
  side: number;
  run: boolean;
  jump: boolean;
}

export const EYE = 1.68;
const WALK = 2.7;
const RUN = 6.4;
const SWIM = 1.7;
/** Steeper than this and you slide instead of climbing. */
const STEEPEST = 1.15;
const FLOAT_DEPTH = 1.35;

/** The one who walks. Plain numbers, so tests can take it for a stroll. */
export class Player {
  x: number;
  z: number;
  y = 0;
  yaw: number;
  pitch = 0;
  vx = 0;
  vz = 0;
  vy = 0;
  grounded = true;
  swimming = false;
  /** Metres walked, for the sway of the head and the sound of steps. */
  stride = 0;
  /** Above 1 after a good meal. */
  pace = 1;
  /** The eye follows the feet a little late, which hides bumps. */
  eye: number;
  private readonly world: Footing;
  private lastWater = -Infinity;

  constructor(world: Footing, x: number, z: number, yaw = 0, y = 1e6) {
    this.world = world;
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    // A little above the old spot, so that you land on the same storey.
    this.y = world.height(x, z, y + 0.1);
    this.eye = this.y + EYE;
  }

  /** Sets you down somewhere else. */
  put(x: number, y: number, z: number): void {
    [this.x, this.y, this.z] = [x, y, z];
    this.vx = this.vy = this.vz = 0;
    this.eye = y + EYE;
    this.swimming = false;
    this.grounded = true;
  }

  look(dx: number, dy: number): void {
    this.yaw = wrapAngle(this.yaw - dx);
    this.pitch = clamp(this.pitch - dy, -1.5, 1.5);
  }

  /** Yaw 0 looks north (-z); it grows as you turn left. */
  step(dt: number, steer: Steer): void {
    // Long frames are cut up, or a slow computer would let you through walls.
    const n = Math.ceil(dt / 0.02);
    for (let i = 0; i < n; i++) this.tick(dt / n, steer);
  }

  private tick(dt: number, steer: Steer): void {
    const water = this.world.water(this.x, this.z);
    const depth = water - this.y;
    // Waves lift and drop you, so letting go of the bottom and finding it again are far apart.
    const floorHere = this.world.height(this.x, this.z, this.y);
    this.swimming = depth > FLOAT_DEPTH - 0.05
      || (this.swimming && depth > 0.6 && water - floorHere > FLOAT_DEPTH - 0.25);
    const heave = Number.isFinite(water) && Number.isFinite(this.lastWater) ? (water - this.lastWater) / dt : 0;
    this.lastWater = water;
    const len = Math.max(1, Math.hypot(steer.forward, steer.side));
    const f = steer.forward / len;
    const s = steer.side / len;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const wade = 1 - 0.55 * clamp(depth / FLOAT_DEPTH);
    const speed = this.swimming ? SWIM * (steer.run ? 1.5 : 1) : (steer.run ? RUN : WALK) * wade * this.pace;
    const tx = (-sin * f + cos * s) * speed;
    const tz = (-cos * f - sin * s) * speed;
    const grip = this.swimming ? 2.5 : this.grounded ? 11 : 1.2;
    this.vx = damp(this.vx, tx, grip, dt);
    this.vz = damp(this.vz, tz, grip, dt);

    // Climbing costs speed, and ground that is too steep turns you aside.
    const reach = 0.35;
    const here = this.world.height(this.x, this.z, this.y);
    const made = this.world.made?.(this.x, this.z, this.y) ?? false;
    const beside = (dx: number, dz: number): number => {
      const h = this.world.height(this.x + dx, this.z + dz, this.y);
      return made && h < here - 0.36 ? here : h;
    };
    const gx = (beside(reach, 0) - beside(-reach, 0)) / (2 * reach);
    const gz = (beside(0, reach) - beside(0, -reach)) / (2 * reach);
    const steep = Math.hypot(gx, gz);
    let mx = this.vx;
    let mz = this.vz;
    if (this.grounded && !this.swimming && steep > 0.01) {
      const nx = gx / steep;
      const nz = gz / steep;
      const up = mx * nx + mz * nz;
      if (up > 0) {
        const keep = steep > STEEPEST ? 0 : 1 / (1 + 0.9 * steep * steep);
        mx -= nx * up * (1 - keep);
        mz -= nz * up * (1 - keep);
      }
      if (steep > STEEPEST) {
        const slide = Math.min(4, (steep - STEEPEST) * 5);
        mx -= nx * slide;
        mz -= nz * slide;
      }
    }
    let x = this.x + mx * dt;
    let z = this.z + mz * dt;
    const pushed = this.world.push?.(x, z, this.y, 0.32);
    if (pushed) [x, z] = pushed;
    const moved = Math.hypot(x - this.x, z - this.z);
    this.x = x;
    this.z = z;

    const floor = this.world.height(x, z, this.y);
    if (this.swimming) {
      const level = water - FLOAT_DEPTH;
      this.vy = damp(this.vy, clamp(heave, -3, 3) + (level - this.y) * 5, 14, dt);
      this.y = Math.max(floor, this.y + this.vy * dt);
      this.grounded = false;
    } else if (this.grounded) {
      if (steer.jump && steep < STEEPEST) {
        this.vy = 4.3;
        this.grounded = false;
        this.y += this.vy * dt;
      } else if (this.y - floor > 0.55 + moved * 1.2) {
        this.grounded = false;
        this.vy = 0;
      } else {
        this.y = floor;
        this.vy = 0;
        this.stride += moved;
      }
    } else {
      this.vy -= 12.5 * dt;
      this.y += this.vy * dt;
      if (this.y <= floor) {
        this.y = floor;
        this.vy = 0;
        this.grounded = true;
      }
    }
    if (Math.abs(this.y - here) > 5) this.eye = this.y + EYE;
    this.eye = damp(this.eye, this.y + EYE, 16, dt);
  }
}
