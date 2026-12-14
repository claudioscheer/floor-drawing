"""Fine-tune the floor-plan intent classifier with PyTorch.

The encoder is multilingual MiniLM. The training loop, loss, and optimizer are PyTorch.
Validation macro F1 decides when to stop. The test split is scored once, after that choice.
"""

from __future__ import annotations

import argparse
import json
import random
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import torch
from torch import nn
from torch.utils.data import DataLoader, Dataset
from transformers import AutoModel, AutoTokenizer, get_linear_schedule_with_warmup

from data import LABELS, Example, Split, dedupe, label_counts, load_rows, split_examples
from evaluate import judge_fit, pattern_accuracy, predict, run_probes, scores
from model import IntentModel, freeze_bottom

MODEL_NAME = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
MAX_LENGTH = 64
SEED = 42


class IntentDataset(Dataset):
    """Pairs of feature text and label ids."""

    def __init__(self, examples: list[Example], label_to_id: dict[str, int]) -> None:
        self.examples = examples
        self.label_to_id = label_to_id

    def __len__(self) -> int:
        return len(self.examples)

    def __getitem__(self, index: int) -> tuple[str, int]:
        example = self.examples[index]
        return example.features, self.label_to_id[example.label]


def collate(batch: list[tuple[str, int]], tokenizer) -> dict[str, torch.Tensor]:
    """
    @param batch - Text and label pairs
    @param tokenizer - Encoder tokenizer
    @returns Padded token tensors and label ids
    """
    texts, labels = zip(*batch, strict=True)
    encoded = tokenizer(
        list(texts),
        padding=True,
        truncation=True,
        max_length=MAX_LENGTH,
        return_tensors="pt",
    )
    encoded["labels"] = torch.tensor(labels, dtype=torch.long)
    return encoded


@dataclass
class RunResult:
    """Best weights from one training run, judged on validation macro F1."""

    state: dict[str, torch.Tensor]
    dropout: float
    frozen_layers: int
    learning_rate: float
    epochs_ran: int
    best_epoch: int
    best_val_f1: float
    history: list[dict[str, float | int]]


def set_seed(seed: int) -> None:
    """
    @param seed - Value used for Python and PyTorch
    """
    random.seed(seed)
    torch.manual_seed(seed)
    torch.backends.cudnn.deterministic = True
    torch.backends.cudnn.benchmark = False
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def class_weights(examples: list[Example], label_to_id: dict[str, int]) -> torch.Tensor:
    """
    @param examples - Training examples
    @param label_to_id - Label name to class index
    @returns Square-root balanced weights, mean 1, so rare labels matter without taking over
    """
    counts = Counter(example.label for example in examples)
    total = len(examples)
    raw = []
    for label in LABELS:
        count = counts[label]
        if count <= 0:
            raise ValueError(f"training split has no {label} examples")
        raw.append((total / (len(LABELS) * count)) ** 0.5)
    mean = sum(raw) / len(raw)
    ordered = [raw[LABELS.index(label)] / mean for label, _index in sorted(label_to_id.items(), key=lambda item: item[1])]
    return torch.tensor(ordered, dtype=torch.float32)


def make_loader(
    examples: list[Example],
    label_to_id: dict[str, int],
    tokenizer,
    batch_size: int,
    shuffle: bool,
) -> DataLoader:
    """
    @param examples - Split to iterate
    @param label_to_id - Label name to class index
    @param tokenizer - Encoder tokenizer
    @param batch_size - Examples per step
    @param shuffle - Shuffle training batches
    @returns A PyTorch data loader
    """
    return DataLoader(
        IntentDataset(examples, label_to_id),
        batch_size=batch_size,
        shuffle=shuffle,
        collate_fn=lambda batch: collate(batch, tokenizer),
    )


