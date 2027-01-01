import { clamp, lerp, smoothstep } from '../core/math.ts';
import { TARN } from '../world/layout.ts';
import type { Deed, Told } from './story.ts';

/** What a rod costs at a rope post. One goes in each pair of hands, so two are made at once. */
export const ROD = { wood: 2, rope: 1 } as const;

export type Place = 'shore' | 'deep' | 'river' | 'tarn';
/** The water where a float lies, and the hour. */
export interface Spot { place: Place; depth: number; /** Hour of the day, 0 to 24. */ hour: number; rain: number; /** Height of the tide, -1 to 1. */ tide: number }

export interface FishRule {
  name: string;
  /** Where it lives. */
  in: readonly Place[];
  /** Kilograms of a small one and of a big one. */
  kg: readonly [number, number];
  /** How hard it pulls, 0 to 1. */
  pull: number;
  /** How keen it is just now: 0 never bites. */
  keen(s: Spot): number;
  /** Said when the first is caught. */
  says: string;
  /** Where to look for it, for the journal. */
  hint: string;
}

const night = (h: number): number => (h > 20 || h < 5 ? 1 : 0);
const dusk = (h: number): number => (Math.abs(h - 6) < 1.6 || Math.abs(h - 19) < 1.6 ? 1 : 0);

export const FISH = {
  mackerel: { name: 'mackerel', in: ['shore', 'deep'], kg: [0.3, 0.9], pull: 0.35, keen: (s) => (night(s.hour) ? 0.2 : 1), hint: 'in the sea by day', says: 'Striped like the sea on a windy morning.' },
  herring: { name: 'herring', in: ['shore', 'deep'], kg: [0.15, 0.45], pull: 0.15, keen: (s) => (night(s.hour) ? 1.4 : 0.35), hint: 'in the sea at night', says: 'Small and silver. They come close in after dark.' },
  plaice: { name: 'plaice', in: ['shore'], kg: [0.3, 1.6], pull: 0.3, keen: (s) => (s.tide < 0 ? 1 : 0.15), hint: 'from a beach at low tide', says: 'Flat as a plate, with orange spots and both eyes on one side.' },
  bass: { name: 'sea bass', in: ['shore'], kg: [0.8, 3.6], pull: 0.65, keen: (s) => (dusk(s.hour) ? 1.6 : 0.25), hint: 'from a beach at sunrise or sunset', says: 'It fought like something twice its size.' },
  pollack: { name: 'pollack', in: ['deep'], kg: [0.9, 4.5], pull: 0.6, keen: () => 1, hint: 'in deep water, from a boat', says: 'Bronze and green. It dives for the bottom as soon as it feels the hook.' },
  cod: { name: 'cod', in: ['deep'], kg: [1.5, 7], pull: 0.55, keen: (s) => (s.rain > 0.2 ? 1.6 : 0.45), hint: 'in deep water, best in the rain', says: 'A cod with a chin like an old captain.' },
  conger: { name: 'conger eel', in: ['deep'], kg: [3, 12], pull: 0.9, keen: (s) => (night(s.hour) ? 1 : 0), hint: 'in deep water at night', says: 'As long as your leg and in a very bad mood.' },
  trout: { name: 'brown trout', in: ['river', 'tarn'], kg: [0.2, 1.4], pull: 0.4, keen: (s) => (s.place === 'river' ? 1.2 : 0.5), hint: 'in the Harrow', says: 'Gold and brown, with red spots like dropped paint.' },
  salmon: { name: 'salmon', in: ['river'], kg: [2, 8], pull: 0.8, keen: (s) => (s.rain > 0.2 ? 1.5 : 0.22), hint: 'in the Harrow, best in the rain', says: 'It came all this way up from the sea, and you met it here.' },
  perch: { name: 'perch', in: ['tarn'], kg: [0.2, 1.1], pull: 0.3, keen: (s) => (night(s.hour) ? 0.2 : 1.2), hint: 'in Lantern Tarn by day', says: 'Striped like a small tiger, and about as polite.' },
  char: { name: 'char', in: ['tarn'], kg: [0.4, 2], pull: 0.45, keen: (s) => (dusk(s.hour) ? 1.5 : 0.25), hint: 'in Lantern Tarn at sunrise or sunset', says: 'Red underneath, like the last coal in a fire.' },
  lantern: { name: 'lantern fish', in: ['tarn'], kg: [1.5, 5], pull: 0.75, keen: (s) => (night(s.hour) ? 0.7 : 0), hint: 'in Lantern Tarn, long after dark', says: 'It shines by itself. So that is how the tarn got its name.' },
} as const satisfies Record<string, FishRule>;
export type FishKind = keyof typeof FISH;
export const FISH_KINDS = Object.keys(FISH) as readonly FishKind[];
const rule = (k: FishKind): FishRule => FISH[k];

