import { clamp } from '../core/math.ts';
import { LIGHT } from '../world/layout.ts';
import type { Angler, Catch } from './angling.ts';
import type { Task } from './farm.ts';
import { Hall } from './halls.ts';
import { between, comforts, type Comforts, floats, HAS, outward, plan, whole, within, type HomeState } from './homes.ts';
import { VINES_A_ROPE, type Homestead } from './homestead.ts';
import { insideMill } from './mill.ts';
import { Player, type Footing } from './player.ts';
import type { Deed, Told } from './story.ts';
import { BEAT, TREE_KINDS, TREES, type Pile, type Tree } from './woods.ts';
import { type Part, perform } from './fest.ts';
import { Walker } from './walker.ts';

/** The two who live on Skerrow. Change a name here and it changes everywhere. */
export type Who = 'juno' | 'tam';
export const NAMES: Record<Who, string> = { juno: 'Juno', tam: 'Tam' };
export const other = (who: Who): Who => (who === 'juno' ? 'tam' : 'juno');

export type Act = 'none' | 'chop' | 'hammer' | 'pull' | 'lift' | 'twist' | 'measure' | 'sit' | 'wave' | 'talk' | 'sow' | 'water' | 'milk' | 'fish' | 'ride' | 'dance' | 'clap' | 'fiddle' | 'drum' | 'pipe';

export interface CrewState {
  /** Whose eyes you look through. */
  lead: Who;
  /** Whether the other one comes along or waits. */
  order: 'along' | 'stay';
  /** You have said hello. */
  met: boolean;
  /** Where the other one is, or null in games from before there was one. */
  x: number | null;
  z: number | null;
  y: number | null;
  /** Logs on that one's shoulder. */
  logs: number;
}
export const newCrew = (): CrewState => ({ lead: 'tam', order: 'along', met: false, x: null, z: null, y: null, logs: 0 });

export interface Person {
  readonly who: Who;
  readonly body: Player;
  act: Act;
  /** How far through one stroke or gesture. */
  phase: number;
  /** Logs on the shoulder. */
  logs: number;
}

type Job =
  | { kind: 'haul'; pile: Pile }
  | { kind: 'deliver'; home: HomeState }
  | { kind: 'fell'; tree: Tree }
  | { kind: 'vine'; tree: Tree }
  | { kind: 'rope'; home: HomeState }
  | { kind: 'build'; home: HomeState }
  | { kind: 'tend'; task: Task }
  | { kind: 'plant'; x: number; z: number }
  | { kind: 'fish'; x: number; z: number; yaw: number };

/** What the island tells a companion each moment. */
export interface Around {
  hours: number;
  /** Where the waves stand, or -Infinity on dry land. */
  water(x: number, z: number): number;
  /** The seat in the bow while you sail together, or the one behind you on the cycle. */
  seat: { x: number; y: number; z: number } | null;
  /** That seat is on the cycle, and which way it points. */
  cycle?: number | null;
  /** While you fish: whether somebody standing there could cast. */
  waters?: ((a: Angler) => boolean) | null;
}

/** How far from the two of you work is looked for, and from the house. */
const FIND = 110;
const FAR_FIND = 210;
const SITE = 95;
/** A companion works a little slower than you do. */
const PACE = 0.75;
/** Seconds that a remark may wait for its turn. */
const LATE = 6;
/** What is said about something that happened, and can wait until other words have been read. */
const NEWS: ReadonlySet<string> = new Set(['hello', 'hello_axe', 'done', 'boat', 'ride', 'first_fish', 'fence', 'hull', 'morning', 'evening']);

