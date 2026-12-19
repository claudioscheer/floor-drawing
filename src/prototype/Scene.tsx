import { useLanguage } from "./language";
import { useCallback, useLayoutEffect, useState, useRef } from "react";
import {
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Building2,
  Layers,
  SquareStack,
  Scan,
  ArrowUpDown,
  Footprints,
  PersonStanding,
  Eye,
  DoorOpen,
} from "lucide-react";
import type { Floor, BuildingView } from "@fp/types";
import { renderBuilding } from "./renderer";
import { tour } from "./tour";

const modes = [
  ["Building", Building2],
  ["Separated", Layers],
  ["Current floor", SquareStack],
] as const;
const directions = [
  ["w", "Forward", ArrowUp],
  ["a", "Left", ArrowLeft],
  ["s", "Backward", ArrowDown],
  ["d", "Right", ArrowRight],
] as const;

/** Orbit the whole building or explore it from eye level. */
export default function Scene({
  floor,
  view,
  setMode,
  floors,
  travel,
}: {
  floor: Floor;
  view: BuildingView;
  setMode: (mode: Exclude<BuildingView, "Walk">) => void;
  floors: Floor[];
  travel: (to: Floor) => void;
}) {
  const { t, label } = useLanguage();
  const [follow, setFollow] = useState(true);
  const [outside, setOutside] = useState(false);
  const [error, setError] = useState(false);
  const walk = view === "Walk";
  const isolated = view === "Current floor" ? floor : undefined;
  const controls = useRef<ReturnType<typeof tour>>(undefined);
  const fit = useRef<() => void>(undefined);
  const attach = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      try {
        const render = renderBuilding(
          node,
          isolated ? [isolated] : floors,
          view,
        );
        const navigation =
          view === "Walk" ? tour(render, setOutside) : undefined;
        controls.current = navigation;
        fit.current = render.fit;
        setError(false);
        return () => {
          navigation?.dispose();
          controls.current = undefined;
          fit.current = undefined;
          render.dispose();
        };
      } catch (e) {
        console.error(e);
        setError(true);
        return;
      }
    },
    [isolated, floors, view],
  );
  // External floor changes (menu, undo, redo) update the existing camera.
  useLayoutEffect(() => {
    controls.current?.sync(floor, travel);
    controls.current?.follow(follow);
  }, [floor, travel, view, follow]);
  return (
    <div ref={attach} className="scene">
      {!walk && !error && (
        <>
          {floors.length > 1 && (
            <div className="float buildingModes">
              {modes.map(([key, Icon]) => (
                <button
                  key={key}
                  title={t(key)}
                  aria-label={t(key)}
                  aria-pressed={view === key}
                  onClick={() => setMode(key)}
                >
                  <Icon />
                  <b>{t(key)}</b>
                </button>
              ))}
            </div>
          )}
          <button
            className="float fitBuilding"
            title={t("Fit building")}
            onClick={() => fit.current?.()}
          >
            <Scan />
          </button>
        </>
      )}
      {walk && !error && (
        <>
          {!outside && (
            <div className="float walkView" role="group" aria-label={t("Walk")}>
              <button
                aria-pressed={follow}
                title={t("Third person")}
                onClick={() => setFollow(true)}
              >
                <PersonStanding />
              </button>
              <button
                aria-pressed={!follow}
                title={t("First person")}
                onClick={() => setFollow(false)}
              >
                <Eye />
              </button>
            </div>
          )}
          <button
            className="float sideView"
            onClick={() => controls.current?.changeSide(!outside)}
          >
            <DoorOpen />
            {t(outside ? "Go inside" : "Go outside")}
          </button>
          <div className="journeys">
            {floor.items
              .filter((i) => i.stops?.includes(floor.id))
              .flatMap((i) =>
                floors
                  .filter((g) => g !== floor && i.stops?.includes(g.id))
                  .map((g) => (
                    <button
                      className="float"
                      key={i.id + g.id}
                      onClick={() => controls.current?.ride(i, g)}
                    >
                      {i.kind === "Stairs" ? <Footprints /> : <ArrowUpDown />}
                      {t(i.kind)} → {label(g.name)}
                    </button>
                  )),
              )}
          </div>
          <div className="walkKeys">
            {directions.map(([key, name, Icon]) => (
              <button
                key={key}
                className="float"
                title={t(name)}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  controls.current?.press(key, true);
                }}
                onLostPointerCapture={() => controls.current?.press(key, false)}
                onClick={(e) => {
                  if (!e.detail) {
                    controls.current?.press(key, true);
                    controls.current?.press(key, false);
                  }
                }}
              >
                <Icon />
              </button>
            ))}
          </div>
        </>
      )}
      <span>
        {t(
          error
            ? "WebGL is unavailable on this device. Switch to 2D."
            : walk
              ? window.matchMedia("(pointer: coarse)").matches
                ? "Drag to turn · Hold arrows to walk"
                : "Drag to turn · WASD to walk · Q / E to turn"
              : "Drag to orbit · Scroll to zoom",
        )}
      </span>
    </div>
  );
}