export interface Catch { kind: FishKind; kg: number }
/** How many meals are in a fish. */
export const meals = (kg: number): number => Math.min(5, 1 + Math.floor(kg / 1.3));
export const weigh = (kg: number): string => (kg < 1 ? `${Math.round(kg * 100) * 10} g` : `${kg.toFixed(1)} kg`);

/** What bites at a spot, or null if nothing there would. */
export function bites(s: Spot, rnd: () => number): Catch | null {
  const keen = FISH_KINDS.map((k) => (rule(k).in.includes(s.place) ? rule(k).keen(s) : 0));
  let pick = rnd() * keen.reduce((a, b) => a + b, 0);
  const i = keen.findIndex((w) => w > 0 && (pick -= w) <= 0);
  if (i < 0) return null;
  const kind = FISH_KINDS[i]!;
  const [small, big] = rule(kind).kg;
  // Big ones are rare.
  return { kind, kg: Math.round(lerp(small, big, rnd() ** 1.8) * 100) / 100 };
}

export interface AnglingState {
  rods: boolean;
  /** How many of each kind have been caught, and the heaviest. */
  caught: Partial<Record<FishKind, { n: number; best: number }>>;
}
export const newAngling = (): AnglingState => ({ rods: false, caught: {} });

/** What fishing has to know about the island. */
export interface Pools {
  /** Where the waves stand, or the tarn or the river; -Infinity on dry land. */
  water(x: number, z: number): number;
  /** The same without the waves. */
  still(x: number, z: number): number;
  /** In the river, down to where it meets the sea. */
  river(x: number, z: number): boolean;
  ground(x: number, z: number): number;
  sea: number;
  hours: number;
  rain: number;
  /** Inside a hull, or under a floor. */
  covered(x: number, z: number): boolean;
}
/** Whoever holds a rod: where the eyes are and which way they look. */
export interface Angler { x: number; y: number; z: number; yaw: number; pitch: number }

export type Noise = 'splash' | 'plop' | 'reel' | 'snap';
type Phase = 'idle' | 'cast' | 'wait' | 'bite' | 'fight' | 'landed';

/** Seconds of a throw, of a bite, and of a look at what you caught. */
export const THROW = 1.15;
const BITE = 2;
const SHOW = 4.2;
/** How near the fish has to come. */
const HAND = 2.4;
const FAR = 27;
const LEAST_WATER = 0.4;

export function placeOf(w: Pools, x: number, z: number, level: number): Place {
  if (Math.hypot(x - TARN.x, z - TARN.z) < TARN.radius + 18 && level > TARN.level - 1) return 'tarn';
  if (level > w.sea + 1.6 || w.river(x, z)) return 'river';
  return level - w.ground(x, z) > 4.5 ? 'deep' : 'shore';
}

/** Rods, lines and what comes up on them. */
export class Angling {
  rods: boolean;
  readonly caught: Map<FishKind, { n: number; best: number }>;
  /** The rod is in your hands. */
  out = false;
  phase: Phase = 'idle';
  /** Seconds in this phase. */
  t = 0;
  /** Where the float is, or the fish. */
  readonly float = { x: 0, y: 0, z: 0 };
  /** Metres of line still out, and how near it is to breaking. */
  line = 0;
  tension = 0;
  /** The fish pulls away just now. */
  running = false;
  fish: Catch | null = null;
  /** Pull on the float from a nibble, 0 to 1. */
  dip = 0;
  /** What a companion's rod is doing. */
  readonly mate = { fishing: false, float: { x: 0, y: 0, z: 0 }, t: 0, due: 40, show: 0, fish: null as Catch | null, dip: 0 };
  readonly tell: Told[] = [];
  readonly noises: { noise: Noise; x: number; z: number }[] = [];
  /** Fish for the larder. */
  take: (meals: number) => void = () => {};
  private readonly rnd: () => number;
  private from = { x: 0, z: 0 };
  private aim = { x: 0, z: 0 };
  private due = 0;
  private nibble = 0;
  private beat = 0;
  private slack = 0;
  private held = false;
  private side = 0;
  private slips = 0;
  private reeled = 0;
  /** Seconds since you last had a line in the water. */
  since = Infinity;

