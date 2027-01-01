import { nearestOnLine } from '../core/spline.ts';
import { CAUSEWAY, HALF, LOCK, RIVER } from '../world/layout.ts';
import { STEP, type Shape } from '../world/scatter.ts';
import { HAS, HOUSE, inward, outward, plan, type Comforts, type HomeState, type Piece, type Plan, type Plot, wanted, within } from './homes.ts';
import type { Room } from './lights.ts';

/**
 * Houses of your own drawing. They stand on a grid of square cells, storey on storey, and every floor, wall and roof
 * is a piece that can be put up or taken away by itself. The grid lines up with the walls of a house that was pegged
 * out, so one can be built on to.
 */
export const CELL = 1.6;
/** From one floor to the next. */
export const RISE = 2.5;
/** Half the thickness of a wall. */
const THICK = 0.08;
/** How far a floor can be dug into a slope. */
const DIG = 1.3;
/** The first row of cells begins here, as it does in a pegged-out house. */
const BACK = -HOUSE.d;
export const STOREYS = 3;
export const MOST_HALLS = 12;
export const MOST_BITS = 900;
/** How many cells a house may be long. */
const SPAN = 18;

export const BITS = ['floor', 'wall', 'window', 'door', 'arch', 'rail', 'roof', 'stairs', 'bed', 'hearth', 'table', 'shelf', 'rug'] as const;
export type Bit = (typeof BITS)[number];

interface Sort {
  /** Fits into "Put up a …". */
  name: string;
  /** Short, for the row of pieces. */
  label: string;
  wood: number;
  rope: number;
  /** Bamboo does as well. */
  light?: boolean;
  /** Where it goes: a whole cell, the line between two, over a cell, or in a room. */
  on: 'floor' | 'edge' | 'roof' | 'room' | 'rug';
}
export const SORTS: Record<Bit, Sort> = {
  floor: { name: 'floor', label: 'Floor', wood: 1, rope: 0, on: 'floor' },
  wall: { name: 'wall', label: 'Wall', wood: 1, rope: 0, on: 'edge' },
  window: { name: 'wall with a window', label: 'Window', wood: 1, rope: 0, on: 'edge' },
  door: { name: 'wall with a door', label: 'Door', wood: 1, rope: 1, on: 'edge' },
  arch: { name: 'open doorway', label: 'Doorway', wood: 1, rope: 0, on: 'edge' },
  rail: { name: 'railing', label: 'Railing', wood: 1, rope: 0, light: true, on: 'edge' },
  roof: { name: 'roof', label: 'Roof', wood: 1, rope: 0, light: true, on: 'roof' },
  stairs: { name: 'flight of stairs', label: 'Stairs', wood: 3, rope: 1, on: 'room' },
  bed: { name: 'bed for two', label: 'Bed', wood: 2, rope: 1, on: 'room' },
  hearth: { name: 'hearth', label: 'Hearth', wood: 2, rope: 0, on: 'room' },
  table: { name: 'table with stools', label: 'Table', wood: 2, rope: 0, on: 'room' },
  shelf: { name: 'shelf', label: 'Shelf', wood: 1, rope: 0, on: 'room' },
  rug: { name: 'rug', label: 'Rug', wood: 0, rope: 1, on: 'rug' },
};

/** Ways on the grid: back, right, front and left, seen from the front. */
export const WAYS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;

export interface Spec {
  bit: Bit;
  /** Storey, 0 on the ground. */
  l: number;
  /** Column and row. For an edge these are the cell on its right or front side. */
  i: number;
  j: number;
  /** For an edge: 0 runs along x at the back of the cell, 1 along z at its left. For what stands in a room: the way it faces. */
  d: number;
}
export interface Placed extends Spec {
  /** It stands. Otherwise it is only marked out. */
  up: boolean;
  /** How much of its wood was bamboo. */
  cane?: number;
}

export interface HallState {
  x: number;
  z: number;
  y: number;
  turn: number;
  /** It is built on to the house that stands at this very place. */
  on?: boolean;
  bits: string;
}

/** Cells of a pegged-out house on this grid. */
const own = (i: number, j: number): boolean => i >= -2 && i <= 1 && j >= 0 && j <= 2;
/** Where a doorway can be cut through its walls, past the bed and the hearth: cell inside, and the way out. */
export const CUTS: readonly { i: number; j: number; way: number }[] = [{ i: -2, j: 2, way: 3 }, { i: 1, j: 2, way: 1 }, { i: -1, j: 0, way: 0 }, { i: 1, j: 0, way: 0 }];

const cellKey = (l: number, i: number, j: number): number => (l * 64 + i + 32) * 64 + j + 32;
const edgeKey = (l: number, i: number, j: number, d: number): number => cellKey(l, i, j) * 2 + d;
/** The edge of a cell that lies in one of the four ways. */
export const edgeOf = (i: number, j: number, way: number): { i: number; j: number; d: number } =>
  way === 0 ? { i, j, d: 0 } : way === 1 ? { i: i + 1, j, d: 1 } : way === 2 ? { i, j: j + 1, d: 0 } : { i, j, d: 1 };
const sides = (e: { i: number; j: number; d: number }): [{ i: number; j: number }, { i: number; j: number }] =>
  e.d === 0 ? [{ i: e.i, j: e.j - 1 }, { i: e.i, j: e.j }] : [{ i: e.i - 1, j: e.j }, { i: e.i, j: e.j }];
/** What closes a room, and what can be looked or walked through. */
const SOLID = new Set<Bit>(['wall', 'window']);
const CLOSES = new Set<Bit>(['wall', 'window', 'door']);
const GATES = new Set<Bit>(['door', 'arch']);

interface Box { x0: number; x1: number; z0: number; z1: number }
type Spot = { x: number; z: number };

const mid = (i: number): number => (i + 0.5) * CELL;
const row = (j: number): number => BACK + (j + 0.5) * CELL;
/** The middle of an edge, in the grid's own metres. */
export const edgeMid = (e: { i: number; j: number; d: number }): Spot => (e.d === 0 ? { x: mid(e.i), z: BACK + e.j * CELL } : { x: e.i * CELL, z: row(e.j) });

const { door: DOOR, steps: STEPS } = HOUSE;
const GAP = DOOR.half + 0.12;
/** Half the width and length of a bed, as in the pegged-out house. */
const BED = { w: HOUSE.bed.w, d: HOUSE.bed.d };

/** Where a thing in a room has its middle, which cells it takes, and how it is turned. */
export function stance(p: Spec): { x: number; z: number; turn: number; cells: { i: number; j: number }[] } {
  const [dx, dz] = WAYS[p.d]!;
  // A turn of 0 has the back of the thing at the back of the house.
  const turn = [0, -Math.PI / 2, Math.PI, Math.PI / 2][p.d]!;
  const [x, z] = [mid(p.i), row(p.j)];
  const next = { i: p.i + dx, j: p.j + dz };
  if (p.bit === 'bed') {
    const along = CELL * 1.5 - 0.1 - BED.d;
    return { x: x + dx * along, z: z + dz * along, turn, cells: [p, next] };
  }
  if (p.bit === 'stairs') return { x, z, turn, cells: [p, next] };
  return { x, z, turn, cells: [p] };
}

/** How high the stairs are, this far along them from their foot. */
const climb = (along: number): number => Math.min(1, Math.max(0, (along - 0.1) / (CELL * 2 - 0.25))) * RISE;

/** Moves a round body out of a box, round the corners too. */
function clear(p: Spot, b: Box, r: number): Spot {
  if (p.x <= b.x0 - r || p.x >= b.x1 + r || p.z <= b.z0 - r || p.z >= b.z1 + r) return p;
  const [nx, nz] = [Math.min(b.x1, Math.max(b.x0, p.x)), Math.min(b.z1, Math.max(b.z0, p.z))];
  const far = Math.hypot(p.x - nx, p.z - nz);
  if (far >= r) return p;
  if (far > 1e-4) return { x: nx + ((p.x - nx) / far) * r, z: nz + ((p.z - nz) / far) * r };
  const ways = [p.x - b.x0 + r, b.x1 + r - p.x, p.z - b.z0 + r, b.z1 + r - p.z];
  const least = ways.indexOf(Math.min(...ways));
  return least === 0 ? { x: b.x0 - r, z: p.z } : least === 1 ? { x: b.x1 + r, z: p.z } : { x: p.x, z: least === 2 ? b.z0 - r : b.z1 + r };
}

