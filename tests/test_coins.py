"""Tintili: each player's coins, kept in the database. The dog bringing a thrower
their toy back from far enough earns them one."""

import pytest

from conftest import connect, disconnect
from server.game import FETCH_PAY_DISTANCE, Game
from server.store import Store

DT = 1 / 60


@pytest.fixture
def store(tmp_path):
    store = Store(tmp_path / "postcards.sqlite3")
    yield store
    store.close()


@pytest.fixture
def game(store):
    game = Game(store)
    connect(game, "left")
    connect(game, "right")
    game.players["left"].x = 400
    game.players["right"].x = 600
    run(game, 240)  # The dog settles behind its owner.
    return game


def run(game, frames):
    for _ in range(frames):
        game.step(DT)


def run_until(game, done, limit=60 * 60):
    for _ in range(limit):
        if done():
            return
        game.step(DT)
    raise AssertionError("never happened")


def throw(game, side, x, y=-30, vx=0, vy=0):
    assert game.handle(side, {"type": "grab"})["ok"]
    game.handle(side, {"type": "throw", "x": x, "y": y, "vx": vx, "vy": vy})


def fetch(game, side, **flight):
    """Throw from `side` and let the dog bring the toy back and settle."""
    throw(game, side, game.players[side].x + 20, **flight)
    run_until(game, lambda: game.toy.holder == "dog")
    run_until(game, lambda: game.toy.holder is None)
    run(game, 60)


def coins(game):
    return {player["side"]: player["coins"] for player in game.snapshot()["players"]}


def test_everyone_starts_with_none(game):
    assert coins(game) == {"left": 0, "right": 0}


def test_a_long_fetch_earns_the_thrower_one(game, store):
    fetch(game, "left", vx=500, vy=-400)
    assert coins(game) == {"left": 1, "right": 0}
    # Paid once, not for every step it sits waiting.
    run(game, 300)
    assert coins(game)["left"] == 1
    # Kept: a new game (a server restart) still has it.
    assert coins(Game(store)) == {"left": 1, "right": 0}


def test_either_player_earns_from_their_own_throws(game):
    fetch(game, "right", vx=-500, vy=-400)
    fetch(game, "right", vx=-500, vy=-400)
    assert coins(game) == {"left": 0, "right": 2}


def test_a_toss_at_your_feet_earns_nothing(game):
    fetch(game, "left")  # Brought back all the same.
    assert coins(game) == {"left": 0, "right": 0}


def test_nobody_earns_when_the_thrower_left_before_it_came_back(game):
    throw(game, "right", game.players["right"].x - 20, vx=-500, vy=-300)
    run_until(game, lambda: game.toy.holder == "dog")
    disconnect(game, "right")
    run_until(game, lambda: game.toy.holder is None)  # At its owner's feet instead.
    run(game, 60)
    assert coins(game) == {"left": 0, "right": 0}


@pytest.mark.parametrize("distance, paid", [
    (FETCH_PAY_DISTANCE - 1, 0), (FETCH_PAY_DISTANCE, 1), (FETCH_PAY_DISTANCE * 4, 1),
])
def test_pays_from_the_fetch_distance_up(game, distance, paid):
    game.fetched("left", distance)
    assert coins(game)["left"] == paid


def test_coins_can_be_taken_as_well_as_given(store):
    assert store.add_coins("left", 10) == 10
    assert store.add_coins("left", -3) == 7
    assert store.coins("left") == 7 and store.coins("right") == 0
