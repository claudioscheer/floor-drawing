import type { EditPreview, Floor, Selection } from "@fp/types";
import { openingAt } from "./plan";
import { invalidPosition, placeItems } from "./placement";
import { blocksStairs, connect, connectionRequest } from "./connections";
import { dimensions, translate } from "./edits";

import {
  layout,
  normalizeRequest,
  matchesItem,
  requestedItems,
  layoutTarget,
} from "./layout";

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
  floorName = "New floor",
  floors: Floor[] = [f],
) {
  const result = decode(raw, text, f, s, center, floorName, floors);
  if (!result || !s || !("angle" in s) || result.action === "Add")
    return result;
  const next = result.edit.next.items.find((i) => i.id === s.id);
  if (next && invalidPosition(f, s, next))
    result.edit.error =
      "That would cross a wall or another item. Choose a smaller change.";
  return result;
}
function decode(
  raw: string,
  text: string,
  f: Floor,
  s: Selection | undefined,
  center: { x: number; y: number },
  floorName: string,
  floors: Floor[],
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
  const normalized = normalizeRequest(text.trim());
  // A comma separates elevator stops, but may be a decimal mark in a measurement.
  const link = connectionRequest(normalized, floors);
  const q = normalized
    .replace(/’/g, "'")
    .replace(/\b(?:half a met(?:er|re)|meio metro|medio metro)\b/g, "0.5 m")
    .replace(/(\d),(?=\d)/g, "$1.")
    .replace(/(?<!\S)[.,](?=\d)/g, "0.");
  const intent =
    record(parsed) && typeof parsed.intent === "string"
      ? parsed.intent
      : undefined;
  if (
    link &&
    (intent === "connect" ||
      intent === "addItem" ||
      intent === "addFloor" ||
      cmd.action === "addObject") &&
    (!s || "finish" in s)
  ) {
    const next = connect(floors, f, link.kind, center, s, link.stops);
    if (!next)
      return {
        edit: { ...proposal(f), error: "No clear space across these floors." },
        action: "Add",
        kind: link.kind,
      };
    return {
      edit: proposal(next),
      action: "Add",
      kind: link.kind,
      rule: intent !== "connect",
    };
  }
  // A high intent score is not evidence that the user requested an edit.
  if (
    /\b(don't|dont|not|never|nothing|nao|no(?! (?:quarto|escritorio|banheiro|comodo)\b)|nunca|jamais|cancel|delete|remove|excluir|elimina|if|unless|instead|then|depois|luego|both|every|all|todos|todas)\b/.test(
      q,
    ) ||
    /^(?:[¿¡]\s*)?(?:is|are|where|what|how|why|which|when|does|did|can i|qual|quanto|quantos|como|onde|cuanto|cuantos|donde|que|hay|esta|es)\b/.test(
      q,
    ) ||
    /[-−–]\s*\d|\d\s*[/⁄]|\d\s*(?:ft|inches|feet|p[eé]s|pies|mm|km|[′″'"])|[.!?]\s+[a-z]/.test(
      q,
    )
  )
    return;
  if (intent === "decline") return;
  const measured = q
    .replace(/(\d(?:cm|m)?)\s*[x×]\s*(?=\d)/g, "$1 x ")
    .replace(
      /(\d+(?:\.\d+)?)\s*(?:x|by|por)\s*(\d+(?:\.\d+)?)\s*(cm|m|metros?|metres?|meters?|centimeters?|centimetros?|centimetres?)\b/g,
      "$1 $3 x $2 $3",
    );
  const sizes: number[] = [];
  // Leave counts intact for lists. Unconsumed numeric fragments in a single
  // edit mean a malformed number, mixed units or an extra instruction.
  const remaining = measured.replace(
    /\b(\d+(?:\.\d+)?)\s*(cm|m|metros?|metres?|meters?|centimeters?|centimetros?|centimetres?)\b/g,
    (_, value: string, unit: string) => {
      sizes.push(Math.round(Number(value) * (unit.startsWith("c") ? 1 : 100)));
      return " ";
    },
  );
  if (!sizes.length && (!s || "finish" in s)) {
    const request = requestedItems(q, f, s);
    // The original decoder treated rooms as incompatible with furniture. Only
    // reconcile this if the explicit catalog noun and its prediction agree.
    const compatible =
      s &&
      request?.names.length === 1 &&
      record(parsed) &&
      parsed.outcome === "clarify" &&
      parsed.reason === "incompatible" &&
      record(parsed.command) &&
      parsed.command.action === "addObject" &&
      parsed.command.type === "furniture" &&
      parsed.command.name === request.names[0];
    if (
      request &&
      (request.names.length === 1 || request.room) &&
      (intent === "addItem" ||
        cmd.action === "addObject" ||
        intent === "addFloor" ||
        compatible)
    ) {
      const { names, room } = request;
      const next = placeItems(f, names, center, room);
      if (!next)
        return {
          edit: {
            ...proposal(f),
            error: "There is not enough free space for that furniture.",
          },
          action: "Add",
        };
      return {
        edit: proposal(next),
        action: "Add",
        // Placement sorts by footprint. The preview lists the actual saved order.
        kind: next.items[f.items.length].kind,
        rule: intent !== "addItem",
      };
    }
  }
  if (
    (intent === "addOpening" || cmd.action === "addObject") &&
    (!s || "finish" in s) &&
    sizes.length <= 1
  ) {
    const match = remaining
      .trim()
      .match(
        /^(?:please )?(?:add|place|create|adicione|crie|coloque|anade|agrega|crea|pon)\s+(?:(?:a|one|uma|una)\s+)?(door|window|porta|janela|puerta|ventana)(?:\s+(?:de|wide))?[.!?]*$/,
      );
    const r = s ?? (f.rooms.length === 1 ? f.rooms[0] : undefined);
    if (r && match) {
      const kind = /^(door|porta|puerta)$/.test(match[1]) ? "door" : "window";
      const width = sizes[0] ?? (kind === "door" ? 90 : 135);
      if (width < 15) return;
      for (const side of [0, 1, 2, 3]) {
        const vertical = side > 1,
          len = vertical ? r.h : r.w;
        if (width + 12 > len) continue;
        for (const offset of [len / 2, width / 2 + 8, len - width / 2 - 8]) {
          const point = vertical
            ? { x: r.x + (side === 2 ? 0 : r.w), y: r.y + offset }
            : {
                x: r.x + offset,
                y: r.y + ((side === 0) === (kind === "door") ? r.h : 0),
              };
          const hole = openingAt(f, point, kind, width);
          if (
            !hole ||
            hole.vertical !== vertical ||
            hole.x !== point.x ||
            hole.y !== point.y
          )
            continue;
          const next = { ...f, openings: [...f.openings, hole] };
          if (
            !blocksStairs(f, next) &&
            !dimensions(next, hole, { w: width }).error
          )
            return {
              edit: proposal(next),
              action: "Add",
              kind: kind === "door" ? "Door" : "Window",
              w: width,
              rule: intent !== "addOpening",
            };
        }
      }
    }
  }
  if (
    intent === "addFloor" ||
    intent === "addRoom" ||
    intent === "addOpening" ||
    cmd.action === "addObject" ||
    intent === "connect" ||
    intent === "addItem" ||
    cmd.action === "addFloor"
  ) {
    const target = layoutTarget(remaining);
    if (!target) return;
    const access =
      target === "addFloor"
        ? remaining.match(
            /(?:\s+(?:with|com|con|and|e|y)|,)\s+(?:(?:an?|uma?|un|una) )?(stairs|staircase|elevator|lift|escadas?|elevador|escaleras?|ascensor)[.!?]*$/,
          )
        : null;
    const plan = layout(
      access ? remaining.slice(0, access.index) : remaining,
      f,
      sizes,
      floorName,
      target,
    );
    if (!plan) return;
    const kind =
      access &&
      (/^(stairs|staircase|escadas?|escaleras?)$/.test(access[1])
        ? "Stairs"
        : "Elevator");
    const next = kind ? connect([...floors, plan], plan, kind, center) : plan;
    if (!next) return;
    return {
      edit: proposal(next),
      action: "Add",
      rule: target !== intent,
      detail: kind ?? undefined,
      kind: target === "addFloor" ? "Floor" : next.rooms.at(-1)?.name,
      w: sizes[0],
      h: sizes[1],
      height: sizes[2],
    };
  }
  if (/\b(and|e|y|or|ou)\b/.test(q) && sizes.length < 2) return;
  const rotating = /\b(rotat\w*|gir\w*|turn|spin|rode|rota\w*)\b/.test(q);
  if (!rotating && /\d/.test(remaining)) return;
  if (
    /\b(window|janela|ventana)\b/.test(q) &&
    (!s || !("vertical" in s && s.kind === "window"))
  )
    return;
  if (
    /\b(door|porta|puerta)\b/.test(q) &&
    (!s || !("vertical" in s && s.kind === "door"))
  )
    return;
  const directions = [
    ["left", /\b(left(?:ward)?|esquerda|izquierda)\b/],
    ["right", /\b(right(?:ward)?|direita|derecha)\b/],
    ["up", /\b(up(?:wards?)?|a?cima|arriba)\b/],
    ["down", /\b(down(?:wards?)?|a?baixo|abajo)\b/],
  ] as const;
  const moves = directions.filter(([, pattern]) => pattern.test(q));
  const heightRequest =
    /\b(high|tall|height|altura|alto|alta|ceiling|pe[- ]direito|teto|techo)\b/.test(
      q,
    );
  if (s && (sizes.length || rotating) && !matchesItem(q, s)) return;
  if (heightRequest) {
    if (
      !s ||
      moves.length ||
      sizes.length !== 1 ||
      /\b(by|mais|menos|more|less|wide|depth|width|ancho|largura)\b/.test(q)
    )
      return;
    if (/ceiling|teto|pe[- ]direito|techo/.test(q) && !("finish" in s)) return;
    if (cmd.action === "resize" && (cmd.width || cmd.depth)) return;
    const height = sizes[0];
    return {
      edit: dimensions(f, s, { height }),
      action: "Resize",
      height,
      rule: intent !== "height",
    };
  }
  if (moves.length && !rotating) {
    if (!s || sizes.length !== 1 || moves.length !== 1) return;
    const direction = intent ?? moves[0][0];
    if (direction !== moves[0][0]) return;
    const edit = translate(f, s, direction, sizes[0]);
    if (edit) return { edit, action: "Move", rule: intent !== direction };
    return;
  }
  if (rotating) {
    if (!s || !("angle" in s) || sizes.length || moves.length > 1) return;
    const angle = q.match(
      /\b(\d+(?:\.\d+)?)\s*(?:degrees?\b|graus?\b|grados?\b|°)/,
    );
    if (!angle && cmd.action !== "rotate" && intent !== "rotate") return;
    if (/\d/.test(angle ? q.replace(angle[0], "") : q)) return;
    const degrees = angle
      ? Number(angle[1])
      : intent === "rotate"
        ? 90
        : cmd.degrees;
    if (
      typeof degrees !== "number" ||
      !Number.isFinite(degrees) ||
      degrees <= 0 ||
      degrees >= 360
    )
      return;
    const n =
      moves[0]?.[0] === "left" || /counterclockwise|anti-?horario/.test(q)
        ? -degrees
        : degrees;
    return {
      edit: proposal({
        ...f,
        items: f.items.map((i) =>
          i === s ? { ...i, angle: (i.angle + n + 360) % 360 } : i,
        ),
      }),
      action: "Rotate",
      detail: n + "°",
      rule: intent !== "rotate" && angle !== null && n !== cmd.degrees,
    };
  }
  if (!s || sizes.length === 0 || sizes.length > 2) return;
  if (
    /\b(add|adicion\w*|agrega\w*|move|mover|rotate|girar|delete|remove|remov\w*)\b/.test(
      q,
    )
  )
    return;
  const explicitWidth =
    /\b(width|wide|largura|ancho|anchura|tamanho|tamano|size)\b/.test(q);
  const explicitDepth = /\b(depth|deep|profundidade|fundo|fondo)\b/.test(q);
  // A decoder can turn an unsupported action into a resize with matching numbers.
  if (
    !explicitWidth &&
    !explicitDepth &&
    !/\b(resize|redimensionar|redimensione|dimensionar|dimensions|dimensoes|dimensiones)\b/.test(
      q,
    ) &&
    !(sizes.length === 2 && /\b(x|by|por)\b/.test(measured))
  )
    return;
  if (
    /\b(wider|narrower|taller|longer|shorter|larger|smaller|more|less|mais|menos|mas)\b/.test(
      q,
    )
  )
    return;
  let w = cm(cmd.width),
    h = cm(cmd.depth),
    rule = false;
  if (
    cmd.action !== "resize" ||
    cmd.height !== undefined ||
    [w, h].filter((n) => n !== undefined).join(",") !== sizes.join(",") ||
    (explicitWidth && !w) ||
    (explicitDepth && !h)
  ) {
    if (
      explicitWidth === explicitDepth ||
      sizes.length !== 1 ||
      /\b(by|por|less|menos)\b/.test(q)
    )
      return;
    w = explicitWidth ? sizes[0] : undefined;
    h = explicitDepth ? sizes[0] : undefined;
    rule = intent !== (explicitWidth ? "width" : "depth");
  }
  const edit = dimensions(f, s, { w, h });
  return { edit, action: "Resize", w, h, rule };
}
