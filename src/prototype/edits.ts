import type {
  Floor,
  Room,
  Opening,
  EditPreview,
  Point,
  Selection,
} from "@fp/types";
import { overlaps, walls } from "./plan";
/** Preview a change to one edge. Stop before moving a second wall. */
export function resize(
  f: Floor,
  r: Room,
  axis: "w" | "h",
  size: number,
  start = false,
) {
  const coord = axis === "w" ? "x" : "y",
    cross = axis === "w" ? "y" : "x",
    other = axis === "w" ? "h" : "w";
  const delta = size - r[axis],
    line = r[coord] + (start ? 0 : r[axis]);
  const neighbors = f.rooms.filter(
    (b) =>
      b !== r &&
      b[coord] + (start ? b[axis] : 0) === line &&
      b[cross] < r[cross] + r[other] &&
      b[cross] + b[other] > r[cross],
  );
  const rooms = f.rooms.map((b) =>
    b === r
      ? { ...r, [coord]: r[coord] - (start ? delta : 0), [axis]: size }
      : neighbors.includes(b)
        ? {
            ...b,
            [coord]: start ? b[coord] : line + delta,
            [axis]: b[axis] - delta,
          }
        : b,
  );
  const openings = f.openings.map((o) =>
    o.vertical === (axis === "w") &&
    o[coord] === line &&
    o[cross] >= r[cross] &&
    o[cross] <= r[cross] + r[other]
      ? { ...o, [coord]: line + (start ? -delta : delta) }
      : o,
  );
  const next = { ...f, rooms, openings };

  const error = rooms.some(
    (b) => b.w < 80 || b.h < 80 || rooms.some((a) => a !== b && overlaps(a, b)),
  )
    ? "Rooms need at least 80 cm on each side and cannot overlap."
    : openings.some(
          (o) =>
            !fits(next, o) &&
            fits(f, f.openings.find((a) => a.id === o.id) ?? o),
        )
      ? "Move the affected opening first."
      : "";
  return { next, error, neighbors, delta };
}
/** Move a selected item or slide an opening along its wall, in centimeters. */
export function translate(
  f: Floor,
  s: Selection,
  direction: string,
  distance: number,
): EditPreview | undefined {
  if (
    "finish" in s ||
    !Number.isFinite(distance) ||
    distance <= 0 ||
    distance > 10000
  )
    return;
  const dx =
    direction === "left" ? -distance : direction === "right" ? distance : 0;
  const dy =
    direction === "up" ? -distance : direction === "down" ? distance : 0;
  if (!dx && !dy) return;
  const pos = { x: s.x + dx, y: s.y + dy };
  const result: EditPreview = { next: f, error: "", affected: [], strips: [] };
  if ("angle" in s)
    result.next = {
      ...f,
      items: f.items.map((i) => (i === s ? { ...i, ...pos } : i)),
    };
  else {
    const opening = { ...s, ...pos };
    if ((s.vertical ? dx : dy) || !fits(f, opening))
      result.error = "Move along the wall and leave space for other openings.";
    else
      result.next = {
        ...f,
        openings: f.openings.map((o) => (o === s ? opening : o)),
      };
  }
  return result;
}

/** Whether a room borders the center of this opening. */
export function borders(r: Room, o: Opening) {
  return o.vertical
    ? (r.x === o.x || r.x + r.w === o.x) && o.y >= r.y && o.y <= r.y + r.h
    : (r.y === o.y || r.y + r.h === o.y) && o.x >= r.x && o.x <= r.x + r.w;
}

/** Top edge of an opening above the floor in cm, including the sill. */
export function openingTop(o: Opening) {
  return o.kind === "window" ? 75 + (o.height ?? 145) : (o.height ?? 215);
}