const LINES: Record<Who, Record<string, readonly string[]>> = {
  juno: {
    hello: ['There you are. I am Juno. The mill, the light and the lock can wait a morning: this island needs a house. I brought a rule to measure with, and an axe stands in the block by the landing.'],
    hello_axe: ['There you are. I am Juno. You have found the axe, and I brought a rule to measure with. The mill, the light and the lock can wait a morning: this island needs a house.'],
    measure: ['Measure first. Then cut.', 'Four metres, give or take a beetle.', 'The rule says yes.', 'Straight enough. Mind your toes.', 'I measure so that we only cut once.'],
    fell: ['There she goes!', 'Stand clear!', 'Good timber, that.'],
    haul: ['I have these.', 'Logs coming through.', 'Heavier than they looked.'],
    vine: ['This one will make good rope.', 'Pretty flowers. Sorry, vine.'],
    rope: ['Over, under, and pull.', 'That will hold in a gale.'],
    build: ['Hold it there. A bit left. There.', 'Level. I checked twice.', 'Two hammers are better than one.', 'It is starting to look like a home.'],
    done: ['Look at that. We built that.'],
    along: ['Coming.', 'Lead on.'],
    stay: ['I will be here.', 'Take your time. I like the view.'],
    sow: ['Two to a hole, and one for the birds.', 'Straight rows. I used the rule.'],
    water: ['Drink up, you lot.', 'There. Better than rain.'],
    pick: ['Look at the size of this!', 'Supper is looking up.'],
    plant: ['Room for its elbows. I measured.', 'Grow tall, you.', 'In fifty years somebody will thank us. Or tomorrow.'],
    eggs: ['Still warm, these.'],
    milk: ['Hold still, you.', 'Three jugs. Good girl.'],
    fence: ['That will keep the sheep out. Mostly.', 'A good fence. I measured the gaps.'],
    hull: ['Measured twice. She will not leak. Much.', 'A plank here, a plank there. She is getting a shape.', 'I want the seat at the front.'],
    boat: ['Room for two. I will watch the bow.'],
    ride: ['Mind the sheep. And the trees. And the sea.', 'I measured. Two fit exactly.', 'You steer. I will say when to brake.'],
    fetch: ['You left this behind, so I wheeled it along.'],
    fish: ['Measured. Longer than yours.', 'Got one! Quiet now, there are more.', 'Into the basket with you.', 'I will not tell you what I use for bait.'],
    line: ['Room for a second line?', 'Hush. They can hear you thinking.'],
    first_fish: ['Now that is a fish. Let me get the rule.'],
    morning: ['Morning. The kettle is on.', 'Morning. I let you sleep.'],
    evening: ['There you are. I kept the fire in.'],
    inside: ['Boots off. We have a floor now.', 'I will sit by the fire a while.'],
    last: ['The bed and the hearth are yours to put in. You lit this idea, you light the fire.'],
    first: ['You lay the first beam. Then I know you mean it.'],
    bare: ['I see nothing we need near here. Shall we look further off together?'],
  },
  tam: {
    hello: ['Morning. Tam. I can lift things.'],
    hello_axe: ['Morning. Tam. I can lift things.'],
    measure: ['Looks about right.', 'Juno would measure this.', 'One tree, coming up.'],
    fell: ['Timber!', 'Down it goes.', 'Mind the crown.'],
    haul: ['Got them.', 'One trip. Always one trip.'],
    vine: ['Come down, you.', 'Good long ones, these.'],
    rope: ['Rope. Never enough of it.'],
    build: ['Hammer. Nail. Repeat.', 'That is not going anywhere.', 'You say when.'],
    done: ['Well. That is a house.'],
    along: ['Right behind you.'],
    stay: ['I will keep an eye on things.'],
    sow: ['In you go.', 'Grow well.'],
    water: ['A drop for everyone.'],
    pick: ['That is dinner.', 'Good ground, this.'],
    plant: ['Another one in.', 'Stand straight, lad.'],
    eggs: ['Thank you, ladies.'],
    milk: ['Easy now. There.'],
    fence: ['Solid. I leaned on it.'],
    hull: ['Tight as a drum.', 'She will float. Wood does.'],
    boat: ['I will sit still, I promise.'],
    ride: ['Hold tight? I am holding very tight.', 'This seat was made for somebody smaller.', 'Uphill I could walk beside you.'],
    fetch: ['Forgot something? Here you go.'],
    fish: ['Supper.', 'One more for the pan.', 'Nearly had my hat off.'],
    line: ['I will take this side.', 'Good spot. Quiet.'],
    first_fish: ['Well held. That one had opinions.'],
    morning: ['Morning. Slept like a log pile.'],
    evening: ['Evening. You did not miss much.'],
    inside: ['Dry feet. I like it here.'],
    last: ['Hearth and bed left. That part is yours.'],
    first: ['First beam is yours. Say when.'],
    bare: ['Nothing left to cut round here. We need to look further.'],
  },
};

/** Two people on one island: the one you are, and the one who works beside you. */
export class Crew {
  readonly people: Record<Who, Person>;
  lead: Who;
  order: 'along' | 'stay';
  met: boolean;
  readonly tell: Told[] = [];
  private readonly world: Footing;
  private readonly stead: Homestead;
  job: Job | null = null;
  /** Seconds spent on what the job is doing now, and which part of it that is. */
  private spent = 0;
  private measured = -1;
  private sinceThought = 0;
  private quiet = 6;
  private readonly said = new Map<string, number>();
  private turn = 0;
  private readonly legs: Walker;
  private waving = 0;
  /** Both of you sit in the boat, or on the cycle. */
  sailing = false;
  /** On the cycle, of the two. */
  riding = false;
  private lost = 0;
  /** Trees that could not be reached, for a while. */
  private readonly shunned = new Map<number | Pile, number>();
  /** Seconds in deep water or on a way that leads nowhere. */
  private bother = 0;
  private clock = 0;
  /** Set while you talk: whoever is with you stops for it. */
  talking = false;
  /** Begins a talk; set by whoever keeps their minds. */
  talk: (() => void) | null = null;
  /** It has been said that the stores belong to both. */
  private shared = false;
  /** Has come in and sat down, this visit. */
  private settled = false;

  constructor(world: Footing, stead: Homestead, at: { x: number; z: number; yaw: number; y?: number }, state: CrewState) {
    this.world = world;
    this.stead = stead;
    this.legs = new Walker(world, () => stead.all);
    this.lead = state.lead;
    this.order = state.order;
    this.met = state.met;
    const you = new Player(world, at.x, at.z, at.yaw, at.y);
    const beside = this.near(at.x, at.z, at.yaw, you.y, [7.5, 6, 9, 4.5, 3]);
    const them = state.x !== null && state.z !== null ? new Player(world, state.x, state.z, 0, state.y ?? undefined) : new Player(world, beside.x, beside.z, 0);
    const person = (who: Who): Person => ({ who, body: who === state.lead ? you : them, act: 'none', phase: 0, logs: 0 });
    this.people = { juno: person('juno'), tam: person('tam') };
    this.mate.logs = state.logs;
    them.yaw = Math.atan2(-(you.x - them.x), -(you.z - them.z));
  }

  /** Tells the companion the way round something that is no house. */
  set round(via: Walker['via']) {
    this.legs.via = via;
  }

  get you(): Person {
    return this.people[this.lead];
  }

  get mate(): Person {
    return this.people[other(this.lead)];
  }

  get state(): CrewState {
    const { x, y, z } = this.mate.body;
    return { lead: this.lead, order: this.order, met: this.met, x, y, z, logs: this.mate.logs };
  }

  /** Dry, open ground a few steps in front of somebody, or as near to that as there is. */
  private near(x: number, z: number, yaw: number, y: number, reach: readonly number[] = [4.5, 3, 6.5, 9]): { x: number; z: number } {
    for (const far of reach) {
      for (const a of [0.35, -0.35, 0.9, -0.9, 1.6, -1.6, 2.4, -2.4, 3.1]) {
        const p = { x: x - Math.sin(yaw + a) * far, z: z - Math.cos(yaw + a) * far };
        if (this.open(p.x, p.z, y)) return p;
      }
    }
    return { x, z };
  }

