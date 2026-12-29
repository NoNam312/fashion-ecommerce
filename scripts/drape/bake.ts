// Turns the settled cloth into a light model plus texture maps that carry the finer folds.
import { BufferAttribute, BufferGeometry, Vector3 } from "three";
import { blendMatrix, type Weights } from "../cloth.ts";
import type { Design } from "./garments.ts";
import type { Cloth, Point } from "./pattern.ts";
import { mix } from "./figure.ts";
import type { Body } from "./simulate.ts";

export const surface = (cloth: Cloth, positions: Vector3[]) => {
  const normals = positions.map(() => new Vector3());
  const around = positions.map(() => new Set<number>());
  for (const triangle of cloth.triangles) {
    const [a, b, c] = triangle.map((i) => cloth.corners[i]!.particle) as [number, number, number];
    const face = positions[b]!.clone().sub(positions[a]!).cross(positions[c]!.clone().sub(positions[a]!));
    for (const i of [a, b, c]) normals[i]!.add(face);
    around[a]!.add(b).add(c);
    around[b]!.add(a).add(c);
    around[c]!.add(a).add(b);
  }
  normals.forEach((n) => n.normalize());
  return { normals, around: around.map((set) => [...set]) };
};

/** How open to the sky each particle is, 0 to 1, by marching short rays through a grid. */
function openness(positions: Vector3[], normals: Vector3[], body: Body, sleeves: Set<number>, trunk: Set<number>): number[] {
  const cell = 0.009;
  const key = (x: number, y: number, z: number) =>
    (Math.floor(x / cell) + 512) * 1048576 + (Math.floor(y / cell) + 512) * 1024 + (Math.floor(z / cell) + 512);
  const filledBy = (own: Set<number>) => new Set([...own].map((i) => key(positions[i]!.x, positions[i]!.y, positions[i]!.z)));
  const [bySleeve, byTrunk] = [filledBy(sleeves), filledBy(trunk)];
  const rays = Array.from({ length: 36 }, (_, i) => {
    const y = 1 - (2 * i + 1) / 36;
    const turn = i * 2.39996;
    return new Vector3(Math.cos(turn) * Math.sqrt(1 - y * y), y, Math.sin(turn) * Math.sqrt(1 - y * y));
  });
  return positions.map((p, i) => {
    let [open, total] = [0, 0];
    const [own, other] = trunk.has(i) ? [byTrunk, bySleeve] : [bySleeve, byTrunk];
    for (const ray of rays) {
      const facing = ray.dot(normals[i]!);
      if (facing < 0.15) continue;
      total += facing;
      let clear = 1;
      for (let d = 0.024; d < 0.16; d += cell) {
        const [x, y, z] = [p.x + ray.x * d, p.y + ray.y * d, p.z + ray.z * d];
        const at = key(x, y, z);
        // Arms move, so a sleeve and the body only shade each other lightly. The scene's own light does the rest.
        if (other.has(at) && !own.has(at)) {
          clear = mix(0.7, 1, d / 0.16);
          break;
        }
        if (y < 0 || own.has(at) || body.distance(x, y, z) < 0) {
          clear = d / 0.16;
          break;
        }
      }
      open += facing * clear;
    }
    return open / total;
  });
}

const smooth = (values: number[], around: number[][], times: number) => {
  for (let t = 0; t < times; t++) {
    values = values.map((v, i) => (v + around[i]!.reduce((sum, j) => sum + values[j]!, 0)) / (1 + around[i]!.length));
  }
  return values;
};

/** `folds` holds the normal map. `wear` holds openness, how much each spot sticks out, then its height next to the cloth 3 cm around it. Both are RGBA. */
export type Maps = { width: number; height: number; folds: Uint8Array; wear: Uint8Array };

