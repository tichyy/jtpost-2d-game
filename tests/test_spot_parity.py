"""Server and client must agree on what the player can do where they stand, or the
hint offers what the server then refuses.

tests/fixtures/spots.json is the contract: this test checks server/game.py's
action_at against it, and client/tests/spots.test.mjs checks client/src/spots.ts.
After an intended change to the rules or the world, regenerate it with:

    uv run python -m tests.test_spot_parity
"""

import json
from pathlib import Path

from server.game import SIDES, WORLD, action_at

FIXTURE = Path(__file__).parent / "fixtures" / "spots.json"


def cases() -> list[list]:
    """Each side, carrying or not, the shop open or not, around every spot: at it, at the edge of reach
    either way, and from mid-jump."""
    radius = WORLD["radius"]
    spots = [*WORLD["desks"].values(), *WORLD["mailboxes"].values()]
    offsets = (0, -radius, radius, -radius - 1, radius + 1, radius / 2)
    rows = []
    for side in SIDES:
        for carrying in (False, True):
            for spot in spots:
                for offset in offsets:
                    for y in (0, -radius / 2, -radius):
                        x = spot + offset
                        rows.append([side, x, y, carrying, True, action_at(side, x, y, carrying, True)])
            # Along the yurt and the clothes cart, open or not, however high the jump.
            for place in (WORLD["yurt"], WORLD["clothesCart"]):
                reach = place["reach"]
                for offset in (0, -reach, reach, -reach - 1, reach + 1):
                    for y in (0, -88):
                        for shop_open in (False, True):
                            x = place["x"] + offset
                            rows.append(
                                [side, x, y, carrying, shop_open, action_at(side, x, y, carrying, shop_open)]
                            )
    return rows


def test_server_rules_match_the_shared_fixture():
    assert json.loads(FIXTURE.read_text()) == cases()


def test_the_fixture_exercises_every_action_and_none():
    assert {row[-1] for row in cases()} == {"write", "deliver", "mailbox", "shop", "yurt", None}


if __name__ == "__main__":
    FIXTURE.write_text(json.dumps(cases(), separators=(",", ":")) + "\n")
