import assert from 'node:assert/strict';
import test from 'node:test';
import { CoinFlight } from '../src/coin-flight.ts';

const door = { x: 100, y: -30 };
const player = { x: 40, y: -34 };
const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 6;

test('nothing collected, no coins', () => {
  const flight = new CoinFlight();
  flight.start('left', 0);
  assert.deepEqual(flight.drawn(door, () => player), []);
});

test('a coin leaves the door, rises over both and ends at the player', () => {
  const flight = new CoinFlight();
  flight.start('left', 1);
  assert.ok(near(flight.drawn(door, () => player)[0], door));
  flight.advance(325);
  assert.ok(flight.drawn(door, () => player)[0].y < Math.min(door.y, player.y) - 40);
  flight.advance(320);
  assert.ok(near(flight.drawn(door, () => player)[0], player));
  flight.advance(10);
  assert.deepEqual(flight.drawn(door, () => player), []);
});

test('coins come one after another, and all of them land', () => {
  const flight = new CoinFlight();
  flight.start('left', 3);
  assert.equal(flight.drawn(door, () => player).length, 1);
  flight.advance(120);
  assert.equal(flight.drawn(door, () => player).length, 2);
  flight.advance(120);
  assert.equal(flight.drawn(door, () => player).length, 3);
  flight.advance(1000);
  assert.equal(flight.drawn(door, () => player).length, 0);
});

test('a full yurt sends out only a few', () => {
  const flight = new CoinFlight();
  flight.start('left', 24);
  flight.advance(600);
  assert.equal(flight.drawn(door, () => player).length, 6);
});

test('each flies to its own player, wherever they have got to', () => {
  const flight = new CoinFlight();
  flight.start('left', 1);
  flight.start('right', 1);
  flight.advance(645);
  const at = { left: { x: 0, y: -90 }, right: { x: 200, y: -34 } };
  const [left, right] = flight.drawn(door, side => at[side]);
  assert.ok(near(left, at.left) && near(right, at.right));
});
