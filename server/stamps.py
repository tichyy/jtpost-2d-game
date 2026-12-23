"""Stamps the players collect: each is a reward for something done in the world, kept
for good. A postcard is sent with one its writer has.
"""

import re

from .chat import words

# Numbered as their art (assets/ui/stamp1.png...). Those with no way to earn them yet
# are left out: 4 duck, 6 mushroom, 8 moon, 9 love letter.
HEART = 1  # Telling the partner you love them, near them.
FLOWER = 2  # Everyone has it from the start: a postcard needs a stamp.
DOG = 3  # The dog bringing back a toy you threw.
YURT = 5  # Finishing the yurt: both players get it.
SNOWMAN = 7  # Changing the season to winter.
STAMPS = (HEART, FLOWER, DOG, YURT, SNOWMAN)

# How near the partner has to be to hear it, in world units.
LOVE_DISTANCE = 200
# "ily", "ilysm", "ly", "love u", "luv ya", "i love you"..., any letter as often as
# you like, among the words of a line joined by spaces.
LOVE = re.compile(
    r"\b(?:i*l+y+(?:s+m+)?|(?:i+ ?)?(?:l+o+v+e+|l+u+v+) ?(?:u+|y+o+u+|y+a+))\b"
)


def loves(text: str) -> bool:
    """Whether a chat line says "love you", ignoring case and accents. An apostrophe
    joins a word up: "love you're" is not it."""
    return bool(LOVE.search(" ".join(words(re.sub("['\u2019]", "", text)))))
