import { BLOCK } from '../world/layout.ts';
import { Angling, newAngling, ROD, type AnglingState } from './angling.ts';
import { counted, Farm, newFarm, type FarmState, type Task } from './farm.ts';
import type { BuiltBoat } from './boat.ts';
import { begin, BITS, canGrow, CUTS, edgeOf, Hall, MOST_HALLS, SORTS, type Aim, type Bit, type HallState, type Placed } from './halls.ts';
import { between, comforts, fenceShape, floats, gated, roofed, HAS, homeSolids, HOUSE, KINDS, outward, plan, PLANS, survey, TOIL, whole, within, type HomeState, livable, type Pegged, type Plot, type Site } from './homes.ts';
import type { Scatter, Solids } from '../world/scatter.ts';
import { Lights, type LightsState, type Room } from './lights.ts';
import type { Deed, Told } from './story.ts';
import { Grove, newGrove, SHOOTS, type GroveState, type Planted } from './grove.ts';
import { aTree, newWoods, seedlingOf, TIMBER, TREE_KINDS, TREES, VINES, Woods, type Pile, type Tree, type TreeKind, type WoodsState, isDeep } from './woods.ts';

/** What has been gathered. */
export interface Stores { wood: number; vine: number; rope: number; /** Lengths of bamboo. */ cane: number }

export interface HomesteadState {
  /** You have taken the axe out of its block. */
  axe: boolean;
  stores: Omit<Stores, 'cane'> & Partial<Stores>;
  woods: WoodsState;
  /** Trees you have planted, and seedlings. */
  grove?: GroveState;
  homes: HomeState[];
  /** Gardens, yards and whatever else is pegged out. */
  works: HomeState[];
  /** Houses of your own drawing. */
  halls?: HallState[];
  lights?: LightsState;
  farm: FarmState;
  angling?: AnglingState;
  /** Advice that has been given once. */
  told?: readonly string[];
}

export const newHomestead = (): HomesteadState => ({ axe: false, stores: { wood: 0, vine: 0, rope: 0, cane: 0 }, woods: newWoods(), grove: newGrove(), homes: [], works: [], farm: newFarm(), angling: newAngling(), told: [] });

/** How many houses one island can carry. */
export const MOST_HOMES = PLANS.house.most;

/** Lengths of vine in a rope, and seconds to twist one. */
export const VINES_A_ROPE = 2;
/** Ground lower than this by the sea is beach. */
const SAND = 3;
const TWIST = 1.3;
const STRIP = 1.0;
const ROPE_WORDS = 'Tough, bendy lengths of vine. Two of them twist into a rope at the post by the chopping block on the beach, or at the post of a house you have pegged out.';

/** The chopping block and the rope post stop your feet. */
export function blockSolids(solids: Solids, ground: (x: number, z: number) => number): void {
  solids.add(BLOCK.x, BLOCK.z, 0.33, ground(BLOCK.x, BLOCK.z) + 0.52);
  solids.add(BLOCK.post.x, BLOCK.post.z, 0.12, ground(BLOCK.post.x, BLOCK.post.z) + 1.3);
}

const FULL = 'Skerrow has as much built on it as it can carry';

/** Timber, vines and rope, and everything that is made with them. */
export class Homestead {
  axe: boolean;
  readonly stores: Stores;
  readonly woods: Woods;
  readonly grove: Grove;
  /** A seedling is in your hands: of which kind, and where it would go. */
  planting: { kind: TreeKind; x: number; z: number; why: string | null } | null = null;
  /** Where trees were set since you took the seedlings out, for whoever plants beside you, and how long ago you set the last. */
  readonly row: { x: number; z: number }[] = [];
  sincePlant = 1e6;
  /** How many of the row you set yourself. */
  yours = 0;
  /** And how many since the game began. */
  private set = 0;
  readonly tell: Told[] = [];
  readonly homes: HomeState[] = [];
  readonly works: HomeState[] = [];
  readonly halls: Hall[] = [];
  /** You are drawing a house: what the next piece is, of which house (or of a new one), and where it would go. */
  drawing: { bit: Bit | 'take'; hall: Hall | null; aim: Aim | null; seen: Placed | null; fresh: Hall | null } | null = null;
  readonly farm: Farm;
  readonly lights: Lights;
  readonly angling: Angling;
  /** You are looking for a place to build: what for, and which way it is turned from facing you. */
  pegging: { spin: number; kind: Pegged; /** What B showed first. */ first: Pegged } | null = null;
  site: Site | null = null;
  /** Boats that have just been finished, for whoever keeps them. */
  readonly launched: { kind: BuiltBoat; x: number; z: number; turn: number }[] = [];
  /** How many boats of a kind are on the water. */
  afloat = (_: BuiltBoat): number => 0;
  /** Where you were last, for knowing whether the sea is near. */
  private spot = { x: 0, z: 0 };
  private beach: 'no' | 'near' | 'on' = 'no';
  /** Set when somebody lies down: the hour to wake at. */
  wake: number | null = null;
  /** Work done on the next piece of each house, in seconds. Everybody's counts. */
  readonly toil = new Map<HomeState, number>();
  /** The land, for judging where a house can stand. */
  plot: Plot | null = null;
  /** What your hands are doing, for the picture: the tool, and how far through a stroke they are. */
  busy: { with: 'axe' | 'hands' | 'hammer' | 'can'; phase: number } | null = null;
  private hours = 0;
  /** Seconds with a finished house and nothing else begun. */
  private rested = 0;
  /** Work done on whatever is held, which is forgotten when you let go. */
  private work = { id: '', done: 0, fresh: false };
  /** Changes to walls and trees since the lights were last looked over. */
  private made = -1;
  private told: Set<string>;
  private readonly solids: Solids;

  /** How much of the deep forest is in the picture. */
  private readonly share: number;

  constructor(plants: Scatter, solids: Solids, state: HomesteadState = newHomestead(), share = 1) {
    this.solids = solids;
    this.share = share;
    this.axe = state.axe;
    this.told = new Set(state.told);
    this.stores = { cane: 0, ...state.stores };
    this.woods = new Woods(plants, solids, state.woods);
    this.grove = new Grove(this.woods, solids, state.grove);
    this.woods.found = (kind) => {
      this.grove.seedlings[kind] += SHOOTS;
      this.once('shoots', `Two ${seedlingOf(kind)} seedlings stood at its foot. Press T to take them out, and plant them wherever there is room for a tree.`);
    };
    this.woods.taken = (x, z) => this.all.some((h) => within(h, x, z, 3.2)) || this.grove.holds(x, z);
    this.woods.covered = (x, z) => this.all.some((h) => h.built > 0 && within(h, x, z, 0.35));
    for (const h of [...state.homes, ...state.works]) this.found({ ...h });
    for (const s of state.halls ?? []) {
      const base = s.on ? this.homes.find((h) => Math.hypot(h.x - s.x, h.z - s.z) < 0.01 && canGrow(h)) ?? null : null;
      if (!s.on || base) this.settle(Hall.read(s, base));
    }
    if (!state.woods.gone) {
      // A game from before these trees came: whatever was built or planted keeps its ground, and its way in.
      for (const t of [...this.woods.trees.values()]) {
        if (TREES[t.kind].late && !t.planted && (this.woods.taken(t.x, t.z) || this.all.some((h) => within(h, t.x, t.z, 4)) || state.woods.piles.some((p) => Math.hypot(p.x - t.x, p.z - t.z) < 2))) this.woods.vanish(t);
      }
      if (state.axe) this.once('late', 'New trees grow on Skerrow. Coconut palms lean over the beaches, and bamboo, bananas and mangoes stand a short walk east of Landing Bay.');
    }
    if (this.woods.deep < share) {
      // The same when the deep forest comes, or comes back thicker on a better picture.
      for (const t of [...this.woods.trees.values()]) {
        if (isDeep(t) && (this.woods.taken(t.x, t.z) || this.all.some((h) => within(h, t.x, t.z, 6)) || state.woods.piles.some((p) => Math.hypot(p.x - t.x, p.z - t.z) < 2))) this.woods.vanish(t);
      }
      if (!this.woods.deep && state.axe) this.once('deep', 'The forest has grown thick since you were last here, and there are animals in it. What you built has kept its clearing.');
    }
    this.woods.deep = share;
    this.farm = new Farm({
      houses: () => this.dwellings, works: this.works, labour: (id, dt, seconds, tool) => this.labour(id, dt, seconds, tool), say: (t, good) => this.say(t, good), once: (k, t) => this.once(k, t),
    }, state.farm);
    this.angling = new Angling(state.angling);
    this.lights = new Lights(state.lights, {
      stores: this.stores, gain: (what, n) => this.gain(what, n), labour: (id, dt, seconds) => this.labour(id, dt, seconds, 'hands'), say: (t) => this.say(t), once: (k, t) => this.once(k, t),
      noise: (x, z) => void this.woods.noises.push({ noise: 'knock', x, z }),
    });
    this.angling.take = (n) => this.farm.gain('fish', n);
  }

