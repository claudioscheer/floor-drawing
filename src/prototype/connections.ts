import { stairParts } from "./stairs";
import type { Floor, Item, Room, Point, Opening } from "@fp/types";
import { item } from "./plan";
import { spaces, footprint, inside, intersects } from "./placement";

/** True for shared vertical circulation elements, including legacy stairs. */
export function connector(i: Item) {
  return i.kind === "Stairs" || i.kind === "Elevator";
}
/** Resolve a contiguous shaft including floors on which the elevator does not stop. */
function span(floors: Floor[], i: Item) {
  const stops = floors.filter((f) => i.stops?.includes(f.id));
  if (!stops.length) return [];
  return floors.slice(
    floors.indexOf(stops[0]),
    floors.indexOf(stops[stops.length - 1]) + 1,
  );
}
// The symbol pivots from its negative local X end. Reserve the full swing
// on the side shown in the drawing and a body-width approach on the other.
function doorway(o: Opening) {
  const depth = o.w + 45;
  return o.vertical
    ? { x: o.x - (o.flip ? 45 : o.w), y: o.y - o.w / 2, w: depth, h: o.w }
    : { x: o.x - o.w / 2, y: o.y - (o.flip ? o.w : 45), w: o.w, h: depth };
}

function conflicts(f: Floor, i: Item) {
  const stairs = i.kind === "Stairs";
  const space = spaces(i);
  const issues: string[] = [];
  if (i.turn && (i.w < 200 || i.h < 200 || i.angle % 90 !== 0))
    issues.push("turn");
  if (f.rooms.length) {
    const needs = stairs
      ? stairParts(i).parts.map((run) => footprint({ ...run, w: run.w + 60 }))
      : [];
    if (!f.rooms.some((r) => [...needs, ...space].every((b) => inside(r, b))))
      issues.push("wall");
  }
  for (const other of f.items) {
    if (other.id === i.id || other.kind === "Rug") continue;
    if (spaces(other).some((a) => space.some((b) => intersects(a, b, 5))))
      issues.push("item:" + other.id);
  }
  for (const o of f.openings)
    if (o.kind === "door" && space.some((b) => intersects(b, doorway(o), 4)))
      issues.push("door:" + o.id);
  return issues;
}
function canPlace(f: Floor, i: Item) {
  return !conflicts(f, i).length;
}

/** Find conflicts on either landing, including plans created before clearance checks. */
export function obstructed(floors: Floor[], i: Item) {
  return floors.some(
    (f) => f.items.some((j) => j.id === i.id) && !canPlace(f, i),
  );
}

/** Keep old plans editable, but never introduce a new stair obstruction. */
export function blocksStairs(before: Floor, after: Floor) {
  return after.items.some((i) => {
    if (i.kind !== "Stairs") return false;
    const problems = conflicts(after, i);
    if (!problems.length) return false;
    const old = before.items.find((j) => j.id === i.id);
    if (
      !old ||
      old.x !== i.x ||
      old.y !== i.y ||
      old.turn !== i.turn ||
      old.angle !== i.angle ||
      old.w !== i.w ||
      old.h !== i.h
    )
      return true;
    const existing = conflicts(before, old);
    return problems.some(
      (key) =>
        !existing.includes(key) ||
        (key.startsWith("door:") &&
          after.openings.some(
            (o) => "door:" + o.id === key && !before.openings.includes(o),
          )) ||
        (key.startsWith("item:") &&
          after.items.some(
            (b) => "item:" + b.id === key && !before.items.includes(b),
          )),
    );
  });
}
/** Find a shared footprint, in cm, on every affected floor. */
export function connect(
  floors: Floor[],
  f: Floor,
  kind: string,
  center: Point,
  selected?: Room,
  requested?: string[],
  existing?: Item,
) {
  const base = existing ?? item(kind, 0, 0);
  const index = floors.indexOf(f);
  const pair =
    index === floors.length - 1
      ? floors.slice(-2)
      : floors.slice(index, index + 2);
  const stops =
    requested ?? (base.kind === "Stairs" ? pair : floors).map((g) => g.id);
  const i = { ...base, stops };
  const levels = span(floors, i);
  if (
    !levels.includes(f) ||
    stops.some((id) => !levels.some((g) => g.id === id)) ||
    (i.kind === "Stairs" && levels.length > 2)
  )
    return;
  const rooms = selected
    ? [selected]
    : f.rooms.length
      ? f.rooms
      : (levels.find((g) => g.rooms.length)?.rooms ?? [
          { x: center.x - 225, y: center.y - 225, w: 450, h: 450 },
        ]);
  // Prefer enough room to mirror or rotate the turn in place.
  for (const margin of i.turn ? [60, 10] : [10])
    for (const r of rooms)
      for (const angle of i.turn ? [0, 90, 180, 270] : [0, 90]) {
        i.angle = angle;
        const { w, h } = footprint(i);
        for (
          let y = r.y + h / 2 + margin;
          y <= r.y + r.h - h / 2 - margin + 0.001;
          y += 10
        ) {
          for (
            let x = r.x + w / 2 + margin;
            x <= r.x + r.w - w / 2 - margin + 0.001;
            x += 10
          ) {
            i.x = Math.round(x);
            i.y = Math.round(y);
            if (levels.every((level) => canPlace(level, i)))
              return {
                ...f,
                items: existing
                  ? f.items.map((b) => (b.id === existing.id ? i : b))
                  : [...f.items, i],
              };
          }
        }
      }
  return undefined;
}