def run_epoch(
    model: IntentModel,
    loader: DataLoader,
    device: torch.device,
    optimizer: torch.optim.Optimizer | None,
    scheduler,
    criterion: nn.Module,
) -> float:
    """
    @param model - Classifier
    @param loader - Training or evaluation batches
    @param device - ``cuda`` or ``cpu``
    @param optimizer - Present while training, absent while measuring loss
    @param scheduler - Learning-rate schedule, stepped only while training
    @param criterion - Weighted cross-entropy
    @returns Mean loss
    """
    training = optimizer is not None
    model.train(training)
    total = 0.0
    seen = 0
    for batch in loader:
        input_ids = batch["input_ids"].to(device)
        attention_mask = batch["attention_mask"].to(device)
        labels = batch["labels"].to(device)
        with torch.set_grad_enabled(training):
            logits = model(input_ids, attention_mask)
            loss = criterion(logits, labels)
            if training:
                assert optimizer is not None
                optimizer.zero_grad(set_to_none=True)
                loss.backward()
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                optimizer.step()
                if scheduler is not None:
                    scheduler.step()
        total += float(loss.item()) * labels.size(0)
        seen += int(labels.size(0))
    return total / seen


def fit(
    split: Split,
    tokenizer,
    device: torch.device,
    label_to_id: dict[str, int],
    id_to_label: dict[int, str],
    batch_size: int,
    dropout: float,
    frozen_layers: int,
    learning_rate: float,
    max_epochs: int,
    patience: int,
) -> RunResult:
    """
    @param split - Train and validation examples. The test split is not read here.
    @param tokenizer - Encoder tokenizer
    @param device - ``cuda`` or ``cpu``
    @param label_to_id - Label name to class index
    @param id_to_label - Class index to label name
    @param batch_size - Examples per step
    @param dropout - Dropout before the classification head
    @param frozen_layers - Bottom encoder blocks to leave unchanged
    @param learning_rate - AdamW learning rate
    @param max_epochs - Upper bound. Validation F1 can stop the run earlier.
    @param patience - Epochs without a validation gain before stopping
    @returns The weights with the best validation macro F1
    """
    encoder = AutoModel.from_pretrained(MODEL_NAME)
    model = IntentModel(encoder, len(LABELS), dropout).to(device)
    freeze_bottom(model, frozen_layers)
    train_loader = make_loader(split.train, label_to_id, tokenizer, batch_size, shuffle=True)
    val_loader = make_loader(split.val, label_to_id, tokenizer, batch_size, shuffle=False)
    weights = class_weights(split.train, label_to_id).to(device)
    criterion = nn.CrossEntropyLoss(weight=weights, label_smoothing=0.05)
    optimizer = torch.optim.AdamW(
        (parameter for parameter in model.parameters() if parameter.requires_grad),
        lr=learning_rate,
        weight_decay=0.01,
    )
    steps = max_epochs * len(train_loader)
    warmup = max(1, int(steps * 0.1))
    scheduler = get_linear_schedule_with_warmup(optimizer, warmup, steps)
    history: list[dict[str, float | int]] = []
    best_f1 = -1.0
    best_epoch = 0
    best_state = {name: tensor.detach().cpu().clone() for name, tensor in model.state_dict().items()}
    stale = 0
    for epoch in range(1, max_epochs + 1):
        train_loss = run_epoch(model, train_loader, device, optimizer, scheduler, criterion)
        val_loss = run_epoch(model, val_loader, device, None, None, criterion)
        expected, predicted = predict(model, val_loader, device, id_to_label)
        val_f1 = float(scores(expected, predicted, list(LABELS))["macro_f1"])
        history.append(
            {
                "epoch": epoch,
                "train_loss": round(train_loss, 4),
                "val_loss": round(val_loss, 4),
                "val_macro_f1": round(val_f1, 4),
            }
        )
        print(
            f"epoch {epoch} train_loss {train_loss:.4f} val_loss {val_loss:.4f} val_macro_f1 {val_f1:.4f}",
            flush=True,
        )
        if val_f1 > best_f1 + 0.002:
            best_f1 = val_f1
            best_epoch = epoch
            best_state = {name: tensor.detach().cpu().clone() for name, tensor in model.state_dict().items()}
            stale = 0
        else:
            stale += 1
            if stale >= patience:
                break
    return RunResult(best_state, dropout, frozen_layers, learning_rate, len(history), best_epoch, best_f1, history)


def load_result(model: IntentModel, result: RunResult) -> None:
    """
    @param model - Classifier to receive the saved weights
    @param result - Best run
    """
    model.load_state_dict(result.state)


