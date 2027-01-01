export type QualityName = 'low' | 'medium' | 'high' | 'ultra';

export interface Quality {
  /** Part of the screen's pixels that are really drawn, before scaling up. */
  scale: number;
  samples: number;
  shadowSize: number;
  textureSize: number;
  /** How far the finest ground reaches, in patches. */
  detail: number;
  occlusion: boolean;
  /** Steps of the search for reflections in water; 0 mirrors the sky only. */
  mirror: number;
  /** Fineness of the sea's surface. */
  seaDetail: number;
  /** Blades of grass, 1 at high quality. */
  grass: number;
  /** How far trees keep their full shape, 1 at high quality. */
  plantReach: number;
  /** Width of the picture of the clouds, and how finely each ray looks through them. */
  cloudSize: number;
  cloudSteps: number;
  /** Part of the deep forest and its undergrowth that grows. */
  forest: number;
}

export const QUALITY: Record<QualityName, Quality> = {
  low: { scale: 0.7, samples: 0, shadowSize: 1024, textureSize: 512, detail: 2.2, occlusion: false, mirror: 0, seaDetail: 0.8, grass: 0.3, plantReach: 0.6, cloudSize: 640, cloudSteps: 28, forest: 0.4 },
  medium: { scale: 0.85, samples: 4, shadowSize: 1536, textureSize: 1024, detail: 2.6, occlusion: true, mirror: 16, seaDetail: 1.2, grass: 0.6, plantReach: 0.8, cloudSize: 1024, cloudSteps: 36, forest: 0.7 },
  high: { scale: 1, samples: 4, shadowSize: 2048, textureSize: 1024, detail: 3, occlusion: true, mirror: 24, seaDetail: 1.6, grass: 1, plantReach: 1, cloudSize: 1440, cloudSteps: 48, forest: 1 },
  ultra: { scale: 1.25, samples: 4, shadowSize: 4096, textureSize: 2048, detail: 4, occlusion: true, mirror: 36, seaDetail: 2.2, grass: 1.7, plantReach: 1.5, cloudSize: 2048, cloudSteps: 64, forest: 1 },
};

export const isQuality = (s: string | null): s is QualityName => s !== null && Object.hasOwn(QUALITY, s);

/** Parts of full resolution to fall back on, best first. */
export const EASE = [1, 0.86, 0.74, 0.63, 0.54] as const;

/**
 * Trades pixels for speed. It goes down a step when frames come late, comes back
 * up when there is time to spare, and undoes a step that did not help: a screen
 * held at 30 frames a second is not made faster by drawing less.
 */
export class Pacer {
  step = 0;
  /** Smoothed seconds per frame. */
  frame = 1 / 60;
  private since = 0;
  private before = 0;
  private rest = 0;

  get ease(): number {
    return EASE[this.step]!;
  }

  /** Tells it how long the last frame took. True when the resolution should change. */
  tick(seconds: number): boolean {
    if (seconds > 0.5) return false; // The page was asleep, not slow.
    this.frame += (seconds - this.frame) * 0.06;
    this.since += seconds;
    this.rest = Math.max(0, this.rest - seconds);
    if (this.since < 2) return false;
    this.since = 0;
    if (this.before > 0) {
      const helped = this.frame < this.before * 0.94;
      this.before = 0;
      if (!helped) {
        this.step--;
        this.rest = 60;
        return true;
      }
    }
    if (this.rest > 0) return false;
    if (this.frame > 1 / 42 && this.step < EASE.length - 1) {
      this.before = this.frame;
      this.step++;
      return true;
    }
    if (this.frame < 1 / 55 && this.step > 0) {
      this.step--;
      this.rest = 8;
      return true;
    }
    return false;
  }
}
