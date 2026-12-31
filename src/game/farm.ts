import { hash2 } from '../core/noise.ts';
import { live, newBeast, type Beast, type Range } from './beasts.ts';
import { COOP, HAS, HOUSE, inward, outward, plan, whole, within, type HomeState } from './homes.ts';
import type { Deed } from './story.ts';

/** Things to eat, and to cook with. */
export const FOODS = ['carrot', 'cabbage', 'strawberry', 'sunflower', 'egg', 'milk'] as const;
export type Food = (typeof FOODS)[number];
export type Larder = Record<Food, number>;
/** One of it, and many. */
export const FOOD_NAMES: Record<Food, readonly [string, string]> = {
  carrot: ['carrot', 'carrots'], cabbage: ['cabbage', 'cabbages'], strawberry: ['strawberry', 'strawberries'], sunflower: ['sunflower', 'sunflowers'],
  egg: ['egg', 'eggs'], milk: ['jug of milk', 'jugs of milk'],
};
export const emptyLarder = (): Larder => Object.fromEntries(FOODS.map((f) => [f, 0])) as Larder;

export type Crop = 'carrot' | 'cabbage' | 'strawberry' | 'sunflower';
export interface CropRule {
  /** Many of them, as in "Sow carrots". */
  name: string;
  /** Island hours from seed to ripe when it never runs dry. */
  hours: number;
  gives: number;
  /** Plants that go on bearing start again from here. */
  again?: number;
}
export const CROPS: Record<Crop, CropRule> = {
  carrot: { name: 'carrots', hours: 20, gives: 3 },
  cabbage: { name: 'cabbages', hours: 28, gives: 2 },
  strawberry: { name: 'strawberries', hours: 26, gives: 4, again: 0.55 },
  sunflower: { name: 'sunflowers', hours: 32, gives: 1 },
};
export const CROP_KINDS = Object.keys(CROPS) as readonly Crop[];

/** One bed: what grows in it, how far along it is, 0 to 1, and island hours of water left. */
export interface Bed { crop: Crop | null; grown: number; wet: number }
export const newBed = (): Bed => ({ crop: null, grown: 0, wet: 0 });
/** Hours that one watering lasts, and how fast things grow without any. */
export const WATERING = 12;
const DRY = 0.35;

/** Where the beds of a garden lie, in its own metres: middle, and half its size. */
export const BEDS: readonly { x: number; z: number; w: number; d: number }[] = [-2.45, -0.82, 0.82, 2.45].flatMap((x) => [{ x, z: -1.45, w: 0.62, d: 0.92 }, { x, z: 1.2, w: 0.62, d: 0.92 }]);

export interface GardenState { beds: Bed[] }
export interface YardState { eggs: number; /** Hours until the next egg. */ next: number }

/** Dishes for the hearth. */
export interface Dish { id: string; name: string; takes: Partial<Record<Food, number>>; says: string }
export const DISHES: readonly Dish[] = [
  { id: 'roast', name: 'roast carrots', takes: { carrot: 3 }, says: 'Roast carrots, sweet and a little burnt at the ends.' },
  { id: 'soup', name: 'cabbage soup', takes: { cabbage: 1, carrot: 2 }, says: 'Cabbage soup. It steams up both windows.' },
  { id: 'omelette', name: 'an omelette', takes: { egg: 2 }, says: 'An omelette, folded over and golden.' },
  { id: 'cream', name: 'strawberries and cream', takes: { strawberry: 4, milk: 1 }, says: 'Strawberries and cream, and nobody speaks until the bowls are empty.' },
];
/** Hours that a good meal keeps you quick on your feet. */
export const FED = 9;

