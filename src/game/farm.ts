import { clamp } from '../core/math.ts';
import { hash2 } from '../core/noise.ts';
import { live, newBeast, type Beast, type Range } from './beasts.ts';
import { MILL } from '../world/layout.ts';
import { comforts, roofed, COOP, inward, outward, plan, QUERN, SHED, whole, within, type HomeState } from './homes.ts';
import { SPINDLE } from './mill.ts';
import type { Deed } from './story.ts';

/** Things to eat, and to cook with. */
export const FOODS = ['carrot', 'cabbage', 'strawberry', 'sunflower', 'wheat', 'potato', 'pumpkin', 'egg', 'milk', 'flour', 'fish', 'coconut', 'banana', 'mango'] as const;
export type Food = (typeof FOODS)[number];
export type Larder = Record<Food, number>;
/** One of it, and many. */
export const FOOD_NAMES: Record<Food, readonly [string, string]> = {
  carrot: ['carrot', 'carrots'], cabbage: ['cabbage', 'cabbages'], strawberry: ['strawberry', 'strawberries'], sunflower: ['sunflower', 'sunflowers'],
  wheat: ['sheaf of wheat', 'sheaves of wheat'], potato: ['potato', 'potatoes'], pumpkin: ['pumpkin', 'pumpkins'],
  egg: ['egg', 'eggs'], milk: ['jug of milk', 'jugs of milk'], flour: ['bag of flour', 'bags of flour'], fish: ['helping of fish', 'helpings of fish'],
  coconut: ['coconut', 'coconuts'], banana: ['banana', 'bananas'], mango: ['mango', 'mangoes'],
};
export const emptyLarder = (): Larder => Object.fromEntries(FOODS.map((f) => [f, 0])) as Larder;

export type Crop = 'carrot' | 'cabbage' | 'strawberry' | 'sunflower' | 'wheat' | 'potato' | 'pumpkin';
/** Kinds of plot that have beds. */
export type Tilled = 'garden' | 'field';
export interface CropRule {
  /** Where it is sown. */
  on: Tilled;
  /** Many of them, as in "Sow carrots". */
  name: string;
  /** Island hours from seed to ripe when it never runs dry. */
  hours: number;
  gives: number;
  /** Plants that go on bearing start again from here. */
  again?: number;
}
export const CROPS: Record<Crop, CropRule> = {
  carrot: { on: 'garden', name: 'carrots', hours: 20, gives: 3 },
  cabbage: { on: 'garden', name: 'cabbages', hours: 28, gives: 2 },
  strawberry: { on: 'garden', name: 'strawberries', hours: 26, gives: 4, again: 0.55 },
  sunflower: { on: 'garden', name: 'sunflowers', hours: 32, gives: 2 },
  wheat: { on: 'field', name: 'wheat', hours: 30, gives: 6 },
  potato: { on: 'field', name: 'potatoes', hours: 24, gives: 6 },
  pumpkin: { on: 'field', name: 'pumpkins', hours: 40, gives: 3 },
};
export const CROP_KINDS = Object.keys(CROPS) as readonly Crop[];
export const SEEDS: Record<Tilled, readonly Crop[]> = { garden: CROP_KINDS.filter((c) => CROPS[c].on === 'garden'), field: CROP_KINDS.filter((c) => CROPS[c].on === 'field') };

/** One bed: what grows in it, how far along it is, 0 to 1, and island hours of water left. */
export interface Bed { crop: Crop | null; grown: number; wet: number }
export const newBed = (): Bed => ({ crop: null, grown: 0, wet: 0 });
/** Hours that one watering lasts, and how fast things grow without any. */
export const WATERING = 12;
const DRY = 0.35;

/** Where the beds of a garden and the strips of a field lie, in their own metres: middle, and half their size. */
export const BEDS: Record<Tilled, readonly { x: number; z: number; w: number; d: number }[]> = {
  garden: [-2.45, -0.82, 0.82, 2.45].flatMap((x) => [{ x, z: -1.45, w: 0.62, d: 0.92 }, { x, z: 1.2, w: 0.62, d: 0.92 }]),
  field: [-4.15, -1.6, 1.6, 4.15].flatMap((x) => [{ x, z: -2.15, w: 1.05, d: 1.65 }, { x, z: 1.75, w: 1.05, d: 1.65 }]),
};
export const tilled = (h: { kind?: string }): h is { kind: Tilled } => h.kind === 'garden' || h.kind === 'field';

