// The washed chunky derby, read off its listing photos. Sizes are millimetres for the left shoe:
// x to its outer side, y up from the floor, z towards the toe, measured from the ankle joint.
// The positions come from working out where the main photo was taken from, using the outline of the sole.
import { CatmullRomCurve3, Vector3 } from "three";
import { alongOf, bezier, builder, outline, sew as sewn, type Mesh, type Outline } from "./last.ts";
import { Seam, Sheet, clamp, ease, grain, mix, noise, table, type Box, type Spot } from "./surface.ts";

const TOE = 206;
const HEEL = -91;
const OUTER = [[-2, TOE], [24, 200], [43, 182], [54, 152], [57, 114], [54, 74], [49, 30], [46, -14], [44, -48], [33, -79], [0, HEEL]];
const INNER = [[-2, TOE], [-28, 199], [-45, 180], [-54, 150], [-54, 112], [-48, 72], [-43, 30], [-42, -14], [-41, -48], [-31, -79], [0, HEEL]];
const OUTLINES = { 1: outline(1, OUTER, [[-28, 199], [-31, -79]]), [-1]: outline(-1, INNER, [[24, 200], [33, -79]]) } as Record<number, Outline>;
const along = alongOf(OUTLINES[1]!);

/** The top edge of the thick sole: low under the toes, high under the heel. */
const soleTop = (z: number) => mix(50, 24, clamp((z + 60) / 180));

/**
 * The top edge of the leather by place along the sole: across the front, up the lacing, over the collar to the heel.
 * Then how upright it is there, and how high and how far the side bulges.
 */
const EDGE = table(
  [
    [TOE, 0, 93, 104, 9, 52, 9.5],
    [185, 5, 92.7, 104, 9, 50, 9.5],
    [165, 11, 91.7, 103.6, 8, 45, 8.5],
    [140, 15.5, 90.4, 103, 8, 33, 5.5],
    [120, 18, 89.5, 102, 7, 24, 3.5],
    [104, 19.5, 92, 96, 6, 22, 3],
    [85, 20.5, 97.5, 82, 6, 22, 3],
    [62, 22, 106.5, 62, 6, 23, 3],
    [40, 26, 116, 41, 8, 24, 3],
    [28, 31, 109.5, 28, 13, 22, 3.5],
    [10, 37, 98, 9, 14, 16, 3.5],
    [-10, 39, 92, -9, 13, 14, 3.5],
    [-32, 38, 93.5, -29, 14, 14, 4],
    [-58, 30, 101, -54, 16, 17, 5],
    [-76, 16, 106, -69, 18, 19, 6],
    [HEEL, 0, 108, -74, 18, 20, 6.5],
  ].map(([z, ...rest]) => [along(z!), ...rest]),
);

/** Half the width of the tongue where it leaves the front. */
const TONGUE_WIDE = 18;
const THROAT = along(120);

/** The leather: `s` runs from toe to heel, `v` from the sole to the top edge. */
const upper = (side: number) => (s: number, v: number) => {
  const { at, out } = OUTLINES[side]!;
  const outward = out(s);
  const low = at(s).addScaledVector(outward, -8);
  low.y = soleTop(low.z) + 6;
  const [x, y, z, upright, rise, bulge] = EDGE(s) as [number, number, number, number, number, number];
  const top = new Vector3(x * side, y, z);
  // Across the front this is the very line the tongue starts from.
  if (s < THROAT) top.set(x * side, 93 - 3.5 * (x / TONGUE_WIDE) ** 2, 104 - 2 * (x / TONGUE_WIDE) ** 2);
  const p1 = low.clone().addScaledVector(outward, bulge).setY(low.y + rise);
  const p2 = new Vector3(mix(top.x, low.x, 0.5), top.y - upright, mix(top.z, low.z, mix(0.62, 0.5, ease(along(185), along(130), s))));
  return bezier(low, p1, p2, top, v);
};

