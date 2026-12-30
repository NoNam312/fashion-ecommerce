// Building blocks for shoes: smooth surfaces as grids, and painting their detail straight onto a texture.
import { Vector3 } from "three";

export const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** A table read smoothly: each row is a place followed by its values, in rising order. */
export function table(rows: number[][]) {
  return (at: number): number[] => {
    let i = 0;
    while (i < rows.length - 2 && at > rows[i + 1]![0]!) i++;
    const [p, q] = [rows[i]!, rows[i + 1]!];
    const [before, after] = [rows[Math.max(0, i - 1)]!, rows[Math.min(rows.length - 1, i + 2)]!];
    const wide = q[0]! - p[0]!;
    const t = clamp((at - p[0]!) / wide);
    return p.slice(1).map((from, k) => {
      const to = q[k + 1]!;
      const step = (to - from) / wide;
      // Slopes are held back where the values turn, so nothing overshoots.
      const slope = (a: number[], b: number[]) => (b[0] === a[0] ? step : (b[k + 1]! - a[k + 1]!) / (b[0]! - a[0]!));
      const held = (s: number) => (s * step <= 0 ? 0 : Math.sign(step) * Math.min(Math.abs(s), 3 * Math.abs(step)));
      const [m0, m1] = [held(slope(before, q)) * wide, held(slope(p, after)) * wide];
      const [t2, t3] = [t * t, t * t * t];
      return from * (2 * t3 - 3 * t2 + 1) + m0 * (t3 - 2 * t2 + t) + to * (3 * t2 - 2 * t3) + m1 * (t3 - t2);
    });
  };
}

const hash = (x: number, y: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Smooth noise in space, 0 to 1. */
export function noise(x: number, y: number, z: number) {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [u, v, w] = [ease(0, 1, x - i), ease(0, 1, y - j), ease(0, 1, z - k)];
  const row = (b: number, c: number) => mix(hash(i, j + b, k + c), hash(i + 1, j + b, k + c), u);
  return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w);
}

/** Leather grain: how close a spot is to the crease between two pebbles, 0 in the middle to 1 in the crease. */
export function grain(x: number, y: number, z: number) {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  let [first, second] = [9, 9];
  for (let a = i - 1; a <= i + 1; a++)
    for (let b = j - 1; b <= j + 1; b++)
      for (let c = k - 1; c <= k + 1; c++) {
        const d = Math.hypot(a + hash(a, b, c) - x, b + hash(b, c, a + 7) - y, c + hash(c, a + 3, b) - z);
        if (d < first) [first, second] = [d, first];
        else if (d < second) second = d;
      }
  return 1 - ease(0, 0.35, second - first);
}

/** What one spot of a surface looks like. Height is in millimetres. */
export type Spot = { height: number; colour: [number, number, number]; rough: number; metal?: number };
export type Box = { x: number; y: number; width: number; height: number };
type Place = (u: number, v: number) => Vector3;

/** The texture sheet all the parts share. */
export class Sheet {
  readonly colour: Uint8Array;
  readonly normal: Uint8Array;
  readonly surface: Uint8Array;

  readonly size: number;

  constructor(size: number) {
    this.size = size;
    this.colour = new Uint8Array(size * size * 3).fill(28);
    this.normal = new Uint8Array(size * size * 3);
    this.surface = new Uint8Array(size * size * 3);
    for (let i = 0; i < size * size; i++) {
      this.normal.set([128, 128, 255], i * 3);
      this.surface.set([255, 150, 0], i * 3);
    }
  }

  uv({ x, y, width, height }: Box, u: number, v: number): [number, number] {
    return [(x + u * width) / this.size, (y + (1 - v) * height) / this.size];
  }

