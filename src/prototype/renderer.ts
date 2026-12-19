import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { BuildingView, Floor, Piece } from "@fp/types";
import { walker } from "./walker";
import { pieces } from "./pieces";
import { building } from "./building";

function geometry(p: Piece) {
  const shape =
    p.shape === "ball"
      ? new T.SphereGeometry(0.5, 12, 8)
      : p.shape === "cylinder"
        ? new T.CylinderGeometry(0.5, 0.5, 1, 20)
        : p.radius
          ? new RoundedBoxGeometry(p.w, p.d, p.h, 1, p.radius)
          : new T.BoxGeometry(p.w, p.d, p.h);
  const geo = shape.index ? shape.toNonIndexed() : shape;
  if (geo !== shape) shape.dispose();
  if (p.shape !== "box") geo.scale(p.w, p.d, p.h);
  geo.rotateY((-p.angle * Math.PI) / 180);
  geo.translate(p.x, p.z, p.y);
  const colors = new Float32Array(geo.getAttribute("position").count * 3);
  const color = new T.Color(p.color);
  for (let j = 0; j < colors.length; j += 3) color.toArray(colors, j);
  geo.setAttribute("color", new T.BufferAttribute(colors, 3));
  return geo;
}

/** Build one WebGL scene. Batch stationary geometry by level and material
 * so orbiting a multi-level house doesn't need a draw call per component.
 */
export function renderBuilding(
  node: HTMLDivElement,
  floors: Floor[],
  view: BuildingView,
) {
  const walk = view === "Walk";
  const renderer = new T.WebGLRenderer({ antialias: true });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(walk ? 68 : 33, 1, 1, 30000);
  scene.background = new T.Color(walk ? "#dbeced" : "#eeeae2");
  // Switch between the enclosed building and the active floor cutaway
  // without replacing the camera, WebGL context or the walker.
  const enclosed = new T.Group(),
    cutaway = new T.Group();
  scene.add(enclosed, cutaway);
  const figure = walk ? walker() : undefined;
  const levels = building(floors, view);
  const platforms = new Map<
    string,
    { mesh: T.Mesh; min: number; max: number }
  >();
  const solid = new T.MeshStandardMaterial({ vertexColors: true });
  const glass = new T.MeshStandardMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.31,
    depthWrite: false,
    roughness: 0.12,
  });
  function batch(
    pieces: Piece[],
    material: T.Material,
    elevation: number,
    parent = enclosed,
  ) {
    if (!pieces.length) return;
    const source = pieces.map(geometry);
    const geo = mergeGeometries(source);
    source.forEach((g) => g.dispose());
    const mesh = new T.Mesh(geo, material);
    mesh.position.y = elevation;
    mesh.castShadow = mesh.receiveShadow = material === solid;
    parent.add(mesh);
    return mesh;
  }
  for (const { parts, elevation, floor } of levels) {
    batch(
      parts.filter((p) => !p.glass && !p.liftId),
      solid,
      elevation,
    );
    batch(
      parts.filter((p) => p.glass),
      glass,
      elevation,
    );
    for (const p of parts)
      if (p.liftId) {
        const mesh = batch([p], solid, elevation);
        const last = floor.items.find((i) => i.id === p.liftId)?.stops?.at(-1);
        if (mesh)
          platforms.set(p.liftId, {
            mesh,
            min: elevation,
            max:
              levels.find((l) => l.floor.id === last)?.elevation ?? elevation,
          });
      }
  }
  const box = new T.Box3().setFromObject(scene);
  if (box.isEmpty())
    box.set(new T.Vector3(-250, 0, -250), new T.Vector3(250, 270, 250));
  const center = box.getCenter(new T.Vector3());
  const r = Math.max(300, box.getSize(new T.Vector3()).length() * 0.65);
  camera.far = Math.max(30000, r * 24);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const sun = new T.DirectionalLight(0xfff2dd, 2.25);
  sun.position
    .copy(center)
    .add(new T.Vector3(-0.7, 1.9, -0.92).multiplyScalar(r));
  sun.target.position.copy(center);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -r,
    right: r,
    top: r,
    bottom: -r,
    near: 1,
    far: 5 * r,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 1;
  scene.add(
    sun,
    sun.target,
    new T.HemisphereLight(0xffffff, 0xdacabe, walk ? 2.65 : 2.1),
  );
  if (view !== "Separated") {
    const ground = new T.Mesh(
      new T.PlaneGeometry(r * 24, r * 24),
      walk
        ? new T.MeshStandardMaterial({ color: 0xb3bba1 })
        : new T.ShadowMaterial({ opacity: 0.13 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(center.x, box.min.y - 1, center.z);
    ground.receiveShadow = true;
    scene.add(ground);
  }
  node.appendChild(renderer.domElement);
  if (figure) scene.add(figure.root);
  let active: Floor | undefined;
  function follow(floor: Floor | undefined, elevation = 0) {
    if (!figure || floor === active) return;
    active = floor;
    figure.root.visible = !!floor;
    enclosed.visible = !floor;
    cutaway.visible = !!floor;
    for (const obj of cutaway.children)
      if (obj instanceof T.Mesh) obj.geometry.dispose();
    cutaway.clear();
    if (floor) batch(pieces(floor, false), solid, elevation, cutaway);
    renderer.shadowMap.needsUpdate = true;
  }
  const controls = walk
    ? undefined
    : new OrbitControls(camera, renderer.domElement);
  const draw = () => renderer.render(scene, camera);
  function fit() {
    if (!controls) return;
    controls.target.copy(center);
    controls.maxPolarAngle = 1.54;
    const direction = new T.Vector3(
      0.54,
      view === "Separated" ? 0.67 : view === "Building" ? 0.63 : 1.16,
      view === "Building" ? -1 : 1,
    ).normalize();
    camera.position.copy(center).add(direction);
    camera.lookAt(center);
    const inverse = camera.quaternion.clone().invert();
    const slope = Math.tan((camera.fov * Math.PI) / 360);
    // Fit all eight corners for both narrow and landscape viewports.
    let distance = 1;
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) {
          const v = new T.Vector3(x, y, z).sub(center).applyQuaternion(inverse);
          distance = Math.max(
            distance,
            v.z +
              Math.max(
                (Math.abs(v.x) * 1.12) / camera.aspect,
                Math.abs(v.y) * 1.36,
              ) /
                slope,
          );
        }
    camera.position.copy(center).addScaledVector(direction, distance);
    controls.update();
  }
  const observer = new ResizeObserver(() => {
    const w = node.clientWidth,
      h = node.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    fit();
    draw();
  });
  observer.observe(node);
  controls?.addEventListener("change", draw);
  return {
    follow,
    figure,
    canvas: renderer.domElement,
    camera,
    levels,
    draw,
    fit,
    outside() {
      const size = box.getSize(new T.Vector3());
      const slope = Math.tan((camera.fov * Math.PI) / 360);
      const distance =
        (Math.max(size.x / camera.aspect, size.y) * 0.69) / slope +
        size.z * 0.55;
      camera.position.set(center.x + distance * 0.32, 157, center.z - distance);
      camera.lookAt(center);
      draw();
    },
    platform(height: number, id?: string) {
      for (const [key, p] of platforms)
        if (!id || key === id)
          p.mesh.position.y = T.MathUtils.clamp(height, p.min, p.max);
    },
    dispose() {
      observer.disconnect();
      controls?.dispose();
      scene.traverse((o) => {
        if (o instanceof T.Mesh) {
          o.geometry.dispose();
          if (o.material !== solid && o.material !== glass)
            o.material.dispose();
        }
      });
      solid.dispose();
      glass.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
