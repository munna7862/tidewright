import { clamp, wrapAngle } from '../core/math.ts';
import type { Act } from './crew.ts';
import { Hall, WAYS } from './halls.ts';
import { between, comforts, outward, plan, within, type HomeState, livable } from './homes.ts';
import type { Homestead } from './homestead.ts';
import { insideMill } from './mill.ts';
import { Player, type Footing } from './player.ts';
import type { Deed, Told } from './story.ts';
import type { Shape } from '../world/scatter.ts';
import { LIGHT, place } from '../world/layout.ts';
import type { Minds, Needs } from './minds.ts';
import { ROOM, Walker } from './walker.ts';
import { CAMP, HULL, type Wreck } from './wreck.ts';
import { type Part, perform } from './fest.ts';

/** The three who came with the ship. Change a name here and it changes everywhere. */
export const GUESTS = ['tori', 'kira', 'lyra'] as const;
export type GuestName = (typeof GUESTS)[number];
export const GUEST_NAMES: Record<GuestName, string> = { tori: 'Tori', kira: 'Kira', lyra: 'Lyra' };

export interface GuestState {
  /** Shut in the wreck, waiting somewhere, coming along with you, or living at a house. */
  how: 'shut' | 'wait' | 'along' | 'home';
  /** Where they wait, or the house they live in. */
  x: number;
  z: number;
  /** The day on which they last laid something by for you. */
  day: number;
  /** One of them who is out with you while the others are at home. */
  out?: GuestName | null;
}
export const newGuests = (): GuestState => ({ how: 'shut', x: 0, z: 0, day: 0 });

/** What a house has up under its roof, in its own metres: a loft over the bed, with three places side by side. */
export const LOFT = { y: 2.4, x0: -3.02, x1: -0.92, beds: [-0.84, 0, 0.84], foot: { x: -0.56, z: -0.72 } } as const;
/** Walks that somebody takes alone: no cliffs and no crossings. */
export const WALKS: Record<GuestName, readonly string[]> = { tori: ['tarn', 'landing', 'harbour'], kira: ['mill', 'lock', 'landing'], lyra: ['kettle', 'tarn', 'landing'] };
/** On the way home, from no place in particular. */
const ROAD = 'road';
/** A walk to somewhere nearer than this is no walk, in metres. */
const WALK = 170;
/** How far from the middle of a place you still stand in it. Round the tarn that is the whole shore. */
export const reachOf = (id: string): number => (id === 'tarn' ? 110 : Math.min(place(id).radius, 60));
const UP = 21;
const DOWN = 6;
const nightly = (hours: number): boolean => hours % 24 >= UP || hours % 24 < DOWN;

/** Counts mornings, which begin at seven. */
const morning = (hours: number): number => Math.floor((hours - 7) / 24) + 1;

export interface Guest {
  readonly who: GuestName;
  readonly body: Player;
  act: Act;
  phase: number;
  /** Not to be seen: still behind the door, or too far away to matter. */
  hidden: boolean;
  /** Lying in the loft of the house, in this place. */
  bed: number | null;
  /** 0 to 1 on the ladder, or null on the ground. */
  rung: number | null;
  /** The place somebody has walked to alone, or is on the way to, or `ROAD` on the way home from an outing. */
  away: string | null;
  /** When that walk began. */
  left: number;
}

/** Somewhere to be at the house, and what to do there. */
interface Post { x: number; z: number; yaw: number; act: Act; prop: 'bench' | 'chart' | 'pots' | null }

const LINES: Record<GuestName, Record<'camp' | 'along' | 'home' | 'night' | 'stay' | 'come' | 'back' | 'off', readonly string[]>> = {
  tori: {
    camp: ['I have drawn this beach from memory and from life. The life version has more crabs.', 'The mill, the light and the lock, all stopped? Somebody should put that right. It looks like somebody is.', 'When there is a roof to sit under, I will tell you how we got here. It is a long story, and only some of it is the wind.'],
    along: ['I am counting steps. It is how you make a map.', 'Left of that tall pine, I think. No, you lead.', 'I never forget a coast. This one I will put a star on.'],
    home: ['From the loft I can see three kinds of weather, and one of them is ours.', 'There is a second island out there. With a boat you could reach it between two tides.', 'The river runs over a cliff above Lantern Tarn. I marked it on the chart with an exclamation mark.', 'I fished off the rocks at dawn. Do not tell Kira that one got away with her hook.', 'I like this house. Every line in it is honest.'],
    night: ['The stars are in the right places tonight. That is always a relief.', 'One more chapter, and then the ladder.'],
    stay: ['We will wait here. I have a chart to finish.'], come: ['Coming. I will bring up the rear and count heads.'], back: ['Home again. That was a good bearing. Ask me again some day.'], off: ['I know the way. I drew it. See you at the house.'],
  },
  kira: {
    camp: ['I keep looking at her ribs. She was a good ship. Most of her still is.', 'Give me a saw and a week, and I could make you a shed out of this. Or a very odd chair.', 'Do not mind me, I am talking to the mast. It knows what it did.'],
    along: ['Is that your joint work on that fence? Hm. Hm! Not bad.', 'I walk better than I float. We tested it.', 'If you need something hammered on the way, say so.'],
    home: ['I put some logs by for you. The good ones.', 'Your door does not squeak any more. You are welcome.', 'Bamboo for the rafters, oak for what has to last. That is all I know, and it is enough.', 'Juno measures, I cut. We have shaken hands on it.', 'I fixed the third step. Then I fixed it again, because I like that step.'],
    night: ['Bed. The hammer is asleep already.', 'I can hear the roof holding. Lovely sound.'],
    stay: ['Fine by me. I have seen worse places to sit.'], come: ['Boots on. Lead the way.'], back: ['Home! My feet know this floor. Thank you for the walk.'], off: ['Right, home I go. I will take the way with the good sticks.'],
  },
  lyra: {
    camp: ['There is sea kale growing just there. We will not go hungry.', 'I sang to keep us awake in there. Tori says it worked because nobody could sleep through it.', 'The sand is warm, and there is a fire. I have had worse mornings.'],
    along: ['Oh, look at the ferns! Sorry. Coming.', 'Everything here grows as if nobody ever told it to stop.', 'I am humming. Tell me if it is too much.'],
    home: ['The beds have had their water. They told me they were grateful.', 'Hibiscus by the door, I think. And something that smells good at night.', 'A mango from a tree you planted tastes better. I cannot prove it, but it does.', 'Sit down a moment. The garden is not going anywhere.', 'I am writing a song about this house. It has a verse for the goat.'],
    night: ['Listen. The sea is a long way down the scale tonight.', 'Sleep well. I will be quiet on the ladder.'],
    stay: ['We will be here, by the fire.'], come: ['Yes, let us go and see it!'], back: ['Here we are again. I have half a song and both pockets full of seeds.'], off: ['I will walk back slowly, and sing. You will hear when I am far enough.'],
  },
};
const say = (who: GuestName, text: string): string => `${GUEST_NAMES[who]}: “${text}”`;

export interface GuestsAround {
  hours: number;
  you: Player;
  mate: Player;
  /** You sit in a boat or on the cycle, where nobody else has room. */
  away: boolean;
}

