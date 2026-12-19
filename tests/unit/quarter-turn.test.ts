import { describe, it, expect } from "vitest";
import { empty, item } from "@fp/prototype/plan";
import {
  building,
  walkingSpace,
  rideView,
  passage,
} from "@fp/prototype/building";
import { stairParts, along } from "@fp/prototype/stairs";
import { walkView } from "@fp/prototype/walk";
import {
  linkedFloors,
  connect,
  connectionRequest,
} from "@fp/prototype/connections";
import { footprint, intersects } from "@fp/prototype/placement";
import type { Floor } from "@fp/types";

function hall(id: string): Floor {
  return {
    ...empty(),
    id,
    rooms: [{ id, name: "Hall", x: 0, y: 0, w: 600, h: 600, finish: "#ccc" }],
  };
}
describe("Quarter-turn stairs", () => {
  for (const turn of ["right", "left"] as const)
    for (const angle of [0, 90, 180, 270]) {
      it(`joins both ends, bends ${turn} at ${angle} degrees and preserves the inside corner`, () => {
        const floors = [hall("a"), hall("b")];
        const stair = {
          ...item("L-shaped stairs", 300, 300, angle),
          turn,
          stops: ["a", "b"],
          w: 340,
        };
        const pair = linkedFloors(floors, { ...floors[0], items: [stair] });
        if (!pair) throw Error("Placement failed");
        const [a, b] = pair;
        const { first, corner, last } = stairParts(stair);
        if (!corner) throw Error("Missing turn");
        const free = along(stair, turn === "right" ? 70 : -70, 75);
        const plant = item("Plant", free.x, free.y);
        expect(
          linkedFloors(pair, { ...a, items: [stair, plant] }),
        ).toBeDefined();
        const [low, high] = building(pair, "Walk");
        const slabs = high.parts.filter(
          (p) => p.layer === "slab" && p.z === -2,
        );
        const testSquare = (p: { x: number; y: number }) => ({
          x: p.x - 1,
          y: p.y - 1,
          w: 2,
          h: 2,
        });
        const covered = (p: { x: number; y: number }) =>
          slabs.some((s) => intersects(footprint(s), testSquare(p)));
        expect(covered(free)).toBe(true);
        expect(covered(first)).toBe(false);
        expect(covered(last)).toBe(false);
        expect(covered(corner)).toBe(false);
        expect(walkingSpace(a, false)(free, free)).toBe(true);
        const down = walkView(a, stair, false),
          up = walkView(b, stair, true);
        const entrance = along(first, 0, first.h / 2 - 4),
          exit = along(last, 0, -last.h / 2 + 4);
        expect(passage(a, down, entrance).to).toBe("b");
        expect(passage(b, up, exit).to).toBe("a");
        expect(walkingSpace(a, false)(down, entrance)).toBe(true);
        expect(walkingSpace(b, true)(up, exit)).toBe(true);
        const top = low.parts.filter((p) => p.layer === "flight");
        expect(Math.max(...top.map((p) => p.z + p.d / 2))).toBe(high.elevation);
        for (let sample = 0; sample <= 40; sample++) {
          const t = sample / 40;
          const rise = rideView(stair, 0, high.elevation, t);
          const fall = rideView(stair, high.elevation, 0, 1 - t);
          expect(rise.x).toBeCloseTo(fall.x);
          expect(rise.y).toBeCloseTo(fall.y);
          expect(rise.height).toBeCloseTo(fall.height);
          expect(
            top.some((p) => intersects(footprint(p), testSquare(rise))),
          ).toBe(true);
          if (t > 0 && t < 1) expect(covered(rise)).toBe(false);
        }
        const blocker = item("Plant", up.x, up.y);
        expect(
          linkedFloors(pair, { ...b, items: [stair, blocker] }),
        ).toBeUndefined();
      });
    }
  it("finds one footprint shared by adjacent floors and supports localized commands", () => {
    const floors = [hall("a"), hall("b"), hall("c")];
    for (const q of [
      "add l-shaped stairs",
      "add an l-shaped staircase",
      "adicione uma escada em l",
      "agrega una escalera en l",
    ]) {
      expect(connectionRequest(q, floors)?.kind).toBe("L-shaped stairs");
    }
    const result = connect(floors, floors[0], "L-shaped stairs", {
      x: 0,
      y: 0,
    });
    expect(result?.items[0]).toMatchObject({
      kind: "Stairs",
      turn: "right",
      stops: ["a", "b"],
    });
  });
});
