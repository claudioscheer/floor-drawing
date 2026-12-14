"""Request parsing and the intent-model test page. No model code lives here."""

from __future__ import annotations

import json
from typing import Callable

SELECTIONS: tuple[str, ...] = (
    "none",
    "terrain",
    "room",
    "furniture",
    "wall",
    "window",
    "door",
)

HINTS: dict[str, str] = {
    "addObject": "Add a room, wall, door, window, terrain, or piece of furniture.",
    "addFloor": "Add a building floor.",
    "renameFloor": "Rename the current floor.",
    "deleteFloor": "Delete the current floor.",
    "resize": "Change the width or depth of the selection.",
    "rename": "Rename the selection.",
    "rotate": "Rotate the selection.",
    "delete": "Delete the selection.",
    "duplicate": "Duplicate the selection.",
    "clarify:needs_selection": "The action needs a selected object.",
    "suggest": "Ask before applying. The wording is close, or the size is in feet.",
    "clarify:needs_object": "The object or the new name is missing.",
    "clarify:needs_size": "The sentence does not give a size.",
    "clarify:needs_angle": "The sentence does not give an angle.",
    "clarify:ambiguous": "The sentence could mean more than one action.",
    "clarify:incompatible": "That action does not apply to the current selection.",
    "clarify:does_not_fit": "The requested size is larger than the host.",
    "refuse:unsupported": "That edit is outside the command list.",
    "refuse:out_of_domain": "That is not a plan edit.",
    "refuse:help": "The user asked what the assistant can do.",
}

EXAMPLES: tuple[tuple[str, str, str], ...] = (
    ("Mixed units", "add a sofa with 2m by 2 metros", "none"),
    ("Room height", "add a bedroom that is 4 m by 3 m by 2.7 m", "none"),
    ("Add a sofa", "add a sofa that is 2.4 m by 90 cm", "none"),
    ("Add a floor", "adiciona um andar", "none"),
    ("Resize selection", "make this 3 m wide", "furniture"),
    ("Resize, nothing selected", "make this 3 m wide", "none"),
    ("Unsupported", "draw a dragon", "none"),
    ("Ask for help", "what can you do", "none"),
    ("Ask first", "add a sfa", "none"),
    ("Door cannot take a sofa", "add a sofa", "door"),
)


class RequestError(ValueError):
    """The browser sent a sentence the page cannot score."""


def read_host(payload: dict[str, object]) -> tuple[int, int] | None:
    """
    @param payload - Request JSON
    @returns Host width and depth in centimetres, or nothing when both fields are empty
    """
    width = payload.get("hostWidthM", "")
    depth = payload.get("hostDepthM", "")
    if width in (None, "") and depth in (None, ""):
        return None
    if width in (None, "") or depth in (None, ""):
        raise RequestError("Enter both host width and host depth, or leave both empty.")
    try:
        width_m = float(width)
        depth_m = float(depth)
    except (TypeError, ValueError) as error:
        raise RequestError("Host size must be a number of metres.") from error
    if width_m <= 0 or depth_m <= 0 or width_m > 500 or depth_m > 500:
        raise RequestError("Host size must be between 0 and 500 metres.")
    return int(round(width_m * 100)), int(round(depth_m * 100))


