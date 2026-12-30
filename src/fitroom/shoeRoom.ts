import { BufferAttribute, Vector3, type BufferGeometry, type SkinnedMesh } from "three";

/**
 * Trousers are draped over the bare foot, and a shoe is bigger than that. When both are on, the cloth that would be
 * inside the shoe moves to just outside it, and the cloth around it gives way too.
 * Cloth that rests on the shoe is also carried by the foot, or the shoe would come through it when the foot tips.
 */

/** Size of one cell of the shoe's height map, in metres. */
const CELL = 0.004;
/** How far the cloth stays off the shoe. */
const GAP = 0.004;
/** Nothing above this is moved. */
const TOP = 0.24;
const FLOOR = 0.003;
/** How far around a spot that has to move the cloth gives way too. */
const REACH = 0.07;
const ROUNDS = 24;
/** Cloth this close to the shoe is carried by the foot, and cloth further than this only by the leg. */
const RESTS = 0.012;
const HANGS = 0.06;
/** Where a shoe bends, from ball to toes. The same as in `scripts/shoes/build.ts`. */
const BALL = [0.082, 0.124] as const;

type Heights = { x: number; z: number; columns: number; rows: number; at: Float32Array };

/** How high the shoes reach at each spot on the floor. The opening for the ankle counts as filled. */
function heightsOf(shoe: BufferGeometry): Heights {
  const position = shoe.getAttribute("position");
  const [low, high] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)];
  const p = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i));
  for (const point of p) {
    low.min(point);
    high.max(point);
  }
  const map: Heights = {
    x: low.x - CELL,
    z: low.z - CELL,
    columns: Math.ceil((high.x - low.x) / CELL) + 3,
    rows: Math.ceil((high.z - low.z) / CELL) + 3,
    at: new Float32Array(0),
  };
  map.at = new Float32Array(map.columns * map.rows);
  const index = shoe.index!;
  const spot = new Vector3();
  for (let t = 0; t < index.count; t += 3) {
    const [a, b, c] = [p[index.getX(t)]!, p[index.getX(t + 1)]!, p[index.getX(t + 2)]!];
    const steps = Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / (CELL * 0.7));
    for (let i = 0; i <= steps; i++)
      for (let j = 0; j <= steps - i; j++) {
        spot.copy(a).multiplyScalar(1 - (i + j) / steps).addScaledVector(b, i / steps).addScaledVector(c, j / steps);
        const cell = Math.round((spot.x - map.x) / CELL) + Math.round((spot.z - map.z) / CELL) * map.columns;
        map.at[cell] = Math.max(map.at[cell]!, spot.y);
      }
  }
  // Each shoe on its own, so the floor between them stays free.
  const middle = Math.round((0 - map.x) / CELL);
  for (let row = 0; row < map.rows; row++)
    for (const [from, to] of [[0, middle], [middle, map.columns]] as const) {
      const line = map.at.subarray(row * map.columns + from, row * map.columns + to);
      const right = line.slice();
      for (let i = right.length - 2; i >= 0; i--) right[i] = Math.max(right[i]!, right[i + 1]!);
      let left = 0;
      for (let i = 0; i < line.length; i++) {
        left = Math.max(left, line[i]!);
        line[i] = Math.min(left, right[i]!);
      }
    }
  return map;
}

/** Steps from a cell to the ones around it, nearest first. */
const NEAREST = Array.from({ length: 41 * 41 }, (_, i) => [(i % 41) - 20, Math.floor(i / 41) - 20] as const)
  .map(([a, b]) => [a, b, Math.hypot(a, b) * CELL] as const)
  .sort((a, b) => a[2] - b[2]);

const heights = new WeakMap<BufferGeometry, Heights>();
const heightsFor = (shoe: BufferGeometry) => {
  if (!heights.has(shoe)) heights.set(shoe, heightsOf(shoe));
  return heights.get(shoe)!;
};

/** How deep a point of the rest pose is inside the shoes, in metres. */
export function depthIn(shoe: BufferGeometry, point: Vector3): number {
  const map = heightsFor(shoe);
  const [i, j] = [Math.round((point.x - map.x) / CELL), Math.round((point.z - map.z) / CELL)];
  if (i < 1 || j < 1 || i >= map.columns - 1 || j >= map.rows - 1) return 0;
  // The nearest way out, sideways or up.
  let out = Math.max(0, map.at[i + j * map.columns]! - point.y);
  for (const [a, b, size] of NEAREST) {
    if (size >= out) break;
    if ((map.at[i + a + (j + b) * map.columns] ?? 0) <= Math.max(point.y, 0)) out = size;
  }
  return out;
}

