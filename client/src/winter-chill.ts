/*
 * Winter's cold on everything that isn't scenery: the players, the dog, the duck,
 * the toy, the houses and the mailboxes. The scenery has its own winter art; these
 * share one set of art all year, so in winter it is redrawn colder: a little
 * greyer, and cooler, the reds pulled down and the blues lifted.
 *
 * Phaser's Canvas renderer can't tint, so the textures' images are swapped for
 * canvases that show the art as cold as the season is, moving with the season's
 * fade (season-fade.ts, share).
 */

/** How much of its colour it loses to grey, and the cold it takes on: a multiplier
 * and a lift for red, green and blue. */
const greying = 0.18;
const cool = [0.9, 0.97, 1.05] as const;
const lift = [0, 2, 8] as const;

/** Make RGBA pixels as cold as winter, in place. Clear pixels stay clear. */
export function chill(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const grey = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    for (let c = 0; c < 3; c++) {
      const muted = data[i + c] + (grey - data[i + c]) * greying;
      data[i + c] = muted * cool[c] + lift[c];
    }
  }
}

/** A texture's image, as Phaser's TextureSource holds it: what the renderer draws. */
interface Source {
  image: unknown;
  width: number;
  height: number;
}

/** Changes smaller than this aren't redrawn: the fade still looks smooth. */
const step = 1 / 32;

export class WinterChill {
  private art = new Map<Source, { original: HTMLCanvasElement; cold: HTMLCanvasElement; shown: CanvasRenderingContext2D }>();
  private amount = 0;

  /** Takes over `sources`' images, showing them as they are until `set`. */
  constructor(sources: Source[]) {
    for (const source of sources) this.add(source);
  }

  /** Take over one more, or one whose art has been redrawn, as `image`: it shows as
   * cold as the rest already are. */
  add(source: Source, image = source.image as CanvasImageSource): void {
    const canvas = (image: CanvasImageSource) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: source.width, height: source.height });
      canvas.getContext('2d')!.drawImage(image, 0, 0);
      return canvas;
    };
    const original = canvas(image);
    const cold = canvas(original);
    const context = cold.getContext('2d')!;
    const pixels = context.getImageData(0, 0, cold.width, cold.height);
    chill(pixels.data);
    context.putImageData(pixels, 0, 0);
    const shown = canvas(original);
    source.image = shown;
    this.art.set(source, { original, cold, shown: shown.getContext('2d')! });
    this.show();
  }

  /** How cold to show them: 0 as drawn, 1 deep winter. */
  set(amount: number): void {
    const target = amount >= 1 ? 1 : amount <= 0 ? 0 : Math.round(amount / step) * step;
    if (target === this.amount) return;
    this.amount = target;
    this.show();
  }

  private show(): void {
    for (const { original, cold, shown } of this.art.values()) {
      shown.clearRect(0, 0, original.width, original.height);
      shown.globalAlpha = 1;
      shown.drawImage(original, 0, 0);
      shown.globalAlpha = this.amount;
      shown.drawImage(cold, 0, 0);
    }
  }
}
