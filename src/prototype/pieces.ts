import { along, stairParts, risers } from "./stairs";
import { footprint, inside } from "./placement";
import type {
  Box,
  Floor,
  Piece,
  Selection,
  Story,
  BuildingView,
} from "@fp/types";
import { openingTop } from "./edits";
import { catalog, walls } from "./plan";
/** Vertical size of the selected model in centimeters, independent of plan depth. */
export function heightOf(s: Selection) {
  if (s.height !== undefined) return s.height;
  if ("finish" in s) return 270;
  if ("vertical" in s) return s.kind === "window" ? 145 : 215;
  return topOf(
    pieces({ id: "", name: "", rooms: [], items: [s], openings: [] }, true),
  );
}
function topOf(parts: Piece[]) {
  return Math.max(...parts.map((p) => p.z + p.d / 2));
}

// Split continuous runs wherever the neighboring ceiling heights can change.
function wallSections(f: Floor) {
  return walls(f).flatMap(({ vertical, line, a, b }) => {
    const ranges = f.rooms.flatMap((r) => {
      const [offset, length, at, depth] = vertical
        ? [r.y, r.h, r.x, r.w]
        : [r.x, r.w, r.y, r.h];
      if (
        (line !== at && line !== at + depth) ||
        offset >= b ||
        offset + length <= a
      )
        return [];
      return [{ start: offset, end: offset + length, height: r.height ?? 270 }];
    });
    const edges = [...new Set(ranges.flatMap((r) => [r.start, r.end]))].sort(
      (x, y) => x - y,
    );
    return edges.slice(1).map((end, index) => {
      const start = edges[index];
      const height = Math.max(
        ...ranges
          .filter((r) => r.start <= start && r.end >= end)
          .map((r) => r.height),
      );
      return { vertical, line, a: start, b: end, height };
    });
  });
}
// Split each slab around the openings crossing this particular boundary.
function subtract(s: Box, hole: Box) {
  const x = Math.max(s.x, hole.x),
    y = Math.max(s.y, hole.y),
    right = Math.min(s.x + s.w, hole.x + hole.w),
    bottom = Math.min(s.y + s.h, hole.y + hole.h);
  if (x >= right || y >= bottom) return [s];
  return [
    { ...s, h: y - s.y },
    { ...s, y: bottom, h: s.y + s.h - bottom },
    { x: s.x, y, w: x - s.x, h: bottom - y },
    { x: right, y, w: s.x + s.w - right, h: bottom - y },
  ].filter((b) => b.w > 0.001 && b.h > 0.001);
}

/** Convert one plan to solids in local cm. A story connects the full-height
 * geometry to its neighbors. Cutaway views also show standalone landings.
 */
