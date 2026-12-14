"""Fine-tune mT5 so a raw sentence becomes one JSON command.

The input keeps the digits. The output is the compact JSON from structure.py.
Validation score decides when to stop. The test split is scored once, after that choice.
"""

from __future__ import annotations

import argparse
import gc
import json
import random
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

import torch
from torch.utils.data import DataLoader, Dataset
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer, get_linear_schedule_with_warmup
from transformers.optimization import Adafactor

from structure import parse_output, render_input, render_target, same_command

MODEL_NAME = "google/mt5-small"
SEED = 42
MAX_SOURCE = 96
MAX_TARGET = 192


@dataclass(frozen=True)
class StructExample:
    """One raw sentence and the JSON it should produce."""

    row_id: int
    outcome: str
    source: str
    target: str


class PairDataset(Dataset):
    """Source and target strings."""

    def __init__(self, examples: list[StructExample]) -> None:
        self.examples = examples

    def __len__(self) -> int:
        return len(self.examples)

    def __getitem__(self, index: int) -> tuple[str, str]:
        example = self.examples[index]
        return example.source, example.target


def set_seed(seed: int) -> None:
    """
    @param seed - Value used for Python and PyTorch
    """
    random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def load_examples(db_path: Path) -> tuple[list[StructExample], int]:
    """
    @param db_path - Corpus SQLite file
    @returns Examples, and how many source strings had two different JSON targets
    """
    import sqlite3

    connection = sqlite3.connect(db_path)
    connection.row_factory = sqlite3.Row
    rows = connection.execute(
        """
        SELECT id, lang, text, selection, outcome, reason, command_json, note
        FROM utterances
        ORDER BY id
        """
    ).fetchall()
    connection.close()
    grouped: dict[str, set[str]] = defaultdict(set)
    drafted: list[tuple[int, str, str, str]] = []
    for row in rows:
        note = None if row["note"] is None else str(row["note"])
        source = render_input(str(row["text"]), str(row["selection"]), note)
        target = render_target(
            str(row["text"]),
            str(row["lang"]),
            str(row["outcome"]),
            None if row["reason"] is None else str(row["reason"]),
            None if row["command_json"] is None else str(row["command_json"]),
            note,
        )
        grouped[source].add(target)
        drafted.append((int(row["id"]), str(row["outcome"]), source, target))
    conflicts = sum(1 for targets in grouped.values() if len(targets) > 1)
    examples = [
        StructExample(row_id, outcome, source, target)
        for row_id, outcome, source, target in drafted
        if len(grouped[source]) == 1
    ]
    return examples, conflicts


