import { expect, test } from "vitest";
import type { Floor, Opening } from "@fp/types";
import { canStep, walkingSpace } from "@fp/prototype/building";
import { connect, linkedFloors, obstructed } from "@fp/prototype/connections";
import { empty, item, samples } from "@fp/prototype/plan";
import { walkView } from "@fp/prototype/walk";

const hall = (id = "lower"): Floor => ({
  ...empty(),
  id,
  rooms: [
    { id: "hall", name: "Hall", x: 0, y: 0, w: 450, h: 450, finish: "#ddd" },
  ],
});
const door: Opening = {
  id: "door",
  kind: "door",
  x: 450,
  y: 380,
  w: 90,
  vertical: true,
};
const flight = { ...item("Stairs", 330, 225), stops: ["lower", "upper"] };
const levels = () =>
  flight.stops.map((id) => ({ ...hall(id), items: [flight] }));

test("a long stride cannot skip walls, windows, door jambs or an upper exterior edge", () => {
  const floor = hall();
  const cross = (y: number, upper = false) =>
    canStep(floor, { x: 300, y }, { x: 550, y }, upper);
  expect(cross(380)).toBe(false);
  floor.openings = [{ ...door, kind: "window" }];
  expect(cross(380)).toBe(false);
  floor.openings = [door];
  expect(cross(380)).toBe(true);
  expect(cross(350)).toBe(false);
  expect(cross(380, true)).toBe(false);
  floor.rooms.push({ ...floor.rooms[0], x: 450, id: "office" });
  expect(cross(380, true)).toBe(true);
  expect(cross(280, true)).toBe(false);
});
test("solid rotated furniture blocks the whole path and leaves a walkable aisle alongside", () => {
  const f = hall();
  for (const angle of [0, 45, 90, 270]) {
    f.items = [item("Desk", 225, 225, angle)];
    const walk = walkingSpace(f, false);
    expect(walk({ x: 60, y: 225 }, { x: 390, y: 225 })).toBe(false);
    expect(walk({ x: 60, y: 70 }, { x: 390, y: 70 })).toBe(true);
    expect(walk({ x: 60, y: 60 }, { x: 390, y: 390 })).toBe(false);
  }
  f.items = [item("Rug", 225, 225)];
  expect(canStep(f, { x: 60, y: 225 }, { x: 390, y: 225 }, false)).toBe(true);
});
test("an elevator has a usable front entrance only at a served stop", () => {
  const f = hall();
  f.items = [{ ...item("Elevator", 225, 225), stops: ["lower", "upper"] }];
  const walk = walkingSpace(f, false);
  expect(walk({ x: 225, y: 380 }, { x: 225, y: 225 })).toBe(true);
  expect(walk({ x: 60, y: 225 }, { x: 225, y: 225 })).toBe(false);
  expect(walk({ x: 225, y: 225 }, { x: 225, y: 60 })).toBe(false);
  expect(
    canStep(
      { ...f, id: "middle" },
      { x: 225, y: 380 },
      { x: 225, y: 225 },
      true,
    ),
  ).toBe(false);
});
test("entry avoids furniture on a roomless floor and skips a full room", () => {
  const f = empty();
  f.items = [item("Sofa", 0, 0)];
  const start = walkView(f);
  expect(canStep(f, start, start, false)).toBe(true);
  f.rooms = [...hall().rooms, { ...hall().rooms[0], x: 450, id: "other" }];
  f.items = [{ ...item("Bed", 225, 225), w: 450, h: 450 }];
  expect(walkView(f).x).toBeGreaterThan(450);
});
test("doors cannot open onto a flight on either floor, including after a flip", () => {
  const floors = levels();
  for (const f of floors) {
    const blocked = { ...f, openings: [door] };
    expect(linkedFloors(floors, blocked)).toBeUndefined();
    const safe = linkedFloors(floors, {
      ...f,
      openings: [{ ...door, flip: true }],
    });
    expect(safe).toBeDefined();
    expect(linkedFloors(safe ?? [], blocked)).toBeUndefined();
  }
});
test("both landings and stair sides must remain clear after edits", () => {
  const floors = levels();
  const [f] = floors;
  expect(obstructed(floors, flight)).toBe(false);
  for (const y of [36, 415])
    expect(
      linkedFloors(floors, { ...f, items: [flight, item("Plant", 330, y)] }),
    ).toBeUndefined();
  expect(
    linkedFloors(floors, { ...f, rooms: [{ ...f.rooms[0], w: 405 }] }),
  ).toBeUndefined();
  for (const next of [{ y: 270 }, { x: 370 }, { angle: 90 }]) {
    expect(
      linkedFloors(floors, { ...f, items: [{ ...flight, ...next }] }),
    ).toBeUndefined();
  }
  const [a, b] = levels();
  b.openings = [{ ...door, flip: true }];
  expect(
    linkedFloors([a, b], { ...a, items: [{ ...flight, x: 355 }] }),
  ).toBeUndefined();
});
test("repair previews preserve both original floors and move both mirrors together", () => {
  const floors = levels();
  floors[0].openings = [door];
  const original = structuredClone(floors);
  expect(obstructed(floors, flight)).toBe(true);
  const preview = connect(
    floors,
    floors[1],
    "Stairs",
    flight,
    undefined,
    flight.stops,
    flight,
  );
  if (!preview) throw Error("No repair found");
  const result = linkedFloors(floors, preview);
  if (!result) throw Error("Repair rejected");
  expect(result[0].items[0]).toEqual(result[1].items[0]);
  expect(result[0].items[0].id).toBe(flight.id);
  expect(obstructed(result, result[0].items[0])).toBe(false);
  expect(floors).toEqual(original);
});
test("sample stairs have clear approaches", () => {
  const projects = samples();
  const stairs = projects.flatMap((p) =>
    p.floors.flatMap((f) =>
      f.items
        .filter((i) => i.kind === "Stairs")
        .map((i) => obstructed(p.floors, i)),
    ),
  );
  expect(stairs.length).toBeGreaterThan(0);
  expect(stairs).not.toContain(true);
});
