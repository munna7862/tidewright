import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Minds, FRIENDS, type Friend, isGuest, level, type MindsState, MOST_MEMORIES, nameOf, WISHES, type World, weight } from '../src/game/minds.ts';
import { GUESTS } from '../src/game/guests.ts';
import { readSave } from '../src/game/save.ts';
import { CHATTER, RECALL } from '../src/game/voices.ts';
import { PLACES } from '../src/world/layout.ts';

const fresh: MindsState = { memories: [], lost: [], friends: {} };
class Isle implements World {
  hours = 33;
  rain = 0;
  storm = false;
  night = 0;
  so: string[] = [];
  with: Friend[] = ['juno', 'tori', 'kira', 'lyra'];
  at: string[] = [];
  store: Record<string, number> = {};
  readonly minds: Minds;
  constructor(state: MindsState | undefined = fresh) {
    this.minds = new Minds(this, state);
    this.minds.needs = () => ({ walks: ['mill', 'tarn', 'kettle'], garden: true, dry: false, works: true, shore: true });
  }
  facts(): string[] { return this.so; }
  beside(): Friend[] { return this.with; }
  along(): Friend[] { return this.with; }
  runs(id: string): boolean { return !this.dry.includes(id); }
  lead: 'tam' | 'juno' = 'tam';
  you(): 'tam' | 'juno' { return this.lead; }
  line(): string | null { return null; }
  dry: string[] = [];
  known(): Friend[] { return ['juno', ...GUESTS]; }
  has(what: string): number { return this.store[what] ?? 0; }
  gain(what: string, n: number): void { this.store[what] = this.has(what) + n; }
  advice(): string | null { return 'The mill on the hill has stopped.'; }
  here(): string[] { return this.at; }
  requests(): { label: string; act: () => string | null }[] { return [{ label: 'Come with me', act: () => 'Coming.' }]; }
  work(f: Friend): string | null { return isGuest(f) ? null : 'I am at work.'; }
  pass(seconds: number, near: Friend[] = [], pair: [Friend, Friend] | null = null): string[] {
    const said: string[] = [];
    for (let t = 0; t < seconds; t += 0.5) {
      this.minds.step(0.5, near, pair);
      said.push(...this.minds.tell.splice(0).map((q) => q.text));
    }
    return said;
  }
  ask(f: Friend, label: RegExp): string {
    if (this.minds.talk?.with !== f) this.minds.open(f);
    const i = this.minds.talk!.choices.findIndex((c) => label.test(c.label));
    assert.ok(i >= 0, `${label} is among ${this.minds.talk!.choices.map((c) => c.label).join(', ')}`);
    this.minds.choose(i);
    return this.minds.talk?.text ?? '';
  }
}

test('what happens is remembered by those who saw it, and told to the others later', () => {
  const w = new Isle();
  w.with = ['kira'];
  w.so = ['mill'];
  w.pass(2);
  const [m] = w.minds.memories;
  assert.deepEqual([m!.key, m!.saw], ['mill', ['kira']]);
  assert.ok(w.minds.knows('kira', m!) && !w.minds.knows('tori', m!));
  w.hours += 2;
  assert.ok(w.minds.knows('tori', m!));
  assert.match(w.minds.recall('tori', m!), /bearing/);
  assert.equal(w.minds.when(m!), 'today');
  w.hours += 24;
  assert.equal(w.minds.when(m!), 'yesterday');
  w.pass(3);
  assert.equal(w.minds.memories.length, 1, 'it happens once');
});

test('in a game from before, what is already so is old news', () => {
  const w = new Isle(undefined);
  w.minds.memories.length = 0;
  const old = new Minds(w, undefined);
  w.so = ['mill', 'house'];
  old.step(2, ['juno'], null);
  assert.ok(old.memories.every((m) => m.at === -1));
  for (let i = 0; i < 300; i++) old.step(1, ['juno'], null);
  assert.equal(old.tell.length, 0, 'nobody bursts out with it');
});

test('somebody who was there brings it up, once', () => {
  const w = new Isle();
  w.so = ['light'];
  w.pass(2);
  w.hours += 0.6;
  const said = w.pass(400, ['tori']);
  assert.equal(said.filter((t) => t.startsWith('Tori')).length, 1);
  assert.match(said[0]!, /great light/);
});

test('a wish can be granted by giving, by going and by doing', () => {
  const w = new Isle();
  for (const f of FRIENDS) for (const wish of WISHES[f]) {
    const mind = w.minds.friends[f];
    if ('see' in wish && w.so.includes(wish.see)) continue;
    assert.equal(w.minds.wish(f)?.id, wish.id, `${f} wants ${wish.id} next`);
    const before = { ...w.store };
    w.with = [f];
    assert.equal(w.ask(f, /anything you would like/), wish.ask);
    if ('give' in wish) {
      w.gain(...wish.give);
      w.minds.close();
      assert.equal(w.ask(f, /^Give/), wish.thanks);
      assert.equal(w.has(wish.give[0]), (before[wish.give[0]] ?? 0) + (wish.gift[0] === wish.give[0] ? wish.gift[1] : 0));
    } else if ('go' in wish) {
      assert.ok(PLACES.some((p) => p.id === wish.go));
      w.at = [wish.go];
    } else w.so.push(wish.see);
    w.minds.close();
    w.pass(2);
    w.at = [];
    assert.ok(mind.granted.includes(wish.id), `${f} got ${wish.id}`);
    assert.ok(w.has(wish.gift[0]) > (before[wish.gift[0]] ?? 0), `${f} gives something back`);
  }
  assert.equal(level(w.minds.friends.tori.bond), 2);
  assert.equal(w.minds.wish('tori'), null);
});

