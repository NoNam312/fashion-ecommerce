// Heavy creases that a short drape cannot find by itself, pressed into the settled cloth along drawn lines.
import { Vector3 } from "three";
import { surface } from "./bake.ts";
import type { Cloth, Point } from "./pattern.ts";
import type { Body } from "./simulate.ts";

/** A crease along `line`, in metres on the pattern piece, or on its left-hand twin when the piece is a mirrored one. It fades out at both ends and is steeper on one side. */
export type Fold = { piece: string; line: Point[]; width: number; height: number };
/** An area pushed back behind the cloth around it, such as the denim behind a rip. */
export type Recess = { piece: string; outline: Point[]; depth: number };

const nearest = (line: Point[], [x, y]: Point) => {
  let best = { far: Infinity, side: 1, along: 0 };
  let [walked, total] = [0, 0];
  for (let i = 1; i < line.length; i++) total += Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]);
  for (let i = 1; i < line.length; i++) {
    const [[ax, ay], [bx, by]] = [line[i - 1]!, line[i]!];
    const [dx, dy] = [bx - ax, by - ay];
    const size = Math.hypot(dx, dy);
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (size * size)));
    const far = Math.hypot(x - ax - dx * t, y - ay - dy * t);
    if (far < best.far) best = { far, side: Math.sign(dx * (y - ay) - dy * (x - ax)) || 1, along: (walked + t * size) / total };
    walked += size;
  }
  return best;
};

const inside = (outline: Point[], [x, y]: Point) => {
  let odd = false;
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  });
  return odd;
};

function lift(folds: Fold[], recesses: Recess[], piece: string, at: Point): number {
  const spot: Point = [piece.endsWith("R") && !piece.startsWith("sleeve") ? -at[0] : at[0], at[1]];
  let up = 0;
  for (const { piece: on, line, width, height } of folds) {
    if (on !== piece) continue;
    const { far, side, along } = nearest(line, spot);
    const ends = Math.sin(Math.PI * along) ** 0.7;
    // A long slope up to the crest, a short drop, then a valley.
    const reach = far / (width * (side > 0 ? 1.5 : 0.7));
    if (reach < 1) up += height * ends * (1 - reach) ** 1.6;
    if (side < 0) up -= height * 0.45 * ends * Math.exp(-(((far - width * 0.75) / (width * 0.32)) ** 2));
  }
  for (const { piece: on, outline, depth } of recesses) if (on === piece && inside(outline, spot)) up -= depth;
  return up;
}

export function pressFolds(fine: Cloth, names: string[], positions: Vector3[], body: Body, folds: Fold[], recesses: Recess[] = []): Vector3[] {
  const { normals } = surface(fine, positions);
  const [up, uses] = [new Float64Array(positions.length), new Float64Array(positions.length)];
  for (const { piece, at, particle } of fine.corners) {
    up[particle]! += lift(folds, recesses, names[piece]!, at);
    uses[particle]!++;
  }
  return positions.map((p, i) => {
    let by = up[i]! / uses[i]!;
    // Never push the cloth into the leg.
    if (by < 0) by = -Math.min(-by, Math.max(0, body.distance(p.x, p.y, p.z) - 0.007));
    const moved = p.clone().addScaledVector(normals[i]!, by);
    moved.y = Math.max(0.003, moved.y);
    return moved;
  });
}
