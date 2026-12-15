"""Playing fetch: the dog runs to the thrown toy, brings it back, drops it and waits."""

import pytest

from conftest import connect, disconnect
from server.dog import CARRY_TIME, DROP_DISTANCE, FETCH_SPEED, FOLLOW_DISTANCE, MOUTH, PICKUP, WAIT
from server.game import WORLD, Game
from server.store import Store
from server.toy import HELD_FRAME, Toy

DT = 1 / 60


@pytest.fixture
def game(tmp_path):
    store = Store(tmp_path / "postcards.sqlite3")
    game = Game(store)
    connect(game, "left")
    connect(game, "right")
    game.players["left"].x = 400
    game.players["right"].x = 600
    # Let the dog settle behind its owner, greeting done.
    run(game, 240)
    yield game
    store.close()


def run(game, frames):
    for _ in range(frames):
        game.step(DT)


def run_until(game, done, limit=60 * 60):
    for frame in range(limit):
        if done():
            return frame
        game.step(DT)
    raise AssertionError("never happened")


def throw(game, side, x, y=-30, vx=0, vy=0):
    assert game.handle(side, {"type": "grab"})["ok"]
    game.handle(side, {"type": "throw", "x": x, "y": y, "vx": vx, "vy": vy})


def test_fetches_a_throw_and_brings_it_back_to_the_throwers_feet(game):
    left = game.players["left"]
    throw(game, "left", left.x + 20, vx=500, vy=-400)
    assert game.dog.fetching and game.snapshot()["dog"]["fetching"]
    # It hesitates, then runs faster than a player can.
    start = game.dog.x
    run(game, 9)
    assert game.dog.x == start
    top = 0.0
    while game.toy.holder != "dog":
        before = game.dog.x
        game.step(DT)
        top = max(top, abs(game.dog.x - before) / DT)
        # Only off the ground.
        assert game.toy.holder != "dog" or game.toy.vy == 0
    assert top == pytest.approx(WORLD["speed"] * FETCH_SPEED, rel=0.02)
    assert top > WORLD["speed"]
    assert game.snapshot()["toy"]["holder"] == "dog"
    run_until(game, lambda: game.toy.holder is None)
    # Dropped from its mouth at the thrower's feet; it sits and waits.
    run_until(game, lambda: game.toy.resting)
    assert abs(game.toy.x - left.x) == pytest.approx(DROP_DISTANCE - MOUTH, abs=2)
    run(game, 30)
    assert game.dog.sitting and game.dog.fetching
    assert game.dog.flip_x == (left.x < game.dog.x)  # Looking at them.


def test_waits_on_the_ground_until_the_toy_lands(game):
    # The same throw on its own: steps until it first touches down.
    alone = Toy(WORLD, 500, y=-200, vy=-600)
    falling = 0
    while alone.y < 0:
        alone.update(DT)
        falling += 1
    throw(game, "left", 500, y=-200, vx=0, vy=-600)
    assert run_until(game, lambda: game.toy.holder == "dog") >= falling


def test_fetches_for_the_other_player_too_and_brings_it_to_them(game):
    right = game.players["right"]
    throw(game, "right", right.x - 20, vx=-500, vy=-300)
    run_until(game, lambda: game.toy.holder == "dog")
    run_until(game, lambda: game.toy.holder is None)
    run_until(game, lambda: game.toy.resting)
    assert abs(game.toy.x - right.x) < DROP_DISTANCE
    assert game.dog.fetching_for == "right"


def test_fetches_for_the_other_player_while_its_owner_is_away(game):
    disconnect(game, "left")
    right = game.players["right"]
    throw(game, "right", right.x - 20, vx=-400, vy=-300)
    assert game.snapshot()["dog"]["fetching"]  # Shown at full strength.
    run_until(game, lambda: game.toy.holder == "dog")
    run_until(game, lambda: game.toy.resting and game.toy.holder is None)
    assert abs(game.toy.x - right.x) < DROP_DISTANCE


