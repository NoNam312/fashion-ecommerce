// Flat pattern pieces, cut and sewn the way real clothes are.
import { Vector3 } from "three";

export type Point = [x: number, y: number];

/** A smooth line through the given points, as many short segments. */
export function curve(points: Point[], steps = 24): Point[] {
  if (points.length === 2) return points;
  const out: Point[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)]!, points[i]!, points[i + 1]!, points[Math.min(points.length - 1, i + 2)]!];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      out.push(
        [0, 1].map((k) => {
          const [a, b, c, d] = [p0[k]!, p1[k]!, p2[k]!, p3[k]!];
          return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
        }) as Point,
      );
    }
  }
  return [...out, points.at(-1)!];
}

const lengthOf = (line: Point[]) =>
  line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - line[i]![0], p[1] - line[i]![1]), 0);

function resample(line: Point[], count: number): Point[] {
  const total = lengthOf(line);
  const out: Point[] = [line[0]!];
  let walked = 0;
  let next = 1;
  for (let i = 1; i < line.length && next < count; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const step = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (next < count && walked + step >= (total * next) / count) {
      const t = ((total * next) / count - walked) / step;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      next++;
    }
    walked += step;
  }
  return [...out, line.at(-1)!];
}

/** Edges run anticlockwise and join end to end. `place` puts a pattern point on the standing body. */
export type Piece = {
  name: string;
  edges: Record<string, Point[]>;
  place: (x: number, y: number, lift: number) => Vector3;
  /** Edges held still, like a waistband on the hips. */
  pinned?: string[];
  /** Parts held still in the shape `place` gives them, like a ribbed collar or cuff. */
  holds?: (at: Point) => boolean;
};

/** `piece.edge` sewn to `piece.edge`. A leading "-" means the second runs the other way. */
export type Seam = [string, string];

export type Cloth = {
  /** One entry per corner of a pattern piece. Sewn corners share a particle. */
  corners: { piece: number; at: Point; particle: number }[];
  triangles: [number, number, number][];
  start: Vector3[];
  pinned: Set<number>;
};

function inside([x, y]: Point, outline: Point[]) {
  let odd = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [a, b] = [outline[i]!, outline[j]!];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  }
  return odd;
}

/** Bowyer-Watson. Slow but short, and pieces are small. */
function triangulate(points: Point[]): [number, number, number][] {
  const n = points.length;
  const all: Point[] = [
    // A tiny nudge avoids four points on one circle.
    ...points.map(([x, y], i): Point => [x + 1e-6 * Math.sin(i * 12.9898), y + 1e-6 * Math.sin(i * 78.233)]),
    [-50, -50],
    [50, -50],
    [0, 80],
  ];
  type Tri = { v: [number, number, number]; x: number; y: number; r: number };
  const make = (a: number, b: number, c: number): Tri => {
    const [[ax, ay], [bx, by], [cx, cy]] = [all[a]!, all[b]!, all[c]!];
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    const [aa, bb, cc] = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy];
    const x = (aa * (by - cy) + bb * (cy - ay) + cc * (ay - by)) / d;
    const y = (aa * (cx - bx) + bb * (ax - cx) + cc * (bx - ax)) / d;
    return { v: d > 0 ? [a, b, c] : [a, c, b], x, y, r: (ax - x) ** 2 + (ay - y) ** 2 };
  };
  let tris = [make(n, n + 1, n + 2)];
  for (let i = 0; i < n; i++) {
    const [px, py] = all[i]!;
    const edges = new Map<string, [number, number]>();
    tris = tris.filter((t) => {
      if ((px - t.x) ** 2 + (py - t.y) ** 2 >= t.r) return true;
      for (const [a, b] of [[t.v[0], t.v[1]], [t.v[1], t.v[2]], [t.v[2], t.v[0]]] as [number, number][]) {
        if (!edges.delete(`${b},${a}`)) edges.set(`${a},${b}`, [a, b]);
      }
      return false;
    });
    for (const [a, b] of edges.values()) tris.push(make(a, b, i));
  }
  return tris.map((t) => t.v).filter((v) => v.every((i) => i < n));
}

