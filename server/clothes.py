"""The clothes cart's clothes: clothes.json, shared with the client. Each player has
their own to buy, and wears one piece at a time."""

import json
from pathlib import Path

CLOTHES: dict[str, dict[str, dict]] = {
    side: {piece["item"]: piece for piece in pieces}
    for side, pieces in json.loads(
        (Path(__file__).resolve().parent.parent / "clothes.json").read_text()
    ).items()
}
