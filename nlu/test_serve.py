"""Tests for the intent demo page request, without loading the model."""

from demo import RequestError, answer, page, read_request


def test_page_includes_the_form_and_examples() -> None:
    html = page()
    assert "<textarea" in html
    assert "adiciona um andar" in html
    assert "add a sofa with 2m by 2 metros" in html
    assert 'value="furniture"' in html
    assert "/predict" in html
    assert ">Classify<" in html
    structure = page(structure=True)
    assert "JSON command the model proposes" in structure
    assert ">Propose<" in structure


def test_empty_sentence_is_rejected() -> None:
    status, payload = answer(b'{"text":"  ","selection":"none"}', lambda text, selection: {})
    assert status == 400
    assert payload["error"] == "Type a sentence first."


def test_unknown_selection_is_rejected() -> None:
    try:
        read_request(b'{"text":"add a floor","selection":"roof"}')
    except RequestError as error:
        assert "selection" in str(error)
    else:
        raise AssertionError("expected a request error")


def test_host_size_is_centimetres() -> None:
    _text, _selection, host = read_request(
        b'{"text":"add a sofa","selection":"room","hostWidthM":10,"hostDepthM":10}'
    )
    assert host == (1000, 1000)


def test_predict_result_is_returned() -> None:
    def predict(text: str, selection: str, host: tuple[int, int] | None) -> dict[str, object]:
        assert text == "add a floor"
        assert selection == "none"
        assert host is None
        return {
            "features": "selection none | add a floor",
            "label": "addFloor",
            "confidence": 0.99,
            "scores": [{"label": "addFloor", "probability": 0.99}],
        }

    status, payload = answer(b'{"text":" add   a floor ","selection":"none"}', predict)
    assert status == 200
    assert payload["label"] == "addFloor"
