import { BUILT_BOATS, type BuiltBoat } from './boat.ts';
import { nearestOnLine } from '../core/spline.ts';
import { BENCH, BLOCK, CAUSEWAY, HALF, JETTY, LOCK, MERROW, PADS, PLACES, QUAY, RIVER, STONES, TARN, THING_SPOTS, WHEEL_SPOTS, WRECK_ROOM, WRECK_SITES } from '../world/layout.ts';
import { STEP, type Shape, type Solids } from '../world/scatter.ts';

/** The shape of a house, in metres. Its door looks along +z, and its floor is at height 0. */
export const HOUSE = {
  /** Half its length and half its depth, to the outside of the walls. */
  w: 3.2, d: 2.4, wall: 0.16, tall: 2.35, ridge: 4.05, eaves: 0.5,
  door: { x: -1.2, half: 0.56, tall: 1.98 },
  window: { x: 1.35, half: 0.5, y0: 0.95, y1: 1.75 },
  /** The flight in front of the door: its width, and how far it reaches out as it goes down. */
  steps: { half: 0.95, run: 0.32, rise: 0.21, count: 9 },
  hearth: { x: 2.45, z: -0.35 },
  /** Wide enough for two: its middle, and half its width and length. Its head is at the back wall. */
  bed: { x: -2.18, z: -1.14, w: 0.8, d: 1.06, tall: 0.52 },
  /** A stool by the fire. */
  stool: { x: 1.2, z: 0.75, tall: 0.47 },
  /** Outside, beside the door: where rope is twisted, and where wood is stacked. */
  post: { x: -3.4, z: 3.7 }, stack: { x: 3.0, z: 4.0 },
} as const;

export interface Piece {
  id: string;
  /** Fits into "The … wants 3 wood" and "Hold to put up the …". */
  name: string;
  wood: number;
  rope: number;
  /** Bamboo does as well as wood here. */
  light?: boolean;
  /** Where hands are needed, in the house's own metres. */
  at: readonly [number, number, number];
}

/** What a house is made of, in the order that it goes up. */
export const PIECES: readonly Piece[] = [
  { id: 'sills', name: 'ground beams', wood: 3, rope: 0, at: [0, 0.1, 2.2] },
  { id: 'floor', name: 'floor', wood: 4, rope: 0, at: [0, 0.2, 1.2] },
  { id: 'back-posts', name: 'back posts', wood: 2, rope: 1, at: [0, 1.2, -2.3] },
  { id: 'front-posts', name: 'front posts', wood: 2, rope: 1, at: [0.4, 1.2, 2.3] },
  { id: 'plates', name: 'top beams', wood: 2, rope: 2, at: [0, 2, 0] },
  { id: 'back', name: 'back wall', wood: 3, rope: 0, at: [0, 1.2, -2.3] },
  { id: 'left', name: 'left wall', wood: 3, rope: 0, at: [-3.1, 1.2, 0] },
  { id: 'right', name: 'right wall', wood: 3, rope: 0, at: [3.1, 1.2, 0] },
  { id: 'front', name: 'front wall', wood: 2, rope: 0, at: [0.6, 1.2, 2.3] },
  { id: 'rafters', name: 'rafters', wood: 3, rope: 2, light: true, at: [0, 2.3, 0] },
  { id: 'back-roof', name: 'back of the roof', wood: 3, rope: 0, light: true, at: [0, 2.3, -1.6] },
  { id: 'front-roof', name: 'front of the roof', wood: 3, rope: 0, light: true, at: [0, 2.3, 1.6] },
  { id: 'door', name: 'door and shutters', wood: 1, rope: 1, at: [-0.4, 1.2, 2.4] },
  { id: 'inside', name: 'bed and hearth', wood: 2, rope: 0, at: [0.2, 0.9, -0.4] },
];
const step = (id: string): number => PIECES.findIndex((p) => p.id === id) + 1;
/** How many pieces have to stand before each of these is there. */
export const HAS = {
  floor: step('floor'), back: step('back'), left: step('left'), right: step('right'), front: step('front'),
  backPosts: step('back-posts'), frontPosts: step('front-posts'), roof: step('front-roof'), door: step('door'), inside: step('inside'),
} as const;
export const DONE = PIECES.length;

