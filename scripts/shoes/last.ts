// What every shoe shares: the outline of the sole, surfaces built as grids, and sewing.
import { CatmullRomCurve3, Vector3 } from "three";
import { clamp, mix, stitch, type Sheet, type Spot } from "./surface.ts";

/** Half the outline of a sole as x and z from toe to heel. `beyond` carries it on round both ends, so they are smooth. */
export function outline(side: number, half: number[][], beyond: [number[], number[]]) {
  const flip = (list: number[][]) => list.map(([x, z]) => new Vector3(x, 0, z));
  const curve = new CatmullRomCurve3(flip([beyond[0], ...half, beyond[1]]), false, "centripetal");
  const from = 1 / (half.length + 1);
  const dense = Array.from({ length: 601 }, (_, i) => curve.getPoint(mix(from, 1 - from, i / 600)));
  const lengths = [0];
  for (let i = 1; i < dense.length; i++) lengths.push(lengths[i - 1]! + dense[i]!.distanceTo(dense[i - 1]!));
  const total = lengths.at(-1)!;
  const at = (s: number) => {
    const wanted = clamp(s) * total;
    let [low, high] = [0, 600];
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (lengths[middle]! <= wanted) low = middle;
      else high = middle;
    }
    return dense[low]!.clone().lerp(dense[high]!, (wanted - lengths[low]!) / (lengths[high]! - lengths[low]! || 1));
  };
  const out = (s: number) => {
    if (s <= 0) return new Vector3(0, 0, 1);
    if (s >= 1) return new Vector3(0, 0, -1);
    const along = at(s + 0.004).sub(at(s - 0.004)).normalize();
    return new Vector3(-along.z, 0, along.x).multiplyScalar(side);
  };
  return { at, out, total };
}
export type Outline = ReturnType<typeof outline>;

/** Where along a half outline it reaches this z. */
export const alongOf = ({ at }: Outline) => (z: number) => {
  let [low, high] = [0, 1];
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (at(middle).z > z) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
};

export const bezier = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, t: number) => {
  const s = 1 - t;
  return a.clone().multiplyScalar(s * s * s).addScaledVector(b, 3 * s * s * t).addScaledVector(c, 3 * s * t * t).addScaledVector(d, t * t * t);
};

export type Mesh = { position: number[]; uv: number[]; index: number[]; smooth: number[] };

/** Collects the parts of a shoe. `finish` is the last touch to every point, such as the lift of the toe. */
export function builder(finish: (p: Vector3) => Vector3) {
  const mesh: Mesh = { position: [], uv: [], index: [], smooth: [] };
  /** `flip` says which way is outside, so every triangle faces it. Points of one `group` share their shading. */
  const grid = (columns: number[], rows: number[], place: (u: number, v: number) => Vector3, uv: (u: number, v: number) => [number, number], flip: boolean, group: number) => {
    const first = mesh.position.length / 3;
    for (const v of rows)
      for (const u of columns) {
        mesh.position.push(...finish(place(u, v)).toArray());
        mesh.uv.push(...uv(u, v));
        mesh.smooth.push(group);
      }
    for (let j = 0; j < rows.length - 1; j++)
      for (let i = 0; i < columns.length - 1; i++) {
        const a = first + i + j * columns.length;
        const [b, c, d] = [a + 1, a + columns.length, a + columns.length + 1];
        mesh.index.push(...(flip ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
      }
  };
  return { mesh, grid };
}

/** One row of stitches: how far across it a spot is, and how far along. */
export const sew = (spot: Spot, across: number, far: number, thread: [number, number, number], bold = 1) => {
  if (Math.abs(across) > 2.4 * bold) return;
  const { height, thread: body, hole } = stitch(across, far, bold);
  spot.height += height;
  spot.colour = spot.colour.map((c, i) => mix(c, thread[i]! * (1 - 0.6 * hole), Math.max(body, hole))) as typeof thread;
  spot.rough = mix(spot.rough, 0.75, body);
};

/** One part to work out the shade of. `flip` is -1 where the surface's own direction points inwards. */
export type Shaded = { place: (u: number, v: number) => Vector3; columns: number; rows: number; flip: number };
export type Shoe = {
  slug: string;
  spring: (p: Vector3) => Vector3;
  build: (sheet: Sheet) => Mesh;
  // Each shoe has its own parts.
  paint: (sheet: Sheet, open: Record<string, (u: number, v: number) => number>) => void;
  shaded: Record<string, Shaded>;
};
