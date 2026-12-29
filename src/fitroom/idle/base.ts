import {
  AnimationClip,
  Euler,
  InterpolateSmooth,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
  VectorKeyframeTrack,
} from "three";
// The extension lets Node run this file directly from scripts/.
import { BONE_NAMES, jointAt } from "../skeleton.ts";

/**
 * Layer 1, made in code for the stand-in: breathing, a slow weight shift and small hand movement.
 * Part 6 replaces this with a clip of the same name authored in Blender.
 */

export const IDLE_SECONDS = 9;
const BREATHS = 2;
const SAMPLES = 72;

type Rotation = readonly [x: number, y: number, z: number];

const at = (name: string) => new Vector3(...jointAt(name));
const turn = (rotation: Rotation) => new Quaternion().setFromEuler(new Euler(...rotation));

/** Solves hip and knee so the ankle stays exactly where it was: feet must not slide. */
function plantLeg(side: "l" | "r", hipsMove: Vector3, hipsTurn: Quaternion) {
  const hips = at("hips");
  const [thigh, calf, foot] = [at(`thigh_${side}`), at(`calf_${side}`), at(`foot_${side}`)];
  const upper = calf.clone().sub(thigh);
  const lower = foot.clone().sub(calf);
  const a = upper.length();
  const b = lower.length();

  const hip = thigh.clone().sub(hips).applyQuaternion(hipsTurn).add(hips).add(hipsMove);
  const toFoot = foot.clone().sub(hip);
  const reach = Math.min(toFoot.length(), (a + b) * 0.99999);
  toFoot.normalize();
  const forward = new Vector3(0, 0, 1).addScaledVector(toFoot, -toFoot.z).normalize();
  const along = (a * a - b * b + reach * reach) / (2 * reach);
  const out = Math.sqrt(Math.max(0, a * a - along * along));
  const knee = hip.clone().addScaledVector(toFoot, along).addScaledVector(forward, out);

  const thighWorld = new Quaternion().setFromUnitVectors(
    upper.clone().normalize(),
    knee.clone().sub(hip).normalize(),
  );
  const calfWorld = new Quaternion().setFromUnitVectors(
    lower.clone().normalize(),
    foot.clone().sub(knee).normalize(),
  );
  return {
    thigh: hipsTurn.clone().invert().multiply(thighWorld),
    calf: thighWorld.clone().invert().multiply(calfWorld),
    foot: calfWorld.clone().invert(),
  };
}

/** How full the lungs are, from 0 to 1, at a time in either idle clip. The power makes the breath out linger. */
export const breathAt = (seconds: number) =>
  Math.pow(0.5 + 0.5 * Math.sin(((seconds / IDLE_SECONDS) * BREATHS - 0.25) * Math.PI * 2), 1.3);

function poseAt(phase: number, still: boolean) {
  const wave = (cycles: number, delay = 0) => Math.sin((phase * cycles - delay) * Math.PI * 2);
  const breath = breathAt(phase * IDLE_SECONDS);
  const move = still ? 0 : 1;
  // Flattened peaks, so weight rests on each leg for a moment before moving on.
  const shift = (move * Math.tanh(1.6 * wave(1))) / Math.tanh(1.6);
  const lag = (delay: number) => move * wave(1, delay);

  const hipsMove = new Vector3(0.024 * shift, -0.009 - 0.003 * Math.abs(shift), 0.004 * lag(0.2));
  const hipsTurn = turn([0, 0.035 * lag(0.08), 0.032 * shift]);
  const left = plantLeg("l", hipsMove, hipsTurn);
  const right = plantLeg("r", hipsMove, hipsTurn);

  const rotations = new Map<string, Quaternion>([
    ["hips", hipsTurn],
    ["spine", turn([0.012 - 0.01 * breath, -0.02 * lag(0.1), -0.034 * shift])],
    ["chest", turn([0.015 - 0.032 * breath, -0.025 * lag(0.14), -0.016 * lag(0.06)])],
    ["neck", turn([0.02 + 0.016 * breath, 0, 0.012 * lag(0.1)])],
    ["head", turn([-0.01 + 0.014 * breath, 0.015 * lag(0.3), 0.014 * lag(0.16)])],
    ["shoulder_l", turn([0, 0, 0.055 * breath])],
    ["shoulder_r", turn([0, 0, -0.055 * breath])],
    ["upper_arm_l", turn([0.04 + 0.03 * lag(0.2), 0, -0.58 - 0.03 * breath + 0.02 * lag(0.12)])],
    ["upper_arm_r", turn([-0.03 - 0.03 * lag(0.24), 0, 0.6 + 0.03 * breath + 0.02 * lag(0.12)])],
    ["forearm_l", turn([-0.22 - 0.05 * lag(0.28), 0, -0.06])],
    ["forearm_r", turn([-0.28 + 0.05 * lag(0.33), 0, 0.06])],
    ["hand_l", turn([-0.04 * lag(0.36), 0, -0.05 + 0.04 * lag(0.4)])],
    ["hand_r", turn([0.04 * lag(0.42), 0, 0.05 + 0.04 * lag(0.45)])],
    ["fingers_l", turn([0, 0, -0.24 - 0.12 * lag(0.45)])],
    ["fingers_r", turn([0, 0, 0.26 - 0.12 * lag(0.6)])],
    ["thigh_l", left.thigh],
    ["calf_l", left.calf],
    ["foot_l", left.foot],
    ["thigh_r", right.thigh],
    ["calf_r", right.calf],
    ["foot_r", right.foot],
  ]);
  return { hips: at("hips").add(hipsMove), rotations };
}

/** `still` keeps the breathing and drops everything else, for people who prefer reduced motion. */
export function createBaseIdle({ still = false } = {}): AnimationClip {
  const poses = Array.from({ length: SAMPLES + 1 }, (_, i) => poseAt((i % SAMPLES) / SAMPLES, still));
  const times = poses.map((_, i) => (i / SAMPLES) * IDLE_SECONDS);
  const tracks = [
    new VectorKeyframeTrack("hips.position", times, poses.flatMap((p) => p.hips.toArray()), InterpolateSmooth),
    ...BONE_NAMES.filter((name) => poses[0]!.rotations.has(name)).map(
      (name) =>
        new QuaternionKeyframeTrack(
          `${name}.quaternion`,
          times,
          poses.flatMap((p) => p.rotations.get(name)!.toArray()),
        ),
    ),
  ];
  return new AnimationClip(still ? "idle_base_still" : "idle_base", IDLE_SECONDS, tracks);
}
