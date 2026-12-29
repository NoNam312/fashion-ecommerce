import {
  BufferGeometry,
  CatmullRomCurve3,
  Float32BufferAttribute,
  Group,
  MeshStandardMaterial,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from "three";
import { BONE_NAMES, createBones, jointAt, mirrorName, type Region } from "./skeleton";

/**
 * Development stand-in for the avatar, built in code on the real skeleton.
 * It is not the character design. Phase 0, Part 6 replaces it with a modelled GLB.
 */

export type BodyPart = Region | "head" | "hands";

/** One cross-section: where it sits along the shape, its two radii, and an optional centre offset. */
type Ring = { t: number; ru: number; rv: number; centre?: [x: number, y: number, z: number] };
/** The bone takes over from the previous one around `from`, blended across `blend` on each side. */
type Influence = { bone: string; from: number; blend: number };

type Loft = {
  origin: Vector3;
  direction: Vector3;
  /** Direction of the second radius. The first is at right angles to it. */
  up: Vector3;
  rings: Ring[];
  influences: Influence[];
  /** Which body part each stretch of the shape belongs to, ordered by `until`. */
  parts: { part: BodyPart; until: number }[];
};

const SIDES = 28;
const STEPS = 4;
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

const shoulder = new Vector3(...jointAt("upper_arm_l"));
const armDirection = new Vector3(...jointAt("hand_l")).sub(shoulder).normalize();
const along = (name: string) => new Vector3(...jointAt(name)).sub(shoulder).dot(armDirection);

const TORSO: Loft = {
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
    { t: 1.43, ru: 0.176, rv: 0.09 },
    { t: 1.47, ru: 0.105, rv: 0.068 },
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

const HEAD: Loft = {
  origin: new Vector3(),
  direction: Y,
  up: Z,
  rings: [
    { t: 1.553, ru: 0.02, rv: 0.024, centre: [0, 0, 0.012] },
    { t: 1.562, ru: 0.044, rv: 0.052, centre: [0, 0, 0.012] },
    { t: 1.6, ru: 0.066, rv: 0.082, centre: [0, 0, 0.01] },
    { t: 1.655, ru: 0.077, rv: 0.097, centre: [0, 0, 0.006] },
    { t: 1.71, ru: 0.078, rv: 0.099 },
    { t: 1.755, ru: 0.062, rv: 0.08 },
    { t: 1.778, ru: 0.034, rv: 0.044 },
    { t: 1.783, ru: 0.008, rv: 0.01 },
  ],
  influences: [{ bone: "head", from: 0, blend: 0 }],
  parts: [{ part: "head", until: Infinity }],
};

const ARM: Loft = {
  origin: shoulder,
  direction: armDirection,
  up: Z,
  rings: [
    { t: -0.045, ru: 0.012, rv: 0.012 },
    { t: -0.036, ru: 0.034, rv: 0.036 },
    { t: -0.01, ru: 0.05, rv: 0.056 },
    { t: 0.05, ru: 0.051, rv: 0.057 },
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

const THUMB: Loft = {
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
const LEG: Loft = {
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

const FOOT: Loft = {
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

function smoothstep(value: number, from: number, to: number) {
  if (from === to) return value >= to ? 1 : 0;
  const x = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return x * x * (3 - 2 * x);
}

/** The two bones that move a point at `t`, with weights that add up to 1. */
function weightsAt(t: number, influences: Influence[]) {
  let current = influences[0]!;
  let previous = current;
  let weight = 1;
  for (const next of influences.slice(1)) {
    const amount = smoothstep(t, next.from - next.blend, next.from + next.blend);
    if (amount === 0) break;
    previous = current;
    current = next;
    weight = amount;
  }
  return { bones: [current.bone, previous.bone] as const, weights: [weight, 1 - weight] as const };
}

/** Adds in-between rings so silhouettes are smooth. */
function refine(rings: Ring[]): Ring[] {
  const size = new CatmullRomCurve3(rings.map((r) => new Vector3(r.t, r.ru, r.rv)), false, "catmullrom", 0.5);
  const centre = new CatmullRomCurve3(rings.map((r) => new Vector3(...(r.centre ?? [0, 0, 0]))), false, "catmullrom", 0.5);
  const count = (rings.length - 1) * STEPS;
  return Array.from({ length: count + 1 }, (_, i) => {
    const s = size.getPoint(i / count);
    const c = centre.getPoint(i / count);
    return { t: s.x, ru: Math.max(s.y, 0.001), rv: Math.max(s.z, 0.001), centre: [c.x, c.y, c.z] };
  });
}

function buildLoft(loft: Loft, mirrored: boolean): { part: BodyPart; geometry: BufferGeometry }[] {
  const rings = refine(loft.rings);
  const across = loft.up.clone().cross(loft.direction).normalize();
  const flip = mirrored ? -1 : 1;
  const positions: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];

  const addVertex = (point: Vector3, t: number) => {
    const { bones, weights } = weightsAt(t, loft.influences);
    positions.push(point.x * flip, point.y, point.z);
    const [a, b] = bones.map((name) => BONE_NAMES.indexOf(mirrored ? mirrorName(name) : name));
    skinIndices.push(a!, b!, 0, 0);
    skinWeights.push(weights[0], weights[1], 0, 0);
  };

  const centres = rings.map((ring) =>
    loft.origin.clone().addScaledVector(loft.direction, ring.t).add(new Vector3(...ring.centre!)),
  );
  rings.forEach((ring, i) => {
    for (let side = 0; side < SIDES; side++) {
      const angle = (side / SIDES) * Math.PI * 2;
      const point = centres[i]!
        .clone()
        .addScaledVector(across, Math.cos(angle) * ring.ru)
        .addScaledVector(loft.up, Math.sin(angle) * ring.rv);
      addVertex(point, ring.t);
    }
  });
  const startCap = positions.length / 3;
  addVertex(centres[0]!, rings[0]!.t);
  const endCap = startCap + 1;
  addVertex(centres.at(-1)!, rings.at(-1)!.t);

  const byPart = new Map<BodyPart, number[]>();
  const addTriangle = (t: number, a: number, b: number, c: number) => {
    const { part } = loft.parts.find((p) => t < p.until)!;
    if (!byPart.has(part)) byPart.set(part, []);
    byPart.get(part)!.push(a, ...(mirrored ? [c, b] : [b, c]));
  };
  for (let side = 0; side < SIDES; side++) {
    const next = (side + 1) % SIDES;
    addTriangle(rings[0]!.t, startCap, next, side);
    for (let i = 0; i < rings.length - 1; i++) {
      const [a, b] = [i * SIDES + side, i * SIDES + next];
      const [c, d] = [a + SIDES, b + SIDES];
      const middle = (rings[i]!.t + rings[i + 1]!.t) / 2;
      addTriangle(middle, a, b, c);
      addTriangle(middle, b, d, c);
    }
    const last = (rings.length - 1) * SIDES;
    addTriangle(rings.at(-1)!.t, endCap, last + side, last + next);
  }

  // Work out normals on the whole shape, then split it, so no seam shows between parts.
  const whole = new BufferGeometry();
  whole.setAttribute("position", new Float32BufferAttribute(positions, 3));
  whole.setAttribute("skinIndex", new Uint16BufferAttribute(skinIndices, 4));
  whole.setAttribute("skinWeight", new Float32BufferAttribute(skinWeights, 4));
  whole.setIndex([...byPart.values()].flat());
  whole.computeVertexNormals();

  return [...byPart].map(([part, indices]) => {
    const geometry = new BufferGeometry();
    for (const [name, attribute] of Object.entries(whole.attributes)) geometry.setAttribute(name, attribute);
    geometry.setIndex(indices);
    return { part, geometry };
  });
}

/** Lowers the arms from the A-pose and softens the joints. Part 3 replaces this with the idle. */
function relax(bone: (name: string) => { rotation: { set(x: number, y: number, z: number): void } }) {
  bone("upper_arm_l").rotation.set(0.04, 0, -0.58);
  bone("upper_arm_r").rotation.set(-0.03, 0, 0.6);
  bone("forearm_l").rotation.set(-0.22, 0, -0.06);
  bone("forearm_r").rotation.set(-0.28, 0, 0.06);
  bone("fingers_l").rotation.set(0, 0, -0.18);
  bone("fingers_r").rotation.set(0, 0, 0.18);
}

export function createStandIn() {
  const bones = createBones();
  const group = new Group();
  group.name = "avatar";
  group.add(bones.get("root")!);
  group.updateMatrixWorld(true);

  const skeleton = new Skeleton([...bones.values()]);
  const material = new MeshStandardMaterial({ color: "#d3d5d8", roughness: 0.48, metalness: 0.05 });

  const shapes = [
    ...[TORSO, HEAD].flatMap((loft) => buildLoft(loft, false)),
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

  relax((name) => bones.get(name)!);

  return {
    group,
    bones,
    skeleton,
    meshes,
    dispose() {
      meshes.forEach((mesh) => mesh.geometry.dispose());
      material.dispose();
      skeleton.dispose();
    },
  };
}