const turned = (side: number, s: number, v: number) => {
  const place = upper(side);
  const e = 0.004;
  const up = place(s, Math.min(1, v + e)).sub(place(s, Math.max(0, v - e))).normalize();
  const on = place(Math.min(1, s + e), v).sub(place(Math.max(0, s - e), v)).normalize();
  return { up, normal: on.cross(up).multiplyScalar(side).normalize() };
};

/** The folded edge and what can be seen of the inside. A cut edge along the laces, padded round the ankle. */
const rim = (side: number) => (s: number, v: number) => {
  const { up, normal } = turned(side, s, 1);
  const padded = ease(along(40), along(12), s);
  const radius = mix(mix(0.15, 1, ease(along(122), along(108), s)), 4.6, padded);
  const deep = mix(4, 40, padded);
  const top = upper(side)(s, 1);
  const TURN = 0.45;
  const a = Math.min(1, v / TURN) * Math.PI;
  top.addScaledVector(up, radius * Math.sin(a)).addScaledVector(normal, -radius * (1 - Math.cos(a)));
  return v > TURN ? top.addScaledVector(up, (-deep * (v - TURN)) / (1 - TURN)) : top;
};

/** The black roll between leather and sole, and the ledge it lies on: how far out from the sole's edge, and how high above it. */
const WELT = [[0, 0], [-0.8, 0.7], [-4.2, 0.7], [-3.6, 2.4], [-3.4, 4.6], [-4.4, 6.8], [-6.4, 8], [-10, 7.6]] as const;
const WELT_AT = WELT.map((_, i) => i / (WELT.length - 1));
const welt = (side: number) => (s: number, v: number) => {
  const { at, out } = OUTLINES[side]!;
  const i = Math.min(WELT.length - 2, Math.floor(v * (WELT.length - 1)));
  const t = v * (WELT.length - 1) - i;
  const [a, b] = [WELT[i]!, WELT[i + 1]!];
  const p = at(s);
  const high = soleTop(p.z);
  return p.addScaledVector(out(s), mix(a[0], b[0], t)).setY(high + mix(a[1], b[1], t));
};

/** The side of the thick sole at a height, wider towards the floor. */
const block = (side: number, s: number, y: number, inset = 0) => {
  const { at, out } = OUTLINES[side]!;
  const p = at(s);
  const down = 1 - y / soleTop(p.z);
  return p.addScaledVector(out(s), 5.4 * clamp(down * 1.06) - inset).setY(y);
};

/** The notches in the tread, as z on the outer side, with the ones round the toe and heel as steps along the edge. */
const NOTCHES = (() => {
  const { total } = OUTLINES[1]!;
  const front = along(157);
  const back = along(-59);
  return [...[60, 40, 20].map((mm) => front - mm / total), ...[157, 135, 115, 96, 79, 64, -15, -30, -45, -59].map(along), ...[17, 33].map((mm) => back + mm / total)];
})();
const NOTCH = { deep: 9, wide: 5.4 };
/** The raised arch between the front tread and the heel. */
const ARCH = [along(49), along(-6)] as const;
const archRoof = (s: number) => {
  const t = clamp((s - ARCH[0]) / (ARCH[1] - ARCH[0]));
  // Square at the front, rounded where it meets the heel.
  return mix(13, 20, ease(0, 0.6, t)) - 11 * ease(0.8, 1, t) ** 2;
};
/** Stretches of the sole's edge between cuts, and how high its underside is at each end. */
const STRETCHES = (() => {
  const { total } = OUTLINES[1]!;
  const half = NOTCH.wide / 2 / total;
  const list: { from: number; to: number; kind: "tread" | "notch" | "arch" }[] = [];
  let from = 0;
  const upTo = (to: number, kind: "tread" | "notch" | "arch") => {
    list.push({ from, to, kind });
    from = to;
  };
  for (const at of NOTCHES) {
    if (at > ARCH[1] && from < ARCH[0]) {
      upTo(ARCH[0], "tread");
      upTo(ARCH[1], "arch");
    }
    upTo(at - half, "tread");
    upTo(at + half, "notch");
  }
  upTo(1, "tread");
  return list;
})();

