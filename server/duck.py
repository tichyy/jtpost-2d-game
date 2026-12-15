"""The duck, simulated once here so both players see the same one.

It sits on one of the foreground trees, waddling a step or two along the top now and
then, and every so often flies over to another. Saying "ksa" (or "shoo") near its tree scares
it: it climbs away off the top of the screen, away from whoever said it, stays away
a minute, then flies in from one end of the world and lands on a tree.
Like a bird, it gathers speed leaving a tree and slows down coming in to land.
"""

import math
import re
import unicodedata
from dataclasses import dataclass, field
from random import Random

# Seconds it sits on a tree before it flies to another.
STAY = (45.0, 120.0)
# Seconds it is gone after it was scared off.
AWAY = 60.0
# Seconds it crouches before it springs off a tree, and folds its wings landing.
TAKEOFF = 0.25
LAND = 0.25
# World units a second.
FLY_SPEED = 180
LEAVE_SPEED = 320
# Flying from tree to tree it rises this much over the straight line, and a little
# more the further it goes: not far, or a short desktop window (about 230 world
# units of sky above the ground) loses it off the top.
HOP_ARC = 30
HOP_ARC_PER_UNIT = 0.02
# Leaving, it climbs away at a slant, this far sideways on its way up to this
# height: off the top of any screen, however tall. Heights are world units,
# negative up from the ground.
LEAVE_DRIFT = 600
GONE_HEIGHT = -1600
# Coming back, it enters this far past one end of the world, at this height: high
# in the sky, but on screen even in a short window.
ENTER_OUTSIDE = 40
ENTER_HEIGHT = -150
ENTER_ARC = 40
# Sitting, every so often (seconds apart) it waddles a little way along its tree's
# flat top, at this many world units a second, never further than WANDER from the
# middle. The tops of the trees' crowns are flat for 48 world units and more.
WALK_EVERY = (5.0, 12.0)
WALK_DISTANCE = (4.0, 12.0)
WALK_SPEED = 12
WANDER = 15
# A player saying "ksa" this close to its tree, in world units, scares it.
SCARE_DISTANCE = 200

# A word is a run of letters; "ksa" is one or more k, s and a, in that order, as
# often as you like ("ksaksa"), and its English "shoo" one or more s and h and two
# or more o ("shoooo", "shooshoo").
WORD = re.compile(r"[^\W\d_]+")
KSA = re.compile(r"(?:k+s+a+)+|(?:s+h+o{2,})+")


def scares(text: str) -> bool:
    """Whether a chat line says "ksa" or "shoo": any word of it, ignoring case and accents."""
    plain = "".join(
        character
        for character in unicodedata.normalize("NFD", text.casefold())
        if not unicodedata.combining(character)
    )
    return any(KSA.fullmatch(word) for word in WORD.findall(plain))


def eased(t: float, takes_off: bool, lands: bool) -> float:
    """How far along a flight it is after `t` of its time: picking up speed from a
    tree it springs off (`takes_off`), slowing down to one it `lands` on. Never from
    a standstill: it springs off with a third of its average speed, and lands with it."""
    if takes_off and lands:
        return t / 3 + 2 / 3 * t * t * (3 - 2 * t)
    if takes_off:
        return t / 3 + 2 / 3 * t * t
    if lands:
        return 1 - eased(1 - t, True, False)
    return t


@dataclass
class Flight:
    """A path through the air: from one point to another, bowed up by `arc`."""

    start: tuple[float, float]
    end: tuple[float, float]
    arc: float
    seconds: float
    takes_off: bool = False
    lands: bool = False
    elapsed: float = 0

    @classmethod
    def between(
        cls,
        start: tuple[float, float],
        end: tuple[float, float],
        speed: float,
        arc: float = 0,
        *,
        takes_off: bool = False,
        lands: bool = False,
    ):
        distance = math.dist(start, end)
        return cls(start, end, arc, max(distance / speed, 1e-6), takes_off, lands)

    def advance(self, dt: float) -> tuple[float, float]:
        self.elapsed = min(self.seconds, self.elapsed + dt)
        t = eased(self.elapsed / self.seconds, self.takes_off, self.lands)
        (x0, y0), (x1, y1) = self.start, self.end
        return x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - self.arc * math.sin(math.pi * t)

    @property
    def done(self) -> bool:
        return self.elapsed >= self.seconds


