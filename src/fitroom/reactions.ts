import { MathUtils, Quaternion, Vector3, type Bone } from "three";
import type { Slot } from "@/store/outfit";
import { MAX_PITCH, type Angles } from "./idle/gaze";
import { Ease, about, bendLeg, glide, legNow } from "./turn";

/**
 * Layer 4: what the character does when a piece goes on. An outer layer is shrugged on, a top gets a look down
 * and a check of one sleeve, and for trousers one foot slides back onto its toes to look at the leg. Made in code for the
 * stand-in, as the base idle is.
 */

/** All in radians or metres on top of the idle. "Near" is the side it favours, which changes from time to time. */
const REST = {
  /** 1 looks where the reaction wants, 0 follows the cursor. */
  look: 0,
  yaw: 0,
  /** The chin goes further down than the gaze can take it. */
  nod: 0,
  bow: 0,
  twist: 0,
  /** Both shoulders. */
  shrug: 0,
  back: 0,
  /** Both arms: away from the body, forwards, and bent at the elbow. */
  out: 0,
  forward: 0,
  bend: 0,
  /** One arm, lifted to look at its sleeve. */
  sleeve: 0,
  /** The near foot back on its toes. */
  foot: 0,
};
type Pose = typeof REST;
const CHANNELS = Object.keys(REST) as (keyof Pose)[];

/** Rises from `from` over `rise` seconds, stays, and is gone again by `to`. */
const bump = (time: number, from: number, rise: number, to: number, fall: number) =>
  glide((time - from) / rise) * (1 - glide((time - to + fall) / fall));

type Move = { seconds: number; at: (time: number) => Partial<Pose> };

/** Looks down and puts one foot back on its toes, to see the leg or the shoe. */
const LIFT: Move = {
  seconds: 2.9,
  at: (t) => {
    const down = bump(t, 0, 0.55, 2.7, 0.8);
    const foot = bump(t, 0.15, 0.7, 2.8, 0.8);
    return { look: down, yaw: 0.3 * down, nod: 0.2 * down, bow: 0.05 * down, twist: 0.06 * foot, out: 0.1 * foot, bend: 0.14 * foot, foot };
  },
};

const MOVES: Partial<Record<Slot, Move>> = {
  outer: {
    seconds: 2.7,
    at: (t) => {
      const up = bump(t, 0, 0.42, 0.95, 0.5);
      const pull = bump(t, 0.5, 0.45, 1.75, 0.75);
      const down = bump(t, 0.55, 0.55, 2.6, 0.75);
      return {
        shrug: 0.22 * up - 0.03 * pull,
        back: 0.16 * up - 0.08 * pull,
        out: 0.04 * up + 0.05 * pull,
        forward: -0.14 * up + 0.08 * pull,
        bend: 0.7 * up + 0.5 * pull,
        bow: -0.07 * up + 0.05 * down,
        look: Math.max(0.8 * up, down),
        nod: 0.14 * down,
        yaw: 0.16 * down,
      };
    },
  },
  top: {
    seconds: 3.1,
    at: (t) => {
      const chest = bump(t, 0, 0.55, 1.45, 0.6);
      const sleeve = bump(t, 0.95, 0.65, 3, 0.85);
      return {
        look: bump(t, 0, 0.45, 3, 0.75),
        nod: 0.2 * chest + 0.06 * sleeve,
        bow: 0.09 * chest,
        yaw: 0.06 * chest + 0.52 * sleeve,
        twist: 0.05 * sleeve,
        shrug: 0.05 * chest,
        out: 0.1 * chest,
        bend: 0.2 * chest,
        sleeve,
      };
    },
  },
  bottom: LIFT,
  shoes: LIFT,
};

/**
 * The foot goes back and up along the bend of the knee, so the thigh hardly moves. Bringing the knee forward instead
 * pushes the trousers through a long hem: turn.clothes.test.ts measures that.
 */
const FOOT = { back: 0.09, up: 0.016, out: 0.15, toes: 0.16 };

/** An elbow only hinges forwards. The arms rest at 45 degrees, so the hinge is at 45 degrees too. */
export const hinge = (way: number, angle: number) => new Quaternion().setFromAxisAngle(new Vector3(-Math.SQRT1_2, -way * Math.SQRT1_2, 0), angle);

const POSED = [
  ...["hips", "spine", "chest", "neck"],
  ...["shoulder", "upper_arm", "forearm", "hand", "thigh", "calf", "foot"].flatMap((name) => [`${name}_l`, `${name}_r`]),
];

export class Reactions {
  private move: Move | undefined;
  private time = 0;
  private lastSlot: Slot | undefined;
  /** 1 favours the left, -1 the right. */
  private side = 1;
  private legs = true;
  private pose: Pose = { ...REST };
  private speed: Pose = { ...REST };
  /** What is left of the pose it was in when a new reaction cut in. It fades, so nothing jumps. */
  private left = Object.fromEntries(CHANNELS.map((name) => [name, new Ease()])) as Record<keyof Pose, Ease>;
  private before: { bone: Bone; turn: Quaternion }[] = [];

