import type Phaser from 'phaser';
import type { Side } from './protocol';
import { drawPlayer, playerFrames, playerFrameSize } from './clothes';
import { scarfAirArt } from './art';
import { ScarfTail, tailDrawings } from './scarf-tail';
import type { WinterChill } from './winter-chill';

// The player's frames in a jump. They repeat in it while a scarf's tail swings on, so
// each is drawn with every drawing of the tail.
const airFrames = [12, 13, 14, 15, 16];

/** One picture in a player's texture. */
interface Cell { carrying: boolean; frame: number; tail?: number }

const cells: Cell[] = [false, true].flatMap(carrying => Array.from({ length: playerFrames }, (_, i) => ({ carrying, frame: i + 1 })));
const scarfCells: Cell[] = [...cells, ...[false, true].flatMap(carrying =>
  airFrames.flatMap(frame => Array.from({ length: tailDrawings }, (_, tail) => ({ carrying, frame, tail }))))];

/**
 * The players in the clothes they wear. Each gets a texture of their own, with every
 * frame (without and with the backpack) drawn dressed: one picture, so a player who is
 * away still fades as one, and winter chills it like the rest.
 */
export class DressedPlayers {
  private drawn = new Map<string, string>();
  private tails: Record<Side, ScarfTail> = { left: new ScarfTail(), right: new ScarfTail() };

  private scene: Phaser.Scene;
  private winter: WinterChill;

  constructor(scene: Phaser.Scene, winter: WinterChill) {
    this.scene = scene;
    this.winter = winter;
  }

  /** Show `sprite`, whose animation plays the bare frames, in what the player wears,
   * rising or falling at `vy`. Each frame, after its animation. */
  dress(sprite: Phaser.GameObjects.Sprite, side: Side, wearing: string | null, vy: number): void {
    const bare = sprite.anims.currentFrame?.textureFrame;
    if (bare === undefined) return;
    const scarf = !!wearing && wearing in scarfAirArt;
    const texture = wearing ? this.texture(side, wearing, scarf) : 'sprites';
    const inAir = airFrames.includes(Number(String(bare).split('-').at(-1)));
    const tail = this.tails[side].show(bare, vy);
    const frame = scarf && inAir ? `${bare}-tail-${tail}` : bare;
    if (sprite.texture.key !== texture || sprite.frame.name !== frame) sprite.setTexture(texture, frame);
  }

  private texture(side: Side, wearing: string, scarf: boolean): string {
    // Two sizes, with and without a scarf: a texture keeps its own.
    const key = `dressed-${side}${scarf ? '-scarf' : ''}`;
    if (this.drawn.get(key) === wearing) return key;
    const size = playerFrameSize;
    const all = (scarf ? scarfCells : cells).map((cell, i) => (
      { ...cell, x: i % playerFrames * size, y: Math.floor(i / playerFrames) * size }));
    const canvas = Object.assign(document.createElement('canvas'), { width: playerFrames * size, height: all.at(-1)!.y + size });
    const context = canvas.getContext('2d')!;
    for (const { carrying, frame, tail, x, y } of all) drawPlayer(context, side, carrying, frame, wearing, x, y, tail);
    if (this.drawn.has(key)) {
      this.winter.add(this.scene.textures.get(key).source[0], canvas);
    } else {
      const texture = this.scene.textures.addCanvas(key, canvas)!;
      for (const { carrying, frame, tail, x, y } of all) {
        texture.add(`${side}-${carrying}-${frame}${tail === undefined ? '' : `-tail-${tail}`}`, 0, x, y, size, size);
      }
      this.winter.add(texture.source[0]);
    }
    this.drawn.set(key, wearing);
    return key;
  }
}