/** Seconds of work in one piece, for one pair of hands. */
export const TOIL = 5;

/** Everything that can be pegged out. A house has no kind written down, because houses came first. */
export type Kind = 'house' | 'garden' | 'yard' | 'field' | 'byre' | 'hall' | BuiltBoat;
/** What is pegged out whole. A house of your own drawing, a hall, grows piece by piece instead. */
export type Pegged = Exclude<Kind, 'hall'>;
export const KINDS = ['house', 'garden', 'yard', 'field', 'byre', ...BUILT_BOATS] as const;
/** Boats go up on the beach like houses, and leave it when they are done. */
export const floats = (kind: Kind | undefined): kind is BuiltBoat => kind === 'skiff' || kind === 'cutter';

export interface HomeState {
  kind?: Kind;
  x: number;
  z: number;
  /** Height of the floor. */
  y: number;
  /** 0 has the door to the south; it grows as the house turns left. */
  turn: number;
  /** How many of the pieces stand. */
  built: number;
  /** A house of your own drawing answers these for itself. */
  readonly lot?: Plan;
  /** Ground that is taken, by what is only marked out and by the steps as well. */
  claims?(x: number, z: number, margin: number): boolean;
  covers?(x: number, z: number, margin?: number): boolean;
  sheltered?(x: number, y: number, z: number): boolean;
  readonly comforts?: Comforts;
  /** Doorways cut through the walls of a house that has been built on to. */
  cuts?: readonly { x: number; z: number; /** 0 at the back, then round to the right. */ way: number }[];
}

export type Berth = { x: number; y: number; z: number; turn: number };
/** What a house holds for the people in it, in the world's own metres. */
export interface Comforts {
  /** There is a bed in a closed room, with a way in. */
  ready: boolean;
  /** Middles of the beds. A turn of 0 has the head at the back. */
  beds: readonly Berth[];
  fires: readonly Berth[];
  seats: readonly Berth[];
  /** Free floor. */
  floor: readonly Berth[];
}

/** What there is to know about each kind before a single peg is in. Lengths are halves, in metres; the way in looks along +z. */
export interface Plan {
  /** Fits into "Peg out a … here". */
  name: string;
  w: number;
  d: number;
  /** Room kept free in front, for steps or a gate. */
  front: number;
  /** The most that the ground may rise across it. */
  steep: number;
  /** How many the island can carry. */
  most: number;
  gate: { x: number; half: number };
  /** Where rope is twisted and wood is stacked while it goes up. */
  post: { x: number; z: number };
  stack: { x: number; z: number };
  pieces: readonly Piece[];
  /** Said when the last piece is in. */
  done: string;
}

