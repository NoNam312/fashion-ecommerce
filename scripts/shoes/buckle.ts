// The chunky buckle shoe, read off its listing photos. Sizes are millimetres for the left shoe:
// x to its outer side, y up from the floor, z towards the toe, measured from the ankle joint.
// Heights and widths come from the straight side and front photos, places on the outer side from the main photo.
import { CatmullRomCurve3, Vector3 } from "three";
import { alongOf, bezier, builder, outline, sew as sewn, type Mesh, type Outline } from "./last.ts";
import { stretches, tread } from "./sole.ts";
import { Sheet, clamp, ease, grain, mix, noise, table, type Box, type Spot } from "./surface.ts";

const TOE = 203;
const HEEL = -87;
const OUTER = [[-2, TOE], [25, 197], [44, 179], [54, 150], [56, 112], [53, 72], [48, 28], [45, -14], [43, -46], [33, -75], [0, HEEL]];
const INNER = [[-2, TOE], [-28, 196], [-45, 177], [-53, 148], [-54, 110], [-48, 70], [-43, 28], [-42, -14], [-41, -46], [-31, -75], [0, HEEL]];
const OUTLINES = { 1: outline(1, OUTER, [[-28, 196], [-31, -75]]), [-1]: outline(-1, INNER, [[25, 197], [33, -75]]) } as Record<number, Outline>;
const along = alongOf(OUTLINES[1]!);

/** The toe lifts off the floor. */
export const spring = (p: Vector3) => p.setY(p.y + 20 * clamp((p.z - 115) / 93) ** 1.7);

/** The top edge of the thick sole: low under the toes, high under the heel. */
const SOLE = table([[HEEL, 46], [-40, 45], [-9, 43], [35, 37], [65, 32.5], [95, 31], [TOE, 30.5]]);
const soleTop = (z: number) => SOLE(z)[0]!;

/** The middle of the foot from tongue to toe: height by z. */
const CROWN = table([[20, 131.5], [30, 126.5], [36, 124], [51, 115.5], [66, 106], [81, 93.7], [96, 84.3], [110, 78], [125, 73.5], [150, 69], [175, 64]]);
/**
 * Where the leather ends at the top, by place along the sole. Over the front of the foot both sides meet in the
 * middle, tongue included. Then it goes round the tongue's corner and along the collar to the heel.
 */
const TOP = table(
  [
    ...[[TOE, 150], [195, 147], [180, 139], [165, 130], [145, 117], [125, 103], [105, 88], [85, 72], [67, 57], [54, 44], [46, 32], [41, 22]].map(([z, middle]) => [z!, 0, CROWN(middle!)[0]!, middle!]),
    [35, 9, 130.3, 21],
    [29, 17, 127, 18],
    [22, 24, 121.5, 11.5],
    [12, 30.5, 115, 3.5],
    [-2, 36, 107.5, -9],
    [-16, 38, 102.5, -22],
    [-34, 36.5, 103.5, -37],
    [-56, 27, 106.5, -55],
    [-74, 14, 107.5, -67],
    [HEEL, 0, 108, -70],
  ].map(([z, ...rest]) => [along(z!), ...rest]),
);
/** Where the tongue's top edge starts to turn down. */
const TONGUE = along(41);
/** The ridge round the toe: how far in from the sole's edge, and how high. Behind the strap it is only the widest part of the side. */
const RIDGE = table([[TOE, 20, 63.5], [188, 19, 65.5], [170, 17, 68], [140, 15, 70.5], [110, 14.5, 72], [80, 13, 74], [40, 10, 76], [0, 7, 74], [-40, 6.5, 74], [HEEL, 8, 74]].map(([z, ...rest]) => [along(z!), ...rest]));
/** How much of the ridge there is. It runs in under the strap and stops. */
const ridged = (s: number) => ease(along(66), along(78), s);

/** How far up the leather the ridge is. */
const V_RIDGE = 0.42;
const UP = new Vector3(0, 1, 0);

