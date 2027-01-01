import { hash2 } from '../core/noise.ts';
import { place, PLACES } from '../world/layout.ts';
import { FISH } from './angling.ts';
import { NAMES, type Who } from './crew.ts';
import { DISHES, type Food } from './farm.ts';
import { GUEST_NAMES, GUESTS, type GuestName } from './guests.ts';
import { GOSSIP, Hearts, type HeartState, isWoman, NATURE, newHearts, TAM, type Woman } from './hearts.ts';
import type { Told } from './story.ts';
import { AGAIN, BOND, CHATTER, DANCED, DO, FEEL, GREET, HEARD, HOW, OPINION, RECALL, type Scrap, WEATHER } from './voices.ts';

/**
 * What goes on in the heads of Juno, Tam, Tori, Kira and Lyra. Each of them remembers what happened and who
 * was there, has a wish, grows fonder of you, and makes a plan for the day. All of it is plain rules and
 * lines written by hand: nothing is asked of any service, and nothing leaves this computer.
 */
export type Friend = Who | GuestName;
export const FRIENDS: readonly Friend[] = ['juno', 'tam', ...GUESTS];
export const nameOf = (f: Friend): string => (f === 'juno' || f === 'tam' ? NAMES[f] : GUEST_NAMES[f]);
export const isGuest = (f: Friend): f is GuestName => (GUESTS as readonly string[]).includes(f);

/** Something that happened. `key` says what, as `kind` or `kind:detail`. */
export interface Memory { key: string; /** Island hours, or -1 for what was so before anybody kept count. */ at: number; /** Who saw it. The others hear of it. */ saw: Friend[] }
export interface MindState {
  bond: number;
  /** The day on which talking last counted. */
  day: number;
  wish: string | null;
  /** You have been told of it. */
  told: boolean;
  granted: string[];
  /** What has been remarked on already. */
  said: string[];
}
export interface MindsState { memories: Memory[]; /** What was forgotten, so that it does not happen for the first time again. */ lost: string[]; friends: Partial<Record<Friend, MindState>>; hearts?: HeartState }
export const MOST_MEMORIES = 90;

export type Doing = 'craft' | 'beds' | 'mend' | 'shore' | 'visit' | 'help' | 'trip' | 'fire';
export interface Slot { from: number; to: number; do: Doing; /** Somebody to see or to help. */ friend?: GuestName; /** Where a walk goes. */ place?: string }
/** What the house has to offer a plan. */
export interface Needs { /** Where somebody could walk to, alone. */ walks: readonly string[]; garden: boolean; dry: boolean; works: boolean; shore: boolean }

type Goods = Food | 'wood' | 'rope' | 'cane';
type Wish = { id: string; ask: string; thanks: string; gift: readonly [Goods, number] } & ({ give: readonly [Goods, number]; goods: string } | { go: string } | { see: string; what: string });

