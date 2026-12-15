import type { Floor, Room } from "@fp/types";
import { overlaps, walls } from "./plan";
/** Preview a change to an east or south edge. Stop before moving a second wall. */
export function resize(f: Floor, r: Room, axis: "w" | "h", size: number) {
  const coord = axis === "w" ? "x" : "y",
    cross = axis === "w" ? "y" : "x",
    other = axis === "w" ? "h" : "w";
  const delta = size - r[axis],
    line = r[coord] + r[axis];
  const neighbors = f.rooms.filter(
    (b) =>
      b[coord] === line &&
      b[cross] < r[cross] + r[other] &&
      b[cross] + b[other] > r[cross],
  );
  const rooms = f.rooms.map((b) =>
    b === r
      ? { ...r, [axis]: size }
      : neighbors.includes(b)
        ? { ...b, [coord]: line + delta, [axis]: b[axis] - delta }
        : b,
  );
  const openings = f.openings.map((o) =>
    o.vertical === (axis === "w") &&
    o[coord] === line &&
    o[cross] >= r[cross] &&
    o[cross] <= r[cross] + r[other]
      ? { ...o, [coord]: line + delta }
      : o,
  );
  const next = { ...f, rooms, openings };
  const runs = walls(next);
  const error = rooms.some(
    (b) => b.w < 80 || b.h < 80 || rooms.some((a) => a !== b && overlaps(a, b)),
  )
    ? "Rooms need at least 80 cm on each side and cannot overlap."
    : openings.some(
          (o) =>
            !runs.some(
              (w) =>
                w.vertical === o.vertical &&
                w.line === (o.vertical ? o.x : o.y) &&
                w.a + o.w / 2 <= (o.vertical ? o.y : o.x) &&
                w.b - o.w / 2 >= (o.vertical ? o.y : o.x),
            ),
        )
      ? "Move the affected opening first."
      : "";
  return { next, error, neighbors, delta };
}
/** Interpret a small offline set of demonstration requests for the selected item. */
export function suggest(
  f: Floor,
  id: string,
  input: string,
): Floor | undefined {
  const i = f.items.find((i) => i.id === id);
  if (!i) return;
  const s = input.toLowerCase().replace(",", ".");
  const match = s.match(/(\d+(?:\.\d+)?)\s*(cm|m)\b/);
  const cm = match
    ? Math.round(Number(match[1]) * (match[2] === "m" ? 100 : 1))
    : 0;
  const updated = { ...i };
  if (/rotate|girar|gira/.test(s))
    updated.angle =
      (i.angle + (/left|esquerda|izquierda/.test(s) ? 270 : 90)) % 360;
  else if (cm > 0 && cm < 3000) {
    if (/left|esquerda|izquierda/.test(s)) updated.x -= cm;
    else if (/right|direita|derecha/.test(s)) updated.x += cm;
    else if (/up|cima|arriba/.test(s)) updated.y -= cm;
    else if (/down|baixo|abajo/.test(s)) updated.y += cm;
    else if (/wide|largura|ancho/.test(s)) updated.w = cm;
    else return;
  } else return;
  return { ...f, items: f.items.map((a) => (i === a ? updated : a)) };
}
