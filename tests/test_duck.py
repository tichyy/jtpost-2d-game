"""The duck: it sits on the foreground trees, flies between them now and then, and
once scared off it is gone a minute before it flies back in."""

from random import Random

import pytest

from server.duck import AWAY, ENTER_HEIGHT, GONE_HEIGHT, SCARE_DISTANCE, STAY, TAKEOFF, Duck
from server.game import WORLD, Game
from server.store import Store

DT = 1 / WORLD["tickRate"]
TREES = WORLD["trees"]


def duck(seed=1):
    return Duck(TREES, WORLD["width"], Random(seed))


def run(duck, seconds):
    for _ in range(round(seconds / DT)):
        duck.update(DT)


def run_until(duck, done, seconds=300):
    for _ in range(round(seconds / DT)):
        if done():
            return
        duck.update(DT)
    raise AssertionError("never happened")


def on_perch(duck):
    return (duck.x, duck.y) == (TREES[duck.tree]["x"], TREES[duck.tree]["perch"])


@pytest.mark.parametrize("seed", range(6))
def test_it_starts_sitting_on_a_tree(seed):
    d = duck(seed)
    assert d.pose == "sit" and on_perch(d)


def test_it_sits_a_while_then_flies_to_another_tree():
    d = duck()
    first = d.tree
    run(d, STAY[0] - 1)
    assert d.pose == "sit" and d.tree == first
    run_until(d, lambda: d.pose != "sit", STAY[1])
    assert d.pose == "takeoff" and d.tree != first
    # Taking off happens where it sat; then it flies, facing where it goes.
    start = d.x
    run(d, TAKEOFF / 2)
    assert d.x == start
    run_until(d, lambda: d.pose == "fly")
    assert d.flip_x == (TREES[d.tree]["x"] > start)
    run_until(d, lambda: d.pose == "land")
    assert on_perch(d)
    run_until(d, lambda: d.pose == "sit", TAKEOFF + 1)
    assert on_perch(d)


def test_flying_between_trees_it_rises_over_the_way():
    d = duck()
    start = d.y
    run_until(d, lambda: d.pose == "fly", STAY[1] + 1)
    highest = d.y
    while d.pose == "fly":
        d.update(DT)
        highest = min(highest, d.y)
    assert highest < (start + d.y) / 2 - 30


def test_over_many_hops_it_visits_every_tree_and_never_stays_put():
    d = duck(3)
    visited = {d.tree}
    for _ in range(12):
        before = d.tree
        run_until(d, lambda: d.pose == "takeoff", STAY[1] + 1)
        assert d.tree != before
        visited.add(d.tree)
        run_until(d, lambda: d.pose == "sit")
    assert visited == set(range(len(TREES)))


def test_scared_it_flies_up_off_the_screen_and_is_away_a_minute():
    d = duck()
    x = TREES[d.tree]["x"]
    assert d.scare(x + SCARE_DISTANCE)
    assert d.pose == "takeoff"
    run_until(d, lambda: d.pose == "away")
    assert d.y == GONE_HEIGHT
    assert abs(d.x - x) < 200
    run(d, AWAY - 1)
    assert d.pose == "away"
    run(d, 1.1)
    # Back in from one end of the world, high in the sky, heading for a tree.
    assert d.pose == "fly"
    assert d.x < 0 or d.x > WORLD["width"]
    assert d.y == pytest.approx(ENTER_HEIGHT, abs=5)
    assert d.flip_x == (d.x < 0)
    run_until(d, lambda: d.pose == "sit")
    assert on_perch(d)


def test_coming_back_it_uses_both_ends():
    ends = set()
    for seed in range(20):
        d = duck(seed)
        d.scare(TREES[d.tree]["x"])
        run_until(d, lambda: d.pose == "fly" and not d.leaving)
        ends.add(d.x < 0)
    assert ends == {True, False}


def test_only_a_player_near_its_tree_scares_it():
    d = duck()
    x = TREES[d.tree]["x"]
    assert not d.scare(x - SCARE_DISTANCE - 1)
    assert not d.scare(x + SCARE_DISTANCE + 1)
    assert d.pose == "sit"


def test_it_cannot_be_scared_unless_sitting():
    d = duck()
    run_until(d, lambda: d.pose == "fly", STAY[1] + 1)
    for _ in range(round(10 / DT)):
        if d.pose == "sit":
            break
        assert not d.scare(d.x)
        assert not d.scare(TREES[d.tree]["x"])
        d.update(DT)
    # Scared off and away, there is nothing to scare either.
    d = duck()
    d.scare(TREES[d.tree]["x"])
    run_until(d, lambda: d.pose == "away")
    assert not d.scare(TREES[d.tree]["x"])
    assert d.pose == "away"


def test_scaring_it_twice_counts_once():
    d = duck()
    x = TREES[d.tree]["x"]
    assert d.scare(x)
    assert not d.scare(x)


def test_both_players_see_the_same_duck_moving_with_the_game(tmp_path):
    store = Store(tmp_path / "postcards.sqlite3")
    try:
        game = Game(store)
        before = game.snapshot()["duck"]
        assert before["pose"] == "sit"
        assert set(before) == {"x", "y", "pose", "flipX", "step"}
        for _ in range(10):
            game.step(DT)
        assert game.snapshot()["duck"]["step"] == before["step"] + 10
    finally:
        store.close()