export interface FarmState {
  larder: Larder;
  gardens: GardenState[];
  yards: YardState[];
  goat: { tame: boolean; milk: number };
  cat: boolean;
  /** Dishes that have been cooked, by name. */
  cooked: string[];
  /** The island hour until which the last meal lasts. */
  fed: number;
  /** Something has been picked. */
  picked: boolean;
}
export const newFarm = (): FarmState => ({ larder: emptyLarder(), gardens: [], yards: [], goat: { tame: false, milk: 0 }, cat: false, cooked: [], fed: 0, picked: false });

/** Work that a companion can take off your hands. */
export interface Task {
  id: string;
  x: number;
  z: number;
  how: 'sow' | 'water' | 'lift';
  seconds: number;
  /** What there is to say about it. */
  says: 'sow' | 'water' | 'pick' | 'eggs';
  /** True when there was still something to do. */
  do(): boolean;
}

export type Cry = 'cluck' | 'goat' | 'purr' | 'meow' | 'splash' | 'dig' | 'pluck' | 'sizzle';

/** A hen inside her house, whom nobody sees. */
export const roosting = (b: Beast): boolean => b.kind === 'hen' && b.rest > 0.7;

const HENS = 4;
const LAY = 7;
const MOST_EGGS = 6;
const MILKING = 20;
const listed = (words: readonly string[]): string => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0] ?? '');
export const counted = (f: Food, n: number): string => `${n} ${FOOD_NAMES[f][n === 1 ? 0 : 1]}`;

/** What a farm needs from the rest of the homestead. */
export interface Lot {
  readonly homes: readonly HomeState[];
  readonly works: readonly HomeState[];
  /** Keeps time of whatever is held, as chopping does. True when enough has been done. */
  labour(id: string, dt: number, seconds: number, tool: 'hands' | 'can'): boolean;
  say(text: string, good?: boolean): void;
  once(key: string, text: string): void;
}

/** Land as animals see it. */
export interface Meadow {
  height(x: number, z: number, y: number): number;
  push(x: number, z: number, y: number, radius: number): [number, number];
  wet(x: number, z: number): boolean;
}

export class Farm {
  readonly larder: Larder;
  readonly beds = new Map<HomeState, Bed[]>();
  readonly nests = new Map<HomeState, YardState>();
  readonly goat: { tame: boolean; milk: number };
  cat: boolean;
  readonly cooked: Set<string>;
  fed: number;
  picked: boolean;
  readonly beasts: Beast[] = [];
  readonly noises: { noise: Cry; x: number; z: number }[] = [];
  /** Seconds since the larder last changed. */
  quiet = 1e6;
  /** Counts what is sown and picked, for the picture. */
  changes = 1;
  /** Which seed and which dish are in hand. */
  private seed = 0;
  private dish = 0;
  private meals = 0;
  private hours = -1;
  private readonly lot: Lot;
  meadow: Meadow = { height: () => 0, push: (x, z) => [x, z], wet: () => false };

  constructor(lot: Lot, state: FarmState) {
    this.lot = lot;
    this.larder = { ...emptyLarder(), ...state.larder };
    this.goat = { ...state.goat };
    this.cat = state.cat;
    this.cooked = new Set(state.cooked);
    this.fed = state.fed;
    this.picked = state.picked;
    let [g, y] = [0, 0];
    for (const h of lot.works) {
      if (h.kind === 'garden') this.beds.set(h, state.gardens[g++]?.beds.map((b) => ({ ...b })) ?? BEDS.map(newBed));
      if (h.kind === 'yard') this.nests.set(h, { ...(state.yards[y++] ?? { eggs: 0, next: LAY }) });
    }
  }

  get state(): FarmState {
    const { works } = this.lot;
    return {
      larder: { ...this.larder }, goat: { ...this.goat }, cat: this.cat, cooked: [...this.cooked], fed: this.fed, picked: this.picked,
      gardens: works.filter((h) => h.kind === 'garden').map((h) => ({ beds: this.bedsOf(h).map((b) => ({ ...b })) })),
      yards: works.filter((h) => h.kind === 'yard').map((h) => ({ ...this.nestOf(h) })),
    };
  }

