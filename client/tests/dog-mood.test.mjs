import assert from 'node:assert/strict';
import test from 'node:test';
import { DogMood } from '../src/dog-mood.ts';

const ended = (serial, streak) => ({ serial, streak, best: 20, newBest: false, x: 0 });
const rally = (streak, end = ended(0, 0)) => ({ streak, best: 20, end });
const free = { holder: null }, dog = { holder: 'dog' }, left = { holder: 'left' };

test('it grumbles louder as the rally goes on', () => {
  const mood = new DogMood();
  const heard = [];
  for (const streak of [0, 1, 2, 3, 5, 6, 9, 10, 14]) {
    mood.observe(rally(streak), left, 0);
    heard.push(mood.says(0));
  }
  assert.deepEqual(heard, [null, null, null, 'grrr...', 'grrr...', 'GRRR!', 'GRRR!', 'GRRRR!!!', 'GRRRR!!!']);
});

test('a dropped pass picked up by the dog earns a hehe, for a moment', () => {
  const mood = new DogMood();
  mood.observe(rally(4), free, 0);
  mood.observe(rally(0, ended(1, 4)), free, 100);
  assert.equal(mood.says(100), null);
  mood.observe(rally(0, ended(1, 4)), dog, 900);
  assert.equal(mood.says(900), 'hehe');
  mood.observe(rally(0, ended(1, 4)), dog, 2000);
  assert.equal(mood.says(2000), 'hehe');
  assert.equal(mood.says(2400), null);
});

test('no hehe when a player picks the dropped toy up first, or for a plain fetch', () => {
  const mood = new DogMood();
  mood.observe(rally(2), free, 0);
  mood.observe(rally(0, ended(1, 2)), free, 100);
  mood.observe(rally(0, ended(1, 2)), left, 200);
  mood.observe(rally(0, ended(1, 2)), dog, 900);
  assert.equal(mood.says(900), null);
  // No rally at all: fetching is just fetching.
  mood.observe(rally(0, ended(1, 2)), free, 1000);
  mood.observe(rally(0, ended(1, 2)), dog, 1200);
  assert.equal(mood.says(1200), null);
});

test('a new catch hushes the hehe, and joining shows nothing that came before', () => {
  const mood = new DogMood();
  mood.observe(rally(3), free, 0);
  mood.observe(rally(0, ended(1, 3)), dog, 100);
  assert.equal(mood.says(100), 'hehe');
  mood.observe(rally(1, ended(1, 3)), left, 200);
  assert.equal(mood.says(200), null);
  const late = new DogMood();
  late.observe(rally(0, ended(5, 3)), dog, 0, true);
  late.observe(rally(0, ended(5, 3)), dog, 50);
  assert.equal(late.says(50), null);
});

test('made to give its toy up, it says grrr for a moment', () => {
  const mood = new DogMood();
  mood.observe(rally(0), dog, 0, false, { grumbles: 0 });
  assert.equal(mood.says(0), null);
  mood.observe(rally(0), free, 1000, false, { grumbles: 1 });
  assert.equal(mood.says(1000), 'grrr');
  assert.equal(mood.says(2400), 'grrr');
  assert.equal(mood.says(2600), null);
  // Only when it goes up: the same count again says nothing.
  mood.observe(rally(0), free, 3000, false, { grumbles: 1 });
  assert.equal(mood.says(3000), null);
});

test('joining, an old grumble is not said again', () => {
  const mood = new DogMood();
  mood.observe(rally(0), free, 0, true, { grumbles: 4 });
  mood.observe(rally(0), free, 50, false, { grumbles: 4 });
  assert.equal(mood.says(50), null);
  mood.observe(rally(0), free, 100, false, { grumbles: 5 });
  assert.equal(mood.says(100), 'grrr');
});
