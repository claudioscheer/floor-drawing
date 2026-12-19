import { expect, test } from "vitest";
import type { WalkCamera } from "@fp/types";
import { easeCamera, cameraSpace } from "@fp/prototype/walkCamera";
import { empty, item } from "@fp/prototype/plan";
import { building } from "@fp/prototype/building";

const stairs: WalkCamera = {
  x: 315,
  y: 225,
  height: 231,
  yaw: Math.PI - 0.1,
  angle: 0.94,
  pitch: -0.94,
  distance: 650,
};
const follow: WalkCamera = {
  x: 315,
  y: 405,
  height: 368,
  yaw: -Math.PI + 0.1,
  angle: 1,
  pitch: -0.9,
  distance: 500,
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
  }
});
test("a quick reversal continues from the displayed camera position", () => {
  const partial = easeCamera(stairs, follow, 0.56);
  const next = easeCamera(partial, stairs, 0.001);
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
});

test("the shoulder camera pulls in before a wall and rises in tight spaces", () => {
  const f = empty();
  f.rooms.push({
    id: "room",
    name: "Room",
    x: 0,
    y: 0,
    w: 450,
    h: 450,
    finish: "#abcdef",
  });
  const fit = cameraSpace(building([f], "Walk"));
  const v = {
    x: 225,
    y: 200,
    height: 143,
    yaw: 0,
    pitch: -0.22,
    distance: 200,
    angle: 0.31,
  };
  expect(fit(v).distance).toBeCloseTo(200);
  for (const y of [300, 380, 420]) {
    const actual = fit({ ...v, y });
    expect(y + actual.distance * Math.cos(actual.angle)).toBeLessThanOrEqual(
      438.001,
    );
    expect(
      actual.height + actual.distance * Math.sin(actual.angle),
    ).toBeLessThan(270);
    expect(actual.distance).toBeGreaterThan(70);
  }
  f.items = [item("Wardrobe", 225, 300, 45)];
  expect(cameraSpace(building([f], "Walk"))(v).distance).toBeLessThan(200);
});
test("the finished ceiling and floor above have separate undersides", () => {
  const levels = building(
    [empty(), empty()].map((f) => ({
      ...f,
      rooms: [
        { id: f.id, x: 0, y: 0, w: 450, h: 450, finish: "#ddd", name: "Room" },
      ],
    })),
    "Walk",
  );
  const ceiling = levels[0].parts.find((p) => p.layer === "ceiling");
  if (!ceiling) throw Error("Missing ceiling");
  const underside = ceiling.z - ceiling.d / 2;
  expect(underside).toBe(270);
  for (const slab of levels[1].parts.filter((p) => p.layer === "slab")) {
    expect(levels[1].elevation + slab.z - slab.d / 2).toBeGreaterThan(
      underside,
    );
  }
});