  /** What the larder holds, in words. */
  get shelf(): string {
    return listed(FOODS.filter((f) => this.larder[f] > 0).map((f) => counted(f, this.larder[f])));
  }

  bedsOf(h: HomeState): Bed[] {
    let b = this.beds.get(h);
    if (!b) this.beds.set(h, b = BEDS.map(newBed));
    return b;
  }

  nestOf(h: HomeState): YardState {
    let n = this.nests.get(h);
    if (!n) this.nests.set(h, n = { eggs: 0, next: LAY });
    return n;
  }

  private done(kind: HomeState['kind']): HomeState[] {
    return this.lot.works.filter((h) => h.kind === kind && h.built >= whole(h));
  }

  gain(f: Food, n: number): void {
    this.larder[f] = Math.min(999, this.larder[f] + n);
    this.quiet = 0;
  }

  /** You have slept here. A cat notices such things, and she likes the first house best. */
  slept(h: HomeState): void {
    if (this.cat || h !== this.lot.homes.find((q) => q.built >= whole(q))) return;
    this.cat = true;
    this.lot.say('A grey cat sits by the hearth, as if the house had always been hers.', true);
  }

  /** `rain` is 0 to 1, `night` too. */
  step(dt: number, hours: number, rain: number, night: number, who: readonly { x: number; y: number; z: number }[]): void {
    this.quiet += dt;
    const past = this.hours < 0 ? 0 : Math.max(0, hours - this.hours);
    this.hours = hours;
    for (const h of this.done('garden')) {
      for (const b of this.bedsOf(h)) {
        if (rain > 0.15) b.wet = Math.max(b.wet, 6);
        const wet = Math.min(b.wet, past);
        b.wet -= wet;
        if (b.crop) b.grown = Math.min(1, b.grown + (wet + DRY * (past - wet)) / CROPS[b.crop].hours);
      }
    }
    for (const h of this.done('yard')) {
      const n = this.nestOf(h);
      if (n.eggs < MOST_EGGS) n.next -= past;
      while (n.next <= 0 && n.eggs < MOST_EGGS) {
        n.eggs++;
        n.next += LAY;
      }
      n.next = Math.max(0, n.next);
    }
    if (this.goat.tame) this.goat.milk = Math.min(MILKING, this.goat.milk + past);
    this.herd(dt, night, rain, who);
  }

  /** A wild goat comes to look over the fence once something has been picked. */
  get visiting(): boolean {
    return !this.goat.tame && this.picked && this.done('garden').length > 0;
  }

