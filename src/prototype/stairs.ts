import type { Box, Item, Point } from "@fp/types";

type Segment = Box & { angle: number };
/** Point in plan cm relative to the center of a rotated run, with negative Y uphill. */
export function along(run: Segment, x: number, y: number): Point {
  const a = (run.angle * Math.PI) / 180;
  return {
    x: run.x + x * Math.cos(a) - y * Math.sin(a),
    y: run.y + x * Math.sin(a) + y * Math.cos(a),
  };
}

/** Split the outer dimensions of a staircase into oriented runs and a square landing, in cm. */
export function stairParts(i: Item) {
  if (!i.turn) return { first: i, last: i, corner: undefined, parts: [i] };
  const w = 100,
    sign = i.turn === "right" ? 1 : -1;
  const x = (-sign * (i.w - w)) / 2,
    y = -(i.h - w) / 2;
  const first = { ...along(i, x, w / 2), w, h: i.h - w, angle: i.angle };
  const corner = { ...along(i, x, y), w, h: w, angle: i.angle };
  const last = {
    ...along(i, (sign * w) / 2, y),
    w,
    h: i.w - w,
    angle: i.angle + sign * 90,
  };
  return { first, last, corner, parts: [first, corner, last] };
}

/** Divide risers proportionally to the two runs. The intermediate landing is level. */
export function risers(i: Item, steps: number) {
  const { first, last, corner } = stairParts(i);
  return corner
    ? Math.max(
        1,
        Math.min(steps - 1, Math.round((steps * first.h) / (first.h + last.h))),
      )
    : steps;
}

/** Walk a flight in either direction. Turn along a quadratic curve on the flat landing. */
export function stairTravel(i: Item, from: number, to: number, t: number) {
  const up = to > from;
  const progress = up ? t : 1 - t;
  const { first, last, corner } = stairParts(i);
  let pos: Point,
    angle = first.angle,
    rise = progress;
  if (!corner) pos = along(first, 0, (0.5 - progress) * first.h);
  else {
    const steps = Math.ceil(Math.abs(to - from) / 18);
    const split = risers(i, steps) / steps;
    const d = progress * (first.h + corner.w + last.h);
    if (d < first.h) {
      pos = along(first, 0, first.h / 2 - d);
      rise = (d / first.h) * split;
    } else if (d > first.h + corner.w) {
      const v = (d - first.h - corner.w) / last.h;
      pos = along(last, 0, (0.5 - v) * last.h);
      rise = split + v * (1 - split);
      angle = last.angle;
    } else {
      const v = (d - first.h) / corner.w,
        u = 1 - v;
      const a = along(first, 0, -first.h / 2),
        b = along(last, 0, last.h / 2);
      pos = {
        x: a.x * u * u + 2 * corner.x * u * v + b.x * v * v,
        y: a.y * u * u + 2 * corner.y * u * v + b.y * v * v,
      };
      angle +=
        ((Math.atan2(v, u) * 180) / Math.PI) *
        Math.sign(last.angle - first.angle);
      rise = split;
    }
  }
  return {
    ...pos,
    height: 157 + Math.min(from, to) + Math.abs(to - from) * rise,
    yaw: (-angle * Math.PI) / 180 + (up ? 0 : Math.PI),
    pitch: up ? -0.12 : -0.72,
  };
}
