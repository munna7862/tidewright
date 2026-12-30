import { nearestOnLine } from '../core/spline.ts';
import { CAUSEWAY, HALF, JETTY, LOCK, MERROW, PADS, PLACES, RIVER, STONES, TARN, THING_SPOTS, WHEEL_SPOTS } from '../world/layout.ts';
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
  bed: { x: -2.35, z: -1.0 },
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
  { id: 'rafters', name: 'rafters', wood: 3, rope: 2, at: [0, 2.3, 0] },
  { id: 'back-roof', name: 'back of the roof', wood: 3, rope: 0, at: [0, 2.3, -1.6] },
  { id: 'front-roof', name: 'front of the roof', wood: 3, rope: 0, at: [0, 2.3, 1.6] },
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

export interface HomeState {
  x: number;
  z: number;
  /** Height of the floor. */
  y: number;
  /** 0 has the door to the south; it grows as the house turns left. */
  turn: number;
  /** How many of the pieces stand. */
  built: number;
}

/** From the house's own metres to the world. */
export const outward = (h: { x: number; z: number; turn: number }, x: number, z: number): { x: number; z: number } => ({
  x: h.x + x * Math.cos(h.turn) + z * Math.sin(h.turn), z: h.z - x * Math.sin(h.turn) + z * Math.cos(h.turn),
});
export const inward = (h: { x: number; z: number; turn: number }, x: number, z: number): { x: number; z: number } => {
  const [dx, dz] = [x - h.x, z - h.z];
  return { x: dx * Math.cos(h.turn) - dz * Math.sin(h.turn), z: dx * Math.sin(h.turn) + dz * Math.cos(h.turn) };
};

export const within = (h: HomeState, x: number, z: number, margin = 0): boolean => {
  const p = inward(h, x, z);
  return Math.abs(p.x) < HOUSE.w + margin && Math.abs(p.z) < HOUSE.d + margin;
};
/** Under a roof with walls all round, for ears and rain. */
export const roofed = (h: HomeState, x: number, y: number, z: number): boolean =>
  h.built >= HAS.roof && within(h, x, z, -HOUSE.wall) && y > h.y - 0.5 && y < h.y + 3.4;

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
}

const NEEDED: readonly { x: number; z: number; r: number }[] = [
  ...PADS.map((p) => ({ x: p.x, z: p.z, r: p.inner + 5 })),
  ...PLACES.filter((p) => p.id === 'summit' || p.id === 'merrow').map((p) => ({ x: p.x, z: p.z, r: 26 })),
  { x: TARN.x, z: TARN.z, r: TARN.radius + 6 }, { x: STONES.x, z: STONES.z, r: STONES.radius + 12 }, { x: MERROW.x, z: MERROW.z, r: 60 },
  { x: (JETTY.x0 + JETTY.x1) / 2, z: JETTY.z0, r: 14 },
  ...Object.values(THING_SPOTS).map((p) => ({ x: p.x, z: p.z, r: 9 })), ...Object.values(WHEEL_SPOTS).map((p) => ({ x: p.x, z: p.z, r: 9 })),
];

/** Looks a spot over. The floor goes just above the highest ground under it. */
export function survey(plot: Plot, x: number, z: number, turn: number, others: readonly HomeState[]): Site {
  let [lo, hi, path] = [Infinity, -Infinity, 0];
  let blocked: string | null = null;
  const here = { x, z, turn };
  const [w, d] = [HOUSE.w + 0.35, HOUSE.d + 0.35];
  for (let j = 0; j <= 6; j++) {
    for (let i = 0; i <= 8; i++) {
      const p = outward(here, -w + (i / 8) * 2 * w, -d + (j / 6) * 2 * d);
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
  let foot = 0;
  for (let i = 1; i <= steps.count; i++) {
    const p = outward(here, door.x, HOUSE.d + (i - 0.5) * steps.run);
    blocked ??= plot.blocked(p.x, p.z, 0.5);
    if (foot === 0 && plot.height(p.x, p.z) >= y - i * steps.rise - 0.05) foot = i;
  }
  const front = outward(here, door.x, HOUSE.d + 0.6);
  const river = nearestOnLine(RIVER, x, z).dist;
  const canal = Math.abs(z - LOCK.z) < 20 && x > LOCK.pool.x0 - 14 && x < LOCK.cut.x1 + 12;
  let why: string | null = null;
  if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 30 || lo < 2.2) why = 'The sea would come in here';
  else if (river < 13 || canal || nearestOnLine(CAUSEWAY.points, x, z).dist < 9) why = 'Too close to the water';
  else if (NEEDED.some((p) => Math.hypot(p.x - x, p.z - z) < p.r)) why = 'This ground is wanted for other things';
  else if (path > 0.12) why = 'The path has to stay free';
  else if (others.some((h) => Math.hypot(h.x - x, h.z - z) < 11)) why = 'Too close to the other house';
  else if (hi - lo > 1.75) why = 'The ground is too steep';
  else if (foot === 0 || plot.height(front.x, front.z) > y + 0.1) why = 'There is no way up to the door from here';
  else if (blocked) why = blocked;
  return { x, z, y, turn, why };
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
  { x0: -W - 4, x1: HOUSE.bed.x + 0.34, z0: -D - 4, z1: HOUSE.bed.z + 0.7, from: HAS.inside, y0: 0, y1: HOUSE.tall, inner: true },
];

/** Height of the steps in front of the door, or -Infinity beside them. */
function stair(x: number, z: number): number {
  const { steps, door } = HOUSE;
  const out = z - D;
  if (Math.abs(x - door.x) > steps.half || out < -0.05 || out > steps.count * steps.run) return -Infinity;
  // Feet glide up a slope that touches every step.
  return -clampUp(out / steps.run) * steps.rise;
}
const clampUp = (v: number): number => Math.max(0, v);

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
      const out = (b: { x0: number; x1: number; z0: number; z1: number }): void => {
        if (x <= b.x0 - r || x >= b.x1 + r || z <= b.z0 - r || z >= b.z1 + r) return;
        // Round corners, so that nobody catches on a door post.
        const [nx, nz] = [Math.min(b.x1, Math.max(b.x0, x)), Math.min(b.z1, Math.max(b.z0, z))];
        const far = Math.hypot(x - nx, z - nz);
        if (far >= r) return;
        if (far > 1e-4) {
          x = nx + ((x - nx) / far) * r;
          z = nz + ((z - nz) / far) * r;
          return;
        }
        const ways = [x - b.x0 + r, b.x1 + r - x, z - b.z0 + r, b.z1 + r - z];
        const least = ways.indexOf(Math.min(...ways));
        if (least === 0) x = b.x0 - r;
        else if (least === 1) x = b.x1 + r;
        else z = least === 2 ? b.z0 - r : b.z1 + r;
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
      for (const b of BOXES) if (h.built >= b.from && feet > b.y0 - 1.6 && feet < b.y1 - STEP && (!b.inner || (Math.abs(p.x) < W && Math.abs(p.z) < D))) out(b);
      return x === p.x && z === p.z ? [px, pz] : (({ x: a, z: b }) => [a, b])(outward(h, x, z));
    },
  };
}

export const homeSolids = (solids: Solids, h: HomeState): void => solids.shape(homeShape(h));