/** The tongue, which is one piece with the front: height, z and half its width up the middle, then how it falls and turns back at the sides. */
const TONGUE = table([[0, 93, 104, TONGUE_WIDE, 3.5, 2], [0.07, 94, 99.8, 18.8, 4.3, 2.1], [0.22, 97.5, 91, 21, 6, 2.5], [0.5, 105.5, 74, 24, 8, 4], [0.74, 113.5, 59, 25, 8, 6], [0.9, 124.5, 48, 25, 7, 8], [1, 132, 44, 24, 6, 8.5]]);
/** `a` goes round the tongue: 0 to 0.5 across the front, then back behind it. */
const tongue = (a: number, t: number) => {
  const [y, z, wide, sag, back] = TONGUE(t) as [number, number, number, number, number];
  const angle = a * Math.PI * 2;
  const x = -Math.cos(angle);
  const behind = a > 0.5 ? 2.2 * Math.sin(angle) : 0;
  const corner = 5 * x ** 6 * ease(0.86, 1, t);
  return new Vector3(x * wide, y - sag * x * x - corner + behind * 0.5, z - back * x * x + behind);
};

const ROWS = 4;
const HOLE_AT = (row: number) => mix(along(91), along(46.5), row / (ROWS - 1));
/** How far up the leather the holes are: a set distance from the edge. */
const holeHeight = (side: number, s: number) => {
  const place = upper(side);
  let v = 1;
  let far = 0;
  while (far < 9.5) {
    far += place(s, v).distanceTo(place(s, v - 0.005));
    v -= 0.005;
  }
  return v;
};
const holes = (side: number) =>
  Array.from({ length: ROWS }, (_, row) => {
    const s = HOLE_AT(row);
    const v = holeHeight(side, s);
    return { s, v, at: upper(side)(s, v), ...turned(side, s, v) };
  });

const CORD = 2.7;
/** Each round lace comes out of its hole, crosses the tongue and goes under the other side, further up. */
function lace(side: number, row: number) {
  const hole = holes(side)[row]!;
  const s = HOLE_AT(row);
  const edge = turned(side, s, 1);
  const over = upper(side)(s, 1);
  const to = HOLE_AT(row + (row === ROWS - 1 ? 0.3 : 0.55));
  const far = turned(-side, to, 1);
  const end = upper(-side)(to, 1);
  const middle = over.clone().add(end).multiplyScalar(0.5);
  const up = edge.normal.clone().add(far.normal).normalize();
  const path = new CatmullRomCurve3(
    [
      hole.at.clone().addScaledVector(hole.normal, -2.6).addScaledVector(hole.up, -0.4),
      hole.at.clone().addScaledVector(hole.normal, 2).addScaledVector(hole.up, 1.6),
      over.clone().addScaledVector(edge.normal, 3.6),
      middle.addScaledVector(up, side > 0 ? 7.8 : 4.6),
      end.clone().addScaledVector(far.normal, 1.4).addScaledVector(far.up, 4),
      end.clone().addScaledVector(far.normal, -4.5).addScaledVector(far.up, -4),
    ],
    false,
    "centripetal",
  );
  return (t: number, a: number) => {
    const forward = path.getTangentAt(clamp(t, 0.001, 0.999));
    const across = up.clone().cross(forward).normalize();
    const out = forward.clone().cross(across).normalize();
    const angle = a * Math.PI * 2;
    const thick = CORD * mix(0.72, 1, ease(0, 0.16, t));
    return path.getPointAt(t).addScaledVector(across, -Math.cos(angle) * thick).addScaledVector(out, Math.sin(angle) * thick);
  };
}

/** The toe lifts off the floor a little. */
const spring = (p: Vector3) => p.setY(p.y + 10 * clamp((p.z - 120) / (TOE - 120)) ** 2);

