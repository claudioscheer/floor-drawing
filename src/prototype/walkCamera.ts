import type { WalkCamera } from "@fp/types";

/** Blend the orbit center, viewing distance and cutaway together.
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
  const a = from.cut,
    b = to.cut;
  let cut = to.cut;
  if (a && b) {
    // Keep the lower story active while the upper floor opens or closes.
    // Reveal the slab behind the walker while the walls stay cut away.
    const lower = a.elevation <= b.elevation ? a : b;
    cut = {
      ...lower,
      front: mix(a.front, b.front),
      deck: mix(
        a.floor === lower.floor ? a.deck : a.front,
        b.floor === lower.floor ? b.deck : b.front,
      ),
      slab: mix(
        a.floor === lower.floor ? (a.slab ?? a.deck) : -from.distance,
        b.floor === lower.floor ? (b.slab ?? b.deck) : -to.distance,
      ),
    };
  }
  return {
    x: mix(from.x, to.x),
    y: mix(from.y, to.y),
    height: mix(from.height, to.height),
    angle: mix(from.angle, to.angle),
    pitch: mix(from.pitch, to.pitch),
    distance: mix(from.distance, to.distance),
    yaw: from.yaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * t,
    cut,
  };
}