  private open(x: number, z: number, y: number): boolean {
    const h = this.world.height(x, z, y);
    if (Math.abs(h - y) > 2.6 || this.world.water(x, z) - h > 0.5) return false;
    const p = this.world.push?.(x, z, h, 0.4) ?? [x, z];
    const steep = Math.max(Math.abs(this.world.height(x + 0.5, z, h) - h), Math.abs(this.world.height(x, z + 0.5, h) - h));
    return Math.hypot(p[0] - x, p[1] - z) < 0.01 && steep < 0.45;
  }

  /** You become the other one, who has been standing where the picture goes. */
  swap(): void {
    this.lead = other(this.lead);
    const { you, mate } = this;
    you.act = mate.act = 'none';
    // Whatever was on the shoulder goes on the pile.
    if (you.logs) this.stead.gain('wood', you.logs);
    you.logs = 0;
    this.forget();
    this.met = true;
    this.tell.length = 0;
    this.tell.push({ text: `You are ${NAMES[this.lead]} now. ${NAMES[mate.who]} carries on beside you.`, now: true });
    this.quiet = 5;
  }

  private forget(): void {
    this.job = null;
    // Whatever comes next begins with getting there.
    if (this.mate.act === 'fish') this.mate.act = 'none';
    this.spent = 0;
    this.legs.reset();
  }

  private say(what: string, wait = 14): void {
    if (this.quiet > 0 && !what.startsWith('hello') && what !== 'done') return;
    const { who, body } = this.mate;
    // Nobody hears a word from the far side of a wood.
    if (Math.hypot(body.x - this.you.body.x, body.z - this.you.body.z) > 26) return;
    if (this.clock < (this.said.get(what) ?? -Infinity)) return;
    const list = LINES[who][what]!;
    this.tell.push({ text: `${NAMES[who]}: “${list[this.turn++ % list.length]}”`, ...(NEWS.has(what) ? {} : { at: this.clock }) });
    this.said.set(what, this.clock + (list.length > 1 ? 55 : 240));
    this.quiet = wait;
  }

  /** Other words are being read, so the companion keeps still for a while. */
  hush(seconds: number): void {
    this.quiet = Math.max(this.quiet, seconds);
  }

  deeds(): Deed[] {
    const { mate } = this;
    const b = mate.body;
    if (this.sailing || this.walled(b.x, b.z)) return [];
    const name = NAMES[mate.who];
    return [{
      id: 'mate', x: b.x, y: b.y + 1.3, z: b.z, near: 3.5, faint: true, aim: 0.93,
      label: !this.met ? `Say hello to ${name}` : `${this.request}${this.talk ? '  (Q: talk)' : ''}`,
      ...(this.met && this.talk && { turn: this.talk, turnsTo: 'Talk' }),
      act: () => {
        if (!this.met) return this.greet();
        this.ask();
      },
    }];
  }

  /** What you would ask whoever is with you, in the words of a prompt. */
  get request(): string {
    const name = NAMES[this.mate.who];
    return this.order === 'along' ? (this.site ? `Ask ${name} to stay and work here` : `Ask ${name} to wait here`) : `Ask ${name} to come along`;
  }

  /** Asks the other one to wait, or to come along again. */
  ask(): void {
    this.order = this.order === 'along' ? 'stay' : 'along';
    this.forget();
    this.quiet = 0;
    this.said.delete(this.order);
    // An answer comes at once, and no chatter from before is said after it.
    const kept = this.tell.filter((t) => t.keep);
    this.tell.length = 0;
    this.say(this.order, 8);
    if (this.tell[0]) this.tell[0].now = true;
    this.tell.push(...kept);
    this.waving = 0;
  }

  /** What the other one is busy with, in that one's own words. */
  get doing(): string {
    const { job } = this;
    const site = this.site;
    const what = site instanceof Hall ? 'the house you have drawn' : site ? `the ${plan(site).name}` : '';
    if (!job) return this.order === 'stay' ? 'Nothing at all. You asked me to wait, and I am very good at it.' : site ? `I am thinking about ${what}. Thinking is half of it.` : 'I am with you. That is the whole plan, and I like it.';
    const say: Record<Job['kind'], string> = {
      haul: `There are logs lying about, and they will not carry themselves${what ? ` to ${what}` : ''}.`, deliver: `These go on the pile for ${what}.`, fell: `We need wood for ${what}. I have my eye on a tree.`,
      vine: 'We are short of rope, so I am after vines.', rope: 'I am twisting rope. Over, under, and pull.', build: `I am at work on ${what}. Hand me a nail?`,
      tend: 'The garden and the animals. Somebody has to, and I like it.', plant: 'I am putting a seedling in beside each of yours.', fish: 'Fishing. Hush.',
    };
    return say[job.kind];
  }

  /** Whether a house wall stands between you and a spot. */
  private walled(x: number, z: number): boolean {
    const y = this.you.body;
    return this.stead.homes.some((h) => between(h, { x, z }, y)) || this.stead.halls.some((h) => h.parts({ x, y: y.y, z }, y));
  }

  /** The cycle has been brought to you, by whoever is with you. */
  brought(): boolean {
    const { you: { body: y }, mate: { body: b } } = this;
    if (!this.met || this.order !== 'along' || Math.hypot(y.x - b.x, y.z - b.z) > 26) return false;
    this.quiet = 0;
    this.said.delete('fetch');
    this.say('fetch', 8);
    return true;
  }

  private greet(): void {
    this.met = true;
    this.say(this.stead.axe ? 'hello_axe' : 'hello', 12);
    this.tell.push({ text: `${NAMES[this.mate.who]} comes along and works on whatever you build. Press C to see the island through ${this.mate.who === 'juno' ? 'her' : 'his'} eyes.`, keep: true });
  }

  /** The house that is being worked on, if it is near enough to matter. */
  get site(): HomeState | null {
    const { you, mate } = this;
    const who = this.order === 'along' ? you.body : mate.body;
    const h = this.stead.current ?? this.stead.open(who.x, who.z, SITE);
    if (!h) return null;
    return Math.hypot(h.x - who.x, h.z - who.z) < SITE ? h : null;
  }