def read_request(body: bytes) -> tuple[str, str, tuple[int, int] | None]:
    """
    @param body - JSON body with ``text``, ``selection``, and optional host metres
    @returns The sentence, the selection, and the host size in centimetres
    """
    try:
        payload = json.loads(body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise RequestError("Send a JSON object with text and selection.") from error
    if not isinstance(payload, dict):
        raise RequestError("Send a JSON object with text and selection.")
    text = payload.get("text", "")
    selection = payload.get("selection", "none")
    if not isinstance(text, str) or not isinstance(selection, str):
        raise RequestError("Text and selection must be strings.")
    text = " ".join(text.split())
    if not text:
        raise RequestError("Type a sentence first.")
    if len(text) > 400:
        raise RequestError("Keep the sentence under 400 characters.")
    if selection not in SELECTIONS:
        raise RequestError("Choose a selection from the list.")
    return text, selection, read_host(payload)


def page(structure: bool = False) -> str:
    """
    @param structure - Use the text-to-JSON wording when that model is the one being served
    @returns The test page HTML
    """
    examples = [
        {"title": title, "text": text, "selection": selection}
        for title, text, selection in EXAMPLES
    ]
    options = "\n".join(
        f'<option value="{name}">{name}</option>' for name in SELECTIONS
    )
    lede = (
        "Type a plan change in English, Portuguese, or Spanish. The raw block is the JSON command the model proposes. The editor still decides whether that command runs."
        if structure
        else "Type a plan change in English, Portuguese, or Spanish. The raw block is the network output. Parsed sizes come from the sentence, in centimetres."
    )
    button = "Propose" if structure else "Classify"
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Intent model</title>
  <style>
    :root {{
      --bg: #f2f2f7;
      --surface: #ffffff;
      --surface-2: #f7f7fa;
      --border: #d5d5dd;
      --text: #1d1d1f;
      --muted: #636366;
      --accent: #005fcc;
      --accent-soft: #e0efff;
      --danger: #d70015;
      --ok: #248a3d;
      --font: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      --mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
    }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font: 16px/1.45 var(--font);
    }}
    main {{
      max-width: 760px;
      margin: 0 auto;
      padding: 32px 20px 64px;
    }}
    h1 {{
      margin: 0 0 8px;
      font-size: 28px;
      font-weight: 650;
      letter-spacing: -0.03em;
    }}
    .lede {{
      margin: 0 0 24px;
      color: var(--muted);
    }}
    form, .result {{
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 16px;
    }}
    label {{
      display: block;
      margin-bottom: 6px;
      font-size: 13px;
      font-weight: 600;
    }}
    textarea, select, input {{
      width: 100%;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--surface);
      color: var(--text);
      font: inherit;
      padding: 10px 12px;
    }}
    textarea {{ min-height: 88px; resize: vertical; }}
    textarea:focus, select:focus, button:focus-visible {{
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }}
    .row {{
      display: grid;
      grid-template-columns: 1.4fr 1fr 1fr;
      gap: 12px;
      margin-top: 12px;
    }}
    .actions {{
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 12px;
    }}
    button {{
      border: 0;
      border-radius: 8px;
      background: var(--accent);
      color: white;
      font: inherit;
      font-weight: 600;
      padding: 10px 14px;
      cursor: pointer;
    }}
    button.example {{
      background: var(--surface-2);
      color: var(--text);
      border: 1px solid var(--border);
      font-weight: 500;
    }}
    .result {{ margin-top: 16px; }}
    .result[hidden] {{ display: none; }}
    .label {{
      margin: 0;
      font-size: 24px;
      letter-spacing: -0.03em;
    }}
    .hint, .error {{ margin: 6px 0 0; }}
    .hint {{ color: var(--muted); }}
    .error {{ color: var(--danger); }}
    .features {{
      margin: 14px 0 0;
      padding: 10px 12px;
      background: var(--surface-2);
      border-radius: 8px;
      font-family: var(--mono);
      font-size: 13px;
      overflow-wrap: anywhere;
    }}
    .score {{
      display: grid;
      grid-template-columns: 190px 1fr 52px;
      gap: 8px;
      align-items: center;
      margin-top: 8px;
      font-size: 13px;
    }}
    .bar {{
      height: 8px;
      background: var(--surface-2);
      border-radius: 99px;
      overflow: hidden;
    }}
    .bar span {{
      display: block;
      height: 100%;
      background: var(--accent);
    }}
    .score.top .name {{ font-weight: 650; }}
    .pct {{ text-align: right; font-variant-numeric: tabular-nums; color: var(--muted); }}
    pre {{
      margin: 14px 0 0;
      padding: 12px;
      background: #1d1d1f;
      color: #f5f5f7;
      border-radius: 8px;
      font-family: var(--mono);
      font-size: 12px;
      line-height: 1.45;
      overflow: auto;
      white-space: pre-wrap;
    }}
    h2 {{
      margin: 18px 0 0;
      font-size: 13px;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--muted);
    }}
    @media (max-width: 640px) {{
      .row, .score {{ grid-template-columns: 1fr; }}
    }}
  </style>
