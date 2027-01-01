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
  /** Only there when this stream runs. */
  stream?: string;
}

export const PLACES: readonly Place[] = [
  { id: 'landing', name: 'Landing Bay', x: 40, z: 672, radius: 90 },
  { id: 'mill', name: 'Gannet Mill', x: -418, z: 352, radius: 75 },
  { id: 'light', name: 'The Skerry Light', x: 905, z: 716, radius: 70 },
  { id: 'lock', name: 'Harrow Lock', x: 505, z: 443, radius: 38 },
  { id: 'harbour', name: 'Harrow Quay', x: 520, z: 470, radius: 80 },
  { id: 'tarn', name: 'Lantern Tarn', x: 168, z: -96, radius: 110 },
  { id: 'summit', name: 'Old Skerrow', x: -9, z: -356, radius: 60 },
  { id: 'stones', name: 'The Reckoners', x: -486, z: -300, radius: 60 },
  { id: 'merrow', name: 'Merrow Rock', x: 420, z: 1040, radius: 62 },
  { id: 'longfall', name: 'The Long Fall', x: 180, z: -196, radius: 42, stream: 'longfall' },
  { id: 'kettle', name: 'Kettle Fall', x: -126, z: 476, radius: 34, stream: 'beck' },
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
  /** Worn to bare earth out to here. */
  bare?: number;
}

export const PADS: readonly Pad[] = [
  { x: -418, z: 352, y: 53, inner: 15, outer: 74, bare: 6.5 },
  { x: 905, z: 716, y: 13, inner: 13, outer: 46, bare: 6 },
  { x: 40, z: 660, y: 2.6, inner: 16, outer: 60 },
  { x: 520, z: 470, y: 2.4, inner: 34, outer: 90, bare: 16 },
  { x: -486, z: -300, y: 92, inner: 20, outer: 80 },
  { x: 420, z: 1040, y: 6.5, inner: 7, outer: 26, bare: 3.4 },
];

export const TARN = { x: 168, z: -96, radius: 74, level: 62, depth: 11 } as const;

/** The course of the Harrow, from the tarn to the sea. The ground decides its water level. */
export const RIVER: readonly Pt[] = [
  [196, -52], [232, 6], [226, 70], [272, 122], [330, 158], [352, 216], [404, 262],
  [452, 330], [492, 384], [560, 430], [640, 470], [740, 510],
];
export const RIVER_HALF_WIDTH = 5.5;

/** Smaller waters. Each starts where the hill gives one up, and drops at once where it falls. */
export const STREAMS: readonly { id: string; points: readonly Pt[]; half: number; wind: number; into: 'tarn' | 'sea'; falls: readonly { x: number; z: number; drop: number }[] }[] = [
  {
    id: 'longfall', half: 2.7, wind: 3, into: 'tarn',
    points: [[238, -306], [233, -280], [222, -258], [213, -244], [205, -231], [199, -218], [189, -207], [179, -195], [174, -182], [171, -168], [170, -152]],
    falls: [{ x: 213, z: -244, drop: 15 }, { x: 199, z: -218, drop: 27 }],
  },
  {
    id: 'beck', half: 1.9, wind: 7, into: 'sea',
    points: [[-62, 40], [-66, 90], [-80, 140], [-94, 195], [-100, 250], [-112, 300], [-128, 345], [-138, 395], [-134, 440], [-126, 472], [-123, 496], [-120, 520], [-118, 560], [-110, 596], [-116, 640], [-126, 690], [-130, 716]],
    falls: [{ x: -66, z: 86, drop: 5 }, { x: -80, z: 140, drop: 5 }, { x: -128.5, z: 463, drop: 9.5 }],
  },
];

/** Footpaths. Each one is levelled across its width and worn down to earth. */
export const PATHS: readonly (readonly Pt[])[] = [
  // Landing Bay to the mill
  [[40, 668], [-20, 630], [-96, 590], [-190, 560], [-268, 500], [-318, 424], [-372, 392], [-404, 366]],
  // Landing Bay to the quay, and on to the bridge over the lock's tail
  [[40, 668], [108, 632], [196, 600], [300, 570], [400, 530], [492, 478], [516, 462], [525.75, 447]],
  // From the bridge along the river
  [[525.75, 425], [512, 414], [476, 405], [448, 372], [434, 346]],
  // Lock up to the tarn
  [[434, 346], [372, 292], [300, 214], [208, 130], [168, 62], [120, 10], [92, -60]],
  // Mill over the moor to the stones
  [[-404, 366], [-448, 262], [-470, 150], [-436, 40], [-470, -80], [-512, -190], [-490, -276]],
  // Tarn to the summit
  [[92, -60], [40, -120], [-40, -150], [-104, -214], [-74, -262], [-60, -312], [-36, -335], [-24, -327], [-8, -325], [-3, -333], [-13, -340], [-24, -346], [-24, -357], [-14, -362], [-6, -359]],
  // Quay to the causeway head
  [[492, 478], [570, 520], [640, 566], [716, 606], [764, 640]],
  // From the causeway round the seaward side and up to the light
  [[864, 690], [854, 700], [852, 714], [853, 728], [859, 742], [872, 752], [888, 750], [904, 747], [912, 737], [908, 724]],
  // Tarn through Hollin Wood to the east shore
  [[208, 130], [296, 40], [372, -60], [440, -170], [486, -270], [590, -330], [700, -340]],
];
export const PATH_HALF_WIDTH = 1.5;

