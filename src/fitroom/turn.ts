import { MathUtils, Quaternion, Vector3, type Bone, type Object3D } from "three";
import type { Angles } from "./idle/gaze";

/**
 * Turning round: every 20 to 30 seconds the character steps round to show its back, waits, glances over its
 * shoulder and comes back. It can also be turned by hand. Either way the feet really step: one stays planted
 * while the other moves, the weight goes over the planted one, and the head leads the shoulders and hips.
 */

const { clamp, degToRad, lerp } = MathUtils;

/** Not quite straight away, which reads as a person standing and not a figure on a stand. */
const BACK = degToRad(172);
const REST = [20, 30] as const;
/** Weight goes over one foot before the other lifts. */
const READY = 0.35;
const ROUND = 4.4;
/** The slow end of one turn and start of the next make this about 2 seconds to the eye. */
const HOLD = 1.4;
const GLANCE = 1.4;
/** The head can turn this far by itself (gaze.ts); the spine adds the rest. */
const GLANCE_LOOK = degToRad(50);
const GLANCE_TWIST = 0.38;

const STEP = 0.36;
const QUICK_STEP = 0.22;
/** Both feet are down for a moment between steps while the weight crosses over. */
const CROSS = 0.07;
/**
 * Low, short steps with little sway at the hips. Anything bigger pushes the trousers out through the hem of the top:
 * turn.clothes.test.ts measures that, so run it after changing any number here.
 */
const LIFT = 0.012;
const SHIFT = 0.014;
/** How far the hips stay behind with the feet while the shoulders go ahead. */
const TRAIL = 0.7;
/** The furthest a foot may point away from the hips. Only a fast drag gets there, and then the feet swivel along. */
const TWIST_LIMIT = 0.6;
const FASTEST = 5;

export const glide = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
const wrap = (angle: number) => MathUtils.euclideanModulo(angle + Math.PI, Math.PI * 2) - Math.PI;

const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(0, 0, 1);
export const about = (axis: "x" | "y" | "z", angle: number) =>
  new Quaternion().setFromAxisAngle(new Vector3(Number(axis === "x"), Number(axis === "y"), Number(axis === "z")), angle);

/** Eases towards a moving target and keeps its speed when the target changes. */
export class Ease {
  speed = 0;
  constructor(public value = 0) {}

  step(target: number, time: number, dt: number) {
    const rate = 2 / time;
    const gap = this.value - target;
    const pull = (this.speed + rate * gap) * dt;
    const decay = Math.exp(-rate * dt);
    this.value = target + (gap + pull) * decay;
    this.speed = (this.speed - rate * pull) * decay;
    return this.value;
  }
}

type Side = "l" | "r";
const legOf = (bones: ReadonlyMap<string, Bone>, side: Side) =>
  [bones.get(`thigh_${side}`)!, bones.get(`calf_${side}`)!, bones.get(`foot_${side}`)!] as const;

/** Where a foot is and which way it is turned, from the character's own point of view. */
export function legNow(bones: ReadonlyMap<string, Bone>, side: Side) {
  const hips = bones.get("hips")!;
  const turn = hips.quaternion.clone();
  const at = hips.position.clone();
  for (const each of legOf(bones, side)) {
    at.add(each.position.clone().applyQuaternion(turn));
    turn.multiply(each.quaternion);
  }
  return { at, turn };
}

/** Bends a leg so its foot ends up at `ankle`, turned like `sole`, wherever the hips are. `away` is how far the toes point from the hips. */
export function bendLeg(bones: ReadonlyMap<string, Bone>, side: Side, ankle: Vector3, sole: Quaternion, away = 0) {
  const hips = bones.get("hips")!;
  const [thigh, calf, foot] = legOf(bones, side);
  const hip = thigh.position.clone().applyQuaternion(hips.quaternion).add(hips.position);
  const toFoot = ankle.sub(hip);
  const [a, b] = [calf.position.length(), foot.position.length()];
  const distance = Math.min(toFoot.length(), (a + b) * 0.99999);
  toFoot.normalize();
  // The knee points between the hips and the toes, and the leg twists mostly below it: turning the thigh swings the seat of the trousers out.
  const forward = AHEAD.clone().applyAxisAngle(UP, away * 0.4);
  forward.addScaledVector(toFoot, -forward.dot(toFoot)).normalize();
  const along = (a * a - b * b + distance * distance) / (2 * distance);
  const knee = toFoot.clone().multiplyScalar(along).addScaledVector(forward, Math.sqrt(Math.max(0, a * a - along * along)));
  const shin = toFoot.multiplyScalar(distance).sub(knee);
  const aim = (rest: Vector3, to: Vector3, yaw: number) => {
    const twist = about("y", yaw);
    const from = rest.clone().applyQuaternion(twist).normalize();
    return new Quaternion().setFromUnitVectors(from, to.clone().normalize()).multiply(twist);
  };
  const thighTurn = aim(calf.position, knee, away * 0.08);
  const calfTurn = aim(foot.position, shin, away * 0.55);
  thigh.quaternion.copy(hips.quaternion).invert().multiply(thighTurn);
  calf.quaternion.copy(thighTurn).invert().multiply(calfTurn);
  foot.quaternion.copy(calfTurn).invert().multiply(sole);
}