const BOXES = {
  outer: { x: 6, y: 6, width: 1012, height: 286 },
  inner: { x: 6, y: 304, width: 1012, height: 286 },
  rim: { x: 6, y: 602, width: 1012, height: 80 },
  block: { x: 6, y: 694, width: 1012, height: 108 },
  welt: { x: 6, y: 814, width: 1012, height: 52 },
  tongue: { x: 6, y: 878, width: 250, height: 140 },
  lace: { x: 268, y: 878, width: 420, height: 60 },
  tread: { x: 268, y: 950, width: 200, height: 68 },
  inside: { x: 480, y: 950, width: 200, height: 68 },
} satisfies Record<string, Box>;

/** One left shoe. */
function buildShoe(sheet: Sheet): Mesh {
  const { mesh, grid } = builder(spring);
  const evenly = (count: number) => Array.from({ length: count + 1 }, (_, i) => i / count);
  // Closer together where the toe and heel turn.
  const round = evenly(42).map((t) => t - 0.0175 * Math.sin(t * Math.PI * 4));
  let own = 100;

  for (const side of [1, -1]) {
    const left = side > 0;
    grid(round, evenly(11), upper(side), (u, v) => sheet.uv(left ? BOXES.outer : BOXES.inner, u, v), left, 1);
    // Across the front the leather runs straight on into the tongue, so there is no edge.
    grid(round.filter((s) => s > along(119)), [0, 0.11, 0.22, 0.34, 0.45, 1], rim(side), (u, v) => sheet.uv(BOXES.rim, u, v), left, 2);
    grid(round, WELT_AT, welt(side), (u, v) => sheet.uv(BOXES.welt, u, v), left, 3);

    // The tread is cut for real, so each stretch of it is its own piece with sharp corners.
    const HIGH = 50;
    const flat = (u: number, v: number) => sheet.uv(BOXES.tread, v, u);
    const under = (s: number, kind: string) => (kind === "notch" ? NOTCH.deep : kind === "arch" ? archRoof(s) : 0);
    /** How high the cut beside a stretch is where they meet. */
    const cutAt = (i: number, s: number) => (STRETCHES[i] ? under(s, STRETCHES[i]!.kind) : undefined);
    let before = 0;
    STRETCHES.forEach(({ from, to, kind }, i) => {
      const steps = kind === "arch" ? 7 : Math.max(1, Math.ceil(((to - from) * OUTLINES[1]!.total) / 11));
      const columns = Array.from({ length: steps + 1 }, (_, k) => mix(from, to, k / steps));
      const wallAt = (s: number, v: number) => {
        const [low, high] = [under(s, kind), soleTop(OUTLINES[side]!.at(s).z)];
        if (kind !== "tread") return block(side, s, mix(low, high, v));
        // A corner halfway, level with the cuts on either side, so no hairline gap opens beside them.
        const step = mix(cutAt(i - 1, from) ?? cutAt(i + 1, to)!, cutAt(i + 1, to) ?? cutAt(i - 1, from)!, (s - from) / (to - from));
        return block(side, s, v < 0.5 ? mix(low, step, v * 2) : mix(step, high, v * 2 - 1));
      };
      grid(columns, kind === "tread" ? [0, 0.5, 1] : [0, 1], wallAt, (s, v) => sheet.uv(BOXES.block, s, wallAt(s, v).y / HIGH), left, 4);
      /** Under the sole: `v` 0 at its edge and 1 at its middle line. */
      const below = (s: number, v: number, y: number) => {
        const edge = block(side, s, y);
        const middle = new Vector3(0, y, edge.z);
        const reach = Math.max(1, edge.distanceTo(middle));
        return edge.lerp(middle, v < 0.5 ? Math.min(0.75, 20 / reach) * v * 2 : 1);
      };
      if (kind === "notch") {
        // A slot 20 mm deep, closed at its inner end.
        grid(columns, [0, 0.499], (s, v) => below(s, v, NOTCH.deep), flat, left === false, ++own);
        grid(columns, [0, 1], (s, v) => below(s, 0.499, mix(NOTCH.deep, 0, v)), flat, left === false, ++own);
        grid(columns, [0, 1], (s, v) => (v ? below(s, 1, 0) : below(s, 0.499, 0)), flat, left === false, ++own);
      } else grid(columns, [0, 1], (s, v) => below(s, v, under(s, kind)), flat, left === false, ++own);
      // The upright faces where the height steps.
      const start = under(from + 1e-6, kind);
      if (i > 0 && Math.abs(start - before) > 0.1) {
        const reach = kind === "arch" || STRETCHES[i - 1]!.kind === "arch" ? 1 : 0.499;
        grid([0, reach], [before, start], (v, y) => below(from, v, y), (v, y) => sheet.uv(BOXES.tread, v, y / 50), left === false, ++own);
      }
      before = under(to - 1e-6, kind);
    });

    const insole = (u: number, v: number) => {
      const p = OUTLINES[side]!.at(u).addScaledVector(OUTLINES[side]!.out(u), -10);
      return p.set(mix(0, p.x, v), soleTop(p.z) + 9, Math.min(p.z, 150));
    };
    grid(round.filter((_, i) => i % 3 === 0), [0, 1], insole, (u, v) => sheet.uv(BOXES.inside, v, u), !left, 5);
  }
  grid(evenly(20), [0, 0.07, 0.22, 0.36, 0.5, 0.63, 0.76, 0.86, 0.94, 1], tongue, (u, v) => sheet.uv(BOXES.tongue, u < 0.5 ? u * 2 : 2 - u * 2, v), true, 6);
  let cord = 10;
  for (const side of [1, -1])
    for (let row = 0; row < ROWS; row++) {
      const path = lace(side, row);
      grid(evenly(8), evenly(16), (a, t) => path(t, a), (a, t) => sheet.uv(BOXES.lace, t, a), false, ++cord);
    }
  return mesh;
}

