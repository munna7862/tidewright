import { clamp } from '../core/math.ts';
import { hash2 } from '../core/noise.ts';
import { HALF } from '../world/layout.ts';
import { DEEP, SPACING, STRIDE, type Scatter, type Solids } from '../world/scatter.ts';

export const TREE_KINDS = ['pine', 'oak', 'birch', 'palm', 'bamboo', 'banana', 'mango', 'flame', 'treefern'] as const;
export type TreeKind = (typeof TREE_KINDS)[number];
/** What bears fruit, which hangs there again some island hours after it is picked. */
export type Fruit = 'coconut' | 'banana' | 'mango';
/** What comes out of a felled tree. Bamboo gives canes, and the stem of a banana plant is all fibre. */
export type Yield = 'wood' | 'cane' | 'vine';

export interface TreeRule {
  /** As in "a coconut palm". */
  name: string;
  /** Island hours from seedling to full size while it is watered, and until a wild one that was cut stands again. */
  hours: number;
  back: number;
  /** Nobody may be this near when it does. */
  shy: number;
  gives: Yield;
  fruit?: { what: Fruit; n: number; hours: number };
  /** It goes down at the first strokes, without a fall. */
  light?: boolean;
  /** Came to the island later than the saves of some players. */
  late?: boolean;
}
export const TREES: Record<TreeKind, TreeRule> = {
  pine: { name: 'pine', hours: 36, back: 48, shy: 90, gives: 'wood' },
  oak: { name: 'oak', hours: 36, back: 48, shy: 90, gives: 'wood' },
  birch: { name: 'birch', hours: 36, back: 48, shy: 90, gives: 'wood' },
  palm: { name: 'coconut palm', hours: 36, back: 48, shy: 90, gives: 'wood', fruit: { what: 'coconut', n: 3, hours: 20 }, late: true },
  bamboo: { name: 'bamboo', hours: 16, back: 14, shy: 25, gives: 'cane', light: true, late: true },
  banana: { name: 'banana plant', hours: 18, back: 24, shy: 40, gives: 'vine', fruit: { what: 'banana', n: 5, hours: 18 }, late: true },
  mango: { name: 'mango tree', hours: 44, back: 60, shy: 90, gives: 'wood', fruit: { what: 'mango', n: 5, hours: 24 }, late: true },
  flame: { name: 'flame tree', hours: 40, back: 52, shy: 90, gives: 'wood', late: true },
  treefern: { name: 'tree fern', hours: 20, back: 28, shy: 60, gives: 'vine', light: true, late: true },
};
/** As in "2 mango seedlings". */
export const seedlingOf = (kind: TreeKind): string => TREES[kind].name.replace(/ (plant|tree)$/, '');
/** "an oak", "a mango tree", and plain "bamboo". */
export const aTree = (kind: TreeKind): string => (kind === 'bamboo' ? 'bamboo' : `${kind === 'oak' ? 'an' : 'a'} ${TREES[kind].name}`);

/** How many strokes each kind takes, and the logs it gives. */
export const TIMBER: Record<TreeKind, { strokes: number; logs: number }> = {
  pine: { strokes: 5, logs: 4 }, oak: { strokes: 6, logs: 5 }, birch: { strokes: 4, logs: 3 },
  palm: { strokes: 5, logs: 3 }, bamboo: { strokes: 2, logs: 5 }, banana: { strokes: 2, logs: 3 }, mango: { strokes: 7, logs: 6 },
  flame: { strokes: 5, logs: 4 }, treefern: { strokes: 2, logs: 2 },
};
/** Seconds from one stroke of the axe to the next. */
export const BEAT = 0.62;
/** Seconds a tree takes to come down, and how long it lies there before it is cut up. */
export const FALL = 1.9;
const LIE = 1.1;
/** Island hours until most felled trees stand again, and until a vine has grown back. */
export const REGROW = TREES.oak.back;
export const VINE_REGROW = 30;
/** No vine grows back while somebody is this near, unless they are asleep. */
const SHY = 90;
export const VINES = 3;

export interface Tree {
  /** The square of the planting grid it stands in, which never changes. */
  id: number;
  kind: TreeKind;
  x: number;
  y: number;
  z: number;
  size: number;
  /** A flowering vine climbs it. */
  vine: boolean;
  /** Its place among the round things that stop your feet. */
  solid: number;
  /** Somebody planted it. Once felled it is gone, and wants planting again. */
  planted?: boolean;
}

/** Logs that lie ready to be picked up. */
export interface Pile {
  x: number;
  z: number;
  turn: number;
  logs: number;
  /** Seedlings of this kind stood at the foot of the tree. */
  shoots?: TreeKind;
  /** What lies here, if it is not wood. */
  of?: Exclude<Yield, 'wood'>;
}