/** The leather: `s` runs from toe to heel, `v` from the sole up to the middle of the foot, or to the collar. */
const upper = (side: number) => (s: number, v: number) => {
  const { at, out } = OUTLINES[side]!;
  const outward = out(s);
  const low = at(s).addScaledVector(outward, -8);
  low.y = soleTop(low.z) + 3;
  const [inset, high] = RIDGE(s) as [number, number];
  const ridge = at(s).addScaledVector(outward, -inset).setY(high);
  const k = ridged(s);
  if (v <= V_RIDGE) {
    const tall = high - low.y;
    const p1 = low.clone().addScaledVector(outward, mix(2.5, 3.5, k)).addScaledVector(UP, tall * 0.4);
    const p2 = ridge.clone().addScaledVector(outward, mix(0.6, 6, k)).addScaledVector(UP, -tall * mix(0.35, 0.22, k));
    const p = bezier(low, p1, p2, ridge, v / V_RIDGE);
    return p.addScaledVector(UP, 1.8 * k * ease(V_RIDGE - 0.05, V_RIDGE, v));
  }
  const [x, y, z] = TOP(s) as [number, number, number];
  const top = new Vector3(x * side, y, z);
  const t = (v - V_RIDGE) / (1 - V_RIDGE);
  const steep = ridge.clone().addScaledVector(UP, (top.y - high) * 0.55).addScaledVector(outward, 0.5);
  const flat = ridge.clone().lerp(top, 0.3).setY(mix(high, top.y, 0.36) + 1.5);
  // Broad and flat over the instep, upright at the collar.
  const collar = ease(TONGUE, along(14), s);
  const over = new Vector3(mix(top.x, ridge.x, 0.62), top.y + mix(0, -1, k), mix(top.z, ridge.z, 0.3));
  const wall = new Vector3(mix(top.x, ridge.x, 0.35), top.y - 13, mix(top.z, ridge.z, 0.35));
  const p = bezier(ridge, steep.lerp(flat, k), over.lerp(wall, collar), top, t);
  // The rolled edge stands above the leather inside it.
  return p.addScaledVector(UP, 1.8 * k * ease(0.05, 0.02, t));
};

/** Which way is up the leather, and which way is out of it. */
const turned = (side: number, s: number, v: number) => {
  const place = upper(side);
  const e = 0.004;
  const up = place(s, Math.min(1, v + e)).sub(place(s, Math.max(0, v - e))).normalize();
  const on = place(Math.min(1, s + e), v).sub(place(Math.max(0, s - e), v)).normalize();
  return { up, normal: on.cross(up).multiplyScalar(side).normalize() };
};

type Read = [x: number, y: number, z: number];
const LATTICE = Object.fromEntries(
  [1, -1].map((side) => {
    const place = upper(side);
    return [side, Array.from({ length: 121 * 81 }, (_, i) => ({ s: (i % 121) / 120, v: Math.floor(i / 121) / 80 })).map((spot) => ({ ...spot, at: place(spot.s, spot.v) }))];
  }),
);
/** The place on the leather nearest to a spot read off a photo. */
const on = (side: number, read: Read) => {
  const wanted = new Vector3(...read);
  const place = upper(side);
  let { s, v } = LATTICE[side]!.reduce((a, b) => (b.at.distanceToSquared(wanted) < a.at.distanceToSquared(wanted) ? b : a));
  for (let step = 1 / 160; step > 1e-4; step /= 2)
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [s2, v2] = [clamp(s + a * step), clamp(v + b * step)];
      if (place(s2, v2).distanceToSquared(wanted) < place(s, v).distanceToSquared(wanted)) [s, v] = [s2, v2];
    }
  return { s, v };
};

/** A line on the leather through spots read off the photos. */
function line(side: number, reads: Read[]) {
  const curve = new CatmullRomCurve3(reads.map((read) => new Vector3(...read)), false, "centripetal");
  const spots = curve.getPoints(90).map((p) => on(side, [p.x, p.y, p.z]));
  const place = upper(side);
  const points = spots.map(({ s, v }) => place(s, v));
  const far = [0];
  for (let i = 1; i < points.length; i++) far.push(far[i - 1]! + points[i]!.distanceTo(points[i - 1]!));
  return { spots, from: nearest(points, far) };
}

/** How far a spot is from a line, and how far along it. */
const nearest = (points: Vector3[], far: number[]) => (at: Vector3) => {
  let [best, along] = [Infinity, 0];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i]!, points[i + 1]!];
    const [ax, ay, az, bx, by, bz] = [at.x - a.x, at.y - a.y, at.z - a.z, b.x - a.x, b.y - a.y, b.z - a.z];
    const size = bx * bx + by * by + bz * bz;
    const t = size === 0 ? 0 : clamp((ax * bx + ay * by + az * bz) / size);
    const d = (ax - bx * t) ** 2 + (ay - by * t) ** 2 + (az - bz * t) ** 2;
    if (d < best) [best, along] = [d, mix(far[i]!, far[i + 1]!, t)];
  }
  return { far: Math.sqrt(best), along };
};

/** Whether a spot is inside a shape drawn on the leather. */
const inside = (shape: { s: number; v: number }[]) => (s: number, v: number) => {
  let within = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [a, b] = [shape[i]!, shape[j]!];
    if (a.v > v !== b.v > v && s < ((b.s - a.s) * (v - a.v)) / (b.v - a.v) + a.s) within = !within;
  }
  return within;
};

/**
 * The strap's front and back edges in matching steps. It grows out of the inner side, crosses the foot, narrows
 * at the buckle and ends in a point low on the outer side.
 */
