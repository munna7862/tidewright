import { clamp, damp, lerp } from '../core/math.ts';
import { LOCK, QUAY } from '../world/layout.ts';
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
export const HOMEWARD = [[ADRIFT, LOCK.z], [LOCK.cut.x1 + 6, LOCK.z], [570.5, 441], [568, 449], [568, 457.8]] as const;
const HOME_LENGTH = HOMEWARD.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - HOMEWARD[i]![0], p[1] - HOMEWARD[i]![1]), 0);
export const MOORED = ADRIFT + HOME_LENGTH;
/** The leaves of a gate sweep this far upstream as they open. */
const SWEEP = 3.1;
/** A ladder on the face of the quay, beside the barge's berth. */
export const QUAY_LADDER = { x: QUAY.edge.x1, z: 465.8 } as const;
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
  /** A gate that has been set going, and which way. It weighs tons, so it finishes by itself. */
  private swinging: { which: 'upper' | 'lower'; open: boolean } | null = null;
  /** Set for one step when a gate comes to rest. */
  rested: { which: 'upper' | 'lower'; open: boolean } | null = null;

  constructor(state: LockState = newLock()) {
    this.state = state;
    // A game saved while a gate swung: it swings open.
    for (const which of ['upper', 'lower'] as const) {
      const at = which === 'upper' ? state.upperGate : state.lowerGate;
      if (at > 0 && at < 1) this.swinging = { which, open: true };
    }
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
    const { barge } = this.state;
    return barge + BARGE.long / 2 > gate - SWEEP + 0.1 && barge - BARGE.long / 2 < gate + 0.3;
  }

  /** Leans on a balance beam for a moment. `open` says which way. */
  push(which: 'upper' | 'lower', open: boolean, dt: number): Push {
    const s = this.state;
    const key = which === 'upper' ? 'upperGate' : 'lowerGate';
    const outside = which === 'upper' ? LOCK.pool.level : this.sea;
    if (open && s[key] === 0 && Math.abs(outside - this.level) > EQUAL) return 'water';
    if (!open && this.across(which === 'upper' ? LOCK.upperGate : LOCK.lowerGate)) return 'barge';
    if (s[key] === (open ? 1 : 0)) return 'moved';
    s[key] = clamp(s[key] + (open ? dt : -dt) / 4.5);
    this.swinging = { which, open };
    this.pushed = true;
    return 'moved';
  }

  /** Somebody leaned on it since the last step. */
  private pushed = false;

  /** Hauls the barge seawards. False when something is in its way. */
  haul(dt: number): boolean {
    const s = this.state;
    if (s.barge >= ADRIFT) return false;
    const next = s.barge + 0.95 * dt;
    const bow = next + BARGE.long / 2;
    const stern = next - BARGE.long / 2;
    for (const [gate, open] of [[LOCK.upperGate, s.upperGate], [LOCK.lowerGate, s.lowerGate]] as const) {
      if (open < 1 && bow > gate - SWEEP && stern < gate) return false;
    }
    this.hauled = 0.25;
    return true;
  }

  /** `sea` is the tide. Returns true at the moment the barge reaches the quay. */
  step(dt: number, sea: number): boolean {
    const s = this.state;
    this.sea = sea;
    this.rested = null;
    if (this.swinging) {
      const { which, open } = this.swinging;
      const now = (): number => (which === 'upper' ? s.upperGate : s.lowerGate);
      // Nobody is pushing any more, and it swings on.
      if (!this.pushed && now() !== (open ? 1 : 0) && this.push(which, open, dt) !== 'moved') this.swinging = null;
      if (now() === (open ? 1 : 0)) [this.rested, this.swinging] = [{ which, open }, null];
    }
    this.pushed = false;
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
    // Gates like these only hold water back from one side: a tide that stands higher pushes in between them.
    s.level = clamp(level, sea, LOCK.pool.level);
    this.rush = damp(this.rush, dt > 0 ? clamp(through / dt / 0.55) : this.rush, 4, dt);

    // The barge gathers way slowly and keeps it a while.
    this.hauled -= dt;
    const adrift = s.barge >= ADRIFT && s.barge < MOORED;
    const want = adrift ? 0.9 * clamp((MOORED - s.barge) / 6, 0.12, 1) : this.hauled > 0 ? 0.95 : 0;
    this.pace = damp(this.pace, want, want > 0 ? 1.2 : 2.5, dt);
    if (this.pace > 0.004 && s.barge < MOORED) {
      const next = s.barge + this.pace * dt;
      const blocked = !adrift && [[LOCK.upperGate, s.upperGate], [LOCK.lowerGate, s.lowerGate]]
        .some(([gate, open]) => open! < 1 && next + BARGE.long / 2 > gate! - SWEEP + 0.05 && next - BARGE.long / 2 < gate!);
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

/** Someone on foot, and the ground they walk on. */
interface Hauler {
  x: number;
  y: number;
  z: number;
  grounded: boolean;
  swimming: boolean;
}

/** Whoever hauls the barge walks along with it, but not into the water, off a wall or through one. */
export function walkAlong(
  p: Hauler, by: number, floor: (x: number, z: number, y: number) => number, push: (x: number, z: number, y: number, r: number) => [number, number], sea: number,
): void {
  if (!p.grounded || p.swimming) return;
  // Looks a pace ahead, not only at the next inch.
  const ahead = floor(p.x + by + Math.sign(by) * 0.6, p.z, p.y);
  if (ahead < p.y - 0.8 || ahead < sea + 0.1) return;
  [p.x, p.z] = push(p.x + by, p.z, p.y, 0.32);
}

/** The walls, the bridge, the gates and the barge, to walk on and bump into. */
export function lockSolids(solids: Solids, lock: Lock): void {
  const { z, half, wall, top, bridge } = LOCK;
  const { x0, x1 } = LOCK.walls;
  // The keeper's hut.
  solids.block(503.65, z + 8.15, 506.35, z + 10.25, top + 2.4);
  for (const side of [-1, 1]) {
    // The walls with the paving behind them, and the ends where they turn into the banks.
    for (const [ax, bx, near, far] of [[x0, x1, half, half + wall + 1.9], [x0 - 0.6, x0 + 0.2, half + 0.4, half + 8.6], [x1 - 0.2, x1 + 0.6, half + 0.4, half + 8.6]] as const) {
      const [a, b] = [z + side * near, z + side * far];
      solids.block(ax, Math.min(a, b), bx, Math.max(a, b), top);
    }
    const [a, b] = [z + side * LOCK.cut.half, z + side * bridge.reach];
    solids.block(bridge.x0, Math.min(a, b), bridge.x1, Math.max(a, b), bridge.y);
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
    push: (x, pz, y, r) => {
      const f = lock.float();
      if (y > f.y + DECK - STEP * 1.6) return [x, pz];
      const [c, s] = [Math.cos(f.turn), Math.sin(f.turn)];
      const along = (x - f.x) * c + (pz - f.z) * s;
      const across = -(x - f.x) * s + (pz - f.z) * c;
      const [long, wide] = [BARGE.long / 2 + r, BARGE.wide / 2 + r];
      if (Math.abs(along) >= long || Math.abs(across) >= wide) return [x, pz];
      // Out over the nearest side, but never between the hull and the quay.
      const berthed = lock.state.barge > ADRIFT + 8;
      if (!berthed && long - Math.abs(along) < wide - Math.abs(across)) {
        const move = Math.sign(along || 1) * long - along;
        return [x + move * c, pz + move * s];
      }
      const move = (berthed ? -1 : Math.sign(across || 1)) * wide - across;
      return [x - move * s, pz + move * c];
    },
  });
  // Boats and swimmers pass under the middle of the bridge.
  solids.shape({
    x: (bridge.x0 + bridge.x1) / 2, z, reach: 5,
    floor: (x, pz, y) => (x > bridge.x0 && x < bridge.x1 && Math.abs(pz - z) < LOCK.cut.half + 0.1 && y > bridge.y - STEP ? bridge.y : -Infinity),
    push: (x, pz) => [x, pz],
  });
}