  /** Keeps the right animals in the right places. */
  private herd(dt: number, night: number, rain: number, who: readonly { x: number; y: number; z: number }[]): void {
    const yards = this.done('yard');
    const gardens = this.done('garden');
    const house = this.lot.homes.find((h) => h.built >= whole(h));
    const { meadow: m, beasts } = this;
    const want = (id: number): Beast | undefined => beasts.find((b) => b.id === id);
    const put = (kind: Beast['kind'], id: number, p: { x: number; z: number }, y: number): Beast => {
      const b = newBeast(kind, id, p.x, p.z, m.height(p.x, p.z, y));
      beasts.push(b);
      return b;
    };
    const base = { height: m.height, push: m.push, goal: null };
    const act = (b: Beast, range: Range): void => {
      if (live(b, dt, range, who)) this.noises.push({ noise: b.kind === 'hen' ? 'cluck' : b.kind === 'goat' ? 'goat' : 'meow', x: b.x, z: b.z });
    };
    const dark = night > 0.55;
    yards.forEach((h, k) => {
      const lot = plan(h);
      const inside = (x: number, z: number, room = 0.25): boolean => {
        const p = inward(h, x, z);
        return Math.abs(p.x) < lot.w - room && Math.abs(p.z) < lot.d - room;
      };
      for (let i = 0; i < HENS; i++) {
        const b = want(k * 10 + i) ?? put('hen', k * 10 + i, outward(h, 0.4 + (i % 2) * 1.2, 0.5 + i * 0.5), h.y + 1);
        // At dusk they go home to roost, just inside the little door.
        const roost = { ...outward(h, COOP.x + 0.35 * (i % 2 ? 1 : -1), COOP.z + COOP.d + 0.35 + 0.2 * (i >> 1)), near: 0.35 };
        act(b, { ...base, allows: inside, spot: (u, v) => outward(h, (u * 2 - 1) * (lot.w - 0.5), (v * 2 - 1) * (lot.d - 0.5)), sleepy: dark, goal: dark ? roost : null });
        if (!inside(b.x, b.z, 0)) Object.assign(b, outward(h, 0.5, 0.5));
      }
    });
    if (this.goat.tame || this.visiting) {
      const h = gardens[0] ?? yards[0];
      if (h) {
        const lot = plan(h);
        const fence = outward(h, -1.6, lot.d + 1.0);
        const round = (x: number, z: number): boolean => Math.hypot(x - h.x, z - h.z) < 16 && !m.wet(x, z) && !this.lot.homes.some((q) => within(q, x, z, 0.4)) && !this.lot.works.some((q) => within(q, x, z, 0.3));
        // She comes in from open ground in front of the garden, from where the way to the fence is clear.
        const open = (): { x: number; z: number } => {
          for (const far of [9, 7, 5, 3]) for (const a of [-0.7, 0.7, -0.3, 0.3, -1.1, 1.1, 0]) {
            const [x, z] = [-1.6 + Math.sin(a) * far, lot.d + 1 + Math.cos(a) * far];
            const clear = [0.25, 0.5, 0.75, 1].every((t) => {
              const p = outward(h, -1.6 + (x + 1.6) * t, lot.d + 1 + (z - lot.d - 1) * t);
              const [px, pz] = m.push(p.x, p.z, m.height(p.x, p.z, h.y + 1), 0.5);
              return round(p.x, p.z) && Math.hypot(px - p.x, pz - p.z) < 0.01;
            });
            if (clear) return outward(h, x, z);
          }
          return fence;
        };
        const b = want(100) ?? put('goat', 100, this.goat.tame ? fence : open(), h.y + 1);
        act(b, {
          ...base, allows: round, sleepy: dark && this.goat.tame, goal: this.goat.tame ? null : { ...fence, near: 0.8 },
          spot: (u, v) => ({ x: h.x + Math.cos(u * 6.283) * (5 + 8 * v), z: h.z + Math.sin(u * 6.283) * (5 + 8 * v) }),
        });
        if (Math.hypot(b.x - h.x, b.z - h.z) > 30) Object.assign(b, fence);
      }
    }
    if (this.cat && house) {
      const mat = outward(house, 1.35, -0.75);
      const b = want(200) ?? put('cat', 200, mat, house.y + 0.5);
      const dry = rain > 0.1 || dark;
      const room = (x: number, z: number): boolean => within(house, x, z, -0.35);
      // By day she keeps the steps; in the wet and the dark, the rug before the fire.
      act(b, {
        ...base, allows: room, sleepy: Math.hypot(b.x - mat.x, b.z - mat.z) < 0.4 && dry, goal: dry ? { ...mat, near: 0.35 } : null,
        spot: (u, v) => outward(house, -0.9 + u * 2.4, -1.5 + v * 2.9),
      });
      if (!within(house, b.x, b.z, -0.2)) Object.assign(b, mat);
    }
  }

  /** What each bed asks for just now. */
  needs(b: Bed): 'sow' | 'water' | 'pick' | null {
    if (!b.crop) return 'sow';
    if (b.grown >= 1) return 'pick';
    return b.wet <= 0 ? 'water' : null;
  }

  private sow(b: Bed, crop: Crop): void {
    Object.assign(b, { crop, grown: 0 });
    this.changes++;
  }