const FRONT: Read[] = [
  [-39, 76, 69], [-35, 87, 77], [-21, 97, 77.5], [-5, 103, 72], [11, 106, 66], [24, 104, 61.5], [32, 99, 58.5],
  [36, 92, 55], [38, 82, 46], [40, 71, 37], [40, 63, 29], [40, 54, 17], [39.5, 54, 5],
];
const BACK: Read[] = [
  [-40, 74, 12], [-36, 97, 7], [-31, 111, 12], [-19, 121, 24], [-6, 125.5, 32], [8, 124, 34], [22, 117.5, 34],
  [32, 107, 30], [36, 97, 23], [38.5, 84, 16], [39, 77, 10], [39, 67, 2], [39, 58, -4],
];
const STEPS = FRONT.length - 1;
/**
 * The leather under the strap, as a smooth sheet of its own. The strap is stiff, so it passes over the small
 * folds of the tongue instead of following them.
 */
const SHEET = (() => {
  const [columns, rows] = [104, 16];
  const [front, back] = [FRONT, BACK].map((reads) => new CatmullRomCurve3(reads.map((read) => new Vector3(...read)), false, "centripetal")) as [CatmullRomCurve3, CatmullRomCurve3];
  let points: { at: Vector3; normal: Vector3 }[] = [];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= columns; i++) {
      const wanted = front.getPoint(i / columns).lerp(back.getPoint(i / columns), j / rows);
      const side = wanted.x < 0 ? -1 : 1;
      const { s, v } = on(side, [wanted.x, wanted.y, wanted.z]);
      points.push({ at: upper(side)(s, v), normal: turned(side, s, v).normal });
    }
  const pick = (i: number, j: number) => points[clamp(i, 0, columns) + clamp(j, 0, rows) * (columns + 1)]!;
  for (let pass = 0; pass < 10; pass++)
    points = points.map((own, k) => {
      const [i, j] = [k % (columns + 1), Math.floor(k / (columns + 1))];
      if (i === 0 || i === columns) return own;
      const near = [pick(i - 1, j), pick(i + 1, j), ...(j > 0 && j < rows ? [pick(i, j - 1), pick(i, j + 1)] : [])];
      const mean = (which: "at" | "normal") => near.reduce((sum, each) => sum.add(each[which]), new Vector3()).divideScalar(near.length);
      return { at: own.at.clone().lerp(mean("at"), pass < 4 ? 0.5 : 0), normal: own.normal.clone().lerp(mean("normal"), 0.6).normalize() };
    });
  return (a: number, b: number) => {
    const [x, y] = [clamp(a) * columns, clamp(b) * rows];
    const [i, j] = [Math.min(columns - 1, Math.floor(x)), Math.min(rows - 1, Math.floor(y))];
    const read = (which: "at" | "normal") => {
      const row = (k: number) => pick(i, k)[which].clone().lerp(pick(i + 1, k)[which], x - i);
      return row(j).lerp(row(j + 1), y - j);
    };
    return { at: read("at"), normal: read("normal").normalize() };
  };
})();
const SKIRT = 0.06;
/** `a` runs along the strap, `r` across it. The ends of `r` are its cut edges, going down to the leather below. */
const strap = (a: number, r: number, extra = 0) => {
  const b = clamp((r - SKIRT) / (1 - 2 * SKIRT));
  const { at, normal } = SHEET(a, b);
  // On the inner side it is one piece with the shoe, so it only stands up along its front edge.
  const grown = mix(0.25, 2.5, ease(0, 0.1, a)) * mix(1, ease(0.12, 0.32, a), ease(0.1, 0.9, b));
  const step = a * STEPS;
  const puff = 1.7 * ease(7, 7.8, step) * ease(9, 8.3, step);
  const round = 1 - 0.35 * (1 - clamp(4 * b * (1 - b) * 3)) ** 2;
  const lift = (Math.max(0.15, grown) + puff + extra) * round;
  const down = Math.min(1, Math.min(r, 1 - r) / SKIRT);
  return at.addScaledVector(normal, mix(-0.6, lift, down));
};

