"""Bake each season's background trees darker, as TreesFar.png beside Trees.png.

The foreground trees are cut from the same Trees.png the background tree layer
repeats, so without this a foreground tree passes in front of an identical copy of
itself. Multiplying the far copy by a colour taken toward the season's bushes sinks
it into the distance. Phaser's Canvas renderer can't tint, and canvas textures can
be lost on phones, so the shaded art is a plain image.

    uv run python scripts/shade_trees.py

tests/test_far_trees.py fails if the committed images are out of date.
"""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
BACKGROUND = ROOT / "assets/background"

# Season folder -> the colour its far trees are darkened toward.
SHADES = {
    "bg_Autumn": (190, 140, 135),
    "bg_winter": (160, 180, 215),
    "bg_spring": (185, 160, 190),
    "bg_summer": (150, 185, 180),
}
# How far toward that colour: 0 leaves the trees as drawn, 1 multiplies by it fully.
STRENGTH = 0.5


def shade(trees: Image.Image, colour: tuple[int, int, int]) -> Image.Image:
    """Multiply every channel but alpha by `colour`, rounding down."""
    red, green, blue, alpha = trees.convert("RGBA").split()
    channels = [band.point(lambda value, c=c: value * c // 255) for band, c in zip((red, green, blue), colour)]
    return Image.merge("RGBA", (*channels, alpha))


def weaken(colour: tuple[int, int, int]) -> tuple[int, int, int]:
    """The colour moved from white toward `colour` by STRENGTH."""
    return tuple(round(255 - (255 - c) * STRENGTH) for c in colour)


def far_trees() -> dict[Path, Image.Image]:
    """Output path -> the shaded image it should hold."""
    return {
        BACKGROUND / folder / "Layers/TreesFar.png": shade(Image.open(BACKGROUND / folder / "Layers/Trees.png"), weaken(colour))
        for folder, colour in SHADES.items()
    }


if __name__ == "__main__":
    for path, image in far_trees().items():
        image.save(path, optimize=True)
        print(path.relative_to(ROOT))
