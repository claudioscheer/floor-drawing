import { describe, expect, it } from "vitest";
import {
  connect,
  connectionRequest,
  linkedFloors,
} from "@fp/prototype/connections";
import { interpret } from "@fp/prototype/commands";
import { empty, item } from "@fp/prototype/plan";
import { pieces } from "@fp/prototype/pieces";
import { footprint, inside, intersects } from "@fp/prototype/placement";
import { walkView } from "@fp/prototype/walk";
import type { Floor } from "@fp/types";
function building() {
  return [0, 1, 2].map((n) => ({
    ...empty("Floor " + n),
    rooms: [
      {
        id: "r" + n,
        x: 0,
        y: 0,
        w: 600,
        h: 600,
        name: "Room",
        finish: "#cccccc",
      },
    ],
  }));
}
const center = { x: 300, y: 300 };
function install(floors: Floor[], kind = "Elevator", stops?: string[]) {
  const next = connect(floors, floors[0], kind, center, undefined, stops);
  if (!next) throw Error("No initial placement");
  const result = linkedFloors(floors, next);
  if (!result) throw Error("Cannot save");
  return result;
}
describe("Floor connections", () => {
  it("starts Walk and finishes journeys clear of the shaft, staircase and walls", () => {
    const floor = building()[0];
    const room = { ...floor.rooms[0], w: 450, h: 450 };
    const items = [item("Elevator", 190, 310), item("Stairs", 346, 270)];
    const level = { ...floor, rooms: [room], items };
    for (const entry of [undefined, ...items]) {
      for (const up of [false, true]) {
        const { x, y, yaw } = walkView(level, entry, up);
        for (let d = 0; d <= 150; d += 10) {
          const box = {
            x: x - 10 - d * Math.sin(yaw),
            y: y - 10 - d * Math.cos(yaw),
            w: 20,
            h: 20,
          };
          expect(inside(room, box)).toBe(true);
          expect(items.some((i) => intersects(footprint(i), box))).toBe(false);
        }
      }
    }
  });
  it("synchronizes one shaft, including floors with closed doors", () => {
    const floors = building(),
      stops = [floors[0].id, floors[2].id];
    const linked = install(floors, "Elevator", stops);
    const shaft = linked[0].items[0];
    expect(linked.map((g) => g.items)).toEqual([[shaft], [shaft], [shaft]]);
    expect(shaft.stops).toEqual(stops);
    expect(pieces(linked[1], true)).not.toEqual(pieces(linked[0], true));
    const moved = { ...shaft, x: shaft.x + 50, angle: 90 };
    const after = linkedFloors(linked, { ...linked[1], items: [moved] });
    expect(after?.map((g) => g.items)).toEqual([[moved], [moved], [moved]]);
    expect(
      linkedFloors(linked, { ...linked[0], items: [] })?.map((g) => g.items),
    ).toEqual([[], [], []]);
    expect(floors.every((g) => !g.items.length)).toBe(true);
  });
  it("blocks moving or resizing into an upper-floor obstruction", () => {
    const linked = install(building());
    linked[2].items.push(item("Plant", 300, 80));
    const shaft = linked[0].items[0];
    for (const change of [{ x: 290 }, { w: 475 }, { y: -5 }]) {
      const items = [{ ...shaft, ...change }];
      expect(linkedFloors(linked, { ...linked[0], items })).toBeUndefined();
    }
  });
  it("connects adjacent stories and cuts an opening at the landing", () => {
    const floors = install(building(), "Stairs");
    const [a, b, c] = floors;
    expect(a.items[0].stops).toEqual([a.id, b.id]);
    expect(c.items).toEqual([]);
    const hole = footprint(a.items[0]);
    expect(
      pieces(b, true)
        .filter((p) => p.color === "#cccccc")
        .some(
          (p) =>
            Math.abs(p.x - hole.x - hole.w / 2) < p.w / 2 &&
            Math.abs(p.y - hole.y - hole.h / 2) < p.h / 2,
        ),
    ).toBe(false);
    expect(
      connect(floors, a, "Stairs", center, undefined, [a.id, c.id]),
    ).toBeUndefined();
  });
  it("extends an initial connection and restores an unlinked state on undo", () => {
    const [a, b] = building(),
      single = install([a]);
    const linked = linkedFloors(single, b, true);
    expect(linked?.[1].items[0].stops).toEqual([a.id, b.id]);
    expect(single[0].items[0].stops).toEqual([a.id]);
  });
  it("keeps separator commas in a list of stops", () => {
    const floors = building();
    for (const list of ["0,1,2", "0, 1, and 2", "0, 1 and 2"]) {
      const result = interpret(
        JSON.stringify({ intent: "connect" }),
        "Add an elevator with stops at " + list,
        floors[0],
        undefined,
        center,
        "Floor 3",
        floors,
      );
      expect(result?.edit.next.items[0].stops).toEqual(floors.map((f) => f.id));
    }
  });
  it("checks stop numbers and parses English, Portuguese and Spanish", () => {
    const floors = building();
    for (const q of [
      "add an elevator with stops at 0 and 2",
      "adicione um elevador com paradas em 0 e 2",
      "anade un ascensor con paradas en 0 y 2",
    ]) {
      expect(connectionRequest(q, floors)).toEqual({
        kind: "Elevator",
        stops: [floors[0].id, floors[2].id],
      });
    }
    expect(
      connectionRequest("add an elevator with stops at 0 and 12", floors),
    ).toBeUndefined();
  });
});