  private pick(b: Bed): void {
    const crop = b.crop!;
    const rule = CROPS[crop];
    this.gain(crop, rule.gives);
    if (rule.again) b.grown = rule.again;
    else Object.assign(b, { crop: null, grown: 0 });
    this.picked = true;
    this.changes++;
  }

  private bedDeed(h: HomeState, b: Bed, i: number): Deed {
    const at = BEDS[i]!;
    const p = outward(h, at.x, at.z);
    const id = `bed-${h.x.toFixed(1)}-${i}`;
    const need = this.needs(b);
    const base = { id: `${id}-${need}`, ...p, y: NaN, near: 2.3, tall: 5 };
    const sound = (noise: Cry): void => void this.noises.push({ noise, ...p });
    if (need === 'sow') {
      const crop = CROP_KINDS[this.seed % CROP_KINDS.length]!;
      const next = CROP_KINDS[(this.seed + 1) % CROP_KINDS.length]!;
      return {
        ...base, hold: true, label: `Hold to sow ${CROPS[crop].name}  (Q: ${CROPS[next].name})`, turn: () => this.seed++,
        act: (dt) => {
          if (!this.lot.labour(id, dt, 0.8, 'hands')) return;
          this.sow(b, crop);
          sound('dig');
          this.lot.once('sown', 'Sown. Water it, and it grows three times as fast. Rain does it for you.');
        },
      };
    }
    const name = CROPS[b.crop!].name;
    if (need === 'water') {
      return {
        ...base, hold: true, label: `Hold to water the ${name}`,
        act: (dt) => {
          if (!this.lot.labour(id, dt, 0.8, 'can')) return;
          b.wet = WATERING;
          sound('splash');
        },
      };
    }
    if (need === 'pick') {
      return {
        ...base, hold: true, label: `Hold to pick the ${name}`,
        act: (dt) => {
          if (!this.lot.labour(id, dt, 0.7, 'hands')) return;
          const first = !this.picked;
          const crop = b.crop!;
          this.pick(b);
          sound('pluck');
          if (first) this.lot.say(`The first ${CROPS[crop].name} from your own ground. Cook at the hearth in your house.`, true);
        },
      };
    }
    const short = (1 - b.grown) * CROPS[b.crop!].hours;
    const left = short <= b.wet ? short : b.wet + (short - b.wet) / DRY;
    return { ...base, faint: true, label: `The ${name} ${b.grown < 0.3 ? 'have just come up' : b.grown < 0.75 ? 'are growing well' : 'are nearly ready'}`, act: () => this.lot.say(`About ${Math.max(1, Math.round(left))} more hours${short > b.wet ? ', or far fewer if you keep it watered' : ''}. A sleep in your house passes the time.`) };
  }

  /** What can be done from here. */
  deeds(x: number, z: number): Deed[] {
    const list: Deed[] = [];
    for (const h of this.done('garden')) if (Math.hypot(h.x - x, h.z - z) < 9) this.bedsOf(h).forEach((b, i) => list.push(this.bedDeed(h, b, i)));
    for (const h of this.done('yard')) {
      if (Math.hypot(h.x - x, h.z - z) > 9) continue;
      const n = this.nestOf(h);
      const p = outward(h, COOP.x, COOP.z + COOP.d);
      list.push({
        id: `nest-${h.x.toFixed(1)}`, ...p, y: h.y + 0.75, near: 2.6, tall: 5, label: n.eggs ? `Collect ${counted('egg', n.eggs)}` : 'Look into the nests',
        act: () => {
          if (!n.eggs) return this.lot.say('Warm straw, and no eggs yet. Hens take their time.');
          this.gain('egg', n.eggs);
          n.eggs = 0;
          this.noises.push({ noise: 'pluck', ...p });
          this.lot.once('eggs', 'Still warm. Two of them make an omelette at the hearth.');
        },
      });
    }
    for (const b of this.beasts) if (Math.hypot(b.x - x, b.z - z) < 3.5 && !roosting(b)) list.push(this.beastDeed(b));
    for (const h of this.lot.homes) if (h.built >= HAS.inside && within(h, x, z)) list.push(...this.hearth(h));
    return list;
  }

