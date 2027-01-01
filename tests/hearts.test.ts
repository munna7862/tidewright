import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BENCH_YAW, Dusk, EVENING, SITS } from '../src/game/dusk.ts';
import { GOSSIP, NATURE, WOMEN, type Woman } from '../src/game/hearts.ts';
import { heavens } from '../src/game/clock.ts';
import { type Friend, FRIENDS, Minds, type MindsState, nameOf, type World } from '../src/game/minds.ts';
import { readSave } from '../src/game/save.ts';
import { BENCH } from '../src/world/layout.ts';

/** A world with nothing in it but time and a basket of fruit. */
function isle(state?: MindsState, you: 'tam' | 'juno' = 'tam') {
  const basket: Record<string, number> = { mango: 9, coconut: 9, banana: 9, sunflower: 9 };
  const w = {
    hours: 34, rain: 0, storm: false, night: 0, lead: you, facts: () => [], beside: () => [] as Friend[], along: () => [] as Friend[], runs: () => true, line: () => null, known: () => FRIENDS.filter((f) => f !== w.lead),
    you: () => w.lead, has: (x: string) => basket[x] ?? 0, gain: (x: string, n: number) => void (basket[x] = (basket[x] ?? 0) + n), advice: () => null, here: () => [], requests: () => [], work: () => null,
  };
  const m = new Minds(w as unknown as World, state);
  const say = (f: Friend, ...labels: RegExp[]): string => {
    if (m.talk?.with !== f) m.open(f);
    for (const l of labels) {
      const i = m.talk!.choices.findIndex((c) => l.test(c.label));
      assert.ok(i >= 0, `${f} has no ${l} among ${m.talk!.choices.map((c) => c.label).join(' | ')}`);
      m.choose(i);
    }
    return m.talk?.text ?? '';
  };
  const labels = (f: Friend): string[] => {
    m.close();
    m.open(f);
    return m.talk!.choices.map((c) => c.label);
  };
  const befriend = (): void => FRIENDS.forEach((f) => { m.friends[f].bond = 12; });
  return { w, m, say, labels, befriend, basket };
}
const US = /^(About you and me|Just the two of us)/;
const ASK = /walk out with me/;

test('all four are grown women, and each of them says so', () => {
  const ages: Record<Woman, RegExp> = { juno: /thirty/, tori: /thirty-four/, kira: /Twenty-nine/, lyra: /thirty-one/ };
  for (const w of WOMEN) assert.match(NATURE[w].about[0]!, ages[w]);
});

test('it is a talk for friends, led by Tam', () => {
  const { w, m, labels, befriend } = isle();
  for (const f of WOMEN) assert.ok(!labels(f).some((l) => US.test(l)), 'before you are friends there is nothing to say about it');
  befriend();
  for (const f of WOMEN) assert.ok(labels(f).some((l) => US.test(l)));
  w.lead = 'juno';
  for (const f of ['tam', 'tori'] as const) assert.ok(!labels(f).some((l) => US.test(l)));
  assert.equal(m.hearts.state.with, null);
});

test('a talk never has more answers than there are number keys', () => {
  const { m, labels, befriend, say } = isle();
  befriend();
  m.friends.tori.told = true;
  for (const f of WOMEN) {
    assert.ok(labels(f).length <= 9, labels(f).join(' | '));
    say(f, US);
    assert.ok(m.talk!.choices.length <= 9);
    m.close();
  }
});

test('each of them says no until she has had what she wants, and again until she is sure', () => {
  for (const w of WOMEN) {
    const { m, say, befriend } = isle();
    befriend();
    assert.equal(say(w, US, ASK), NATURE[w].wants);
    m.hearts.state.warm[w] = 50;
    assert.equal(say(w, ASK), NATURE[w].wants, 'kind words are not enough');
    m.hearts.state.warm[w] = 0;
    m.remember(`${NATURE[w].first}.1`, [w]);
    assert.equal(say(w, ASK), NATURE[w].early);
    assert.equal(m.hearts.state.with, null);
    m.hearts.state.warm[w] = NATURE[w].sure;
    assert.equal(say(w, ASK), NATURE[w].yes);
    assert.equal(m.hearts.state.with, w);
    assert.ok(m.tell.some((t) => t.text.includes('walking out together')));
    assert.equal(m.standing(w), 'your sweetheart');
  }
});

test('kind words and gifts count once a day, and the second gift is declined', () => {
  const { w, m, say, befriend, basket } = isle();
  befriend();
  say('kira', US, /kind/, /kind/, /kind/);
  assert.equal(m.hearts.state.warm.kira, 1.5);
  assert.equal(say('kira', /^Give/), NATURE.kira.given);
  assert.equal(say('kira', /^Give/), NATURE.kira.enough);
  assert.equal(basket.banana, 8);
  assert.equal(m.hearts.state.warm.kira, 3.5);
  w.hours += 24;
  say('kira', /kind/);
  assert.equal(m.hearts.state.warm.kira, 5);
});