def save_model(model: IntentModel, tokenizer, out: Path, config: dict[str, object]) -> None:
    """
    @param model - Trained classifier
    @param tokenizer - Encoder tokenizer
    @param out - Directory that receives the encoder, the head, and the config
    @param config - Label list and training settings
    """
    out.mkdir(parents=True, exist_ok=True)
    model.encoder.save_pretrained(out / "encoder")
    tokenizer.save_pretrained(out / "encoder")
    torch.save(model.head.state_dict(), out / "head.pt")
    (out / "config.json").write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")


def build_model(out: Path, device: torch.device) -> tuple[IntentModel, AutoTokenizer, dict[str, int], dict[int, str]]:
    """
    @param out - Directory written by :func:`save_model`
    @param device - ``cuda`` or ``cpu``
    @returns The model, tokenizer, and both label maps
    """
    config = json.loads((out / "config.json").read_text(encoding="utf-8"))
    labels = [str(label) for label in config["labels"]]
    tokenizer = AutoTokenizer.from_pretrained(out / "encoder")
    encoder = AutoModel.from_pretrained(out / "encoder")
    model = IntentModel(encoder, len(labels), float(config["dropout"])).to(device)
    model.head.load_state_dict(torch.load(out / "head.pt", map_location=device, weights_only=True))
    model.eval()
    label_to_id = {label: index for index, label in enumerate(labels)}
    id_to_label = {index: label for label, index in label_to_id.items()}
    return model, tokenizer, label_to_id, id_to_label


def evaluate_split(
    model: IntentModel,
    tokenizer,
    examples: list[Example],
    label_to_id: dict[str, int],
    id_to_label: dict[int, str],
    device: torch.device,
    batch_size: int,
) -> tuple[dict[str, object], list[str]]:
    """
    @param model - Trained classifier
    @param tokenizer - Encoder tokenizer
    @param examples - Examples to score
    @param label_to_id - Label name to class index
    @param id_to_label - Class index to label name
    @param device - ``cuda`` or ``cpu``
    @param batch_size - Examples per step
    @returns Metric dict and the predicted labels
    """
    loader = make_loader(examples, label_to_id, tokenizer, batch_size, shuffle=False)
    expected, predicted = predict(model, loader, device, id_to_label)
    metric = scores(expected, predicted, list(LABELS))
    metric["pattern_accuracy"] = pattern_accuracy(examples, predicted)
    return metric, predicted


