import { along, stairParts } from "./stairs";
import type { Box, Floor, Item, Room, Point } from "@fp/types";
import { item } from "./plan";

/** Conservative bounds of a rotated item in plan centimeters. */
export function footprint(i: Box & { angle: number }): Box {
  const a = (i.angle * Math.PI) / 180,
    c = Math.abs(Math.cos(a)),
    s = Math.abs(Math.sin(a));
  const w = c * i.w + s * i.h,
    h = s * i.w + c * i.h;
  return { x: i.x - w / 2, y: i.y - h / 2, w, h };
}
/** Test a rectangular footprint against a room, allowing for rounding in rotated bounds. */
export function inside(r: Box, b: Box) {
  return (
    b.x >= r.x - 0.001 &&
    b.y >= r.y - 0.001 &&
    b.x + b.w <= r.x + r.w + 0.001 &&
    b.y + b.h <= r.y + r.h + 0.001
  );
}
/** Check for intersection with an optional spacing allowance in centimeters. */
export function intersects(a: Box, b: Box, gap = 0) {
  return (
    a.x < b.x + b.w + gap &&
    b.x < a.x + a.w + gap &&
    a.y < b.y + b.h + gap &&
    b.y < a.y + a.h + gap
  );
}
/** Occupied rectangles, including 60 cm at each open stair end. */
export function spaces(i: Item) {
  if (i.kind !== "Stairs") return [footprint(i)];
  const { first, last, parts } = stairParts(i);
  return parts.map((run) => {
    const start = run === first ? 60 : 0,
      end = run === last ? 60 : 0;
    return footprint({
      ...run,
      ...along(run, 0, (start - end) / 2),
      h: run.h + start + end,
    });
  });
}
/** Detect a new boundary violation when applying an assistant edit. */
export function invalidPosition(f: Floor, old: Item, next: Item) {
  const r = f.rooms.find((r) => inside(r, footprint(old)));
  if (!r) return false;
  const box = footprint(next);
  return (
    !inside(r, box) ||
    (next.height ?? 0) > (r.height ?? 270) ||
    (old.kind !== "Rug" &&
      f.items.some(
        (j) =>
          j.id !== old.id &&
          j.kind !== "Rug" &&
          spaces(j).some(
            (b) =>
              spaces(next).some((a) => intersects(a, b)) &&
              !spaces(old).some((a) => intersects(a, b)),
          ),
      ))
  );
}
function doorSpaces(f: Floor) {
  return f.openings
    .filter((o) => o.kind === "door")
    .map((o) => ({
      x: o.x - o.w * (o.vertical ? 1 : 0.5),
      y: o.y - o.w * (o.vertical ? 0.5 : 1),
      w: o.w * (o.vertical ? 2 : 1),
      h: o.w * (o.vertical ? 1 : 2),
    }));
}
/** Pack furniture into an isolated preview. Discard the preview if any piece fails. */
export function furnish(f: Floor, r: Room, names: string[], clearance = 12) {
  const blocked = f.items.flatMap(spaces);
  const doors = doorSpaces(f);
  const pieces = names
    .map((k) => item(k, 0, 0))
    .sort((a, b) => b.w * b.h - a.w * a.h);
  for (const piece of pieces) {
    const left = r.x + 12 + piece.w / 2,
      top = r.y + 12 + piece.h / 2,
      right = r.x + r.w - 12 - piece.w / 2,
      bottom = r.y + r.h - clearance - piece.h / 2;
    if (right < left || bottom < top) return false;
    const mid = r.x + r.w / 2;
    const candidates: number[][] = [];
    const peers = f.items.filter((i) => inside(r, footprint(i)));
    if (piece.kind === "Dining table")
      candidates.push([mid, Math.min(r.y + r.h / 2, bottom - 88)]);
    if (piece.kind === "Nightstand")
      candidates.push([mid - 124, top], [mid + 124, top]);
    if (
      ["Bed", "Sofa", "Desk"].includes(piece.kind) &&
      names.filter((k) => k === piece.kind).length === 1
    )
      candidates.push([mid, top]);
    if (piece.kind === "Coffee table") candidates.push([mid, top + 140]);
    if (piece.kind === "Chair") {
      for (const desk of peers.filter((i) => i.kind === "Desk"))
        candidates.push([desk.x, desk.y + desk.h / 2 + 44]);
      for (const t of peers.filter((i) => i.kind === "Dining table")) {
        for (const dy of [-1, 1])
          for (const dx of [-1, 1])
            candidates.push([
              t.x + (dx * t.w) / 4,
              t.y + dy * (t.h / 2 + 42),
              dy < 0 ? 180 : 0,
            ]);
      }
    }
    if (piece.kind === "Wardrobe") candidates.push([mid, bottom]);
    candidates.push([left, top], [right, top], [left, bottom], [right, bottom]);
    function fits(x: number, y: number, angle = 0) {
      if (x < left || x > right || y < top || y > bottom) return false;
      Object.assign(piece, { x, y, angle });
      const box = footprint(piece);
      return (
        !blocked.some((b) => intersects(box, b, 6)) &&
        !doors.some((b) => intersects(box, b))
      );
    }
    let placed = candidates.some(([x, y, a]) => fits(x, y, a));
    for (let y = top; y <= bottom && !placed; y += 10)
      for (let x = left; x <= right && !placed; x += 10) placed = fits(x, y);
    if (!placed) return false;
    blocked.push(footprint(piece));
    f.items.push(piece);
  }
  return true;
}
/** Add catalog items together, keeping the selected room and previous items intact. */
export function placeItems(
  f: Floor,
  names: string[],
  center: Point,
  room?: Room,
) {
  const rooms = room
    ? [room]
    : [...f.rooms].sort(
        (a, b) =>
          Math.hypot(a.x + a.w / 2 - center.x, a.y + a.h / 2 - center.y) -
          Math.hypot(b.x + b.w / 2 - center.x, b.y + b.h / 2 - center.y),
      );
  if (!rooms.length)
    rooms.push({
      id: "",
      name: "",
      finish: "",
      x: center.x - 225,
      y: center.y - 225,
      w: 450,
      h: 450,
    });
  for (const r of rooms) {
    const next = { ...f, items: [...f.items] };
    if (furnish(next, r, names)) return next;
  }
  return undefined;
}
