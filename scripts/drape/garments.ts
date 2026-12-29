// Pattern pieces for real listings, cut to the seller's size charts where they give one.
import { Vector3 } from "three";
import { ELBOW, KNEE, WRIST, armTube, ease, mix, trunkTube, type Weights } from "./figure.ts";
import { curve, type Piece, type Point, type Seam } from "./pattern.ts";
import type { Fabric } from "./simulate.ts";

/** Raised detail laid on a piece, such as a seam, belt loop or waistband. Sizes in metres. `lean` slants the far end. */
export type Trim = { piece: string; line: Point[]; width: number; height: number; flat?: boolean; lean?: number };

export type Design = {
  slug: string;
  pieces: Piece[];
  seams: Seam[];
  fabric: Fabric;
  /** Another design worn underneath while this one is draped. */
  over?: string;
  /** An oval the cloth must stay out of, such as the helmet. */
  clear?: { at: [number, number, number]; radii: [number, number, number] };
  /** Size of one cloth triangle, in metres. Large garments need bigger ones to stay in budget. */
  grain?: number;
  /** The painter marks some spots as bare metal. */
  metal?: boolean;
  /** Pieces with a plain lining. `swatch` is a free spot on the sheet, in metres, where its colour is painted. */
  lining?: { pieces: string[]; colour: string; swatch: Point };
  /** A sewn-in neck label, on the inside. `at` is the middle of its top edge. */
  label?: { piece: string; at: Point; width: number; height: number; swatch: Point };
  /** Zip pulls, hanging straight down from a point on the cloth. `lies` lays one on the cloth below it instead. */
  pulls?: { piece: string; at: Point; width: number; length: number; lies?: boolean }[];
  /** A D-shaped wire ring, flat side up, hanging from a point on the cloth. `like` is the stud whose metal it shares. */
  rings?: { piece: string; at: Point; width: number; drop: number; like: number }[];
  /** Bones that must not pull on a point, even after smoothing. */
  keepOut?: (bone: string, pieces: string[], standing: Vector3) => boolean;
  trims: Trim[];
  studs?: Stud[];
  /** Named lines on the left-hand pieces, which the painter follows. */
  marks?: Record<string, Point[]>;
  /** Plain fabric colour, used until the textures are painted. */
  colour: string;
  padding?: (y: number, limb: string) => number;
  /** Which bones a point follows, before the result is smoothed across the cloth. */
  follow: (piece: string, at: Point, standing: Vector3) => Weights;
  /** Where each piece sits on the texture sheet, in metres. */
  sheet: { width: number; height: number; at: Record<string, Point> };
};

/** The clothes hide the stand-in's narrow frame, so fit them to a broader chest and shoulders. */
const broad = (y: number, limb: string) =>
  limb === "trunk"
    ? 0.014 * (1 - ease(1.04, 1.1, y)) + 0.016 * ease(1.2, 1.34, y) * (1 - ease(1.4, 1.45, y))
    : limb.startsWith("arm")
      ? 0.002 + 0.016 * ease(1.24, 1.36, y)
      : 0;

/** Moves a line sideways: to its left when `by` is positive. */
const beside = (line: Point[], by: number) =>
  line.map(([x, y], i): Point => {
    const [a, b] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const size = Math.hypot(dx, dy) || 1;
    return [x - (dy / size) * by, y + (dx / size) * by];
  });

const flipX = (line: Point[]): Point[] => line.map(([x, y]): Point => [-x, y]).reverse();

