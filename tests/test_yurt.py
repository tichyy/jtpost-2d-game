"""The yurt: both players build it step by step, asking together and each paying; then
it earns them tintili by the hour."""

import sqlite3

import pytest

from conftest import connect, disconnect
from server.game import SIDES, WORLD, Game
from server.store import Store
from server.yurt import ASK_SECONDS, EARN_SECONDS, HOLDS, PRICES

MIDDLE, REACH = WORLD["yurt"]["x"], WORLD["yurt"]["reach"]
TICK = 1 / WORLD["tickRate"]


class Clock:
    now = 1_800_000_000.0

    def __call__(self):
        return self.now


@pytest.fixture
def store(tmp_path):
    store = Store(tmp_path / "postcards.sqlite3")
    yield store
    store.close()


@pytest.fixture
def clock():
    return Clock()


def start(store, clock):
    game = Game(store)
    game.yurt.clock = clock
    for side in SIDES:
        connect(game, side)
        game.players[side].x = MIDDLE
    return game


@pytest.fixture
def game(store, clock):
    return start(store, clock)


@pytest.fixture
def finished(game):
    for side in SIDES:
        game.pay(side, sum(PRICES))
    for _ in PRICES:
        build(game)
    return game


def press(game, side):
    return game.respond(side, {"type": "interact"})


def build(game):
    for side in SIDES:
        press(game, side)


def wait(game, seconds):
    for _ in range(round(seconds / TICK)):
        game.step(TICK)


def yurt(game):
    """How far it is built, and who is asking."""
    return {key: game.snapshot()["yurt"][key] for key in ("step", "ask")}


def taken(game):
    return game.snapshot()["yurt"]["taken"]


def test_it_starts_as_a_pile_of_logs_and_shows_no_price(game):
    wait(game, 1)  # Standing at it is not asking.
    assert yurt(game) == {"step": 0, "ask": None}


def test_both_asking_builds_a_step_and_each_pays(game, store, clock):
    game.pay("left", 7)
    game.pay("right", 5)
    press(game, "left")
    assert yurt(game) == {"step": 0, "ask": {"price": 5, "left": "ready", "right": "waiting"}}
    wait(game, ASK_SECONDS - 0.5)
    press(game, "right")
    assert yurt(game) == {"step": 1, "ask": None}
    assert game.coins == {"left": 2, "right": 0}
    # Kept over a restart.
    again = start(store, clock)
    assert yurt(again)["step"] == 1
    assert again.coins == {"left": 2, "right": 0}


def test_asking_twice_alone_builds_nothing(game):
    for side in SIDES:
        game.pay(side, 50)
    press(game, "left")
    press(game, "left")
    assert yurt(game)["step"] == 0
    assert game.coins == {"left": 50, "right": 50}


def test_asking_runs_out(game):
    for side in SIDES:
        game.pay(side, 5)
    press(game, "left")
    wait(game, ASK_SECONDS + 0.1)
    assert yurt(game)["ask"] is None
    press(game, "right")
    assert yurt(game) == {"step": 0, "ask": {"price": 5, "left": "waiting", "right": "ready"}}


@pytest.mark.parametrize("leaving", ["walks away", "disconnects"])
def test_leaving_takes_the_asking_back(game, leaving):
    for side in SIDES:
        game.pay(side, 5)
    press(game, "left")
    if leaving == "disconnects":
        disconnect(game, "left")
    else:
        game.players["left"].x = MIDDLE + REACH + 1
    # Even in the same tick.
    press(game, "right")
    assert yurt(game)["step"] == 0
    wait(game, 0.1)
    assert yurt(game)["ask"]["left"] == "waiting"
    assert game.coins == {"left": 5, "right": 5}


def test_one_too_poor_blocks_it_for_both(game):
    game.pay("left", 50)
    game.pay("right", 4)
    press(game, "right")
    assert yurt(game)["ask"] == {"price": 5, "left": "waiting", "right": "waiting"}
    assert press(game, "left") is None  # No error message.
    assert yurt(game) == {"step": 0, "ask": {"price": 5, "left": "ready", "right": "waiting"}}
    assert game.coins == {"left": 50, "right": 4}


def test_saved_up_they_build_several_steps_at_the_rising_prices(game):
    for side in SIDES:
        game.pay(side, 25)
    for _ in range(4):
        build(game)
    assert PRICES[:4] == (5, 5, 5, 10)
    assert yurt(game)["step"] == 4
    assert game.coins == {"left": 0, "right": 0}