  constructor(state: AnglingState = newAngling(), rnd: () => number = Math.random) {
    this.rods = state.rods;
    this.caught = new Map(FISH_KINDS.flatMap((k) => (state.caught[k] ? [[k, { ...state.caught[k] }]] : [])));
    this.rnd = rnd;
  }

  get state(): AnglingState {
    return { rods: this.rods, caught: Object.fromEntries([...this.caught].map(([k, v]) => [k, { ...v }])) };
  }

  /** A line is in the water, so nothing else is offered. */
  get busy(): boolean {
    return this.phase !== 'idle' && this.phase !== 'landed';
  }

  /** Takes the rod out, or puts it away. */
  toggle(): void {
    if (!this.rods) {
      this.tell.push({ text: `You have no rod yet. Two can be made at a rope post, from ${ROD.wood} logs and ${ROD.rope} rope.` });
      return;
    }
    if (this.out) return this.away();
    this.out = true;
    if (this.since === Infinity) this.tell.push({ text: 'Look at open water and cast. The float goes where you look.' });
  }

  away(): void {
    this.out = false;
    this.stop();
  }

  private stop(): void {
    this.phase = 'idle';
    this.t = 0;
    this.fish = null;
    this.tension = this.dip = 0;
    this.running = this.held = false;
  }

  /** Where a throw would land from here, or null if that is no water. */
  landing(a: Angler, w: Pools): { x: number; y: number; z: number } | null {
    const [dx, dz] = [-Math.sin(a.yaw), -Math.cos(a.yaw)];
    const at = (d: number): { x: number; y: number; z: number } | null => {
      const [x, z] = [a.x + dx * d, a.z + dz * d];
      const y = w.water(x, z);
      if (w.still(x, z) - w.ground(x, z) < LEAST_WATER || a.y - y > 9 || y > a.y || w.covered(x, z)) return null;
      // Not over the top of a dune.
      for (let q = 1; q < d; q += 1) if (w.ground(a.x + dx * q, a.z + dz * q) > a.y + (y - a.y) * (q / d) ** 1.6 + 0.4) return null;
      return { x, y, z };
    };
    // A first guess at the level, from any water ahead.
    let level: number | null = null;
    for (let d = 3; d <= 22 && level === null; d += 1.5) level = at(d)?.y ?? null;
    if (level === null) return null;
    const want = a.pitch < -0.03 ? clamp((a.y - level) / Math.tan(-a.pitch), 4, 21) : 18;
    for (let off = 0; off < 18; off += 0.75) {
      const p = (want - off >= 3 ? at(want - off) : null) ?? (want + off <= 22 ? at(want + off) : null);
      if (p) return p;
    }
    return null;
  }

  /** What E does while the rod is out, or null. */
  deed(a: Angler, w: Pools): Deed | null {
    if (!this.out) return null;
    const base = { x: 0, y: 0, z: 0, near: 0 };
    if (this.phase === 'cast') return null;
    if (this.phase === 'wait') return { ...base, id: 'rod-in', label: 'Reel in', act: () => this.early() };
    if (this.phase === 'bite') return { ...base, id: 'rod-line', hold: true, label: 'Now! Hold to pull it in', act: () => this.strike() };
    if (this.phase === 'fight') return { ...base, id: 'rod-line', hold: true, label: this.running ? 'It runs! Let go' : 'Hold to reel in', act: () => (this.held = true) };
    if (this.phase === 'landed' && this.t < 0.8) return null;
    const to = this.landing(a, w);
    if (!to) return null;
    return {
      ...base, id: 'rod-cast', label: 'Cast',
      act: () => {
        this.stop();
        this.phase = 'cast';
        this.from = { x: a.x, z: a.z };
        this.aim = to;
        this.since = 0;
        Object.assign(this.float, to);
      },
    };
  }

  /** A nibble is not a bite, and whoever is quick should not lose the cast for it. */
  private early(): void {
    if (Math.abs(this.t - this.nibble - 0.4) > 0.9 && this.due - this.t > 0.5) return this.stop();
    if (this.slips++ < 3) this.tell.push({ text: 'Only a nibble. Wait until the float goes right under.' });
  }

  private strike(): void {
    this.phase = 'fight';
    this.t = 0;
    this.tension = 0.25;
    this.held = true;
    this.running = false;
    this.beat = 1.1 + this.rnd();
    this.slack = 0;
    this.side = this.rnd() < 0.5 ? -1 : 1;
  }

  private spot(w: Pools, x: number, z: number): Spot {
    const level = w.still(x, z);
    return { place: placeOf(w, x, z, level), depth: level - w.ground(x, z), hour: w.hours % 24, rain: w.rain, tide: w.sea };
  }