/** The buckle's corners on the leather: both ends of its bright front bar, then of the back one. */
const FRAME = [[37, 93, 57], [33, 108, 30], [38, 87, 15], [40, 70, 39]].map((read) => {
  const { s, v } = on(1, read as Read);
  return { at: upper(1)(s, v), normal: turned(1, s, v).normal };
});
const buckle = (() => {
  const [a, b, c, d] = FRAME.map(({ at }) => at) as [Vector3, Vector3, Vector3, Vector3];
  const middle = a.clone().add(b).add(c).add(d).multiplyScalar(0.25);
  const long = b.clone().sub(a).add(c).sub(d).normalize();
  const outward = FRAME.reduce((sum, { normal }) => sum.add(normal), new Vector3()).normalize();
  const wide = d.clone().sub(a).add(c).sub(b);
  wide.addScaledVector(long, -wide.dot(long)).normalize();
  const normal = long.clone().cross(wide).normalize();
  if (normal.dot(outward) < 0) normal.negate();
  // The front bar stands proud of the strap and the back one tucks under it.
  wide.addScaledVector(normal, -0.03).normalize();
  normal.copy(long.clone().cross(wide)).normalize();
  if (normal.dot(outward) < 0) normal.negate();
  return { middle, long, wide, normal };
})();
const HALF = { long: 16, wide: 13.8, corner: 4.5, high: 3.6 };
/** Round the frame from the middle of the front bar, as places along and across it. */
const ROUND = (() => {
  const [l, w, c] = [HALF.long, HALF.wide, HALF.corner];
  const points: [number, number][] = [[0, -w], [l - c, -w]];
  const corner = (x: number, y: number, from: number) => {
    for (let i = 1; i <= 4; i++) {
      const angle = from + (i / 4) * (Math.PI / 2);
      points.push([x + c * Math.cos(angle), y + c * Math.sin(angle)]);
    }
  };
  corner(l - c, -(w - c), -Math.PI / 2);
  points.push([l, w - c]);
  corner(l - c, w - c, 0);
  points.push([-(l - c), w]);
  corner(-(l - c), w - c, Math.PI / 2);
  points.push([-l, -(w - c)]);
  corner(-(l - c), -(w - c), Math.PI);
  points.push([0, -w]);
  return points;
})();
/** Across the metal: how far out from its middle line, and how high. */
const BAR = [[-1.9, 0], [-1.9, 1.5], [-1.2, 2.2], [1.2, 2.2], [1.9, 1.5], [1.9, 0], [-1.9, 0]] as const;
const frame = (u: number, v: number) => {
  const i = Math.round(u * (ROUND.length - 1));
  const [x, y] = ROUND[i]!;
  const [cx, cy] = [Math.sign(x) * Math.max(0, Math.abs(x) - HALF.long + HALF.corner), Math.sign(y) * Math.max(0, Math.abs(y) - HALF.wide + HALF.corner)];
  const size = Math.hypot(cx, cy) || 1;
  const [out, high] = BAR[Math.round(v * (BAR.length - 1))]!;
  const { middle, long, wide, normal } = buckle;
  return middle.clone().addScaledVector(long, x + (cx / size) * out).addScaledVector(wide, y + (cy / size) * out).addScaledVector(normal, HALF.high + high);
};
/** The prong, lying over the front bar. */
const prong = (u: number, v: number) => {
  const angle = v * Math.PI;
  const { middle, long, wide, normal } = buckle;
  const tall = 1.5 * Math.sin(angle) + 2.2 * ease(1, 0.6, u) * ease(0, 0.1, u) - 0.4;
  return middle.clone().addScaledVector(wide, -HALF.wide + mix(-2.4, 5, u)).addScaledVector(long, 1.6 * Math.cos(angle)).addScaledVector(normal, HALF.high + tall);
};
/** The ribbed loop round the strap, just behind the buckle. */
const LOOP = [0.772, 0.808] as const;
const loop = (u: number, r: number) => {
  const end = u === 0 || u === 1;
  return strap(mix(...LOOP, clamp((u - 0.1) / 0.8)), r, end ? -0.4 : 1.3);
};

/** The edge of the opening and what can be seen of the inside. Cut at the tongue, padded round the ankle. */
const rim = (side: number) => (s: number, v: number) => {
  const { up, normal } = turned(side, s, 1);
  const padded = ease(along(22), along(6), s);
  const radius = mix(0.9, 3.6, padded);
  const deep = mix(12, 40, padded);
  const top = upper(side)(s, 1);
  const TURN = 0.45;
  const a = Math.min(1, v / TURN) * Math.PI;
  // Under the tongue's top edge the leather lies flat, so its underside goes straight down.
  const over = up.clone().lerp(new Vector3(0, 0.4, -1).normalize(), 1 - padded).normalize();
  const inner = normal.clone().lerp(UP, 1 - padded).normalize();
  top.addScaledVector(over, radius * Math.sin(a)).addScaledVector(inner, -radius * (1 - Math.cos(a)));
  return v > TURN ? top.addScaledVector(up.clone().lerp(new Vector3(0, 0.6, -0.8), 1 - padded).normalize(), (-deep * (v - TURN)) / (1 - TURN)) : top;
};

/** The shiny roll between leather and sole, and the ledge it lies on: how far out from the sole's edge, and how high above it. */
const WELT = [[0, 0], [-0.7, 0.8], [-4, 0.8], [-3.9, 2], [-4.4, 3.6], [-5.6, 4.7], [-7, 4.9], [-10, 4]] as const;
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

/** The side of the thick sole at a height. It spreads towards the floor, most of all at the toe and heel. */
const block = (side: number, s: number, y: number) => {
  const { at, out } = OUTLINES[side]!;
  const p = at(s);
  const outward = out(s);
  const spread = mix(3.6, outward.z < 0 ? 10 : 7.5, outward.z ** 2);
  return p.addScaledVector(outward, spread * clamp(1 - y / soleTop(p.z))).setY(y);
};