/** What each of them would like: something to be given, somewhere to be taken, or something to see done. */
export const WISHES: Record<Friend, readonly Wish[]> = {
  tori: [
    { id: 'tarn', go: 'tarn', ask: 'I have drawn Lantern Tarn three times from what people tell me, and every time it has a different shape. Would you take me there?', thanks: 'So that is its shape. Like an ear. The island has been listening all along.', gift: ['fish', 4] },
    { id: 'tube', give: ['cane', 3], goods: 'canes', ask: 'My charts get damp. Three bamboo canes would make a case for them.', thanks: 'Dry charts! You have no idea. Well, now you do.', gift: ['rope', 2] },
    { id: 'summit', go: 'summit', ask: 'One day I want to stand on Old Skerrow with the whole coast under me. Not alone, though. It is too much coast for one person.', thanks: 'There it all is. I had the north point wrong. I am so happy that I had the north point wrong.', gift: ['cane', 6] },
    { id: 'beacon', see: 'post', what: 'a lamp post', ask: 'A house by the sea should have a light that a boat can steer for. Just one lamp post would do.', thanks: 'I saw it from the shore last night, and I steered home by it. On foot, but still.', gift: ['rope', 3] },
    { id: 'merrow', go: 'merrow', ask: 'That rock out to the south-east. I can see it, and I cannot stop seeing it. Take me across?', thanks: 'Solid ground, where my chart had a question mark. Thank you.', gift: ['fish', 6] },
  ],
  kira: [
    { id: 'bench', give: ['wood', 10], goods: 'logs', ask: 'I have a chair in my head and no wood in my hands. Ten logs?', thanks: 'Oh, these are straight. You chose these, did you not? Nobody gets ten straight ones by luck.', gift: ['rope', 4] },
    { id: 'mill', go: 'mill', ask: 'They say there is a mill up there with oak gears taller than me. I would like to put my hand on one.', thanks: 'Feel that? That is somebody’s whole winter, that wheel. Hello, wheel.', gift: ['wood', 14] },
    { id: 'sling', give: ['rope', 3], goods: 'ropes', ask: 'Could you spare three ropes? It is a surprise. All right, it is a swing.', thanks: 'Perfect. Nobody tell Tori that it is for her.', gift: ['wood', 10] },
    { id: 'cutter', see: 'boat:cutter', what: 'a cutter', ask: 'You know what this beach needs? A cutter on the slip. Two sails. Build one and I will cry, and then deny it.', thanks: 'I was not crying. It was the tar. She is beautiful.', gift: ['rope', 6] },
    { id: 'lock', go: 'lock', ask: 'Harrow Lock. Two gates, one of them lifts a whole barge. Show me?', thanks: 'Water does all the work and the gates only have to be stubborn. I have met people like that.', gift: ['cane', 8] },
  ],
  lyra: [
    { id: 'kettle', go: 'kettle', ask: 'Somebody said there is a small waterfall up the stream, with ferns. Shall we go and listen to it?', thanks: 'It is in G. Do not laugh. Listen. It is in G.', gift: ['mango', 3] },
    { id: 'berries', give: ['strawberry', 4], goods: 'strawberries', ask: 'I dreamt of strawberries. Four would do. Or the dream again.', thanks: 'They are warm from the sun. That settles it, this is a good island.', gift: ['carrot', 8] },
    { id: 'grove', see: 'trees:5', what: 'five planted trees', ask: 'So many trees come down for houses. Plant five, and I will learn all their names.', thanks: 'Five! The one with the crooked top is called Edmund. I do not make the rules.', gift: ['banana', 4] },
    { id: 'longfall', go: 'longfall', ask: 'Tori marked the Long Fall with an exclamation mark. She never does that. I have to see it.', thanks: 'I had a song ready, and it is too small. I will write a bigger one.', gift: ['coconut', 3] },
    { id: 'sunflower', give: ['sunflower', 3], goods: 'sunflowers', ask: 'The table looks sad. Three sunflowers would cheer it up.', thanks: 'Look at them, all facing you. So am I.', gift: ['egg', 5] },
  ],
  juno: [
    { id: 'stones', go: 'stones', ask: 'The Reckoners. Nine stones, and nobody has ever measured them. You see my difficulty.', thanks: 'Four metres ten. Three metres ninety-six. Somebody was nearly very precise. I like them for it.', gift: ['rope', 3] },
    { id: 'lamps', see: 'lights:4', what: 'four lights', ask: 'I walked into the fence again last night. Could we have some lights? Four would do. I worked it out.', thanks: 'Four lights, and not one bruise. The sum was right.', gift: ['cane', 6] },
    { id: 'mango', give: ['mango', 2], goods: 'mangoes', ask: 'I know where every tree on this island stands, and still I never have a mango when I want one. Two?', thanks: 'One for now, and one for when you are not looking.', gift: ['wood', 12] },
    { id: 'summit', go: 'summit', ask: 'I want to see how high we really are. Old Skerrow, you and me and the rule?', thanks: 'The rule is too short. It is the best thing about this place.', gift: ['rope', 4] },
    { id: 'pie', see: 'dish:pie', what: 'a potato pie', ask: 'If I had to choose one thing to eat for ever, it would be potato pie. I mention it for no reason at all.', thanks: 'You made the pie. You listened, and you made the pie.', gift: ['flour', 4] },
  ],
  tam: [
    { id: 'quay', go: 'harbour', ask: 'I used to carry sacks on Harrow Quay. I would like to see it again with nothing on my back.', thanks: 'Smaller than I remember. Or I am bigger. Good to stand here.', gift: ['wood', 14] },
    { id: 'potato', give: ['potato', 4], goods: 'potatoes', ask: 'Four potatoes. I will do the rest.', thanks: 'Now we are getting somewhere.', gift: ['rope', 3] },
    { id: 'dog', see: 'goat', what: 'the goat made tame', ask: 'That goat looks at me as if she knows something. Make friends with her, will you? For both of us.', thanks: 'She leaned on me today. We understand each other.', gift: ['milk', 3] },
    { id: 'pines', go: 'pines', ask: 'Hollin Wood. They say the pines there creak like ships. I would like to hear that.', thanks: 'Creak, creak. I could fall asleep standing up.', gift: ['cane', 6] },
  ],
};

/** What can come home from a walk. */
const FOUND: readonly (readonly [Goods, number, string])[] = [['fish', 2, 'two fish'], ['coconut', 2, 'two coconuts'], ['banana', 3, 'a hand of bananas'], ['mango', 2, 'two mangoes'], ['cane', 4, 'four good canes'], ['rope', 1, 'a length of rope that the sea gave back']];

/** How near the heart: a guest, a friend, a close friend. */
export const level = (bond: number): 0 | 1 | 2 => (bond >= BOND[1] ? 2 : bond >= BOND[0] ? 1 : 0);
const LEVELS = ['getting to know you', 'a friend', 'a close friend'] as const;

/** What the island shows somebody who keeps their eyes open. */
export interface World {
  hours: number;
  rain: number;
  storm: boolean;
  night: number;
  /** Everything that is so now, as the keys of memories. */
  facts(): string[];
  /** Who is near enough to see what you see. */
  beside(): Friend[];
  /** And who of them has come with you. */
  along(): Friend[];
  /** Whether the water of a place runs in this game. */
  runs(place: string): boolean;
  /** Something that fits where a friend is now, or null. */
  line(f: Friend): string | null;
  /** Who lives with you at the moment, met and out of the wreck. */
  known(): Friend[];
  has(what: Goods): number;
  gain(what: Goods, n: number): void;
  /** What the journal would tell you to do next. */
  advice(): string | null;
  /** Ids of places you stand in now. */
  here(): string[];
  /** What a friend could be asked to do, and how to ask. */
  requests(f: Friend): { label: string; act: () => string | null }[];
  /** Whose eyes you look through. */
  you(): Who;
  /** What somebody is busy with who keeps to no plan just now, or null. */
  work(f: Friend): string | null;
}

