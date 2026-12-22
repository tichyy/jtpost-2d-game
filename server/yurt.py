"""The yurt in the middle of the world, which the players build together, step by step.

A step needs both of them at the yurt, both asking for it within ASK_SECONDS of each
other, and both able to pay its price; then each pays it. Once finished, the yurt earns
tintili for each player by the hour, whether or not anyone is playing, and keeps them
until that player comes for them.
"""

import time
from dataclasses import dataclass, field
from typing import Callable

# What each player pays for each step. Before the first, a pile of logs lies there.
PRICES = (5, 5, 5, 10, 10, 10, 15, 15, 15, 20, 20, 20)
# How long one player's asking waits for the other's.
ASK_SECONDS = 5.0
# Finished, it earns each player one tintili in this many seconds, and holds this many
# for each; full, it earns that player no more until they collect.
EARN_SECONDS = 3600
HOLDS = 24


@dataclass
class Yurt:
    # Steps built, 0 to len(PRICES).
    step: int = 0
    # Finished: when each player's earning last started from nothing, in clock seconds.
    since: dict[str, int] = field(default_factory=dict)
    clock: Callable[[], float] = time.time
    # Who is asking for the next step, and for how many seconds more.
    asking: dict[str, float] = field(default_factory=dict)
    # How many tintili each has collected since the server started: a rise shows both
    # players the coins coming out.
    taken: dict[str, int] = field(default_factory=lambda: {"left": 0, "right": 0})

    @property
    def finished(self) -> bool:
        return self.step >= len(PRICES)

    @property
    def price(self) -> int:
        """What the next step costs each player."""
        return PRICES[self.step]

    def ask(self, side: str) -> None:
        self.asking[side] = ASK_SECONDS

    def update(self, seconds: float, here: Callable[[str], bool]) -> None:
        """Advance by `seconds`. Asking ends with time, or by walking away."""
        self.asking = {
            side: left - seconds
            for side, left in self.asking.items()
            if left > seconds and here(side)
        }

    def built(self, step: int, since: dict[str, int]) -> None:
        self.step = step
        self.since = since
        self.asking = {}

    def waiting(self, side: str) -> int:
        """How many tintili are here for `side`."""
        if not self.finished:
            return 0
        # Never negative, should the machine's clock be set back.
        return max(0, min(HOLDS, int(self.clock() - self.since[side]) // EARN_SECONDS))

    def since_after_collecting(self, side: str) -> int:
        """When `side`'s earning counts from once they collect what is waiting now. The
        part of an hour gone by still counts, unless it was full: then it had stopped."""
        waiting = self.waiting(side)
        if waiting == HOLDS:
            return int(self.clock())
        return self.since[side] + waiting * EARN_SECONDS

    def collected(self, side: str, amount: int, since: int) -> None:
        self.since[side] = since
        self.taken[side] += amount

    def snapshot(self, coins: dict[str, int]) -> dict:
        """`coins`: what each player has. One who can't pay is never ready."""
        ask = None
        if self.asking and not self.finished:
            ask = {
                "price": self.price,
                **{
                    side: "ready" if side in self.asking and amount >= self.price else "waiting"
                    for side, amount in coins.items()
                },
            }
        return {"step": self.step, "ask": ask, "taken": dict(self.taken)}
