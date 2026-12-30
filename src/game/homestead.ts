import { BLOCK } from '../world/layout.ts';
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
}

export const newHomestead = (): HomesteadState => ({ axe: false, stores: { wood: 0, vine: 0, rope: 0 }, woods: newWoods() });

/** Lengths of vine in a rope, and seconds to twist one. */
export const VINES_A_ROPE = 2;
const TWIST = 1.3;
const STRIP = 1.0;
const ROPE_WORDS = 'Tough, bendy lengths of vine. Two of them twist into a rope at the post by the chopping block on the beach.';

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
  /** Seconds since the stores last changed. */
  quiet = 1e6;
  /** What your hands are doing, for the picture: the tool, and how far through a stroke they are. */
  busy: { with: 'axe' | 'hands'; phase: number } | null = null;
  private hours = 0;
  /** Work done on whatever is held, which is forgotten when you let go. */
  private work = { id: '', done: 0, fresh: false };
  private told = new Set<string>();

  constructor(plants: Scatter, solids: Solids, state: HomesteadState = newHomestead()) {
    this.axe = state.axe;
    this.stores = { ...state.stores };
    this.woods = new Woods(plants, solids, state.woods);
  }

  get state(): HomesteadState {
    return { axe: this.axe, stores: { ...this.stores }, woods: this.woods.state };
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

  step(dt: number, hours: number, who: readonly { x: number; z: number }[]): void {
    this.hours = hours;
    this.quiet += dt;
    if (!this.work.fresh) {
      this.work.id = '';
      this.busy = null;
    }
    this.work.fresh = false;
    this.woods.step(dt, hours, who);
  }

  /** Counts time spent on one thing. True each time enough has been spent. */
  private labour(id: string, dt: number, seconds: number, tool: 'axe' | 'hands'): boolean {
    const { work } = this;
    if (work.id !== id) Object.assign(work, { id, done: 0 });
    work.done += dt;
    work.fresh = true;
    this.busy = { with: tool, phase: (work.done / seconds) % 1 };
    if (work.done < seconds) return false;
    work.done = 0;
    return true;
  }

  /** What can be done from here. */
  deeds(x: number, z: number): Deed[] {
    const list: Deed[] = [];
    const { woods, stores } = this;
    if (!this.axe) {
      list.push({
        id: 'axe', x: BLOCK.x, y: NaN, z: BLOCK.z, near: 2.6, label: 'Take the axe',
        act: () => {
          this.axe = true;
          this.say('A good axe, and still sharp. The nearest trees stand in the little wood north-east of the bay.');
        },
      });
    }
    woods.near(x, z, 3.6, (t) => this.treeDeeds(list, t, x, z));
    for (const p of woods.piles) {
      if (Math.hypot(p.x - x, p.z - z) > 3.2) continue;
      list.push({
        id: `logs-${p.x.toFixed(1)},${p.z.toFixed(1)}`, x: p.x, y: NaN, z: p.z, near: 3, tall: 5, label: `Pick up ${p.logs} logs`,
        act: () => this.gain('wood', woods.take(p)),
      });
    }
    this.ropePost(list, 'block', BLOCK.post.x, NaN, BLOCK.post.z);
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

  /** A post to twist rope on. `y` is where hands hold it. */
  private ropePost(list: Deed[], id: string, x: number, y: number, z: number): void {
    const { stores } = this;
    const enough = stores.vine >= VINES_A_ROPE;
    list.push({
      id: `rope-${id}`, x, y, z, near: 2.3, hold: enough, label: enough ? `Hold to twist rope  (${stores.vine} vine)` : 'Look at the rope post',
      act: (dt) => {
        if (!enough) {
          this.say(`Rope is twisted here, from two lengths of vine. ${stores.vine === 1 ? 'You have one.' : 'Vines with yellow flowers climb many of the oaks and some of the pines.'}`);
          return;
        }
        if (!this.labour(`rope-${id}`, dt, TWIST, 'hands')) return;
        this.stores.vine -= VINES_A_ROPE;
        this.gain('rope', 1);
        this.woods.noises.push({ noise: 'twist', x, z });
        this.once('rope', 'A rope, and a strong one. Lashings of it will hold a house frame together.');
      },
    });
  }

  /** Lines for the journal. */
  get aims(): string[] {
    if (!this.axe) return ['An axe stands in a chopping block on the beach at Landing Bay.'];
    const { wood, vine, rope } = this.stores;
    if (wood + vine + rope === 0) return ['You have an axe. Any oak, pine or birch gives logs, and vines with yellow flowers can be pulled down and twisted into rope at the post by the chopping block.'];
    if (rope === 0) return ['Vines with yellow flowers climb many of the oaks and some of the pines. Two lengths twist into a rope at the post by the chopping block.'];
    return [];
  }

  /** The stores in a few words, or nothing. */
  get tally(): string {
    const { wood, vine, rope } = this.stores;
    return ([['Wood', wood], ['Vine', vine], ['Rope', rope]] as const).filter(([, n]) => n > 0).map(([name, n]) => `${name} ${n}`).join('   ');
  }
}
