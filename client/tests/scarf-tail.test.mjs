import assert from 'node:assert/strict';
import test from 'node:test';
import { ScarfTail, tailDrawings } from '../src/scarf-tail.ts';
import world from '../../world.json';

/** A jump at 60 frames a second, the player's own frames at 12: the drawing in each. */
function jump() {
  const tail = new ScarfTail(), shown = [];
  let tick = 0;
  for (let vy = -world.jumpSpeed; vy < world.jumpSpeed; vy += world.gravity / 60) {
    const frame = vy < 0 ? 12 + Math.floor(tick / 5) % 3 : 15 + Math.floor((tick - 24) / 5) % 2;
    shown.push({ frame, drawing: tail.show(frame, vy) });
    tick++;
  }
  return shown;
}

test('the scarf changes only with the player, a frame for a frame', () => {
  const shown = jump();
  for (let i = 1; i < shown.length; i++) {
    if (shown[i].drawing !== shown[i - 1].drawing) assert.notEqual(shown[i].frame, shown[i - 1].frame, `${i}`);
  }
});

test('it goes from streaming down to flying up through a jump, never back or far at once', () => {
  const drawings = jump().map(({ drawing }) => drawing);
  assert.equal(drawings[0], 0);
  assert.ok(drawings.at(-1) >= tailDrawings - 2, `${drawings}`);
  for (let i = 1; i < drawings.length; i++) {
    const step = drawings[i] - drawings[i - 1];
    assert.ok(step >= 0 && step <= 2, `${drawings}`);
  }
});
