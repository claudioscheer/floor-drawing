import { describe, expect, it } from "vitest";
import { CORPUS_ACTIONS } from "../../corpus/actions";
import { createCorpus } from "../../corpus/build";
import { feetToCm } from "../../corpus/edge-utterances";
import { CORPUS_MIN_PER_LANGUAGE } from "../../corpus/generate";
import { floorDecision, mayAddObject, requestFits } from "../../corpus/selection-rules";
import type { CorpusUtterance, EditorCommand } from "../../corpus/types";
import { collectUtterances } from "../../corpus/utterances";

describe("command corpus", () => {
  const rows = collectUtterances();

  it("covers at least 5000 examples in every language", () => {
    for (const lang of ["en", "pt", "es"] as const) {
      const inLang = rows.filter((row) => row.lang === lang);
      expect(inLang.length).toBeGreaterThanOrEqual(CORPUS_MIN_PER_LANGUAGE);
      expect(inLang.filter((row) => row.response.outcome === "suggest").length).toBeGreaterThanOrEqual(150);
      expect(inLang.filter((row) => row.response.outcome === "clarify").length).toBeGreaterThanOrEqual(150);
      expect(inLang.filter((row) => row.response.outcome === "refuse").length).toBeGreaterThanOrEqual(300);
    }
  });

  it("keeps one sofa across size spellings", () => {
    const sizes = rows.filter((row) => row.template === "size-sofa");
    expect(sizes.length).toBeGreaterThanOrEqual(36);
    for (const row of sizes) {
      expect(row.response.outcome).toBe("execute");
      if (row.response.outcome !== "execute") continue;
      const command = row.response.command;
      expect(command).toMatchObject({ action: "addObject", type: "furniture", widthCm: 240, heightCm: 90 });
    }
  });

  it("asks before converting feet", () => {
    const feet = rows.filter((row) => row.template === "suggest-feet");
    expect(feet).toHaveLength(3);
    for (const row of feet) {
      expect(row.response).toMatchObject({
        outcome: "suggest",
        reason: "unit_conversion",
        command: { widthCm: feetToCm(6), heightCm: feetToCm(3) },
      });
    }
    expect(feetToCm(6)).toBe(183);
    expect(feetToCm(3)).toBe(91);
  });

  it("does not execute a resize when nothing is selected", () => {
    const selected = rows.find(
      (row) => row.lang === "en" && row.text === "make this 3 m wide" && row.selection === "furniture",
    );
    const bare = rows.find(
      (row) => row.lang === "en" && row.text === "make this 3 m wide" && row.selection === "none",
    );
    expect(selected?.response).toMatchObject({
      outcome: "execute",
      command: { action: "resize", widthCm: 300, heightCm: null },
    });
    expect(bare?.response).toEqual({ outcome: "clarify", reason: "needs_selection" });
  });

  it("follows the selection rules", () => {
    const labeled = (text: string, selection: CorpusUtterance["selection"]) =>
      rows.find((row) => row.lang === "en" && row.text === text && row.selection === selection);

    expect(labeled("add a sofa", "door")?.response).toEqual({
      outcome: "clarify",
      reason: "incompatible",
    });
    expect(labeled("add a sofa", "door")?.note).toContain("host 1000x1000");
    expect(labeled("add a sofa", "room")?.response).toMatchObject({
      outcome: "execute",
      command: { action: "addObject", type: "furniture", widthCm: null, heightCm: null },
    });
    expect(labeled("add a bedroom", "room")?.response).toEqual({
      outcome: "clarify",
      reason: "incompatible",
    });
    expect(labeled("add a bedroom", "terrain")?.response).toMatchObject({
      outcome: "execute",
      command: { action: "addObject", type: "room" },
    });
    expect(labeled("add a door", "wall")?.response).toMatchObject({
      outcome: "execute",
      command: { action: "addObject", type: "door" },
    });
    expect(labeled("add a wall", "terrain")?.response).toEqual({
      outcome: "clarify",
      reason: "incompatible",
    });
    expect(labeled("add a floor", "none")?.response).toEqual({
      outcome: "execute",
      command: { action: "addFloor" },
    });
    expect(labeled("add a floor", "terrain")?.response).toEqual({
      outcome: "execute",
      command: { action: "addFloor" },
    });
    expect(labeled("add a floor", "room")?.response).toEqual({
      outcome: "clarify",
      reason: "ambiguous",
    });
    expect(labeled("add a floor", "door")?.response).toEqual({
      outcome: "clarify",
      reason: "incompatible",
    });
    expect(labeled("delete this floor", "furniture")?.response).toEqual({
      outcome: "execute",
      command: { action: "deleteFloor" },
    });
    expect(labeled("rename the floor to Ground", "door")?.response).toEqual({
      outcome: "execute",
      command: { action: "renameFloor", name: "Ground" },
    });
    expect(labeled("add a new story to this room", "room")?.response).toEqual({
      outcome: "execute",
      command: { action: "addFloor" },
    });
    expect(labeled("rename this", "none")?.response).toEqual({
      outcome: "clarify",
      reason: "needs_selection",
    });

    const equal = labeled(
      "put a sofa that is 10 m by 10 m inside this 10 m by 10 m floor",
      "room",
    );
    expect(equal?.response).toMatchObject({
      outcome: "execute",
      command: { action: "addObject", widthCm: 1000, heightCm: 1000 },
    });
    const wide = labeled("I need a sofa 24 m by 9 m inside a 10 m by 10 m room", "room");
    expect(wide?.response).toEqual({ outcome: "clarify", reason: "does_not_fit" });
    const bedroom = labeled(
      "I need a bedroom 2.4 m by 0.9 m inside a 10 m by 10 m room",
      "room",
    );
    expect(bedroom?.response).toEqual({ outcome: "clarify", reason: "incompatible" });

    expect(mayAddObject("door", "furniture")).toBe(false);
    expect(mayAddObject("room", "furniture")).toBe(true);
    expect(mayAddObject("wall", "window")).toBe(true);
    expect(floorDecision("room", false)).toBe("ambiguous");
    expect(floorDecision("room", true)).toBe("execute");
    expect(requestFits([1000, 1000], [1000, 1000])).toBe(true);
    expect(requestFits([1000, 1001], [1000, 1000])).toBe(false);
  });

  it("covers the rule paraphrases", () => {
    const rule = rows.filter((row) => row.template.startsWith("rule-"));
    expect(rule.length).toBeGreaterThanOrEqual(1500);
    const labeled = (text: string, selection: CorpusUtterance["selection"]) =>
      rows.find((row) => row.lang === "en" && row.text === text && row.selection === selection);

    expect(labeled("please place a bed in the drawing", "door")?.response).toEqual({
      outcome: "clarify",
      reason: "incompatible",
    });
    expect(labeled("please place a bed in the drawing", "room")?.response).toMatchObject({
      outcome: "execute",
      command: { action: "addObject", type: "furniture", name: "Bed", widthCm: null, heightCm: null },
    });
    expect(labeled("please place a bed 6 feet by 4 feet", "none")?.response).toMatchObject({
      outcome: "suggest",
      reason: "unit_conversion",
      command: { widthCm: feetToCm(6), heightCm: feetToCm(4) },
    });
    expect(labeled("please place a bed 6 feet by 4 feet", "door")?.response).toEqual({
      outcome: "clarify",
      reason: "incompatible",
    });
    expect(labeled("rename the chosen object", "furniture")?.response).toEqual({
      outcome: "clarify",
      reason: "needs_object",
    });
    expect(labeled("rename the chosen object", "none")?.response).toEqual({
      outcome: "clarify",
      reason: "needs_selection",
    });
    expect(
      labeled("add a bed that measures 5 m by 3 m inside a 4 m by 3 m room", "room")?.response,
    ).toEqual({ outcome: "clarify", reason: "does_not_fit" });
    expect(
      labeled("add a bed that measures 4 m by 3 m inside a 10 m by 8 m room", "room")?.response,
    ).toMatchObject({
      outcome: "execute",
      command: { action: "addObject", widthCm: 400, heightCm: 300 },
    });
    expect(labeled("please add a new story on top", "room")?.response).toEqual({
      outcome: "execute",
      command: { action: "addFloor" },
    });
    expect(labeled("please add a new story on top", "room")?.note).toContain("explicit new story");
    expect(labeled("please add a new story on top", "wall")?.response).toEqual({
      outcome: "clarify",
      reason: "incompatible",
    });
    expect(labeled("please add another level", "room")?.response).toEqual({
      outcome: "clarify",
      reason: "ambiguous",
    });
    expect(labeled("please add a staircase beside this", "room")?.response).toEqual({
      outcome: "refuse",
      reason: "unsupported",
    });
    expect(labeled("please add a staircase beside this", "none")?.response).toEqual({
      outcome: "refuse",
      reason: "unsupported",
    });
  });

  it("keeps raw number spellings for the structure model", () => {
    const mixed = rows.find(
      (row) => row.lang === "en" && row.text === "add a sofa with 2m by 2 metros" && row.selection === "none",
    );
    expect(mixed?.response).toMatchObject({
      outcome: "execute",
      command: { action: "addObject", type: "furniture", widthCm: 200, heightCm: 200 },
    });
    const spoken = rows.find(
      (row) => row.text === "add a sofa that is two point four meters by ninety centimeters",
    );
    expect(spoken?.note).toContain("written width 2.4 m depth 90 cm");
    expect(rows.filter((row) => row.template.startsWith("structure-")).length).toBeGreaterThan(200);
    const room = rows.find((row) => row.text === "add a bedroom that is 4 m by 3 m by 2.7 m" && row.selection === "none");
    expect(room?.response).toMatchObject({
      outcome: "execute",
      command: { action: "addObject", type: "room", widthCm: 400, heightCm: 300, riseCm: 270 },
    });
    expect(rows.find((row) => row.text === "add a terrain that is 20 m by 15 m by 3 m")?.response).toEqual({
      outcome: "refuse",
      reason: "unsupported",
    });
  });

  it("stores the action list used by a refusal", () => {
    expect(CORPUS_ACTIONS.map((action) => action.id)).toEqual([
      "addObject",
      "addFloor",
      "renameFloor",
      "deleteFloor",
      "resize",
      "rename",
      "rotate",
      "delete",
      "duplicate",
    ]);
    const help = rows.find((row) => row.template === "refuse-help" && row.lang === "pt");
    expect(help?.response).toEqual({ outcome: "refuse", reason: "help" });
  });

  it("round-trips the rows through SQLite", () => {
    const db = createCorpus(":memory:");
    const stored = db.prepare(`SELECT count(*) AS n FROM utterances`).get() as { n: number };
    expect(stored.n).toBe(rows.length);
    const mismatched = db
      .prepare(
        `SELECT count(*) AS n FROM utterances
         WHERE outcome != json_extract(response_json, '$.outcome')`,
      )
      .get() as { n: number };
    expect(mismatched.n).toBe(0);
    const actions = db.prepare(`SELECT count(*) AS n FROM actions`).get() as { n: number };
    expect(actions.n).toBe(CORPUS_ACTIONS.length);
    const sofa = db
      .prepare(
        `SELECT command_json FROM utterances
         WHERE template = 'size-sofa' AND lang = 'en' AND pattern = 'size_variant'
         LIMIT 1`,
      )
      .get() as { command_json: string };
    const command = JSON.parse(sofa.command_json) as EditorCommand;
    expect(command).toMatchObject({ widthCm: 240, heightCm: 90 });
    db.close();
  });
});
