import { describe, it, expect } from "vitest";
import { samples, walls, openingAt, area } from "@fp/prototype/plan";
import { sourceFor, interpret } from "@fp/prototype/commands";
import { resize, stretch, dimensions } from "@fp/prototype/edits";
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
      const next = interpret("{}", text, f, sofa, { x: 0, y: 0 })?.edit.next;
      expect(next?.items.find((i) => i.id === sofa.id)?.x).toEqual(sofa.x - 30);
    }
    expect(
      interpret("{}", "Create a house", f, sofa, { x: 0, y: 0 }),
    ).toBeUndefined();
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

describe("Multilingual edit previews", () => {
  const f = samples()[0].floors[0],
    origin = { x: 0, y: 0 };
  const command = (
    intent: string,
    text: string,
    selected?: Parameters<typeof interpret>[3],
  ) =>
    interpret(JSON.stringify({ intent }), text, f, selected, origin, "Floor 2");
  it("changes height without changing furniture depth", () => {
    const sofa = f.items[0];
    const result = command("height", "Deixe com 1,2 m de altura", sofa);
    expect(result?.rule).toBe(false);
    const changed = result?.edit.next.items[0];
    expect(changed).toMatchObject({ ...sofa, height: 120 });
    if (!changed) throw Error("missing item");
    const model = pieces(
      { ...f, rooms: [], openings: [], items: [changed] },
      true,
    );
    expect(Math.max(...model.map((p) => p.z + p.d / 2))).toBeCloseTo(120);
    expect(command("height", "make it 1m taller", sofa)).toBeUndefined();
    expect(command("height", "make it 1 m high")).toBeUndefined();
  });
  it("renders a taller room and checks windows against its ceiling", () => {
    const r = f.rooms[0];
    const taller = command("height", "set ceiling height to 3.1m", r)?.edit
      .next;
    if (!taller) throw Error("missing room");
    expect(pieces(taller, true).some((p) => p.d === 310)).toBe(true);
    expect(dimensions(f, r, { height: 150 }).error).toBeTruthy();
    expect(dimensions(f, f.openings[0], { height: 220 }).error).toBeTruthy();
    expect(
      command("height", "altura de la ventana 1,2 m", f.openings[0])?.edit.next
        .openings[0].height,
    ).toBe(120);
  });
  it("slides openings along the wall and rejects ambiguous movement", () => {
    const o = f.openings[0];
    expect(
      command("right", "mueve la ventana 10 centímetros a la derecha", o)?.edit
        .next.openings[0].x,
    ).toBe(o.x + 10);
    expect(command("up", "move it up 20 cm", o)?.edit.error).toBeTruthy();
    expect(command("left", "move 30 cm left and down", o)).toBeUndefined();
    expect(
      command("left", "move the window 30cm left", f.items[0]),
    ).toBeUndefined();
    expect(command("left", "do not move 30cm left", o)).toBeUndefined();
  });
  it("lays out the requested furniture in a new room without mutating the original", () => {
    const count = f.items.length;
    for (const q of [
      "add a 4 m by 5 m bedroom with a bed, two nightstands and a wardrobe",
      "crie um quarto de 4 m por 5 m com cama, guarda-roupa e duas mesas de cabeceira",
      "crea un dormitorio de 4 m por 5 m con cama, armario y dos mesitas de noche",
    ]) {
      const next = command("addRoom", q)?.edit.next;
      expect(next?.rooms.at(-1)).toMatchObject({
        name: "Bedroom",
        w: 400,
        h: 500,
      });
      expect(
        next?.items
          .slice(count)
          .map((i) => i.kind)
          .sort(),
      ).toEqual(["Bed", "Nightstand", "Nightstand", "Wardrobe"]);
      expect(f.items).toHaveLength(count);
    }
    expect(
      command("addRoom", "add a 1 m by 1 m bedroom with a bed"),
    ).toBeUndefined();
    expect(command("addRoom", "add a bed to my bedroom")).toBeUndefined();
  });
  it("preserves three different dimensions and rejects unsupported or mismatched targets", () => {
    const result = command(
      "addRoom",
      "add a bedroom that is 4 m by 3 m by 2.7 m",
    );
    expect(result?.edit.next.rooms.at(-1)).toMatchObject({
      w: 400,
      h: 300,
      height: 270,
    });
    expect(
      command("addRoom", "add a bedroom with a bed and a helicopter"),
    ).toBeUndefined();
    expect(command("addRoom", "add a sofa")).toBeUndefined();
    expect(
      command("height", "make the sofa 80 cm high", f.openings[0]),
    ).toBeUndefined();
    expect(command("right", "move 10 cm left", f.items[0])).toBeUndefined();
  });
  it("creates distinct empty, named and furnished floor previews", () => {
    expect(command("addFloor", "add a floor")?.edit.next).toMatchObject({
      name: "Floor 2",
      rooms: [],
      items: [],
    });
    const next = command(
      "addFloor",
      "adicione um andar com dois quartos e um banheiro",
    )?.edit.next;
    expect(next?.rooms.map((r) => r.name)).toEqual([
      "Bedroom",
      "Bedroom",
      "Bathroom",
    ]);
    expect(next?.openings).toHaveLength(6);
    expect(next?.id).not.toBe(f.id);
    const furnished = command("addFloor", "crea un piso amueblado")?.edit.next;
    expect(furnished?.items.length).toBeGreaterThan(10);
    expect(command("addFloor", "paint the floor")).toBeUndefined();
  });
});

