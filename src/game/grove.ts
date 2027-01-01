import { hash2 } from '../core/noise.ts';
import { nearestOnLine } from '../core/spline.ts';
import { CAUSEWAY, HALF, LOCK, RIVER, TARN } from '../world/layout.ts';
import type { Solids } from '../world/scatter.ts';
import { within, wanted, type HomeState, type Plot } from './homes.ts';
import { TREE_KINDS, TREES, type Tree, type TreeKind, type Woods } from './woods.ts';

/** A tree that somebody planted. */
export interface Planted {
  readonly id: number;
  kind: TreeKind;
  x: number;
  y: number;
  z: number;
  /** How large it will be, like the size of a wild one. */
  size: number;
  /** 0 when it is set, 1 when it can be felled. */
  grown: number;
  /** Island hours that its soil stays damp. */
  wet: number;
  /** Its place among the round things that stop your feet. */
  solid: number;
}

export interface GroveState {
  seedlings: Record<TreeKind, number>;
  /** `bare` is the hour at which its fruit was picked. */
  trees: { kind: TreeKind; x: number; z: number; grown: number; wet: number; bare?: number }[];
}
export const newGrove = (): GroveState => ({ seedlings: Object.fromEntries(TREE_KINDS.map((k) => [k, 0])) as Record<TreeKind, number>, trees: [] });

/** Seedlings that stand at the foot of each tree you fell. */
export const SHOOTS = 2;
/** Island hours from seedling to timber of most trees while the soil is damp, how long one watering lasts, and how fast dry ones grow. */
export const GROWTH = 36;
export const DAMP = 24;
const DRY = 0.5;
/** How many planted trees the island can carry. */
export const MOST_PLANTED = 200;
/** Metres between two trees. */
export const ROOM = 2.6;
/** Grown this far, a young tree stops your feet. */
const STIFF = 0.3;
/** How far along bamboo is when it has just been cut. */
const SPROUT = 0.2;
/** Numbers of planted trees begin here, far above those of wild ones. */
const FIRST = 2_000_000;

/** Radius of what stops your feet, for a grown tree of middling size. */
const TRUNK: Record<TreeKind, number> = { pine: 0.31, oak: 0.4, birch: 0.2, palm: 0.2, bamboo: 0.62, banana: 0.17, mango: 0.38, flame: 0.34, treefern: 0.16 };

/** What a young tree measures, next to what it will. */
export const stature = (grown: number): number => 0.085 + 0.915 * grown;

/** All the trees that were planted, from seedling to timber. */
export class Grove {
  readonly seedlings: Record<TreeKind, number>;
  readonly trees: Planted[] = [];
  /** Counts what is set, dug up and felled, for the picture. */
  changes = 1;
  private readonly solids: Solids;
  private readonly woods: Woods;
  private hours = -1;
  private next = FIRST;

  constructor(woods: Woods, solids: Solids, state: GroveState = newGrove()) {
    this.woods = woods;
    this.solids = solids;
    this.seedlings = { ...newGrove().seedlings, ...state.seedlings };
    for (const t of state.trees) {
      const { id } = this.set(t.kind, t.x, t.z, t.grown, t.wet);
      if (t.bare !== undefined && t.grown >= 1) woods.bare.set(id, t.bare);
    }
    // Cut bamboo comes up again from its roots.
    woods.cut = (tree) => {
      woods.leave(tree);
      const t = this.trees.find((q) => q.id === tree.id);
      if (!t) return;
      t.grown = SPROUT;
      this.stiffen(t);
      this.changes++;
    };
  }

  get state(): GroveState {
    // A tree that is just coming down counts as down.
    return {
      seedlings: { ...this.seedlings },
      trees: this.trees.filter((t) => t.grown < 1 || (this.woods.trees.has(t.id) && !this.woods.felled.has(t.id))).map(({ id, kind, x, z, grown, wet }) => ({ kind, x, z, grown, wet, ...(this.woods.bare.has(id) && { bare: this.woods.bare.get(id)! }) })),
    };
  }

  /** The land is known only after the trees are. */
  settle(height: (x: number, z: number) => number): void {
    for (const t of this.trees) {
      t.y = height(t.x, t.z);
      this.stiffen(t);
      const grown = this.woods.trees.get(t.id);
      if (grown) grown.y = t.y;
    }
    this.changes++;
  }

  get count(): number {
    return TREE_KINDS.reduce((n, k) => n + this.seedlings[k], 0);
  }

  private set(kind: TreeKind, x: number, z: number, grown: number, wet: number, y = 0): Planted {
    const at = [Math.round(x * 100), Math.round(z * 100)] as const;
    const size = 0.85 + 0.25 * hash2(...at, 311);
    const solid = this.solids.add(x, z, TRUNK[kind] * size, -Infinity);
    const tree: Planted = { id: this.next++, kind, x, y, z, size, grown, wet, solid };
    this.trees.push(tree);
    this.stiffen(tree);
    if (grown >= 1) this.woods.join(this.timber(tree));
    this.changes++;
    return tree;
  }

  private timber(t: Planted): Tree {
    return { id: t.id, kind: t.kind, x: t.x, y: t.y, z: t.z, size: t.size, vine: false, solid: t.solid, planted: true };
  }

