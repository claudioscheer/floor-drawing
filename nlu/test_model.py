"""Reload the saved classifier and check that the held-out scores are real."""

import json
from pathlib import Path

import torch

from data import LABELS, dedupe, load_rows
from evaluate import PROBES, run_probes, scores
from train import build_model, evaluate_split

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "nlu" / "output" / "intent"
DB = ROOT / "corpus" / "floor-commands.sqlite"


def test_saved_metrics_clear_the_bar() -> None:
    report = json.loads((OUT / "metrics.json").read_text(encoding="utf-8"))
    assert report["fit"] == "ok"
    assert float(report["test"]["macro_f1"]) >= 0.85
    assert float(report["test"]["accuracy"]) >= 0.9
    assert float(report["train"]["macro_f1"]) - float(report["test"]["macro_f1"]) <= 0.08
    assert int(report["probes_correct"]) >= len(PROBES) - 1


def test_reloaded_model_matches_the_held_out_split() -> None:
    report = json.loads((OUT / "metrics.json").read_text(encoding="utf-8"))
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model, tokenizer, label_to_id, id_to_label = build_model(OUT, device)
    unique, conflicts = dedupe(load_rows(DB))
    assert conflicts == []
    wanted = set(report["test_ids"])
    test = [example for example in unique if example.row_id in wanted]
    assert len(test) == len(wanted)
    metric, _predicted = evaluate_split(model, tokenizer, test, label_to_id, id_to_label, device, 32)
    assert abs(float(metric["macro_f1"]) - float(report["test"]["macro_f1"])) <= 0.01
    assert set(metric["per_class_f1"]) == set(LABELS)
    probes = run_probes(model, tokenizer, device, label_to_id, id_to_label)
    wrong = [probe for probe in probes if not probe["correct"]]
    assert len(wrong) <= 1
    rescored = scores(
        [str(probe["expected"]) for probe in probes],
        [str(probe["predicted"]) for probe in probes],
        list(LABELS),
    )
    assert float(rescored["accuracy"]) >= 0.9
