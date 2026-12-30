// The plain low sneaker, read off its listing photos. Sizes are millimetres for the left shoe:
// x to its outer side, y up from the floor, z towards the toe, measured from the ankle joint.
import { CatmullRomCurve3, Vector3 } from "three";
import { alongOf, bezier, builder, outline, sew as sewn, type Mesh, type Outline } from "./last.ts";
import { Seam, Sheet, clamp, ease, grain, mix, noise, table, type Box, type Spot } from "./surface.ts";

const TOE = 197;
const HEEL = -86;

/** The sole from toe to heel. The outer side curves more than the inner. */
const OUTER = [[-3, TOE], [17, 190], [34, 170], [44, 140], [48, 104], [46, 66], [42, 24], [40, -20], [38, -52], [27, -77], [0, HEEL]];
const INNER = [[-3, TOE], [-23, 189], [-38, 168], [-45, 138], [-46, 104], [-42, 66], [-39, 24], [-38, -20], [-36, -52], [-26, -77], [0, HEEL]];
const OUTLINES = { 1: outline(1, OUTER, [[-23, 189], [-26, -77]]), [-1]: outline(-1, INNER, [[17, 190], [27, -77]]) } as Record<number, Outline>;
const along = alongOf(OUTLINES[1]!);

const soleTop = (z: number) => 27 + 4 * ease(90, -60, z);

/** The top edge of the leather by place along the sole: round the throat, up the lacing, over the collar to the heel. Then how upright it is there. */
const EDGE = table(
  [
    [TOE, 0, 51, 147, 3],
    [175, 5, 51, 146.5, 3],
    [146, 11, 51.5, 145, 3.5],
    [134, 14, 56, 134, 5],
    [110, 17, 67, 110, 6],
    [85, 19, 78, 84, 6.5],
    [60, 21, 88.5, 59, 7],
    [45, 24, 92.5, 47, 9],
    [32, 31, 90, 36, 13],
    [10, 37, 82, 12, 19],
    [-30, 38, 80, -24, 19],
    [-60, 31, 85, -57, 18],
    [-77, 17, 92, -74, 18],
    [HEEL, 0, 95, -79, 18],
  ].map(([z, ...rest]) => [along(z!), ...rest]),
);

/** The leather: `s` runs from toe to heel, `v` from the sole to the top edge. */
const upper = (side: number) => (s: number, v: number) => {
  const { at, out } = OUTLINES[side]!;
  const outward = out(s);
  const low = at(s).addScaledVector(outward, -3.6);
  low.y = soleTop(low.z) - 1;
  const [x, y, z, upright] = EDGE(s) as [number, number, number, number];
  const top = new Vector3(x * side, y, z);
  const rise = mix(17, 24, ease(0, along(110), s));
  const bulge = mix(2.5, 3.5, ease(along(-40), 1, s));
  const p1 = low.clone().addScaledVector(outward, bulge).setY(low.y + rise);
  const p2 = new Vector3(mix(top.x, low.x, 0.5), top.y - upright, mix(top.z, low.z, 0.5));
  return bezier(low, p1, p2, top, v);
};

const turned = (side: number, s: number, v: number) => {
  const place = upper(side);
  const e = 0.004;
  const up = place(s, Math.min(1, v + e)).sub(place(s, Math.max(0, v - e))).normalize();
  const on = place(Math.min(1, s + e), v).sub(place(Math.max(0, s - e), v)).normalize();
  const normal = on.cross(up).multiplyScalar(side).normalize();
  return { up, normal };
};

/** The folded edge and what can be seen of the inside. Thin along the laces, padded round the ankle. */
const rim = (side: number) => (s: number, v: number) => {
  const { up, normal } = turned(side, s, 1);
  const padded = ease(along(42), along(18), s);
  const radius = mix(1, 3.6, padded);
  const deep = mix(4, 34, padded);
  const top = upper(side)(s, 1);
  const TURN = 0.4;
  const a = Math.min(1, v / TURN) * Math.PI;
  top.addScaledVector(up, radius * Math.sin(a)).addScaledVector(normal, -radius * (1 - Math.cos(a)));
  return v > TURN ? top.addScaledVector(up, (-deep * (v - TURN)) / (1 - TURN)) : top;
};