/** Poles and laths, which can as well be bamboo. */
const LIGHT = new Set(['posts', 'rails', 'roof', 'scare', 'coop']);
const piece = (id: string, name: string, wood: number, rope: number, at: readonly [number, number, number]): Piece => ({ id, name, wood, rope, at, ...(LIGHT.has(id) && { light: true }) });
const LOTS: Record<Exclude<Pegged, BuiltBoat>, Plan> = {
  house: {
    name: 'house', w: HOUSE.w, d: HOUSE.d, front: 2.6, steep: 1.75, most: 12, gate: { x: HOUSE.door.x, half: HOUSE.door.half }, post: HOUSE.post, stack: HOUSE.stack, pieces: PIECES,
    done: 'The fire takes, and smoke goes up over Skerrow. This house is yours. Press B to peg out a garden, a hen yard or a field beside it.',
  },
  garden: {
    name: 'garden', w: 3.5, d: 2.7, front: 0.9, steep: 1.5, most: 4, gate: { x: 0, half: 0.62 }, post: { x: -2.4, z: 3.9 }, stack: { x: 2.4, z: 4.0 },
    pieces: [
      piece('posts', 'fence posts', 3, 0, [0, 0.6, 2.7]), piece('rails', 'fence rails and gate', 3, 1, [1.6, 0.6, 2.7]),
      piece('soil', 'soil', 0, 0, [0, 0.1, 0]), piece('barrel', 'rain barrel', 2, 1, [2.6, 0.6, 2.9]),
    ],
    done: 'The soil is dark and ready, and a tin of seeds stands on the barrel. Look at a bed to sow it. Q changes the seed.',
  },
  yard: {
    name: 'hen yard', w: 3.7, d: 3.1, front: 0.9, steep: 1.6, most: 3, gate: { x: 0, half: 0.62 }, post: { x: -2.6, z: 4.3 }, stack: { x: 2.6, z: 4.4 },
    pieces: [
      piece('posts', 'fence posts', 3, 0, [0, 0.6, 3.1]), piece('rails', 'fence rails and gate', 3, 1, [1.6, 0.6, 3.1]),
      piece('coop', 'hen house', 4, 1, [-2.0, 0.8, -1.8]), piece('roof', 'hen house roof and nests', 3, 0, [-2.0, 1.2, -1.8]),
    ],
    done: 'Something rustles in the gorse. Four hens walk in as if they had only been waiting for a roof.',
  },
  field: {
    name: 'field', w: 5.7, d: 4.3, front: 0.9, steep: 2.4, most: 3, gate: { x: 0, half: 0.75 }, post: { x: -3.4, z: 5.5 }, stack: { x: 3.4, z: 5.6 },
    pieces: [
      piece('posts', 'fence posts', 5, 0, [0, 0.6, 4.3]), piece('rails', 'fence rails and gate', 5, 1, [1.8, 0.6, 4.3]),
      piece('soil', 'furrows', 0, 0, [0, 0.1, 0]), piece('scare', 'scarecrow and the quern', 3, 1, [1.9, 0.8, 4.9]),
    ],
    done: 'Eight long strips, ready for seed. Wheat, potatoes and pumpkins grow here, and the quern by the gate grinds wheat into flour.',
  },
  byre: {
    name: 'cow paddock', w: 5.0, d: 4.2, front: 0.9, steep: 2.2, most: 2, gate: { x: 0.9, half: 0.75 }, post: { x: -2.9, z: 5.4 }, stack: { x: 3.8, z: 5.5 },
    pieces: [
      piece('posts', 'fence posts', 5, 0, [0.9, 0.6, 4.2]), piece('rails', 'fence rails and gate', 5, 1, [2.4, 0.6, 4.2]),
      piece('shed', 'shed', 6, 1, [-2.5, 1.2, -2.5]), piece('roof', 'shed roof and manger', 5, 1, [-2.5, 2.0, -2.5]),
    ],
    done: 'A brown and white cow looks over the gate, finds the manger full, and walks in with her calf behind her.',
  },
};
const BOATS: Record<BuiltBoat, Plan> = {
  skiff: {
    name: 'rowing boat', w: 1.05, d: 2.4, front: 0.9, steep: 1.7, most: 3, gate: { x: 0, half: 0.6 }, post: { x: -1.7, z: 3.4 }, stack: { x: 2.0, z: 3.6 },
    pieces: [
      piece('keel', 'keel', 2, 0, [0, 0.4, 1.2]), piece('ribs', 'ribs', 2, 0, [0, 0.7, 1.2]),
      piece('planks', 'planks', 4, 1, [0, 0.7, 1.6]), piece('fit', 'benches and oars', 2, 0, [0, 0.8, 1.2]),
    ],
    done: 'She slides down the beach on her own logs and floats, light as a leaf. Walk down to her and climb in.',
  },
  cutter: {
    name: 'cutter', w: 1.75, d: 4.6, front: 0.9, steep: 2.6, most: 2, gate: { x: 0, half: 0.6 }, post: { x: -2.6, z: 5.6 }, stack: { x: 2.6, z: 5.8 },
    pieces: [
      piece('keel', 'keel', 5, 0, [0, 0.5, 2.6]), piece('ribs', 'ribs', 5, 0, [0, 1.0, 2.6]),
      piece('planks', 'planks', 8, 1, [0, 1.0, 3.2]), piece('deck', 'deck and cabin', 5, 0, [0, 1.4, 2.6]),
      piece('mast', 'mast', 3, 3, [0, 1.6, 1.6]), piece('fit', 'sails and rigging', 2, 4, [0, 1.6, 2.2]),
    ],
    done: 'The wedges come out, and the cutter goes down the beach like something that always knew the way. She is the fastest thing on this sea.',
  },
};
export const PLANS: Record<Pegged, Plan> = { ...LOTS, ...BOATS };
export const plan = (h: { kind?: Kind; lot?: Plan }): Plan => h.lot ?? PLANS[(h.kind ?? 'house') as Pegged];
/** How many pieces it has when it is finished. */
export const whole = (h: { kind?: Kind; lot?: Plan }): number => plan(h).pieces.length;