/** Cuts every piece into small triangles about `size` across and sews the seams. */
export function sew(pieces: Piece[], seams: Seam[], size: number): Cloth {
  const lines = new Map<string, Point[]>();
  for (const piece of pieces) for (const [edge, line] of Object.entries(piece.edges)) lines.set(`${piece.name}.${edge}`, line);
  const counts = new Map([...lines].map(([key, line]) => [key, Math.max(1, Math.round(lengthOf(line) / size))]));
  for (const [a, b] of seams) {
    const other = b.replace(/^-/, "");
    if (!lines.has(a) || !lines.has(other)) throw new Error(`No such edge in seam ${a} / ${b}`);
    const count = Math.max(1, Math.round((lengthOf(lines.get(a)!) + lengthOf(lines.get(other)!)) / 2 / size));
    counts.set(a, count);
    counts.set(other, count);
  }

  const corners: { piece: number; at: Point }[] = [];
  const triangles: [number, number, number][] = [];
  const onEdge = new Map<string, number[]>();
  pieces.forEach((piece, p) => {
    const base = corners.length;
    const outline: Point[] = [];
    const starts: [string, number, number][] = [];
    for (const [edge, line] of Object.entries(piece.edges)) {
      const count = counts.get(`${piece.name}.${edge}`)!;
      starts.push([edge, outline.length, count]);
      outline.push(...resample(line, count).slice(0, -1));
    }
    for (const [edge, from, count] of starts) {
      onEdge.set(`${piece.name}.${edge}`, Array.from({ length: count + 1 }, (_, i) => base + ((from + i) % outline.length)));
    }
    const points = [...outline];
    const xs = outline.map((q) => q[0]);
    const ys = outline.map((q) => q[1]);
    const row = size * Math.sqrt(0.75);
    for (let r = 0, y = Math.min(...ys) + row * 0.8; y < Math.max(...ys); y += row, r++) {
      for (let x = Math.min(...xs) + (r % 2 ? size * 0.5 : size); x < Math.max(...xs); x += size) {
        if (!inside([x, y], outline)) continue;
        if (outline.some((q) => Math.hypot(q[0] - x, q[1] - y) < size * 0.68)) continue;
        points.push([x, y]);
      }
    }
    // Pattern pieces run anticlockwise, but the outside of the cloth depends on which way it is wrapped.
    let facing = 0;
    const tris = triangulate(points).filter((v) => {
      const c: Point = [0, 1].map((k) => (points[v[0]]![k]! + points[v[1]]![k]! + points[v[2]]![k]!) / 3) as Point;
      return inside(c, outline);
    });
    for (const v of tris) {
      const [a, b, c] = v.map((i) => piece.place(...points[i]!, 0));
      const out = piece.place(...points[v[0]]!, 0.01).sub(a!);
      facing += Math.sign(b!.sub(a!).cross(c!.sub(a!)).dot(out));
    }
    for (const [a, b, c] of tris) triangles.push(facing >= 0 ? [base + a, base + b, base + c] : [base + a, base + c, base + b]);
    for (const at of points) corners.push({ piece: p, at });
  });

  const parent = corners.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (const [a, b] of seams) {
    const first = onEdge.get(a)!;
    const second = onEdge.get(b.replace(/^-/, ""))!;
    first.forEach((corner, i) => (parent[find(corner)] = find(second[b.startsWith("-") ? second.length - 1 - i : i]!)));
  }
  const ids = new Map<number, number>();
  const sewn = corners.map((corner, i) => {
    const root = find(i);
    if (!ids.has(root)) ids.set(root, ids.size);
    return { ...corner, particle: ids.get(root)! };
  });
  const start = Array.from({ length: ids.size }, () => new Vector3());
  const shares = new Array<number>(ids.size).fill(0);
  // Where a held piece meets a loose one, the held piece decides the spot.
  const held = new Set(sewn.filter(({ piece, at }) => pieces[piece]!.holds?.(at)).map(({ particle }) => particle));
  for (const { piece, at, particle } of sewn) {
    if (held.has(particle) && !pieces[piece]!.holds?.(at)) continue;
    start[particle]!.add(pieces[piece]!.place(...at, 0));
    shares[particle]!++;
  }
  start.forEach((v, i) => v.divideScalar(shares[i]!));
  const pinned = new Set<number>();
  for (const { name, pinned: edges = [] } of pieces) {
    for (const edge of edges) for (const i of onEdge.get(`${name}.${edge}`)!) pinned.add(sewn[i]!.particle);
  }
  held.forEach((particle) => pinned.add(particle));
  return { corners: sewn, triangles, start, pinned };
}

/** Splits every triangle in four. The original corners and particles keep their numbers. */
export function refine(cloth: Cloth, positions: Vector3[]): Cloth {
  const corners = [...cloth.corners];
  const start = positions.map((p) => p.clone());
  const pinned = new Set(cloth.pinned);
  const cornerAt = new Map<string, number>();
  const particleAt = new Map<string, number>();
  const middle = (a: number, b: number) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (cornerAt.has(key)) return cornerAt.get(key)!;
    const [ca, cb] = [corners[a]!, corners[b]!];
    const [pa, pb] = [ca.particle, cb.particle];
    const pair = pa < pb ? `${pa},${pb}` : `${pb},${pa}`;
    if (!particleAt.has(pair)) {
      if (pinned.has(pa) && pinned.has(pb)) pinned.add(start.length);
      particleAt.set(pair, start.length);
      start.push(start[pa]!.clone().add(start[pb]!).multiplyScalar(0.5));
    }
    corners.push({
      piece: ca.piece,
      at: [(ca.at[0] + cb.at[0]) / 2, (ca.at[1] + cb.at[1]) / 2],
      particle: particleAt.get(pair)!,
    });
    cornerAt.set(key, corners.length - 1);
    return corners.length - 1;
  };
  const triangles = cloth.triangles.flatMap(([a, b, c]): [number, number, number][] => {
    const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
    return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
  });
  return { corners, triangles, start, pinned };
}
