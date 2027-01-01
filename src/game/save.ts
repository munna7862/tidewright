import { MOST_BITS, MOST_HALLS } from './halls.ts';
import { HALF, place, WRECK_SITES } from '../world/layout.ts';
import type { Spot } from '../world/streams.ts';
import { newLight, NOTCHES, type LightState } from './light.ts';
import { newDial, REACH, type DialState } from './dial.ts';
import { BUILT_BOATS, newBoat, type BoatState, type BuiltBoat } from './boat.ts';
import { MOORED, newLock, type LockState } from './lock.ts';
import { newCrew, type CrewState } from './crew.ts';
import { newCycle, type CycleState } from './cycle.ts';
import { GUESTS, newGuests, type GuestName, type GuestState } from './guests.ts';
import { CRATES, newWreck, pickSite, type WreckState } from './wreck.ts';
import { FISH, FISH_KINDS, type AnglingState } from './angling.ts';
import { CROP_KINDS, BEDS, DISHES, emptyLarder, FOODS, WATERING, type Crop, type FarmState } from './farm.ts';
import { FRIENDS, type Friend, type MindsState, MOST_MEMORIES, WISHES } from './minds.ts';
import { type HeartState, newHearts, WOMEN, type Woman } from './hearts.ts';
import { FEST_SITES, type FestState, newFest } from './fest.ts';
import { LAMP_KINDS, MOST_LAMPS, type LightsState } from './lights.ts';
import { KINDS, plan, PLANS, type HomeState } from './homes.ts';
import { MOST_HOMES, type HomesteadState } from './homestead.ts';
import { DAMP, MOST_PLANTED, type GroveState } from './grove.ts';
import { TREE_KINDS } from './woods.ts';
import { newMill, type MillState } from './mill.ts';

/** Everything that is remembered between visits. */
export interface Save {
  version: 1;
  hours: number;
  x: number;
  /** Height of the feet: which storey you are on. Older saves do not have it. */
  y: number | null;
  z: number;
  yaw: number;
  /** Wheels picked up but not fitted, by their teeth. */
  carried: number[];
  /** Wheels that no longer lie where they were found. */
  taken: number[];
  places: string[];
  /** Things for the lighthouse: all that were picked up, and those still in your bag. */
  found: Thing[];
  bag: Thing[];
  light: LightState;
  lock: LockState;
  boat: BoatState;
  /** Boats you have built, and which of all of them is yours just now: 0 is the first. */
  fleet: { boats: BoatState[]; mine: number };
  dial: DialState;
  /** You have read what is cut into the beam of the mill. */
  beam: boolean;
  mill: MillState;
  homestead: HomesteadState;
  /** Ground that was built on or planted before the streams came, which they leave alone. */
  kept: Spot[];
  crew: CrewState;
  cycle: CycleState;
  wreck: WreckState;
  /** What Juno, Tam, Tori, Kira and Lyra remember and want; absent in games from before they did. */
  minds?: MindsState;
  guests: GuestState;
  /** The festival on the beach; absent in games from before there was one. */
  fest?: FestState;
}

export const THINGS = ['oil', 'panel', 'windlass'] as const;
export type Thing = (typeof THINGS)[number];

const KEY = 'tidewright.save';
/** Every pinion on the island. The puzzle needs each one exactly once. */
export const WHEELS = [32, 28, 22, 18] as const;

const START = place('landing');

const number = (v: unknown, lo: number, hi: number, other: number): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : other;

const record = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? v as Record<string, unknown> : {});
const array = (v: unknown, most: number): unknown[] => (Array.isArray(v) ? v.slice(0, most) : []);