  private beastDeed(b: Beast): Deed {
    const at = { id: `beast-${b.id}`, x: b.x, y: b.y + (b.kind === 'goat' ? 0.7 : 0.2), z: b.z, near: 2.1 };
    const fond = (noise: Cry): void => {
      b.glad = 2.2;
      this.noises.push({ noise, x: b.x, z: b.z });
    };
    if (b.kind === 'cat') return { ...at, faint: true, label: 'Stroke the cat', act: () => fond('purr') };
    if (b.kind === 'hen') return { ...at, near: 1.7, faint: true, label: 'Talk to the hen', act: () => fond('cluck') };
    if (!this.goat.tame) {
      const treat = (['carrot', 'cabbage'] as const).find((f) => this.larder[f] > 0);
      return {
        ...at, label: treat ? `Give the goat a ${treat}` : 'Look at the goat',
        act: () => {
          if (!treat) return this.lot.say('A wild goat, with her eye on your cabbages. She would do a great deal for a carrot.');
          this.gain(treat, -1);
          this.goat.tame = true;
          this.goat.milk = MILKING;
          fond('goat');
          this.lot.say('She eats it, leaf and all, and decides to stay. You have a goat now, and she can be milked every day.', true);
        },
      };
    }
    if (this.goat.milk >= MILKING) {
      return {
        ...at, hold: true, label: 'Hold to milk the goat',
        act: (dt) => {
          b.glad = 0.6;
          if (!this.lot.labour('milk', dt, 1.6, 'hands')) return;
          this.goat.milk = 0;
          this.gain('milk', 1);
          this.noises.push({ noise: 'splash', x: b.x, z: b.z });
        },
      };
    }
    return { ...at, faint: true, label: 'Scratch the goat behind the ears', act: () => fond('goat') };
  }

  /** Whether the larder holds what a dish takes. */
  can(d: Dish): boolean {
    return Object.entries(d.takes).every(([f, n]) => this.larder[f as Food] >= n);
  }

  private hearth(h: HomeState): Deed[] {
    const ready = DISHES.filter((d) => this.can(d));
    // Each meal is a new press.
    const at = { id: `cook-${this.meals}`, ...outward(h, HOUSE.hearth.x - 0.3, HOUSE.hearth.z), y: h.y + 0.7, near: 2.6, aim: 0.8 };
    if (!ready.length) {
      return [{ ...at, faint: true, label: 'Look at the hearth', act: () => this.lot.say(`Three carrots roast well over this fire, and two eggs make an omelette. ${this.done('garden').length ? '' : 'A garden would help. Press B outside to peg one out.'}`.trim()) }];
    }
    const d = ready[this.dish % ready.length]!;
    const next = ready[(this.dish + 1) % ready.length]!;
    const takes = listed(Object.entries(d.takes).map(([f, n]) => counted(f as Food, n)));
    return [{
      ...at, hold: true, label: `Hold to cook ${d.name}: ${takes}${ready.length > 1 ? `  (Q: ${next.name})` : ''}`, ...(ready.length > 1 ? { turn: () => void this.dish++ } : {}),
      act: (dt) => {
        if (!this.lot.labour('cook', dt, 2, 'hands')) return;
        for (const [f, n] of Object.entries(d.takes)) this.gain(f as Food, -n);
        this.noises.push({ noise: 'sizzle', ...outward(h, HOUSE.hearth.x, HOUSE.hearth.z) });
        const first = !this.cooked.has(d.id);
        this.cooked.add(d.id);
        this.fed = this.hours + FED;
        this.meals++;
        this.lot.say(`${d.says}${first ? ` That is dish ${this.cooked.size} of ${DISHES.length}.` : ''} You feel quick on your feet.`, true);
      },
    }];
  }

