import Phaser from 'phaser';
import type { Duck } from './protocol';
import { StepPlayback } from './step-playback';
import { snapToGrid } from './pixel-grid';
import { duckArt } from './art';

// In front of the foreground trees (6) it sits on, behind the grass (8) and the toy.
const duckDepth = 6.5;
// Its feet stand on row 23 of its 32-pixel frames.
const duckOrigin = { x: 0.5, y: 24 / 32 };
// Sitting, it now and then shuffles and preens (frames 0 to 12, once through),
// this many milliseconds apart; in between it sits still on frame 0.
const idleEvery = [3000, 9000] as const;
// Frames 13 to 16 take off, played backward to land, over the 0.4 s the server
// gives either (server/duck.py, TAKEOFF); 17 to 21 flap.
const takeoffFrames = [13, 14, 15, 16];

/** The duck the server simulates (server/duck.py), played back like the dog. */
export class DuckView {
  private sprite!: Phaser.GameObjects.Sprite;
  private playback = new StepPlayback<Duck>(['x', 'y']);
  private pose?: Duck['pose'];
  private nextIdle = 0;

  private scene: Phaser.Scene;
  private groundY: number;

  constructor(scene: Phaser.Scene, groundY: number) {
    this.scene = scene;
    this.groundY = groundY;
  }

  preload(): void {
    this.scene.load.spritesheet('duck', duckArt, { frameWidth: 32, frameHeight: 32 });
  }

  create(): void {
    const anims = this.scene.anims;
    const frames = (numbers: number[]) => numbers.map(frame => ({ key: 'duck', frame }));
    anims.create({ key: 'duck-idle', frames: frames(Array.from({ length: 13 }, (_, i) => i)), frameRate: 8 });
    anims.create({ key: 'duck-takeoff', frames: frames(takeoffFrames), frameRate: 10 });
    anims.create({ key: 'duck-land', frames: frames([...takeoffFrames].reverse()), frameRate: 10 });
    anims.create({ key: 'duck-fly', frames: frames([17, 18, 19, 20, 21]), frameRate: 12, repeat: -1 });
    // Hidden until the server says where it is.
    this.sprite = this.scene.add.sprite(0, this.groundY, 'duck', 0)
      .setOrigin(duckOrigin.x, duckOrigin.y).setScale(2).setDepth(duckDepth).setVisible(false);
    this.sprite.on(Phaser.Animations.Events.ANIMATION_COMPLETE_KEY + 'duck-idle', () => this.sprite.setFrame(0));
  }

  record(duck: Duck, reset: boolean): void {
    this.playback.push(duck, reset);
  }

  render(delta: number, now: number): void {
    if (!this.playback.ready) return;
    const { x, y, pose, flipX } = this.playback.advance(Math.min(delta, 100));
    const zoom = this.scene.cameras.main.zoom;
    this.sprite.setVisible(pose !== 'away').setFlipX(flipX)
      .setPosition(snapToGrid(x, zoom), snapToGrid(this.groundY + y, zoom));
    if (pose !== this.pose) {
      this.pose = pose;
      if (pose === 'sit') {
        this.sprite.anims.stop();
        this.sprite.setFrame(0);
        this.nextIdle = now + Phaser.Math.Between(...idleEvery);
      } else if (pose === 'away') {
        this.sprite.anims.stop();
      } else {
        this.sprite.play(`duck-${pose}`);
      }
    }
    if (pose === 'sit' && now >= this.nextIdle) {
      this.sprite.play('duck-idle');
      this.nextIdle = now + Phaser.Math.Between(...idleEvery);
    }
  }
}
