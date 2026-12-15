"""The duck: it sits on the foreground trees, flies between them now and then, and
once scared off (by saying "ksa" near it) it is gone a minute before it flies back in."""

from random import Random

import pytest

from conftest import connect
from server.duck import AWAY, ENTER_HEIGHT, GONE_HEIGHT, LAND, SCARE_DISTANCE, STAY, TAKEOFF, WANDER, Duck, eased, scares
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
    run_until(d, lambda: d.pose == "sit", LAND + 1)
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
    # Away at a slant, away from whoever said it (to its right): not straight up.
    assert 300 < x - d.x < 1000
    run(d, AWAY - 1)
    assert d.pose == "away"
    run(d, 1.1)
    # Back in from one end of the world, high in the sky, heading for a tree.
    assert d.pose == "fly"
    assert d.x < 0 or d.x > WORLD["width"]
    assert d.y == pytest.approx(ENTER_HEIGHT, abs=10)  # A tenth of a second up its arc.
    assert d.flip_x == (d.x < 0)
    run_until(d, lambda: d.pose == "sit")
    assert on_perch(d)


@pytest.mark.parametrize("seed", range(6))
@pytest.mark.parametrize("side", [-1, 1])
def test_scared_it_flies_off_away_from_whoever_said_it(seed, side):
    d = duck(seed)
    run(d, 5)  # Whichever way it happens to face, and wherever it stands on the tree.
    x = TREES[d.tree]["x"]
    assert d.scare(x + side * SCARE_DISTANCE / 2)
    assert d.flip_x == (side < 0)  # Its art faces left.
    start = d.x
    run_until(d, lambda: d.pose == "away")
    assert (d.x - start) * side < -300


def test_said_right_under_it_it_still_flies_off_one_way_or_the_other():
    ways = set()
    for seed in range(20):
        d = duck(seed)
        d.scare(d.x)
        start = d.x
        run_until(d, lambda: d.pose == "away")
        ways.add(d.x > start)
    assert ways == {True, False}


def test_sitting_it_walks_a_little_this_way_and_that_on_its_tree():
    d = duck()
    run_until(d, lambda: d.pose == "sit")
    tree = TREES[d.tree]
    places, walking = set(), 0
    while d.pose == "sit":
        before = d.x
        d.update(DT)
        if d.pose != "sit":
            break
        # Only along the flat of the top, never up or down.
        assert abs(d.x - tree["x"]) <= WANDER and d.y == tree["perch"]
        snapshot = d.snapshot()
        if d.x != before:
            walking += 1
            assert snapshot["pose"] == "walk"
            assert snapshot["flipX"] == (d.x > before)  # Facing where it walks.
            assert abs(d.x - before) < 1  # A slow waddle.
        else:
            assert snapshot["pose"] == "sit"
        places.add(round(d.x - tree["x"]))
    # Now and then, not all the time, and to both sides.
    assert 0 < walking * DT < 20
    assert min(places) < 0 < max(places)


def test_it_takes_off_from_wherever_it_walked_to():
    d = duck()
    run_until(d, lambda: d.walking, STAY[1])
    run_until(d, lambda: not d.walking)
    stood = d.x
    assert stood != TREES[d.tree]["x"]
    d.timer = 0
    d.update(DT)
    assert d.pose == "takeoff" and d.flight.start[0] == stood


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


@pytest.mark.parametrize("line", [
    "ksa", "KSA", "kšááá", "ksaaa", "kssssssssssa", "kkksaaa", "ksa!!!", "KŠÁÁÁ!!!",
    "hey ksa", "ksa lol", "ksaksa", "ksa ksa", "...ksa?", "no, ksa!", "kša", "kśá",
    "shoo", "SHOO!", "shooooo", "sshhoo", "shooshoo", "shoo shoo", "go away, shoo!", "shöö",
])
def test_these_say_ksa(line):
    assert scares(line)