export interface Choice { label: string; act: () => void }
/** A conversation, as it stands on the screen. */
export interface Talk { with: Friend; text: string; choices: Choice[]; pick: number; /** Talking of the two of you, and not of the day. */ close?: boolean }

const newMind = (): MindState => ({ bond: 0, day: -1, wish: null, told: false, granted: [], said: [] });
/** Mornings begin at seven. */
const dayOf = (hours: number): number => Math.floor((hours - 7) / 24);

export class Minds {
  readonly memories: Memory[];
  readonly friends: Record<Friend, MindState>;
  readonly tell: Told[] = [];
  talk: Talk | null = null;
  private readonly world: World;
  private readonly keys: Set<string>;
  private sinceLook = 1;
  private sinceRemark = 45;
  private sinceChatter = 20;
  private turn = 0;
  private readonly told = new Map<string, number>();
  private readonly plans = new Map<string, Slot[]>();
  /** What the house offers; set by whoever knows it. */
  needs: (who: GuestName) => Needs = () => ({ walks: [], garden: false, dry: false, works: false, shore: false });
  private strange: boolean;
  readonly hearts: Hearts;
  private storm: { day: number; saw: Friend[] } | null = null;

  constructor(world: World, state?: MindsState) {
    this.world = world;
    this.strange = !state;
    this.hearts = new Hearts(state?.hearts ?? newHearts());
    this.memories = (state?.memories ?? []).map((m) => ({ ...m, saw: [...m.saw] }));
    this.keys = new Set([...this.memories.map((m) => m.key), ...(state?.lost ?? [])]);
    this.friends = Object.fromEntries(FRIENDS.map((f) => {
      const s = state?.friends[f];
      return [f, s ? { ...s, granted: [...s.granted], said: [...s.said] } : newMind()];
    })) as Record<Friend, MindState>;
    // In a game from before, what he has shared with them already counts.
    if (!state?.hearts) for (const k of this.keys) this.hearts.notice(k);
  }

  /** Null until they have looked about them for the first time, so that nobody takes what was there for news. */
  get state(): MindsState | null {
    if (this.strange) return null;
    const kept = new Set(this.memories.map((m) => m.key));
    return { hearts: structuredClone(this.hearts.state), memories: this.memories.map((m) => ({ ...m, saw: [...m.saw] })), lost: [...this.keys].filter((k) => !kept.has(k) && !/^(both|walk|storm|out|dance|sunset):/.test(k)).slice(-400), friends: Object.fromEntries(FRIENDS.map((f) => [f, { ...this.friends[f], granted: [...this.friends[f].granted], said: [...this.friends[f].said] }])) };
  }

  // --- What they remember ---

  remember(key: string, saw: readonly Friend[] = this.world.beside(), at = this.world.hours): void {
    if (this.keys.has(key)) return;
    this.keys.add(key);
    if (this.world.you() === 'tam') this.hearts.notice(key);
    this.memories.push({ key, at, saw: [...saw] });
    // Small things are forgotten first, and the oldest of them before the rest.
    while (this.memories.length > MOST_MEMORIES) {
      const i = this.memories.findIndex((m) => weight(m) < 2);
      this.memories.splice(Math.max(0, i), 1);
    }
    for (const f of saw) this.friends[f].bond += 0.5;
  }

  /** Whether word of it has reached somebody: those who were there, and by the next hour everybody at home. */
  knows(f: Friend, m: Memory): boolean {
    return m.saw.includes(f) || m.at < 0 || this.world.hours - m.at > 1;
  }

  private look(): void {
    const facts = this.world.facts();
    for (const key of facts) this.remember(key, this.strange ? [] : key === 'rescue' ? [...new Set([...this.world.beside(), ...GUESTS])] : this.world.beside(), this.strange ? -1 : this.world.hours);
    this.strange = false;
    const day = dayOf(this.world.hours);
    // A storm is remembered once it is over.
    if (this.world.storm) this.storm = { day, saw: this.world.beside() };
    else if (this.storm) {
      this.remember(`storm:${this.storm.day}`, this.storm.saw);
      this.storm = null;
    }
    const here = this.world.here();
    const along = this.world.along();
    for (const f of this.world.beside()) {
      const mind = this.friends[f];
      const wish = this.wish(f);
      if (!wish) continue;
      if ('go' in wish && mind.told && along.includes(f) && here.includes(wish.go)) this.grant(f, wish, true);
      else if ('see' in wish && this.keys.has(wish.see) && mind.told) this.grant(f, wish, true);
    }
  }

  /** You have danced with somebody. What is said about it, and the first dance of an evening brings you closer. */
  danced(f: Friend, score: number, evening: number): string {
    const key = `dance:${f}.${evening}`;
    const before = this.friends[f].bond;
    const how = score >= 0.8 ? 2 : score >= 0.45 ? 1 : 0;
    if (!this.keys.has(key)) {
      this.friends[f].bond += 1 + how;
      this.remember(key, [f]);
      this.friends[f].said.push(key);
      this.warm(f, 1 + how * 0.75);
    }
    return `${nameOf(f)}: “${DANCED[f][how]}”${this.risen(f, before)}`;
  }

  // --- What they want ---