function readFarm(v: unknown): FarmState {
  const f = record(v);
  const goat = record(f.goat);
  const larder = record(f.larder);
  const crop = (c: unknown): Crop | null => CROP_KINDS.find((k) => k === c) ?? null;
  return {
    larder: Object.fromEntries(Object.keys(emptyLarder()).map((k) => [k, Math.floor(number(larder[k], 0, 999, 0))])) as FarmState['larder'],
    ...Object.fromEntries((['garden', 'field'] as const).map((kind) => [`${kind}s`, array(f[`${kind}s`], PLANS[kind].most).map((g) => {
      const beds = array(record(g).beds, BEDS[kind].length).map(record);
      return { beds: BEDS[kind].map((_, i) => ({ crop: crop(beds[i]?.crop), grown: number(beds[i]?.grown, 0, 1, 0), wet: number(beds[i]?.wet, 0, WATERING, 0) })) };
    })])) as Pick<FarmState, 'gardens' | 'fields'>,
    byres: array(f.byres, PLANS.byre.most).map(record).map((b) => ({ milk: number(b.milk, 0, 99, 0) })),
    yards: array(f.yards, PLANS.yard.most).map(record).map((y) => ({ eggs: Math.floor(number(y.eggs, 0, 99, 0)), next: number(y.next, 0, 99, 0) })),
    goat: { tame: goat.tame === true, milk: number(goat.milk, 0, 99, 0) },
    cat: f.cat === true, picked: f.picked === true, fed: number(f.fed, 0, 1e7, 0),
    cooked: DISHES.map((d) => d.id).filter((d) => array(f.cooked, 99).includes(d)),
  };
}

function readGrove(v: unknown): GroveState {
  const g = record(v);
  const s = record(g.seedlings);
  return {
    seedlings: Object.fromEntries(TREE_KINDS.map((k) => [k, Math.floor(number(s[k], 0, 9999, 0))])) as GroveState['seedlings'],
    trees: array(g.trees, MOST_PLANTED).map(record)
      .map((t) => ({ kind: TREE_KINDS.find((k) => k === t.kind)!, x: number(t.x, -HALF, HALF, NaN), z: number(t.z, -HALF, HALF, NaN), grown: number(t.grown, 0, 1, 0), wet: number(t.wet, 0, DAMP, 0), ...(typeof t.bare === 'number' && Number.isFinite(t.bare) && { bare: t.bare }) }))
      .filter((t) => t.kind && !Number.isNaN(t.x + t.z)),
  };
}

function readAngling(v: unknown): AnglingState {
  const a = record(v);
  const caught = record(a.caught);
  return {
    rods: a.rods === true,
    caught: Object.fromEntries(FISH_KINDS.flatMap((k) => {
      const c = record(caught[k]);
      const n = Math.floor(number(c.n, 1, 1e6, 0));
      return n ? [[k, { n, best: number(c.best, 0, FISH[k].kg[1], FISH[k].kg[0]) }]] : [];
    })),
  };
}

function readLights(v: unknown): LightsState {
  const l = record(v);
  return {
    held: l.held === true,
    list: array(l.list, MOST_LAMPS).map(record)
      .map((p) => ({ kind: LAMP_KINDS.find((k) => k === p.kind)!, x: number(p.x, -HALF, HALF, NaN), y: number(p.y, -10, 500, NaN), z: number(p.z, -HALF, HALF, NaN), turn: number(p.turn, -100, 100, 0), hung: p.hung === true && p.kind === 'lantern' }))
      .filter((p) => p.kind && !Number.isNaN(p.x + p.y + p.z)),
  };
}

