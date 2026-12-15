import Phaser from 'phaser';
import type { Duck } from './protocol';
import { StepPlayback } from './step-playback';
import { snapToGrid } from './pixel-grid';
import { duckArt } from './art';

// In front of the foreground trees (6) it sits on, behind the grass (8) and the toy.
const duckDepth = 6.5;
// Its feet stand on row 23 of its 32-pixel frames.
const duckOrigin = { x: 0.5, y: 24 / 32 };
// Sitting, it breathes (frames 0 to 3, at the characters' idle pace) and now and
// then pecks at the leaves (8 to 12), this many milliseconds apart. Now and then it
// waddles a step or two along the treetop (4 to 7; server/duck.py, WALK_SPEED).
const peckEvery = [4000, 10000] as const;
// It crouches (13, 14) to spring off (15), over the 0.25 s the server gives
// it (server/duck.py, TAKEOFF), and lands the same way backwards (LAND).
const crouchFrames = [13, 14];
const launchFrame = 15;
// Flying, it flaps (17 to 21); it flaps harder climbing, and glides on still wings
// (19) coming down faster than this, in world units a second, until it levels out.
const glideFrame = 19;
const glideFrom = 60;
const flapFrom = 15;

/** The duck the server simulates (server/duck.py), played back like the dog. */
export class DuckView {
  private sprite!: Phaser.GameObjects.Sprite;
  private playback = new StepPlayback<Duck>(['x', 'y']);
  private pose?: Duck['pose'];
  private nextPeck = 0;
  private lastY?: number;
  private gliding = false;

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
    anims.create({ key: 'duck-sit', frames: frames([0, 1, 2, 3]), frameRate: 4, repeat: -1 });
    anims.create({ key: 'duck-walk', frames: frames([4, 5, 6, 7]), frameRate: 8, repeat: -1 });
    anims.create({ key: 'duck-peck', frames: frames([8, 9, 10, 11, 10, 11, 12]), frameRate: 8 });
    anims.create({ key: 'duck-takeoff', frames: frames([...crouchFrames, launchFrame]), frameRate: 12 });
    anims.create({ key: 'duck-land', frames: frames([launchFrame, ...[...crouchFrames].reverse()]), frameRate: 12 });
    anims.create({ key: 'duck-fly', frames: frames([17, 18, 19, 20, 21]), frameRate: 12, repeat: -1 });
    // Hidden until the server says where it is.
    this.sprite = this.scene.add.sprite(0, this.groundY, 'duck', 0)
      .setOrigin(duckOrigin.x, duckOrigin.y).setScale(2).setDepth(duckDepth).setVisible(false);
    this.sprite.on(Phaser.Animations.Events.ANIMATION_COMPLETE_KEY + 'duck-peck', () => this.sprite.play('duck-sit'));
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
    // How fast it comes down (negative: climbs), in world units a second.
    const sinking = this.lastY === undefined || !delta ? 0 : (y - this.lastY) / delta * 1000;
    this.lastY = y;
    if (pose !== this.pose) {
      this.pose = pose;
      this.gliding = false;
      this.sprite.anims.timeScale = 1;
      if (pose === 'sit') {
        this.sprite.play('duck-sit');
        this.nextPeck = now + Phaser.Math.Between(...peckEvery);
      } else if (pose === 'away') {
        this.sprite.anims.stop();
      } else if (pose !== 'fly') {
        // Flying, it flaps once it has sprung off: see flap().
        this.sprite.play(`duck-${pose}`);
      }
    }
    if (pose === 'sit' && now >= this.nextPeck) {
      this.sprite.play('duck-peck');
      this.nextPeck = now + Phaser.Math.Between(...peckEvery);
    }
    if (pose === 'fly') this.flap(sinking);
  }

  /** Flap, harder climbing; glide coming down, until it levels out again. */
  private flap(sinking: number): void {
    if (!this.gliding && sinking > glideFrom) {
      this.gliding = true;
      this.sprite.anims.stop();
      this.sprite.setFrame(glideFrame);
    } else if (this.gliding && sinking < flapFrom) {
      this.gliding = false;
    }
    if (this.gliding) return;
    const playing = this.sprite.anims.isPlaying ? this.sprite.anims.currentAnim?.key : undefined;
    // Springing off: the launch frame shows first.
    if (playing === 'duck-takeoff') return;
    if (playing !== 'duck-fly') this.sprite.play('duck-fly');
    this.sprite.anims.timeScale = Phaser.Math.Clamp(1 - sinking / 200, 0.8, 1.5);
  }
}
