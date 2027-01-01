import { clamp, damp, wrapAngle } from '../core/math.ts';
import { hash2 } from '../core/noise.ts';
import type { Shape } from '../world/scatter.ts';
import type { Act, Who } from './crew.ts';
import { FOOD_NAMES, FOODS, type Food } from './farm.ts';
import type { GuestName } from './guests.ts';
import { within } from './homes.ts';
import type { Homestead } from './homestead.ts';
import { EYE, type Footing, type Player } from './player.ts';
import type { Deed, Told } from './story.ts';
import { beatsOf, SLOW, TUNES } from './tunes.ts';
import type { Walker } from './walker.ts';

/** Where the fire can be: level sand with nothing on it, the first of them by the landing stage. */
export const FEST_SITES = [{ x: 73, z: 661 }, { x: 27, z: 645 }, { x: 240, z: 709 }, { x: -63, z: 634 }, { x: -138, z: 639 }, { x: -168, z: 636 }] as const;
/** The dancers go round on the ring, and the poles with the bunting stand outside it. */
export const RING = 3.8;
export const POLES = { far: 6.9, many: 6, tall: 3.1 } as const;
/** As angles round the fire, 0 to the east and the sea to the south. */
export const POT = { a: 0.25, far: 5.5 } as const;
export const BASKET = { a: Math.PI - 0.25, far: 5.5 } as const;
const PLAYERS = { a: -Math.PI / 2, far: 5.5 } as const;
/** What the ground takes, and every fire after the first. */
export const GROUND = { wood: 12, rope: 2 } as const;
export const PYRE = 6;
const BUILDING = 5;
const MOST_IN_POT = 6;
/** Evenings begin at six, and nobody lights a fire after eleven. */
const DUSK = 18;
const LATE = 23;

export type Reveller = Who | GuestName;
export const DIRS = ['up', 'right', 'down', 'left'] as const;
export type Dir = (typeof DIRS)[number];
/** Steps in a quick dance and in a slow one, the beats before the first and from one to the next. */
const QUICK = { many: 16, lead: 8, apart: 2 } as const;
const WALTZ = { many: 12, lead: 9, apart: 3 } as const;
/** How many beats off still counts. */
const GIVE = 0.5;

export interface FestState {
  site: number;
  /** 0 to 1 while it is being put up. */
  built: number;
  /** Wood lies ready for the next fire. */
  laid: boolean;
  /** When the fire was lit, or null. */
  lit: number | null;
  held: number;
  /** When the last one ended. */
  last: number;
  /** Somebody has had the idea. */
  asked: boolean;
  pot: Food[];
  served: boolean;
  /** How many lanterns you have let go this evening. */
  let: number;
}
export const newFest = (): FestState => ({ site: 0, built: 0, laid: false, lit: null, held: 0, last: -99, asked: false, pot: [], served: false, let: 0 });

/** What somebody does just now, and where. `glide` is for feet that follow a moving spot. */
export interface Part { x: number; z: number; look: { x: number; z: number }; act: Act; phase: number; glide: boolean }
export interface Dance { with: Reveller; /** The beat it began on. */ from: number; steps: { want: Dir; got: boolean | null }[]; /** When the last step was judged, and how. */ told: { beat: number; good: boolean } | null }
export interface Paper { x: number; y: number; z: number; age: number; seed: number }
export const PAPER_LASTS = 170;

/** One of something for the pot, in words. */
const some = (f: Food): string => {
  const one = FOOD_NAMES[f][0];
  return `${/^[aeiou]/.test(one) ? 'an' : 'a'} ${one}`;
};

/** A fire on the beach, with everybody round it: music, steps, a pot and paper lanterns. */
export class Fest {
  state: FestState;
  readonly tell: Told[] = [];
  /** Who has come. Set by whoever knows, before each step. */
  party: readonly Reveller[] = [];
  /** Where somebody is just now, or null for whoever cannot be seen; set by whoever knows. */
  find: (who: Reveller) => { x: number; y: number; z: number } | null = () => null;
  /** Those of them who have reached the fire. */
  readonly here = new Set<Reveller>();
  dance: Dance | null = null;
  tune = 0;
  /** Beats since the tune began. */
  beat = 0;
  readonly papers: Paper[] = [];
  /** Set for one step when it is over, and when a dance has been danced to its end. */
  over: { whole: boolean; here: readonly Reveller[] } | null = null;
  danced: { with: Reveller; /** 0 to 1. */ score: number } | null = null;
  private clock = 0;
  private waited = 0;
  private ring = 0;
  private choice = 0;
  private hours = 0;
  private rain = 0;
  private sinceLook = 9;
  /** How the pair stands towards the ring. */
  private spin = 0;
  private queue: number[] = [];
  private readonly stead: Homestead;
  private readonly height: (x: number, z: number) => number;