function readHomestead(v: unknown): HomesteadState {
  const h = record(v);
  const s = record(h.stores);
  const w = record(h.woods);
  const count = (n: unknown): number => Math.floor(number(n, 0, 1e6, 0));
  const marks = (list: unknown): [number, number][] => array(list, 9000)
    .filter((e): e is [number, number] => Array.isArray(e) && Number.isInteger(e[0]) && Number.isFinite(e[1]))
    .map((e) => [e[0], e[1]]);
  const piles = array(w.piles, 9000).map(record)
    .map((p) => ({ x: number(p.x, -HALF, HALF, NaN), z: number(p.z, -HALF, HALF, NaN), turn: number(p.turn, -10, 10, 0), logs: Math.floor(number(p.logs, 1, 9, 0)), shoots: TREE_KINDS.find((k) => k === p.shoots), of: (['cane', 'vine'] as const).find((k) => k === p.of) }))
    .filter((p) => p.logs > 0 && !Number.isNaN(p.x + p.z))
    .map(({ shoots, of, ...p }) => ({ ...p, ...(shoots && { shoots }), ...(of && { of }) }));
  const lots = (list: unknown, most: number): HomeState[] => array(list, most).map(record)
    .map((p) => ({ kind: KINDS.find((k) => k === p.kind) ?? 'house', x: number(p.x, -HALF, HALF, NaN), z: number(p.z, -HALF, HALF, NaN), y: number(p.y, 0, 500, NaN), turn: number(p.turn, -100, 100, 0), built: Math.floor(number(p.built, 0, 99, 0)) }))
    .filter((p) => !Number.isNaN(p.x + p.z + p.y))
    .map(({ kind, ...p }) => ({ ...p, built: Math.min(p.built, PLANS[kind].pieces.length), ...(kind === 'house' ? {} : { kind }) }));
  const homes = lots(h.homes, MOST_HOMES).filter((p) => !p.kind);
  const works = lots(h.works, 60).filter((p) => p.kind);
  const halls = array(h.halls, MOST_HALLS).map(record)
    .map((p) => ({ x: number(p.x, -HALF, HALF, NaN), z: number(p.z, -HALF, HALF, NaN), y: number(p.y, 0, 500, NaN), turn: number(p.turn, -100, 100, 0), ...(p.on === true && { on: true }), bits: typeof p.bits === 'string' ? p.bits.slice(0, MOST_BITS * 9) : '' }))
    .filter((p) => !Number.isNaN(p.x + p.z + p.y) && p.bits);
  return {
    homes, works, ...(halls.length > 0 && { halls }), farm: readFarm(h.farm), angling: readAngling(h.angling), ...(h.lights !== undefined && { lights: readLights(h.lights) }), told: array(h.told, 90).filter((t): t is string => typeof t === 'string' && t.length < 40), axe: h.axe === true, stores: { wood: count(s.wood), vine: count(s.vine), rope: count(s.rope), cane: count(s.cane) },
    woods: { felled: marks(w.felled), bare: marks(w.bare), piles, ...(Array.isArray(w.gone) && { gone: array(w.gone, 9000).filter((n): n is number => Number.isInteger(n)) }), ...(typeof w.deep === 'number' && { deep: number(w.deep, 0, 1, 0) }) }, grove: readGrove(h.grove),
  };
}

function readCrew(v: unknown): CrewState {
  const c = record(v);
  const [x, z] = [number(c.x, -HALF, HALF, NaN), number(c.z, -HALF, HALF, NaN)];
  const lost = Number.isNaN(x + z);
  return {
    ...newCrew(), lead: c.lead === 'juno' ? 'juno' : 'tam', order: c.order === 'stay' && !lost ? 'stay' : 'along', met: c.met === true,
    x: lost ? null : x, z: lost ? null : z, y: lost || typeof c.y !== 'number' || !(Math.abs(c.y) < 500) ? null : c.y,
    logs: Math.floor(number(c.logs, 0, 9, 0)),
  };
}

function readCycle(v: unknown, aboard: boolean): CycleState {
  const c = record(v);
  const [x, z] = [number(c.x, -HALF, HALF, NaN), number(c.z, -HALF, HALF, NaN)];
  if (Number.isNaN(x + z)) return newCycle();
  return { x, z, y: typeof c.y === 'number' && Math.abs(c.y) < 500 ? c.y : null, yaw: number(c.yaw, -10, 10, 0), known: c.known === true, riding: c.riding === true && !aboard };
}