def train(db_path: Path, out: Path) -> dict[str, object]:
    """
    @param db_path - Corpus SQLite file
    @param out - Where to write the model and ``metrics.json``
    @returns The metric report
    """
    set_seed(SEED)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    rows = load_rows(db_path)
    unique, conflicts = dedupe(rows)
    if conflicts:
        raise SystemExit(f"{len(conflicts)} features have conflicting labels, so training stopped")
    split = split_examples(unique, SEED)
    for label in LABELS:
        if not any(example.label == label for example in split.train):
            raise SystemExit(f"training split is missing {label}")
    label_to_id = {label: index for index, label in enumerate(LABELS)}
    id_to_label = {index: label for label, index in label_to_id.items()}
    tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
    batch_size = 16
    print(
        f"device {device} rows {len(rows)} unique {len(unique)} "
        f"train {len(split.train)} val {len(split.val)} test {len(split.test)}",
        flush=True,
    )
    settings = [
        {"dropout": 0.1, "frozen_layers": 0, "learning_rate": 2e-5, "max_epochs": 8, "patience": 2},
        {"dropout": 0.3, "frozen_layers": 6, "learning_rate": 2e-5, "max_epochs": 8, "patience": 2},
        {"dropout": 0.1, "frozen_layers": 0, "learning_rate": 5e-5, "max_epochs": 10, "patience": 3},
    ]
    # The first run is the normal fine-tune. Later runs are used only if that one
    # underfits or overfits, and validation F1 picks the winner.
    chosen: RunResult | None = None
    chosen_model: IntentModel | None = None
    attempts: list[dict[str, object]] = []
    for index, setting in enumerate(settings):
        if index > 0 and chosen is not None:
            train_metric, _predicted = evaluate_split(
                chosen_model, tokenizer, split.train, label_to_id, id_to_label, device, batch_size
            )
            fit_name = judge_fit(float(train_metric["macro_f1"]), chosen.best_val_f1)
            if fit_name == "ok":
                break
            if fit_name == "overfit" and index != 1:
                continue
            if fit_name == "underfit" and index != 2:
                continue
        print(f"start run dropout {setting['dropout']} frozen {setting['frozen_layers']}", flush=True)
        try:
            result = fit(
                split,
                tokenizer,
                device,
                label_to_id,
                id_to_label,
                batch_size,
                float(setting["dropout"]),
                int(setting["frozen_layers"]),
                float(setting["learning_rate"]),
                int(setting["max_epochs"]),
                int(setting["patience"]),
            )
        except torch.cuda.OutOfMemoryError:
            torch.cuda.empty_cache()
            batch_size = max(8, batch_size // 2)
            print(f"out of memory, retrying with batch {batch_size}", flush=True)
            result = fit(
                split,
                tokenizer,
                device,
                label_to_id,
                id_to_label,
                batch_size,
                float(setting["dropout"]),
                int(setting["frozen_layers"]),
                float(setting["learning_rate"]),
                int(setting["max_epochs"]),
                int(setting["patience"]),
            )
        attempts.append(
            {
                "dropout": result.dropout,
                "frozen_layers": result.frozen_layers,
                "learning_rate": result.learning_rate,
                "epochs_ran": result.epochs_ran,
                "best_epoch": result.best_epoch,
                "best_val_macro_f1": round(result.best_val_f1, 4),
                "history": result.history,
            }
        )
        if chosen is None or result.best_val_f1 > chosen.best_val_f1:
            chosen = result
            encoder = AutoModel.from_pretrained(MODEL_NAME)
            chosen_model = IntentModel(encoder, len(LABELS), result.dropout).to(device)
            load_result(chosen_model, result)
    if chosen is None or chosen_model is None:
        raise SystemExit("training produced no model")
    train_metric, _train_pred = evaluate_split(
        chosen_model, tokenizer, split.train, label_to_id, id_to_label, device, batch_size
    )
    val_metric, _val_pred = evaluate_split(
        chosen_model, tokenizer, split.val, label_to_id, id_to_label, device, batch_size
    )
    test_metric, _test_pred = evaluate_split(
        chosen_model, tokenizer, split.test, label_to_id, id_to_label, device, batch_size
    )
    probes = run_probes(chosen_model, tokenizer, device, label_to_id, id_to_label)
    fit_name = judge_fit(float(train_metric["macro_f1"]), float(test_metric["macro_f1"]))
    config = {
        "model_name": MODEL_NAME,
        "max_length": MAX_LENGTH,
        "labels": list(LABELS),
        "dropout": chosen.dropout,
        "frozen_layers": chosen.frozen_layers,
        "learning_rate": chosen.learning_rate,
    }
    save_model(chosen_model, tokenizer, out, config)
    report: dict[str, object] = {
        "device": str(device),
        "rows": len(rows),
        "unique": len(unique),
        "split": {"train": len(split.train), "val": len(split.val), "test": len(split.test)},
        "label_counts": label_counts(unique),
        "attempts": attempts,
        "chosen": {
            "dropout": chosen.dropout,
            "frozen_layers": chosen.frozen_layers,
            "learning_rate": chosen.learning_rate,
            "best_epoch": chosen.best_epoch,
        },
        "train": train_metric,
        "val": val_metric,
        "test": test_metric,
        "fit": fit_name,
        "probes_correct": sum(1 for probe in probes if probe["correct"]),
        "probes_total": len(probes),
        "probes": probes,
        "test_ids": [example.row_id for example in split.test],
    }
    (out / "metrics.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(
        f"test accuracy {test_metric['accuracy']} macro_f1 {test_metric['macro_f1']} fit {fit_name} "
        f"probes {report['probes_correct']}/{report['probes_total']}",
        flush=True,
    )
    return report


def main() -> None:
    """Train from the corpus database and write the model next to the metrics."""
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", type=Path, default=root / "corpus" / "floor-commands.sqlite")
    parser.add_argument("--out", type=Path, default=root / "nlu" / "output" / "intent")
    args = parser.parse_args()
    report = train(args.db, args.out)
    if report["fit"] != "ok":
        raise SystemExit(f"model fit is {report['fit']}")
    if int(report["probes_correct"]) < int(report["probes_total"]) - 1:
        raise SystemExit("too many probe sentences were classified wrong")


if __name__ == "__main__":
    main()