type Colour = [number, number, number];
const BROWN: Colour = [104, 80, 71];
const PALE: Colour = [139, 119, 109];
const SMOKE: Colour = [62, 53, 56];
const EDGES: Colour = [38, 32, 30];
const THREAD: Colour = [82, 46, 42];
const CORDS: Colour = [98, 63, 57];
const LINING: Colour = [96, 84, 76];
const RUBBER: Colour = [55, 54, 52];
const shade = (colour: Colour, by: number) => colour.map((c) => c * by) as Colour;
const blend = (a: Colour, b: Colour, t: number) => a.map((c, i) => mix(c, b[i]!, t)) as Colour;
const sew = (spot: Spot, across: number, far: number, bold = 0.9) => sewn(spot, across, far, THREAD, bold);

/** Soft patches of several sizes, 0 to 1. */
const cloud = ({ x, y, z }: Vector3, size: number) =>
  0.5 * noise(x / size, y / size, z / size) + 0.3 * noise((x / size) * 2.1 + 9, (y / size) * 2.1, (z / size) * 2.1) + 0.2 * noise((x / size) * 4.7, (y / size) * 4.7 + 5, (z / size) * 4.7);

/** Artificial nubuck: matte, finely napped, rubbed pale in patches and smoked dark over the toe. */
const nubuck = (at: Vector3): Spot => {
  const { x, y, z } = at;
  const nap = noise(x / 0.45, y / 0.45, z / 0.45) - 0.5;
  const crease = grain(x / 1.5, y / 1.5, z / 1.5);
  const worn = ease(0.36, 0.74, cloud(at, 21));
  const dusty = ease(0.28, 0.78, cloud(new Vector3(x + 80, y, z), 8));
  const deep = ease(0.55, 0.3, cloud(new Vector3(x, y + 60, z), 34));
  let colour = blend(BROWN, PALE, 0.85 * worn * mix(0.3, 1, dusty) + 0.05);
  colour = shade(colour, 1 - 0.14 * deep);
  // The smoke sits on the crown of the toe and thins out in patches.
  const crown = Math.hypot(x / 50, (y - 66) / 36, (z - 194) / 40);
  const smoke = ease(1.25, 0.25, crown + 0.7 * (cloud(at, 15) - 0.5));
  colour = blend(colour, SMOKE, 0.88 * smoke);
  colour = blend(colour, PALE, 0.4 * smoke * worn * dusty);
  return { height: 0.05 * nap - 0.05 * crease + 0.5 * (noise(x / 18, y / 18, z / 18) - 0.5), colour: shade(colour, 1 + 0.12 * nap - 0.05 * crease), rough: 0.83 - 0.08 * smoke + 0.05 * nap };
};