const { total } = OUTLINES[1]!;
const NOTCHES = [12 / total, 35 / total, ...[180, 162, 145, 128, 113, 98, 83, 67, -11, -25, -39, -57].map(along), 1 - 34 / total, 1 - 12 / total];
const NOTCH = { deep: 11, wide: 4 };
/** The raised arch between the front tread and the heel. */
const ARCH = [along(53), along(-3)] as const;
const archRoof = (s: number) => {
  const t = clamp((s - ARCH[0]) / (ARCH[1] - ARCH[0]));
  // Square at the front, rounded where it meets the heel.
  return mix(13.5, 21, ease(0, 0.8, t)) - 9 * ease(0.82, 1, t) ** 2;
};
const STRETCHES = stretches(OUTLINES[1]!, NOTCHES, NOTCH.wide, ARCH);

const BOXES = {
  outer: { x: 6, y: 6, width: 1012, height: 262 },
  inner: { x: 6, y: 280, width: 1012, height: 262 },
  rim: { x: 6, y: 554, width: 1012, height: 56 },
  block: { x: 6, y: 622, width: 1012, height: 84 },
  welt: { x: 6, y: 718, width: 1012, height: 48 },
  strap: { x: 6, y: 778, width: 740, height: 240 },
  frame: { x: 758, y: 778, width: 260, height: 40 },
  loop: { x: 758, y: 830, width: 60, height: 188 },
  prong: { x: 830, y: 830, width: 60, height: 30 },
  tread: { x: 830, y: 872, width: 188, height: 60 },
  inside: { x: 830, y: 944, width: 188, height: 60 },
} satisfies Record<string, Box>;

/** Places from 0 to 1, packed closer where `dense` is higher. */
function spaced(count: number, dense: (t: number) => number) {
  const sums = [0];
  for (let i = 0; i < 1000; i++) sums.push(sums[i]! + dense((i + 0.5) / 1000));
  return Array.from({ length: count + 1 }, (_, k) => {
    const wanted = (k / count) * sums[1000]!;
    const i = Math.min(999, Math.max(0, sums.findIndex((sum) => sum >= wanted) - 1));
    return k === count ? 1 : (i + (wanted - sums[i]!) / (sums[i + 1]! - sums[i]!)) / 1000;
  });
}

/** The leather's picture has more room at the tongue, where the surface fans out: from place to picture and back. */
const [toPicture, fromPicture] = (() => {
  const back = spaced(400, (s) => 1 + 1.3 * Math.exp(-(((s - 0.585) / 0.06) ** 2)));
  const read = (list: number[], x: number) => {
    const i = Math.min(399, Math.floor(clamp(x) * 400));
    return mix(list[i]!, list[i + 1]!, clamp(x) * 400 - i);
  };
  const to = Array.from({ length: 401 }, (_, k) => {
    const i = Math.min(399, Math.max(0, back.findIndex((s) => s >= k / 400) - 1));
    return clamp((i + (k / 400 - back[i]!) / (back[i + 1]! - back[i]!)) / 400);
  });
  return [(s: number) => read(to, s), (u: number) => read(back, u)] as const;
})();

/** One left shoe. */
function buildShoe(sheet: Sheet): Mesh {
  const { mesh, grid } = builder(spring);
  const evenly = (count: number) => Array.from({ length: count + 1 }, (_, i) => i / count);
  // Closer together where the toe's corners and the heel turn.
  const round = spaced(49, (s) => 1 + 1.7 * Math.exp(-(((s - 0.11) / 0.055) ** 2)) + 0.8 * ease(0.86, 0.94, s) + 1.6 * Math.exp(-(((s - 0.585) / 0.05) ** 2)));
  const corner = round.reduce((best, s, i) => (Math.abs(s - TONGUE) < Math.abs(round[best]! - TONGUE) ? i : best), 0);
  round[corner] = TONGUE;
  const up = [0, 0.1, 0.21, 0.31, 0.375, 0.4, V_RIDGE, 0.432, 0.449, 0.49, 0.55, 0.62, 0.69, 0.76, 0.83, 0.9, 0.95, 1];
  let own = 100;
  const uv = (box: Box) => (u: number, v: number) => sheet.uv(box, u, v);

  for (const side of [1, -1]) {
    const left = side > 0;
    grid(round, up, upper(side), (s, v) => sheet.uv(left ? BOXES.outer : BOXES.inner, toPicture(s), v), left, 1);
    grid(round.slice(corner), [0, 0.11, 0.22, 0.34, 0.45, 1], rim(side), uv(BOXES.rim), left, 2);
    grid(round, WELT_AT, welt(side), uv(BOXES.welt), left, 3);
    tread({ grid, side, outline: OUTLINES[1]!, stretches: STRETCHES, block: (s, y) => block(side, s, y), top: (s) => soleTop(OUTLINES[side]!.at(s).z), notch: NOTCH.deep, archRoof, uvSide: (s, y) => sheet.uv(BOXES.block, s, y / 47), uvUnder: (u, v) => sheet.uv(BOXES.tread, v, u), own: () => ++own });
    const insole = (u: number, v: number) => {
      const p = OUTLINES[side]!.at(u).addScaledVector(OUTLINES[side]!.out(u), -10);
      return p.set(mix(0, p.x, v), soleTop(p.z) + 9, Math.min(p.z, 150));
    };
    grid(round.filter((_, i) => i % 3 === 0), [0, 1], insole, (u, v) => sheet.uv(BOXES.inside, v, u), !left, 5);
  }

  const across = [0, SKIRT, 0.1, 0.17, 0.3, 0.5, 0.7, 0.83, 0.9, 1 - SKIRT, 1];
  grid(evenly(52), across, strap, uv(BOXES.strap), true, 6);
  grid(ROUND.map((_, i) => i / (ROUND.length - 1)), BAR.map((_, i) => i / (BAR.length - 1)), frame, uv(BOXES.frame), true, 7);
  grid([0, 0.15, 0.4, 0.7, 1], evenly(5), prong, uv(BOXES.prong), true, 8);
  grid([0, 0.1, 0.5, 0.9, 1], across, loop, uv(BOXES.loop), true, 9);
  return mesh;
}