  /** What the rest of a house still takes, less what there is. */
  private wants(h: HomeState): { wood: number; rope: number } {
    const { stores, woods } = this.stead;
    const all = h instanceof Hall ? h.need : plan(h).pieces.slice(h.built).reduce((s, p) => ({ wood: s.wood + p.wood, rope: s.rope + p.rope, light: s.light + (p.light ? p.wood : 0) }), { wood: 0, rope: 0, light: 0 });
    const lying = woods.piles.reduce((s, p) => s + (!p.of && Math.hypot(p.x - h.x, p.z - h.z) < FIND ? p.logs : 0), 0) + woods.falling.length * 4;
    return { wood: all.wood - Math.min(stores.cane, all.light) - stores.wood - this.mate.logs - lying, rope: all.rope - stores.rope };
  }

  private plan(): Job | null {
    const h = this.site;
    const { mate, stead } = this;
    const { stores, woods } = stead;
    if (mate.logs > 0) {
      const to = h ?? stead.current;
      if (to) return { kind: 'deliver', home: to };
      stead.gain('wood', mate.logs);
      mate.logs = 0;
    }
    const row = this.planting();
    if (row) return row;
    if (!h) return this.lines() ?? this.chores();
    // What you have drawn goes up as fast as there is wood for it.
    if (h instanceof Hall && stead.able(h, mate.body)) return { kind: 'build', home: h };
    // The first beam is yours to lay: until then the pegs can still be moved.
    if (!(h instanceof Hall) && !stead.lacks(h)) {
      // And so is the last piece, which makes it a home.
      if (h.built === whole(h) - 1 && !h.kind) {
        this.say('last');
        return null;
      }
      if (h.built > 0) return { kind: 'build', home: h };
      this.say('first');
    }
    // Pegs alone hold nobody up when there is something nicer to do.
    const cast = h.built === 0 ? this.lines() : null;
    if (cast) return cast;
    const next = h instanceof Hall ? { ...h.need, light: h.need.light > 0 && h.need.light === h.need.wood } : plan(h).pieces[h.built]!;
    const wants = this.wants(h);
    const { x: yx, z: yz } = this.you.body;
    const tree = (fit: (t: Tree) => boolean, reach = FIND): Tree | null => {
      let best: Tree | null = null;
      let far = Infinity;
      woods.near(h.x, h.z, reach, (t, d) => {
        // What was planted is for you to fell.
        if (t.planted) return;
        // The one you are cutting is yours.
        if (woods.wear.has(t.id) && t.id !== this.measured && Math.hypot(t.x - yx, t.z - yz) < 4) return;
        // Not too far from the site, and not too far to walk from here.
        const cost = d + 0.6 * Math.hypot(t.x - mate.body.x, t.z - mate.body.z);
        if (cost < far && fit(t) && (this.shunned.get(t.id) ?? 0) < this.clock && !this.wet(t.x, t.z)) [best, far] = [t, cost];
      });
      return best ?? (reach === FIND ? tree(fit, FAR_FIND) : null);
    };
    const lashing = (): Job | null => {
      if (stores.vine >= VINES_A_ROPE) return { kind: 'rope', home: h };
      const t = tree((q) => woods.hangs(q));
      return t && { kind: 'vine', tree: t };
    };
    const plain = (q: Tree): boolean => woods.stands(q) && !TREES[q.kind].late;
    const timber = (): Job | null => {
      const pile = woods.piles.filter((p) => Math.hypot(p.x - h.x, p.z - h.z) < FAR_FIND && !this.wet(p.x, p.z) && (this.shunned.get(p) ?? 0) < this.clock)
        .sort((a, b) => Math.hypot(a.x - mate.body.x, a.z - mate.body.z) - Math.hypot(b.x - mate.body.x, b.z - mate.body.z))[0];
      if (pile) return { kind: 'haul', pile };
      if (wants.wood <= 0) return null;
      // Fruit trees are left standing, and bamboo is cut where it will do.
      const cane = next.light && stores.wood + stores.cane < next.wood ? tree((q) => q.kind === 'bamboo' && woods.stands(q), FIND - 1) : null;
      const wood = tree((q) => plain(q) && !woods.hangs(q)) ?? tree(plain);
      const far = (q: Tree): number => Math.hypot(q.x - mate.body.x, q.z - mate.body.z);
      const t = cane && (!wood || far(cane) < far(wood)) ? cane : wood;
      return t && { kind: 'fell', tree: t };
    };
    const short = stores.rope < next.rope && wants.rope > 0;
    const job = short ? lashing() ?? timber() : timber() ?? (wants.rope > 0 ? lashing() : null);
    if (!job && h.built > 0) this.say('bare');
    return job ?? (h.built === 0 ? this.lines() ?? this.chores() : null);
  }

  /** While you fish, a place beside you with water in front of it. */
  private lines(): Job | null {
    const { you: { body: y }, waters } = this;
    if (!waters || this.order !== 'along') return null;
    for (const [side, back] of [[2.3, 0.2], [-2.3, 0.2], [3.4, 0.6], [-3.4, 0.6], [1.9, 1.4], [-1.9, 1.4], [0, 2.2]] as const) {
      const x = y.x + Math.cos(y.yaw) * side + Math.sin(y.yaw) * back;
      const z = y.z - Math.sin(y.yaw) * side + Math.cos(y.yaw) * back;
      if (!this.open(x, z, y.y)) continue;
      if (waters({ x, z, y: this.world.height(x, z, y.y + 0.5) + 1.5, yaw: y.yaw, pitch: -0.12 })) return { kind: 'fish', x, z, yaw: y.yaw };
    }
    return null;
  }
  private waters: Around['waters'] = null;

  /** A fish on somebody's line. */
  caught(c: Catch | null, yours: boolean): void {
    if (!c || !this.met) return;
    if (yours) this.quiet = Math.min(this.quiet, 1.5);
    this.say(yours ? 'first_fish' : 'fish', 6);
  }

