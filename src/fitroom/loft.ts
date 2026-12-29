import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Uint16BufferAttribute, Vector3 } from "three";
import { BONE_NAMES, mirrorName } from "./skeleton";

/** Builds smooth skinned shapes from cross-sections. Used by the stand-in body. */

/** One cross-section: where it sits along the shape, its two radii, and an optional centre offset. */
export type Ring = { t: number; ru: number; rv: number; centre?: [x: number, y: number, z: number] };
/** The bone takes over from the previous one around `from`, blended across `blend` on each side. */
export type Influence = { bone: string; from: number; blend: number };

export type Loft<Part extends string = string> = {
  origin: Vector3;
  direction: Vector3;
  /** Direction of the second radius. The first is at right angles to it. */
  up: Vector3;
  rings: Ring[];
  influences: Influence[];
  /** Which body part each stretch of the shape belongs to, ordered by `until`. */
  parts: { part: Part; until: number }[];
};

const SIDES = 28;
const STEPS = 4;
function smoothstep(value: number, from: number, to: number) {
  if (from === to) return value >= to ? 1 : 0;
  const x = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return x * x * (3 - 2 * x);
}

/** The two bones that move a point at `t`, with weights that add up to 1. */
function weightsAt(t: number, influences: Influence[]) {
  let current = influences[0]!;
  let previous = current;
  let weight = 1;
  for (const next of influences.slice(1)) {
    const amount = smoothstep(t, next.from - next.blend, next.from + next.blend);
    if (amount === 0) break;
    previous = current;
    current = next;
    weight = amount;
  }
  return { bones: [current.bone, previous.bone] as const, weights: [weight, 1 - weight] as const };
}

/** Adds in-between rings so silhouettes are smooth. */
function refine(rings: Ring[]): Ring[] {
  const size = new CatmullRomCurve3(rings.map((r) => new Vector3(r.t, r.ru, r.rv)), false, "catmullrom", 0.5);
  const centre = new CatmullRomCurve3(rings.map((r) => new Vector3(...(r.centre ?? [0, 0, 0]))), false, "catmullrom", 0.5);
  const count = (rings.length - 1) * STEPS;
  return Array.from({ length: count + 1 }, (_, i) => {
    const s = size.getPoint(i / count);
    const c = centre.getPoint(i / count);
    return { t: s.x, ru: Math.max(s.y, 0.001), rv: Math.max(s.z, 0.001), centre: [c.x, c.y, c.z] };
  });
}

export function buildLoft<Part extends string>(
  loft: Loft<Part>,
  mirrored: boolean,
): { part: Part; geometry: BufferGeometry }[] {
  const rings = refine(loft.rings);
  const across = loft.up.clone().cross(loft.direction).normalize();
  const flip = mirrored ? -1 : 1;
  const positions: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];

  const addVertex = (point: Vector3, t: number) => {
    const { bones, weights } = weightsAt(t, loft.influences);
    positions.push(point.x * flip, point.y, point.z);
    const [a, b] = bones.map((name) => BONE_NAMES.indexOf(mirrored ? mirrorName(name) : name));
    skinIndices.push(a!, b!, 0, 0);
    skinWeights.push(weights[0], weights[1], 0, 0);
  };

  const centres = rings.map((ring) =>
    loft.origin.clone().addScaledVector(loft.direction, ring.t).add(new Vector3(...ring.centre!)),
  );
  rings.forEach((ring, i) => {
    for (let side = 0; side < SIDES; side++) {
      const angle = (side / SIDES) * Math.PI * 2;
      const point = centres[i]!
        .clone()
        .addScaledVector(across, Math.cos(angle) * ring.ru)
        .addScaledVector(loft.up, Math.sin(angle) * ring.rv);
      addVertex(point, ring.t);
    }
  });
  const startCap = positions.length / 3;
  addVertex(centres[0]!, rings[0]!.t);
  const endCap = startCap + 1;
  addVertex(centres.at(-1)!, rings.at(-1)!.t);

  const byPart = new Map<Part, number[]>();
  const addTriangle = (t: number, a: number, b: number, c: number) => {
    const { part } = loft.parts.find((p) => t < p.until)!;
    if (!byPart.has(part)) byPart.set(part, []);
    byPart.get(part)!.push(a, ...(mirrored ? [c, b] : [b, c]));
  };
  for (let side = 0; side < SIDES; side++) {
    const next = (side + 1) % SIDES;
    addTriangle(rings[0]!.t, startCap, next, side);
    for (let i = 0; i < rings.length - 1; i++) {
      const [a, b] = [i * SIDES + side, i * SIDES + next];
      const [c, d] = [a + SIDES, b + SIDES];
      const middle = (rings[i]!.t + rings[i + 1]!.t) / 2;
      addTriangle(middle, a, b, c);
      addTriangle(middle, b, d, c);
    }
    const last = (rings.length - 1) * SIDES;
    addTriangle(rings.at(-1)!.t, endCap, last + side, last + next);
  }

  // Work out normals on the whole shape, then split it, so no seam shows between parts.
  const whole = new BufferGeometry();
  whole.setAttribute("position", new Float32BufferAttribute(positions, 3));
  whole.setAttribute("skinIndex", new Uint16BufferAttribute(skinIndices, 4));
  whole.setAttribute("skinWeight", new Float32BufferAttribute(skinWeights, 4));
  whole.setIndex([...byPart.values()].flat());
  whole.computeVertexNormals();

  return [...byPart].map(([part, indices]) => {
    const geometry = new BufferGeometry();
    for (const [name, attribute] of Object.entries(whole.attributes)) geometry.setAttribute(name, attribute);
    geometry.setIndex(indices);
    return { part, geometry };
  });
}
