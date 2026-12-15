import type { EditPreview, Floor, Selection } from "@fp/types";
import { catalog, item } from "./plan";
import { dimensions, suggest } from "./edits";

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function cm(measure: unknown) {
  if (
    !record(measure) ||
    typeof measure.value !== "number" ||
    !["m", "cm"].includes(String(measure.unit))
  )
    return undefined;
  return Math.round(measure.value * (measure.unit === "m" ? 100 : 1));
}
/** Build the selection prefix used by the fine-tuned structure model. */
export function sourceFor(s: Selection | undefined, text: string) {
  const type = !s
    ? "none"
    : "angle" in s
      ? "furniture"
      : "vertical" in s
        ? s.kind
        : "room";
  return "selection " + type + "\n" + text.trim();
}
/** Check model output against an explicit request before previewing any change. */
export function interpret(
  raw: string,
  text: string,
  f: Floor,
  s: Selection | undefined,
  center: { x: number; y: number },
) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  const cmd =
    record(parsed) && parsed.outcome === "execute" && record(parsed.command)
      ? parsed.command
      : {};
  const proposal = (next: Floor): EditPreview => ({
    next,
    error: "",
    strips: [],
    affected: [],
  });
  const q = text.toLowerCase().replace(",", ".");
  const sizes = [
    ...q.matchAll(
      /(\d+(?:\.\d+)?)\s*(cm|m|metros?|metres?|meters?|centimeters?|centímetros?)\b/g,
    ),
  ].map((m) => Math.round(Number(m[1]) * (m[2].startsWith("c") ? 1 : 100)));
  if (/\b(high|tall|height|altura|alto|alta)\b/.test(q)) return;
  if (
    s &&
    "angle" in s &&
    /(left|right|up|down|esquerda|direita|izquierda|derecha|cima|baixo|arriba|abajo)\b/.test(
      q,
    ) &&
    sizes.length === 1 &&
    !/rotat|gir/.test(q)
  ) {
    const next = suggest(f, s.id, q);
    if (next) return { edit: proposal(next), action: "Move", rule: true };
    return;
  }
  if (
    s &&
    "angle" in s &&
    cmd.action === "rotate" &&
    typeof cmd.degrees === "number" &&
    /rotat|gir/.test(q) &&
    !sizes.length &&
    Number.isFinite(cmd.degrees)
  ) {
    const n = cmd.degrees;
    return {
      edit: proposal({
        ...f,
        items: f.items.map((i) =>
          i === s ? { ...i, angle: (i.angle + n) % 360 } : i,
        ),
      }),
      action: "Rotate",
      detail: n + "°",
    };
  }
  if (
    cmd.action === "addObject" &&
    cmd.type === "furniture" &&
    typeof cmd.name === "string" &&
    (!s || "finish" in s) &&
    !sizes.length
  ) {
    const name = cmd.name.toLowerCase();
    const kind =
      Object.keys(catalog).find((k) => k.toLowerCase() === name) ??
      (
        {
          sofá: "Sofa",
          cama: "Bed",
          silla: "Chair",
          cadeira: "Chair",
          planta: "Plant",
        } as Record<string, string>
      )[name];
    if (kind && Object.hasOwn(catalog, kind)) {
      const pos = s ? { x: s.x + s.w / 2, y: s.y + s.h / 2 } : center;
      const i = item(kind, pos.x, pos.y);
      if (s && (i.w > s.w || i.h > s.h)) return;
      return {
        edit: proposal({ ...f, items: [...f.items, i] }),
        action: "Add",
        kind,
      };
    }
  }
  if (!s || sizes.length === 0 || sizes.length > 2) return;
  if (
    /window|janela|ventana/.test(q) &&
    !("vertical" in s && s.kind === "window")
  )
    return;
  if (/door|porta|puerta/.test(q) && !("vertical" in s && s.kind === "door"))
    return;
  if (
    /\b(add|adicion\w*|agrega\w*|move|mover|rotate|girar|delete|remove|remov\w*)\b/.test(
      q,
    )
  )
    return;
  const explicitWidth =
    /width|wide|largura|ancho|anchura|tamanho|tamaño|size/.test(q);
  let w = cm(cmd.width),
    h = cm(cmd.depth),
    rule = false;
  if (
    cmd.action !== "resize" ||
    cmd.height !== undefined ||
    [w, h].filter((n) => n !== undefined).join(",") !== sizes.join(",") ||
    (explicitWidth && !w)
  ) {
    if (
      !explicitWidth ||
      sizes.length !== 1 ||
      /\b(by|por|less|menos)\b/.test(q)
    )
      return;
    w = sizes[0];
    h = undefined;
    rule = true;
  }
  const edit = dimensions(f, s, { w, h });
  return { edit, action: "Resize", w, h, rule };
}
