import Phaser from 'phaser';
import world from '../../world.json';
import coinUrl from '../../assets/ui/coin.png';
import { CoinFlight, type Point } from './coin-flight';
import { snapToGrid } from './pixel-grid';
import type { Side, Yurt } from './protocol';
import { YurtAsk } from './yurt-ask';

// Behind the players (5), like the houses, and its dust just over it.
const dustDepth = 0.1;
// The dust's lowest puffs lie on row 100 of its 104-pixel frames: on the ground.
const dustOrigin = { x: 0.5, y: 100 / 104 };
// How tall the yurt is after each step, in art pixels; from the last of these on, its
// full height. The price shows just over it, behind the players: this many
// world units, and more while it is lower than they are, or they would hide the price.
const heights = [20, 11, 19, 29, 43, 74];
const askGap = 6;
const lowAskGap = 16;
const playerHeight = 68;
const askDepth = 0.2;
// Collected coins come out of the middle of the door, from the yurt's middle on the
// ground, and fly in front of the players, behind the foreground trees (6).
const door = { x: 36, y: -32 };
const coinDepth = 5.5;

/** The yurt the players build together (server/yurt.py), and its next step's price. */
export class YurtView {
  private yurt!: Phaser.GameObjects.Image;
  private dust!: Phaser.GameObjects.Sprite;
  private ask!: YurtAsk;
  private latest?: Yurt;
  // The step the price is for: kept while it fades out, though that is built by then.
  private askedStep = 0;
  private flight = new CoinFlight();
  private coins: Phaser.GameObjects.Image[] = [];

  private scene: Phaser.Scene;
  private groundY: number;

  constructor(scene: Phaser.Scene, groundY: number) {
    this.scene = scene;
    this.groundY = groundY;
  }

  preload(): void {
    this.scene.load.spritesheet('coin', coinUrl, { frameWidth: 16, frameHeight: 16 });
  }

  create(): void {
    this.scene.anims.create({
      key: 'yurt-upgrade', frames: Array.from({ length: 6 }, (_, i) => ({ key: 'sprites', frame: `yurt-upgrade-${i + 1}` })),
      frameRate: 12, hideOnComplete: true,
    });
    // Hidden until the server says how far it is built, which may be already.
    this.yurt = this.scene.add.image(world.yurt.x, this.groundY, 'sprites', 'yurt-1')
      .setOrigin(0.5, 1).setScale(2).setVisible(false);
    this.dust = this.scene.add.sprite(world.yurt.x, this.groundY, 'sprites', 'yurt-upgrade-1')
      .setOrigin(dustOrigin.x, dustOrigin.y).setScale(2).setDepth(dustDepth).setVisible(false);
    this.ask = this.scene.add.existing(new YurtAsk(this.scene)).setDepth(askDepth);
    if (this.latest) this.show(this.latest);
  }

  /** `fresh`: a new connection's first state, which only sets how far it is built. */
  record(yurt: Yurt, fresh: boolean): void {
    if (!fresh && this.latest) {
      for (const side of ['left', 'right'] as const) {
        this.flight.start(side, yurt.taken[side] - this.latest.taken[side]);
      }
    }
    const built = !fresh && !!this.latest && yurt.step > this.latest.step;
    this.latest = yurt;
    // The welcome can come while the art is still loading: create() shows it then.
    if (!this.yurt) return;
    this.show(yurt);
    if (!built) return;
    this.dust.setVisible(true).play('yurt-upgrade');
    this.ask.agreed();
  }

  private show({ step }: Yurt): void {
    this.yurt.setFrame(`yurt-${step + 1}`).setVisible(true);
  }

  /** `player`: where a player is drawn, for collected coins to fly to. */
  render(delta: number, player: (side: Side) => Point): void {
    const ask = this.latest?.ask ?? null;
    if (ask) this.askedStep = this.latest!.step;
    const height = 2 * heights[Math.min(this.askedStep, heights.length - 1)];
    this.ask.show(ask, world.yurt.x, this.groundY - height - (height < playerHeight ? lowAskGap : askGap), delta);
    this.renderCoins(delta, player);
  }

  private renderCoins(delta: number, player: (side: Side) => Point): void {
    this.flight.advance(delta);
    const flying = this.flight.drawn({ x: world.yurt.x + door.x, y: this.groundY + door.y }, player);
    while (this.coins.length < flying.length) {
      this.coins.push(this.scene.add.image(0, 0, 'coin').setScale(2).setDepth(coinDepth));
    }
    const { zoom } = this.scene.cameras.main;
    this.coins.forEach((image, i) => {
      const coin = flying[i];
      image.setVisible(!!coin);
      if (coin) image.setFrame(coin.frame).setPosition(snapToGrid(coin.x, zoom), snapToGrid(coin.y, zoom));
    });
  }
}