export function bakeMaps(design: Design, low: Cloth, fine: Cloth, positions: Vector3[], body: Body): Maps {
  const { sheet, pieces } = design;
  const scale = 1024 / Math.max(sheet.width, sheet.height);
  const [width, height] = [Math.round(sheet.width * scale), Math.round(sheet.height * scale)];
  const base = surface(low, positions.slice(0, low.start.length));
  const { normals, around } = surface(fine, positions);
  const on = (sleeve: boolean) => new Set(fine.corners.filter(({ piece }) => pieces[piece]!.name.startsWith("sleeve") === sleeve).map(({ particle }) => particle));
  const open = smooth(openness(positions, normals, body, on(true), on(false)), around, 3);
  const bulge = smooth(
    positions.map((p, i) => {
      const middle = around[i]!.reduce((sum, j) => sum.add(positions[j]!), new Vector3()).divideScalar(around[i]!.length);
      return p.clone().sub(middle).dot(normals[i]!) * 1000;
    }),
    around,
    5,
  );

  // Rays miss folds narrower than 2 cm, so their shadows come from how far each point sits below its surroundings.
  let level = positions;
  for (let pass = 0; pass < 14; pass++) {
    level = level.map((p, i) => around[i]!.reduce((sum, j) => sum.add(level[j]!), p.clone()).divideScalar(around[i]!.length + 1));
  }
  const depth = smooth(positions.map((p, i) => p.clone().sub(level[i]!).dot(normals[i]!) * 60), around, 1);

  const folds = new Uint8Array(width * height * 4);
  const wear = new Uint8Array(width * height * 4);
  const spot = (corner: number): Point => {
    const { piece, at } = low.corners[corner]!;
    const [ox, oy] = sheet.at[pieces[piece]!.name]!;
    return [(at[0] + ox) * scale, height - (at[1] + oy) * scale];
  };
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

  low.triangles.forEach((triangle, t) => {
    const [[ax, ay], [bx, by], [cx, cy]] = triangle.map(spot) as [Point, Point, Point];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (area === 0) return;
    const ids = triangle.map((i) => low.corners[i]!.particle);
    const [pa, pb, pc] = ids.map((i) => positions[i]!) as [Vector3, Vector3, Vector3];
    const [e1, e2] = [pb.clone().sub(pa), pc.clone().sub(pa)];
    // refine() splits each triangle into these four, in this order.
    const children = [0, 1, 2, 3].map((k) => fine.triangles[t * 4 + k]!.map((i) => fine.corners[i]!.particle));

    for (let y = Math.floor(Math.min(ay, by, cy)); y <= Math.ceil(Math.max(ay, by, cy)); y++) {
      for (let x = Math.floor(Math.min(ax, bx, cx)); x <= Math.ceil(Math.max(ax, bx, cx)); x++) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const [px, py] = [x + 0.5, y + 0.5];
        const wb = ((px - ax) * (cy - ay) - (py - ay) * (cx - ax)) / area;
        const wc = ((bx - ax) * (py - ay) - (by - ay) * (px - ax)) / area;
        const wa = 1 - wb - wc;
        if (Math.min(wa, wb, wc) < -1e-6) continue;
        const [child, share] =
          wa > 0.5
            ? [children[0]!, [2 * wa - 1, 2 * wb, 2 * wc]]
            : wb > 0.5
              ? [children[1]!, [2 * wa, 2 * wb - 1, 2 * wc]]
              : wc > 0.5
                ? [children[2]!, [2 * wa, 2 * wb, 2 * wc - 1]]
                : [children[3]!, [1 - 2 * wc, 1 - 2 * wa, 1 - 2 * wb]];
        const blend = (list: Vector3[], at: number[], by: number[]) =>
          at.reduce((sum, i, k) => sum.addScaledVector(list[i]!, by[k]!), new Vector3()).normalize();
        const n = blend(base.normals, ids, [wa, wb, wc]);
        const target = blend(normals, child, share);
        // The same frame three.js works out in its shader when a model has no tangents.
        const [q1, q0] = [e2.clone().cross(n), n.clone().cross(e1)];
        const tangent = q1.clone().multiplyScalar(bx - ax).addScaledVector(q0, cx - ax);
        const bitangent = q1.multiplyScalar(by - ay).addScaledVector(q0, cy - ay);
        const longest = Math.sqrt(Math.max(tangent.lengthSq(), bitangent.lengthSq())) || 1;
        const sign = Math.sign(area) * Math.sign(e1.clone().cross(e2).dot(n) || 1) * Math.sign(area);
        tangent.multiplyScalar(sign / longest);
        bitangent.multiplyScalar(sign / longest);
        // Solve target = a * tangent + b * bitangent + c * normal.
        const [tt, tb, bb] = [tangent.lengthSq(), tangent.dot(bitangent), bitangent.lengthSq()];
        const [dt, db] = [target.dot(tangent), target.dot(bitangent)];
        const det = tt * bb - tb * tb;
        if (det < 1e-6) continue;
        const map = new Vector3((dt * bb - db * tb) / det, (db * tt - dt * tb) / det, Math.max(0.2, target.dot(n))).normalize();
        const o = (x + y * width) * 4;
        folds.set([byte(map.x * 0.5 + 0.5), byte(map.y * 0.5 + 0.5), byte(map.z * 0.5 + 0.5), 255], o);
        const mixIn = (list: number[]) => child.reduce((sum, i, k) => sum + list[i]! * share[k]!, 0);
        wear.set([byte(mixIn(open)), byte(0.5 + mixIn(bulge) * 0.5), byte(0.5 + mixIn(depth) * 0.5), 255], o);
      }
    }
  });

  // Spread the colours past each piece's edge so seams don't pick up the gaps between pieces.
  for (const map of [folds, wear]) {
    for (let pass = 0; pass < 6; pass++) {
      const before = map.slice();
      for (let i = 0; i < width * height; i++) {
        if (before[i * 4 + 3] !== 0) continue;
        const x = i % width;
        const next = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width].find((j) => j >= 0 && before[j * 4 + 3]);
        if (next !== undefined) map.set(before.subarray(next * 4, next * 4 + 4), i * 4);
      }
    }
    for (let i = 0; i < width * height; i++) if (map[i * 4 + 3] === 0) map.set(map === folds ? [128, 128, 255, 255] : [255, 128, 128, 255], i * 4);
  }
  return { width, height, folds, wear };
}