/** Dry-shod only at low water: the crest sits just under the mean sea level. */
export const CAUSEWAY: { points: readonly Pt[]; y: number; halfWidth: number } = {
  points: [[764, 640], [800, 664], [842, 676], [864, 690]],
  y: -0.12,
  halfWidth: 2.6,
};

/** Gannet Mill: a round tower with its door towards the path. */
export const MILL = { x: -418, z: 352, y: 53.1, inner: 3.35, outer: 4.12, door: Math.PI / 4, doorHalf: 0.68, height: 10.2 } as const;

/** Where each wooden wheel lies until someone picks it up. The numbers are its teeth. */
export const WHEEL_SPOTS: Readonly<Record<number, { x: number; z: number; lean: number; turn: number; lift: number }>> = {
  32: { x: 47.9, z: 667.9, lean: 0.14, turn: -0.95, lift: 0.1 },
  28: { x: -420.6, z: 353.0, lean: 0.06, turn: 3.3, lift: 0.1 },
  22: { x: -421.4, z: 356.6, lean: 0.1, turn: 2.2, lift: 0.1 },
  18: { x: -486, z: -300, lean: 0, turn: 0.4, lift: 0.74 },
};

/** The Skerry Light. The door looks at the end of the path. */
export const LIGHT = { x: 905, z: 716, y: 13.05 } as const;
/** Harrow Quay: a stone edge and a pier into the river's mouth, square to the map. */
export const QUAY = {
  y: 2.46,
  edge: { x0: 558, z0: 446, x1: 566, z1: 496 },
  pier: { x0: 565, z0: 467, x1: 612, z1: 472.4 },
  shed: { x: 541, z: 451, w: 7, d: 4.6 },
  /** Dug out in front of the edge, so that boats can lie there. */
  basin: { x0: 565.4, z0: 436, x1: 616, z1: 492, y: -2.3 },
} as const;
/** Things the keeper needs, where they lie. */
export const THING_SPOTS = {
  oil: { x: 607.6, z: 471.2, y: 3.09 },
  panel: { x: 116.5, z: -33.5 },
  windlass: { x: -7.2, z: -354.4 },
} as const;

/**
 * Harrow Lock, on a canal that runs due east along `z` from a pool on the hillside
 * to the tidal river. The river is too steep for boats, so they came down here.
 */
export const LOCK = {
  z: 436,
  /** Half the clear width between the walls, how thick those are, and their top. */
  half: 2.7, wall: 1.5, top: 5.2,
  pool: { x0: 460, level: 4.6, half: 5.2, bed: 2.7 },
  upperGate: 493, lowerGate: 517,
  cut: { x1: 556, half: 3.3, bed: -2.4 },
  walls: { x0: 487, x1: 521 },
  bridge: { x0: 524, x1: 527.5, y: 3.8, reach: 10.4 },
} as const;

/** Where sheep graze, and how many. */
export const PASTURES = [{ x: -20, z: 524, count: 9 }, { x: -505, z: 284, count: 8 }] as const;

/** A bench on the bluff by Gannet Mill. Nothing stands between it and the place where the sun goes down. */
export const BENCH = { x: -434, z: 348, look: { x: -0.917, z: -0.399 }, half: 0.44 } as const;

/** The Reckoners: nine standing stones around a flat one. */
export const STONES = { x: -486, z: -300, radius: 11.5, count: 9 } as const;
/** A small wood above the bay, near enough to cut timber in on your first morning. */
export const COPSE = { x: 112, z: 594, radius: 24 } as const;
/** Where bamboo, bananas and mangoes stand a short walk east of the bay, in that order. */
export const HIDEAWAY = [{ x: 168, z: 648, r: 15 }, { x: 196, z: 634, r: 13 }, { x: 150, z: 622, r: 13 }] as const;
/** The chopping block on the beach, with an axe in it, and the post where rope is twisted. */
export const BLOCK = { x: 33, z: 654, post: { x: 30.6, z: 652.6 } } as const;
export const BOAT = { x: 50, z: 666, turn: 0.55 } as const;

/** Merrow Rock, out in the southern sea: a dial that tells the tide, and a staff in the water to set it by. */
export const MERROW = { x: 420, z: 1040, staff: { x: 402, z: 991 } } as const;

/** The landing stage: planks on piles, out to where a boat floats at any tide. */
export const JETTY = { y: 1.55, x0: 60.9, z0: 684, x1: 63.1, z1: 724 } as const;
/** Where a boat can lie, which way she points (0 is east, a quarter turn is south), where others can lie when that place is taken, which way is away from the stage, and the bell that calls her. */
export const BERTHS = [
  { id: 'landing', x: 64.7, z: 719, turn: Math.PI / 2, more: [[59.3, 730, -1, 0], [59.3, 739, -1, 0], [64.7, 746, 1, 0], [64.7, 737, 1, 0], [64.7, 728, 1, 0]], off: [1, 0], bell: { x: 61.3, z: 714 } },
  { id: 'quay', x: 592, z: 474.4, turn: 0, more: [[582.6, 474.4, 0, 1], [573.4, 474.4, 0, 1], [620.2, 474.4, 0, 1], [610.8, 474.4, 0, 1], [601.4, 474.4, 0, 1]], off: [0, 1], bell: { x: 586, z: 471.9 } },
] as const;

/** Where a broken ship can lie: on the sand east of Landing Bay, or west of it if something of yours is in the way. Her bow looks out to sea. */
export const WRECK_SITES = [{ x: 326, z: 716, turn: -0.806 }, { x: -421, z: 637, turn: -1.52 }] as const;
/** Ground round her on which nobody builds. */
export const WRECK_ROOM = 23;