  constructor(state: FestState, height: (x: number, z: number) => number, stead: Homestead) {
    this.state = state;
    this.height = height;
    this.stead = stead;
    this.settle();
  }

  get at(): { x: number; y: number; z: number } {
    const s = FEST_SITES[this.state.site]!;
    return { ...s, y: this.height(s.x, s.z) };
  }

  get on(): boolean {
    return this.state.lit !== null;
  }

  get slow(): boolean {
    return this.tune === SLOW;
  }

  spot(a: number, far: number): { x: number; y: number; z: number } {
    const s = FEST_SITES[this.state.site]!;
    const [x, z] = [s.x + Math.cos(a) * far, s.z + Math.sin(a) * far];
    return { x, y: this.height(x, z), z };
  }

  /** Whether something of yours stands on a site. */
  private taken(i: number): boolean {
    const s = FEST_SITES[i]!;
    const { stead } = this;
    if (stead.grove.trees.some((t) => Math.hypot(t.x - s.x, t.z - s.z) < POLES.far + 1)) return true;
    for (let k = 0; k < 24; k++) {
      const [a, r] = [k * 2.4, (POLES.far + 1) * Math.sqrt(k / 23)];
      if (stead.all.some((h) => within(h, s.x + Math.cos(a) * r, s.z + Math.sin(a) * r, 0.6))) return true;
    }
    return false;
  }

  /** What is built on a site has the better right to it, so the festival goes along the beach. */
  private settle(): void {
    if (this.on || !this.taken(this.state.site)) return;
    const free = FEST_SITES.findIndex((_, i) => !this.taken(i));
    if (free < 0) return;
    this.state.site = free;
    if (this.state.built > 0) this.tell.push({ text: 'Something of yours has its place on the festival ground now, so the poles and the pot have moved along the beach.  (Tab shows the place)', keep: true });
  }

  /** Who makes the music: Lyra and Kira if they are here and you do not dance with them, and otherwise whoever is left. */
  get band(): { tune: Reveller | null; drum: Reveller | null } {
    const free = this.party.filter((p) => p !== this.dance?.with);
    const pick = (first: Reveller, not: Reveller | null): Reveller | null => (free.includes(first) ? first : free.find((p) => p !== not && p !== 'kira' && p !== 'lyra') ?? null);
    const tune = pick('lyra', null);
    const drum = free.length > 2 || (this.party.length > 2 && free.includes('kira')) ? pick('kira', tune) : null;
    return { tune, drum: drum === tune ? null : drum };
  }

  /** Those who play and have got here. Nobody hears a fiddle that is still on its way. */
  get playing(): { tune: Reveller | null; drum: Reveller | null; /** Somebody sings, as there is nobody left to play. */ voice: boolean } {
    const { tune, drum } = this.band;
    const on = (p: Reveller | null): Reveller | null => (p && this.here.has(p) ? p : null);
    return { tune: on(tune), drum: on(drum), voice: !tune && this.here.size > 0 };
  }

