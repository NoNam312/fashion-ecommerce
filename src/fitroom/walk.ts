import { MathUtils, Quaternion, Vector3, type Bone } from "three";
import type { Angles } from "./idle/gaze";
import { hinge } from "./reactions";
import { jointAt } from "./skeleton";
import { about, bendLeg, glide } from "./turn";

/**
 * Walking in from the right: ordinary steps in profile, a look towards you, then the last two steps bring it round
 * to face the front. The footprints are planned backwards from where the character will stand, and everything else
 * follows from them, so a foot on the floor never slides and it always ends exactly in the idle.
 */

const { clamp, lerp, smoothstep } = MathUtils;

/** Walking to the left of the screen. */
const AHEAD = -Math.PI / 2;
const STRIDE = 0.41;
const STEP = 0.48;
/** The last step only brings the feet together. */
const CLOSE = 0.6;
/** Both feet are down for this long between steps. */
const BOTH = 0.1;
/** Feet land closer to one line in a walk than when standing. */
const TRACK = 0.055;
/** The first foot to arrive is still partly side on, and swivels as the other closes. */
const HALF_WAY = 0.78;

const [STANCE, ANKLE] = jointAt("foot_l");
const HIP_DROP = jointAt("hips")[1] - jointAt("thigh_l")[1];
const LEG = 0.998 * (jointAt("thigh_l")[1] - ANKLE);
/** From the ankle: the ball of the foot, which it pushes off from, and the heel, which it lands on. */
const BALL = new Vector3(0, -0.07, 0.1);
const HEEL = new Vector3(0, -0.075, -0.04);

type Side = "l" | "r";
type Print = { time: number; x: number; z: number; angle: number };
type Foot = { x: number; z: number; angle: number; lift: number; pitch: number };

const POSED = ["hips", "spine", "chest", "upper_arm_l", "upper_arm_r", "forearm_l", "forearm_r", "thigh_l", "calf_l", "foot_l", "thigh_r", "calf_r", "foot_r"];

export class Walk {
  /** When the last foot lands, and when nothing of the walk is left. */
  readonly landed: number;
  readonly seconds: number;
  private prints: Record<Side, Print[]> = { l: [], r: [] };
  private before: { bone: Bone; turn: Quaternion }[] = [];
  private hipsBefore = new Vector3();

  /** `distance` is how far right of its place it starts, `facing` the way it ends up facing. */
  constructor(distance: number, facing = 0) {
    const stand = (side: Side) => {
      const x = side === "l" ? STANCE : -STANCE;
      return { x: x * Math.cos(facing), z: -x * Math.sin(facing) };
    };
    const last = stand("r");
    const list: (Print & { side: Side })[] = [
      { side: "l", time: 0, ...stand("l"), angle: facing },
      { side: "r", time: -CLOSE, ...last, angle: lerp(facing, AHEAD, HALF_WAY) },
    ];
    // Two more than it takes to get off screen, so it is already in its stride when it appears.
    for (let n = 1; STRIDE * (n - 2) < distance + STRIDE; n++) {
      const side = n % 2 ? "l" : "r";
      list.push({ side, time: -CLOSE - STEP * n, x: last.x + STRIDE * n, z: side === "l" ? TRACK : -TRACK, angle: AHEAD });
    }
    for (const { side, ...print } of list.reverse()) this.prints[side].push(print);
    // Start the clock when the body is at the edge.
    let start = -CLOSE;
    while (this.body(start).x < distance) start -= 1 / 240;
    for (const print of Object.values(this.prints).flat()) print.time -= start;
    this.landed = -start;
    this.settle = facing;
    this.seconds = this.landed + 0.8;
  }

  private settle: number;

  foot(side: Side, time: number): Foot {
    const prints = this.prints[side];
    let i = prints.length - 1;
    while (i > 0 && prints[i]!.time > time) i--;
    const from = prints[i]!;
    const to = prints[i + 1];
    // It comes down heel first and rolls flat.
    const heel = (print: Print) => (prints.at(-1) === print ? 0.05 : 0.24);
    const roll = -heel(from) * (1 - glide((time - from.time) / 0.14));
    if (!to) {
      // The first foot home swivels to the front while the other one closes.
      const swivel = side === "r" ? glide((time - from.time - BOTH) / CLOSE) : 1;
      return { x: from.x, z: from.z, angle: lerp(from.angle, this.settle, swivel), lift: 0, pitch: roll };
    }
    const closing = side === "l" && to === prints.at(-1);
    const off = to.time - (closing ? CLOSE : STEP) + BOTH;
    const push = closing ? 0.38 : 0.6;
    const part = clamp((time - off) / (to.time - off), 0, 1);
    if (part <= 0) return { ...from, lift: 0, pitch: roll + push * glide((time - off + 0.24) / 0.24) };
    const along = smoothstep(part, 0, 1);
    return {
      x: lerp(from.x, to.x, along),
      z: lerp(from.z, to.z, along),
      angle: lerp(from.angle, to.angle, along),
      lift: (closing ? 0.018 : 0.03) * Math.sin(Math.PI * part) ** 2,
      pitch: push * (1 - glide(part / 0.65)) - heel(to) * glide((part - 0.5) / 0.5),
    };
  }