  /** While you plant trees, a place for one beside each of yours. One seedling is always left for you. */
  private planting(): Job | null {
    const { stead, order, you } = this;
    if (order !== 'along' || !stead.planting || stead.sincePlant > 30 || stead.grove.count < 2 || stead.row.length >= stead.yours * 2) return null;
    const at = stead.beside(you.body);
    return at && { kind: 'plant', ...at };
  }

  /** With nothing to build there is always the garden. */
  private chores(): Job | null {
    const { you, mate, order } = this;
    // She comes in to sit with you, unless she was asked to stay.
    if (order === 'along' && this.home()) return null;
    const at = order === 'along' ? you.body : mate.body;
    const all = [...this.stead.farm.tasks(at, you.body), ...this.stead.thirsty(at, you.body), ...(order === 'along' ? this.stead.ripe(you.body) : [])];
    const task = all.find((t) => (this.put.get(t.id) ?? 0) < this.clock && Math.hypot(t.x - at.x, t.z - at.z) < 45);
    return task ? { kind: 'tend', task } : null;
  }
  /** Chores that could not be done, for a while. */
  private readonly put = new Map<string, number>();

  private wet(x: number, z: number): boolean {
    return this.world.water(x, z) - this.world.height(x, z, 1e6) > 0.4;
  }

  /** Whether a job can still be done. */
  private stale(job: Job): boolean {
    const { woods, stores } = this.stead;
    if (job.kind === 'haul') return !woods.piles.includes(job.pile);
    if (job.kind === 'fell') return !woods.stands(job.tree);
    if (job.kind === 'vine') return !woods.hangs(job.tree);
    if (job.kind === 'rope') return stores.vine < VINES_A_ROPE;
    if (job.kind === 'deliver') return this.mate.logs === 0;
    if (job.kind === 'tend') return false;
    if (job.kind === 'plant') {
      const { planting: p, grove, plot, all } = this.stead;
      return !p || this.order !== 'along' || grove.count < 2 || Math.hypot(p.x - job.x, p.z - job.z) < 2 || grove.refuses(job.x, job.z, plot!, all, p.kind) !== null;
    }
    if (job.kind === 'fish') return !this.waters || this.order !== 'along' || !!this.site?.built || Math.hypot(job.x - this.you.body.x, job.z - this.you.body.z) > 8;
    if (!this.stead.all.includes(job.home)) return true;
    if (job.home instanceof Hall) return !this.stead.able(job.home, this.mate.body);
    return this.stead.lacks(job.home) !== null || job.home.built >= whole(job.home) - (job.home.kind ? 0 : 1);
  }

  step(dt: number, around: Around): void {
    this.clock += dt;
    this.legs.clock = this.clock;
    this.quiet = Math.max(0, this.quiet - dt);
    // Small talk about what has passed is not said at all.
    for (let i = this.tell.length; i-- > 0;) if (this.clock - (this.tell[i]!.at ?? this.clock) > LATE) this.tell.splice(i, 1);
    const { you, mate } = this;
    this.waters = around.waters ?? null;
    if (around.seat) {
      // A boat waits for a companion, and onto a cycle you climb from right beside it.
      const reach = around.cycle == null ? 30 : Math.hypot(you.body.vx, you.body.vz) < 2.5 ? 6.5 : 0;
      if (!this.sailing && this.order === 'along' && this.met && Math.hypot(mate.body.x - you.body.x, mate.body.z - you.body.z) < reach && (around.cycle == null || (!this.walled(mate.body.x, mate.body.z) && Math.abs(mate.body.y - you.body.y) < 2.5))) {
        this.sailing = true;
        this.riding = around.cycle != null;
        this.forget();
        if (mate.logs) this.stead.gain('wood', mate.logs);
        mate.logs = 0;
        this.say(this.riding ? 'ride' : 'boat');
      }
    } else if (this.sailing) {
      // Ashore again, a step behind you.
      this.sailing = this.riding = false;
      const p = this.near(you.body.x, you.body.z, you.body.yaw + Math.PI, you.body.y);
      mate.body.put(p.x, this.world.height(p.x, p.z, you.body.y + 1), p.z);
    }
    if (this.sailing && around.seat) {
      const b = mate.body;
      [b.x, b.y, b.z] = [around.seat.x, around.seat.y, around.seat.z];
      b.vx = b.vy = b.vz = 0;
      if (around.cycle != null) b.yaw = around.cycle;
      mate.act = around.cycle != null ? 'ride' : 'sit';
      return;
    }
    if (!this.met) return this.wait(dt);
    const part = this.revel?.(mate.who) ?? null;
    if (part && !this.talking) return this.feast(part, dt);
    if (this.feasting && !part && !this.talking && this.goBack(dt)) return;
    if (this.talking) {
      this.still(dt);
      if (mate.act !== 'sit') {
        this.face(you.body.x, you.body.z, dt);
        mate.act = 'talk';
      }
      mate.phase = (this.clock / 1.6) % 1;
      return;
    }
    this.waving = Math.max(0, this.waving - dt);
    if (this.job && this.stale(this.job)) this.forget();
    this.sinceThought += dt;
    if (!this.job && this.sinceThought > 0.6) {
      this.sinceThought = 0;
      this.job = this.plan();
      this.spent = 0;
      if (this.job) this.legs.way.to = '';
    }
    // When you go off somewhere, the work is left for later.
    if (this.job && this.job.kind !== 'tend' && this.job.kind !== 'fish' && this.job.kind !== 'plant' && this.order === 'along' && !this.site) this.forget();
    // You have cast a line, so the weeding can wait.
    if (this.job?.kind === 'tend' && this.waters && this.order === 'along') this.forget();
    if (this.job?.kind === 'tend' && (this.site?.built || Math.hypot(this.job.task.x - you.body.x, this.job.task.z - you.body.z) > (this.order === 'along' ? 50 : 1e9) || (this.order === 'along' && this.home()))) this.forget();
    const at = this.site ?? (this.job?.kind === 'tend' ? this.job.task : you.body);
    const m = mate.body;
    const strayed = this.job !== null && Math.hypot(m.x - at.x, m.z - at.z) > FAR_FIND + 25;
    this.bother = m.swimming || strayed || this.legs.way.tries > 7 ? this.bother + dt : Math.max(0, this.bother - dt * 0.2);
    if (this.bother > 6 && this.rescue()) return;
    if (this.job) this.work(this.job, dt, around.hours);
    else this.follow(dt);
  }