const brushed = ({ x, y, z }: Vector3): Spot => {
  const hair = noise((x + z) / 1.1, y / 7, z / 1.1);
  return { height: 0.3 * hair, colour: shade(LINING, 0.78 + 0.4 * hair), rough: 0.92 };
};

/** Paints everything the photos show. `open` gives how much light each part gets. */
function paintShoe(sheet: Sheet, open: Record<keyof typeof SHADED, (u: number, v: number) => number>) {
  for (const side of [1, -1]) {
    const place = upper(side);
    /** How far up the leather a height is, so seams can be given as measured. */
    const upTo = (s: number, y: number) => {
      let [low, high] = [0, 1];
      for (let i = 0; i < 24; i++) {
        const middle = (low + high) / 2;
        if (place(s, middle).y < y) low = middle;
        else high = middle;
      }
      return (low + high) / 2;
    };
    const curved = (corners: [number, number][], t: number): [number, number] => {
      const curve = new CatmullRomCurve3(corners.map(([z, y]) => new Vector3(z, y, 0)), false, "centripetal");
      const p = curve.getPoint(t);
      const s = along(p.x);
      return [s, upTo(s, p.y)];
    };
    const seam = (corners: [number, number][]) => new Seam(corners, place, curved);
    // The lacing panel: down its front edge to a sharp corner, then back in a curve to the sole.
    const FRONT: [number, number][] = [[107, 95], [109, 87], [107, 78], [103.5, 68], [101.5, 60]];
    const LOWER: [number, number][] = [[101.5, 60], [84, 63], [64, 62], [49, 56], [39, 47], [35, 36]];
    const [front, lower] = [seam(FRONT), seam(LOWER)];
    const frontAt = table([...FRONT].reverse().map(([z, y]) => [y, z]));
    const lowerAt = table([...LOWER].reverse().map(([z, y]) => [z, y]));
    const diagonal = seam([[104, 72], [66, 88], [25, 105]]);
    const COLLAR: [number, number][] = [[33, 112], [22, 101.5], [8, 90.5], [-10, 83.5], [-32, 84], [-56, 88], [-76, 90.5], [HEEL, 91]];
    const collar = seam(COLLAR);
    const collarAt = table([...COLLAR].reverse().map(([z, y]) => [z, y]));
    const top = new Seam([[0, 0], [1, 0]], place, (_, t) => [mix(along(112), 1, t), 1]);
    const eyes = holes(side).map(({ at }) => at);
    const [sTurn, sLast] = [along(33), along(110)];

    sheet.paint(
      side > 0 ? BOXES.outer : BOXES.inner,
      place,
      (s, v, at) => {
        const spot = nubuck(at);
        // Read where the sole is, as the seams were.
        const z = OUTLINES[1]!.at(s).z;
        const [f, l] = [front.from(at), lower.from(at)];
        const inside = z < frontAt(clamp(at.y, 60, 95))[0]! && (z < 35 || at.y > (z > 101.5 ? 60 : lowerAt(z)[0]!));
        const edge = Math.min(f.far, l.far);
        // The panel is a thick piece on top, with a dark raw edge and a shadow under it.
        spot.height += 1.5 * ease(-0.35, 0.35, inside ? edge : -edge);
        if (inside) spot.colour = blend(EDGES, spot.colour, ease(0.35, 1, edge));
        else spot.colour = shade(spot.colour, mix(0.42, 1, ease(0, 2.6, edge)));
        if (inside) {
          const t = top.from(at);
          sew(spot, f.far - 3, f.along);
          if (f.far > 3) {
            sew(spot, l.far - 3, l.along);
            sew(spot, l.far - 9.5, l.along + 1);
          }
          const d = diagonal.from(at);
          if (f.far > 3.4) {
            sew(spot, d.far - 1.35, d.along, 0.8);
          }
          if (s < sTurn) sew(spot, t.far - 3, t.along);
          if (s > sLast && t.far < 1) spot.colour = blend(EDGES, spot.colour, ease(0.2, 0.9, t.far));
          const c = collar.from(at);
          if (s > sTurn - 0.005) {
            sew(spot, c.far, c.along);
            // The collar above the row is padded.
            const over = at.y > collarAt(z)[0]! ? c.far : 0;
            spot.height += 0.7 * ease(0, 5, over);
          }
          const eye = Math.min(...eyes.map((hole) => hole.distanceTo(at)));
          if (eye < 6) spot.height -= 0.6 * ease(6, 2.4, eye);
          if (eye < 2.6) Object.assign(spot, { colour: blend([10, 8, 8], spot.colour, ease(2, 2.6, eye)), rough: 0.95 });
        }
        // The narrow black strip down the back.
        const strip = Math.abs(at.x);
        if (s > 0.93 && strip < 7) {
          const on = ease(4.7, 4.3, strip);
          spot.height += 0.9 * on;
          spot.colour = blend(shade(spot.colour, mix(0.6, 1, ease(4.5, 6, strip))), [24, 23, 23], on);
          spot.rough = mix(spot.rough, 0.6, on);
        }
        if (v < 0.06) spot.colour = shade(spot.colour, mix(0.45, 1, v / 0.06));
        return spot;
      },
      // Where the front runs on into the tongue there is no edge to cast a shade.
      (s, v) => (side > 0 ? open.outer : open.inner)(s, Math.min(v, mix(0.86, 1, ease(along(118), along(106), s)))),
    );
  }

  sheet.paint(
    BOXES.rim,
    rim(1),
    (s, v, at) => {
      const cloth = ease(along(36), along(24), s) * ease(0.06, 0.14, v);
      const [skin, soft] = [nubuck(at), brushed(at)];
      // Brushed at the top, black further in.
      const deep = ease(0.42, 0.62, v);
      const raw = ease(along(110), along(100), s) * (1 - ease(along(36), along(24), s));
      return {
        height: mix(skin.height, soft.height, cloth),
        colour: blend(blend(skin.colour, EDGES, raw), blend(soft.colour, [20, 19, 19], deep), cloth),
        rough: mix(skin.rough, soft.rough, cloth),
      };
    },
    open.rim,
  );

  const { total } = OUTLINES[1]!;
  const rubber = ({ x, y, z }: Vector3): Spot => {
    const [fine, wide] = [noise(x / 0.8, y / 0.8, z / 0.8), noise(x / 2.2, y / 2.2, z / 2.2)];
    const patch = cloud(new Vector3(x, y, z), 22) - 0.5;
    return { height: 0.26 * fine + 0.2 * wide, colour: shade(RUBBER, 0.84 + 0.2 * fine + 0.12 * wide + 0.25 * patch), rough: 0.74 + 0.14 * fine };
  };
  sheet.paint(
    BOXES.block,
    (s, v) => block(1, s, v * 50),
    (s, v, at) => {
      const spot = rubber(at);
      const below = soleTop(OUTLINES[1]!.at(s).z) - v * 50;
      // A smooth band under the lip.
      const band = ease(3.6, 2.6, below);
      spot.height = mix(spot.height, 0.5, band);
      spot.colour = blend(spot.colour, shade(RUBBER, 1.12), 0.6 * band);
      return spot;
    },
    (_, v) => mix(0.62, 1, ease(0, 0.45, v)),
  );
  sheet.paint(
    BOXES.welt,
    welt(1),
    (s, v, at) => {
      const roll = v > 2.1 / 7;
      if (roll) {
        const fine = noise(at.x / 1.2, at.y / 1.2, at.z / 1.2);
        return { height: 0.06 * fine, colour: shade([40, 40, 38], 0.95 + 0.1 * fine), rough: 0.5 };
      }
      // Moulded to look like a sewn strip: short bars, each with fine ribs across it.
      const far = s * total;
      const bar = ease(0.06, 0.12, (far / 6.2) % 1) * ease(1, 0.94, (far / 6.2) % 1);
      const across = ease(0.13, 0.17, v) * ease(0.29, 0.25, v);
      const rib = Math.sin((far * Math.PI) / 0.62) * 0.5 + 0.5;
      const up = across * bar * (0.55 + 0.45 * rib);
      return { height: 0.6 * up, colour: shade(RUBBER, 0.62 + 0.55 * up), rough: 0.72 };
    },
    open.welt,
  );

  sheet.paint(
    BOXES.tongue,
    (u, v) => tongue(u / 2, v),
    (u, v, at) => {
      const spot = nubuck(at);
      const x = (u - 0.5) * 2;
      const under = (1 - v) * 78;
      const side = (1 - Math.abs(x)) * 25;
      spot.colour = blend(EDGES, spot.colour, ease(0.3, 1.1, Math.min(under, side + 2 * ease(0.2, 0.08, v))));
      if (side > 3) sew(spot, under - 3, x * 25);
      return spot;
    },
    (u, v) => open.tongue(u, Math.max(v, 0.16)),
  );

  sheet.paint(
    BOXES.lace,
    (u, v) => new Vector3(u * 66, v * 17, 0),
    (u, v) => {
      const [far, round] = [u * 66, v * 14];
      // Round braid: long ribs, each made of slanting strands.
      const rib = Math.abs(Math.sin(round * Math.PI * 0.5 + 0.0));
      const lean = Math.floor(round / 2) % 2 ? 1 : -1;
      const strand = 0.5 + 0.5 * Math.sin(((far + lean * (round % 2) * 0.8) * Math.PI * 2) / 1.5);
      const h = 0.65 * Math.sqrt(rib) + 0.35 * strand * rib;
      const ends = ease(0, 0.07, u) * ease(1, 0.86, u);
      return { height: 0.4 * h, colour: shade(CORDS, (0.62 + 0.52 * h) * mix(0.4, 1, ends)), rough: 0.82 };
    },
  );
  const flat = (u: number, v: number) => new Vector3(u * 60, v * 20, 0);
  sheet.paint(BOXES.tread, flat, (_, __, at) => ({ ...rubber(at), colour: shade(RUBBER, 0.6) }));
  sheet.paint(BOXES.inside, flat, () => ({ height: 0, colour: [22, 21, 21], rough: 0.95 }));
}

/** The parts whose own shade is worked out, with how finely and which way they face. */
const SHADED = {
  outer: { place: upper(1), columns: 50, rows: 14, flip: -1 },
  inner: { place: upper(-1), columns: 50, rows: 14, flip: 1 },
  rim: { place: rim(1), columns: 36, rows: 8, flip: -1 },
  welt: { place: welt(1), columns: 40, rows: 14, flip: -1 },
  tongue: { place: (u: number, v: number) => tongue(u / 2, v), columns: 12, rows: 16, flip: 1 },
};

export const derby = { slug: "washed-chunky-derby", spring, build: buildShoe, paint: paintShoe, shaded: SHADED };