  /** Seconds until something bites. */
  private patience(s: Spot): number {
    return (5 + this.rnd() * 9) * (dusk(s.hour) || s.rain > 0.2 ? 0.65 : 1);
  }

  step(dt: number, a: Angler, w: Pools): void {
    this.since += dt;
    if (this.phase === 'idle') return;
    this.since = 0;
    this.t += dt;
    const f = this.float;
    // Walk off, or let the boat carry you away, and the line comes in.
    const gone = Math.hypot(a.x - this.from.x, a.z - this.from.z);
    if (this.busy && gone > 6) {
      this.tell.push({ text: 'You reel the line in. A line wants somebody who stands still.' });
      return this.stop();
    }
    const level = (x: number, z: number): number => Math.max(w.water(x, z), w.ground(x, z) + 0.05);
    if (this.phase === 'cast') {
      if (this.t < THROW) return;
      this.phase = 'wait';
      this.t = 0;
      Object.assign(f, { ...this.aim, y: level(this.aim.x, this.aim.z) });
      this.noises.push({ noise: 'plop', x: f.x, z: f.z });
      this.due = this.patience(this.spot(w, f.x, f.z));
      this.nibble = this.due * (0.35 + 0.3 * this.rnd());
      return;
    }
    if (this.phase === 'wait' || this.phase === 'bite') {
      f.y = level(f.x, f.z);
      this.line = Math.hypot(f.x - a.x, f.z - a.z);
      // The tide can leave a float on the sand.
      if (this.dry(w, f)) {
        this.tell.push({ text: 'The tide has left your float on the sand. Cast again.' });
        return this.stop();
      }
    }
    if (this.phase === 'wait') {
      const n = this.t - this.nibble;
      this.dip = n > 0 && n < 0.5 ? 0.35 * Math.sin((n / 0.5) * Math.PI) : 0;
      if (this.t < this.due) return;
      this.fish = bites(this.spot(w, f.x, f.z), this.rnd);
      if (!this.fish) return void (this.due += 8);
      this.phase = 'bite';
      this.t = 0;
      this.noises.push({ noise: 'splash', x: f.x, z: f.z });
      return;
    }
    if (this.phase === 'bite') {
      this.dip = 0.7 + 0.3 * Math.sin(this.t * 17);
      if (this.t < BITE) return;
      this.phase = 'wait';
      this.t = this.dip = 0;
      this.fish = null;
      this.due = this.patience(this.spot(w, f.x, f.z));
      this.nibble = this.due * 0.5;
      if (this.slips++ < 2) this.tell.push({ text: 'It let go. When the float goes under, press at once.' });
      return;
    }
    if (this.phase === 'fight') return this.fight(dt, a, w, level);
    if (this.t > SHOW) this.stop();
  }

  private dry(w: Pools, f: { x: number; z: number }): boolean {
    return w.still(f.x, f.z) - w.ground(f.x, f.z) < 0.15;
  }

  private fight(dt: number, a: Angler, w: Pools, level: (x: number, z: number) => number): void {
    const fish = this.fish!;
    const { pull } = rule(fish.kind);
    const f = this.float;
    const { held } = this;
    this.held = false;
    this.beat -= dt;
    if (this.beat < 0) {
      this.running = !this.running;
      this.beat = this.running ? 0.9 + pull * 1.3 * this.rnd() : 1.5 + 1.8 * this.rnd();
      this.side = this.rnd() < 0.5 ? -1 : 1;
      if (this.running) this.noises.push({ noise: 'splash', x: f.x, z: f.z });
    }
    if (this.running) {
      this.tension += (held ? 0.36 + 0.55 * pull : -0.25) * dt;
      this.line += (held ? -0.2 : 0.7 + 1.6 * pull) * dt;
    } else {
      // Steady reeling is safe: the line settles at a pull that suits the fish.
      const ease = held ? 0.25 + 0.3 * pull : 0;
      this.tension += (ease - this.tension) * Math.min(1, dt * (held ? 1.6 : 1.1));
      this.line += (held ? -(3.1 - 1.2 * pull) : 0.15) * dt;
    }
    this.tension = Math.max(0, this.tension);
    this.reeled += held ? dt : 0;
    if (this.reeled > 0.16) {
      this.reeled = 0;
      this.noises.push({ noise: 'reel', x: a.x, z: a.z });
    }
    this.slack = held || this.running ? 0 : this.slack + dt;
    if (this.tension >= 1) {
      this.noises.push({ noise: 'snap', x: a.x, z: a.z });
      this.tell.push({ text: `The line parted. ${fish.kg > 3 ? 'That was a big one. ' : ''}Let go while it runs, and reel while it rests.` });
      return this.stop();
    }
    if (this.slack > 7 || this.line > FAR) {
      this.tell.push({ text: 'It shook the hook and was gone. Keep reeling whenever it rests.' });
      return this.stop();
    }
    // It swims from side to side at the end of the line.
    const to = Math.atan2(f.z - a.z, f.x - a.x);
    const turn = to + (this.side * (this.running ? 1.7 : 0.5) * dt) / Math.max(3, this.line);
    f.x = a.x + Math.cos(turn) * this.line;
    f.z = a.z + Math.sin(turn) * this.line;
    f.y = level(f.x, f.z);
    this.dip = 1;
    // From a boat it is lifted in before it goes through her side.
    if (this.line > HAND && !(this.line < 8 && w.covered(f.x, f.z))) return;
    this.phase = 'landed';
    this.t = this.tension = this.dip = 0;
    this.noises.push({ noise: 'splash', x: f.x, z: f.z });
    this.keep(fish);
  }