/** In a game from before the wreck, she lies where nothing of yours is. */
function readWreck(v: unknown, taken: () => { x: number; z: number; r: number }[]): WreckState {
  const w = record(v);
  if (typeof w.site !== 'number') return newWreck(pickSite(taken()));
  const open = array(w.crates, CRATES.length);
  return { site: Math.floor(number(w.site, 0, WRECK_SITES.length - 1, 0)), heard: w.heard === true, seen: w.seen === true, spar: number(w.spar, 0, 1, 0), crates: CRATES.map((_, i) => open[i] === true), ...(typeof w.nudged === 'number' && { nudged: Math.floor(number(w.nudged, 0, 2, 0)) }) };
}

function readHearts(v: unknown): HeartState {
  const h = record(v);
  const fresh = newHearts();
  const some = (x: unknown): Woman[] => WOMEN.filter((w) => array(x, 8).includes(w));
  const who = (x: unknown): Woman | null => WOMEN.find((w) => w === x) ?? null;
  const asked = record(h.asked);
  const [warm, days] = [record(h.warm), record(h.days)];
  for (const w of WOMEN) {
    fresh.warm[w] = number(warm[w], 0, 1e4, 0);
    fresh.days[w] = [0, 1].map((i) => Math.floor(number(array(days[w], 2)[i], -1, 1e6, -1))) as [number, number];
  }
  return { ...fresh, with: who(h.with), since: number(h.since, 0, 1e7, 0), asked: who(asked.who) ? { who: who(asked.who)!, day: Math.floor(number(asked.day, -1, 1e6, -1)) } : null, parted: who(record(h.parted).who) ? { who: who(record(h.parted).who)!, day: Math.floor(number(record(h.parted).day, -1, 1e6, -1)) } : null, been: some(h.been), shown: some(h.shown), told: some(h.told) };
}

function readMinds(v: unknown): MindsState {
  const m = record(v);
  const words = (x: unknown, most: number): string[] => array(x, most).filter((s): s is string => typeof s === 'string' && s.length < 60);
  const friends = (x: unknown): Friend[] => FRIENDS.filter((f) => array(x, FRIENDS.length).includes(f));
  return {
    memories: array(m.memories, MOST_MEMORIES).map(record).filter((q) => typeof q.key === 'string' && q.key.length < 60).map((q) => ({ key: q.key as string, at: number(q.at, -1, 1e7, -1), saw: friends(q.saw) })),
    lost: words(m.lost, 400),
    hearts: readHearts(m.hearts),
    friends: Object.fromEntries(FRIENDS.map((f) => {
      const s = record(record(m.friends)[f]);
      const granted = words(s.granted, 20).filter((w) => WISHES[f].some((q) => q.id === w));
      const wish = WISHES[f].find((q) => q.id === s.wish && !granted.includes(q.id))?.id ?? null;
      return [f, { bond: number(s.bond, 0, 1e4, 0), day: Math.floor(number(s.day, -1, 1e6, -1)), wish, told: wish !== null && s.told === true, granted, said: words(s.said, MOST_MEMORIES) }];
    })),
  };
}

function readFest(v: unknown): FestState {
  const f = record(v);
  const built = number(f.built, 0, 1, 0);
  return {
    ...newFest(), site: Math.floor(number(f.site, 0, FEST_SITES.length - 1, 0)), built, laid: f.laid === true && built >= 1,
    lit: built >= 1 && typeof f.lit === 'number' ? number(f.lit, 0, 1e7, 0) : null, held: Math.floor(number(f.held, 0, 1e5, 0)), last: number(f.last, -99, 1e7, -99),
    asked: f.asked === true, pot: [...new Set(array(f.pot, 6))].filter((p) => FOODS.some((q) => q === p)) as FestState['pot'], served: f.served === true, let: Math.floor(number(f.let, 0, 99, 0)),
  };
}

function readGuests(v: unknown, out: boolean): GuestState {
  const g = record(v);
  const how = (['wait', 'along', 'home'] as const).find((h) => h === g.how);
  const [x, z] = [number(g.x, -HALF, HALF, NaN), number(g.z, -HALF, HALF, NaN)];
  return out && how && !Number.isNaN(x + z) ? { how, x, z, day: Math.floor(number(g.day, 0, 1e6, 0)), ...(how === 'home' && GUESTS.some((w) => w === g.out) && { out: g.out as GuestName }) } : newGuests();
}

