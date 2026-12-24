"""The clothes cart: once open, each player buys their own clothes there and wears them."""

import sqlite3
from pathlib import Path

import pytest
from PIL import Image

from conftest import connect
from server.clothes import CLOTHES
from server.game import SHOP_LEEWAY, SIDES, WORLD, Game
from server.store import Store

CART, REACH = WORLD["clothesCart"]["x"], WORLD["clothesCart"]["reach"]
ART = Path(__file__).resolve().parent.parent / "assets/clothes"


@pytest.fixture
def store(tmp_path):
    store = Store(tmp_path / "postcards.sqlite3")
    yield store
    store.close()


@pytest.fixture
def game(store):
    game = Game(store)
    game.shop_open = True
    for side in SIDES:
        connect(game, side)
        game.players[side].x = CART
        game.pay(side, 100)
    return game


def player(game, side):
    state = next(p for p in game.snapshot()["players"] if p["side"] == side)
    return state["coins"], state["clothes"], state["wearing"]


def buy(game, side, item):
    return game.respond(side, {"type": "buy", "item": item})


def wear(game, side, item, on=True):
    return game.respond(side, {"type": "wear", "item": item, "on": on})


def test_the_cart_opens_its_shop_only_with_the_shopkeeper_there(game):
    assert game.respond("left", {"type": "interact"}) == {"type": "shop"}
    game.shop_open = False
    assert game.respond("left", {"type": "interact"}) is None
    assert buy(game, "left", "pyjamas")["type"] == "error"
    assert player(game, "left") == (100, [], None)


def test_buying_pays_the_price_puts_it_on_and_is_kept(game, store):
    assert buy(game, "left", "pyjamas") is None
    assert player(game, "left") == (60, ["pyjamas"], "pyjamas")
    assert player(game, "right") == (100, [], None)
    assert player(Game(store), "left") == (60, ["pyjamas"], "pyjamas")


def test_one_piece_is_worn_at_a_time_a_scarf_too(game):
    buy(game, "left", "blue-scarf")
    buy(game, "left", "pyjamas")
    owned = ["blue-scarf", "pyjamas"]
    assert player(game, "left") == (35, owned, "pyjamas")
    wear(game, "left", "blue-scarf")
    assert player(game, "left") == (35, owned, "blue-scarf")
    # Taking off a piece that isn't on changes nothing.
    wear(game, "left", "pyjamas", on=False)
    assert player(game, "left") == (35, owned, "blue-scarf")
    wear(game, "left", "blue-scarf", on=False)
    assert player(game, "left") == (35, owned, None)


def test_the_same_piece_is_never_paid_for_twice(game):
    buy(game, "right", "waistcoat")
    wear(game, "right", "waistcoat", on=False)
    assert buy(game, "right", "waistcoat") is None
    assert player(game, "right") == (60, ["waistcoat"], None)


def test_too_few_tintili_buy_nothing(game):
    game.pay("left", -61)
    assert buy(game, "left", "pyjamas")["message"] == "You need 40 tintili to buy that."
    assert player(game, "left") == (39, [], None)


@pytest.mark.parametrize("item", ["waistcoat", "crown", "", None, 3, ["pyjamas"]])
def test_only_the_players_own_clothes_are_sold(game, item):
    assert buy(game, "left", item)["type"] == "error"
    assert wear(game, "left", item)["type"] == "error"
    assert player(game, "left") == (100, [], None)


def test_clothes_not_bought_cannot_be_worn(game):
    assert wear(game, "left", "pyjamas")["message"] == "You don't have that yet."
    buy(game, "left", "pyjamas")
    assert wear(game, "left", "pyjamas", on=1)["type"] == "error"


def test_only_someone_at_the_cart_can_buy(game):
    game.players["left"].x = CART + REACH + SHOP_LEEWAY + 1
    assert buy(game, "left", "pyjamas")["message"] == "Return to the clothes cart."
    # Walking on as the shop opened, they can.
    game.players["left"].x -= 1
    assert buy(game, "left", "pyjamas") is None


def test_a_purchase_that_cannot_be_saved_changes_nothing(game, store):
    buy(game, "left", "dungarees")
    before = player(game, "left")

    def broken(*_):
        raise sqlite3.OperationalError("disk full")

    store._add_coins = broken
    assert buy(game, "left", "pyjamas")["type"] == "error"
    assert buy(game, "left", "pyjamas")["type"] == "error"
    del store._add_coins
    assert player(game, "left") == before == player(Game(store), "left")


def test_all_of_it_has_art_in_every_frame():
    for side, folder in (("left", "A"), ("right", "B")):
        for item in [*CLOTHES[side], "backpack"]:
            # The scarf is the same one for both, drawn once.
            drawn = "A" if item == "blue-scarf" else folder
            strip = Image.open(ART / drawn / f"{item}.png").convert("RGBA")
            assert strip.size == (19 * 64, 64)
            for frame in range(19):
                cut = strip.crop((frame * 64, 0, frame * 64 + 64, 64))
                assert cut.getchannel("A").getbbox(), (item, frame + 1)
