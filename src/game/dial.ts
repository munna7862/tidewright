import { damp } from '../core/math.ts';
import { MERROW } from '../world/layout.ts';
import type { Solids } from '../world/scatter.ts';

/**
 * The Tide Dial on Merrow Rock. A float in a well ought to drive its hand, but
 * the clutch slipped long ago. Set the hand to where the sea really stands and
 * let the clutch in, and it keeps the tide again.
 */
export interface DialState {
  /** Where the hand points, in metres above the mean sea. */
  hand: number;
  mended: boolean;
}

/** The dial is marked from minus this to plus this. */
export const REACH = 1.2;
/** How close the hand has to be before the clutch bites. */
export const BITE = 0.2;

export const newDial = (): DialState => ({ hand: 1.15, mended: false });

/** A height as the staff and the dial are marked. */
export const mark = (y: number): string => {
  const near = Math.abs(y).toFixed(1);
  return near === '0.0' ? 'nought' : `${y < 0 ? 'minus' : 'plus'} ${near}`;
};

export class Dial {
  state: DialState;
  /** What the eye sees: the hand moves a little late. */
  shown: number;

  constructor(state: DialState = newDial()) {
    this.state = state;
    this.shown = state.hand;
  }

  /** Turns the hand upwards; past the top it comes round from below. */
  wind(dt: number): void {
    if (this.state.mended) return;
    this.state.hand += 0.26 * dt;
    if (this.state.hand > REACH) this.shown = this.state.hand = -REACH;
  }

  /** Lets the clutch in. True if it bites. */
  engage(sea: number): boolean {
    if (this.state.mended || Math.abs(this.state.hand - sea) > BITE) return false;
    this.state.mended = true;
    return true;
  }

  step(dt: number, sea: number): void {
    if (this.state.mended) this.state.hand = sea;
    this.shown = damp(this.shown, this.state.hand, 5, dt);
  }
}

/** The house, its well and the staff, for feet and hulls. `foot` is the ground the house stands on. */
export function dialSolids(solids: Solids, foot: number): void {
  const { x, z, staff } = MERROW;
  solids.add(x, z, 1.95, foot + 8);
  solids.add(x - 1.05, z - 1.6, 0.4, foot + 0.62);
  solids.add(staff.x, staff.z, 0.2, 2);
}