function fits(f: Floor, o: Opening) {
  const t = o.vertical ? o.y : o.x,
    line = o.vertical ? o.x : o.y;
  return (
    !f.rooms.some((r) => borders(r, o) && openingTop(o) > (r.height ?? 270)) &&
    walls(f).some(
      (w) =>
        w.vertical === o.vertical &&
        w.line === line &&
        t - o.w / 2 >= w.a + 6 &&
        t + o.w / 2 <= w.b - 6,
    ) &&
    !f.openings.some(
      (b) =>
        b.id !== o.id &&
        b.vertical === o.vertical &&
        (b.vertical ? b.x : b.y) === line &&
        Math.abs(t - (b.vertical ? b.y : b.x)) < (o.w + b.w) / 2 + 8,
    ) &&
    !walls(f).some(
      (w) =>
        w.vertical !== o.vertical &&
        line >= w.a &&
        line <= w.b &&
        Math.abs(t - w.line) < o.w / 2 + 6,
    )
  );
}
/** Validate dimensions from pointer, form or model. edge is in the object's local frame. */
export function dimensions(
  f: Floor,
  s: Selection,
  size: { w?: number; h?: number; height?: number },
  edge = "",
): EditPreview {
  const result: EditPreview = { next: f, error: "", affected: [], strips: [] };
  const w = size.w ?? s.w,
    h = size.h ?? ("h" in s ? s.h : 1);
  if (![w, h].every((n) => Number.isFinite(n) && n >= 1 && n <= 10000)) {
    result.error = "Enter a size between 1 cm and 100 m.";
    return result;
  }
  if (size.height !== undefined) {
    const { height } = size;
    if (
      !Number.isFinite(height) ||
      height < 1 ||
      height > 10000 ||
      size.w !== undefined ||
      size.h !== undefined
    )
      result.error = "Enter a size between 1 cm and 100 m.";
    else if ("vertical" in s) {
      const o = { ...s, height };
      if (
        f.rooms.some((r) => borders(r, o) && openingTop(o) > (r.height ?? 270))
      )
        result.error = "The opening must fit below the ceiling.";
      else
        result.next = {
          ...f,
          openings: f.openings.map((a) => (a === s ? o : a)),
        };
    } else if ("angle" in s)
      result.next = {
        ...f,
        items: f.items.map((i) => (i === s ? { ...i, height } : i)),
      };
    else if (f.openings.some((o) => borders(s, o) && openingTop(o) > height))
      result.error = "The opening must fit below the ceiling.";
    else
      result.next = {
        ...f,
        rooms: f.rooms.map((r) => (r === s ? { ...r, height } : r)),
      };
    return result;
  }
  const sx = edge.includes("w") ? -1 : edge.includes("e") ? 1 : 0;
  const sy = edge.includes("n") ? -1 : edge.includes("s") ? 1 : 0;
  if ("vertical" in s) {
    const shift = (sx * (w - s.w)) / 2;
    const o = {
      ...s,
      w,
      x: s.x + (s.vertical ? 0 : shift),
      y: s.y + (s.vertical ? shift : 0),
    };
    if (size.h !== undefined || w < 15 || !fits(f, o))
      result.error = "That size cannot fit on this wall.";
    else
      result.next = {
        ...f,
        openings: f.openings.map((a) => (a === s ? o : a)),
      };
  } else if ("angle" in s) {
    const t = (s.angle * Math.PI) / 180,
      dx = (sx * (w - s.w)) / 2,
      dy = (sy * (h - s.h)) / 2;
    const updated = {
      ...s,
      w,
      h,
      x: s.x + dx * Math.cos(t) - dy * Math.sin(t),
      y: s.y + dy * Math.cos(t) + dx * Math.sin(t),
    };
    result.next = { ...f, items: f.items.map((i) => (i === s ? updated : i)) };
  } else {
    for (const axis of ["w", "h"] as const) {
      const r = result.next.rooms.find((a) => a.id === s.id);
      if (!r || size[axis] === undefined || size[axis] === r[axis]) continue;
      const start = axis === "w" ? sx < 0 : sy < 0;
      const { next, error, neighbors, delta } = resize(
        result.next,
        r,
        axis,
        size[axis],
        start,
      );
      if (error) {
        result.error = error;
        break;
      }
      result.next = next;
      for (const b of neighbors)
        result.affected.push({
          name: b.name,
          from: b[axis],
          to: b[axis] - delta,
        });
      if (neighbors.length)
        result.strips.push(
          axis === "w"
            ? {
                x: start ? r.x - Math.max(delta, 0) : r.x + Math.min(r.w, w),
                y: r.y,
                w: Math.abs(delta),
                h: r.h,
              }
            : {
                x: r.x,
                y: start ? r.y - Math.max(delta, 0) : r.y + Math.min(r.h, h),
                w: r.w,
                h: Math.abs(delta),
              },
        );
    }
  }
  if (result.error) result.next = f;
  return result;
}
/** Project the world-space drag onto the selection axes. All distances in cm. */
export function stretch(
  f: Floor,
  s: Selection,
  edge: string,
  start: Point,
  now: Point,
) {
  const dx = now.x - start.x,
    dy = now.y - start.y;
  const angle = "angle" in s ? s.angle : "vertical" in s && s.vertical ? 90 : 0;
  const a = (angle * Math.PI) / 180;
  const x = Math.round(dx * Math.cos(a) + dy * Math.sin(a)),
    y = Math.round(dy * Math.cos(a) - dx * Math.sin(a));
  const w = s.w + (edge.includes("w") ? -x : edge.includes("e") ? x : 0);
  const h =
    "h" in s
      ? s.h + (edge.includes("n") ? -y : edge.includes("s") ? y : 0)
      : undefined;
  return dimensions(f, s, { w, h }, edge);
}