  /** The average of something over a little while, which turns separate steps into one smooth movement. */
  private smooth(time: number, span: number, of: (time: number) => number) {
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += of(time + span * ((i + 0.5) / 12 - 0.5));
    return sum / 12;
  }

  private between(time: number, span: number, key: "x" | "z" | "angle") {
    return this.smooth(time, span, (at) => (this.foot("l", at)[key] + this.foot("r", at)[key]) / 2);
  }

  /** Where the middle of the body is. Halfway between the feet, evened out over a step. */
  body(time: number) {
    return { x: this.between(time, STEP, "x"), z: this.between(time, STEP, "z") };
  }

  /** Which way it faces. The body goes round just ahead of the feet. */
  heading(time: number) {
    return this.between(time + 0.1, STEP, "angle");
  }

  /** 1 while walking, 0 once it is standing in the idle. */
  private strength(time: number) {
    return 1 - glide((time - this.landed + 0.15) / (this.seconds - this.landed));
  }

  /** How much of the head belongs to the walk and not to the cursor, and where it looks: ahead, then to you before the body turns. */
  hold(time: number) {
    return this.strength(time);
  }

  look(time: number): Angles {
    const you = glide((time - this.landed + 1.35) / 0.6);
    return { yaw: -this.heading(time) * you, pitch: 0.05 };
  }

  undo(bones: ReadonlyMap<string, Bone>) {
    if (!this.before.length) return;
    for (const { bone, turn } of this.before) bone.quaternion.copy(turn);
    bones.get("hips")!.position.copy(this.hipsBefore);
    this.before = [];
  }

  /** Call after the mixer, with the character standing at `body` and turned to `heading`. */
  pose(bones: ReadonlyMap<string, Bone>, time: number) {
    const bone = (name: string) => bones.get(name)!;
    const hips = bone("hips");
    this.before = POSED.map((name) => ({ bone: bone(name), turn: bone(name).quaternion.clone() }));
    this.hipsBefore.copy(hips.position);
    const add = (name: string, axis: "x" | "y" | "z", angle: number) => bone(name).quaternion.premultiply(about(axis, angle));

    const strength = this.strength(time);
    const body = this.body(time);
    const heading = this.heading(time);
    const feet = (["l", "r"] as const).map((side) => {
      const foot = this.foot(side, time);
      const away = foot.angle - heading;
      const sole = about("y", away).multiply(about("x", foot.pitch));
      const pivot = foot.pitch > 0 ? BALL : HEEL;
      const ankle = new Vector3(foot.x - body.x, 0, foot.z - body.z).applyQuaternion(about("y", -heading));
      ankle.y = ANKLE + foot.lift;
      ankle.add(pivot.clone().applyQuaternion(about("y", away))).sub(pivot.clone().applyQuaternion(sole));
      return { side, ankle, sole, away };
    });

    // How far the left foot is in front of the right one, from -1 to 1 in a full stride.
    const ahead = (feet[0]!.ankle.z - feet[1]!.ankle.z) / STRIDE;
    // Weight goes over whichever foot is on the floor.
    const over = this.smooth(time, 0.4, (at) => Math.min(1, this.foot("r", at).lift * 60) - Math.min(1, this.foot("l", at).lift * 60));

    hips.position.x = lerp(hips.position.x, 0.02 * over, strength);
    hips.position.z *= 1 - strength;
    hips.quaternion.slerp(new Quaternion(), strength);
    // As high as the legs allow, rounded off so it rises and falls softly.
    const reach = feet.map(({ side, ankle }) => {
      const x = ankle.x - hips.position.x - (side === "l" ? 1 : -1) * jointAt("thigh_l")[0];
      return ankle.y + HIP_DROP + Math.sqrt(Math.max(0.1, LEG * LEG - x * x - ankle.z * ankle.z));
    });
    const soft = 0.012;
    const height = -soft * Math.log([this.hipsBefore.y + 0.012, ...reach].reduce((sum, y) => sum + Math.exp(-y / soft), 0));
    hips.position.y = lerp(this.hipsBefore.y, Math.min(height, this.hipsBefore.y), strength);

    add("hips", "y", -0.1 * ahead * strength);
    add("hips", "z", 0.025 * over * strength);
    add("spine", "z", -0.025 * over * strength);
    add("chest", "y", 0.2 * ahead * strength);
    add("chest", "x", 0.03 * strength);
    for (const [side, way] of [["l", 1], ["r", -1]] as const) {
      const forward = -way * ahead * strength;
      add(`upper_arm_${side}`, "x", -0.3 * forward);
      bone(`forearm_${side}`).quaternion.premultiply(hinge(way, 0.12 * strength + 0.2 * Math.max(0, forward)));
    }
    for (const { side, ankle, sole, away } of feet) bendLeg(bones, side, ankle, sole, away);
  }
}
