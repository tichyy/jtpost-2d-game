import type { Player, Side } from './protocol';

/** Tells from the server's states, one by one, which players just earned a stamp. */
export class StampFeed {
  private had = new Map<Side, number>();

  /** `fresh`: a new connection's first state, which only sets where we stand. */
  observe<P extends Pick<Player, 'side' | 'stamps'>>(players: P[], fresh: boolean): P[] {
    return players.filter(({ side, stamps }) => {
      const had = this.had.get(side) ?? stamps.length;
      this.had.set(side, stamps.length);
      return !fresh && stamps.length > had;
    });
  }
}