  wish(f: Friend): Wish | null {
    const mind = this.friends[f];
    const idle = (w: Wish): boolean => ('see' in w && this.keys.has(w.see)) || ('go' in w && !this.world.runs(w.go));
    const has = WISHES[f].find((w) => w.id === mind.wish);
    if (has && (mind.told || !idle(has))) return has;
    // What is there already need not be wished for.
    const next = WISHES[f].filter((w) => !mind.granted.includes(w.id) && !idle(w));
    const w = next[0] ?? null;
    mind.wish = w?.id ?? null;
    mind.told = false;
    return w;
  }

  private grant(f: Friend, w: Wish, aloud: boolean): void {
    const mind = this.friends[f];
    mind.granted.push(w.id);
    mind.wish = null;
    mind.told = false;
    mind.bond += 5;
    this.warm(f, 1.5);
    this.remember(`wish:${f}.${w.id}`, [f, ...this.world.beside().filter((o) => o !== f)]);
    mind.said.push(`wish:${f}.${w.id}`);
    this.world.gain(w.gift[0], w.gift[1]);
    if (aloud) this.tell.push({ text: `${nameOf(f)}: “${w.thanks}”`, keep: true });
    this.tell.push({ text: `${nameOf(f)} gives you ${counted(w.gift[0], w.gift[1])}.${this.risen(f, mind.bond - 5)}`, good: true, keep: true });
  }

  private risen(f: Friend, before: number): string {
    const now = level(this.friends[f].bond);
    return !this.fond(f) && now > level(before) ? ` You have become ${now === 2 ? 'close friends' : 'friends'}.` : '';
  }

  /** What the journal says: wishes you have been told of. */
  get aims(): string[] {
    const list = this.world.known().flatMap((f) => {
      const w = this.friends[f].told ? this.wish(f) : null;
      if (!w) return [];
      return [`${nameOf(f)} ${'give' in w ? `would like ${counted(w.give[0], w.give[1])}` : 'go' in w ? `would like to go to ${place(w.go).name} with you` : `would love to see ${w.what}`}`];
    });
    const fond = this.world.known().filter((f) => level(this.friends[f].bond) > 0).map((f) => `${nameOf(f)} is ${this.standing(f)}`);
    return [...(list.length ? [`${list.join('. ')}.`] : []), ...(fond.length ? [`${fond.join('. ')}.`] : [])];
  }

  // --- What they mean to do ---

  /** The day of one of the three at the house, thought out in the morning. */
  plan(f: GuestName, hours = this.world.hours): readonly Slot[] {
    const day = dayOf(hours);
    const known = this.plans.get(`${f} ${day}`);
    if (known) return known;
    if (this.plans.size > 12) this.plans.clear();
    const n = this.needs(f);
    const i = GUESTS.indexOf(f);
    const dice = (k: number): number => hash2(day * 7 + i, k, 31);
    const others = GUESTS.filter((g) => g !== f);
    const friend = others[dice(1) < 0.5 ? 0 : 1]!;
    // Two of them walk out on no day: the walker of the day is drawn first.
    const walker = GUESTS[Math.floor(hash2(day, 9, 77) * 3)]!;
    const list: Slot[] = [];
    const own: Doing = f === 'lyra' && n.garden ? 'beds' : f === 'kira' && n.works ? 'mend' : f === 'tori' && n.shore ? 'shore' : 'craft';
    // Nobody walks alone to where they hope to go with you.
    const hope = WISHES[f].find((w) => w.id === this.friends[f].wish);
    const to = n.walks.filter((p) => !hope || !('go' in hope) || hope.go !== p);
    if (walker === f && day % 2 === 1 && to.length) {
      list.push({ from: 7, to: 9, do: 'craft' }, { from: 9, to: 15.5, do: 'trip', place: to[Math.floor(dice(2) * to.length)]! }, { from: 15.5, to: 19, do: dice(3) < 0.5 ? 'craft' : 'visit', friend });
    } else {
      // Dry beds want more than two hands, and a friend with a big job gets help.
      const help: Doing = n.dry && f !== 'lyra' ? 'help' : dice(4) < 0.45 ? 'visit' : 'craft';
      list.push({ from: 7, to: 11, do: own }, { from: 11, to: 15, do: help, ...(help === 'help' ? { friend: 'lyra' as const } : { friend }) }, { from: 15, to: 19, do: dice(5) < 0.5 && n.shore ? 'shore' : 'craft' });
    }
    list.push({ from: 19, to: 21, do: 'fire' }, { from: 21, to: 31, do: 'craft' });
    this.plans.set(`${f} ${day}`, list);
    return list;
  }

  slot(f: GuestName, hours = this.world.hours): Slot {
    const h = ((hours - 7) % 24 + 24) % 24 + 7;
    return this.plan(f, hours).find((s) => h >= s.from && h < s.to) ?? { from: 7, to: 31, do: 'craft' };
  }

