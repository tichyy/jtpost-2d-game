import type Phaser from 'phaser';
import world from '../../world.json';

// The middle of the shopkeeper's head and the counter's height over the ground, in
// world units: the cart's art is 84x64, theirs 17x26 from (34, 17) in it.
const keeperOffset = 1;
const keeperLift = 42;
const keeperX = world.clothesCart.x + keeperOffset;
// Someone this close is right in front: they keep looking the way they were.
const inFront = 12;

/** Which way the shopkeeper looks, to the closest of the players at `xs`: 1 is right. */
export function keeperFacing(xs: number[], facing: 1 | -1): 1 | -1 {
  if (!xs.length) return facing;
  const away = xs.map(x => x - keeperX).reduce((a, b) => Math.abs(b) < Math.abs(a) ? b : a);
  if (Math.abs(away) <= inFront) return facing;
  return away > 0 ? 1 : -1;
}

/** The cart that will sell clothes, and its shopkeeper or its closed sign. Only to look at so far. */
export class ClothesCart {
  private keeper?: Phaser.GameObjects.Sprite;
  private sign?: Phaser.GameObjects.Image;
  private open = false;
  private facing: 1 | -1 = 1;

  private scene: Phaser.Scene;
  private groundY: number;

  constructor(scene: Phaser.Scene, groundY: number) {
    this.scene = scene;
    this.groundY = groundY;
  }

  create(): void {
    // The shopkeeper, or the sign, is inside: between the clothes behind and the counter.
    this.addCart('back');
    this.sign = this.addCart('closed');
    this.keeper = this.createKeeper();
    this.addCart('front');
    // The server may have said already, while the art was loading.
    this.setOpen(this.open);
  }

  /** Open, the shopkeeper is there; until then, the closed sign is. */
  setOpen(open: boolean): void {
    this.open = open;
    this.keeper?.setVisible(open);
    this.sign?.setVisible(!open);
  }

  private createKeeper(): Phaser.GameObjects.Sprite {
    // Breathing like the players, 750 ms a breath, with a blink every third.
    this.scene.anims.create({
      key: 'keeper-idle', frames: [1, 2, 1, 1, 2, 1, 3, 2, 1].map(i => ({ key: 'sprites', frame: `keeper-${i}` })),
      frameRate: 4, repeat: -1,
    });
    return this.scene.add.sprite(keeperX, this.groundY - keeperLift, 'sprites', 'keeper-1')
      .setOrigin(0.5, 1).setScale(2).play('keeper-idle');
  }

  private addCart(part: 'back' | 'closed' | 'front'): Phaser.GameObjects.Image {
    return this.scene.add.image(world.clothesCart.x, this.groundY, 'sprites', `clothes-cart-${part}`).setOrigin(0.5, 1).setScale(2);
  }

  /** The shopkeeper looks at the closest of the players, drawn at `xs`. */
  lookAt(xs: number[]): void {
    this.facing = keeperFacing(xs, this.facing);
    this.keeper?.setFlipX(this.facing === -1);
  }
}