/** Size XL to 2XL from the listing: bust 118 cm, shoulder 51 cm. Sleeve and body are cut to this figure. */
export function longSleeve(): Design {
  const HPS = 1.505;
  const y = (down: number) => HPS - down;
  const shoulderSeam: Point[] = [[0.095, y(0)], [0.255, y(0.06)]];
  const armhole = curve([[0.255, y(0.06)], [0.243, y(0.13)], [0.252, y(0.22)], [0.298, y(0.31)]]);
  const side = curve([[0.298, y(0.31)], [0.3, y(0.5)], [0.296, y(0.685)]]);
  const hem: Point[] = [[0.296, y(0.685)], [-0.296, y(0.685)]];
  const neckFront = curve([[-0.095, y(0)], [-0.08, y(0.05)], [-0.045, y(0.078)], [0, y(0.086)], [0.045, y(0.078)], [0.08, y(0.05)], [0.095, y(0)]]);
  const neckBack = curve([[-0.095, y(0)], [-0.06, y(0.018)], [0, y(0.024)], [0.06, y(0.018)], [0.095, y(0)]]);
  const torso = trunkTube([
    [0.76, 0.2, 0.155],
    [1.0, 0.205, 0.158],
    [1.2, 0.215, 0.16],
    [1.38, 0.23, 0.155],
    [1.46, 0.23, 0.135],
    [1.52, 0.215, 0.1],
    [1.56, 0.2, 0.08],
  ]);
  const halfWidth = 0.3;
  const panel = (name: string, front: boolean, neck: Point[]): Piece => ({
    name,
    edges: {
      neck,
      // Edge order is anticlockwise as seen on the pattern, starting at the character's right of the neck.
      shoulderL: shoulderSeam,
      armL: armhole,
      sideL: side,
      hem,
      sideR: flipX(side),
      armR: flipX(armhole),
      shoulderR: flipX(shoulderSeam),
    },
    place: (px, py, lift) => {
      const turn = (Math.max(-1, Math.min(1, px / halfWidth)) * Math.PI) / 2;
      // Starts a little high and drops on, so no part begins inside the shoulders.
      return torso.point(py + 0.035, front ? Math.PI / 2 + turn : -Math.PI / 2 - turn, lift);
    },
  });

  // The sleeve is one piece, folded round the arm and closed underneath.
  const CUFF = 0.04;
  const [cap, bicep, cuff, long] = [0.062, 0.248, 0.113, 0.63];
  const capHalf = curve([[0, 0], [0.08, -0.008], [0.165, -0.036], [bicep, -cap]]);
  const under = curve([[bicep, -cap], [0.192, -0.32], [0.15, -0.49], [cuff + 0.003, CUFF - long], [cuff, -long]]);
  const CUFF_AT = WRIST - 0.002;
  const sleeve = (side: 1 | -1): Piece => {
    const arm = armTube(side, [
      [-0.12, 0.07, 0.085],
      [0.05, 0.075, 0.085],
      [0.25, 0.066, 0.072],
      [WRIST - 0.1, 0.058, 0.062],
      [WRIST - 0.045, 0.0375, 0.0375],
      [0.75, 0.0365, 0.0365],
    ]);
    return {
      name: side === 1 ? "sleeveL" : "sleeveR",
      edges: {
        capFront: [...capHalf],
        underFront: under,
        cuff: [[cuff, -long], [-cuff, -long]],
        underBack: flipX(under),
        capBack: flipX(capHalf),
      },
      holds: ([, py]) => py < CUFF - long + 0.001,
      // Positive x is the front of the arm.
      place: (px, py, lift) => {
        const width = py > -cap ? bicep : mix(bicep, cuff, (-py - cap) / (long - cap));
        // The sleeve is cut longer than the arm. The cuff is held at the wrist, so the extra stacks above it.
        const t = py < CUFF - long ? CUFF_AT - long - py : mix(-0.095, CUFF_AT - CUFF, -py / (long - CUFF));
        return arm.point(t, Math.min(1, Math.max(-1, px / width)) * Math.PI * 0.97, lift);
      },
    };
  };

  const collarHalf = 0.222;
  const collarHeight = 0.023;
  const collar: Piece = {
    name: "collar",
    edges: {
      front: [[-0.128, 0], [0.128, 0]],
      back: [[0.128, 0], [collarHalf * 2 - 0.128, 0]],
      endA: [[collarHalf * 2 - 0.128, 0], [collarHalf * 2 - 0.128, collarHeight]],
      top: [[collarHalf * 2 - 0.128, collarHeight], [-0.128, collarHeight]],
      endB: [[-0.128, collarHeight], [-0.128, 0]],
    },
    // Set by hand as a clean ring, high at the back and lower in front. The whole top hangs from it.
    holds: () => true,
    place: (px, py, lift) => {
      const turn = px <= 0.128 ? Math.PI / 2 + (px / 0.128) * (Math.PI / 2) : Math.PI + ((px - 0.128) / (2 * collarHalf - 0.256)) * Math.PI;
      const reach = 1 - py * 3.5;
      return new Vector3(
        -Math.cos(turn) * (0.074 * reach + lift),
        1.487 - (Math.sin(turn) > 0 ? 0.032 : 0.018) * Math.sin(turn) + py,
        Math.sin(turn) * (0.07 * reach + lift) + 0.012,
      );
    },
  };

  const trunk = (py: number): Weights => {
    const spine = ease(1.02, 1.14, py);
    const chest = ease(1.17, 1.31, py);
    return { hips: 1 - spine, spine: spine * (1 - chest), chest: spine * chest };
  };
  return {
    slug: "tribal-long-sleeve",
    pieces: [panel("front", true, neckFront), panel("back", false, neckBack), sleeve(1), sleeve(-1), collar],
    seams: [
      ["front.shoulderL", "back.shoulderL"],
      ["front.shoulderR", "back.shoulderR"],
      ["front.sideL", "back.sideL"],
      ["front.sideR", "back.sideR"],
      ["sleeveL.capFront", "front.armL"],
      ["sleeveL.capBack", "-back.armL"],
      ["sleeveL.underFront", "-sleeveL.underBack"],
      ["sleeveR.capFront", "-front.armR"],
      ["sleeveR.capBack", "back.armR"],
      ["sleeveR.underFront", "-sleeveR.underBack"],
      ["collar.front", "front.neck"],
      ["collar.back", "-back.neck"],
      ["collar.endA", "-collar.endB"],
    ],
    over: "faded-baggy-jeans",
    colour: "#5a5a5f",
    trims: [
      // Ribbing.
      ...Array.from({ length: 80 }, (_, i): Trim => {
        const x = -0.128 + ((i + 0.5) / 80) * collarHalf * 2;
        return { piece: "collar", line: [[x, 0.001], [x, collarHeight - 0.001]], width: 0.0042, height: 0.0013 };
      }),
      ...["sleeveL", "sleeveR"].flatMap((piece) => [
        ...Array.from({ length: 36 }, (_, i): Trim => {
          const x = ((i + 0.5) / 36 - 0.5) * cuff * 2 * 0.98;
          return { piece, line: [[x, 0.001 - long], [x, CUFF - long]], width: 0.0044, height: 0.0013 };
        }),
      ]),
      ...["front", "back"].flatMap((piece) => [
        { piece, line: beside(armhole, -0.004), width: 0.006, height: 0.0014 },
        { piece, line: beside(flipX(armhole), -0.004), width: 0.006, height: 0.0014 },
      ]),
    ],
    fabric: { bend: 0.0165, thickness: 0.014, friction: 0.12 },
    // Room for the jeans underneath.
    padding: broad,
    follow: (piece, at, standing) => {
      if (!piece.startsWith("sleeve")) return trunk(standing.y);
      const end = piece === "sleeveL" ? "l" : "r";
      const t = -at[1] - 0.075;
      // Sleeves are longer than the arm and bunch up, so measure along the real arm where possible.
      const along = armTube(piece === "sleeveL" ? 1 : -1, []).locate(standing).t;
      const forearm = ease(ELBOW - 0.05, ELBOW + 0.05, along);
      const arm = ease(-0.03, 0.05, t);
      return { chest: 1 - arm, [`upper_arm_${end}`]: arm * (1 - forearm), [`forearm_${end}`]: arm * forearm };
    },
    sheet: {
      width: 1.24,
      height: 1.4,
      at: { front: [0.31, -0.79], back: [0.93, -0.79], sleeveL: [0.25, 1.345], sleeveR: [0.75, 1.345], collar: [0.14, 1.36] },
    },
  };
}