  step(dt: number, around: { hours: number; rain: number; wind: { x: number; z: number; force: number }; you: { x: number; z: number }; /** Seconds until somebody has the idea. */ soon: number; asleep: boolean }): void {
    const { state: s } = this;
    this.clock += dt;
    this.hours = around.hours;
    this.rain = around.rain;
    this.over = null;
    this.danced = null;
    this.sinceLook += dt;
    if (this.sinceLook > 1.5) {
      this.sinceLook = 0;
      this.settle();
    }
    this.fly(dt, around.wind);
    const h = this.hours % 24;
    if (!s.asked && around.soon < Infinity && this.party.length) {
      this.waited += dt;
      const who = this.party.includes('lyra') ? 'lyra' : this.party[0]!;
      const p = this.find(who);
      if (this.waited > around.soon && p && Math.hypot(p.x - around.you.x, p.z - around.you.z) < 20 && h > 7 && h < 23) {
        s.asked = true;
        this.tell.push({ text: this.party.includes('lyra') ? 'Lyra: “We have a house and a whole beach, and nobody has danced yet! Let us put up a festival ground by the sea. Twelve logs, two ropes, and I bring the fiddle.”  (Tab shows the place)' : 'Your companion looks out at the bay: “We should have a fire on the beach one evening. Music, a pot, paper lanterns. Twelve logs and two ropes would do.”  (Tab shows the place)', keep: true });
      }
    }
    if (!this.on) return;
    for (const who of this.party) {
      const p = this.find(who);
      if (p && Math.hypot(p.x - this.at.x, p.z - this.at.z) < 9) this.here.add(who);
    }
    const t = TUNES[this.tune]!;
    this.beat += (dt * t.bpm) / 60;
    this.ring += dt * (this.slow ? 0.1 : 0.17);
    if (this.dance) this.judge();
    else if (this.beat > beatsOf(this.tune) * 2 + 4) {
      this.beat = 0;
      this.tune = this.next();
    }
    while (this.queue.length && this.clock > this.queue[0]!) {
      this.queue.shift();
      const p = this.spot(this.clock * 7, 4.6);
      this.launch(p.x, p.y + 1.7, p.z);
    }
    const you = Math.hypot(around.you.x - this.at.x, around.you.z - this.at.z);
    const begun = s.lit!;
    // It goes on past midnight, and for three hours at least.
    const until = begun + Math.max(3, 25 - (begun % 24));
    // A dance is danced to its end.
    if ((this.hours > until && !this.dance) || around.asleep || you > 150) this.end();
  }

  private next(): number {
    const late = this.hours % 24 > 22 || this.hours % 24 < 6;
    const quick = (Math.floor(this.clock) % 2) as 0 | 1;
    return late && this.tune !== SLOW ? SLOW : this.tune === quick ? 1 - quick : quick;
  }

  private end(): void {
    const { state: s } = this;
    const whole = this.hours - s.lit! > 1;
    Object.assign(s, { lit: null, laid: false, held: s.held + 1, last: this.hours, pot: [], served: false, let: 0 });
    this.dance = null;
    this.over = { whole, here: [...this.here] };
    this.here.clear();
    this.tell.push({ text: !whole ? 'The fire burns down with nobody by it. Six more logs, and there can be another.' : this.over.here.length ? 'The fire burns down, and the last tune goes home with whoever hums it. Six more logs, and there can be another festival.' : 'The fire burns down. Six more logs, and there can be another.', good: whole, keep: true });
  }

  // --- Paper lanterns ---

  launch(x: number, y: number, z: number): void {
    if (this.papers.length < 24) this.papers.push({ x, y, z, age: 0, seed: this.papers.length + this.clock });
  }

  private fly(dt: number, wind: { x: number; z: number; force: number }): void {
    for (let i = this.papers.length; i-- > 0;) {
      const p = this.papers[i]!;
      p.age += dt;
      const up = clamp(p.age / 6);
      p.y += dt * (0.35 + 0.95 * up);
      p.x += dt * (wind.x * (0.4 + 1.8 * wind.force) * up + 0.16 * Math.sin(p.age * 0.5 + p.seed * 9));
      p.z += dt * (wind.z * (0.4 + 1.8 * wind.force) * up + 0.16 * Math.cos(p.age * 0.43 + p.seed * 5));
      if (p.age > PAPER_LASTS) this.papers.splice(i, 1);
    }
  }

  // --- Dancing ---

