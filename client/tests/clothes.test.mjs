import assert from 'node:assert/strict';
import test from 'node:test';
import { clothesArt } from '../src/art.ts';
import { clothesFor, layers } from '../src/clothes.ts';
import { moveTo, offer, openOn } from '../src/shop-ui.ts';

test('everything the cart sells has art, and nothing else does', () => {
  for (const side of ['left', 'right']) {
    assert.deepEqual(Object.keys(clothesArt[side]).sort(), [...clothesFor[side].map(({ item }) => item), 'backpack'].sort());
  }
});

test('the backpack goes over clothes, and under a scarf', () => {
  assert.deepEqual(layers(true, 'waistcoat'), ['waistcoat', 'backpack']);
  assert.deepEqual(layers(true, 'blue-scarf'), ['backpack', 'blue-scarf']);
  assert.deepEqual(layers(false, null), []);
});

test("the shop's button sells a piece, then puts it on and takes it off", () => {
  const piece = { item: 'pyjamas', price: 40 };
  const you = { side: 'left', coins: 40, clothes: [], wearing: null };
  assert.deepEqual(offer(piece, you), { does: 'buy', price: 40, enough: true });
  assert.deepEqual(offer(piece, { ...you, coins: 39 }), { does: 'buy', price: 40, enough: false });
  assert.deepEqual(offer(piece, { ...you, coins: 0, clothes: ['pyjamas'] }), { does: 'wear' });
  assert.deepEqual(offer(piece, { ...you, coins: 0, clothes: ['pyjamas'], wearing: 'pyjamas' }), { does: 'take off' });
});

test('the arrow keys go through the pieces, three to a row, and round at the edges', () => {
  assert.equal(moveTo('ArrowRight', 0, 6), 1);
  assert.equal(moveTo('ArrowDown', 1, 6), 4);
  assert.equal(moveTo('ArrowUp', 0, 6), 3);
  assert.equal(moveTo('KeyD', 5, 6), 0);
  assert.equal(moveTo('Enter', 0, 6), undefined);
});

test('the shop opens on the piece worn, or else the first', () => {
  const at = wearing => clothesFor.right[openOn(clothesFor.right, wearing)].item;
  assert.equal(at(null), clothesFor.right[0].item);
  assert.equal(at('waistcoat'), 'waistcoat');
});
