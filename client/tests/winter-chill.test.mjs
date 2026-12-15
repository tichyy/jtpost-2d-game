import assert from 'node:assert/strict';
import test from 'node:test';
import { chill } from '../src/winter-chill.ts';

const cold = (r, g, b, a = 255) => {
  const data = new Uint8ClampedArray([r, g, b, a]);
  chill(data);
  return [...data];
};

test('colours turn colder: less red, more blue, the same opacity', () => {
  const [r, g, b, a] = cold(200, 120, 60);
  assert.ok(r < 200 && b > 60, `${[r, g, b]}`);
  assert.equal(a, 255);
  // Cold enough that warm colours lean blue against red, but not swapped round.
  assert.ok(r > b);
});

test('greys lean blue, and white stays near white', () => {
  const [r, , b] = cold(128, 128, 128);
  assert.ok(b > r);
  const white = cold(255, 255, 255);
  assert.ok(white.every(value => value >= 210), `${white}`);
});

test('clear pixels stay clear and untouched', () => {
  assert.deepEqual(cold(200, 100, 50, 0), [200, 100, 50, 0]);
});
