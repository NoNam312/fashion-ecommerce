import { AnimationMixer, MathUtils, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createStandIn } from "../standIn";
import { IDLE_SECONDS, createBaseIdle } from "./base";
import { Gaze, MAX_PITCH, MAX_YAW, WANDER_AFTER, anglesTowards } from "./gaze";

const FRAME = 1 / 60;

function play(still = false) {
  const figure = createStandIn();
  const mixer = new AnimationMixer(figure.group);
  mixer.clipAction(createBaseIdle({ still })).play();
  const where = (name: string) => figure.bones.get(name)!.getWorldPosition(new Vector3());
  return { figure, mixer, where };
}

/** Which way a bone has turned from its rest pose, as seen in the world. */
function facing(figure: ReturnType<typeof createStandIn>, name: string) {
  const forward = new Vector3(0, 0, 1);
  forward.applyQuaternion(figure.bones.get(name)!.getWorldQuaternion(new Quaternion()));
  return { yaw: Math.atan2(forward.x, forward.z), pitch: -Math.asin(forward.y) };
}

describe("base idle", () => {
  it("lasts 6 to 10 seconds and loops without a jump", () => {
    expect(IDLE_SECONDS).toBeGreaterThanOrEqual(6);
    expect(IDLE_SECONDS).toBeLessThanOrEqual(10);
    for (const track of createBaseIdle().tracks) {
      const size = track.getValueSize();
      expect([...track.values.slice(-size)]).toEqual([...track.values.slice(0, size)]);
    }
  });

  it("keeps both feet planted", () => {
    const { mixer, where } = play();
    mixer.update(0);
    const start = { l: where("foot_l"), r: where("foot_r") };
    for (let t = 0; t < IDLE_SECONDS; t += FRAME) {
      mixer.update(FRAME);
      expect(where("foot_l").distanceTo(start.l)).toBeLessThan(0.002);
      expect(where("foot_r").distanceTo(start.r)).toBeLessThan(0.002);
    }
  });

  it.each([false, true])("is never frozen (reduced motion: %s)", (still) => {
    const { mixer, where } = play(still);
    mixer.update(0);
    let before = where("hand_l");
    for (let t = 0; t < IDLE_SECONDS; t += 0.75) {
      mixer.update(0.75);
      const now = where("hand_l");
      expect(now.distanceTo(before)).toBeGreaterThan(0.0003);
      before = now;
    }
  });

  it("only breathes when motion is reduced", () => {
    const { mixer, where } = play(true);
    mixer.update(0);
    const start = where("hips");
    for (let t = 0; t < IDLE_SECONDS; t += 0.1) {
      mixer.update(0.1);
      expect(where("hips").distanceTo(start)).toBeLessThan(1e-6);
    }
  });
});

describe("gaze", () => {
  const setUp = () => {
    const figure = createStandIn();
    const gaze = new Gaze(figure.bones);
    const run = (seconds: number, each?: () => void) => {
      for (let t = 0; t < seconds; t += FRAME) {
        gaze.undo();
        gaze.apply(figure.group, FRAME);
        each?.();
      }
    };
    return { figure, gaze, run };
  };

  it("points left, right, up and down correctly, within limits", () => {
    const head = new Vector3(0, 1.6, 0);
    expect(anglesTowards(head, new Vector3(0.5, 1.6, 1)).yaw).toBeGreaterThan(0);
    expect(anglesTowards(head, new Vector3(0, 1.2, 1)).pitch).toBeGreaterThan(0);
    const far = anglesTowards(head, new Vector3(-50, -50, 0.1));
    expect(far.yaw).toBeCloseTo(-MAX_YAW);
    expect(far.pitch).toBeCloseTo(MAX_PITCH);
  });

  it("splits the turn between chest, neck and head without building up", () => {
    const { figure, gaze, run } = setUp();
    const yaw = MathUtils.degToRad(40);
    run(3, () => gaze.lookAt({ yaw, pitch: 0 }));
    expect(facing(figure, "chest").yaw).toBeCloseTo(yaw * 0.15, 2);
    expect(facing(figure, "neck").yaw).toBeCloseTo(yaw * 0.4, 2);
    expect(facing(figure, "head").yaw).toBeCloseTo(yaw, 2);
  });

  it("keeps the head level when looking down to one side", () => {
    const { figure, gaze, run } = setUp();
    run(3, () => gaze.lookAt({ yaw: MAX_YAW, pitch: MAX_PITCH }));
    const ear = new Vector3(1, 0, 0);
    ear.applyQuaternion(figure.bones.get("head")!.getWorldQuaternion(new Quaternion()));
    expect(ear.y).toBeCloseTo(0, 3);
    expect(facing(figure, "head").yaw).toBeCloseTo(MAX_YAW, 2);
    expect(facing(figure, "head").pitch).toBeCloseTo(MAX_PITCH, 2);
  });

  it("moves smoothly and never passes the limits", () => {
    const { gaze, run } = setUp();
    let last = gaze.angles.yaw;
    let lastStep = 0;
    let side = 1;
    let frame = 0;
    run(6, () => {
      if (frame++ % 40 === 0) side = -side;
      gaze.lookAt({ yaw: side * 9, pitch: 9 });
      const step = gaze.angles.yaw - last;
      expect(Math.abs(gaze.angles.yaw)).toBeLessThanOrEqual(MAX_YAW + 1e-6);
      expect(gaze.angles.pitch).toBeLessThanOrEqual(MAX_PITCH + 1e-6);
      expect(Math.abs(step - lastStep)).toBeLessThan(MathUtils.degToRad(3));
      last += step;
      lastStep = step;
    });
  });

  it("wanders after the cursor stops, and never settles dead ahead", () => {
    const { gaze, run } = setUp();
    gaze.lookAt({ yaw: 0, pitch: 0 });
    run(WANDER_AFTER - 0.1);
    expect(Math.abs(gaze.angles.yaw)).toBeLessThan(0.01);

    let ahead = 0;
    let longestAhead = 0;
    run(2);
    run(60, () => {
      ahead = Math.abs(gaze.angles.yaw) < MathUtils.degToRad(4) ? ahead + FRAME : 0;
      longestAhead = Math.max(longestAhead, ahead);
    });
    expect(longestAhead).toBeLessThan(1);
  });
});