const fourLargest = (own: Weights, allowed: (bone: string) => boolean = () => true): Weights => {
  const kept = Object.entries(own)
    .filter(([bone, w]) => w > 1e-4 && allowed(bone))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  const total = kept.reduce((sum, [, w]) => sum + w, 0);
  return Object.fromEntries(kept.map(([bone, w]) => [bone, w / total]));
};

/** Points at most `step` apart, keeping the line's own corners where it turns sharply. */
function evenly(line: Point[], step: number): Point[] {
  const out: Point[] = [line[0]!];
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [out.at(-1)!, line[i]!];
    const far = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (far < step * 0.75 && i < line.length - 1) continue;
    const pieces = Math.max(1, Math.round(far / step));
    for (let k = 1; k <= pieces; k++) out.push([p[0] + ((q[0] - p[0]) * k) / pieces, p[1] + ((q[1] - p[1]) * k) / pieces]);
  }
  return out;
}

/** Turns each triangle so its front agrees with its normals. */
function faceOutward(position: number[], normal: number[], index: number[]) {
  const at = (list: number[], i: number) => new Vector3().fromArray(list, i * 3);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t]!, index[t + 1]!, index[t + 2]!];
    const face = at(position, b).sub(at(position, a)).cross(at(position, c).sub(at(position, a)));
    if (face.dot(at(normal, a).add(at(normal, b)).add(at(normal, c))) < 0) [index[t + 1], index[t + 2]] = [c, b];
  }
}

const HEM = 0.0028;
/** The lining is one plain colour, so its patch on the sheet is this much smaller than the real piece. */
export const LINING_SCALE = 0.2;

