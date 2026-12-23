import assert from 'node:assert/strict';
import test from 'node:test';
import { StampFeed } from '../src/stamp-feed.ts';

const players = (left, right) => [{ side: 'left', stamps: left }, { side: 'right', stamps: right }];
const earners = (feed, state, fresh = false) => feed.observe(state, fresh).map(player => player.side);

test('earning a stamp shows once, for whoever earned it', () => {
  const feed = new StampFeed();
  assert.deepEqual(earners(feed, players([2], [2]), true), []);
  assert.deepEqual(earners(feed, players([1, 2], [2])), ['left']);
  assert.deepEqual(earners(feed, players([1, 2], [2])), []);
  assert.deepEqual(earners(feed, players([1, 2, 5], [2, 5])), ['left', 'right']);
});

test('stamps earned before joining, or while reconnecting, show nothing', () => {
  const feed = new StampFeed();
  assert.deepEqual(earners(feed, players([1, 2, 3], [2]), true), []);
  assert.deepEqual(earners(feed, players([1, 2, 3, 7], [2]), true), []);
  assert.deepEqual(earners(feed, players([1, 2, 3, 7], [2])), []);
});