@pytest.mark.parametrize("line", [
    "", "!!!", "kšandy", "vaksa", "ksas", "ks sa", "k sa", "sa", "kaa", "ka", "ks",
    "kas", "ska", "hey", "kksk", "kasa",
    "sho", "shoot", "shoes", "shoos", "hoo", "shh", "s hoo", "ashoo",
])
def test_these_do_not(line):
    assert not scares(line)


@pytest.fixture
def game(tmp_path):
    store = Store(tmp_path / "postcards.sqlite3")
    game = Game(store)
    connect(game, "left")
    connect(game, "right")
    yield game
    store.close()


def say(game, side, text, at=None):
    if at is not None:
        game.players[side].x = at
    game.handle(side, {"type": "say", "requestId": "a" * 32, "text": text})


def test_saying_ksa_by_its_tree_scares_it(game):
    tree = TREES[game.duck.tree]["x"]
    say(game, "left", "hey kšááá!", at=tree - 150)
    assert game.duck.pose == "takeoff"
    assert game.snapshot()["duck"]["pose"] == "takeoff"


def test_saying_ksa_far_from_its_tree_does_nothing(game):
    tree = TREES[game.duck.tree]["x"]
    say(game, "left", "ksa", at=tree + SCARE_DISTANCE + 50)
    assert game.duck.pose == "sit"


def test_only_the_speaker_needs_to_be_near(game):
    tree = TREES[game.duck.tree]["x"]
    game.players["left"].x = tree
    say(game, "right", "ksa", at=tree + 1000)
    assert game.duck.pose == "sit"
    say(game, "right", "ksa", at=tree)
    assert game.duck.pose == "takeoff"


def test_other_lines_near_it_do_nothing(game):
    tree = TREES[game.duck.tree]["x"]
    say(game, "left", "vaksa kšandy", at=tree)
    assert game.duck.pose == "sit"


def test_ksa_still_shows_as_a_chat_line(tmp_path):
    store = Store(tmp_path / "postcards.sqlite3")
    try:
        game = Game(store)
        sent = []
        connect(game, "left", send=sent.append)
        tree = TREES[game.duck.tree]["x"]
        say(game, "left", "ksa!", at=tree)
        assert [m["line"]["text"] for m in sent if m["type"] == "said"] == ["ksa!"]
    finally:
        store.close()


@pytest.mark.parametrize("takes_off, lands", [(False, False), (True, False), (False, True), (True, True)])
def test_a_flight_starts_and_ends_where_it_should_and_never_turns_back(takes_off, lands):
    points = [eased(i / 100, takes_off, lands) for i in range(101)]
    assert points[0] == 0 and points[-1] == pytest.approx(1)
    assert all(b > a for a, b in zip(points, points[1:]))


def speeds(d):
    """How fast it goes, each step of the flight it is on (world units a second)."""
    out, last = [], (d.x, d.y)
    while d.pose == "fly":
        d.update(DT)
        out.append(((d.x - last[0]) ** 2 + (d.y - last[1]) ** 2) ** 0.5 / DT)
        last = (d.x, d.y)
    return out


def test_between_trees_it_gathers_speed_then_slows_to_land():
    d = duck()
    run_until(d, lambda: d.pose == "fly", STAY[1] + 1)
    flight = speeds(d)
    top = max(flight)
    assert flight[1] < top / 2 and flight[-1] < top / 2
    # But it springs off, and lands, still moving.
    assert flight[1] > 0 and flight[-1] > 0


def test_scared_off_it_gathers_speed_as_it_climbs():
    d = duck()
    d.scare(TREES[d.tree]["x"])
    run_until(d, lambda: d.pose == "fly")
    flight = speeds(d)
    # Against the last whole step: the very last is cut short where the flight ends.
    assert flight[1] < flight[-2] / 2


def test_flying_back_in_it_slows_to_land():
    d = duck()
    d.scare(TREES[d.tree]["x"])
    run_until(d, lambda: d.pose == "fly" and not d.leaving)
    flight = speeds(d)
    assert flight[-1] < flight[1] / 2