/** The model itself: rest pose, bone weights, texture coordinates and a turned edge on every opening. */
export function buildModel(design: Design, cloth: Cloth, standing: Vector3[], boneOrder: readonly string[]): BufferGeometry {
  const { normals, around } = surface(cloth, standing);

  // Decide which bones each point follows, then blur across the cloth so joints bend softly.
  let weights: Weights[] = standing.map(() => ({}));
  for (const { piece, at, particle } of cloth.corners) {
    for (const [bone, w] of Object.entries(design.follow(design.pieces[piece]!.name, at, standing[particle]!))) {
      weights[particle]![bone] = (weights[particle]![bone] ?? 0) + w;
    }
  }
  for (let pass = 0; pass < 10; pass++) {
    weights = weights.map((own, i) => {
      const sum: Weights = {};
      for (const from of [own, ...around[i]!.map((j) => weights[j]!)]) {
        const total = Object.values(from).reduce((a, b) => a + b, 0);
        for (const [bone, w] of Object.entries(from)) sum[bone] = (sum[bone] ?? 0) + w / total;
      }
      return sum;
    });
  }
  const on = standing.map(() => new Set<string>());
  for (const { piece, particle } of cloth.corners) on[particle]!.add(design.pieces[piece]!.name);
  weights = weights.map((own, i) => fourLargest(own, (bone) => !design.keepOut?.(bone, [...on[i]!], standing[i]!)));

  const out = { position: [] as number[], normal: [] as number[], uv: [] as number[], skinIndex: [] as number[], skinWeight: [] as number[] };
  const place = (own: Weights, piece: number, spot: Point, at: Vector3, normal: Vector3, swatch?: Point) => {
    const matrix = blendMatrix(own);
    out.position.push(...at.clone().applyMatrix4(matrix.clone().invert()).toArray());
    // Normals go through the inverse of the inverse, transposed.
    const e = matrix.elements;
    const { x, y, z } = normal;
    const rest = new Vector3(e[0]! * x + e[1]! * y + e[2]! * z, e[4]! * x + e[5]! * y + e[6]! * z, e[8]! * x + e[9]! * y + e[10]! * z);
    out.normal.push(...rest.normalize().toArray());
    const [ox, oy] = swatch ?? design.sheet.at[design.pieces[piece]!.name]!;
    out.uv.push((spot[0] + ox) / design.sheet.width, 1 - (spot[1] + oy) / design.sheet.height);
    const list = Object.entries(own);
    for (let k = 0; k < 4; k++) {
      out.skinIndex.push(list[k] ? boneOrder.indexOf(list[k]![0]) : 0);
      out.skinWeight.push(list[k]?.[1] ?? 0);
    }
    return out.position.length / 3 - 1;
  };
  const add = (particle: number, corner: number, shift: Point, at: Vector3, normal: Vector3) => {
    const { piece, at: spot } = cloth.corners[corner]!;
    return place(weights[particle]!, piece, [spot[0] + shift[0], spot[1] + shift[1]], at, normal);
  };
  cloth.corners.forEach(({ particle }, i) => add(particle, i, [0, 0], standing[particle]!, normals[particle]!));
  const index = cloth.triangles.flat();

  const uses = new Map<string, { corners: [number, number]; inner: number; count: number }>();
  for (const [a, b, c] of cloth.triangles) {
    for (const [i, j, k] of [[a, b, c], [b, c, a], [c, a, b]] as const) {
      const [p, q] = [cloth.corners[i]!.particle, cloth.corners[j]!.particle];
      const key = p < q ? `${p},${q}` : `${q},${p}`;
      const use = uses.get(key);
      if (use) use.count++;
      else uses.set(key, { corners: [i, j], inner: k, count: 1 });
    }
  }
  const edges = [...uses.values()].filter((use) => use.count === 1);
  const inward = new Map<number, Vector3>();
  const inwardFlat = new Map<number, Point>();
  for (const { corners, inner } of edges) {
    for (const corner of corners) {
      const [here, there] = [cloth.corners[corner]!, cloth.corners[inner]!];
      const toward = inward.get(here.particle) ?? new Vector3();
      inward.set(here.particle, toward.add(standing[there.particle]!).sub(standing[here.particle]!));
      const flat = inwardFlat.get(corner) ?? [0, 0];
      inwardFlat.set(corner, [flat[0] + there.at[0] - here.at[0], flat[1] + there.at[1] - here.at[1]]);
    }
  }
  const rims = new Map<number, [number, number, number]>();
  const rim = (corner: number) => {
    if (!rims.has(corner)) {
      const { particle } = cloth.corners[corner]!;
      const n = normals[particle]!;
      const into = inward.get(particle)!.clone();
      into.addScaledVector(n, -into.dot(n)).normalize();
      const flat = inwardFlat.get(corner)!;
      const size = Math.hypot(...flat) || 1;
      const shift = (by: number): Point => [(flat[0] / size) * by, (flat[1] / size) * by];
      const p = standing[particle]!;
      rims.set(corner, [
        add(particle, corner, [0, 0], p, n.clone().sub(into)),
        add(particle, corner, shift(0.003), p.clone().addScaledVector(n, -HEM), n.clone().negate().sub(into)),
        add(particle, corner, shift(0.011), p.clone().addScaledVector(n, -HEM * 1.5).addScaledVector(into, 0.008), n.clone().negate()),
      ]);
    }
    return rims.get(corner)!;
  };
  for (const { corners: [a, b] } of edges) {
    const [from, to] = [rim(a), rim(b)];
    for (let k = 0; k < 2; k++) index.push(from[k]!, from[k + 1]!, to[k]!, to[k]!, from[k + 1]!, to[k + 1]!);
  }

  // Seams, loops and bands: narrow ridges that follow the settled cloth.
  const byPiece = design.pieces.map((_, p) => cloth.triangles.filter(([a]) => cloth.corners[a]!.piece === p));
  const onCloth = (piece: number, [x, y]: Point) => {
    let best = { worst: -Infinity, ids: [0, 0, 0], shares: [1, 0, 0] };
    for (const triangle of byPiece[piece]!) {
      const [a, b, c] = triangle.map((i) => cloth.corners[i]!.at) as [Point, Point, Point];
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const wb = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area;
      const wc = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
      const shares = [1 - wb - wc, wb, wc];
      const worst = Math.min(...shares);
      if (worst > best.worst) best = { worst, ids: triangle.map((i) => cloth.corners[i]!.particle), shares };
    }
    // Keep points that fall just outside on the edge of the piece.
    const inside = best.shares.map((s) => Math.max(0, s));
    const total = inside.reduce((a, b) => a + b, 0);
    const at = new Vector3();
    const normal = new Vector3();
    const own: Weights = {};
    best.ids.forEach((id, k) => {
      const share = inside[k]! / total;
      at.addScaledVector(standing[id]!, share);
      normal.addScaledVector(normals[id]!, share);
      for (const [bone, w] of Object.entries(weights[id]!)) own[bone] = (own[bone] ?? 0) + w * share;
    });
    return { at, normal: normal.normalize(), own: fourLargest(own) };
  };
  for (const { piece: name, line, width, height, flat, lean: slant = 0 } of design.trims) {
    const piece = design.pieces.findIndex((p) => p.name === name);
    const path = evenly(line, 0.0165);
    const profile = flat ? [[-1, -0.3], [-0.92, 1], [0.92, 1], [1, -0.3]] : [[-1, -0.3], [0, 1], [1, -0.3]];
    let last: number[] | undefined;
    path.forEach(([x, y], i) => {
      const [a, b] = [path[Math.max(0, i - 1)]!, path[Math.min(path.length - 1, i + 1)]!];
      const size = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const side: Point = [-(b[1] - a[1]) / size, (b[0] - a[0]) / size];
      const slide = i === path.length - 1 ? slant * Math.sign(side[1]) : 0;
      const spots = profile.map(([s]): Point => {
        const by = s! * width * 0.5;
        return [x + (side[0] - side[1] * slide) * by, y + (side[1] + side[0] * slide) * by];
      });
      const found = spots.map((spot) => onCloth(piece, spot));
      const across = found.at(-1)!.at.clone().sub(found[0]!.at).normalize();
      const row = found.map(({ at, normal, own }, k) => {
        const [s, up] = profile[k] as [number, number];
        const lean = normal.clone().addScaledVector(across, s * 0.8);
        return place(own, piece, spots[k]!, at.addScaledVector(normal, up * height), lean);
      });
      if (last) for (let k = 0; k + 1 < row.length; k++) index.push(last[k]!, row[k]!, last[k + 1]!, last[k + 1]!, row[k]!, row[k + 1]!);
      last = row;
    });
  }
  for (const { name, side, cols, rows, at } of design.patches ?? []) {
    const flip = side === "L" ? 1 : -1;
    const [front, back] = [`front${side}`, `back${side}`].map((leg) => design.pieces.findIndex((p) => p.name === leg)) as [number, number];
    const seamAt = (y: number) => {
      const line = design.pieces[front]!.edges.outer!;
      const i = Math.max(1, line.findIndex((p, k) => k > 0 && (line[k - 1]![1] - y) * (p[1] - y) <= 0));
      const [a, b] = [line[i - 1]!, line[i]!];
      return Math.abs(a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1] || 1));
    };
    const spots = rows.map((b) =>
      cols.map((a) => {
        const { across, y, up } = at(a, b);
        return { ...onCloth(across >= 0 ? front : back, [flip * (seamAt(y) - Math.abs(across)), y]), up, uv: [a, b] as Point };
      }),
    );
    // Pocket cloth is stiff: it bridges the small folds under it and only follows the big shape of the leg.
    let even = spots.map((row) => row.map((s) => ({ at: s.at.clone(), normal: s.normal.clone() })));
    for (let pass = 0; pass < 4; pass++) {
      even = even.map((row, r) =>
        row.map((here, c) => {
          const next = [even[r - 1]?.[c], even[r + 1]?.[c], row[c - 1], row[c + 1]].filter((n) => n !== undefined);
          const normal = next.reduce((sum, n) => sum.add(n.normal), here.normal.clone()).normalize();
          if (next.length < 4) return { at: here.at, normal };
          return { at: next.reduce((sum, n) => sum.add(n.at), here.at.clone()).divideScalar(5), normal };
        }),
      );
    }
    const placed = even.map((row, r) =>
      row.map(({ at: base, normal }, c) => {
        const { at: cloth, up } = spots[r]![c]!;
        const point = base.clone().addScaledVector(normal, up);
        const clear = point.clone().sub(cloth).dot(normal);
        return up > 0 ? point.addScaledVector(normal, Math.max(0, Math.min(up, 0.006) - clear)) : point;
      }),
    );
    const ids = placed.map((row, r) =>
      row.map((point, c) => {
        const across = placed[r]![Math.min(cols.length - 1, c + 1)]!.clone().sub(placed[r]![Math.max(0, c - 1)]!);
        const upward = placed[Math.min(rows.length - 1, r + 1)]![c]!.clone().sub(placed[Math.max(0, r - 1)]![c]!);
        const { own, uv } = spots[r]![c]!;
        return place(own, front, uv, point, across.cross(upward).normalize(), design.sheet.at[name]!);
      }),
    );
    for (let r = 0; r + 1 < rows.length; r++)
      for (let c = 0; c + 1 < cols.length; c++) index.push(ids[r]![c]!, ids[r]![c + 1]!, ids[r + 1]![c]!, ids[r + 1]![c]!, ids[r]![c + 1]!, ids[r + 1]![c + 1]!);
  }
  for (const { piece: name, at, radius, height, lift = 0 } of design.studs ?? []) {
    const piece = design.pieces.findIndex((p) => p.name === name);
    const { at: base, normal, own } = onCloth(piece, at);
    const across = onCloth(piece, [at[0] + 0.004, at[1]]).at.sub(onCloth(piece, [at[0] - 0.004, at[1]]).at);
    across.addScaledVector(normal, -across.dot(normal)).normalize();
    const along = normal.clone().cross(across);
    const point = (turn: number, reach: number, up: number, lean: number) => {
      const out2 = across.clone().multiplyScalar(Math.cos(turn)).addScaledVector(along, Math.sin(turn));
      return place(
        own,
        piece,
        [at[0] + Math.cos(turn) * radius * reach, at[1] + Math.sin(turn) * radius * reach],
        base.clone().addScaledVector(out2, radius * reach).addScaledVector(normal, lift + height * up),
        normal.clone().addScaledVector(out2, lean),
      );
    };
    const sides = 10;
    const rows = [[1, -0.4, 2], [0.72, 0.8, 0.8]].map(([reach, up, lean]) =>
      Array.from({ length: sides }, (_, i) => point((i / sides) * Math.PI * 2, reach!, up!, lean!)),
    );
    const top = point(0, 0, 1, 0);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      const [outer, inner] = rows as [number[], number[]];
      index.push(outer[i]!, outer[j]!, inner[i]!, inner[i]!, outer[j]!, inner[j]!, inner[i]!, inner[j]!, top);
    }
  }
  if (design.star) {
    const { piece: name, at, radius, height, swatch } = design.star;
    const piece = design.pieces.findIndex((p) => p.name === name);
    const { at: base, normal, own } = onCloth(piece, at);
    const up = new Vector3(0, 1, 0).addScaledVector(normal, -normal.y).normalize();
    const side = up.clone().cross(normal);
    const sides = 32;
    const point = (i: number, reach: number, rise: number, lean: number) => {
      const turn = (i / sides) * Math.PI * 2;
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      // Four thin arms with hollow sides between them.
      const far = radius * reach * (Math.abs(c) ** 0.5 + Math.abs(s) ** 0.5) ** (-1 / 0.5);
      const out2 = side.clone().multiplyScalar(c).addScaledVector(up, s);
      // Each arm has a ridge, so its two flanks face opposite ways.
      const flank = side.clone().multiplyScalar(-s).addScaledVector(up, c).multiplyScalar(Math.sin(turn * 4) * 0.8);
      return place(own, piece, [c * far * 0.6, s * far * 0.6], base.clone().addScaledVector(out2, far).addScaledVector(normal, 0.0012 + height * rise), normal.clone().addScaledVector(out2, lean).add(flank), swatch);
    };
    const rows = [[1, -0.2, 0.5], [0.94, 0.3, 0.3], [0.45, 0.72, 0.15]].map(([reach, rise, lean]) => Array.from({ length: sides }, (_, i) => point(i, reach!, rise!, lean!)));
    const top = point(0, 0, 1, 0);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      for (let r = 0; r + 1 < rows.length; r++) index.push(rows[r]![i]!, rows[r]![j]!, rows[r + 1]![i]!, rows[r + 1]![i]!, rows[r]![j]!, rows[r + 1]![j]!);
      index.push(rows.at(-1)![i]!, rows.at(-1)![j]!, top);
    }
  }
  if (design.lining) {
    const { pieces, swatch } = design.lining;
    const lined = cloth.triangles.filter(([a]) => pieces.includes(design.pieces[cloth.corners[a]!.piece]!.name));
    const inside = new Map<number, number>();
    const inner = (corner: number) => {
      if (!inside.has(corner)) {
        const { particle, piece, at } = cloth.corners[corner]!;
        const n = normals[particle]!;
        const spot: Point = [Math.abs(at[0]) * LINING_SCALE, at[1] * LINING_SCALE];
        inside.set(corner, place(weights[particle]!, piece, spot, standing[particle]!.clone().addScaledVector(n, -0.0022), n.clone().negate(), swatch));
      }
      return inside.get(corner)!;
    };
    for (const [a, b, c] of lined) index.push(inner(a), inner(c), inner(b));
  }
  if (design.label) {
    const { piece: name, at: [x, y], width, height, swatch } = design.label;
    const piece = design.pieces.findIndex((p) => p.name === name);
    // Several rows, so it follows the hollow of the neck instead of cutting through the cloth.
    const rows = [0, 0.25, 0.5, 0.75, 1].map((v) =>
      [0, 0.5, 1].map((u) => {
        const { at, normal, own } = onCloth(piece, [x + (u - 0.5) * width, y - v * height]);
        return place(own, piece, [u * width, (1 - v) * height], at.addScaledVector(normal, -0.004), normal.negate(), swatch);
      }),
    );
    for (let r = 0; r + 1 < rows.length; r++)
      for (let k = 0; k < 2; k++) index.push(rows[r]![k]!, rows[r]![k + 1]!, rows[r + 1]![k]!, rows[r + 1]![k]!, rows[r]![k + 1]!, rows[r + 1]![k + 1]!);
  }
  for (const { piece: name, at: from, width, length, lies } of design.pulls ?? []) {
    const piece = design.pieces.findIndex((p) => p.name === name);
    const { at, normal, own } = onCloth(piece, from);
    const side = new Vector3(0, 1, 0).cross(normal).normalize();
    // Narrow at the slider, wider at the tip, and thick enough to catch the light.
    const rows = [[0, 0.55], [0.7, 1], [1, 0.8]].map(([down, wide]) =>
      [[-1, 0.0035], [-0.7, 0.0055], [0.7, 0.0055], [1, 0.0035]].map(([s, up]) =>
        place(
          own,
          piece,
          [from[0] + 0.0015 + s! * 0.0012, from[1] + 0.004],
          (lies ? onCloth(piece, [from[0], from[1] - down! * length]).at.addScaledVector(normal, 0.003) : at.clone().add(new Vector3(0, -down! * length, 0)))
            .addScaledVector(side, s! * wide! * width * 0.5)
            .addScaledVector(normal, up!),
          normal.clone().addScaledVector(side, s! * 0.8),
        ),
      ),
    );
    for (let r = 0; r + 1 < rows.length; r++)
      for (let k = 0; k < 3; k++) {
        const [p, q] = [rows[r]!, rows[r + 1]!];
        index.push(p[k]!, q[k]!, p[k + 1]!, p[k + 1]!, q[k]!, q[k + 1]!);
      }
  }
  for (const { piece: name, at: from, width, drop, like } of design.rings ?? []) {
    const { at, normal, own } = onCloth(design.pieces.findIndex((p) => p.name === name), from);
    const metal = design.studs![like]!;
    const metalPiece = design.pieces.findIndex((p) => p.name === metal.piece);
    const side = new Vector3(0, 1, 0).cross(normal).normalize();
    const wire = 0.0013;
    // Down one side, round the bottom, and back along the flat top.
    const bend = 10;
    const path = Array.from({ length: bend + 1 }, (_, i): Point => {
      const turn = (i / bend) * Math.PI;
      return [Math.cos(turn) * width * 0.5, -Math.sin(turn) * drop];
    });
    const centre = at.clone().addScaledVector(normal, 0.0065);
    const rows = path.map(([x, y], i) => {
      const [a, b] = [path[(i + bend) % (bend + 1)]!, path[(i + 1) % (bend + 1)]!];
      const size = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const out2 = side.clone().multiplyScalar(-(b[1] - a[1]) / size).add(new Vector3(0, (b[0] - a[0]) / size, 0));
      const spot = centre.clone().addScaledVector(side, x).add(new Vector3(0, y, 0));
      return Array.from({ length: 4 }, (_, k) => {
        const [c, s] = [Math.cos((k * Math.PI) / 2), Math.sin((k * Math.PI) / 2)];
        const facing = out2.clone().multiplyScalar(c).addScaledVector(normal, s);
        const uv: Point = [metal.at[0] + metal.radius * (0.62 + c * 0.05), metal.at[1] + metal.radius * s * 0.05];
        return place(own, metalPiece, uv, spot.clone().addScaledVector(facing, wire), facing);
      });
    });
    rows.forEach((row, i) => {
      const after = rows[(i + 1) % rows.length]!;
      for (let k = 0; k < 4; k++) {
        const j = (k + 1) % 4;
        index.push(row[k]!, after[k]!, row[j]!, row[j]!, after[k]!, after[j]!);
      }
    });
  }
  faceOutward(out.position, out.normal, index);

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(out.position), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(out.normal), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(out.uv), 2));
  geometry.setAttribute("skinIndex", new BufferAttribute(new Uint8Array(out.skinIndex), 4));
  geometry.setAttribute("skinWeight", new BufferAttribute(new Float32Array(out.skinWeight), 4));
  geometry.setIndex(new BufferAttribute(new Uint16Array(index), 1));
  return geometry;
}
