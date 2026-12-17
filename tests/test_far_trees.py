"""The committed far trees must match their shaded Trees.png.

After changing a season's Trees.png or its shade, regenerate them with:

    uv run python scripts/shade_trees.py
"""

import importlib.util
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("shade_trees", ROOT / "scripts/shade_trees.py")
shade_trees = importlib.util.module_from_spec(spec)
spec.loader.exec_module(shade_trees)


def test_committed_far_trees_are_up_to_date():
    for path, image in shade_trees.far_trees().items():
        committed = Image.open(path).convert("RGBA")
        assert committed.tobytes() == image.tobytes(), path


def test_shade_darkens_colour_and_keeps_transparency():
    image = Image.new("RGBA", (2, 1))
    image.putpixel((0, 0), (200, 100, 50, 255))
    image.putpixel((1, 0), (255, 255, 255, 0))
    shaded = shade_trees.shade(image, (128, 255, 0))
    assert shaded.getpixel((0, 0)) == (100, 100, 0, 255)
    assert shaded.getpixel((1, 0))[3] == 0