  /** Work for a companion, the nearest first. What you stand beside is left to you. */
  tasks(at: { x: number; z: number }, you: { x: number; z: number }): Task[] {
    const list: Task[] = [];
    const free = (p: { x: number; z: number }): boolean => Math.hypot(p.x - you.x, p.z - you.z) > 2.4;
    for (const h of this.done('garden')) {
      if (Math.hypot(h.x - at.x, h.z - at.z) > 70) continue;
      const beds = this.bedsOf(h);
      beds.forEach((b, i) => {
        const p = outward(h, BEDS[i]!.x, BEDS[i]!.z);
        const need = this.needs(b);
        if (!need || !free(p)) return;
        const same = (): boolean => this.needs(b) === need;
        list.push({
          id: `bed-${i}-${need}`, ...p, seconds: need === 'water' ? 1.4 : 1.2, says: need, how: need === 'pick' ? 'lift' : need,
          do: () => {
            if (!same()) return false;
            if (need === 'sow') this.sow(b, this.wanted());
            else if (need === 'water') b.wet = WATERING;
            else this.pick(b);
            this.noises.push({ noise: need === 'sow' ? 'dig' : need === 'water' ? 'splash' : 'pluck', ...p });
            return true;
          },
        });
      });
    }
    for (const h of this.done('yard')) {
      const n = this.nestOf(h);
      const p = outward(h, COOP.x, COOP.z + COOP.d + 0.7);
      if (n.eggs >= 3 && free(p) && Math.hypot(h.x - at.x, h.z - at.z) < 70) {
        list.push({ id: 'eggs', ...p, seconds: 1.2, how: 'lift', says: 'eggs', do: () => {
          if (!n.eggs) return false;
          this.gain('egg', n.eggs);
          n.eggs = 0;
          return true;
        } });
      }
    }
    const far = (t: Task): number => Math.hypot(t.x - at.x, t.z - at.z);
    return list.sort((a, b) => far(a) - far(b));
  }

  /** The seed there is least of, in the larder and in the ground. */
  private wanted(): Crop {
    const has = (c: Crop): number => this.larder[c] + [...this.beds.values()].flat().filter((b) => b.crop === c).length * CROPS[c].gives * (c === 'sunflower' ? 3 : 1) + hash2(CROP_KINDS.indexOf(c), 3, 9);
    return [...CROP_KINDS].sort((a, b) => has(a) - has(b))[0]!;
  }

  /** Lines for the journal. */
  get aims(): string[] {
    const list: string[] = [];
    const garden = this.done('garden')[0];
    if (garden) {
      const beds = this.done('garden').flatMap((h) => this.bedsOf(h));
      const count = (n: ReturnType<Farm['needs']>): number => beds.filter((b) => this.needs(b) === n).length;
      const parts = [[count('pick'), 'ready to pick'], [count('water'), 'thirsty'], [count('sow'), 'empty']].filter(([n]) => n).map(([n, w]) => `${n} ${w}`);
      list.push(parts.length ? `Your garden: ${listed(parts)}.` : 'Your garden is watered and growing.');
    }
    if (this.visiting) list.push('A wild goat stands at your garden fence. A carrot might settle it.');
    if (this.cooked.size) list.push(`You have cooked ${this.cooked.size} of ${DISHES.length} dishes. A meal makes you quicker for a while.`);
    return list;
  }

  /** The larder in a few words, or nothing. */
  get tally(): string {
    return FOODS.filter((f) => this.larder[f] > 0).map((f) => `${FOOD_NAMES[f][1][0]!.toUpperCase()}${FOOD_NAMES[f][1].slice(1).replace('ugs of milk', 'ugs of milk')} ${this.larder[f]}`).join('   ');
  }
}