export interface GardenState { beds: Bed[] }
/** Hours since the cow was last milked. */
export interface ByreState { milk: number }
export interface YardState { eggs: number; /** Hours until the next egg. */ next: number }

/** Dishes for the hearth. */
export interface Dish { id: string; name: string; takes: Partial<Record<Food, number>>; says: string }
export const DISHES: readonly Dish[] = [
  { id: 'roast', name: 'roast carrots', takes: { carrot: 3 }, says: 'Roast carrots, sweet and a little burnt at the ends.' },
  { id: 'soup', name: 'cabbage soup', takes: { cabbage: 1, carrot: 2 }, says: 'Cabbage soup. It steams up both windows.' },
  { id: 'omelette', name: 'an omelette', takes: { egg: 2 }, says: 'An omelette, folded over and golden.' },
  { id: 'pumpkin', name: 'pumpkin soup', takes: { pumpkin: 1, milk: 1 }, says: 'Pumpkin soup, thick enough for the spoon to stand in.' },
  { id: 'bread', name: 'a loaf of bread', takes: { flour: 2 }, says: 'Bread from your own field. The whole house smells of it.' },
  { id: 'pie', name: 'a potato pie', takes: { potato: 4, flour: 1, milk: 1 }, says: 'A potato pie with a lid that cracks when you cut it.' },
  { id: 'pancakes', name: 'pancakes', takes: { flour: 1, egg: 1, milk: 1 }, says: 'Pancakes. The first one always sticks, and somebody always eats it.' },
  { id: 'grilled', name: 'fish on the coals', takes: { fish: 2 }, says: 'Fish on the coals, with the skin crackling.' },
  { id: 'chowder', name: 'chowder', takes: { fish: 2, potato: 2, milk: 1 }, says: 'Chowder. You could sail a small boat across it.' },
  { id: 'fishpie', name: 'a fish pie', takes: { fish: 3, flour: 1, egg: 1 }, says: 'Fish pie. The cat has suddenly remembered that you are friends.' },
  { id: 'cream', name: 'strawberries and cream', takes: { strawberry: 4, milk: 1 }, says: 'Strawberries and cream, and nobody speaks until the bowls are empty.' },
  { id: 'baked', name: 'baked bananas', takes: { banana: 3 }, says: 'Bananas baked in their skins, soft as honey.' },
  { id: 'salad', name: 'a fruit bowl', takes: { mango: 2, banana: 1, coconut: 1 }, says: 'Mango, banana and coconut in half a shell. It tastes of a much warmer island.' },
  { id: 'curry', name: 'coconut fish curry', takes: { fish: 2, coconut: 1 }, says: 'Fish simmered in coconut milk. You scrape the pot, and then each other’s bowls.' },
  { id: 'bananabread', name: 'banana bread', takes: { banana: 2, flour: 1, egg: 1 }, says: 'Banana bread. It is gone before it is cold.' },
  { id: 'chutney', name: 'potatoes with mango chutney', takes: { potato: 2, mango: 1 }, says: 'Hot potatoes, sharp and sweet with mango.' },
];
/** Hours that a good meal keeps you quick on your feet. */
export const FED = 9;
/** And a piece of fresh fruit. */
const SNACK = 3;

export interface FarmState {
  larder: Larder;
  gardens: GardenState[];
  yards: YardState[];
  fields: GardenState[];
  byres: ByreState[];
  goat: { tame: boolean; milk: number };
  cat: boolean;
  /** Dishes that have been cooked, by name. */
  cooked: string[];
  /** The island hour until which the last meal lasts. */
  fed: number;
  /** Something has been picked. */
  picked: boolean;
}
export const newFarm = (): FarmState => ({ larder: emptyLarder(), gardens: [], yards: [], fields: [], byres: [], goat: { tame: false, milk: 0 }, cat: false, cooked: [], fed: 0, picked: false });

/** Work that a companion can take off your hands. */
export interface Task {
  id: string;
  x: number;
  z: number;
  /** Said to whoever has to hold still for it. */
  wait?(): void;
  how: 'sow' | 'water' | 'lift' | 'milk';
  seconds: number;
  /** What there is to say about it. */
  says: 'sow' | 'water' | 'pick' | 'eggs' | 'milk';
  /** True when there was still something to do. */
  do(): boolean;
}