  /** The plan in the words of whoever made it. */
  private today(f: Friend): string {
    const other = this.world.work(f);
    if (other !== null || !isGuest(f)) return other ?? '';
    const h = ((this.world.hours - 7) % 24 + 24) % 24 + 7;
    if (h >= 21) return h < 29 ? 'Bed, and nothing but bed. Ask me again when it is light.' : 'I have only just got up. Let me find my boots first.';
    const phrase = (s: Slot): string => DO[f][s.do].replace('{friend}', s.friend ? nameOf(s.friend) : '').replace('{place}', s.place ? place(s.place).name : '');
    const plan = this.plan(f).filter((s) => s.from < 21).filter((s, i, a) => i === 0 || phrase(s) !== phrase(a[i - 1]!));
    const now = plan.find((s) => h >= s.from && h < s.to) ?? plan.at(-1)!;
    const k = plan.indexOf(now);
    const before = plan[k - 1];
    const past = before && (before.do !== 'trip' || this.keys.has(`walk:${f}.${before.place}.${dayOf(this.world.hours)}`)) ? `I meant to ${phrase(before)}, and I did. ` : '';
    const next = plan[k + 1];
    return `${past}Now I want to ${phrase(now)}.${next ? ` After that, ${phrase(next)}.` : ''}${now.do === 'help' ? ' It goes faster with two.' : ''}`;
  }

  /** Somebody is back from a walk alone. */
  returned(f: GuestName, where: string): void {
    const day = dayOf(this.world.hours);
    const key = `walk:${f}.${where}.${day}`;
    if (this.keys.has(key)) return;
    this.remember(key, [f]);
    const [what, n, words] = FOUND[Math.floor(hash2(day, GUESTS.indexOf(f), 12) * FOUND.length)]!;
    this.world.gain(what, n);
    this.tell.push({ text: `${nameOf(f)} is back from a walk to ${place(where).name}, and has brought ${words}.`, good: true, keep: true });
  }

  // --- What they say ---

  private fill(text: string, m?: Memory): string {
    return m ? text.replace('{when}', this.when(m)).replace('{what}', detail(m.key)) : text;
  }

  when(m: Memory): string {
    if (m.at < 0) return 'a while ago';
    const days = dayOf(this.world.hours) - dayOf(m.at);
    return days <= 0 ? (this.world.hours - m.at < 2 ? 'just now' : 'today') : days === 1 ? 'yesterday' : days < 7 ? `${['two', 'three', 'four', 'five', 'six'][days - 2]} days ago` : 'some time ago';
  }

  /** One line of several, and not the same one twice running. */
  private one(id: string, list: readonly string[]): string {
    const n = this.told.get(id) ?? Math.floor(hash2(dayOf(this.world.hours), id.length, this.turn) * list.length);
    this.told.set(id, n + 1);
    return list[n % list.length]!;
  }

  /** What somebody has to say about a memory: that it happened, and how it felt to them. */
  recall(f: Friend, m: Memory): string {
    const kind = m.key.split(':')[0]!;
    const own = this.words(f, m);
    if (!own) return '';
    const there = m.saw.includes(f);
    if (kind === 'sweet') return own[0]!.replace('{her}', detail(m.key));
    const opening = m.at < 0 ? '' : there ? this.fill(this.one(`${f} there`, GREET.there), m) : this.fill(this.one(`${f} heard`, GREET.heard), m);
    return `${opening ? `${opening} ` : ''}${this.fill(this.one(`${f} ${kind} ${there}`, own), m)}`;
  }

  /** The lines somebody has for a memory: other ones for those who only heard of it. */
  private words(f: Friend, m: Memory): readonly string[] | null {
    const kind = m.key.split(':')[0]!;
    if (kind === 'sweet') return [GOSSIP[f]];
    if (!m.saw.includes(f) && HEARD[kind]) {
      const list = HEARD[kind][f] ?? HEARD[kind].all;
      return list?.length ? list : null;
    }
    return RECALL[kind]?.[f] ?? RECALL[kind]?.all ?? null;
  }

  /** Whether somebody knows of a thing and has words for it. Wishes and walks are told only by whose they were. */
  private speaks(f: Friend, m: Memory): boolean {
    const [kind, what = ''] = m.key.split(':') as [string, string?];
    // They know the house only once they live in it.
    if (kind === 'house' && isGuest(f) && !this.keys.has('home')) return false;
    // What is said about a pair holds only while they are one, and the two of them have better things to say.
    if (kind === 'sweet') {
      const now = this.hearts.state.with;
      return this.world.you() === 'tam' && now !== null && what.startsWith(`${now}.`) && f !== now && f !== 'tam' && this.knows(f, m);
    }
    return !!this.words(f, m) && this.knows(f, m) && ((kind !== 'wish' && kind !== 'walk' && kind !== 'dance' && kind !== 'sunset') || what.startsWith(`${f}.`));
  }

  /** Memories worth talking about, the best first: big ones, fresh ones, and those that both of you were there for. */
  private worth(f: Friend): Memory[] {
    const score = (m: Memory): number => weight(m) * 2 + (m.saw.includes(f) ? 2.5 : 0) - Math.min(5, (this.world.hours - Math.max(0, m.at)) / 24) - 4 * (this.told.get(`${f} ${m.key}`) ?? 0);
    return this.memories.filter((m) => this.speaks(f, m)).sort((a, b) => score(b) - score(a));
  }

  private reply(text: string): void {
    const { talk } = this;
    if (!talk) return;
    talk.text = text;
    const was = talk.choices[talk.pick]?.label;
    talk.choices = this.choices(talk.with);
    // The mark stays on the same answer, and goes to the first one when that is gone.
    talk.pick = Math.max(0, talk.choices.findIndex((c) => c.label === was));
    this.turn++;
  }

