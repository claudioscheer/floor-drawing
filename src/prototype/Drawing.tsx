import { stairParts, along } from "./stairs";
import { obstructed } from "./connections";
import { footprint, intersects } from "./placement";
import { useLanguage } from "./language";
import { catalog } from "./plan";
import type { Floor, Item, Opening, Room } from "@fp/types";
import { bounds, walls } from "./plan";
import type { ReactNode } from "react";

function labelPosition(r: Room, floor: Floor, height: number) {
  const scale = Math.min(1, r.w / 194, r.h / (height + 12));
  const w = 182 * scale,
    h = height * scale;
  const place = (x: number, y: number) =>
    `translate(${x} ${y}) scale(${scale})`;

  const obstacles = floor.items.filter((i) => i.kind !== "Rug").map(footprint);
  for (const [a, b] of [
    [0.5, 0.5],
    [0.5, 0.68],
    [0.5, 0.82],
    [0.5, 0.32],
    [0.5, 0.17],
    [0.5, 0.89],
    [0.3, 0.5],
    [0.7, 0.5],
    [0.3, 0.8],
    [0.7, 0.8],
    [0.3, 0.42],
    [0.7, 0.42],
    [0.23, 0.38],
    [0.77, 0.38],
  ]) {
    const x = r.x + r.w * a,
      y = r.y + r.h * b;
    if (
      x - w / 2 < r.x ||
      x + w / 2 > r.x + r.w ||
      y - h / 2 < r.y ||
      y + h / 2 > r.y + r.h
    )
      continue;
    if (
      !obstacles.some((o) =>
        intersects(o, { x: x - w / 2, y: y - h / 2, w, h }),
      )
    )
      return place(x, y);
  }
  return place(r.x + r.w / 2, r.y + r.h / 2);
}
// Keep the full name available on hover and to assistive technology.
function labelLines(name: string) {
  const characters = Array.from(name);
  if (characters.length <= 14) return [name];
  const split = characters.slice(0, 19).lastIndexOf(" ");
  const end = split > 0 ? split : 16;
  const rest = Array.from(characters.slice(end).join("").trimStart());
  return [
    characters.slice(0, end).join(""),
    rest.length > 18 ? rest.slice(0, 17).join("") + "…" : rest.join(""),
  ];
}

function fitText(node: SVGTextElement | null) {
  if (!node) return;
  function fit(text: SVGTextElement) {
    if (!text.isConnected) return;
    text.removeAttribute("textLength");
    if (text.getComputedTextLength() > 164)
      text.setAttribute("textLength", "164");
  }
  fit(node);
  if (document.fonts.status === "loading")
    void document.fonts.ready.then(() => fit(node));
}