/** How far a point is from the shoes, looking no further than `HANGS`. */
function awayFrom({ x, z, columns, rows, at }: Heights, point: Vector3): number {
  const [i, j] = [Math.round((point.x - x) / CELL), Math.round((point.z - z) / CELL)];
  let away = HANGS;
  for (const [a, b, size] of NEAREST) {
    if (size >= away) break;
    const [column, row] = [i + a, j + b];
    if (column < 0 || row < 0 || column >= columns || row >= rows) continue;
    const top = at[column + row * columns]!;
    if (top > 0) away = Math.min(away, Math.hypot(size, Math.max(0, point.y - top)));
  }
  return away;
}

/** Spots spread over a triangle about a cell apart, with how much each corner counts there. */
export function* across(a: Vector3, b: Vector3, c: Vector3): Generator<[Vector3, [number, number, number]]> {
  const steps = Math.max(2, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / CELL));
  for (let i = 0; i <= steps; i++)
    for (let j = 0; j <= steps - i; j++) {
      const share: [number, number, number] = [1 - (i + j) / steps, i / steps, j / steps];
      yield [new Vector3().addScaledVector(a, share[0]).addScaledVector(b, share[1]).addScaledVector(c, share[2]), share];
    }
}

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** What changes about a pair of trousers when shoes go on. */
const PARTS = ["position", "skinIndex", "skinWeight", "loose"] as const;
type Shape = Partial<Record<(typeof PARTS)[number], BufferAttribute>>;

const cleared = new WeakMap<BufferGeometry, WeakMap<BufferGeometry, Shape>>();
const original = new WeakMap<BufferGeometry, Shape>();

/** Hands the cloth lying on the shoes over to the feet. */
function carried(cloth: SkinnedMesh, shoe: BufferGeometry, was: Shape, position: BufferAttribute): Shape {
  const names = cloth.skeleton.bones.map(({ name }) => name);
  const [skinIndex, skinWeight, loose] = [was.skinIndex!.clone(), was.skinWeight!.clone(), was.loose?.clone()];
  const at = new Vector3();
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) > TOP) continue;
    at.fromBufferAttribute(position, i);
    const share = smooth(HANGS, RESTS, awayFrom(heights.get(shoe)!, at));
    if (share === 0) continue;
    const side = at.x > 0 ? "l" : "r";
    const toes = share * smooth(...BALL, at.z);
    const leg = [0, 1, 2, 3]
      .map((c) => [was.skinIndex!.getComponent(i, c), was.skinWeight!.getComponent(i, c)] as const)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2);
    const whole = leg.reduce((sum, [, weight]) => sum + weight, 0);
    const next = [...leg.map(([bone, weight]) => [bone, (weight / whole) * (1 - share)] as const), [names.indexOf(`foot_${side}`), share - toes] as const, [names.indexOf(`toes_${side}`), toes] as const];
    next.forEach(([bone, weight], c) => {
      skinIndex.setComponent(i, c, bone);
      skinWeight.setComponent(i, c, weight);
    });
    // What lies on the shoe does not swing.
    loose?.setXYZW(i, loose.getX(i), loose.getY(i) * (1 - share), loose.getZ(i) * (1 - share), loose.getW(i));
  }
  return { position, skinIndex, skinWeight, loose };
}

/** Size of one cell of the space around a shoe, and how far past it that space goes. */
const STEP = 0.005;
const AROUND = 0.09;
const BELOW = 0.05;