/** What stood on the island before there were streams. */
function readKept(v: unknown, home: HomesteadState): Spot[] {
  if (Array.isArray(v)) {
    return array(v, 400).map(record).map((k) => ({ x: number(k.x, -HALF, HALF, NaN), z: number(k.z, -HALF, HALF, NaN), r: number(k.r, 0, 40, 4) })).filter((k) => !Number.isNaN(k.x + k.z));
  }
  const round = (n: number): number => Math.round(n * 10) / 10;
  return [
    ...[...home.homes, ...home.works].map((h) => ({ x: round(h.x), z: round(h.z), r: round(Math.hypot(plan(h).w, plan(h).d) + 2) })),
    ...(home.grove?.trees ?? []).map((t) => ({ x: round(t.x), z: round(t.z), r: 1.5 })), ...(home.halls ?? []).map((h) => ({ x: round(h.x), z: round(h.z), r: 18 })),
  ];
}

/** Reads a save that may be old, damaged or edited by hand. Returns null if it is not one at all. */
export function readSave(text: string | null): Save | null {
  if (!text) return null;
  let raw: Partial<Save>;
  try {
    raw = JSON.parse(text) as Partial<Save>;
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null || raw.version !== 1) return null;
  const fresh = newMill();
  const m = (typeof raw.mill === 'object' && raw.mill !== null ? raw.mill : fresh) as Partial<MillState>;
  // Each wheel is in one place: fitted, carried, or still lying on the island.
  const left = new Set<number>(WHEELS);
  const claim = (v: unknown): number | null => (typeof v === 'number' && left.delete(v) ? v : null);
  const nut = m.nut === 18 ? claim(m.nut) : null;
  const wallower = claim(m.wallower);
  const carried = (Array.isArray(raw.carried) ? raw.carried : []).filter((t) => claim(t) !== null) as number[];
  // Out of bounds one way is out of bounds altogether.
  const x = number(raw.x, -HALF, HALF, NaN);
  const z = number(raw.z, -HALF, HALF, NaN);
  const lost = Number.isNaN(x + z);
  const mended = m.mended === true && nut === 18 && wallower === 32;
  const l = (typeof raw.light === 'object' && raw.light !== null ? raw.light : newLight()) as Partial<LightState>;
  // A thing is lying where it was, in your bag, or in the lamp room.
  const k = (typeof raw.lock === 'object' && raw.lock !== null ? raw.lock : newLock()) as Partial<LockState>;
  const placed = { oil: l.oil === true, panel: l.panel === true };
  const d = (typeof raw.dial === 'object' && raw.dial !== null ? raw.dial : newDial()) as Partial<DialState>;
  const windlass = k.windlass === true;
  const b = (typeof raw.boat === 'object' && raw.boat !== null ? raw.boat : newBoat()) as Partial<BoatState>;
  const afloat = [b.x, b.z, b.turn].every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < HALF);
  const fleet = array(record(raw.fleet).boats, 5).map(record)
    .map((p) => ({ x: number(p.x, -HALF, HALF, NaN), z: number(p.z, -HALF, HALF, NaN), turn: number(p.turn, -100, 100, 0), kind: BUILT_BOATS.find((k) => k === p.kind), aboard: p.aboard === true, known: true, ...(p.launching === true ? { launching: true } : {}) }))
    .filter((p): p is typeof p & { kind: BuiltBoat } => !!p.kind && !Number.isNaN(p.x + p.z));
  const picked = record(array(record(raw.fleet).boats, 5)[Math.floor(number(record(raw.fleet).mine, 0, 5, 0)) - 1]);
  const mine = fleet.findIndex((p) => p.x === picked.x && p.z === picked.z && p.kind === picked.kind) + 1;
  // Nobody sits in two boats.
  fleet.forEach((p, i) => (p.aboard &&= i + 1 === mine));
  const has = (list: unknown, t: Thing): boolean => Array.isArray(list) && list.includes(t);
  const used = { ...placed, windlass };
  const bag = THINGS.filter((t) => has(raw.bag, t) && !used[t]);
  const lit = l.lit === true && placed.oil;
  const notch = Math.floor(number(l.notch, 0, NOTCHES.length - 1, 0));
  const light: LightState = {
    ...placed, lit, notch, wound: number(l.wound, 0, 1, 0), mended: l.mended === true && lit && placed.panel && NOTCHES[notch] === 10,
  };
  const homestead = readHomestead(raw.homestead);
  const cycle = readCycle(raw.cycle, (afloat && b.aboard === true) || fleet.some((p) => p.aboard));
  const wreck = readWreck(raw.wreck, () => [
    ...[...homestead.homes, ...homestead.works].map((h) => ({ x: h.x, z: h.z, r: Math.hypot(plan(h).w, plan(h).d) + 2 })),
    ...(homestead.halls ?? []).map((h) => ({ x: h.x, z: h.z, r: 18 })), ...(homestead.grove?.trees ?? []).map((t) => ({ x: t.x, z: t.z, r: 2 })), ...homestead.woods.piles.map((p) => ({ x: p.x, z: p.z, r: 1.5 })),
    ...[...(afloat ? [b as BoatState] : []), ...fleet].map((p) => ({ x: p.x, z: p.z, r: 5 })), { x: cycle.x, z: cycle.z, r: 1 }, ...(lost ? [] : [{ x, z, r: 1 }]),
  ]);
  return {
    wreck,
    guests: readGuests(raw.guests, wreck.spar >= 1),
    ...(Array.isArray(record(raw.minds).memories) && { minds: readMinds(raw.minds) }),
    ...(raw.fest !== undefined && { fest: readFest(raw.fest) }),
    version: 1,
    found: THINGS.filter((t) => used[t] || bag.includes(t)),
    bag,
    light,
    beam: raw.beam === true,
    homestead,
    kept: readKept(raw.kept, homestead),
    crew: readCrew(raw.crew),
    cycle,
    dial: { hand: number(d.hand, -REACH, REACH, newDial().hand), mended: d.mended === true },
    boat: afloat ? { x: b.x!, z: b.z!, turn: b.turn!, aboard: b.aboard === true && mine === 0, known: b.known === true } : newBoat(),
    fleet: { boats: fleet, mine },
    lock: {
      windlass, upper: windlass && k.upper === true, lower: windlass && k.lower === true,
      upperGate: number(k.upperGate, 0, 1, 0), lowerGate: number(k.lowerGate, 0, 1, 0),
      level: typeof k.level === 'number' && Math.abs(k.level) < 6 ? k.level : null,
      barge: k.mended === true ? MOORED : number(k.barge, newLock().barge, MOORED, newLock().barge), mended: k.mended === true,
    },
    hours: number(raw.hours, 0, 1e7, 8.4),
    x: lost ? START.x : x,
    y: lost || typeof raw.y !== 'number' || !Number.isFinite(raw.y) || Math.abs(raw.y) > 500 ? null : raw.y,
    z: lost ? START.z : z,
    yaw: number(raw.yaw, -10, 10, 0),
    carried,
    taken: WHEELS.filter((t) => !left.has(t)),
    places: (Array.isArray(raw.places) ? raw.places : []).filter((p): p is string => typeof p === 'string'),
    mill: {
      wallower, nut, mended, cloths: m.cloths === true, brake: m.brake !== false,
      cap: number(m.cap, -10, 10, fresh.cap),
    },
  };
}

/** Storage can be missing or full, and the game must go on without it. */
export function loadSave(): Save | null {
  try {
    return readSave(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function storeSave(save: Save): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function dropSave(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was stored, so there is nothing to remove.
  }
}
