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
}

export const QUALITY: Record<QualityName, Quality> = {
  low: { scale: 0.7, samples: 0, shadowSize: 1024, textureSize: 512, detail: 2.2, occlusion: false },
  medium: { scale: 0.85, samples: 4, shadowSize: 1536, textureSize: 1024, detail: 2.6, occlusion: true },
  high: { scale: 1, samples: 4, shadowSize: 2048, textureSize: 1024, detail: 3, occlusion: true },
  ultra: { scale: 1.25, samples: 4, shadowSize: 4096, textureSize: 2048, detail: 4, occlusion: true },
};

export const isQuality = (s: string | null): s is QualityName => s !== null && Object.hasOwn(QUALITY, s);