test('a few shared days are enough, and no single one is', () => {
  for (const f of WOMEN) {
    const { w, m, say, befriend } = isle();
    befriend();
    m.remember(`${NATURE[f].first}.0`, [f]);
    let days = 1;
    while (say(f, US, /kind/, /^Give/, ASK) !== NATURE[f].yes) {
      assert.equal(m.talk!.text, NATURE[f].early);
      m.close();
      w.hours += 24;
      assert.ok(++days < 5, f);
    }
    assert.ok(days >= 2, `${f} was sure after ${days} days`);
  }
});

test('nobody wants to be the second one asked', () => {
  const { w, m, say, befriend } = isle();
  befriend();
  say('tori', US, ASK);
  m.close();
  m.hearts.state.been.push('lyra');
  m.hearts.state.warm.lyra = 20;
  m.hearts.state.told.push('lyra');
  assert.equal(say('lyra', US, ASK), NATURE.lyra.second);
  w.hours += 72;
  assert.equal(say('lyra', ASK), NATURE.lyra.yes);
  m.close();
  assert.match(say('tori', US, ASK), /You have Lyra/);
  assert.ok(!m.talk!.choices.some((c) => /kind|^Give/.test(c.label)), 'no courting of one while you are with another');
  assert.equal(m.hearts.state.with, 'lyra');
});

test('word of it goes round, and stops when it is over', () => {
  const { w, m, say, befriend } = isle();
  befriend();
  m.hearts.state.been.push('kira');
  m.hearts.state.warm.kira = 8;
  say('kira', US, ASK);
  m.close();
  w.hours += 2;
  m.open('tori');
  assert.equal(m.talk!.text, GOSSIP.tori.replace('{her}', 'Kira'));
  m.close();
  assert.ok(NATURE.kira.love.some((l) => say('kira').includes(l)));
  assert.equal(say('kira', US, /friends again/, /^Yes/), NATURE.kira.parting);
  assert.equal(m.hearts.state.with, null);
  assert.ok(!m.hearts.sure('kira'));
  m.close();
  m.open('lyra');
  assert.ok(!m.talk!.text.includes('Kira'), m.talk!.text);
});

test('she may ask him first, and he may say no', () => {
  for (const yes of [true, false]) {
    const { m, say, befriend } = isle();
    befriend();
    m.hearts.state.been.push('juno');
    m.hearts.state.warm.juno = 30;
    m.open('juno');
    assert.equal(m.talk!.text, NATURE.juno.asks);
    assert.equal(m.talk!.choices.length, 3);
    say('juno', yes ? /^Yes/ : /as a friend/);
    assert.equal(m.hearts.state.with, yes ? 'juno' : null);
    m.close();
    m.open('juno');
    assert.notEqual(m.talk!.text, NATURE.juno.asks, 'she asks once');
  }
});

test('leaving her question open does not answer it for him', () => {
  const { w, m, befriend } = isle();
  befriend();
  m.hearts.state.been.push('tori');
  m.hearts.state.warm.tori = 30;
  m.open('tori');
  m.close();
  assert.equal(m.hearts.state.with, null);
  m.open('tori');
  assert.notEqual(m.talk!.text, NATURE.tori.asks, 'not twice in a day');
  m.close();
  w.hours += 48;
  m.open('tori');
  assert.equal(m.talk!.text, NATURE.tori.asks);
});

test('as Juno you hear it from Tam', () => {
  const { w, m, say, befriend } = isle();
  befriend();
  m.hearts.begin('juno', 30);
  w.lead = 'juno';
  assert.match(say('tam'), /Tea is on|whittled|no good/);
  assert.equal(m.standing('tam'), 'your sweetheart');
});

test('it is kept in the saved game, and nonsense in there does no harm', () => {
  const { m, say, befriend } = isle();
  befriend();
  m.step(2, [], null);
  m.hearts.state.been.push('lyra');
  m.hearts.state.warm.lyra = 9;
  say('lyra', US, ASK);
  const base = { version: 1, hours: 40, x: 0, z: 0 };
  const read = (minds: unknown) => readSave(JSON.stringify({ ...base, minds }))!.minds!.hearts!;
  assert.deepEqual(read(m.state), m.hearts.state);
  const odd = read({ memories: [], friends: {}, hearts: { with: 'tam', warm: { juno: 'x', kira: -4 }, days: 7, asked: { who: 'nobody' }, been: ['juno', 3], told: null } });
  assert.equal(odd.with, null);
  assert.deepEqual(odd.been, ['juno']);
  assert.equal(odd.warm.kira, 0);
  assert.equal(read({ memories: [], friends: {} }).with, null, 'a game from before');
});

test('the bench looks at the place where the sun goes down', () => {
  const sun = heavens(24 + EVENING.gone - 0.15).sun;
  const [x, z] = [-Math.sin(BENCH_YAW), -Math.cos(BENCH_YAW)];
  const off = Math.acos((sun[0] * x + sun[2] * z) / Math.hypot(sun[0], sun[2]));
  assert.ok(off < 0.06, `${off}`);
  assert.ok(Math.abs(Math.hypot(BENCH.look.x, BENCH.look.z) - 1) < 0.01);
});

