"""Metrics and a handful of sentences the trained classifier must get right."""

from __future__ import annotations

from collections import Counter

import torch
from sklearn.metrics import accuracy_score, classification_report, f1_score
from torch.utils.data import DataLoader

from data import Example, featurize

PROBES: tuple[tuple[str, str, str], ...] = (
    ("none", "add a sofa that is 2.4 m by 90 cm", "addObject"),
    ("none", "add a floor", "addFloor"),
    ("none", "rename the floor to Ground", "renameFloor"),
    ("none", "delete this floor", "deleteFloor"),
    ("furniture", "make this 3 m wide", "resize"),
    ("none", "make this 3 m wide", "clarify:needs_selection"),
    ("furniture", "rename this to Guest bed", "rename"),
    ("furniture", "rotate this 90 degrees", "rotate"),
    ("furniture", "delete this", "delete"),
    ("furniture", "duplicate this", "duplicate"),
    ("furniture", "make this bigger", "clarify:needs_size"),
    ("none", "add something 2 m wide", "clarify:needs_object"),
    ("furniture", "rotate this a bit", "clarify:needs_angle"),
    ("furniture", "change it", "clarify:ambiguous"),
    ("none", "add a staircase", "refuse:unsupported"),
    ("none", "draw a dragon", "refuse:out_of_domain"),
    ("none", "what can you do", "refuse:help"),
    ("none", "adiciona um sofá de 2,4 m por 90 cm", "addObject"),
    ("none", "adiciona um andar", "addFloor"),
    ("none", "desenha um dragão", "refuse:out_of_domain"),
    ("none", "añade un sofá de 2,4 m por 90 cm", "addObject"),
    ("none", "agrega un piso", "addFloor"),
    ("none", "dibuja un dragón", "refuse:out_of_domain"),
    ("none", "add a sfa", "suggest"),
    ("door", "add a floor to this room with 24 m by 24 m", "clarify:incompatible"),
    ("terrain", "add a floor on this terrain", "addFloor"),
    ("room", "add a sofa that is 24 m by 24 m inside a 10 m by 10 m room", "clarify:does_not_fit"),
    ("room", "add a sofa that is 2.4 m by 0.9 m inside a 10 m by 10 m room", "addObject"),
    ("door", "add a sofa", "clarify:incompatible"),
    ("room", "add a sofa", "addObject"),
    ("room", "add a bedroom", "clarify:incompatible"),
    ("room", "add a new story to this room", "addFloor"),
    ("furniture", "delete this floor", "deleteFloor"),
    ("door", "rename the floor to Ground", "renameFloor"),
    ("wall", "add a door", "addObject"),
    ("terrain", "add a wall", "clarify:incompatible"),
    ("none", "rename this", "clarify:needs_selection"),
    ("furniture", "rename the chosen object", "clarify:needs_object"),
    ("room", "please place a bed in the drawing", "addObject"),
    ("door", "please place a bed in the drawing", "clarify:incompatible"),
    ("room", "please add a staircase beside this", "refuse:unsupported"),
    ("none", "please place a bed 6 feet by 4 feet", "suggest"),
    ("door", "please place a bed 6 feet by 4 feet", "clarify:incompatible"),
    ("room", "add a bed that measures 5 m by 3 m inside a 4 m by 3 m room", "clarify:does_not_fit"),
    ("room", "add a bed that measures 4 m by 3 m inside a 10 m by 8 m room", "addObject"),
)


def scores(expected: list[str], predicted: list[str], labels: list[str]) -> dict[str, float | dict[str, float]]:
    """
    @param expected - Gold labels
    @param predicted - Predicted labels
    @param labels - Full label list, so a missing class still appears in the report
    @returns Accuracy, macro F1, weighted F1, and per-class F1
    """
    report = classification_report(
        expected,
        predicted,
        labels=labels,
        output_dict=True,
        zero_division=0,
    )
    per_class = {label: round(float(report[label]["f1-score"]), 4) for label in labels}
    support = {label: int(report[label]["support"]) for label in labels}
    return {
        "accuracy": round(float(accuracy_score(expected, predicted)), 4),
        "macro_f1": round(float(f1_score(expected, predicted, labels=labels, average="macro", zero_division=0)), 4),
        "weighted_f1": round(float(f1_score(expected, predicted, labels=labels, average="weighted", zero_division=0)), 4),
        "per_class_f1": per_class,
        "support": support,
    }


def pattern_accuracy(examples: list[Example], predicted: list[str]) -> dict[str, float]:
    """
    @param examples - Gold examples in prediction order
    @param predicted - Predicted labels
    @returns Accuracy for each corpus pattern, such as ``typo`` or ``refuse``
    """
    right: Counter[str] = Counter()
    total: Counter[str] = Counter()
    for example, guess in zip(examples, predicted, strict=True):
        total[example.pattern] += 1
        if guess == example.label:
            right[example.pattern] += 1
    return {pattern: round(right[pattern] / total[pattern], 4) for pattern in sorted(total)}


def judge_fit(train_f1: float, test_f1: float) -> str:
    """
    @param train_f1 - Macro F1 on the training split
    @param test_f1 - Macro F1 on the held-out split
    @returns ``ok``, ``underfit``, or ``overfit``
    """
    if test_f1 < 0.85:
        return "underfit"
    if train_f1 - test_f1 > 0.08:
        return "overfit"
    return "ok"


@torch.no_grad()
def predict(
    model: torch.nn.Module,
    loader: DataLoader,
    device: torch.device,
    id_to_label: dict[int, str],
) -> tuple[list[str], list[str]]:
    """
    @param model - Trained classifier
    @param loader - Batches of token ids, masks, and label ids
    @param device - ``cuda`` or ``cpu``
    @param id_to_label - Maps a class index back to its name
    @returns Gold labels and predicted labels, in loader order
    """
    model.eval()
    expected: list[str] = []
    predicted: list[str] = []
    for batch in loader:
        logits = model(batch["input_ids"].to(device), batch["attention_mask"].to(device))
        guess = logits.argmax(dim=-1).cpu().tolist()
        gold = batch["labels"].tolist()
        predicted.extend(id_to_label[int(item)] for item in guess)
        expected.extend(id_to_label[int(item)] for item in gold)
    return expected, predicted


@torch.no_grad()
def run_probes(
    model: torch.nn.Module,
    tokenizer,
    device: torch.device,
    label_to_id: dict[str, int],
    id_to_label: dict[int, str],
) -> list[dict[str, str | float | bool]]:
    """
    @param model - Trained classifier
    @param tokenizer - Encoder tokenizer
    @param device - ``cuda`` or ``cpu``
    @param label_to_id - Label name to class index
    @param id_to_label - Class index to label name
    @returns One result per probe sentence
    """
    model.eval()
    results: list[dict[str, str | float | bool]] = []
    texts = [featurize(text, selection) for selection, text, _label in PROBES]
    encoded = tokenizer(texts, padding=True, truncation=True, max_length=64, return_tensors="pt")
    logits = model(encoded["input_ids"].to(device), encoded["attention_mask"].to(device))
    probabilities = torch.softmax(logits, dim=-1)
    confidence, index = probabilities.max(dim=-1)
    for (_selection, text, expected), class_index, score in zip(
        PROBES, index.cpu().tolist(), confidence.cpu().tolist(), strict=True
    ):
        predicted = id_to_label[int(class_index)]
        results.append(
            {
                "text": text,
                "expected": expected,
                "predicted": predicted,
                "confidence": round(float(score), 4),
                "correct": predicted == expected and expected in label_to_id,
            }
        )
    return results
