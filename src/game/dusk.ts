import type { Act } from './crew.ts';
import type { Part } from './fest.ts';
import type { Friend } from './minds.ts';
import type { Deed } from './story.ts';
import { clamp } from '../core/math.ts';
import { BENCH } from '../world/layout.ts';

/** Radians: whoever sits there looks this way. */
export const BENCH_YAW = Math.atan2(-BENCH.look.x, -BENCH.look.z);
/** Island hours at which it is worth sitting down, and when the last of the sun has gone. */
export const EVENING = { from: 17.25, to: 19.2, gone: 19.5 } as const;
/** Real seconds from sitting down to dark. */
export const SITS = 26;

export interface Sitting { with: Friend | null; t: number; /** Island hours to go by in all. */ span: number; said: boolean }

/** Sitting down for a sunset, alone or with somebody. Time goes by faster meanwhile. */
export class Dusk {
  sitting: Sitting | null = null;
  /** Set for one step when the sun has gone down. */
  over: { with: Friend | null } | null = null;
  /** Set for one step when whoever sits there has something to say. */
  speaks: Friend | null = null;

  /** Island hours to go by in `dt` seconds on top of the usual ones. */
  hurry(dt: number): number {
    return this.sitting ? (this.sitting.span / SITS) * dt : 0;
  }

  static side(s: 1 | -1): { x: number; z: number } {
    return { x: BENCH.x - BENCH.look.z * BENCH.half * s, z: BENCH.z + BENCH.look.x * BENCH.half * s };
  }

  step(dt: number, fair: boolean): void {
    this.over = null;
    this.speaks = null;
    const s = this.sitting;
    if (!s) return;
    s.t += dt;
    if (!s.said && s.t > SITS * 0.42) {
      s.said = true;
      this.speaks = s.with;
    }
    if (s.t >= SITS) {
      this.over = { with: s.with };
      this.sitting = null;
    } else if (!fair) this.sitting = null;
  }

  stop(): void {
    this.sitting = null;
  }

  sit(who: Friend | null, hours: number): void {
    const h = hours % 24;
    // The usual hours go by as well while you sit.
    this.sitting = { with: who, t: 0, span: Math.max(0, EVENING.gone - h - SITS / 60), said: false };
  }

  /** What somebody does who sits there with you. */
  part(who: Friend): Part | null {
    const s = this.sitting;
    if (!s || s.with !== who) return null;
    const at = Dusk.side(-1);
    return { ...at, look: { x: at.x + BENCH.look.x * 50, z: at.z + BENCH.look.z * 50 }, act: 'sit' satisfies Act, phase: 0, glide: true };
  }

  /** The bench, for whoever stands at it. `who` is the one who came along, if anybody did. */
  deeds(hours: number, fair: boolean, who: { id: Friend; name: string } | null, height: number): Deed[] {
    if (this.sitting) return [];
    const h = hours % 24;
    const now = h >= EVENING.from && h <= EVENING.to;
    const label = !now ? (h < EVENING.from && h > 4 ? 'A bench that looks west. Come back when the sun is low' : 'A bench that looks west. The sun has gone down')
      : !fair ? 'A bench that looks west. There is no sun to see tonight'
      : who ? `Sit down with ${who.name} and watch the sun go down` : 'Sit down and watch the sun go down';
    return [{ id: 'dusk', x: BENCH.x, y: height + 0.5, z: BENCH.z, near: 3, aim: 0.72, label, mute: !now || !fair, last: !now || !fair, act: () => (now && fair ? this.sit(who?.id ?? null, hours) : undefined) } as Deed];
  }
}

/** How far the eyes have come down to the height of somebody who sits, from 0 to 1. */
export const settled = (s: Sitting | null): number => (s ? clamp(s.t / 1.2) : 0);