def test_a_failed_write_changes_nothing(game, store, monkeypatch):
    for side in SIDES:
        game.pay(side, 5)
    real = store._add_coins

    def broken(side, amount):
        if side == "right":
            raise sqlite3.OperationalError("disk I/O error")
        return real(side, amount)

    monkeypatch.setattr(store, "_add_coins", broken)
    press(game, "left")
    assert press(game, "right")["type"] == "error"
    assert yurt(game)["step"] == 0 and store.yurt() == (0, {})
    assert game.coins == {side: 5 for side in SIDES} == {side: store.coins(side) for side in SIDES}


def test_the_dog_jumps_twice_at_the_last_step_only(game):
    def jumps(seconds):
        count, up = 0, False
        for _ in range(round(seconds / TICK)):
            game.step(TICK)
            count += game.dog.y < 0 and not up
            up = game.dog.y < 0
        return count

    for side in SIDES:
        game.pay(side, sum(PRICES))
    # Long enough for the dog to come along from the left desk and settle.
    wait(game, (MIDDLE - game.dog.x) / WORLD["speed"] + 3)
    for _ in PRICES[:-1]:
        build(game)
    assert jumps(3) == 0
    x = game.dog.x
    build(game)
    assert yurt(game)["step"] == len(PRICES)
    assert jumps(3) == 2
    assert game.dog.x == x and not game.dog.celebrating
    assert all(game.players[side].y == 0 for side in SIDES)


def test_a_throw_does_not_cut_the_dogs_jumps_short_and_it_fetches_after(game):
    game.dog.celebrate()
    game.step(TICK)
    game.dog.fetch("left")
    assert game.dog.crouch > 0
    wait(game, 3)
    assert not game.dog.celebrating and game.dog.cheers == 0


def test_finished_it_earns_each_by_the_hour(finished, clock):
    assert finished.coins == {"left": 0, "right": 0}
    clock.now += EARN_SECONDS - 1
    press(finished, "left")
    assert finished.coins["left"] == 0
    clock.now += 1
    press(finished, "left")
    press(finished, "left")
    assert finished.coins == {"left": 1, "right": 0}
    clock.now += EARN_SECONDS * 2
    press(finished, "right")
    assert finished.coins == {"left": 1, "right": 3}
    assert yurt(finished) == {"step": len(PRICES), "ask": None}


def test_both_see_how_much_each_has_taken_out(finished, clock):
    assert taken(finished) == {"left": 0, "right": 0}
    clock.now += EARN_SECONDS * 3
    press(finished, "left")
    press(finished, "left")
    assert taken(finished) == {"left": 3, "right": 0}
    clock.now += EARN_SECONDS * 2
    press(finished, "left")
    press(finished, "right")
    assert taken(finished) == {"left": 5, "right": 5}


def test_it_earns_while_nobody_plays_and_the_server_is_down(finished, store, clock):
    clock.now += EARN_SECONDS * 7
    again = start(store, clock)
    press(again, "left")
    assert again.coins["left"] == 7
    assert store.coins("left") == 7


def test_part_of_an_hour_still_counts_after_collecting(finished, clock):
    clock.now += EARN_SECONDS * 1.9
    press(finished, "left")
    clock.now += EARN_SECONDS * 0.1
    press(finished, "left")
    assert finished.coins["left"] == 2


def test_full_it_stops_until_collected(finished, clock):
    clock.now += EARN_SECONDS * (HOLDS * 3 + 0.9)
    press(finished, "left")
    assert finished.coins["left"] == HOLDS
    clock.now += EARN_SECONDS * 0.9
    press(finished, "left")
    assert finished.coins["left"] == HOLDS
    clock.now += EARN_SECONDS * 0.1
    press(finished, "left")
    assert finished.coins["left"] == HOLDS + 1


def test_a_failed_collection_can_be_tried_again(finished, store, clock, monkeypatch):
    clock.now += EARN_SECONDS * 3

    def broken(*_args):
        raise sqlite3.OperationalError("disk I/O error")

    monkeypatch.setattr(store, "_add_coins", broken)
    for _ in range(2):
        assert press(finished, "left")["type"] == "error"
    assert taken(finished)["left"] == 0
    monkeypatch.undo()
    finished.yurt.clock = clock
    press(finished, "left")
    assert finished.coins["left"] == 3


def test_a_clock_set_back_takes_nothing(finished, clock):
    clock.now -= EARN_SECONDS * 5
    press(finished, "left")
    assert finished.coins["left"] == 0