/** Whether a straight way touches a box that is `room` wider than it looks. */
function hits(a: Spot, b: Spot, w: Box, room: number): boolean {
  let [from, to] = [0, 1];
  for (const [p, d, lo, hi] of [[a.x, b.x - a.x, w.x0 - room, w.x1 + room], [a.z, b.z - a.z, w.z0 - room, w.z1 + room]] as const) {
    if (Math.abs(d) < 1e-9) {
      if (p <= lo || p >= hi) return false;
      continue;
    }
    const [u, v] = [(lo - p) / d, (hi - p) / d];
    from = Math.max(from, Math.min(u, v));
    to = Math.min(to, Math.max(u, v));
  }
  return from < to;
}

/** The thing that somebody looks at while building, and why it cannot go there, if it cannot. */
export interface Aim extends Spec { why: string | null; /** Metres from where the eyes rest. */ far: number }

/** Steps from an outer door down to the ground. */
export interface Flight { i: number; j: number; way: number; x: number; z: number; count: number }

export class Hall implements HomeState {
  readonly kind = 'hall' as const;
  /** Where the grid begins, in the world. */
  readonly at: { x: number; z: number; turn: number };
  readonly y: number;
  readonly turn: number;
  /** The house it is built on to. */
  readonly base: HomeState | null;
  readonly bits: Placed[] = [];
  /** Counts every change, for whoever draws it. */
  changes = 0;
  /** The middle of all its floors, in the world. */
  x: number;
  z: number;
  private readonly cells = new Map<number, Placed>();
  private readonly edges = new Map<number, Placed>();
  private readonly roofs = new Map<number, Placed>();
  private readonly rooms = new Map<number, Placed>();
  private readonly rugs = new Map<number, Placed>();
  private made = -1;
  private facts!: Facts;
  plot: Plot | null = null;

  constructor(at: { x: number; z: number; y: number; turn: number }, base: HomeState | null = null) {
    this.at = { x: at.x, z: at.z, turn: at.turn };
    [this.x, this.z, this.y, this.turn, this.base] = [at.x, at.z, at.y, at.turn, base];
  }

  static read(s: HallState, base: HomeState | null, plot: Plot | null = null): Hall {
    const h = new Hall(s, base);
    h.plot = plot;
    for (const part of s.bits.split(' ')) {
      const m = /^(\d+)([!.+])(\d)([a-z0-9]{2})(\d)$/.exec(part);
      const bit = m && BITS[Number(m[1])];
      if (!m || !bit) continue;
      const [i, j] = [...m[4]!].map((c) => parseInt(c, 36) - 18) as [number, number];
      const p = { bit, l: Number(m[3]), i, j, d: Number(m[5]), up: m[2] !== '.', ...(m[2] === '+' && SORTS[bit].light && { cane: SORTS[bit].wood }) };
      if (p.l < STOREYS && p.d < 4 && h.fits(p) && h.bits.length < MOST_BITS) h.set(p);
    }
    // What has lost what it stood on is not there.
    while (h.fall().length);
    h.touch();
    return h;
  }

  get state(): HallState {
    const c = (n: number): string => (n + 18).toString(36);
    return { ...this.at, y: this.y, ...(this.base && { on: true }), bits: this.bits.map((p) => `${BITS.indexOf(p.bit)}${p.up ? (p.cane ? '+' : '!') : '.'}${p.l}${c(p.i)}${c(p.j)}${p.d}`).join(' ') };
  }

  /** How many pieces stand. */
  get built(): number {
    return this.know.up;
  }

  get marks(): readonly Placed[] {
    return this.know.marks;
  }

  // --- The grid ---

  private slot(p: Spec): [Map<number, Placed>, number] {
    const { on } = SORTS[p.bit];
    if (on === 'floor') return [this.cells, cellKey(p.l, p.i, p.j)];
    if (on === 'edge') return [this.edges, edgeKey(p.l, p.i, p.j, p.d)];
    if (on === 'roof') return [this.roofs, cellKey(p.l, p.i, p.j)];
    return [on === 'rug' ? this.rugs : this.rooms, cellKey(p.l, p.i, p.j)];
  }

  private set(p: Placed): void {
    this.bits.push(p);
    const [map, key] = this.slot(p);
    if (SORTS[p.bit].on === 'room') for (const c of stance(p).cells) this.rooms.set(cellKey(p.l, c.i, c.j), p);
    else map.set(key, p);
  }

  private unset(p: Placed): void {
    this.bits.splice(this.bits.indexOf(p), 1);
    const [map, key] = this.slot(p);
    if (SORTS[p.bit].on === 'room') for (const c of stance(p).cells) this.rooms.delete(cellKey(p.l, c.i, c.j));
    else map.delete(key);
  }

