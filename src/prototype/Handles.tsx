import type { Selection } from "@fp/types";
/** Resize targets drawn last so the selection remains reachable above labels and walls. */
export function Handles({ selection: s }: { selection: Selection }) {
  const hole = "vertical" in s,
    room = "finish" in s;
  const angle = hole ? (s.vertical ? 90 : 0) : room ? 0 : s.angle;
  const w = s.w / 2,
    h = hole ? 9 : s.h / 2;
  const edges = hole
    ? ["w", "e"]
    : ["w", "e", "n", "s", "nw", "ne", "sw", "se"];
  return (
    <g
      className="handles"
      transform={`translate(${s.x + (room ? w : 0)} ${s.y + (room ? h : 0)}) rotate(${angle})`}
    >
      <rect className="outline" x={-w} y={-h} width={w * 2} height={h * 2} />
      {edges.map((edge) => {
        const x = edge.includes("w") ? -w : edge.includes("e") ? w : 0;
        const y = edge.includes("n") ? -h : edge.includes("s") ? h : 0;
        const dir = Math.round(
          ((Math.atan2(Math.sign(y), Math.sign(x)) * 180) / Math.PI + angle) /
            45,
        );
        return (
          <g
            key={edge}
            data-resize={edge}
            style={{
              cursor:
                ["ew", "nwse", "ns", "nesw"][((dir % 4) + 4) % 4] + "-resize",
            }}
          >
            {edge.length === 1 && (
              <line x1={x || -w} y1={y || -h} x2={x || w} y2={y || h} />
            )}
            <circle cx={x} cy={y} r={1} className="dot" />
            <circle cx={x} cy={y} r={1} className="core" />
            <circle cx={x} cy={y} r={1} className="hit" />
          </g>
        );
      })}
    </g>
  );
}
