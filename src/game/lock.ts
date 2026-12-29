import { clamp, damp, lerp } from '../core/math.ts';
import { LOCK } from '../world/layout.ts';
import { STEP, type Solids } from '../world/scatter.ts';

/**
 * Harrow Lock, as a machine. Water finds its own level: a sluice lets it in from
 * the pool above or out to the tide below, and a gate can only be pushed open
 * when the water stands equally high on both sides of it.
 */
export interface LockState {
  /** The keeper's windlass is back on its hook. */
  windlass: boolean;
  /** Sluices drawn: the upper lets water in, the lower lets it out. */
  upper: boolean;
  lower: boolean;
  /** How far the gates stand open, 0 to 1. */
  upperGate: number;
  lowerGate: number;
  /** Height of the water in the chamber; null means level with the tide. */
  level: number | null;
  /** How far along the canal the middle of the barge is, and past `ADRIFT` how far along the way home. */
  barge: number;
  mended: boolean;
}

export const BARGE = { long: 13.5, wide: 3.3, draught: 0.7 } as const;
/** Where the barge waits in the pool. */
const START = LOCK.pool.x0 + 9.5;
/** Past this point the tide carries it round to the quay by itself. */
export const ADRIFT = LOCK.cut.x1 - 8;
/** The way from the end of the cut to the quay, as x and z. */
export const HOMEWARD = [[ADRIFT, LOCK.z], [LOCK.cut.x1 + 6, LOCK.z], [571.5, 441], [573.2, 449], [573.2, 457.5]] as const;
const HOME_LENGTH = HOMEWARD.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - HOMEWARD[i]![0], p[1] - HOMEWARD[i]![1]), 0);
export const MOORED = ADRIFT + HOME_LENGTH;
/** Metres of difference that a person's back can still push a gate against. */
export const EQUAL = 0.07;

export const newLock = (): LockState => ({
  windlass: false, upper: false, lower: false, upperGate: 0, lowerGate: 0, level: null, barge: START, mended: false,
});

export type Push = 'moved' | 'water' | 'barge';

export class Lock {
  state: LockState;
  /** Level of the tide, set at every step. */
  sea = 0;
  /** How hard water rushes through the sluices, 0 to 1, for the ear and the eye. */
  rush = 0;
  /** Speed of the barge, for its bow wave. */
  pace = 0;
  private hauled = 0;

  constructor(state: LockState = newLock()) {
    this.state = state;
  }

  get level(): number {
    return this.state.level ?? this.sea;
  }

  /** Height of the water under the barge, or anywhere along the canal. */
  waterAt(x: number): number {
    if (x < LOCK.upperGate) return LOCK.pool.level;
    return x < LOCK.lowerGate ? this.level : this.sea;
  }

  /** Whether the barge lies across a gate. */
  private across(gate: number): boolean {
    return Math.abs(this.state.barge - gate) < BARGE.long / 2 + 0.6;
  }

  /** Leans on a balance beam for a moment. `open` says which way. */
  push(which: 'upper' | 'lower', open: boolean, dt: number): Push {
    const s = this.state;
    const key = which === 'upper' ? 'upperGate' : 'lowerGate';
    const outside = which === 'upper' ? LOCK.pool.level : this.sea;
    if (open && s[key] === 0 && Math.abs(outside - this.level) > EQUAL) return 'water';
    if (!open && this.across(which === 'upper' ? LOCK.upperGate : LOCK.lowerGate)) return 'barge';
    s[key] = clamp(s[key] + (open ? dt : -dt) / 4.5);
    return 'moved';
  }

  /** Hauls the barge seawards. False when something is in its way. */
  haul(dt: number): boolean {
    const s = this.state;
    if (s.barge >= ADRIFT) return false;
    const next = s.barge + 0.95 * dt;
    const bow = next + BARGE.long / 2;
    const stern = next - BARGE.long / 2;
    for (const [gate, open] of [[LOCK.upperGate, s.upperGate], [LOCK.lowerGate, s.lowerGate]] as const) {
      if (open < 1 && bow > gate - 0.9 && stern < gate) return false;
    }
    this.hauled = 0.25;
    return true;
  }

  /** `sea` is the tide. Returns true at the moment the barge reaches the quay. */
  step(dt: number, sea: number): boolean {
    const s = this.state;
    this.sea = sea;
    let level = this.level;
    let through = 0;
    // Open gates and drawn sluices let water through in proportion to its fall.
    const flow = (outside: number, sluice: boolean, gate: number): void => {
      const way = (sluice ? 0.34 : 0) + gate * 3;
      if (way === 0) return;
      const gap = outside - level;
      const run = Math.sign(gap) * Math.sqrt(Math.abs(gap)) * way * dt;
      through += Math.min(Math.abs(run), Math.abs(gap));
      level = Math.abs(run) >= Math.abs(gap) || Math.abs(gap) < 0.004 ? outside : level + run;
    };
    flow(LOCK.pool.level, s.upper, s.upperGate);
    flow(sea, s.lower, s.lowerGate);
    s.level = clamp(level, sea - 3, LOCK.pool.level);
    this.rush = damp(this.rush, dt > 0 ? clamp(through / dt / 0.55) : this.rush, 4, dt);

    // The barge gathers way slowly and keeps it a while.
    this.hauled -= dt;
    const adrift = s.barge >= ADRIFT && s.barge < MOORED;
    const want = adrift ? 0.9 * clamp((MOORED - s.barge) / 6, 0.12, 1) : this.hauled > 0 ? 0.95 : 0;
    this.pace = damp(this.pace, want, want > 0 ? 1.2 : 2.5, dt);
    if (this.pace > 0.004 && s.barge < MOORED) {
      const next = s.barge + this.pace * dt;
      const blocked = !adrift && [[LOCK.upperGate, s.upperGate], [LOCK.lowerGate, s.lowerGate]]
        .some(([gate, open]) => open! < 1 && next + BARGE.long / 2 > gate! - 0.8 && next - BARGE.long / 2 < gate!);
      if (blocked) this.pace = 0;
      else s.barge = Math.min(MOORED, next);
    }
    if (s.mended || s.barge < MOORED - 0.05) return false;
    s.barge = MOORED;
    s.mended = true;
    return true;
  }