  get state(): HomesteadState {
    return { axe: this.axe, stores: { ...this.stores }, woods: this.woods.state, grove: this.grove.state, homes: this.homes.map(({ cuts: _, ...h }) => ({ ...h })), works: this.works.map((h) => ({ ...h })), ...(this.halls.length > 0 && { halls: this.halls.map((h) => h.state) }), farm: this.farm.state, angling: this.angling.state, lights: this.lights.state, told: [...this.told] };
  }

  /** Which streams run. A game that began before they came is told of them once. */
  waters(streams: readonly string[], known: boolean): void {
    if (known || !streams.length) this.told.add('streams');
    else if (streams.includes('beck')) this.once('streams', 'Water runs from the hills now. A stream comes down to the sea west of Landing Bay. Follow it up from the path to the mill, and you will hear it fall.');
    else this.once('streams', 'Water runs from the hills now. Above Lantern Tarn it drops down a cliff. Follow the sound.');
  }

  /** Tells it about the land. Until then no house can be begun. */
  survey(height: Plot['height'], path: Plot['path'], stream?: Plot['stream']): void {
    this.woods.ground = height;
    this.grove.settle(height);
    const { rocks } = this.woods;
    // Only a few rocks are ever near enough to matter, so those are kept at hand.
    const from = { x: Infinity, z: 0 };
    const near: [number, number, number][] = [];
    this.plot = {
      height, path, stream: stream ?? (() => Infinity),
      blocked: (x, z, room) => {
        let tree = false;
        this.woods.near(x, z, 1.2 + room, (t, d) => {
          if (this.woods.stands(t) && d < (t.kind === 'bamboo' ? 0.8 : 0.5) * t.size + room) tree = true;
        });
        if (tree) return 'A tree is in the way. It could be felled';
        if (this.lights.blocks(x, z, room)) return 'A light stands in the way. With your lantern in hand you can take it down';
        if (this.grove.young(x, z, room + 0.6).some((t) => Math.hypot(t.x - x, t.z - z) < t.size * 0.5 + room)) return 'A young tree is in the way. It could be dug up';
        // Rocks and thorn trees come after the timber in the list of round things.
        if (Math.hypot(x - from.x, z - from.z) > 6) {
          [from.x, from.z] = [x, z];
          near.length = 0;
          for (let i = 0; i < rocks.length; i += 3) if (Math.hypot(rocks[i]! - x, rocks[i + 1]! - z) < rocks[i + 2]! + 8) near.push([rocks[i]!, rocks[i + 1]!, rocks[i + 2]!]);
        }
        return near.some(([a, b, r]) => Math.hypot(a - x, b - z) < r + room) ? 'A rock is in the way' : null;
      },
    };
    for (const h of this.halls) {
      h.plot = this.plot;
      h.changes++;
    }
  }

  /** Sets out the lights, once everything that they can stand on or hang from is there. */
  kindle(): void {
    const { plot } = this;
    if (!plot) return;
    this.lights.settle({
      plot, solids: this.solids, room: (x, y, z) => this.chamber(x, y, z),
      floor: (x, z, y) => Math.max(this.dug(x, z) ?? plot.height(x, z), this.solids.floor(x, z, y)), wet: (x, z) => this.wet(x, z),
      kept: (x, z) => {
        if (this.halls.some((h) => h.steps(x, z, 0.2)) || [...this.homes, ...this.works].some((h) => gated(h, x, z))) return 'The way in has to stay free';
        if ([...this.homes, ...this.works].some((h) => h.built < whole(h) && within(h, x, z, 0.4)) || this.halls.some((h) => h.holds(x, z, 0.2) && !this.boards(x, z))) return 'Something is going to be built here';
        let roots = false;
        this.woods.near(x, z, 1.1, () => { roots = true; });
        if (roots) return 'A tree has its roots here';
        return this.grove.young(x, z, 1.1).length ? 'A young tree grows here' : this.barred(x, z);
      },
      boards: (x, z) => this.boards(x, z),
      hook: (x, z, y, behind) => {
        const [p, q] = [{ x, z, y }, { ...behind, y }];
        if (this.halls.some((h) => Math.abs(h.x - x) < 40 && Math.abs(h.z - z) < 40 && h.parts(p, q)) || this.homes.some((h) => !h.kind && between(h, p, q)) || this.solid(p, q)) return true;
        let trunk = false;
        this.woods.near(x, z, 1.2, (t) => { trunk ||= this.woods.stands(t); });
        return trunk;
      },
      spared: (x, z) => {
        if (this.share >= 1 || this.all.some((h) => Math.hypot(h.x - x, h.z - z) < 30)) return false;
        let felled = false;
        this.woods.near(x, z, 1.2, (t) => { felled ||= !this.woods.stands(t); });
        return !felled;
      },
    });
  }

  /** How high water stands at a spot; set by whoever knows the tide. */
  wet = (_x: number, _z: number): number => -Infinity;

  /** Every room, those of the old buildings too; set by whoever knows them. */
  chamber = (x: number, y: number, z: number): Room | null => this.room(x, y, z);
  /** Whether a wall of one of the old buildings is between two spots. */
  solid = (_a: { x: number; y: number; z: number }, _b: { x: number; y: number; z: number }): boolean => false;
  /** Why no light may stand here: barges and lock gates move. */
  barred = (_x: number, _z: number): string | null => null;

  private boards(x: number, z: number): boolean {
    const y = this.plot!.height(x, z);
    return this.homes.some((h) => !h.kind && h.built > 0 && within(h, x, z, 0.1)) || this.halls.some((h) => h.holds(x, z, 0.1) && (h.sheltered(x, h.y + 0.1, z) || this.dug(x, z) !== null || this.solids.floor(x, z, Math.max(y, h.y) + 0.3) > y + 0.02));
  }

  /** The room of a house that a spot is in, or null out of doors. */
  room(x: number, y: number, z: number): Room | null {
    for (const h of this.halls) if (Math.abs(h.x - x) < 40 && Math.abs(h.z - z) < 40 && h.sheltered(x, y, z)) return h.room(x, y, z);
    const h = this.homes.find((q) => roofed(q, x, y, z));
    return h ? { x: h.x, z: h.z, turn: h.turn, w: HOUSE.w - 0.05, d: HOUSE.d - 0.05, y0: h.y - 0.1, y1: h.y + 4.4 } : null;
  }

  /** Everything that has been pegged out. */
  get all(): HomeState[] {
    return [...this.homes, ...this.works, ...this.halls];
  }

  /** Houses that somebody can live in. */
  get dwellings(): HomeState[] {
    return [...this.homes, ...this.halls].filter(livable);
  }

