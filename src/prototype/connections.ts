import type { Floor, Item, Room, Point } from "@fp/types";
import { item } from "./plan";
import { footprint, inside, intersects } from "./placement";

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
function canPlace(f: Floor, i: Item) {
  const box = footprint(i);
  return (
    (!f.rooms.length || f.rooms.some((r) => inside(r, box))) &&
    !f.items.some(
      (b) =>
        b.id !== i.id && b.kind !== "Rug" && intersects(footprint(b), box, 5),
    ) &&
    !f.openings.some(
      (o) =>
        o.kind === "door" &&
        intersects(box, { x: o.x - o.w / 2, y: o.y - o.w / 2, w: o.w, h: o.w }),
    )
  );
}
/** Find a shared footprint, in cm, on every affected floor. */
export function connect(
  floors: Floor[],
  f: Floor,
  kind: string,
  center: Point,
  selected?: Room,
  requested?: string[],
) {
  const index = floors.indexOf(f);
  const pair =
    index === floors.length - 1
      ? floors.slice(-2)
      : floors.slice(index, index + 2);
  const stops =
    requested ?? (kind === "Stairs" ? pair : floors).map((g) => g.id);
  const i = { ...item(kind, 0, 0), stops };
  const levels = span(floors, i);
  if (
    !levels.includes(f) ||
    stops.some((id) => !levels.some((g) => g.id === id)) ||
    (kind === "Stairs" && levels.length > 2)
  )
    return;
  const rooms = selected
    ? [selected]
    : f.rooms.length
      ? f.rooms
      : (levels.find((g) => g.rooms.length)?.rooms ?? [
          { x: center.x - 225, y: center.y - 225, w: 450, h: 450 },
        ]);
  for (const r of rooms)
    for (const angle of [0, 90]) {
      i.angle = angle;
      const { w, h } = footprint(i);
      for (let y = r.y + h / 2 + 10; y <= r.y + r.h - h / 2 - 9; y += 10) {
        for (let x = r.x + w / 2 + 10; x <= r.x + r.w - w / 2 - 9; x += 10) {
          i.x = Math.round(x);
          i.y = Math.round(y);
          if (levels.every((level) => canPlace(level, i)))
            return { ...f, items: [...f.items, i] };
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
    /^(?:(?:can you|could you|please|por favor|pode|puedes)[ ,]+)?(?:add|install|build|create|put|place|adicione|adicionar|crie|coloque|monte|ponha|agrega|anade|crea|pon|coloca|instale)\s+(?:(?:a|an|the|um|uma|un|una|straight|new) )?(stairs|staircase|stairway|elevator|lift|escadas?|escaleras?|elevador|ascensor)(.*)$/,
  );
  if (!match) return;
  const kind = /^(elevator|lift|elevador|ascensor)$/.test(match[1])
    ? "Elevator"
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
