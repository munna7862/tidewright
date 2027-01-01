/**
 * A sleep, second by second: the eyes close, open once more on the bed from the side of the room,
 * close again, and it is another hour when they open.
 */
export const NAP = { dark: 1.15, tired: 3.9, leap: 5.1, up: 5.7 } as const;

export class Nap {
  t = 0;

  /** Whether the picture shows the bed and who lies in it. */
  get scene(): boolean {
    return this.t >= NAP.dark && this.t < NAP.leap;
  }

  /** Whether the lids are down, or going down. */
  get shut(): boolean {
    return this.t < NAP.dark || (this.t >= NAP.tired && this.t < NAP.up);
  }

  get over(): boolean {
    return this.t >= NAP.up;
  }

  /** True once, at the moment when the hour leaps. */
  step(dt: number): boolean {
    const before = this.t;
    // However slow the picture is, the hour never leaps before eyes that are still open.
    this.t = Math.min(before + dt, before < NAP.dark ? NAP.dark : before < NAP.tired ? NAP.tired : before < NAP.leap ? NAP.leap : Infinity);
    return before < NAP.leap && this.t >= NAP.leap;
  }

  /** Enough of looking: straight on to the morning. */
  hurry(): void {
    if (this.scene) this.t = Math.max(this.t, NAP.tired);
  }
}