/** The side of the sole from the floor up: how far out, and how high. */
const WALL = [[-3, 0], [-0.4, 0.05], [0.5, 0.3], [0.5, 0.79], [-0.5, 0.835], [0.7, 0.875], [0.7, 0.965], [-0.3, 1], [-5, 1]] as const;
const WALL_AT = WALL.map((_, i) => i / (WALL.length - 1));
const wall = (side: number) => (s: number, v: number) => {
  const { at, out } = OUTLINES[side]!;
  const i = Math.min(WALL.length - 2, Math.floor(v * (WALL.length - 1)));
  const t = v * (WALL.length - 1) - i;
  const [a, b] = [WALL[i]!, WALL[i + 1]!];
  const p = at(s).addScaledVector(out(s), mix(a[0], b[0], t));
  return p.setY(mix(a[1], b[1], t) * soleTop(p.z));
};
/** How high up the wall this is, 0 to 1. */
const wallHeight = (v: number) => {
  const i = Math.min(WALL.length - 2, Math.floor(v * (WALL.length - 1)));
  return mix(WALL[i]![1], WALL[i + 1]![1], v * (WALL.length - 1) - i);
};

/** The tongue from under the toe up to its top: height, z, half its width. */
const TONGUE = table([[0, 37, 157, 14], [0.18, 49, 138, 15.5], [0.5, 68.5, 98, 19], [0.76, 87.5, 60, 23], [0.9, 102, 49.5, 25], [1, 111, 46.5, 24]]);
const tongueMiddle = (t: number) => {
  const [y, z] = TONGUE(t) as [number, number, number];
  const [y2, z2] = TONGUE(Math.min(1, t + 0.02)) as [number, number, number];
  const [y1, z1] = TONGUE(Math.max(0, t - 0.02)) as [number, number, number];
  return { at: new Vector3(0, y, z), out: new Vector3(0, z1 - z2, y2 - y1).normalize(), wide: TONGUE(t)[2]! };
};
/** `a` goes round the tongue: 0 to 0.5 across the front, then back behind it. */
const tongue = (a: number, t: number) => {
  const { at, out, wide } = tongueMiddle(t);
  const angle = a * Math.PI * 2;
  const x = -Math.cos(angle);
  // The top corners are round.
  const narrow = 1 - 0.08 * ease(0.86, 1, t) ** 2;
  const thick = 2.4 * Math.sqrt(Math.max(0, 1 - ease(0.93, 1, t) * 0.85));
  const bent = 7.5 * x * x;
  const sag = (1.5 * x * x + 9 * x ** 4) * ease(0.82, 1, t);
  return at.add(new Vector3(x * wide * narrow, -sag, 0)).addScaledVector(out, Math.sign(Math.sin(angle)) * Math.abs(Math.sin(angle)) ** 0.7 * thick - bent);
};

