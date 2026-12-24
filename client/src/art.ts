import type { Season, Side, Stamp } from './protocol';
import postcardBack from '../../assets/ui/postcard1.png';
import postcardFront from '../../assets/ui/postcard2.png';
import postcardBlank from '../../assets/ui/postcard3.png';
import stamp1 from '../../assets/ui/stamp1.png';
import stamp2 from '../../assets/ui/stamp2.png';
import stamp3 from '../../assets/ui/stamp3.png';
import stamp5 from '../../assets/ui/stamp5.png';
import stamp7 from '../../assets/ui/stamp7.png';
import stampLocked from '../../assets/ui/stamp_locked.png';
import shopCard from '../../assets/ui/shop_card.png';
import handGrab from '../../assets/ui/hand_grab.png';
import handHover from '../../assets/ui/hand_hover.png';
import handPointer from '../../assets/ui/hand_pointer.png';
import autumnSky from '../../assets/background/bg_Autumn/Layers/Sky.png';
import autumnClouds from '../../assets/background/bg_Autumn/Layers/Clouds.png';
import autumnBushes from '../../assets/background/bg_Autumn/Layers/Bushes.png';
import autumnTrees from '../../assets/background/bg_Autumn/Layers/Trees.png';
import autumnTreesFar from '../../assets/background/bg_Autumn/Layers/TreesFar.png';
import autumnGround from '../../assets/background/bg_Autumn/Layers/Ground.png';
import winterSky from '../../assets/background/bg_winter/Layers/Sky.png';
import winterClouds from '../../assets/background/bg_winter/Layers/Clouds.png';
import winterBushes from '../../assets/background/bg_winter/Layers/Bushes.png';
import winterTrees from '../../assets/background/bg_winter/Layers/Trees.png';
import winterTreesFar from '../../assets/background/bg_winter/Layers/TreesFar.png';
import winterGround from '../../assets/background/bg_winter/Layers/Ground.png';
import springSky from '../../assets/background/bg_spring/Layers/Sky.png';
import springClouds from '../../assets/background/bg_spring/Layers/Clouds.png';
import springBushes from '../../assets/background/bg_spring/Layers/Bushes.png';
import springTrees from '../../assets/background/bg_spring/Layers/Trees.png';
import springTreesFar from '../../assets/background/bg_spring/Layers/TreesFar.png';
import springGround from '../../assets/background/bg_spring/Layers/Ground.png';
import summerSky from '../../assets/background/bg_summer/Layers/Sky.png';
import summerClouds from '../../assets/background/bg_summer/Layers/Clouds.png';
import summerBushes from '../../assets/background/bg_summer/Layers/Bushes.png';
import summerTrees from '../../assets/background/bg_summer/Layers/Trees.png';
import summerTreesFar from '../../assets/background/bg_summer/Layers/TreesFar.png';
import summerGround from '../../assets/background/bg_summer/Layers/Ground.png';
import duck from '../../assets/duck/DuckSpriteSheet.png';
import blueScarf from '../../assets/clothes/A/blue-scarf.png';
import aPyjamas from '../../assets/clothes/A/pyjamas.png';
import aLongRaincoat from '../../assets/clothes/A/long-raincoat.png';
import aPinaforeDress from '../../assets/clothes/A/pinafore-dress.png';
import aDungarees from '../../assets/clothes/A/dungarees.png';
import aSummerDress from '../../assets/clothes/A/summer-dress.png';
import aBackpack from '../../assets/clothes/A/backpack.png';
import bFlannelShirt from '../../assets/clothes/B/flannel-shirt.png';
import bNordicJumper from '../../assets/clothes/B/nordic-jumper.png';
import bPostmanUniform from '../../assets/clothes/B/postman-uniform.png';
import bBomberJacket from '../../assets/clothes/B/bomber-jacket.png';
import bWaistcoat from '../../assets/clothes/B/waistcoat.png';
import bBackpack from '../../assets/clothes/B/backpack.png';
import blueScarfAir from '../../assets/clothes/A/blue-scarf-air.png';
import aIcons from '../../assets/clothes/A/icons.png';
import bIcons from '../../assets/clothes/B/icons.png';
import font from '../../assets/font.ttf';

