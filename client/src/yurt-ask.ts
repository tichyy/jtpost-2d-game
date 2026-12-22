import Phaser from 'phaser';
import type { Side, Yurt } from './protocol';
import { artPixels, paintBubble, tipInset } from './bubble-art';

type Ask = NonNullable<Yurt['ask']>;

const sides: Side[] = ['left', 'right'];
// A player's head in their first idle frame, and the coin in its first, in art pixels.
const head = { x: 23, y: 13, width: 18, height: 17 };
const coin = { x: 1, y: 2, width: 14, height: 13 };
// Around what the bubble holds, in its own art pixels; between those things, in the font's.
const padding = { x: 5, y: 3 };
const gap = 3;
const textColour = '#222';
const waitingAlpha = 0.3;
const fadeMs = 250;
// Kept this far inside the top of the screen, in CSS pixels.
const edge = 16;

/**
 * The price of the yurt's next step, in a bubble like the chat's while a player asks
 * for it: the price each pays, and each player's head, faded until they ask too and
 * can pay. Its text is the chat's size, and the coin and heads are in the font's pixels,
 * as tall as a line of it. Unlike the chat's it is drawn in the world, so the players
 * stand in front of it.
 */
export class YurtAsk extends Phaser.GameObjects.Extern {
  private bubble = document.createElement('canvas');
  // From the bubble's side to its tail's tip, in device pixels.
  private tip = 0;
  private ask?: Ask;
  // What is painted now, so nothing is painted again for the same.
  private painted = '';
  private shown = 0;

  /** Both asked and the step is built: light both heads while the bubble fades out. */
  agreed(): void {
    if (this.ask) this.ask = { ...this.ask, left: 'ready', right: 'ready' };
  }

  /** Each frame: show `ask`, or fade out without one; its tail points at `x`, `y`. */
  show(ask: Ask | null, x: number, y: number, delta: number): void {
    if (ask) this.ask = ask;
    this.shown = Phaser.Math.Clamp(this.shown + (ask ? delta : -delta) / fadeMs, 0, 1);
    this.setPosition(x, y).setVisible(this.shown > 0);
    if (this.shown && this.ask) this.paint(this.ask);
  }

  renderCanvas(renderer: Phaser.Renderer.Canvas.CanvasRenderer): void {
    const camera = this.scene.cameras.main;
    const left = Math.round((this.x - camera.scrollX) * camera.zoom - this.tip);
    const top = Math.round((this.y - camera.scrollY) * camera.zoom - this.bubble.height);
    const context = renderer.currentContext;
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = this.shown;
    context.globalCompositeOperation = 'source-over';
    context.drawImage(this.bubble, left, Math.max(top, Math.round(edge * devicePixelRatio)));
    context.restore();
  }

  private paint(ask: Ask): void {
    const style = getComputedStyle(document.documentElement);
    const devicePixels = (name: string) => Math.max(1, Math.round(parseFloat(style.getPropertyValue(name)) * devicePixelRatio));
    // Art pixels and the font's, whole numbers of device pixels (viewport.ts).
    const unit = devicePixels('--art-pixel'), fontPixel = devicePixels('--font-pixel');
    const key = [ask.price, ask.left, ask.right, unit, fontPixel].join(':');
    if (key === this.painted) return;
    this.painted = key;

    const context = this.bubble.getContext('2d')!;
    const font = `${16 * fontPixel}px GameFont`;
    const price = String(ask.price);
    context.font = font;
    const textWidth = Math.ceil(context.measureText(price).width);
    const inside = textWidth + (3 * gap + coin.width + 2 * head.width) * fontPixel;
    const width = artPixels(inside + unit - 1, unit) * unit + 2 * padding.x * unit;
    const height = artPixels(head.height * fontPixel + unit - 1, unit) * unit + 2 * padding.y * unit;
    // Sizing the canvas resets its context: the font is set again after.
    paintBubble(this.bubble, width, height, unit, 'left');
    this.tip = tipInset(artPixels(width, unit)) * unit;

    const middle = height / 2;
    let x = Math.round((width - inside) / 2);
    context.font = font;
    context.fillStyle = textColour;
    // By the digits themselves, not their line, which has room below for letters' tails.
    const { actualBoundingBoxAscent: above, actualBoundingBoxDescent: below } = context.measureText(price);
    context.fillText(price, x, Math.round(middle + (above - below) / 2));
    x += textWidth + gap * fontPixel;

    const draw = (image: CanvasImageSource, from: { x: number; y: number; width: number; height: number }) => {
      const drawnWidth = from.width * fontPixel, drawnHeight = from.height * fontPixel;
      context.drawImage(image, from.x, from.y, from.width, from.height,
        x, Math.round(middle - drawnHeight / 2), drawnWidth, drawnHeight);
      x += drawnWidth + gap * fontPixel;
    };
    draw(this.scene.textures.get('coin').getSourceImage() as HTMLImageElement, coin);
    for (const side of sides) {
      const { source, cutX, cutY } = this.scene.textures.getFrame('sprites', `${side}-false-1`);
      context.globalAlpha = ask[side] === 'ready' ? 1 : waitingAlpha;
      draw(source.image as CanvasImageSource, { ...head, x: cutX + head.x, y: cutY + head.y });
    }
    context.globalAlpha = 1;
  }
}
