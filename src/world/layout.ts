import type { Pt } from '../core/spline.ts';

/**
 * Where things stand on Skerrow. x runs east, z runs south, all in metres, with
 * the middle of the island at (0, 0). Heights are above the mean sea level.
 */
export const WORLD_SIZE = 2560;
export const HALF = WORLD_SIZE / 2;

export interface Place {
  id: string;
  name: string;
  x: number;
  z: number;
  /** Shown on the map and called out when you first walk in within this many metres. */
  radius: number;
}

export const PLACES: readonly Place[] = [
  { id: 'landing', name: 'Landing Bay', x: 40, z: 672, radius: 90 },
  { id: 'mill', name: 'Gannet Mill', x: -418, z: 352, radius: 75 },
  { id: 'light', name: 'The Skerry Light', x: 905, z: 716, radius: 70 },
  { id: 'lock', name: 'Harrow Lock', x: 452, z: 330, radius: 70 },
  { id: 'harbour', name: 'Harrow Quay', x: 520, z: 470, radius: 80 },
  { id: 'tarn', name: 'Lantern Tarn', x: 168, z: -96, radius: 110 },
  { id: 'summit', name: 'Old Skerrow', x: -78, z: -352, radius: 70 },
  { id: 'stones', name: 'The Reckoners', x: -486, z: -300, radius: 60 },
  { id: 'pines', name: 'Hollin Wood', x: 470, z: -250, radius: 130 },
];

export const place = (id: string): Place => {
  const p = PLACES.find((q) => q.id === id);
  if (!p) throw new Error(`No place called ${id}`);
  return p;
};

/** Level ground cut for a building: flat out to `inner`, back to nature by `outer`. */
export interface Pad {
  x: number;
  z: number;
  y: number;
  inner: number;
  outer: number;
}

export const PADS: readonly Pad[] = [
  { x: -418, z: 352, y: 47, inner: 15, outer: 62 },
  { x: 905, z: 716, y: 13, inner: 13, outer: 46 },
  { x: 40, z: 660, y: 2.6, inner: 16, outer: 60 },
  { x: 520, z: 470, y: 2.4, inner: 34, outer: 90 },
  { x: -486, z: -300, y: 92, inner: 20, outer: 80 },
];

export const TARN = { x: 168, z: -96, radius: 74, level: 62, depth: 11 } as const;

/** The Harrow, from the tarn to the sea. The last number is the water level there. */
export const RIVER: readonly (readonly [number, number, number])[] = [
  [196, -52, 61.8],
  [232, 6, 55],
  [226, 70, 44],
  [272, 122, 33],
  [330, 158, 22],
  [352, 216, 13],
  [404, 262, 6.2],
  [452, 330, 5.8],
  [492, 384, 0.2],
  [560, 430, -0.4],
  [640, 470, -1.2],
  [740, 510, -2.5],
];
export const RIVER_HALF_WIDTH = 5.5;

/** Footpaths. Each one is levelled across its width and worn down to earth. */
export const PATHS: readonly (readonly Pt[])[] = [
  // Landing Bay to the mill
  [[40, 668], [-20, 630], [-96, 590], [-190, 560], [-268, 500], [-318, 424], [-372, 392], [-404, 366]],
  // Landing Bay to the quay and the lock
  [[40, 668], [108, 632], [196, 600], [300, 570], [400, 530], [492, 478], [470, 420], [434, 346]],
  // Lock up to the tarn
  [[434, 346], [372, 292], [300, 214], [208, 130], [168, 62], [120, 10], [92, -60]],
  // Mill over the moor to the stones
  [[-404, 366], [-448, 262], [-470, 150], [-436, 40], [-470, -80], [-512, -190], [-490, -276]],
  // Tarn to the summit
  [[92, -60], [40, -120], [-40, -150], [-104, -214], [-62, -270], [-104, -318], [-80, -348]],
  // Quay to the causeway head
  [[492, 478], [570, 520], [640, 566], [716, 606], [764, 640]],
  // Tarn through Hollin Wood to the east shore
  [[208, 130], [296, 40], [372, -60], [440, -170], [486, -270], [590, -330], [700, -340]],
];
export const PATH_HALF_WIDTH = 1.5;

/** Dry-shod only at low water: the crest sits just under the mean sea level. */
export const CAUSEWAY: { points: readonly Pt[]; y: number; halfWidth: number } = {
  points: [[764, 640], [800, 664], [842, 676], [880, 702]],
  y: -0.12,
  halfWidth: 2.6,
};
