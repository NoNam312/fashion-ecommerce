// Sculpts simple garments in code. Used only for the test garments; real ones are modelled in Blender.
//
// Cloth is shaped in the pose the character actually stands in, so folds and drape look right there,
// then every point is taken back to the rig's rest pose for export.
import { AnimationMixer, BufferGeometry, Float32BufferAttribute, Group, Matrix4, Uint16BufferAttribute, Vector3 } from "three";
import { createBaseIdle } from "../src/fitroom/idle/base.ts";
import { BONE_NAMES, createBones, jointAt, mirrorName } from "../src/fitroom/skeleton.ts";

export type Weights = Record<string, number>;
export type Side = 1 | -1;

export const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 before `from`, 1 after `to`, eased between. */
export const ease = (from: number, to: number, x: number) => {
  const t = clamp((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};
/** Smallest of two distances, rounded off where they meet, like fabric joined at a seam. */
const blendMin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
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

/** One raised fold with a shallow dip beside it, running between two spots on a tube. */
export type Crease = {
  from: [angle: number, t: number];
  to: [angle: number, t: number];
  width: number;
  depth: number;
};

export function creaseLift(creases: Crease[], tube: Tube, t: number, angle: number) {
  let lift = 0;
  for (const { from, to, width, depth } of creases) {
    const round = tube.radius((from[1] + to[1]) / 2, (from[0] + to[0]) / 2);
    const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)) * round;
    const [bx, by] = [turn(to[0] - from[0]), to[1] - from[1]];
    const [px, py] = [turn(angle - from[0]), t - from[1]];
    const length = Math.hypot(bx, by);
    const along = (px * bx + py * by) / (length * length);
    if (along <= 0 || along >= 1) continue;
    const aside = (px * by - py * bx) / length;
    const fade = Math.sin(Math.PI * Math.pow(along, 0.75)) ** 1.3;
    lift += depth * fade * (Math.exp(-((aside / width) ** 2)) - 0.55 * Math.exp(-(((aside - 1.7 * width) / width) ** 2)));
  }
  return lift;
}

/** Soft vertical drape: uneven folds that hang from where the cloth is held. */
export const drape = (angle: number, seed: number) =>
  0.55 * Math.sin(5 * angle + seed) + 0.35 * Math.sin(8 * angle + 2.3 * seed) + 0.25 * Math.sin(3 * angle - 1.7 * seed);

/** Cloth bunched up along a limb: slanted rolls that swell and die out on the way round, never full rings. */
export function stack(t: number, angle: number, spacing: number, seed: number) {
  const roll = (gap: number, tilt: number, turn: number) =>
    Math.sin((t / gap) * Math.PI * 2 + tilt * Math.sin(angle + turn) + 0.9 * Math.sin(2 * angle - turn)) *
    (0.5 + 0.5 * Math.sin(angle * 2 + turn * 2 + t * 22));
  return 0.75 * roll(spacing, 2.1, seed) + 0.6 * roll(spacing * 1.37, -1.7, seed + 2.2);
}

/** A finished edge: a slightly thicker band, a stitched groove, then the cloth turned to the inside. */
export type Edge = { band: number; raise: number; thickness: number };
type Row = { t: number; lift: number };

function edgeRows(at: number, inwards: 1 | -1, { band, raise, thickness }: Edge): Row[] {
  const row = (into: number, lift: number): Row => ({ t: at + inwards * into, lift });
  return [
    row(0.03, -thickness),
    row(0.004, -thickness),
    row(0.0004, -thickness * 0.75),
    row(0, raise - thickness * 0.4),
    row(0.0016, raise),
    row(band * 0.5, raise * 1.15),
    row(band - 0.003, raise),
    row(band, -0.0016),
    row(band + 0.004, 0),
  ];
}

export type Panel = {
  tube: Tube;
  sides: number;
  /** Distance between rows of points along the cloth. */
  spacing: number;
  start?: Edge;
  end?: Edge;
  /** Where a seam runs around the panel: a stitched dip with the lapped edge beside it. */
  seam?: number;
  /** Folds, in metres off the plain shape. */
  folds: (t: number, angle: number) => number;
  /** Lets a neckline dip at the front. Returns how far along to move this point. */
  shift?: (t: number, angle: number) => number;
  /** Panels sewn to this one. */
  joins?: { to: Tube; blend: number; upTo?: (t: number) => number }[];
  /** Final say on the position: resting on other cloth, or staying on its own side. */
  settle?: (point: Vector3, t: number, angle: number) => Vector3;
  weights: (point: Vector3, t: number, angle: number) => Weights;
  /** Drops points buried inside a panel this one is sewn to. */
  buried?: (point: Vector3, t: number, angle: number) => boolean;
};

