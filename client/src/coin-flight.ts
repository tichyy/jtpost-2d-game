import type { Side } from './protocol';

export interface Point { x: number; y: number }

// A few coins stand for many: more would be a stream, and take too long.
const mostCoins = 6;
const flightMs = 650;
const gapMs = 110;
// How far over the higher of its two ends a coin's curve is pulled, in world units;
// it rises about half of that. Each coin swings a little to its own side on the way.
const lift = 130;
const swings = [-14, 18, -30, 6, 28, -20];
const turnFrames = 6;
const frameMs = 60;

/** The coins that fly out of the yurt to a player who collects, one after another. */
export class CoinFlight {
  // `age` starts below 0 for a coin still waiting its turn.
  private coins: { side: Side; age: number; swing: number }[] = [];

  start(side: Side, amount: number): void {
    for (let i = 0; i < Math.min(amount, mostCoins); i++) {
      this.coins.push({ side, age: -i * gapMs, swing: swings[i] });
    }
  }

  advance(delta: number): void {
    for (const coin of this.coins) coin.age += delta;
    this.coins = this.coins.filter(coin => coin.age < flightMs);
  }

  /** The coins in the air, each on its curve from `from` to where its player is now. */
  drawn(from: Point, to: (side: Side) => Point): (Point & { frame: number })[] {
    return this.coins.filter(coin => coin.age >= 0).map(({ side, age, swing }) => {
      const t = age / flightMs, end = to(side);
      const over = { x: (from.x + end.x) / 2 + swing, y: Math.min(from.y, end.y) - lift };
      const along = (a: number, b: number, c: number) => (1 - t) ** 2 * a + 2 * (1 - t) * t * b + t ** 2 * c;
      return {
        x: along(from.x, over.x, end.x),
        y: along(from.y, over.y, end.y),
        frame: Math.floor(age / frameMs) % turnFrames,
      };
    });
  }
}
