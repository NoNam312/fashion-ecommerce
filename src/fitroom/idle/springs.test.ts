import { AnimationMixer, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createStandIn } from "../standIn";
import { IDLE_SECONDS, breathAt, createBaseIdle } from "./base";
import { Gaze } from "./gaze";
import { Springs } from "./springs";

/** Plays the idle and returns every lag, frame by frame. `look` turns the gaze on. */
function play({ seconds, fps = 60, calm = false, look }: { seconds: number; fps?: number; calm?: boolean; look?: (t: number) => number }) {
  const { group, bones } = createStandIn();
  const mixer = new AnimationMixer(group);
  const action = mixer.clipAction(createBaseIdle({ still: calm })).play();
  const [gaze, springs] = [new Gaze(bones, () => 0.5), new Springs(bones)];
  const frames: number[][] = [];
  for (let k = 0; k < seconds * fps; k++) {
    gaze.undo();
    mixer.update(1 / fps);
    if (look) {
      gaze.lookAt({ yaw: look(k / fps), pitch: 0 });
      gaze.apply(group, 1 / fps);
    }
    springs.update(group, breathAt(action.time), 1 / fps, calm);
    const lags = [...springs.top.trail.value, ...springs.bottom.trail.value.slice(1)].flatMap((lag) => lag.toArray());
    // The hem is about 0.2 m from the middle, which turns its twist into metres.
    frames.push([...lags, springs.top.breath.value.x * 0.2]);
  }
  return frames;
}

const furthest = (a: number[], b: number[]) => Math.max(...a.map((value, i) => Math.abs(value - b[i]!)));

describe("loose cloth", () => {
  it("visibly trails the body, but never far", () => {
    const frames = play({ seconds: IDLE_SECONDS * 2 });
    // Hem, sleeves and legs in turn: how far each one travels.
    for (const [part, least] of [[0, 0.003], [1, 0.003], [2, 0.003], [3, 0.001], [4, 0.001]] as const) {
      const far = Math.max(...frames.map((frame) => new Vector3(...frame.slice(part * 3, part * 3 + 3)).length()));
      expect(far).toBeGreaterThan(least);
      expect(far).toBeLessThan(0.016);
    }
  });

  it("repeats exactly with the idle, so the loop has no seam", () => {
    const frames = play({ seconds: IDLE_SECONDS * 3 });
    const loop = IDLE_SECONDS * 60;
    for (let k = 0; k < loop; k += 5) expect(furthest(frames[loop + k]!, frames[loop * 2 + k]!)).toBeLessThan(2e-5);
  });

  it("never snaps or jitters, even when the gaze flicks from side to side", () => {
    const frames = play({ seconds: 12, look: (t) => (Math.floor(t / 0.8) % 2 ? 0.87 : -0.87) });
    let [fastest, roughest] = [0, 0];
    for (let k = 2; k < frames.length; k++) {
      const [a, b, c] = [frames[k - 2]!, frames[k - 1]!, frames[k]!];
      fastest = Math.max(fastest, furthest(b, c));
      roughest = Math.max(roughest, ...c.map((value, i) => Math.abs(value - 2 * b[i]! + a[i]!)));
    }
    // Metres a frame, and the change in that from one frame to the next.
    expect(fastest).toBeLessThan(0.002);
    expect(roughest).toBeLessThan(0.0004);
  });

  it("moves the same at any frame rate", () => {
    const [slow, fast] = [play({ seconds: 9, fps: 20 }), play({ seconds: 9, fps: 120 })];
    // The slow run's frame k ends at the same moment as the fast run's frame 6k + 5.
    slow.forEach((frame, k) => {
      if (k > 20) expect(furthest(frame, fast[k * 6 + 5]!)).toBeLessThan(0.0015);
    });
  });

  it("only breathes when motion is reduced", () => {
    const frames = play({ seconds: 9, calm: true });
    // The hem still lifts with each breath; nothing swings.
    const others = frames.flatMap((frame) => frame.filter((_, i) => i !== 1));
    expect(Math.max(...others.map(Math.abs))).toBeLessThan(1e-9);
  });
});