/** From the house's own metres to the world. */
export const outward = (h: { x: number; z: number; turn: number }, x: number, z: number): { x: number; z: number } => ({
  x: h.x + x * Math.cos(h.turn) + z * Math.sin(h.turn), z: h.z - x * Math.sin(h.turn) + z * Math.cos(h.turn),
});
export const inward = (h: { x: number; z: number; turn: number }, x: number, z: number): { x: number; z: number } => {
  const [dx, dz] = [x - h.x, z - h.z];
  return { x: dx * Math.cos(h.turn) - dz * Math.sin(h.turn), z: dx * Math.sin(h.turn) + dz * Math.cos(h.turn) };
};

export const within = (h: HomeState, x: number, z: number, margin = 0): boolean => {
  if (h.covers) return h.covers(x, z, margin);
  const p = inward(h, x, z);
  const { w, d } = plan(h);
  return Math.abs(p.x) < w + margin && Math.abs(p.z) < d + margin;
};
/** Right before the door or the gate of a plot, where nothing may stand. */
export const gated = (h: HomeState, x: number, z: number): boolean => {
  const { gate, d } = plan(h);
  const p = inward(h, x, z);
  return !floats(h.kind) && Math.abs(p.x - gate.x) < 0.95 && p.z > d - 0.3 && p.z < d + (h.kind ? 1.6 : 3);
};
/** Under a roof with walls all round, for ears and rain. */
export const roofed = (h: HomeState, x: number, y: number, z: number): boolean =>
  h.sheltered ? h.sheltered(x, y, z) : h.built >= HAS.roof && within(h, x, z, -HOUSE.wall) && y > h.y - 0.5 && y < h.y + 3.4;

/** Beds, fire and seats of any house. */
export function comforts(h: HomeState): Comforts {
  if (h.comforts) return h.comforts;
  const at = (p: { x: number; z: number }, turn = 0): Berth => ({ ...outward(h, p.x, p.z), y: h.y, turn: h.turn + turn });
  return { ready: !h.kind && h.built >= HAS.inside, beds: [at(HOUSE.bed)], fires: [at(HOUSE.hearth, -Math.PI / 2)], seats: [at(HOUSE.stool)], floor: [at({ x: 0.1, z: -0.9 })] };
}
/** Somebody can live in it. */
export const livable = (h: HomeState): boolean => (!h.kind || h.kind === 'hall') && comforts(h).ready;
/** Whether the walls of a house stand between two people. */
export const between = (h: HomeState, a: { x: number; z: number }, b: { x: number; z: number }): boolean => h.built >= HAS.front && within(h, a.x, a.z) !== within(h, b.x, b.z);

/** What the ground has to say about a house. */
export interface Site {
  x: number;
  z: number;
  y: number;
  turn: number;
  /** Why it cannot stand here, or null. */
  why: string | null;
}

export interface Plot {
  height(x: number, z: number): number;
  /** How worn the path is here, 0 to 1. */
  path(x: number, z: number): number;
  /** Whether a tree or a rock stands within so many metres. */
  blocked(x: number, z: number, room: number): string | null;
  /** Metres from the edge of the nearest stream. */
  stream?(x: number, z: number): number;
}

const NEEDED: readonly { x: number; z: number; r: number }[] = [
  ...PADS.map((p) => ({ x: p.x, z: p.z, r: p.inner + 5 })),
  ...PLACES.filter((p) => p.id === 'summit' || p.id === 'merrow').map((p) => ({ x: p.x, z: p.z, r: 26 })),
  { x: TARN.x, z: TARN.z, r: TARN.radius + 6 }, { x: STONES.x, z: STONES.z, r: STONES.radius + 12 }, { x: MERROW.x, z: MERROW.z, r: 60 },
  // The stone edge of the quay, and the way on to its pier.
  ...[0, 1, 2, 3, 4].map((i) => ({ x: QUAY.edge.x0 + 4, z: QUAY.edge.z0 + i * 12.5, r: 15 })),
  { x: BLOCK.x, z: BLOCK.z, r: 9 }, { x: BENCH.x, z: BENCH.z, r: 6 },
  { x: (JETTY.x0 + JETTY.x1) / 2, z: JETTY.z0, r: 14 },
  ...Object.values(THING_SPOTS).map((p) => ({ x: p.x, z: p.z, r: 9 })), ...Object.values(WHEEL_SPOTS).map((p) => ({ x: p.x, z: p.z, r: 9 })),
];