export type Cry = 'cluck' | 'goat' | 'purr' | 'meow' | 'splash' | 'dig' | 'pluck' | 'sizzle' | 'moo' | 'grind';

/** A hen inside her house, whom nobody sees. */
export const roosting = (b: Beast): boolean => b.kind === 'hen' && b.rest > 0.7;

const CALLS: Record<Beast['kind'], Cry> = { hen: 'cluck', goat: 'goat', cat: 'meow', cow: 'moo', calf: 'moo', deer: 'goat', rabbit: 'cluck' };
/** Animals that stop your feet: half the length of the back, and half its width. */
const BULK: Partial<Record<Beast['kind'], { long: number; wide: number }>> = { cow: { long: 0.62, wide: 0.34 }, calf: { long: 0.32, wide: 0.2 }, goat: { long: 0.3, wide: 0.19 } };
/** The most that animals move anybody in one step. */
const SHOVE = 0.25;
const HENS = 4;
const LAY = 7;
/** Where the hens are fed, in the yard's own metres. */
export const TROUGH = { x: 1.5, z: 0.4 } as const;
const MOST_EGGS = 6;
const MILKING = 20;
/** Seconds that empty beds are left to you while you stand by them. */
const CHOOSE = 25;
const listed = (words: readonly string[]): string => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0] ?? '');
export const counted = (f: Food, n: number): string => `${n} ${FOOD_NAMES[f][n === 1 ? 0 : 1]}`;

