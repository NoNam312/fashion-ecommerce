// Lets sewn cloth fall onto the standing body and settle (position-based dynamics with small steps).
import { AnimationMixer, BufferAttribute, BufferGeometry, Vector3 } from "three";
import { createBaseIdle } from "../../src/fitroom/idle/base.ts";
import { createStandIn } from "../../src/fitroom/standIn.ts";
import type { Cloth } from "./pattern.ts";

const CELL = 0.01;
const LOW = [-0.62, -0.03, -0.32] as const;
const SIZE = [125, 172, 66] as const;
const REACH = 0.06;

export type Body = { distance: (x: number, y: number, z: number) => number };

/** The standing figure as a distance field. `padding` thickens it, for example over the hips where jeans sit. `across` is the distance from the middle of the body. */
export function createBody(
  padding: (y: number, limb: string, across: number) => number = () => 0,
  /** Clothes already on, so the next layer rests on top of them. */
  under: { at: Vector3; out: Vector3 }[] = [],
  clear?: { at: [number, number, number]; radii: [number, number, number] },
): Body {
  const figure = createStandIn();
  const mixer = new AnimationMixer(figure.group);
  mixer.clipAction(createBaseIdle()).play();
  mixer.update(0);
  figure.group.updateMatrixWorld(true);

  const limbs = new Map<string, { at: Vector3; out: Vector3 }[]>();
  for (const mesh of figure.meshes) {
    const position = mesh.geometry.getAttribute("position");
    const posed = new Float32Array(position.count * 3);
    let side = 0;
    for (let i = 0; i < position.count; i++) {
      const rest = new Vector3().fromBufferAttribute(position, i);
      side += rest.x;
      mesh.applyBoneTransform(i, rest).toArray(posed, i * 3);
    }
    const shape = new BufferGeometry();
    shape.setAttribute("position", new BufferAttribute(posed, 3));
    shape.setIndex(mesh.geometry.index);
    shape.computeVertexNormals();
    const part = mesh.userData.part as string;
    const group = /torso|hips|head/.test(part) ? "trunk" : /arm|hand/.test(part) ? "arm" : part === "feet" ? "foot" : "leg";
    const key = group === "trunk" ? group : `${group}${side > 0 ? "L" : "R"}`;
    if (!limbs.has(key)) limbs.set(key, []);
    const normal = shape.getAttribute("normal");
    for (let i = 0; i < position.count; i++) {
      const out = new Vector3().fromBufferAttribute(normal, i);
      if (out.lengthSq() > 0.5) limbs.get(key)!.push({ at: new Vector3().fromArray(posed, i * 3), out });
    }
  }
  figure.dispose();

  if (under.length > 0) limbs.set("clothes", under);

  const [nx, ny, nz] = SIZE;
  const field = new Float32Array(nx * ny * nz).fill(0.2);
  for (const [limb, points] of limbs) {
    const total = new Float64Array(field.length);
    const weight = new Float64Array(field.length);
    for (const { at, out } of points) {
      const r = Math.ceil(REACH / CELL);
      const c = [at.x, at.y, at.z].map((v, k) => Math.round((v - LOW[k]!) / CELL)) as [number, number, number];
      for (let k = Math.max(0, c[2] - r); k <= Math.min(nz - 1, c[2] + r); k++)
        for (let j = Math.max(0, c[1] - r); j <= Math.min(ny - 1, c[1] + r); j++)
          for (let i = Math.max(0, c[0] - r); i <= Math.min(nx - 1, c[0] + r); i++) {
            const [dx, dy, dz] = [LOW[0] + i * CELL - at.x, LOW[1] + j * CELL - at.y, LOW[2] + k * CELL - at.z];
            const w = 1 / (dx * dx + dy * dy + dz * dz + 2e-5) ** 3;
            const cell = i + nx * (j + ny * k);
            total[cell]! += w * (dx * out.x + dy * out.y + dz * out.z);
            weight[cell]! += w;
          }
    }
    for (let cell = 0; cell < field.length; cell++) {
      if (weight[cell] === 0) continue;
      const y = LOW[1] + (Math.floor(cell / nx) % ny) * CELL;
      field[cell] = Math.min(field[cell]!, total[cell]! / weight[cell]! - padding(y, limb, Math.abs(LOW[0] + (cell % nx) * CELL)));
    }
  }
  if (clear) {
    const [[cx, cy, cz], [rx, ry, rz]] = [clear.at, clear.radii];
    for (let cell = 0; cell < field.length; cell++) {
      const [i, j, k] = [cell % nx, Math.floor(cell / nx) % ny, Math.floor(cell / nx / ny)];
      const size = Math.hypot((LOW[0] + i * CELL - cx) / rx, (LOW[1] + j * CELL - cy) / ry, (LOW[2] + k * CELL - cz) / rz);
      field[cell] = Math.min(field[cell]!, (size - 1) * Math.min(rx, ry, rz));
    }
  }
  return {
    distance(x, y, z) {
      const fx = (x - LOW[0]) / CELL;
      const fy = (y - LOW[1]) / CELL;
      const fz = (z - LOW[2]) / CELL;
      const i = Math.floor(fx);
      const j = Math.floor(fy);
      const k = Math.floor(fz);
      if (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= nz - 1) return 0.2;
      const u = fx - i;
      const v = fy - j;
      const w = fz - k;
      const o = i + nx * (j + ny * k);
      const q = o + nx * ny;
      const front = (field[o]! * (1 - u) + field[o + 1]! * u) * (1 - v) + (field[o + nx]! * (1 - u) + field[o + nx + 1]! * u) * v;
      const back = (field[q]! * (1 - u) + field[q + 1]! * u) * (1 - v) + (field[q + nx]! * (1 - u) + field[q + nx + 1]! * u) * v;
      return front * (1 - w) + back * w;
    },
  };
}