/** Whether the island needs this spot itself: no more than `most` metres round each such place count. */
export const wanted = (x: number, z: number, most = Infinity): boolean => NEEDED.some((p) => Math.hypot(p.x - x, p.z - z) < Math.min(p.r, most)) || WRECK_SITES.some((p) => Math.hypot(p.x - x, p.z - z) < WRECK_ROOM);

type Placed = { x: number; z: number; turn: number; kind?: Kind; lot?: Plan };
/** Whether two plots lie too close together for two people to pass between them. */
function touch(a: Placed, b: Placed): boolean {
  const corners = (h: Placed): { x: number; z: number }[] => {
    const { w, d, front } = plan(h);
    return [[-w, -d], [w, -d], [w, d + front], [-w, d + front]].map(([x, z]) => outward(h, x! + Math.sign(x!) * 0.95, z! + Math.sign(z!) * 0.95));
  };
  const [p, q] = [corners(a), corners(b)];
  return [a.turn, a.turn + Math.PI / 2, b.turn, b.turn + Math.PI / 2].every((t) => {
    const along = (c: { x: number; z: number }): number => c.x * Math.cos(t) - c.z * Math.sin(t);
    const [u, v] = [p.map(along), q.map(along)];
    return Math.max(...u) > Math.min(...v) && Math.max(...v) > Math.min(...u);
  });
}

/** Looks a spot over. The floor goes just above the highest ground under it. */
export function survey(plot: Plot, x: number, z: number, turn: number, others: readonly HomeState[], kind: Pegged = 'house'): Site {
  const lot = PLANS[kind];
  let [lo, hi, path] = [Infinity, -Infinity, 0];
  let blocked: string | null = null;
  const here = { x, z, turn, kind };
  const [w, d] = [lot.w + 0.35, lot.d + 0.35];
  const [ni, nj] = [Math.ceil((2 * w) / 0.9), Math.ceil((2 * d) / 0.9)];
  for (let j = 0; j <= nj; j++) {
    for (let i = 0; i <= ni; i++) {
      const p = outward(here, -w + (i / ni) * 2 * w, -d + (j / nj) * 2 * d);
      const y = plot.height(p.x, p.z);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
      path = Math.max(path, plot.path(p.x, p.z));
      blocked ??= plot.blocked(p.x, p.z, 0.45);
    }
  }
  const y = hi + 0.14;
  // Somebody has to get from the ground to the door.
  const { door, steps } = HOUSE;
  let foot = kind === 'house' ? 0 : 1;
  for (let i = 1; kind === 'house' && i <= steps.count; i++) {
    const p = outward(here, door.x, HOUSE.d + (i - 0.5) * steps.run);
    blocked ??= plot.blocked(p.x, p.z, 0.5);
    if (foot === 0 && plot.height(p.x, p.z) >= y - i * steps.rise - 0.05) foot = i;
  }
  // Nobody can pass a gate with a trunk before it.
  for (const far of kind === 'house' ? [] : [0.7, 1.4]) {
    const p = outward(here, lot.gate.x, lot.d + far);
    blocked ??= plot.blocked(p.x, p.z, 0.5);
  }
  const front = outward(here, lot.gate.x, lot.d + 0.6);
  // Houses of your own drawing may have any shape, and what is marked out for them is theirs already.
  const crowded = others.some((h) => {
    if (!h.claims) return touch(h, here);
    const long = 2 * lot.d + lot.front;
    const [n, m] = [Math.ceil((2 * lot.w) / 0.8), Math.ceil(long / 0.8)];
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
      const p = outward(here, -lot.w + (i / n) * 2 * lot.w, -lot.d + (j / m) * long);
      if (h.claims(p.x, p.z, 1)) return true;
    }
    return false;
  });
  const river = nearestOnLine(RIVER, x, z).dist;
  const canal = Math.abs(z - LOCK.z) < 20 && x > LOCK.pool.x0 - 14 && x < LOCK.cut.x1 + 12;
  let why: string | null = null;
  if (floats(kind)) {
    // She has to get down to the sea by herself.
    const reach = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2).some((a) => [10, 18, 26, 34, 42, 50, 58].some((far) => [0, 5].every((more) => plot.height(x + Math.cos(a) * (far + more), z + Math.sin(a) * (far + more)) < (kind === 'skiff' ? -1.3 : -1.5))));
    if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 30 || lo < 0.85) why = 'The tide would float her before she is done';
    else if (!reach || hi > 8 || river < 40 || (Math.abs(z - LOCK.z) < 60 && x > LOCK.pool.x0 - 60 && x < LOCK.cut.x1 + 20)) why = 'A boat is built on the beach, close to deep water';
    else if (hi - lo > lot.steep) why = 'Too steep to build her here';
    else if (blocked) why = blocked;
    else if (wanted(x, z, 8)) why = 'This ground is wanted for other things';
    else if (path > 0.12) why = 'The path has to stay free';
    else if (crowded) why = 'Too close to what stands here already';
    return { x, z, y, turn, why };
  }
  if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 30 || lo < 2.2) why = 'The sea would come in here';
  else if (river < 13 || (plot.stream?.(x, z) ?? 99) < Math.max(lot.w, lot.d) + 2 || canal || nearestOnLine(CAUSEWAY.points, x, z).dist < 9) why = 'Too close to the water';
  else if (wanted(x, z)) why = 'This ground is wanted for other things';
  else if (path > 0.12) why = 'The path has to stay free';
  else if (crowded) why = 'Too close to what stands here already';
  else if (hi - lo > lot.steep) why = 'The ground is too steep';
  else if (foot === 0 || (kind === 'house' && plot.height(front.x, front.z) > y + 0.1)) why = 'There is no way up to the door from here';
  else if (blocked) why = blocked;
  // A house has a floor. Everything else lies on the ground, and its height is only a mark for the eye.
  return { x, z, y: kind === 'house' ? y : plot.height(x, z), turn, why };
}