/** What a farm needs from the rest of the homestead. */
export interface Lot {
  /** Every house that somebody can live in. */
  houses(): readonly HomeState[];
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
  readonly byres = new Map<HomeState, ByreState>();
  /** Whether the stones of Gannet Mill are turning. */
  mill = (): boolean => false;
  readonly goat: { tame: boolean; milk: number };
  cat: boolean;
  readonly cooked: Set<string>;
  fed: number;
  picked: boolean;
  readonly beasts: Beast[] = [];
  readonly noises: { noise: Cry; x: number; z: number }[] = [];
  /** Counts what is sown and picked, for the picture. */
  changes = 1;
  /** Which seed and which dish are in hand. */
  private readonly seed: Record<Tilled, number> = { garden: 0, field: 0 };
  private dish = 0;
  /** Seconds since you last sowed something, or since there was new ground. */
  private unsown = 0;
  /** You were in a garden or a field a moment ago. */
  private among = false;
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
    const turn = { garden: 0, field: 0, yard: 0, byre: 0 };
    for (const h of lot.works) {
      if (tilled(h)) this.beds.set(h, (h.kind === 'garden' ? state.gardens : state.fields)[turn[h.kind]++]?.beds.map((b) => ({ ...b })) ?? BEDS[h.kind].map(newBed));
      if (h.kind === 'yard') this.nests.set(h, { ...(state.yards[turn.yard++] ?? { eggs: 0, next: LAY }) });
      if (h.kind === 'byre') this.byres.set(h, { ...(state.byres[turn.byre++] ?? { milk: MILKING }) });
    }
  }

  get state(): FarmState {
    const { works } = this.lot;
    const beds = (kind: Tilled): GardenState[] => works.filter((h) => h.kind === kind).map((h) => ({ beds: this.bedsOf(h).map((b) => ({ ...b })) }));
    return {
      larder: { ...this.larder }, goat: { ...this.goat }, cat: this.cat, cooked: [...this.cooked], fed: this.fed, picked: this.picked,
      gardens: beds('garden'), fields: beds('field'), byres: works.filter((h) => h.kind === 'byre').map((h) => ({ ...this.byreOf(h) })),
      yards: works.filter((h) => h.kind === 'yard').map((h) => ({ ...this.nestOf(h) })),
    };
  }

  /** What the larder holds, in words. */
  get shelf(): string {
    return listed(FOODS.filter((f) => this.larder[f] > 0).map((f) => counted(f, this.larder[f])));
  }

  bedsOf(h: HomeState): Bed[] {
    let b = this.beds.get(h);
    if (!b) this.beds.set(h, b = BEDS[h.kind === 'field' ? 'field' : 'garden'].map(newBed));
    return b;
  }

  nestOf(h: HomeState): YardState {
    let n = this.nests.get(h);
    if (!n) this.nests.set(h, n = { eggs: 0, next: LAY });
    return n;
  }

  byreOf(h: HomeState): ByreState {
    let n = this.byres.get(h);
    if (!n) this.byres.set(h, n = { milk: MILKING });
    return n;
  }

  /** Gardens and fields that are finished. */
  private get ground(): HomeState[] {
    return [...this.done('garden'), ...this.done('field')];
  }

  private done(kind: HomeState['kind']): HomeState[] {
    return this.lot.works.filter((h) => h.kind === kind && h.built >= whole(h));
  }

  /** Waters every bed of the plots that fit. Gives how many were dry. */
  drench(fits: (h: HomeState) => boolean): number {
    let n = 0;
    for (const h of this.ground.filter(fits)) for (const b of this.bedsOf(h)) {
      if (!b.crop || b.grown >= 1) continue;
      if (b.wet <= 0) n++;
      b.wet = WATERING;
      this.changes++;
    }
    return n;
  }

  /** How many beds of these plots are dry. */
  thirst(fits: (h: HomeState) => boolean): number {
    return this.ground.filter(fits).flatMap((h) => this.bedsOf(h)).filter((b) => b.crop && b.grown < 1 && b.wet <= 0).length;
  }

  gain(f: Food, n: number): void {
    this.larder[f] = Math.min(999, this.larder[f] + n);
  }

  /** Something fresh, eaten standing up. */
  snack(): void {
    this.fed = Math.max(this.fed, this.hours + SNACK);
  }

  /** You have slept here. A cat notices such things, and she likes the first house best. */
  slept(h: HomeState): void {
    if (this.cat || h !== this.lot.houses()[0]) return;
    this.cat = true;
    this.lot.say('A grey cat sits by the hearth, as if the house had always been hers.', true);
  }

  /** `rain` is 0 to 1, `night` too. */
  step(dt: number, hours: number, rain: number, night: number, who: readonly { x: number; y: number; z: number }[]): void {
    this.unsown += dt;
    const past = this.hours < 0 ? 0 : Math.max(0, hours - this.hours);
    this.hours = hours;
    for (const h of this.ground) {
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
    for (const h of this.done('byre')) {
      const n = this.byreOf(h);
      n.milk = Math.min(MILKING, n.milk + past);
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
    const house = this.lot.houses()[0];
    const { meadow: m, beasts } = this;
    const want = (id: number): Beast | undefined => beasts.find((b) => b.id === id);
    const put = (kind: Beast['kind'], id: number, p: { x: number; z: number }, y: number): Beast => {
      const b = newBeast(kind, id, p.x, p.z, m.height(p.x, p.z, y));
      beasts.push(b);
      return b;
    };
    const base = { height: m.height, push: m.push, goal: null };
    const act = (b: Beast, range: Range): void => {
      if (live(b, dt, range, who)) this.noises.push({ noise: CALLS[b.kind], x: b.x, z: b.z });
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
    this.done('byre').forEach((h, k) => {
      const lot = plan(h);
      const inside = (x: number, z: number): boolean => {
        const p = inward(h, x, z);
        return Math.abs(p.x) < lot.w - 0.75 && Math.abs(p.z) < lot.d - 0.75 && !(Math.abs(p.x - SHED.x) > SHED.w - 0.75 && Math.abs(p.x - SHED.x) < SHED.w + 0.75 && p.z < SHED.z + SHED.d + 0.5);
      };
      const cow = want(300 + k * 2) ?? put('cow', 300 + k * 2, outward(h, 2.4, 0.4), h.y + 1);
      const calf = want(301 + k * 2) ?? put('calf', 301 + k * 2, outward(h, 2.6, 2.2), h.y + 1);
      const shed = { ...outward(h, SHED.x - 0.75, SHED.z + 0.35), near: 0.4 };
      const home = dark || rain > 0.3;
      // To the front of the shed first, then in under the roof.
      const way = (b: Beast, at: typeof shed): typeof shed => {
        const p = inward(h, b.x, b.z);
        return p.z > SHED.z + SHED.d + 0.3 && Math.abs(p.x - SHED.x) > 1.0 || p.x > SHED.x + SHED.w ? { ...outward(h, SHED.x, SHED.z + SHED.d + 1.3), near: 0.35 } : at;
      };
      // Out of the shed they go straight ahead, clear of its walls.
      const ahead = (b: Beast, v: number): { x: number; z: number } | null => {
        const p = inward(h, b.x, b.z);
        return p.z < SHED.z + SHED.d + 0.6 && Math.abs(p.x - SHED.x) < SHED.w + 0.2 ? outward(h, SHED.x + (p.x - SHED.x) * 0.4, SHED.z + SHED.d + 1.4 + v * 1.8) : null;
      };
      act(cow, { ...base, allows: inside, spot: (u, v) => ahead(cow, v) ?? outward(h, -1.0 + u * 5, -0.6 + v * 3.9), sleepy: home, goal: home ? way(cow, shed) : null });
      // The calf stays near her.
      const [c, s] = [Math.cos(cow.yaw), Math.sin(cow.yaw)];
      act(calf, {
        ...base, allows: inside, spot: (u, v) => ahead(calf, v) ?? ({ x: cow.x + (c * 1.3 + s * (u - 0.3)) * (v < 0.5 ? 1 : -1), z: cow.z + (-s * 1.3 + c * (u - 0.3)) * (v < 0.5 ? 1 : -1) }),
        sleepy: home, goal: home ? way(calf, { ...outward(h, SHED.x + 0.95, SHED.z + 0.4), near: 0.4 }) : Math.hypot(calf.x - cow.x, calf.z - cow.z) > 3.4 ? { x: cow.x, z: cow.z, near: 2.2 } : null,
      });
      for (const [b, x, z] of [[cow, 2.4, 0.4], [calf, 2.6, 2.2]] as const) if (!within(h, b.x, b.z, -0.2)) Object.assign(b, outward(h, x, z));
    });
    if (this.goat.tame || this.visiting) {
      const h = gardens[0] ?? yards[0];
      if (h) {
        const lot = plan(h);
        const fence = outward(h, -1.6, lot.d + 1.0);
        const round = (x: number, z: number): boolean => Math.hypot(x - h.x, z - h.z) < 16 && !m.wet(x, z) && !this.lot.houses().some((q) => within(q, x, z, 0.4)) && !this.lot.works.some((q) => within(q, x, z, 0.3));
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
      // On the rug before the fire, or wherever there is room.
      const drawn = house.kind === 'hall' ? comforts(house) : null;
      const near = drawn && (drawn.floor.find((p) => drawn.fires[0] && Math.hypot(p.x - drawn.fires[0].x, p.z - drawn.fires[0].z) < 2.6) ?? drawn.floor[0]);
      const mat = near ?? outward(house, 1.35, -0.75);
      const b = want(200) ?? put('cat', 200, mat, house.y + 0.5);
      const dry = rain > 0.1 || dark;
      const room = (x: number, z: number): boolean => (drawn ? roofed(house, x, house.y + 0.1, z) : within(house, x, z, -0.35));
      // By day she keeps the steps; in the wet and the dark, the rug before the fire.
      act(b, {
        ...base, allows: room, sleepy: Math.hypot(b.x - mat.x, b.z - mat.z) < 0.4 && dry, goal: dry ? { ...mat, near: 0.35 } : null,
        spot: (u, v) => (drawn?.floor.length ? drawn.floor[Math.floor(u * 0.999 * drawn.floor.length)]! : outward(house, -0.9 + u * 2.4, -1.5 + v * 2.9)),
      });
      if (!within(house, b.x, b.z, drawn ? 0 : -0.2)) Object.assign(b, { x: mat.x, z: mat.z });
    }
  }

  /** Keeps people out of the larger animals. */
  push(x: number, z: number, y: number, radius: number): [number, number] {
    const from = [x, z] as const;
    for (const b of this.beasts) {
      const bulk = BULK[b.kind];
      if (!bulk || Math.abs(x - b.x) > 2 || Math.abs(z - b.z) > 2 || Math.abs(y - b.y) > 1.2) continue;
      // The nearest spot along its back.
      const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
      const along = clamp(-(x - b.x) * s - (z - b.z) * c, -bulk.long, bulk.long);
      const [dx, dz] = [x - (b.x - s * along), z - (b.z - c * along)];
      const d = Math.hypot(dx, dz);
      const min = bulk.wide + radius;
      if (d >= min) continue;
      if (d > 1e-4) [x, z] = [x + (dx / d) * (min - d), z + (dz / d) * (min - d)];
      else [x, z] = [x + c * min, z - s * min];
    }
    // Two animals at once must not shove anybody through a fence.
    const far = Math.hypot(x - from[0], z - from[1]);
    return far > SHOVE ? [from[0] + ((x - from[0]) / far) * SHOVE, from[1] + ((z - from[1]) / far) * SHOVE] : [x, z];
  }

  /** What each bed asks for just now. */
  needs(b: Bed): 'sow' | 'water' | 'pick' | null {
    if (!b.crop) return 'sow';
    if (b.grown >= 1) return 'pick';
    return b.wet <= 0 ? 'water' : null;
  }

  /** The choice of seed is yours for a while. */
  leave(): void {
    this.unsown = 0;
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
    const kind = h.kind === 'field' ? 'field' : 'garden';
    const seeds = SEEDS[kind];
    const at = BEDS[kind][i]!;
    const p = outward(h, at.x, at.z);
    const id = `bed-${h.x.toFixed(1)}-${i}`;
    const need = this.needs(b);
    const base = { id: `${id}-${need}`, ...p, y: NaN, near: kind === 'field' ? 2.9 : 2.3, tall: 5 };
    const sound = (noise: Cry): void => void this.noises.push({ noise, ...p });
    if (need === 'sow') {
      const crop = seeds[this.seed[kind] % seeds.length]!;
      const next = seeds[(this.seed[kind] + 1) % seeds.length]!;
      return {
        ...base, hold: true, label: `Hold to sow ${CROPS[crop].name}  (Q: ${CROPS[next].name})`, turn: () => void this.seed[kind]++,
        act: (dt) => {
          if (!this.lot.labour(id, dt, 0.8, 'hands')) return;
          this.sow(b, crop);
          this.leave();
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
          this.leave();
          sound('pluck');
          if (first) this.lot.say(`The first ${CROPS[crop].name} from your own ground. Cook at the hearth in your house.`, true);
        },
      };
    }
    const short = (1 - b.grown) * CROPS[b.crop!].hours;
    const left = short <= b.wet ? short : b.wet + (short - b.wet) / DRY;
    const [has, is] = b.crop === 'wheat' ? ['has', 'is'] : ['have', 'are'];
    return { ...base, faint: true, label: `The ${name} ${b.grown < 0.3 ? `${has} just come up` : b.grown < 0.75 ? `${is} growing well` : `${is} nearly ready`}`, act: () => this.lot.say(`About ${Math.max(1, Math.round(left))} more hours${short > b.wet ? ', or far fewer if you keep it watered' : ''}. A sleep in your house passes the time.`) };
  }

  /** What can be done from here. */
  deeds(x: number, z: number, y = NaN): Deed[] {
    const list: Deed[] = [];
    for (const h of this.ground) if (Math.hypot(h.x - x, h.z - z) < 11) this.bedsOf(h).forEach((b, i) => list.push(this.bedDeed(h, b, i)));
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
    for (const h of this.done('yard')) {
      const n = this.nestOf(h);
      const p = outward(h, TROUGH.x, TROUGH.z);
      if (this.larder.sunflower < 1 || n.eggs >= MOST_EGGS || Math.hypot(p.x - x, p.z - z) > 3) continue;
      list.push({
        id: `trough-${h.x.toFixed(1)}`, ...p, y: h.y + 0.2, near: 2.2, label: 'Give the hens a sunflower',
        act: () => {
          this.gain('sunflower', -1);
          n.next -= LAY * 2;
          this.noises.push({ noise: 'cluck', ...p });
          this.lot.say('Nothing makes a hen lay like sunflower seeds.');
        },
      });
    }
    for (const h of this.done('field')) {
      const p = outward(h, QUERN.x, QUERN.z);
      if (Math.hypot(p.x - x, p.z - z) < 4) list.push(this.grind({ id: 'quern', ...p, y: h.y + 0.6, near: 2.1 }, 'the quern', 2, 1, 'A hand quern. Two sheaves of wheat make a bag of flour, and Gannet Mill does it with one.'));
    }
    const stones = { x: MILL.x + SPINDLE.x, z: MILL.z + SPINDLE.z };
    if (Math.hypot(stones.x - x, stones.z - z) < 4) {
      list.push(this.mill() ? this.grind({ id: 'stones', ...stones, y: MILL.y + 1.2, near: 2.6 }, 'the mill', 1, 1, 'The stone turns and turns, and waits for wheat. A field would give it some.')
        : { id: 'stones', ...stones, y: MILL.y + 1.2, near: 2.6, faint: true, label: 'Look at the millstone', act: () => this.lot.say('It grinds wheat twice as well as a quern does, whenever the sails turn.') });
    }
    for (const b of this.beasts) if (Math.hypot(b.x - x, b.z - z) < 3.5 && !roosting(b)) list.push(this.beastDeed(b));
    for (const h of this.lot.houses()) comforts(h).fires.forEach((f, n) => {
      if (Math.hypot(f.x - x, f.z - z) < 4 && within(h, x, z) && !(Math.abs(f.y - y) > 1.2)) list.push(...this.hearth(f, n));
    });
    return list;
  }

  /** Wheat into flour: so many sheaves for so many bags. */
  private grind(at: { id: string; x: number; y: number; z: number; near: number }, where: string, takes: number, gives: number, bare: string): Deed {
    if (this.larder.wheat < takes) return { ...at, faint: true, label: `Look at ${where}`, act: () => this.lot.say(bare) };
    return {
      ...at, hold: true, label: `Hold to grind wheat at ${where}: ${counted('wheat', takes)} for ${counted('flour', gives)}`,
      act: (dt) => {
        if (!this.lot.labour(at.id, dt, 1.1, 'hands')) return;
        this.gain('wheat', -takes);
        this.gain('flour', gives);
        this.noises.push({ noise: 'grind', x: at.x, z: at.z });
        this.lot.once('flour', 'Flour. Two bags bake a loaf at the hearth.');
      },
    };
  }

  private beastDeed(b: Beast): Deed {
    const at = { id: `beast-${b.id}`, x: b.x, y: b.y + (b.kind === 'cow' ? 0.95 : b.kind === 'goat' || b.kind === 'calf' ? 0.7 : 0.2), z: b.z, near: b.kind === 'cow' ? 2.6 : 2.1 };
    const fond = (noise: Cry): void => {
      b.glad = 2.2;
      this.noises.push({ noise, x: b.x, z: b.z });
    };
    if (b.kind === 'cat') return { ...at, faint: true, label: 'Stroke the cat', act: () => fond('purr') };
    if (b.kind === 'hen') return { ...at, near: 1.7, faint: true, label: 'Talk to the hen', act: () => fond('cluck') };
    if (b.kind === 'calf') return { ...at, faint: true, label: 'Pat the calf', act: () => fond('moo') };
    if (b.kind === 'cow') {
      const h = this.done('byre')[(b.id - 300) / 2];
      const n = h && this.byreOf(h);
      if (!n || n.milk < MILKING) return { ...at, faint: true, label: 'Pat the cow', act: () => fond('moo') };
      return {
        ...at, hold: true, label: 'Hold to milk the cow',
        act: (dt) => {
          b.glad = 0.6;
          if (!this.lot.labour('milk-cow', dt, 2, 'hands')) return;
          n.milk = 0;
          this.gain('milk', 3);
          this.noises.push({ noise: 'splash', x: b.x, z: b.z });
        },
      };
    }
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

  private hearth(h: { x: number; y: number; z: number; turn: number }, n: number): Deed[] {
    const ready = DISHES.filter((d) => this.can(d));
    // Each meal is a new press.
    const at = { id: `cook-${this.meals}-${n}`, ...outward(h, 0, 0.3), y: h.y + 0.7, near: 2.6, aim: 0.8 };
    if (!ready.length) {
      return [{ ...at, faint: true, label: 'Look at the hearth', act: () => this.lot.say(`Three carrots roast well over this fire, two eggs make an omelette, and fish is good straight off the coals. ${this.done('garden').length ? '' : 'A garden would help. Press B outside to peg one out.'}`.trim()) }];
    }
    const d = ready[this.dish % ready.length]!;
    const next = ready[(this.dish + 1) % ready.length]!;
    const takes = listed(Object.entries(d.takes).map(([f, n]) => counted(f as Food, n)));
    return [{
      ...at, hold: true, label: `Hold to cook ${d.name}: ${takes}${ready.length > 1 ? `  (Q: ${next.name})` : ''}`, ...(ready.length > 1 ? { turn: () => void this.dish++ } : {}),
      act: (dt) => {
        if (!this.lot.labour('cook', dt, 2, 'hands')) return;
        for (const [f, n] of Object.entries(d.takes)) this.gain(f as Food, -n);
        this.noises.push({ noise: 'sizzle', x: h.x, z: h.z });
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
    // Somebody who comes back to a garden gets to choose again.
    const among = this.ground.some((h) => within(h, you.x, you.z, 3));
    if (among && !this.among) this.leave();
    this.among = among;
    const free = (p: { x: number; z: number }): boolean => Math.hypot(p.x - you.x, p.z - you.z) > 2.4;
    for (const h of this.ground) {
      if (Math.hypot(h.x - at.x, h.z - at.z) > 70) continue;
      const kind = h.kind === 'field' ? 'field' : 'garden';
      const beds = this.bedsOf(h);
      // Whoever stands in a garden wants to choose what grows there.
      const yours = this.unsown < CHOOSE && within(h, you.x, you.z, 3);
      beds.forEach((b, i) => {
        const p = outward(h, BEDS[kind][i]!.x, BEDS[kind][i]!.z);
        const need = this.needs(b);
        if (!need || !free(p) || (need === 'sow' && yours)) return;
        const same = (): boolean => this.needs(b) === need;
        list.push({
          id: `${kind}-${h.x.toFixed(0)}-${h.z.toFixed(0)}-${i}-${need}`, ...p, seconds: need === 'water' ? 1.4 : 1.2, says: need, how: need === 'pick' ? 'lift' : need,
          do: () => {
            if (!same()) return false;
            if (need === 'sow') this.sow(b, this.wanted(kind));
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
        list.push({ id: `eggs-${h.x.toFixed(0)}-${h.z.toFixed(0)}`, ...p, seconds: 1.2, how: 'lift', says: 'eggs', do: () => {
          if (!n.eggs) return false;
          this.gain('egg', n.eggs);
          n.eggs = 0;
          return true;
        } });
      }
    }
    for (const h of this.done('byre')) {
      const n = this.byreOf(h);
      const cow = this.beasts.find((b) => b.id === 300 + this.done('byre').indexOf(h) * 2);
      // She milks when the cow stands still in the open.
      if (n.milk < MILKING || !cow || cow.rest > 0.1 || inward(h, cow.x, cow.z).z < 0 || !free(cow) || Math.hypot(h.x - at.x, h.z - at.z) > 70) continue;
      list.push({ id: `milk-${h.x.toFixed(0)}-${h.z.toFixed(0)}`, get x() { return cow.x; }, get z() { return cow.z; }, wait: () => (cow.glad = 0.6), seconds: 2.2, how: 'milk', says: 'milk', do: () => {
        if (n.milk < MILKING) return false;
        cow.glad = 0.5;
        n.milk = 0;
        this.gain('milk', 3);
        return true;
      } });
    }
    const far = (t: Task): number => Math.hypot(t.x - at.x, t.z - at.z);
    return list.sort((a, b) => far(a) - far(b));
  }

  /** The seed there is least of, in the larder and in the ground. */
  private wanted(kind: Tilled): Crop {
    const has = (c: Crop): number => this.larder[c] + [...this.beds.values()].flat().filter((b) => b.crop === c).length * CROPS[c].gives * (c === 'sunflower' ? 3 : 1) + hash2(CROP_KINDS.indexOf(c), 3, 9);
    return [...SEEDS[kind]].sort((a, b) => has(a) - has(b))[0]!;
  }

  /** Lines for the journal. */
  get aims(): string[] {
    const list: string[] = [];
    for (const kind of ['garden', 'field'] as const) {
      const beds = this.done(kind).flatMap((h) => this.bedsOf(h));
      if (!beds.length) continue;
      const count = (n: ReturnType<Farm['needs']>): number => beds.filter((b) => this.needs(b) === n).length;
      const parts = [[count('pick'), 'ready to pick'], [count('water'), 'thirsty'], [count('sow'), 'empty']].filter(([n]) => n).map(([n, w]) => `${n} ${w}`);
      list.push(parts.length ? `Your ${kind}: ${listed(parts)}.` : `Your ${kind} is watered and growing.`);
    }
    if (this.visiting) list.push('A wild goat stands at your garden fence. A carrot might settle it.');
    if (this.cooked.size) list.push(`You have cooked ${this.cooked.size} of ${DISHES.length} dishes. A meal makes you quicker for a while.`);
    return list;
  }

}
