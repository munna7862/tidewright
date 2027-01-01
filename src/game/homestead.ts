import { BLOCK } from '../world/layout.ts';
import { Angling, newAngling, ROD, type AnglingState } from './angling.ts';
import { Farm, newFarm, type FarmState } from './farm.ts';
import type { BuiltBoat } from './boat.ts';
import { DONE, fenceShape, floats, HAS, homeSolids, HOUSE, KINDS, outward, plan, PLANS, survey, TOIL, whole, within, type HomeState, type Kind, type Plot, type Site } from './homes.ts';
import type { Scatter, Solids } from '../world/scatter.ts';
import type { Deed, Told } from './story.ts';
import { newWoods, TIMBER, VINES, Woods, type Tree, type WoodsState } from './woods.ts';

/** What has been gathered. */
export interface Stores { wood: number; vine: number; rope: number }

export interface HomesteadState {
  /** You have taken the axe out of its block. */
  axe: boolean;
  stores: Stores;
  woods: WoodsState;
  homes: HomeState[];
  /** Gardens, yards and whatever else is pegged out. */
  works: HomeState[];
  farm: FarmState;
  angling?: AnglingState;
  /** Advice that has been given once. */
  told?: readonly string[];
}

export const newHomestead = (): HomesteadState => ({ axe: false, stores: { wood: 0, vine: 0, rope: 0 }, woods: newWoods(), homes: [], works: [], farm: newFarm(), angling: newAngling(), told: [] });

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

/** Timber, vines and rope, and everything that is made with them. */
export class Homestead {
  axe: boolean;
  readonly stores: Stores;
  readonly woods: Woods;
  readonly tell: Told[] = [];
  readonly homes: HomeState[] = [];
  readonly works: HomeState[] = [];
  readonly farm: Farm;
  readonly angling: Angling;
  /** You are looking for a place to build: what for, and which way it is turned from facing you. */
  pegging: { spin: number; kind: Kind; /** What B showed first. */ first: Kind } | null = null;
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
  /** Seconds since the stores last changed. */
  quiet = 1e6;
  /** What your hands are doing, for the picture: the tool, and how far through a stroke they are. */
  busy: { with: 'axe' | 'hands' | 'hammer' | 'can'; phase: number } | null = null;
  private hours = 0;
  /** Seconds with a finished house and nothing else begun. */
  private rested = 0;
  /** Work done on whatever is held, which is forgotten when you let go. */
  private work = { id: '', done: 0, fresh: false };
  private told: Set<string>;
  private readonly solids: Solids;

  constructor(plants: Scatter, solids: Solids, state: HomesteadState = newHomestead()) {
    this.solids = solids;
    this.axe = state.axe;
    this.told = new Set(state.told);
    this.stores = { ...state.stores };
    this.woods = new Woods(plants, solids, state.woods);
    this.woods.taken = (x, z) => this.all.some((h) => within(h, x, z, 3.2));
    this.woods.covered = (x, z) => this.all.some((h) => h.built > 0 && within(h, x, z, 0.35));
    for (const h of [...state.homes, ...state.works]) this.found({ ...h });
    this.farm = new Farm({
      homes: this.homes, works: this.works, labour: (id, dt, seconds, tool) => this.labour(id, dt, seconds, tool), say: (t, good) => this.say(t, good), once: (k, t) => this.once(k, t),
    }, state.farm);
    this.angling = new Angling(state.angling);
    this.angling.take = (n) => this.farm.gain('fish', n);
  }

  get state(): HomesteadState {
    return { axe: this.axe, stores: { ...this.stores }, woods: this.woods.state, homes: this.homes.map((h) => ({ ...h })), works: this.works.map((h) => ({ ...h })), farm: this.farm.state, angling: this.angling.state, told: [...this.told] };
  }

  /** Tells it about the land. Until then no house can be begun. */
  survey(height: Plot['height'], path: Plot['path']): void {
    this.woods.ground = height;
    const { rocks } = this.woods;
    // Only a few rocks are ever near enough to matter, so those are kept at hand.
    const from = { x: Infinity, z: 0 };
    const near: [number, number, number][] = [];
    this.plot = {
      height, path,
      blocked: (x, z, room) => {
        let tree = false;
        this.woods.near(x, z, 1.2 + room, (t, d) => {
          if (this.woods.stands(t) && d < 0.5 * t.size + room) tree = true;
        });
        if (tree) return 'A tree is in the way. It could be felled';
        // Rocks and thorn trees come after the timber in the list of round things.
        if (Math.hypot(x - from.x, z - from.z) > 6) {
          [from.x, from.z] = [x, z];
          near.length = 0;
          for (let i = 0; i < rocks.length; i += 3) if (Math.hypot(rocks[i]! - x, rocks[i + 1]! - z) < rocks[i + 2]! + 8) near.push([rocks[i]!, rocks[i + 1]!, rocks[i + 2]!]);
        }
        return near.some(([a, b, r]) => Math.hypot(a - x, b - z) < r + room) ? 'A rock is in the way' : null;
      },
    };
  }

