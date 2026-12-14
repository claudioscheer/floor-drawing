"""Local page for trying the trained intent model.

Run from the repo root:

    nlu/.venv/bin/python nlu/serve.py
"""

from __future__ import annotations

import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import torch

from data import featurize
from demo import answer, page
from measures import exceeds, find_pairs, split_host_and_request
from train import MAX_LENGTH, build_model

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "nlu" / "output" / "intent"
STRUCTURE = ROOT / "nlu" / "output" / "structure"
HOST = "127.0.0.1"
PORT = 8780


def structure_ready(path: Path) -> bool:
    """
    @param path - Directory written by ``train_structure.py``
    @returns True when that run measured a fit and saved its task file
    """
    metrics = path / "metrics.json"
    task = path / "task.json"
    if not metrics.is_file() or not task.is_file():
        return False
    try:
        report = json.loads(metrics.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return False
    return report.get("fit") == "ok"


class Model:
    """One loaded model, shared by every request.

    The text-to-JSON model is used when its saved run fits. Otherwise the page
    keeps the classifier.
    """

    def __init__(self) -> None:
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.structure = structure_ready(STRUCTURE)
        self.lock = threading.Lock()
        if self.structure:
            from train_structure import StructurePredictor

            self.predictor = StructurePredictor(STRUCTURE)
            return
        self.model, self.tokenizer, self.label_to_id, self.id_to_label = build_model(MODEL, self.device)

    @torch.no_grad()
    def predict(
        self,
        text: str,
        selection: str,
        host: tuple[int, int] | None = None,
    ) -> dict[str, object]:
        """
        @param text - Sentence typed in the page
        @param selection - ``none`` or the selected object type
        @param host - Optional host width and depth in centimetres
        @returns The model output, the parsed sizes, and every label score
        """
        if self.structure:
            with self.lock:
                return self.predictor.predict(text, selection, host)
        features = featurize(text, selection, host)
        with self.lock:
            scored = self._scores(features)
        scored["parsed"] = parsed_sizes(text, selection, host)
        return scored

    def _scores(self, features: str) -> dict[str, object]:
        encoded = self.tokenizer(
            [features],
            padding=True,
            truncation=True,
            max_length=MAX_LENGTH,
            return_tensors="pt",
        )
        logits = self.model(
            encoded["input_ids"].to(self.device),
            encoded["attention_mask"].to(self.device),
        )
        probabilities = torch.softmax(logits, dim=-1)[0]
        order = torch.argsort(probabilities, descending=True)
        scores = [
            {
                "label": self.id_to_label[int(index)],
                "probability": round(float(probabilities[int(index)].item()), 4),
            }
            for index in order.tolist()
        ]
        logit_row = logits[0]
        raw_logits = {
            self.id_to_label[index]: round(float(logit_row[index].item()), 4)
            for index in range(logit_row.shape[0])
        }
        winner = scores[0]
        return {
            "features": features,
            "label": winner["label"],
            "confidence": winner["probability"],
            "scores": scores,
            "model": {
                "label": winner["label"],
                "confidence": winner["probability"],
                "logits": raw_logits,
                "probabilities": {score["label"]: score["probability"] for score in scores},
            },
        }


def parsed_sizes(
    text: str,
    selection: str,
    host: tuple[int, int] | None,
) -> dict[str, object]:
    """
    @param text - Sentence typed in the page
    @param selection - Selected object type
    @param host - Host size from the form, in centimetres
    @returns Width, depth, and host size in centimetres. These numbers come from the text, not the network.
    """
    parsed_host, request = split_host_and_request(text, find_pairs(text), host)
    return {
        "selection": selection,
        "widthCm": None if request is None else request[0],
        "heightCm": None if request is None else request[1],
        "hostWidthCm": None if parsed_host is None else parsed_host[0],
        "hostHeightCm": None if parsed_host is None else parsed_host[1],
        "requestExceedsHost": exceeds(parsed_host, request),
    }


def handler(model: Model) -> type[BaseHTTPRequestHandler]:
    """
    @param model - Loaded classifier
    @returns A request handler class bound to that model
    """

    class IntentHandler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802
            if self.path.split("?", 1)[0] != "/":
                self._send(404, {"error": "Not found."})
                return
            body = page(structure=model.structure).encode("utf-8")
            self.send_response(200)
            self.send_header("content-type", "text/html; charset=utf-8")
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self) -> None:  # noqa: N802
            if self.path.split("?", 1)[0] != "/predict":
                self._send(404, {"error": "Not found."})
                return
            length = int(self.headers.get("content-length", "0"))
            status, payload = answer(self.rfile.read(length), model.predict)
            self._send(status, payload)

        def log_message(self, format: str, *args: object) -> None:
            print(f"{self.address_string()} {format % args}", flush=True)

        def _send(self, status: int, payload: dict[str, object]) -> None:
            body = json.dumps(payload).encode("utf-8")
            self.send_response(status)
            self.send_header("content-type", "application/json; charset=utf-8")
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    return IntentHandler


def main() -> None:
    """Load the model and serve the test page."""
    model = Model()
    server = ThreadingHTTPServer((HOST, PORT), handler(model))
    kind = "structure" if model.structure else "classifier"
    print(f"Intent model ({kind}) on {model.device}", flush=True)
    print(f"Open http://{HOST}:{PORT}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
