import { AnimationMixer, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createBaseIdle } from "./idle/base";
import { createStandIn } from "./standIn";
import { Turn } from "./turn";

const FRAME = 1 / 60;

function setUp(random = () => 0.5) {
  const figure = createStandIn();
  const mixer = new AnimationMixer(figure.group);
  mixer.clipAction(createBaseIdle()).play();
  const turn = new Turn(random);
  let time = 0;
  const frame = (calm = false) => {
    turn.undo(figure.bones);
    mixer.update(FRAME);
    turn.apply(figure.group, figure.bones, FRAME, calm);
    figure.group.updateMatrixWorld(true);
    time += FRAME;
  };
  frame();
  const run = (seconds: number, each?: () => void) => {
    for (const end = time + seconds; time < end; ) {
      frame();
      each?.();
    }
  };
  const where = (name: string) => figure.bones.get(name)!.getWorldPosition(new Vector3());
  /** Runs until the next turn starts and returns how long that took. */
  const untilTurn = () => {
    const from = time;
    while (!turn.turning && time - from < 60) frame();
    return time - from;
  };
  return { turn, frame, run, where, untilTurn };
}

/** Checks every frame: a planted foot stays put, one foot is always down, and no joint jumps. */
function watch({ turn, where }: ReturnType<typeof setUp>, slip = 0.004) {
  const names = ["foot_l", "foot_r", "calf_l", "calf_r", "hand_l", "hand_r", "head", "hips"];
  let last = names.map(where);
  let down = turn.feet.map((foot) => !foot.step);
  return () => {
    const now = names.map(where);
    turn.feet.forEach((foot, i) => {
      if (!foot.step && down[i]) expect(now[i]!.distanceTo(last[i]!)).toBeLessThan(slip);
    });
    expect(turn.feet.filter((foot) => foot.step).length).toBeLessThanOrEqual(1);
    now.forEach((at, i) => expect(at.distanceTo(last[i]!), names[i]).toBeLessThan(0.045));
    last = now;
    down = turn.feet.map((foot) => !foot.step);
  };
}

describe("showing the back", () => {
  it.each([0, 0.3, 0.6, 0.99])("starts 20 to 30 seconds apart (%s)", (value) => {
    const { turn, untilTurn, frame } = setUp(() => value);
    for (let i = 0; i < 2; i++) {
      const wait = untilTurn();
      expect(wait).toBeGreaterThan(19.9);
      expect(wait).toBeLessThan(30.1);
      while (turn.turning) frame();
    }
  });

  it.each([0.5, 0.9])("steps round without sliding, holds, and ends facing the front (%s)", (value) => {
    const set = setUp(() => value);
    const { turn, run, untilTurn } = set;
    untilTurn();
    let away = 0;
    let steps = 0;
    let up = false;
    const check = watch(set);
    run(14, () => {
      check();
      if (Math.abs(turn.heading) > 2.9) away += FRAME;
      const stepping = turn.feet.some((foot) => foot.step);
      if (stepping && !up) steps++;
      up = stepping;
    });
    expect(away).toBeGreaterThan(2);
    expect(steps).toBeGreaterThanOrEqual(8);
    expect(steps).toBeLessThanOrEqual(24);
    expect(turn.heading).toBeCloseTo(0, 6);
    for (const foot of turn.feet) expect(Math.abs(foot.angle)).toBeLessThan(0.05);
  });

  it("stops following the cursor while it turns, and glances back over its shoulder", () => {
    const { turn, run, untilTurn } = setUp();
    expect(turn.attention).toBe(1);
    untilTurn();
    run(1.2);
    expect(turn.attention).toBeLessThan(0.1);
    run(5.9);
    // Looking back towards the front, the way it is about to turn.
    expect(turn.look.yaw * turn.heading).toBeLessThan(-1);
    run(8);
    expect(turn.attention).toBeGreaterThan(0.95);
  });

  it("waits while clothes are changing", () => {
    const { turn, run } = setUp();
    run(40, () => turn.hold(3));
    expect(turn.turning).toBe(false);
    run(3.1);
    expect(turn.turning).toBe(true);
  });
});

describe("turning by hand", () => {
  it("follows the hand, never turns by itself meanwhile, and stays where it is left", () => {
    const set = setUp();
    const { turn, run, untilTurn } = set;
    const check = watch(set);
    for (let i = 0; i < 90; i++) {
      turn.drag(Math.PI / 90);
      run(FRAME / 2, check);
    }
    run(40, () => {
      check();
      turn.drag(0);
    });
    expect(turn.turning).toBe(false);
    turn.release();
    run(15);
    expect(turn.heading).toBeCloseTo(Math.PI, 2);
    untilTurn();
    run(6);
    expect(turn.heading).toBeCloseTo(0, 6);
  });

  it("takes over part way through a turn without a jump", () => {
    const set = setUp();
    set.untilTurn();
    set.run(2);
    const check = watch(set);
    const from = set.turn.heading;
    set.turn.grab();
    set.run(1, check);
    expect(set.turn.turning).toBe(false);
    expect(Math.abs(set.turn.heading - from)).toBeLessThan(0.35);
  });

  it("only turns with the hand when motion is reduced", () => {
    const { turn, frame } = setUp();
    for (let i = 0; i < 60 * 40; i++) frame(true);
    expect(turn.heading).toBe(0);
    turn.drag(1);
    frame(true);
    expect(turn.heading).toBe(1);
    expect(turn.feet.every((foot) => foot.angle === 1 && !foot.step)).toBe(true);
  });
});