/** Apply one editor operation atomically, including linked landings and shaft mirrors.
 * Returns undefined if any served floor is obstructed.
 */
export function linkedFloors(floors: Floor[], next: Floor, add = false) {
  const old = floors.find((f) => f.id === next.id);
  if (old && blocksStairs(old, next)) return;
  let result = add
    ? [...floors, next]
    : floors.map((f) => (f === old ? next : f));
  const previous = old?.items.filter((i) => i.stops) ?? [];
  const changed = next.items.filter((i) => i.stops && !previous.includes(i));
  const removed = previous.filter((i) => !next.items.includes(i));
  for (const i of removed) {
    result = result.map((g) =>
      g.id !== next.id && g.items.some((j) => j.id === i.id)
        ? { ...g, items: g.items.filter((j) => j.id !== i.id) }
        : g,
    );
  }
  // A connection placed before there was a second floor acquires its landing on creation.
  if (add && floors.length === 1) {
    for (const i of floors[0].items.filter((i) => i.stops?.length === 1)) {
      if (canPlace(next, i))
        changed.push({ ...i, stops: [floors[0].id, next.id] });
    }
  }
  for (const i of changed) {
    const levels = span(result, i);
    if (
      !levels.some((g) => g.id === next.id) ||
      (i.kind === "Stairs" && levels.length > 2) ||
      !levels.every((g) => canPlace(g, i))
    )
      return;
    result = result.map((g) =>
      !levels.includes(g)
        ? g
        : {
            ...g,
            items: g.items.some((j) => j.id === i.id)
              ? g.items.map((j) => (j.id === i.id ? i : j))
              : [...g.items, i],
          },
    );
  }
  return result;
}
/** Parse one connection, optionally with explicit, zero-based floor numbers. */
export function connectionRequest(q: string, floors: Floor[]) {
  const match = q.match(
    /^(?:(?:can you|could you|please|por favor|pode|puedes)[ ,]+)?(?:add|install|build|create|put|place|adicione|adicionar|crie|coloque|monte|ponha|agrega|anade|crea|pon|coloca|instale)\s+(?:(?:a|an|the|um|uma|un|una|straight|new) )?(l[ -]shaped stair(?:case|s)?|escadas? em l|escaleras? en l|stairs|staircase|stairway|elevator|lift|escadas?|escaleras?|elevador|ascensor)(.*)$/,
  );
  if (!match) return;
  const kind = /^(elevator|lift|elevador|ascensor)$/.test(match[1])
    ? "Elevator"
    : /^l[ -]| l$/.test(match[1])
      ? "L-shaped stairs"
      : "Stairs";
  const tail = match[2].trim().replace(/[!?.]+$/, "");
  if (
    !tail ||
    /^(?:here|aqui|to the next floor|para o proximo andar|al siguiente piso)$/.test(
      tail,
    )
  )
    return { kind };
  if (
    kind === "Elevator" &&
    /^(?:through every floor|on all floors|em todos os andares|en todos los pisos)$/.test(
      tail,
    )
  )
    return { kind };
  if (
    !/^(?:with stops (?:at|on)|between floors|com paradas (?:em|nos andares)|entre os andares|con paradas en|entre los pisos) \d+(?:(?:, *(?:(?:and|e|y) )?| and | e | y )\d+)+$/.test(
      tail,
    )
  )
    return;
  const indices = [...new Set(tail.match(/\d+/g)?.map(Number))].sort(
    (a, b) => a - b,
  );
  if (indices.length < 2 || indices.some((n) => !floors[n])) return;
  return { kind, stops: indices.map((n) => floors[n].id) };
}
