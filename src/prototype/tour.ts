import type { Floor, Item, Story } from "@fp/types";
import { canStep, passage, rideView } from "./building";
import type { renderBuilding } from "./renderer";
import { walkView } from "./walk";

/** Keep one continuous camera and floor stack while walking or riding. */
export function tour(
  render: ReturnType<typeof renderBuilding>,
  setOutside: (value: boolean) => void,
) {
  const { camera, levels, canvas, draw, platform } = render;
  let current: Story | undefined, travel: ((f: Floor) => void) | undefined;
  let animation = 0,
    walking = 0,
    previous = 0;
  const keys = new Set<string>();

  function stop() {
    keys.clear();
    cancelAnimationFrame(walking);
    walking = 0;
  }
  function enter(story: Story, entry?: Item) {
    const view = walkView(
      story.floor,
      entry,
      !current || story.elevation > current.elevation,
    );
    current = story;
    setOutside(false);
    camera.position.set(view.x, story.elevation + 157, view.y);
    camera.rotation.set(-0.25, view.yaw, 0, "YXZ");
    platform(story.elevation);
    draw();
  }
  function ride(i: Item, destination: Floor) {
    const target = levels.find((l) => l.floor === destination);
    if (
      animation ||
      !current ||
      !target ||
      !i.stops?.includes(current.floor.id) ||
      !i.stops.includes(destination.id) ||
      destination === current.floor
    )
      return;
    const from = current.elevation;
    const start = performance.now();
    const duration = Math.min(
      3900,
      1100 + Math.abs(target.elevation - from) * 0.7,
    );
    stop();
    function animate(now: number) {
      if (!target) return;
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      const view = rideView(i, from, target.elevation, t * t * (3 - 2 * t));
      camera.position.set(view.x, view.height, view.y);
      camera.rotation.set(view.pitch, view.yaw, 0, "YXZ");
      if (i.kind === "Elevator") platform(view.height - 157, i.id);
      draw();
      if (t < 1) animation = requestAnimationFrame(animate);
      else {
        animation = 0;
        enter(target, i);
        travel?.(target.floor);
      }
    }
    animation = requestAnimationFrame(animate);
  }
  function step(dx: number, dy: number) {
    if (!current || animation) return;
    const from = { x: camera.position.x, y: camera.position.z };
    const to = { x: from.x + dx, y: from.y + dy };
    const floor = current.floor;
    const above = current.elevation > 0;
    if (!canStep(floor, from, to, above)) {
      // Slide along a wall when approaching it diagonally.
      if (dx && canStep(floor, from, { x: to.x, y: from.y }, above))
        to.y = from.y;
      else if (dy && canStep(floor, from, { x: from.x, y: to.y }, above))
        to.x = from.x;
      else return;
    }
    const link = passage(floor, from, to);
    if (link.blocked) return;
    if (link.stairs) {
      const next = levels.find((l) => l.floor.id === link.to);
      if (next) ride(link.stairs, next.floor);
      return;
    }
    if (!current.elevation && floor.rooms.length) {
      setOutside(
        !floor.rooms.some(
          (r) =>
            to.x >= r.x && to.y >= r.y && to.x < r.x + r.w && to.y < r.y + r.h,
        ),
      );
    }
    camera.position.x = to.x;
    camera.position.z = to.y;
  }
  function move(time: number) {
    if (!keys.size || animation) {
      walking = 0;
      return;
    }
    const forward = Number(keys.has("w")) - Number(keys.has("s"));
    const right = Number(keys.has("d")) - Number(keys.has("a"));
    const angle = camera.rotation.y;
    const amount =
      Math.max(0, Math.min(12, (time - previous) * 0.19)) /
      Math.max(1, Math.hypot(forward, right));
    previous = time;
    step(
      (right * Math.cos(angle) - forward * Math.sin(angle)) * amount,
      (-right * Math.sin(angle) - forward * Math.cos(angle)) * amount,
    );
    if (!animation) {
      draw();
      walking = requestAnimationFrame(move);
    }
  }
  function press(key: string, down: boolean) {
    if (!down) {
      keys.delete(key);
      return;
    }
    if (animation) return;
    keys.add(key);
    if (!walking) {
      const time = performance.now();
      previous = time - 35;
      move(time);
    }
  }
  const directions: Record<string, string> = {
    arrowup: "w",
    arrowdown: "s",
    arrowleft: "a",
    arrowright: "d",
    w: "w",
    a: "a",
    s: "s",
    d: "d",
  };
  function key(e: KeyboardEvent) {
    const k = directions[e.key.toLowerCase()];
    if (
      !k ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLSelectElement
    )
      return;
    e.preventDefault();
    if (!e.repeat) press(k, e.type === "keydown");
  }
  function down(e: PointerEvent) {
    canvas.setPointerCapture(e.pointerId);
  }
  function look(e: PointerEvent) {
    if (!animation && canvas.hasPointerCapture(e.pointerId)) {
      camera.rotation.y -= e.movementX * 0.005;
      camera.rotation.x = Math.max(
        -1.4,
        Math.min(1.4, camera.rotation.x - e.movementY * 0.005),
      );
      draw();
    }
  }
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  window.addEventListener("blur", stop);
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", look);
  return {
    ride,
    press,
    changeSide(outside: boolean) {
      if (animation) return;
      stop();
      if (outside) {
        current = levels[0];
        render.outside();
        platform(0);
        setOutside(true);
        travel?.(current.floor);
      } else if (current) enter(current);
    },
    sync(floor: Floor, onTravel: (f: Floor) => void) {
      travel = onTravel;
      const level = levels.find((l) => l.floor === floor);
      if (!level || level === current) return;
      stop();
      cancelAnimationFrame(animation);
      animation = 0;
      enter(level);
    },
    dispose() {
      stop();
      cancelAnimationFrame(animation);
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      window.removeEventListener("blur", stop);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", look);
    },
  };
}