type Colour = [number, number, number];
const LEATHER: Colour = [25, 25, 26];
const THREAD: Colour = [15, 15, 16];
const RUBBER: Colour = [27, 27, 28];
const shade = (colour: Colour, by: number) => colour.map((c) => c * by) as Colour;
const sew = (spot: Spot, across: number, far: number, bold = 1) => sewn(spot, across, far, THREAD, bold);

/** Smooth artificial leather with a soft shine and a very fine grain. */
const leather = ({ x, y, z }: Vector3): Spot => {
  const pore = grain(x / 1.1, y / 1.1, z / 1.1);
  const wave = noise(x / 16, y / 16, z / 16);
  return { height: -0.045 * pore + 0.35 * wave, colour: shade(LEATHER, 1.02 - 0.08 * pore), rough: 0.36 + 0.07 * pore + 0.05 * wave };
};
/** A piece lying on top: raised where `within`, with a dark line under its edge. */
const raise = (spot: Spot, within: boolean, far: number, thick: number) => {
  spot.height += thick * ease(-0.5, 0.5, within ? far : -far);
  spot.colour = shade(spot.colour, within ? mix(0.6, 1, ease(0, 0.6, far)) : mix(0.3, 1, ease(0, 1.8, far)));
};

/** Paints everything the photos show. `open` gives how much light each part gets. */
function paintShoe(sheet: Sheet, open: Record<keyof typeof SHADED, (u: number, v: number) => number>) {
  // The collar's row of stitches, a little below the edge at the front and further down towards the heel.
  const COLLAR: Read[] = [[34, 108, 2], [35, 105, -4], [37.5, 98, -13], [39, 92, -26], [38, 90.5, -40], [32, 91, -56], [25, 93, -65]];
  const HEEL_SEAM: Read[] = [[0, 94, -76], [16, 94, -70], [27, 91, -61], [33, 84, -54], [36, 74, -48], [37.5, 62, -43], [37, 48, -40]];
  const mirrored = (reads: Read[]) => reads.map(([x, y, z]) => [-x, y, z] as Read);
  const parts = {
    // The rounded flap under the strap, and the seam that runs on from it into the sole.
    1: { flap: line(1, [[4, 111, 57], [7, 105, 67], [12, 98, 78], [21, 91, 86], [34, 80, 89], [41, 72, 85], [43, 66, 76], [41, 63, 52], [40, 62, 30], [40, 57, 13], [40, 50, 5], [39, 45, 1]]), corner: 18, tack: [[39, 78, 78], [39.5, 75.5, 84]] as Read[] },
    [-1]: { flap: line(-1, [[-2, 112, 57], [-14, 105, 67], [-27, 95, 73], [-35, 87, 75], [-39, 78, 71], [-41, 71.5, 64], [-41, 71, 50], [-41, 71.5, 36], [-41, 70, 21], [-41, 63, 6], [-39, 54, -2], [-38, 45, -8]]), corner: 50, tack: [[-38, 85, 63], [-38.5, 82, 69]] as Read[] },
  } as const;

  const rimAt = (side: number) => Array.from({ length: 41 }, (_, i) => upper(side)(mix(TONGUE, along(14), i / 40), 1));
  const tip = [...rimAt(-1).reverse(), ...rimAt(1).slice(1)];
  const tipFar = [0];
  for (let i = 1; i < tip.length; i++) tipFar.push(tipFar[i - 1]! + tip[i]!.distanceTo(tip[i - 1]!));
  const tongueTop = nearest(tip, tipFar);

  for (const side of [1, -1] as const) {
    const place = upper(side);
    const { flap, corner, tack } = parts[side];
    const collar = line(side, side > 0 ? COLLAR : mirrored(COLLAR));
    const heel = line(side, side > 0 ? HEEL_SEAM : mirrored(HEEL_SEAM));
    const crease = line(side, [...tack]);
    const quarter = line(1, [[6, 127.5, 31], [15, 125.5, 27], [23, 120.5, 19], [28, 117.5, 9], [31, 116, 1]]);
    const last = flap.spots.at(-1)!;
    const onFlap = inside([...flap.spots, { s: last.s, v: -1 }, { s: 2, v: -1 }, { s: 2, v: 2 }, { s: flap.spots[0]!.s, v: 2 }]);
    const foot = heel.spots.at(-1)!;
    const onHeel = inside([{ s: 2, v: heel.spots[0]!.v }, ...heel.spots, { s: foot.s, v: -1 }, { s: 2, v: -1 }]);
    const ends = quarter.spots;
    const aboveQuarter = inside([{ s: ends[0]!.s - 0.02, v: ends[0]!.v }, ...ends, { s: ends.at(-1)!.s, v: 2 }, { s: ends[0]!.s - 0.02, v: 2 }]);

    sheet.paint(
      side > 0 ? BOXES.outer : BOXES.inner,
      (u, v) => place(fromPicture(u), v),
      (u, v, at) => {
        const s = fromPicture(u);
        const spot = leather(at);
        const k = ridged(s);
        if (k > 0) {
          // The two leathers are sewn together just under the top of the ridge.
          const under = place(s, V_RIDGE).distanceTo(at);
          if (v < V_RIDGE) {
            sew(spot, under - 4.6, s * total, 0.9 * k);
            spot.height -= 0.5 * k * Math.exp(-(((under - 4.4) / 1.1) ** 2));
          } else spot.colour = shade(spot.colour, 1 - 0.45 * k * ease(1.2, 2.4, under) * ease(6, 3, under));
        }
        const f = flap.from(at);
        const within = onFlap(s, v);
        raise(spot, within, f.far, 1.3);
        if (within) {
          sew(spot, f.far - 2.2, f.along);
          if (f.along > corner + 24) sew(spot, f.far - 4.4, f.along + 1.4);
        }
        // One tack pulls the leather in, close to the flap's corner.
        const pull = crease.from(at);
        spot.height -= 0.75 * Math.exp(-((pull.far / 1) ** 2)) - 0.5 * Math.exp(-(((pull.far - 2.6) / 1.6) ** 2));
        const h = heel.from(at);
        const behind = onHeel(s, v);
        raise(spot, behind, h.far, 1.2);
        if (behind) {
          sew(spot, h.far - 2, h.along, 0.9);
          sew(spot, h.far - 4.2, h.along + 1.4, 0.9);
        } else {
          const c = collar.from(at);
          sew(spot, c.far, c.along, 0.8);
        }
        if (side > 0) {
          const q = quarter.from(at);
          const tongue = aboveQuarter(s, v);
          if (q.far < 14) raise(spot, !tongue, q.far, 1.1 * ease(14, 5, q.far));
          if (!tongue && v > 0.5) sew(spot, q.far - 2, q.along, 0.8);
        }
        // Round the top of the tongue, where nothing lies over it.
        if (s > along(62) && s < along(18) && (side < 0 || aboveQuarter(s, v))) {
          const t = tongueTop(at);
          sew(spot, t.far - 4.5, t.along, 0.9);
        }
        // The narrow tab folded over the back.
        const tab = Math.abs(at.x);
        if (s > 0.93 && at.y > 93.5 && tab < 8) {
          const over = Math.min(5.5 - tab, at.y - 94.5);
          spot.height += 1.1 * ease(-0.4, 0.4, over);
          spot.colour = shade(spot.colour, over > 0 ? 0.8 : mix(0.45, 1, ease(0, -1.6, over)));
        }
        if (v < 0.06) spot.colour = shade(spot.colour, mix(0.4, 1, v / 0.06));
        return spot;
      },
      // Both sides run on into each other over the foot, so no shade gathers there.
      (u, v) => {
        const s = fromPicture(u);
        const own = (side > 0 ? open.outer : open.inner)(s, Math.min(v, s < TONGUE ? 0.95 : 1));
        return s < TONGUE ? mix(own, (open.outer(s, 0.95) + open.inner(s, 0.95)) / 2, ease(0.8, 0.97, v)) : own;
      },
    );
  }

  sheet.paint(
    BOXES.rim,
    rim(1),
    (_, v, at) => {
      const skin = leather(at);
      const deep = ease(0.3, 0.6, v);
      return { height: skin.height, colour: shade(skin.colour, mix(1, 0.62, deep)), rough: mix(skin.rough, 0.62, deep) };
    },
    open.rim,
  );

  const rubber = ({ x, y, z }: Vector3): Spot => {
    const [fine, wide] = [noise(x / 0.7, y / 0.7, z / 0.7), noise(x / 5, y / 5, z / 5)];
    return { height: 0.1 * fine + 0.12 * wide, colour: shade(RUBBER, 0.92 + 0.1 * fine + 0.08 * wide), rough: 0.64 + 0.1 * fine };
  };
  sheet.paint(
    BOXES.block,
    (s, v) => block(1, s, v * 47),
    (s, v, at) => {
      const spot = rubber(at);
      // A narrow smooth band under the lip.
      const below = soleTop(OUTLINES[1]!.at(s).z) - v * 47;
      const band = ease(3.4, 2.8, below);
      spot.height += 0.35 * band;
      spot.colour = shade(spot.colour, 1 + 0.35 * band);
      return spot;
    },
    (_, v) => mix(0.66, 1, ease(0, 0.4, v)),
  );
  sheet.paint(
    BOXES.welt,
    welt(1),
    (s, v, at) => {
      if (v > 2.1 / 7) return { height: 0.04 * noise(at.x, at.y, at.z), colour: [25, 25, 26], rough: 0.24 };
      // Moulded to look like thick sewing: slanting stitches end to end.
      const far = s * total;
      const across = clamp((v * 7 - 1.05) / 0.9);
      const t = (((far + across * 1.6) / 4.6) % 1 + 1) % 1;
      const up = ease(0, 0.18, t) * ease(1, 0.82, t) * Math.sin(Math.PI * across);
      return { height: 0.9 * up, colour: shade(RUBBER, 0.5 + 0.75 * up), rough: 0.55 };
    },
    open.welt,
  );

  const line3 = (r: number) => {
    const points = Array.from({ length: 121 }, (_, i) => strap(i / 120, r));
    const far = [0];
    for (let i = 1; i < points.length; i++) far.push(far[i - 1]! + points[i]!.distanceTo(points[i - 1]!));
    return nearest(points, far);
  };
  const [first, back] = [line3(SKIRT), line3(1 - SKIRT)];
  sheet.paint(
    BOXES.strap,
    strap,
    (a, r, at) => {
      const spot = leather(at);
      const cut = Math.min(r, 1 - r) < SKIRT * 0.9;
      if (cut) return { ...spot, colour: shade(spot.colour, 0.55), rough: 0.6 };
      const [f, b] = [first(at), back(at)];
      if (f.far < b.far) sew(spot, f.far - 2.4, f.along);
      else sew(spot, b.far - 2.4, b.along);
      // It bends where it goes under the front bar and over the back one.
      const step = a * STEPS;
      const tight = Math.exp(-(((step - 7.25) / 0.16) ** 2)) + 0.7 * Math.exp(-(((step - 8.75) / 0.14) ** 2));
      spot.colour = shade(spot.colour, 1 - 0.5 * Math.min(1, tight));
      spot.rough -= 0.06 * ease(7.2, 7.8, step) * ease(9, 8.4, step);
      return spot;
    },
    open.strap,
  );

  const flat = (u: number, v: number) => new Vector3(u * 60, v * 20, 0);
  sheet.paint(BOXES.frame, flat, (u, v) => {
    // The front bar is the bright one. The rest is dark, smoky chrome.
    const bright = ease(0.16, 0.12, Math.min(u, 1 - u)) * ease(0.24, 0.3, v) * ease(0.8, 0.72, v);
    return { height: 0, colour: mix3([84, 84, 87], [205, 205, 208], bright), rough: mix(0.24, 0.3, bright), metal: 1 };
  });
  sheet.paint(BOXES.prong, flat, () => ({ height: 0, colour: [74, 74, 77], rough: 0.26, metal: 1 }));
  sheet.paint(BOXES.loop, (u, r) => new Vector3(u * 6, r * 27, 0), (u, r) => {
    const rib = Math.abs(Math.sin(r * 27 * Math.PI * 1.15));
    const hem = Math.min(u, 1 - u) < 0.2;
    return { height: hem ? 0.2 : 0.35 * rib, colour: shade([78, 78, 80], hem ? 0.75 : 0.6 + 0.5 * rib), rough: 0.7 };
  });
  sheet.paint(BOXES.tread, flat, (_, __, at) => ({ ...rubber(at), colour: shade(RUBBER, 0.35) }));
  sheet.paint(BOXES.inside, flat, () => ({ height: 0, colour: [15, 15, 16], rough: 0.75 }));
}
const mix3 = (a: Colour, b: Colour, t: number) => a.map((c, i) => mix(c, b[i]!, t)) as Colour;

/** Just off the leather, clear of the flat faces it is built from. */
const clear = (side: number) => (s: number, v: number) => upper(side)(s, v).addScaledVector(turned(side, s, v).normal, 1);
/** The parts whose own shade is worked out, with how finely and which way they face. */
const SHADED = {
  outer: { place: clear(1), columns: 120, rows: 32, flip: 1 },
  inner: { place: clear(-1), columns: 120, rows: 32, flip: -1 },
  rim: { place: rim(1), columns: 36, rows: 8, flip: 1 },
  welt: { place: welt(1), columns: 40, rows: 14, flip: 1 },
  strap: { place: (a: number, r: number) => strap(a, r), columns: 48, rows: 14, flip: 1 },
};

export const buckleShoe = { slug: "chunky-buckle-shoe", spring, build: buildShoe, paint: paintShoe, shaded: SHADED };
