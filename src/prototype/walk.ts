import type { Floor, Item, Room } from "@fp/types";
import { walkingSpace, rideView } from "./building";
import { footprint, inside, intersects } from "./placement";

/** Pick a standing position in plan cm and a Three.js yaw in radians.
 * Prefer the landing or default entry, with a clear view into the room.
 */
export function walkView(floor: Floor, entry?: Item, up = true) {
  if (entry?.kind === "Stairs" && entry.stops?.length === 2) {
    const end = rideView(entry, 0, up ? 1 : -1, 1);
    const dx = -Math.sin(end.yaw),
      dy = -Math.cos(end.yaw);
    const clear = walkingSpace(floor, true);
    // Older plans can have less than 30 cm between the stair and a wall.
    // Keep movement aligned with the view from the foot of the stairs.
    const yaw = up ? end.yaw : end.yaw - Math.PI;
    for (let distance = 30; distance >= 0; distance--) {
      const exit = { x: end.x + dx * distance, y: end.y + dy * distance, yaw };
      if (clear(exit, exit) && clear(end, exit)) return exit;
    }
    // If the end meets a wall, use the tread directly beside it.
    for (
      let distance = 1;
      distance <= Math.min(30, entry.h * 0.15);
      distance++
    ) {
      const tread = { x: end.x - dx * distance, y: end.y - dy * distance, yaw };
      if (clear(tread, tread)) return tread;
    }
    return { x: end.x, y: end.y, yaw };
  }
  const room = entry
    ? floor.rooms.find((r) => inside(r, footprint(entry)))
    : floor.rooms[0];
  for (const candidate of [room, ...floor.rooms.filter((r) => r !== room)]) {
    if (!candidate) continue;
    const result = roomView(
      floor,
      candidate,
      candidate === room ? entry : undefined,
      up,
    );
    if (result) return result;
  }
  // On a bare plan start looking at the objects, clear of their footprints.
  const shapes = [...floor.rooms, ...floor.items.map(footprint)];
  if (!shapes.length) return { x: 0, y: 0, yaw: 0 };
  return {
    x:
      (Math.min(...shapes.map((b) => b.x)) +
        Math.max(...shapes.map((b) => b.x + b.w))) /
      2,
    y: Math.max(...shapes.map((b) => b.y + b.h)) + 100,
    yaw: 0,
  };
}

function roomView(
  floor: Floor,
  room: Room,
  entry: Item | undefined,
  up: boolean,
) {
  const angle = ((entry?.angle ?? 0) * Math.PI) / 180;
  const offset = entry
    ? (entry.h / 2 + 30) * (entry.kind === "Stairs" && up ? -1 : 1)
    : 0;
  const start = entry
    ? {
        x: entry.x - offset * Math.sin(angle),
        y: entry.y + offset * Math.cos(angle),
      }
    : { x: room.x + room.w / 2, y: room.y + room.h * 0.83 };
  const obstacles = floor.items
    .filter((i) => i.kind !== "Rug")
    .map((i) => ({
      box: footprint(i),
      tall:
        ["Wardrobe", "Elevator", "Stairs"].includes(i.kind) ||
        (i.height ?? 0) > 140,
    }));
  const tall = obstacles.filter((o) => o.tall);
  let best = -Infinity;
  let view = { ...start, yaw: 0 };
  const center = { x: room.x + room.w / 2, y: room.y + room.h / 2 };
  const consider = (x: number, y: number) => {
    const feet = { x: x - 20, y: y - 20, w: 40, h: 40 };
    if (
      !inside(room, { x: x - 27, y: y - 27, w: 54, h: 54 }) ||
      obstacles.some((o) => intersects(o.box, feet))
    )
      return;
    const distance = Math.hypot(x - start.x, y - start.y);
    // Sample the whole field of view so a narrow gap or a nearby wall
    // just outside the central sight line doesn't fill the screen.
    const rays: number[] = [];
    for (let k = 0; k < 16; k++) {
      const yaw = (k * Math.PI) / 8;
      const dx = -Math.sin(yaw),
        dy = -Math.cos(yaw);
      let clear = 0;
      for (let d = 20; d <= 240; d += 20) {
        const eye = { x: x + dx * d - 10, y: y + dy * d - 10, w: 20, h: 20 };
        if (!inside(room, eye) || tall.some((o) => intersects(o.box, eye)))
          break;
        clear = d;
      }
      rays.push(clear);
    }
    for (let k = 0; k < rays.length; k++) {
      const yaw = (k * Math.PI) / 8;
      const dx = -Math.sin(yaw),
        dy = -Math.cos(yaw);
      const clear = rays[k] + 0.6 * (rays[(k + 1) % 16] + rays[(k + 15) % 16]);
      const aim = Math.hypot(x + dx * 160 - center.x, y + dy * 160 - center.y);
      // Reserve a clear sightline behind the initial walker as well.
      const rear = entry ? 0 : Math.min(160, rays[(k + 8) % 16]);
      const score = clear + rear * 0.85 - distance * 0.35 - aim * 0.45;
      if (score > best) {
        best = score;
        view = { x, y, yaw };
      }
    }
  };
  consider(start.x, start.y);
  const step = Math.max(25, Math.max(room.w, room.h) / 24);
  for (let x = room.x + 30; x <= room.x + room.w - 30; x += step)
    for (let y = room.y + 30; y <= room.y + room.h - 30; y += step)
      consider(x, y);
  return Number.isFinite(best) ? view : undefined;
}
