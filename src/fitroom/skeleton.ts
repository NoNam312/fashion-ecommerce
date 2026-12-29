import { Bone } from "three";

type Vec3 = readonly [x: number, y: number, z: number];
type Joint = { name: string; parent: string | null; at: Vec3 };

/**
 * The skeleton every avatar and garment shares. See docs/skeleton.md.
 * Metres, Y up, facing +Z, so the character's left is +X. Rest pose is an A-pose.
 */
const CENTRE: Joint[] = [
  { name: "root", parent: null, at: [0, 0, 0] },
  { name: "hips", parent: "root", at: [0, 0.96, 0] },
  { name: "spine", parent: "hips", at: [0, 1.08, 0] },
  { name: "chest", parent: "spine", at: [0, 1.24, 0] },
  { name: "neck", parent: "chest", at: [0, 1.49, 0] },
  { name: "head", parent: "neck", at: [0, 1.585, 0] },
];

const LEFT: Joint[] = [
  { name: "shoulder_l", parent: "chest", at: [0.03, 1.44, 0] },
  { name: "upper_arm_l", parent: "shoulder_l", at: [0.166, 1.394, 0] },
  { name: "forearm_l", parent: "upper_arm_l", at: [0.364, 1.196, 0] },
  { name: "hand_l", parent: "forearm_l", at: [0.541, 1.019, 0] },
  { name: "fingers_l", parent: "hand_l", at: [0.605, 0.955, 0] },
  { name: "thumb_l", parent: "hand_l", at: [0.562, 0.998, 0.03] },
  { name: "thigh_l", parent: "hips", at: [0.095, 0.92, 0] },
  { name: "calf_l", parent: "thigh_l", at: [0.103, 0.5, 0] },
  { name: "foot_l", parent: "calf_l", at: [0.11, 0.085, 0] },
  { name: "toes_l", parent: "foot_l", at: [0.11, 0.025, 0.1] },
];

export const mirrorName = (name: string) => name.replace(/_l$/, "_r");

const RIGHT: Joint[] = LEFT.map(({ name, parent, at: [x, y, z] }) => ({
  name: mirrorName(name),
  parent: parent && mirrorName(parent),
  at: [-x, y, z],
}));

/** Parents always come before their children. */
export const JOINTS: readonly Joint[] = [...CENTRE, ...LEFT, ...RIGHT];

export const BONE_NAMES = JOINTS.map((joint) => joint.name);

/** Body mesh parts a garment can hide. Head and hands are never hidden. */
export const REGIONS = [
  "torso",
  "upper_arms",
  "forearms",
  "hips",
  "thighs",
  "calves",
  "feet",
] as const;

export type Region = (typeof REGIONS)[number];

export function jointAt(name: string): Vec3 {
  const joint = JOINTS.find((j) => j.name === name);
  if (!joint) throw new Error(`Unknown joint: ${name}`);
  return joint.at;
}

/** Fresh bones in the rest pose, keyed by name. */
export function createBones(): Map<string, Bone> {
  const bones = new Map<string, Bone>();
  for (const { name, parent, at } of JOINTS) {
    const bone = new Bone();
    bone.name = name;
    const from: Vec3 = parent ? jointAt(parent) : [0, 0, 0];
    bone.position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
    if (parent) bones.get(parent)!.add(bone);
    bones.set(name, bone);
  }
  return bones;
}