def test_carries_it_all_the_way_however_long_the_walk(game):
    # From the far left to the far right of the world: longer than the 10 s a
    # silent player may hold the toy before it drops.
    game.players["right"].x = WORLD["maxX"] - 50
    throw(game, "right", 300, vx=-200, vy=-100)
    run_until(game, lambda: game.toy.holder == "dog")
    frames = run_until(game, lambda: game.toy.holder is None)
    assert frames > 10 * 60
    assert abs(game.toy.x - game.players["right"].x) < DROP_DISTANCE + 5


def test_brings_it_to_its_owner_if_the_thrower_leaves(game):
    right = game.players["right"]
    throw(game, "right", right.x - 20, vx=-500, vy=-300)
    run_until(game, lambda: game.toy.holder == "dog")
    disconnect(game, "right")
    run_until(game, lambda: game.toy.holder is None)
    run_until(game, lambda: game.toy.resting)
    assert abs(game.toy.x - game.players["left"].x) < DROP_DISTANCE


def test_drops_it_where_it_stands_if_everyone_leaves(game):
    throw(game, "right", 650, vx=300, vy=-300)
    run_until(game, lambda: game.toy.holder == "dog")
    for side in ("left", "right"):
        disconnect(game, side)
    game.step(DT)
    assert game.toy.holder is None and not game.dog.fetching
    run_until(game, lambda: game.toy.resting)


def test_the_toy_in_its_mouth_cannot_be_grabbed(game):
    throw(game, "left", 450, vx=300)
    run_until(game, lambda: game.toy.holder == "dog")
    assert game.handle("right", {"type": "grab"}) == {"type": "grabbed", "ok": False}
    game.handle("right", {"type": "hold", "x": 900, "y": -10})
    assert game.toy.holder == "dog"


def test_snatched_back_before_it_gets_there_it_gives_up_and_follows(game):
    throw(game, "left", 450, vx=400, vy=-400)
    run(game, 20)
    # By the thrower: no catch, no rally (one would keep it in the game: test_rally_dog.py).
    assert game.handle("left", {"type": "grab"})["ok"]
    game.step(DT)
    assert not game.dog.fetching
    # Back to following its owner, once they set off.
    left = game.players["left"]
    for _ in range(240):
        game.receive_inputs("left", {"inputs": [{"seq": left.received + 1, "direction": 1}]}, None)
        game.step(DT)
    run(game, 120)
    assert left.x - game.dog.x == pytest.approx(52, abs=1)


def test_waits_3_seconds_then_carries_it_along(game):
    left = game.players["left"]
    throw(game, "left", left.x + 20, vx=300)
    run_until(game, lambda: game.dog.mode == "wait")
    run(game, int((WAIT - 1) * 60))
    assert game.dog.mode == "wait" and game.dog.sitting
    run(game, 2 * 60)
    assert game.dog.mode == "carry"
    # Still by the toy while its player stands there: it hasn't picked it up yet.
    assert game.toy.free


def walk(game, side, way, frames):
    """The player at `side` walks `way` (-1 or 1) for `frames`, then stands."""
    player = game.players[side]
    for _ in range(frames):
        player.x += way * WORLD["speed"] * DT
        player.facing, player.moving = way, True
        game.step(DT)
    player.moving = False


def carrying(game, side="left"):
    throw(game, side, game.players[side].x + 20, vx=300)
    run_until(game, lambda: game.dog.mode == "wait")
    run_until(game, lambda: game.dog.mode == "carry")


def test_carries_the_toy_in_its_mouth_after_the_player_who_threw_it(game):
    left = game.players["left"]
    carrying(game)
    walk(game, "left", 1, 240)
    # Following them, the toy in its mouth, a little way behind as it does.
    assert game.toy.holder == "dog"
    assert 0 < left.x - game.dog.x < 120
    # They stop: it brings it to their feet, as after a fetch.
    run(game, 120)
    assert game.toy.free
    assert left.x - game.dog.x == pytest.approx(DROP_DISTANCE, abs=1)


def test_carries_it_after_the_other_player_too(game):
    right = game.players["right"]
    carrying(game, "right")
    walk(game, "right", 1, 240)
    assert game.toy.holder == "dog"
    assert 0 < right.x - game.dog.x < 120


