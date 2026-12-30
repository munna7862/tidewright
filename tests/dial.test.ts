import assert from 'node:assert/strict';
import { test } from 'node:test';
import { heavens, nextTides } from '../src/game/clock.ts';
import { BITE, Dial, mark, newDial, REACH } from '../src/game/dial.ts';
import { readSave } from '../src/game/save.ts';
import { pickDeed, Story } from '../src/game/story.ts';

test('the clutch bites only when the hand stands where the sea stands, and then it keeps the tide', () => {
  const d = new Dial();
  assert.ok(!d.engage(0) && !d.state.mended);
  while (Math.abs(d.state.hand + 0.4) > BITE / 2) d.wind(1 / 60);
  assert.ok(d.engage(-0.4));
  for (let i = 0; i < 200; i++) d.step(1 / 30, 0.7);
  assert.ok(Math.abs(d.shown - 0.7) < 0.01);
  d.wind(1);
  assert.equal(d.state.hand, 0.7, 'a mended dial is not turned by hand');
});

test('the hand can be set to any tide there is, whatever the hour', () => {
  for (let hours = 0; hours < 700; hours += 7.3) {
    const { sea } = heavens(hours);
    assert.ok(Math.abs(sea) < REACH);
    const d = new Dial();
    let t = 0;
    while (!d.engage(sea) && t < 12) {
      d.wind(1 / 30);
      t += 1 / 30;
    }
    assert.ok(d.state.mended, `at ${hours}`);
  }
  assert.deepEqual([mark(0.02), mark(-0.045), mark(0.06), mark(-0.42), mark(1)], ['nought', 'nought', 'plus 0.1', 'minus 0.4', 'plus 1.0']);
});

test('the times it gives are the turns of the tide', () => {
  for (const hours of [0, 8.4, 33.3, 400]) {
    const { low, high } = nextTides(hours);
    assert.ok(low > hours && high > hours && low - hours < 14 && high - hours < 14);
    const at = (h: number): number => heavens(h).sea;
    assert.ok(at(low) < at(low - 0.3) && at(low) < at(low + 0.3) && at(high) > at(high - 0.3) && at(high) > at(high + 0.3));
  }
});

test('mending the dial takes its handles away, and a saved game keeps it', () => {
  const s = new Story(null);
  const deed = (id: string) => s.deeds().find((d) => d.id === id);
  deed('clutch')!.act(0);
  assert.equal(s.dial.state.mended, false);
  s.lock.sea = 0.3;
  for (let i = 0; i < 400 && Math.abs(s.dial.state.hand - 0.3) > 0.1; i++) deed('dial')!.act(1 / 30);
  deed('clutch')!.act(0);
  assert.ok(s.dial.state.mended && !deed('dial') && !deed('clutch') && deed('staff'));
  const base = { version: 1, hours: 9, x: 1, y: 0, z: 2, yaw: 0, carried: [], taken: [], places: [], mill: s.mill.state, found: [], bag: [], light: s.light.state };
  assert.deepEqual(readSave(JSON.stringify(base))!.dial, newDial());
  assert.equal(readSave(JSON.stringify({ ...base, dial: s.dial.state }))!.dial.mended, true);
  assert.deepEqual(readSave(JSON.stringify({ ...base, dial: { hand: 'x' } }))!.dial, newDial());
});

test('a new player is told where to begin once, and the journal keeps what was read', () => {
  const s = new Story(null);
  const heard: string[] = [];
  for (let i = 0; i < 600; i++) {
    s.step(1 / 30, 40, 672, 0.3, 0);
    heard.push(...s.tell.splice(0).map((t) => t.text));
  }
  assert.equal(heard.filter((t) => /windmill/.test(t)).length, 1);
  s.places.add('mill');
  assert.doesNotMatch(s.aims.join(' '), /64 teeth/);
  s.deeds().find((d) => d.id === 'beam')!.act(0);
  assert.match(s.aims.join(' '), /64 teeth/);
  s.places.add('merrow');
  s.lock.sea = -0.4;
  s.deeds().find((d) => d.id === 'staff')!.act(0);
  assert.match(s.aims.join(' '), /last read minus 0\.4/);
  const base = { version: 1, hours: 9, x: 1, y: 0, z: 2, yaw: 0, carried: [], taken: [], places: ['mill'], mill: s.mill.state, found: [], bag: [], light: s.light.state };
  assert.equal(readSave(JSON.stringify(base))!.beam, false);
  const back = new Story(readSave(JSON.stringify({ ...base, beam: true })));
  assert.match(back.aims.join(' '), /64 teeth/);
  for (let i = 0; i < 600; i++) back.step(1 / 30, 40, 672, 0.3, 0);
  assert.equal(back.tell.length, 0, 'whoever comes back knows the way');
});

test('whoever falls off the landing stage can climb out of the water on either side', () => {
  const s = new Story(null);
  for (const sea of [-1, 0, 1]) {
    s.lock.sea = sea;
    for (const x of [59.6, 64.6]) {
      const deed = s.deeds().find((d) => d.id === 'stage')!;
      const eye = { x, y: sea + 0.25, z: 715 };
      const long = Math.hypot(deed.x - x, deed.y - eye.y, deed.z - 715);
      const look = { x: (deed.x - x) / long, y: (deed.y - eye.y) / long, z: 0 };
      assert.equal(pickDeed(s.deeds(), eye, look, () => -3)?.id, 'stage', `from ${x} at ${sea}`);
    }
    s.deeds().find((d) => d.id === 'stage')!.act(0);
    assert.ok(s.lift && s.lift.y === 1.55);
  }
});
