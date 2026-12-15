import type { Season } from './protocol';

export const seasonFadeMs = 3000;
const seasons: readonly Season[] = ['autumn', 'winter', 'spring', 'summer'];
const storageKey = 'letters-season';

/** This browser's lasting storage; even reaching for it can be refused. */
function browserStorage(): Storage | undefined {
  try { return globalThis.localStorage; } catch { return undefined; }
}

/**
 * The season this browser last saw, for a world shown before the server says which
 * it is (it usually has by then): autumn, the first, if it never saw one.
 */
export function rememberedSeason(storage: Pick<Storage, 'getItem'> | undefined = browserStorage()): Season {
  try {
    const season = storage?.getItem(storageKey) as Season | null | undefined;
    if (season && seasons.includes(season)) return season;
  } catch { /* Storage can be refused (private browsing): the first season, then. */ }
  return 'autumn';
}

export function rememberSeason(season: Season, storage: Pick<Storage, 'setItem'> | undefined = browserStorage()): void {
  try { storage?.setItem(storageKey, season); } catch { /* Not remembered: no harm. */ }
}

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

  /** The season it is, or will be once the fade ends; none until one is set. */
  get current(): Season | undefined {
    return this.season;
  }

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

  /** How much it is `season` now: 1 once it is, 0 when it isn't, and between the
   * two, evenly, while the fade turns one season into the next. */
  share(season: Season, now: number): number {
    this.layers(now);
    if (!this.from) return season === this.season ? 1 : 0;
    const t = Math.min(1, this.progress(now));
    if (season === this.season) return t;
    return season === this.from ? 1 - t : 0;
  }

  private progress(now: number): number {
    return Math.max(0, (now - this.started) / seasonFadeMs);
  }
}
