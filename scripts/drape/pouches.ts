// Cargo pockets: separate patches of cloth that wrap round the side seam and stand off the leg.
import type { Point } from "./pattern.ts";

/** A small sheet of cloth laid over one leg. `a` and `b` are metres on its own part of the texture, left to right and bottom to top as seen from outside. */
export type Patch = {
  /** Its name on the texture sheet. */
  name: string;
  side: "L" | "R";
  size: Point;
  cols: number[];
  rows: number[];
  /** Metres forward of the side seam, height on the leg, and how far it stands off the cloth. */
  at: (a: number, b: number) => { across: number; y: number; up: number };
};

/** Width of a pocket's side walls on the texture. */
export const WALL = 0.014;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const steps = (from: number, to: number, count: number) => Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
const grid = (size: number, count: number) => [0, WALL * 0.5, ...steps(WALL, size - WALL, count), size - WALL * 0.5, size];
/** Follows a list of heights spread evenly from the front edge to the back edge, softly. */
const along = (values: number[], t: number) => {
  const at = clamp(t) * (values.length - 1);
  const i = Math.min(values.length - 2, Math.floor(at));
  const s = at - i;
  return values[i]! + (values[i + 1]! - values[i]!) * s * s * (3 - 2 * s);
};

export type Pouch = {
  side: "L" | "R";
  /** How far the pocket reaches in front of and behind the side seam. */
  reach: [front: number, back: number];
  /** Height of the bottom and top edges, from the front corner round to the back. */
  bottom: number[];
  top: number[];
  /** How far it stands off the leg, and how much more it bulges in the middle. */
  depth: number;
  bulge: number;
  /** Roundness of the bottom corners. */
  corner: number;
  /** The flap over it: its own top and bottom edges. */
  flap: { top: number[]; bottom: number[]; puff: number };
  /** A cord tab hanging from under the flap, `across` metres in front of the seam. */
  tab?: { across: number; length: number; width: number };
};

const mean = (list: number[]) => list.reduce((sum, v) => sum + v, 0) / list.length;
export const pouchSize = ({ reach, bottom, top }: Pouch): Point => [reach[0] + reach[1] + WALL * 2, mean(top) - mean(bottom) + WALL * 2];
export const flapSize = ({ reach, flap }: Pouch): Point => [reach[0] + reach[1] + 0.01 + WALL * 2, mean(flap.top) - mean(flap.bottom) + WALL * 2];

export function pouch(p: Pouch): Patch[] {
  const { side, reach, depth, corner, flap, tab } = p;
  // Seen from outside, the front of the left leg is on the left; on the right leg it is on the right.
  const fromFront = (a: number, width: number) => (side === "L" ? a : width - a);
  /** 0 on the leg, 1 at the top of the wall, with a rounded shoulder. */
  const wall = (v: number, size: number) => Math.sin((Math.PI / 2) * clamp(Math.min(v, size - v) / (WALL))) ** 0.55;
  const patch = (name: string, size: Point, cols: number, rows: number, at: Patch["at"]): Patch => ({
    name: `${name}${side}`,
    side,
    size,
    cols: grid(size[0], cols),
    rows: grid(size[1], rows),
    at,
  });
  const lumps = (t: number, y: number) => Math.sin(t * 7 + y * 31 + (side === "L" ? 0 : 2)) * Math.sin(y * 47 + t * 3);

  const [w, h] = pouchSize(p);
  const body = patch("pouch", [w, h], 7, 7, (a, b) => {
    const f = fromFront(a, w);
    const t = clamp((f - WALL) / (w - WALL * 2));
    const q = clamp((b - WALL) / (h - WALL * 2));
    const y = along(p.bottom, t) + (along(p.top, t) - along(p.bottom, t)) * q;
    const near = Math.max(0, corner - (y - along(p.bottom, t)));
    const cut = corner - Math.sqrt(Math.max(0, corner * corner - near * near));
    const middle = (reach[0] - reach[1]) / 2;
    const half = (reach[0] + reach[1]) / 2 - cut;
    const edge = wall(a, w) * wall(b, h);
    const full = Math.sin(Math.PI * t) ** 0.7 * (0.35 + 0.65 * Math.sin(Math.PI * clamp(1 - q * 0.8)));
    const splay = 1 + (0.003 * (1 - wall(a, w))) / half;
    return { across: middle + half * (1 - 2 * t) * splay, y: y - 0.002 * (1 - wall(b, h)), up: edge ? edge * (depth + p.bulge * full + lumps(t, y) * p.bulge * 0.3) : -0.002 };
  });

  const [fw, fh] = flapSize(p);
  const lid = patch("flap", [fw, fh], 8, 3, (a, b) => {
    const f = fromFront(a, fw);
    const t = clamp((f - WALL) / (fw - WALL * 2));
    const q = clamp((b - WALL) / (fh - WALL * 2));
    const y = along(flap.bottom, t) + (along(flap.top, t) - along(flap.bottom, t)) * q;
    const across = reach[0] + 0.005 - t * (reach[0] + reach[1] + 0.01);
    const over = depth + p.bulge * Math.sin(Math.PI * t) ** 0.7 * 0.8 + 0.0035;
    // The bottom edge hangs free, so it only turns under. The other three are sewn to the leg.
    const sewn = wall(a, fw) * (b > fh / 2 ? wall(b, fh) : 1);
    if (b < WALL) return { across, y: y + 0.003, up: sewn * (b === 0 ? over - 0.003 : over) };
    return { across, y, up: sewn ? sewn * over + flap.puff * Math.sin(Math.PI * clamp(q * 0.8 + 0.1)) * (0.7 + 0.5 * lumps(t * 1.7, y * 1.4)) * sewn : -0.002 };
  });
  if (!tab) return [body, lid];

  const t = (reach[0] - tab.across) / (reach[0] + reach[1]);
  const start = along(flap.bottom, t) + 0.006;
  const cord: Patch = {
    name: "tab",
    side,
    size: [tab.width, tab.length],
    cols: [0, tab.width * 0.25, tab.width * 0.75, tab.width],
    rows: steps(0, tab.length, 4),
    at: (a, b) => ({
      across: tab.across + (side === "L" ? 1 : -1) * (tab.width / 2 - a) + 0.004 * Math.sin((b / tab.length) * 4),
      y: start - tab.length + b,
      up: depth + p.bulge + (a === 0 || a === tab.width ? 0.001 : 0.004) + 0.003 * Math.sin((1 - b / tab.length) * Math.PI),
    }),
  };
  return [body, lid, cord];
}

/** The outline of a pocket and its flap on one leg panel, in that panel's own metres, for the shadow around it. */
export function footprint(p: Pouch, front: boolean, seamAt: (y: number) => number): Point[] {
  const reach = p.reach[front ? 0 : 1];
  const edge = (values: number[], share: number) => along(values, front ? 0.5 - share / 2 : 0.5 + share / 2);
  const shares = [0, 0.33, 0.66, 1];
  const spot = (share: number, y: number): Point => [seamAt(y) - reach * share, y];
  return [...shares.map((s) => spot(s, edge(p.flap.top, s))), ...[...shares].reverse().map((s) => spot(s, edge(p.bottom, s)))];
}