@dataclass
class Duck:
    """`trees`: where it can sit, as {"x", "perch"} (the perch's height)."""

    trees: list[dict]
    width: float
    random: Random = field(default_factory=Random)
    # sit, takeoff, fly, land or away.
    pose: str = "sit"
    tree: int = 0
    x: float = 0
    y: float = 0
    flip_x: bool = False
    # Seconds left of sitting, taking off, landing or being away.
    timer: float = 0
    flight: Flight | None = None
    # Taking off or flying because it was scared: it doesn't come down.
    leaving: bool = False
    # Sitting: where it is waddling to, if it is, and seconds until it next does.
    walk_to: float | None = None
    walk_in: float = 0
    steps: int = 0

    def __post_init__(self) -> None:
        self.settle(self.random.randrange(len(self.trees)))

    def settle(self, tree: int) -> None:
        """Sit on `tree` now."""
        self.tree = tree
        self.x, self.y = self.perch(tree)
        self.pose = "sit"
        self.timer = self.random.uniform(*STAY)
        self.flight = None
        self.leaving = False
        self.walk_to = None
        self.walk_in = self.random.uniform(*WALK_EVERY)

    def perch(self, tree: int) -> tuple[float, float]:
        return self.trees[tree]["x"], self.trees[tree]["perch"]

    @property
    def sitting(self) -> bool:
        return self.pose == "sit"

    @property
    def walking(self) -> bool:
        return self.sitting and self.walk_to is not None

    def near(self, x: float) -> bool:
        """Whether a player at `x` is close enough to its tree to scare it."""
        return abs(x - self.trees[self.tree]["x"]) <= SCARE_DISTANCE

    def scare(self, x: float) -> bool:
        """A player at `x` said "ksa": True if that scared it off."""
        if not self.sitting or not self.near(x):
            return False
        self.take_off(leaving=True, away_from=x)
        return True

    def take_off(self, leaving: bool, away_from: float | None = None) -> None:
        self.pose = "takeoff"
        self.timer = TAKEOFF
        self.leaving = leaving
        self.walk_to = None
        if leaving:
            # Away from whoever scared it; said right under it, either way.
            if away_from is None or away_from == self.x:
                way = self.random.choice((-1, 1))
            else:
                way = 1 if self.x > away_from else -1
            self.flight = Flight.between(
                (self.x, self.y),
                (self.x + way * LEAVE_DRIFT, GONE_HEIGHT),
                LEAVE_SPEED,
                takes_off=True,
            )
        else:
            self.tree = self.random.choice([t for t in range(len(self.trees)) if t != self.tree])
            end = self.perch(self.tree)
            distance = abs(end[0] - self.x)
            self.flight = Flight.between(
                (self.x, self.y),
                end,
                FLY_SPEED,
                HOP_ARC + HOP_ARC_PER_UNIT * distance,
                takes_off=True,
                lands=True,
            )
        self.face(self.flight.end[0])

    def face(self, x: float) -> None:
        # Its art faces left.
        if x != self.x:
            self.flip_x = x > self.x

    def arrive(self) -> None:
        """Fly in from one end of the world to a tree."""
        start_x = -ENTER_OUTSIDE if self.random.random() < 0.5 else self.width + ENTER_OUTSIDE
        self.tree = self.random.randrange(len(self.trees))
        self.x, self.y = start_x, ENTER_HEIGHT
        self.flight = Flight.between(
            (self.x, self.y), self.perch(self.tree), FLY_SPEED, ENTER_ARC, lands=True
        )
        self.face(self.flight.end[0])
        self.pose = "fly"
        self.leaving = False

    def update(self, dt: float) -> None:
        self.steps += 1
        if self.pose == "fly":
            self.x, self.y = self.flight.advance(dt)
            if self.flight.done:
                if self.leaving:
                    self.pose, self.timer, self.flight = "away", AWAY, None
                else:
                    self.pose, self.timer = "land", LAND
            return
        if self.pose == "sit":
            self.waddle(dt)
        self.timer -= dt
        if self.timer > 0:
            return
        if self.pose == "sit":
            self.take_off(leaving=False)
        elif self.pose == "takeoff":
            self.pose = "fly"
        elif self.pose == "land":
            self.settle(self.tree)
        elif self.pose == "away":
            self.arrive()

    def waddle(self, dt: float) -> None:
        """Sitting: now and then a few steps along the top of its tree."""
        if self.walk_to is None:
            self.walk_in -= dt
            if self.walk_in > 0:
                return
            middle = self.trees[self.tree]["x"]
            way = self.random.choice((-1, 1))
            distance = self.random.uniform(*WALK_DISTANCE)
            if abs(self.x + way * distance - middle) > WANDER:
                way = -way
            self.walk_to = max(middle - WANDER, min(middle + WANDER, self.x + way * distance))
            self.face(self.walk_to)
        elif self.x == self.walk_to:
            # There since the last step: it stops.
            self.walk_to = None
            self.walk_in = self.random.uniform(*WALK_EVERY)
            return
        step = WALK_SPEED * dt
        if abs(self.walk_to - self.x) <= step:
            self.x = self.walk_to
        else:
            self.x += math.copysign(step, self.walk_to - self.x)

    def snapshot(self) -> dict:
        return {
            "x": self.x,
            "y": self.y,
            "pose": "walk" if self.walking else self.pose,
            "flipX": self.flip_x,
            "step": self.steps,
        }
