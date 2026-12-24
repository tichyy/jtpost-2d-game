import world from '../../world.json';

/** A scarf in the air has this many drawings (scarf_air.aseprite), from streaming down
 * behind a player taking off to flying up behind one about to land: one for each frame
 * the player shows in a jump. */
export const tailDrawings = 10;

/** The drawing for a player moving at `vy` (down is positive) in a jump. */
export function tailDrawing(vy: number): number {
  const through = (vy + world.jumpSpeed) / (2 * world.jumpSpeed);
  return Math.max(0, Math.min(tailDrawings - 1, Math.floor(through * tailDrawings)));
}

/** One player's scarf in the air. It is animated with the player: a new drawing only
 * when they show a new frame. */
export class ScarfTail {
  private frame?: string | number;
  private drawing = 0;

  /** Which drawing goes with the player's `frame`, shown at speed `vy`. */
  show(frame: string | number, vy: number): number {
    if (frame !== this.frame) this.drawing = tailDrawing(vy);
    this.frame = frame;
    return this.drawing;
  }
}