/** Tori, Kira and Lyra. */
export class Guests {
  state: GuestState;
  readonly people: readonly Guest[];
  readonly tell: Told[] = [];
  /** Where each of them works round the house. */
  posts: Post[] = [];
  private postsFor = '';
  private postsAt: HomeState | null = null;
  private laid = 0;
  private readonly legs: readonly Walker[];
  private readonly lost = [0, 0, 0];
  private readonly busy = [0, 0, 0];
  private readonly turn = { tori: 0, kira: 0, lyra: 0 };
  private clock = 0;
  private hours = -1;
  /** Seconds since the door came free, while they come out of it. */
  private since = Infinity;
  private offered = false;
  /** Whether the water of a place runs in this game; set by whoever knows. */
  runs: (id: string) => boolean = () => true;
  /** What they mean to do today; without it they keep to their own work. */
  minds: Minds | null = null;
  /** Whoever you are talking with stands still for it. */
  talking: GuestName | null = null;
  /** You have been far enough from the house for an outing to be one. */
  private ranged = false;
  /** Whether it rains hard enough to go in. */
  rain = false;
  private coast: { key: string; at: { x: number; z: number; yaw: number } | null } = { key: '', at: null };
  private readonly world: Footing;
  private readonly stead: Homestead;
  private readonly wreck: Wreck;

  constructor(world: Footing, stead: Homestead, wreck: Wreck, state: GuestState) {
    this.world = world;
    this.stead = stead;
    this.wreck = wreck;
    this.state = state;
    const at = wreck.spot(-6.3, 0);
    this.people = GUESTS.map((who) => ({ who, body: new Player(world, at.x, at.z, 0), act: 'none', phase: 0, hidden: true, bed: null, rung: null, away: null, left: 0 }));
    this.legs = GUESTS.map(() => new Walker(world, () => stead.all, (a, b) => wreck.way(a, b)));
    if (wreck.free && state.how === 'shut') this.camp();
    // Whoever was told to wait has been asked along before.
    this.offered = state.how !== 'shut' && this.nearest(0, 0) !== null;
  }

  /** The house they live in, or null. Houses can change, so they go to the nearest one that is finished. */
  get home(): HomeState | null {
    if (this.state.how !== 'home') return null;
    const { x, z } = this.state;
    const near = this.nearest(x, z);
    const here = (h: HomeState): boolean => Math.hypot(h.x - x, h.z - z) < 3;
    if (near && here(near)) return near;
    // A house that is being rebuilt, with a wall out for the moment, is still theirs.
    return this.stead.halls.find((h) => h.built > 0 && here(h)) ?? near;
  }

  /** Where each of them sleeps in a house that you have drawn: in beds that are not yours, or in blankets on the floor. */
  berth(h: HomeState, i: number): { x: number; y: number; z: number; turn: number; flat: boolean } | null {
    if (!(h instanceof Hall)) return null;
    const { beds, floor } = comforts(h);
    const places = beds.slice(1).flatMap((b) => [-0.38, 0.38].map((side) => ({ ...outward(b, side, 0), y: b.y, turn: b.turn, flat: false })));
    const flat = floor.filter((_, k) => k % 2 === 0 || floor.length < 6).map((p) => ({ ...p, flat: true }));
    if (!beds.length) return flat[i] ?? { ...outward(h, i - 1, 0), y: h.y, turn: h.turn, flat: true };
    return [...places, ...flat][i] ?? { ...beds[0]!, ...outward(beds[0]!, 0, 1.3 + i * 0.1), flat: true };
  }

  private nearest(x: number, z: number): HomeState | null {
    let best: HomeState | null = null;
    for (const h of this.stead.dwellings) if ((!best || Math.hypot(h.x - x, h.z - z) < Math.hypot(best.x - x, best.z - z))) best = h;
    return best;
  }

  /** Everybody who is on foot somewhere. */
  get walkers(): Player[] {
    return this.out ? this.people.filter((g) => !g.hidden && g.bed === null).map((g) => g.body) : [];
  }

  get out(): boolean {
    return this.state.how !== 'shut';
  }

  /** Where the thing stands that somebody works at. */
  ahead(p: { x: number; z: number; yaw: number }): [number, number] {
    return [p.x - Math.sin(p.yaw) * 0.86, p.z - Math.cos(p.yaw) * 0.86];
  }

  /** Nobody walks through the work bench, the barrel or the pots. */
  shape(): Shape {
    const { state } = this;
    return {
      get x() { return state.x; },
      get z() { return state.z; },
      reach: 14,
      floor: () => -Infinity,
      push: (x, z, _y, r) => {
        if (state.how !== 'home' || this.laying) return [x, z];
        for (const p of this.posts) {
          if (!p.prop) continue;
          const [px, pz] = this.ahead(p);
          const [dx, dz] = [x - px, z - pz];
          const d = Math.hypot(dx, dz);
          const room = r + (p.prop === 'chart' ? 0.27 : 0.4);
          if (d < room && d > 1e-4) [x, z] = [px + (dx / d) * room, pz + (dz / d) * room];
        }
        return [x, z];
      },
    };
  }
  private laying = false;

  private camp(): void {
    const p = this.wreck.spot(CAMP.x, CAMP.z);
    Object.assign(this.state, { how: 'wait', x: p.x, z: p.z });
  }

  /** Where each of them stands round a spot on which they wait. */
  private round(i: number): { x: number; z: number } {
    const a = this.wreck.at.turn + 0.5 + i * 2.1;
    return { x: this.state.x + Math.cos(a) * 1.9, z: this.state.z + Math.sin(a) * 1.9 };
  }

  private open(x: number, z: number, y: number, room = 0.4): boolean {
    const h = this.world.height(x, z, y);
    if (Math.abs(h - y) > 2.6 || this.world.water(x, z) - h > 0.3) return false;
    const p = this.world.push?.(x, z, h, room) ?? [x, z];
    const steep = Math.max(Math.abs(this.world.height(x + 0.5, z, h) - h), Math.abs(this.world.height(x, z + 0.5, h) - h));
    return Math.hypot(p[0] - x, p[1] - z) < 0.01 && steep < 0.42;
  }

  private put(g: Guest, x: number, z: number, y = 1e6, yaw = g.body.yaw): void {
    g.body.put(x, this.world.height(x, z, y), z);
    g.body.yaw = yaw;
    g.hidden = false;
    g.bed = g.rung = g.away = null;
    g.act = 'none';
  }

  step(dt: number, { hours, you, mate, away }: GuestsAround): void {
    this.clock += dt;
    const { state: s, wreck } = this;
    if (wreck.opened) this.release();
    if (s.how === 'shut') return;
    const leapt = this.hours < 0 || Math.abs(hours - this.hours) > 0.4;
    this.hours = hours;
    if (this.since < Infinity) {
      this.since += dt;
      if (this.emerge(dt, you, mate)) return;
      this.since = Infinity;
    }
    if (s.how !== 'home') s.out = null;
    if (this.people.some((g) => this.revel?.(g.who))) {
      this.feasting = true;
      this.people.forEach((g, i) => this.feast(g, i, dt, you, mate));
      return;
    }
    if (this.feasting) this.depart();
    if (s.how === 'home') this.live(dt, hours, you, mate, leapt, away);
    else if (s.how === 'wait') this.rest(dt, you, mate, leapt);
    else this.follow(dt, you, mate, away, leapt);
    this.news(you);
  }

