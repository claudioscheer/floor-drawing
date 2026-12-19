"""Score the exported ONNX graph with the same quantized embeddings as the browser."""

import json
from collections import Counter
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

from edit_data import LABELS, LANGS, SPLIT_SIZES, dataset

OUT = Path(__file__).resolve().parents[1] / "public/model"


def evaluate():
    labels = json.loads((OUT / "task.json").read_text())["intents"]
    assert labels == LABELS
    tokenizer = Tokenizer.from_file(str(OUT / "tokenizer.json"))
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    model = ort.InferenceSession(
        str(OUT / "edits.onnx"), options, providers=["CPUExecutionProvider"]
    )
    tokens = np.memmap(OUT / "tokens.bin", mode="r", dtype=np.int8).reshape(-1, 512)
    scale = np.fromfile(OUT / "scale.bin", dtype=np.float32)
    counts, hits = Counter(), Counter()
    for lang, target, _, text in dataset(2, SPLIT_SIZES[2]):
        ids = tokenizer.encode(text).ids
        x = tokens[ids] * scale[ids, None]
        logits = model.run(["scores"], {"embeddings": x[None]})[0][0]
        predicted = int(np.argmax(logits))
        for key in ("overall", LANGS[lang], labels[target]):
            counts[key] += 1
            hits[key] += int(predicted == target)
    print(
        json.dumps(
            {
                key: dict(correct=hits[key], total=n, accuracy=hits[key] / n)
                for key, n in counts.items()
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    evaluate()
