"""Prepare a compact training set here. Train only in a Google Colab GPU runtime."""

import json
import random
import sys
import subprocess
import zipfile
from pathlib import Path

import torch
from safetensors.torch import load_file, save_file
from torch import nn

from edit_data import LABELS, LANGS, SPLIT_SIZES, dataset, diversity

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "nlu/output/structure"
OUTPUT = ROOT / "nlu/output/edits"


def prepare():
    from transformers import AutoTokenizer

    OUTPUT.mkdir(exist_ok=True, parents=True)
    tokenizer = AutoTokenizer.from_pretrained(MODEL, local_files_only=True)
    rows, stats, inputs = [], {}, set()
    # Keep the browser regression prompts out of training, even if a generated
    # request uses a different selection, capitalization or final punctuation.
    reserved = json.loads(
        subprocess.check_output(
            [
                "node",
                "--input-type=module",
                "-e",
                'import {probes,extra,walkthrough} from "./tests/e2e/stress-requests.mjs";'
                "console.log(JSON.stringify([...probes,...extra,...walkthrough].map(row=>row[1])))",
            ],
            cwd=ROOT,
        )
    )
    # The selected-room catalog suite also exercises a new room with each item.
    reserved += ["Add a new room with " + q[4:] for q in reserved if q.startswith("Add ")]
    exclude = {text.casefold().strip("?.!") for text in reserved}
    for split, count in enumerate(SPLIT_SIZES):
        batch = dataset(split, count, exclude=exclude if split == 0 else ())
        stats[split] = diversity(batch)
        print(stats[split], flush=True)
        encoded = tokenizer([s for *_, s in batch], truncation=False)["input_ids"]
        for (lang, label, family, source), ids in zip(batch, encoded, strict=True):
            key = source.lower().rstrip("?.!")
            if key in inputs:
                raise ValueError(f"Split overlap: {source}")
            inputs.add(key)
            rows.append([split, lang, label, ids])
    # Reindex only tokens present in the synthetic data for transfer. The original
    # tokenizer and the complete frozen embedding table are retained in the app.
    vocab = sorted({i for *_, ids in rows for i in ids} | {0})
    remap = {token: i for i, token in enumerate(vocab)}
    for row in rows:
        row[-1] = [remap[t] for t in row[-1]]
    params = load_file(MODEL / "model.safetensors")
    weights = {k: v for k, v in params.items() if k.startswith("encoder.")}
    weights["shared.weight"] = params["shared.weight"][vocab]
    save_file(weights, OUTPUT / "initial.safetensors")
    with zipfile.ZipFile(OUTPUT / "forma-edits.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for filename in ("colab_edits.py", "edit_data.py"):
            z.write(ROOT / "nlu" / filename, filename)
        z.write(OUTPUT / "initial.safetensors", "initial.safetensors")
        z.write(MODEL / "config.json", "config.json")
        z.writestr("rows.json", json.dumps(rows))
        z.writestr("stats.json", json.dumps(stats))
    (OUTPUT / "initial.safetensors").unlink()


class Router(nn.Module):
    """A parallel copy of the trained encoder with a pooled multilingual intent head."""

    def __init__(self, model):
        super().__init__()
        self.stack = model.encoder
        self.head = nn.Linear(512, len(LABELS))

    def forward(self, embeddings, mask=None):
        hidden = self.stack(
            inputs_embeds=embeddings, attention_mask=mask
        ).last_hidden_state
        if mask is None:
            pooled = hidden.mean(1)
        else:
            pooled = (hidden * mask.unsqueeze(-1)).sum(1) / mask.sum(1, keepdim=True)
        return self.head(pooled)


def train():
    import google.colab  # noqa: F401 - intentionally require hosted execution
    from transformers import MT5Config, MT5EncoderModel

    if not torch.cuda.is_available():
        raise RuntimeError("Select a GPU in Colab before training.")
    torch.manual_seed(629)
    rng = random.Random(629)
    weights = load_file("initial.safetensors")
    config = MT5Config.from_json_file("config.json")
    config.vocab_size = len(weights["shared.weight"])
    config._attn_implementation = "eager"
    base = MT5EncoderModel(config)
    missing, extra = base.load_state_dict(weights, strict=False)
    assert set(missing) <= {"encoder.embed_tokens.weight"} and not extra, (
        missing,
        extra,
    )
    base.encoder.embed_tokens = base.shared
    router = Router(base).cuda()
    router.stack.requires_grad_(False)
    router.stack.block[-2:].requires_grad_(True)
    router.stack.final_layer_norm.requires_grad_(True)
    optimizer = torch.optim.AdamW(
        [
            dict(
                params=[p for p in router.stack.parameters() if p.requires_grad],
                lr=7e-5,
            ),
            dict(params=router.head.parameters(), lr=0.002),
        ]
    )
    rows = json.loads(Path("rows.json").read_text())
    splits = [[r for r in rows if r[0] == split] for split in range(3)]
    print(torch.cuda.get_device_name(), list(map(len, splits)), flush=True)

    def batches(records):
        for start in range(0, len(records), 96):
            chunk = records[start : start + 96]
            ids = nn.utils.rnn.pad_sequence(
                [torch.tensor(row[3]) for row in chunk], batch_first=True
            ).cuda()
            labels = torch.tensor([r[2] for r in chunk], device="cuda")
            yield router(router.stack.embed_tokens(ids), ids.ne(0).long()), labels

    @torch.no_grad()
    def evaluate(records):
        router.eval()
        predictions = torch.cat(
            [logits.argmax(1) for logits, _ in batches(records)]
        ).tolist()
        return [pred == r[2] for pred, r in zip(predictions, records, strict=True)]

    best = -1
    for epoch in range(4):
        router.train()
        rng.shuffle(splits[0])
        for step, (scores, labels) in enumerate(batches(splits[0])):
            optimizer.zero_grad(set_to_none=True)
            loss = nn.functional.cross_entropy(scores, labels)
            loss.backward()
            nn.utils.clip_grad_norm_(router.parameters(), 1.0)
            optimizer.step()
            if step % 100 == 0:
                print(epoch, step, round(loss.item(), 4), flush=True)
        hits = sum(evaluate(splits[1]))
        print("validation", hits, len(splits[1]), flush=True)
        if hits > best:
            best = hits
            save_file(
                {
                    k: v.detach().cpu()
                    for k, v in router.named_parameters()
                    if v.requires_grad
                },
                "edits.safetensors",
            )
    router.load_state_dict(load_file("edits.safetensors"), strict=False)
    results = evaluate(splits[2])
    metrics = dict(
        corpus=json.loads(Path("stats.json").read_text()),
        validation=best / len(splits[1]),
        accuracy=sum(results) / len(results),
        labels=LABELS,
    )
    for field, names in [(1, LANGS), (2, LABELS)]:
        for i, name in enumerate(names):
            matches = [hit for hit, r in zip(results, splits[2]) if r[field] == i]
            metrics[name] = sum(matches) / len(matches)
    print(metrics, flush=True)
    Path("metrics.json").write_text(json.dumps(metrics, indent=2))
    with zipfile.ZipFile("forma-trained.zip", "w") as z:
        z.write("edits.safetensors")
        z.write("metrics.json")


if __name__ == "__main__":
    {"prepare": prepare, "train": train}[sys.argv[1]]()