  /** What there is to do at a festival, while there is one. */
  revel: ((who: Who) => Part | null) | null = null;
  /** Where somebody can come from who was far off. */
  arrive: ((you: Player) => { x: number; y: number; z: number } | null) | null = null;

  /** Where the festival called somebody away from. */
  private feasting: { x: number; z: number; stay: boolean } | null = null;

  /** Whoever was asked to stay somewhere goes back there. True while on the way. */
  private goBack(dt: number): boolean {
    const from = this.feasting!;
    const b = this.mate.body;
    const there = !from.stay || this.order === 'along' || Math.hypot(b.x - from.x, b.z - from.z) < 1.5;
    if (!there && !this.seen(b.x, b.z) && !this.seen(from.x, from.z)) b.put(from.x, this.world.height(from.x, from.z, 1e6), from.z);
    else if (!there && this.legs.way.tries < 12) {
      this.mate.act = 'none';
      if (!this.legs.go(b, this.you.body, [this.you.body], 'back', from.x, from.z, 1.2, dt)) return true;
    }
    this.feasting = null;
    this.forget();
    return false;
  }

  /** Off to the festival, with the work left lying. */
  private feast(part: Part, dt: number): void {
    const { you, mate } = this;
    if (!this.feasting) {
      this.feasting = { x: mate.body.x, z: mate.body.z, stay: this.order === 'stay' };
      this.forget();
    }
    if (mate.logs) this.stead.gain('wood', mate.logs);
    mate.logs = 0;
    const b = mate.body;
    if ((Math.hypot(b.x - part.x, b.z - part.z) > 45 || this.legs.way.tries > 5) && !this.seen(b.x, b.z)) {
      const p = this.arrive?.(you.body);
      if (p) {
        b.put(p.x, p.y, p.z);
        this.legs.reset();
      }
    }
    Object.assign(mate, perform(b, this.legs, part, this.world, [], you.body, this.clock, dt));
  }

  /** Out of the water, or out of a corner: back to the house, or to you. Best while you look elsewhere. */
  private rescue(): boolean {
    const { you, mate } = this;
    const b = mate.body;
    if (this.bother < 12 && this.seen(b.x, b.z)) return false;
    // Whoever was asked to stay is put down at the nearest plot, not beside you.
    const far = (q: HomeState): number => Math.hypot(q.x - b.x, q.z - b.z);
    const h = this.site ?? (this.order === 'stay' ? [...this.stead.all].sort((p, q) => far(p) - far(q))[0] ?? null : this.home());
    const to = h ? { ...outward(h, 0.8, plan(h).d + 4.1), y: h.y } : you.body;
    if (!h && (you.body.swimming || !you.body.grounded)) return false;
    const p = this.near(to.x, to.z, h ? h.turn + Math.PI : 0, this.world.height(to.x, to.z, to.y + 0.5));
    b.put(p.x, this.world.height(p.x, p.z, to.y + 1), p.z);
    this.bother = 0;
    this.forget();
    return true;
  }

  /** Before you have met: a wave when you come near, and hello when you are close. */
  private wait(dt: number): void {
    const { you, mate } = this;
    const far = Math.hypot(you.body.x - mate.body.x, you.body.z - mate.body.z);
    this.still(dt);
    this.face(you.body.x, you.body.z, dt);
    mate.act = far < 22 && far > 3.6 ? 'wave' : far <= 3.6 ? 'talk' : 'none';
    mate.phase = (this.clock / 1.6) % 1;
    if (far < 3.6 && this.clock > 2.5) this.greet();
  }

  private still(dt: number): void {
    this.legs.still(this.mate.body, dt);
  }

  private face(x: number, z: number, dt: number): boolean {
    return this.legs.face(this.mate.body, x, z, dt);
  }

  /** Walks the companion towards a spot. True once it is near enough. */
  private go(name: string, x: number, z: number, near: number, dt: number, run = false): boolean {
    const there = this.legs.go(this.mate.body, this.you.body, [this.you.body], name, x, z, near, dt, run);
    if (!there) this.mate.act = 'none';
    return there;
  }

  /** Whether you could see this spot now. */
  private seen(x: number, z: number): boolean {
    const y = this.you.body;
    const [dx, dz] = [x - y.x, z - y.z];
    const far = Math.hypot(dx, dz);
    return far < 90 && (dx * -Math.sin(y.yaw) + dz * -Math.cos(y.yaw)) / (far || 1) > 0.35;
  }

