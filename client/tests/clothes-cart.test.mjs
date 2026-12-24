import assert from 'node:assert/strict';
import test from 'node:test';
import { ClothesCart, keeperFacing } from '../src/clothes-cart.ts';
import world from '../../world.json';

const { x } = world.clothesCart;

test('the shopkeeper looks at the closer player, on either side', () => {
  assert.equal(keeperFacing([x - 100, x + 300], 1), -1);
  assert.equal(keeperFacing([x - 300, x + 100], -1), 1);
  // Whichever player that is.
  assert.equal(keeperFacing([x + 300, x - 100], 1), -1);
  // Both on one side.
  assert.equal(keeperFacing([x + 100, x + 300], -1), 1);
});

test('the shopkeeper turns once as a player walks past, without flickering', () => {
  let facing = -1, turns = 0;
  for (let at = x - 200; at <= x + 200; at += 2) {
    const next = keeperFacing([at], facing);
    if (next !== facing) turns++;
    facing = next;
  }
  assert.equal(facing, 1);
  assert.equal(turns, 1);
});

test('with someone right in front, or nobody there, the shopkeeper keeps looking the same way', () => {
  for (const facing of [1, -1]) {
    assert.equal(keeperFacing([x + 10], facing), facing);
    assert.equal(keeperFacing([], facing), facing);
  }
});

test('the cart shows its closed sign until it opens, also when it hears before its art is there', () => {
  const add = (_x, _y, _atlas, frame) => {
    const image = { visible: true, setOrigin: () => image, setScale: () => image, play: () => image, setVisible(on) { image.visible = on; return image; } };
    shown[frame] = image;
    return image;
  };
  let shown = {};
  const scene = { anims: { create() {} }, add: { image: add, sprite: add } };
  const state = () => ({ sign: shown['clothes-cart-closed'].visible, keeper: shown['keeper-1'].visible });

  const cart = new ClothesCart(scene, 0);
  cart.create();
  assert.deepEqual(state(), { sign: true, keeper: false });
  cart.setOpen(true);
  assert.deepEqual(state(), { sign: false, keeper: true });

  shown = {};
  const early = new ClothesCart(scene, 0);
  early.setOpen(true);
  early.create();
  assert.deepEqual(state(), { sign: false, keeper: true });
});
