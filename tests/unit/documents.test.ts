import { describe, it, expect } from "vitest";
import { samples } from "@fp/prototype/plan";
import { recover, importProjects } from "@fp/prototype/documents";
describe("draft recovery", () => {
  const all = samples();
  it("migrates all examples and round-trips versioned files", () => {
    expect(recover(JSON.stringify(all))).toEqual({
      projects: all,
      damaged: false,
    });
    expect(
      importProjects(
        JSON.stringify({ format: "forma", version: 1, projects: all }),
      ),
    ).toEqual(all);
  });
  it("isolates bad rows and never treats data loss as first use", () => {
    for (const raw of ["null", "{", "{}", '{"version":2}', '[{"floors":[]}]'])
      expect(recover(raw)).toEqual({ projects: [], damaged: true });
    expect(recover(JSON.stringify([all[0], null, all[0], all[2]]))).toEqual({
      projects: [all[0], all[2]],
      damaged: true,
    });
  });
  it("rejects unrenderable projects and future formats", () => {
    const p = structuredClone(all[0]);
    p.floors[0].items[0].kind = "constructor";
    for (const x of [
      p,
      { ...all[0], id: "../x" },
      { format: "forma", version: 2, projects: all },
      [all[0], null],
    ])
      expect(() => importProjects(JSON.stringify(x))).toThrow();
  });
});