  /** What there is to do at a festival, while there is one, and where somebody comes from who was far off. */
  revel: ((who: GuestName) => Part | null) | null = null;
  arriving: ((i: number, you: Player) => { x: number; y: number; z: number } | null) | null = null;
  private feasting = false;

  private feast(g: Guest, i: number, dt: number, you: Player, mate: Player): void {
    const part = this.revel?.(g.who);
    if (!part || this.listens(g, i, you, dt)) return;
    const b = g.body;
    if (g.hidden || g.bed !== null || g.rung !== null || ((Math.hypot(b.x - part.x, b.z - part.z) > 45 || this.legs[i]!.way.tries > 5) && !this.seen(you, b.x, b.z))) {
      const p = this.arriving?.(i, you);
      if (!p) {
        // Nowhere to come from just now without stepping out of the air.
        g.hidden = true;
        return;
      }
      this.put(g, p.x, p.z, p.y + 1);
      this.legs[i]!.reset();
    }
    g.away = null;
    const others = [you, mate, ...this.people.filter((o) => o !== g && !o.hidden).map((o) => o.body)];
    Object.assign(g, perform(b, this.legs[i]!, part, this.world, part.glide ? [] : others, you, this.clock, dt));
  }

  /** The fire is out, and everybody goes home on foot. */
  private depart(): void {
    this.feasting = false;
    for (const l of this.legs) l.reset();
    const { home } = this;
    for (const g of this.people) {
      g.act = 'none';
      if (home && !g.hidden && g.who !== this.state.out && Math.hypot(g.body.x - home.x, g.body.z - home.z) > 45) g.away = ROAD;
    }
  }

  /** The door is free. They come out one after the other and say who they are. */
  private release(): void {
    this.since = 0;
    this.camp();
    const say2 = (who: GuestName, text: string): void => void this.tell.push({ text: say(who, text), keep: true });
    say2('kira', 'Light! Mind the edge, it bites. I am Kira, the ship’s carpenter. I told them that mast was tired.');
    say2('tori', 'Tori, navigator. I know exactly where we are now. A pity that I did not know it in the gale.');
    say2('lyra', 'And I am Lyra. I keep the plants and the songs. You have no idea how good your voices sound.');
    if (this.nearest(0, 0)) {
      say2('tori', 'You have a house? With a roof on it? Then lead the way. We will keep up.');
      this.state.how = 'along';
      this.offered = true;
    } else {
      say2('kira', 'We will camp here until there is a roof somewhere. Take what is in the crates: good timber and rope, enough to start a house.');
    }
  }

  /** True while somebody is still on the way out. */
  private emerge(dt: number, you: Player, mate: Player): boolean {
    let busy = false;
    this.people.forEach((g, i) => {
      const begins = 0.6 + i * 2.2;
      if (this.since < begins) {
        busy = true;
        return;
      }
      if (g.hidden) {
        const p = this.wreck.spot(-5.7, HULL.door.z);
        this.put(g, p.x, p.z, 1e6, -this.wreck.at.turn - Math.PI / 2);
      }
      const to = this.wreck.spot(-0.6 + i * 0.5, [-0.9, 0.9, 0][i]!);
      const clearOfDoor = this.legs[i]!.way.to === 'done';
      if (clearOfDoor) return this.stand(g, i, you, dt);
      if (this.walk(g, i, 'out', to.x, to.z, 0.5, dt, you, mate) || this.since > begins + 9) this.legs[i]!.reset('done');
      else busy = true;
    });
    return busy || this.since < 12;
  }

  private walk(g: Guest, i: number, name: string, x: number, z: number, near: number, dt: number, you: Player, mate: Player, run = false): boolean {
    const legs = this.legs[i]!;
    legs.clock = this.clock;
    const others = [you, mate, ...this.people.filter((o) => o !== g && !o.hidden && o.bed === null).map((o) => o.body)];
    const there = legs.go(g.body, you, others, name, x, z, near, dt, run);
    if (!there) g.act = 'none';
    return there;
  }

  private stand(g: Guest, i: number, at: { x: number; z: number }, dt: number): void {
    const b = g.body;
    this.legs[i]!.still(b, dt);
    this.legs[i]!.face(b, at.x, at.z, dt);
  }

  /** Nobody stands in the way of somebody who walks up to them. */
  private yieldTo(g: Guest, you: Player, dt: number): void {
    const b = g.body;
    const d = Math.hypot(b.x - you.x, b.z - you.z);
    if (d > ROOM || d < 1e-3 || Math.abs(b.y - you.y) > 1.5) return;
    [b.x, b.z] = this.world.push?.(b.x + ((b.x - you.x) / d) * dt * 1.8, b.z + ((b.z - you.z) / d) * dt * 1.8, b.y, 0.32) ?? [b.x, b.z];
  }

  private seen(you: Player, x: number, z: number): boolean {
    const [dx, dz] = [x - you.x, z - you.z];
    const far = Math.hypot(dx, dz);
    return far < 90 && (dx * -Math.sin(you.yaw) + dz * -Math.cos(you.yaw)) / (far || 1) > 0.35;
  }

  private rest(dt: number, you: Player, mate: Player, leapt: boolean): void {
    const far = Math.hypot(you.x - this.state.x, you.z - this.state.z);
    this.people.forEach((g, i) => {
      if (this.listens(g, i, you, dt)) return;
      const p = this.round(i);
      const off = Math.hypot(g.body.x - p.x, g.body.z - p.z);
      if (g.hidden || leapt || (off > 1 && far > 70 && !this.seen(you, g.body.x, g.body.z))) this.put(g, p.x, p.z);
      if (far > 130 && off < 2) return;
      const firm = this.legs[i]!;
      if (!this.walk(g, i, 'camp', p.x, p.z, 0.45, dt, you, mate)) {
        if (firm.way.tries > 5 && !this.seen(you, g.body.x, g.body.z)) this.put(g, p.x, p.z);
        return;
      }
      const close = Math.hypot(you.x - g.body.x, you.z - g.body.z) < 5;
      this.stand(g, i, close ? you : this.state, dt);
      const t = this.clock + i * 7;
      g.act = close ? 'talk' : i === 1 && t % 24 < 9 ? 'hammer' : far > 7 && far < 22 && t % 9 < 3 && i === 2 ? 'wave' : 'none';
      g.phase = (this.clock / (g.act === 'hammer' ? 0.9 : 1.6)) % 1;
      this.yieldTo(g, you, dt);
    });
  }

  private follow(dt: number, you: Player, mate: Player, away: boolean, leapt: boolean): void {
    const apart = this.apart(you, away);
    const house = this.stead.dwellings.some((h) => within(h, you.x, you.z, 1));
    this.people.forEach((g, i) => this.trail(g, i, i, dt, you, mate, apart, house, leapt));
    if (away) return;
    // A finished house near enough to see its door is home.
    const h = this.nearest(you.x, you.z);
    if (h && Math.hypot(h.x - you.x, h.z - you.z) < 15 && this.people.some((g) => Math.hypot(g.body.x - h.x, g.body.z - h.z) < 24)) this.arrive(h);
  }

