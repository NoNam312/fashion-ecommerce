// Tubes and joint blends in the pose the character actually stands in, shared by the drape's body and its export.
import { AnimationMixer, Group, Matrix4, Vector3 } from "three";
import { createBaseIdle } from "../src/fitroom/idle/base.ts";
import { createBones, jointAt, mirrorName } from "../src/fitroom/skeleton.ts";

export type Weights = Record<string, number>;
export type Side = 1 | -1;

export const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 before `from`, 1 after `to`, eased between. */
export const ease = (from: number, to: number, x: number) => {
  const t = clamp((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** How far each bone has moved from rest at the start of the idle. */
const standing: ReadonlyMap<string, Matrix4> = (() => {
  const bones = createBones();
  const group = new Group().add(bones.get("root")!);
  const mixer = new AnimationMixer(group);
  mixer.clipAction(createBaseIdle()).play();
  mixer.update(0);
  group.updateMatrixWorld(true);
  return new Map(
    [...bones].map(([name, bone]) => {
      const [x, y, z] = jointAt(name);
      return [name, bone.matrixWorld.clone().multiply(new Matrix4().makeTranslation(-x, -y, -z))];
    }),
  );
})();

export function blendMatrix(weights: Weights): Matrix4 {
  const total = new Matrix4().multiplyScalar(0);
  for (const [bone, weight] of Object.entries(weights)) {
    const from = standing.get(bone)!.elements;
    for (let i = 0; i < 16; i++) total.elements[i]! += from[i]! * weight;
  }
  return total;
}

/** A smooth curve through [t, value] points that never overshoots between them. */
function through(points: [t: number, value: number][]) {
  const slope = points.map((_, i) => {
    if (i === 0 || i === points.length - 1) return 0;
    const [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]!];
    const left = (b[1] - a[1]) / (b[0] - a[0]);
    const right = (c[1] - b[1]) / (c[0] - b[0]);
    return left * right <= 0 ? 0 : (2 * left * right) / (left + right);
  });
  return (t: number) => {
    let i = points.findIndex(([at]) => at > t) - 1;
    if (t <= points[0]![0]) return points[0]![1];
    if (i < 0) i = points.length - 2;
    const [a, b] = [points[i]!, points[i + 1]!];
    const width = b[0] - a[0];
    const s = clamp((t - a[0]) / width);
    const [s2, s3] = [s * s, s * s * s];
    return (
      a[1] * (2 * s3 - 3 * s2 + 1) +
      slope[i]! * width * (s3 - 2 * s2 + s) +
      b[1] * (3 * s2 - 2 * s3) +
      slope[i + 1]! * width * (s3 - s2)
    );
  };
}

/** Where a tube of cloth sits: t along it, half width, half depth, and optional sideways shift. */
export type Ring = [t: number, width: number, depth: number, shiftX?: number, shiftZ?: number];

type TubeOptions = {
  origin: Vector3;
  direction: Vector3;
  rings: Ring[];
  /** Which body bones the middle of the tube follows. */
  follow: (t: number) => Weights;
  side?: Side;
  /** 2 is an ellipse; higher is boxier. */
  square?: number;
};

const Z = new Vector3(0, 0, 1);

/**
 * A tube of cloth around the torso, an arm or a leg.
 * Angle 0 is the outside of a limb (the character's right on the torso), a quarter turn is the front.
 */
export class Tube {
  private options: TubeOptions;
  readonly side: Side;
  readonly from: number;
  readonly to: number;
  private across: Vector3;
  private width: (t: number) => number;
  private depth: (t: number) => number;
  private shiftX: (t: number) => number;
  private shiftZ: (t: number) => number;
  private path: { t: number; at: Vector3 }[];

  constructor(options: TubeOptions) {
    this.options = options;
    const { rings, direction } = options;
    this.side = options.side ?? 1;
    this.across = Z.clone().cross(direction).normalize();
    this.width = through(rings.map((r) => [r[0], r[1]]));
    this.depth = through(rings.map((r) => [r[0], r[2]]));
    this.shiftX = through(rings.map((r) => [r[0], r[3] ?? 0]));
    this.shiftZ = through(rings.map((r) => [r[0], r[4] ?? 0]));
    this.from = rings[0]![0];
    this.to = rings.at(-1)![0];
    this.path = Array.from({ length: 81 }, (_, i) => {
      const t = mix(this.from, this.to, i / 80);
      return { t, at: this.middle(t).applyMatrix4(this.matrix(t)) };
    });
  }

  radius(t: number, angle: number) {
    const n = this.options.square ?? 2;
    const x = Math.abs(Math.cos(angle)) / this.width(t);
    const y = Math.abs(Math.sin(angle)) / this.depth(t);
    return Math.pow(x ** n + y ** n, -1 / n);
  }

  /** The middle of the tube in the standing pose. */
  centre(t: number) {
    return this.middle(t).applyMatrix4(this.matrix(t));
  }

  /** A point on the cloth in the standing pose, `lift` metres off the plain shape. */
  point(t: number, angle: number, lift: number): Vector3 {
    const reach = this.radius(t, angle) + lift;
    const at = this.middle(t, false)
      .addScaledVector(this.across, Math.cos(angle) * reach)
      .addScaledVector(Z, Math.sin(angle) * reach);
    at.x *= this.side;
    return at.applyMatrix4(this.matrix(t));
  }

  /** Where a standing-pose point is relative to this tube. Negative distance is inside. */
  locate(point: Vector3) {
    let best = Infinity;
    let t = this.from;
    for (let i = 0; i < this.path.length - 1; i++) {
      const [a, b] = [this.path[i]!, this.path[i + 1]!];
      const step = b.at.clone().sub(a.at);
      const along = clamp(point.clone().sub(a.at).dot(step) / step.lengthSq());
      const gap = a.at.clone().addScaledVector(step, along).distanceToSquared(point);
      if (gap < best) {
        best = gap;
        t = mix(a.t, b.t, along);
      }
    }
    const local = point.clone().applyMatrix4(this.matrix(t).invert());
    local.x *= this.side;
    local.sub(this.middle(t, false));
    const [x, z] = [local.dot(this.across), local.dot(Z)];
    const angle = Math.atan2(z, x);
    const slope = (this.radius(t + 0.004, angle) - this.radius(t - 0.004, angle)) / 0.008;
    const flat = (Math.hypot(x, z) - this.radius(t, angle)) / Math.hypot(1, slope);
    const past = Math.abs(local.dot(this.options.direction));
    return { t, angle, distance: past > 0.002 ? Math.hypot(Math.max(flat, 0), past) : flat };
  }

  private middle(t: number, mirrored = true) {
    const at = this.options.origin.clone().addScaledVector(this.options.direction, t);
    at.x += this.shiftX(t);
    at.z += this.shiftZ(t);
    if (mirrored) at.x *= this.side;
    return at;
  }

  private matrix(t: number) {
    const weights = this.options.follow(t);
    if (this.side === 1) return blendMatrix(weights);
    return blendMatrix(Object.fromEntries(Object.entries(weights).map(([bone, w]) => [mirrorName(bone), w])));
  }
}