/** Squared distance to the nearest zero along one line of a grid, in place. */
function spread(line: Float64Array, count: number, corners: Int32Array, ends: Float64Array, out: Float64Array) {
  let k = 0;
  corners[0] = 0;
  ends[0] = -Infinity;
  ends[1] = Infinity;
  for (let q = 1; q < count; q++) {
    const meet = () => (line[q]! + q * q - (line[corners[k]!]! + corners[k]! ** 2)) / (2 * q - 2 * corners[k]!);
    let at = meet();
    while (at <= ends[k]!) {
      k--;
      at = meet();
    }
    corners[++k] = q;
    ends[k] = at;
    ends[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < count; q++) {
    while (ends[k + 1]! < q) k++;
    out[q] = (q - corners[k]!) ** 2 + line[corners[k]!]!;
  }
  line.set(out.subarray(0, count));
}

/** How far every spot around the left shoe is from it, and which way is out. Below zero is inside. The right shoe is its mirror image. */
function* spaceAround(map: Heights) {
  const [across, rows] = [map.columns * CELL + map.x, map.rows * CELL];
  const size = [Math.ceil((across + AROUND) / STEP) + 1, Math.ceil((TOP + BELOW) / STEP) + 1, Math.ceil((rows + 2 * AROUND) / STEP) + 1] as const;
  const from = [0, -BELOW, map.z - AROUND] as const;
  const [nx, ny, nz] = size;
  // A little wider and smoother than the shoe, so laces and edges do not print through.
  const top = (x: number, z: number) => {
    const [i, j] = [Math.round((x - map.x) / CELL), Math.round((z - map.z) / CELL)];
    let high = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (i + a >= 0 && j + b >= 0 && i + a < map.columns && j + b < map.rows) high = Math.max(high, map.at[i + a + (j + b) * map.columns]!);
    return high;
  };
  const FAR = 1e9;
  const [outside, inside] = [new Float64Array(nx * ny * nz), new Float64Array(nx * ny * nz)];
  for (let k = 0; k < nz; k++) {
    if (k % 16 === 0) yield;
    for (let i = 0; i < nx; i++) {
      const high = top(i * STEP, from[2] + k * STEP);
      for (let j = 0; j < ny; j++) {
        // The shoe goes on below the floor, so that is never the way out.
        const solid = high > 0 && from[1] + j * STEP < high;
        const o = i + nx * (j + ny * k);
        outside[o] = solid ? 0 : FAR;
        inside[o] = solid ? FAR : 0;
      }
    }
  }
  const longest = Math.max(nx, ny, nz);
  const [line, out, corners, ends] = [new Float64Array(longest), new Float64Array(longest), new Int32Array(longest), new Float64Array(longest + 1)];
  for (const grid of [outside, inside]) {
    for (const [count, stride, a, strideA, b, strideB] of [
      [nx, 1, ny, nx, nz, nx * ny],
      [ny, nx, nx, 1, nz, nx * ny],
      [nz, nx * ny, nx, 1, ny, nx],
    ] as const)
      for (let i = 0; i < a; i++) {
        if (i % 8 === 0) yield;
        for (let j = 0; j < b; j++) {
          const start = i * strideA + j * strideB;
          for (let q = 0; q < count; q++) line[q] = grid[start + q * stride]!;
          spread(line, count, corners, ends, out);
          for (let q = 0; q < count; q++) grid[start + q * stride] = line[q]!;
        }
      }
  }
  yield;
  const far = Float32Array.from(outside, (value, o) => (Math.sqrt(value) - Math.sqrt(inside[o]!)) * STEP);
  const read = (x: number, y: number, z: number) => {
    const at = [Math.abs(x) / STEP, (y - from[1]) / STEP, (z - from[2]) / STEP].map((v, n) => Math.min(size[n]! - 1.001, Math.max(0, v))) as [number, number, number];
    const [i, j, k] = at.map(Math.floor) as [number, number, number];
    const [u, v, w] = [at[0] - i, at[1] - j, at[2] - k];
    let sum = 0;
    for (let c = 0; c < 8; c++) {
      const [a, b, d] = [c & 1, (c >> 1) & 1, c >> 2];
      sum += (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w) * far[i + a + nx * (j + b + ny * (k + d))]!;
    }
    return sum;
  };
  const E = 1.5 * STEP;
  const out3 = ({ x, y, z }: Vector3) => {
    const way = new Vector3(read(x + E, y, z) - read(x - E, y, z), read(x, y + E, z) - read(x, y - E, z), read(x, y, z + E) - read(x, y, z - E));
    return way.lengthSq() < 1e-8 ? way.set(0, 1, 0) : way.normalize();
  };
  return { far: ({ x, y, z }: Vector3) => read(x, y, z), out: out3 };
}
type Space = { far: (point: Vector3) => number; out: (point: Vector3) => Vector3 };
const spaces = new WeakMap<BufferGeometry, Space>();

/**
 * Where the cloth goes when the shoes are on. All of it is moved by one smooth rule: what lay deepest in the shoe ends
 * up just outside it, and what lay further out stays further out. So a fold never comes through the layer over it.
 * It stops often, so the work can be spread out and the character keeps moving.
 */
function* clear(cloth: BufferGeometry, shoe: BufferGeometry): Generator<undefined, BufferAttribute> {
  const from = original.get(cloth)!.position!;
  if (!spaces.has(shoe)) spaces.set(shoe, yield* spaceAround(heightsFor(shoe)));
  const space = spaces.get(shoe)!;
  const at = new Vector3();
  // Points that sit together, as on a seam, have to stay together.
  const spots = new Map<string, number>();
  const spotOf = new Map<number, number>();
  const rest: Vector3[] = [];
  for (let i = 0; i < from.count; i++) {
    if (from.getY(i) > TOP) continue;
    at.fromBufferAttribute(from, i);
    const key = [at.x, at.y, at.z].map((v) => Math.round(v * 5000)).join();
    if (!spots.has(key)) spots.set(key, rest.push(at.clone()) - 1);
    spotOf.set(i, spots.get(key)!);
  }
  const index = cloth.index!;
  const faces: [number, number, number][] = [];
  for (let t = 0; t < index.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => spotOf.get(index.getX(t + k)));
    if (a !== undefined && b !== undefined && c !== undefined) faces.push([a, b, c]);
  }

  /** How far past the gap each spot has to go. It grows where the cloth between the corners still cuts the shoe. */
  const need = Float64Array.from(rest, (point) => Math.max(0, GAP - space.far(point)));
  const points = [...rest];
  /** How far the cloth has to give way at each spot: the needs around it, fading with distance. */
  const give = new Float64Array(rest.length);
  /** Faces that still cut the shoe. They are looked at again even if nothing near them moved. */
  let cutting = new Set<number>();
  let pressed = rest.flatMap((_, spot) => (need[spot]! > 0 ? [spot] : []));
  for (let round = 0; round < ROUNDS && pressed.length > 0; round++) {
    // Only what changed since the last round is worked out again.
    const moved = new Uint8Array(rest.length);
    for (const [spot, point] of rest.entries()) {
      if (spot % 64 === 0) yield;
      let most = give[spot]!;
      for (const other of pressed) {
        const { x, y, z } = rest[other]!;
        const apart = ((point.x - x) ** 2 + (point.y - y) ** 2 + (point.z - z) ** 2) / REACH ** 2;
        if (apart < 1) most = Math.max(most, need[other]! * (1 - apart) ** 2);
      }
      if (most === give[spot]) continue;
      give[spot] = most;
      // From as deep as `most` out to twice as far outside, squeezed into the part outside.
      const past = space.far(point) - GAP;
      if (past >= 2 * most) continue;
      const goal = ((Math.max(past, -most) + most) * 2) / 3 + GAP;
      const at = point.clone();
      for (let step = 0; step < 4; step++) at.addScaledVector(space.out(at), (goal - space.far(at)) * (step === 3 ? 1 : 0.5));
      at.y = Math.max(at.y, Math.min(FLOOR, point.y));
      points[spot] = at;
      moved[spot] = 1;
    }
    const more = new Set<number>();
    const still = new Set<number>();
    for (const [i, face] of faces.entries()) {
      if (i % 64 === 0) yield;
      if (round > 0 && !cutting.has(i) && !face.some((spot) => moved[spot])) continue;
      const [a, b, c] = face.map((spot) => points[spot]!) as [Vector3, Vector3, Vector3];
      if (Math.min(space.far(a), space.far(b), space.far(c)) > 0.03) continue;
      let deep = 0;
      for (const [spot] of across(a, b, c)) deep = Math.max(deep, depthIn(shoe, spot));
      if (deep === 0) continue;
      still.add(i);
      for (const spot of face) {
        need[spot] = Math.max(need[spot]!, Math.max(0, GAP - space.far(rest[spot]!)) + deep + 0.002 * (round + 1));
        more.add(spot);
      }
    }
    pressed = [...more];
    cutting = still;
  }
  const to = new Float32Array(from.count * 3);
  for (let i = 0; i < from.count; i++) {
    const spot = spotOf.get(i);
    (spot === undefined ? at.fromBufferAttribute(from, i) : points[spot]!).toArray(to, i * 3);
  }
  return new BufferAttribute(to, 3);
}