  /** Where nobody can come after you. */
  private apart(you: Player, away: boolean): boolean {
    return away || you.swimming || insideMill(you.x, you.z) || Math.hypot(you.x - LIGHT.x, you.z - LIGHT.z) < 5.5 || Math.abs(you.y - this.world.height(you.x, you.z, -1e6)) > 2.5;
  }

  /** One of them comes after you, in this place of the line. */
  private trail(g: Guest, i: number, row: number, dt: number, you: Player, mate: Player, apart: boolean, house: boolean, leapt: boolean): void {
    if (this.listens(g, i, you, dt)) return;
    const b = g.body;
    const far = Math.hypot(you.x - b.x, you.z - b.z);
    if (g.hidden) this.put(g, b.x, b.z);
    this.lost[i] = !apart && (far > 32 || this.legs[i]!.way.tries > 3) ? this.lost[i]! + dt : 0;
    if (!apart && you.grounded && (this.lost[i]! > 4 + i * 0.7 || leapt) && !(this.seen(you, b.x, b.z) && far < 90)) {
      const spot = [2.5, -2.5, 3.1, 2.1, -2.1, 2.8, -2.8].flatMap((a) => [10, 14].map((d) => ({ x: you.x - Math.sin(you.yaw + a) * d, z: you.z - Math.cos(you.yaw + a) * d })))
        .find((p) => this.open(p.x, p.z, you.y) && !this.seen(you, p.x, p.z) && this.people.every((o) => o === g || Math.hypot(o.body.x - p.x, o.body.z - p.z) > 1.2));
      if (spot) {
        this.put(g, spot.x, spot.z, you.y + 1);
        this.lost[i] = 0;
        this.legs[i]!.reset();
        return;
      }
    }
    if (apart || house) {
      this.stand(g, i, you, dt);
      return this.yieldTo(g, you, dt);
    }
    // In a loose line behind you, each a little further back.
    const near = 3.4 + row * 1.5;
    if (far < (this.legs[i]!.moving ? near : near + 2)) {
      this.stand(g, i, you, dt);
      return this.yieldTo(g, you, dt);
    }
    g.act = 'none';
    this.walk(g, i, 'you', you.x, you.z, near, dt, you, mate, Math.hypot(you.vx, you.vz) > 3.6 || far > 10 + row * 2);
  }

  private arrive(h: HomeState): void {
    Object.assign(this.state, { how: 'home', x: h.x, z: h.z, day: morning(this.hours) });
    for (const l of this.legs) l.reset();
    const tell = (text: string): void => void this.tell.push({ text, keep: true });
    tell(say('lyra', 'Oh. Look at it. You built this?'));
    tell(say('kira', 'Good joints. Square corners. Whoever measured this is a friend of mine already.'));
    const drawn = this.home instanceof Hall;
    tell(say('tori', drawn ? 'And room for all of us. Give me a corner and a blanket, and I sleep like a stone.' : 'And a loft to sleep in. We can sling three beds up there and be in nobody’s way.'));
    this.tell.push({ text: `Tori, Kira and Lyra live at your house now. ${drawn ? 'They take the spare beds, or blankets on the floor while there are none' : 'They sleep in the loft'}, work round the house by day, and lay something by for you every morning.`, good: true, keep: true });
  }