  private stiffen(t: Planted): void {
    if (!this.woods.felled.has(t.id)) this.solids.cut(t.solid, t.grown > (t.kind === 'bamboo' ? 0.7 : STIFF) ? t.y + 6 : -Infinity);
  }

  /** Why no tree can stand here, or null. */
  refuses(x: number, z: number, plot: Plot, lots: readonly HomeState[], kind?: TreeKind): string | null {
    if (this.trees.length >= MOST_PLANTED) return 'Skerrow carries as many planted trees as it can';
    const y = plot.height(x, z);
    if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 30 || y < (kind === 'palm' ? 1.9 : 2.2)) return 'Salt water would reach its roots';
    const slope = Math.max(Math.abs(plot.height(x + 1, z) - y), Math.abs(plot.height(x, z + 1) - y));
    if (slope > 0.85) return 'The ground is too steep';
    const canal = Math.abs(z - LOCK.z) < 11 && x > LOCK.pool.x0 - 10 && x < LOCK.cut.x1 + 8;
    if (canal || nearestOnLine(RIVER, x, z).dist < 8 || (plot.stream?.(x, z) ?? 99) < 1.6 || nearestOnLine(CAUSEWAY.points, x, z).dist < 7 || Math.hypot(x - TARN.x, z - TARN.z) < TARN.radius + 4) return 'Too close to the water';
    if (wanted(x, z, 11)) return 'This ground is wanted for other things';
    for (let a = 0; a < 7; a++) {
      const r = a ? 1.1 : 0;
      if (plot.path(x + Math.cos(a) * r, z + Math.sin(a) * r) > 0.08) return 'The path has to stay free';
    }
    // The steps of a house and the gate of a garden need room as well.
    if (lots.some((h) => within(h, x, z, 2.2) || h.claims?.(x, z, 2.2))) return 'Too close to what stands here already';
    let near = this.trees.some((t) => Math.hypot(t.x - x, t.z - z) < ROOM);
    let stump = false;
    this.woods.near(x, z, ROOM, (t, d) => {
      if (this.woods.stands(t)) near = true;
      else if (d < 1) stump = true;
    });
    if (near) return 'Too close to another tree';
    if (this.woods.piles.some((p) => Math.hypot(p.x - x, p.z - z) < 1.3)) return 'Logs lie in the way';
    const [px, pz] = this.solids.push(x, z, y, 0.5);
    if (Math.hypot(px - x, pz - z) > 0.01 || this.solids.floor(x, z, 99) > y + 0.05) return 'There is stone or timber in the way';
    return stump ? 'An old stump is in the way' : plot.blocked(x, z, 0.3);
  }

  /** Sets a seedling in the ground. */
  plant(kind: TreeKind, x: number, y: number, z: number): Planted | null {
    if (this.seedlings[kind] < 1) return null;
    this.seedlings[kind]--;
    // Freshly set, it has been firmed in with a little water.
    return this.set(kind, x, z, 0, 6, y);
  }

  /** Takes a young tree out of the ground again. */
  lift(t: Planted): void {
    if (t.grown >= 1 || !this.trees.includes(t)) return;
    this.seedlings[t.kind]++;
    this.remove(t);
  }

  private remove(t: Planted): void {
    this.trees.splice(this.trees.indexOf(t), 1);
    this.solids.cut(t.solid, -Infinity);
    this.changes++;
  }

  water(t: Planted): void {
    t.wet = DAMP;
  }

  /** Young trees within reach, the nearest first. */
  young(x: number, z: number, reach: number): Planted[] {
    const far = (t: Planted): number => Math.hypot(t.x - x, t.z - z);
    return this.trees.filter((t) => t.grown < 1 && far(t) < reach).sort((a, b) => far(a) - far(b));
  }

  /** Hours that a young tree still needs if nobody waters it again. */
  static left(t: Planted): number {
    const need = (1 - t.grown) * TREES[t.kind].hours;
    return need <= t.wet ? need : t.wet + (need - t.wet) / DRY;
  }

  /** Nothing wild comes back where somebody has planted. */
  holds(x: number, z: number): boolean {
    return this.trees.some((t) => Math.hypot(t.x - x, t.z - z) < ROOM);
  }

  /** Waters every young tree that fits. Gives how many were dry. */
  drench(fits: (t: Planted) => boolean): number {
    let n = 0;
    for (const t of this.trees) if (t.grown < 1 && fits(t)) {
      if (t.wet <= 0) n++;
      t.wet = DAMP;
    }
    return n;
  }

  step(hours: number, rain: number): void {
    const past = this.hours < 0 ? 0 : Math.max(0, hours - this.hours);
    this.hours = hours;
    for (const t of [...this.trees]) {
      if (t.grown >= 1) {
        // Felled, and its logs lie there: the ground is free again.
        if (!this.woods.trees.has(t.id)) this.remove(t);
        continue;
      }
      if (rain > 0.15) t.wet = Math.max(t.wet, 8);
      const wet = Math.min(t.wet, past);
      t.wet -= wet;
      t.grown = Math.min(1, t.grown + (wet + DRY * (past - wet)) / TREES[t.kind].hours);
      this.stiffen(t);
      if (t.grown >= 1) this.woods.join(this.timber(t));
    }
  }
}
