import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Nap, NAP } from '../src/game/nap.ts';

test('the eyes are shut whenever the picture changes, at any speed of computer', () => {
  for (const dt of [1 / 120, 1 / 30, 0.1]) {
    const nap = new Nap();
    let leaps = 0;
    let seen = 0;
    let closed = 0;
    let was = nap.scene;
    while (!nap.over) {
      if (nap.step(dt)) {
        leaps++;
        assert.ok(closed > 1, `${closed} s of closing at ${dt}`);
      }
      closed = nap.shut ? closed + dt : 0;
      if (nap.scene && !nap.shut) seen += dt;
      if (nap.scene !== was) assert.ok(was || seen < 0.2);
      was = nap.scene;
      assert.ok(nap.t < 20);
    }
    assert.equal(leaps, 1);
    assert.ok(seen > 2, `${seen} s of looking`);
    assert.equal(nap.scene, false);
  }
});

test('a press of the key hurries it on, once the eyes have closed, and never skips the closing', () => {
  const nap = new Nap();
  nap.hurry();
  assert.equal(nap.t, 0);
  while (!nap.scene) nap.step(1 / 30);
  nap.hurry();
  assert.equal(nap.t, NAP.tired);
  assert.ok(nap.shut);
  nap.hurry();
  assert.equal(nap.t, NAP.tired);
});
