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
  /** Bones that must not pull on a point, even after smoothing. */
  keepOut?: (bone: string, pieces: string[], standing: Vector3) => boolean;
  trims: Trim[];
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

/** Waistband, belt loops, pockets, yoke, fly and felled seams. */
function jeanTrims(shape: (fork: number) => Piece["edges"]): Trim[] {
  const seam = { width: 0.0075, height: 0.0016 };
  const waist: Point[] = [[0.0, 1.024], [0.2075, 1.024]];
  const pocket = curve([[0.105, 1.002], [0.122, 0.945], [0.222, 0.925]], 8);
  const back: Point[] = [[0.056, 0.95], [0.06, 0.835], [0.118, 0.805], [0.176, 0.835], [0.18, 0.95], [0.056, 0.95]];
  return (["L", "R"] as const).flatMap((side) => {
    const on = (front: boolean, line: Point[], size: Omit<Trim, "piece" | "line">): Trim => ({
      piece: `${front ? "front" : "back"}${side}`,
      line: side === "L" ? line : line.map(([x, y]): Point => [-x, y]),
      ...size,
    });
    const loop = (front: boolean, x: number) => on(front, [[x, 0.994], [x, 1.043]], { width: 0.011, height: 0.0085, flat: true });
    const band = { width: 0.04, height: 0.0042, flat: true, lean: 0.36 };
    const { outer, inner } = shape(0.055);
    return [
      on(true, waist, band),
      on(false, waist, band),
      loop(true, 0.085),
      loop(false, 0.17),
      ...(side === "L" ? [loop(false, 0.004)] : []),
      on(true, beside(outer!, 0.005), seam),
      on(true, beside(inner!, 0.005), seam),
      on(true, pocket, seam),
      on(false, back, { width: 0.006, height: 0.0022 }),
      on(false, [[0.004, 0.965], [0.225, 0.992]], seam),
      on(false, beside(shape(0.1).centre!, 0.005), seam),
      ...(side === "L" ? [on(true, [[0.036, 1.0], [0.036, 0.905], [0.024, 0.878], [0.004, 0.866]], { width: 0.006, height: 0.0014 })] : []),
    ];
  });
}

/** Wide "balloon" leg from the listing photos: roomy thigh, curved outer seam, long enough to break on the shoe. */
export function baggyJeans(): Design {
  const WAIST = 1.045;
  const FORK = 0.795;
  const HEM = 0.0;
  const outer = curve([[0.2, WAIST], [0.232, 0.96], [0.264, 0.83], [0.302, 0.62], [0.302, 0.4], [0.262, 0.15], [0.232, HEM]]);
  const shape = (fork: number): Piece["edges"] => ({
    waist: [[0.2, WAIST], [0, WAIST]],
    centre: curve([[0, WAIST], [0, 0.9], [-fork * 0.35, 0.825], [-fork, FORK]]),
    inner: curve([[-fork, FORK], [-0.045, 0.6], [-0.04, 0.35], [-0.052, HEM]]),
    hem: [[-0.052, HEM], [0.232, HEM]],
    outer: [...outer].reverse(),
  });
  const hips = trunkTube([
    [0.6, 0.2, 0.15],
    [0.8, 0.2, 0.15],
    [0.93, 0.19, 0.135],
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
    return [at(edges.inner!) ?? at(edges.centre!) ?? 0, at(edges.outer!) ?? 0.2];
  };
  const piece = (name: string, side: 1 | -1, front: boolean): Piece => {
    const base = shape(front ? 0.055 : 0.1);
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
        const leg = new Vector3(
          side * (0.118 + Math.sin(turn) * (0.108 + lift)),
          // The hem starts above the shoe and drops over it.
          y > 0.5 ? y : mix(0.135, 0.5, (y - HEM) / (0.5 - HEM)),
          (front ? 1 : -1) * Math.cos(turn) * (0.115 + lift) + 0.01,
        );
        return leg.lerp(seat, ease(0.76, 0.9, y));
      },
    };
  };
  return {
    slug: "faded-baggy-jeans",
    // The foot rolls a little inside the hem as the weight shifts.
    padding: (_, limb) => (limb.startsWith("foot") ? 0.013 : 0),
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
    colour: "#6b6d75",
    trims: jeanTrims(shape),
    sheet: {
      width: 1.57,
      height: 1.1,
      at: { frontL: [0.065, 0.03], frontR: [0.68, 0.03], backL: [0.845, 0.03], backR: [1.46, 0.03] },
    },
  };
}