const ROWS = 6;
const HOLE_AT = (row: number) => mix(along(125), along(52), row / (ROWS - 1));
/** How far up the leather the holes are: a set distance from the edge. */
const holeHeight = (side: number, s: number) => {
  const place = upper(side);
  let v = 1;
  let far = 0;
  while (far < 8) {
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

const LACE = { wide: 5, thick: 0.85 };
/** Each lace comes out of its hole, crosses the tongue and goes under the other side, one row up. */
function lace(side: number, row: number) {
  const hole = holes(side)[row]!;
  const s = HOLE_AT(row);
  const edge = turned(side, s, 1);
  const over = upper(side)(s, 1);
  const to = HOLE_AT(row + (row === ROWS - 1 ? 0.45 : 0.62));
  const far = turned(-side, to, 1);
  const end = upper(-side)(to, 1);
  const middle = over.clone().add(end).multiplyScalar(0.5);
  const up = edge.normal.clone().add(far.normal).normalize();
  const path = new CatmullRomCurve3(
    [
      hole.at.clone().addScaledVector(hole.normal, -1.2).addScaledVector(hole.up, 0.2),
      hole.at.clone().addScaledVector(hole.normal, 1.5).addScaledVector(hole.up, 2.4),
      over.clone().addScaledVector(edge.normal, 1.7),
      middle.addScaledVector(up, side > 0 ? 6 : 4),
      end.clone().addScaledVector(far.normal, -2.9).addScaledVector(far.up, 2),
      end.clone().addScaledVector(far.normal, -3.4).addScaledVector(far.up, -4),
    ],
    false,
    "centripetal",
  );
  const facing = (t: number) => (t < 0.5 ? edge.normal.clone().lerp(up, t * 2) : up.clone().lerp(far.normal, t * 2 - 1)).normalize();
  return (t: number, a: number) => {
    const along = path.getTangentAt(clamp(t, 0.001, 0.999));
    const across = facing(t).cross(along).normalize();
    const out = along.clone().cross(across).normalize();
    const angle = a * Math.PI * 2;
    // Squeezed where it comes through the hole.
    const wide = LACE.wide * mix(0.5, 1, ease(0, 0.24, t));
    const flat = Math.sign(Math.sin(angle)) * Math.abs(Math.sin(angle)) ** 0.6;
    return path.getPointAt(t).addScaledVector(across, -Math.cos(angle) * wide).addScaledVector(out, flat * LACE.thick);
  };
}

/** The toe lifts off the floor a little. */
const spring = (p: Vector3) => p.setY(p.y + 8 * clamp((p.z - 118) / (TOE - 118)) ** 2);

const BOXES = {
  upper: { x: 6, y: 6, width: 1012, height: 440 },
  rim: { x: 6, y: 460, width: 1012, height: 110 },
  wall: { x: 6, y: 584, width: 1012, height: 150 },
  tongue: { x: 6, y: 748, width: 260, height: 268 },
  lace: { x: 282, y: 748, width: 420, height: 56 },
  metal: { x: 282, y: 824, width: 40, height: 40 },
  rubber: { x: 342, y: 824, width: 180, height: 180 },
  inside: { x: 542, y: 824, width: 160, height: 180 },
} satisfies Record<string, Box>;

/** One left shoe. */
function buildShoe(sheet: Sheet): Mesh {
  const { mesh, grid } = builder(spring);
  let group = 0;
  const evenly = (count: number) => Array.from({ length: count + 1 }, (_, i) => i / count);
  // Closer together where the toe and heel turn, and round the top corner of the lacing.
  const round = evenly(44).map((t) => t - 0.035 * Math.sin(t * Math.PI * 4) * 0.5);

  for (const side of [1, -1]) {
    const left = side > 0;
    group = 1;
    grid(round, evenly(12), upper(side), (u, v) => sheet.uv(BOXES.upper, u, v), left, group);
    grid(round, [0, 0.1, 0.2, 0.3, 0.4, 0.7, 1], rim(side), (u, v) => sheet.uv(BOXES.rim, u, v), left, group);
    group = 2;
    grid(round, WALL_AT, wall(side), (u, v) => sheet.uv(BOXES.wall, u, v), left, group);
    group = 3;
    const under = (u: number, v: number) => {
      const p = wall(side)(u, 0);
      return p.setX(mix(0, p.x, v));
    };
    grid(round, [0, 1], under, (u, v) => sheet.uv(BOXES.rubber, v, u), left, group);
    group = 4;
    const insole = (u: number, v: number) => {
      const p = OUTLINES[side]!.at(u).addScaledVector(OUTLINES[side]!.out(u), -5);
      return p.set(mix(0, p.x, v), soleTop(p.z) + 5, Math.min(p.z, 150));
    };
    grid(round.filter((_, i) => i % 2 === 0), [0, 1], insole, (u, v) => sheet.uv(BOXES.inside, v, u), !left, group);
  }
  group = 5;
  grid(evenly(20), [0, 0.12, 0.25, 0.38, 0.5, 0.62, 0.74, 0.84, 0.91, 0.96, 1], tongue, (u, v) => sheet.uv(BOXES.tongue, u < 0.5 ? u * 2 : 2 - u * 2, v), true, group);
  for (const side of [1, -1]) {
    for (let row = 0; row < ROWS; row++) {
      group++;
      grid(evenly(6), [0, 0.06, 0.13, 0.23, 0.35, 0.48, 0.61, 0.74, 0.87, 1], (a, t) => lace(side, row)(t, a), (a, t) => sheet.uv(BOXES.lace, t, a < 0.5 ? a * 2 : 2 - a * 2), false, group);
      group++;
      const { at, up, normal } = holes(side)[row]!;
      const on = up.clone().cross(normal);
      const ring = (a: number, t: number) => {
        const [angle, tube] = [a * Math.PI * 2, t * Math.PI];
        const from = 3.3 - Math.cos(tube) * 0.8;
        return at.clone().addScaledVector(up, Math.cos(angle) * from).addScaledVector(on, Math.sin(angle) * from).addScaledVector(normal, Math.sin(tube) * 0.75 + 0.35);
      };
      grid(evenly(12), evenly(3), ring, (a, t) => sheet.uv(BOXES.metal, a, t), true, group);
    }
  }
  return mesh;
}

type Colour = [number, number, number];
const LEATHER: Colour = [30, 30, 32];
const THREAD: Colour = [22, 22, 23];
const RUBBER: Colour = [33, 33, 34];
const shade = (colour: Colour, by: number) => colour.map((c) => c * by) as Colour;

const leather = ({ x, y, z }: Vector3): Spot => {
  const crease = grain(x / 1.2, y / 1.2, z / 1.2);
  const soft = noise(x / 16, y / 16, z / 16) - 0.5;
  return { height: -0.065 * crease + 0.5 * soft, colour: shade(LEATHER, 1 - 0.12 * crease + 0.1 * soft), rough: 0.44 + 0.1 * crease + 0.06 * soft };
};
const sew = (spot: Spot, across: number, far: number, bold = 1) => sewn(spot, across, far, THREAD, bold);
const woven = ({ x, y, z }: Vector3): Spot => {
  const [a, b] = [Math.sin(((x + z) * Math.PI) / 0.95), Math.sin((y * Math.PI) / 0.95)];
  const h = a * b;
  return { height: 0.16 * h, colour: shade([25, 25, 26], 1 + 0.25 * h), rough: 0.92 };
};

/** Paints everything the photos show. `open` gives how much light each part gets. */
function paintShoe(sheet: Sheet, open: Record<keyof typeof SHADED, (u: number, v: number) => number>) {
  const place = upper(1);
  const curved = (corners: [number, number][], t: number): [number, number] => {
    const curve = new CatmullRomCurve3(corners.map(([z, v]) => new Vector3(along(z), v, 0)), false, "centripetal");
    const p = curve.getPoint(t);
    return [p.x, clamp(p.y)];
  };
  const seam = (corners: [number, number][]) => new Seam(corners, place, curved);
  const FRONT = 141;
  const BACK = 122;
  const TAB = 0.52;
  const front = seam([[FRONT, 0], [FRONT, 0.5], [FRONT + 1, 1]]);
  const back = seam([[BACK, 0], [BACK, 0.25], [BACK, TAB + 0.02]]);
  const across = seam([[FRONT, TAB], [(FRONT + BACK) / 2, TAB + 0.01], [BACK, TAB + 0.02]]);
  /** The lower edge of the lacing panel, as height up the leather for each place along it. */
  const PANEL: [number, number][] = [[BACK, TAB + 0.02], [115, 0.6], [97, 0.665], [75, 0.7], [56, 0.735], [44, 0.79], [35, 0.89], [31, 1]];
  const panel = seam(PANEL);
  const panelAt = table(PANEL.map(([z, v]) => [along(z), v]));
  const counter = seam([[45, 0.785], [30, 0.74], [16, 0.7], [4, 0.62], [-3, 0.48], [-5, 0.25], [-5, 0]]);
  const PATCH: [number, number][] = [[-60, 1], [-61.5, 0.8], [-65, 0.66], [-72, 0.61], [-79, 0.6], [HEEL, 0.6]];
  const patch = seam(PATCH);
  const patchAt = table(PATCH.map(([z, v]) => [along(z), v]));
  const [sFront, sBack, sPanel, sPatch] = [along(FRONT), along(BACK), along(31), along(-60)];
  const eyes = holes(1).map(({ at }) => at);

  sheet.paint(
    BOXES.upper,
    place,
    (s, v, at) => {
      const spot = leather(at);
      const raise = (inside: boolean, far: number, by: number) => {
        spot.height += by * ease(-0.45, 0.45, inside ? far : -far);
        // A dark line where the upper piece sits on the lower one.
        if (!inside) spot.colour = shade(spot.colour, mix(0.62, 1, ease(0, 1.1, far)));
      };
      const f = front.from(at);
      const isFront = s > sFront;
      if (isFront || f.far < 3) {
        const p = panel.from(at);
        const inTab = isFront && s < sBack && v < TAB + 0.01;
        const inPanel = isFront && s < sPanel && !inTab && (s < sBack || v > panelAt(s)[0]!);
        const [b, a] = [back.from(at), across.from(at)];
        const lifted = inTab || inPanel;
        const edge = Math.min(f.far, b.far, v > TAB - 0.02 ? p.far : Infinity);
        raise(lifted, edge, 1.3);
        // The tab is its own piece: a groove runs between it and the lacing panel.
        if (isFront && s < sBack) spot.height -= 0.9 * Math.exp(-((a.far / 0.5) ** 2));
        if (lifted) {
          sew(spot, f.far - 2.2, f.along, 1.12);
          if (inTab) {
            sew(spot, f.far - 5, f.along + 1, 1.12);
            sew(spot, b.far - 2.2, b.along, 1.12);
            sew(spot, b.far - 5, b.along + 1, 1.12);
          } else {
            if (s < sBack + 0.01) sew(spot, a.far - 2.2, a.along, 1.12);
            sew(spot, p.far - 2.2, p.along, 1.12);
          }
        }
      }
      if (s > along(47) && !(s < sPanel && v > panelAt(s)[0]!)) {
        const c = counter.from(at);
        sew(spot, c.far, c.along, 0.8);
      }
      if (s > sPatch - 0.03) {
        const p = patch.from(at);
        const inside = s > sPatch && v > patchAt(s)[0]!;
        raise(inside, p.far, 1.1);
        if (inside) sew(spot, p.far - 1.9, p.along, 0.8);
      }
      // Pulled tight round the holes, and dark inside them.
      const eye = Math.min(...eyes.map((hole) => hole.distanceTo(at)));
      if (eye < 7.5) spot.height -= 0.35 * ease(7.5, 4, eye);
      if (eye < 3) Object.assign(spot, { colour: [5, 5, 5], rough: 1, height: spot.height - 1 });
      // Tucked into the sole.
      if (v < 0.05) spot.colour = shade(spot.colour, mix(0.55, 1, v / 0.05));
      return spot;
    },
    open.upper,
  );

  sheet.paint(
    BOXES.rim,
    rim(1),
    (s, v, at) => {
      const fabric = ease(along(36), along(26), s) * ease(0.1, 0.16, v);
      const [skin, cloth] = [leather(at), woven(at)];
      const edge = Math.exp(-(((v - 0.13) / 0.02) ** 2)) * ease(along(36), along(26), s);
      return { height: mix(skin.height, cloth.height, fabric) - 0.5 * edge, colour: skin.colour.map((c, i) => mix(c, cloth.colour[i]!, fabric) * (1 - 0.4 * edge)) as Colour, rough: mix(skin.rough, cloth.rough, fabric) };
    },
    open.rim,
  );

  const { total } = OUTLINES[1]!;
  const [sPebble, sRear] = [along(124), along(-68)];
  sheet.paint(
    BOXES.wall,
    wall(1),
    (s, v, at) => {
      const high = wallHeight(v);
      const spot: Spot = { height: 0.12 * (noise(at.x / 9, at.y / 9, at.z / 9) - 0.5), colour: shade(RUBBER, 1), rough: 0.6 + 0.05 * noise(at.x, at.y, at.z) };
      const far = s * total;
      const edge = Math.max(sPebble * total - far, far - sRear * total);
      if (v < 7 / 8) {
        const up = high * 29;
        const inside = Math.min(edge, up - 1.6, 0.775 * 29 - up);
        const block = ease(-0.3, 0.3, inside);
        spot.height += 0.6 * block;
        // Rows of small raised diamonds.
        const [a, b] = [(far + up * 1.4) / 3.3, (far - up * 1.4) / 3.3];
        const peak = 1 - 2 * Math.max(Math.abs(a - Math.round(a)), Math.abs(b - Math.round(b)));
        const pebble = ease(0.4, 1.1, inside);
        spot.height += 0.9 * pebble * ease(0, 0.75, peak);
        spot.colour = shade(RUBBER, mix(1, mix(0.68, 1.15, ease(0.05, 0.6, peak)), pebble));
        // Behind the pebbles a fine moulded line follows the lip.
        if (edge < 0) spot.height -= 0.45 * Math.exp(-(((up - 20.5) / 0.35) ** 2));
        spot.height -= 0.5 * Math.exp(-((edge / 0.35) ** 2)) * ease(0.8, 0.78, high);
      }
      const groove = Math.exp(-(((high - 0.835) / 0.018) ** 2)) * (v < 7 / 8 ? 1 : 0);
      spot.colour = shade(spot.colour, 1 - 0.45 * groove);
      if (v > 7.6 / 8) spot.colour = shade(spot.colour, mix(1, 0.6, (v - 0.95) / 0.05));
      return spot;
    },
    open.wall,
  );

  sheet.paint(
    BOXES.tongue,
    (u, v) => tongue(u / 2, v),
    (u, v, at) => {
      const spot = leather(at);
      const x = (u - 0.5) * 2;
      // The bound top edge, with one row of stitching under it.
      const under = (1 - v) * 78 - 8.5 + 2 * x * x;
      spot.height += 0.6 * ease(0.5, -0.5, under);
      sew(spot, under + 1.4, x * 26, 0.8);
      return spot;
    },
    open.tongue,
  );

  sheet.paint(
    BOXES.lace,
    (u, v) => new Vector3(u * 58, v * 9, 0),
    (u, v) => {
      const [far, wide] = [u * 58, v * 9];
      // Flat braid: slanting strands that meet along two ribs.
      const third = Math.abs((((wide / 4.5) % 1) + 1) % 1 - 0.5) * 2;
      const strand = Math.sin(((far + third * 1.7) / 0.8) * Math.PI);
      const cross = Math.cos((wide / 1.12) * Math.PI * 2) * 0.35;
      const h = strand * 0.75 + cross * strand;
      const ends = ease(0, 0.08, u) * ease(1, 0.8, u);
      const edge = ease(0, 0.09, v) * ease(1, 0.91, v);
      return { height: 0.24 * h + 0.35 * edge, colour: shade([20, 20, 21], (0.95 + 0.32 * h) * mix(0.45, 1, ends) * mix(0.75, 1, edge)), rough: 0.88 };
    },
  );
  const flat = (u: number, v: number) => new Vector3(u * 60, v * 60, 0);
  sheet.paint(BOXES.metal, flat, () => ({ height: 0, colour: [128, 128, 132], rough: 0.34, metal: 1 }));
  sheet.paint(BOXES.rubber, flat, (u, v) => ({ height: 0.6 * ease(0.2, 0.6, Math.sin(v * 130)) , colour: shade(RUBBER, 0.85), rough: 0.75 }));
  sheet.paint(BOXES.inside, flat, (_, __, at) => ({ ...woven(at), colour: [16, 16, 17] }));
}

/** The parts whose own shade is worked out, with how finely and which way they face. */
const SHADED = {
  upper: { place: upper(1), columns: 50, rows: 14, flip: -1 },
  rim: { place: rim(1), columns: 36, rows: 8, flip: -1 },
  wall: { place: wall(1), columns: 36, rows: 16, flip: -1 },
  tongue: { place: (u: number, v: number) => tongue(u / 2, v), columns: 12, rows: 18, flip: 1 },
};

export const sneaker = { slug: "plain-low-sneaker", spring, build: buildShoe, paint: paintShoe, shaded: SHADED };