  /** Paints a part. `v` runs up the picture. A few pixels past the edge are painted too, so seams stay clean. */
  paint(box: Box, place: Place, look: (u: number, v: number, at: Vector3) => Spot, open: (u: number, v: number) => number = () => 1) {
    const PAD = 4;
    const [w, h] = [box.width + PAD * 2, box.height + PAD * 2];
    const heights = new Float32Array(w * h);
    const places: Vector3[] = [];
    const spots: Spot[] = [];
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const [u, v] = [clamp((i - PAD + 0.5) / box.width), clamp(1 - (j - PAD + 0.5) / box.height)];
        const at = place(u, v);
        const spot = look(u, v, at);
        places.push(at);
        spots.push(spot);
        heights[i + j * w] = spot.height;
      }
    }
    const slope = (a: number, b: number) => {
      const far = places[a]!.distanceTo(places[b]!);
      return far < 0.02 ? 0 : clamp((heights[b]! - heights[a]!) / far, -1.5, 1.5);
    };
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const [px, py] = [box.x - PAD + i, box.y - PAD + j];
        if (px < 0 || py < 0 || px >= this.size || py >= this.size) continue;
        const o = i + j * w;
        const across = slope(j * w + Math.max(0, i - 1), j * w + Math.min(w - 1, i + 1));
        const down = slope(i + Math.max(0, j - 1) * w, i + Math.min(h - 1, j + 1) * w);
        const n = new Vector3(-across, down, 1).normalize();
        const { colour, rough, metal = 0 } = spots[o]!;
        const light = open(clamp((i - PAD + 0.5) / box.width), clamp(1 - (j - PAD + 0.5) / box.height));
        const to = (px + py * this.size) * 3;
        this.colour.set(colour.map((c) => Math.round(clamp(c * mix(0.6, 1, light), 0, 255))), to);
        this.normal.set([n.x, n.y, n.z].map((c) => Math.round(127.5 + 127.5 * c)), to);
        this.surface.set([light * 255, rough * 255, metal * 255].map(Math.round), to);
      }
    }
  }
}

/** A line drawn on a surface: how far away any spot is, and how far along. */
export class Seam {
  private points: { at: Vector3; along: number }[] = [];

  constructor(corners: [number, number][], place: Place, smooth: (corners: [number, number][], t: number) => [number, number]) {
    let along = 0;
    for (let i = 0; i <= 90; i++) {
      const at = place(...smooth(corners, i / 90));
      const last = this.points.at(-1);
      if (last) along += last.at.distanceTo(at);
      this.points.push({ at, along });
    }
  }

  from(at: Vector3) {
    let best = Infinity;
    let along = 0;
    for (let i = 0; i < this.points.length - 1; i++) {
      const [a, b] = [this.points[i]!, this.points[i + 1]!];
      const [ax, ay, az] = [at.x - a.at.x, at.y - a.at.y, at.z - a.at.z];
      const [bx, by, bz] = [b.at.x - a.at.x, b.at.y - a.at.y, b.at.z - a.at.z];
      const size = bx * bx + by * by + bz * bz;
      const t = size === 0 ? 0 : clamp((ax * bx + ay * by + az * bz) / size);
      const d = (ax - bx * t) ** 2 + (ay - by * t) ** 2 + (az - bz * t) ** 2;
      if (d < best) [best, along] = [d, mix(a.along, b.along, t)];
    }
    return { far: Math.sqrt(best), along };
  }
}

/** Thread sunk into leather: pulled down along the row, with a rounded stitch on top and a hole between stitches. */
export function stitch(across: number, along: number, bold = 1) {
  const long = 3 * bold;
  const t = (((along % long) + long) % long) / long;
  const body = Math.max(0, 1 - (across / (0.52 * bold)) ** 2);
  const ends = ease(0, 0.16, t) * ease(1, 0.84, t);
  const hole = body * (1 - ends);
  return { height: -0.45 * bold * Math.exp(-((across / (0.95 * bold)) ** 2)) + 0.62 * bold * Math.sqrt(body) * ends - 0.3 * hole, thread: body * ends, hole };
}