type Foot = {
  side: "l" | "r";
  /** Which way the foot points on the floor. It stands on a small circle round the character, so this is also where it is. */
  angle: number;
  /** Height off the floor. */
  lift: number;
  step?: { from: number; time: number; length: number; height: number };
};

/** A planned turn. `back` goes there and returns; `front` only comes back from wherever a drag left it. */
type Plan = { kind: "back"; to: number; time: number } | { kind: "front"; from: number; time: number; length: number };

const LEGS = ["thigh_l", "calf_l", "foot_l", "thigh_r", "calf_r", "foot_r"];
const POSED = ["hips", "spine", "chest", "neck", "upper_arm_l", "upper_arm_r", ...LEGS];

export class Turn {
  readonly feet: readonly [Foot, Foot] = [
    { side: "l", angle: 0, lift: 0 },
    { side: "r", angle: 0, lift: 0 },
  ];
  /** Which way the hips face, in radians from the front. Positive is the character's left. */
  heading = 0;
  private speed = 0;
  private plan: Plan | undefined;
  private wait: number;
  private lastSide = -1;
  private crossing = 0;
  private hand: { goal: number; ease: Ease; held: boolean } | undefined;
  private weightX = new Ease();
  private weightZ = new Ease();
  private lead = new Ease();
  private arms = new Ease();
  private follow = new Ease(1);
  /** 1 while the feet are busy, when the clip's own sway makes way: the two together would push the hips out too far. */
  private busy = new Ease();
  private before: { bone: Bone; turn: Quaternion }[] = [];
  private hipsBefore = new Vector3();

  constructor(private random: () => number = Math.random) {
    this.wait = this.rest();
  }

  private rest() {
    return lerp(REST[0], REST[1], this.random());
  }

  /** True while it is turning by itself. */
  get turning() {
    return this.plan !== undefined;
  }

  /** Where a drag is taking it, or where it already is. */
  get goal() {
    return this.hand?.goal ?? this.heading;
  }

  /** How much the gaze follows the cursor: fades to 0 for a turn, and back afterwards. */
  get attention() {
    return clamp(this.follow.value, 0, 1);
  }

  /** Where the head looks when it is not following the cursor: the way it is about to go, then over the shoulder. */
  get look(): Angles {
    const ahead = this.after(0.42) - this.heading;
    const glance = this.glance();
    return {
      yaw: clamp(lerp(ahead, Math.sign(glance) * GLANCE_LOOK, Math.abs(glance)), -GLANCE_LOOK, GLANCE_LOOK),
      pitch: 0.05 + 0.08 * Math.abs(glance),
    };
  }

  /** Puts off the next turn by at least this long, such as while clothes are changing. */
  hold(seconds: number) {
    if (!this.plan) this.wait = Math.max(this.wait, seconds);
  }

  /** The hand takes over from wherever the character is, even part way through a turn. */
  grab() {
    this.plan = undefined;
    const ease = new Ease(this.heading);
    ease.speed = this.speed;
    this.hand = { goal: this.heading, ease, held: true };
  }

  drag(by: number) {
    if (!this.hand) this.grab();
    this.hand!.goal += by;
    this.wait = this.rest();
  }

  release() {
    if (this.hand) this.hand.held = false;
    this.wait = this.rest();
  }

  /** Call before the mixer, for the same reason as `Gaze.undo`. */
  undo(bones: ReadonlyMap<string, Bone>) {
    if (!this.before.length) return;
    for (const { bone, turn } of this.before) bone.quaternion.copy(turn);
    bones.get("hips")!.position.copy(this.hipsBefore);
    this.before = [];
  }

  /** Call after the mixer and before the gaze. `calm` only turns with the hand, with no steps and nothing by itself. */
  apply(character: Object3D, bones: ReadonlyMap<string, Bone>, dt: number, calm = false) {
    if (calm) {
      this.plan = undefined;
      if (this.hand) this.heading = this.hand.goal;
      this.hand = undefined;
      this.speed = 0;
      for (const foot of this.feet) Object.assign(foot, { angle: this.heading, lift: 0, step: undefined });
      this.follow = new Ease(1);
      character.rotation.y = this.heading;
      return;
    }
    this.move(dt);
    this.walk(dt);
    this.balance(dt);
    character.rotation.y = this.heading;
    this.pose(bones);
  }

