/**
 * The tintili counter's number (ui.ts). A change shows beside the number first,
 * "12 +1", and only then joins it: the number shown lags the server's until it settles.
 */
export class CoinTally {
  /** The number on screen. */
  shown = 0;
  /** What the server says you have. */
  target = 0;

  /**
   * The server's count, from each state. `fresh`: a new connection's first state,
   * which only sets where we stand. True if a change is now waiting to settle.
   */
  update(amount: number, fresh: boolean): boolean {
    if (fresh) this.shown = amount;
    if (amount === this.target && !fresh) return false;
    this.target = amount;
    return this.change !== 0;
  }

  /** Gained (positive) or spent (negative) since the number last settled. */
  get change(): number {
    return this.target - this.shown;
  }

  settle(): void {
    this.shown = this.target;
  }
}

/** A change as it reads beside the number. */
export function changeText(change: number): string {
  return change > 0 ? `+${change}` : `-${-change}`;
}