  /** Begins to talk with somebody. */
  open(f: Friend): void {
    const mind = this.friends[f];
    const day = dayOf(this.world.hours);
    const fresh = mind.day !== day;
    const before = mind.bond;
    if (fresh) {
      mind.day = day;
      mind.bond += 1;
    }
    this.talk = { with: f, text: '', choices: [], pick: 0 };
    if (isWoman(f) && this.confess(f)) return;
    const news = this.memories.filter((m) => m.at >= 0 && this.world.hours - m.at < 40 && weight(m) >= 2 && !mind.said.includes(m.key) && this.speaks(f, m)).at(-1);
    const fits = this.turn % 2 ? this.world.line(f) : null;
    const fond = this.fond(f);
    let text = fond ? this.one(`${f} love`, fond) : fits ?? this.one(`${f} hello ${level(mind.bond)}`, HOW[f][level(mind.bond)]);
    if (news) {
      text = this.recall(f, news);
      this.mention(f, news);
    } else if (fresh && day > 0 && mind.bond > 2) text = `${this.one(`${f} again`, AGAIN[f])} ${text}`;
    this.reply(text + (this.risen(f, before) ? ' I am glad we are friends.' : ''));
  }

  private mention(f: Friend, m: Memory): void {
    const { said } = this.friends[f];
    if (!said.includes(m.key)) said.push(m.key);
    if (said.length > MOST_MEMORIES) said.shift();
    this.told.set(`${f} ${m.key}`, (this.told.get(`${f} ${m.key}`) ?? 0) + 1);
  }

  close(): void {
    this.talk = null;
  }

  /** Goes on to the next answer, or picks one by its number. */
  next(by = 1): void {
    const { talk } = this;
    if (talk) talk.pick = (talk.pick + by + talk.choices.length) % talk.choices.length;
  }

  choose(i = this.talk?.pick ?? 0): void {
    const { talk } = this;
    const c = talk?.choices[i];
    if (!talk || !c) return;
    talk.pick = i;
    c.act();
  }

  private choices(f: Friend): Choice[] {
    const { world } = this;
    const list: Choice[] = [];
    if (this.talk?.close && this.courts(f)) return this.closer(f);
    const wish = this.wish(f);
    const mind = this.friends[f];
    list.push({ label: 'How are you?', act: () => this.reply(this.feeling(f)) });
    list.push({ label: isGuest(f) ? 'What are you up to today?' : 'What are you working on?', act: () => this.reply(this.today(f)) });
    if (this.worth(f).length) list.push({ label: 'Do you remember …?', act: () => {
      const m = this.worth(f)[0]!;
      this.reply(this.recall(f, m));
      this.mention(f, m);
    } });
    // What was asked for takes the place of the question, so that the keys of the others stay the same.
    if (wish && mind.told && 'give' in wish && world.has(wish.give[0]) >= wish.give[1]) {
      const [what, n] = wish.give;
      list.push({ label: `Give ${nameOf(f)} ${counted(what, n)}`, act: () => {
        // Somebody else may have used them while you talked.
        if (world.has(what) < n) return this.reply('Never mind. They seem to have walked off by themselves.');
        world.gain(what, -n);
        this.grant(f, wish, false);
        this.reply(wish.thanks);
      } });
    } else if (wish) list.push({ label: 'Is there anything you would like?', act: () => {
      mind.told = true;
      this.reply(wish.ask);
    } });
    const others = world.known().filter((o) => o !== f);
    if (others.length) list.push({ label: 'How do you get on with the others?', act: () => this.reply(this.opinion(f, others[this.turn % others.length]!)) });
    if (world.advice()) list.push({ label: 'What should I do next?', act: () => this.reply(`${this.one(`${f} advice`, FEEL[f].advice)} ${world.advice() ?? ''}`) });
    if (this.courts(f)) list.push({ label: this.fond(f) ? 'Just the two of us …' : `About you and me, ${nameOf(f)} …`, act: () => {
      this.talk!.close = true;
      this.talk!.pick = 0;
      this.reply(this.fond(f) ? 'Yes?' : 'You and me? Go on.');
    } });
    for (const r of world.requests(f)) list.push({ label: r.label, act: () => {
      const answer = r.act();
      if (answer) this.tell.push({ text: `${nameOf(f)}: “${answer}”`, now: true });
      this.close();
    } });
    list.push({ label: 'Goodbye', act: () => this.close() });
    return list;
  }

  // --- Closer than friends ---

  /** Whether there is a talk to be had about more than friendship: Tam leads it, and only with a friend. */
  private courts(f: Friend): f is Woman {
    return isWoman(f) && this.world.you() === 'tam' && level(this.friends[f].bond) > 0;
  }

  /** What somebody says who is together with you, or null. Seen from Juno, that is Tam. */
  private fond(f: Friend): readonly string[] | null {
    const { with: now } = this.hearts.state;
    if (this.world.you() === 'juno') return f === 'tam' && now === 'juno' ? TAM.love : null;
    return isWoman(f) && now === f ? NATURE[f].love : null;
  }

  /** It grows by what they share, as long as he is not with somebody else, and they are friends already. */
  private warm(f: Friend, n: number): void {
    if (this.courts(f) && this.hearts.free(f)) this.hearts.add(f, n);
  }

  /** The sun has gone down, and somebody sat there with you. */
  sunset(f: Friend): void {
    const day = dayOf(this.world.hours);
    const before = this.friends[f].bond;
    const key = `sunset:${f}.${day}${this.world.you() === 'juno' ? '.juno' : ''}`;
    if (this.keys.has(key)) return;
    this.friends[f].bond += 1.5;
    this.remember(key, [f]);
    this.warm(f, 3);
    const risen = this.risen(f, before);
    if (risen) this.tell.push({ text: `${nameOf(f)} and you watched the sun go down.${risen}`, good: true, keep: true });
  }