  private move(dt: number) {
    const from = this.heading;
    if (this.hand) {
      const { ease, goal, held } = this.hand;
      const eased = ease.step(goal, 0.16, dt);
      const most = FASTEST * dt;
      this.heading = from + clamp(eased - from, -most, most);
      ease.value = this.heading;
      ease.speed = clamp(ease.speed, -FASTEST, FASTEST);
      if (!held && Math.abs(goal - this.heading) < 1e-4) this.hand = undefined;
    } else if (this.plan) {
      this.plan.time += dt;
      this.heading = this.after(0);
      if (this.plan.time >= this.length()) {
        this.plan = undefined;
        this.wait = this.rest();
      }
    } else {
      this.wait -= dt;
      if (this.wait <= 0) this.start();
    }
    if (dt > 0) this.speed = (this.heading - from) / dt;
    this.follow.step(this.plan ? 0 : 1, 0.5, dt);
  }

  private start() {
    // Whole turns made by hand don't have to be undone.
    const whole = this.heading - wrap(this.heading);
    this.heading -= whole;
    for (const foot of this.feet) foot.angle -= whole;
    if (Math.abs(this.heading) > 0.05) {
      const length = Math.max(1.2, ROUND * Math.sqrt(Math.abs(this.heading) / Math.PI));
      this.plan = { kind: "front", from: this.heading, time: 0, length };
      return;
    }
    // Usually the other way from last time.
    this.lastSide *= this.random() < 0.75 ? -1 : 1;
    this.plan = { kind: "back", to: BACK * this.lastSide, time: 0 };
  }

  private length() {
    if (!this.plan) return 0;
    return READY + (this.plan.kind === "front" ? this.plan.length : ROUND + HOLD + GLANCE + ROUND);
  }

  /** Where the hips will face this many seconds from now. */
  private after(seconds: number): number {
    if (this.plan) {
      const time = this.plan.time + seconds - READY;
      if (this.plan.kind === "front") return this.plan.from * (1 - glide(time / this.plan.length));
      return this.plan.to * (glide(time / ROUND) - glide((time - ROUND - HOLD - GLANCE) / ROUND));
    }
    if (this.hand) {
      const { goal } = this.hand;
      const ahead = this.heading + this.speed * seconds;
      return this.speed > 0 ? Math.min(ahead, Math.max(goal, this.heading)) : Math.max(ahead, Math.min(goal, this.heading));
    }
    return this.heading;
  }

  /** Over the shoulder on the side it then turns back to. From -1 (right) to 1 (left). */
  private glance() {
    if (this.plan?.kind !== "back") return 0;
    const time = this.plan.time - READY - ROUND - HOLD;
    return -Math.sign(this.plan.to) * glide(time / 0.75) * (1 - glide((time - GLANCE - 0.1) / 1.1));
  }

  private walk(dt: number) {
    for (const foot of this.feet) {
      const { step } = foot;
      const near = (angle: number) => clamp(angle, this.heading - TWIST_LIMIT, this.heading + TWIST_LIMIT);
      if (!step) {
        foot.angle = near(foot.angle);
        continue;
      }
      step.time = Math.min(step.time + dt, step.length);
      const part = step.time / step.length;
      // Land a little past the hips, so they can keep going over the foot.
      foot.angle = near(lerp(step.from, this.after(step.length - step.time + 0.2), glide(part)));
      foot.lift = step.height * Math.sin(Math.PI * part) ** 1.5;
      if (part >= 1) {
        foot.lift = 0;
        foot.step = undefined;
        this.crossing = CROSS;
      }
    }
    this.crossing -= dt;
    if (this.crossing > 0 || this.feet.some((foot) => foot.step)) return;

    const length = Math.max(QUICK_STEP, STEP - 0.07 * Math.max(0, Math.abs(this.speed) - 1.8));
    const goal = this.after(length + 0.2);
    const gaps = this.feet.map((foot) => goal - foot.angle);
    const way = Math.sign(gaps[0]! + gaps[1]!);
    // Feet that are level: the one on the side it is turning to opens first.
    const lead = way > 0 ? 0 : 1;
    const next = Math.abs(gaps[lead]!) >= Math.abs(gaps[1 - lead]!) - 0.05 ? lead : 1 - lead;
    const gap = Math.abs(gaps[next]!);
    const settling = Math.abs(this.speed) < 0.12 && Math.abs(this.after(10) - this.feet[next]!.angle) < gap + 0.01;
    const ready = this.plan === undefined || this.plan.time >= READY * 0.8;
    if (!ready || gap < (settling && Math.abs(this.after(1) - this.heading) < 0.02 ? 0.04 : 0.2)) return;
    const foot = this.feet[next]!;
    // Small shuffles hardly leave the floor, and neither do the quick ones of a fast drag.
    const height = LIFT * lerp(0.35, 1, Math.min(1, gap / 0.7)) * (1 - 0.8 * MathUtils.smoothstep(Math.abs(this.speed), 1.5, 3.5));
    foot.step = { from: foot.angle, time: 0, length, height };
  }

