"""Coverage checks for the multilingual Colab training package."""

from edit_data import LABELS, LANGS, SPLIT_SIZES, dataset, diversity


def test_balanced_unique_examples_and_separate_patterns():
    seen_requests = set()
    seen_patterns = set()
    for split, size in enumerate(SPLIT_SIZES):
        batch = dataset(split, size)
        stats = diversity(batch)
        assert stats["labels"] == {label: size * len(LANGS) for label in LABELS}
        assert stats["languages"] == {lang: size * len(LABELS) for lang in LANGS}
        requests = {s.lower().rstrip("?.!") for *_, s in batch}
        patterns = {(lang, label, family) for lang, label, family, _ in batch}
        assert len(requests) == len(batch)
        assert seen_requests.isdisjoint(requests)
        assert seen_patterns.isdisjoint(patterns)
        seen_requests.update(requests)
        seen_patterns.update(patterns)
