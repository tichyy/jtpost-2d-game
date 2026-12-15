import type { Season } from './protocol';

export const seasonFadeMs = 3000;

export interface SeasonLayer {
  season: Season;
  alpha: number;
}

/**
 * Which season's scenery to draw, and how strongly, while one fades into the next.
 * The new season fades in under the old for the first half, then the old fades out
 * over it: no moment shows a mix of both at half strength over nothing.
 */
export class SeasonFade {
  private season?: Season;
  private from?: Season;
  private started = 0;

  /** The season the server says it is now; `instant` (joining, reconnecting) skips the fade. */
  set(season: Season, now: number, instant: boolean): void {
    if (season === this.season) return;
    if (instant || !this.season) {
      this.season = season;
      this.from = undefined;
      return;
    }
    // Changing again mid-fade: fade from whichever shows more now.
    this.from = this.from && this.progress(now) < 0.5 ? this.from : this.season;
    this.season = season;
    this.started = now;
  }

  /** The seasons to draw now, bottom first. */
  layers(now: number): SeasonLayer[] {
    if (!this.season) return [];
    if (this.from && this.progress(now) >= 1) this.from = undefined;
    if (!this.from) return [{ season: this.season, alpha: 1 }];
    const t = this.progress(now);
    return [
      { season: this.season, alpha: Math.min(1, 2 * t) },
      { season: this.from, alpha: Math.min(1, 2 - 2 * t) },
    ];
  }

  private progress(now: number): number {
    return Math.max(0, (now - this.started) / seasonFadeMs);
  }
}
