import { lazy, Suspense, useState, type PointerEvent } from "react";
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
  Printer,
  ChevronDown,
  Check,
  Copy,
} from "lucide-react";
import type { Point, Box, Floor, Project } from "@fp/types";
import { bounds, catalog, empty, item, openingAt, overlaps, uid } from "./plan";
import { resize, suggest } from "./edits";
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
  const { open, edit, change, past, future, history, saved } = useWorkspace();
  const [below, H] = useState(true);
  const [fid, F] = useState(""),
    [mode, V] = useState("2D"),
    [style, Y] = useState("Furnished"),
    [tool, T] = useState("Select"),
    [id, I] = useState(""),
    [filter, B] = useState(""),
    [notice, N] = useState(""),
    [text, A] = useState(""),
    [floors, U] = useState(false);
  const f = p.floors.find((a) => a.id === fid) ?? p.floors[0];
  const previous = p.floors[p.floors.indexOf(f) - 1];
  const [cam, C] = useState(() => frame(f)),
    [drag, G] = useState<{ start: Point; now: Point; kind: string }>();
  const [proposal, P] = useState<{
    next: Floor;
    message: string;
    manual?: boolean;
    strip?: Box;
  }>();
  const room = f.rooms.find((r) => r.id === id),
    obj = f.items.find((i) => i.id === id),
    hole = f.openings.find((o) => o.id === id);
  const selected = room ?? obj ?? hole;
  function select(next = "", tool = "Select") {
    I(next);
    T(tool);
    P(undefined);
    N("");
    U(false);
    G(undefined);
  }
  function showFloor(next: Floor) {
    F(next.id);
    select();
    C(frame(next));
  }
  function addFloor(copy: boolean, layout = false) {
    const floor = copy
      ? { ...structuredClone(f), id: uid(), name: f.name + " copy" }
      : empty("Floor " + p.floors.length);
    if (layout) floor.items = [];
    edit(floor, true);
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
  const shown =
    proposal?.next ?? (drag?.kind === "item" ? move(drag.start, drag.now) : f);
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
    const measure = (e.target as Element)
      .closest("[data-measure]")
      ?.getAttribute("data-measure");
    if (measure) {
      e.currentTarget.parentElement
        ?.querySelector<HTMLInputElement>('input[aria-label="' + measure + '"]')
        ?.select();
      return;
    }
    const a = mouse(e);
    N("");
    U(false);
    const key =
      (e.target as Element).closest("[data-id]")?.getAttribute("data-id") ?? "";
    if (tool === "Door" || tool === "Window") {
      const o = openingAt(f, a, tool === "Door" ? "door" : "window");
      if (!o) {
        N("Choose a wall with enough free space.");
        return;
      }
      edit({ ...f, openings: [...f.openings, o] });
      select(o.id);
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
      edit({ ...f, rooms: [...f.rooms, r] });
      select(r.id);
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
  function dimension(axis: "w" | "h", value: string) {
    if (!selected) return;
    const n = length(value);
    if (!n || n > 10000) {
      N("Enter a size between 1 cm and 100 m.");
      return;
    }
    N("");
    if (room) {
      const { next, error, neighbors, delta } = resize(f, room, axis, n);
      if (error) {
        N(error);
        return;
      }
      if (!delta) return;
      if (neighbors.length)
        P({
          next,
          manual: true,
          strip:
            axis === "w"
              ? {
                  x: room.x + Math.min(room.w, n),
                  y: room.y,
                  w: Math.abs(delta),
                  h: room.h,
                }
              : {
                  x: room.x,
                  y: room.y + Math.min(room.h, n),
                  w: room.w,
                  h: Math.abs(delta),
                },
          message: neighbors
            .map(
              (b) =>
                b.name +
                " changes from " +
                b[axis] / 100 +
                " m to " +
                (b[axis] - delta) / 100 +
                " m.",
            )
            .join(" "),
        });
      else edit(next);
    } else if (obj)
      edit({
        ...f,
        items: f.items.map((i) => (i === obj ? { ...i, [axis]: n } : i)),
      });
    else if (hole) {
      const o = openingAt(f, hole, hole.kind, n, hole.id);
      if (o)
        edit({
          ...f,
          openings: f.openings.map((i) => (i === hole ? { ...i, ...o } : i)),
        });
      else N("That size cannot fit on this wall.");
    }
  }
  function measure(axis: "w" | "h", n: number) {
    const label = axis === "w" ? "Width" : "Depth";
    return (
      <label>
        {label}
        <form
          key={id + axis + n}
          onSubmit={(e) => {
            e.preventDefault();
            dimension(axis, String(new FormData(e.currentTarget).get("size")));
          }}
        >
          <input name="size" aria-label={label} defaultValue={n / 100 + " m"} />
          <button title={"Apply " + label.toLowerCase()}>
            <Check />
          </button>
        </form>
      </label>
    );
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
    edit(next);
    select();
  }
  const blank = !f.rooms.length && !f.items.length;
  return (
    <div
      className="editor"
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
          <button title="Back to projects" onClick={() => open("")}>
            <ArrowLeft />
            <img src="/forma.svg" width={28} alt="Forma" />
          </button>
          <input
            key={p.id}
            aria-label="Project name"
            className="projectName"
            defaultValue={p.name}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            onBlur={(e) => {
              const name = e.target.value.trim() || p.name;
              change({ ...p, name });
              e.target.value = name;
            }}
          />
          <small>{saved ? "Saved locally" : "Unsaved"}</small>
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
                {v}
              </button>
            ))}
          </div>
          <div className="grow" />
          <button
            title="Undo"
            disabled={!past.length}
            onClick={() => track(false)}
          >
            <Undo2 />
          </button>
          <button
            title="Redo"
            disabled={!future.length}
            onClick={() => track(true)}
          >
            <Redo2 />
          </button>
          <button
            className="control"
            title="Print current view"
            onClick={() => window.print()}
          >
            <Printer />
            <span>Print</span>
          </button>
        </div>
      </header>
      <div className="workspace">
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
              {previous && below && (
                <div className="underlay">
                  <Drawing
                    floor={previous}
                    mode="Technical"
                    view={[cam.x, cam.y, cam.w, cam.h].join(" ")}
                  />
                </div>
              )}
              <Drawing
                floor={shown}
                selected={id}
                mode={style}
                view={[cam.x, cam.y, cam.w, cam.h].join(" ")}
              >
                {proposal?.strip && (
                  <rect
                    x={proposal.strip.x}
                    y={proposal.strip.y}
                    width={proposal.strip.w}
                    height={proposal.strip.h}
                    fill="#cb743e66"
                    stroke="#aa5322"
                    strokeDasharray="6 4"
                    strokeWidth="3"
                  />
                )}
                {room &&
                  !proposal &&
                  (["Width", "Depth"] as const).map((label, index) => (
                    <g
                      data-measure={label}
                      key={label}
                      transform={
                        "translate(" +
                        (room.x + (index ? room.w : room.w / 2)) +
                        " " +
                        (room.y + (index ? room.h / 2 : 0)) +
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
                        {(index ? room.h : room.w) / 100} m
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
              {tools.map((t, j) => {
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
                    key={t}
                    title={t}
                    className={tool === t ? "active" : ""}
                    onClick={() => select("", tool === t ? "Select" : t)}
                  >
                    <Icon size={20} />
                    {t}
                  </button>
                );
              })}
            </aside>
            <select
              className="styles float"
              aria-label="Plan style"
              value={style}
              onChange={(e) => Y(e.target.value)}
            >
              {["Furnished", "Technical", "Presentation"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            {blank && tool === "Select" && (
              <div className="start">
                <h2>Start your floor plan</h2>
                <button className="primary" onClick={() => select("", "Room")}>
                  <Plus />
                  Draw a room
                </button>
              </div>
            )}
            {tool === "Furniture" && (
              <aside className="panel library float">
                <div className="row">
                  <h3>Furniture</h3>
                  <button title="Close" onClick={() => select()}>
                    <X />
                  </button>
                </div>
                <input
                  type="search"
                  placeholder="Search furniture"
                  value={filter}
                  onChange={(e) => B(e.target.value)}
                />
                <div className="catalog">
                  {Object.keys(catalog)
                    .filter((k) =>
                      k.toLowerCase().includes(filter.toLowerCase()),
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
                            edit({ ...f, items: [...f.items, i] });
                            select(i.id);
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
                          {k}
                        </button>
                      );
                    })}
                  {!Object.keys(catalog).some((k) =>
                    k.toLowerCase().includes(filter.toLowerCase()),
                  ) && <p>No matching furniture.</p>}
                </div>
              </aside>
            )}
            {selected && !proposal && (
              <aside className="panel props float">
                <div className="row">
                  <h3>{room ? "Room" : (obj?.kind ?? hole?.kind)}</h3>
                  <button title="Close" onClick={() => select()}>
                    <X />
                  </button>
                </div>
                {room && (
                  <label>
                    Name
                    <input
                      key={room.id}
                      defaultValue={room.name}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                      }}
                      onBlur={(e) => {
                        const name = e.target.value.trim();
                        if (name && name !== room.name)
                          edit({
                            ...f,
                            rooms: f.rooms.map((r) =>
                              r === room ? { ...r, name } : r,
                            ),
                          });
                      }}
                    />
                  </label>
                )}
                {measure("w", selected.w)}
                {"h" in selected && measure("h", selected.h)}
                {room && (
                  <small>{+((room.w * room.h) / 10000).toFixed(2)} m²</small>
                )}
                {(obj || room) && (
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
                        title={"Finish " + color}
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
                )}
                <div className="row">
                  {obj && (
                    <button
                      title="Rotate"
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
                      Rotate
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
                      Flip swing
                    </button>
                  )}
                  <button
                    className="danger"
                    title="Delete selection"
                    onClick={remove}
                  >
                    <Trash2 />
                    Delete
                  </button>
                </div>
              </aside>
            )}
            <div className="zoom float">
              <button title="Zoom out" onClick={() => zoom(1.2)}>
                <Minus />
              </button>
              <button title="Fit plan" onClick={() => C(frame(f))}>
                <Scan />
              </button>
              <button title="Zoom in" onClick={() => zoom(1 / 1.2)}>
                <Plus />
              </button>
            </div>
            <div className="assistant">
              {proposal ? (
                <div className="proposal float">
                  <p>{proposal.message}</p>
                  <div className="row">
                    <button
                      className="primary"
                      onClick={() => {
                        edit(proposal.next);
                        P(undefined);
                        A("");
                      }}
                    >
                      {proposal.manual ? "Move shared wall" : "Apply"}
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
                        Adjust manually
                      </button>
                    )}
                    <button onClick={() => P(undefined)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <>
                  {(notice || ["Room", "Door", "Window"].includes(tool)) && (
                    <div className="hint">
                      {notice ||
                        (tool === "Room"
                          ? "Drag to draw a room"
                          : "Click a wall to place a " + tool.toLowerCase())}
                    </div>
                  )}
                  <form
                    className="float"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const next = suggest(f, id, text);
                      if (next) {
                        N("");
                        P({ next, message: obj?.kind + " · " + text });
                      } else
                        N(
                          "Demo · Select furniture and try “Move it 30 cm left” or “Rotate it”.",
                        );
                    }}
                  >
                    <Sparkles />
                    <small>Demo{obj ? " · " + obj.kind : ""}</small>
                    <input
                      aria-label="Describe a change"
                      placeholder={
                        obj
                          ? "Move " + obj.kind.toLowerCase() + " 30 cm left…"
                          : "Describe a change…"
                      }
                      value={text}
                      onChange={(e) => A(e.target.value)}
                    />
                    <button title="Preview change">
                      <ArrowUp />
                    </button>
                  </form>
                </>
              )}
            </div>
          </>
        ) : (
          <Suspense fallback={<div className="start">Loading 3D…</div>}>
            <Scene floor={f} walk={mode === "Walk"} />
          </Suspense>
        )}
        <div className="floors float">
          <button onClick={() => U(!floors)}>
            <Layers />
            {f.name}
            <ChevronDown size={15} />
          </button>
          <button title="Add floor" onClick={() => addFloor(false)}>
            <Plus />
          </button>
          {floors && (
            <div className="menu">
              {p.floors.map((g) => (
                <button key={g.id} onClick={() => showFloor(g)}>
                  {g.name}
                  {g === f && <Check />}
                </button>
              ))}
              <button onClick={() => addFloor(false)}>
                <Plus />
                Empty floor
              </button>
              <button onClick={() => addFloor(true, true)}>
                <SquareDashed />
                Copy layout
              </button>
              <button onClick={() => addFloor(true)}>
                <Copy />
                Duplicate floor
              </button>
              {previous && (
                <button
                  onClick={() => {
                    H(!below);
                    U(false);
                  }}
                >
                  {below ? "Hide" : "Show"} floor below
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
