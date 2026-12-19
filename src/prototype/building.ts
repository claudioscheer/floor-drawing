import type { Floor, Story, Item, Point, BuildingView } from "@fp/types";
import { bounds } from "./plan";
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
function local(i: Item, p: Point) {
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
    const next = local(i, to),
      prev = local(i, from);
    const contains = (p: Point) =>
      Math.abs(p.x) < i.w / 2 && Math.abs(p.y) < i.h / 2;
    if (!contains(next) && !contains(prev)) continue;
    if (i.kind === "Stairs") {
      if (contains(prev)) continue;
      const up = i.stops[0] === f.id;
      if ((up ? next.y : -next.y) > i.h * 0.17)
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

/** Eye position in cm along the actual flight or shaft between two stops. */
export function rideView(i: Item, from: number, to: number, t: number) {
  const a = (i.angle * Math.PI) / 180,
    up = to > from,
    stairs = i.kind === "Stairs";
  const offset = stairs ? (up ? 1 : -1) * (0.5 - t) * i.h : 0;
  return {
    x: i.x - offset * Math.sin(a),
    y: i.y + offset * Math.cos(a),
    height: 157 + from + (to - from) * t,
    yaw: -a + (stairs && up ? 0 : Math.PI),
    pitch: stairs ? (up ? -0.12 : -0.72) : -0.21,
  };
}

/** Test one short walking stride against room edges. Shared walls can only
 * be crossed at doorways. Keep people on the slab of upper stories.
 */
export function canStep(
  f: Floor,
  from: Point,
  to: Point,
  aboveGround: boolean,
) {
  if (!f.rooms.length) return true;
  const at = (p: Point) =>
    f.rooms.find(
      (r) => p.x >= r.x && p.y >= r.y && p.x < r.x + r.w && p.y < r.y + r.h,
    );
  const a = at(from),
    b = at(to);
  if (a === b) {
    // Keep the camera out of the wall thickness, even when a stride stops
    // just short of crossing a room boundary. Leave openings traversable.
    for (const r of f.rooms) {
      for (const vertical of [true, false]) {
        const cross = vertical ? to.y : to.x;
        const low = vertical ? r.y : r.x;
        if (cross < low || cross > low + (vertical ? r.h : r.w)) continue;
        const start = vertical ? r.x : r.y;
        for (const line of [start, start + (vertical ? r.w : r.h)]) {
          const before = Math.abs((vertical ? from.x : from.y) - line);
          const after = Math.abs((vertical ? to.x : to.y) - line);
          if (after >= 16 || after >= before) continue;
          if (
            !f.openings.some(
              (o) =>
                o.vertical === vertical &&
                o.kind === "door" &&
                (vertical ? o.x : o.y) === line &&
                Math.abs(cross - (vertical ? o.y : o.x)) < o.w / 2 - 6,
            )
          )
            return false;
        }
      }
    }
    return true;
  }
  if (aboveGround && !b) return false;
  return f.openings.some((o) => {
    if (o.kind !== "door") return false;
    const line = o.vertical ? o.x : o.y;
    const start = (o.vertical ? from.x : from.y) - line;
    const end = (o.vertical ? to.x : to.y) - line;
    return (
      start * end <= 0 &&
      start !== end &&
      Math.abs(o.vertical ? to.y - o.y : to.x - o.x) < o.w / 2 - 6
    );
  });
}