  /** Puts the weight over the planted foot. */
  private balance(dt: number) {
    let on = this.feet.find((_, i) => this.feet[1 - i]!.step);
    if (!on && this.plan && this.plan.time < READY) {
      const way = this.plan.kind === "back" ? this.plan.to : -this.plan.from;
      on = this.feet[way > 0 ? 1 : 0];
    }
    this.busy.step(on || this.plan || this.hand ? 1 : 0, 0.4, dt);
    const angle = on ? on.angle - this.heading : 0;
    const apart = Math.max(...this.feet.map((foot) => Math.abs(foot.angle - this.heading)));
    const out = on ? (on.side === "l" ? SHIFT : -SHIFT) * Math.max(0, 1 - 3 * apart) : 0;
    this.weightX.step(out * Math.cos(angle), 0.3, dt);
    this.weightZ.step(-out * Math.sin(angle), 0.3, dt);
    this.lead.step(clamp((this.after(0.25) - this.heading) * 0.35, -0.18, 0.18), 0.25, dt);
    this.arms.step(clamp(this.speed * 0.08, -0.16, 0.16), 0.45, dt);
  }

  private pose(bones: ReadonlyMap<string, Bone>) {
    const twist = this.lead.value + this.glance() * GLANCE_TWIST;
    const still =
      this.feet.every((foot) => !foot.step && Math.abs(foot.angle - this.heading) < 1e-4) &&
      [this.weightX.value, this.weightZ.value, twist, this.arms.value, this.busy.value].every((value) => Math.abs(value) < 1e-5);
    if (still) return;

    const bone = (name: string) => bones.get(name)!;
    const hips = bone("hips");
    this.before = POSED.map((name) => ({ bone: bone(name), turn: bone(name).quaternion.clone() }));
    this.hipsBefore.copy(hips.position);

    // Where the clip has the feet, before the hips move.
    const planted = this.feet.map(({ side }) => legNow(bones, side));

    const sway = clamp(1 - this.busy.value, 0, 1);
    hips.position.x *= sway;
    hips.quaternion.slerp(new Quaternion(), 1 - sway);
    hips.position.add(new Vector3(this.weightX.value, -this.weightZ.value));
    const roll = 1.5 * this.weightX.value;
    const trail = TRAIL * ((this.feet[0].angle + this.feet[1].angle) / 2 - this.heading);
    hips.quaternion.premultiply(about("z", roll)).premultiply(about("y", trail));
    // The shoulders go first and lean over the planted foot. The twist is mostly above the waist, so a top's hem stays square to the hips.
    bone("spine").quaternion.premultiply(about("y", twist * 0.15 - trail * 0.3)).premultiply(about("z", -roll * 0.6));
    bone("chest").quaternion.premultiply(about("y", twist * 0.85 - trail * 0.7)).premultiply(about("z", -roll * 0.4 - 2 * this.weightX.value));
    // Hands trail behind.
    bone("upper_arm_l").quaternion.premultiply(about("x", -this.arms.value));
    bone("upper_arm_r").quaternion.premultiply(about("x", this.arms.value));

    this.feet.forEach((foot, i) => this.reach(bones, foot, planted[i]!));
  }

  /** Bends one leg so its foot is where it stands on the floor, whatever the hips are doing. */
  private reach(bones: ReadonlyMap<string, Bone>, { side, angle, lift, step }: Foot, clip: { at: Vector3; turn: Quaternion }) {
    const away = angle - this.heading;
    const part = step ? step.time / step.length : 0;
    const ankle = clip.at.clone().applyAxisAngle(UP, away);
    ankle.y += lift;
    // The heel leaves first and lands first.
    const roll = step ? ((14 * step.height) * Math.sin(2 * Math.PI * part)) / 2 : 0;
    const sole = about("y", away).multiply(about("x", roll)).multiply(clip.turn);

    bendLeg(bones, side, ankle, sole, away);
  }
}
