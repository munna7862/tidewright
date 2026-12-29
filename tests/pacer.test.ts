import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pacer } from '../src/game/quality.ts';

const run = (p: Pacer, seconds: number, frame: (p: Pacer) => number): void => {
  for (let t = 0; t < seconds; ) {
    const f = frame(p);
    p.tick(f);
    t += f;
  }
};

test('a card that is too slow gets fewer pixels, and gets them back when it is fast again', () => {
  const p = new Pacer();
  run(p, 60, (q) => 0.045 * q.ease ** 2);
  assert.ok(p.step > 0);
  run(p, 120, () => 1 / 60);
  assert.equal(p.ease, 1);
});

test('a screen held at 30 frames a second keeps its full picture', () => {
  const p = new Pacer();
  let blurry = 0;
  let total = 0;
  run(p, 600, (q) => {
    total++;
    if (q.step > 0) blurry++;
    return 1 / 30;
  });
  assert.ok(blurry / total < 0.06, `${blurry / total}`);
});

test('uneven frames count by the time they take', () => {
  const p = new Pacer();
  let i = 0;
  for (; i < 300; i++) p.tick(i % 2 ? 0.008 : 0.04);
  assert.ok(Math.abs(p.frame - 0.024) < 0.003);
});
