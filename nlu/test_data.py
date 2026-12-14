"""Tests for corpus loading, number masking, and the train/validation/test split."""

from pathlib import Path

from data import LABELS, dedupe, featurize, label_counts, label_of, load_rows, split_examples

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "corpus" / "floor-commands.sqlite"


def test_number_masking_keeps_selection() -> None:
    masked = featurize("make this 2,4 m by 90 cm", "furniture")
    same = featurize("make this 2.4 m by 90 cm", "furniture")
    assert masked == same
    assert masked == "selection furniture | request 240x90 | make this num m by num cm"
    hosted = featurize("add a sofa that is 24 m by 24 m", "room", (1000, 1000))
    assert hosted.startswith("selection room | host 1000x1000 | request 2400x2400 |")


def test_labels_cover_actions_clarifications_and_refusals() -> None:
    assert label_of("execute", None, '{"action":"addFloor"}') == "addFloor"
    assert label_of("suggest", "typo", '{"action":"addObject","type":"furniture"}') == "suggest"
    assert label_of("suggest", "unit_conversion", '{"action":"addObject","type":"furniture"}') == "suggest"
    assert label_of("clarify", "needs_selection", None) == "clarify:needs_selection"
    assert label_of("refuse", "help", None) == "refuse:help"


def test_duplicate_sizes_collapse_and_conflicts_are_kept_out() -> None:
    from data import Example

    sofa = Example(1, "en", "add-sofa", "exact", "none", "selection none | add a sofa num", "addObject")
    same = Example(2, "en", "add-sofa", "size_variant", "none", "selection none | add a sofa num", "addObject")
    clash = Example(3, "en", "other", "exact", "none", "selection none | add a sofa num", "addFloor")
    other = Example(4, "pt", "add-floor", "exact", "none", "selection none | adiciona um andar", "addFloor")
    kept, conflicts = dedupe([sofa, same, clash, other])
    assert conflicts == [("selection none | add a sofa num", ("addFloor", "addObject"))]
    assert [item.row_id for item in kept] == [4]


def test_corpus_has_every_label_and_a_disjoint_split() -> None:
    rows = load_rows(DB)
    unique, conflicts = dedupe(rows)
    assert conflicts == []
    assert len(unique) < len(rows)
    assert len(unique) > 2000
    counts = label_counts(unique)
    assert set(counts) == set(LABELS)
    split = split_examples(unique, seed=42)
    train = {item.features for item in split.train}
    val = {item.features for item in split.val}
    test = {item.features for item in split.test}
    assert train.isdisjoint(val)
    assert train.isdisjoint(test)
    assert val.isdisjoint(test)
    assert len(train) + len(val) + len(test) == len(unique)
    for label in LABELS:
        assert any(item.label == label for item in split.train)
        assert any(item.label == label for item in split.test)
