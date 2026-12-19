import type {
  Box,
  Floor,
  Item,
  Opening,
  Project,
  Room,
  Point,
} from "@fp/types";
/** Local document identifier. */
export const uid = () =>
  crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join("-");
/** Furniture footprints in cm and base finish. */
export const catalog: Record<string, [number, number, string]> = {
  Sofa: [235, 94, "#799685"],
  Armchair: [90, 92, "#c17b55"],
  "Coffee table": [116, 65, "#ab734b"],
  Rug: [270, 195, "#ede0cc"],
  Plant: [68, 68, "#4e7847"],
  Bed: [180, 210, "#90a49c"],
  Nightstand: [48, 45, "#ad8057"],
  Wardrobe: [178, 60, "#b78f65"],
  "Dining table": [156, 86, "#c28e58"],
  Chair: [48, 51, "#b78e60"],
  Counter: [250, 64, "#b59572"],
  Stove: [74, 64, "#373d3c"],
  Sink: [82, 56, "#edece7"],
  Bathtub: [164, 78, "#ffffff"],
  Toilet: [48, 70, "#f9f9f8"],
  "TV unit": [165, 43, "#745641"],
  Desk: [145, 64, "#b99068"],
  Stairs: [112, 300, "#ceab86"],
  "L-shaped stairs": [300, 300, "#ceab86"],
  Elevator: [160, 160, "#7b9492"],
};
/** Create a catalog item centered at x,y in cm. */
export function item(
  kind: string,
  x: number,
  y: number,
  angle = 0,
  tint?: string,
): Item {
  const [w, h, color] = catalog[kind];
  const i = { id: uid(), kind, x, y, w, h, color: tint ?? color, angle };
  return kind === "L-shaped stairs"
    ? { ...i, kind: "Stairs", turn: "right" }
    : i;
}
/** Create a story. */
export function empty(name = "Ground floor"): Floor {
  return { id: uid(), name, rooms: [], items: [], openings: [] };
}
/** Extent for camera framing. */
export function bounds(f: Floor): Box {
  const shapes = [
    ...f.rooms,
    ...f.items.map((i) => ({ ...i, x: i.x - i.w / 2, y: i.y - i.h / 2 })),
  ];
  if (!shapes.length) return { x: 0, y: 0, w: 1000, h: 700 };
  const x = Math.min(...shapes.map((r) => r.x)),
    y = Math.min(...shapes.map((r) => r.y));
  return {
    x,
    y,
    w: Math.max(...shapes.map((r) => r.x + r.w)) - x,
    h: Math.max(...shapes.map((r) => r.y + r.h)) - y,
  };
}
/** Return shared wall runs once, joining spans that touch. */
export function walls(f: Floor) {
  const rows = new Map<
    string,
    { vertical: boolean; line: number; ranges: number[][] }
  >();
  for (const r of f.rooms)
    for (const vertical of [false, true]) {
      const [a, b, l, t] = vertical
        ? [r.y, r.x, r.h, r.w]
        : [r.x, r.y, r.w, r.h];
      for (const line of [b, b + t]) {
        const k = vertical + "-" + line;
        const row = rows.get(k) ?? { vertical, line, ranges: [] as number[][] };
        row.ranges.push([a, a + l]);
        rows.set(k, row);
      }
    }
  return [...rows.values()].flatMap(({ vertical, line, ranges }) => {
    const merged: number[][] = [];
    for (const [a, b] of ranges.sort((p, q) => p[0] - q[0])) {
      const end = merged.at(-1);
      if (end && end[1] >= a) end[1] = Math.max(b, end[1]);
      else merged.push([a, b]);
    }
    return merged.map(([a, b]) => ({ vertical, line, a, b }));
  });
}
/** Snap an opening to the nearest unoccupied wall under the pointer. */
export function openingAt(
  f: Floor,
  p: Point,
  kind: Opening["kind"],
  w = kind === "door" ? 90 : 135,
  ignore = "",
): Opening | undefined {
  for (const { vertical, line, a, b } of walls(f).sort(
    (a, b) =>
      Math.abs((a.vertical ? p.x : p.y) - a.line) -
      Math.abs((b.vertical ? p.x : p.y) - b.line),
  )) {
    if (Math.abs((vertical ? p.x : p.y) - line) > 40 || b - a < w + 12)
      continue;
    const t = vertical ? p.y : p.x;
    if (t < a - 15 || t > b + 15) continue;
    const pos = Math.max(a + w / 2 + 6, Math.min(t, b - w / 2 - 6));
    if (
      f.openings.some(
        (o) =>
          o.id !== ignore &&
          o.vertical === vertical &&
          (vertical ? o.x : o.y) === line &&
          Math.abs((vertical ? o.y : o.x) - pos) < (o.w + w) / 2 + 8,
      )
    )
      continue;
    return {
      id: ignore || uid(),
      kind,
      vertical,
      w,
      x: vertical ? line : pos,
      y: vertical ? pos : line,
    };
  }
  return undefined;
}

/** Total interior area in square metres. */
export const area = (p: Project) =>
  Math.round(
    p.floors.flatMap((f) => f.rooms).reduce((s, r) => s + r.w * r.h, 0) / 10000,
  );
