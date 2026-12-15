import type { Season, Stamp } from './protocol';
import postcardBack from '../../assets/ui/postcard1.png';
import postcardFront from '../../assets/ui/postcard2.png';
import postcardBlank from '../../assets/ui/postcard3.png';
import stamp1 from '../../assets/ui/stamp1.png';
import stamp2 from '../../assets/ui/stamp2.png';
import stamp3 from '../../assets/ui/stamp3.png';
import handGrab from '../../assets/ui/hand_grab.png';
import handHover from '../../assets/ui/hand_hover.png';
import handPointer from '../../assets/ui/hand_pointer.png';
import autumnSky from '../../assets/background/bg_Autumn/Layers/Sky.png';
import autumnClouds from '../../assets/background/bg_Autumn/Layers/Clouds.png';
import autumnBushes from '../../assets/background/bg_Autumn/Layers/Bushes.png';
import autumnTrees from '../../assets/background/bg_Autumn/Layers/Trees.png';
import autumnGround from '../../assets/background/bg_Autumn/Layers/Ground.png';
import winterSky from '../../assets/background/bg_winter/Layers/Sky.png';
import winterClouds from '../../assets/background/bg_winter/Layers/Clouds.png';
import winterBushes from '../../assets/background/bg_winter/Layers/Bushes.png';
import winterTrees from '../../assets/background/bg_winter/Layers/Trees.png';
import winterGround from '../../assets/background/bg_winter/Layers/Ground.png';
import springSky from '../../assets/background/bg_spring/Layers/Sky.png';
import springClouds from '../../assets/background/bg_spring/Layers/Clouds.png';
import springBushes from '../../assets/background/bg_spring/Layers/Bushes.png';
import springTrees from '../../assets/background/bg_spring/Layers/Trees.png';
import springGround from '../../assets/background/bg_spring/Layers/Ground.png';
import summerSky from '../../assets/background/bg_summer/Layers/Sky.png';
import summerClouds from '../../assets/background/bg_summer/Layers/Clouds.png';
import summerBushes from '../../assets/background/bg_summer/Layers/Bushes.png';
import summerTrees from '../../assets/background/bg_summer/Layers/Trees.png';
import summerGround from '../../assets/background/bg_summer/Layers/Ground.png';
import duck from '../../assets/duck/DuckSpriteSheet.png';
import font from '../../assets/font.ttf';

// Every asset the game uses is imported, never fetched by a fixed path: the build
// then holds only what is used, gives each file a content-hashed name that can be
// cached for good, and inlines files under 4 KB (most of the interface art), so
// they need no request at all. style.css imports the rest of the interface art.
/** `blank` is the photo side of a delivered postcard sent without a photo. */
export const postcardArt = { back: postcardBack, front: postcardFront, blank: postcardBlank };
export const stampArt: Record<Stamp, string> = { 1: stamp1, 2: stamp2, 3: stamp3 };
export const cursorArt = { pointer: handPointer, hover: handHover, grab: handGrab };
/** Each season's scenery, in layers from the back. All of it is small enough to inline. */
export type SceneryLayer = 'Sky' | 'Clouds' | 'Bushes' | 'Trees' | 'Ground';
export const seasonArt: Record<Season, Record<SceneryLayer, string>> = {
  autumn: { Sky: autumnSky, Clouds: autumnClouds, Bushes: autumnBushes, Trees: autumnTrees, Ground: autumnGround },
  winter: { Sky: winterSky, Clouds: winterClouds, Bushes: winterBushes, Trees: winterTrees, Ground: winterGround },
  spring: { Sky: springSky, Clouds: springClouds, Bushes: springBushes, Trees: springTrees, Ground: springGround },
  summer: { Sky: summerSky, Clouds: summerClouds, Bushes: summerBushes, Trees: summerTrees, Ground: summerGround },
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
  const urls = [...Object.values(postcardArt), ...Object.values(stampArt), ...Object.values(cursorArt)];
  await Promise.all(urls.map(async url => {
    const image = new Image();
    image.src = url;
    decoded.push(image);
    // A failed decode only costs that image's fade-in; it must not stop the game.
    await image.decode().catch(() => {});
  }));
}
