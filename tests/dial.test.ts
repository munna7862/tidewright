import assert from 'node:assert/strict';
import { test } from 'node:test';
import { heavens, nextTides } from '../src/game/clock.ts';
import { BITE, Dial, mark, newDial, REACH } from '../src/game/dial.ts';
import { readSave } from '../src/game/save.ts';
import { Story } from '../src/game/story.ts';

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