def test_drops_it_when_they_stop_and_picks_it_up_when_they_go_on(game):
    carrying(game)
    walk(game, "left", 1, 240)
    assert game.toy.holder == "dog"
    run_until(game, lambda: not game.dog.moving and game.dog.grounded)
    run(game, 30)
    # Put down at its feet, where it can be had.
    assert game.toy.free
    run_until(game, lambda: game.toy.resting)
    assert abs(game.toy.x - game.dog.x) <= MOUTH + PICKUP
    walk(game, "left", 1, 120)
    assert game.toy.holder == "dog"


def test_turning_back_towards_it_it_brings_it_and_asks_to_play(game):
    left = game.players["left"]
    carrying(game)
    walk(game, "left", 1, 240)
    assert game.toy.holder == "dog"
    # They turn round: it runs to meet them with it, never sitting down on the way,
    # and drops it at their feet.
    turned_at = game.dog.x
    for _ in range(60):
        left.x -= WORLD["speed"] * DT
        left.facing, left.moving = -1, True
        game.step(DT)
        assert not game.dog.sitting
        if game.toy.free:
            break
    assert game.toy.free and game.dog.x > turned_at
    assert abs(left.x - game.dog.x) == pytest.approx(DROP_DISTANCE, abs=1)
    left.moving = False
    # Then it hops up once, asking them to throw it.
    hops = 0
    for _ in range(3 * 60):
        airborne = game.dog.y < 0
        game.step(DT)
        hops += not airborne and game.dog.y < 0
    assert hops == 1
    assert game.toy.free and game.dog.mode == "carry"


def test_walking_back_past_it_it_drops_it_where_they_meet_then_follows_with_it(game):
    left = game.players["left"]
    carrying(game)
    walk(game, "left", 1, 240)
    dropped_at = None
    for _ in range(3 * 60):
        left.x -= WORLD["speed"] * DT
        left.facing, left.moving = -1, True
        game.step(DT)
        if dropped_at is None and game.toy.free:
            dropped_at = game.dog.x
            assert abs(left.x - game.dog.x) <= DROP_DISTANCE + 1
    left.moving = False
    # Met and dropped it, then off after them with it again.
    assert dropped_at is not None
    assert game.toy.holder == "dog" and game.dog.x > left.x


def test_it_never_jumps_with_the_toy_in_its_mouth(game):
    carrying(game)
    held = 0
    for way in (1, -1, 1):
        player = game.players["left"]
        for _ in range(4 * 60):
            player.x += way * WORLD["speed"] * DT
            player.facing, player.moving = way, True
            game.step(DT)
            if game.toy.holder == "dog":
                held += 1
                assert game.dog.y == 0 and game.dog.jump_frame == 0
        player.moving = False
    # Long enough to have hopped a few times, were it not carrying.
    assert held > 8 * 60


def test_after_15_seconds_it_drops_it_for_good(game):
    left = game.players["left"]
    carrying(game)
    walk(game, "left", 1, int((CARRY_TIME - 1) * 60))
    assert game.toy.holder == "dog"
    walk(game, "left", 1, 2 * 60)
    assert game.toy.holder is None and not game.dog.fetching
    dropped_at = game.toy.x
    # It keeps following, and leaves the toy where it fell, stop or go.
    walk(game, "left", -1, 120)
    run(game, 120)
    walk(game, "left", 1, 300)
    run(game, 120)
    assert game.toy.holder is None and game.toy.x == dropped_at
    assert left.x - game.dog.x == pytest.approx(FOLLOW_DISTANCE, abs=1)


def test_standing_still_it_stays_by_the_toy_then_gives_up_on_it(game):
    carrying(game)
    run(game, int((CARRY_TIME + 1) * 60))
    assert game.toy.free and not game.dog.fetching