/** Rivets and buttons: small metal domes. `lift` raises one that sits on a thick part, such as a waistband. */
export type Stud = { piece: string; at: Point; radius: number; height: number; lift?: number };

type Side = "L" | "R";
const forSide = (side: Side, line: Point[]) => (side === "L" ? line : line.map(([x, y]): Point => [-x, y]));

type Lay = (front: boolean, line: Point[], size: Omit<Trim, "piece" | "line">) => Trim;
const SEAM = { width: 0.0075, height: 0.0016 };

/** Waistband, belt loops and felled leg seams, which all trousers share, then whatever `own` adds. */
function trouserTrims(
  shape: (fork: number) => Piece["edges"],
  { front, back, middle }: { front: number; back: number; middle: number },
  own: (on: Lay, side: Side) => Trim[],
): Trim[] {
  const waist: Point[] = [[0.0, 1.024], [0.2075, 1.024]];
  const band = { width: 0.04, height: 0.0042, flat: true, lean: 0.36 };
  const { outer, inner } = shape(0.055);
  return (["L", "R"] as const).flatMap((side) => {
    const on: Lay = (isFront, line, size) => ({ piece: `${isFront ? "front" : "back"}${side}`, line: forSide(side, line), ...size });
    const loop = (isFront: boolean, x: number) => on(isFront, [[x, 0.994], [x, 1.043]], { width: 0.011, height: 0.0085, flat: true });
    return [
      on(true, waist, band),
      on(false, waist, band),
      loop(true, front),
      loop(false, back),
      ...(side === "L" ? [loop(false, middle)] : []),
      on(true, beside(outer!, 0.005), SEAM),
      on(true, beside(inner!, 0.005), SEAM),
      ...own(on, side),
    ];
  });
}

type TrouserCut = {
  /** Half the front of one leg, from the waist down the outer seam to the hem. */
  outer: Point[];
  /** Heights where the centre seam leaves the straight, starts to curve, and meets the inner seam. */
  crotch: [straight: number, bend: number, fork: number];
  /** The inner seam below the fork, down to the hem. */
  inner: Point[];
  /** Where the seat turns into two legs. */
  split: [from: number, to: number];
  /** Height on the body where each point of the leg starts. */
  hang?: (y: number) => number;
  /** The tube each leg starts as. `square` 2 is an oval; higher is boxier. `ahead` moves it forward. */
  leg: (y: number) => { middle: number; width: number; depth: number; square: number; ahead: number };
  /** Half width and half depth across the hips. */
  hip: [width: number, depth: number];
};

/** How far the crotch reaches between the legs, front and back. */
const [FRONT_FORK, BACK_FORK] = [0.055, 0.1];