/** What the woods remember: when each tree was felled and each vine cut. */
export interface WoodsState {
  felled: [number, number][];
  bare: [number, number][];
  piles: Pile[];
  /** Late trees that never came up, because somebody had already built or planted there. Older saves do not say. */
  gone?: number[];
  /** How much of the deep forest has made way for what stood there before, from 0 to 1. */
  deep?: number;
}

export const newWoods = (): WoodsState => ({ felled: [], bare: [], piles: [], gone: [], deep: 1 });

export interface Falling {
  tree: Tree;
  angle: number;
  t: number;
  /** How far over it comes to rest, as an angle from upright. */
  rest: number;
}

export type Noise = 'chop' | 'creak' | 'crash' | 'rip' | 'twist' | 'knock';
export interface Heard { noise: Noise; x: number; z: number }

/** Late trees have numbers of their own, above those of the first ones. */
const LATE = 1_000_000;
/** And so do the trees of the deep forest, which grows on a finer grid. */
const DEEPEST = 2_000_000;
export const isDeep = (t: { id: number }): boolean => t.id >= DEEPEST && t.id < 2 * DEEPEST;
export const treeId = (x: number, z: number): number =>
  Math.floor((z + HALF) / SPACING) * 1000 + Math.floor((x + HALF) / SPACING);

/** Every tree that can be cut, and what has been done to it. */
export class Woods {
  readonly trees = new Map<number, Tree>();
  private readonly cells = new Map<number, Tree[]>();
  readonly felled: Map<number, number>;
  readonly bare: Map<number, number>;
  readonly piles: Pile[];
  /** Trees that never came up. */
  readonly gone: Tree[] = [];
  /** The same, for trees that this picture quality leaves out. */
  private readonly lost: number[] = [];
  private readonly away: Pick<WoodsState, 'felled' | 'bare'>;
  deep: number;
  /** Seconds of chopping each wounded tree has had. */
  readonly wear = new Map<number, number>();
  readonly falling: Falling[] = [];
  readonly noises: Heard[] = [];
  /** The round things that are no timber, rocks and thorns: x, z and radius of each. */
  readonly rocks: Float32Array;
  /** Counts changes, so that pictures know when to look again. */
  changes = 1;
  /** Ground where nothing may grow back, like the floor of a house. */
  taken: (x: number, z: number) => boolean = () => false;
  /** Ground that a floor covers. What was left of a tree there is gone. */
  covered: (x: number, z: number) => boolean = () => false;
  /** How high the land lies, for trees to fall on. */
  ground: (x: number, z: number) => number = () => 0;
  private readonly solids: Solids;
  private sinceGrown = 0;

  constructor(plants: Scatter, solids: Solids, state: WoodsState = newWoods()) {
    this.solids = solids;
    const at = new Map<string, number>();
    for (let i = 0; i < plants.solids.length; i += 4) at.set(`${plants.solids[i]},${plants.solids[i + 1]}`, i / 4);
    for (const kind of TREE_KINDS) {
      const list = plants.plants[kind];
      for (let i = 0; i < list.length; i += STRIDE) {
        const [x, y, z, size] = [list[i]!, list[i + 1]!, list[i + 2]!, list[i + 3]!];
        const id = i / STRIDE < plants.first[kind] ? treeId(x, z) + (TREES[kind].late ? LATE : 0)
          : DEEPEST + Math.floor((z + HALF) / DEEP) * 1000 + Math.floor((x + HALF) / DEEP);
        const tree: Tree = {
          id, kind, x, y, z, size, solid: at.get(`${x},${z}`) ?? -1,
          vine: (kind === 'oak' || kind === 'pine') && hash2(id % 1000, Math.floor(id / 1000), 5077) < (kind === 'oak' ? 0.6 : 0.36),
        };
        this.join(tree);
      }
    }
    const timber = new Set([...this.trees.values()].map((t) => t.solid));
    const rest: number[] = [];
    for (let i = 0; i < plants.solids.length; i += 4) if (!timber.has(i / 4)) rest.push(plants.solids[i]!, plants.solids[i + 1]!, plants.solids[i + 2]!);
    this.rocks = new Float32Array(rest);
    this.away = { felled: state.felled.filter(([id]) => isDeep({ id }) && !this.trees.has(id)), bare: state.bare.filter(([id]) => isDeep({ id }) && !this.trees.has(id)) };
    this.felled = new Map(state.felled.filter(([id]) => this.trees.has(id)));
    this.bare = new Map(state.bare.filter(([id]) => {
      const t = this.trees.get(id);
      return t && (t.vine || TREES[t.kind].fruit);
    }));
    this.piles = state.piles.map((p) => ({ ...p }));
    for (const id of this.felled.keys()) this.stump(this.trees.get(id)!);
    for (const id of state.gone ?? []) {
      const t = this.trees.get(id);
      if (t) this.vanish(t);
      else this.lost.push(id);
    }
    this.deep = state.deep ?? 0;
  }