  private touch(): void {
    this.changes++;
    const list = [...this.cells.values()].filter((p) => p.l === 0);
    if (!list.length) return;
    const f = this.know;
    const c = outward(this.at, (f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2);
    [this.x, this.z] = [c.x, c.z];
  }

  floorAt(l: number, i: number, j: number): boolean {
    return this.cells.has(cellKey(l, i, j)) || (l === 0 && !!this.base && own(i, j));
  }
  /** What stands on an edge, or 'base' for a wall of the old house. */
  edgeAt(l: number, e: { i: number; j: number; d: number }): Placed | undefined {
    return this.edges.get(edgeKey(l, e.i, e.j, e.d));
  }
  roofAt(l: number, i: number, j: number): Placed | undefined {
    return this.roofs.get(cellKey(l, i, j));
  }
  roomAt(l: number, i: number, j: number): Placed | undefined {
    return this.rooms.get(cellKey(l, i, j));
  }
  /** All squares of a storey that are built, wells of stairs included. */
  cellsAt(l: number): { i: number; j: number }[] {
    const wells = l > 0 ? this.bits.filter((p) => p.bit === 'stairs' && p.up && p.l === l - 1).flatMap((p) => stance(p).cells) : [];
    return [...[...this.cells.values()].filter((p) => p.l === l && p.up), ...wells];
  }
  ownAt(l: number, i: number, j: number): boolean {
    return l === 0 && !!this.base && own(i, j);
  }
  /** A floor, or the well that stairs come up through: walls and a roof can stand round either. */
  spaceAt(l: number, i: number, j: number): boolean {
    return this.floorAt(l, i, j) || this.stairsUnder(l, i, j);
  }
  private stairsUnder(l: number, i: number, j: number): boolean {
    return l > 0 && this.roomAt(l - 1, i, j)?.bit === 'stairs';
  }
  private walledCell(l: number, i: number, j: number): boolean {
    return WAYS.some((_, w) => {
      const p = this.edgeAt(l, edgeOf(i, j, w));
      return p && p.bit !== 'rail';
    });
  }

  /** What is there already, where a piece would go. */
  there(p: Spec): Placed | undefined {
    const [map, key] = this.slot(p);
    return map.get(key);
  }

  /** Whether the piece has what it needs to stand on and nothing in its way. Says why not. The ground is asked separately. */
  refuses(p: Spec): string | null {
    const sort = SORTS[p.bit];
    const { l, i, j } = p;
    if (this.slot(p)[0].has(this.slot(p)[1]) || (sort.on === 'floor' && this.floorAt(l, i, j))) return 'Something stands there already';
    return this.wants(p);
  }

  private fits(p: Spec): boolean {
    return !this.slot(p)[0].has(this.slot(p)[1]) && !(SORTS[p.bit].on === 'floor' && this.floorAt(p.l, p.i, p.j)) && !(SORTS[p.bit].on === 'room' && stance(p).cells.some((c) => this.roomAt(p.l, c.i, c.j))) && Math.abs(p.i) <= 17 && Math.abs(p.j) <= 17 && (SORTS[p.bit].on !== 'edge' || p.d < 2);
  }

  /** What a piece needs round it, whether or not it is there itself. */
  private wants(p: Spec): string | null {
    const sort = SORTS[p.bit];
    const { l, i, j } = p;
    if (sort.on === 'floor') {
      if (l === 0) return null;
      if (!this.floorAt(l - 1, i, j) || this.ownAt(l - 1, i, j)) return 'An upper floor needs a room under it';
      if (this.stairsUnder(l, i, j)) return 'The stairs come up here';
      if (this.roofAt(l - 1, i, j)) return 'There is a roof here. Take that away first';
      return this.walledCell(l - 1, i, j) || WAYS.some(([a, b]) => this.cells.has(cellKey(l, i + a, j + b))) ? null : 'It needs a wall under it, or a floor beside it';
    }
    if (sort.on === 'edge') {
      const [a, b] = sides(p);
      const [u, v] = [this.spaceAt(l, a.i, a.j), this.spaceAt(l, b.i, b.j)];
      if (!u && !v) return 'A wall stands at the edge of a floor';
      if (this.base && l === 0) {
        const [s, t] = [own(a.i, a.j), own(b.i, b.j)];
        if (s && t) return 'The old house stays as it is inside';
        if (s || t) {
          const cell = s ? a : b;
          const way = WAYS.findIndex((_, w) => (({ i: x, j: y, d }) => x === p.i && y === p.j && d === p.d)(edgeOf(cell.i, cell.j, w)));
          if (!GATES.has(p.bit)) return 'The old wall stands here. A door can be cut through it';
          if (!CUTS.some((c) => c.i === cell.i && c.j === cell.j && c.way === way)) return 'The old wall cannot be cut here. Try further along';
          if (!(s ? v : u)) return 'Lay a floor outside first';
        }
      }
      if (GATES.has(p.bit) && !(u && v) && l > 0 && p.bit === 'door') return 'Nobody should walk out of a door up here';
      for (const [c, other] of [[a, b], [b, a]] as const) {
        const thing = this.roomAt(l, c.i, c.j);
        if (thing && (thing.bit === 'bed' || thing.bit === 'stairs')) {
          if (stance(thing).cells.some((q) => q.i === other.i && q.j === other.j)) return `The ${thing.bit === 'bed' ? 'bed stands' : 'stairs run'} through here`;
        }
        if (GATES.has(p.bit) && thing && thing.bit !== 'table') {
          const facing = WAYS.findIndex(([x, y]) => x === other.i - c.i && y === other.j - c.j);
          if (thing.bit === 'bed' || ((thing.bit === 'hearth' || thing.bit === 'shelf') && thing.d === facing)) return `The ${SORTS[thing.bit].label.toLowerCase()} is in the way`;
        }
      }
      return null;
    }
    if (sort.on === 'roof') {
      if (!this.cells.has(cellKey(l, i, j)) && !this.stairsUnder(l, i, j)) return this.ownAt(l, i, j) ? 'The old house has its roof already' : 'A roof goes over a floor';
      if (this.cells.has(cellKey(l + 1, i, j))) return 'There is a floor above this already';
      if (this.roomAt(l, i, j)?.bit === 'stairs') return 'The stairs come up here';
      return this.walledCell(l, i, j) || WAYS.some(([a, b]) => this.roofAt(l, i + a, j + b) || (l === 0 && this.ownAt(0, i + a, j + b))) ? null : 'It needs a wall to rest on, or roof beside it';
    }
    const { cells } = stance(p);
    if (cells.some((c) => !this.cells.has(cellKey(l, c.i, c.j)))) return this.ownAt(l, i, j) ? 'The old house stays as it is inside' : p.bit === 'bed' ? 'A bed needs two squares of floor' : p.bit === 'stairs' ? 'Stairs need two squares of floor in a line' : 'It needs a floor';
    if (sort.on === 'rug') return this.roomAt(l, i, j)?.bit === 'stairs' ? 'The stairs stand here' : null;
    if (cells.some((c) => {
      const q = this.roomAt(l, c.i, c.j);
      return q && !(q.bit === p.bit && q.i === p.i && q.j === p.j && q.d === p.d);
    })) return 'Something stands there already';
    if (cells.length > 1 && this.edgeAt(l, edgeOf(p.i, p.j, p.d))) return 'A wall is in the way';
    if (p.bit === 'stairs') {
      if (l >= STOREYS - 1) return 'The house is as high as it can be';
      if (cells.some((c) => this.cells.has(cellKey(l + 1, c.i, c.j)))) return 'There is a floor above, where the stairs come up';
      if (cells.some((c) => this.roofAt(l, c.i, c.j))) return 'There is a roof above, where the stairs come up';
      return null;
    }
    if (p.bit === 'hearth' || p.bit === 'shelf') {
      const e = edgeOf(i, j, p.d);
      const wall = this.edgeAt(l, e);
      const [a, b] = sides(e);
      if (!(wall && SOLID.has(wall.bit)) && !(l === 0 && this.base && own(a.i, a.j) !== own(b.i, b.j) && !wall)) return 'It wants a wall at its back';
      if (p.bit === 'hearth' && wall?.bit === 'window') return 'A hearth wants a wall without a window';
      return null;
    }
    for (const c of cells) for (let w = 0; w < 4; w++) {
      const g = this.edgeAt(l, edgeOf(c.i, c.j, w));
      if (p.bit === 'bed' && g && GATES.has(g.bit)) return 'It would block the door';
    }
    return null;
  }

  /** The same for the ground under it: what the land says about a floor or a door. */
  ground(p: Spec, others: readonly HomeState[]): string | null {
    const { plot, at, y } = this;
    if (!plot || p.l > 0) return null;
    if (GATES.has(p.bit)) return this.leadsOut(p) && !this.flight(p) ? 'There is no way down to the ground from here' : null;
    if (p.bit !== 'floor') return null;
    const f = this.know;
    if (this.cells.size) {
      if (Math.max(f.far.i1, p.i) - Math.min(f.far.i0, p.i) >= SPAN || Math.max(f.far.j1, p.j) - Math.min(f.far.j0, p.j) >= SPAN) return 'The house is as long as it can be';
    }
    if ((this.cells.size || this.base) && !this.there(p) && !WAYS.some(([a, b]) => this.floorAt(0, p.i + a, p.j + b))) return 'It has to touch the floor that is there';
    if (this.base && p.j === 3 && (p.i === -2 || p.i === -1)) return 'The steps of the old house come down here';
    let [lo, hi, path, tree] = [Infinity, -Infinity, 0, null as string | null];
    for (const a of [0, 0.5, 1]) for (const b of [0, 0.5, 1]) {
      const q = outward(at, (p.i + a) * CELL, BACK + (p.j + b) * CELL);
      const h = plot.height(q.x, q.z);
      [lo, hi, path] = [Math.min(lo, h), Math.max(hi, h), Math.max(path, plot.path(q.x, q.z))];
      if (a === 0.5 || b === 0.5) tree ??= plot.blocked(q.x, q.z, 0.25);
    }
    const c = outward(at, mid(p.i), row(p.j));
    if (Math.max(Math.abs(c.x), Math.abs(c.z)) > HALF - 30 || lo < 2.2) return 'The sea would come in here';
    if (nearestOnLine(RIVER, c.x, c.z).dist < 11 || (plot.stream?.(c.x, c.z) ?? 99) < 3 || (Math.abs(c.z - LOCK.z) < 20 && c.x > LOCK.pool.x0 - 14 && c.x < LOCK.cut.x1 + 12) || nearestOnLine(CAUSEWAY.points, c.x, c.z).dist < 7) return 'Too close to the water';
    if (wanted(c.x, c.z)) return 'This ground is wanted for other things';
    if (path > 0.12) return 'The path has to stay free';
    if (others.some((h) => h !== this && h !== this.base && h.built > 0 && crowds(h, c.x, c.z))) return 'Too close to what stands here already';
    if (others.some((h) => h !== this && h.claims?.(c.x, c.z, CELL / 2 + 0.6))) return 'Too close to what is marked out here already';
    if (hi > y + DIG) return 'The hill is too high here';
    if (lo < y - 3.4) return 'The ground falls away too far here';
    return tree;
  }

  /** Whether a door opens to the outside. */
  leadsOut(p: Spec): boolean {
    const [a, b] = sides(p);
    return p.l === 0 && this.floorAt(0, a.i, a.j) !== this.floorAt(0, b.i, b.j);
  }

  /** The steps in front of an outer door, or null where none would reach the ground. */
  flight(p: Spec, stands = false): Flight | null {
    const [a, b] = sides(p);
    const inner = this.floorAt(0, a.i, a.j) ? a : b;
    const way = WAYS.findIndex((_, w) => (({ i, j, d }) => i === p.i && j === p.j && d === p.d)(edgeOf(inner.i, inner.j, w)));
    const [dx, dz] = WAYS[way]!;
    const m = edgeMid(p);
    const flight = { i: inner.i, j: inner.j, way, ...m, count: STEPS.count };
    if (!this.plot) return flight;
    const ahead = (far: number): Spot => outward(this.at, m.x + dx * far, m.z + dz * far);
    const front = ahead(0.6);
    if (this.plot.height(front.x, front.z) > this.y + 0.1) return null;
    for (let n = 1; n <= STEPS.count; n++) {
      const q = ahead(THICK + (n - 0.5) * STEPS.run);
      // Steps that are there already stay, whatever grows beside them.
      if (!stands && this.plot.blocked(q.x, q.z, 0.4)) return null;
      if (this.plot.height(q.x, q.z) >= this.y - n * STEPS.rise - 0.05) return { ...flight, count: n };
    }
    return null;
  }

  // --- Building and taking away ---

  /** Marks a piece out. It weighs nothing until somebody puts it up. */
  mark(p: Spec): Placed | null {
    if (this.bits.length >= MOST_BITS || this.refuses(p)) return null;
    const placed: Placed = { bit: p.bit, l: p.l, i: p.i, j: p.j, d: p.d, up: false };
    this.set(placed);
    this.touch();
    return placed;
  }

  /** Whether what it rests on stands, so that it can go up now. */
  ready(p: Placed): boolean {
    const stands = (q: Placed | undefined): boolean => !!q?.up;
    const cell = (l: number, i: number, j: number): boolean => this.ownAt(l, i, j) || stands(this.cells.get(cellKey(l, i, j))) || (l > 0 && this.stairsUnder(l, i, j) && stands(this.roomAt(l - 1, i, j)));
    const { on } = SORTS[p.bit];
    if (on === 'floor') return p.l === 0 || (cell(p.l - 1, p.i, p.j) && (WAYS.some((_, w) => stands(this.edgeAt(p.l - 1, edgeOf(p.i, p.j, w)))) || WAYS.some(([a, b]) => stands(this.cells.get(cellKey(p.l, p.i + a, p.j + b))))));
    if (on === 'edge') return sides(p).some((c) => cell(p.l, c.i, c.j));
    if (on === 'roof') return cell(p.l, p.i, p.j) && (WAYS.some((_, w) => stands(this.edgeAt(p.l, edgeOf(p.i, p.j, w)))) || WAYS.some(([a, b]) => stands(this.roofAt(p.l, p.i + a, p.j + b)) || this.ownAt(p.l, p.i + a, p.j + b)));
    if (!stance(p).cells.every((c) => cell(p.l, c.i, c.j))) return false;
    if (p.bit !== 'hearth' && p.bit !== 'shelf') return true;
    const wall = this.edgeAt(p.l, edgeOf(p.i, p.j, p.d));
    return wall ? wall.up : true;
  }

  raise(p: Placed): void {
    p.up = true;
    this.touch();
  }

  /** Puts one kind of wall in the place of another. Gives back what came down with the old one. */
  swap(old: Placed, bit: Bit, cane = 0): Placed[] {
    this.unset(old);
    this.set({ bit, l: old.l, i: old.i, j: old.j, d: old.d, up: true, ...(cane && { cane }) });
    const down = [old];
    for (let more = this.fall(); more.length; more = this.fall()) down.push(...more);
    this.touch();
    return down;
  }

  /** Takes a piece away, and everything that stood on it. Gives back all that came down. */
  take(p: Placed): Placed[] {
    this.unset(p);
    const down = [p];
    for (let more = this.fall(); more.length; more = this.fall()) down.push(...more);
    this.touch();
    return down;
  }

  /** What no longer has anything to stand on comes down too. */
  private fall(): Placed[] {
    const loose = this.bits.filter((p) => this.wants(p) !== null);
    // Roofs and upper floors that only hold each other up do not hold.
    for (const on of ['roof', 'floor'] as const) {
      const map = on === 'roof' ? this.roofs : this.cells;
      const held = new Set<number>();
      const queue = [...map.values()].filter((p) => (on === 'floor' && p.l === 0) || this.walledCell(on === 'roof' ? p.l : p.l - 1, p.i, p.j) || (on === 'roof' && WAYS.some(([a, b]) => this.ownAt(p.l, p.i + a, p.j + b))));
      for (const p of queue) held.add(cellKey(p.l, p.i, p.j));
      while (queue.length) {
        const p = queue.pop()!;
        for (const [a, b] of WAYS) {
          const q = map.get(cellKey(p.l, p.i + a, p.j + b));
          if (q && !held.has(cellKey(q.l, q.i, q.j))) {
            held.add(cellKey(q.l, q.i, q.j));
            queue.push(q);
          }
        }
      }
      for (const p of map.values()) if (!held.has(cellKey(p.l, p.i, p.j)) && !loose.includes(p)) loose.push(p);
    }
    for (const p of loose) this.unset(p);
    // What stands needs something that stands. If that is only marked out, the piece becomes a mark as well.
    if (loose.length) return loose;
    const down: Placed[] = [];
    for (const on of ['floor', 'roof'] as const) {
      const map = on === 'roof' ? this.roofs : this.cells;
      const held = new Set<Placed>();
      const queue = [...map.values()].filter((p) => p.up && ((on === 'floor' && p.l === 0) || WAYS.some((_, w) => {
        const e = this.edgeAt(on === 'roof' ? p.l : p.l - 1, edgeOf(p.i, p.j, w));
        return e?.up && e.bit !== 'rail';
      }) || (on === 'roof' && WAYS.some(([a, b]) => this.ownAt(p.l, p.i + a, p.j + b)))));
      for (const p of queue) held.add(p);
      while (queue.length) {
        const p = queue.pop()!;
        for (const [a, b] of WAYS) {
          const q = map.get(cellKey(p.l, p.i + a, p.j + b));
          if (q?.up && !held.has(q)) {
            held.add(q);
            queue.push(q);
          }
        }
      }
      for (const p of map.values()) if (p.up && !held.has(p)) down.push(Hall.sink(p));
    }
    for (const p of this.bits) if (p.up && !this.ready(p)) down.push(Hall.sink(p));
    return down;
  }

  /** Turns a standing piece back into a mark. Gives what came down. */
  private static sink(p: Placed): Placed {
    const was = { ...p };
    p.up = false;
    delete p.cane;
    return was;
  }

  /** The next thing that can go up, nearest to somebody; the lowest storey first. */
  next(x: number, z: number, skip?: (p: Placed) => boolean): Placed | null {
    let best: Placed | null = null;
    let far = Infinity;
    const q = inward(this.at, x, z);
    for (const p of this.marks) {
      const m = this.middle(p);
      const cost = Math.hypot(m.x - q.x, m.z - q.z) + p.l * 40 + (SORTS[p.bit].on === 'roof' ? 12 : 0);
      if (cost < far && this.ready(p) && !skip?.(p)) [best, far] = [p, cost];
    }
    return best;
  }

  /** The middle of a piece in the grid's own metres, its height over the floor of the house included. */
  middle(p: Spec): { x: number; y: number; z: number } {
    const { on } = SORTS[p.bit];
    if (on === 'edge') return { ...edgeMid(p), y: p.l * RISE + (p.bit === 'rail' ? 0.5 : 1.15) };
    const s = on === 'room' ? stance(p) : { x: mid(p.i), z: row(p.j) };
    if (p.bit === 'stairs') {
      const [dx, dz] = WAYS[p.d]!;
      return { x: s.x + (dx * CELL) / 2, z: s.z + (dz * CELL) / 2, y: p.l * RISE + 1.1 };
    }
    return { x: s.x, z: s.z, y: p.l * RISE + (on === 'roof' ? RISE + 0.35 : on === 'floor' || on === 'rug' ? 0.02 : 0.5) };
  }

  /** What is still wanted for all that is marked out. */
  get need(): { wood: number; rope: number; light: number } {
    return this.marks.reduce((s, p) => {
      const { wood, rope, light } = SORTS[p.bit];
      return { wood: s.wood + wood, rope: s.rope + rope, light: s.light + (light ? wood : 0) };
    }, { wood: 0, rope: 0, light: 0 });
  }

  // --- What follows from all that ---

  private get know(): Facts {
    if (this.made !== this.changes) {
      this.made = this.changes;
      this.facts = this.learn();
    }
    return this.facts;
  }

  private learn(): Facts {
    const marks = this.bits.filter((p) => !p.up);
    let [i0, i1, j0, j1] = [Infinity, -Infinity, Infinity, -Infinity];
    const floors = [...this.cells.values()].filter((p) => p.l === 0);
    // Only what stands counts, unless nothing does.
    const solid = floors.filter((p) => p.up);
    for (const p of solid.length ? solid : floors) [i0, i1, j0, j1] = [Math.min(i0, p.i), Math.max(i1, p.i), Math.min(j0, p.j), Math.max(j1, p.j)];
    if (i0 === Infinity) [i0, i1, j0, j1] = [0, 0, 0, 0];
    const far = { i0, i1, j0, j1 };
    for (const p of floors) Object.assign(far, { i0: Math.min(far.i0, p.i), i1: Math.max(far.i1, p.i), j0: Math.min(far.j0, p.j), j1: Math.max(far.j1, p.j) });
    const flights = [...this.edges.values()].filter((p) => p.up && p.l === 0 && GATES.has(p.bit) && this.leadsOut(p)).map((p) => this.flight(p, true)).filter((f) => f !== null);
    // Rooms: cells from which nobody gets out without opening a door, and with something overhead.
    const closed = new Set<number>();
    const seen = new Set<number>();
    const upCell = (l: number, i: number, j: number): boolean => !!this.cells.get(cellKey(l, i, j))?.up || this.stairsUnder(l, i, j);
    for (const p of this.cells.values()) {
      const k = cellKey(p.l, p.i, p.j);
      if (!p.up || seen.has(k)) continue;
      const room = [p as { l: number; i: number; j: number }];
      seen.add(k);
      let open = false;
      for (let n = 0; n < room.length; n++) {
        const c = room[n]!;
        for (let w = 0; w < 4; w++) {
          const [a, b] = WAYS[w]!;
          const e = this.edgeAt(c.l, edgeOf(c.i, c.j, w));
          if (e?.up && CLOSES.has(e.bit)) continue;
          // The old house is closed by itself.
          if (this.ownAt(c.l, c.i + a, c.j + b)) continue;
          const q = { l: c.l, i: c.i + a, j: c.j + b };
          const key = cellKey(q.l, q.i, q.j);
          if (!upCell(q.l, q.i, q.j)) open = true;
          else if (!seen.has(key)) {
            seen.add(key);
            room.push(q);
          }
        }
      }
      if (!open) for (const c of room) closed.add(cellKey(c.l, c.i, c.j));
    }
    // Floors that lie in the slope, and the bank where no wall holds it back.
    const dug = new Set<number>();
    const banks: Bank[] = [];
    const rises = (i: number, j: number): number => {
      let top = -Infinity;
      for (const a of [0, 0.5, 1]) for (const b of [0, 0.5, 1]) top = Math.max(top, this.soil((i + a) * CELL, BACK + (j + b) * CELL));
      return top;
    };
    for (const p of solid) if (rises(p.i, p.j) > -0.02) dug.add(cellKey(0, p.i, p.j));
    for (const p of solid) if (dug.has(cellKey(0, p.i, p.j))) for (let w = 0; w < 4; w++) {
      const [a, b] = WAYS[w]!;
      const e = edgeOf(p.i, p.j, w);
      if (this.floorAt(0, p.i + a, p.j + b)) continue;
      const held = this.edgeAt(0, e);
      if (held?.up && CLOSES.has(held.bit)) continue;
      const m = edgeMid(e);
      const [tx, tz] = e.d === 0 ? [CELL / 2, 0] : [0, CELL / 2];
      const top = Math.max(...[-1, 0, 1].map((k) => this.soil(m.x + tx * k, m.z + tz * k)));
      if (top > 0) banks.push({ ...e, top: top + 0.05 });
    }
    return {
      far, nodes: null, chambers: new Map(), dug, banks, up: this.bits.length - marks.length, marks, i0, i1, j0, j1, x0: i0 * CELL, x1: (i1 + 1) * CELL, z0: BACK + j0 * CELL, z1: BACK + (j1 + 1) * CELL,
      flights, closed, walls: null, lot: null, comforts: undefined,
      under: `${this.at.x},${this.at.z} ${solid.length} ${solid.reduce((t, p) => (t * 31 + p.i * 7 + p.j) % 1000003, 7)}`,
    };
  }

  /** Which squares of ground lie under a floor, as a name that changes with them. */
  get ground0(): string {
    return this.know.under;
  }

  /** How far the ground stands above the floor at a spot of the house. */
  private soil(x: number, z: number): number {
    const q = outward(this.at, x, z);
    return this.plot ? this.plot.height(q.x, q.z) - this.y : -1;
  }
  /** Whether the ground is dug away here to make room for a floor. */
  dugAt(x: number, z: number): boolean {
    if (!this.know.dug.size) return false;
    const { i, j } = this.cell(x, z);
    return this.know.dug.has(cellKey(0, i, j));
  }
  get dug(): ReadonlySet<number> {
    return this.know.dug;
  }
  get dugSquares(): readonly [number, number][] {
    return [...this.cells.values()].filter((p) => p.l === 0 && this.know.dug.has(cellKey(0, p.i, p.j))).map((p): [number, number] => [p.i, p.j]);
  }
  get banks(): readonly Bank[] {
    return this.know.banks;
  }

  get flights(): readonly Flight[] {
    return this.know.flights;
  }

  /** Whether there is a roof or a floor over this cell. */
  covered(l: number, i: number, j: number): boolean {
    for (let k = l; k < STOREYS; k++) if (this.roofAt(k, i, j)?.up || this.cells.get(cellKey(k + 1, i, j))?.up) return true;
    return this.ownAt(l, i, j);
  }
  /** Walls all round and something overhead. */
  inside(l: number, i: number, j: number): boolean {
    return this.know.closed.has(cellKey(l, i, j)) && this.covered(l, i, j);
  }

  /** Column and row under a spot in the world. */
  cell(x: number, z: number): { i: number; j: number } {
    const p = inward(this.at, x, z);
    return { i: Math.floor(p.x / CELL), j: Math.floor((p.z - BACK) / CELL) };
  }

  /** The storey that somebody with their feet at y is on. */
  storey(y: number): number {
    return Math.max(0, Math.min(STOREYS - 1, Math.floor((y - this.y + 0.6) / RISE)));
  }

  /** Near a floor, whether it stands or is only marked out. */
  holds(x: number, z: number, margin: number): boolean {
    const p = inward(this.at, x, z);
    const { far } = this.know;
    if (p.x < far.i0 * CELL - margin || p.x > (far.i1 + 1) * CELL + margin || p.z < BACK + far.j0 * CELL - margin || p.z > BACK + (far.j1 + 1) * CELL + margin) return false;
    const [i0, i1, j0, j1] = [Math.floor((p.x - margin) / CELL), Math.floor((p.x + margin) / CELL), Math.floor((p.z - BACK - margin) / CELL), Math.floor((p.z - BACK + margin) / CELL)];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (this.cells.has(cellKey(0, i, j))) return true;
    return false;
  }

  /** The same with room for the steps before every door. */
  claims(x: number, z: number, margin: number): boolean {
    return this.holds(x, z, margin) || this.steps(x, z, margin);
  }

  /** Whether the steps in front of a door come down here. */
  steps(x: number, z: number, margin: number): boolean {
    const p = inward(this.at, x, z);
    return this.flights.some((f) => {
      const [dx, dz] = WAYS[f.way]!;
      const [out, off] = [(p.x - f.x) * dx + (p.z - f.z) * dz, (p.x - f.x) * dz - (p.z - f.z) * dx];
      const more = Math.min(margin, 0.7);
      return out > 0 && out < f.count * STEPS.run + 1 + more && Math.abs(off) < FLIGHT + more;
    });
  }

  covers(x: number, z: number, margin = 0): boolean {
    const p = inward(this.at, x, z);
    const f = this.know;
    if (p.x < f.x0 - margin || p.x > f.x1 + margin || p.z < f.z0 - margin || p.z > f.z1 + margin) return false;
    const a = Math.max(0, margin);
    const [i0, i1, j0, j1] = [Math.floor((p.x - a) / CELL), Math.floor((p.x + a) / CELL), Math.floor((p.z - BACK - a) / CELL), Math.floor((p.z - BACK + a) / CELL)];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (this.cells.get(cellKey(0, i, j))?.up) return true;
    return false;
  }

  /** The room that a spot is in, from wall to wall, as one box. */
  room(x: number, y: number, z: number): Room | null {
    const l = this.storey(y);
    const { i, j } = this.cell(x, z);
    const key = cellKey(l, i, j);
    const known = this.know.chambers.get(key);
    if (known !== undefined) return known;
    let box: Room | null = null;
    if (this.inside(l, i, j)) {
      const cells = [{ i, j }];
      const seen = new Set([key]);
      let [i0, i1, j0, j1] = [i, i, j, j];
      for (let n = 0; n < cells.length; n++) {
        const c = cells[n]!;
        [i0, i1, j0, j1] = [Math.min(i0, c.i), Math.max(i1, c.i), Math.min(j0, c.j), Math.max(j1, c.j)];
        for (let w = 0; w < 4; w++) {
          const e = this.edgeAt(l, edgeOf(c.i, c.j, w));
          if (e?.up && CLOSES.has(e.bit)) continue;
          const q = { i: c.i + WAYS[w]![0], j: c.j + WAYS[w]![1] };
          const k = cellKey(l, q.i, q.j);
          if (seen.has(k) || !this.inside(l, q.i, q.j)) continue;
          seen.add(k);
          cells.push(q);
        }
      }
      const at = outward(this.at, ((i0 + i1 + 1) * CELL) / 2, BACK + ((j0 + j1 + 1) * CELL) / 2);
      // Under a roof the room goes up into it.
      const open = cells.some((c) => this.roofAt(l, c.i, c.j)?.up);
      box = { ...at, turn: this.turn, w: ((i1 - i0 + 1) * CELL) / 2, d: ((j1 - j0 + 1) * CELL) / 2, y0: this.y + l * RISE - 0.1, y1: this.y + (l + 1) * RISE + (open ? 3 : -0.06) };
    }
    this.know.chambers.set(key, box);
    return box;
  }

  /** Out of the rain, and out of the wind. */
  sheltered(x: number, y: number, z: number): boolean {
    if (y < this.y - 0.5 || y > this.y + RISE * STOREYS) return false;
    const { i, j } = this.cell(x, z);
    return this.inside(this.storey(y), i, j);
  }

  /** Whether a house wall stands between two people, as far as talking goes. */
  parts(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): boolean {
    if (!this.covers(a.x, a.z) && !this.covers(b.x, b.z)) return false;
    const [p, q] = [inward(this.at, a.x, a.z), inward(this.at, b.x, b.z)];
    return this.walls.some((w) => w.wall && hits(p, q, w, 0));
  }

  /** Size, way in, and where wood and rope are kept while it grows, all from the middle. */
  get lot(): Plan {
    const f = this.know;
    if (f.lot) return f.lot;
    const [cx, cz] = [(f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2];
    const [w, d] = [(f.x1 - f.x0) / 2, (f.z1 - f.z0) / 2];
    const gate = f.flights[0];
    // Beside the house or behind it, a few steps clear of every door.
    const spare = (side: number, room: number): Spot => {
      for (const s of [side, -side]) for (const far of [1.6, 2.6, 3.8]) for (const [x, z] of [[s * (w + far), 0], [s * (w + far), d * 0.6], [s * (w + far), -d * 0.6], [s * w * 0.5, -d - far], [s * w * 0.6, d + far]] as const) {
        const q = outward(this, x, z);
        if (f.flights.some((g) => Math.hypot(g.x + WAYS[g.way]![0] * 1.6 - cx - x, g.z + WAYS[g.way]![1] * 1.6 - cz - z) < room + 1.8)) continue;
        if (this.covers(q.x, q.z, room) || (this.base && within(this.base, q.x, q.z, room)) || this.plot?.blocked(q.x, q.z, 0.6)) continue;
        return { x, z };
      }
      return { x: side * w, z: d + 1.8 };
    };
    return f.lot = {
      name: 'house of your own', w, d, front: 1.5, steep: 9, most: MOST_HALLS, gate: { x: gate ? gate.x - cx : 0, half: DOOR.half },
      post: spare(-1, 0.8), stack: spare(1, 1.4), pieces: NONE, done: '',
    };
  }

  /** The middle of every table top that stands under a roof. */
  get tables(): { x: number; y: number; z: number }[] {
    return this.bits.filter((p) => p.bit === 'table' && p.up && stance(p).cells.every((c) => this.covered(p.l, c.i, c.j))).map((p) => ({ ...outward(this.at, stance(p).x, stance(p).z), y: this.y + p.l * RISE + 0.77 }));
  }

  /** Beds, fires and seats, as the people in it know them. */
  get comforts(): Comforts {
    const f = this.know;
    if (f.comforts) return f.comforts;
    const list = (bit: Bit): Placed[] => this.bits.filter((p) => p.bit === bit && p.up && stance(p).cells.every((c) => this.covered(p.l, c.i, c.j))).sort((a, b) => a.l - b.l);
    const place = (s: Spot & { turn: number }, l: number): { x: number; y: number; z: number; turn: number } => ({ ...outward(this.at, s.x, s.z), y: this.y + l * RISE, turn: this.turn + s.turn });
    const beds = list('bed').map((p) => place(stance(p), p.l));
    const fires = list('hearth').map((p) => {
      const [dx, dz] = WAYS[p.d]!;
      const s = stance(p);
      return place({ x: s.x + dx * 0.35, z: s.z + dz * 0.35, turn: s.turn }, p.l);
    });
    const seats = list('table').flatMap((p) => {
      const s = stance(p);
      return [0, 1].map((k) => {
        const [dx, dz] = WAYS[(p.d + (k ? 1 : 3)) % 4]!;
        return place({ x: s.x + dx * 0.6, z: s.z + dz * 0.6, turn: 0 }, p.l);
      });
    });
    // Free floor downstairs, for standing about and for blankets.
    const free = [...this.cells.values()].filter((p) => p.l === 0 && p.up && this.covered(0, p.i, p.j) && !this.roomAt(0, p.i, p.j))
      .filter((p) => !WAYS.some((_, w) => GATES.has(this.edgeAt(0, edgeOf(p.i, p.j, w))?.bit ?? 'wall')));
    const floor = free.map((p) => place({ x: mid(p.i), z: row(p.j), turn: 0 }, 0));
    const ready = beds.some((b) => this.sheltered(b.x, b.y + 0.1, b.z)) && (f.flights.length > 0 || !!this.base);
    return f.comforts = { ready, beds, fires, seats, floor };
  }

  // --- For feet ---

  /** Everything on the ground floor that stops people, with openings left out. */
  private get walls(): readonly (Box & { wall: boolean })[] {
    const f = this.know;
    if (f.walls) return f.walls;
    const list: (Box & { wall: boolean })[] = [];
    for (const p of this.edges.values()) if (p.up && p.l === 0) for (const b of this.edgeBoxes(p)) list.push({ ...b, wall: p.bit !== 'rail' });
    // Nobody walks off an open edge by themself, or climbs up on to one.
    for (const p of this.cells.values()) {
      if (!p.up || p.l !== 0) continue;
      for (let w = 0; w < 4; w++) {
        const [a, b] = WAYS[w]!;
        const e = edgeOf(p.i, p.j, w);
        if (this.edgeAt(0, e)?.up || this.cells.get(cellKey(0, p.i + a, p.j + b))?.up) continue;
        list.push({ ...span(e), wall: this.ownAt(0, p.i + a, p.j + b) });
      }
    }
    for (const p of new Set(this.rooms.values())) if (p.up && p.l === 0) list.push({ ...thing(p), wall: false });
    return f.walls = list;
  }

  private edgeBoxes(p: Placed): Box[] {
    const whole = span(p);
    if (!GATES.has(p.bit)) return [whole];
    const m = edgeMid(p);
    return p.d === 0 ? [{ ...whole, x1: m.x - GAP }, { ...whole, x0: m.x + GAP }] : [{ ...whole, z1: m.z - GAP }, { ...whole, z0: m.z + GAP }];
  }

  /** Height of the steps before an outer door, or -Infinity beside them. */
  private step(p: Spot): number {
    let best = -Infinity;
    for (const f of this.know.flights) {
      const [dx, dz] = WAYS[f.way]!;
      const out = (p.x - f.x) * dx + (p.z - f.z) * dz;
      const off = (p.x - f.x) * dz - (p.z - f.z) * dx;
      if (Math.abs(off) <= FLIGHT && out >= -0.05 && out <= STEPS.count * STEPS.run) best = Math.max(best, -(Math.max(0, out) / STEPS.run) * STEPS.rise);
    }
    return best;
  }

  shape(): Shape {
    const hall = this;
    return {
      get x() { return hall.x; },
      get z() { return hall.z; },
      get reach() { return Math.hypot(hall.lot.w, hall.lot.d) + 3.8; },
      floor: (x, z, y) => {
        const p = inward(hall.at, x, z);
        const [i, j] = [Math.floor(p.x / CELL), Math.floor((p.z - BACK) / CELL)];
        let best = -Infinity;
        for (let l = 0; l < STOREYS; l++) {
          const top = hall.y + l * RISE;
          if (y < top - STEP) break;
          if (hall.cells.get(cellKey(l, i, j))?.up) best = top;
          const s = hall.roomAt(l, i, j);
          if (s?.bit === 'stairs' && s.up) {
            const h = top + climb(alongStairs(s, p));
            if (y >= h - STEP) best = Math.max(best, h);
          }
        }
        if (best === -Infinity) {
          const s = hall.step(p);
          if (s > -Infinity && y >= hall.y + s - STEP) best = hall.y + s;
        }
        return best;
      },
      push: (x, z, y, r) => {
        const p0 = inward(hall.at, x, z);
        let p: Spot = p0;
        const feet = y - hall.y;
        const [ci, cj] = [Math.floor(p.x / CELL), Math.floor((p.z - BACK) / CELL)];
        if (feet < -STEP) {
          const up = hall.step(p);
          if (up === -Infinity || feet < up - STEP) {
            for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) if (hall.cells.get(cellKey(0, i, j))?.up) p = clear(p, square(i, j), r);
            for (const f of hall.know.flights) {
              const buried = Math.ceil((-feet - STEP) / STEPS.rise);
              if (buried <= 0) continue;
              const [dx, dz] = WAYS[f.way]!;
              const far = Math.min(STEPS.count, buried) * STEPS.run;
              const wide = { x: Math.abs(dz) * FLIGHT, z: Math.abs(dx) * FLIGHT };
              p = clear(p, { x0: Math.min(f.x, f.x + dx * far) - wide.x, x1: Math.max(f.x, f.x + dx * far) + wide.x, z0: Math.min(f.z, f.z + dz * far) - wide.z, z1: Math.max(f.z, f.z + dz * far) + wide.z }, r);
            }
          }
        }
        for (const b of hall.know.banks) if (feet > -0.6 && feet < b.top - STEP && Math.abs(b.i - ci) < 3 && Math.abs(b.j - cj) < 3) p = clear(p, span(b), r);
        for (let l = 0; l < STOREYS; l++) {
          const up = feet - l * RISE;
          if (up < -0.6 || up > RISE - STEP) continue;
          for (let j = cj - 1; j <= cj + 2; j++) for (let i = ci - 1; i <= ci + 2; i++) for (let d = 0; d < 2; d++) {
            const e = hall.edges.get(edgeKey(l, i, j, d));
            if (!e?.up || (e.bit === 'rail' && up > 0.95 - STEP * 0.5)) continue;
            for (const b of hall.edgeBoxes(e)) p = clear(p, b, r);
          }
          const seen = new Set<Placed>();
          for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
            const t = hall.roomAt(l, i, j);
            if (!t?.up || seen.has(t)) continue;
            seen.add(t);
            if (t.bit === 'stairs') {
              // Under the high end there is a cupboard: only the part too high to step on to is in the way.
              const from = (Math.max(0, up + STEP) / RISE) * (CELL * 2 - 0.25) + 0.1;
              if (from < CELL * 2 && !(hall.roomAt(l, ci, cj) === t && climb(alongStairs(t, p)) <= up + STEP)) p = clear(p, partStairs(t, from), r);
            } else if (up < 1.1) p = clear(p, thing(t), r);
          }
        }
        return p === p0 ? [x, z] : (({ x: a, z: b }) => [a, b])(outward(hall.at, p.x, p.z));
      },
    };
  }

