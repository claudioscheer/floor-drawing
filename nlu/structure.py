"""Turn a raw plan sentence into one JSON command.

The model reads the sentence with its digits left in place. The JSON keeps the
unit that was written, so a later check can convert metres and can ask before
applying feet. Centimetres in the corpus stay the editor's stored size.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass

from measures import MARKERS

UNIT_NAME = {
    "m": "m",
    "mt": "m",
    "mts": "m",
    "meter": "m",
    "meters": "m",
    "metro": "m",
    "metros": "m",
    "cm": "cm",
    "cms": "cm",
    "centimeter": "cm",
    "centimeters": "cm",
    "centimetro": "cm",
    "centimetros": "cm",
    "centímetro": "cm",
    "centímetros": "cm",
    "ft": "ft",
    "foot": "ft",
    "feet": "ft",
    "pé": "ft",
    "pés": "ft",
    "pie": "ft",
    "pies": "ft",
}

_UNIT = (
    r"centímetros|centimetros|centímetro|centimetro|centimeters|centimeter|"
    r"metros|metro|meters|meter|pés|pies|feet|foot|cms|cm|mts|mt|pé|pie|ft|m"
)
_LENGTH = re.compile(
    rf"(?P<whole>\d+)\s*(?:metros|metro|meters|meter|mts|mt|m)\s*(?P<rest>\d{{1,2}})(?:\s*(?:cms|cm))?(?!\d)"
    rf"|(?P<num>\d+(?:[.,]\d+)?)\s*(?P<unit>{_UNIT})(?![A-Za-zÀ-ÿ])",
    re.IGNORECASE,
)
_BARE = re.compile(r"(?P<num>\d+(?:[.,]\d+)?)(?!\d)")
_JOIN = re.compile(r"\s*(?:by|x|×|por)\s*", re.IGNORECASE)
_WRITTEN = re.compile(
    r"written(?:\s+width\s+(?P<wv>\d+(?:\.\d+)?)\s+(?P<wu>m|cm|ft))?"
    r"(?:\s+depth\s+(?P<dv>\d+(?:\.\d+)?)\s+(?P<du>m|cm|ft))?"
    r"(?:\s+height\s+(?P<hv>\d+(?:\.\d+)?)\s+(?P<hu>m|cm|ft))?",
    re.IGNORECASE,
)
_WIDTH_WORD = re.compile(
    r"\b(wide|width|largura|ancho)\b",
    re.IGNORECASE,
)
_DEPTH_WORD = re.compile(
    r"\b(deep|depth|long|profundidade|comprimento|fondo|largo)\b",
    re.IGNORECASE,
)
_HEIGHT_WORD = re.compile(
    r"\b(high|tall|height|ceiling|altura|alto|pé-direito|pe-direito|pé direito|pe direito)\b",
    re.IGNORECASE,
)
_HEIGHT_BEFORE = re.compile(
    r"\b(height|ceiling|altura|alto|pé-direito|pe-direito|pé direito|pe direito)\b(?:\s+de|\s+of)?\s*$",
    re.IGNORECASE,
)
# A terrain is a flat area. Everything else drawn in the plan can name a height.
HAS_HEIGHT = frozenset({"room", "furniture", "wall", "door", "window"})
_ADD_WORD = re.compile(
    r"\b(add|place|put|insert|create|adiciona|coloca|põe|pon|añade|agrega|cria|crear)\b",
    re.IGNORECASE,
)
_FLOOR_WORD = re.compile(
    r"\b(floor|story|storey|level|andar|piso|planta|nível|nivel)\b",
    re.IGNORECASE,
)

HOST_NOTE = re.compile(r"host (\d+)x(\d+)")


@dataclass(frozen=True)
class Quantity:
    """One length as it should appear in the JSON."""

    value: int | float
    unit: str
    start: int
    end: int


@dataclass(frozen=True)
class Noun:
    """A catalog object named in the sentence."""

    type: str
    name: str
    start: int


def _number(raw: str) -> int | float:
    value = float(raw.replace(",", "."))
    if abs(value - round(value)) < 1e-6:
        return int(round(value))
    return round(value, 2)


def _quantity(value: int | float, unit: str, start: int, end: int) -> Quantity:
    return Quantity(value, UNIT_NAME[unit.lower()], start, end)


def _lengths(text: str) -> list[Quantity]:
    found: list[Quantity] = []
    for match in _LENGTH.finditer(text):
        if match.group("whole") is not None:
            whole = int(match.group("whole"))
            rest = int(match.group("rest"))
            value = round(whole + rest / 100, 2)
            if value == int(value):
                value = int(value)
            found.append(Quantity(value, "m", match.start(), match.end()))
            continue
        found.append(_quantity(_number(match.group("num")), match.group("unit"), match.start(), match.end()))
    return found


def _bare_pair(text: str) -> tuple[Quantity, Quantity] | None:
    """A pair with no unit uses the editor rule: below 10 is metres, otherwise centimetres."""
    match = _BARE.search(text)
    if match is None:
        return None
    join = _JOIN.match(text, match.end())
    if join is None:
        return None
    second = _BARE.match(text, join.end())
    if second is None:
        return None
    if _LENGTH.search(text[match.start() : second.end()]):
        return None

    def bare(number: str, start: int, end: int) -> Quantity:
        value = _number(number)
        unit = "m" if float(value) < 10 else "cm"
        return Quantity(value, unit, start, end)

    return bare(match.group("num"), match.start(), match.end()), bare(
        second.group("num"), second.start(), second.end()
    )


def _written(note: str | None) -> tuple[Quantity | None, Quantity | None, Quantity | None]:
    if not note:
        return None, None, None
    match = _WRITTEN.search(note)
    if match is None:
        return None, None, None
    width = None
    depth = None
    height = None
    if match.group("wv") and match.group("wu"):
        width = Quantity(_number(match.group("wv")), match.group("wu").lower(), 0, 0)
    if match.group("dv") and match.group("du"):
        depth = Quantity(_number(match.group("dv")), match.group("du").lower(), 0, 0)
    if match.group("hv") and match.group("hu"):
        height = Quantity(_number(match.group("hv")), match.group("hu").lower(), 0, 0)
    return width, depth, height


def _chains(text: str) -> list[list[Quantity]]:
    """Lengths joined by by/x/por. A chain of three is width, depth, then height."""
    lengths = _lengths(text)
    if not lengths:
        bare = _bare_pair(text)
        return [list(bare)] if bare is not None else []
    chains: list[list[Quantity]] = []
    index = 0
    while index < len(lengths):
        chain = [lengths[index]]
        while True:
            join = _JOIN.match(text, chain[-1].end)
            if join is None:
                break
            nxt: Quantity | None = None
            for cursor in range(index + len(chain), len(lengths)):
                candidate = lengths[cursor]
                if candidate.start < join.end():
                    continue
                if text[join.end() : candidate.start].strip() == "":
                    nxt = candidate
                break
            if nxt is None:
                break
            chain.append(nxt)
        chains.append(chain)
        index += len(chain)
    return chains


def _marker_at(text: str) -> int:
    lowered = text.lower()
    positions = [lowered.find(marker) for marker in MARKERS if marker in lowered]
    return min(positions) if positions else -1


def request_and_host(
    text: str, note: str | None
) -> tuple[Quantity | None, Quantity | None, Quantity | None, tuple[Quantity, Quantity] | None]:
    """
    @param text - Raw sentence
    @param note - Optional ``written width 2.4 m depth 90 cm height 0.85 m`` override
    @returns Request width, depth, height, and the host pair when the sentence has one
    """
    written_width, written_depth, written_height = _written(note)
    chains = _chains(text)
    marker_at = _marker_at(text)
    request_chain: list[Quantity] | None = None
    host_chain: list[Quantity] | None = None
    if marker_at >= 0 and chains:
        before = [chain for chain in chains if chain[-1].end <= marker_at]
        after = [chain for chain in chains if chain[0].start >= marker_at]
        if before:
            request_chain = before[-1]
        if after:
            host_chain = after[0]
        if request_chain is None and len(after) >= 2:
            host_chain = after[0]
            request_chain = after[1]
    else:
        paired = [chain for chain in chains if len(chain) >= 2]
        request_chain = paired[0] if paired else None
    width = written_width
    depth = written_depth
    height = written_height
    used: set[int] = set()
    if request_chain is not None and len(request_chain) >= 2:
        if width is None:
            width = request_chain[0]
        if depth is None:
            depth = request_chain[1]
        if height is None and len(request_chain) >= 3:
            height = request_chain[2]
        used.update(quantity.start for quantity in request_chain)
    host: tuple[Quantity, Quantity] | None = None
    if host_chain is not None and len(host_chain) >= 2:
        host = (host_chain[0], host_chain[1])
        used.update(quantity.start for quantity in host_chain)
    for quantity in _lengths(text):
        if quantity.start in used:
            continue
        follow = text[quantity.end : quantity.end + 48]
        cut = re.search(r"\d", follow)
        if cut is not None:
            follow = follow[: cut.start()]
        before = text[max(0, quantity.start - 32) : quantity.start]
        if height is None and (_HEIGHT_WORD.search(follow) or _HEIGHT_BEFORE.search(before)):
            height = quantity
        elif width is None and _WIDTH_WORD.search(follow):
            width = quantity
        elif depth is None and _DEPTH_WORD.search(follow):
            depth = quantity
    return width, depth, height, host


def centimetres(quantity: Quantity) -> float:
    """
    @param quantity - One JSON length
    @returns The same length in centimetres
    """
    if quantity.unit == "m":
        return float(quantity.value) * 100
    if quantity.unit == "ft":
        return float(quantity.value) * 30.48
    return float(quantity.value)


def _close(quantity: Quantity, cm: int | None) -> bool:
    if cm is None:
        return False
    return abs(centimetres(quantity) - cm) <= 1.5


def _from_cm(cm: int | None) -> dict[str, int | str] | None:
    if cm is None:
        return None
    if cm % 100 == 0:
        return {"value": cm // 100, "unit": "m"}
    return {"value": cm, "unit": "cm"}


def _json_qty(quantity: Quantity | None, cm: int | None) -> dict[str, int | float | str] | None:
    if quantity is not None and (cm is None or _close(quantity, cm)):
        return {"value": quantity.value, "unit": quantity.unit}
    return _from_cm(cm)


_NOUNS: tuple[tuple[str, str, dict[str, str]], ...] = (
    ("guarda-roupa", "furniture", {"en": "Wardrobe", "pt": "Guarda-roupa", "es": "Armario"}),
    ("wardrobe", "furniture", {"en": "Wardrobe", "pt": "Guarda-roupa", "es": "Armario"}),
    ("escrivaninha", "furniture", {"en": "Desk", "pt": "Escrivaninha", "es": "Escritorio"}),
    ("escritorio", "furniture", {"en": "Desk", "pt": "Escrivaninha", "es": "Escritorio"}),
    ("habitación", "room", {"en": "Bedroom", "pt": "Quarto", "es": "Habitación"}),
    ("habitacion", "room", {"en": "Bedroom", "pt": "Quarto", "es": "Habitación"}),
    ("bedroom", "room", {"en": "Bedroom", "pt": "Quarto", "es": "Habitación"}),
    ("cozinha", "room", {"en": "Kitchen", "pt": "Cozinha", "es": "Cocina"}),
    ("cocina", "room", {"en": "Kitchen", "pt": "Cozinha", "es": "Cocina"}),
    ("kitchen", "room", {"en": "Kitchen", "pt": "Cozinha", "es": "Cocina"}),
    ("quarto", "room", {"en": "Bedroom", "pt": "Quarto", "es": "Habitación"}),
    ("terreno", "terrain", {"en": "Terrain", "pt": "Terreno", "es": "Terreno"}),
    ("terrain", "terrain", {"en": "Terrain", "pt": "Terreno", "es": "Terreno"}),
    ("parede", "wall", {"en": "Wall", "pt": "Parede", "es": "Pared"}),
    ("pared", "wall", {"en": "Wall", "pt": "Parede", "es": "Pared"}),
    ("wall", "wall", {"en": "Wall", "pt": "Parede", "es": "Pared"}),
    ("janela", "window", {"en": "Window", "pt": "Janela", "es": "Ventana"}),
    ("ventana", "window", {"en": "Window", "pt": "Janela", "es": "Ventana"}),
    ("window", "window", {"en": "Window", "pt": "Janela", "es": "Ventana"}),
    ("puerta", "door", {"en": "Door", "pt": "Porta", "es": "Puerta"}),
    ("porta", "door", {"en": "Door", "pt": "Porta", "es": "Puerta"}),
    ("door", "door", {"en": "Door", "pt": "Porta", "es": "Puerta"}),
    ("sofá", "furniture", {"en": "Sofa", "pt": "Sofá", "es": "Sofá"}),
    ("sofa", "furniture", {"en": "Sofa", "pt": "Sofá", "es": "Sofá"}),
    ("cama", "furniture", {"en": "Bed", "pt": "Cama", "es": "Cama"}),
    ("bed", "furniture", {"en": "Bed", "pt": "Cama", "es": "Cama"}),
    ("mesa", "furniture", {"en": "Table", "pt": "Mesa", "es": "Mesa"}),
    ("table", "furniture", {"en": "Table", "pt": "Mesa", "es": "Mesa"}),
    ("desk", "furniture", {"en": "Desk", "pt": "Escrivaninha", "es": "Escritorio"}),
)


def find_noun(text: str, lang: str) -> Noun | None:
    """
    @param text - Raw sentence
    @param lang - ``en``, ``pt``, or ``es``, used to pick the catalog name
    @returns The longest catalog object named in the sentence
    """
    return _longest_noun(text.lower(), lang)


def _longest_noun(lowered: str, lang: str) -> Noun | None:
    best: tuple[int, Noun] | None = None
    for phrase, object_type, names in _NOUNS:
        start = lowered.find(phrase)
        if start < 0:
            continue
        end = start + len(phrase)
        if end < len(lowered) and lowered[end].isalpha():
            continue
        if start > 0 and lowered[start - 1].isalpha():
            continue
        noun = Noun(object_type, names.get(lang, names["en"]), start)
        if best is None or len(phrase) > best[0]:
            best = (len(phrase), noun)
    return None if best is None else best[1]


def host_from_note(note: str | None) -> tuple[int, int] | None:
    """
    @param note - Corpus note that may contain ``host 1000x1000``
    @returns Host width and depth in centimetres
    """
    if note is None:
        return None
    match = HOST_NOTE.search(note)
    if match is None:
        return None
    return int(match.group(1)), int(match.group(2))


def _length_text(cm: int) -> str:
    if cm % 100 == 0:
        return f"{cm // 100} m"
    return f"{cm} cm"


def render_input(text: str, selection: str, note: str | None = None) -> str:
    """
    @param text - Raw sentence, digits included
    @param selection - ``none`` or the selected object type
    @param note - Optional host note from the corpus or the page
    @returns The text the model reads
    """
    lines = [f"selection {selection}"]
    host = host_from_note(note)
    if host is not None:
        lines.append(f"host {_length_text(host[0])} by {_length_text(host[1])}")
    lines.append(text.strip())
    return "\n".join(lines)


def _dump(payload: dict[str, object]) -> str:
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":"))


def _command_json(command_json: str | None) -> dict[str, object] | None:
    if not command_json:
        return None
    parsed = json.loads(command_json)
    if not isinstance(parsed, dict):
        return None
    return parsed


def _allows_height(block: dict[str, object]) -> bool:
    action = str(block.get("action") or "")
    if action in ("addFloor", "resize"):
        return True
    if action == "addObject":
        return block.get("type") in HAS_HEIGHT
    return False


def _attach_sizes(
    block: dict[str, object],
    text: str,
    note: str | None,
    width_cm: int | None,
    depth_cm: int | None,
    rise_cm: int | None = None,
) -> None:
    width, depth, height, host = request_and_host(text, note)
    if not _allows_height(block):
        height = None
        rise_cm = None
    width_json = _json_qty(width, width_cm)
    depth_json = _json_qty(depth, depth_cm)
    height_json = _json_qty(height, rise_cm)
    if width_json is not None:
        block["width"] = width_json
    if depth_json is not None:
        block["depth"] = depth_json
    if height_json is not None:
        block["height"] = height_json
    if host is not None:
        block["host"] = {
            "width": {"value": host[0].value, "unit": host[0].unit},
            "depth": {"value": host[1].value, "unit": host[1].unit},
        }


def _inferred_command(text: str, lang: str, outcome: str) -> dict[str, object] | None:
    if outcome in ("refuse",):
        return None
    noun = find_noun(text, lang)
    if noun is not None:
        block: dict[str, object] = {"action": "addObject", "type": noun.type, "name": noun.name}
        _attach_sizes(block, text, None, None, None)
        return block
    if _FLOOR_WORD.search(text):
        block = {"action": "addFloor"}
        _attach_sizes(block, text, None, None, None)
        return block
    if _ADD_WORD.search(text):
        block = {"action": "addObject"}
        _attach_sizes(block, text, None, None, None)
        return block
    width, depth, height, _host = request_and_host(text, None)
    if width is not None or depth is not None or height is not None:
        block = {"action": "resize"}
        _attach_sizes(block, text, None, None, None)
        return block
    return None


def render_target(
    text: str,
    lang: str,
    outcome: str,
    reason: str | None,
    command_json: str | None,
    note: str | None = None,
) -> str:
    """
    @param text - Raw sentence
    @param lang - Sentence language, used when a clarification has no stored command
    @param outcome - ``execute``, ``suggest``, ``clarify``, or ``refuse``
    @param reason - Why a suggestion, clarification, or refusal was chosen
    @param command_json - Stored editor command, or nothing for clarify and refuse
    @param note - Optional written-size override
    @returns One compact JSON object
    """
    payload: dict[str, object] = {"outcome": outcome}
    if reason:
        payload["reason"] = reason
    command = _command_json(command_json)
    block: dict[str, object] | None
    if command is None:
        block = _inferred_command(text, lang, outcome)
        if block is not None and note and _WRITTEN.search(note):
            _attach_sizes(block, text, note, None, None)
    else:
        action = str(command["action"])
        block = {"action": action}
        if action == "addObject":
            block["type"] = command["type"]
            block["name"] = command["name"]
            _attach_sizes(
                block,
                text,
                note,
                _cm_field(command.get("widthCm")),
                _cm_field(command.get("heightCm")),
                _cm_field(command.get("riseCm")),
            )
        elif action == "resize":
            _attach_sizes(
                block,
                text,
                note,
                _cm_field(command.get("widthCm")),
                _cm_field(command.get("heightCm")),
                _cm_field(command.get("riseCm")),
            )
        elif action == "rotate":
            block["degrees"] = command["degrees"]
        elif action in ("rename", "renameFloor"):
            block["name"] = command["name"]
        elif action == "addFloor":
            _attach_sizes(block, text, note, None, None)
    if block is not None:
        payload["command"] = block
    return _dump(payload)


def _cm_field(value: object) -> int | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return None


def parse_output(raw: str) -> dict[str, object] | None:
    """
    @param raw - Text the model generated
    @returns The JSON object, or nothing when it is not a JSON object
    """
    start = raw.find("{")
    end = raw.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        parsed = json.loads(raw[start : end + 1])
    except json.JSONDecodeError:
        return None
    if not isinstance(parsed, dict):
        return None
    return parsed


def same_command(gold: dict[str, object], pred: dict[str, object]) -> bool:
    """
    @param gold - Expected JSON
    @param pred - Parsed model JSON
    @returns Whether the outcome, the action, and the written sizes match
    """
    if gold.get("outcome") != pred.get("outcome"):
        return False
    if gold.get("reason") != pred.get("reason"):
        return False
    gold_command = gold.get("command")
    pred_command = pred.get("command")
    if gold_command is None:
        return True
    if not isinstance(gold_command, dict) or not isinstance(pred_command, dict):
        return False
    for key in ("action", "type", "name", "degrees"):
        if key in gold_command and gold_command.get(key) != pred_command.get(key):
            return False
    for key in ("width", "depth", "host"):
        if key in gold_command and gold_command.get(key) != pred_command.get(key):
            return False
    if gold_command.get("height") != pred_command.get("height"):
        return False
    return True
