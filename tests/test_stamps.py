"""Stamps: each is earned by doing something in the world, and kept."""

import sqlite3
from contextlib import closing

import pytest

from conftest import connect, disconnect
from server.game import SEASON_COST, SIDES, WORLD, Game
from server.stamps import DOG, FLOWER, HEART, LOVE_DISTANCE, SNOWMAN, YURT, loves
from server.store import Store
from server.yurt import PRICES


@pytest.fixture
def store(tmp_path):
    store = Store(tmp_path / "postcards.sqlite3")
    yield store
    store.close()


@pytest.fixture
def game(store):
    game = Game(store)
    for side in SIDES:
        connect(game, side)
        game.players[side].x = 1000
    return game


def stamps(game):
    return {player["side"]: player["stamps"] for player in game.snapshot()["players"]}


def say(game, side, text):
    return game.respond(side, {"type": "say", "requestId": "a" * 32, "text": text})


def write(game, side, stamp, **extra):
    game.players[side].x = WORLD["desks"][side]
    return game.handle(side, {"type": "write", "body": "Hi", "stamp": stamp, **extra}, "token")


@pytest.mark.parametrize("text", [
    "ily", "ILY!", "ilyyyy", "ilysm", "ly", "lyyy", "love u", "Love you", "love ya",
    "luv u", "i love you", "I looove youuu", "iloveyou", "loveu", "ok love u bye", "ily<3",
])
def test_saying_love_you(text):
    assert loves(text)


@pytest.mark.parametrize("text", [
    "", "really", "lovely", "family", "only", "I love your hat", "love", "I love it",
    "love you're funny", "glove you", "you", "miluju te", "fly", "July",
])
def test_not_saying_love_you(text):
    assert not loves(text)


def test_everyone_starts_with_the_flower(game):
    assert stamps(game) == {"left": [FLOWER], "right": [FLOWER]}


def test_only_who_says_love_you_near_the_partner_gets_the_heart(game, store):
    game.players["left"].x = 1000 + LOVE_DISTANCE
    say(game, "right", "ily")
    assert stamps(game) == {"left": [FLOWER], "right": [HEART, FLOWER]}
    say(game, "right", "ily")
    # Kept after a restart, and still only once.
    assert stamps(Game(store)) == {"left": [FLOWER], "right": [HEART, FLOWER]}
    say(game, "left", "ily too")
    assert HEART in stamps(game)["left"]


def test_love_from_too_far_or_to_nobody_earns_nothing(game):
    game.players["left"].x = 1000 + LOVE_DISTANCE + 1
    say(game, "right", "ily")
    game.players["left"].x = 1000
    disconnect(game, "left")
    say(game, "right", "ily")
    assert stamps(game)["right"] == [FLOWER]


@pytest.mark.parametrize("side", SIDES)
def test_the_dog_bringing_your_throw_back_earns_its_stamp(game, side):
    other = "left" if side == "right" else "right"
    game.players[side].x = 600
    for _ in range(240):
        game.step(1 / 60)
    assert game.handle(side, {"type": "grab"})["ok"]
    game.handle(side, {"type": "throw", "x": 620, "y": -30, "vx": 0, "vy": 0})
    for _ in range(60 * 60):
        if DOG in stamps(game)[side]:
            break
        game.step(1 / 60)
    assert stamps(game) == {side: [FLOWER, DOG], other: [FLOWER]}


def test_finishing_the_yurt_earns_both_its_stamp(game, store):
    for side in SIDES:
        game.pay(side, sum(PRICES))
        game.players[side].x = WORLD["yurt"]["x"]
    for step in range(len(PRICES)):
        assert YURT not in stamps(game)["left"] + stamps(game)["right"]
        for side in SIDES:
            game.respond(side, {"type": "interact"})
    assert game.yurt.finished
    assert stamps(game) == stamps(Game(store)) == dict.fromkeys(SIDES, [FLOWER, YURT])


@pytest.mark.tintili
def test_bringing_winter_earns_the_snowman(game, store):
    def scare(side):
        game.duck.settle(game.duck.tree)
        game.players[side].x = WORLD["trees"][game.duck.tree]["x"]
        say(game, side, "ksa")

    scare("right")  # Can't pay: no winter, no stamp.
    assert game.season == 0 and stamps(game)["right"] == [FLOWER]
    for side in SIDES:
        game.pay(side, SEASON_COST)
    scare("right")
    assert game.season == 1
    scare("left")  # On to spring.
    assert game.season == 2
    assert stamps(game) == stamps(Game(store)) == {"left": [FLOWER], "right": [FLOWER, SNOWMAN]}


def test_a_stamp_you_do_not_have_is_refused(game):
    with pytest.raises(ValueError, match="don't have that stamp"):
        write(game, "left", HEART)
    assert not game.mail["left"]["carrying"]
    game.earn("right", HEART)  # The partner's is no use.
    with pytest.raises(ValueError, match="don't have that stamp"):
        write(game, "left", HEART)
    game.earn("left", HEART)
    assert write(game, "left", HEART) == {"type": "written"}


def test_a_retry_of_a_card_already_saved_is_accepted_whatever_its_stamp(game):
    request = {"requestId": "b" * 32}
    game.earn("left", HEART)
    written = write(game, "left", HEART, **request)
    # As for a card saved before stamps had to be earned.
    game.stamps["left"] = [FLOWER]
    assert write(game, "left", HEART, **request) == written


def version_4(path, yurt_step):
    """A database as it was before stamps were earned, with a card and its photo."""
    Store(path).close()
    with closing(sqlite3.connect(path)) as db:
        db.executescript(f"""
            DROP TABLE stamps;
            ALTER TABLE postcards DROP COLUMN stamp;
            ALTER TABLE postcards ADD COLUMN stamp INTEGER NOT NULL DEFAULT 1 CHECK (stamp BETWEEN 1 AND 3);
            INSERT INTO images VALUES ('photo', 'left', 'owner', 10, 10, 10, NULL);
            INSERT INTO postcards (sender, body, stamp, title, image_id, delivered_at)
                VALUES ('left', 'Old', 3, 'Title', 'photo', CURRENT_TIMESTAMP);
            INSERT INTO records VALUES ('yurt_step', {yurt_step});
            PRAGMA user_version = 4;
        """)


@pytest.mark.parametrize("yurt_step, earned", [(12, [FLOWER, YURT]), (11, [FLOWER])])
def test_an_older_database_keeps_its_cards_and_a_finished_yurt_counts(tmp_path, yurt_step, earned):
    path = tmp_path / "old.sqlite3"
    version_4(path, yurt_step)
    with closing(sqlite3.connect(path)) as db:
        indexes = db.execute("SELECT name, sql FROM sqlite_master WHERE type = 'index' ORDER BY 1").fetchall()
    for _ in range(2):  # Opening it again changes nothing more.
        with closing(Store(path)) as store:
            assert store.stamps("left") == store.stamps("right") == earned
            card = store.inbox("right")[0]
            assert (card["body"], card["title"], card["stamp"]) == ("Old", "Title", 3)
            assert card["image"]["id"] == "photo"
            rows = store.db.execute(
                "SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name != 'stamps' ORDER BY 1"
            )
            assert [tuple(row) for row in rows] == indexes
            assert store.db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