export function buildPanel(panel: Panel, boneOrder: readonly string[]): BufferGeometry {
  const { tube, sides, spacing, start, end } = panel;
  const first = start ? edgeRows(tube.from, 1, start) : [];
  const last = end ? edgeRows(tube.to, -1, end).reverse() : [];
  const [low, high] = [first.at(-1)?.t ?? tube.from, last[0]?.t ?? tube.to];
  const count = Math.max(1, Math.round((high - low) / spacing));
  const middle: Row[] = Array.from({ length: count + 1 }, (_, i) => ({ t: mix(low, high, i / count), lift: 0 }));
  const { seam } = panel;
  const inner =
    seam === undefined
      ? middle
      : [
          ...middle.filter((row) => row.t < seam - 0.009),
          { t: seam - 0.005, lift: 0.0002 },
          { t: seam - 0.001, lift: -0.0022 },
          { t: seam + 0.002, lift: 0.0014 },
          { t: seam + 0.009, lift: 0.0008 },
          ...middle.filter((row) => row.t > seam + 0.014),
        ];
  const rows = [...first.slice(0, -1), ...inner, ...last.slice(1)];

  const place = (row: number, angle: number, settled = true) => {
    const i = clamp(Math.floor(row), 0, rows.length - 2);
    const t = mix(rows[i]!.t, rows[i + 1]!.t, row - i);
    const lift = mix(rows[i]!.lift, rows[i + 1]!.lift, row - i) + panel.folds(t, angle);
    const along = t + (panel.shift?.(t, angle) ?? 0);
    const point = tube.point(along, angle, lift);
    if (!settled) return { point, t };
    const outward = tube.point(along, angle, lift + 0.001).sub(point).normalize();
    for (const { to, blend, upTo } of panel.joins ?? []) {
      const strength = upTo?.(t) ?? 1;
      if (strength === 0) continue;
      let out = 0;
      for (let step = 0; step < 5; step++) {
        const other = to.locate(point.clone().addScaledVector(outward, out)).distance;
        out = clamp(out - blendMin(out, other, blend), 0, blend * 0.5);
      }
      point.addScaledVector(outward, out * strength);
    }
    return { point: panel.settle?.(point, t, angle) ?? point, t };
  };

  const reach = (0.4 * Math.PI * 2) / sides;
  const positions: number[] = [];
  const normals: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  const buried: boolean[] = [];
  for (let r = 0; r < rows.length; r++) {
    for (let s = 0; s < sides; s++) {
      const angle = (s / sides) * Math.PI * 2;
      const { point, t } = place(r, angle);
      buried.push(panel.buried?.(place(r, angle, false).point, t, angle) ?? false);
      const around = place(r, angle + reach).point.sub(place(r, angle - reach).point);
      const [before, after] = [Math.max(0, r - 0.4), Math.min(rows.length - 1, r + 0.4)];
      const along = place(after, angle).point.sub(place(before, angle).point);
      const normal = around.cross(along).multiplyScalar(tube.side).normalize();

      const heaviest = Object.entries(panel.weights(point, t, angle))
        .filter(([, weight]) => weight > 0.002)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4);
      const sum = heaviest.reduce((total, [, weight]) => total + weight, 0);
      const weights = Object.fromEntries(heaviest.map(([bone, weight]) => [bone, weight / sum]));
      const matrix = blendMatrix(weights);
      point.applyMatrix4(matrix.clone().invert());
      // Normals go back through the transpose, which undoes the inverse used for the position.
      normal.transformDirection(matrix.clone().setPosition(0, 0, 0).transpose());
      positions.push(...point.toArray());
      normals.push(...normal.toArray());
      for (let i = 0; i < 4; i++) {
        const entry = Object.entries(weights)[i];
        skinIndex.push(entry ? boneOrder.indexOf(entry[0]) : 0);
        skinWeight.push(entry ? entry[1] : 0);
      }
    }
  }

  const index: number[] = [];
  const alike = (a: number, b: number) =>
    [0, 1, 2].reduce((sum, i) => sum + normals[a * 3 + i]! * normals[b * 3 + i]!, 0);
  const triangle = (a: number, b: number, c: number) => {
    if (buried[a] && buried[b] && buried[c]) return;
    index.push(a, ...(tube.side === 1 ? [b, c] : [c, b]));
  };
  for (let r = 0; r < rows.length - 1; r++) {
    for (let s = 0; s < sides; s++) {
      const [a, b] = [r * sides + s, r * sides + ((s + 1) % sides)];
      const [c, d] = [a + sides, b + sides];
      // Split each square along the fold, not across it. Otherwise diagonal creases come out saw-toothed.
      if (alike(a, d) > alike(b, c)) {
        triangle(a, b, d);
        triangle(a, d, c);
      } else {
        triangle(a, b, c);
        triangle(b, d, c);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("skinIndex", new Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute("skinWeight", new Float32BufferAttribute(skinWeight, 4));
  geometry.setIndex(index);
  return geometry;
}

if (BONE_NAMES.some((name) => !standing.has(name))) throw new Error("Standing pose is missing bones");