function RoomLabel({ room, floor }: { room: Room; floor: Floor }) {
  const { label, number } = useLanguage();
  const name = room.literalName ? room.name : label(room.name);
  const lines = labelLines(name);
  const height = lines.length === 1 ? 64 : 86;
  return (
    <g
      className="roomname"
      aria-label={name}
      transform={labelPosition(room, floor, height)}
    >
      {lines.length > 1 && <title>{name}</title>}
      <rect
        x="-91"
        width="182"
        y={-height / 2}
        height={height}
        rx="9"
        fill="#ffffffdf"
      />
      {lines.map((line, index) => (
        <text
          key={index + ":" + line}
          fontSize={22}
          fontWeight={700}
          textAnchor="middle"
          y={-height / 2 + 26 + index * 22}
          lengthAdjust="spacingAndGlyphs"
          ref={fitText}
        >
          {line}
        </text>
      ))}
      <text textAnchor="middle" y={height / 2 - 14} fontSize="17">
        {number((room.w * room.h) / 10000)} m²
      </text>
    </g>
  );
}
/** A furniture symbol in local plan coordinates, cm. */
export function SymbolView({ i }: { i: Item }) {
  const { kind: k, color: c } = i;
  const [w, h] = catalog[k];
  const rect = (
    x: number,
    y: number,
    a: number,
    b: number,
    color = c,
    r = 4,
  ) => (
    <rect
      x={x - a / 2}
      y={y - b / 2}
      width={a}
      height={b}
      rx={r}
      fill={color}
    />
  );
  if (i.turn) {
    const { first, last, corner } = stairParts({ ...i, x: 0, y: 0, angle: 0 });
    const top = along(last, 0, -last.h / 2 + 17);
    const direction = i.turn === "right" ? 1 : -1;
    return (
      <g className="symbol" stroke="#443d346e" strokeWidth={1.6}>
        {corner && rect(corner.x, corner.y, corner.w, corner.h, c, 1)}
        {[first, last].map((run) => {
          const count = Math.max(3, Math.round(run.h / 23));
          return (
            <g
              key={run.angle}
              transform={`translate(${run.x} ${run.y}) rotate(${run.angle})`}
            >
              {rect(0, 0, run.w, run.h, c, 1)}
              {Array.from({ length: count - 1 }, (_, j) => (
                <path
                  key={j}
                  d={`M${-run.w / 2} ${run.h * ((j + 1) / count - 0.5)}h${run.w}`}
                />
              ))}
            </g>
          );
        })}
        <path
          d={`M${first.x} ${i.h / 2 - 20}V${top.y}H${top.x}l${-16 * direction} -12m${16 * direction} 12l${-16 * direction} 12`}
          fill="none"
          stroke="#343838"
          strokeWidth={5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </g>
    );
  }
  const white = "#fffaf1";
  const seats = k === "Armchair" ? 1 : 3;
  return (
    <g
      transform={`scale(${i.w / w} ${i.h / h})`}
      stroke="#443d345e"
      strokeWidth="1.6"
      className="symbol"
    >
      {k === "Plant" ? (
        <>
          {Array.from({ length: 13 }, (_, n) => (
            <ellipse
              key={n}
              cx={w / 5}
              cy={0}
              rx={w * 0.26}
              ry={w * 0.115}
              transform={"rotate(" + n * 137 + ")"}
              fill={[c, "#87a36a", "#557a4b"][n % 3]}
            />
          ))}
        </>
      ) : k === "Sofa" || k === "Armchair" ? (
        <>
          {rect(0, 0, w, h, c, 12)}
          {Array.from({ length: seats }, (_, n) => (
            <g key={n}>
              {rect(
                ((w - 28) / seats) * (n - (seats - 1) / 2),
                9,
                (w - 28) / seats - 2,
                h - 22,
                c,
                8,
              )}
            </g>
          ))}
          {rect(0, -h / 2 + 10, w - 22, 20, c, 8)}
          {seats > 1 && (
            <g transform={"translate(" + (-w / 2 + 37) + " -10) rotate(-16)"}>
              {rect(0, 0, 32, 32, white)}
            </g>
          )}
        </>
      ) : k === "Bed" ? (
        <>
          {rect(0, 0, w, h, white)}
          {rect(-w / 4, -h / 2 + 26, w / 2 - 10, 39)}
          {rect(w / 4, -h / 2 + 26, w / 2 - 10, 39)}
          {rect(0, 28, w, h - 54)}
          {rect(0, 62 - h / 2, w, 19, "#ffffff99")}
        </>
      ) : k === "Rug" ? (
        <>
          {rect(0, 0, w, h)}
          {rect(0, 0, w - 16, h - 16, "transparent")}
        </>
      ) : k === "Elevator" ? (
        <>
          {rect(0, 0, w, h, c)}
          {rect(0, 0, w - 16, h - 16, "#edf3f2")}
          <path
            d="M-28 35V-35l-16 16m16-16 16 16M28 -35V35l-16 -16m16 16 16 -16"
            fill="none"
            stroke="#385252"
            strokeWidth="6"
          />
          <path d="M-45 76H45" stroke="#e9f5f0" strokeWidth="10" />
        </>
      ) : k === "Stairs" ? (
        <>
          {rect(0, 0, w, h)}
          {Array.from({ length: 12 }, (_, n) => (
            <path
              key={n}
              d={"M" + -w / 2 + " " + ((h / 12) * n - h / 2) + "h" + w}
            />
          ))}
          <path
            d="M0 90V-90l-15 20m15-20 15 20"
            stroke="#343838"
            strokeWidth="4"
            fill="none"
          />
        </>
      ) : (
        <>
          {rect(0, 0, w, h, c, k === "Toilet" ? 21 : 5)}
          {["Bathtub", "Sink", "Toilet"].includes(k) &&
            rect(0, 3, w - 15, h - 17, "#c6d6d9", 12)}
          {k === "Stove" &&
            [-1, 1].flatMap((x) =>
              [-1, 1].map((y) => (
                <circle
                  key={x + "," + y}
                  cx={x * 16}
                  cy={y * 14}
                  r={10}
                  fill="none"
                  stroke="#ccc"
                />
              )),
            )}
          {k.includes("table") && <circle r={12} fill={white} />}
          {k === "TV unit" && rect(0, 0, w - 25, 10, "#2d3436")}
          {k === "Chair" && rect(0, 4, w - 7, h - 13, white)}
        </>
      )}
    </g>
  );
}
/** Wall opening symbol. */
export function Cut({ o }: { o: Opening }) {
  return (
    <g
      data-opening={o.kind}
      data-id={o.id}
      transform={
        "translate(" +
        o.x +
        " " +
        o.y +
        ") rotate(" +
        (o.vertical ? 90 : 0) +
        ") scale(1 " +
        (o.flip ? -1 : 1) +
        ")"
      }
    >
      <rect x={-o.w / 2} y={-9} width={o.w} height={18} fill="#fffcf7" />
      {o.kind === "window" ? (
        <rect
          x={-o.w / 2}
          y={-5}
          width={o.w}
          height={10}
          fill="#c1dce0"
          stroke="#364442"
          strokeWidth={2}
        />
      ) : (
        <>
          <path
            d={"M" + -o.w / 2 + " 0v" + o.w}
            stroke="#715036"
            strokeWidth="7"
          />
          <path
            d={
              "M" +
              -o.w / 2 +
              " " +
              o.w +
              "a" +
              o.w +
              " " +
              o.w +
              " 0 0 0 " +
              o.w +
              " " +
              -o.w
            }
            stroke="#53483d"
            strokeWidth="2"
            fill="none"
          />
        </>
      )}
    </g>
  );
}
/** Editable plan or passive thumbnail. */
export function Drawing({
  floor,
  view,
  mode = "Presentation",
  selected,
  children,
}: {
  floor: Floor;
  view?: string;
  mode?: string;
  selected?: string;
  children?: ReactNode;
}) {
  const { t } = useLanguage();
  const b = bounds(floor);
  const active = (r: Item | Room | Opening) => r.id === selected;
  return (
    <svg
      className={"plan " + mode}
      viewBox={view ?? [b.x - 60, b.y - 60, b.w + 120, b.h + 120].join(" ")}
      width="100%"
      height="100%"
    >
      {floor.rooms.map((r) => (
        <g data-id={r.id} key={r.id}>
          <rect
            {...{ x: r.x, y: r.y, width: r.w, height: r.h }}
            fill={mode === "Technical" ? "white" : r.finish}
          />
          {mode !== "Technical" && (
            <rect
              x={r.x}
              y={r.y}
              width={r.w}
              height={r.h}
              fill="url(#boards)"
            />
          )}
        </g>
      ))}
      {floor.items
        .slice()
        .sort((a, b) => Number(b.kind === "Rug") - Number(a.kind === "Rug"))
        .map((i) => (
          <g
            data-item={i.kind}
            data-id={i.id}
            key={i.id}
            transform={
              "translate(" + i.x + " " + i.y + ") rotate(" + i.angle + ")"
            }
          >
            <SymbolView i={i} />
            {mode !== "Presentation" &&
              i.kind === "Stairs" &&
              obstructed([floor], i) && (
                <g
                  data-clearance-warning=""
                  transform={`translate(${i.w / 2 - 16} ${16 - i.h / 2}) rotate(${-i.angle})`}
                >
                  <title>
                    {t(
                      "Keep stairs clear of doors and furniture. Leave 30 cm on each side and 60 cm at both ends.",
                    )}
                  </title>
                  <circle
                    r={14}
                    fill="#a93b15"
                    stroke="white"
                    strokeWidth={2}
                  />
                  <path
                    d="M0 -7V1 M0 7v-0.2"
                    stroke="white"
                    strokeWidth={4}
                    strokeLinecap="round"
                  />
                </g>
              )}
            {active(i) && (
              <rect
                className="highlight"
                x={-i.w / 2 - 4}
                y={-i.h / 2 - 4}
                width={i.w + 8}
                height={i.h + 8}
              />
            )}
          </g>
        ))}
      {walls(floor).map(({ vertical, line, a, b }, i) => (
        <line
          key={i}
          x1={vertical ? line : a}
          x2={vertical ? line : b}
          y1={vertical ? a : line}
          y2={vertical ? b : line}
          stroke="#343938"
          strokeWidth="14"
          strokeLinecap="square"
        />
      ))}
      {floor.openings.map((o) => (
        <g key={o.id}>
          <Cut o={o} />
          {active(o) && (
            <rect
              className="highlight"
              transform={`translate(${o.x} ${o.y}) rotate(${o.vertical ? 90 : 0})`}
              x={-o.w / 2}
              y={-9}
              width={o.w}
              height={18}
            />
          )}
        </g>
      ))}
      {floor.rooms.map((r) => (
        <g key={r.id} data-id={r.id}>
          {active(r) && (
            <rect
              className="highlight"
              x={r.x}
              y={r.y}
              width={r.w}
              height={r.h}
            />
          )}
          {mode !== "Presentation" && <RoomLabel room={r} floor={floor} />}
        </g>
      ))}
      {children}
    </svg>
  );
}