export function pieces(
  f: Floor,
  full = false,
  story?: Story,
  view?: BuildingView,
): Piece[] {
  const separated = view === "Separated";
  const all: Piece[] = [];
  let layer: Piece["layer"];
  const wood = "#ad7447",
    porcelain = "#f8f6ef",
    ink = "#343738",
    cream = "#f4eee3",
    wall = "#f9f6ed";
  function part(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    angle = 0,
    radius = 0,
    shape: Piece["shape"] = "box",
  ) {
    if (w > 0 && h > 0 && d > 0)
      all.push({ x, y, z, w, h, d, color, angle, radius, shape, layer });
  }
  for (const r of f.rooms) {
    const base = { x: r.x, y: r.y, w: r.w, h: r.h };
    let slabs: Box[] = [base],
      tops: Box[] = [base];
    for (const i of f.items) {
      if (!i.stops?.length) continue;
      for (const hole of (i.turn ? stairParts(i).parts : [i]).map(footprint)) {
        if (!inside(r, hole)) continue;
        if (
          (i.kind === "Stairs" && i.stops[1] === f.id) ||
          (story && i.kind === "Elevator" && i.stops[0] !== f.id)
        )
          slabs = slabs.flatMap((s) => subtract(s, hole));
        if (
          story &&
          ((i.kind === "Stairs" &&
            i.stops.length === 2 &&
            i.stops[0] === f.id) ||
            (i.kind === "Elevator" && i.stops.at(-1) !== f.id))
        )
          tops = tops.flatMap((s) => subtract(s, hole));
      }
    }
    function surface(s: Box) {
      part(s.x + s.w / 2, s.y + s.h / 2, -2, s.w, s.h, 4, r.finish);
      // Leave a centimeter between the underside and the ceiling finish
      // below it. Coplanar faces flicker when viewed from the room.
      const thickness = view === "Walk" ? 15 : 16;
      part(
        s.x + s.w / 2,
        s.y + s.h / 2,
        -4 - thickness / 2,
        s.w,
        s.h,
        thickness,
        "#c9c5b9",
      );
    }
    // The last tread meets the upper floor at the uphill end of the final run.
    if (view === "Walk")
      for (const i of f.items) {
        if (i.kind !== "Stairs" || i.stops?.[1] !== f.id) continue;
        const { last } = stairParts(i);
        const pad = footprint({
          ...last,
          h: 60,
          ...along(last, 0, -last.h / 2 - 30),
        });
        if (!inside(base, pad)) continue;
        layer = "landing";
        slabs = slabs.flatMap((s) => {
          const x = Math.max(s.x, pad.x),
            y = Math.max(s.y, pad.y);
          const w = Math.min(s.x + s.w, pad.x + pad.w) - x,
            h = Math.min(s.y + s.h, pad.y + pad.h) - y;
          if (w > 0.001 && h > 0.001) surface({ x, y, w, h });
          return subtract(s, pad);
        });
      }
    layer = "slab";
    for (const s of slabs) surface(s);
    layer = "ceiling";
    if (view === "Walk")
      for (const s of tops)
        part(
          s.x + s.w / 2,
          s.y + s.h / 2,
          (r.height ?? 270) + 1,
          s.w,
          s.h,
          2,
          "#f8f5eb",
        );
  }
  for (const { vertical, line, a, b, height } of wallSections(f)) {
    const high = full ? height : Math.min(separated ? 72 : 117, height);
    const pos = (u: number) => (vertical ? [line, u] : [u, line]);
    function run(
      start: number,
      end: number,
      bottom = 0,
      top = high,
      color = wall,
      thick = 14,
    ) {
      layer = color === wall ? "wall" : "frame";
      const [x, y] = pos((start + end) / 2);
      part(
        x,
        y,
        (bottom + top) / 2,
        end - start,
        thick,
        top - bottom,
        color,
        vertical ? 90 : 0,
        0.7,
      );
    }
    if (story) {
      // A continuous edge band covers the slab and any change in room height.
      run(a - 7, b + 7, -20, 0, "#c4bbae", 17);
      run(a - 7, b + 7, high, story.rise - 20);
    }
    let cursor = a - 7;
    for (const o of f.openings
      .filter((o) => o.vertical === vertical && (vertical ? o.x : o.y) === line)
      .sort((p, q) => (vertical ? p.y - q.y : p.x - q.x))) {
      const u = vertical ? o.y : o.x;
      if (u < a || u > b) continue;
      const start = u - o.w / 2,
        end = u + o.w / 2;
      run(cursor, start);
      cursor = end;
      const top = Math.min(openingTop(o), high);
      if (o.kind === "window") {
        const sill = full ? 75 : 34;
        run(start, end, 0, sill);
        run(start, end, sill, sill + 4, ink, 10);
        for (const v of [start + 2, u, end - 2])
          run(v - 2, v + 2, sill, top, ink, 6);
        run(start, end, top - 4, top, ink, 8);
        if (story && top > sill + 8) {
          run(start, end, sill + 4, top - 4, "#91bfce", 1);
          all[all.length - 1].glass = true;
        }
      } else {
        for (const v of [start + 2, end - 2])
          run(v - 2, v + 2, 0, top, wood, 15);
      }
      run(start, end, top, high);
    }
    run(cursor, b + 7);
  }
  for (const i of f.items) {
    layer = undefined;
    const first = all.length;
    const high = story?.rise ?? (full ? 270 : 117);
    const { kind: k, color: c, angle } = i;
    const [w, h] = catalog[k];
    const scaleX = i.w / w,
      scaleY = i.h / h;
    const t = (angle * Math.PI) / 180,
      cos = Math.cos(t),
      sin = Math.sin(t);
    function box(
      x: number,
      y: number,
      z: number,
      width: number,
      depth: number,
      height: number,
      col: string,
      r = 2,
      rot = 0,
      shape: Piece["shape"] = "box",
    ) {
      x *= scaleX;
      y *= scaleY;
      part(
        i.x + x * cos - y * sin,
        i.y + x * sin + y * cos,
        z,
        width * scaleX,
        depth * scaleY,
        height,
        col,
        angle + rot,
        r,
        shape,
      );
    }
    const circle = (
      x: number,
      y: number,
      z: number,
      d: number,
      h: number,
      col: string,
    ) => box(x, y, z, d, d, h, col, 1, 0, "cylinder");
    const legs = (height: number) => {
      for (const x of [-1, 1])
        for (const y of [-1, 1])
          box(x * (w / 2 - 8), y * (h / 2 - 8), height / 2, 6, 6, height, wood);
    };
    if (k === "Sofa" || k === "Armchair") {
      box(0, 0, 18, w, h, 27, c, 9);
      const n = k === "Sofa" ? 3 : 1;
      for (let j = 0; j < n; j++) {
        const x = ((j - (n - 1) / 2) * (w - 26)) / n;
        box(x, 8, 37, (w - 26) / n - 1, h - 22, 23, c, 9);
        box(x, -h / 2 + 13, 59, (w - 22) / n - 1, 22, 63, c, 10);
      }
      for (const s of [-1, 1]) box((s * (w - 8)) / 2, 0, 39, 15, h, 53, c, 7);
      if (n === 3)
        for (const s of [-1, 1])
          box(
            s * (w / 2 - 41),
            -10,
            63,
            38,
            18,
            36,
            s === 1 ? "#d59360" : cream,
            8,
            s * 16,
          );
    } else if (k === "Bed") {
      box(0, 0, 24, w, h, 42, cream, 6);
      box(0, -h / 2, 52, w + 8, 10, 104, wood);
      box(0, 27, 48, w + 3, h - 50, 24, c, 8);
      box(0, 0, 62, w + 5, 42, 8, cream, 4);
      for (const s of [-1, 1])
        box((s * w) / 4, -h / 2 + 30, 52, w / 2 - 10, 48, 24, porcelain, 11);
    } else if (k === "Rug") box(0, 0, 1, w, h, 2, c);
    else if (k === "Plant") {
      circle(0, 0, 22, w * 0.48, 44, "#af7653");
      circle(0, 0, 45, w * 0.45, 4, "#63462e");
      for (let j = 0; j < 24; j++) {
        const t = j * 2.4,
          r = w * (0.32 - j * 0.01);
        box(
          Math.cos(t) * r,
          Math.sin(t) * r,
          47 + j * 3,
          w * 0.53,
          w * 0.19,
          11,
          [c, "#729049", "#315c36", "#517442"][j % 4],
          0,
          t * 57,
          "ball",
        );
      }
    } else if (k === "Elevator") {
      layer = "shaft";
      const open = i.stops?.includes(f.id);
      if (!story || i.stops?.[0] === f.id || !i.stops?.length) {
        box(0, 0, 3, w, h, 6, c);
        if (story) all[all.length - 1].liftId = i.id;
      }
      box(0, -h / 2 + 4, high / 2, w, 8, high, c);
      for (const side of [-1, 1]) {
        layer = "shaft";
        box(side * (w / 2 - 4), 0, high / 2, 8, h, high, c);
        layer = "frame";
        if (story) {
          box(
            side * (w / 2 - 4),
            -h / 2 + 4,
            high / 2,
            9,
            9,
            high,
            "#455958",
            1,
          );
          box(side * (w / 2 - 4), 0, high - 4, 9, h, 8, "#455958", 1);
        }
        box(side * (w / 2 - 16), h / 2 - 4, high / 2, 32, 8, high, "#435050");
      }
      if (story && open) {
        box(0, -h / 2 + 9, 94, w - 20, 4, 5, "#d1d8d6", 2);
        box(w / 2 - 24, -h / 2 + 9, 126, 16, 3, 36, "#304343", 2);
        for (const z of [120, 132])
          box(w / 2 - 24, -h / 2 + 11, z, 6, 2, 6, "#fff4bf", 1);
      }
      if (!open) box(0, h / 2 - 4, high / 2, w - 64, 8, high, "#a6baba");
      else box(0, h / 2 - 4, high - 8, w - 64, 8, 16, "#495553");
    } else if (k === "Stairs") {
      const { first: lower, last, corner } = stairParts(i);
      const landing = i.stops?.[1] === f.id;
      if ((story || separated) && landing) {
        // A contrasting nosing marks the actual exit, including on rotated flights.
        if (story) {
          layer = "landing";
          const end = along(last, 0, -last.h / 2 - 3);
          part(end.x, end.y, 0.5, last.w, 6, 1, wood, last.angle);
        }
        continue;
      }
      layer = "flight";
      const rise =
        story?.rise ??
        (full
          ? (f.rooms.find(
              (r) =>
                i.x >= r.x &&
                i.y >= r.y &&
                i.x <= r.x + r.w &&
                i.y <= r.y + r.h,
            )?.height ?? 270)
          : high);
      const steps = story ? Math.ceil(rise / 18) : 12;
      const split = risers(i, steps);
      function run(segment: typeof lower, n: number, offset: number) {
        for (let j = 0; j < n; j++) {
          const center = along(segment, 0, segment.h * (0.5 - (j + 0.5) / n));
          const top = ((offset + j + 1) * rise) / steps;
          part(
            center.x,
            center.y,
            landing ? top - rise - 5 : top / 2,
            segment.w,
            segment.h / n,
            landing ? 10 : top,
            c,
            segment.angle,
            1,
          );
        }
      }
      run(lower, split, 0);
      if (corner) {
        const top = (split * rise) / steps;
        part(
          corner.x,
          corner.y,
          landing ? top - rise - 5 : top / 2,
          corner.w,
          corner.h,
          landing ? 10 : top,
          c,
          corner.angle,
          1,
        );
        run(last, steps - split, split);
      }
    } else if (k === "Sink" || k === "Bathtub" || k === "Toilet") {
      const z = k === "Sink" ? 90 : 50;
      box(0, 0, z / 2, w, h, z, c, 10);
      box(0, 0, z, w - 13, h - 13, 2, "#bfcac8", 2);
      if (k !== "Toilet") {
        circle(0, -h / 2 + 5, z + 9, 6, 20, ink);
        box(0, -h / 2 + 12, z + 17, 5, 16, 5, ink);
      } else box(0, -h / 2 + 8, z + 12, w, 17, 35, c);
    } else if (k === "Counter" || k === "Stove") {
      box(0, 0, 45, w, h, 90, c);
      box(0, 0, 91, w + 2, h + 2, 5, k === "Stove" ? ink : porcelain);
      if (k === "Stove")
        for (const x of [-16, 16])
          for (const y of [-14, 14]) circle(x, y, 95, 22, 3, "#111416");
    } else if (k === "TV unit" || k === "Wardrobe" || k === "Nightstand") {
      const z = k === "Wardrobe" ? Math.min(high, 205) : 48;
      box(0, 0, z / 2, w, h, z, c);
      if (k === "TV unit") box(0, 0, 90, w * 0.85, 7, 80, ink);
      if (k === "Nightstand") {
        circle(0, 0, 60, 9, 25, wood);
        circle(0, 0, 78, 28, 22, cream);
      }
    } else {
      const z = k === "Chair" || k === "Coffee table" ? 42 : 74;
      legs(z);
      box(0, 0, z, w, h, 8, c, 3);
      if (k === "Chair") {
        box(0, -h / 2 + 2, 60, w, 6, 47, c);
        box(0, 0, 49, w - 5, h - 6, 7, cream);
      } else {
        circle(0, 0, z + 12, 22, 15, "#efe4ce");
        circle(0, 0, z + 23, 19, 12, "#6e864c");
      }
    }
    if (i.height !== undefined && !(story && i.stops)) {
      const parts = all.slice(first);
      const ratio = i.height / topOf(parts);
      for (const p of parts) {
        p.z *= ratio;
        p.d *= ratio;
      }
    }
  }
  return all;
}