</head>
<body>
  <main>
    <h1>Intent model</h1>
    <p class="lede">{lede}</p>
    <form id="ask">
      <label for="text">Sentence</label>
      <textarea id="text" name="text" required maxlength="400" placeholder="add a sofa that is 2.4 m by 90 cm"></textarea>
      <div class="row">
        <div>
          <label for="selection">Selection</label>
          <select id="selection" name="selection">
            {options}
          </select>
        </div>
        <div>
          <label for="host-width">Host width (m)</label>
          <input id="host-width" name="hostWidthM" inputmode="decimal" placeholder="optional">
        </div>
        <div>
          <label for="host-depth">Host depth (m)</label>
          <input id="host-depth" name="hostDepthM" inputmode="decimal" placeholder="optional">
        </div>
      </div>
      <div class="actions">
        <button id="go" type="submit">{button}</button>
      </div>
      <div class="actions" id="examples"></div>
    </form>
    <section class="result" id="result" hidden>
      <p class="label" id="label"></p>
      <p class="hint" id="hint"></p>
      <p class="error" id="error" hidden></p>
      <p class="features" id="features"></p>
      <h2>Raw output</h2>
      <pre id="raw"></pre>
      <div id="scores"></div>
    </section>
  </main>
  <script>
    const examples = {json.dumps(examples)};
    const hints = {json.dumps(HINTS)};
    const form = document.querySelector("#ask");
    const text = document.querySelector("#text");
    const selection = document.querySelector("#selection");
    const hostWidth = document.querySelector("#host-width");
    const hostDepth = document.querySelector("#host-depth");
    const raw = document.querySelector("#raw");
    const result = document.querySelector("#result");
    const label = document.querySelector("#label");
    const hint = document.querySelector("#hint");
    const error = document.querySelector("#error");
    const features = document.querySelector("#features");
    const scores = document.querySelector("#scores");
    const button = document.querySelector("#go");

    for (const example of examples) {{
      const node = document.createElement("button");
      node.type = "button";
      node.className = "example";
      node.textContent = example.title;
      node.addEventListener("click", () => {{
        text.value = example.text;
        selection.value = example.selection;
        form.requestSubmit();
      }});
      document.querySelector("#examples").append(node);
    }}

    form.addEventListener("submit", async (event) => {{
      event.preventDefault();
      button.disabled = true;
      error.hidden = true;
      try {{
        const response = await fetch("/predict", {{
          method: "POST",
          headers: {{ "content-type": "application/json" }},
          body: JSON.stringify({{
            text: text.value,
            selection: selection.value,
            hostWidthM: hostWidth.value,
            hostDepthM: hostDepth.value,
          }}),
        }});
        const body = await response.json();
        result.hidden = false;
        if (!response.ok) {{
          label.textContent = "Could not classify";
          hint.textContent = "";
          features.textContent = "";
          raw.textContent = JSON.stringify(body, null, 2);
          scores.replaceChildren();
          error.hidden = false;
          error.textContent = body.error || "The request failed.";
          return;
        }}
        label.textContent = body.label;
        hint.textContent = hints[body.label] || (String(body.label).startsWith("suggest") ? hints.suggest : "");
        features.textContent = body.features;
        const shown = body.structure
          ? {{ structure: body.structure, parsed: body.parsed }}
          : (body.model ? {{ model: body.model, parsed: body.parsed }} : body);
        raw.textContent = JSON.stringify(shown, null, 2);
        scores.replaceChildren();
        for (const [index, score] of body.scores.entries()) {{
          const row = document.createElement("div");
          row.className = index === 0 ? "score top" : "score";
          const name = document.createElement("div");
          name.className = "name";
          name.textContent = score.label;
          const bar = document.createElement("div");
          bar.className = "bar";
          const fill = document.createElement("span");
          fill.style.width = `${{Math.max(0, score.probability) * 100}}%`;
          bar.append(fill);
          const pct = document.createElement("div");
          pct.className = "pct";
          pct.textContent = `${{(score.probability * 100).toFixed(1)}}%`;
          row.append(name, bar, pct);
          scores.append(row);
        }}
      }} catch (cause) {{
        result.hidden = false;
        label.textContent = "Could not classify";
        hint.textContent = "";
        features.textContent = "";
        raw.textContent = "";
        scores.replaceChildren();
        error.hidden = false;
        error.textContent = "The page could not reach the model.";
      }} finally {{
        button.disabled = false;
      }}
    }});
  </script>
</body>
</html>
"""


Predict = Callable[[str, str, tuple[int, int] | None], dict[str, object]]


def answer(body: bytes, predict: Predict) -> tuple[int, dict[str, object]]:
    """
    @param body - Raw JSON request body
    @param predict - Scores one sentence, selection, and optional host size
    @returns HTTP status and a JSON object
    """
    try:
        text, selection, host = read_request(body)
    except RequestError as error:
        return 400, {"error": str(error)}
    return 200, predict(text, selection, host)
