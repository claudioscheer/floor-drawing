"""Load the command corpus and turn each sentence into one classifier example.

Numbers are masked. The same request written with a different measurement is one
example. The selection is part of the text, because "make this 3 m wide" is a
resize when something is selected and a clarification when it is not.
"""

from __future__ import annotations

import json
import random
import re
import sqlite3
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

from measures import find_pairs, split_host_and_request

NUMBER = re.compile(r"\d+(?:[.,]\d+)?")
HOST_NOTE = re.compile(r"host (\d+)x(\d+)")

LABELS: tuple[str, ...] = (
    "addObject",
    "addFloor",
    "renameFloor",
    "deleteFloor",
    "resize",
    "rename",
    "rotate",
    "delete",
    "duplicate",
    "suggest",
    "clarify:needs_selection",
    "clarify:needs_object",
    "clarify:needs_size",
    "clarify:needs_angle",
    "clarify:ambiguous",
    "clarify:incompatible",
    "clarify:does_not_fit",
    "refuse:unsupported",
    "refuse:out_of_domain",
    "refuse:help",
)


@dataclass(frozen=True)
class Example:
    """One unique request the classifier should label."""

    row_id: int
    lang: str
    template: str
    pattern: str
    selection: str
    features: str
    label: str


@dataclass(frozen=True)
class Split:
    """Train, validation, and test examples. A feature string is in only one of them."""

    train: list[Example]
    val: list[Example]
    test: list[Example]


def featurize(
    text: str,
    selection: str,
    host: tuple[int, int] | None = None,
) -> str:
    """
    @param text - The sentence the user typed
    @param selection - ``none`` or the selected object type
    @param host - Optional host width and depth in centimetres, from the page
    @returns Classifier input. Prose measurements are replaced with ``num``. Parsed centimetres stay in front.
    """
    parsed_host, request = split_host_and_request(text, find_pairs(text), host)
    masked = NUMBER.sub(" num ", text.lower())
    masked = " ".join(masked.split())
    parts = [f"selection {selection}"]
    if parsed_host is not None:
        parts.append(f"host {parsed_host[0]}x{parsed_host[1]}")
    if request is not None:
        parts.append(f"request {request[0]}x{request[1]}")
    parts.append(masked)
    return " | ".join(parts)


def label_of(outcome: str, reason: str | None, command_json: str | None) -> str:
    """
    @param outcome - ``execute``, ``suggest``, ``clarify``, or ``refuse``
    @param reason - Why a suggestion, clarification, or refusal was chosen
    @param command_json - Editor command for execute and suggest rows
    @returns The classifier label. A suggestion is its own label, so the model asks before applying it.
    """
    if outcome == "suggest":
        if not command_json:
            raise ValueError("suggest row has no command")
        return "suggest"
    if outcome == "execute":
        if not command_json:
            raise ValueError("execute row has no command")
        action = json.loads(command_json)["action"]
        if not isinstance(action, str) or action not in LABELS:
            raise ValueError(f"unknown action {action}")
        return action
    if outcome == "clarify":
        label = f"clarify:{reason}"
    elif outcome == "refuse":
        label = f"refuse:{reason}"
    else:
        raise ValueError(f"unknown outcome {outcome}")
    if label not in LABELS:
        raise ValueError(f"unknown label {label}")
    return label


def host_from_note(note: str | None) -> tuple[int, int] | None:
    """
    @param note - Corpus note that may contain ``host 1000x1000``
    @returns Host width and depth in centimetres, when the note records one
    """
    if note is None:
        return None
    match = HOST_NOTE.search(note)
    if match is None:
        return None
    return int(match.group(1)), int(match.group(2))


def load_rows(db_path: Path) -> list[Example]:
    """
    @param db_path - Path to ``floor-commands.sqlite``
    @returns One example per corpus row, before duplicate measurements are merged
    """
    connection = sqlite3.connect(db_path)
    connection.row_factory = sqlite3.Row
    rows = connection.execute(
        """
        SELECT id, lang, template, pattern, selection, text, outcome, reason, command_json, note
        FROM utterances
        ORDER BY id
        """
    ).fetchall()
    connection.close()
    examples: list[Example] = []
    for row in rows:
        examples.append(
            Example(
                row_id=int(row["id"]),
                lang=str(row["lang"]),
                template=str(row["template"]),
                pattern=str(row["pattern"]),
                selection=str(row["selection"]),
                features=featurize(
                    str(row["text"]),
                    str(row["selection"]),
                    host_from_note(None if row["note"] is None else str(row["note"])),
                ),
                label=label_of(row["outcome"], row["reason"], row["command_json"]),
            )
        )
    return examples


def dedupe(examples: list[Example]) -> tuple[list[Example], list[tuple[str, tuple[str, ...]]]]:
    """
    @param examples - Labeled rows, including repeated sizes of the same sentence
    @returns Unique examples, and features that were given more than one label
    """
    grouped: dict[str, list[Example]] = defaultdict(list)
    for example in examples:
        grouped[example.features].append(example)
    kept: list[Example] = []
    conflicts: list[tuple[str, tuple[str, ...]]] = []
    for features, members in grouped.items():
        labels = tuple(sorted({member.label for member in members}))
        if len(labels) > 1:
            conflicts.append((features, labels))
            continue
        kept.append(min(members, key=lambda member: member.row_id))
    kept.sort(key=lambda member: member.row_id)
    return kept, conflicts


def split_examples(examples: list[Example], seed: int = 42) -> Split:
    """
    @param examples - Unique examples
    @param seed - Shuffle seed. The same seed rebuilds the same split.
    @returns About 80% train, 10% validation, and 10% test, stratified by label
    """
    rng = random.Random(seed)
    by_label: dict[str, list[Example]] = defaultdict(list)
    for example in examples:
        by_label[example.label].append(example)
    train: list[Example] = []
    val: list[Example] = []
    test: list[Example] = []
    for items in by_label.values():
        shuffled = items[:]
        rng.shuffle(shuffled)
        count = len(shuffled)
        n_test = 1 if count >= 3 else 0
        n_val = 1 if count >= 4 else 0
        if count >= 20:
            n_test = max(n_test, round(count * 0.1))
            n_val = max(n_val, round(count * 0.1))
        if n_test + n_val >= count:
            n_test = 1 if count >= 3 else 0
            n_val = 1 if count - n_test >= 2 else 0
        test.extend(shuffled[:n_test])
        val.extend(shuffled[n_test : n_test + n_val])
        train.extend(shuffled[n_test + n_val :])
    for bucket in (train, val, test):
        bucket.sort(key=lambda item: item.row_id)
    return Split(train, val, test)


def label_counts(examples: list[Example]) -> dict[str, int]:
    """
    @param examples - Examples to count
    @returns How many examples each label has, highest first
    """
    return dict(Counter(example.label for example in examples).most_common())