  /** Spots round the house for work, clear of the door, the steps and every other plot. */
  private lay(h: HomeState): void {
    if (this.posts.length && this.clock - this.laid < 1 && this.postsAt === h) return;
    [this.laid, this.postsAt] = [this.clock, h];
    const key = this.stead.grove.trees.length + [h, ...this.stead.all].map((q) => `${q.x.toFixed(1)},${q.z.toFixed(1)},${q.built > 0}${q instanceof Hall ? `${q.ground0} ${q.flights.map((f) => `${f.x},${f.z}`).join(' ')}` : ''}`).join(' ');
    if (key === this.postsFor) return;
    this.postsFor = key;
    this.laying = true;
    const { w, d, gate } = plan(h);
    const rim = Math.hypot(w, d);
    const chosen: Post[] = [];
    const wish: readonly (readonly [number, Act, Post['prop']])[] = [[0.25, 'sit', 'chart'], [-0.25, 'hammer', 'bench'], [Math.PI, 'water', 'pots']];
    for (const [from, act, prop] of wish) {
      let found: Post | null = null;
      for (const far of [1.9, 2.8, 3.8, 5, 6.5]) {
        for (let k = 0; k < 24 && !found; k++) {
          // Nearest the wished side first, then further round both ways. 0 is to the right of the door.
          const a = from + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12);
          const l = { x: Math.cos(a) * (rim + far), z: Math.sin(a) * (rim + far) };
          if (l.z > d - 0.5 && Math.abs(l.x - gate.x) < 2.3 && !(h instanceof Hall)) continue;
          const p = outward(h, l.x, l.z);
          // Every door of a house of your own stays free.
          if (this.stead.halls.some((q) => q.flights.some((f) => {
            const foot = outward(q.at, f.x + WAYS[f.way]![0] * 1.5, f.z + WAYS[f.way]![1] * 1.5);
            return Math.hypot(foot.x - p.x, foot.z - p.z) < 2.8;
          }))) continue;
          if (!this.open(p.x, p.z, h.y - 0.8, 1.25) || this.stead.all.some((q) => within(q, p.x, p.z, 1.3))) continue;
          if (chosen.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 3.4)) continue;
          const yaw = wrapAngle(Math.atan2(-(p.x - h.x), -(p.z - h.z)) + (act === 'sit' ? 0.5 : 2.2));
          // Room to walk all round the thing itself, too.
          const [tx, tz] = this.ahead({ ...p, yaw: yaw });
          const q = this.world.push?.(tx, tz, this.world.height(tx, tz, h.y), 1.05) ?? [tx, tz];
          if (Math.hypot(q[0] - tx, q[1] - tz) > 0.01 || Math.abs(this.world.height(tx, tz, h.y) - this.world.height(p.x, p.z, h.y)) > 0.35) continue;
          found = { ...p, yaw: yaw, act, prop };
        }
        if (found) break;
      }
      // No room at all: on the ground before the door, a few steps off, and nothing to work at.
      const i = chosen.length;
      chosen.push(found ?? { ...outward(h, gate.x + 2.6 + i * 1.3, d + 4.6), yaw: h.turn + Math.PI, act: 'none', prop: null });
    }
    this.posts = chosen;
    this.laying = false;
  }

  /** Whoever you talk with stands still, looks at you and goes nowhere. */
  /** What one of them does who sits somewhere with you. */
  sits: ((who: GuestName) => Part | null) | null = null;

  private listens(g: Guest, i: number, you: Player, dt: number): boolean {
    const seat = g.hidden || g.bed !== null || g.rung !== null ? null : this.sits?.(g.who);
    if (seat) {
      Object.assign(g, perform(g.body, this.legs[i]!, seat, this.world, [], you, this.clock, dt));
      return true;
    }
    if (g.who !== this.talking || g.hidden || g.bed !== null || g.rung !== null) return false;
    const sits = g.act === 'sit';
    if (sits) this.legs[i]!.still(g.body, dt);
    else this.stand(g, i, you, dt);
    g.act = sits ? 'sit' : 'talk';
    g.phase = (this.clock / 1.6) % 1;
    this.yieldTo(g, you, dt);
    return true;
  }

  /** The nearest spot on dry land with the water in front of it, if the sea or a river is near the house. */
  private shore(h: HomeState): { x: number; z: number; yaw: number } | null {
    const key = `${h.x.toFixed(1)} ${h.z.toFixed(1)}`;
    if (this.coast.key === key) return this.coast.at;
    let at: { x: number; z: number; yaw: number } | null = null;
    for (let d = 14; d <= 110 && !at; d += 5) {
      for (let k = 0; k < 28 && !at; k++) {
        const a = (k / 28) * Math.PI * 2;
        const [x, z] = [h.x + Math.cos(a) * d, h.z + Math.sin(a) * d];
        if (this.world.water(x, z) < this.world.height(x, z, 1e6) + 0.25) continue;
        // The tide comes up, so a few steps back from it.
        for (const back of [5, 8, 11]) {
          const p = { x: x - Math.cos(a) * back, z: z - Math.sin(a) * back };
          if (this.open(p.x, p.z, this.world.height(p.x, p.z, 1e6)) && this.world.water(p.x, p.z) < this.world.height(p.x, p.z, 1e6)) {
            at = { ...p, yaw: Math.atan2(-(x - p.x), -(z - p.z)) };
            break;
          }
        }
      }
    }
    this.coast = { key, at };
    return at;
  }

  /** What the house offers somebody who plans a day. */
  needs(who: GuestName): Needs {
    const { home } = this;
    const near = home ? this.stead.works.filter((w) => w.built >= plan(w).pieces.length && Math.hypot(w.x - home.x, w.z - home.z) < 70) : [];
    const garden = near.find((w) => w.kind === 'garden' || w.kind === 'field');
    const walks = home ? WALKS[who].filter((id) => Math.hypot(place(id).x - home.x, place(id).z - home.z) > WALK && this.runs(id)) : [];
    return { walks, garden: !!garden, dry: !!garden && this.stead.farm.thirst((w) => near.includes(w)) >= 4, works: near.length > 0, shore: !!home && this.shore(home) !== null };
  }

  /** Where the evening is spent: round a fire bowl of yours, or before the door. */
  private hearth(h: HomeState): { x: number; z: number } {
    const bowl = this.stead.lights.all.find((l) => l.kind === 'bowl' && !l.public && Math.hypot(l.x - h.x, l.z - h.z) < 35);
    if (bowl) return bowl;
    const posts = this.posts.filter((p) => p.prop);
    const p = posts[0] ?? this.posts[0]!;
    // Out from the chart, away from the house.
    const d = Math.hypot(p.x - h.x, p.z - h.z) || 1;
    return { x: p.x + ((p.x - h.x) / d) * 2.6, z: p.z + ((p.z - h.z) / d) * 2.6 };
  }

  /** What the plan comes to: where to go, which way to look and what to do there. Null is their own work. */
  private errand(g: Guest, i: number, h: HomeState): { name: string; x: number; z: number; near: number; look: { x: number; z: number }; act: Act; chat?: number } | null {
    const slot = this.minds?.slot(g.who);
    if (!slot) return null;
    const post = this.posts[i]!;
    if (slot.do === 'fire') {
      const c = this.hearth(h);
      // A place of her own in the ring, a little further round or out where something stands.
      for (const [turn, out] of [[0, 1.9], [0.4, 1.9], [-0.4, 1.9], [0.8, 2.3], [-0.8, 2.3], [0, 2.9]] as const) {
        const a = 0.6 + i * 2.1 + turn;
        const p = { x: c.x + Math.cos(a) * out, z: c.z + Math.sin(a) * out };
        if (this.open(p.x, p.z, this.world.height(c.x, c.z, h.y + 1))) return { name: 'fire', ...p, near: 0.4, look: c, act: 'none', chat: i };
      }
      return null;
    }
    if (slot.do === 'shore') {
      const s = this.shore(h);
      if (!s) return null;
      const p = { x: s.x + Math.cos(s.yaw) * (i - 1) * 1.7, z: s.z - Math.sin(s.yaw) * (i - 1) * 1.7 };
      return { name: 'shore', ...p, near: 0.6, look: { x: p.x - Math.sin(s.yaw) * 6, z: p.z - Math.cos(s.yaw) * 6 }, act: 'none' };
    }
    if (slot.do === 'visit' || (slot.do === 'help' && !this.needs(g.who).garden)) {
      const k = this.people.findIndex((o) => o.who === slot.friend);
      const o = this.people[k];
      const at = this.posts[k];
      if (!o || !at || o.away || o.who === this.state.out || o.bed !== null || post === at) return null;
      // To wherever the other one is, as long as that is standing still.
      const q = Math.hypot(o.body.vx, o.body.vz) < 0.4 && !o.hidden ? o.body : at;
      const a = Math.atan2(post.z - q.z, post.x - q.x);
      return { name: `to ${o.who} ${Math.round(q.x)} ${Math.round(q.z)}`, x: q.x + Math.cos(a) * 1.8, z: q.z + Math.sin(a) * 1.8, near: 0.5, look: q, act: 'none', chat: 0 };
    }
    if (slot.do === 'beds' || slot.do === 'help' || slot.do === 'mend') {
      const all = this.stead.works.filter((w) => w.built >= plan(w).pieces.length && Math.hypot(w.x - h.x, w.z - h.z) < 70 && (slot.do === 'mend' || w.kind === 'garden' || w.kind === 'field'));
      if (!all.length) return null;
      // A little round: another side, or another plot, every half minute or so.
      const turn = Math.floor((this.clock + i * 13) / 34);
      const w = all[turn % all.length]!;
      const { w: wide, d } = plan(w);
      for (let k = 0; k < 4; k++) {
        const side = (turn + k + i) % 4;
        const along = (((turn * 7 + i * 3) % 5) - 2) / 2.6;
        const l = side === 0 ? { x: wide + 0.75, z: along * d } : side === 1 ? { x: along * wide, z: -d - 0.75 } : side === 2 ? { x: -wide - 0.75, z: along * d } : { x: (along < 0 ? -0.8 : 0.8) * wide, z: d + 0.75 };
        const p = outward(w, l.x, l.z);
        if (!this.open(p.x, p.z, w.y)) continue;
        const look = outward(w, l.x * 0.6, l.z * 0.6);
        return { name: `plot ${turn} ${k}`, ...p, near: 0.45, look, act: slot.do === 'mend' ? 'hammer' : 'water' };
      }
      return null;
    }
    return null;
  }

  /** A walk that somebody takes alone: off over the hill, and there when you come by. True while it lasts. */
  private stroll(g: Guest, i: number, h: HomeState, dt: number, you: Player, mate: Player, leapt: boolean): boolean {
    const slot = this.minds?.slot(g.who);
    const to = slot?.do === 'trip' && !this.rain && g.away !== ROAD ? slot.place ?? null : null;
    const b = g.body;
    const youHome = Math.hypot(you.x - h.x, you.z - h.z);
    if (!to) {
      const was = g.away;
      if (!was) return false;
      const home = (): false => {
        g.away = null;
        // A walk broken off at the gate brings nothing.
        if (was !== ROAD && this.hours - g.left > 2) this.minds?.returned(g.who, was);
        return false;
      };
      const off = Math.hypot(b.x - h.x, b.z - h.z);
      if (leapt && youHome < 130) return home();
      if (!g.hidden) {
        if (off < 60) return home();
        // In your sight she walks, and out of it she is on her way.
        const near = Math.hypot(b.x - you.x, b.z - you.z);
        if (near < 30 || (near < 95 && this.seen(you, b.x, b.z))) {
          if (this.walk(g, i, 'home', h.x, h.z, 40, dt, you, mate)) this.stand(g, i, h, dt);
          return true;
        }
        Object.assign(g, { hidden: true, act: 'none' });
        return true;
      }
      if (youHome > 130) return true;
      const post = this.posts[i]!;
      if (!this.seen(you, post.x, post.z) && Math.hypot(you.x - post.x, you.z - post.z) > 12) {
        this.put(g, post.x, post.z, h.y + 1, post.yaw);
        g.away = was;
        return home();
      }
      // You are at the house and would see somebody step out of the air, so the last stretch is walked.
      const from = was === ROAD ? b : place(was);
      for (let k = 0; k < 30; k++) {
        const a = Math.atan2(from.z - h.z, from.x - h.x) + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.2;
        const far = 42 - (k % 3) * 6;
        const q = { x: h.x + Math.cos(a) * far, z: h.z + Math.sin(a) * far };
        const near = Math.hypot(q.x - you.x, q.z - you.z);
        if (near < 24 || (near < 45 && this.seen(you, q.x, q.z)) || !this.open(q.x, q.z, this.world.height(q.x, q.z, 1e6))) continue;
        this.put(g, q.x, q.z);
        g.away = was;
        return home();
      }
      return true;
    }
    const p = place(to);
    const there = Math.hypot(you.x - p.x, you.z - p.z);
    const reach = Math.max(place(to).radius, 40);
    const gone = g.away === to && (g.hidden || (Math.hypot(b.x - p.x, b.z - p.z) < reach + 12 && Math.hypot(b.x - h.x, b.z - h.z) > 120));
    if (!gone) {
      // On the way out, for as long as you can see it.
      const d = Math.hypot(p.x - h.x, p.z - h.z);
      const out = Math.min(d, 115);
      const mark = { x: h.x + ((p.x - h.x) / d) * out, z: h.z + ((p.z - h.z) / d) * out };
      if (g.away !== to) g.left = this.hours;
      g.away = to;
      const far = Math.hypot(b.x - h.x, b.z - h.z);
      if (g.bed !== null || leapt || (!this.seen(you, b.x, b.z) && far > 30) || Math.hypot(b.x - you.x, b.z - you.z) > 90) {
        Object.assign(g, { hidden: true, bed: null, rung: null, act: 'none' });
        return true;
      }
      if (this.walk(g, i, 'off', mark.x, mark.z, 3, dt, you, mate) || this.legs[i]!.way.tries > 4) this.stand(g, i, p, dt);
      return true;
    }
    if (there > reach + 80) {
      Object.assign(g, { hidden: true, act: 'none' });
      return true;
    }
    if (g.hidden) {
      for (let k = 0; k < 120; k++) {
        const a = k * 2.4;
        const d = 3 + k * 0.9;
        const q = { x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d };
        if (Math.hypot(q.x - you.x, q.z - you.z) < 22 || this.seen(you, q.x, q.z) && Math.hypot(q.x - you.x, q.z - you.z) < 60) continue;
        if (!this.open(q.x, q.z, this.world.height(q.x, q.z, 1e6), 0.6) || insideMill(q.x, q.z)) continue;
        this.put(g, q.x, q.z);
        g.away = to;
        break;
      }
      if (g.hidden) return true;
    }
    const close = Math.hypot(you.x - b.x, you.z - b.z) < 7;
    this.stand(g, i, close ? you : p, dt);
    g.act = close ? (this.clock % 9 < 3 && Math.hypot(you.x - b.x, you.z - b.z) > 3 ? 'wave' : 'talk') : 'none';
    g.phase = (this.clock / 1.6) % 1;
    this.yieldTo(g, you, dt);
    return true;
  }

  /** You ask one of them along, or send her home. */
  outing(who: GuestName | null): void {
    const was = this.people.find((g) => g.who === this.state.out);
    // Whoever was with you walks home by herself.
    if (was && was.who !== who) was.away = ROAD;
    this.state.out = who;
    this.ranged = false;
    for (const l of this.legs) l.reset();
  }

  private live(dt: number, hours: number, you: Player, mate: Player, leapt: boolean, riding: boolean): void {
    const h = this.home;
    if (!h) {
      // Their house is gone: back to being guests, wherever they stand.
      Object.assign(this.state, { how: 'along' });
      for (const g of this.people) if (g.bed !== null || g.hidden) this.put(g, this.state.x, this.state.z);
      return;
    }
    [this.state.x, this.state.z] = [h.x, h.z];
    this.lay(h);
    const night = nightly(hours) && livable(h);
    const far = Math.hypot(you.x - h.x, you.z - h.z);
    if (this.state.out) {
      if (far > 45) this.ranged = true;
      if (this.ranged && far < 16) {
        const who = this.state.out;
        this.tell.push({ text: say(who, LINES[who].back[0]!), keep: true });
        this.minds?.remember(`out:${who}.${morning(hours)}`, [who]);
        this.outing(null);
      }
    }
    this.people.forEach((g, i) => {
      const post = this.posts[i]!;
      const b = g.body;
      if (this.listens(g, i, you, dt)) return;
      if (this.state.out === g.who) {
        if (g.bed !== null || g.rung !== null) this.put(g, post.x, post.z, h.y + 1, post.yaw);
        g.away = null;
        const house = this.stead.dwellings.some((q) => within(q, you.x, you.z, 1));
        return this.trail(g, i, 0, dt, you, mate, this.apart(you, riding), house, leapt);
      }
      if (this.stroll(g, i, h, dt, you, mate, leapt)) return;
      const loose = leapt || g.hidden || far > 130;
      if (loose) {
        // Nobody looks, so everybody is where the hour wants them.
        if (night) this.lie(g, i, h);
        else if (g.hidden || g.bed !== null || leapt || Math.hypot(b.x - post.x, b.z - post.z) > 1) this.put(g, post.x, post.z, h.y + 1, post.yaw);
        if (far > 130) return;
      }
      if (night) return this.retire(g, i, h, dt, you, mate);
      if (g.bed !== null) {
        // Down the ladder, one after another.
        if (hours % 24 < DOWN + 0.05 + i * 0.08) return;
        g.bed = null;
        const bed = this.berth(h, i);
        if (bed) {
          const { floor } = comforts(h);
          const up = [...floor].sort((p, q) => Math.hypot(p.x - bed.x, p.z - bed.z) - Math.hypot(q.x - bed.x, q.z - bed.z))[bed.flat ? 0 : Math.min(i, floor.length - 1)] ?? post;
          this.put(g, up.x, up.z, h.y + 0.5);
          this.legs[i]!.reset();
          return;
        }
        g.rung = 1;
      }
      if (g.rung !== null) return this.climb(g, i, h, dt, -1);
      const t = this.clock + i * 31;
      // Work, with a walk over to somebody else now and then.
      const friend = this.posts[(i + 1) % 3]!;
      const errand = this.errand(g, i, h);
      if (errand) return this.run(g, i, h, errand, dt, you, mate);
      const visit = !this.minds && t % 110 > 84 && post.act !== 'none' && friend.act !== 'none';
      const to = visit ? { x: friend.x + Math.cos(friend.yaw) * 1.7, z: friend.z - Math.sin(friend.yaw) * 1.7 } : post;
      const name = visit ? 'visit' : 'post';
      if (!this.walk(g, i, name, to.x, to.z, 0.35, dt, you, mate)) {
        this.busy[i] = this.busy[i]! + dt;
        if (this.busy[i]! > 25 && !this.seen(you, b.x, b.z) && !this.seen(you, post.x, post.z)) {
          this.put(g, post.x, post.z, h.y + 1, post.yaw);
          this.busy[i] = 0;
        }
        return;
      }
      this.busy[i] = 0;
      const close = Math.hypot(you.x - b.x, you.z - b.z) < 2.6;
      if (close && !visit && post.act === 'sit') {
        // She keeps her seat while you talk, and looks up.
        this.legs[i]!.still(b, dt);
        b.yaw = wrapAngle(b.yaw + clamp(wrapAngle(post.yaw - b.yaw), -4 * dt, 4 * dt));
        g.act = 'sit';
        return;
      }
      if (close || visit || post.act === 'none') {
        this.stand(g, i, close ? you : visit ? this.people[(i + 1) % 3]!.body : h, dt);
        g.act = close || (visit && t % 14 < 7) ? 'talk' : 'none';
        g.phase = (this.clock / 1.6) % 1;
        if (close) this.yieldTo(g, you, dt);
        return;
      }
      this.legs[i]!.still(b, dt);
      b.yaw = wrapAngle(b.yaw + clamp(wrapAngle(post.yaw - b.yaw), -4 * dt, 4 * dt));
      const rest = post.act !== 'sit' && t % 17 > 12;
      g.act = rest ? 'none' : post.act;
      g.phase = (this.clock / (post.act === 'hammer' ? 0.9 : 2.6)) % 1;
    });
    this.help(h, hours, far);
  }

  /** Goes on an errand and does it. */
  private run(g: Guest, i: number, h: HomeState, e: NonNullable<ReturnType<Guests['errand']>>, dt: number, you: Player, mate: Player): void {
    const b = g.body;
    const near = Math.hypot(you.x - b.x, you.z - b.z);
    // Somebody who walks up to her is worth a stop.
    if (near < 2.6 && this.legs[i]!.moving === false) {
      this.stand(g, i, you, dt);
      g.act = 'talk';
      g.phase = (this.clock / 1.6) % 1;
      return this.yieldTo(g, you, dt);
    }
    if (!this.walk(g, i, e.name, e.x, e.z, e.near, dt, you, mate)) {
      this.busy[i] = this.busy[i]! + dt;
      if (this.busy[i]! > 25 && !this.seen(you, b.x, b.z) && !this.seen(you, e.x, e.z)) {
        this.put(g, e.x, e.z, h.y + 6);
        this.busy[i] = 0;
      }
      return;
    }
    this.busy[i] = 0;
    this.stand(g, i, e.look, dt);
    const t = this.clock + i * 5;
    // In company they take turns to speak.
    g.act = e.chat !== undefined ? (Math.floor(t / 5) % 3 === e.chat ? 'talk' : 'none') : t % 15 > 10 ? 'none' : e.act;
    g.phase = (this.clock / (g.act === 'hammer' ? 0.9 : g.act === 'water' ? 2.6 : 1.6)) % 1;
    if (g.act === 'water') this.stead.farm.drench((w) => Math.hypot(w.x - b.x, w.z - b.z) < Math.hypot(plan(w).w, plan(w).d) + 1.5);
  }

  /** Two of them who stand together within earshot. */
  pair(you: Player): [GuestName, GuestName] | null {
    const here = this.people.filter((g) => this.out && !g.hidden && g.bed === null && g.rung === null && Math.hypot(g.body.x - you.x, g.body.z - you.z) < 11 && Math.hypot(g.body.vx, g.body.vz) < 0.5);
    for (const a of here) for (const b of here) if (a !== b && Math.hypot(a.body.x - b.body.x, a.body.z - b.body.z) < 4.2) return [a.who, b.who];
    return null;
  }

  /** In by the door, up the ladder and into the blankets. */
  private retire(g: Guest, i: number, h: HomeState, dt: number, you: Player, mate: Player): void {
    if (g.bed !== null) return;
    if (g.rung !== null) return this.climb(g, i, h, dt, 1);
    // One after another, so that the door never sees three.
    if (this.hours % 24 >= UP && this.hours % 24 < UP + i * 0.12) return;
    const bed = this.berth(h, i);
    const p = bed ? (!bed.flat && h instanceof Hall && h.beside(bed)) || bed : outward(h, LOFT.foot.x, LOFT.foot.z);
    this.busy[i] = this.busy[i]! + dt;
    if (bed) {
      if (this.walk(g, i, 'bed', p.x, p.z, 0.5, dt, you, mate) || (this.busy[i]! > 40 && (!this.seen(you, g.body.x, g.body.z) || this.busy[i]! > 70))) this.lie(g, i, h);
      return;
    }
    if (this.walk(g, i, 'ladder', p.x, p.z, 0.4, dt, you, mate)) {
      g.rung = 0;
      this.busy[i] = 0;
    } else if (this.busy[i]! > 50 && (!this.seen(you, g.body.x, g.body.z) || this.busy[i]! > 110)) this.lie(g, i, h);
  }

  private lie(g: Guest, i: number, h: HomeState): void {
    const bed = this.berth(h, i);
    const p = bed ?? outward(h, (LOFT.x0 + LOFT.x1) / 2, LOFT.beds[i]!);
    Object.assign(g, { bed: i, rung: null, hidden: false, act: 'none' });
    this.busy[i] = 0;
    g.body.put(p.x, bed ? bed.y : h.y + LOFT.y, p.z);
  }

  private climb(g: Guest, i: number, h: HomeState, dt: number, way: 1 | -1): void {
    const b = g.body;
    g.rung = g.rung! + (way * dt) / 2.4;
    const t = Math.max(0, Math.min(1, g.rung));
    const p = outward(h, LOFT.foot.x - 0.3 * t, LOFT.foot.z);
    [b.x, b.y, b.z] = [p.x, h.y + (LOFT.y - 0.35) * t, p.z];
    b.vx = b.vy = b.vz = 0;
    b.yaw = h.turn + Math.PI / 2;
    g.act = 'pull';
    g.phase = (t * 4) % 1;
    if (way > 0 && g.rung >= 1) this.lie(g, i, h);
    else if (way < 0 && g.rung <= 0) {
      const q = outward(h, LOFT.foot.x, LOFT.foot.z);
      this.put(g, q.x, q.z, h.y + 0.5);
      this.legs[i]!.reset();
    }
  }

  /** Every morning there is something by the door, as long as you come by. */
  private help(h: HomeState, hours: number, far: number): void {
    const day = morning(hours);
    if (day <= this.state.day || far > 30) return;
    this.state.day = day;
    const { stead } = this;
    stead.gain('wood', 5);
    stead.gain('rope', 1);
    stead.farm.gain('fish', 2);
    const near = (p: { x: number; z: number }): boolean => Math.hypot(p.x - h.x, p.z - h.z) < 90;
    const wet = stead.farm.drench(near) + stead.grove.drench(near);
    this.tell.push({ text: `While you were busy, Kira put by 5 logs and a rope, Tori caught 2 fish${wet ? ', and Lyra watered everything that grows near the house' : ', and Lyra swept the steps and hummed'}.`, good: true, keep: true });
  }

  /** A house is finished while they still wait on the beach. */
  private news(you: Player): void {
    if (this.offered || this.state.how !== 'wait' || !this.nearest(you.x, you.z)) return;
    this.offered = true;
    this.tell.push({ text: 'Your house has a roof, and room for three more. Tori, Kira and Lyra still wait by the wreck. Go and ask them along.', keep: true });
  }

  deeds(you: Player): Deed[] {
    const { how } = this.state;
    if (how === 'shut' || this.since < 8) return [];
    const list: Deed[] = [];
    for (const g of this.people) {
      const b = g.body;
      if (g.hidden || g.bed !== null || g.rung !== null || Math.hypot(b.x - you.x, b.z - you.z) > 4) continue;
      // Nobody talks through a wall.
      if (this.stead.homes.some((h) => between(h, b, you)) || this.stead.halls.some((h) => h.parts(b, you))) continue;
      const name = GUEST_NAMES[g.who];
      const house = this.nearest(b.x, b.z);
      // One of them speaks for all when they should wait; with the others you can chat on the way.
      const [label, act] = how === 'along' && g.who === 'tori' ? ['Ask them to wait here', () => this.ask(g, 'stay')]
        : how === 'wait' && house ? ['Ask them to come along', () => this.ask(g, 'come')]
          : [`Talk to ${name}`, () => (this.minds ? this.minds.open(g.who) : this.chat(g))];
      // With two houses or more, Tori can be asked to move.
      const next = how === 'home' && g.who === 'tori' ? this.elsewhere : null;
      list.push({ id: `guest-${g.who}`, x: b.x, y: b.y + 1.3, z: b.z, near: 3.2, faint: true, aim: 0.93, label: this.minds ? (label.startsWith('Talk') ? label : `${label}  (Q: talk)`) : next ? `${label}  (Q: ask them to move to your other house)` : label, act, ...(this.minds ? !label.startsWith('Talk') && { turn: () => this.minds!.open(g.who), turnsTo: 'Talk' } : next && { turn: () => this.move(next) }) });
    }
    return list;
  }

  /** What you can ask one of them for while you talk, and the answer. */
  requests(who: GuestName): { label: string; act: () => string | null }[] {
    const { how } = this.state;
    const g = this.people.find((p) => p.who === who)!;
    const answer = (what: 'stay' | 'come' | 'off'): string => LINES[who][what][0]!;
    if (how === 'along') return [{ label: 'Wait here, all of you', act: () => (this.ask(g, 'stay'), null) }];
    if (how === 'wait') return this.nearest(0, 0) ? [{ label: 'Come along, all of you', act: () => (this.ask(g, 'come'), null) }] : [];
    const list: { label: string; act: () => string | null }[] = [];
    if (this.state.out === who) list.push({ label: 'You can go home now', act: () => {
      this.outing(null);
      return answer('off');
    } });
    else if (!nightly(this.hours)) list.push({ label: this.state.out ? `Come with me, in place of ${GUEST_NAMES[this.state.out]}` : 'Come with me for a while', act: () => {
      this.outing(who);
      return answer('come');
    } });
    const next = who === 'tori' ? this.elsewhere : null;
    if (next) list.push({ label: 'Move to my other house, all of you', act: () => {
      this.move(next);
      return null;
    } });
    return list;
  }

  /** What she is at when she is not at the house, in her own words. */
  doing(who: GuestName): string | null {
    const g = this.people.find((p) => p.who === who)!;
    if (this.state.out === who || this.state.how === 'along') return 'I am out walking with you. I have no other plans, and I want none.';
    if (this.state.how === 'wait') return this.nearest(0, 0) ? 'Waiting for you to say: come along.' : 'We keep the fire in and wait for a roof somewhere. Yours, with luck.';
    if (g.away === ROAD) return 'I am on my way home.';
    return null;
  }

  /** The next of your houses after the one they live in. */
  private get elsewhere(): HomeState | null {
    const all = this.stead.dwellings;
    const { home } = this;
    return home && all.length > 1 ? all[(all.indexOf(home) + 1) % all.length]! : null;
  }

  private move(h: HomeState): void {
    [this.state.x, this.state.z] = [h.x, h.z];
    for (const l of this.legs) l.reset();
    this.tell.push({ text: say('tori', 'The other house? Give us a minute to roll up the blankets. We will find our own way there.'), now: true });
  }

  private ask(g: Guest, what: 'stay' | 'come'): void {
    this.tell.push({ text: say(g.who, LINES[g.who][what][0]!), now: true });
    const { x, z } = g.body;
    Object.assign(this.state, what === 'come' ? { how: 'along' } : { how: 'wait', x, z });
    this.offered = true;
    for (const l of this.legs) l.reset();
  }

  private chat(g: Guest): void {
    this.tell.push({ text: say(g.who, this.line(g.who)), now: true });
  }

  /** Something that fits where she is. */
  line(who: GuestName): string {
    const how = this.state.out === who ? 'along' : this.state.how;
    const late = this.hours % 24 > 19 || this.hours % 24 < 5;
    const list = LINES[who][how === 'home' ? (late ? 'night' : 'home') : how === 'wait' ? 'camp' : 'along'];
    return list[this.turn[who]++ % list.length]!;
  }

  /** What the journal says. */
  get aim(): string | null {
    const { how } = this.state;
    if (how === 'shut') return null;
    if (how === 'home') return 'Tori, Kira and Lyra live at your house. They sleep under your roof and lay something by for you every morning.';
    if (how === 'along') return 'Tori, Kira and Lyra are walking with you. Lead them to your house.';
    return this.nearest(0, 0) ? 'Tori, Kira and Lyra wait for you to take them to your house.' : 'Tori, Kira and Lyra camp by the wreck until you have a finished house to take them to.';
  }

  /** Whether the loft of this house is slept in. */
  lives(h: HomeState): boolean {
    return this.home === h;
  }
}