  constructor(private random: () => number = Math.random) {}

  get playing() {
    return this.move !== undefined;
  }

  /** How much the gaze belongs to the reaction and not to the cursor. */
  get hold() {
    return MathUtils.clamp(this.pose.look, 0, 1);
  }

  get look(): Angles {
    return { yaw: this.pose.yaw, pitch: MAX_PITCH };
  }

  /** Starts at once, cutting short whatever was playing. `legs` is false while the feet are busy turning round. */
  play(slot: Slot, legs = true) {
    const move = MOVES[slot];
    if (!move || (move === MOVES.bottom && !legs)) return;
    // Changing sides is only safe from rest, because the pose is stored by side.
    if (!this.move) this.side = this.random() < (this.lastSlot === slot ? 0.8 : 0.5) ? -this.side : this.side;
    this.lastSlot = slot;
    this.move = move;
    this.time = 0;
    this.legs = legs;
    for (const name of CHANNELS) {
      this.left[name].value = this.pose[name];
      this.left[name].speed = this.speed[name];
    }
  }

  /** Call before the mixer, for the same reason as `Gaze.undo`. */
  undo() {
    for (const { bone, turn } of this.before) bone.quaternion.copy(turn);
    this.before = [];
  }

  /** Call after the mixer and before the turn. `calm` does nothing at all. */
  apply(bones: ReadonlyMap<string, Bone>, dt: number, calm = false) {
    if (calm) {
      this.move = undefined;
      this.pose = { ...REST };
      this.speed = { ...REST };
      return;
    }
    if (!this.move) return;
    this.time += dt;
    const goal: Pose = { ...REST, ...this.move.at(this.time) };
    let fading = 0;
    for (const name of CHANNELS) {
      const value = goal[name] + this.left[name].step(0, 0.22, dt);
      fading = Math.max(fading, Math.abs(this.left[name].value));
      if (dt > 0) this.speed[name] = (value - this.pose[name]) / dt;
      this.pose[name] = value;
    }
    if (this.time >= this.move.seconds && fading < 1e-4) {
      this.move = undefined;
      this.pose = { ...REST };
      this.speed = { ...REST };
      return;
    }
    this.bend(bones);
  }

  private bend(bones: ReadonlyMap<string, Bone>) {
    const { pose, side } = this;
    const bone = (name: string) => bones.get(name)!;
    this.before = POSED.map((name) => ({ bone: bone(name), turn: bone(name).quaternion.clone() }));
    const add = (name: string, axis: "x" | "y" | "z", angle: number) => bone(name).quaternion.premultiply(about(axis, angle));

    if (this.legs && Math.abs(pose.foot) > 1e-5) {
      const feet = (["l", "r"] as const).map((name) => ({ name, ...legNow(bones, name) }));
      add("hips", "z", -side * 0.015 * pose.foot);
      add("spine", "z", side * 0.015 * pose.foot);
      for (const { name, at, turn } of feet) {
        let away = 0;
        if (name === (side > 0 ? "l" : "r")) {
          const part = pose.foot;
          at.y += FOOT.up * part;
          at.z -= FOOT.back * part;
          away = side * FOOT.out * part;
          turn.premultiply(about("x", FOOT.toes * part)).premultiply(about("y", away));
        }
        bendLeg(bones, name, at, turn, away);
      }
    }

    add("spine", "x", pose.bow * 0.4);
    add("chest", "x", pose.bow * 0.6);
    add("chest", "y", side * pose.twist);
    add("neck", "x", pose.nod);
    for (const [name, way] of [["l", 1], ["r", -1]] as const) {
      const near = way === side ? pose.sleeve : 0;
      add(`shoulder_${name}`, "z", way * pose.shrug);
      add(`shoulder_${name}`, "y", way * pose.back);
      add(`upper_arm_${name}`, "z", way * (pose.out + 0.14 * near));
      add(`upper_arm_${name}`, "y", -way * 0.3 * near);
      // Mostly from the shoulder, which takes the sleeve along. A sharp elbow brings the forearm up through the edge of a short sleeve.
      add(`upper_arm_${name}`, "x", -pose.forward - 0.3 * near);
      bone(`forearm_${name}`).quaternion.premultiply(hinge(way, pose.bend + 0.5 * near));
      add(`hand_${name}`, "x", 0.15 * near);
    }
  }

  /** Where the head should look, given where it would look otherwise. */
  steer({ yaw, pitch }: Angles): Angles {
    return {
      yaw: MathUtils.lerp(yaw, this.look.yaw * this.side, this.hold),
      pitch: MathUtils.lerp(pitch, this.look.pitch, this.hold),
    };
  }
}