interface Box {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  from: number;
  y0: number;
  y1: number;
  /** Only there for people in the room. */
  inner?: boolean;
}

const { w: W, d: D, wall: T } = HOUSE;
const post = (x: number, z: number, from: number): Box => ({ x0: x - 0.1, x1: x + 0.1, z0: z - 0.1, z1: z + 0.1, from, y0: 0, y1: HOUSE.tall });
/** Door posts give way a little, so that nobody has to aim for the middle of the door. */
const GAP = HOUSE.door.half + 0.12;
/** What stops your feet once so many pieces stand. */
const BOXES: readonly Box[] = [
  post(-W + 0.1, -D + 0.1, HAS.backPosts), post(W - 0.1, -D + 0.1, HAS.backPosts), post(-W + 0.1, D - 0.1, HAS.frontPosts), post(W - 0.1, D - 0.1, HAS.frontPosts),
  { x0: -W, x1: W, z0: -D, z1: -D + T, from: HAS.back, y0: 0, y1: HOUSE.tall },
  { x0: -W, x1: -W + T, z0: -D, z1: D, from: HAS.left, y0: 0, y1: HOUSE.tall },
  { x0: W - T, x1: W, z0: -D, z1: D, from: HAS.right, y0: 0, y1: HOUSE.tall },
  { x0: -W, x1: HOUSE.door.x - GAP, z0: D - T, z1: D, from: HAS.front, y0: 0, y1: HOUSE.tall },
  { x0: HOUSE.door.x + GAP, x1: W, z0: D - T, z1: D, from: HAS.front, y0: 0, y1: HOUSE.tall },
  // Both reach far out behind the wall, so that nobody is pushed out through it.
  { x0: HOUSE.hearth.x - 0.42, x1: W + 4, z0: HOUSE.hearth.z - 0.8, z1: HOUSE.hearth.z + 0.8, from: HAS.inside, y0: 0, y1: HOUSE.tall, inner: true },
  { x0: -W - 4, x1: HOUSE.bed.x + HOUSE.bed.w + 0.02, z0: -D - 4, z1: HOUSE.bed.z + HOUSE.bed.d + 0.02, from: HAS.inside, y0: 0, y1: HOUSE.tall, inner: true },
];

