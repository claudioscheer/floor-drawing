import type { WalkCamera, Piece } from "@fp/types";

/** Blend the orbit center, viewing distance and orientation together.
 * @param progress Elapsed fraction of the camera transition, clamped to [0,1].
 */
export function easeCamera(
  from: WalkCamera,
  to: WalkCamera,
  progress: number,
): WalkCamera {
  if (progress <= 0) return from;
  if (progress >= 1) return to;
  const t = progress * progress * (3 - 2 * progress);
  const mix = (a: number, b: number) => a + (b - a) * t;
  const turn = to.yaw - from.yaw;
  return {
    x: mix(from.x, to.x),
    y: mix(from.y, to.y),
    height: mix(from.height, to.height),
    angle: mix(from.angle, to.angle),
    pitch: mix(from.pitch, to.pitch),
    distance: mix(from.distance, to.distance),
    yaw: from.yaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * t,
  };
}

/** Prepare camera collision queries for the solid, oriented parts of a building.
 * Returns the unobstructed over-the-shoulder view in cm. The eye rises when
 * space behind the walker runs out, keeping the head below the lens.
 */
export function cameraSpace(levels: { elevation: number; parts: Piece[] }[]) {
  const solids = levels.flatMap(({ elevation, parts }) =>
    parts
      .filter((p) => !p.liftId)
      .map((p) => {
        const a = (p.angle * Math.PI) / 180;
        return {
          x: p.x,
          y: p.y,
          z: p.z + elevation,
          c: Math.cos(a),
          s: Math.sin(a),
          w: p.w / 2 + 5,
          h: p.h / 2 + 5,
          d: p.d / 2 + 5,
        };
      }),
  );
  return (view: WalkCamera, limit = Infinity) => {
    if (!view.distance) return view;
    const sx = Math.sin(view.yaw),
      sy = Math.cos(view.yaw);
    function reach(back: number, up: number) {
      let fraction = 1;
      for (const b of solids) {
        const z = view.height - b.z;
        if (Math.min(z, z + up) > b.d || Math.max(z, z + up) < -b.d) continue;
        const x = view.x - b.x,
          y = view.y - b.y;
        let start = 0,
          end = fraction;
        function clip(o: number, v: number, h: number) {
          if (Math.abs(v) < 1e-8) return Math.abs(o) < h;
          const l = (-h - o) / v,
            r = (h - o) / v;
          start = Math.max(start, Math.min(l, r));
          end = Math.min(end, Math.max(l, r));
          return start < end;
        }
        if (
          clip(z, up, b.d) &&
          clip(x * b.c + y * b.s, back * (sx * b.c + sy * b.s), b.w) &&
          clip(y * b.c - x * b.s, back * (sy * b.c - sx * b.s), b.h)
        )
          fraction = start;
      }
      return fraction;
    }
    const requested = view.distance * Math.cos(view.angle);
    const rise = view.distance * Math.sin(view.angle);
    const back = Math.min(limit, requested * reach(requested, rise));
    const tight = Math.max(0, 1 - back / 125);
    const up = Math.min(rise + (112 - rise) * tight, 112 * reach(0, 112));
    const fraction = reach(back, up);
    const angle = Math.atan2(up, back);
    return {
      ...view,
      distance: Math.hypot(back, up) * fraction,
      angle,
      // Keep the path ahead in frame even with a wall directly behind the walker.
      pitch: view.pitch - (angle - view.angle) * (0.84 - 0.32 * tight),
    };
  };
}
