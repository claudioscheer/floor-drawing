import { useLanguage } from "./language";
import { useCallback, useState } from "react";
import type { Floor } from "@fp/types";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { pieces } from "./pieces";
import { bounds } from "./plan";
/** Orbit the furnished story or explore from eye level. */
export default function Scene({
  floor,
  walk,
}: {
  floor: Floor;
  walk: boolean;
}) {
  const { t } = useLanguage();
  const [error, E] = useState(false);
  const attach = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      let renderer: T.WebGLRenderer;
      try {
        renderer = new T.WebGLRenderer({ antialias: true });
      } catch {
        E(true);
        return;
      }
      const scene = new T.Scene(),
        camera = new T.PerspectiveCamera(walk ? 68 : 33, 1, 1, 30000);
      scene.background = new T.Color(walk ? "#dbeced" : "#eeeae2");
      node.appendChild(renderer.domElement);
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFShadowMap;
      const env = new T.HemisphereLight(0xffffff, 0xdacabe, 2.1);
      scene.add(env);
      const b = bounds(floor),
        x = b.x + b.w / 2,
        z = b.y + b.h / 2,
        r = Math.max(b.w, b.h);
      const sun = new T.DirectionalLight(0xfff2dd, 2.4);
      sun.position.set(x - 500, 1450, z + 600);
      sun.target.position.set(x, 0, z);
      sun.castShadow = true;
      Object.assign(sun.shadow.camera, {
        left: -r,
        right: r,
        top: r,
        bottom: -r,
        near: 1,
        far: 5000,
      });
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.normalBias = 1;
      scene.add(sun, sun.target);
      for (const p of pieces(floor, walk)) {
        const geo =
          p.shape === "ball"
            ? new T.SphereGeometry(0.5, 12, 8)
            : p.shape === "cylinder"
              ? new T.CylinderGeometry(0.5, 0.5, 1, 20)
              : new RoundedBoxGeometry(p.w, p.d, p.h, 1, p.radius);
        const mesh = new T.Mesh(
          geo,
          new T.MeshStandardMaterial({ color: p.color }),
        );
        if (p.shape !== "box") mesh.scale.set(p.w, p.d, p.h);
        mesh.rotation.y = (-p.angle * Math.PI) / 180;
        mesh.position.set(p.x, p.z, p.y);
        mesh.castShadow = mesh.receiveShadow = true;
        scene.add(mesh);
      }
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(x, 0, z);
      controls.maxPolarAngle = 1.54;
      controls.enabled = !walk;
      const room = floor.rooms[0];
      camera.position.set(
        (room?.x ?? 0) + (room?.w ?? 0) * 0.5,
        157,
        (room?.y ?? 0) + (room?.h ?? 0) * 0.83,
      );
      camera.rotation.order = "YXZ";
      camera.rotation.x = -0.25;
      const draw = () => renderer.render(scene, camera);
      const observer = new ResizeObserver(() => {
        const w = node.clientWidth,
          h = node.clientHeight;
        if (!w || !h) return;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        if (!walk) {
          const distance =
            Math.max((b.w + 0.33 * b.h) / camera.aspect, b.h + 0.38 * b.w) *
            1.95;
          camera.position.set(
            x + distance * 0.35,
            distance * 0.72,
            z + distance * 0.64,
          );
          controls.update();
        }
        draw();
      });
      observer.observe(node);
      controls.addEventListener("change", draw);
      const move = (e: PointerEvent) => {
        if (walk && e.buttons) {
          camera.rotation.y -= e.movementX * 0.005;
          camera.rotation.x = T.MathUtils.clamp(
            camera.rotation.x - e.movementY * 0.005,
            -1.4,
            1.4,
          );
          draw();
        }
      };
      const key = (e: KeyboardEvent) => {
        if (!walk || e.target instanceof HTMLInputElement) return;
        const dir = e.key.toLowerCase();
        if (["w", "arrowup", "s", "arrowdown"].includes(dir))
          camera.translateZ(["w", "arrowup"].includes(dir) ? -22 : 22);
        if (["a", "arrowleft", "d", "arrowright"].includes(dir))
          camera.translateX(["a", "arrowleft"].includes(dir) ? -22 : 22);
        camera.position.y = 157;
        draw();
      };
      window.addEventListener("keydown", key);
      node.addEventListener("pointermove", move);
      return () => {
        window.removeEventListener("keydown", key);
        node.removeEventListener("pointermove", move);
        observer.disconnect();
        controls.dispose();
        scene.traverse((o) => {
          if (o instanceof T.Mesh) {
            o.geometry.dispose();
            o.material.dispose();
          }
        });
        sun.shadow.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    },
    [floor, walk],
  );
  return (
    <div ref={attach} className="scene">
      <span>
        {t(
          error
            ? "WebGL is unavailable on this device. Switch to 2D."
            : walk
              ? "Drag to look around · WASD or arrow keys to move"
              : "Drag to orbit · Scroll to zoom",
        )}
      </span>
    </div>
  );
}
