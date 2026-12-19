import { describe, it, expect } from "vitest";
import type { Floor, Piece } from "@fp/types";
import {
  building,
  passage,
  rideView,
  canStep,
  elevatorAt,
} from "@fp/prototype/building";
import { walkView } from "@fp/prototype/walk";
import { empty, item } from "@fp/prototype/plan";

function house() {
  const floors: Floor[] = [310, 250, 275].map((height, i) => ({
    ...empty("Level " + i),
    rooms: [
      {
        x: 0,
        y: 0,
        w: 600,
        h: 600,
        height,
        id: "r" + i,
        finish: "#abcdef",
        name: "Hall",
      },
    ],
  }));
  const stairs = {
    ...item("Stairs", 400, 250),
    stops: floors.slice(0, 2).map((f) => f.id),
  };
  const lift = {
    ...item("Elevator", 130, 130),
    stops: [floors[0].id, floors[2].id],
  };
  for (const f of floors) f.items.push(lift);
  for (const f of floors.slice(0, 2)) f.items.push(stairs);
  return { floors, lift, stairs };
}
const covers = (p: Piece, x: number, y: number) =>
  Math.abs(p.x - x) < p.w / 2 && Math.abs(p.y - y) < p.h / 2;
describe("Whole building", () => {
  it("shows only actual stops while inside a rotated car and prioritizes the next floor above", () => {
    const { floors, lift } = house();
    const [a, b, c] = floors;
    lift.angle = 90;
    lift.w = 120;
    expect(elevatorAt(a, { x: 200, y: 130 }, floors)?.stops).toEqual([c]);
    expect(elevatorAt(a, { x: 130, y: 200 }, floors)).toBeUndefined();
    expect(elevatorAt(b, lift, floors)).toBeUndefined();
    expect(elevatorAt(c, lift, floors)?.stops).toEqual([a]);
    lift.stops = floors.map((f) => f.id);
    expect(elevatorAt(b, lift, floors)?.stops).toEqual([c, a]);
    expect(elevatorAt(c, lift, floors)?.stops).toEqual([b, a]);
  });
  it("keeps the walker on the stair axis even at the cramped office wall", () => {
    const { floors, stairs } = house();
    const [lower, upper] = floors;
    stairs.x = 346;
    stairs.y = 270;
    for (const f of [lower, upper]) {
      f.rooms[0].w = 450;
      f.rooms[0].h = 450;
    }
    const bottom = walkView(lower, stairs, false);
    expect(bottom).toMatchObject({ x: 346, y: 423 });
    expect(canStep(lower, bottom, bottom, false)).toBe(true);
    expect(passage(lower, bottom, { x: 346, y: 418 }).to).toBe(upper.id);
    expect(walkView(upper, stairs, true)).toMatchObject({ x: 346, y: 90 });
    lower.rooms[0].h = 420;
    const tread = walkView(lower, stairs, false);
    expect(tread).toMatchObject({ x: 346, y: 393 });
    expect(canStep(lower, tread, tread, false)).toBe(true);
    expect(passage(lower, tread, { x: 346, y: 388 }).to).toBe(upper.id);
    expect(passage(lower, tread, { x: 351, y: 393 }).to).toBeUndefined();
  });
  it("retains room heights and lands on the upper finish of a rotated flight", () => {
    const { floors, stairs } = house();
    stairs.x = 300;
    stairs.y = 340;
    stairs.angle = 90;
    const [lower, upper] = building(floors, "Walk");
    const top = lower.parts.filter((p) => p.layer === "flight").at(-1);
    if (!top) throw Error("Missing top tread");
    expect(top.z + top.d / 2).toBe(upper.elevation);
    expect(top.x + top.h / 2).toBeCloseTo(450);
    const pad = upper.parts.find((p) => p.layer === "landing" && p.z === -2);
    const exit = walkView(upper.floor, stairs, true);
    expect(exit.x).toBeCloseTo(480);
    expect(exit.y).toBeCloseTo(stairs.y);
    expect(pad).toMatchObject({ x: 480, y: stairs.y, w: 60, h: stairs.w });
    expect(lower.parts.some((p) => p.layer === "wall" && p.d === 310)).toBe(
      true,
    );
    const area = upper.parts
      .filter((p) => p.z === -2)
      .reduce((a, p) => a + p.w * p.h, 0);
    expect(area).toBeCloseTo(600 * 600 - stairs.w * stairs.h - 160 * 160);
  });
  it("uses the tallest room per story plus the slab, preserving horizontal offsets", () => {
    const { floors } = house();
    floors[1].rooms.push({
      ...floors[1].rooms[0],
      id: "side",
      x: -600,
      height: 350,
    });
    const saved = structuredClone(floors);
    for (const mode of ["Building", "Walk"] as const) {
      const layers = building(floors, mode);
      expect(layers.map((l) => l.elevation)).toEqual([0, 330, 700]);
      expect(layers[1].parts.some((p) => p.x < 0)).toBe(true);
    }
    const split = building(floors, "Separated");
    expect(split[1].elevation).toBeGreaterThan(330);
    expect(split[1].parts.every((p) => p.z >= -20)).toBe(true);
    expect(floors).toEqual(saved);
  });
  it("makes one flight from the lower floor to a matching opening in the upper floor", () => {
    const { floors, stairs } = house();
    const [lower, upper, top] = building(floors, "Walk");
    const flight = lower.parts.filter((p) => p.color === stairs.color);
    expect(flight).toHaveLength(Math.ceil(upper.elevation / 18));
    expect(flight[0].d).toBeLessThanOrEqual(18);
    expect(Math.max(...flight.map((p) => p.z + p.d / 2))).toBe(upper.elevation);
    expect(upper.parts.some((p) => p.color === stairs.color)).toBe(false);
    const atStairs = (p: Piece) => covers(p, stairs.x, stairs.y);
    expect(lower.parts.some((p) => p.color === "#f8f5eb" && atStairs(p))).toBe(
      false,
    );
    expect(upper.parts.some((p) => p.z < 0 && atStairs(p))).toBe(false);
    expect(top.parts.some((p) => p.z < 0 && atStairs(p))).toBe(true);
  });
  it("keeps an elevator shaft open across non-stops with one platform", () => {
    const { floors, lift } = house();
    const layers = building(floors, "Walk");
    expect(
      layers.flatMap((l) => l.parts.filter((p) => p.liftId === lift.id)),
    ).toHaveLength(1);
    for (const [index, l] of layers.entries()) {
      const center = l.parts.filter((p) => covers(p, lift.x, lift.y));
      expect(center.some((p) => p.z < 0)).toBe(index === 0);
      expect(center.some((p) => p.color === "#f8f5eb")).toBe(index === 2);
    }
    expect(rideView(lift, 0, 600, 0.5).height).toBe(457);
    expect(rideView(lift, 600, 0, 1).height).toBe(157);
    const front = { x: 130, y: 211 },
      cabin = { x: 130, y: 205 };
    expect(passage(floors[0], front, cabin).blocked).toBeFalsy();
    expect(passage(floors[1], front, cabin).blocked).toBe(true);
    expect(
      passage(floors[2], { x: 212, y: 130 }, { x: 207, y: 130 }).blocked,
    ).toBe(true);
  });
  it("automatically takes rotated stairs in both directions at the correct end", () => {
    const { floors, stairs } = house();
    stairs.angle = 90;
    const [a, b] = floors;
    expect(passage(a, { x: 245, y: 250 }, { x: 255, y: 250 }).to).toBe(b.id);
    expect(passage(b, { x: 555, y: 250 }, { x: 545, y: 250 }).to).toBe(a.id);
    expect(passage(b, { x: 245, y: 250 }, { x: 255, y: 250 }).blocked).toBe(
      true,
    );
    expect(rideView(stairs, 0, 330, 0).x).toBe(250);
    expect(rideView(stairs, 0, 330, 1).x).toBe(550);
    expect(rideView(stairs, 330, 0, 1).x).toBe(250);
  });
  it("allows doorways and keeps people inside the upper floor", () => {
    const {
      floors: [floor],
    } = house();
    const inside = { x: 300, y: 597 },
      outside = { x: 300, y: 605 };
    expect(canStep(floor, { x: 300, y: 580 }, inside, false)).toBe(false);
    expect(canStep(floor, inside, outside, false)).toBe(false);
    floor.openings.push({
      id: "door",
      kind: "door",
      vertical: false,
      x: 300,
      y: 600,
      w: 90,
    });
    expect(canStep(floor, inside, outside, false)).toBe(true);
    expect(canStep(floor, inside, outside, true)).toBe(false);
    floor.rooms.push({ ...floor.rooms[0], id: "hall", y: 600 });
    expect(canStep(floor, inside, outside, true)).toBe(true);
  });
});
