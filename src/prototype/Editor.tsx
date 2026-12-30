import { connect, connector, linkedFloors, obstructed } from "./connections";
import { backup } from "./documents";
import { Download } from "lucide-react";
import { invalidPosition, placeItems, footprint, inside } from "./placement";
import { lazy, Suspense, useState, useRef, type PointerEvent } from "react";
import {
  ArrowLeft,
  MousePointer2,
  SquareDashed,
  DoorOpen,
  PanelsTopLeft,
  Sofa,
  Plus,
  Minus,
  Undo2,
  Redo2,
  RotateCw,
  Trash2,
  X,
  Scan,
  Hand,
  Sparkles,
  ArrowUp,
  Layers,
  Palette,
  Printer,
  ChevronDown,
  Check,
  Copy,
} from "lucide-react";
import type {
  Point,
  Box,
  Floor,
  Project,
  EditPreview,
  ModelResult,
  BuildingView,
} from "@fp/types";
import { bounds, catalog, empty, item, openingAt, overlaps, uid } from "./plan";
import { layoutTarget, normalizeRequest } from "./layout";
import { heightOf } from "./pieces";
import { dimensions, stretch } from "./edits";
import { Handles } from "./Handles";
import { Language, useLanguage } from "./language";
import { predict } from "./model";
import { interpret, sourceFor } from "./commands";
import { Drawing, SymbolView } from "./Drawing";
import { useWorkspace } from "./store";
const Scene = lazy(() => import("./Scene"));
const tools = ["Select", "Pan", "Room", "Door", "Window", "Furniture"];
const rect = (a: Point, b: Point) => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(a.x - b.x),
  h: Math.abs(a.y - b.y),
});
function frame(f: Floor) {
  const b = bounds(f);
  return { x: b.x - 150, y: b.y - 130, w: b.w + 300, h: b.h + 260 };
}
function length(value: string) {
  const match = value
    .trim()
    .replace(",", ".")
    .match(/^(\d*\.?\d+)\s*(cm|m)?$/);
  return match
    ? Math.round(Number(match[1]) * (match[2] === "cm" ? 1 : 100))
    : 0;
}
/** Prototype drawing workspace. */
export function Editor({ p }: { p: Project }) {
  const {
    open,
    edit: commit,
    change,
    past,
    future,
    history,
    saved,
    account,
    cloudPending,
    syncing,
    failed,
  } = useWorkspace();
  const { t, label, number, locale, projectLabel } = useLanguage();
  const sequence = useRef(0);
  const [phase, status] = useState(""),
    [output, report] = useState<ModelResult & { rule?: boolean }>();
  const [buildingView, setBuildingView] =
    useState<Exclude<BuildingView, "Walk">>("Building");
  const [below, H] = useState(true);
  const [fid, F] = useState(""),
    [mode, V] = useState("2D"),
    [style, Y] = useState("Furnished"),
    [tool, T] = useState("Select"),
    [id, I] = useState(""),
    [filter, B] = useState(""),
    [notice, N] = useState(""),
    [text, A] = useState(""),
    [menu, setMenu] = useState<"floor" | "style" | null>(null);
  const f = p.floors.find((a) => a.id === fid) ?? p.floors[0];
  const previous = p.floors[p.floors.indexOf(f) - 1];
  const [cam, C] = useState(() => frame(f)),
    [drag, G] = useState<{
      start: Point;
      now: Point;
      kind: string;
      edge?: string;
    }>();
  const [proposal, P] = useState<{
    next: Floor;
    message: string;
    manual?: boolean;
    strips?: Box[];
  }>();
  const room = f.rooms.find((r) => r.id === id),
    obj = f.items.find((i) => i.id === id),
    hole = f.openings.find((o) => o.id === id);
  const selected = room ?? obj ?? hole;
  function select(next = "", tool = "Select") {
    sequence.current++;
    status("");
    report(undefined);
    I(next);
    T(tool);
    P(undefined);
    N("");
    setMenu(null);
    G(undefined);
  }
  function showFloor(next: Floor) {
    F(next.id);
    select();
    C(frame(next));
  }
  function clearanceMessage(next: Floor) {
    if (next.items.some((i) => i.turn && (i.w < 200 || i.h < 200)))
      return "L-shaped stairs need at least 2 m in each direction.";
    return next.items.some((i) => i.kind === "Stairs")
      ? "Keep stairs clear of doors and furniture. Leave 30 cm on each side and 60 cm at both ends."
      : "No clear space across these floors.";
  }
  function edit(next: Floor, add = false) {
    if (
      !add &&
      next.items.some((i) => {
        const before = f.items.find((old) => old.id === i.id);
        return (
          before &&
          before !== i &&
          !connector(i) &&
          invalidPosition(f, before, i)
        );
      })
    ) {
      N("That would cross a wall or another item. Choose a smaller change.");
      return false;
    }
    const ok = commit(next, add);
    if (!ok) N(clearanceMessage(next));
    return ok;
  }
  function addFloor(copy: boolean, layout = false) {
    const floor = copy
      ? { ...structuredClone(f), id: uid(), name: f.name + " copy" }
      : empty("Floor " + p.floors.length);
    if (layout) floor.items = [];
    // A duplicate is a new story, not a second reference to a shaft.
    if (copy) {
      floor.items = floor.items
        .filter((i) => !i.stops)
        .map((i) => ({ ...i, id: uid() }));
      floor.rooms = floor.rooms.map((r) => ({ ...r, id: uid() }));
      floor.openings = floor.openings.map((o) => ({ ...o, id: uid() }));
    }
    if (!edit(floor, true)) return;
    showFloor(floor);
    V("2D");
  }
  function track(redo: boolean) {
    const next = (redo ? future : past).at(-1);
    if (!next) return;
    history(redo);
    select();
    if (!next.floors.some((g) => g.id === f.id)) showFloor(next.floors[0]);
  }
  const move = (a: Point, b: Point) => ({
    ...f,
    items: f.items.map((i) =>
      i.id === id ? { ...i, x: i.x + b.x - a.x, y: i.y + b.y - a.y } : i,
    ),
  });
  const resizing =
    drag?.edge && selected
      ? stretch(f, selected, drag.edge, drag.start, drag.now)
      : undefined;
  const shown =
    resizing?.next ??
    proposal?.next ??
    (drag?.kind === "item" ? move(drag.start, drag.now) : f);
  const active = [...shown.items, ...shown.rooms, ...shown.openings].find(
    (o) => o.id === id,
  );
  const title = room
    ? t("Room")
    : obj
      ? t(obj.turn ? "L-shaped stairs" : obj.kind)
      : hole
        ? t(hole.kind === "door" ? "Door" : "Window")
        : "";
  const drawn = drag?.kind === "Room" ? rect(drag.start, drag.now) : undefined;
  const snap = (v: number, axis: "x" | "y") => {
    const point = Math.round(v / 5) * 5;
    if (tool !== "Room") return point;
    const edges = f.rooms.flatMap((r) => [
      r[axis],
      r[axis] + (axis === "x" ? r.w : r.h),
    ]);
    const nearest = edges.reduce(
      (best, edge) => (Math.abs(v - edge) < Math.abs(v - best) ? edge : best),
      v + 16,
    );
    return nearest === v + 16 ? point : nearest;
  };
  const mouse = (e: PointerEvent<HTMLDivElement>) => {
    const matrix = e.currentTarget
      .querySelector<SVGSVGElement>("svg.plan")
      ?.getScreenCTM();
    if (!matrix) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      matrix.inverse(),
    );
    return { x: snap(p.x, "x"), y: snap(p.y, "y") };
  };
  function down(e: PointerEvent<HTMLDivElement>) {
    if (proposal) return;
    const edge = (e.target as Element)
      .closest("[data-resize]")
      ?.getAttribute("data-resize");
    if (edge && selected) {
      sequence.current++;
      status("");
      report(undefined);
      const start = mouse(e);
      e.currentTarget.setPointerCapture(e.pointerId);
      N("");
      G({ start, now: start, kind: "resize", edge });
      return;
    }
    const measure = (e.target as Element)
      .closest("[data-measure]")
      ?.getAttribute("data-measure");
    if (measure) {
      e.currentTarget.parentElement
        ?.querySelector<HTMLInputElement>('input[data-axis="' + measure + '"]')
        ?.select();
      return;
    }
    const a = mouse(e);
    N("");
    setMenu(null);
    const key =
      (e.target as Element).closest("[data-id]")?.getAttribute("data-id") ?? "";
    if (tool === "Door" || tool === "Window") {
      const o = openingAt(f, a, tool === "Door" ? "door" : "window");
      if (!o) {
        N("Choose a wall with enough free space.");
        return;
      }
      if (edit({ ...f, openings: [...f.openings, o] })) select(o.id);
      return;
    }
    let kind = tool;
    if (tool === "Select" || tool === "Furniture") {
      select(key);
      kind = f.items.some((i) => i.id === key)
        ? "item"
        : f.openings.some((o) => o.id === key)
          ? "hole"
          : key
            ? ""
            : "Pan";
    }
    if (!kind) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    G({ kind, start: a, now: a });
  }
  function up(e: PointerEvent<HTMLDivElement>) {
    if (!drag) return;
    const a = mouse(e);
    G(undefined);
    if (drag.edge && selected) {
      if (a.x !== drag.start.x || a.y !== drag.start.y)
        accept(stretch(f, selected, drag.edge, drag.start, a));
      return;
    }
    if (drag.kind === "Room") {
      const shape = rect(drag.start, a);
      if (shape.w < 80 || shape.h < 80) {
        N("Drag a room at least 80 cm wide and deep.");
        return;
      }
      const r = {
        ...shape,
        id: uid(),
        name: "Room " + (f.rooms.length + 1),
        finish: "#e6cfae",
      };
      if (f.rooms.some((b) => overlaps(b, r))) {
        N("That room overlaps another. Start at a shared edge.");
        return;
      }
      if (edit({ ...f, rooms: [...f.rooms, r] })) select(r.id);
    } else if (a.x !== drag.start.x || a.y !== drag.start.y) {
      if (drag.kind === "item") edit(move(drag.start, a));
      if (drag.kind === "hole" && hole) {
        const next = openingAt(f, a, hole.kind, hole.w, id);
        if (next)
          edit({
            ...f,
            openings: f.openings.map((o) =>
              o === hole ? { ...o, ...next } : o,
            ),
          });
        else N("Choose a wall with enough free space.");
      }
    }
  }
  function zoom(scale: number) {
    if (cam.w * scale < 100 || cam.w * scale > 18000) return;
    C({
      w: cam.w * scale,
      h: cam.h * scale,
      x: cam.x + (cam.w * (1 - scale)) / 2,
      y: cam.y + (cam.h * (1 - scale)) / 2,
    });
  }
  function accept(result: EditPreview, summary = "") {
    const { next, error, affected, strips } = result;
    N(error);
    if (error) return;
    if (!linkedFloors(p.floors, next, next.id !== f.id)) {
      N(clearanceMessage(next));
      return;
    }
    if (affected.length || summary) {
      const messages = affected.map(
        (b) =>
          label(b.name) +
          (locale === "en" ? " changes from " : " · ") +
          number(b.from / 100) +
          " m → " +
          number(b.to / 100) +
          " m",
      );
      P({
        next,
        message: [summary, ...messages].filter(Boolean).join(" · "),
        manual: !!affected.length,
        strips,
      });
    } else edit(next);
  }
  function measure(axis: "w" | "h" | "height", n: number) {
    const key = axis === "w" ? "Width" : axis === "h" ? "Depth" : "Height";
    return (
      <form
        className="size"
        key={locale + id + axis + n}
        onSubmit={(e) => {
          e.preventDefault();
          if (selected)
            accept(
              dimensions(f, selected, {
                [axis]: length(
                  String(new FormData(e.currentTarget).get("size")),
                ),
              }),
            );
        }}
      >
        <label htmlFor={axis}>{t(key)}</label>
        <div>
          <input
            id={axis}
            data-axis={key}
            name="size"
            aria-label={t(key)}
            defaultValue={number(n / 100) + " m"}
            onFocus={(e) => e.currentTarget.select()}
          />
          <button title={t("Apply") + " " + t(key).toLowerCase()}>
            <Check />
          </button>
        </div>
      </form>
    );
  }
  async function submit() {
    const q = text.trim();
    if (!q || phase) return;
    const creating =
      /\b(add|place|create|adicione|crie|coloque|añade|agrega|crea|pon)\b/i.test(
        q,
      );
    if (
      !creating &&
      /window|janela|ventana/i.test(q) &&
      hole?.kind !== "window" &&
      /size|reduce|largura|ancho|tamanho|tamaño|width|wide/i.test(q)
    ) {
      N("Select the window first.");
      return;
    }
    if (
      !creating &&
      /door|porta|puerta/i.test(q) &&
      hole?.kind !== "door" &&
      /size|reduce|largura|ancho|tamanho|tamaño|width|wide/i.test(q)
    ) {
      N("Select the door first.");
      return;
    }
    const current = ++sequence.current;
    status("Loading model…");
    N("");
    report(undefined);
    try {
      const result = await predict(sourceFor(selected, q), (progress) => {
        if (current === sequence.current)
          status(
            progress
              ? t("Loading model…") + " " + progress
              : "Running locally…",
          );
      });
      if (current !== sequence.current) return;
      if (
        !useWorkspace
          .getState()
          .projects.find((project) => project.id === p.id)
          ?.floors.includes(f)
      )
        return;
      const outcome = interpret(
        result.raw,
        q,
        f,
        selected,
        {
          x: cam.x + cam.w / 2,
          y: cam.y + cam.h / 2,
        },
        "Floor " + p.floors.length,
        p.floors,
      );
      report({ ...result, rule: outcome?.rule });
      if (!outcome) {
        N(
          layoutTarget(normalizeRequest(q))
            ? "Check the room sizes and use items from Furniture."
            : !selected &&
                /move|shift|rotate|mova|mueve|gir|width|wide|high|height|altura|ancho|largura/i.test(
                  q,
                )
              ? "Select the item you want to change."
              : "Try another request.",
        );
        return;
      }
      const newFloor = outcome.edit.next.id !== f.id;
      const added = outcome.edit.next.items.slice(
        newFloor ? 0 : f.items.length,
      );
      const link = added.find(connector);
      const addedRoom =
        outcome.edit.next.id === f.id &&
        outcome.edit.next.rooms.length > f.rooms.length
          ? outcome.edit.next.rooms.at(-1)
          : undefined;
      const description = [
        t(outcome.action),
        addedRoom?.literalName
          ? addedRoom.name
          : outcome.kind
            ? t(outcome.kind)
            : title,
        outcome.detail ? t(outcome.detail) : "",
        link?.stops?.length === 1
          ? t("Add another floor to connect.")
          : link?.stops
              ?.map((id) =>
                label(
                  p.floors.find((g) => g.id === id)?.name ??
                    outcome.edit.next.name,
                ),
              )
              .join(" ↔ "),
        !addedRoom && outcome.edit.next.id === f.id && added.length > 1
          ? added
              .slice(1)
              .map((i) => t(i.kind))
              .join(", ")
          : "",
        outcome.edit.next.id !== f.id
          ? outcome.edit.next.rooms
              .map((r) => (r.literalName ? r.name : t(r.name)))
              .join(", ")
          : "",
        outcome.edit.next.rooms.length > f.rooms.length &&
        outcome.edit.next.id === f.id
          ? outcome.edit.next.items
              .slice(f.items.length)
              .map((i) => t(i.kind))
              .join(", ")
          : "",
        outcome.w ? t("Width") + " " + number(outcome.w / 100) + " m" : "",
        outcome.height
          ? t("Height") + " " + number(outcome.height / 100) + " m"
          : "",
        outcome.h ? t("Depth") + " " + number(outcome.h / 100) + " m" : "",
        outcome.action === "Move" ? q : "",
      ]
        .filter(Boolean)
        .join(" · ");
      accept(outcome.edit, description);
    } catch (error) {
      if (current === sequence.current)
        N(
          error instanceof Error && error.message === "Too long"
            ? "Try a shorter request."
            : "Model unavailable. Try again.",
        );
    } finally {
      if (current === sequence.current) status("");
    }
  }
  function remove() {
    const rooms = f.rooms.filter((r) => r.id !== id);
    const next = {
      ...f,
      rooms,
      items: f.items.filter((i) => i.id !== id),
      openings: f.openings.filter((o) => o.id !== id),
    };
    if (room)
      next.openings = next.openings.filter((o) =>
        rooms.some((r) =>
          o.vertical
            ? (o.x === r.x || o.x === r.x + r.w) &&
              o.y >= r.y &&
              o.y <= r.y + r.h
            : (o.y === r.y || o.y === r.y + r.h) &&
              o.x >= r.x &&
              o.x <= r.x + r.w,
        ),
      );
    if (edit(next)) select();
  }
  const blank = !proposal && !f.rooms.length && !f.items.length;
  const display =
    proposal && (shown.id !== f.id || shown.rooms.length !== f.rooms.length)
      ? frame(shown)
      : cam;
  const view = [display.x, display.y, display.w, display.h].join(" ");
  return (
    <div
      className="editor"
      onPointerDown={(e) => {
        if (!(e.target as Element).closest(".picker")) setMenu(null);
      }}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLSelectElement
        )
          return;
        if (e.key === "Escape") select();
        if (
          (e.key === "Delete" || e.key === "Backspace") &&
          selected &&
          !proposal
        )
          remove();
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
          e.preventDefault();
          track(e.shiftKey);
        }
      }}
    >
      <header>
        <div className="nav">
          <button title={t("Back to projects")} onClick={() => open("")}>
            <ArrowLeft />
            <img src="/forma.svg" width={28} alt="Forma" />
          </button>
          <input
            key={p.id + locale}
            aria-label={t("Project name")}
            title={projectLabel(p.name)}
            maxLength={4096}
            className="projectName"
            defaultValue={projectLabel(p.name)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            onBlur={(e) => {
              const name = e.target.value.trim() || p.name;
              if (name !== projectLabel(p.name)) change({ ...p, name });
              e.target.value = name;
            }}
          />
          <small>
            {t(
              failed
                ? "Unsaved"
                : !saved
                  ? "Saving…"
                  : !account
                    ? "Saved locally"
                    : syncing
                      ? "Syncing…"
                      : cloudPending
                        ? "Saved locally"
                        : "Synced",
            )}
          </small>
          <div className="segment">
            {["2D", "3D", "Walk"].map((v) => (
              <button
                key={v}
                className={mode === v ? "active" : ""}
                onClick={() => {
                  select();
                  V(v);
                }}
              >
                {t(v)}
              </button>
            ))}
          </div>
          <div className="grow" />
          <Language />
          <button
            title={t("Undo")}
            disabled={!past.length}
            onClick={() => track(false)}
          >
            <Undo2 />
          </button>
          <button
            title={t("Redo")}
            disabled={!future.length}
            onClick={() => track(true)}
          >
            <Redo2 />
          </button>
          <button title={t("Download project")} onClick={() => backup([p])}>
            <Download />
          </button>
          <button
            className="control"
            title={t("Print current view")}
            onClick={() => window.print()}
          >
            <Printer />
            <span>{t("Print")}</span>
          </button>
        </div>
      </header>
      <div className="workspace" role="main">
        {mode === "2D" ? (
          <>
            <div
              className={"stage t" + tool}
              onPointerDown={down}
              onPointerUp={up}
              onPointerCancel={() => G(undefined)}
              onWheel={(e) => zoom(e.deltaY > 0 ? 1.1 : 1 / 1.1)}
              onPointerMove={(e) => {
                if (!drag) return;
                const now = mouse(e);
                if (drag.kind === "Pan") {
                  C({
                    ...cam,
                    x: cam.x + drag.start.x - now.x,
                    y: cam.y + drag.start.y - now.y,
                  });
                } else G({ ...drag, now });
              }}
            >
              {shown.id === f.id && previous && below && (
                <div className="underlay">
                  <Drawing floor={previous} mode="Technical" view={view} />
                </div>
              )}
              <Drawing floor={shown} selected={id} mode={style} view={view}>
                {proposal?.strips?.map((strip, i) => (
                  <rect
                    key={i}
                    x={strip.x}
                    y={strip.y}
                    width={strip.w}
                    height={strip.h}
                    fill="#cb743e66"
                    stroke="#aa5322"
                    strokeDasharray="6 4"
                    strokeWidth="3"
                  />
                ))}
                {active && !proposal && <Handles selection={active} />}
                {room &&
                  !proposal &&
                  !drag &&
                  (["Width", "Depth"] as const).map((label, index) => (
                    <g
                      data-measure={label}
                      key={label}
                      transform={
                        "translate(" +
                        (room.x + (index ? room.w - 68 : room.w / 2)) +
                        " " +
                        (room.y + (index ? room.h / 2 : 30)) +
                        ")"
                      }
                    >
                      <rect
                        x="-53"
                        y="-18"
                        width="106"
                        height="36"
                        rx="6"
                        fill="#22634d"
                      />
                      <text
                        y="7"
                        fontSize="21"
                        fill="white"
                        textAnchor="middle"
                      >
                        {number((index ? room.h : room.w) / 100)} m
                      </text>
                    </g>
                  ))}
                {drawn && (
                  <g>
                    <rect
                      className="highlight"
                      x={drawn.x}
                      y={drawn.y}
                      width={drawn.w}
                      height={drawn.h}
                    />
                    <text x={drawn.x + 10} y={drawn.y + 30} fontSize={22}>
                      {drawn.w / 100} × {drawn.h / 100} m
                    </text>
                  </g>
                )}
              </Drawing>
            </div>
            <aside className="rail float">
              {tools.map((toolName, j) => {
                const Icon = [
                  MousePointer2,
                  Hand,
                  SquareDashed,
                  DoorOpen,
                  PanelsTopLeft,
                  Sofa,
                ][j];
                return (
                  <button
                    key={toolName}
                    title={t(toolName)}
                    className={tool === toolName ? "active" : ""}
                    onClick={() =>
                      select("", tool === toolName ? "Select" : toolName)
                    }
                  >
                    <Icon size={20} />
                    {t(toolName)}
                  </button>
                );
              })}
            </aside>
            <div className="styles picker float">
              <button
                title={t("Plan style")}
                aria-expanded={menu === "style"}
                onClick={() => setMenu(menu === "style" ? null : "style")}
              >
                <Palette />
                {t(style)}
                <ChevronDown size={15} />
              </button>
              {menu === "style" && (
                <div className="menu">
                  {["Furnished", "Technical", "Presentation"].map((s) => (
                    <button
                      key={s}
                      onClick={() => {
                        Y(s);
                        setMenu(null);
                      }}
                    >
                      {t(s)}
                      {style === s && <Check />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {blank && tool === "Select" && (
              <div className="start">
                <h2>{t("Start your floor plan")}</h2>
                <button className="primary" onClick={() => select("", "Room")}>
                  <Plus />
                  {t("Draw a room")}
                </button>
              </div>
            )}
            {tool === "Furniture" && (
              <aside className="panel library float">
                <div className="row">
                  <h3>{t("Furniture")}</h3>
                  <button title={t("Close")} onClick={() => select()}>
                    <X />
                  </button>
                </div>
                <input
                  type="search"
                  placeholder={t("Search furniture")}
                  value={filter}
                  onChange={(e) => B(e.target.value)}
                />
                <div className="catalog">
                  {Object.keys(catalog)
                    .filter((k) =>
                      t(k).toLowerCase().includes(filter.toLowerCase()),
                    )
                    .map((k) => {
                      const i = item(
                        k,
                        Math.round(cam.x + cam.w / 2),
                        Math.round(cam.y + cam.h / 2),
                      );
                      return (
                        <button
                          key={k}
                          onClick={() => {
                            const next = connector(i)
                              ? connect(p.floors, f, k, i)
                              : placeItems(f, [k], i);
                            if (!next) {
                              N(
                                connector(i)
                                  ? "No clear space across these floors."
                                  : "There is not enough free space for that furniture.",
                              );
                              return;
                            }
                            if (edit(next)) select(next.items.at(-1)?.id);
                          }}
                        >
                          <svg
                            viewBox={[
                              -i.w * 0.6,
                              -i.h * 0.6,
                              i.w * 1.2,
                              i.h * 1.2,
                            ].join(" ")}
                          >
                            <SymbolView i={i} />
                          </svg>
                          {t(k)}
                        </button>
                      );
                    })}
                  {!Object.keys(catalog).some((k) =>
                    t(k).toLowerCase().includes(filter.toLowerCase()),
                  ) && <p>{t("No matching furniture.")}</p>}
                </div>
              </aside>
            )}
            {selected && !proposal && (
              <aside
                className={
                  "panel props float" +
                  (selected.x + ("finish" in selected ? selected.w / 2 : 0) >
                  cam.x + cam.w * 0.69
                    ? " opposite"
                    : "")
                }
                key={locale + id}
              >
                <div className="row">
                  <h3>{title}</h3>
                  <button title={t("Close")} onClick={() => select()}>
                    <X />
                  </button>
                </div>
                {room && (
                  <label>
                    {t("Name")}
                    <input
                      maxLength={4096}
                      key={room.id + room.name + locale}
                      defaultValue={
                        room.literalName ? room.name : label(room.name)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                      }}
                      onBlur={(e) => {
                        const name = e.target.value.trim();
                        if (
                          name &&
                          name !==
                            (room.literalName ? room.name : label(room.name))
                        )
                          edit({
                            ...f,
                            rooms: f.rooms.map((r) =>
                              r === room
                                ? { ...r, name, literalName: true }
                                : r,
                            ),
                          });
                      }}
                    />
                  </label>
                )}
                <div className="measures">
                  {measure("w", active?.w ?? selected.w)}
                  {"h" in selected &&
                    measure(
                      "h",
                      active && "h" in active ? active.h : selected.h,
                    )}
                </div>
                {(!obj || !connector(obj)) &&
                  measure("height", heightOf(selected))}
                {obj?.turn && (
                  <div
                    className="turnChoice"
                    role="group"
                    aria-label={t("Turn on ascent")}
                  >
                    <strong>{t("Turn on ascent")}</strong>
                    {(["left", "right"] as const).map((turn) => (
                      <button
                        key={turn}
                        aria-pressed={obj.turn === turn}
                        onClick={() => {
                          if (turn === obj.turn) return;
                          const changed = { ...obj, turn };
                          const candidate = {
                            ...f,
                            items: f.items.map((i) =>
                              i === obj ? changed : i,
                            ),
                          };
                          if (linkedFloors(p.floors, candidate)) {
                            edit(candidate);
                            return;
                          }
                          const next = connect(
                            p.floors,
                            f,
                            obj.kind,
                            obj,
                            undefined,
                            obj.stops,
                            changed,
                          );
                          if (next)
                            accept(
                              { next, error: "", strips: [], affected: [] },
                              t("Move stairs") +
                                " · " +
                                t(turn === "left" ? "Left" : "Right"),
                            );
                          else N("No clear space across these floors.");
                        }}
                      >
                        {t(turn === "left" ? "Left" : "Right")}
                      </button>
                    ))}
                  </div>
                )}
                {obj && connector(obj) && (
                  <div className="stops">
                    <strong>
                      {t(
                        obj.kind === "Elevator"
                          ? "Elevator stops"
                          : "Connected floors",
                      )}
                    </strong>
                    {obj.kind === "Stairs" && obstructed(p.floors, obj) && (
                      <div className="clearance" role="alert">
                        {t(clearanceMessage(f))}
                        <button
                          onClick={() => {
                            const next = connect(
                              p.floors,
                              f,
                              obj.kind,
                              obj,
                              undefined,
                              obj.stops,
                              obj,
                            );
                            const moved = next?.items.find(
                              (i) => i.id === obj.id,
                            );
                            if (!next || !moved)
                              return N("No clear space across these floors.");
                            const destinations = p.floors
                              .filter((g) => moved.stops?.includes(g.id))
                              .map((g) => {
                                const room = g.rooms.find((r) =>
                                  inside(r, footprint(moved)),
                                );
                                return (
                                  label(g.name) +
                                  (room
                                    ? " (" +
                                      (room.literalName
                                        ? room.name
                                        : label(room.name)) +
                                      ")"
                                    : "")
                                );
                              });
                            accept(
                              { next, error: "", strips: [], affected: [] },
                              [t("Move stairs"), ...destinations].join(" · "),
                            );
                          }}
                        >
                          {t("Find clear space")}
                        </button>
                      </div>
                    )}
                    {p.floors.length === 1 && (
                      <small>{t("Add another floor to connect.")}</small>
                    )}
                    {p.floors.map((g, index) => {
                      const stops = obj.stops ?? [f.id];
                      const checked = stops.includes(g.id);
                      const stairs = obj.kind === "Stairs";
                      return (
                        <label key={g.id}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={
                              stairs
                                ? g === f ||
                                  Math.abs(p.floors.indexOf(f) - index) !== 1 ||
                                  checked
                                : checked && (stops.length <= 2 || g === f)
                            }
                            onChange={() => {
                              const ids = p.floors
                                .filter((level) =>
                                  stairs
                                    ? level === f || level === g
                                    : level === g
                                      ? !checked
                                      : stops.includes(level.id),
                                )
                                .map((l) => l.id);
                              const next = {
                                ...f,
                                items: f.items.map((i) =>
                                  i === obj ? { ...obj, stops: ids } : i,
                                ),
                              };
                              if (edit(next)) N("");
                            }}
                          />
                          {label(g.name)}
                        </label>
                      );
                    })}
                  </div>
                )}
                {room && (
                  <div className="area">
                    {t("Area")}
                    <b>
                      {number(
                        active && "finish" in active
                          ? (active.w * active.h) / 10000
                          : (room.w * room.h) / 10000,
                      )}{" "}
                      m²
                    </b>
                  </div>
                )}
                {(obj || room) && (
                  <div className="finish">
                    {t("Finish")}
                    <div className="swatches">
                      {[
                        "#e1c39d",
                        "#849e84",
                        "#c48160",
                        "#c2c8c4",
                        "#849eb8",
                        "#f8f5ec",
                      ].map((color) => (
                        <button
                          aria-pressed={(room?.finish ?? obj?.color) === color}
                          title={t("Finish") + " " + color}
                          key={color}
                          style={{ background: color }}
                          onClick={() =>
                            edit({
                              ...f,
                              rooms: f.rooms.map((r) =>
                                r === room ? { ...r, finish: color } : r,
                              ),
                              items: f.items.map((i) =>
                                i === obj ? { ...i, color } : i,
                              ),
                            })
                          }
                        />
                      ))}
                    </div>
                  </div>
                )}
                <div className="row property-actions">
                  {obj && (
                    <button
                      title={t("Rotate")}
                      onClick={() =>
                        edit({
                          ...f,
                          items: f.items.map((i) =>
                            i === obj
                              ? { ...i, angle: (i.angle + 90) % 360 }
                              : i,
                          ),
                        })
                      }
                    >
                      <RotateCw />
                      {t("Rotate")}
                    </button>
                  )}
                  {hole?.kind === "door" && (
                    <button
                      onClick={() =>
                        edit({
                          ...f,
                          openings: f.openings.map((o) =>
                            o === hole ? { ...o, flip: !o.flip } : o,
                          ),
                        })
                      }
                    >
                      <RotateCw />
                      {t("Flip swing")}
                    </button>
                  )}
                  <button
                    className="danger"
                    title={t("Delete selection")}
                    onClick={remove}
                  >
                    <Trash2 />
                    {t("Delete")}
                  </button>
                </div>
              </aside>
            )}
            <div className="zoom float">
              <button title={t("Zoom out")} onClick={() => zoom(1.2)}>
                <Minus />
              </button>
              <button title={t("Fit plan")} onClick={() => C(frame(f))}>
                <Scan />
              </button>
              <button title={t("Zoom in")} onClick={() => zoom(1 / 1.2)}>
                <Plus />
              </button>
            </div>
            <div className="assistant">
              {output && (
                <details className="prediction">
                  <summary>
                    {output.rule ? t("Local rule") + " · " : null}mT5 ·{" "}
                    {output.ms} ms · {t("Model output")}
                  </summary>
                  <code>{output.raw}</code>
                </details>
              )}
              {(phase || resizing) && (
                <div className="hint" role="status">
                  {phase
                    ? t(phase)
                    : resizing?.error
                      ? t(resizing.error)
                      : active
                        ? number(active.w / 100) +
                          " m" +
                          ("h" in active
                            ? " × " + number(active.h / 100) + " m"
                            : "")
                        : ""}
                </div>
              )}
              {proposal ? (
                <div className="proposal float">
                  <p>{proposal.message}</p>
                  <div className="row">
                    <button
                      className="primary"
                      onClick={() => {
                        const added = proposal.next.id !== f.id;
                        if (!edit(proposal.next, added)) return;
                        if (
                          added ||
                          proposal.next.rooms.length !== f.rooms.length
                        )
                          showFloor(proposal.next);
                        P(undefined);
                        report(undefined);
                        A("");
                      }}
                    >
                      {t(proposal.manual ? "Move shared wall" : "Apply")}
                    </button>
                    {proposal.manual && (
                      <button
                        onClick={() => {
                          P(undefined);
                          N(
                            "Choose the room you want to adjust, then edit its width or depth.",
                          );
                        }}
                      >
                        {t("Adjust manually")}
                      </button>
                    )}
                    <button
                      onClick={() => {
                        P(undefined);
                        report(undefined);
                      }}
                    >
                      {t("Cancel")}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {(notice || ["Room", "Door", "Window"].includes(tool)) && (
                    <div className="hint">
                      {t(
                        notice ||
                          (tool === "Room"
                            ? "Drag to draw a room"
                            : "Click a wall to place a " + tool.toLowerCase()),
                      )}
                    </div>
                  )}
                  <form
                    className="float"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void submit();
                    }}
                  >
                    <Sparkles aria-label={t("On-device model")} />
                    {selected && <span className="target">{title}</span>}
                    <input
                      aria-label={t("Describe a change")}
                      placeholder={
                        t(
                          obj
                            ? "Move it 30 cm left"
                            : selected
                              ? "Make this 1 m wide"
                              : "Describe a change",
                        ) + "…"
                      }
                      value={text}
                      maxLength={500}
                      disabled={!!phase}
                      onChange={(e) => {
                        A(e.target.value);
                        report(undefined);
                        N("");
                      }}
                    />
                    <button
                      disabled={!!phase || !text.trim()}
                      title={t("Preview change")}
                    >
                      <ArrowUp />
                    </button>
                  </form>
                </>
              )}
            </div>
          </>
        ) : (
          <Suspense fallback={<div className="start">{t("Loading 3D…")}</div>}>
            <Scene
              floor={f}
              view={
                mode === "Walk"
                  ? "Walk"
                  : p.floors.length === 1
                    ? "Current floor"
                    : buildingView
              }
              setMode={setBuildingView}
              floors={p.floors}
              travel={showFloor}
            />
          </Suspense>
        )}
        <div className="floors picker float">
          <button
            aria-expanded={menu === "floor"}
            onClick={() => setMenu(menu === "floor" ? null : "floor")}
          >
            <Layers />
            {label(shown.name)}
            <ChevronDown size={15} />
          </button>
          <button title={t("Add floor")} onClick={() => addFloor(false)}>
            <Plus />
          </button>
          {menu === "floor" && (
            <div className="menu">
              {p.floors.map((g) => (
                <button
                  key={g.id}
                  onClick={() => {
                    if (mode === "3D") setBuildingView("Current floor");
                    showFloor(g);
                  }}
                >
                  {label(g.name)}
                  {g === f && <Check />}
                </button>
              ))}
              <button onClick={() => addFloor(false)}>
                <Plus />
                {t("Empty floor")}
              </button>
              <button onClick={() => addFloor(true, true)}>
                <SquareDashed />
                {t("Copy layout")}
              </button>
              <button onClick={() => addFloor(true)}>
                <Copy />
                {t("Duplicate floor")}
              </button>
              {mode === "2D" && previous && (
                <button
                  onClick={() => {
                    H(!below);
                    setMenu(null);
                  }}
                >
                  {t(below ? "Hide floor below" : "Show floor below")}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
