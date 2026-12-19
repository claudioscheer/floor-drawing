import * as T from "three";
import type { Piece } from "@fp/types";

/** Close the exposed ends of walls and slabs as a vertical cut plane moves.
 * Reuse one vertex buffer for both floors. Coordinates are in world cm.
 */
export function section(levels: { parts: Piece[]; elevation: number }[]) {
  const boxes = levels.map(({ parts, elevation }) =>
    parts
      .filter(
        (p) =>
          p.layer && p.layer !== "ceiling" && p.layer !== "shaft" && !p.glass,
      )
      .map((p) => {
        const a = (p.angle * Math.PI) / 180,
          c = Math.cos(a),
          s = Math.sin(a);
        const corners = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(
          ([u, v]) =>
            new T.Vector3(
              p.x + (u * p.w * c - v * p.h * s) / 2,
              0,
              p.y + (u * p.w * s + v * p.h * c) / 2,
            ),
        );
        return {
          corners,
          bottom: elevation + p.z - p.d / 2,
          top: elevation + p.z + p.d / 2,
          layer: p.layer,
          color: new T.Color(p.color).multiplyScalar(0.82),
        };
      }),
  );
  const size = Math.max(0, ...boxes.map((b) => b.length)) * 2 * 6 * 3;
  const positions = new T.BufferAttribute(new Float32Array(size), 3).setUsage(
    T.DynamicDrawUsage,
  );
  const colors = new T.BufferAttribute(new Float32Array(size), 3).setUsage(
    T.DynamicDrawUsage,
  );
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", positions);
  geo.setAttribute("color", colors);
  const mesh = new T.Mesh(
    geo,
    new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true }),
  );
  mesh.frustumCulled = false;
  mesh.visible = false;
  const edge = [new T.Vector3(), new T.Vector3()];
  function update(level: number, front: T.Plane, deck: T.Plane, slab: T.Plane) {
    mesh.visible = level >= 0;
    if (!mesh.visible) return;
    let cursor = 0;
    for (let index = level; index <= level + 1; index++) {
      for (const { corners, bottom, top, layer, color } of boxes[index] ?? []) {
        if (index === level && (layer === "slab" || layer === "landing"))
          continue;
        const plane =
          index === level || layer === "landing"
            ? front
            : layer === "slab"
              ? slab
              : deck;
        let count = 0;
        for (let j = 0; j < 4; j++) {
          const a = corners[j],
            b = corners[(j + 1) % 4];
          const da = plane.distanceToPoint(a),
            db = plane.distanceToPoint(b);
          if (da < 0 === db < 0) continue;
          edge[count++].lerpVectors(a, b, da / (da - db));
        }
        if (count !== 2) continue;
        for (const k of [0, 1, 2, 2, 1, 3]) {
          const point = edge[k % 2];
          positions.setXYZ(cursor, point.x, k < 2 ? bottom : top, point.z);
          colors.setXYZ(cursor++, color.r, color.g, color.b);
        }
      }
    }
    geo.setDrawRange(0, cursor);
    positions.needsUpdate = colors.needsUpdate = true;
  }
  return { mesh, update };
}