  /** Everything that has been pegged out. */
  get all(): HomeState[] {
    return [...this.homes, ...this.works];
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

  private many(kind: Kind): number {
    return (kind === 'house' ? this.homes : this.works).filter((h) => (h.kind ?? 'house') === kind && h.built > 0).length + (floats(kind) ? this.afloat(kind) : 0);
  }

  /** What can be pegged out now. The first house comes before everything that belongs beside one. */
  private get offers(): Kind[] {
    const open = KINDS.filter((k) => this.many(k) < PLANS[k].most);
    if (!this.homes.some((h) => h.built >= DONE)) return open.filter((k) => k === 'house');
    // On the beach boats come first, near it last, and elsewhere they are not thought of.
    const [boats, lots] = [open.filter(floats), open.filter((k) => !floats(k))];
    const all = this.beach === 'on' ? [...boats, ...lots] : this.beach === 'near' ? [...lots, ...boats] : lots;
    // Whatever you have none of yet comes before more of the same.
    return [...all.filter((k) => this.many(k) === 0), ...all.filter((k) => this.many(k) > 0)];
  }

  /** What B goes on to while the pegs are out, if anything. */
  get following(): Kind | undefined {
    const { offers, pegging } = this;
    if (!pegging) return undefined;
    // Round through all of them, until the one it began with would come again.
    const next = offers[(offers.indexOf(pegging.kind) + 1) % offers.length];
    return next === pegging.first ? undefined : next;
  }

  /** Takes out the pegs and string; pressed again it goes on to the next plan, and after the last it puts them away. */
  peg(): void {
    const { current } = this;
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
    const others = this.all.filter((h) => h.built > 0);
    this.site = survey(this.plot, x - Math.sin(yaw) * out, z - Math.cos(yaw) * out, yaw + this.pegging.spin, others, this.pegging.kind);
  }

  /** What the next piece needs and you lack, in words, or null if it can go up now. */
  lacks(h: HomeState): string | null {
    const p = plan(h).pieces[h.built];
    if (!p) return null;
    const { wood, rope } = this.stores;
    if (wood >= p.wood && rope >= p.rope) return null;
    const list = [wood < p.wood && `${p.wood} wood`, rope < p.rope && `${p.rope} rope`].filter(Boolean).join(' and ');
    return `${p.name[0]!.toUpperCase()}${p.name.slice(1)}: ${list} needed, you have ${wood < p.wood ? wood : ''}${wood < p.wood && rope < p.rope ? ' and ' : ''}${rope < p.rope ? rope : ''}`;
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
    this.stores.wood -= piece.wood;
    this.stores.rope -= piece.rope;
    this.quiet = 0;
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
    this.quiet = 0;
  }

  step(dt: number, hours: number, who: readonly { x: number; y: number; z: number }[], sky: { rain: number; night: number } = { rain: 0, night: 0 }): void {
    this.hours = hours;
    this.farm.step(dt, hours, sky.rain, sky.night, who);
    this.quiet += dt;
    // Somebody who comes back to a finished house hears what can come next.
    if (!this.works.length && !this.current && this.homes.length && (this.rested += dt) > 14) {
      const boats = this.afloat('skiff') || this.afloat('cutter') ? '' : ', or a boat on a beach';
      this.once('next', `There is more to build now. Press B to peg out a garden, a hen yard, a field or a cow paddock near your house${boats}.${this.angling.rods ? '' : ' Two logs and a rope make fishing rods at a rope post.'}`);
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
        this.say(`Pegged out. The ${first.name} come${/s$| and /.test(first.name) ? '' : 's'} first${this.stores.wood >= first.wood ? '' : `, and take${/s$| and /.test(first.name) ? '' : 's'} ${first.wood} logs`}. Rope can be twisted at the post here.`);
      },
    };
  }

  private homeDeeds(list: Deed[], h: HomeState, x: number, z: number): void {
    if (h.built < whole(h)) {
      const { w: W, d: D, pieces, post: place } = plan(h);
      const piece = pieces[h.built]!;
      const lack = this.lacks(h);
      const cost = [piece.wood && `${piece.wood} wood`, piece.rope && `${piece.rope} rope`].filter(Boolean).join(', ');
      const work = {
        id: 'build', near: 6.4, tall: 6, hold: !lack,
        label: lack ?? `Hold to ${piece.id === 'soil' ? 'dig the soil over' : `put up the ${piece.name}  (${cost})`}`,
        act: (dt: number) => {
          if (lack) return this.say(piece.wood > this.stores.wood ? 'More logs are needed. Fell a tree, and pick up what it leaves.' : 'The frame is lashed with rope. Pull down flowering vines, and twist them at the post.');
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
    const night = this.hours % 24 > 17 || this.hours % 24 < 6;
    list.push({
      id: 'bed', ...outward(h, HOUSE.bed.x + 0.4, HOUSE.bed.z + 0.4), y: h.y + 0.6, near: 2.4, aim: 0.82, label: night ? 'Sleep until morning' : 'Rest until the evening',
      act: () => {
        const day = Math.floor(this.hours / 24) * 24;
        this.wake = night ? (this.hours % 24 > 17 ? day + 24 : day) + 6.5 : day + 18.5;
      },
    });
  }

  /** What can be done from here. */
  deeds(x: number, z: number): Deed[] {
    const list: Deed[] = [];
    for (const h of this.all) if (Math.hypot(h.x - x, h.z - z) < 11) this.homeDeeds(list, h, x, z);
    list.push(...this.farm.deeds(x, z));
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
        id: `logs-${p.x.toFixed(1)},${p.z.toFixed(1)}`, x: p.x, y: NaN, z: p.z, near: 4, tall: 5, label: `Pick up ${p.logs} logs`,
        act: () => this.gain('wood', woods.take(p)),
      });
    }
    this.ropePost(list, 'block', BLOCK.post.x, BLOCK.post.z);
    if (stores.vine >= VINES_A_ROPE) this.told.delete('no vine');
    return list;
  }