test('sitting down takes the evening to its end, and somebody says something', () => {
  for (const start of [EVENING.from, 18.4, EVENING.to - 0.01]) {
    const d = new Dusk();
    let hours = 48 + start;
    const [deed] = d.deeds(hours, true, { id: 'lyra', name: nameOf('lyra') }, 53);
    assert.match(deed!.label, /with Lyra/);
    deed!.act(0);
    let said = 0;
    let t = 0;
    for (; d.sitting; t += 1 / 30) {
      hours += 1 / 30 / 60 + d.hurry(1 / 30);
      d.step(1 / 30, true);
      if (d.speaks) said++;
    }
    assert.equal(d.over?.with, 'lyra');
    assert.equal(said, 1);
    assert.ok(Math.abs(t - SITS) < 0.1 && Math.abs(hours - 48 - EVENING.gone) < 0.3, `${hours - 48}`);
  }
});

test('the bench says when to come, and rain ends it without counting', () => {
  const d = new Dusk();
  for (const h of [9, 20, 2]) assert.ok(d.deeds(48 + h, true, null, 0)[0]!.mute);
  assert.ok(d.deeds(66, false, null, 0)[0]!.mute);
  d.sit('tori', 66);
  d.step(1, false);
  assert.equal(d.sitting, null);
  assert.equal(d.over, null);
});

test('a sunset brings you closer once an evening', () => {
  const { m, befriend } = isle();
  befriend();
  m.sunset('lyra');
  m.sunset('lyra');
  assert.equal(m.hearts.state.warm.lyra, 3);
  assert.ok(m.hearts.state.been.includes('lyra'));
  assert.ok(m.recall('lyra', m.memories.at(-1)!).includes('sunset'));
});

test('courting two at once does not go unnoticed', () => {
  const { w, m, say, befriend } = isle();
  befriend();
  m.hearts.state.been.push('tori', 'kira');
  m.hearts.state.warm.tori = 9;
  say('kira', US, /kind/);
  m.close();
  assert.equal(say('tori', US, ASK), NATURE.tori.second);
  w.hours += 48;
  assert.equal(say('tori', ASK), NATURE.tori.yes);
});

test('after an end nobody begins at once, neither she nor another', () => {
  const { w, m, say, befriend } = isle();
  befriend();
  m.hearts.state.been.push('juno', 'lyra');
  m.hearts.state.warm.lyra = 9;
  m.hearts.begin('juno', w.hours);
  say('juno', US, /friends again/);
  assert.equal(m.hearts.state.with, 'juno', 'it is asked twice');
  say('juno', /^No/);
  assert.equal(m.hearts.state.with, 'juno');
  say('juno', /friends again/, /^Yes/);
  m.hearts.state.warm.juno = 30;
  m.close();
  assert.equal(say('juno', US, ASK), NATURE.juno.sore);
  m.close();
  assert.equal(say('lyra', US, ASK), NATURE.lyra.second);
  w.hours += 72;
  assert.equal(say('lyra', ASK), NATURE.lyra.yes);
});

test('no answer ever takes the place of another under the same number', () => {
  const { w, m, say, befriend, basket } = isle();
  befriend();
  m.hearts.state.been.push('kira');
  say('kira', US);
  const before = m.talk!.choices.map((c) => c.label);
  basket.banana = 1;
  say('kira', /^Give/);
  assert.deepEqual(m.talk!.choices.map((c) => c.label), before);
  assert.match(say('kira', /^Give/), /only just|just had one/);
  w.hours += 24;
  assert.match(say('kira', /^Give/), /no banana/);
  m.hearts.state.warm.kira = 9;
  say('kira', ASK);
  const after = m.talk!.choices.map((c) => c.label);
  assert.equal(after.findIndex((l) => /something else/.test(l)), before.findIndex((l) => /something else/.test(l)));
  assert.match(after.at(-1)!, /friends again/);
});

test('with everything there is to say, the number keys still reach it all', () => {
  const { w, m, befriend } = isle();
  befriend();
  m.remember('mill', ['tori'], 30);
  Object.assign(w, { advice: () => 'Sail.', requests: () => [{ label: 'a', act: () => null }, { label: 'b', act: () => null }] });
  m.open('tori');
  assert.equal(m.talk!.choices.length, 10);
});

test('as Juno you hear no gossip about yourself, and what she shares does not count for Tam', () => {
  const { w, m, befriend } = isle(undefined, 'juno');
  befriend();
  m.sunset('lyra');
  m.danced('kira', 1, 1);
  assert.deepEqual(m.hearts.state.been, []);
  w.lead = 'tam';
  m.sunset('lyra');
  assert.deepEqual(m.hearts.state.been, ['lyra']);
  m.hearts.begin('tori', w.hours);
  m.remember('sweet:tori.1', ['tori']);
  w.lead = 'juno';
  w.hours += 3;
  m.open('kira');
  assert.ok(!m.talk!.text.includes('You and'), m.talk!.text);
  assert.ok(!/sun as well/.test(m.dusk('tam')), 'he keeps that for when they are together');
});