/** Four panels, waistband on the hips: jeans, shorts, cargos and jorts differ only in their cut. */
function trousers(cut: TrouserCut) {
  const WAIST = cut.outer[0]![1];
  const [straight, lower, fork] = cut.crotch;
  const outer = curve(cut.outer);
  const [hemIn, hemOut] = [cut.inner.at(-1)!, cut.outer.at(-1)!];
  const shape = (reach: number): Piece["edges"] => ({
    waist: [[cut.outer[0]![0], WAIST], [0, WAIST]],
    centre: curve([[0, WAIST], [0, straight], [-reach * 0.35, lower], [-reach, fork]]),
    inner: curve([[-reach, fork], ...cut.inner]),
    hem: [hemIn, hemOut],
    outer: [...outer].reverse(),
  });
  const hips = trunkTube([
    [0.6, 0.2, 0.15],
    [0.8, 0.2, 0.15],
    [0.93, ...cut.hip],
    [WAIST, 0.158, 0.108],
    [1.1, 0.15, 0.1],
  ]);
  const boundsAt = (edges: Piece["edges"], y: number): [number, number] => {
    const at = (line: Point[]) => {
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1]!, line[i]!];
        if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]);
      }
      return undefined;
    };
    return [at(edges.inner!) ?? at(edges.centre!) ?? 0, at(edges.outer!) ?? hemOut[0]];
  };
  const piece = (name: string, side: 1 | -1, front: boolean): Piece => {
    const base = shape(front ? FRONT_FORK : BACK_FORK);
    const edges = side === 1 ? base : Object.fromEntries(Object.entries(base).map(([k, line]) => [k, line.map(([x, y]): Point => [-x, y])]));
    return {
      name,
      edges,
      pinned: ["waist"],
      place: (px, y, lift) => {
        const x = px * side;
        const [inner, out] = boundsAt(base, y);
        const wrap = (Math.min(1, Math.max(0, x / out)) * Math.PI) / 2;
        const seat = hips.point(y, (front ? 1 : -1) * (Math.PI / 2 + side * wrap), lift);
        const turn = (((2 * x - inner - out) / (out - inner)) * Math.PI) / 2;
        const { middle, width, depth, square, ahead } = cut.leg(y);
        const bulge = square === 2 ? Math.cos(turn) : Math.max(0, 1 - Math.abs(Math.sin(turn)) ** square) ** (1 / square);
        const leg = new Vector3(
          side * (middle + Math.sin(turn) * (width + lift)),
          cut.hang?.(y) ?? y,
          (front ? 1 : -1) * bulge * (depth + lift) + ahead,
        );
        return leg.lerp(seat, ease(...cut.split, y));
      },
    };
  };
  const parts: Omit<Design, "slug" | "colour" | "trims" | "sheet"> = {
    pieces: [piece("frontL", 1, true), piece("frontR", -1, true), piece("backL", 1, false), piece("backR", -1, false)],
    seams: [
      ["frontL.centre", "frontR.centre"],
      ["backL.centre", "backR.centre"],
      ["frontL.outer", "backL.outer"],
      ["frontR.outer", "backR.outer"],
      ["frontL.inner", "backL.inner"],
      ["frontR.inner", "backR.inner"],
    ],
    fabric: { bend: 0.029, thickness: 0.014, friction: 0.5 },
    follow: (name, _at, standing) => {
      const end = name.endsWith("L") ? "l" : "r";
      const pelvis = ease(0.84, 0.9, standing.y);
      const calf = 1 - ease(0.96 - KNEE - 0.06, 0.96 - KNEE + 0.06, standing.y);
      return { hips: pelvis, [`thigh_${end}`]: (1 - pelvis) * (1 - calf), [`calf_${end}`]: (1 - pelvis) * calf };
    },
    // A trouser leg follows the leg inside it.
    keepOut: (bone, on, { y }) => {
      const sides = new Set(on.map((name) => name.at(-1)));
      const wrongLeg = sides.size === 1 && /_[lr]$/.test(bone) && !bone.endsWith(sides.has("L") ? "_l" : "_r");
      return wrongLeg || (y < 0.7 && !/_[lr]$/.test(bone));
    },
  };
  return { parts, shape };
}

/** Wide "balloon" leg from the listing photos: roomy thigh, curved outer seam, long enough to break on the shoe. */
export function baggyJeans(): Design {
  const { parts, shape } = trousers({
    outer: [[0.2, 1.045], [0.232, 0.96], [0.264, 0.83], [0.302, 0.62], [0.302, 0.4], [0.262, 0.15], [0.232, 0]],
    crotch: [0.9, 0.825, 0.795],
    inner: [[-0.045, 0.6], [-0.04, 0.35], [-0.052, 0]],
    split: [0.76, 0.9],
    leg: () => ({ middle: 0.118, width: 0.108, depth: 0.115, square: 2, ahead: 0.01 }),
    hip: [0.19, 0.135],
    // The hem starts above the shoe and drops over it.
    hang: (y) => (y > 0.5 ? y : mix(0.135, 0.5, y / 0.5)),
  });
  const pocket = curve([[0.105, 1.002], [0.122, 0.945], [0.222, 0.925]], 8);
  const back: Point[] = [[0.056, 0.95], [0.06, 0.835], [0.118, 0.805], [0.176, 0.835], [0.18, 0.95], [0.056, 0.95]];
  return {
    ...parts,
    slug: "faded-baggy-jeans",
    // The foot rolls a little inside the hem as the weight shifts.
    padding: (_, limb) => (limb.startsWith("foot") ? 0.013 : 0),
    colour: "#6b6d75",
    trims: trouserTrims(shape, { front: 0.085, back: 0.17, middle: 0.004 }, (on, side) => [
      on(true, pocket, SEAM),
      on(false, back, { width: 0.006, height: 0.0022 }),
      on(false, [[0.004, 0.965], [0.225, 0.992]], SEAM),
      on(false, beside(shape(BACK_FORK).centre!, 0.005), SEAM),
      ...(side === "L" ? [on(true, [[0.036, 1.0], [0.036, 0.905], [0.024, 0.878], [0.004, 0.866]], { width: 0.006, height: 0.0014 })] : []),
    ]),
    sheet: {
      width: 1.57,
      height: 1.1,
      at: { frontL: [0.065, 0.03], frontR: [0.68, 0.03], backL: [0.845, 0.03], backR: [1.46, 0.03] },
    },
  };
}