  /** A late tree makes way for what was there before it. */
  vanish(tree: Tree | undefined): void {
    if (!tree || tree.id < LATE || tree.planted) return;
    this.forget(tree);
    if (tree.solid >= 0) this.solids.cut(tree.solid, -Infinity);
    this.gone.push(tree);
    this.changes++;
  }

  get state(): WoodsState {
    // A tree that is just coming down counts as down, with its logs beside it.
    const down = this.falling.map((f) => this.pileOf(f));
    return { felled: [...[...this.felled].filter(([id]) => !this.trees.get(id)!.planted), ...this.away.felled], bare: [...[...this.bare].filter(([id]) => this.trees.has(id) && !this.trees.get(id)!.planted), ...this.away.bare], gone: [...this.lost, ...this.gone.map((t) => t.id)], deep: this.deep, piles: [...this.piles, ...down].map((p) => ({ ...p })) };
  }

  /** One more tree that can be cut. */
  join(tree: Tree): void {
    this.trees.set(tree.id, tree);
    const key = this.cell(tree.x, tree.z);
    const cell = this.cells.get(key);
    if (cell) cell.push(tree);
    else this.cells.set(key, [tree]);
  }

  private forget(tree: Tree): void {
    this.trees.delete(tree.id);
    this.felled.delete(tree.id);
    this.bare.delete(tree.id);
    const cell = this.cells.get(this.cell(tree.x, tree.z))!;
    cell.splice(cell.indexOf(tree), 1);
  }

  private cell(x: number, z: number): number {
    return Math.floor((z + 2000) / 16) * 1000 + Math.floor((x + 2000) / 16);
  }

  /** Calls back for every tree near a spot, standing or not. */
  near(x: number, z: number, reach: number, fn: (tree: Tree, distance: number) => void): void {
    const n = Math.ceil(reach / 16);
    const mid = this.cell(x, z);
    for (let j = -n; j <= n; j++) {
      for (let i = -n; i <= n; i++) {
        for (const t of this.cells.get(mid + j * 1000 + i) ?? []) {
          const d = Math.hypot(t.x - x, t.z - z);
          if (d <= reach) fn(t, d);
        }
      }
    }
  }

  stands(tree: Tree): boolean {
    return !this.felled.has(tree.id);
  }

  hangs(tree: Tree): boolean {
    return tree.vine && !this.felled.has(tree.id) && !this.bare.has(tree.id);
  }

  /** Fruit that can be picked here now, or nothing. */
  fruit(tree: Tree): { what: Fruit; n: number } | null {
    const { fruit } = TREES[tree.kind];
    return fruit && !this.felled.has(tree.id) && !this.bare.has(tree.id) ? fruit : null;
  }

  /** Takes the fruit, and says how many. */
  pick(tree: Tree, hours: number): number {
    const f = this.fruit(tree);
    if (!f) return 0;
    this.bare.set(tree.id, hours);
    this.sound('rip', tree.x, tree.z);
    this.changes++;
    return f.n;
  }

  private stump(tree: Tree): void {
    if (tree.solid >= 0) this.solids.cut(tree.solid, TREES[tree.kind].light ? -Infinity : tree.y + 0.5);
  }

  /** Takes away the stumps that a house stands on. */
  clear(x: number, z: number, reach: number): void {
    this.near(x, z, reach, (t) => {
      if (this.stands(t) || !this.covered(t.x, t.z)) return;
      this.solids.cut(t.solid, -Infinity);
      this.changes++;
    });
  }

  private sound(noise: Noise, x: number, z: number): void {
    this.noises.push({ noise, x, z });
  }

  /** Swings an axe at a tree for a while, from one side of it. True when it goes. */
  chop(tree: Tree, dt: number, from: { x: number; z: number }, hours: number): boolean {
    if (!this.stands(tree)) return false;
    const before = this.wear.get(tree.id) ?? 0;
    const now = before + dt;
    this.wear.set(tree.id, now);
    // The axe lands at the end of each beat.
    if (Math.floor(now / BEAT) > Math.floor(before / BEAT)) this.sound('chop', tree.x, tree.z);
    if (now < TIMBER[tree.kind].strokes * BEAT) return false;
    this.wear.delete(tree.id);
    this.felled.set(tree.id, hours);
    this.stump(tree);
    const angle = Math.atan2(tree.z - from.z, tree.x - from.x);
    if (TREES[tree.kind].light) {
      this.piles.push(this.pileOf({ tree, angle: angle + Math.PI, t: 0, rest: 0 }));
      this.sound('crash', tree.x, tree.z);
      if (tree.planted) this.cut(tree);
      this.changes++;
      return true;
    }
    // Uphill it meets the ground sooner.
    const rise = this.ground(tree.x + Math.cos(angle) * 7, tree.z + Math.sin(angle) * 7) - this.ground(tree.x, tree.z);
    this.falling.push({ tree, angle, t: 0, rest: Math.min(1.5, 1.5 - Math.atan2(rise, 7)) });
    this.sound('creak', tree.x, tree.z);
    this.changes++;
    return true;
  }

