"""Tests for size parsing used by the classifier input and the demo page."""

from measures import exceeds, find_pairs, split_host_and_request


def test_mixed_units_become_centimetres() -> None:
    pairs = find_pairs("add a sofa that is 2,4 m by 90 cm")
    assert [(pair.width_cm, pair.height_cm) for pair in pairs] == [(240, 90)]
    pairs = find_pairs("add a floor to this room with 24m by 24m")
    assert [(pair.width_cm, pair.height_cm) for pair in pairs] == [(2400, 2400)]


def test_inside_splits_request_and_host() -> None:
    text = "add a sofa that is 24 m by 24 m inside a 10 m by 10 m room"
    host, request = split_host_and_request(text, find_pairs(text))
    assert request == (2400, 2400)
    assert host == (1000, 1000)
    assert exceeds(host, request)


def test_a_smaller_object_fits() -> None:
    text = "adiciona um sofá de 2,4 m por 0,9 m dentro de uma sala de 10 m por 10 m"
    host, request = split_host_and_request(text, find_pairs(text))
    assert request == (240, 90)
    assert host == (1000, 1000)
    assert not exceeds(host, request)


def test_compact_metre_and_bare_numbers() -> None:
    pairs = find_pairs("add a sofa 2m40 by 90cm")
    assert [(pair.width_cm, pair.height_cm) for pair in pairs] == [(240, 90)]
    pairs = find_pairs("add a sofa 2 m 40 cm by 90 cm")
    assert [(pair.width_cm, pair.height_cm) for pair in pairs] == [(240, 90)]
    pairs = find_pairs("add a sofa 2.4 mts by 90 cms")
    assert [(pair.width_cm, pair.height_cm) for pair in pairs] == [(240, 90)]
    pairs = find_pairs("add a sofa 2 by 3")
    assert [(pair.width_cm, pair.height_cm) for pair in pairs] == [(200, 300)]
    pairs = find_pairs("add a sofa 240 by 90")
    assert [(pair.width_cm, pair.height_cm) for pair in pairs] == [(240, 90)]
    assert not exceeds((1000, 1000), (1000, 1000))
    assert exceeds((1000, 1000), (2400, 900))


def test_page_host_overrides_the_sentence() -> None:
    text = "add a sofa that is 24 m by 24 m"
    host, request = split_host_and_request(text, find_pairs(text), (1000, 1000))
    assert request == (2400, 2400)
    assert host == (1000, 1000)
