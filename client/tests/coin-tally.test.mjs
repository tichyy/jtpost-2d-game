import assert from 'node:assert/strict';
import test from 'node:test';
import { CoinTally, changeText } from '../src/coin-tally.ts';

test('joining shows what you have, with nothing to add', () => {
  const tally = new CoinTally();
  assert.equal(tally.update(12, true), false);
  assert.equal(tally.shown, 12);
  assert.equal(tally.change, 0);
});

test('a gain waits beside the number until it settles', () => {
  const tally = new CoinTally();
  tally.update(12, true);
  assert.equal(tally.update(12, false), false);
  assert.equal(tally.update(13, false), true);
  assert.equal(tally.shown, 12);
  assert.equal(tally.change, 1);
  // The same count again, state after state, is no new change.
  assert.equal(tally.update(13, false), false);
  tally.settle();
  assert.equal(tally.shown, 13);
  assert.equal(tally.change, 0);
});

test('changes before it settles add up', () => {
  const tally = new CoinTally();
  tally.update(5, true);
  tally.update(6, false);
  assert.equal(tally.update(7, false), true);
  assert.equal(tally.change, 2);
});

test('a cost shows as a minus', () => {
  const tally = new CoinTally();
  tally.update(20, true);
  tally.update(10, false);
  assert.equal(tally.change, -10);
  assert.equal(changeText(tally.change), '-10');
  assert.equal(changeText(1), '+1');
});

test('reconnecting shows the count as it is, without a change', () => {
  const tally = new CoinTally();
  tally.update(3, true);
  tally.update(4, false);
  assert.equal(tally.update(9, true), false);
  assert.equal(tally.shown, 9);
});

test('a change undone before it settles leaves nothing to show', () => {
  const tally = new CoinTally();
  tally.update(3, true);
  tally.update(4, false);
  assert.equal(tally.update(3, false), false);
  assert.equal(tally.change, 0);
});