  /** They strike up a tune from its beginning, and you have eight beats to find your feet. */
  ask(who: Reveller, you: { x: number; z: number } = this.at): void {
    const late = this.hours % 24 > 22 || this.hours % 24 < 6;
    this.tune = late ? SLOW : this.tune === SLOW ? 0 : this.tune;
    this.beat = 0;
    const steps: Dance['steps'] = [];
    for (let i = 0; i < this.pace.many; i++) {
      // Steps come in fours, and every four is danced twice.
      const k = Math.floor(i / 8) * 4 + (i % 4);
      const want = i % 8 >= 4 ? steps[i - 4]!.want : DIRS[(DIRS.indexOf(steps[i - 1]?.want ?? 'up') + 1 + Math.floor(hash2(k, Math.floor(this.clock), 5) * 3)) % 4]!;
      steps.push({ want, got: null });
    }
    this.dance = { with: who, from: 0, steps, told: null };
    // The dance begins where she stands, with each of you on your own side.
    const p = this.find(who) ?? you;
    const { at } = this;
    if (Math.hypot(p.x - at.x, p.z - at.z) > 0.1) this.ring = Math.atan2(p.z - at.z, p.x - at.x);
    this.spin = Math.hypot(you.x - p.x, you.z - p.z) > 0.1 ? Math.atan2(you.z - p.z, you.x - p.x) : 0;
    this.began = this.ring;
  }

  get pace(): typeof QUICK | typeof WALTZ {
    return this.slow ? WALTZ : QUICK;
  }

  /** The beat on which a step falls. */
  due(i: number): number {
    return this.pace.lead + i * this.pace.apart;
  }

  /** You step to one side. Returns whether it was the right one at the right time, or null if nothing was due. */
  tread(dir: Dir): boolean | null {
    const d = this.dance;
    if (!d) return null;
    const i = d.steps.findIndex((s, k) => s.got === null && Math.abs(this.due(k) - this.beat) <= GIVE);
    if (i < 0) return null;
    const good = d.steps[i]!.want === dir;
    d.steps[i]!.got = good;
    d.told = { beat: this.beat, good };
    return good;
  }

  private judge(): void {
    const d = this.dance!;
    d.steps.forEach((s, i) => {
      if (s.got !== null || this.beat < this.due(i) + GIVE) return;
      s.got = false;
      d.told = { beat: this.beat, good: false };
    });
    if (this.beat < this.due(d.steps.length - 1) + 3) return;
    this.danced = { with: d.with, score: d.steps.filter((s) => s.got).length / d.steps.length };
    this.dance = null;
  }

  stop(): void {
    this.dance = null;
  }

  /** The two of you turn about each other, and together round the fire. `calm` keeps the picture from turning. */
  private pair(side: 1 | -1): { x: number; z: number } {
    const c = this.spot(this.ring, RING);
    const a = this.spin + (this.ring - this.began) * (this.slow ? 2 : 2.6);
    return { x: c.x + Math.cos(a) * 0.72 * side, z: c.z + Math.sin(a) * 0.72 * side };
  }
  calm = false;
  private began = 0;

  /** Moves you through the dance. */
  lead(you: Player, dt: number): void {
    if (this.calm) this.ring -= dt * (this.slow ? 0.1 : 0.17);
    const to = this.pair(1);
    const o = this.pair(-1);
    const off = Math.hypot(to.x - you.x, to.z - you.z);
    const k = Math.min(1 - Math.exp(-4 * dt), (3 * dt) / Math.max(off, 1e-6));
    [you.x, you.z] = [you.x + (to.x - you.x) * k, you.z + (to.z - you.z) * k];
    // Round the fire, never through it.
    const { at } = this;
    const r = Math.hypot(you.x - at.x, you.z - at.z);
    if (r < 2.4 && r > 1e-3) [you.x, you.z] = [at.x + ((you.x - at.x) / r) * 2.4, at.z + ((you.z - at.z) / r) * 2.4];
    you.y = this.height(you.x, you.z);
    you.vx = you.vy = you.vz = 0;
    you.grounded = true;
    you.yaw = wrapAngle(you.yaw + wrapAngle(Math.atan2(-(o.x - you.x), -(o.z - you.z)) - you.yaw) * (1 - Math.exp(-3.2 * dt)));
    you.eye = damp(you.eye, you.y + EYE + 0.05 * Math.abs(Math.sin(this.beat * Math.PI)) * (this.calm ? 0 : 1), 14, dt);
  }

  // --- Who does what ---

