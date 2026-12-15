import type { Dog, Rally, Toy } from './protocol';

// Grumbling, louder the longer the players keep the toy from it: from this many
// catches in a row, this.
const grumbles: [number, string][] = [[10, 'GRRRR!!!'], [6, 'GRRR!'], [3, 'grrr...']];
// Winning the toy off a dropped pass, or made to give it up when its time carrying
// it after a player ran out, it says so for this long, in milliseconds.
const gloatFor = 1500;
const grumbleFor = 1500;

/**
 * What the dog says, from the server's rally and toy, so both screens agree: it
 * grumbles through a long rally, gloats when a dropped pass is its own, and growls
 * when it has to leave the toy it was carrying after a player.
 */
export class DogMood {
  private lastEnd?: number;
  // A rally just ended in a drop: the toy is there for the taking.
  private dropped = false;
  private gloatUntil = -Infinity;
  private streak = 0;
  private grumbles?: number;
  private grumbleUntil = -Infinity;

  /** `fresh`: a new connection's first state, which only sets where we stand. */
  observe(rally: Rally, toy: Pick<Toy, 'holder'>, now: number, fresh = false, dog?: Pick<Dog, 'grumbles'>): void {
    const ended = this.lastEnd !== undefined && rally.end.serial !== this.lastEnd;
    this.lastEnd = rally.end.serial;
    const grumbled = dog !== undefined && this.grumbles !== undefined && dog.grumbles !== this.grumbles;
    if (dog) this.grumbles = dog.grumbles;
    if (fresh) {
      this.dropped = false;
      this.gloatUntil = this.grumbleUntil = -Infinity;
      return;
    }
    if (grumbled) this.grumbleUntil = now + grumbleFor;
    if (ended && rally.end.streak > 0) this.dropped = true;
    if (rally.streak > 0 || toy.holder === 'left' || toy.holder === 'right') this.dropped = false;
    if (this.dropped && toy.holder === 'dog') {
      this.dropped = false;
      this.gloatUntil = now + gloatFor;
    }
    if (rally.streak > 0) this.gloatUntil = -Infinity;
    this.streak = rally.streak;
  }

  /** What it says now, if anything. */
  says(now: number): string | null {
    if (now < this.gloatUntil) return 'hehe';
    if (now < this.grumbleUntil) return 'grrr';
    return grumbles.find(([from]) => this.streak >= from)?.[1] ?? null;
  }
}
