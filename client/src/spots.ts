import world from '../../world.json';
import type { Side } from './protocol';

/** What interacting does: write at your desk, deliver at your partner's mailbox,
 * check your own, look at the clothes cart's clothes, or build the yurt (finished: collect what it earned you). */
export type Action = 'write' | 'deliver' | 'mailbox' | 'shop' | 'yurt';

/** Whether a player at (x, y) can use what stands at `spot`. */
export function reaches(x: number, y: number, spot: number): boolean {
  return Math.hypot(x - spot, y) <= world.radius;
}

/** What interacting does for the player at `side` standing at (x, y); the first spot
 * in reach decides. server/game.py decides the same way: tests/test_spot_parity.py. */
export function actionAt(side: Side, x: number, y: number, carrying: boolean, shopOpen: boolean): Action | null {
  const partner: Side = side === 'left' ? 'right' : 'left';
  if (reaches(x, y, world.desks[side])) return carrying ? null : 'write';
  if (reaches(x, y, world.mailboxes[partner])) return carrying ? 'deliver' : null;
  if (reaches(x, y, world.mailboxes[side])) return 'mailbox';
  if (shopOpen && Math.abs(x - world.clothesCart.x) <= world.clothesCart.reach) return 'shop';
  if (Math.abs(x - world.yurt.x) <= world.yurt.reach) return 'yurt';
  return null;
}