  part(who: Reveller): Part | null {
    if (!this.on || !this.party.includes(who)) return null;
    const fire = this.at;
    const { band, dance } = this;
    if (dance?.with === who) {
      const p = this.pair(-1);
      return { ...p, look: this.pair(1), act: 'dance', phase: (this.beat / 2) % 1, glide: true };
    }
    if (who === band.tune || who === band.drum) {
      const p = this.spot(PLAYERS.a + (who === band.tune ? -0.17 : 0.17), PLAYERS.far);
      return { ...p, look: fire, act: who === band.drum ? 'drum' : who === 'lyra' ? 'fiddle' : 'pipe', phase: (this.beat / 2) % 1, glide: false };
    }
    const others = this.party.filter((p) => p !== band.tune && p !== band.drum && p !== dance?.with);
    const k = others.indexOf(who);
    // Dancers want a rest now and then, and stand by and clap.
    const rest = !dance && Math.floor(this.beat / 32 + k * 2) % 4 === 3;
    if (rest) {
      const p = this.spot(PLAYERS.a + 0.55 + k * 0.28, PLAYERS.far);
      return { ...p, look: fire, act: 'clap', phase: (this.beat / 2) % 1, glide: false };
    }
    const a = this.ring + ((k + 1) * Math.PI * 2) / (others.length + 1);
    return { ...this.spot(a, RING), look: this.spot(a + 0.5, RING - 1.2), act: 'dance', phase: (this.beat / 2) % 1, glide: true };
  }

  /** Where somebody comes from who was far away: out of the trees behind the beach, and not before your eyes. */
  arrival(i: number, you: Player, world: Footing): { x: number; y: number; z: number } | null {
    for (let k = 0; k < 42; k++) {
      const a = PLAYERS.a + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.13 + i * 0.1;
      const far = 30 - (k % 4) * 3;
      const p = this.spot(a, far);
      const [dx, dz] = [p.x - you.x, p.z - you.z];
      const d = Math.hypot(dx, dz);
      const seen = (dx * -Math.sin(you.yaw) + dz * -Math.cos(you.yaw)) / (d || 1) > 0.35;
      if (d < 12 || (seen && d < 24) || Math.abs(p.y - this.at.y) > 6 || world.water(p.x, p.z) > p.y) continue;
      const q = world.push?.(p.x, p.z, p.y, 0.45) ?? [p.x, p.z];
      if (Math.hypot(q[0] - p.x, q[1] - p.z) < 0.01) return p;
    }
    return null;
  }

  // --- What you can do ---

  /** What can go into the pot, without what is in it already. */
  private get foods(): Food[] {
    const { larder } = this.stead.farm;
    return FOODS.filter((f) => f !== 'sunflower' && larder[f] > 0 && !this.state.pot.includes(f));
  }