  /** What is said on the bench while the light goes. */
  dusk(f: Friend): string {
    if (f === 'tam') return TAM.sunset[this.fond(f) ? 1 : 0];
    if (!isWoman(f)) return '';
    return NATURE[f].sunset[this.fond(f) || (this.courts(f) && this.hearts.sure(f) && this.hearts.free(f)) ? 1 : 0];
  }

  private together(w: Woman): void {
    this.hearts.begin(w, this.world.hours);
    this.remember(`sweet:${w}.${dayOf(this.world.hours)}`, [w]);
    this.tell.push({ text: `You and ${nameOf(w)} are walking out together.`, good: true, keep: true });
  }

  /** The talk about the two of you. She has her own mind, and nothing here makes it up for her. */
  private closer(w: Woman): Choice[] {
    const { hearts, world } = this;
    const nature = NATURE[w];
    // A talk may go on past the morning.
    const day = (): number => dayOf(world.hours);
    const mine = hearts.sweet(w);
    const list: Choice[] = [{ label: 'Tell me about yourself', act: () => this.reply(this.one(`${w} about`, nature.about)) }];
    if (hearts.free(w)) {
      list.push({ label: 'Say something kind', act: () => {
        const close = mine || hearts.sure(w);
        hearts.daily(w, 0, day(), 1.5);
        this.reply(this.one(`${w} kind ${close}`, nature.kind[close ? 1 : 0]!));
      } });
      list.push({ label: `Give ${nameOf(w)} ${counted(nature.gift, 1).replace(/^one/, 'a')}`, act: () => {
        if (hearts.state.days[w][1] === day()) return this.reply(nature.enough);
        if (world.has(nature.gift) < 1) return this.reply(`You have no ${nature.gift} with you. But you thought of it, and I am keeping the thought.`);
        world.gain(nature.gift, -1);
        hearts.daily(w, 1, day(), 2);
        this.reply(nature.given);
      } });
    }
    if (mine) list.push({ label: 'Hold her close', act: () => {
      this.tell.push({ text: this.one(`${w} hug`, nature.hug), now: true });
      this.close();
    } });
    else list.push({ label: 'Will you walk out with me?', act: () => {
      const answer = hearts.answer(w, day());
      if (answer === 'taken') return this.reply(nature.taken.replaceAll('{her}', nameOf(hearts.state.with!)));
      if (answer !== 'second') hearts.state.asked = { who: w, day: day() };
      if (answer === 'yes') this.together(w);
      this.reply(nature[answer]);
    } });
    list.push({ label: 'Let us talk of something else', act: () => {
      this.talk!.close = false;
      this.talk!.pick = 0;
      this.reply('Gladly. What is it?');
    } });
    // Last of all, so that no other answer is ever in its place, and asked twice.
    if (mine) list.push({ label: 'I think we should be friends again', act: () => {
      const { talk } = this;
      if (!talk) return;
      talk.text = 'Do you mean that?';
      talk.pick = 0;
      talk.choices = [
        { label: 'No. Forget that I said it', act: () => this.reply('Forgotten. Nearly.') },
        { label: 'Yes. Let us be friends', act: () => {
          hearts.part(day());
          this.reply(nature.parting);
        } },
      ];
    } });
    return list;
  }

  private readonly waits = new Map<Woman, number>();

  /** She may be the first to say it. He can say yes, or that he would rather stay friends. */
  private confess(w: Woman): boolean {
    const { state } = this.hearts;
    const { talk } = this;
    const day = dayOf(this.world.hours);
    if (!talk || !this.courts(w) || state.with !== null || state.told.includes(w) || state.warm[w] < NATURE[w].sure + 3 || this.hearts.answer(w, day) !== 'yes') return false;
    // Left without an answer, she waits a day or two before she says it again.
    if (day - (this.waits.get(w) ?? -9) < 2) return false;
    this.waits.set(w, day);
    talk.text = NATURE[w].asks;
    talk.choices = [
      { label: 'Yes, with all my heart', act: () => {
        state.told.push(w);
        this.together(w);
        talk.close = true;
        this.reply(this.one(`${w} love`, NATURE[w].love));
      } },
      { label: 'You are very dear to me, as a friend', act: () => {
        state.told.push(w);
        state.warm[w] = Math.min(state.warm[w], NATURE[w].sure * 0.5);
        this.reply(NATURE[w].friends);
      } },
      { label: 'Give me time to think', act: () => this.close() },
    ];
    return true;
  }

  private feeling(f: Friend): string {
    const { world } = this;
    const mind = this.friends[f];
    const sky = world.storm ? 'storm' : world.rain > 0.15 ? 'rain' : world.night > 0.5 ? 'night' : 'fair';
    const last = mind.granted.at(-1);
    const since = last ? this.memories.find((m) => m.key === `wish:${f}.${last}`) : null;
    const warm = since && world.hours - since.at < 48 ? ` ${FEEL[f].thanks}` : level(mind.bond) === 2 ? ` ${FEEL[f].close}` : '';
    return `${this.one(`${f} ${sky}`, WEATHER[f][sky])}${warm}`;
  }