  /** A house of your own drawing joins the island. */
  private settle(h: Hall): void {
    h.plot = this.plot;
    this.halls.push(h);
    this.solids.shape(h.shape());
    this.join(h);
  }

  /** Cuts the doorways that lead into an old house, and clears the ground under new floors. */
  private join(h: Hall): void {
    if (h.base) {
      h.base.cuts = CUTS.flatMap((c) => {
        const p = h.edgeAt(0, edgeOf(c.i, c.j, c.way));
        return p?.up ? [{ x: c.way === 0 ? (c.i + 0.5) * 1.6 : c.way === 1 ? HOUSE.w : -HOUSE.w, z: c.way === 0 ? -HOUSE.d : -HOUSE.d + (c.j + 0.5) * 1.6, way: c.way }] : [];
      });
    }
  }

  private found(h: HomeState): void {
    if (plan(h) === PLANS.house) {
      this.homes.push(h);
      homeSolids(this.solids, h);
    } else {
      this.works.push(h);
      this.solids.shape(fenceShape(h));
    }
    this.woods.clear(h.x, h.z, Math.hypot(plan(h).w, plan(h).d) + 0.6);
  }

  /** What is being built: the last thing begun, or nothing. */
  get current(): HomeState | null {
    const open = (h: HomeState): boolean => h.built < whole(h);
    return this.works.findLast(open) ?? this.homes.findLast(open) ?? null;
  }

  private many(kind: Pegged): number {
    return (kind === 'house' ? this.homes : this.works).filter((h) => (h.kind ?? 'house') === kind && h.built > 0).length + (floats(kind) ? this.afloat(kind) : 0);
  }

  /** What can be pegged out now. The first house comes before everything that belongs beside one. */
  private get offers(): Pegged[] {
    const open = KINDS.filter((k) => this.many(k) < PLANS[k].most);
    if (!this.dwellings.length) return open.filter((k) => k === 'house');
    // On the beach boats come first, near it last, and elsewhere they are not thought of.
    const [boats, lots] = [open.filter(floats), open.filter((k) => !floats(k))];
    const all = this.beach === 'on' ? [...boats, ...lots] : this.beach === 'near' ? [...lots, ...boats] : lots;
    // Whatever you have none of yet comes before more of the same.
    return [...all.filter((k) => this.many(k) === 0), ...all.filter((k) => this.many(k) > 0)];
  }

  /** What B goes on to while the pegs are out, if anything. */
  get following(): Pegged | undefined {
    const { offers, pegging } = this;
    if (!pegging) return undefined;
    // Round through all of them, until the one it began with would come again.
    const next = offers[(offers.indexOf(pegging.kind) + 1) % offers.length];
    return next === pegging.first ? undefined : next;
  }

  /** Takes out the pegs and string; pressed again it goes on to the next plan, and after the last it puts them away. */
  peg(): void {
    const { current } = this;
    this.planting = this.drawing = null;
    if (this.pegging) {
      const next = this.following;
      this.pegging = next ? { ...this.pegging, kind: next } : null;
      if (!next && current?.built === 0) {
        this.drop(current);
        this.say(`You pull up the pegs of the ${plan(current).name} again.`);
      }
      return;
    }
    const { x, z } = this.spot;
    const sea = [...Array(12).keys()].some((i) => (this.plot?.height(x + Math.cos(i * 0.5236) * 60, z + Math.sin(i * 0.5236) * 60) ?? 9) < -1);
    this.beach = !sea ? 'no' : (this.plot?.height(x, z) ?? 9) < SAND ? 'on' : 'near';
    const { offers } = this;
    if (current && current.built > 0) this.say(`Your ${plan(current).name} is waiting to be finished first. The map shows where.`);
    else if (!offers.length) this.say('Skerrow has as much built on it as it can carry.');
    else {
      const first = offers[0]!;
      this.pegging = { spin: 0, kind: first, first };
      this.once('peg', 'Look for level ground. Walk about to move the pegs, and turn them until the way in looks the way you like.');
    }
  }

  /** Takes out the drawing board, or puts it away. */
  draw(): void {
    if (this.drawing) {
      this.drawing = null;
      return;
    }
    this.pegging = this.planting = this.site = null;
    this.angling.away();
    const { current } = this;
    if (current?.built === 0) this.drop(current);
    this.drawing = { bit: 'floor', hall: null, aim: null, seen: null, fresh: null };
    this.once('draw', 'Draw a house as you like it, square by square. Floors first, then walls and a door, then the roof. A piece that you have no wood for is only marked out, and can be put up later.');
  }

  /** The next kind of piece, or the one before. */
  leaf(step: number): void {
    const all = [...BITS, 'take'] as const;
    if (this.drawing) this.choose(all[(all.indexOf(this.drawing.bit) + step + all.length) % all.length]!);
  }

  choose(bit: Bit | 'take'): void {
    if (!this.drawing) return;
    this.drawing.bit = bit;
    this.drawing.aim = this.drawing.seen = null;
  }

  /** Finds the house that is being drawn on, and the place for the next piece. */
  aimDrawing(eye: { x: number; y: number; z: number }, feet: number, yaw: number, pitch: number): void {
    const { drawing: g, plot } = this;
    if (!g || !plot) return;
    const near = (h: HomeState): boolean => (h instanceof Hall ? h.holds(eye.x, eye.z, 6.5) : within(h, eye.x, eye.z, 6.5));
    // The house you began with stays the one for as long as you are near it.
    if (!g.hall || !near(g.hall) && !(g.hall.base && near(g.hall.base))) {
      const base = this.homes.find((h) => canGrow(h) && near(h));
      g.hall = this.halls.find(near) ?? (base ? this.halls.find((h) => h.base === base) ?? new Hall({ ...base }, base) : null);
      if (g.hall) g.hall.plot = plot;
    }
    const all = this.all;
    if (g.bit === 'take') {
      g.aim = null;
      g.seen = g.hall?.look(eye, feet, yaw, pitch) ?? null;
      return;
    }
    g.seen = null;
    if (g.hall) {
      g.fresh = null;
      g.aim = g.hall.aim(g.bit, eye, feet, yaw, pitch, all);
      if (!this.halls.includes(g.hall) && this.halls.length >= MOST_HALLS) g.aim.why = FULL;
      return;
    }
    const far = 4.2;
    const fresh = g.fresh = new Hall(begin(plot, eye.x - Math.sin(yaw) * far, eye.z - Math.cos(yaw) * far, yaw));
    fresh.plot = plot;
    const spec = { bit: 'floor' as const, l: 0, i: 0, j: 0, d: 0 };
    g.aim = { ...spec, why: this.halls.length >= MOST_HALLS ? FULL : fresh.ground(spec, all), far: 0 };
  }

  /** What one piece takes, in words. */
  private price(bit: Bit): string {
    const { wood, rope, light } = SORTS[bit];
    return [wood && `${wood} wood${light ? ' or bamboo' : ''}`, rope && `${rope} rope`].filter(Boolean).join(', ');
  }

  /** What there is too little of for a piece, or null. */
  private short(bit: Bit): string | null {
    const s = SORTS[bit];
    const wood = this.timber(s);
    return [wood < s.wood && `${s.wood - wood} more wood${s.light ? ' or bamboo' : ''}`, this.stores.rope < s.rope && `${s.rope - this.stores.rope} more rope`].filter(Boolean).join(' and ') || null;
  }

  /** Whether there is enough for a marked piece, and its place is still free. */
  affords(h: Hall, p: Placed): boolean {
    return !this.short(p.bit) && !h.ground(p, this.all);
  }
  /** Whether anything that is marked out could go up now. */
  able(h: Hall, by: { x: number; z: number }): boolean {
    return h.marks.length > 0 && h.next(by.x, by.z, (p) => !this.affords(h, p)) !== null;
  }

