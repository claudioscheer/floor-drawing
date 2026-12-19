"""Install the Colab-trained encoder branch beside the original decoder."""

import json
import sys
import zipfile
from pathlib import Path

import torch
from safetensors.torch import load
from transformers import AutoModelForSeq2SeqLM

from colab_edits import Router
from edit_data import LABELS
from export_browser import OUT, SOURCE, export


@torch.no_grad()
def install(archive: Path):
    with zipfile.ZipFile(archive) as z:
        weights = load(z.read("edits.safetensors"))
        report = json.loads(z.read("metrics.json"))
    if report["labels"] != LABELS:
        raise ValueError("Unexpected class order")
    base = AutoModelForSeq2SeqLM.from_pretrained(
        SOURCE, local_files_only=True, attn_implementation="eager"
    )
    router = Router(base)
    expected = {
        k
        for k in router.state_dict()
        if k.startswith(
            ("stack.block.6.", "stack.block.7.", "stack.final_layer_norm.", "head.")
        )
    }
    if set(weights) != expected:
        raise ValueError("Incorrect encoder branch weights")
    router.load_state_dict(weights, strict=False)
    router.stack.embed_tokens = None
    # Unsigned weights avoid saturation in CPU runtimes with AVX2.
    export(
        router,
        {"embeddings": torch.randn(1, 12, 512)},
        ["scores"],
        {"embeddings": {1: "source"}},
        "edits.onnx",
        unsigned=True,
    )
    task = json.loads((OUT / "task.json").read_text())
    task["intents"] = LABELS
    (OUT / "task.json").write_text(json.dumps(task, indent=2))
    print(report)


if __name__ == "__main__":
    install(Path(sys.argv[1]))
