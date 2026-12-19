import type { Floor, Item, Story, WalkCamera } from "@fp/types";
import { walkingSpace, passage, rideView, elevatorAt } from "./building";
import type { renderBuilding } from "./renderer";
import { easeCamera, cameraSpace } from "./walkCamera";
import { walkView } from "./walk";

/** Keep one continuous camera and floor stack while walking or riding. */
export function tour(
  render: ReturnType<typeof renderBuilding>,
  setOutside: (value: boolean) => void,
  setCabin: (value: ReturnType<typeof elevatorAt>) => void,
) {
  const { camera, levels, canvas, draw, platform } = render;
  let current: Story | undefined, travel: ((f: Floor) => void) | undefined;
  let animation = 0,
    walking = 0,
    previous = 0;
  const keys = new Set<string>();
  const position = { x: 0, y: 0 };
  let canMove: ReturnType<typeof walkingSpace> | undefined;
  let yaw = 0,
    pitch = -0.25,
    tilt = 0.31,
    zoom = 200,
    phase = 0;
  let thirdPerson = true,
    exterior = false;
  const clamp = (n: number, min: number, max: number) =>
    Math.max(min, Math.min(max, n));
  canvas.tabIndex = -1;
  const floors = levels.map((l) => l.floor);
  const constrain = cameraSpace(levels);
  let cabin: ReturnType<typeof elevatorAt>;
  function prompt(next?: ReturnType<typeof elevatorAt>) {
    if (next?.lift === cabin?.lift) return;
    cabin = next;
    setCabin(next);
  }

  let displayed: WalkCamera | undefined;
  let lastFrame = 0,
    back = Infinity;
  function show(request: WalkCamera) {
    const now = performance.now();
    displayed = request;
    // Pull forward immediately at an obstruction. Ease the arm back out.
    const limit = back + Math.max(0, now - lastFrame) * 0.42;
    const view = constrain(request, limit);
    lastFrame = now;
    back = view.distance ? view.distance * Math.cos(view.angle) : Infinity;
    if (
      !walking &&
      !animation &&
      !keys.size &&
      Math.abs(back - limit) < 0.01 &&
      limit < request.distance * Math.cos(request.angle)
    )
      walking = requestAnimationFrame(move);
    render.follow(view);
    const radius = view.distance * Math.cos(view.angle);
    camera.position.set(
      view.x + Math.sin(view.yaw) * radius,
      view.height + view.distance * Math.sin(view.angle),
      view.y + Math.cos(view.yaw) * radius,
    );
    camera.rotation.set(view.pitch, view.yaw, 0, "YXZ");
    draw();
  }
  function chase(
    x: number,
    y: number,
    height: number,
    heading: number,
    distance: number,
    facing: number,
    outside = false,
  ): WalkCamera {
    const hero = render.figure;
    if (hero) {
      phase += distance * 0.046;
      hero.root.position.set(x, height, y);
      hero.root.rotation.y = facing;
      hero.pose(phase, distance > 0);
    }
    const angle = outside ? clamp(0.24 - pitch, 0.05, 1.1) : tilt;
    return {
      x,
      y,
      height: height + 143,
      yaw: heading,
      angle,
      pitch: -angle + (outside ? 0.24 : -0.04),
      distance: outside ? zoom * 1.8 : zoom,
    };
  }
  function paint(dx = 0, dy = 0) {
    if (!current || animation) return;
    prompt(exterior ? undefined : elevatorAt(current.floor, position, floors));
    const distance = Math.hypot(dx, dy);
    show(
      thirdPerson
        ? chase(
            position.x,
            position.y,
            current.elevation,
            yaw,
            distance,
            distance ? Math.atan2(-dx, -dy) : yaw,
            exterior,
          )
        : {
            ...position,
            height: current.elevation + 157,
            yaw,
            pitch,
            distance: 0,
            angle: 0,
          },
    );
  }
  function wheel(e: WheelEvent) {
    if (!thirdPerson || animation) return;
    e.preventDefault();
    zoom = clamp(zoom * Math.exp(e.deltaY * 0.0012), 85, 340);
    paint();
  }

  function stop() {
    keys.clear();
    cancelAnimationFrame(walking);
    walking = 0;
  }
  function enter(story: Story, view = walkView(story.floor)) {
    current = story;

    canMove = walkingSpace(story.floor, story.elevation > 0);
    exterior = false;
    setOutside(false);
    position.x = view.x;
    position.y = view.y;
    yaw = view.yaw;
    pitch = -0.25;
    platform(story.elevation);
    paint();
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
    const inCar = cabin?.lift === i;
    stop();
    prompt();
    const stairs = i.kind === "Stairs";
    const source = stairs ? displayed : undefined;
    const approach = source ? 580 : 0;
    const arrival = inCar
      ? { x: i.x, y: i.y, yaw: Math.PI - (i.angle * Math.PI) / 180 }
      : walkView(target.floor, i, target.elevation > from);
    let previousT = 0;
    function animate(now: number) {
      if (!target) return;
      const elapsed = Math.max(0, now - start);
      // Ease into the stair view before the first treads pass underfoot.
      const t = clamp((elapsed - approach * 0.65) / duration, 0, 1);
      const progress = t * t * (3 - 2 * t);
      const view = rideView(
        i,
        from,
        target.elevation,
        stairs ? Math.min(1, progress / 0.9) : progress,
      );
      if (stairs && progress > 0.9) {
        const exit = (progress - 0.9) * 10;
        view.x += (arrival.x - view.x) * exit;
        view.y += (arrival.y - view.y) * exit;
      }
      const height = view.height - 157;
      if (!stairs) platform(height, i.id);
      const heading = view.yaw;
      let frame: WalkCamera = thirdPerson
        ? chase(
            view.x,
            view.y,
            height,
            heading,
            stairs
              ? (progress - previousT) * (i.turn ? i.h + i.w - 100 : i.h)
              : 0,
            heading,
          )
        : { ...view, distance: 0, angle: 0 };
      previousT = progress;
      if (stairs) {
        frame = easeCamera(
          frame,
          {
            ...frame,
            yaw: arrival.yaw,
            pitch: thirdPerson ? -tilt - 0.04 : -0.25,
          },
          (t - 0.64) / 0.36,
        );
      }
      if (source) {
        // Blend the viewing direction, but never fly through intervening rooms
        // when a destination button places the walker on a remote staircase.
        frame = easeCamera(
          { ...source, x: frame.x, y: frame.y, height: frame.height },
          frame,
          elapsed / approach,
        );
      }
      show(frame);
      if (t < 1) animation = requestAnimationFrame(animate);
      else {
        animation = 0;
        enter(target, arrival);
        travel?.(target.floor);
      }
    }
    animation = requestAnimationFrame(animate);
  }
  function step(dx: number, dy: number) {
    if (!current || animation || !canMove) return;
    const from = position;
    const to = { x: from.x + dx, y: from.y + dy };
    const floor = current.floor;
    if (!canMove(from, to)) {
      // Slide along a wall when approaching it diagonally.
      if (dx && canMove(from, { x: to.x, y: from.y })) to.y = from.y;
      else if (dy && canMove(from, { x: from.x, y: to.y })) to.x = from.x;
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
      const out = !floor.rooms.some(
        (r) =>
          to.x >= r.x && to.x < r.x + r.w && to.y >= r.y && to.y < r.y + r.h,
      );
      if (out !== exterior) {
        exterior = out;
        pitch = out ? 0 : -0.25;
        setOutside(out);
      }
    }
    position.x = to.x;
    position.y = to.y;
  }
  function move(time: number) {
    if (!keys.size || animation) {
      walking = 0;
      paint();
      return;
    }
    const forward = Number(keys.has("w")) - Number(keys.has("s"));
    const right = Number(keys.has("d")) - Number(keys.has("a"));
    const seconds = clamp((time - previous) / 1000, 0, 0.14);
    previous = time;
    yaw += (Number(keys.has("q")) - Number(keys.has("e"))) * seconds * 2.85;
    const distance =
      ((exterior ? 900 : 335) * seconds) /
      Math.max(1, Math.hypot(forward, right));
    const x = position.x,
      y = position.y;
    // Subdivide instead of clipping distance on slower displays. Every
    // intermediate position is tested, including stair triggers.
    const count = Math.ceil(distance / 5);
    for (let n = 0; n < count && !animation && (forward || right); n++) {
      step(
        ((right * Math.cos(yaw) - forward * Math.sin(yaw)) * distance) / count,
        ((-right * Math.sin(yaw) - forward * Math.cos(yaw)) * distance) / count,
      );
    }
    if (!animation) {
      paint(position.x - x, position.y - y);
      walking = requestAnimationFrame(move);
    }
  }
  function press(key: string, down: boolean) {
    if (!down) {
      keys.delete(key);
      return;
    }
    if (animation) return;
    if (!keys.size) {
      canvas.focus({ preventScroll: true });
      // A camera-only frame may already be pending when walking resumes.
      if (walking) {
        cancelAnimationFrame(walking);
        walking = 0;
      }
    }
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
    q: "q",
    e: "e",
  };
  function key(e: KeyboardEvent) {
    if (
      (e.code === "Space" || e.key === " ") &&
      cabin &&
      e.type === "keydown" &&
      !e.altKey &&
      !e.metaKey &&
      !e.ctrlKey &&
      !(
        e.target instanceof HTMLElement &&
        e.target.closest(
          "input,select,textarea,[contenteditable=true],button:focus-visible:not(.walkKeys button)",
        )
      )
    ) {
      e.preventDefault();
      if (!e.repeat) ride(cabin.lift, cabin.stops[0]);
      return;
    }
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
      yaw -= e.movementX * 0.009;
      if (thirdPerson && !exterior)
        tilt = clamp(tilt + e.movementY * 0.006, -0.28, 1.1);
      else pitch = clamp(pitch - e.movementY * 0.008, -1.4, 1.4);
      paint();
    }
  }
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  window.addEventListener("blur", stop);
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("wheel", wheel, { passive: false });
  canvas.addEventListener("pointermove", look);
  return {
    ride,
    press,
    follow(value: boolean) {
      if (thirdPerson === value) return;
      thirdPerson = value;
      paint();
    },
    changeSide(outside: boolean) {
      if (animation) return;
      stop();
      if (outside) {
        current = levels[0];
        render.follow(undefined);
        platform(0);
        canMove = walkingSpace(current.floor, false);
        render.outside();
        position.x = camera.position.x;
        position.y = camera.position.z;
        camera.rotation.reorder("YXZ");
        yaw = camera.rotation.y;
        pitch = camera.rotation.x;
        exterior = true;
        setOutside(true);
        paint();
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
      canvas.removeEventListener("wheel", wheel);
      canvas.removeEventListener("pointermove", look);
    },
  };
}