  /** Puts up a piece that has been marked out. False if it cannot go up now. */
  finish(h: Hall, p: Placed): boolean {
    if (p.up || !h.bits.includes(p) || !h.ready(p) || !this.affords(h, p)) return false;
    const { wood, rope, light } = SORTS[p.bit];
    const ready = livable(h);
    p.cane = this.spend(wood, light);
    this.stores.rope -= rope;
    h.raise(p);
    this.join(h);
    const at = h.middle(p);
    const w = outward(h.at, at.x, at.z);
    if (p.bit === 'floor' && p.l === 0) {
      this.woods.clear(w.x, w.z, 1.5);
    }
    this.woods.noises.push({ noise: 'knock', ...w });
    if (!ready && livable(h) && !this.told.has('hall')) {
      this.told.add('hall');
      this.tell.push({ text: 'Walls, a roof, a door and a bed. This is a house now, and somebody can live in it. Build on for as long as you like.', good: true, mended: true });
    }
    return true;
  }

  /** While you hold the drawing board, your hands do nothing else. */
  get drawDeed(): Deed | null {
    const { drawing: g } = this;
    if (!g) return null;
    const keys = '(Q other piece, H puts the drawing away)';
    const base = { id: 'draw', x: 0, y: 0, z: 0, near: 9 };
    if (g.bit === 'take') {
      const { seen, hall } = g;
      if (!seen || !hall) return { ...base, mute: true, label: `Look at the piece that should go  ${keys}`, act: () => {} };
      const { name } = SORTS[seen.bit];
      return {
        ...base, hold: true, label: `Hold to take away the ${name}${seen.up ? ', and get back what it took' : ' you marked out'}  ${keys}`,
        act: (dt) => {
          // One at a time: what is behind it comes down only on a new press.
          if (this.lately > 0) return void (this.lately = 0.12);
          if (!this.labour('take', dt, seen.up ? 0.5 : 0.15, 'hands')) return;
          this.lately = 0.12;
          const down = hall.take(seen);
          this.back(down);
          this.join(hall);
          const w = outward(hall.at, hall.middle(seen).x, hall.middle(seen).z);
          this.woods.noises.push({ noise: 'knock', ...w });
          if (down.length > 1) this.say(`What rested on it came down too. You have back what all ${down.length} pieces took.`);
          if (!hall.bits.length) this.raze(hall);
        },
      };
    }
    const { bit, aim } = g;
    const sort = SORTS[bit];
    const a = /^[aeiou]/.test(sort.name) ? 'an' : 'a';
    if (!g.hall && bit !== 'floor') return { ...base, mute: true, label: `A new house begins with a floor  ${keys}`, act: () => {} };
    if (!aim) return null;
    // The piece you began with the key held down stays in your hands until it stands.
    const held = this.lately > 0 && this.piece && !this.piece.up && g.hall?.bits.includes(this.piece) ? this.piece : null;
    const there = held ?? g.hall?.there(aim);
    // A wall that is only marked out can still become a door.
    const other = there && !there.up && !held && there.bit !== bit ? there : null;
    const wait = there && !there.up && !other ? there : null;
    if (there?.up && !aim.why && there.bit !== bit && g.hall) {
      const { hall } = g;
      const lack = this.short(bit);
      return {
        ...base, hold: true, mute: !!lack, label: `${lack ? `A ${sort.name} in its place needs ${lack}` : `Hold to put a ${sort.name} in place of the ${SORTS[there.bit].name}`}  ${keys}`.replace('A open', 'An open').replace('a open', 'an open'),
        act: (dt) => {
          if (this.lately > 0 && aim.far > 0.55) return void (this.lately = 0.12);
          this.lately = 0.12;
          if (lack || !this.labour(`swap ${there.l} ${there.i} ${there.j} ${there.d} ${bit}`, dt, 0.55, 'hands')) return;
          const cane = this.spend(sort.wood, sort.light);
          this.stores.rope -= sort.rope;
          this.back(hall.swap(there, bit, cane));
          this.join(hall);
          this.woods.noises.push({ noise: 'knock', ...outward(hall.at, hall.middle(there).x, hall.middle(there).z) });
        },
      };
    }
    if (aim.why && !wait) return { ...base, mute: true, label: `No ${sort.name} here. ${aim.why}  ${keys}`, act: () => {} };
    const what = wait ? wait.bit : bit;
    const lack = this.short(what);
    const shut = wait && g.hall ? g.hall.ground(wait, this.all) : null;
    if (shut) return { ...base, mute: true, label: `The ${SORTS[what].name} is marked out. ${shut}  ${keys}`, act: () => {} };
    const begins = g.hall ? '' : ' of a new house';
    const label = lack ? (wait ? `The ${SORTS[what].name} is marked out. It needs ${lack}` : `Mark out ${a} ${sort.name}${begins}. It needs ${lack}`) : `Hold to put up ${a} ${SORTS[what].name}${begins}  (${this.price(what)})`;
    return {
      ...base, hold: true, mute: !!(wait && lack), label: `${label}  ${keys}`,
      act: (dt) => {
        // With the key held down you go on only to where you look, not to whatever is free beside it.
        if (!held && this.lately > 0 && aim.far > (sort.on === 'edge' ? 0.55 : 0.95)) return void (this.lately = 0.12);
        let hall = g.hall;
        if (!hall) {
          hall = g.hall = g.fresh!;
          this.settle(hall);
        } else if (!this.halls.includes(hall)) this.settle(hall);
        if (other) this.back(hall.take(other));
        const p = wait ?? hall.mark(aim);
        if (!p) return;
        this.piece = p;
        this.lately = 0.12;
        if (!wait) {
          this.woods.noises.push({ noise: 'creak', ...outward(hall.at, hall.middle(p).x, hall.middle(p).z) });
          if (lack) this.once('marks', `Marked out. ${this.met ? 'Whoever works beside you gathers what is missing and puts it up. ' : ''}Fell trees for logs, and hold E at the house to put up what is marked.`);
        }
        if (this.short(p.bit)) return;
        if (!hall.ready(p)) return this.once('first', 'What it rests on is only marked out. That has to go up first.');
        if (this.labour(`draw ${p.bit} ${p.l} ${p.i} ${p.j} ${p.d}`, dt, 0.42, 'hands')) this.finish(hall, p);
        this.busy = { with: 'hammer', phase: (this.work.done / 0.42) % 1 };
      },
    };
  }
  /** What came down can be used again. */
  private back(down: readonly Placed[]): void {
    for (const p of down) if (p.up) {
      const cane = p.cane ?? 0;
      this.gain('cane', cane);
      this.gain('wood', SORTS[p.bit].wood - cane);
      this.gain('rope', SORTS[p.bit].rope);
    }
  }

  /** The floor of a house that is dug into the slope here, or null. */
  dug(x: number, z: number): number | null {
    for (const h of this.halls) if (Math.abs(h.x - x) < 60 && Math.abs(h.z - z) < 60 && h.dugAt(x, z)) return h.y;
    return null;
  }

  /** Seconds for which a held key still counts as the same press. */
  private lately = 0;
  private piece: Placed | null = null;
  /** Somebody works beside you. */
  met = false;

  private raze(h: Hall): void {
    this.halls.splice(this.halls.indexOf(h), 1);
    if (this.drawing?.hall === h) this.drawing.hall = null;
  }

