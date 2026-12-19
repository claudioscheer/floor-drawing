import { along, stairParts, stairTravel } from "./stairs";
import type { Floor, Story, Item, Point, BuildingView } from "@fp/types";
import { bounds, walls } from "./plan";
import { pieces } from "./pieces";

/** Align floor surfaces in shared plan coordinates, using the tallest room
 * and a 20 cm slab. Only the separated view adds display space.
 */
export function stories(floors: Floor[], separated = false): Story[] {
  let elevation = 0;
  const gap = separated
    ? Math.max(...floors.map((f) => bounds(f).h)) * 0.65
    : 0;
  return floors.map((floor) => {
    const rise =
      20 +
      (floor.rooms.length
        ? Math.max(...floor.rooms.map((r) => r.height ?? 270))
        : 270);
    const story = { floor, elevation, rise };
    elevation += rise + gap;
    return story;
  });
}

/** Generate a complete building in cm. Keep floor order and horizontal offsets. */
export function building(floors: Floor[], view: BuildingView) {
  const full = view === "Walk" || view === "Building";
  return stories(floors, view === "Separated").map((story) => ({
    ...story,
    parts: pieces(story.floor, full, full ? story : undefined, view),
  }));
}

/** Convert world coordinates to plan cm relative to a connector's center. */
function local(i: Pick<Item, "x" | "y" | "angle">, p: Point) {
  const a = (i.angle * Math.PI) / 180,
    dx = p.x - i.x,
    dy = p.y - i.y;
  return {
    x: dx * Math.cos(a) + dy * Math.sin(a),
    y: dy * Math.cos(a) - dx * Math.sin(a),
  };
}

/** Check the approach to a stair flight, and the solid sides and back of
 * a shaft. Enter the elevator only through the door on a served floor.
 */
export function passage(f: Floor, from: Point, to: Point) {
  for (const i of f.items) {
    if (!i.stops || i.stops.length < 2) continue;
    const up = i.stops[0] === f.id;
    const runs = i.turn ? stairParts(i) : undefined;
    const entry = runs ? (up ? runs.first : runs.last) : i;
    const next = local(entry, to),
      prev = local(entry, from);
    const contains = (p: Point) =>
      Math.abs(p.x) < entry.w / 2 && Math.abs(p.y) < entry.h / 2;
    if (!contains(next) && !contains(prev)) continue;
    if (i.kind === "Stairs") {
      // A cramped legacy landing can leave the walker on the end tread.
      // Allow stepping away, and trigger the return only on inward movement.
      if (
        contains(prev) &&
        (!contains(next) || (up ? prev.y - next.y : next.y - prev.y) <= 0.001)
      )
        continue;
      if ((up ? next.y : -next.y) > entry.h * 0.17)
        return { stairs: i, to: up ? i.stops[1] : i.stops[0] };
      return { blocked: true };
    }
    if (i.kind === "Elevator") {
      if (!i.stops.includes(f.id)) return { blocked: true };
      if (contains(next) !== contains(prev)) {
        const door =
          next.y > 0 &&
          prev.y > 0 &&
          Math.abs(next.x) < i.w * 0.29 &&
          Math.abs(prev.x) < i.w * 0.29;
        if (!door) return { blocked: true };
      }
      if (
        contains(next) &&
        (Math.abs(next.x) > i.w / 2 - 14 || next.y < -i.h / 2 + 14)
      )
        return { blocked: true };
    }
  }
  return {};
}

/** Identify the occupied car and order served destinations, nearest up first.
 * @param p Walker center in plan centimeters.
 */
export function elevatorAt(f: Floor, p: Point, floors: Floor[]) {
  for (const lift of f.items) {
    if (lift.kind !== "Elevator" || !lift.stops?.includes(f.id)) continue;
    const at = local(lift, p);
    if (Math.abs(at.x) >= lift.w / 2 || Math.abs(at.y) >= lift.h / 2) continue;
    const index = floors.indexOf(f);
    const stops = [
      ...floors.slice(index + 1),
      ...floors.slice(0, index).reverse(),
    ].filter((g) => lift.stops?.includes(g.id));
    if (stops.length) return { lift, stops };
  }
  return undefined;
}

/** Eye position in cm along the actual flight or shaft between two stops. */
export function rideView(i: Item, from: number, to: number, t: number) {
  if (i.kind === "Stairs") return stairTravel(i, from, to, t);
  return {
    x: i.x,
    y: i.y,
    height: 157 + from + (to - from) * t,
    yaw: Math.PI - (i.angle * Math.PI) / 180,
    pitch: -0.21,
  };
}

/** Build a walking collision test once per floor. Each obstacle is padded
 * for a 40 cm wide walker. Test the entire stride in obstacle coordinates
 * so even a long step cannot skip a thin wall or rotated piece of furniture.
 */
