import assert from 'node:assert/strict';
import { test } from 'node:test';
import { damp, smoothstep, wrapAngle } from '../src/core/math.ts';
import { fbm2, hash2, makeRng, noise2 } from '../src/core/noise.ts';
import { nearestOnLine, resample } from '../src/core/spline.ts';

test('hashes and generators repeat and stay in range', () => {
  const a = makeRng(5);
  const b = makeRng(5);
  for (let i = 0; i < 500; i++) {
    const v = a();
    assert.equal(v, b());
    assert.ok(v >= 0 && v < 1);
    const h = hash2(i * 7 - 900, i * -13, 3);
    assert.ok(h >= 0 && h < 1);
  }
});

test('noise is continuous across cell edges and bounded', () => {
  for (let i = -20; i < 20; i++) {
    assert.ok(Math.abs(noise2(i - 1e-6, 0.37, 1) - noise2(i + 1e-6, 0.37, 1)) < 1e-4);
    assert.ok(Math.abs(fbm2(i * 0.73, i * 1.31, 9, 5)) <= 1.2);
  }
});

test('damp does not depend on the frame rate', () => {
  let a = 0;
  for (let i = 0; i < 60; i++) a = damp(a, 10, 3, 1 / 60);
  assert.ok(Math.abs(a - damp(0, 10, 3, 1)) < 1e-9);
});

test('smoothstep also runs backwards', () => {
  assert.equal(smoothstep(10, 0, 10), 0);
  assert.equal(smoothstep(10, 0, 0), 1);
  assert.equal(smoothstep(10, 0, 5), 0.5);
});

test('angles wrap to one turn', () => {
  assert.ok(Math.abs(wrapAngle(Math.PI * 5) - Math.PI) < 1e-9);
  assert.ok(Math.abs(wrapAngle(-0.5 - Math.PI * 4) + 0.5) < 1e-9);
});

test('a resampled line keeps its ends and finds its nearest point', () => {
  const line = resample([[0, 0], [10, 0], [20, 10]], 1);
  assert.deepEqual(line[0], [0, 0]);
  assert.deepEqual(line.at(-1), [20, 10]);
  const near = nearestOnLine([[0, 0], [10, 0]], 5, 3);
  assert.equal(near.dist, 3);
  assert.equal(near.t, 0.5);
});