def test_the_toy_taken_from_by_its_feet_ends_the_carrying(game):
    left = game.players["left"]
    carrying(game)
    walk(game, "left", 1, 240)
    run_until(game, lambda: game.toy.free and game.toy.resting)
    assert game.handle("left", {"type": "grab"})["ok"]
    run(game, 30)
    assert game.dog.mode != "carry"
    # Thrown again: off it goes after it.
    game.handle("left", {"type": "throw", "x": left.x, "y": -30, "vx": 300, "vy": -300})
    assert game.dog.mode == "chase"


def test_picking_the_toy_up_keeps_it_waiting_and_another_throw_starts_again(game):
    left = game.players["left"]
    throw(game, "left", left.x + 20, vx=300)
    run_until(game, lambda: game.dog.mode == "wait")
    assert game.handle("left", {"type": "grab"})["ok"]
    for _ in range(int(WAIT + 5)):  # Held all this time: it keeps watching.
        game.handle("left", {"type": "hold", "x": left.x, "y": -30})
        run(game, 60)
    assert game.dog.mode == "wait"
    game.handle("left", {"type": "throw", "x": left.x, "y": -30, "vx": -400, "vy": -300})
    assert game.dog.mode == "chase"
    run_until(game, lambda: game.toy.holder == "dog")


def test_a_drop_right_by_it_is_still_fetched_and_brought_back(game):
    dog = game.dog
    throw(game, "left", dog.x + MOUTH, y=-5)
    run_until(game, lambda: game.toy.holder == "dog", limit=120)
    run_until(game, lambda: game.dog.mode == "wait")


def test_endless_snatching_never_leaves_it_stuck(game):
    for attempt in range(40):
        throw(game, "left", 450 + attempt % 7 * 30, vx=300, vy=-200)
        run(game, 5 + attempt % 30)
        if game.toy.holder == "dog":
            run_until(game, lambda: game.toy.holder is None)
        assert game.handle("right", {"type": "grab"})["ok"], attempt
        game.handle("right", {"type": "throw", "x": 600, "y": -10, "vx": 0, "vy": 0})
        if attempt % 3 == 0:
            game.handle("right", {"type": "grab"})
            game.handle("right", {"type": "throw", "x": 600, "y": -10, "vx": 0, "vy": 0})
    # Left alone, the last throw is fetched and brought back as usual.
    run_until(game, lambda: game.dog.mode == "wait")
    run_until(game, lambda: not game.dog.fetching)


def test_heads_for_where_a_toy_in_the_air_will_come_down(game):
    from server.dog import landing_x

    throw(game, "left", 420, y=-60, vx=100, vy=-700)
    landing = landing_x(game.toy)
    # High and slow: it gets there first and waits underneath, mouth at the spot.
    run_until(game, lambda: game.toy.y == 0 or not game.dog.moving and game.dog.x > 420)
    assert game.toy.y < 0
    assert abs(game.dog.x + MOUTH - landing) < 2


def test_scoops_up_a_toy_on_the_ground_without_stopping(game):
    throw(game, "left", 700, y=-5)
    run_until(game, lambda: game.toy.y == 0)
    run_until(game, lambda: game.toy.holder == "dog")
    assert abs(game.dog.velocity) > WORLD["speed"]


def test_a_throw_while_it_runs_brakes_it_rather_than_freezing_it(game):
    left = game.players["left"]
    for _ in range(90):
        game.receive_inputs("left", {"inputs": [{"seq": left.received + 1, "direction": 1}]}, None)
        game.step(DT)
    assert game.dog.moving
    throw(game, "left", left.x - 200, vx=-300)
    before = game.dog.x
    game.step(DT)
    assert game.dog.x > before  # Still carried forward a little, slowing.


@pytest.mark.parametrize("offset", [-30, -10, -3, 0, 3, 10, 15])
def test_a_toy_dropped_at_its_feet_is_picked_up_without_running_off(game, offset):
    # Between its body and its mouth, ahead or behind: no strip its mouth sweeps
    # running at it covers the toy, so it ran back and forth past it.
    dog = game.dog
    start = dog.x
    throw(game, "left", start + offset, y=0)
    run_until(game, lambda: game.toy.holder == "dog", limit=60)
    assert abs(dog.x - start) < 2 * MOUTH