/** Straight, very wide leg. Between sizes S and M on the listing: hip 100 cm, thigh 67 cm, hem 67 cm around. */
export function vintageJeans(): Design {
  const { parts, shape } = trousers({
    outer: [[0.2, 1.045], [0.23, 0.96], [0.25, 0.83], [0.262, 0.62], [0.27, 0.4], [0.278, 0.15], [0.282, 0]],
    crotch: [0.9, 0.825, 0.795],
    inner: [[-0.044, 0.6], [-0.046, 0.35], [-0.052, 0]],
    split: [0.76, 0.9],
    leg: () => ({ middle: 0.118, width: 0.108, depth: 0.115, square: 2, ahead: 0.01 }),
    hip: [0.19, 0.135],
    hang: (y) => (y > 0.5 ? y : mix(0.135, 0.5, y / 0.5)),
  });
  const marks = {
    pocket: curve([[0.099, 1.004], [0.106, 0.968], [0.135, 0.95], [0.226, 0.947]], 10),
    back: [[0.042, 0.95], [0.05, 0.802], [0.114, 0.772], [0.178, 0.802], [0.186, 0.95]] as Point[],
    yoke: [[0, 0.956], [0.24, 0.986]] as Point[],
    // Only on the character's right, inside the pocket opening.
    coin: [[0.122, 0.95], [0.12, 0.992], [0.178, 0.992], [0.18, 0.947]] as Point[],
  };
  const rivets: Point[] = [[0.098, 0.997], [0.214, 0.951]];
  return {
    ...parts,
    slug: "vintage-wash-baggy-jeans",
    padding: (_, limb) => (limb.startsWith("foot") ? 0.013 : 0),
    colour: "#4f5353",
    marks,
    trims: trouserTrims(shape, { front: 0.078, back: 0.15, middle: 0.004 }, (on, side) => [
      on(true, [[0.15, 0.994], [0.15, 1.043]], { width: 0.011, height: 0.0085, flat: true }),
      on(true, marks.pocket, SEAM),
      on(false, [...marks.back, marks.back[0]!], { width: 0.006, height: 0.0022 }),
      on(false, marks.yoke, SEAM),
      on(false, beside(shape(BACK_FORK).centre!, 0.005), SEAM),
      ...(side === "L"
        ? [on(true, [[0.036, 1.0], [0.036, 0.905], [0.024, 0.878], [0.004, 0.866]], { width: 0.006, height: 0.0014 })]
        : [on(true, marks.coin.slice(1, 3), { width: 0.005, height: 0.0014 })]),
    ]),
    studs: [
      { piece: "frontL", at: [0.009, 1.024], radius: 0.0088, height: 0.0036, lift: 0.0042 },
      ...(["L", "R"] as const).flatMap((side) =>
        forSide(side, rivets).map((at) => ({ piece: `front${side}`, at, radius: 0.0046, height: 0.0022, lift: 0.0012 })),
      ),
    ],
    rings: [{ piece: "frontR", at: [-0.078, 0.996], width: 0.027, drop: 0.021, like: 0 }],
    sheet: {
      width: 1.57,
      height: 1.1,
      at: { frontL: [0.065, 0.03], frontR: [0.68, 0.03], backL: [0.845, 0.03], backR: [1.46, 0.03] },
    },
  };
}

