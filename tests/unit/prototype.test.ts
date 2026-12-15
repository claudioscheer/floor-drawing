import { describe, it, expect } from "vitest";
import { samples, walls, openingAt, area } from "@fp/prototype/plan";
import { sourceFor, interpret } from "@fp/prototype/commands";
import { resize, suggest, stretch, dimensions } from "@fp/prototype/edits";
import { pieces } from "@fp/prototype/pieces";
describe("Forma prototype", () => {
  const [home] = samples(),
    f = home.floors[0];
  it("derives rendered furniture and the building area from the model", () => {
    expect(area(home)).toEqual(175);
    expect(pieces(f).length).toBeGreaterThan(f.items.length);
  });
  it("draws a shared wall once", () => {
    expect(walls(f).filter((w) => w.vertical && w.line === 510)).toHaveLength(
      1,
    );
  });
  it("previews a shared move without changing the document", () => {
    const r = resize(f, f.rooms[0], "w", 540);
    expect(r.error).toBe("");
    expect(r.next.rooms[1].w).toEqual(315);
    expect(f.rooms[1].w).toEqual(345);
    expect(r.next.openings.some((o) => o.x === 540 && o.vertical)).toBe(true);
    expect(resize(f, f.rooms[0], "w", 840).error).toBeTruthy();
  });
  it("rejects occupied openings and plots empty spans", () => {
    expect(openingAt(f, { x: 250, y: 0 }, "door")).toBeUndefined();
    expect(openingAt(f, { x: 510, y: 110 }, "door")?.vertical).toBe(true);
  });
  it("previews a furniture edit independently of saved state", () => {
    const sofa = f.items.find((i) => i.kind === "Sofa");
    if (!sofa) throw Error("Missing sample sofa");
    for (const text of [
      "Move it 30 cm left",
      "Mover 30 cm para a esquerda",
      "Mover 0,3 m a la izquierda",
    ]) {
      const next = suggest(f, sofa.id, text);
      expect(next?.items.find((i) => i.id === sofa.id)?.x).toEqual(sofa.x - 30);
    }
    expect(suggest(f, sofa.id, "Create a house")).toBeUndefined();
  });
});

describe("Selection editing", () => {
  const f = samples()[0].floors[0];
  const o = f.openings[0];
  const origin = { x: 0, y: 0 };
  it("keeps the opposite edge fixed when resizing rotated furniture", () => {
    const i = { ...f.items[0], angle: 90 };
    const original = { ...f, items: [i] };
    const a = stretch(original, i, "se", origin, { x: -10, y: 40 }).next
      .items[0];
    expect(a.w).toBe(i.w + 40);
    expect(a.h).toBe(i.h + 10);
    expect(a.x).toBeCloseTo(i.x - 5);
    expect(a.y).toBeCloseTo(i.y + 20);
  });
  it("anchors a window to its wall and rejects oversized widths", () => {
    const r = stretch(f, o, "w", origin, { x: 25, y: 40 });
    expect(r.next.openings[0]).toMatchObject({
      w: o.w - 25,
      x: o.x + 12.5,
      y: o.y,
    });
    expect(dimensions(f, o, { w: 1000 }).next).toBe(f);
  });
  it("tracks both affected rooms from the opposite side of a shared wall", () => {
    const kitchen = f.rooms[1];
    const result = stretch(f, kitchen, "w", origin, { x: 10, y: 0 });
    expect(result.affected[0].name).toBe("Living room");
    expect(result.next.rooms[0].w).toBe(f.rooms[0].w + 10);
    expect(result.next.rooms[1].w).toBe(kitchen.w - 10);
  });
  it("verifies the selected window, model result and explicit units", () => {
    const q = "reduce the size of the window to 1m";
    expect(sourceFor(o, q)).toEqual("selection window\n" + q);
    const raw = JSON.stringify({
      outcome: "execute",
      command: { action: "resize", width: { value: 1, unit: "m" } },
    });
    expect(interpret(raw, q, f, o, origin)?.edit.next.openings[0].w).toEqual(
      100,
    );
    expect(interpret(raw, q, f, f.items[0], origin)).toBeUndefined();
    expect(interpret(raw, "make it 1 m high", f, o, origin)).toBeUndefined();
    expect(interpret("invalid", "rotate it", f, o, origin)).toBeUndefined();
  });
});