def test_a_toy_dropped_by_the_dog_at_the_edge_of_the_world_is_picked_up(game):
    from server.dog import EDGE

    game.dog.x = EDGE
    game.dog.flip_x = True
    throw(game, "left", EDGE + 6, y=0)
    run_until(game, lambda: game.toy.holder == "dog", limit=60)


def test_the_dog_holds_the_toy_dangling_like_a_player_does(game):
    throw(game, "left", game.dog.x + 60, y=-30)  # It lands and settles flat first.
    run_until(game, lambda: game.toy.holder == "dog")
    assert game.snapshot()["toy"]["frame"] == HELD_FRAME


def test_the_dog_carries_the_toy_inside_the_world_at_its_far_edge(game):
    from server.dog import EDGE

    game.dog.x = WORLD["width"] - EDGE
    game.dog.flip_x = False
    throw(game, "left", WORLD["maxX"], y=0)
    run_until(game, lambda: game.toy.holder == "dog", limit=60)
    while game.toy.holder == "dog":
        assert game.toy.x <= WORLD["maxX"]
        game.step(DT)


def test_the_toy_is_always_carried_in_the_mouth_it_faces_with(game):
    throw(game, "left", game.dog.x + 10, y=0)
    right = game.players["right"]
    right.x = 200  # Far behind it: it turns back with the toy.
    game.dog.fetching_for = "right"
    run_until(game, lambda: game.toy.holder == "dog", limit=60)
    while game.toy.holder == "dog":
        facing = -1 if game.dog.flip_x else 1
        assert game.toy.x == pytest.approx(game.dog.x + facing * MOUTH)
        game.step(DT)


def test_a_greeting_due_when_a_fetch_starts_is_not_saved_for_later(game):
    disconnect(game, "left")
    game.step(DT)
    connect(game, "left")
    game.step(DT)  # Back: the greeting is a beat away...
    throw(game, "right", 650, vx=300, vy=-300)  # ...when a throw comes first.
    run_until(game, lambda: game.dog.mode == "wait")
    game.dog.wait_left = 0
    game.step(DT)
    assert not game.dog.fetching
    for _ in range(60):
        game.step(DT)
        assert game.dog.jump_frame == 0


def test_after_fetching_for_the_other_player_it_comes_back_to_its_still_owner(game):
    left, right = game.players["left"], game.players["right"]
    throw(game, "right", right.x + 20, vx=300)
    run_until(game, lambda: game.dog.mode == "wait")
    game.dog.wait_left = 0
    # Its owner never moves, yet it trots back over and stops behind them.
    run_until(game, lambda: not game.dog.fetching)
    run(game, 10 * 60)
    assert game.dog.x - left.x == pytest.approx(FOLLOW_DISTANCE, abs=1)


def test_its_owner_walking_off_while_it_waits_is_followed_once_it_is_done(game):
    left = game.players["left"]
    throw(game, "left", left.x + 20, vx=300)
    run_until(game, lambda: game.dog.mode == "wait")
    # The owner heads off the other way, then stands still.
    for _ in range(90):
        left.x -= WORLD["speed"] * DT
        left.facing, left.moving = -1, True
        game.step(DT)
    left.moving = False
    game.dog.wait_left = 0
    run_until(game, lambda: not game.dog.fetching)
    run(game, 10 * 60)
    # By them again (it brought them the toy on the way): not left out there.
    assert DROP_DISTANCE - 1 <= game.dog.x - left.x <= FOLLOW_DISTANCE + 1


def test_made_to_leave_the_toy_when_its_time_is_up_it_grumbles(game):
    carrying(game)
    before = game.snapshot()["dog"]["grumbles"]
    walk(game, "left", 1, int((CARRY_TIME + 1) * 60))
    assert game.snapshot()["dog"]["grumbles"] == before + 1


def test_the_toy_taken_off_it_is_no_cause_to_grumble(game):
    carrying(game)
    assert game.handle("left", {"type": "grab"})["ok"]
    run(game, int((CARRY_TIME + 1) * 60))
    assert game.snapshot()["dog"]["grumbles"] == 0