  private follow(dt: number): void {
    const { you, mate, legs: { way, moving } } = this;
    const [y, b] = [you.body, mate.body];
    const far = Math.hypot(y.x - b.x, y.z - b.z);
    if (mate.act !== 'wave') mate.act = 'none';
    if (this.order === 'stay') {
      this.still(dt);
      // Whoever was asked to wait on the stool stays sitting there.
      const seat = this.stead.dwellings.some((h) => comforts(h).seats.some((s) => Math.hypot(s.x - b.x, s.z - b.z) < 0.35 && Math.abs(s.y - b.y) < 0.6));
      if (seat) mate.act = 'sit';
      else if (far < 12) this.face(y.x, y.z, dt);
      return;
    }
    const home = this.home();
    if (home && !y.swimming) return this.warm(home, dt);
    this.settled = false;
    // Towers have no room for two, and nobody follows you into deep water.
    const apart = insideMill(y.x, y.z) || Math.hypot(y.x - LIGHT.x, y.z - LIGHT.z) < 5.5 || y.swimming || Math.abs(y.y - this.world.height(y.x, y.z, -1e6)) > 2.5;
    this.lost = far > 34 || way.tries > 3 ? this.lost + dt : 0;
    if (!apart && y.grounded && this.lost > 4) {
      // Out of sight, a companion finds a shorter way than anybody could walk.
      const spot = [2.6, -2.6, 3.1, 2.1, -2.1].map((a) => ({ x: y.x - Math.sin(y.yaw + a) * 11, z: y.z - Math.cos(y.yaw + a) * 11 }))
        .find((p) => this.open(p.x, p.z, y.y) && !this.seen(p.x, p.z));
      if (spot && !this.seen(b.x, b.z)) {
        b.put(spot.x, this.world.height(spot.x, spot.z, y.y + 1), spot.z);
        this.lost = 0;
        way.to = '';
        this.said.delete('far');
        return;
      }
    }
    if (apart ? far < 16 : far < (moving ? 3 : 5)) {
      this.still(dt);
      if (far < 1.1 && !apart) {
        // A step aside, so that nobody stands in anybody.
        const a = Math.atan2(b.z - y.z, b.x - y.x);
        const p = this.world.push?.(b.x + Math.cos(a) * dt * 1.4, b.z + Math.sin(a) * dt * 1.4, b.y, 0.32) ?? [b.x, b.z];
        [b.x, b.z] = p;
      }
      this.face(y.x, y.z, dt);
      return;
    }
    const quick = Math.hypot(y.vx, y.vz) > 3.6 || far > 9;
    this.go('you', y.x, y.z, 2.8, dt, quick);
    if (apart && this.legs.trouble(b, [y], b.yaw) > 6) this.still(dt);
  }