  private opinion(f: Friend, of: Friend): string {
    const shared = this.memories.filter((m) => m.key.startsWith(`both:${[f, of].sort().join('.')}`)).at(-1);
    const more = shared ? ` ${this.fill('We had a long talk {when}.', shared)}` : '';
    return `${OPINION[f][of] ?? `${nameOf(of)}? I am glad of the company.`}${more}`;
  }

  /** A remark that nobody asked for: something new, from whoever is close. */
  private remark(near: readonly Friend[]): boolean {
    // Somebody who has grown fond of him cannot quite hide it.
    const { state } = this.hearts;
    if (this.world.you() === 'tam' && state.with === null) for (const f of near) {
      if (!isWoman(f) || !this.hearts.sure(f) || state.shown.includes(f)) continue;
      state.shown.push(f);
      this.tell.push({ text: NATURE[f].sign, keep: true });
      return true;
    }
    for (const f of near) {
      const { said } = this.friends[f];
      const m = this.memories.filter((q) => q.at >= 0 && this.world.hours - q.at < 30 && this.world.hours - q.at > 0.4 && weight(q) >= 2 && !said.includes(q.key) && this.speaks(f, q)).at(-1);
      if (!m) continue;
      this.mention(f, m);
      this.tell.push({ text: `${nameOf(f)}: “${this.recall(f, m)}”`, at: this.clock });
      return true;
    }
    return false;
  }
  clock = 0;

  /** Two of them talk with each other, and you hear it. */
  private chatter(a: Friend, b: Friend): void {
    const fits = (s: Scrap): boolean => ((s.a === a && s.b === b) || (s.a === b && s.b === a)) && (!s.about || this.memories.some((m) => m.key.startsWith(s.about!)));
    const all = CHATTER.filter(fits);
    if (!all.length) return;
    const fresh = [...all].sort((p, q) => (this.told.get(p.lines[0]!) ?? 0) - (this.told.get(q.lines[0]!) ?? 0))[0]!;
    this.told.set(fresh.lines[0]!, (this.told.get(fresh.lines[0]!) ?? 0) + 1);
    fresh.lines.forEach((t, i) => this.tell.push({ text: `${nameOf(i % 2 ? fresh.b : fresh.a)}: “${t}”`, at: this.clock + i * 5 }));
    this.remember(`both:${[a, b].sort().join('.')}.${dayOf(this.world.hours)}`, [a, b]);
  }

  /** `near` are those within earshot, the nearest first, and `pair` two of them who stand together. */
  step(dt: number, near: readonly Friend[], pair: readonly [Friend, Friend] | null): void {
    this.clock += dt;
    this.sinceLook += dt;
    this.sinceRemark += dt;
    this.sinceChatter += dt;
    // Small talk that has waited too long is not said.
    for (let i = this.tell.length; i-- > 0;) if (this.clock - (this.tell[i]!.at ?? this.clock) > 14) this.tell.splice(i, 1);
    if (this.sinceLook > 1) {
      this.sinceLook = 0;
      this.look();
    }
    if (this.talk || this.tell.length) return;
    if (this.sinceRemark > 50 && near.length) {
      this.sinceRemark = this.remark(near) ? 0 : 44;
    } else if (pair && this.sinceChatter > 75 && this.sinceRemark > 12) {
      this.sinceChatter = 0;
      this.chatter(...pair);
    }
  }

  /** How fond of you each of them is, for the journal. */
  standing(f: Friend): string {
    return this.fond(f) ? 'your sweetheart' : LEVELS[level(this.friends[f].bond)];
  }
}

/** How much something matters: 1 is small, 3 is a day to remember. */
export function weight(m: Memory): number {
  const kind = m.key.split(':')[0]!;
  return kind === 'mill' || kind === 'light' || kind === 'lock' || kind === 'rescue' || kind === 'house' || kind === 'sweet' ? 3
    : kind === 'walk' || kind === 'dance' || kind === 'sunset' || kind === 'both' || kind === 'fish' || kind === 'dish' || kind === 'storm' || kind === 'post' || kind === 'place' ? 1 : 2;
}

const GOODS: Partial<Record<Goods, readonly [string, string]>> = {
  wood: ['log', 'logs'], rope: ['rope', 'ropes'], cane: ['bamboo cane', 'bamboo canes'], fish: ['fish', 'fish'], mango: ['mango', 'mangoes'], potato: ['potato', 'potatoes'], strawberry: ['strawberry', 'strawberries'],
  milk: ['jug of milk', 'jugs of milk'], flour: ['bag of flour', 'bags of flour'],
};
const SMALL = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const counted = (what: Goods, n: number): string => `${SMALL[n] ?? n} ${(GOODS[what] ?? [what, `${what}s`])[n === 1 ? 0 : 1]}`;

/** The part of a memory after its kind, in words. */
function detail(key: string): string {
  const [kind, what = ''] = key.split(':') as [string, string?];
  const named = (id = ''): string => PLACES.find((p) => p.id === id)?.name ?? 'the far shore';
  if (kind === 'place') return named(what);
  if (kind === 'sweet') return nameOf(what.split('.')[0] as Friend);
  if (kind === 'walk') return named(what.split('.')[1]);
  if (kind === 'fest') return ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'][Number(what) - 1] ?? 'last';
  if (kind === 'fish') return `a ${FISH[what as keyof typeof FISH]?.name ?? 'fish'}`;
  if (kind === 'dish') return DISHES.find((d) => d.id === what)?.name ?? what;
  return what;
}
