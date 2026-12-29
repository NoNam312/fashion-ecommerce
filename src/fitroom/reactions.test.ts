import { AnimationMixer, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createBaseIdle } from "./idle/base";
import { Reactions } from "./reactions";
import { createStandIn } from "./standIn";

const FRAME = 1 / 60;

function setUp(random = () => 0.9) {
  const [figure, plain] = [createStandIn(), createStandIn()];
  const mixers = [figure, plain].map(({ group }) => {
    const mixer = new AnimationMixer(group);
    mixer.clipAction(createBaseIdle()).play();
    return mixer;
  });
  const reactions = new Reactions(random);
  const frame = (calm = false) => {
    reactions.undo();
    for (const mixer of mixers) mixer.update(FRAME);
    reactions.apply(figure.bones, FRAME, calm);
    for (const { group } of [figure, plain]) group.updateMatrixWorld(true);
  };
  const where = (name: string) => figure.bones.get(name)!.getWorldPosition(new Vector3());
  /** How far a joint is from where the idle alone would have it. */
  const moved = (name: string) => where(name).distanceTo(plain.bones.get(name)!.getWorldPosition(new Vector3()));
  const run = (seconds: number, each?: () => void) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      frame();
      each?.();
    }
  };
  frame();
  return { reactions, frame, run, where, moved, bones: figure.bones };
}

const JOINTS = ["head", "hand_l", "hand_r", "foot_l", "foot_r"];

describe("reactions", () => {
  it.each(["outer", "top", "bottom"] as const)("%s: moves, then ends exactly back in the idle", (slot) => {
    const { reactions, run, moved } = setUp();
    reactions.play(slot);
    let most = 0;
    let look = 0;
    run(3, () => {
      most = Math.max(most, ...JOINTS.map(moved));
      look = Math.max(look, reactions.hold);
    });
    expect(most).toBeGreaterThan(0.05);
    expect(look).toBeGreaterThan(0.95);
    run(0.5);
    expect(reactions.playing).toBe(false);
    for (const name of JOINTS) expect(moved(name), name).toBeLessThan(1e-6);
  });

  it("only moves a foot for trousers, and keeps the other planted", () => {
    const { reactions, run, moved } = setUp();
    for (const slot of ["outer", "top"] as const) {
      reactions.play(slot);
      run(3.5, () => expect(moved("foot_l") + moved("foot_r")).toBeLessThan(1e-6));
    }
    reactions.play("bottom");
    let most = 0;
    run(3.5, () => {
      const feet = [moved("foot_l"), moved("foot_r")];
      most = Math.max(most, ...feet);
      expect(Math.min(...feet)).toBeLessThan(0.001);
    });
    expect(most).toBeGreaterThan(0.08);
  });

  it("cuts in on the last reaction without a jump, and never queues", () => {
    const { reactions, run, where } = setUp();
    let last = JOINTS.map(where);
    let before = 0;
    const smooth = () => {
      const now = JOINTS.map(where);
      const steps = now.map((at, i) => at.distanceTo(last[i]!));
      steps.forEach((step, i) => expect(step, JOINTS[i]).toBeLessThan(0.04));
      const fastest = Math.max(...steps);
      expect(Math.abs(fastest - before)).toBeLessThan(0.008);
      [last, before] = [now, fastest];
    };
    for (const slot of ["outer", "bottom", "top", "outer", "top", "bottom", "outer"] as const) {
      reactions.play(slot);
      run(0.35, smooth);
    }
    run(3.2, smooth);
    expect(reactions.playing).toBe(false);
  });

  it("leaves the feet alone while they are busy turning round", () => {
    const { reactions, run, moved } = setUp();
    reactions.play("bottom", false);
    expect(reactions.playing).toBe(false);
    reactions.play("outer", false);
    run(1, () => expect(moved("foot_l")).toBeLessThan(1e-6));
  });

  it("does nothing with reduced motion", () => {
    const { reactions, frame, moved } = setUp();
    reactions.play("outer");
    for (let i = 0; i < 60; i++) {
      frame(true);
      for (const name of JOINTS) expect(moved(name)).toBeLessThan(1e-6);
    }
    expect(reactions.playing).toBe(false);
    expect(reactions.hold).toBe(0);
  });
});