  private treeDeeds(list: Deed[], t: Tree, x: number, z: number): void {
    const { woods } = this;
    if (!woods.stands(t)) return;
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
      list.push({
        id: `trunk-${t.id}`, x: t.x, y: t.y + 1.1, z: t.z, near: 1.7, tall: 5, label: 'Look at the tree',
        act: () => this.say('Good timber, but it wants an axe. One was left in a chopping block on the beach at Landing Bay.'),
      });
      return;
    }
    list.push({
      id: `fell-${t.id}`, x: t.x, y: t.y + (woods.hangs(t) ? 0.7 : 1.3), z: t.z, near: 2.5, tall: 5, hold: true, label: `Hold to fell the ${t.kind}`,
      act: (dt) => {
        const { strokes } = TIMBER[t.kind];
        this.labour(`fell-${t.id}`, dt, 1e9, 'axe');
        const vine = woods.hangs(t);
        const down = woods.chop(t, dt, { x, z }, this.hours);
        this.busy = { with: 'axe', phase: (woods.cutThrough(t) * strokes) % 1 };
        if (!down) return;
        if (vine) {
          this.gain('vine', VINES);
          this.once('vine', `The vine comes down with it. ${ROPE_WORDS}`);
        } else this.once('fell', 'It creaks, leans and goes. The logs are yours to pick up.');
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
    const rods = !angling.rods && stores.wood >= ROD.wood && stores.rope >= ROD.rope;
    const turn = rods && enough ? { turn: () => void (this.rodsNext = !this.rodsNext) } : {};
    if (rods && (this.rodsNext || !enough)) {
      list.push({
        id: `rods-${id}`, x, y, z, near: 3, hold: true, ...turn, label: `Hold to make two fishing rods  (${ROD.wood} wood, ${ROD.rope} rope)${enough ? '  (Q: twist rope)' : ''}`,
        act: (dt) => {
          if (!this.labour(`rods-${id}`, dt, TWIST * 1.6, 'hands')) return;
          this.stores.wood -= ROD.wood;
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
    if (h) {
      const { pieces, name } = plan(h);
      const p = pieces[h.built]!;
      const left = pieces.slice(h.built).reduce((sum, q) => ({ wood: sum.wood + q.wood, rope: sum.rope + q.rope }), { wood: 0, rope: 0 });
      list.push(`Your ${name}: the ${p.name} come${/s$| and /.test(p.name) ? '' : 's'} next. All that is left to build takes ${left.wood} wood${left.rope ? ` and ${left.rope} rope` : ''}.`);
      if (left.rope > rope && vine < VINES_A_ROPE) list.push('Vines with yellow flowers climb many of the oaks and some of the pines. Two lengths twist into a rope at the post by the pegs or by the chopping block.');
    } else if (this.homes.length === 0) {
      list.push('You have an axe. Press B to peg out a house on level ground. Oaks, pines and birches give logs, and vines with yellow flowers twist into rope. The nearest trees stand in the little wood north-east of the bay.');
    } else {
      const none = this.offers.filter((k) => k !== 'house' && !floats(k) && this.many(k) === 0).map((k) => `a ${PLANS[k].name}`);
      list.push(`Your house stands, and the bed in it has room for two, to sleep through a night or a storm.${none.length ? ` Press B to peg out ${none.length > 1 ? `${none.slice(0, -1).join(', ')} or ${none.at(-1)}` : none[0]}.` : ''}`);
    }
    if (!h && this.homes.length && !this.afloat('skiff') && !this.afloat('cutter')) list.push('A boat can be built too. Stand on a beach and look for a level spot. Press B to peg out a rowing boat or a cutter.');
    if (!this.angling.rods) list.push(`Two logs and a rope make a pair of fishing rods at any rope post.`);
    list.push(...this.farm.aims, ...this.angling.aims);
    return list;
  }

  /** The stores in a few words, or nothing. */
  get tally(): string {
    const { wood, vine, rope } = this.stores;
    const list = ([['Wood', wood], ['Vine', vine], ['Rope', rope]] as const).filter(([, n]) => n > 0).map(([name, n]) => `${name} ${n}`).join('   ');
    // What you gathered last is what you want to see.
    return this.farm.quiet < this.quiet ? this.farm.tally : list;
  }
}
