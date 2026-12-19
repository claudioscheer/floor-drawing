import * as T from "three";

/** A walking figure in cm, animated from distance travelled. Faces local -Z. */
export function walker() {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const skin = 0xba7955,
    hair = 0x31282a,
    shirt = 0x146758,
    denim = 0x263b51,
    shoe = 0xfdf8eb;
  function oval(
    parent: T.Group,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
  ) {
    const mesh = new T.Mesh(
      new T.SphereGeometry(0.5, 18, 12),
      new T.MeshStandardMaterial({ color, roughness: 0.86 }),
    );
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  function joint(parent: T.Group, x: number, y: number) {
    const node = new T.Group();
    node.position.set(x, y, 0);
    parent.add(node);
    return node;
  }
  oval(body, 0, 86, 0, 33, 26, 25, denim);
  oval(body, 0, 111, 0, 41, 61, 28, shirt);
  oval(body, 0, 130, 0, 44, 23, 26, shirt);
  oval(body, 0, 141, 0, 16, 20, 16, skin);
  oval(body, 0, 157, -1, 29, 34, 31, skin);
  oval(body, 0, 164, 1, 32, 25, 34, hair);
  oval(body, 0, 156, 8, 31, 26, 22, hair);
  oval(body, 0, 169, 1, 33, 16, 36, 0xc86134);
  oval(body, 0, 164, -13, 31, 4, 24, 0xb9512f);
  oval(body, 0, 135, 0, 31, 10, 30, 0x208275);
  const limbs = [-1, 1].map((side) => {
    oval(body, side * 14, 155, -1, 5, 9, 6, skin);
    oval(body, side * 6, 155, -15, 2.4, 3, 2, hair);
    const shoulder = joint(body, side * 19, 129);
    oval(shoulder, 0, -13, 0, 14, 38, 15, shirt);
    const elbow = joint(shoulder, 0, -27);
    oval(elbow, 0, -11, 0, 11, 29, 12, skin);
    oval(elbow, 0, -25, 0, 10, 15, 11, skin);
    const hip = joint(body, side * 8.6, 85);
    oval(hip, 0, -19, 0, 17, 48, 20, denim);
    const knee = joint(hip, 0, -38);
    oval(knee, 0, -19, 0, 13, 46, 16, denim);
    oval(knee, 0, -41, -5, 15, 13, 26, shoe);
    return { hip, knee, shoulder, elbow, side };
  });
  const shade = oval(root, 0, 1, 0, 56, 1, 34, 0x25211c);
  shade.material.transparent = true;
  shade.material.opacity = 0.2;
  root.visible = false;
  return {
    root,
    pose(phase: number, moving: boolean) {
      body.position.y = moving ? Math.abs(Math.sin(phase)) * 2 : 0;
      for (const limb of limbs) {
        const stride = moving ? Math.sin(phase) * limb.side : 0;
        const bend = moving
          ? Math.max(0, Math.cos(phase) * limb.side) * 0.65
          : 0;
        limb.hip.rotation.x = stride * 0.48 + bend * 0.5;
        limb.knee.rotation.x = -bend;
        limb.shoulder.rotation.x = -stride * 0.39 - 0.12;
        limb.elbow.rotation.x = 0.24 + Math.abs(stride) * 0.32;
      }
    },
  };
}