  /** The house of your own with something still to put up, nearest to somebody. */
  open(x: number, z: number, reach = 60): Hall | null {
    return this.halls.filter((h) => h.marks.length && Math.hypot(h.x - x, h.z - z) < reach).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0] ?? null;
  }

  /** Where rope is twisted and wood is stacked now. */
  get yard(): HomeState | null {
    return this.current ?? (this.drawing?.hall?.built ? this.drawing.hall : null) ?? this.open(this.spot.x, this.spot.z);
  }

  /** What is still wanted for what is marked out, and what you have: for the row of pieces. */
  get bill(): { wood: number; rope: number } | null {
    const h = this.drawing?.hall;
    if (!h?.marks.length) return null;
    const { need } = h;
    return { wood: Math.max(0, need.wood - Math.min(this.stores.cane, need.light) - this.stores.wood), rope: Math.max(0, need.rope - this.stores.rope) };
  }

  /** Takes the seedlings out, or puts them away again. */
  seed(): void {
    if (this.planting) {
      this.planting = null;
      return;
    }
    const kind = TREE_KINDS.find((k) => this.grove.seedlings[k] > 0);
    if (!kind) return this.say(this.axe ? 'You have no seedlings. Two stand at the foot of every tree you fell, and come up with its logs.' : 'You have no seedlings. Every tree that is felled leaves two, and for that you need an axe.');
    this.pegging = this.drawing = null;
    this.angling.away();
    this.row.length = this.yours = 0;
    this.sincePlant = 1e6;
    this.planting = { kind, x: 0, z: 0, why: '' };
    this.once('planting', 'Look where the tree should stand. Young trees want water, and room to grow.');
  }

  /** Carries the seedling along in front of you. */
  aimSeedling(x: number, z: number, yaw: number): void {
    const { planting: p, plot } = this;
    if (!p || !plot) return;
    [p.x, p.z] = [x - Math.sin(yaw) * 2.3, z - Math.cos(yaw) * 2.3];
    p.why = this.grove.refuses(p.x, p.z, plot, this.all, p.kind);
  }

  /** Puts a seedling in the ground. True if there was one. */
  plant(kind: TreeKind, x: number, z: number): boolean {
    const t = this.plot && this.grove.plant(kind, x, this.plot.height(x, z), z);
    if (!t) return false;
    this.row.push({ x, z });
    this.farm.noises.push({ noise: 'dig', x, z });
    const { planting: p, grove } = this;
    if (p && grove.seedlings[p.kind] < 1) {
      const next = TREE_KINDS.find((k) => grove.seedlings[k] > 0);
      if (next) p.kind = next;
      else this.planting = null;
    }
    return true;
  }

  /** Where a companion would set the next tree: in line with the last two, or beside the last. */
  beside(you: { x: number; z: number }): { x: number; z: number } | null {
    const { row, plot } = this;
    const last = row.at(-1);
    if (!this.planting || !plot || !last) return null;
    const before = row.at(-2);
    const ahead = before ? Math.atan2(last.z - before.z, last.x - before.x) : Math.atan2(last.z - you.z, last.x - you.x) + Math.PI / 2;
    for (const far of [3.4, 4.6]) for (const turn of [0, Math.PI, 1.57, -1.57, 0.8, -0.8, 2.36, -2.36]) {
      const [x, z] = [last.x + Math.cos(ahead + turn) * far, last.z + Math.sin(ahead + turn) * far];
      const d = Math.hypot(x - you.x, z - you.z);
      // Not where you stand, nor where you are about to plant.
      if (d < 2 || d > 18 || Math.hypot(x - this.planting.x, z - this.planting.z) < 2.8) continue;
      if (!this.grove.refuses(x, z, plot, this.all, this.planting.kind)) return { x, z };
    }
    return null;
  }

  /** While you hold a seedling your hands do nothing else. */
  get seedDeed(): Deed | null {
    const { planting: p, grove } = this;
    if (!p) return null;
    const kinds = TREE_KINDS.filter((k) => grove.seedlings[k] > 0);
    const next = kinds[(kinds.indexOf(p.kind) + 1) % kinds.length]!;
    const keys = `(${next === p.kind ? '' : `Q: ${TREES[next].name}, `}T puts ${grove.count > 1 ? 'them' : 'it'} away)`;
    return {
      id: `plant-${this.set}`, x: p.x, y: NaN, z: p.z, near: 9, mute: p.why !== null, hold: p.why === null,
      label: p.why !== null ? `No tree here. ${p.why}  ${keys}` : `Hold to plant ${aTree(p.kind)}, ${grove.seedlings[p.kind]} left  ${keys}`,
      ...(next !== p.kind && { turn: () => void (p.kind = next) }),
      act: (dt) => {
        if (p.why !== null || !this.labour(`plant-${this.set}`, dt, 0.9, 'hands')) return;
        this.plant(p.kind, p.x, p.z);
        this.sincePlant = 0;
        this.yours++;
        this.set++;
        this.once('planted', 'Well set. Water it once a day and it grows up in a day or two. Left dry it takes twice as long, and rain does the work for you.');
      },
    };
  }

  private youngDeed(t: Planted): Deed {
    const base = { id: `young-${t.id}-${t.wet > 0}`, x: t.x, y: t.y + 0.5, z: t.z, near: 2.5, hold: true };
    if (t.wet <= 0) {
      return {
        ...base, label: `Hold to water the young ${TREES[t.kind].name}`,
        act: (dt) => {
          if (!this.labour(base.id, dt, 0.8, 'can')) return;
          this.grove.water(t);
          this.farm.noises.push({ noise: 'splash', x: t.x, z: t.z });
        },
      };
    }
    return {
      ...base, faint: true, aim: 0.9, label: `Hold to dig up the young ${TREES[t.kind].name}  (tall in about ${Math.max(1, Math.round(Grove.left(t)))} hours)`,
      act: (dt) => {
        if (!this.labour(base.id, dt, 1.4, 'hands')) return;
        this.grove.lift(t);
        this.farm.noises.push({ noise: 'pluck', x: t.x, z: t.z });
      },
    };
  }

  /** Young trees that want water, for a companion. What you stand beside is left to you, and what you have walked away from can wait. */
  thirsty(at: { x: number; z: number }, you: { x: number; z: number }): Task[] {
    return this.grove.young(at.x, at.z, 45).filter((t) => {
      const d = Math.hypot(t.x - you.x, t.z - you.z);
      return t.wet <= 0 && d > 2.6 && d < 18;
    }).map((t) => ({
      id: `young-${t.id}`, x: t.x, z: t.z, how: 'water', seconds: 1.4, says: 'water',
      do: () => {
        if (t.wet > 0 || !this.grove.trees.includes(t)) return false;
        this.grove.water(t);
        this.farm.noises.push({ noise: 'splash', x: t.x, z: t.z });
        return true;
      },
    }));
  }

  /** Forgets a plot on which nothing stands. */
  private drop(h: HomeState): void {
    const list = h.kind ? this.works : this.homes;
    list.splice(list.indexOf(h), 1);
    this.woods.changes++;
  }

  /** Carries the pegs along in front of you. */
  aimPegs(x: number, z: number, yaw: number): void {
    this.spot = { x, z };
    if (!this.pegging || !this.plot) {
      this.site = null;
      return;
    }
    const out = plan(this.pegging).d + 3.8;
    const others = this.all.filter((h) => h.built > 0 || h.kind === 'hall');
    this.site = survey(this.plot, x - Math.sin(yaw) * out, z - Math.cos(yaw) * out, yaw + this.pegging.spin, others, this.pegging.kind);
  }

  /** What the next piece needs and you lack, in words, or null if it can go up now. */
  lacks(h: HomeState): string | null {
    const p = plan(h).pieces[h.built];
    if (!p) return null;
    const { rope } = this.stores;
    const wood = this.timber(p);
    if (wood >= p.wood && rope >= p.rope) return null;
    const list = [wood < p.wood && `${p.wood} wood${p.light ? ' or bamboo' : ''}`, rope < p.rope && `${p.rope} rope`].filter(Boolean).join(' and ');
    return `${p.name[0]!.toUpperCase()}${p.name.slice(1)}: ${list} needed, you have ${wood < p.wood ? wood : ''}${wood < p.wood && rope < p.rope ? ' and ' : ''}${rope < p.rope ? rope : ''}`;
  }

  /** What there is for a piece: wood, and bamboo where that will do. */
  private timber(p: { light?: boolean }): number {
    return this.stores.wood + (p.light ? this.stores.cane : 0);
  }

  /** Uses bamboo first, where it will do. */
  private spend(n: number, light: boolean | undefined): number {
    const cane = light ? Math.min(this.stores.cane, n) : 0;
    this.stores.cane -= cane;
    this.stores.wood -= n - cane;
    return cane;
  }

  /** Works on a house for a while. True when a piece goes up. */
  build(h: HomeState, dt: number): boolean {
    const piece = plan(h).pieces[h.built];
    if (!piece || this.lacks(h)) return false;
    const before = this.toil.get(h) ?? 0;
    const now = before + dt;
    this.toil.set(h, now);
    const spot = outward(h, piece.at[0], piece.at[2]);
    if (Math.floor(now / 0.43) > Math.floor(before / 0.43)) this.woods.noises.push({ noise: 'knock', ...spot });
    if (now < TOIL) return false;
    this.toil.set(h, 0);
    this.spend(piece.wood, piece.light);
    this.stores.rope -= piece.rope;
    h.built++;
    if (h.built === 1) this.woods.clear(h.x, h.z, Math.hypot(plan(h).w, plan(h).d) + 0.6);
    if (h.built === whole(h)) {
      this.tell.push({ text: plan(h).done, good: true, mended: true });
      if (floats(h.kind)) this.launch(h, h.kind);
      this.farm.changes++;
      this.farm.leave();
    } else if (h.kind) return true;
    else if (h.built === 1) this.say('The first beams lie level. The floor comes next.');
    else if (h.built === HAS.roof) this.say('It has a roof. Rain can come now.', true);
    return true;
  }

  /** Off the blocks: the plot is empty again, and whoever keeps the boats has one more. */
  private launch(h: HomeState, kind: BuiltBoat): void {
    // Her bow points away from the way in.
    this.launched.push({ kind, x: h.x, z: h.z, turn: Math.atan2(-Math.cos(h.turn), -Math.sin(h.turn)) });
    this.works.splice(this.works.indexOf(h), 1);
    this.toil.delete(h);
    // Nothing solid stays behind.
    h.built = 0;
    this.woods.changes++;
  }

  private say(text: string, good = false): void {
    this.tell.push({ text, good });
  }

  /** Something worth saying the first time only. */
  private once(key: string, text: string): void {
    if (this.told.has(key)) return;
    this.told.add(key);
    this.say(text);
  }

  gain(what: keyof Stores, n: number): void {
    this.stores[what] = Math.min(9999, this.stores[what] + n);
  }

  step(dt: number, hours: number, who: readonly { x: number; y: number; z: number }[], sky: { rain: number; night: number } = { rain: 0, night: 0 }): void {
    this.hours = hours;
    this.farm.step(dt, hours, sky.rain, sky.night, who);
    this.grove.step(hours, sky.rain);
    this.sincePlant += dt;
    this.lately = Math.max(0, this.lately - dt);
    this.sincePicked += dt;
    // Somebody who comes back to a finished house hears what can come next.
    if (!this.works.length && !this.current && this.dwellings.length && (this.rested += dt) > 14) {
      const boats = this.afloat('skiff') || this.afloat('cutter') ? '' : ', or a boat on a beach';
      this.once('next', `There is more to build now. Press B to peg out a garden, a hen yard, a field or a cow paddock near your house${boats}.${this.angling.rods ? '' : ' Two logs and a rope make fishing rods at a rope post.'}`);
    }
    this.lights.step(dt, sky.night);
    const made = this.halls.reduce((n, h) => n + h.changes, this.woods.changes + this.homes.length + this.halls.length * 7);
    if (made !== this.made) {
      this.made = made;
      const { lights } = this;
      lights.candles = this.halls.flatMap((h) => h.tables.map((t) => ({ ...t, lit: lights.candles.find((c) => c.x === t.x && c.z === t.z && c.y === t.y)?.lit ?? 0 })));
      this.lights.check();
    }
    if (!this.work.fresh) {
      this.work.id = '';
      this.busy = null;
    }
    this.work.fresh = false;
    this.woods.step(dt, hours, who);
  }

  /** Counts time spent on one thing. True each time enough has been spent. */
  private labour(id: string, dt: number, seconds: number, tool: 'axe' | 'hands' | 'can'): boolean {
    const { work } = this;
    if (work.id !== id) Object.assign(work, { id, done: 0 });
    work.done += dt;
    work.fresh = true;
    this.busy = { with: tool, phase: (work.done / seconds) % 1 };
    if (work.done < seconds) return false;
    work.done = 0;
    return true;
  }

  /** While you hold the pegs, setting them down is all that your hands can do. */
  get pegDeed(): Deed | null {
    const { site, pegging } = this;
    if (!pegging || !site) return null;
    const { name } = PLANS[pegging.kind];
    const next = this.following;
    const keys = `(Q turns, B ${next ? `goes on to a ${PLANS[next].name}` : 'puts the pegs away'})`;
    return {
      id: 'peg', x: site.x, y: site.y, z: site.z, near: 9, mute: site.why !== null,
      label: site.why ? `No ${name} here. ${site.why}  ${keys}` : `Peg out a ${name} here  ${keys}`,
      act: () => {
        if (site.why) return;
        // Pegs that were only pegs move here.
        const old = this.current;
        if (old) this.drop(old);
        const h: HomeState = { x: site.x, z: site.z, y: site.y, turn: site.turn, built: 0, ...(pegging.kind === 'house' ? {} : { kind: pegging.kind }) };
        this.found(h);
        this.pegging = this.site = null;
        this.woods.changes++;
        this.woods.noises.push({ noise: 'knock', x: h.x, z: h.z });
        const first = plan(h).pieces[0]!;
        this.say(`Pegged out. The ${first.name} come${/s$| and /.test(first.name) ? '' : 's'} first${this.timber(first) >= first.wood ? '' : `, and take${/s$| and /.test(first.name) ? '' : 's'} ${first.wood} logs`}. Rope can be twisted at the post here.`);
      },
    };
  }

  /** In a house of your own: whatever is marked out, and the beds. */
  private hallDeeds(list: Deed[], h: Hall, x: number, z: number, y: number): void {
    const p = h.marks.length ? h.next(x, z, (q) => h.storey(y) < q.l - 1 || h.ground(q, this.all) !== null) : null;
    if (p) {
      const m = h.middle(p);
      const lack = this.short(p.bit);
      const label = lack ? `The ${SORTS[p.bit].name} needs ${lack}` : `Hold to put up the ${SORTS[p.bit].name}  (${this.price(p.bit)})`;
      const work = {
        id: 'raise', near: 6.4, tall: 6, hold: !lack, label,
        act: (dt: number) => {
          if (lack) return this.say('Fell trees for logs, and twist rope from vines at a rope post. Press H to change what you have drawn.');
          if (this.labour(`raise ${p.bit} ${p.l} ${p.i} ${p.j} ${p.d}`, dt, 0.7, 'hands')) this.finish(h, p);
          this.busy = { with: 'hammer', phase: (this.work.done / 0.43) % 1 };
        },
      };
      const w = outward(h.at, m.x, m.z);
      list.push({ ...work, ...w, y: h.y + m.y }, { ...work, ...w, y: h.y + m.y, last: true, near: 9 });
    }
    this.beds(list, h, x, z, y);
  }

  private beds(list: Deed[], h: HomeState, x: number, z: number, y = h.y): void {
    const night = this.hours % 24 > 17 || this.hours % 24 < 6;
    comforts(h).beds.forEach((b, n) => {
      if (Math.hypot(b.x - x, b.z - z) > 3.4 || Math.abs(b.y - y) > 1.2) return;
      const at = outward(b, h.kind ? 0 : 0.4, 0.1);
      const wall = h instanceof Hall && h.parts({ x, y, z }, b);
      if (wall) return;
      list.push({
        id: `bed${n || ''}`, ...at, y: b.y + 0.6, near: 2.4, aim: 0.82, label: night ? 'Sleep until morning' : 'Rest until the evening',
        act: () => {
          const day = Math.floor(this.hours / 24) * 24;
          this.wake = night ? (this.hours % 24 > 17 ? day + 24 : day) + 6.5 : day + 18.5;
          this.berth = b;
        },
      });
    });
  }
  /** The bed that somebody lies down in. */
  berth: { x: number; y: number; z: number; turn: number } | null = null;

  private homeDeeds(list: Deed[], h: HomeState, x: number, z: number): void {
    if (h.built < whole(h)) {
      const { w: W, d: D, pieces, post: place } = plan(h);
      const piece = pieces[h.built]!;
      const lack = this.lacks(h);
      const cost = [piece.wood && `${piece.wood} wood${piece.light ? ' or bamboo' : ''}`, piece.rope && `${piece.rope} rope`].filter(Boolean).join(', ');
      const work = {
        id: 'build', near: 6.4, tall: 6, hold: !lack,
        label: lack ?? `Hold to ${piece.id === 'soil' ? 'dig the soil over' : `put up the ${piece.name}  (${cost})`}`,
        act: (dt: number) => {
          if (lack) return this.say(piece.wood > this.timber(piece) ? `More logs are needed. Fell a tree, and pick up what it leaves.${piece.light ? ' Bamboo does as well here.' : ''}` : 'The frame is lashed with rope. Pull down flowering vines, and twist them at the post.');
          this.build(h, dt);
          this.busy = { with: 'hammer', phase: ((this.toil.get(h) ?? 0) / 0.43) % 1 };
          this.work.fresh = true;
        },
      };
      list.push({ ...work, ...outward(h, piece.at[0], piece.at[2]), y: h.y + piece.at[1] });
      // Looking at any part of the house will do, when there is nothing else to look at.
      for (const [a, y, b] of [[0, 1.1, 0], [-W, 1.1, 0], [W, 1.1, 0], [0, 1.1, D], [0, 1.1, -D]] as const) {
        list.push({ ...work, last: true, ...outward(h, a, b), y: h.y + y });
      }
      const post = outward(h, place.x, place.z);
      this.ropePost(list, 'site', post.x, post.z);
      return;
    }
    if (h.kind || !within(h, x, z, -0.1)) return;
    this.beds(list, h, x, z);
  }

  /** What can be done from here. */
  deeds(x: number, z: number, y = NaN): Deed[] {
    const list: Deed[] = [];
    for (const h of [...this.homes, ...this.works]) if (Math.hypot(h.x - x, h.z - z) < 11) this.homeDeeds(list, h, x, z);
    for (const h of this.halls) if (within(h, x, z, 6) || Math.hypot(h.x - x, h.z - z) < 8) this.hallDeeds(list, h, x, z, Number.isNaN(y) ? h.y : y);
    const { yard } = this;
    if (yard instanceof Hall) {
      const post = outward(yard, yard.lot.post.x, yard.lot.post.z);
      this.ropePost(list, 'site', post.x, post.z);
    }
    list.push(...this.farm.deeds(x, z, y), ...(Number.isNaN(y) ? [] : this.lights.deeds(x, z, y)));
    const { woods, stores } = this;
    if (!this.axe) {
      list.push({
        id: 'axe', x: BLOCK.x, y: NaN, z: BLOCK.z, near: 3.2, aim: 0.68, label: 'Take the axe',
        act: () => {
          this.axe = true;
          this.say('A good axe, and still sharp. The nearest trees stand in the little wood north-east of the bay.');
        },
      });
    }
    woods.near(x, z, 3.6, (t) => this.treeDeeds(list, t, x, z));
    for (const p of woods.piles) {
      if (Math.hypot(p.x - x, p.z - z) > 4.2) continue;
      list.push({
        id: `logs-${p.x.toFixed(1)},${p.z.toFixed(1)}`, x: p.x, y: NaN, z: p.z, near: 4, tall: 5, label: `Pick up ${p.logs} ${p.of === 'cane' ? 'bamboo canes' : p.of === 'vine' ? 'lengths of fibre' : 'logs'}${p.shoots ? ` and ${SHOOTS} ${seedlingOf(p.shoots)} seedlings` : ''}`,
        act: () => this.lift(p),
      });
    }
    for (const t of this.grove.young(x, z, 3)) list.push(this.youngDeed(t));
    this.ropePost(list, 'block', BLOCK.post.x, BLOCK.post.z);
    if (stores.vine >= VINES_A_ROPE) this.told.delete('no vine');
    return list;
  }

  /** Picks up what a felled tree left. */
  lift(p: Pile): number {
    const n = this.woods.take(p);
    if (!n) return 0;
    this.gain(p.of ?? 'wood', n);
    if (p.of === 'cane') this.once('cane', 'Bamboo, light and strong. It does as well as wood for fences, rafters, roofs and fishing rods, and it grows back in half a day.');
    if (p.of === 'vine') this.once('fibre', `This stem is all long fibre, and twists into rope like vine does. ${ROPE_WORDS.slice(ROPE_WORDS.indexOf('Two of them'))}`);
    return n;
  }

  /** Takes the fruit off a tree. The first of it is eaten on the spot. */
  gather(t: Tree, yours: boolean): boolean {
    const f = this.woods.fruit(t);
    if (!f) return false;
    this.farm.gain(f.what, this.woods.pick(t, this.hours));
    if (f.what === 'coconut') {
      this.stores.vine = Math.min(9999, this.stores.vine + 1);
      if (yours) this.once('coconut', 'Three coconuts, and a length of fibre out of their husks that twists into rope like vine does. You drink one on the spot, and feel quick on your feet.');
    } else if (yours) this.once(f.what, f.what === 'banana' ? 'Bananas, warm from the sun. You eat one on the spot, and feel quick on your feet. There is more fruit tomorrow.' : 'Mangoes, heavy and sweet. You eat one on the spot, and feel quick on your feet. There is more fruit tomorrow.');
    if (yours) {
      this.farm.snack();
      this.sincePicked = 0;
    }
    return true;
  }

  private sincePicked = 1e6;

  /** Fruit for a companion to pick while you do: near you, but not beside you. */
  ripe(you: { x: number; z: number }): Task[] {
    const list: Task[] = [];
    if (this.sincePicked < 30) this.woods.near(you.x, you.z, 14, (t, d) => {
      if (d > 3.5 && this.woods.fruit(t)) list.push({ id: `fruit-${t.id}`, x: t.x, z: t.z, how: 'lift', seconds: 1.5, says: 'pick', do: () => this.gather(t, false) });
    });
    return list;
  }

  private treeDeeds(list: Deed[], t: Tree, x: number, z: number): void {
    const { woods } = this;
    if (!woods.stands(t)) return;
    const { name, gives } = TREES[t.kind];
    const fruit = woods.fruit(t);
    if (fruit) {
      // Like the vines: at eye level the fruit, and below it the trunk.
      list.push({
        id: `fruit-${t.id}`, x: t.x, y: t.y + 2.1, z: t.z, near: 2.7, tall: 5, hold: true,
        label: `Hold to ${t.kind === 'palm' ? 'knock down' : 'pick'} ${counted(fruit.what, fruit.n)}`,
        act: (dt) => {
          if (this.labour(`fruit-${t.id}`, dt, STRIP, 'hands')) this.gather(t, true);
        },
      });
    }
    if (woods.hangs(t)) {
      // The vine is offered at eye level and the trunk below it, so a glance down swings the axe.
      list.push({
        id: `vine-${t.id}`, x: t.x, y: t.y + 2.1, z: t.z, near: 2.5, tall: 5, hold: true, label: 'Hold to pull down the vine',
        act: (dt) => {
          if (!this.labour(`vine-${t.id}`, dt, STRIP, 'hands')) return;
          this.gain('vine', woods.strip(t, this.hours));
          this.once('vine', ROPE_WORDS);
        },
      });
    }
    if (!this.axe) {
      if (fruit) return;
      list.push({
        id: `trunk-${t.id}`, x: t.x, y: t.y + 1.1, z: t.z, near: 1.7, tall: 5, label: 'Look at the tree',
        act: () => this.say(`${gives === 'cane' ? 'Strong, light canes, but they want' : gives === 'vine' ? 'A stem full of long fibre, but it wants' : 'Good timber, but it wants'} an axe. One was left in a chopping block on the beach at Landing Bay.`),
      });
      return;
    }
    list.push({
      id: `fell-${t.id}`, x: t.x, y: t.y + (woods.hangs(t) || fruit ? 0.7 : 1.3), z: t.z, near: 2.5, tall: 5, hold: true, label: `Hold to ${gives === 'wood' ? 'fell' : 'cut down'} the ${name}`,
      act: (dt) => {
        const { strokes } = TIMBER[t.kind];
        this.labour(`fell-${t.id}`, dt, 1e9, 'axe');
        const vine = woods.hangs(t);
        const had = woods.fruit(t);
        const down = woods.chop(t, dt, { x, z }, this.hours);
        this.busy = { with: 'axe', phase: (woods.cutThrough(t) * strokes) % 1 };
        if (!down) return;
        // Its fruit is not lost.
        if (had) this.farm.gain(had.what, had.n);
        if (vine) {
          this.gain('vine', VINES);
          this.once('vine', `The vine comes down with it. ${ROPE_WORDS}`);
        } else if (gives === 'wood') this.once('fell', 'It creaks, leans and goes. The logs are yours to pick up.');
      },
    });
  }

  /** Q at a rope post has picked the rods. */
  private rodsNext = false;

  /** A post to twist rope on. */
  private ropePost(list: Deed[], id: string, x: number, z: number): void {
    const y = (this.plot?.height(x, z) ?? NaN) + 0.9;
    const { stores } = this;
    const enough = stores.vine >= VINES_A_ROPE;
    const { angling } = this;
    const rods = !angling.rods && this.timber({ light: true }) >= ROD.wood && stores.rope >= ROD.rope;
    const turn = rods && enough ? { turn: () => void (this.rodsNext = !this.rodsNext) } : {};
    if (rods && (this.rodsNext || !enough)) {
      list.push({
        id: `rods-${id}`, x, y, z, near: 3, hold: true, ...turn, label: `Hold to make two fishing rods  (${ROD.wood} wood or bamboo, ${ROD.rope} rope)${enough ? '  (Q: twist rope)' : ''}`,
        act: (dt) => {
          if (!this.labour(`rods-${id}`, dt, TWIST * 1.6, 'hands')) return;
          this.spend(ROD.wood, true);
          this.gain('rope', -ROD.rope);
          angling.rods = true;
          this.woods.noises.push({ noise: 'twist', x, z });
          this.say('Two fishing rods, one for each of you. Press F by any open water to take yours out, and F again to put it away.', true);
        },
      });
      return;
    }
    list.push({
      id: `rope-${id}`, x, y, z, near: 3, hold: enough, ...turn, label: enough ? `Hold to twist rope  (${stores.vine} vine${stores.rope ? `, ${stores.rope} rope` : ''})${rods ? '  (Q: fishing rods)' : ''}` : 'Look at the rope post',
      act: (dt) => {
        if (!enough) {
          this.say(`Rope is twisted here, from two lengths of vine. ${stores.vine === 1 ? 'You have one.' : 'Vines with yellow flowers climb many of the oaks and some of the pines.'}`);
          return;
        }
        if (!this.labour(`rope-${id}`, dt, TWIST, 'hands')) return;
        this.stores.vine -= VINES_A_ROPE;
        this.gain('rope', 1);
        this.woods.noises.push({ noise: 'twist', x, z });
        this.once('rope', 'A rope, and a strong one. Lashings of it hold a house frame together, and with two logs it also makes a pair of fishing rods.');
      },
    });
  }

  /** Lines for the journal. */
  get aims(): string[] {
    if (!this.axe) return ['An axe stands in a chopping block on the beach at Landing Bay. With wood and rope you could build a house of your own on Skerrow, wherever you like.'];
    const { vine, rope } = this.stores;
    const h = this.current;
    const list: string[] = [];
    const drawn = this.halls.filter((q) => q.marks.length);
    if (drawn.length) {
      const need = drawn.reduce((t, q) => ({ wood: t.wood + q.need.wood, rope: t.rope + q.need.rope, n: t.n + q.marks.length }), { wood: 0, rope: 0, n: 0 });
      list.push(`${need.n} ${need.n === 1 ? 'piece' : 'pieces'} of your own house ${need.n === 1 ? 'is' : 'are'} marked out and still to put up. That takes ${[need.wood && `${need.wood} wood`, need.rope && `${need.rope} rope`].filter(Boolean).join(' and ')}.`);
    }
    if (h) {
      const { pieces, name } = plan(h);
      const p = pieces[h.built]!;
      const left = pieces.slice(h.built).reduce((sum, q) => ({ wood: sum.wood + q.wood, rope: sum.rope + q.rope }), { wood: 0, rope: 0 });
      list.push(`Your ${name}: the ${p.name} come${/s$| and /.test(p.name) ? '' : 's'} next. All that is left to build takes ${left.wood} wood${left.rope ? ` and ${left.rope} rope` : ''}.${pieces.slice(h.built).some((q) => q.light) ? ' Bamboo does as well for posts, rails and roofs.' : ''}`);
      if (left.rope > rope && vine < VINES_A_ROPE) list.push('Vines with yellow flowers climb many of the oaks and some of the pines. Two lengths twist into a rope at the post by the pegs or by the chopping block.');
    } else if (!this.homes.length && !this.halls.length) {
      list.push('You have an axe. Press B to peg out a house on level ground, or H to draw one of your own. Most trees give logs, and vines with yellow flowers twist into rope. The nearest trees stand in the little wood north-east of the bay.');
    } else if (this.dwellings.length) {
      const none = this.offers.filter((k) => k !== 'house' && !floats(k) && this.many(k) === 0).map((k) => `a ${PLANS[k].name}`);
      list.push(`Your house stands, and the bed in it has room for two, to sleep through a night or a storm. Press H to build on to it, or to draw another as big as you like.${none.length ? ` Press B to peg out ${none.length > 1 ? `${none.slice(0, -1).join(', ')} or ${none.at(-1)}` : none[0]}.` : ''}`);
    }
    if (!h && this.dwellings.length && !this.afloat('skiff') && !this.afloat('cutter')) list.push('A boat can be built too. Stand on a beach and look for a level spot. Press B to peg out a rowing boat or a cutter.');
    if (!(['coconut', 'banana', 'mango'] as const).some((f) => this.told.has(f))) list.push('Coconut palms lean over the beaches. Bamboo, bananas and mangoes stand a short walk east of Landing Bay.');
    if (!this.angling.rods) list.push(`Two logs or canes and a rope make a pair of fishing rods at any rope post.`);
    const { grove } = this;
    const young = grove.trees.filter((t) => t.grown < 1);
    if (grove.count) list.push(`You carry ${grove.count === 1 ? 'a seedling' : `${grove.count} seedlings`}. Press T on open ground to plant ${grove.count === 1 ? 'it' : 'them'}.`);
    if (young.length) {
      const dry = young.filter((t) => t.wet <= 0).length;
      list.push(`${young.length === 1 ? 'A tree you planted is' : `${young.length} trees you planted are`} growing${dry ? `, and ${dry === young.length ? (dry === 1 ? 'it wants' : 'all want') : dry === 1 ? 'one wants' : `${dry} want`} water` : ''}.`);
    }
    list.push(...this.farm.aims, ...this.angling.aims);
    return list;
  }

}
