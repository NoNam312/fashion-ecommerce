// A thick rubber sole with its tread and arch really cut out of it.
import { Vector3 } from "three";
import type { Outline } from "./last.ts";
import { mix } from "./surface.ts";

type Stretch = { from: number; to: number; kind: "tread" | "notch" | "arch" };

/** Stretches of the sole's edge between cuts. `notches` are their middles and `arch` its two ends, as places along the edge. */
export function stretches({ total }: Outline, notches: readonly number[], wide: number, arch: readonly [number, number]): Stretch[] {
  const half = wide / 2 / total;
  const list: Stretch[] = [];
  let from = 0;
  const upTo = (to: number, kind: Stretch["kind"]) => {
    list.push({ from, to, kind });
    from = to;
  };
  for (const at of notches) {
    if (at > arch[1] && from < arch[0]) {
      upTo(arch[0], "tread");
      upTo(arch[1], "arch");
    }
    upTo(at - half, "tread");
    upTo(at + half, "notch");
  }
  upTo(1, "tread");
  return list;
}

type Uv = (u: number, v: number) => [number, number];
type Options = {
  grid: (columns: number[], rows: number[], place: (u: number, v: number) => Vector3, uv: Uv, flip: boolean, group: number) => void;
  side: number;
  /** The outer side's outline, which both sides are measured by. */
  outline: Outline;
  stretches: Stretch[];
  /** The side of the sole at a place along it and a height. */
  block: (s: number, y: number) => Vector3;
  /** How high the sole is there. */
  top: (s: number) => number;
  /** How deep the notches are. */
  notch: number;
  archRoof: (s: number) => number;
  uvSide: (s: number, y: number) => [number, number];
  uvUnder: Uv;
  /** A new shading group, so an edge stays sharp. */
  own: () => number;
};

/** One side of the sole and its underside. Each stretch between cuts is its own piece with sharp corners. */
export function tread({ grid, side, outline: { total }, stretches: list, block, top, notch, archRoof, uvSide, uvUnder, own }: Options) {
  const left = side > 0;
  const under = (s: number, kind: string) => (kind === "notch" ? notch : kind === "arch" ? archRoof(s) : 0);
  /** How high the cut beside a stretch is where they meet. */
  const cutAt = (i: number, s: number) => (list[i] ? under(s, list[i]!.kind) : undefined);
  let before = 0;
  list.forEach(({ from, to, kind }, i) => {
    const steps = kind === "arch" ? 7 : Math.max(1, Math.ceil(((to - from) * total) / 11));
    const columns = Array.from({ length: steps + 1 }, (_, k) => mix(from, to, k / steps));
    const wallAt = (s: number, v: number) => {
      const [low, high] = [under(s, kind), top(s)];
      if (kind !== "tread") return block(s, mix(low, high, v));
      // A corner halfway, level with the cuts on either side, so no hairline gap opens beside them.
      const step = mix(cutAt(i - 1, from) ?? cutAt(i + 1, to)!, cutAt(i + 1, to) ?? cutAt(i - 1, from)!, (s - from) / (to - from));
      return block(s, v < 0.5 ? mix(low, step, v * 2) : mix(step, high, v * 2 - 1));
    };
    grid(columns, kind === "tread" ? [0, 0.5, 1] : [0, 1], wallAt, (s, v) => uvSide(s, wallAt(s, v).y), left, 4);
    /** Under the sole: `v` 0 at its edge and 1 at its middle line. */
    const below = (s: number, v: number, y: number) => {
      const edge = block(s, y);
      const middle = new Vector3(0, y, edge.z);
      const reach = Math.max(1, edge.distanceTo(middle));
      return edge.lerp(middle, v < 0.5 ? Math.min(0.75, 20 / reach) * v * 2 : 1);
    };
    if (kind === "notch") {
      // A slot 20 mm deep, closed at its inner end.
      grid(columns, [0, 0.499], (s, v) => below(s, v, notch), uvUnder, !left, own());
      grid(columns, [0, 1], (s, v) => below(s, 0.499, mix(notch, 0, v)), uvUnder, !left, own());
      grid(columns, [0, 1], (s, v) => (v ? below(s, 1, 0) : below(s, 0.499, 0)), uvUnder, !left, own());
    } else grid(columns, [0, 1], (s, v) => below(s, v, under(s, kind)), uvUnder, !left, own());
    // The upright faces where the height steps.
    const start = under(from + 1e-6, kind);
    if (i > 0 && Math.abs(start - before) > 0.1) {
      const reach = kind === "arch" || list[i - 1]!.kind === "arch" ? 1 : 0.499;
      grid([0, reach], [before, start], (v, y) => below(from, v, y), (v, y) => uvUnder(y / 50, v), !left, own());
    }
    before = under(to - 1e-6, kind);
  });
}