  // --- For whoever walks by themself ---

  /** A spot from which somebody can reach a bed: beside it, or at the foot of the stairs that lead up to it. */
  beside(at: { x: number; y: number; z: number }): Spot | null {
    if (at.y > this.y + 1) {
      const all = this.bits.filter((p) => p.bit === 'stairs' && p.up && p.l === 0).map((p) => outward(this.at, mid(p.i) - WAYS[p.d]![0] * 1.3, row(p.j) - WAYS[p.d]![1] * 1.3));
      return all.sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0] ?? null;
    }
    let best: Spot | null = null;
    let far = 2.6;
    for (const p of this.nodes()) {
      const d = Math.hypot(p.x - at.x, p.z - at.z);
      if (d < far && this.covers(p.x, p.z) && !this.parts({ ...p, y: at.y }, at)) [best, far] = [p, d];
    }
    return best && { x: best.x, z: best.z };
  }

  /** Whether the straight way between two spots is free, as far as this house is concerned. */
  free(a: Spot, b: Spot, room: number): boolean {
    const [u, v] = [a as Partial<Node>, b as Partial<Node>];
    if (u.of !== this || v.of !== this) return this.look2(a, b, room);
    // Between its own corners and doors nothing moves until something is built.
    const k = (Math.min(u.n!, v.n!) * 1024 + Math.max(u.n!, v.n!)) * 2 + (room > 0.2 ? 1 : 0);
    let is = this.seen.get(k);
    if (is === undefined) this.seen.set(k, is = this.look2(a, b, room));
    return is;
  }
  private readonly seen = new Map<number, boolean>();

  private look2(a: Spot, b: Spot, room: number): boolean {
    const [p, q] = [inward(this.at, a.x, a.z), inward(this.at, b.x, b.z)];
    const [x0, x1, z0, z1] = [Math.min(p.x, q.x) - room, Math.max(p.x, q.x) + room, Math.min(p.z, q.z) - room, Math.max(p.z, q.z) + room];
    for (const w of this.walls) {
      if (w.x1 < x0 || w.x0 > x1 || w.z1 < z0 || w.z0 > z1) continue;
      if (hits(p, q, w, Math.max(0.02, room - (w.wall ? 0 : 0.05)))) return false;
    }
    for (const f of this.know.flights) {
      const [dx, dz] = WAYS[f.way]!;
      const far = Math.max(1, f.count) * STEPS.run;
      const wide = { x: Math.abs(dz) * FLIGHT, z: Math.abs(dx) * FLIGHT };
      const box = { x0: Math.min(f.x, f.x + dx * far) - wide.x, x1: Math.max(f.x, f.x + dx * far) + wide.x, z0: Math.min(f.z, f.z + dz * far) - wide.z, z1: Math.max(f.z, f.z + dz * far) + wide.z };
      const on = (s: Spot): boolean => s.x > box.x0 - 0.1 && s.x < box.x1 + 0.1 && s.z > box.z0 - 0.1 && s.z < box.z1 + 0.1;
      if (!on(p) && !on(q) && f.count > 1 && hits(p, q, box, Math.min(room, 0.2)) && !this.covers(a.x, a.z) && !this.covers(b.x, b.z)) return false;
    }
    return true;
  }

  /** Spots worth going by: both sides of every door, and past the corners of walls. */
  nodes(): Node[] {
    const f = this.know;
    if (!f.nodes) {
      this.seen.clear();
      f.nodes = this.corners().slice(0, 1000).map((p, n) => ({ ...p, n, of: this }));
    }
    return f.nodes;
  }

  private corners(): Spot[] {
    const list: Spot[] = [];
    const put = (x: number, z: number): void => void list.push(outward(this.at, x, z));
    for (const p of this.edges.values()) {
      if (!p.up || p.l !== 0 || !GATES.has(p.bit)) continue;
      const m = edgeMid(p);
      const f = this.know.flights.find((q) => q.x === m.x && q.z === m.z);
      for (const s of [-1, 1]) {
        const out = f && WAYS[f.way]![p.d === 0 ? 1 : 0] === s ? f.count * STEPS.run + 0.55 : 0.62;
        if (p.d === 0) put(m.x, m.z + s * out);
        else put(m.x + s * out, m.z);
      }
    }
    // A corner matters where a wall ends or turns, on the side that looks away from it.
    const corners = new Map<number, [boolean, boolean, boolean, boolean]>();
    const touch = (i: number, j: number, arm: number): void => {
      const k = cellKey(0, i, j);
      const c = corners.get(k) ?? [false, false, false, false];
      c[arm] = true;
      corners.set(k, c);
    };
    const line = (e: { i: number; j: number; d: number }): void => {
      if (e.d === 0) {
        touch(e.i, e.j, 1);
        touch(e.i + 1, e.j, 3);
      } else {
        touch(e.i, e.j, 2);
        touch(e.i, e.j + 1, 0);
      }
    };
    for (const p of this.edges.values()) if (p.up && p.l === 0) line(p);
    for (const p of this.cells.values()) if (p.up && p.l === 0) for (let w = 0; w < 4; w++) if (!this.cells.get(cellKey(0, p.i + WAYS[w]![0], p.j + WAYS[w]![1]))?.up) line(edgeOf(p.i, p.j, w));
    for (const [k, arm] of corners) {
      const [i, j] = [Math.floor(k / 64) - 32, (k % 64) - 32];
      for (const [sx, sz, a, b] of [[1, -1, 0, 1], [1, 1, 1, 2], [-1, 1, 2, 3], [-1, -1, 3, 0]] as const) {
        if (arm[a] || arm[b]) continue;
        const [x, z] = [i * CELL, BACK + j * CELL];
        const out = this.covers(...(({ x: u, z: v }) => [u, v] as const)(outward(this.at, x + sx * 0.3, z + sz * 0.3))) ? 0.5 : 0.75;
        put(x + sx * out, z + sz * out);
      }
    }
    for (const p of new Set(this.rooms.values())) {
      if (!p.up || p.l !== 0) continue;
      const b = thing(p);
      for (const x of [b.x0 - 0.42, b.x1 + 0.42]) for (const z of [b.z0 - 0.42, b.z1 + 0.42]) put(x, z);
    }
    return list.filter((s) => {
      const p = inward(this.at, s.x, s.z);
      return !this.walls.some((w) => p.x > w.x0 - 0.3 && p.x < w.x1 + 0.3 && p.z > w.z0 - 0.3 && p.z < w.z1 + 0.3);
    });
  }

  // --- Choosing a place with your eyes ---

  /** Where the eyes rest: on the floor ahead, never more than a few steps off. */
  private rest(eye: { x: number; y: number; z: number }, yaw: number, pitch: number, storey: number): Spot {
    const down = eye.y - (this.y + storey * RISE);
    const far = pitch < -0.12 ? Math.min(4.6, Math.max(0.5, down / Math.tan(-pitch))) : 3;
    return inward(this.at, eye.x - Math.sin(yaw) * far, eye.z - Math.cos(yaw) * far);
  }

  /** What would go where you look. The nearest place that can take it is offered before one that cannot. */
  aim(bit: Bit, eye: { x: number; y: number; z: number }, feet: number, yaw: number, pitch: number, others: readonly HomeState[]): Aim {
    const on = SORTS[bit].on;
    const here = this.storey(feet);
    const l = on === 'floor' && pitch > 0.3 ? Math.min(STOREYS - 1, here + 1) : here;
    const p = this.rest(eye, yaw, pitch, here);
    const [ci, cj] = [Math.floor(p.x / CELL), Math.floor((p.z - BACK) / CELL)];
    // The way that you look, on the grid.
    const look = yaw - this.turn;
    const facing = [0, 1, 2, 3].sort((a, b) => (WAYS[b]![0] * -Math.sin(look) + WAYS[b]![1] * -Math.cos(look)) - (WAYS[a]![0] * -Math.sin(look) + WAYS[a]![1] * -Math.cos(look)));
    let best: Aim | null = null;
    let least = Infinity;
    const offer = (s: Spec, x: number, z: number, extra = 0): void => {
      const d = Math.hypot(x - p.x, z - p.z) + extra;
      if (d > 2.9 && best) return;
      // What is marked out already is as good a place as a free one: it can be put up.
      const marked = this.there(s);
      // And one kind of wall can take the place of another.
      const swap = on === 'edge' && marked?.up && marked.bit !== bit;
      const mine = marked && !marked.up && marked.d === s.d && (marked.bit === bit || on === 'edge');
      const taken = mine && marked.bit === bit ? null : mine || swap ? this.wants(s) : this.refuses(s);
      const why = taken ?? (d < 3.2 ? this.ground(s, others) : 'Too far away');
      const cost = d + (taken ? 2.6 : why ? 1.3 : swap ? 0.25 : 0);
      if (cost < least) [best, least] = [{ ...s, why, far: d }, cost];
    };
    for (let j = cj - 2; j <= cj + 2; j++) for (let i = ci - 2; i <= ci + 2; i++) {
      if (Math.abs(i) > 16 || Math.abs(j) > 16) continue;
      if (on === 'edge') {
        for (let d = 0; d < 2; d++) {
          const m = edgeMid({ i, j, d });
          offer({ bit, l, i, j, d }, m.x, m.z);
        }
      } else if (on === 'room') {
        const ways = bit === 'table' ? facing.slice(0, 1) : facing;
        ways.forEach((d, n) => offer({ bit, l, i, j, d }, mid(i), row(j), n * 0.12));
      } else offer({ bit, l, i, j, d: 0 }, mid(i), row(j));
    }
    return best ?? { bit, l, i: Math.max(-16, Math.min(16, ci)), j: Math.max(-16, Math.min(16, cj)), d: 0, why: 'Too far away', far: 9 };
  }

  /** The piece you look at, for taking it away. */
  look(eye: { x: number; y: number; z: number }, feet: number, yaw: number, pitch: number): Placed | null {
    const here = this.storey(feet);
    const q = inward(this.at, eye.x, eye.z);
    const a = yaw - this.turn;
    const dir = { x: -Math.sin(a) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(a) * Math.cos(pitch) };
    let best: Placed | null = null;
    let least = Infinity;
    for (const p of this.bits) {
      if (Math.abs(p.l - here) > 1) continue;
      const m = this.middle(p);
      const [dx, dy, dz] = [m.x - q.x, m.y + this.y - eye.y, m.z - q.z];
      const far = Math.hypot(dx, dy, dz);
      if (far > 6.5) continue;
      const along = dx * dir.x + dy * dir.y + dz * dir.z;
      if (along <= 0) continue;
      const off = Math.sqrt(Math.max(0, far * far - along * along));
      if (off > (SORTS[p.bit].on === 'room' ? 0.9 : 1.1)) continue;
      // What is in front comes before what is behind it.
      const cost = off + far * 0.25 - (SORTS[p.bit].on === 'room' || SORTS[p.bit].on === 'rug' ? 0.35 : 0);
      if (cost < least) [best, least] = [p, cost];
    }
    return best;
  }
}