test('everybody can be asked everything, whatever has happened', () => {
  const w = new Isle();
  w.so = ['rescue', 'house', 'mill', 'light', 'lock', 'dial', 'boat:cutter', 'trees:5', 'goat', 'cat', 'garden', 'lights:4', 'fish:cod', 'dish:pie', 'place:tarn'];
  w.storm = true;
  w.pass(2);
  w.minds.remember('wish:kira.mill', ['kira']);
  w.minds.remember('walk:tori.tarn.1', ['tori']);
  for (const hours of [33, 40, 46, 57]) for (const f of ['juno', 'tam', ...GUESTS] as const) {
    w.hours = hours;
    for (let round = 0; round < 26; round++) {
      w.minds.open(f);
      const n = w.minds.talk!.choices.length;
      assert.ok(n <= 9, 'a key for every answer');
      w.minds.choose(round % n);
      const text = w.minds.talk?.text ?? 'x';
      assert.ok(text.length > 0 && !/[{}]|undefined|null/.test(text), text);
      w.minds.tell.length = 0;
    }
  }
});

test('every day has a plan, and the plan covers it', () => {
  const w = new Isle();
  let trips = 0;
  for (let day = 1; day < 40; day++) for (const f of GUESTS) {
    const plan = w.minds.plan(f, day * 24 + 8);
    assert.equal(plan[0]!.from, 7);
    for (let i = 1; i < plan.length; i++) assert.equal(plan[i]!.from, plan[i - 1]!.to);
    assert.equal(plan.at(-1)!.to, 31);
    assert.deepEqual(w.minds.plan(f, day * 24 + 20), plan, 'it does not change its mind');
    trips += plan.filter((s) => s.do === 'trip').length;
    assert.ok(plan.every((s) => s.friend !== f));
  }
  assert.ok(trips > 8 && trips < 25, `${trips} walks`);
});

test('two who stand together talk with each other, and remember it', () => {
  const w = new Isle();
  const said = w.pass(300, [], ['tori', 'kira']);
  assert.ok(said.length >= 4, said.join(' / '));
  assert.ok(w.minds.memories.some((m) => m.key.startsWith('both:kira.tori')));
  for (const s of CHATTER) assert.ok(!s.about || RECALL[s.about.split(':')[0]!], `${s.about} is something that can happen`);
});

test('small memories are forgotten first and stay forgotten, and a save keeps the rest', () => {
  const w = new Isle();
  w.so = ['mill'];
  w.pass(2);
  for (let i = 0; i < 150; i++) w.minds.remember(`fish:f${i}`, []);
  assert.equal(w.minds.memories.length, MOST_MEMORIES);
  assert.ok(w.minds.memories.some((m) => weight(m) === 3));
  const raw = { version: 1, hours: 50, x: 0, y: 5, z: 600, yaw: 0, minds: w.minds.state };
  const back = readSave(JSON.stringify(raw))!.minds!;
  assert.deepEqual(back.memories, w.minds.state!.memories);
  const again = new Isle(back);
  again.minds.remember('fish:f0', []);
  assert.ok(!again.minds.memories.some((m) => m.key === 'fish:f0'));
  const odd = readSave(JSON.stringify({ ...raw, minds: { memories: [{ key: 7 }, 'x'], friends: { tori: { bond: 'a', wish: 'moon', granted: [1, 'tarn'] } } } }))!.minds!;
  assert.deepEqual([odd.memories.length, odd.friends.tori!.bond, odd.friends.tori!.wish, odd.friends.tori!.granted], [0, 0, null, ['tarn']]);
  assert.ok(FRIENDS.every((f) => nameOf(f).length > 2 && typeof isGuest(f) === 'boolean'));
});

test('nobody asks for what is there already, or for a fall that is dry, and a gift needs the goods', () => {
  const w = new Isle();
  w.dry = ['kettle'];
  assert.equal(w.minds.wish('lyra')!.id, 'berries');
  w.ask('lyra', /anything you would like/);
  w.gain('strawberry', 4);
  w.minds.close();
  w.minds.open('lyra');
  const give = w.minds.talk!.choices.find((c) => c.label.startsWith('Give'))!;
  w.gain('strawberry', -3);
  give.act();
  assert.equal(w.has('strawberry'), 1);
  assert.equal(w.minds.friends.lyra.granted.length, 0);
  // A place is no gift before it has been asked for.
  w.at = ['tarn'];
  w.pass(3);
  assert.deepEqual(w.minds.friends.tori.granted, []);
});

test('a game that was only opened does not turn old facts into news', () => {
  const w = new Isle();
  const old = new Minds(w, undefined);
  assert.equal(old.state, null);
  old.step(2, [], null);
  assert.ok(old.state);
  for (const minds of [null, 7, {}, { memories: 'x' }]) assert.equal(readSave(JSON.stringify({ version: 1, hours: 50, minds }))?.minds, undefined);
});

test('what somebody says fits whether she was there', () => {
  const w = new Isle();
  for (const key of ['place:tarn', 'fish:bass', 'dial', 'dish:pie', 'storm:1', 'light']) w.minds.remember(key, ['juno'], 33);
  w.hours = 40;
  const tell = (f: Friend, key: string): string => w.minds.recall(f, w.minds.memories.find((m) => m.key === key)!);
  assert.match(tell('juno', 'place:tarn'), /we went|together/);
  assert.match(tell('kira', 'place:tarn'), /hear everything|good light/);
  assert.match(tell('juno', 'fish:bass'), /a sea bass/);
  assert.equal(tell('tori', 'storm:1'), '');
  w.minds.remember('walk:tori.nowhere.1', ['tori'], 33);
  assert.match(tell('tori', 'walk:tori.nowhere.1'), /far shore/);
});