def split_examples(examples: list[StructExample], seed: int = SEED) -> dict[str, list[StructExample]]:
    """
    @param examples - Unique source strings
    @param seed - Shuffle seed
    @returns About 80% train, 10% validation, and 10% test, stratified by outcome
    """
    rng = random.Random(seed)
    by_outcome: dict[str, list[StructExample]] = defaultdict(list)
    for example in examples:
        by_outcome[example.outcome].append(example)
    split: dict[str, list[StructExample]] = {"train": [], "val": [], "test": []}
    for items in by_outcome.values():
        shuffled = items[:]
        rng.shuffle(shuffled)
        count = len(shuffled)
        test_n = max(1, round(count * 0.1)) if count >= 10 else max(1, count // 5)
        val_n = test_n if count - test_n > test_n else max(1, (count - test_n) // 2)
        split["test"].extend(shuffled[:test_n])
        split["val"].extend(shuffled[test_n : test_n + val_n])
        split["train"].extend(shuffled[test_n + val_n :])
    for name in split:
        rng.shuffle(split[name])
    return split


def collate(batch: list[tuple[str, str]], tokenizer, source_len: int, target_len: int) -> dict[str, torch.Tensor]:
    """
    @param batch - Source and target strings
    @param tokenizer - mT5 tokenizer
    @param source_len - Maximum source tokens
    @param target_len - Maximum target tokens
    @returns Padded tensors, with pad labels set to -100
    """
    sources, targets = zip(*batch, strict=True)
    encoded = tokenizer(
        list(sources),
        max_length=source_len,
        truncation=True,
        padding=True,
        return_tensors="pt",
    )
    labels = tokenizer(
        text_target=list(targets),
        max_length=target_len,
        truncation=True,
        padding=True,
        return_tensors="pt",
    )
    label_ids = labels["input_ids"]
    label_ids[label_ids == tokenizer.pad_token_id] = -100
    encoded["labels"] = label_ids
    return encoded


def sequence_lengths(tokenizer, texts: list[str]) -> int:
    """
    @param tokenizer - mT5 tokenizer
    @param texts - Strings to measure
    @returns The longest token count
    """
    longest = 0
    for start in range(0, len(texts), 256):
        encoded = tokenizer(texts[start : start + 256], padding=False, truncation=False)
        longest = max(longest, max(len(ids) for ids in encoded["input_ids"]))
    return longest


def make_optimizer(model: torch.nn.Module) -> Adafactor:
    """
    @param model - Seq2seq model
    @returns Adafactor at ``1e-3``. Its state fits beside the weights on a 6 GB GPU.
    """
    return Adafactor(
        model.parameters(),
        lr=1e-3,
        scale_parameter=False,
        relative_step=False,
        warmup_init=False,
    )


def make_loader(
    examples: list[StructExample],
    tokenizer,
    source_len: int,
    target_len: int,
    batch_size: int,
) -> DataLoader:
    """
    @param examples - Rows in this loader
    @param tokenizer - mT5 tokenizer
    @param source_len - Maximum source tokens
    @param target_len - Maximum target tokens
    @param batch_size - Examples per step
    @returns A shuffled loader of source and target pairs
    """
    return DataLoader(
        PairDataset(examples),
        batch_size=batch_size,
        shuffle=True,
        collate_fn=lambda batch: collate(batch, tokenizer, source_len, target_len),
    )


def run_epoch(model, loader, device, optimizer, scheduler) -> float:
    """
    @param model - Seq2seq model
    @param loader - Training batches
    @param device - ``cuda`` or ``cpu``
    @param optimizer - Adafactor
    @param scheduler - Linear warmup schedule
    @returns Mean token loss

    Full precision. mT5-small's first forward is NaN in float16 on this GPU.
    """
    model.train(True)
    total = 0.0
    seen = 0
    for batch in loader:
        batch = {key: value.to(device) for key, value in batch.items()}
        optimizer.zero_grad(set_to_none=True)
        loss = model(**batch).loss
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optimizer.step()
        scheduler.step()
        total += float(loss.item()) * batch["labels"].size(0)
        seen += int(batch["labels"].size(0))
    return total / max(seen, 1)


@torch.no_grad()
def generate_texts(model, tokenizer, sources: list[str], device: torch.device, source_len: int, target_len: int) -> list[str]:
    """
    @param model - Seq2seq model
    @param tokenizer - mT5 tokenizer
    @param sources - Model inputs
    @param device - ``cuda`` or ``cpu``
    @param source_len - Maximum source tokens
    @param target_len - Maximum new tokens
    @returns One generated string per source
    """
    model.eval()
    decoded: list[str] = []
    for start in range(0, len(sources), 8):
        chunk = sources[start : start + 8]
        encoded = tokenizer(
            chunk,
            max_length=source_len,
            truncation=True,
            padding=True,
            return_tensors="pt",
        )
        encoded = {key: value.to(device) for key, value in encoded.items()}
        tokens = model.generate(
            **encoded,
            max_new_tokens=target_len,
            num_beams=1,
            do_sample=False,
        )
        decoded.extend(tokenizer.batch_decode(tokens, skip_special_tokens=True))
    return decoded


def score_outputs(examples: list[StructExample], generated: list[str]) -> dict[str, float]:
    """
    @param examples - Gold rows
    @param generated - Model strings, in the same order
    @returns JSON rate, outcome accuracy, and size accuracy
    """
    json_ok = 0
    outcome_ok = 0
    size_ok = 0
    size_total = 0
    exact = 0
    for example, raw in zip(examples, generated, strict=True):
        gold = parse_output(example.target)
        pred = parse_output(raw)
        if gold is None:
            continue
        if pred is None:
            command = gold.get("command")
            if isinstance(command, dict) and any(key in command for key in ("width", "depth", "height")):
                size_total += 1
            continue
        json_ok += 1
        if pred.get("outcome") == gold.get("outcome") and pred.get("reason") == gold.get("reason"):
            outcome_ok += 1
        command = gold.get("command")
        if isinstance(command, dict) and any(key in command for key in ("width", "depth", "height")):
            size_total += 1
            pred_command = pred.get("command")
            if isinstance(pred_command, dict) and all(
                command.get(key) == pred_command.get(key) for key in ("width", "depth", "height") if key in command
            ) and pred_command.get("height") == command.get("height"):
                size_ok += 1
        if same_command(gold, pred):
            exact += 1
    count = max(len(examples), 1)
    return {
        "json_rate": round(json_ok / count, 4),
        "outcome_accuracy": round(outcome_ok / count, 4),
        "size_accuracy": round(size_ok / max(size_total, 1), 4),
        "size_total": size_total,
        "exact": round(exact / count, 4),
    }


def combined(metric: dict[str, float]) -> float:
    """
    @param metric - Score dict from ``score_outputs``
    @returns Outcome and size accuracy, averaged
    """
    return (float(metric["outcome_accuracy"]) + float(metric["size_accuracy"])) / 2


def judge_fit(train_metric: dict[str, float], test_metric: dict[str, float]) -> str:
    """
    @param train_metric - Scores on a sample of the training split
    @param test_metric - Scores on the held-out split
    @returns ``ok``, ``underfit``, or ``overfit``
    """
    gap = float(train_metric["outcome_accuracy"]) - float(test_metric["outcome_accuracy"])
    if gap > 0.1:
        return "overfit"
    if (
        float(test_metric["json_rate"]) >= 0.95
        and float(test_metric["outcome_accuracy"]) >= 0.9
        and float(test_metric["size_accuracy"]) >= 0.8
    ):
        return "ok"
    return "underfit"


PROBES: tuple[tuple[str, str, str, str | None, str | None, str | None], ...] = (
    ("none", "en", "add a sofa with 2m by 2 metros", "execute", None, '{"action":"addObject","type":"furniture","name":"Sofa","widthCm":200,"heightCm":200}'),
    ("door", "en", "add a sofa with 2m by 2 metros", "clarify", "incompatible", None),
    ("none", "en", "add a sofa that is two point four meters by ninety centimeters", "execute", None, '{"action":"addObject","type":"furniture","name":"Sofa","widthCm":240,"heightCm":90}'),
    ("furniture", "en", "please set the chosen piece to 3.5 m wide", "execute", None, '{"action":"resize","widthCm":350,"heightCm":null}'),
    ("none", "en", "add a sofa with 6 feet by 3 feet", "suggest", "unit_conversion", '{"action":"addObject","type":"furniture","name":"Sofa","widthCm":183,"heightCm":91}'),
    ("room", "en", "add a bed with 5 m by 3 m inside a 4 m by 3 m room", "clarify", "does_not_fit", None),
    ("none", "pt", "adiciona um sofá com 2m por 2 metros", "execute", None, '{"action":"addObject","type":"furniture","name":"Sofá","widthCm":200,"heightCm":200}'),
    ("none", "en", "add a floor with 12 m by 10 m", "execute", None, '{"action":"addFloor"}'),
    ("furniture", "en", "make this 3 m wide", "execute", None, '{"action":"resize","widthCm":300,"heightCm":null}'),
    ("none", "en", "add a bedroom that is 4 m by 3 m by 2.7 m", "execute", None, '{"action":"addObject","type":"room","name":"Bedroom","widthCm":400,"heightCm":300,"riseCm":270}'),
    ("none", "en", "add a sofa that is 2.4 m by 0.9 m by 0.85 m", "execute", None, '{"action":"addObject","type":"furniture","name":"Sofa","widthCm":240,"heightCm":90,"riseCm":85}'),
    ("none", "en", "add a door that is 90 cm wide and 2.1 m high", "execute", None, '{"action":"addObject","type":"door","name":"Door","widthCm":90,"heightCm":null,"riseCm":210}'),
    ("none", "en", "add a wall that is 4 m by 15 cm by 2.7 m", "execute", None, '{"action":"addObject","type":"wall","name":"Wall","widthCm":400,"heightCm":15,"riseCm":270}'),
    ("none", "en", "add a terrain that is 20 m by 15 m", "execute", None, '{"action":"addObject","type":"terrain","name":"Terrain","widthCm":2000,"heightCm":1500}'),
    ("none", "en", "add a terrain that is 20 m by 15 m by 3 m", "refuse", "unsupported", None),
    ("room", "en", "make this 2.7 m high", "execute", None, '{"action":"resize","widthCm":null,"heightCm":null,"riseCm":270}'),
)


def probe_examples() -> list[StructExample]:
    """
    @returns Sentences the trained model should structure correctly
    """
    examples: list[StructExample] = []
    for index, (selection, lang, text, outcome, reason, command_json) in enumerate(PROBES):
        note = "written width 2.4 m depth 90 cm" if "two point four" in text else None
        examples.append(
            StructExample(
                index,
                outcome,
                render_input(text, selection, None),
                render_target(text, lang, outcome, reason, command_json, note),
            )
        )
    return examples


def failures(examples: list[StructExample], generated: list[str], limit: int = 8) -> list[dict[str, str]]:
    """
    @param examples - Gold rows
    @param generated - Model strings
    @param limit - How many misses to keep
    @returns Gold and prediction for rows that missed the command
    """
    missed: list[dict[str, str]] = []
    for example, raw in zip(examples, generated, strict=True):
        gold = parse_output(example.target)
        pred = parse_output(raw)
        if gold is not None and pred is not None and same_command(gold, pred):
            continue
        missed.append({"source": example.source, "gold": example.target, "pred": raw})
        if len(missed) >= limit:
            break
    return missed


def train(db_path: Path, out: Path, batch_size: int = 4) -> dict[str, object]:
    """
    @param db_path - Corpus SQLite file
    @param out - Where to write the model and ``metrics.json``
    @param batch_size - Examples per step. The run halves this if the GPU runs out of memory.
    @returns The saved report
    """
    if batch_size < 1:
        raise SystemExit("batch size must be at least 1")
    set_seed(SEED)
    examples, conflicts = load_examples(db_path)
    if conflicts:
        raise SystemExit(f"{conflicts} source strings have conflicting JSON, so training stopped")
    split = split_examples(examples)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
    source_len = min(160, max(MAX_SOURCE, sequence_lengths(tokenizer, [item.source for item in examples])))
    target_len = min(256, max(MAX_TARGET, sequence_lengths(tokenizer, [item.target for item in examples])))
    print(
        f"device {device} rows {len(examples)} conflicts {conflicts} "
        f"train {len(split['train'])} val {len(split['val'])} test {len(split['test'])} "
        f"source_len {source_len} target_len {target_len}",
        flush=True,
    )
    model = AutoModelForSeq2SeqLM.from_pretrained(MODEL_NAME)
    model.gradient_checkpointing_enable()
    model.config.use_cache = False
    model.to(device)
    epochs = 5
    train_loader = make_loader(split["train"], tokenizer, source_len, target_len, batch_size)
    optimizer = make_optimizer(model)
    steps = max(1, epochs * len(train_loader))
    scheduler = get_linear_schedule_with_warmup(optimizer, max(1, int(steps * 0.1)), steps)
    best_score = -1.0
    best_state: dict[str, torch.Tensor] | None = None
    stale = 0
    history: list[dict[str, float | int]] = []
    rng = random.Random(SEED)
    for epoch in range(1, epochs + 1):
        loss = 0.0
        while True:
            oom = False
            try:
                loss = run_epoch(model, train_loader, device, optimizer, scheduler)
            except torch.cuda.OutOfMemoryError:
                oom = True
            if not oom:
                break
            if batch_size == 1:
                raise SystemExit("out of memory at batch 1")
            batch_size = max(1, batch_size // 2)
            print(f"out of memory, retrying with batch {batch_size}", flush=True)
            model.zero_grad(set_to_none=True)
            del optimizer, scheduler
            gc.collect()
            torch.cuda.empty_cache()
            train_loader = make_loader(split["train"], tokenizer, source_len, target_len, batch_size)
            optimizer = make_optimizer(model)
            steps = max(1, epochs * len(train_loader))
            scheduler = get_linear_schedule_with_warmup(optimizer, max(1, int(steps * 0.1)), steps)
        sample = split["val"][:]
        rng.shuffle(sample)
        sample = sample[:400]
        model.config.use_cache = True
        generated = generate_texts(model, tokenizer, [item.source for item in sample], device, source_len, target_len)
        model.config.use_cache = False
        metric = score_outputs(sample, generated)
        score = combined(metric)
        history.append({"epoch": epoch, "train_loss": round(loss, 4), "val_score": round(score, 4), **metric})
        print(
            f"epoch {epoch} train_loss {loss:.4f} val_score {score:.4f} "
            f"json {metric['json_rate']} outcome {metric['outcome_accuracy']} size {metric['size_accuracy']}",
            flush=True,
        )
        if score > best_score + 0.005:
            best_score = score
            best_state = {name: tensor.detach().cpu().clone() for name, tensor in model.state_dict().items()}
            stale = 0
        else:
            stale += 1
            if stale >= 2:
                break
    if best_state is None:
        raise SystemExit("training produced no model")
    model.load_state_dict(best_state)
    model.config.use_cache = True

    def evaluate(rows: list[StructExample]) -> tuple[dict[str, float], list[dict[str, str]]]:
        generated = generate_texts(
            model, tokenizer, [item.source for item in rows], device, source_len, target_len
        )
        return score_outputs(rows, generated), failures(rows, generated)

    train_rows = split["train"][:]
    rng.shuffle(train_rows)
    train_rows = train_rows[:800]
    train_metric, _train_miss = evaluate(train_rows)
    test_metric, test_miss = evaluate(split["test"])
    probes = probe_examples()
    probe_out = generate_texts(model, tokenizer, [item.source for item in probes], device, source_len, target_len)
    probe_hits = 0
    probe_rows: list[dict[str, object]] = []
    for example, raw in zip(probes, probe_out, strict=True):
        gold = parse_output(example.target)
        pred = parse_output(raw)
        correct = gold is not None and pred is not None and same_command(gold, pred)
        probe_hits += int(correct)
        probe_rows.append({"source": example.source, "gold": example.target, "pred": raw, "correct": correct})
    fit_name = judge_fit(train_metric, test_metric)
    out.mkdir(parents=True, exist_ok=True)
    model.save_pretrained(out)
    tokenizer.save_pretrained(out)
    task = {
        "task": "structure",
        "model_name": MODEL_NAME,
        "max_source_length": source_len,
        "max_target_length": target_len,
        "batch_size": batch_size,
    }
    (out / "task.json").write_text(json.dumps(task, indent=2) + "\n", encoding="utf-8")
    report: dict[str, object] = {
        "device": str(device),
        "rows": len(examples),
        "conflicts": conflicts,
        "batch_size": batch_size,
        "train_sampled": len(train_rows),
        "split": {name: len(items) for name, items in split.items()},
        "history": history,
        "train": train_metric,
        "test": test_metric,
        "fit": fit_name,
        "probes_correct": probe_hits,
        "probes_total": len(probes),
        "probes": probe_rows,
        "test_failures": test_miss,
        "test_ids": [example.row_id for example in split["test"]],
    }
    (out / "metrics.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(
        f"test json {test_metric['json_rate']} outcome {test_metric['outcome_accuracy']} "
        f"size {test_metric['size_accuracy']} exact {test_metric['exact']} fit {fit_name} "
        f"probes {probe_hits}/{len(probes)}",
        flush=True,
    )
    return report


class StructurePredictor:
    """Loaded text-to-JSON model."""

    def __init__(self, out: Path) -> None:
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        task = json.loads((out / "task.json").read_text(encoding="utf-8"))
        self.source_len = int(task["max_source_length"])
        self.target_len = int(task["max_target_length"])
        self.tokenizer = AutoTokenizer.from_pretrained(out)
        self.model = AutoModelForSeq2SeqLM.from_pretrained(out).to(self.device)
        self.model.eval()

    @torch.no_grad()
    def predict(self, text: str, selection: str, host: tuple[int, int] | None = None) -> dict[str, object]:
        """
        @param text - Sentence typed in the page
        @param selection - ``none`` or the selected object type
        @param host - Optional host width and depth in centimetres
        @returns The JSON command and the label the page can show
        """
        from measures import exceeds, find_pairs, split_host_and_request

        note = None if host is None else f"host {host[0]}x{host[1]}"
        source = render_input(text, selection, note)
        generated = generate_texts(self.model, self.tokenizer, [source], self.device, self.source_len, self.target_len)[0]
        structure = parse_output(generated)
        label = "clarify:ambiguous"
        if structure is not None:
            outcome = str(structure.get("outcome") or "")
            reason = structure.get("reason")
            command = structure.get("command")
            if outcome == "execute" and isinstance(command, dict) and isinstance(command.get("action"), str):
                label = str(command["action"])
            elif isinstance(reason, str) and reason:
                label = f"{outcome}:{reason}"
            elif outcome:
                label = outcome
        parsed_host, request = split_host_and_request(text, find_pairs(text), host)
        return {
            "features": source,
            "label": label,
            "confidence": None,
            "scores": [],
            "structure": structure,
            "model": structure if structure is not None else {"raw": generated},
            "parsed": {
                "selection": selection,
                "widthCm": None if request is None else request[0],
                "heightCm": None if request is None else request[1],
                "hostWidthCm": None if parsed_host is None else parsed_host[0],
                "hostHeightCm": None if parsed_host is None else parsed_host[1],
                "requestExceedsHost": exceeds(parsed_host, request),
            },
        }


def main() -> None:
    """Train from the corpus database and write the model next to the metrics."""
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", type=Path, default=root / "corpus" / "floor-commands.sqlite")
    parser.add_argument("--out", type=Path, default=root / "nlu" / "output" / "structure")
    parser.add_argument("--batch-size", type=int, default=4)
    args = parser.parse_args()
    report = train(args.db, args.out, args.batch_size)
    if report["fit"] != "ok":
        raise SystemExit(f"model fit is {report['fit']}")
    if int(report["probes_correct"]) < int(report["probes_total"]) - 1:
        raise SystemExit("too many probe sentences were structured wrong")


if __name__ == "__main__":
    main()