/** A corner or a side of a door, which its house knows by number. */
interface Node extends Spot { n: number; of: Hall }
const NONE: readonly Piece[] = [];
/** Half the width of the steps before a door. */
export const FLIGHT = 0.76;

/** Ground that stands over the edge of a floor, and how high. */
export interface Bank { i: number; j: number; d: number; top: number }
interface Facts {
  /** Rows and columns with the marks. */
  far: { i0: number; i1: number; j0: number; j1: number }; nodes: Node[] | null; chambers: Map<number, Room | null>;
  dug: Set<number>; banks: readonly Bank[];
  up: number; marks: readonly Placed[]; i0: number; i1: number; j0: number; j1: number; x0: number; x1: number; z0: number; z1: number;
  flights: readonly Flight[]; closed: Set<number>; walls: readonly (Box & { wall: boolean })[] | null; lot: Plan | null; comforts: Comforts | undefined; under: string;
}

const square = (i: number, j: number): Box => ({ x0: i * CELL, x1: (i + 1) * CELL, z0: BACK + j * CELL, z1: BACK + (j + 1) * CELL });
const span = (e: { i: number; j: number; d: number }): Box => {
  const m = edgeMid(e);
  const half = CELL / 2;
  return e.d === 0 ? { x0: m.x - half, x1: m.x + half, z0: m.z - THICK, z1: m.z + THICK } : { x0: m.x - THICK, x1: m.x + THICK, z0: m.z - half, z1: m.z + half };
};
/** How far along the stairs a spot is, from their foot. */
function alongStairs(p: Spec, at: Spot): number {
  const [dx, dz] = WAYS[p.d]!;
  return (at.x - mid(p.i)) * dx + (at.z - row(p.j)) * dz + CELL / 2;
}
function partStairs(p: Spec, from: number): Box {
  const [dx, dz] = WAYS[p.d]!;
  const [ax, az] = [mid(p.i) - (dx * CELL) / 2, row(p.j) - (dz * CELL) / 2];
  const [a, b] = [{ x: ax + dx * from, z: az + dz * from }, { x: ax + dx * CELL * 2, z: az + dz * CELL * 2 }];
  const wide = { x: Math.abs(dz) * 0.74, z: Math.abs(dx) * 0.74 };
  return { x0: Math.min(a.x, b.x) - wide.x, x1: Math.max(a.x, b.x) + wide.x, z0: Math.min(a.z, b.z) - wide.z, z1: Math.max(a.z, b.z) + wide.z };
}
/** What a thing in a room takes up. */
function thing(p: Spec): Box {
  if (p.bit === 'stairs') return partStairs(p, 0.5);
  const s = stance(p);
  const [dx, dz] = WAYS[p.d]!;
  if (p.bit === 'bed') {
    const [w, d] = dx ? [BED.d, BED.w] : [BED.w, BED.d];
    return { x0: s.x - w, x1: s.x + w, z0: s.z - d, z1: s.z + d };
  }
  if (p.bit === 'table') return { x0: s.x - 0.42, x1: s.x + 0.42, z0: s.z - 0.42, z1: s.z + 0.42 };
  // Against the wall at its back.
  const [deep, wide] = p.bit === 'hearth' ? [0.62, 0.76] : [0.3, 0.7];
  const [cx, cz] = [s.x + dx * (CELL / 2 - deep / 2), s.z + dz * (CELL / 2 - deep / 2)];
  const [w, d] = dx ? [deep / 2, wide] : [wide, deep / 2];
  return { x0: cx - w, x1: cx + w, z0: cz - d, z1: cz + d };
}

/** Whether a cell with its middle here would stand too close to another plot, or in its way in. */
function crowds(h: HomeState, x: number, z: number): boolean {
  if (within(h, x, z, 1.75)) return true;
  const { d, front, gate } = plan(h);
  const p = inward(h, x, z);
  return h.kind !== 'hall' && Math.abs(p.x - gate.x) < 2 && p.z > 0 && p.z < d + front + 1;
}

/** Where a house of your own could begin: the height of its floor over the ground round the first square. */
export function begin(plot: Plot, x: number, z: number, turn: number): { x: number; z: number; y: number; turn: number } {
  let hi = -Infinity;
  const c = { x, z, turn };
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) hi = Math.max(hi, (({ x: u, z: v }) => plot.height(u, v))(outward(c, a * 1.2, b * 1.2)));
  // The grid's first cell has its middle half a cell from where the grid begins.
  const o = outward(c, -CELL / 2, -BACK - CELL / 2);
  return { x: o.x, z: o.z, y: hi + 0.14, turn };
}

/** Whether a house that was pegged out can be built on to. */
export const canGrow = (h: HomeState): boolean => !h.kind && h.built >= HAS.inside;