describe("Browser stress regressions", () => {
  const floor = samples()[0].floors[0],
    sofa = floor.items.find((i) => i.kind === "Sofa");
  const run = (q: string, output: unknown) =>
    interpret(JSON.stringify(output), q, floor, sofa, { x: 0, y: 0 });
  it("rejects a confident direction when the text is ambiguous or malformed", () => {
    for (const q of [
      "move 1/2 m left",
      "don’t move it 15 cm left",
      "move 1e2m left",
      "move 10.2.5 m left",
      "move it 1 ft and 2cm left",
      "move the sofa to the bedroom 10cm left",
      "Move the piano 1 m left",
      "What is 30 cm left of the sofa?",
    ])
      expect(run(q, { intent: "left", confidence: 0.999 }), q).toBeUndefined();
    const next = run("Nudge it .25 m left", { intent: "left" })?.edit.next;
    expect(next?.items.find((i) => i.kind === "Sofa")?.x).toBe(230);
  });
  it("does not accept a resize for unsupported movement, relative sizes or the wrong item", () => {
    const output = {
      outcome: "execute",
      command: { action: "resize", width: { value: 3, unit: "cm" } },
    };
    for (const q of [
      "shift the sofa 3cm northwest",
      "make it 3 cm wider",
      "make the bed 3cm wide",
    ])
      expect(run(q, output), q).toBeUndefined();
  });
  it("preserves an explicit angle when the decoder invents one", () => {
    const result = run("rotate it 37 degrees", {
      outcome: "execute",
      command: { action: "rotate", degrees: 270 },
    });
    expect(result?.rule).toBe(true);
    expect(result?.edit.next.items.find((i) => i.kind === "Sofa")?.angle).toBe(
      37,
    );
  });
  it("distinguishes a plant from a floor and keeps multiword room names", () => {
    const office = run(
      "Crea una oficina con un escritorio, una silla y una planta",
      { intent: "addFloor" },
    );
    expect(office?.rule).toBe(true);
    expect(office?.edit.next.id).toBe(floor.id);
    expect(office?.edit.next.rooms.at(-1)?.name).toBe("Office");
    expect(
      office?.edit.next.items
        .slice(floor.items.length)
        .map((i) => i.kind)
        .sort(),
    ).toEqual(["Chair", "Desk", "Plant"]);
    expect(
      run("crie uma sala de jantar com quatro cadeiras", {
        intent: "addRoom",
      })?.edit.next.rooms.at(-1)?.name,
    ).toBe("Dining room");
  });
  it("rejects a partial layout even at high confidence", () => {
    for (const q of [
      "add a circular bedroom",
      "add a 4ft by 5ft bedroom",
      "add a bedroom and a garage",
      "add an elevator through every floor",
      "is there a bathroom?",
    ])
      expect(run(q, { intent: "addRoom" }), q).toBeUndefined();
  });
});

describe("Language-qualified layout requests", () => {
  const f = samples()[0].floors[0];
  const run = (text: string, intent = "addRoom") =>
    interpret(JSON.stringify({ intent }), text, f, undefined, { x: 0, y: 0 });
  it("uses a requested room label language without treating it as a destination", () => {
    for (const [request, label] of [
      ["Add an office with a plant in Spanish", "Oficina"],
      ["Crie um escritório com uma planta em inglês", "Office"],
      ["Crea una oficina con una planta en portugués", "Escritório"],
    ]) {
      const result = run(request);
      expect(result?.rule).toBe(false);
      expect(result?.edit.next.rooms.at(-1)).toMatchObject({
        name: label,
        literalName: true,
      });
      expect(
        result?.edit.next.items.slice(f.items.length).map((i) => i.kind),
      ).toEqual(["Plant"]);
    }
    expect(run("Add an office with a plant in the bathroom")).toBeUndefined();
    expect(run("Add an office with a plant in Finnish")).toBeUndefined();
    expect(
      run("Add an office with a plant in Spanish", "decline"),
    ).toBeUndefined();
  });
  it("keeps geometry separate from model labels", () => {
    const sofa = f.items.find((i) => i.kind === "Sofa");
    for (const [intent, text, change] of [
      ["rotate", "rotate 37 degrees", { angle: 37 }],
      ["width", "make the sofa 1.2m wide", { w: 120 }],
      ["depth", "set depth to 0.63m", { h: 63 }],
    ] as const) {
      const outcome = interpret(JSON.stringify({ intent }), text, f, sofa, {
        x: 0,
        y: 0,
      });
      expect(outcome?.rule).toBe(false);
      expect(
        outcome?.edit.next.items.find((i) => i.kind === "Sofa"),
      ).toMatchObject(change);
    }
  });
});
