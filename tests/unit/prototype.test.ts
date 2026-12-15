import { describe, it, expect } from "vitest";
import { samples, walls, openingAt, area } from "@fp/prototype/plan";
import { resize, suggest } from "@fp/prototype/edits";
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
