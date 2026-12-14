"""Tests for the JSON command rendered from a raw sentence."""

import json

from structure import parse_output, render_input, render_target, same_command


def _target(text: str, outcome: str, reason: str | None, command: dict | None, note: str | None = None) -> dict:
    raw = render_target(
        text,
        "en",
        outcome,
        reason,
        None if command is None else json.dumps(command),
        note,
    )
    parsed = parse_output(raw)
    assert parsed is not None
    return parsed


def test_mixed_metre_spellings_keep_the_written_unit() -> None:
    parsed = _target(
        "add a sofa with 2m by 2 metros",
        "execute",
        None,
        {"action": "addObject", "type": "furniture", "name": "Sofa", "widthCm": 200, "heightCm": 200},
    )
    assert parsed["outcome"] == "execute"
    assert parsed["command"]["width"] == {"value": 2, "unit": "m"}
    assert parsed["command"]["depth"] == {"value": 2, "unit": "m"}
    assert "height" not in parsed["command"]
    assert parsed["command"]["name"] == "Sofa"


def test_feet_stay_feet_on_a_suggestion() -> None:
    parsed = _target(
        "add a sofa with 6 feet by 3 feet",
        "suggest",
        "unit_conversion",
        {"action": "addObject", "type": "furniture", "name": "Sofa", "widthCm": 183, "heightCm": 91},
    )
    assert parsed["outcome"] == "suggest"
    assert parsed["reason"] == "unit_conversion"
    assert parsed["command"]["width"] == {"value": 6, "unit": "ft"}
    assert parsed["command"]["depth"] == {"value": 3, "unit": "ft"}


def test_a_forbidden_selection_still_records_the_request() -> None:
    parsed = _target("add a sofa with 2m by 2 metros", "clarify", "incompatible", None)
    assert parsed == {
        "outcome": "clarify",
        "reason": "incompatible",
        "command": {
            "action": "addObject",
            "type": "furniture",
            "name": "Sofa",
            "width": {"value": 2, "unit": "m"},
            "depth": {"value": 2, "unit": "m"},
        },
    }


def test_spoken_lengths_use_the_written_note() -> None:
    parsed = _target(
        "add a sofa that is two point four meters by ninety centimeters",
        "execute",
        None,
        {"action": "addObject", "type": "furniture", "name": "Sofa", "widthCm": 240, "heightCm": 90},
        "written width 2.4 m depth 90 cm",
    )
    assert parsed["command"]["width"] == {"value": 2.4, "unit": "m"}
    assert parsed["command"]["depth"] == {"value": 90, "unit": "cm"}


def test_one_side_resize_and_a_host_that_is_too_small() -> None:
    resize = _target(
        "please set the chosen piece to 3.5 m wide",
        "execute",
        None,
        {"action": "resize", "widthCm": 350, "heightCm": None},
    )
    assert resize["command"] == {"action": "resize", "width": {"value": 3.5, "unit": "m"}}
    fitted = _target(
        "add a bed with 5 m by 3 m inside a 4 m by 3 m room",
        "clarify",
        "does_not_fit",
        None,
    )
    assert fitted["command"]["width"] == {"value": 5, "unit": "m"}
    assert fitted["command"]["depth"] == {"value": 3, "unit": "m"}
    assert fitted["command"]["host"] == {
        "width": {"value": 4, "unit": "m"},
        "depth": {"value": 3, "unit": "m"},
    }


def test_input_keeps_the_raw_digits_and_the_selection() -> None:
    source = render_input("add a sofa with 2m by 2 metros", "none", "host 1000x1000")
    assert source == "selection none\nhost 10 m by 10 m\nadd a sofa with 2m by 2 metros"


def test_height_follows_the_object() -> None:
    room = _target(
        "add a bedroom that is 4 m by 3 m by 2.7 m",
        "execute",
        None,
        {"action": "addObject", "type": "room", "name": "Bedroom", "widthCm": 400, "heightCm": 300, "riseCm": 270},
    )
    assert room["command"]["width"] == {"value": 4, "unit": "m"}
    assert room["command"]["depth"] == {"value": 3, "unit": "m"}
    assert room["command"]["height"] == {"value": 2.7, "unit": "m"}
    sofa = _target(
        "add a sofa 2.4 m wide, 90 cm deep, and 85 cm high",
        "execute",
        None,
        {"action": "addObject", "type": "furniture", "name": "Sofa", "widthCm": 240, "heightCm": 90, "riseCm": 85},
    )
    assert sofa["command"]["height"] == {"value": 85, "unit": "cm"}
    door = _target(
        "add a door that is 90 cm wide and 2.1 m high",
        "execute",
        None,
        {"action": "addObject", "type": "door", "name": "Door", "widthCm": 90, "heightCm": None, "riseCm": 210},
    )
    assert door["command"]["width"] == {"value": 90, "unit": "cm"}
    assert door["command"]["height"] == {"value": 2.1, "unit": "m"}
    assert "depth" not in door["command"]
    terrain = _target(
        "add a terrain that is 20 m by 15 m",
        "execute",
        None,
        {"action": "addObject", "type": "terrain", "name": "Terrain", "widthCm": 2000, "heightCm": 1500},
    )
    assert terrain["command"]["width"] == {"value": 20, "unit": "m"}
    assert terrain["command"]["depth"] == {"value": 15, "unit": "m"}
    assert "height" not in terrain["command"]
    refused = _target("add a terrain that is 20 m by 15 m by 3 m", "refuse", "unsupported", None)
    assert refused == {"outcome": "refuse", "reason": "unsupported"}
    ceiling = _target(
        "make this 2.7 m high",
        "execute",
        None,
        {"action": "resize", "widthCm": None, "heightCm": None, "riseCm": 270},
    )
    assert ceiling["command"] == {"action": "resize", "height": {"value": 2.7, "unit": "m"}}
    story = _target("add a floor with 12 m by 10 m and 3 m high", "execute", None, {"action": "addFloor"})
    assert story["command"]["height"] == {"value": 3, "unit": "m"}
    spoken = _target(
        "adiciona um quarto com pé-direito de 2,7 m e 4 m por 3 m",
        "execute",
        None,
        {"action": "addObject", "type": "room", "name": "Quarto", "widthCm": 400, "heightCm": 300, "riseCm": 270},
        None,
    )
    assert spoken["command"]["width"] == {"value": 4, "unit": "m"}
    assert spoken["command"]["depth"] == {"value": 3, "unit": "m"}
    assert spoken["command"]["height"] == {"value": 2.7, "unit": "m"}


def test_same_command_accepts_the_gold_json() -> None:
    gold = _target(
        "add a sofa with 2m by 2 metros",
        "execute",
        None,
        {"action": "addObject", "type": "furniture", "name": "Sofa", "widthCm": 200, "heightCm": 200},
    )
    assert same_command(gold, gold)
    assert parse_output("not json") is None