/** The same with doorways cut through to what has been built on. */
function opened(cuts: NonNullable<HomeState['cuts']>): readonly Box[] {
  let boxes = BOXES;
  for (const c of cuts) {
    boxes = boxes.flatMap((b) => {
      if (b.inner) return [b];
      if (c.way === 0 && b.z1 - b.z0 < 0.17 && b.z0 === -D && c.x > b.x0 && c.x < b.x1) return [{ ...b, x1: c.x - GAP }, { ...b, x0: c.x + GAP }];
      if (c.way !== 0 && b.x1 - b.x0 < 0.17 && (c.way === 1 ? b.x1 === W : b.x0 === -W) && c.z > b.z0 && c.z < b.z1) return [{ ...b, z1: c.z - GAP }, { ...b, z0: c.z + GAP }];
      return [b];
    });
  }
  return boxes;
}

/** Height of the steps in front of the door, or -Infinity beside them. */
function stair(x: number, z: number): number {
  const { steps, door } = HOUSE;
  const out = z - D;
  if (Math.abs(x - door.x) > steps.half || out < -0.05 || out > steps.count * steps.run) return -Infinity;
  // Feet glide up a slope that touches every step.
  return -clampUp(out / steps.run) * steps.rise;
}
const clampUp = (v: number): number => Math.max(0, v);

/** Moves a round body out of a box. Corners are round too, so that nobody catches on a door post. */
function clear({ x, z }: { x: number; z: number }, b: Pick<Box, 'x0' | 'x1' | 'z0' | 'z1'>, r: number): { x: number; z: number } {
  if (x <= b.x0 - r || x >= b.x1 + r || z <= b.z0 - r || z >= b.z1 + r) return { x, z };
  const [nx, nz] = [Math.min(b.x1, Math.max(b.x0, x)), Math.min(b.z1, Math.max(b.z0, z))];
  const far = Math.hypot(x - nx, z - nz);
  if (far >= r) return { x, z };
  if (far > 1e-4) return { x: nx + ((x - nx) / far) * r, z: nz + ((z - nz) / far) * r };
  const ways = [x - b.x0 + r, b.x1 + r - x, z - b.z0 + r, b.z1 + r - z];
  const least = ways.indexOf(Math.min(...ways));
  if (least === 0) return { x: b.x0 - r, z };
  if (least === 1) return { x: b.x1 + r, z };
  return { x, z: least === 2 ? b.z0 - r : b.z1 + r };
}

/** Floor, walls and steps, for everyone who walks. The house may grow while this stands. */
export function homeShape(h: HomeState): Shape {
  return {
    get x() { return h.x; },
    get z() { return h.z; },
    reach: 6.6,
    floor: (px, pz, y) => {
      if (h.built < HAS.floor) return -Infinity;
      const p = inward(h, px, pz);
      const up = stair(p.x, p.z);
      const top = Math.abs(p.x) < W && Math.abs(p.z) < D ? 0 : up;
      if (top === -Infinity || y < h.y + top - STEP) return -Infinity;
      return h.y + top;
    },
    push: (px, pz, y, r) => {
      const p = inward(h, px, pz);
      const feet = y - h.y;
      let { x, z } = p;
      const out = (b: Pick<Box, 'x0' | 'x1' | 'z0' | 'z1'>): void => {
        ({ x, z } = clear({ x, z }, b, r));
      };
      if (h.built >= 1 && feet < -STEP) {
        // Nobody crawls under the floor, or through the side of the steps.
        const up = stair(x, z);
        if (up === -Infinity || feet < up - STEP) {
          out({ x0: -W, x1: W, z0: -D, z1: D });
          if (h.built >= HAS.floor) {
            const { steps, door } = HOUSE;
            const buried = Math.ceil((-feet - STEP) / steps.rise);
            if (buried > 0) out({ x0: door.x - steps.half, x1: door.x + steps.half, z0: D, z1: D + Math.min(steps.count, buried) * steps.run });
          }
        }
      }
      for (const b of h.cuts?.length ? opened(h.cuts) : BOXES) if (h.built >= b.from && feet > b.y0 - 1.6 && feet < b.y1 - STEP && (!b.inner || (Math.abs(p.x) < W && Math.abs(p.z) < D))) out(b);
      return x === p.x && z === p.z ? [px, pz] : (({ x: a, z: b }) => [a, b])(outward(h, x, z));
    },
  };
}

