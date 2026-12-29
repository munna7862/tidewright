import { damp, TAU } from '../core/math.ts';
import { LIGHT } from '../world/layout.ts';
import { type Solids, STEP } from '../world/scatter.ts';

/**
 * The Skerry Light, as a machine. A falling weight turns the lens; a governor
 * holds it to one speed; each of the four glass panels gathers the lamp into a
 * beam. A ship at sea knows a light by its time between flashes.
 */
export const PANELS = 4;
/** Seconds between flashes at each setting of the governor. */
export const NOTCHES = [20, 14, 10, 7, 5] as const;
/** One flash every ten seconds: that is what the charts say. */
export const CHARTED = 10;

export interface LightState {
  /** The missing lens panel is back. */
  panel: boolean;
  oil: boolean;
  lit: boolean;
  /** How far the weight is wound up, 0 to 1. */
  wound: number;
  notch: number;
  mended: boolean;
}

export const newLight = (): LightState => ({ panel: false, oil: false, lit: false, wound: 0, notch: 0, mended: false });

export class Light {
  state: LightState;
  /** Turn of the lens, and its speed in radians a second. */
  turn = 0.6;
  speed = 0;
  /** Seconds it has kept the right time so far. */
  good = 0;

  constructor(state: LightState = newLight()) {
    this.state = state;
  }

  /** Seconds between flashes once the lens has settled. */
  get period(): number {
    return NOTCHES[this.state.notch]!;
  }

  wind(dt: number): void {
    this.state.wound = Math.min(1, this.state.wound + dt / 4);
  }

  /** Returns true at the moment it is mended. */
  step(dt: number): boolean {
    const s = this.state;
    const running = s.wound > 0;
    this.speed = damp(this.speed, running ? TAU / PANELS / this.period : 0, 0.7, dt);
    if (!running && this.speed < 0.001) this.speed = 0;
    this.turn = (this.turn + this.speed * dt) % (TAU * 64);
    // The weight takes eight minutes to fall. Once the light is mended its keeper sees to that.
    if (running && !s.mended) s.wound = Math.max(0, s.wound - dt / 480);
    const right = s.lit && s.panel && running && this.period === CHARTED
      && Math.abs(this.speed * this.period * PANELS - TAU) < TAU * 0.03;
    this.good = right ? this.good + dt : 0;
    if (s.mended || this.good < CHARTED) return false;
    s.mended = true;
    return true;
  }
}

/** Heights from the ground at the tower's foot. */
export const TOWER = {
  /** Clear width inside, the shaft down the middle that the weight falls through, and the wall's foot. */
  inner: 2.35, shaft: 0.7, foot: 3.7,
  deck: 21, rise: 3.5,
  /** The lamp room's wall and the railing around the gallery. */
  room: 2.35, rail: 3.42,
  door: 1.2, doorHalf: 0.62, stairFrom: 1.75,
  /** The lamp room's own door, out to the gallery. */
  hatch: 3.9, hatchHalf: 0.6,
} as const;
/** The stair needs this much of a turn open above it, or you would hit your head on the deck. */
export const STAIR_GAP = 3.75;
/** On the ground floor the space under the first steps is boarded off up to here, where there is room to stand. */
export const UNDER_STAIR = 3.85;

const turnFrom = (from: number, angle: number): number => (((angle - from) % TAU) + TAU) % TAU;

/** The tower to walk in: a wall with a door, a winding stair, a deck and its rail. */
export function lightSolids(solids: Solids): void {
  const [c, s] = [Math.cos(STORE.turn), Math.sin(STORE.turn)];
  const corner = 0.45;
  for (const [along, across, r] of [
    [-0.95, 0, STORE.d / 2], [0, 0, STORE.d / 2], [0.95, 0, STORE.d / 2],
    ...[-1, 1].flatMap((a) => [-1, 0, 1].map((b) => [a * (STORE.w / 2 - corner), b * (STORE.d / 2 - corner), corner])),
  ] as [number, number, number][]) {
    solids.add(LIGHT.x + STORE.x + c * along + s * across, LIGHT.z + STORE.z - s * along + c * across, r + 0.04, LIGHT.y + 4);
  }
  const t = TOWER;
  const { x: cx, z: cz, y: base } = LIGHT;
  const deck = base + t.deck;
  solids.shape({
    x: cx, z: cz, reach: t.foot + 0.5,
    floor(x, z, y) {
      const r = Math.hypot(x - cx, z - cz);
      if (r > t.foot || y < base - STEP) return -Infinity;
      let best: number = base;
      const a = turnFrom(t.stairFrom, Math.atan2(z - cz, x - cx));
      if (r < t.inner + 0.1) {
        const n = Math.floor((y + STEP - base) / t.rise - a / TAU);
        const h = base + t.rise * (a / TAU + Math.min(n, t.deck / t.rise - 1));
        if (n >= 0) best = Math.max(best, h);
      }
      const open = r < t.inner && a > TAU - STAIR_GAP;
      if (y > deck - STEP && r < t.rail + 0.2 && !open) best = Math.max(best, deck);
      return best;
    },
    push(x, z, y, radius) {
      const dx = x - cx;
      const dz = z - cz;
      const r = Math.hypot(dx, dz) || 1e-3;
      const angle = Math.atan2(dz, dx);
      if (y > deck + 14) return [x, z];
      const up = y > deck - STEP;
      const door = up ? t.hatch : t.door;
      const half = up ? t.hatchHalf : t.doorHalf;
      const inner = up ? t.room - 0.08 : t.inner;
      const outer = up ? t.room + 0.08 : t.foot;
      // There is no door part of the way up.
      const passable = up || y < base + 1;
      let to = r;
      let way = angle;
      const a = turnFrom(t.stairFrom, angle);
      if (y < base + 0.35 && r < t.inner && a > 0.8 && a < UNDER_STAIR) {
        way = t.stairFrom + UNDER_STAIR;
        x = cx + Math.cos(way) * r;
        z = cz + Math.sin(way) * r;
      }
      if (up && r > t.rail - radius && r < t.rail + 0.5) to = t.rail - radius;
      else if (r < t.shaft + radius) to = t.shaft + radius;
      else if (r > inner - radius && r < outer + radius) {
        const off = Math.atan2(Math.sin(angle - door), Math.cos(angle - door)) * r;
        const room = half - radius * 0.8;
        if (passable && Math.abs(off) < room) return [x, z];
        if (passable && Math.abs(off) < half + radius && r > inner && r < outer) way = door + (Math.sign(off) * room) / r;
        else to = r > (inner + outer) / 2 ? outer + radius : inner - radius;
      } else return [x, z];
      return [cx + Math.cos(way) * to, cz + Math.sin(way) * to];
    },
  });
}

/** The keeper's store beside the tower, from the tower's middle. */
export const STORE = { x: -6.4, z: -3.4, turn: 0.42, w: 5.4, d: 3.5 } as const;

/** Whether you are inside the tower or on its gallery, and not just beside it. */
export const insideTower = (x: number, y: number, z: number): boolean => {
  const r = Math.hypot(x - LIGHT.x, z - LIGHT.z);
  return y > LIGHT.y - 1 && r < (y > LIGHT.y + TOWER.deck - 1 ? TOWER.room : 3);
};
