"""Seasons: scaring the duck off with "ksa" moves the world on to the next season, for
SEASON_COST tintili from whoever said it. With fewer, the duck still goes."""

import sqlite3

import pytest

from conftest import connect
from server.game import SEASON_COST, SEASONS, WORLD, Game
from server.store import Store

TREES = WORLD["trees"]

# Seasons cost what they do in the game (tests/conftest.py).
pytestmark = pytest.mark.tintili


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
    return game


def scare(game, side="left", text="ksa!"):
    """Say `text` at the duck's tree, sitting there again first."""
    game.duck.settle(game.duck.tree)
    game.players[side].x = TREES[game.duck.tree]["x"]
    return game.respond(side, {"type": "say", "requestId": "a" * 32, "text": text})


def coins(game, side="left"):
    return next(p["coins"] for p in game.snapshot()["players"] if p["side"] == side)


def test_it_starts_in_autumn(game):
    assert game.snapshot()["season"] == "autumn"


def test_scaring_the_duck_with_enough_tintili_changes_the_season(game, store):
    game.pay("left", SEASON_COST + 2)
    scare(game)
    assert game.duck.pose == "takeoff"
    assert game.snapshot()["season"] == "winter"
    assert coins(game) == 2
    # Kept: after a restart it is still winter, and still paid for.
    again = Game(store)
    assert again.snapshot()["season"] == "winter"
    assert coins(again) == 2


def test_without_enough_the_duck_still_goes_but_the_season_stays(game, store):
    game.pay("left", SEASON_COST - 1)
    scare(game)
    assert game.duck.pose == "takeoff"
    assert game.snapshot()["season"] == "autumn"
    assert coins(game) == SEASON_COST - 1
    assert Game(store).snapshot()["season"] == "autumn"


def test_the_speaker_pays_not_the_partner(game):
    game.pay("right", SEASON_COST)
    scare(game, "right")
    assert (coins(game, "left"), coins(game, "right")) == (0, 0)
    assert game.snapshot()["season"] == "winter"


def test_seasons_go_round_in_order(game):
    game.pay("left", SEASON_COST * 5)
    seen = []
    for _ in range(5):
        scare(game)
        seen.append(game.snapshot()["season"])
    assert seen == ["winter", "spring", "summer", "autumn", "winter"]
    assert list(SEASONS) == ["autumn", "winter", "spring", "summer"]
    assert coins(game) == 0


def test_nothing_is_charged_when_the_duck_is_not_scared(game):
    game.pay("left", SEASON_COST)
    # Not "ksa".
    scare(game, text="vaksa")
    # Too far off.
    game.players["left"].x = TREES[game.duck.tree]["x"] + 1000
    game.respond("left", {"type": "say", "requestId": "a" * 32, "text": "ksa"})
    assert game.duck.pose == "sit"
    assert coins(game) == SEASON_COST
    assert game.snapshot()["season"] == "autumn"


def test_two_at_once_change_it_once(game):
    game.pay("left", SEASON_COST)
    game.pay("right", SEASON_COST)
    tree = TREES[game.duck.tree]["x"]
    game.players["left"].x = game.players["right"].x = tree
    for side in ("left", "right"):
        game.respond(side, {"type": "say", "requestId": "a" * 32, "text": "ksa"})
    assert game.snapshot()["season"] == "winter"
    assert (coins(game, "left"), coins(game, "right")) == (0, SEASON_COST)


def test_a_failed_write_changes_neither_season_nor_tintili(game, store, monkeypatch):
    game.pay("left", SEASON_COST)

    def broken(*_args):
        raise sqlite3.OperationalError("disk I/O error")

    monkeypatch.setattr(store, "_add_coins", broken)
    reply = scare(game)
    assert reply["type"] == "error"
    monkeypatch.undo()
    assert store.season() == 0 and store.coins("left") == SEASON_COST
    assert game.snapshot()["season"] == "autumn"
    assert coins(game) == SEASON_COST


def test_the_clothes_cart_opens_with_the_first_change_for_good(game, store):
    assert game.snapshot()["shopOpen"] is False
    # The duck goes, but the season stays: still closed.
    scare(game)
    assert game.snapshot()["shopOpen"] is False
    game.pay("right", SEASON_COST * len(SEASONS))
    # All the way round to autumn again, and after a restart in each season.
    for _ in SEASONS:
        scare(game, "right")
        assert game.snapshot()["shopOpen"] is True
        assert Game(store).snapshot()["shopOpen"] is True
    assert game.snapshot()["season"] == "autumn"