export const homeSolids = (solids: Solids, h: HomeState): void => solids.shape(homeShape(h));

/** A fence with a gate in front, which stands open for people and shut for hens. */
export function fenceShape(h: HomeState): Shape {
  const { w, d, gate } = plan(h);
  const thin = 0.05;
  if (floats(h.kind)) {
    // A hull on its blocks.
    const hull: Box = { x0: -w * 0.8, x1: w * 0.8, z0: -d * 0.94, z1: d * 0.94, from: 2, y0: -9, y1: 9 };
    return solidShape(h, [hull], Math.hypot(w, d) + 0.7);
  }
  const rails: readonly Box[] = [
    { x0: -w, x1: w, z0: -d - thin, z1: -d + thin }, { x0: -w - thin, x1: -w + thin, z0: -d, z1: d }, { x0: w - thin, x1: w + thin, z0: -d, z1: d },
    { x0: -w, x1: gate.x - gate.half - 0.05, z0: d - thin, z1: d + thin }, { x0: gate.x + gate.half + 0.05, x1: w, z0: d - thin, z1: d + thin },
  ].map((b) => ({ ...b, from: 2, y0: -9, y1: 9 }));
  const coop: Box = { x0: COOP.x - COOP.w, x1: COOP.x + COOP.w, z0: COOP.z - COOP.d, z1: COOP.z + COOP.d, from: 3, y0: -9, y1: 9 };
  const { x: sx, z: sz, w: sw, d: sd } = SHED;
  const shed = [
    { x0: sx - sw, x1: sx + sw, z0: sz - sd - 0.06, z1: sz - sd + 0.06 }, { x0: sx - sw - 0.06, x1: sx - sw + 0.06, z0: sz - sd, z1: sz + sd }, { x0: sx + sw - 0.06, x1: sx + sw + 0.06, z0: sz - sd, z1: sz + sd },
  ].map((b) => ({ ...b, from: 3, y0: -9, y1: 9 }));
  // The quern stands outside the gate of a field.
  const quern: Box = { x0: QUERN.x - 0.35, x1: QUERN.x + 0.35, z0: QUERN.z - 0.35, z1: QUERN.z + 0.35, from: 4, y0: -9, y1: 9 };
  const scare: Box = { x0: -0.45, x1: 0.45, z0: -0.45, z1: 0.05, from: 4, y0: -9, y1: 9 };
  const boxes = h.kind === 'yard' ? [...rails, coop] : h.kind === 'byre' ? [...rails, ...shed] : h.kind === 'field' ? [...rails, quern, scare] : rails;
  return solidShape(h, boxes, Math.hypot(w, d) + 1.2);
}

function solidShape(h: HomeState, boxes: readonly Box[], reach: number): Shape {
  return {
    get x() { return h.x; },
    get z() { return h.z; },
    reach,
    floor: () => -Infinity,
    push: (px, pz, y, r) => {
      // Nobody jumps this high.
      if (h.built < 2 || y > h.y + 4 || y < h.y - 4) return [px, pz];
      const p = inward(h, px, pz);
      let q = { x: p.x, z: p.z };
      for (const b of boxes) if (h.built >= b.from) q = clear(q, b, r);
      return q.x === p.x && q.z === p.z ? [px, pz] : (({ x: a, z: b }) => [a, b])(outward(h, q.x, q.z));
    },
  };
}
/** Where flour is ground by hand, beside the gate of a field. */
export const QUERN = { x: 1.9, z: 4.95 } as const;
/** The cow's shed, open in front, in the paddock's own metres. */
export const SHED = { x: -2.5, z: -2.55, w: 2.1, d: 1.35, tall: 2.45 } as const;
/** The hen house, in the yard's own metres. */
export const COOP = { x: -2.3, z: -1.9, w: 0.95, d: 0.75 } as const;