export function walkingSpace(f: Floor, aboveGround: boolean) {
  const barriers: ((from: Point, to: Point) => boolean)[] = [];
  function block(x: number, y: number, w: number, h: number, angle = 0) {
    const a = (angle * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    const halfW = w / 2 + 20,
      halfH = h / 2 + 20;
    barriers.push((from, to) => {
      const u = (from.x - x) * c + (from.y - y) * s,
        v = (from.y - y) * c - (from.x - x) * s;
      const dx = (to.x - from.x) * c + (to.y - from.y) * s,
        dy = (to.y - from.y) * c - (to.x - from.x) * s;
      if (Math.abs(u) < halfW && Math.abs(v) < halfH) {
        // A legacy plan can put the initial position inside the margin.
        // Only allow an outward step through the nearest face.
        return halfW - Math.abs(u) < halfH - Math.abs(v)
          ? u * dx <= 0
          : v * dy <= 0;
      }
      let start = 0,
        end = 1;
      function clip(origin: number, delta: number, extent: number) {
        if (Math.abs(delta) < 1e-9) return Math.abs(origin) < extent;
        const lo = (-extent - origin) / delta,
          hi = (extent - origin) / delta;
        start = Math.max(start, Math.min(lo, hi));
        end = Math.min(end, Math.max(lo, hi));
        return start < end;
      }
      return clip(u, dx, halfW) && clip(v, dy, halfH);
    });
  }
  const roomAt = (p: Point) =>
    f.rooms.some(
      (r) => p.x >= r.x && p.y >= r.y && p.x < r.x + r.w && p.y < r.y + r.h,
    );
  for (const { vertical, line, a, b } of walls(f)) {
    const along = (p: Point) => (vertical ? p.y : p.x);
    const doors = f.openings
      .filter(
        (o) =>
          o.kind === "door" &&
          o.vertical === vertical &&
          (vertical ? o.x : o.y) === line &&
          along(o) >= a &&
          along(o) <= b,
      )
      .sort((p, q) => along(p) - along(q));
    let cursor = a;
    function solid(end: number) {
      if (end <= cursor) return;
      const mid = (cursor + end) / 2;
      if (vertical) block(line, mid, 14, end - cursor);
      else block(mid, line, end - cursor, 14);
    }
    for (const door of doors) {
      if (
        aboveGround &&
        [-1, 1].some(
          (d) =>
            !roomAt({
              x: door.x + (vertical ? d : 0),
              y: door.y + (vertical ? 0 : d),
            }),
        )
      )
        continue;
      solid(along(door) - door.w / 2 + 4);
      cursor = along(door) + door.w / 2 - 4;
    }
    solid(b);
  }
  for (const i of f.items) {
    if (i.kind === "Rug") continue;
    const a = (i.angle * Math.PI) / 180;
    const part = (u: number, v: number, w: number, h: number) =>
      block(
        i.x + u * Math.cos(a) - v * Math.sin(a),
        i.y + u * Math.sin(a) + v * Math.cos(a),
        w,
        h,
        i.angle,
      );
    if (i.kind === "Elevator" && i.stops?.includes(f.id)) {
      part(0, 4 - i.h / 2, i.w, 8);
      for (const side of [-1, 1]) {
        part(side * (i.w / 2 - 4), 0, 8, i.h);
        part(side * i.w * 0.4, i.h / 2 - 4, i.w * 0.2, 8);
      }
    } else if (
      i.kind === "Stairs" &&
      i.stops?.length === 2 &&
      i.stops.includes(f.id)
    ) {
      // Leave the entry end open so a stride onto the tread starts travel.
      const sign = i.stops[0] === f.id ? 1 : -1;
      const { first, last, parts } = stairParts(i);
      for (const run of parts) {
        if (run === (sign === 1 ? first : last)) {
          const center = along(run, 0, -sign * run.h * 0.16);
          block(center.x, center.y, run.w, run.h * 0.68, run.angle);
        } else block(run.x, run.y, run.w, run.h, run.angle);
      }
    } else if (i.turn) {
      for (const run of stairParts(i).parts)
        block(run.x, run.y, run.w, run.h, run.angle);
    } else part(0, 0, i.w, i.h);
  }
  return (from: Point, to: Point) =>
    !(aboveGround && f.rooms.length && !roomAt(to)) &&
    !barriers.some((hit) => hit(from, to));
}

/** Check one stride in plan cm against walls, doors and solid furniture. */
export function canStep(
  f: Floor,
  from: Point,
  to: Point,
  aboveGround: boolean,
) {
  return walkingSpace(f, aboveGround)(from, to);
}
