"""Reload the saved text-to-JSON model and check the recorded probes."""

import json
from pathlib import Path

from structure import parse_output, same_command
from train_structure import StructurePredictor, generate_texts

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "nlu" / "output" / "structure"


def _report() -> dict[str, object]:
    path = OUT / "metrics.json"
    assert path.is_file(), "structure model has no metrics.json"
    report = json.loads(path.read_text(encoding="utf-8"))
    assert isinstance(report, dict)
    return report


def test_saved_structure_metrics_clear_the_bar() -> None:
    report = _report()
    test = report["test"]
    assert isinstance(test, dict)
    assert report["fit"] == "ok"
    assert float(test["json_rate"]) >= 0.95
    assert float(test["outcome_accuracy"]) >= 0.9
    assert float(test["size_accuracy"]) >= 0.8
    assert int(report["probes_correct"]) >= int(report["probes_total"]) - 1


def test_reloaded_structure_model_matches_saved_probes() -> None:
    report = _report()
    probes = report["probes"]
    assert isinstance(probes, list) and probes
    predictor = StructurePredictor(OUT)
    sources = [str(row["source"]) for row in probes]
    generated = generate_texts(
        predictor.model,
        predictor.tokenizer,
        sources,
        predictor.device,
        predictor.source_len,
        predictor.target_len,
    )
    wrong = 0
    for row, text in zip(probes, generated, strict=True):
        gold = parse_output(str(row["gold"]))
        pred = parse_output(text)
        correct = gold is not None and pred is not None and same_command(gold, pred)
        assert correct == bool(row["correct"])
        wrong += int(not correct)
    assert wrong <= 1