// Every asset the game uses is imported, never fetched by a fixed path: the build
// then holds only what is used, gives each file a content-hashed name that can be
// cached for good, and inlines files under 4 KB (most of the interface art), so
// they need no request at all. style.css imports the rest of the interface art.
/** `blank` is the photo side of a delivered postcard sent without a photo. */
export const postcardArt = { back: postcardBack, front: postcardFront, blank: postcardBlank };
export const stampArt: Record<Stamp, string> = { 1: stamp1, 2: stamp2, 3: stamp3, 5: stamp5, 7: stamp7 };
/** Shown for every stamp not earned yet: it gives nothing away. */
export const lockedStampArt = stampLocked;
/** The clothes cart's paper card (its buttons are in style.css). */
export const shopArt = shopCard;
/** Clothes by player and piece (clothes.json), and the backpack to go over them: strips
 * of the player's 19 frames, 64x64 each, drawn over the bare player (clothes.ts). */
export const clothesArt: Record<Side, Record<string, string>> = {
  left: { 'blue-scarf': blueScarf, 'pyjamas': aPyjamas, 'long-raincoat': aLongRaincoat, 'pinafore-dress': aPinaforeDress, 'dungarees': aDungarees, 'summer-dress': aSummerDress, 'backpack': aBackpack },
  right: { 'blue-scarf': blueScarf, 'flannel-shirt': bFlannelShirt, 'nordic-jumper': bNordicJumper, 'postman-uniform': bPostmanUniform, 'bomber-jacket': bBomberJacket, 'waistcoat': bWaistcoat, 'backpack': bBackpack },
};
/** Each scarf in the air, the same one for both players: a strip of its drawings (scarf-tail.ts). */
export const scarfAirArt: Record<string, string> = { 'blue-scarf': blueScarfAir };
/** The shop's picture of each piece by itself, side by side in clothes.json's order. */
export const clothesIcons: Record<Side, string> = { left: aIcons, right: bIcons };
export const cursorArt = { pointer: handPointer, hover: handHover, grab: handGrab };
/**
 * Each season's scenery, in layers from the back. All of it is small enough to inline.
 * TreesFar is Trees shaded darker (scripts/shade_trees.py) for the background, so
 * the foreground trees cut from Trees stand out in front of it.
 */
export type SceneryLayer = 'Sky' | 'Clouds' | 'Bushes' | 'TreesFar' | 'Trees' | 'Ground';
export const seasonArt: Record<Season, Record<SceneryLayer, string>> = {
  autumn: { Sky: autumnSky, Clouds: autumnClouds, Bushes: autumnBushes, TreesFar: autumnTreesFar, Trees: autumnTrees, Ground: autumnGround },
  winter: { Sky: winterSky, Clouds: winterClouds, Bushes: winterBushes, TreesFar: winterTreesFar, Trees: winterTrees, Ground: winterGround },
  spring: { Sky: springSky, Clouds: springClouds, Bushes: springBushes, TreesFar: springTreesFar, Trees: springTrees, Ground: springGround },
  summer: { Sky: summerSky, Clouds: summerClouds, Bushes: summerBushes, TreesFar: summerTreesFar, Trees: summerTrees, Ground: summerGround },
};
/** 22 frames of 32x32: sitting (0-12), taking off (13-16), flying (17-21). */
export const duckArt = duck;
export const fontUrl = font;

const decoded: HTMLImageElement[] = [];

/**
 * Decode the interface art before the game starts, so an <img> showing it never
 * paints a blank frame first. The images are kept so the browser keeps them decoded.
 */
export async function preloadArt(): Promise<void> {
  const urls = [...Object.values(postcardArt), ...Object.values(stampArt), lockedStampArt, shopArt, ...Object.values(clothesIcons), ...Object.values(cursorArt)];
  await Promise.all(urls.map(async url => {
    const image = new Image();
    image.src = url;
    decoded.push(image);
    // A failed decode only costs that image's fade-in; it must not stop the game.
    await image.decode().catch(() => {});
  }));
}