  /** Writes a catch down and says what it is. */
  private keep(c: Catch): void {
    const r = rule(c.kind);
    const had = this.caught.get(c.kind);
    this.caught.set(c.kind, { n: (had?.n ?? 0) + 1, best: Math.max(had?.best ?? 0, c.kg) });
    this.take(meals(c.kg));
    const what = `${/^[aeiou]/.test(r.name) ? 'An' : 'A'} ${r.name}, ${weigh(c.kg)}.`;
    const after = !had ? ` ${r.says} ${this.caught.size === FISH_KINDS.length ? 'That is every kind there is around Skerrow!' : `That is ${this.caught.size} of ${FISH_KINDS.length} kinds.`}` : c.kg > had.best ? ' Your heaviest yet.' : '';
    this.tell.push({ text: what + after, good: !had || c.kg > had.best });
  }

  /** A companion's rod. `at` is where the companion stands or sits, or null with no line out. Gives what was just caught. */
  beside(dt: number, at: Angler | null, w: Pools): Catch | null {
    const m = this.mate;
    if (!at) {
      m.fishing = false;
      m.show = 0;
      return null;
    }
    if (!m.fishing || this.dry(w, m.float) || Math.hypot(m.float.x - at.x, m.float.z - at.z) > 24) {
      const to = this.landing(at, w);
      if (!to) {
        m.fishing = false;
        return null;
      }
      Object.assign(m, { fishing: true, float: to, t: 0, show: 0, due: 26 + this.rnd() * 30 });
      this.noises.push({ noise: 'plop', x: to.x, z: to.z });
    }
    m.t += dt;
    m.show = Math.max(0, m.show - dt);
    m.float.y = Math.max(w.water(m.float.x, m.float.z), w.ground(m.float.x, m.float.z) + 0.05);
    m.dip = smoothstep(m.due - 1.5, m.due - 1, m.t) * (0.7 + 0.3 * Math.sin(m.t * 15));
    if (m.t < m.due) return null;
    m.t = 0;
    m.due = 30 + this.rnd() * 35;
    const c = bites(this.spot(w, m.float.x, m.float.z), this.rnd);
    if (!c) return null;
    m.fish = c;
    m.show = 3.4;
    this.noises.push({ noise: 'splash', x: m.float.x, z: m.float.z });
    this.take(meals(c.kg));
    return c;
  }

  /** How near the line is to breaking, in a row of marks, or nothing. */
  get gauge(): string | null {
    if (this.phase !== 'fight') return null;
    const n = Math.min(10, Math.round(this.tension * 10));
    return `Line ${'●'.repeat(n)}${'○'.repeat(10 - n)}   ${Math.max(0, Math.round(this.line - HAND))} m`;
  }

  /** Lines for the journal. */
  get aims(): string[] {
    if (!this.rods) return [];
    const list = [...this.caught].map(([k, c]) => `${rule(k).name} (${c.n > 1 ? `${c.n}, best ` : ''}${weigh(c.best)})`);
    const left = FISH_KINDS.filter((k) => !this.caught.has(k));
    return [
      list.length ? `Fish you have caught: ${list.join(', ')}.` : 'You have a rod. Press F to take it out. Any open water will do: the sea, the Harrow, Lantern Tarn, or a pool under a waterfall.',
      ...(left.length && list.length ? [`Still to catch: ${left.slice(0, 3).map((k) => `something ${rule(k).hint}`).join('; ')}.`] : []),
    ];
  }
}