  /** Where the barge floats and which way it points: 0 is east. */
  float(): { x: number; y: number; z: number; turn: number } {
    const { barge } = this.state;
    if (barge < ADRIFT) return { x: barge, y: this.bargeWater(), z: LOCK.z, turn: 0 };
    const at = (d: number): [number, number] => {
      let left = clamp(d, 0, HOME_LENGTH);
      for (let i = 1; i < HOMEWARD.length; i++) {
        const [a, b] = [HOMEWARD[i - 1]!, HOMEWARD[i]!];
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (left <= long || i === HOMEWARD.length - 1) return [lerp(a[0], b[0], left / long), lerp(a[1], b[1], left / long)];
        left -= long;
      }
      return [ADRIFT, LOCK.z];
    };
    // Bow and stern each follow the line, so it swings round the corners.
    const d = barge - ADRIFT;
    const [bx, bz] = at(d + 4);
    const [sx, sz] = at(d - 4);
    const [x, z] = at(d);
    const turn = d > HOME_LENGTH - 4 ? Math.PI / 2 : Math.atan2(bz - sz, bx - sx);
    return { x, y: this.sea, z, turn };
  }

  private bargeWater(): number {
    const x = this.state.barge;
    // Across an open gate both sides stand level, but for the last finger's breadth.
    return this.waterAt(x);
  }
}

/** The deck of the barge above its water. */
export const DECK = 0.62;

/** Whether a spot is over the barge. */
export function aboard(lock: Lock, x: number, z: number): boolean {
  const f = lock.float();
  const [dx, dz] = [x - f.x, z - f.z];
  const along = dx * Math.cos(f.turn) + dz * Math.sin(f.turn);
  const across = -dx * Math.sin(f.turn) + dz * Math.cos(f.turn);
  return Math.abs(along) < BARGE.long / 2 - 0.3 && Math.abs(across) < BARGE.wide / 2 + 0.05;
}

/** Fresh or tidal water that stands in the canal, or -Infinity away from it. */
export function canalWater(lock: Lock, x: number, z: number): number {
  const d = Math.abs(z - LOCK.z);
  if (x > LOCK.pool.x0 - 3 && x < LOCK.upperGate && d < (x < LOCK.walls.x0 ? LOCK.pool.half + 3 : LOCK.half + 0.3)) return LOCK.pool.level;
  return x >= LOCK.upperGate && x < LOCK.lowerGate && d < LOCK.half + 0.3 ? lock.level : -Infinity;
}

/** The walls, the bridge, the gates and the barge, to walk on and bump into. */
export function lockSolids(solids: Solids, lock: Lock): void {
  const { z, half, wall, top, bridge } = LOCK;
  const { x0, x1 } = LOCK.walls;
  for (const side of [-1, 1]) {
    const [a, b] = [z + side * half, z + side * (half + wall)];
    solids.block(x0, Math.min(a, b), x1, Math.max(a, b), top);
  }
  // A shut gate can be crossed on its footboard, and nobody swims through it.
  for (const [gate, key] of [[LOCK.upperGate, 'upperGate'], [LOCK.lowerGate, 'lowerGate']] as const) {
    const over = (x: number, pz: number, r: number): boolean => Math.abs(pz - z) < half + 0.2 && Math.abs(x - gate + 0.45) < 0.75 + r;
    solids.shape({
      x: gate, z, reach: 4,
      floor: (x, pz, y) => (lock.state[key] < 0.02 && over(x, pz, 0) && y > top - STEP ? top : -Infinity),
      push: (x, pz, y, r) => (lock.state[key] < 0.8 && y < top - STEP && over(x, pz, r)
        ? [x < gate - 0.45 ? gate - 1.2 - r : gate + 0.3 + r, pz] : [x, pz]),
    });
  }
  solids.shape({
    x: (LOCK.pool.x0 + 575) / 2, z: 447, reach: 70,
    floor: (x, pz, y) => {
      if (!aboard(lock, x, pz)) return -Infinity;
      const deck = lock.float().y + DECK;
      return y > deck - STEP * 1.6 ? deck : -Infinity;
    },
    push: (x, pz) => [x, pz],
  });
  solids.block(bridge.x0, z - bridge.reach, bridge.x1, z + bridge.reach, bridge.y);
}
