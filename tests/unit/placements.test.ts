import { describe, it, expect } from "vitest";
import { empty, item } from "@fp/prototype/plan";
import { interpret } from "@fp/prototype/commands";
import type { Floor, Selection } from "@fp/types";

const room = {
  x: 0,
  y: 0,
  w: 450,
  h: 450,
  id: "r",
  name: "Office",
  finish: "#eeeeee",
};
const floor = { ...empty(), rooms: [room] };
function ask(q: string, intent: string, f: Floor = floor, s?: Selection) {
  return interpret(JSON.stringify({ intent }), q, f, s, { x: 225, y: 225 })
    ?.edit;
}
describe("Orca regressions", () => {
  it("reconciles only an exact catalog match when the decoder questions a room selection", () => {
    const raw = JSON.stringify({
      outcome: "clarify",
      reason: "incompatible",
      command: { action: "addObject", type: "furniture", name: "Dining table" },
    });
    const request = (text: string) =>
      interpret(raw, text, floor, room, { x: 0, y: 0 });
    expect(request("Add a dining table")?.edit.next.items[0].kind).toBe(
      "Dining table",
    );
    expect(request("Add a desk")).toBeUndefined();
    expect(request("Don't add a dining table")).toBeUndefined();
    expect(request("Add two dining tables")).toBeUndefined();
  });
  it("can complete an existing room without duplicating what it already contains", () => {
    const f = { ...floor, items: [item("Desk", 225, 45)] };
    const next = ask("Furnish this room", "addItem", f, room)?.next;
    expect(next?.items.map((i) => i.kind).sort()).toEqual([
      "Chair",
      "Desk",
      "Plant",
    ]);
    expect(ask("Furnish this room", "addItem", next, room)).toBeUndefined();
  });
  it("requires an unambiguous destination when a room is named", () => {
    const other = { ...room, id: "other", x: 500 };
    const f = { ...floor, rooms: [room, other] };
    expect(ask("Add a rug to the office", "addItem", f)).toBeUndefined();
    expect(
      ask("Add a rug to the office", "addItem", floor)?.next.items[0].kind,
    ).toBe("Rug");
    expect(
      ask("Coloque uma planta no escritório", "addItem", floor)?.next.items[0]
        .kind,
    ).toBe("Plant");
  });
  it("recognizes short room commands returned by the decoder", () => {
    const raw = JSON.stringify({
      outcome: "execute",
      command: { action: "addObject", type: "room", name: "Bedroom" },
    });
    expect(
      interpret(raw, "Add a bedroom", floor, undefined, {
        x: 0,
        y: 0,
      })?.edit.next.rooms.at(-1)?.name,
    ).toBe("Bedroom");
  });
  it("keeps a desk and its chair separate when added successively", () => {
    const desk = ask("Add a desk", "addItem", floor, room)?.next;
    expect(desk?.items[0].kind).toBe("Desk");
    const pair = ask("Add a chair", "addItem", desk, room)?.next.items ?? [];
    expect(pair).toHaveLength(2);
    expect(Math.abs(pair[0].x - pair[1].x)).toBeLessThan(60);
    expect(pair[1].y - pair[0].y).toBeGreaterThan(60);
  });
  it("does not propose a 17 m sofa or silently move it through a wall", () => {
    const sofa = item("Sofa", 225, 59);
    const f = { ...floor, items: [sofa] };
    for (const [q, intent] of [
      ["make it 17 m wide", "width"],
      ["Move it up 2 m", "up"],
      ["Rotate it 45 degrees", "rotate"],
    ]) {
      expect(ask(q, intent, f, sofa)?.error, q).toBeTruthy();
    }
  });
  it("places the chairs by the table and supplies a door", () => {
    const f = ask("Add a furnished dining room", "addRoom")?.next;
    expect(f?.openings.some((o) => o.kind === "door")).toBe(true);
    const table = f?.items[0];
    if (!table) throw Error("Expected a table");
    for (const chair of f?.items.slice(1) ?? [])
      expect(Math.hypot(chair.x - table.x, chair.y - table.y)).toBeLessThan(
        150,
      );
  });
  it("requires a viable ceiling when generating a room", () => {
    expect(
      ask("Add a 3 m x 3 m x 1 m bedroom with a bed", "addRoom"),
    ).toBeUndefined();
  });
});