  /** How far through the trunk the axe is, 0 to 1. */
  cutThrough(tree: Tree): number {
    return clamp((this.wear.get(tree.id) ?? 0) / (TIMBER[tree.kind].strokes * BEAT));
  }

  /** Pulls the vine off a tree and returns how many lengths of it are any good. */
  strip(tree: Tree, hours: number): number {
    if (!this.hangs(tree)) return 0;
    this.bare.set(tree.id, hours);
    this.sound('rip', tree.x, tree.z);
    this.changes++;
    return VINES;
  }

  /** Called when planted bamboo is cut, which comes up again from its roots. */
  cut: (tree: Tree) => void = (tree) => this.forget(tree);
  /** Takes a tree out of the list, for whoever planted it. */
  leave(tree: Tree): void {
    this.forget(tree);
  }

  private pileOf({ tree, angle }: Falling): Pile {
    const { gives, light } = TREES[tree.kind];
    const out = light ? 1.25 : 2.6;
    return { x: tree.x + Math.cos(angle) * out, z: tree.z + Math.sin(angle) * out, turn: -angle, logs: TIMBER[tree.kind].logs, shoots: tree.kind, ...(gives !== 'wood' && { of: gives }) };
  }

  /** Called when seedlings are picked up with the logs. */
  found: (kind: TreeKind) => void = () => {};

  take(pile: Pile): number {
    const i = this.piles.indexOf(pile);
    if (i < 0) return 0;
    this.piles.splice(i, 1);
    this.sound('knock', pile.x, pile.z);
    if (pile.shoots) this.found(pile.shoots);
    this.changes++;
    return pile.logs;
  }

  /** How far over a falling tree leans, as an angle from upright. */
  static lean({ t, rest }: { t: number; rest: number }): number {
    const k = clamp(t / FALL);
    // It hesitates, gathers speed, and bounces once.
    const down = k ** 3.2;
    const bounce = t > FALL ? 0.05 * Math.exp(-(t - FALL) * 7) * Math.abs(Math.sin((t - FALL) * 14)) : 0;
    return (down - bounce) * rest;
  }

  private before = 0;

  /** `who` is everybody that growing things are shy of. */
  step(dt: number, hours: number, who: readonly { x: number; z: number }[]): void {
    for (const f of [...this.falling]) {
      const before = f.t;
      f.t += dt;
      if (before < FALL && f.t >= FALL) this.sound('crash', f.tree.x + Math.cos(f.angle) * 5, f.tree.z + Math.sin(f.angle) * 5);
      if (f.t < FALL + LIE) continue;
      this.falling.splice(this.falling.indexOf(f), 1);
      this.piles.push(this.pileOf(f));
      if (f.tree.planted) this.forget(f.tree);
      this.changes++;
    }
    // When hours pass at once, everybody's eyes were shut.
    const slept = hours - this.before > 1 && this.before > 0;
    this.before = hours;
    this.sinceGrown += dt;
    if (this.sinceGrown < 3 && !slept) return;
    this.sinceGrown = 0;
    const free = (id: number, shy: number): boolean => {
      const t = this.trees.get(id)!;
      return slept || who.every((w) => Math.hypot(w.x - t.x, w.z - t.z) > shy);
    };
    for (const [id, when] of this.felled) {
      const tree = this.trees.get(id)!;
      const { back, shy } = TREES[tree.kind];
      if (hours - when < back || !free(id, shy) || this.taken(tree.x, tree.z)) continue;
      this.felled.delete(id);
      this.solids.cut(tree.solid, tree.y + 6);
      this.changes++;
    }
    for (const [id, when] of this.bare) {
      const { fruit } = TREES[this.trees.get(id)!.kind];
      // Fruit ripens while you look on; a vine does not climb under your eyes.
      if (hours - when < (fruit?.hours ?? VINE_REGROW) || (!fruit && !free(id, SHY))) continue;
      this.bare.delete(id);
      this.changes++;
    }
  }
}
