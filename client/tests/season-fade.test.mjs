import assert from 'node:assert/strict';
import test from 'node:test';
import { SeasonFade, rememberSeason, rememberedSeason, seasonFadeMs } from '../src/season-fade.ts';

test('nothing to draw until the server says which season it is', () => {
  assert.deepEqual(new SeasonFade().layers(0), []);
});

test('joining shows the season at once', () => {
  const fade = new SeasonFade();
  fade.set('winter', 0, true);
  assert.deepEqual(fade.layers(0), [{ season: 'winter', alpha: 1 }]);
  // Reconnecting to a new season: at once too.
  fade.set('spring', 100, true);
  assert.deepEqual(fade.layers(100), [{ season: 'spring', alpha: 1 }]);
});

test('a change fades the new season in under the old, then the old out', () => {
  const fade = new SeasonFade();
  fade.set('autumn', 0, true);
  fade.set('winter', 1000, false);
  assert.deepEqual(fade.layers(1000), [{ season: 'winter', alpha: 0 }, { season: 'autumn', alpha: 1 }]);
  assert.deepEqual(fade.layers(1000 + seasonFadeMs / 4), [{ season: 'winter', alpha: 0.5 }, { season: 'autumn', alpha: 1 }]);
  assert.deepEqual(fade.layers(1000 + seasonFadeMs / 2), [{ season: 'winter', alpha: 1 }, { season: 'autumn', alpha: 1 }]);
  assert.deepEqual(fade.layers(1000 + seasonFadeMs * 3 / 4), [{ season: 'winter', alpha: 1 }, { season: 'autumn', alpha: 0.5 }]);
  assert.deepEqual(fade.layers(1000 + seasonFadeMs), [{ season: 'winter', alpha: 1 }]);
  assert.deepEqual(fade.layers(1000 + seasonFadeMs * 2), [{ season: 'winter', alpha: 1 }]);
});

test('the same season again changes nothing', () => {
  const fade = new SeasonFade();
  fade.set('autumn', 0, true);
  fade.set('winter', 0, false);
  fade.set('winter', seasonFadeMs / 2, false);
  assert.deepEqual(fade.layers(seasonFadeMs), [{ season: 'winter', alpha: 1 }]);
});

test('changing again mid-fade fades from whichever shows more', () => {
  const early = new SeasonFade();
  early.set('autumn', 0, true);
  early.set('winter', 0, false);
  early.set('spring', seasonFadeMs / 4, false);
  assert.equal(early.layers(seasonFadeMs / 4).at(-1).season, 'autumn');
  const late = new SeasonFade();
  late.set('autumn', 0, true);
  late.set('winter', 0, false);
  late.set('spring', seasonFadeMs * 3 / 4, false);
  assert.equal(late.layers(seasonFadeMs * 3 / 4).at(-1).season, 'winter');
});

test('knows the season it is, once told', () => {
  const fade = new SeasonFade();
  assert.equal(fade.current, undefined);
  fade.set('summer', 0, true);
  fade.set('autumn', 10, false);
  assert.equal(fade.current, 'autumn');
});

test('remembers the last season seen, for the next visit', () => {
  const items = new Map();
  const storage = { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
  assert.equal(rememberedSeason(storage), 'autumn');
  rememberSeason('winter', storage);
  assert.equal(rememberedSeason(storage), 'winter');
  // Anything else stored there is not a season.
  items.set('letters-season', 'monsoon');
  assert.equal(rememberedSeason(storage), 'autumn');
});

test('storage that refuses (private browsing) falls back to autumn and never throws', () => {
  const refusing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.equal(rememberedSeason(refusing), 'autumn');
  assert.doesNotThrow(() => rememberSeason('spring', refusing));
});

test('how much it is winter: all of it, none, or evenly between through a fade', () => {
  const fade = new SeasonFade();
  assert.equal(fade.share('winter', 0), 0);
  fade.set('autumn', 0, true);
  assert.equal(fade.share('winter', 0), 0);
  fade.set('winter', 1000, false);
  assert.equal(fade.share('winter', 1000), 0);
  assert.equal(fade.share('winter', 1000 + seasonFadeMs / 4), 0.25);
  assert.equal(fade.share('autumn', 1000 + seasonFadeMs / 4), 0.75);
  assert.equal(fade.share('winter', 1000 + seasonFadeMs * 2), 1);
  // And out of it again into spring.
  fade.set('spring', 10000, false);
  assert.equal(fade.share('winter', 10000 + seasonFadeMs / 2), 0.5);
  assert.equal(fade.share('winter', 10000 + seasonFadeMs), 0);
  assert.equal(fade.share('summer', 10000), 0);
});
