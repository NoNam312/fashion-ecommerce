import { AnimationMixer, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createBaseIdle } from "./idle/base";
import { createStandIn } from "./standIn";
import { Walk } from "./walk";

const FRAME = 1 / 60;
const JOINTS = ["head", "hand_l", "hand_r", "hips", "calf_l", "calf_r", "foot_l", "foot_r"];

function play(walk: Walk, each: (time: number, where: (name: string) => Vector3) => void) {
  const { group, bones } = createStandIn();
  const mixer = new AnimationMixer(group);
  mixer.clipAction(createBaseIdle()).play();
  const where = (name: string) => bones.get(name)!.getWorldPosition(new Vector3());
  for (let time = 0; time < walk.seconds + 0.1; time += FRAME) {
    walk.undo(bones);
    mixer.update(FRAME);
    walk.pose(bones, time);
    const { x, z } = walk.body(time);
    group.position.set(x, 0, z);
    group.rotation.y = walk.heading(time);
    group.updateMatrixWorld(true);
    each(time, where);
  }
  const posed = JOINTS.map(where);
  walk.undo(bones);
  group.updateMatrixWorld(true);
  return { posed, idle: JOINTS.map(where), group };
}

describe.each([
  [0.9, 0],
  [1.5, 0],
  [1.2, -0.3],
])("walking in from %s m to face %s", (distance, facing) => {
  it("keeps planted feet still, one foot down, and every joint smooth", () => {
    const walk = new Walk(distance, facing);
    let last: Vector3[] | undefined;
    let speeds: Vector3[] | undefined;
    play(walk, (time, where) => {
      const now = JOINTS.map(where);
      const [l, r] = (["l", "r"] as const).map((side) => ({ side, ...walk.foot(side, time) }));
      expect(Math.min(l!.lift, r!.lift)).toBeLessThan(1e-6);
      if (last) {
        const moved = now.map((at, i) => at.clone().sub(last![i]!));
        // Flat on the floor: the ankle does not move at all.
        for (const { side, lift, pitch } of [l!, r!]) {
          const before = walk.foot(side, time - FRAME);
          if (lift === 0 && before.lift === 0 && Math.abs(pitch) < 1e-9 && Math.abs(before.pitch) < 1e-9)
            expect(moved[JOINTS.indexOf(`foot_${side}`)]!.length(), `foot_${side} at ${time}`).toBeLessThan(0.002);
        }
        if (speeds) moved.forEach((move, i) => expect(move.distanceTo(speeds![i]!), `${JOINTS[i]} at ${time}`).toBeLessThan(0.014));
        speeds = moved;
      }
      last = now;
    });
  });

  it("starts at the edge and ends exactly in the idle", () => {
    const walk = new Walk(distance, facing);
    expect(walk.body(0).x).toBeCloseTo(distance, 1);
    expect(walk.landed).toBeLessThan(3.2);
    const { posed, idle, group } = play(walk, () => {});
    expect(group.position.length()).toBeLessThan(1e-6);
    expect(group.rotation.y).toBeCloseTo(facing, 6);
    posed.forEach((at, i) => expect(at.distanceTo(idle[i]!), JOINTS[i]).toBeLessThan(0.0005));
  });
});
