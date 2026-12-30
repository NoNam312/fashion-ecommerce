import {
  BufferAttribute,
  BufferGeometry,
  Group,
  MathUtils,
  MeshStandardMaterial,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from "three";
import { DEFAULT_FINISH, createHelmet, type Finish } from "./helmet";
import { buildLoft, type Loft } from "./loft";
import { createBones, jointAt, type Region } from "./skeleton";

/**
 * Development stand-in for the avatar, built in code on the real skeleton.
 * The body is not the final design. Phase 0, Part 6 replaces it with a modelled GLB.
 */

export type BodyPart = Region | "head" | "hands";

const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

const shoulder = new Vector3(...jointAt("upper_arm_l"));
const armDirection = new Vector3(...jointAt("hand_l")).sub(shoulder).normalize();
const along = (name: string) => new Vector3(...jointAt(name)).sub(shoulder).dot(armDirection);

const TORSO: Loft<BodyPart> = {
  origin: new Vector3(),
  direction: Y,
  up: Z,
  rings: [
    { t: 0.862, ru: 0.03, rv: 0.02 },
    { t: 0.872, ru: 0.1, rv: 0.065 },
    { t: 0.91, ru: 0.158, rv: 0.1 },
    { t: 0.97, ru: 0.17, rv: 0.112 },
    { t: 1.05, ru: 0.15, rv: 0.1 },
    { t: 1.13, ru: 0.134, rv: 0.09 },
    { t: 1.22, ru: 0.142, rv: 0.098 },
    { t: 1.32, ru: 0.166, rv: 0.112 },
    { t: 1.38, ru: 0.184, rv: 0.107 },
    { t: 1.43, ru: 0.18, rv: 0.088 },
    { t: 1.468, ru: 0.118, rv: 0.066 },
    { t: 1.51, ru: 0.054, rv: 0.055 },
    { t: 1.6, ru: 0.05, rv: 0.052 },
  ],
  influences: [
    { bone: "hips", from: 0, blend: 0 },
    { bone: "spine", from: 1.08, blend: 0.06 },
    { bone: "chest", from: 1.24, blend: 0.06 },
    { bone: "neck", from: 1.49, blend: 0.03 },
    { bone: "head", from: 1.585, blend: 0.02 },
  ],
  parts: [
    { part: "hips", until: 1.06 },
    { part: "torso", until: 1.475 },
    { part: "head", until: Infinity },
  ],
};

const ARM: Loft<BodyPart> = {
  origin: shoulder,
  direction: armDirection,
  up: Z,
  rings: [
    { t: -0.045, ru: 0.01, rv: 0.012 },
    { t: -0.036, ru: 0.026, rv: 0.034 },
    { t: -0.01, ru: 0.042, rv: 0.053 },
    { t: 0.05, ru: 0.048, rv: 0.056 },
    { t: 0.15, ru: 0.044, rv: 0.048 },
    { t: 0.25, ru: 0.037, rv: 0.04 },
    { t: 0.33, ru: 0.038, rv: 0.041 },
    { t: 0.43, ru: 0.031, rv: 0.034 },
    { t: 0.52, ru: 0.022, rv: 0.026 },
    { t: 0.56, ru: 0.019, rv: 0.036 },
    { t: 0.6, ru: 0.017, rv: 0.042 },
    { t: 0.65, ru: 0.015, rv: 0.039 },
    { t: 0.7, ru: 0.011, rv: 0.029 },
    { t: 0.722, ru: 0.004, rv: 0.012 },
  ],
  influences: [
    { bone: "upper_arm_l", from: 0, blend: 0 },
    { bone: "forearm_l", from: along("forearm_l"), blend: 0.04 },
    { bone: "hand_l", from: along("hand_l"), blend: 0.02 },
    { bone: "fingers_l", from: along("fingers_l"), blend: 0.02 },
  ],
  parts: [
    { part: "upper_arms", until: along("forearm_l") },
    { part: "forearms", until: along("hand_l") },
    { part: "hands", until: Infinity },
  ],
};

const THUMB: Loft<BodyPart> = {
  origin: new Vector3(...jointAt("thumb_l")),
  direction: armDirection.clone().addScaledVector(Z, 0.55).normalize(),
  up: Z.clone().addScaledVector(armDirection, -0.55).normalize(),
  rings: [
    { t: -0.02, ru: 0.004, rv: 0.004 },
    { t: -0.01, ru: 0.012, rv: 0.013 },
    { t: 0.025, ru: 0.012, rv: 0.013 },
    { t: 0.055, ru: 0.009, rv: 0.01 },
    { t: 0.066, ru: 0.003, rv: 0.003 },
  ],
  influences: [{ bone: "thumb_l", from: 0, blend: 0 }],
  parts: [{ part: "hands", until: Infinity }],
};

/** Runs downwards from the hip, so `t` is the distance below `origin`. */
const LEG: Loft<BodyPart> = {
  origin: new Vector3(0, 0.96, 0),
  direction: Y.clone().negate(),
  up: Z,
  rings: [
    { t: 0, ru: 0.02, rv: 0.02, centre: [0.09, 0, 0] },
    { t: 0.02, ru: 0.06, rv: 0.066, centre: [0.092, 0, 0] },
    { t: 0.08, ru: 0.084, rv: 0.096, centre: [0.094, 0, 0] },
    { t: 0.18, ru: 0.082, rv: 0.092, centre: [0.096, 0, 0] },
    { t: 0.32, ru: 0.067, rv: 0.075, centre: [0.099, 0, 0.002] },
    { t: 0.44, ru: 0.054, rv: 0.06, centre: [0.102, 0, 0.003] },
    { t: 0.5, ru: 0.052, rv: 0.058, centre: [0.104, 0, 0] },
    { t: 0.6, ru: 0.053, rv: 0.061, centre: [0.106, 0, -0.008] },
    { t: 0.72, ru: 0.043, rv: 0.049, centre: [0.108, 0, -0.008] },
    { t: 0.84, ru: 0.033, rv: 0.037, centre: [0.11, 0, -0.004] },
    { t: 0.9, ru: 0.033, rv: 0.04, centre: [0.11, 0, 0] },
    { t: 0.925, ru: 0.02, rv: 0.025, centre: [0.11, 0, 0] },
  ],
  influences: [
    { bone: "thigh_l", from: 0, blend: 0 },
    { bone: "calf_l", from: 0.46, blend: 0.05 },
    { bone: "foot_l", from: 0.875, blend: 0.02 },
  ],
  parts: [
    { part: "thighs", until: 0.46 },
    { part: "calves", until: Infinity },
  ],
};

const FOOT: Loft<BodyPart> = {
  origin: new Vector3(jointAt("foot_l")[0], 0, 0),
  direction: Z,
  up: Y,
  rings: [
    { t: -0.077, ru: 0.01, rv: 0.014, centre: [0, 0.042, 0] },
    { t: -0.068, ru: 0.027, rv: 0.034, centre: [0, 0.042, 0] },
    { t: -0.03, ru: 0.036, rv: 0.048, centre: [0, 0.048, 0] },
    { t: 0.03, ru: 0.039, rv: 0.044, centre: [0, 0.044, 0] },
    { t: 0.09, ru: 0.045, rv: 0.031, centre: [0, 0.031, 0] },
    { t: 0.14, ru: 0.043, rv: 0.023, centre: [0, 0.023, 0] },
    { t: 0.175, ru: 0.028, rv: 0.016, centre: [0, 0.018, 0] },
    { t: 0.187, ru: 0.008, rv: 0.006, centre: [0, 0.016, 0] },
  ],
  influences: [
    { bone: "foot_l", from: 0, blend: 0 },
    { bone: "toes_l", from: 0.1, blend: 0.02 },
  ],
  parts: [{ part: "feet", until: Infinity }],
};

/** How much thinner the arm gets under a short sleeve, and where: full near the shoulder, none by the elbow. */
const SLIM = { by: 0.35, from: 0.325, to: 0.235 };

/** The arms as they are under a short sleeve. The cloth hides the difference, and no movement can push them through it. */
function slimmed(full: BufferAttribute) {
  const slim = full.clone();
  const at = new Vector3();
  for (let i = 0; i < full.count; i++) {
    at.fromBufferAttribute(full, i);
    const side = Math.sign(at.x);
    at.setX(Math.abs(at.x)).sub(shoulder);
    const t = at.dot(armDirection);
    const middle = armDirection.clone().multiplyScalar(t);
    at.lerp(middle, SLIM.by * MathUtils.smoothstep(-t, -SLIM.from, -SLIM.to)).add(shoulder);
    slim.setXYZ(i, side * at.x, at.y, at.z);
  }
  return slim;
}

export function createStandIn(finish: Finish = DEFAULT_FINISH) {
  const bones = createBones();
  const group = new Group();
  group.name = "avatar";
  group.add(bones.get("root")!);
  group.updateMatrixWorld(true);

  const skeleton = new Skeleton([...bones.values()]);
  const material = new MeshStandardMaterial({ color: "#4c4e52", roughness: 0.55 });


  const shapes: { part: BodyPart; geometry: BufferGeometry }[] = [
    ...buildLoft(TORSO, false),
    ...[ARM, THUMB, LEG, FOOT].flatMap((loft) => [...buildLoft(loft, false), ...buildLoft(loft, true)]),
  ];
  const meshes = shapes.map(({ part, geometry }) => {
    const mesh = new SkinnedMesh(geometry, material);
    mesh.name = `body_${part}`;
    mesh.userData.part = part;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // Skinned bounds go stale and would make the mesh vanish at screen edges.
    mesh.frustumCulled = false;
    group.add(mesh);
    mesh.bind(skeleton, mesh.matrixWorld);
    return mesh;
  });

  const arms = meshes
    .filter((mesh) => ["upper_arms", "forearms"].includes(mesh.userData.part))
    .map(({ geometry }) => {
      const full = geometry.getAttribute("position") as BufferAttribute;
      return { geometry, full, slim: slimmed(full) };
    });

  // The helmet is rigid, so it simply rides on the head bone.
  const helmet = createHelmet(finish);
  const [headX, headY, headZ] = jointAt("head");
  helmet.group.position.set(-headX, 1.677 - headY, 0.008 - headZ);
  bones.get("head")!.add(helmet.group);

  return {
    group,
    helmet,
    /** Head and hands are always visible; anything else can be covered by a garment. */
    setHidden(regions: ReadonlySet<Region>, shortSleeves = false) {
      for (const { geometry, full, slim } of arms) geometry.setAttribute("position", shortSleeves ? slim : full);
      for (const mesh of meshes) mesh.visible = !(regions as ReadonlySet<BodyPart>).has(mesh.userData.part);
    },
    bones,
    skeleton,
    meshes,
    dispose() {
      meshes.forEach((mesh) => mesh.geometry.dispose());
      material.dispose();
      helmet.dispose();
      skeleton.dispose();
    },
  };
}