/** Zip hoodie, hood down. No size chart on the listing: cut from the photo's proportions, 66 cm across to go over a loose top. */
export function zipHoodie(ripped = false): Design {
  const HPS = 1.505;
  const y = (down: number) => HPS - down;
  const mirror = (edges: Piece["edges"]) => Object.fromEntries(Object.entries(edges).map(([k, line]) => [k, line.map(([px, py]): Point => [-px, py])]));

  // Body: two fronts that meet at the zip, and a plain back.
  const BAND = y(0.664);
  const shoulderSeam: Point[] = [[0.1, y(0)], [0.315, y(0.079)]];
  const armhole = curve([[0.315, y(0.079)], [0.3, y(0.15)], [0.304, y(0.24)], [0.335, y(0.335)]]);
  const side = curve([[0.335, y(0.335)], [0.328, y(0.5)], [0.311, BAND]]);
  const neckFront = curve([[0, y(0.095)], [0.05, y(0.086)], [0.088, y(0.054)], [0.1, y(0)]]);
  const neckBack = curve([[0, y(0.024)], [0.06, y(0.018)], [0.1, y(0)]]);
  const torso = trunkTube([
    [0.76, 0.196, 0.205],
    [0.9, 0.196, 0.215],
    [1.0, 0.185, 0.205],
    [1.15, 0.185, 0.195],
    [1.3, 0.2, 0.18],
    [1.38, 0.252, 0.172],
    [1.46, 0.25, 0.15],
    [1.52, 0.23, 0.115],
    [1.56, 0.21, 0.09],
  ]);
  const around = (halfWidth: number, front: boolean, drop: number) => (px: number, py: number, lift: number) => {
    const turn = (Math.max(-1, Math.min(1, px / halfWidth)) * Math.PI) / 2;
    return torso.point(py + drop, front ? Math.PI / 2 + turn : -Math.PI / 2 - turn, lift);
  };
  const frontEdges: Piece["edges"] = {
    neck: neckFront,
    shoulder: shoulderSeam,
    arm: armhole,
    side,
    hem: [[0.311, BAND], [0, BAND]],
    zip: [[0, BAND], [0, y(0.095)]],
  };
  const back: Piece = {
    name: "back",
    edges: {
      neckR: flipX(neckBack),
      neckL: neckBack,
      shoulderL: shoulderSeam,
      armL: armhole,
      sideL: side,
      hem: [[0.311, BAND], [-0.311, BAND]],
      sideR: flipX(side),
      armR: flipX(armhole),
      shoulderR: flipX(shoulderSeam),
    },
    place: around(0.33, false, 0.03),
  };

  // The band is shorter than the body it is sewn to, so the body blouses over it.
  const [half, deep] = [0.306, 0.06];
  // Worn, the band rides up on the hips and the body folds over it.
  const RING = 0.89;
  // Set by hand as a clean ring round the hips, as ribbing holds its own shape.
  const ring = (front: boolean) => (px: number, py: number, lift: number) => {
    const turn = ((px / half) * Math.PI) / 2;
    return new Vector3(Math.sin(turn) * (0.196 + lift), RING + py, (front ? 1 : -1) * Math.cos(turn) * (0.18 + lift) + 0.01);
  };
  const bandEdges: Piece["edges"] = {
    top: [[half, 0], [0, 0]],
    zip: [[0, 0], [0, -deep]],
    bottom: [[0, -deep], [half, -deep]],
    side: [[half, -deep], [half, 0]],
  };
  const bandBack: Piece = {
    name: "bandB",
    edges: {
      top: [[half, 0], [-half, 0]],
      sideR: [[-half, 0], [-half, -deep]],
      bottom: [[-half, -deep], [half, -deep]],
      sideL: [[half, -deep], [half, 0]],
    },
    holds: () => true,
    place: ring(false),
  };

  const CUFF = 0.062;
  const [cap, bicep, cuff, long] = [0.066, 0.272, 0.132, ripped ? 0.59 : 0.566];
  const capHalf = curve([[0, 0], [0.09, -0.008], [0.182, -0.038], [bicep, -cap]]);
  const under = curve([[bicep, -cap], [0.232, -0.26], [0.19, -0.42], [0.15, CUFF - long + 0.01], [cuff, CUFF - long - 0.004], [cuff, -long]]);
  const CUFF_AT = WRIST + 0.012;
  const AWAY = 0.07;
  const sleeve = (end: 1 | -1): Piece => {
    const arm = armTube(end, [
      [-0.12, 0.09, 0.105],
      [0.05, 0.095, 0.105],
      [0.25, 0.088, 0.094],
      [WRIST - 0.12, 0.072, 0.075],
      [WRIST - 0.05, 0.047, 0.047],
      [0.75, 0.0425, 0.0425],
    ]);
    return {
      name: end === 1 ? "sleeveL" : "sleeveR",
      edges: {
        capFront: [...capHalf],
        underFront: under,
        cuff: [[cuff, -long], [-cuff, -long]],
        underBack: flipX(under),
        capBack: flipX(capHalf),
      },
      holds: ([, py]) => py < CUFF - long - 0.003,
      place: (px, py, lift) => {
        const width = py > -cap ? bicep : py < CUFF - long ? cuff : mix(bicep, 0.15, (-py - cap) / (long - CUFF - cap));
        const t = py < CUFF - long ? CUFF_AT - long - py : mix(-0.045, CUFF_AT - CUFF, -py / (long - CUFF));
        const at = arm.point(t, Math.min(1, Math.max(-1, px / width)) * Math.PI * 0.97, lift);
        // Start clear of the body: layers that begin crossed never come apart.
        at.x += end * AWAY * ease(-0.05, 0.12, t) * (1 - ease(WRIST - 0.12, WRIST - 0.03, t));
        return at;
      },
    };
  };

  // Hood: two panels joined over the crown. x runs from the face edge to the back, y up from the neck.
  const [depth, tall] = [0.265, 0.355];
  const frontNeck = 0.148;
  const hoodEdges: Piece["edges"] = {
    neckFront: [[0, 0], [frontNeck, 0]],
    neckBack: [[frontNeck, 0], [depth, 0]],
    crown: curve([[depth, 0], [depth + 0.012, 0.144], [depth - 0.02, 0.278], [depth - 0.09, 0.345], [0.07, 0.361], [0, tall]]),
    face: [[0, tall], [0, 0]],
  };
  const hood = (end: 1 | -1): Piece => ({
    name: end === 1 ? "hoodL" : "hoodR",
    edges: end === 1 ? hoodEdges : mirror(hoodEdges),
    // The neck seam is set by hand and everything hangs from it, like the collar of the long sleeve.
    holds: ([, py]) => py < 0.001,
    // Folded down the back in two layers, then left to settle: neck edge below, face edge on top.
    place: (px, py, lift) => {
      const [u, v] = [Math.min(1, Math.max(0, (px * end) / depth)), Math.min(1, py / tall)];
      const turn = Math.PI * (1 - (1 - u) * (1 - v));
      const layer = v === 0 ? 0 : (v / (v + u));
      const [side, front] = [Math.sin(turn), Math.cos(turn)];
      const fold = 1 - Math.abs(2 * layer - 1) ** 1.6;
      const behind = ease(0.45, 1, turn / Math.PI);
      const reach = fold * mix(0.06 * side, 0.115, behind) + (0.034 + 0.03 * behind) * layer;
      const up = layer < 0.5 ? -lift : lift;
      return new Vector3(
        end * side * (0.094 + reach),
        1.497 - (front > 0 ? 0.055 : 0.008) * front + mix(0.045, 0.028, behind) * layer - 0.125 * fold * behind + up,
        front * (0.088 + reach) + 0.012 - (layer < 0.5 ? 0 : 0.02 * behind * fold),
      );
    },
  });

  const trunk = (py: number): Weights => {
    const spine = ease(1.02, 1.14, py);
    const chest = ease(1.17, 1.31, py);
    return { hips: 1 - spine, spine: spine * (1 - chest), chest: spine * chest };
  };
  const top = y(0.095);
  const marks: Record<string, Point[]> = {
    slider: [[0.0027, top - 0.026], [0.0027, top - 0.012]],
    bandSlider: [[0.0027, 0.002 - deep], [0.0027, 0.016 - deep]],
    pocket: [[0.012, BAND + 0.262], [0.142, BAND + 0.262], [0.196, BAND + 0.082], [0.167, BAND]],
    opening: [[0.142, BAND + 0.262], [0.196, BAND + 0.082]],
  };
  if (ripped) {
    const opening = curve([[0.166, BAND + 0.227], [0.178, BAND + 0.15], [0.197, BAND + 0.1], [0.224, BAND + 0.055]]);
    marks.opening = opening;
    marks.slit = [[0.224, BAND + 0.055], [0.203, BAND]];
    marks.pocket = [[0.012, BAND + 0.227], ...opening, [0.203, BAND]];
    // Seams left raw on the outside: they wander, and the painter frays them along the same lines.
    const wander = (from: Point, to: Point, seed: number) => {
      const steps = Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.0165);
      return Array.from({ length: steps + 1 }, (_, i): Point => {
        const t = i / steps;
        return [mix(from[0], to[0], t), mix(from[1], to[1], t) + 0.0022 * Math.sin(i * 1.7 + seed) + 0.0016 * Math.sin(i * 0.9 + seed * 2)];
      });
    };
    marks.rawPocket = wander([0.012, BAND + 0.231], [0.17, BAND + 0.231], 1);
    marks.rawBand = wander([0.012, -0.012], [half, -0.012], 2);
    marks.rawBack = wander([-half, -0.012], [half, -0.012], 3);
    marks.rawCuff = wander([-cuff, CUFF - long - 0.01], [cuff, CUFF - long - 0.01], 4);
  }
  const zipRow = { width: 0.0048, height: 0.0012, flat: true };
  const slider = { width: 0.0052, height: 0.0062, flat: true };
  return {
    slug: ripped ? "ripped-faded-zip-hoodie" : "faded-zip-hoodie",
    pieces: [
      { name: "frontL", edges: frontEdges, place: around(0.33, true, 0.03) },
      { name: "frontR", edges: mirror(frontEdges), place: around(0.33, true, 0.03) },
      back,
      { name: "bandL", edges: bandEdges, holds: () => true, place: ring(true) },
      { name: "bandR", edges: mirror(bandEdges), holds: () => true, place: ring(true) },
      bandBack,
      sleeve(1),
      sleeve(-1),
      hood(1),
      hood(-1),
    ],
    seams: [
      ["frontL.zip", "frontR.zip"],
      ["bandL.zip", "bandR.zip"],
      ["frontL.shoulder", "back.shoulderL"],
      ["frontR.shoulder", "-back.shoulderR"],
      ["frontL.side", "back.sideL"],
      ["frontR.side", "-back.sideR"],
      ["bandL.top", "frontL.hem"],
      ["bandR.top", "frontR.hem"],
      ["bandB.top", "back.hem"],
      ["bandL.side", "bandB.sideL"],
      ["bandR.side", "-bandB.sideR"],
      ["sleeveL.capFront", "frontL.arm"],
      ["sleeveL.capBack", "-back.armL"],
      ["sleeveL.underFront", "-sleeveL.underBack"],
      ["sleeveR.capFront", "frontR.arm"],
      ["sleeveR.capBack", "back.armR"],
      ["sleeveR.underFront", "-sleeveR.underBack"],
      ["hoodL.crown", "hoodR.crown"],
      ["hoodL.neckFront", "frontL.neck"],
      ["hoodR.neckFront", "frontR.neck"],
      ["hoodL.neckBack", "-back.neckL"],
      ["hoodR.neckBack", "back.neckR"],
    ],
    over: "faded-baggy-jeans",
    // Room for a loose top underneath, except at the wrist, where the sleeve gathers into its cuff.
    padding: (y, limb) => (limb === "trunk" ? 0.024 : limb.startsWith("arm") ? 0.02 * ease(1, 1.15, y) : 0) + broad(y, limb),
    // The hood has to lie clear of the helmet, which tips back when the character looks up.
    clear: { at: [0, 1.685, 0.012], radii: [0.16, 0.165, 0.18] },
    grain: 0.0185,
    colour: ripped ? "#7c6a67" : "#80678f",
    marks,
    metal: true,
    // Seen in the photos: a plain lining in the hood and a small white label at the neck.
    lining: { pieces: ["hoodL", "hoodR"], colour: ripped ? "#65514d" : "#52447f", swatch: [0.52, 0.2] },
    label: { piece: "back", at: [0, y(0.03)], width: 0.034, height: 0.044, swatch: [0.6, 0.2] },
    pulls: ([["front", marks.slider![0]![1] + 0.002], ["band", marks.bandSlider![0]![1] + 0.002]] as const).map(([piece, at]) => ({ piece: `${piece}L`, at: [0.001, at], // The lower one stays short: the page takes the lowest point of the body as the hem.
      ...(ripped ? { width: 0.0075, length: piece === "band" ? 0.017 : 0.024, lies: piece === "front" } : { width: 0.0055, length: 0.017 }) })),
    trims: [...(ripped ? [{ piece: "bandB", line: marks.rawBack!, width: 0.018, height: 0.0052 }] : []), ...(["L", "R"] as const).flatMap((end): Trim[] => {
      const lay = (piece: string, line: Point[], size: Omit<Trim, "piece" | "line">): Trim => ({ piece: `${piece}${end}`, line: forSide(end, line), ...size });
      return [
        // The zip sits in a groove between two welts.
        lay("front", [[0.0026, BAND], [0.0026, top]], zipRow),
        lay("band", [[0.0026, -deep], [0.0026, 0]], zipRow),
        lay("front", [[0.0068, BAND], [0.0068, top]], { width: 0.0085, height: 0.0036 }),
        lay("band", [[0.0068, -deep], [0.0068, 0]], { width: 0.0085, height: 0.0036 }),
        lay("front", marks.slider!, slider),
        lay("band", marks.bandSlider!, slider),
        ...(ripped
          ? [
              lay("front", beside(marks.opening!, -0.009), { width: 0.022, height: 0.003, flat: true }),
              lay("front", beside(marks.slit!, -0.007), { width: 0.016, height: 0.0032, flat: true }),
              lay("front", marks.rawPocket!, { width: 0.011, height: 0.0062 }),
              lay("front", beside(shoulderSeam, -0.012), { width: 0.008, height: 0.003 }),
              lay("band", marks.rawBand!, { width: 0.018, height: 0.0052 }),
              lay("sleeve", marks.rawCuff!, { width: 0.018, height: 0.005 }),
            ]
          : [lay("front", marks.pocket!, { width: 0.008, height: 0.0028 })]),
        lay("front", beside(armhole, -0.004), { width: 0.007, height: 0.0016 }),
        ripped
          ? lay("hood", [[0.0145, 0.004], [0.0145, tall - 0.004]], { width: 0.028, height: 0.0034, flat: true })
          : lay("hood", [[0.011, 0.004], [0.011, tall - 0.004]], { width: 0.02, height: 0.0026 }),
      ];
    })],
    fabric: { bend: 0.021, thickness: 0.0175, friction: 0.15 },
    follow: (piece, at, standing) => {
      if (piece.startsWith("hood")) return { chest: 1 };
      if (!piece.startsWith("sleeve")) return trunk(standing.y);
      const end = piece === "sleeveL" ? "l" : "r";
      const along = armTube(piece === "sleeveL" ? 1 : -1, []).locate(standing).t;
      const forearm = ease(ELBOW - 0.05, ELBOW + 0.05, along);
      const arm = ease(-0.03, 0.05, -at[1] - 0.05);
      return { chest: 1 - arm, [`upper_arm_${end}`]: arm * (1 - forearm), [`forearm_${end}`]: arm * forearm };
    },
    sheet: {
      width: 1.41,
      height: 1.51,
      at: {
        back: [0.345, -0.005],
        frontL: [0.695, -0.005],
        frontR: [1.385, -0.005],
        sleeveL: [0.282, 0.75],
        sleeveR: [0.847, 0.75],
        hoodL: [1.135, 0.095],
        hoodR: [1.405, 0.465],
        bandB: [0.31, 0.075],
        bandL: [0.63, 0.075],
        bandR: [1.25, 0.075],
      },
    },
  };
}
