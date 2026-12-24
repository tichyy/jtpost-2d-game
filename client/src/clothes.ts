import type { Side } from './protocol';
import { clothesArt, scarfAirArt } from './art';
import clothes from '../../clothes.json';
import spritesImage from '../../assets/sprites/sprites.png';
import spritesData from '../../assets/sprites/sprites.json';

/** A piece of clothing the cart sells (clothes.json, shared with the server). */
export interface Piece {
  item: string;
  price: number;
}

/** What the cart sells each player, in the order it shows them. */
export const clothesFor = clothes as Record<Side, Piece[]>;

export const playerFrames = 19;
export const playerFrameSize = 64;

/** The strips drawn over a player, from the first: the backpack goes over clothes, but
 * under a scarf. */
export function layers(carrying: boolean, wearing: string | null): string[] {
  const pack = carrying ? ['backpack'] : [];
  if (!wearing) return pack;
  return wearing in scarfAirArt ? [...pack, wearing] : [wearing, ...pack];
}

const images = new Map<string, HTMLImageElement>();

/** Load the players' and clothes' art. A piece that can't load is only not drawn. */
export async function loadClothes(): Promise<void> {
  const urls = [spritesImage, ...Object.values(clothesArt).flatMap(art => Object.values(art)), ...Object.values(scarfAirArt)];
  await Promise.all(urls.map(async url => {
    const image = new Image();
    image.src = url;
    await image.decode().then(() => images.set(url, image)).catch(() => {});
  }));
}

// A scarf in the air is drawn for the neck of most frames; in this one it is lower.
const lowNeck: Partial<Record<number, number>> = { 12: 1 };

/** Draw a player in what they wear: one of their 19 frames, at `x`, `y`. `tail`: a scarf
 * as in the air instead, the one of its drawings `tail` says (scarf-tail.ts). */
export function drawPlayer(context: CanvasRenderingContext2D, side: Side, carrying: boolean, frame: number, wearing: string | null, x: number, y: number, tail?: number): void {
  const size = playerFrameSize;
  const body = images.get(spritesImage);
  const name = `${side}-${carrying}-${frame}` as keyof typeof spritesData.frames;
  const at = spritesData.frames[name].frame;
  if (body) context.drawImage(body, at.x, at.y, size, size, x, y, size, size);
  for (const layer of layers(carrying, wearing)) {
    const air = tail === undefined ? undefined : images.get(scarfAirArt[layer]);
    const strip = images.get(clothesArt[side][layer]);
    if (air) context.drawImage(air, tail! * size, 0, size, size, x, y + (lowNeck[frame] ?? 0), size, size);
    else if (strip) context.drawImage(strip, (frame - 1) * size, 0, size, size, x, y, size, size);
  }
}
