import { clamp, damp, smoothstep, wrapAngle } from '../core/math.ts';
import { MILL } from '../world/layout.ts';
import type { Solids } from '../world/scatter.ts';

/**
 * Gannet Mill, as a machine. Wind pushes the sails; the sails turn the brake
 * wheel; that drives the wallower on the upright shaft; the great spur wheel at
 * its foot drives the stone nut, and the nut turns the millstone.
 */
export const BRAKE_WHEEL = 64;
export const SPUR_WHEEL = 72;
/** Radius of a wheel for each of its teeth, metres: wheels only mesh if this is shared. */
export const PITCH = 0.018;
/** The gap between the great wheel's rim and the stone spindle only takes this wheel. */
export const NUT_ROOM = 18;
/** Turns of the stone for one turn of the sails, as the miller's beam says. */
export const WANTED = 8;

/** Slower than this, the sails cannot drive the stone. */
export const WORKING = 0.35;

/** Where the stone spindle stands, from the middle of the mill. */
export const NUT_ANGLE = 3.75;
const NUT_REACH = (SPUR_WHEEL + NUT_ROOM) * PITCH;
export const SPINDLE = { x: Math.cos(NUT_ANGLE) * NUT_REACH, z: Math.sin(NUT_ANGLE) * NUT_REACH } as const;
/** Where the tail pole ends, behind the cap and near the ground. */
export const TAIL = { out: 8.6, y: 1.0 } as const;

/** Carries whoever holds the winch round with it, still looking at the pole. */
export function goRound(p: { x: number; z: number; yaw: number }, by: number): void {
  const [c, s] = [Math.cos(by), Math.sin(by)];
  const [rx, rz] = [p.x - MILL.x, p.z - MILL.z];
  p.x = MILL.x + rx * c - rz * s;
  p.z = MILL.z + rx * s + rz * c;
  p.yaw = wrapAngle(p.yaw - by);
}

/** What you bump into at the mill: its wall with a doorway, the stone and the shaft. */
export function millSolids(solids: Solids): void {
  solids.ring({
    x: MILL.x, z: MILL.z, inner: MILL.inner, outer: MILL.outer, door: MILL.door, doorHalf: MILL.doorHalf,
    y: MILL.y + 0.02, top: MILL.y + MILL.height,
  });
  solids.add(MILL.x + SPINDLE.x, MILL.z + SPINDLE.z, 0.86, MILL.y + 1.4);
  solids.add(MILL.x, MILL.z, 0.2, MILL.y + 10);
}

export const insideMill = (x: number, z: number): boolean =>
  Math.hypot(x - MILL.x, z - MILL.z) < (MILL.inner + MILL.outer) / 2;

export interface MillState {
  /** Teeth of the wheel on the upright shaft's head, or null. */
  wallower: number | null;
  /** Teeth of the wheel on the stone spindle, or null. */
  nut: number | null;
  cloths: boolean;
  brake: boolean;
  /** Where the sails face: the direction the wind should come from. */
  cap: number;
  mended: boolean;
}

export type MillEvent = 'too-fast' | 'too-slow' | 'mended' | null;

export const newMill = (): MillState => ({
  wallower: null, nut: null, cloths: false, brake: true, cap: 0.5, mended: false,
});

export class Mill {
  state: MillState;
  /** Turns, in radians, for drawing. */
  sails = 0.4;
  /** Radians a second. */
  speed = 0;
  /** Seconds of good running so far. */
  good = 0;
  /** Flour in the bin, 0 to 1. */
  flour = 0;
  private strain = 0;

  constructor(state: MillState = newMill()) {
    this.state = state;
    if (state.mended) this.flour = 1;
  }

  /** Turns of the stone for each turn of the sails; 0 while a wheel is missing. */
  get ratio(): number {
    const { wallower, nut } = this.state;
    return wallower && nut ? (BRAKE_WHEEL / wallower) * (SPUR_WHEEL / nut) : 0;
  }

  /** How squarely the sails meet the wind, 0 to 1. `from` is where the wind comes from. */
  facing(from: number): number {
    return clamp(Math.cos(wrapAngle(this.state.cap - from))) ** 2;
  }

  /** Whether a wheel can go on the stone spindle. Bigger ones foul the great wheel, smaller ones miss it. */
  static nutFits(teeth: number): boolean {
    return teeth === NUT_ROOM;
  }

  /** `wind` 0 to 1, `from` its direction. */
  step(dt: number, wind: number, from: number): MillEvent {
    const s = this.state;
    // Once mended, a fantail keeps the sails turned into the wind.
    if (s.mended) s.cap = wrapAngle(s.cap + clamp(wrapAngle(from - s.cap), -0.05 * dt, 0.05 * dt));
    const cloth = s.cloths ? 1 : 0.12;
    const push = smoothstep(0.08, 0.75, wind) * this.facing(from) * cloth;
    let top = push * 1.9;
    // A stone geared too high drags; one with no load lets the sails race a little.
    if (this.ratio > 0) top *= clamp(1.12 - Math.max(0, this.ratio - WANTED) * 0.02);
    if (s.brake) top = 0;
    this.speed = damp(this.speed, top, s.brake ? 1.6 : 0.35, dt);
    if (top === 0 && this.speed < 0.002) this.speed = 0;
    this.sails = (this.sails + this.speed * dt) % (Math.PI * 2 * 64);

    if (this.ratio === 0 || this.speed < WORKING) {
      this.strain = 0;
      return null;
    }
    const off = this.ratio / WANTED;
    if (off > 0.96 && off < 1.05) {
      this.strain = 0;
      this.good += dt;
      this.flour = clamp(this.flour + dt * 0.07);
      if (!s.mended && this.good > 6) {
        s.mended = true;
        return 'mended';
      }
      return null;
    }
    this.strain += dt;
    if (this.strain > 3) {
      this.strain = 0;
      s.brake = true;
      return off > 1 ? 'too-fast' : 'too-slow';
    }
    return null;
  }
}
