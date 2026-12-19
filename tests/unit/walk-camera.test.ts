import { expect, test } from "vitest";
import type { WalkCamera } from "@fp/types";
import { easeCamera } from "@fp/prototype/walkCamera";
import { empty } from "@fp/prototype/plan";

const lower = empty();
const upper = empty("Upper");
const stairs: WalkCamera = {
  x: 315,
  y: 225,
  height: 231,
  yaw: Math.PI - 0.1,
  angle: 0.94,
  pitch: -0.94,
  distance: 650,
  cut: { floor: lower, elevation: 0, front: -168, deck: 150 },
};
const follow: WalkCamera = {
  x: 315,
  y: 405,
  height: 368,
  yaw: -Math.PI + 0.1,
  angle: 1,
  pitch: -0.9,
  distance: 500,
  cut: { floor: upper, elevation: 290, front: -18, deck: 206 },
};

test("stair framing eases in and out over the shorter turn, in either direction", () => {
  for (const [a, b] of [
    [stairs, follow],
    [follow, stairs],
  ]) {
    expect(easeCamera(a, b, -0.1)).toBe(a);
    expect(easeCamera(a, b, 1.1)).toBe(b);
    expect(easeCamera(a, b, 0.01).y).toBeCloseTo(a.y, 0);
    expect(easeCamera(a, b, 0.99).y).toBeCloseTo(b.y, 0);
    const mid = easeCamera(a, b, 0.5);
    expect(Math.abs(mid.yaw)).toBeCloseTo(Math.PI);
    expect(mid.y).toBe(315);
    expect(mid.distance).toBe(575);
    expect(mid.cut?.floor).toBe(lower);
    expect(mid.cut?.deck).toBe(66);
    expect(mid.cut?.slab).toBe(-175);
  }
});
test("a quick reversal continues from the displayed cut rather than resetting the floor", () => {
  const partial = easeCamera(stairs, follow, 0.56);
  const next = easeCamera(partial, stairs, 0.001);
  expect(next.cut?.slab).toBeCloseTo(partial.cut?.slab ?? 0, 2);
  expect(next.height).toBeCloseTo(partial.height, 2);
  expect(next.pitch).toBeCloseTo(partial.pitch, 2);
  expect(next.yaw).toBeCloseTo(partial.yaw, 2);
});
test("first-person transitions keep the eye on the travel path without an orbit", () => {
  const eye = {
    x: 30,
    y: 180,
    height: 157,
    yaw: 0,
    pitch: -0.25,
    distance: 0,
    angle: 0,
  };
  const mid = easeCamera(
    eye,
    { ...eye, height: 447, y: 480, pitch: -0.72 },
    0.5,
  );
  expect(mid).toMatchObject({ x: 30, y: 330, height: 302, distance: 0 });
  expect(mid.cut).toBeUndefined();
});