  deeds(you: { x: number; z: number }, helped: string | null, nameOf: (who: Reveller) => string, where: (who: Reveller) => { x: number; y: number; z: number } | null, talk: (who: Reveller) => void): Deed[] {
    const { state: s, at, stead } = this;
    if (Math.hypot(you.x - at.x, you.z - at.z) > 14) return [];
    const fire = { x: at.x, y: at.y + 0.5, z: at.z, near: 3.9, aim: 0.6 };
    const { wood, rope } = stead.stores;
    if (s.built < 1) {
      const ready = s.built > 0 || (wood >= GROUND.wood && rope >= GROUND.rope);
      return [{
        id: 'fest-build', ...fire, hold: ready, mute: !ready,
        label: ready ? `Hold to put up the festival ground${helped ? ` with ${helped}` : ''}${s.built ? '' : `  (${GROUND.wood} logs, ${GROUND.rope} ropes)`}` : `A festival ground takes ${GROUND.wood} logs and ${GROUND.rope} ropes`,
        act: (dt) => {
          if (!ready) return;
          if (!s.built) {
            s.asked = true;
            stead.gain('wood', -GROUND.wood);
            stead.gain('rope', -GROUND.rope);
          }
          s.built = clamp(s.built + (dt * (helped ? 2 : 1)) / BUILDING);
          if (s.built < 1) return;
          s.laid = s.asked = true;
          this.tell.push({ text: 'Poles, bunting, a pot, and wood stacked for a tall fire. Light it in the evening, and everybody will come.', good: true, keep: true });
        },
      }];
    }
    if (!this.on) {
      if (!s.laid) return [{
        id: 'fest-pyre', ...fire, mute: wood < PYRE, label: wood < PYRE ? `The next fire takes ${PYRE} logs` : `Stack wood for the next festival  (${PYRE} logs)`,
        act: () => {
          if (stead.stores.wood < PYRE) return;
          stead.gain('wood', -PYRE);
          s.laid = true;
        },
      }];
      const h = this.hours % 24;
      if (h < DUSK || h > LATE) return [{ id: 'fest-wait', ...fire, label: 'Sit here until the evening', act: () => (stead.wake = this.hours - h + DUSK + 0.6 + (h > LATE ? 24 : 0)) }];
      if (this.rain > 0.35) return [{ id: 'fest-wet', ...fire, mute: true, label: 'The wood is too wet to light while it rains', act: () => {} }];
      return [{ id: 'fest-light', ...fire, label: this.party.length ? 'Light the fire and call everybody' : 'Light the fire', act: () => this.light() }];
    }
    const list: Deed[] = [];
    const pot = this.spot(POT.a, POT.far);
    const foods = this.foods;
    if (!s.served) {
      const food = foods[this.choice % Math.max(1, foods.length)];
      const full = s.pot.length >= MOST_IN_POT || !food;
      const serve = s.pot.length >= 3;
      const put = (): void => {
        if (!food || stead.farm.larder[food] < 1) return;
        stead.farm.gain(food, -1);
        s.pot.push(food);
        this.tell.push({ text: s.pot.length < 3 ? `In goes ${some(food)}. ${3 - s.pot.length === 1 ? 'One more kind' : 'Two more kinds'}, and it is a stew.` : `In goes ${some(food)}. It smells as if it were ready, and it can take ${MOST_IN_POT - s.pot.length ? 'more' : 'no more'}.`, now: true });
      };
      const dish = (): void => this.serve();
      const other = { turn: () => void this.choice++, turnsTo: 'Other food' };
      const base = { id: 'fest-pot', x: pot.x, y: pot.y + 0.7, z: pot.z, near: 2.6, aim: 0.7 };
      if (full && serve) list.push({ ...base, label: this.party.length ? 'Fill everybody’s bowl' : 'Fill your bowl', act: dish });
      else if (serve) list.push({ ...base, label: `Put ${some(food!)} in the pot  (Q: fill the bowls)`, act: put, turn: dish, turnsTo: 'Fill the bowls' });
      else if (food) list.push({ ...base, label: `Put ${some(food)} in the pot${foods.length > 1 ? '  (Q: something else)' : ''}`, act: put, ...(foods.length > 1 && other) });
      else list.push({ ...base, mute: true, label: `The pot wants ${3 - s.pot.length} more kinds of food, and you have none with you`, act: () => {} });
    }
    const basket = this.spot(BASKET.a, BASKET.far);
    if (s.let < 8) list.push({ id: 'fest-paper', x: basket.x, y: basket.y + 0.5, z: basket.z, near: 2.6, aim: 0.7, label: 'Let a paper lantern go', act: () => this.letGo(basket) });
    for (const who of this.party) {
      const b = where(who);
      if (!b || Math.hypot(b.x - you.x, b.z - you.z) > 4.5) continue;
      list.push({ id: `fest-${who}`, x: b.x, y: b.y + 1.3, z: b.z, near: 4.2, faint: true, aim: 0.9, label: `Dance with ${nameOf(who)}  (Q: talk)`, act: () => this.ask(who, you), turn: () => talk(who), turnsTo: 'Talk' });
    }
    return list;
  }

  private letGo(p: { x: number; y: number; z: number }): void {
    this.launch(p.x, p.y + 1.5, p.z);
    if (!this.state.let++) {
      // The first one is an invitation.
      this.party.forEach((_, i) => this.queue.push(this.clock + 4 + i * 2.5));
      this.tell.push({ text: this.party.length ? 'It tugs, and is gone. One after another the others let theirs go too, and each of them has a wish in it.' : 'It tugs, and is gone, a small warm light over the water.', good: true });
    }
  }

