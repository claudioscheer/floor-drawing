"""Read metre and centimetre sizes out of a request.

The classifier sees these centimetre values in its input. It does not have to
recover a digit from the prose. A host size is set only when the sentence puts
one size inside another, or when the page supplies the host.
"""

from __future__ import annotations

import re

METRE_UNITS = {"m", "mt", "mts", "meter", "meters", "metro", "metros"}
CM_UNITS = {
    "cm",
    "cms",
    "centimeter",
    "centimeters",
    "centimetro",
    "centimetros",
    "centímetro",
    "centímetros",
}
_METRE = r"metros|metro|meters|meter|mts|mt|m"
_CM = (
    r"centímetros|centimetros|centímetro|centimetro|centimeters|centimeter|cms|cm"
)
# `2m40` and `2 m 40 cm` are one length. A plain `2.4 m` stays on the second branch.
_LENGTH = re.compile(
    rf"(?P<whole>\d+)\s*(?:{_METRE})\s*(?P<rest>\d{{1,2}})(?:\s*(?:{_CM}))?"
    rf"|(?P<num>\d+(?:[.,]\d+)?)\s*(?P<unit>{_CM}|{_METRE})?",
    re.IGNORECASE,
)
_JOIN = re.compile(r"\s*(?:by|x|×|por)\s*", re.IGNORECASE)
MARKERS = (
    "inside",
    "dentro",
    "in this",
    "in a",
    "on this",
    "on a",
    "em um",
    "em uma",
    "numa",
    "num ",
    "en un",
    "en una",
)


class SizePair:
    """One width and depth, in centimetres, and where it sits in the sentence."""

    def __init__(self, width_cm: int, height_cm: int, start: int, end: int) -> None:
        self.width_cm = width_cm
        self.height_cm = height_cm
        self.start = start
        self.end = end


def _to_cm(raw: str, unit: str | None, other: str | None) -> int:
    number = float(raw.replace(",", "."))
    chosen = (unit or other or "").lower()
    if chosen in METRE_UNITS:
        return int(round(number * 100))
    if chosen in CM_UNITS:
        return int(round(number))
    if number < 10:
        return int(round(number * 100))
    return int(round(number))


def _explicit_unit(match: re.Match[str]) -> str | None:
    """
    @param match - One length match
    @returns The unit that match stated, or cm when it was `2m40`
    """
    if match.group("whole") is not None:
        return "cm"
    unit = match.group("unit")
    return unit.lower() if unit else None


def _length_cm(match: re.Match[str], inherited: str | None) -> int:
    """
    @param match - One length match
    @param inherited - Unit from the other side of the pair, when this side omitted one
    @returns The length in centimetres
    """
    whole = match.group("whole")
    if whole is not None:
        return int(whole) * 100 + int(match.group("rest"))
    return _to_cm(match.group("num"), match.group("unit"), inherited)


def find_pairs(text: str) -> list[SizePair]:
    """
    @param text - Sentence that may contain sizes
    @returns Each width-by-depth pair, in order
    """
    found: list[SizePair] = []
    pos = 0
    while pos < len(text):
        first = _LENGTH.search(text, pos)
        if first is None:
            break
        join = _JOIN.match(text, first.end())
        second = _LENGTH.match(text, join.end()) if join is not None else None
        if join is None or second is None:
            pos = first.start() + 1
            continue
        width = _length_cm(first, _explicit_unit(second))
        height = _length_cm(second, _explicit_unit(first))
        found.append(SizePair(width, height, first.start(), second.end()))
        pos = second.end()
    return found


def split_host_and_request(
    text: str,
    pairs: list[SizePair],
    host: tuple[int, int] | None = None,
) -> tuple[tuple[int, int] | None, tuple[int, int] | None]:
    """
    @param text - Original sentence
    @param pairs - Pairs found in that sentence
    @param host - Host size supplied by the page, in centimetres. It wins over the sentence.
    @returns Host size, then requested size. Either may be missing.
    """
    lowered = text.lower()
    marker_at = min((lowered.find(marker) for marker in MARKERS if marker in lowered), default=-1)
    request: tuple[int, int] | None = None
    parsed_host: tuple[int, int] | None = None
    if marker_at >= 0 and pairs:
        before = [pair for pair in pairs if pair.end <= marker_at]
        after = [pair for pair in pairs if pair.start >= marker_at]
        if before and after:
            request = (before[-1].width_cm, before[-1].height_cm)
            parsed_host = (after[0].width_cm, after[0].height_cm)
        elif after and not before and len(after) >= 2:
            parsed_host = (after[0].width_cm, after[0].height_cm)
            request = (after[1].width_cm, after[1].height_cm)
        elif before and not after:
            request = (before[-1].width_cm, before[-1].height_cm)
    elif len(pairs) >= 1:
        request = (pairs[0].width_cm, pairs[0].height_cm)
    if host is not None:
        parsed_host = host
    return parsed_host, request


def exceeds(host: tuple[int, int] | None, request: tuple[int, int] | None) -> bool:
    """
    @param host - Container width and depth in centimetres
    @param request - Requested width and depth in centimetres
    @returns Whether the request is larger than the host on either side
    """
    if host is None or request is None:
        return False
    return request[0] > host[0] or request[1] > host[1]