/** Create six editable sample homes from modular furnished rooms. */
export function samples(): Project[] {
  const homes = [
    ["Willow House", "LKD", "BWS"],
    ["Cedar Loft", "BLK"],
    ["Garden Villa", "BLW", "DK"],
    ["Brooklyn Studio", "LK", "BW"],
    ["Courtyard House", "WBL", " KD"],
    ["Lakeview Retreat", "KLB", " W"],
  ];
  const colors = [
    "#80927e",
    "#bc6949",
    "#6c888d",
    "#b6825f",
    "#9caa86",
    "#667b94",
  ];
  return homes.map(([name, ...rows], cover) => {
    const f = empty();
    const widths: number[] = rows[0]
      .split("")
      .map((c, i) => (c === "W" ? 295 : c === "L" ? 510 : i === 2 ? 355 : 385));
    if (cover === 0) widths[1] = 345;
    let y = 0;
    rows.forEach((row, j) => {
      let x = 0;
      const h = j ? 345 : cover === 1 ? 425 : 380;
      for (const [i, c] of [...row].entries()) {
        const w = widths[i],
          m = w / 2;
        const add = (
          kind: string,
          a: number,
          b: number,
          angle = 0,
          color?: string,
        ) => f.items.push(item(kind, x + a, y + b, angle, color));
        const hole = (
          kind: Opening["kind"],
          a: number,
          b: number,
          vertical = false,
          size = 90,
        ) =>
          f.openings.push({
            id: uid(),
            kind,
            x: x + a,
            y: y + b,
            vertical,
            w: size,
          });
        if (c !== " ") {
          f.rooms.push({
            id: uid(),
            x,
            y,
            w,
            h,
            name: (
              {
                L: "Living room",
                K: "Kitchen",
                D: "Dining room",
                B: "Bedroom",
                W: "Bathroom",
                S: "Hall",
              } as Record<string, string>
            )[c],
            finish: c === "W" ? "#c2c8c4" : cover === 1 ? "#cea77e" : "#e1c39d",
          });
          if (!j) hole("window", m, 0, false, w - 110);
          else if (rows[0][i]) hole("door", c === "S" ? 115 : w - 71, 0);
          if (i && row[i - 1] !== " ") hole("door", 0, h - 72, true);
          if (!i) hole("window", 0, 145, true, 165);
          if (i === row.length - 1) hole("window", w, 150, true, 165);
          if (j || !rows[1]?.[i] || rows[1][i] === " ")
            hole("window", m, h, false, w - 135);
          if (c === "L") {
            add("Rug", m, 185, 0, cover === 1 ? "#d8ba94" : "#eee3ce");
            add("Sofa", m, 80, 0, colors[cover]);
            add("Coffee table", m, 185);
            add("Armchair", w - 79, 213, 110, "#d89a69");
            add("Plant", 54, 56);
            add("TV unit", m, h - 31, 180);
            add("Plant", w - 43, 40);
          } else if (c === "B") {
            add("Rug", m, 175);
            add("Bed", m, 121, 0, colors[(cover + 2) % 6]);
            add("Nightstand", m - 125, 36);
            add("Nightstand", m + 125, 36);
            add("Wardrobe", m, h - 40);
            add("Plant", 42, h - 50);
          } else if (c === "K") {
            add("Counter", m, 42);
            add("Counter", w - 42, 195, 90);
            add("Stove", m + 54, 42);
            add("Sink", m - 60, 42);
            add("Counter", m - 27, 208, 0, colors[cover]);
            add("Chair", m - 78, 266, 180);
            add("Chair", m + 15, 266, 180);
            add("Plant", 44, 99);
          } else if (c === "D") {
            add("Dining table", m, 171, 90);
            for (const side of [-1, 1])
              for (const off of [-47, 47])
                add("Chair", m + side * 73, 171 + off, side * 90);
            add("Plant", w - 52, 53);
            add("Plant", 43, 51);
          } else if (c === "W") {
            add("Bathtub", 60, 105, 90);
            add("Sink", w - 56, 141, 90);
            add("Toilet", w - 53, 229, 90);
            add("Plant", 52, h - 53);
          } else {
            f.items.push({
              ...item("Stairs", x + w - 90, y + h / 2),
              h: h - 130,
            });
            add("Plant", 58, h - 55);
            add("Desk", 100, 160);
            add("Chair", 100, 232, 180);
          }
        }
        x += w;
      }
      y += h;
    });
    const floors = [f];
    if ([0, 2, 4].includes(cover)) {
      const upper = structuredClone(f);
      upper.id = uid();
      upper.name = "First floor";
      upper.items = upper.items.filter(
        (i) =>
          !["Stove", "Counter", "Sink", "Dining table", "Chair"].includes(
            i.kind,
          ),
      );
      for (const r of upper.rooms)
        if (["Kitchen", "Dining room"].includes(r.name)) {
          r.name = "Guest room";
          upper.items.push(item("Bed", r.x + r.w / 2, r.y + 125));
        }
      for (const floor of [f, upper])
        for (const i of floor.items)
          if (i.kind === "Stairs") i.stops = [f.id, upper.id];
      floors.push(upper);
    }
    return {
      id: "house-" + cover,
      name,
      cover,
      floors,
      favorite: [0, 2].includes(cover),
      modified: Date.now() - [5, 132, 1440, 4320, 8640, 14400][cover] * 60000,
      status: "active",
    };
  });
}
/** Check whether two rooms overlap in plan. */
export const overlaps = (a: Room, b: Room) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