  light(): void {
    Object.assign(this.state, { lit: this.hours, pot: [], served: false, let: 0 });
    this.here.clear();
    this.beat = this.tune = 0;
    this.queue.length = 0;
    this.tell.push({ text: this.party.length ? 'The fire goes up with a roar. Here they come! Look at somebody and press E to dance. The pot wants three kinds of food, and the lanterns are in the basket.' : 'The fire goes up with a roar. It would be merrier with company.', good: true, keep: true });
  }

  private serve(): void {
    this.state.served = true;
    const kinds = this.state.pot.length;
    const { farm } = this.stead;
    farm.fed = Math.max(farm.fed, this.hours + 2 * kinds);
    this.tell.push({ text: `${!this.party.length ? 'Hot food under the stars' : kinds > 4 ? 'The best pot of food that this beach has ever seen' : 'Hot food out of one pot, and everybody has some'}. You will be quick on your feet until tomorrow.`, good: true });
  }

  /** What the journal says. */
  get aim(): string | null {
    const { state: s } = this;
    if (this.on) return 'The festival is on! Dance with somebody, put three kinds of food in the pot, and let a paper lantern go.';
    if (s.built >= 1) return s.laid ? 'The festival ground on the beach is ready. Light the fire between six and eleven in the evening.' : `The festival ground on the beach wants ${PYRE} logs for its next fire.`;
    return s.asked ? `Put up a festival ground inside the ring of stones on the beach: ${GROUND.wood} logs and ${GROUND.rope} ropes.` : null;
  }

  shape(): Shape {
    const self = this;
    const round = (x: number, z: number, px: number, pz: number, room: number): [number, number] => {
      const [dx, dz] = [x - px, z - pz];
      const d = Math.hypot(dx, dz);
      return d < room && d > 1e-4 ? [px + (dx / d) * room, pz + (dz / d) * room] : [x, z];
    };
    return {
      get x() { return self.at.x; },
      get z() { return self.at.z; },
      reach: POLES.far + 1,
      floor: () => -Infinity,
      push: (x, z, y, r) => {
        const { at, state } = self;
        if (state.built < 1 || y > at.y + 4) return [x, z];
        [x, z] = round(x, z, at.x, at.z, r + (self.on ? 1.25 : 0.95));
        for (const [a, far, big] of [[POT.a, POT.far, 0.5], [BASKET.a, BASKET.far, 0.4], ...Array.from({ length: POLES.many }, (_, i) => [pole(i), POLES.far, 0.08] as const)] as const) {
          const p = self.spot(a, far);
          [x, z] = round(x, z, p.x, p.z, r + big);
        }
        return [x, z];
      },
    };
  }
}
/** Which way each pole stands from the fire. */
export const pole = (i: number): number => ((i + 0.5) / POLES.many) * Math.PI * 2;

/** Takes somebody to a part and through it. Returns what there is to see. */
export function perform(b: Player, legs: Walker, part: Part, world: Footing, others: readonly Player[], you: Player, clock: number, dt: number): { act: Act; phase: number } {
  const off = Math.hypot(part.x - b.x, part.z - b.z);
  if (part.glide && off < 1.9) {
    const k = 1 - Math.exp(-5 * dt);
    const [x, z] = [b.x + (part.x - b.x) * k, b.z + (part.z - b.z) * k];
    const go = Math.hypot(x - b.x, z - b.z);
    [b.vx, b.vz] = dt > 0 ? [(x - b.x) / dt, (z - b.z) / dt] : [0, 0];
    [b.x, b.z, b.vy] = [x, z, 0];
    b.y = world.height(x, z, b.y + 0.5);
    b.stride += go;
    b.yaw = wrapAngle(b.yaw + clamp(wrapAngle(Math.atan2(-(part.look.x - b.x), -(part.look.z - b.z)) - b.yaw), -5 * dt, 5 * dt));
    return part;
  }
  legs.clock = clock;
  // A moving spot would begin a new way at every step, so the name stays the same.
  if (!legs.go(b, you, others, part.glide ? 'ring' : `${part.x.toFixed(1)} ${part.z.toFixed(1)}`, part.x, part.z, part.glide ? 1.2 : 0.35, dt, off > 9)) return { act: 'none', phase: 0 };
  legs.still(b, dt);
  legs.face(b, part.look.x, part.look.z, dt);
  return part;
}