const wear = (geometry: BufferGeometry, shape: Shape) => {
  for (const part of PARTS) if (shape[part]) geometry.setAttribute(part, shape[part]);
};

/** Works out how the cloth lies over the shoes, a little at a time. Does nothing if that is already known. */
function* fitting(cloth: SkinnedMesh, shoe: SkinnedMesh): Generator<undefined, void> {
  const { geometry } = cloth;
  let was = original.get(geometry);
  if (!was) {
    was = Object.fromEntries(PARTS.map((part) => [part, geometry.getAttribute(part)])) as Shape;
    original.set(geometry, was);
    cleared.set(geometry, new WeakMap());
  }
  const known = cleared.get(geometry)!;
  if (known.has(shoe.geometry)) return;
  const position = yield* clear(geometry, shoe.geometry);
  yield;
  known.set(shoe.geometry, carried(cloth, shoe.geometry, was, position));
}

/** The longest the work may hold up the screen at once, in milliseconds. */
const SLICE = 4;

/** Does the slow part of `makeRoom` ahead of time, between frames. */
export async function prepareRoom(cloth: SkinnedMesh, shoe: SkinnedMesh) {
  const work = fitting(cloth, shoe);
  let start = performance.now();
  while (!work.next().done) {
    if (performance.now() - start < SLICE) continue;
    await new Promise((resolve) => setTimeout(resolve));
    start = performance.now();
  }
}

/** Moves trouser hems out of the way of the shoes, or puts them back when there are none. */
export function makeRoom(cloth: SkinnedMesh, shoe: SkinnedMesh | undefined) {
  const { geometry } = cloth;
  if (!shoe) {
    const was = original.get(geometry);
    if (was) wear(geometry, was);
    return;
  }
  for (const _ of fitting(cloth, shoe)) void _;
  wear(geometry, cleared.get(geometry)!.get(shoe.geometry)!);
}