  /** In your own house a companion sits down by the fire. */
  private warm(h: HomeState, dt: number): void {
    const { you, mate } = this;
    const b = mate.body;
    const { seats, fires, floor } = this.stock(h);
    const reach = (p: { x: number; y: number; z: number }): number => (Math.abs(p.y - h.y) > 1 ? Infinity : Math.hypot(p.x - you.body.x, p.z - you.body.z));
    const seat = [...seats].sort((p, q) => reach(p) - reach(q)).find((p) => reach(p) < 9);
    const taken = !seat || reach(seat) < 0.75;
    // Nobody crowds you in a small room, and nobody runs after you through a large one.
    const spare = [...floor].filter((p) => reach(p) > 1.1).sort((p, q) => reach(p) - reach(q));
    const stay = spare.find((p) => Math.hypot(p.x - b.x, p.z - b.z) < 0.5 && reach(p) < 5);
    const to = taken ? stay ?? spare[0] ?? floor[0] ?? b : seat;
    if (!this.go(taken ? 'floor' : 'fire', to.x, to.z, 0.3, dt)) return;
    const fire = [...fires].sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0] ?? you.body;
    this.face(fire.x, fire.z, dt);
    if (!taken) {
      [b.x, b.z] = [seat.x, seat.z];
      mate.act = 'sit';
    }
    if (this.settled) return;
    this.settled = true;
    this.say('inside');
  }

  /** Goes where the work is and does it. */
  private work(job: Job, dt: number, hours: number): void {
    const { mate, stead } = this;
    const { woods, stores } = stead;
    const b = mate.body;
    const start = (act: Act, seconds: number): boolean => {
      mate.act = act;
      this.spent += dt;
      mate.phase = (this.spent / seconds) % 1;
      this.still(dt);
      return this.spent >= seconds;
    };
    const lostWay = this.legs.way.tries > 6;
    if (job.kind === 'fish') {
      if (lostWay) return this.forget();
      // Standing with a line out takes as long as it takes.
      if (mate.act !== 'fish' && !this.go('line', job.x, job.z, 0.5, dt)) return;
      this.still(dt);
      const out = { x: b.x - Math.sin(job.yaw) * 5, z: b.z - Math.cos(job.yaw) * 5 };
      if (!this.face(out.x, out.z, dt) && mate.act !== 'fish') return;
      if (mate.act !== 'fish') this.say('line');
      mate.act = 'fish';
      mate.phase = (this.clock / 4) % 1;
      return;
    }
    if (job.kind === 'fell' || job.kind === 'vine') {
      const t = job.tree;
      if (lostWay) this.shunned.set(t.id, this.clock + 240);
      if (lostWay) return this.forget();
      if (!this.go(`tree ${t.id}`, t.x, t.z, 0.42 * t.size + 0.85, dt, true)) return;
      if (!this.face(t.x, t.z, dt)) return;
      if (job.kind === 'vine') {
        if (!start('pull', 1.5)) return;
        stead.gain('vine', woods.strip(t, hours));
        this.say('vine');
        return this.forget();
      }
      if (this.measured !== t.id) {
        if (this.spent === 0) this.say('measure');
        if (!start('measure', 1.7)) return;
        this.measured = t.id;
        this.spent = 0;
        return;
      }
      mate.act = 'chop';
      this.still(dt);
      const down = woods.chop(t, dt * PACE, b, hours);
      mate.phase = ((woods.wear.get(t.id) ?? 0) / BEAT) % 1;
      if (down) {
        this.say('fell');
        this.forget();
      }
      return;
    }
    if (job.kind === 'haul') {
      if (lostWay) {
        this.shunned.set(job.pile, this.clock + 120);
        return this.forget();
      }
      if (!this.go(`logs ${job.pile.x}`, job.pile.x, job.pile.z, 1.15, dt, true)) return;
      this.face(job.pile.x, job.pile.z, dt);
      if (!start('lift', 1.2)) return;
      // Canes and fibre go under the arm, and only logs are a load.
      if (job.pile.of) stead.lift(job.pile);
      else mate.logs = woods.take(job.pile);
      this.say('haul');
      return this.forget();
    }
    if (job.kind === 'tend') {
      const { task } = job;
      if (lostWay) {
        this.put.set(task.id, this.clock + 60);
        return this.forget();
      }
      if (task.wait && Math.hypot(task.x - b.x, task.z - b.z) < 4) task.wait();
      if (!this.go(task.id, task.x, task.z, task.says === 'eggs' ? 0.5 : task.says === 'milk' ? 1.5 : 0.95, dt)) return;
      if (!this.face(task.x, task.z, dt)) return;
      if (!start(task.how, task.seconds)) return;
      this.put.set(task.id, this.clock + 3);
      if (task.do()) this.say(task.says, 25);
      return this.forget();
    }
    if (job.kind === 'plant') {
      if (lostWay) {
        this.stead.sincePlant = 1e6;
        return this.forget();
      }
      if (!this.go(`plant ${job.x}`, job.x, job.z, 0.9, dt, true)) return;
      if (!this.face(job.x, job.z, dt)) return;
      if (!start('sow', 1.6)) return;
      const { grove, planting } = stead;
      // The kind you hold, if that leaves you one.
      const kind = [planting!.kind, ...TREE_KINDS].find((k) => grove.seedlings[k] > (k === planting!.kind ? 1 : 0) && !grove.refuses(job.x, job.z, stead.plot!, stead.all, k));
      if (kind) stead.plant(kind, job.x, job.z);
      this.say('plant');
      return this.forget();
    }
    const h = job.home;
    const lot = plan(h);
    if (job.kind === 'deliver') {
      const p = outward(h, lot.stack.x + 0.2, lot.stack.z + 2.1);
      if (!lostWay && !this.go('stack', p.x, p.z, 1.3, dt)) return;
      if (!start('lift', 0.8)) return;
      stead.gain('wood', mate.logs);
      if (!this.shared) {
        this.shared = true;
        this.tell.push({ text: `${NAMES[mate.who]} has stacked ${mate.logs} logs by the house. What either of you gathers is for both.`, keep: true });
      }
      woods.noises.push({ noise: 'knock', x: b.x, z: b.z });
      mate.logs = 0;
      return this.forget();
    }
    if (job.kind === 'rope') {
      const p = outward(h, lot.post.x, lot.post.z);
      if (!lostWay && !this.go('post', p.x, p.z, 0.95, dt)) return;
      if (!this.face(p.x, p.z, dt)) return;
      if (!start('twist', 1.8)) return;
      stores.vine -= VINES_A_ROPE;
      stead.gain('rope', 1);
      woods.noises.push({ noise: 'twist', x: p.x, z: p.z });
      this.say('rope');
      return this.forget();
    }
    if (h instanceof Hall) {
      const p = h.next(b.x, b.z, (q) => !stead.affords(h, q));
      if (!p) return this.forget();
      const m = h.middle(p);
      const to = outward(h.at, m.x, m.z);
      const far = Math.hypot(to.x - b.x, to.z - b.z);
      if (!lostWay && !this.go(`piece ${p.bit} ${p.l} ${p.i} ${p.j} ${p.d}`, to.x, to.z, 2.1, dt, true)) return;
      if (lostWay && far > 12) {
        this.bother += 7;
        return this.forget();
      }
      if (!this.face(to.x, to.z, dt)) return;
      if (!start('hammer', 1.3)) return;
      if (stead.finish(h, p)) this.say('build');
      return this.forget();
    }
    // Building: a place outside the wall, or in front of the steps for what goes up inside.
    const piece = lot.pieces[h.built]!;
    const [px, , pz] = piece.at;
    const stand = h.kind ? { x: clamp(px, -1.6, 1.6) + 1.1, z: lot.d + 0.75 } : Math.abs(px) > 2.6 ? { x: Math.sign(px) * 3.85, z: 0.6 } : pz < -1 ? { x: 1.1, z: -3.05 } : { x: 1.5, z: 3.05 };
    const at = outward(h, stand.x, stand.z);
    if (lostWay && Math.hypot(at.x - b.x, at.z - b.z) > 2) {
      // Better a fresh start, or a lift when nobody looks, than a hammer swung in the wood.
      this.bother += 7;
      return this.forget();
    }
    if (!lostWay && !this.go(`build ${stand.x},${stand.z}`, at.x, at.z, 0.45, dt, true)) return;
    const look = outward(h, px * 0.7, Math.sign(stand.z) * 1.5);
    if (!this.face(look.x, look.z, dt)) return;
    mate.act = 'hammer';
    this.still(dt);
    const up = stead.build(h, dt * PACE);
    mate.phase = ((stead.toil.get(h) ?? 0) / 0.43) % 1;
    if (!up) return;
    this.say(floats(h.kind) ? 'hull' : h.kind ? 'fence' : h.built === whole(h) ? 'done' : 'build');
    this.forget();
  }

  /** Whether the companion lies down too when you do: one who comes along, or who waits in that same house. */
  retires(h: HomeState | null): boolean {
    const { x, y, z } = this.mate.body;
    return !!h && this.met && !this.sailing && (this.order === 'along' || (within(h, x, z) && Math.abs(y - h.y) < 1));
  }

  /** After a night or a rest: the companion is up before you, by the fire. */
  wake(h: HomeState | null, morning = true): void {
    const { mate } = this;
    this.forget();
    if (!h || this.order === 'stay') return;
    const { seats, floor } = this.stock(h);
    const p = seats.find((s) => Math.abs(s.y - h.y) < 1) ?? floor[0] ?? { x: this.you.body.x, z: this.you.body.z };
    mate.body.put(p.x, h.y, p.z);
    this.quiet = 0;
    const word = morning ? 'morning' : 'evening';
    this.said.delete(word);
    this.say(word);
  }

  /** The finished house you stand in, if any. */
  home(): HomeState | null {
    const { x, y, z } = this.you.body;
    return this.stead.homes.find((h) => h.built >= HAS.inside && within(h, x, z)) ?? this.stead.halls.find((h) => h.sheltered(x, y, z)) ?? null;
  }

  /** What there is to sit on and to sit by. Rooms built on to an old house share what is in it. */
  private stock(h: HomeState): Comforts {
    const own = comforts(h);
    if (!(h instanceof Hall) || !h.base) return own;
    const old = comforts(h.base);
    return { ...own, seats: [...own.seats, ...old.seats], fires: [...own.fires, ...old.fires] };
  }
}