export type Fabric = {
  /** Bending length in metres: how far a strip sticks out before it droops. Jersey about 0.015, denim about 0.04. */
  bend: number;
  /** How far apart layers stay, in metres. */
  thickness: number;
  /** Grip on the body. */
  friction: number;
  /** Side seams pressed into a fold of `angle` radians, so legs hang flat, not round. Limits are on the pattern. */
  pressed?: { below: number; beyond: number; angle: number };
};

const FLOOR = 0.003;

export function settle(cloth: Cloth, body: Body, fabric: Fabric, frames: number, steps = 12): Vector3[] {
  const n = cloth.start.length;
  const p = new Float64Array(n * 3);
  cloth.start.forEach((v, i) => v.toArray(p, i * 3));
  const old = p.slice();
  const speed = new Float64Array(n * 3);
  const free = Float64Array.from({ length: n }, (_, i) => (cloth.pinned.has(i) ? 0 : 1));

  // Lengths come from the flat pattern, so the cloth always wants its cut size back.
  const flat = (a: number, b: number) => {
    const [p1, p2] = [cloth.corners[a]!.at, cloth.corners[b]!.at];
    return Math.hypot(p1[0] - p2[0], p1[1] - p2[1]);
  };
  const edges = new Map<string, { a: number; b: number; length: number; uses: number; at: [number, number]; tips: { particle: number; piece: number; la: number; lb: number }[] }>();
  for (const tri of cloth.triangles) {
    for (let i = 0; i < 3; i++) {
      const [ca, cb, cc] = [tri[i]!, tri[(i + 1) % 3]!, tri[(i + 2) % 3]!];
      const [pa, pb] = [cloth.corners[ca]!.particle, cloth.corners[cb]!.particle];
      const swap = pa > pb;
      const key = swap ? `${pb},${pa}` : `${pa},${pb}`;
      const edge = edges.get(key) ?? { a: Math.min(pa, pb), b: Math.max(pa, pb), length: 0, uses: 0, at: cloth.corners[ca]!.at, tips: [] };
      edge.length += flat(ca, cb);
      edge.uses++;
      const [la, lb] = [flat(ca, cc), flat(cb, cc)];
      edge.tips.push({ particle: cloth.corners[cc]!.particle, piece: cloth.corners[cc]!.piece, la: swap ? lb : la, lb: swap ? la : lb });
      edges.set(key, edge);
    }
  }
  const list = [...edges.values()];
  const lengths = list.map((e) => e.length / e.uses);
  const average = lengths.reduce((a, b) => a + b) / lengths.length;
  const folds: { a: number; b: number; length: number }[] = [];

  // A hinge is flat when the line between its tips crosses the line between its ends.
  const hinges: { at: [number, number, number, number]; w: [number, number, number, number] }[] = [];
  list.forEach(({ a, b, at: [x, y], tips }, i) => {
    if (tips.length !== 2 || tips[0]!.particle === tips[1]!.particle) return;
    const long = lengths[i]!;
    const spot = ({ la, lb }: { la: number; lb: number }) => {
      const x = (la * la - lb * lb + long * long) / (2 * long);
      return [x, Math.sqrt(Math.max(1e-10, la * la - x * x))] as const;
    };
    const [[x1, y1], [x2, y2]] = [spot(tips[0]!), spot(tips[1]!)];
    if (fabric.pressed && tips[0]!.piece !== tips[1]!.piece && y < fabric.pressed.below && Math.abs(x) > fabric.pressed.beyond) {
      // Holding the two tips closer than flat keeps the fold. It sharpens over the first 15 cm.
      const angle = Math.PI + (fabric.pressed.angle - Math.PI) * Math.min(1, (fabric.pressed.below - y) / 0.15);
      const apart = Math.sqrt(y1 * y1 + y2 * y2 - 2 * y1 * y2 * Math.cos(angle) + (x1 - x2) ** 2);
      folds.push({ a: tips[0]!.particle, b: tips[1]!.particle, length: apart });
      return;
    }
    const t = y1 / (y1 + y2);
    const u = (x1 + (x2 - x1) * t) / long;
    hinges.push({ at: [a, b, tips[0]!.particle, tips[1]!.particle], w: [u - 1, -u, 1 - t, t] });
  });
  const A = Int32Array.from([...list, ...folds], (e) => e.a);
  const B = Int32Array.from([...list, ...folds], (e) => e.b);
  const rest = Float64Array.from([...lengths, ...folds.map((e) => e.length)]);
  const H = Int32Array.from(hinges.flatMap((q) => q.at));
  const W = Float64Array.from(hinges.flatMap((q) => q.w));
  const bendGive = (0.0096 * average ** 4) / fabric.bend ** 3;

  const gap = Math.min(fabric.thickness, average * 0.95);
  const cells = new Map<number, number[]>();
  const pairs: number[] = [];
  const near = new Set([
    ...list.map(({ a, b }) => a * n + b),
    ...folds.map(({ a, b }) => Math.min(a, b) * n + Math.max(a, b)),
    ...hinges.map(({ at: [, , c, d] }) => Math.min(c, d) * n + Math.max(c, d)),
  ]);
  const findPairs = () => {
    const wide = gap * 1.8;
    cells.clear();
    pairs.length = 0;
    const key = (x: number, y: number, z: number) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512);
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [Math.floor(p[i * 3]! / wide), Math.floor(p[i * 3 + 1]! / wide), Math.floor(p[i * 3 + 2]! / wide)];
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++)
            for (const j of cells.get(key(x + dx, y + dy, z + dz)) ?? []) {
              const d = (p[i * 3]! - p[j * 3]!) ** 2 + (p[i * 3 + 1]! - p[j * 3 + 1]!) ** 2 + (p[i * 3 + 2]! - p[j * 3 + 2]!) ** 2;
              if (d < wide * wide && !near.has(j * n + i)) pairs.push(i, j);
            }
      const k = key(x, y, z);
      const cell = cells.get(k);
      if (cell) cell.push(i);
      else cells.set(k, [i]);
    }
  };

  const h = 1 / 60 / steps;
  const stretchGive = 2e-8 / (h * h);
  const limit = (gap * 0.4) / h;
  for (let frame = 0; frame < frames; frame++) {
    findPairs();
    // Heavy damping near the end lets the folds come to rest.
    const damping = frame > frames * 0.6 ? 0.985 : 0.997;
    for (let step = 0; step < steps; step++) {
      for (let i = 0; i < n; i++) {
        if (!free[i]) continue;
        speed[i * 3 + 1]! -= 9.81 * h;
        const v = Math.hypot(speed[i * 3]!, speed[i * 3 + 1]!, speed[i * 3 + 2]!);
        const scale = (v > limit ? limit / v : 1) * damping;
        for (let k = i * 3; k < i * 3 + 3; k++) {
          speed[k]! *= scale;
          old[k] = p[k]!;
          p[k]! += speed[k]! * h;
        }
      }
      for (let c = 0; c < A.length; c++) {
        const a = A[c]! * 3;
        const b = B[c]! * 3;
        const wa = free[A[c]!]!;
        const wb = free[B[c]!]!;
        if (wa + wb === 0) continue;
        const dx = p[a]! - p[b]!;
        const dy = p[a + 1]! - p[b + 1]!;
        const dz = p[a + 2]! - p[b + 2]!;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
        const move = -(d - rest[c]!) / d / (wa + wb + stretchGive);
        p[a]! += dx * move * wa;
        p[a + 1]! += dy * move * wa;
        p[a + 2]! += dz * move * wa;
        p[b]! -= dx * move * wb;
        p[b + 1]! -= dy * move * wb;
        p[b + 2]! -= dz * move * wb;
      }
      for (let c = 0; c < H.length; c += 4) {
        const i0 = H[c]! * 3;
        const i1 = H[c + 1]! * 3;
        const i2 = H[c + 2]! * 3;
        const i3 = H[c + 3]! * 3;
        const w0 = W[c]!;
        const w1 = W[c + 1]!;
        const w2 = W[c + 2]!;
        const w3 = W[c + 3]!;
        const f0 = free[H[c]!]! * w0;
        const f1 = free[H[c + 1]!]! * w1;
        const f2 = free[H[c + 2]!]! * w2;
        const f3 = free[H[c + 3]!]! * w3;
        const total = f0 * w0 + f1 * w1 + f2 * w2 + f3 * w3;
        if (total === 0) continue;
        const move = -1 / (total + bendGive / (h * h));
        for (let k = 0; k < 3; k++) {
          const e = (w0 * p[i0 + k]! + w1 * p[i1 + k]! + w2 * p[i2 + k]! + w3 * p[i3 + k]!) * move;
          p[i0 + k]! += e * f0;
          p[i1 + k]! += e * f1;
          p[i2 + k]! += e * f2;
          p[i3 + k]! += e * f3;
        }
      }
      for (let c = 0; c < pairs.length; c += 2) {
        const a = pairs[c]! * 3;
        const b = pairs[c + 1]! * 3;
        const dx = p[a]! - p[b]!;
        const dy = p[a + 1]! - p[b + 1]!;
        const dz = p[a + 2]! - p[b + 2]!;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= gap * gap || d2 === 0) continue;
        const wa = free[pairs[c]!]!;
        const wb = free[pairs[c + 1]!]!;
        if (wa + wb === 0) continue;
        const d = Math.sqrt(d2);
        const push = ((gap - d) / d / (wa + wb)) * 0.9;
        for (let k = 0; k < 3; k++) {
          const along = (k === 0 ? dx : k === 1 ? dy : dz) * push;
          p[a + k]! += along * wa;
          p[b + k]! -= along * wb;
          // Layers drag on each other.
          const slip = (p[a + k]! - old[a + k]! - p[b + k]! + old[b + k]!) * 0.1;
          p[a + k]! -= slip * wa;
          p[b + k]! += slip * wb;
        }
      }
      for (let i = 0; i < n; i++) {
        if (!free[i]) continue;
        const x = p[i * 3]!;
        const y = p[i * 3 + 1]!;
        const z = p[i * 3 + 2]!;
        const d = body.distance(x, y, z) - 0.004;
        if (d < 0) {
          const e = 0.005;
          const g = [
            body.distance(x + e, y, z) - body.distance(x - e, y, z),
            body.distance(x, y + e, z) - body.distance(x, y - e, z),
            body.distance(x, y, z + e) - body.distance(x, y, z - e),
          ];
          const size = Math.hypot(...g) || 1;
          const out = Math.min(-d, 0.01);
          for (let k = 0; k < 3; k++) p[i * 3 + k]! += (g[k]! / size) * out;
          const grip = Math.min(1, fabric.friction * (0.3 + out * 400));
          for (let k = i * 3; k < i * 3 + 3; k++) p[k]! -= (p[k]! - old[k]!) * grip;
        }
        if (p[i * 3 + 1]! < FLOOR) {
          p[i * 3 + 1] = FLOOR;
          p[i * 3]! -= (p[i * 3]! - old[i * 3]!) * 0.6;
          p[i * 3 + 2]! -= (p[i * 3 + 2]! - old[i * 3 + 2]!) * 0.6;
        }
      }
      for (let k = 0; k < p.length; k++) speed[k] = (p[k]! - old[k]!) / h;
    }
  }
  return Array.from({ length: n }, (_, i) => new Vector3().fromArray(p, i * 3));
}
