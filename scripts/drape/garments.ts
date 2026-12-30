// Pattern pieces for real listings, cut to the seller's size charts where they give one.
import type { Fold, Recess } from "./folds.ts";
import { Vector3 } from "three";
import { ELBOW, KNEE, WRIST, armTube, ease, mix, trunkTube, type Weights } from "./figure.ts";
import { curve, type Piece, type Point, type Seam } from "./pattern.ts";
import { footprint, pouch, type Patch, type Pouch } from "./pouches.ts";
import type { Fabric } from "./simulate.ts";

/** Raised detail laid on a piece, such as a seam, belt loop or waistband. Sizes in metres. `lean` slants the far end. */
export type Trim = { piece: string; line: Point[]; width: number; height: number; flat?: boolean; lean?: number };

/** A worn spot: a line on its panel and how wide the wear is. `bare` ones are torn right open. */
export type Rip = { line: Point[]; width: number; bare?: boolean };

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
  /** A shape stiff cloth holds that the drape loses: where each settled point goes instead. */
  press?: (at: Vector3) => Vector3;
  /** Heavy creases pressed in after the drape, and areas set back behind the cloth. */
  folds: Fold[];
  recesses?: Recess[];
  trims: Trim[];
  /** How the cloth catches light at a low angle: a soft sheen (linear colour), or no shine at all when `sheen` is left out. */
  finish?: { sheen?: [number, number, number]; sheenRoughness?: number };
  /** Worn-through spots, by panel or pocket part. */
  rips?: Record<string, Rip[]>;
  studs?: Stud[];
  star?: Star;
  /** Cloth shapes sewn on top, by panel, with a raised satin-stitched edge. */
  panels?: Record<string, Point[][]>;
  /** Raised thread strokes: x, y and width along each one. */
  embroidery?: { piece: string; strokes: [number, number, number][][] };
  /** Pockets that stand off the cloth. Each has its own part of the sheet, listed under its name. */
  patches?: Patch[];
  /** Named lines on the left-hand pieces, which the painter follows. */
  marks?: Record<string, Point[]>;
  /** Plain fabric colour, used until the textures are painted. */
  colour: string;
  padding?: (y: number, limb: string, across: number) => number;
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

/** One soft or sharp fold through a few points. */
const fold = (piece: string, width: number, height: number, ...line: Point[]): Fold => ({ piece, line: curve(line, 8), width, height });

/** Thin jersey: narrow pulls from the armpits, slack over the belly, and sleeves bunched above the cuffs. */
const jerseyFolds = (): Fold[] => [
  // The hem kicks out a little, which also keeps it clear of the trousers in a turn.
  ...["front", "back"].map((piece): Fold => ({ piece, line: [[-0.7, 0.812], [0.7, 0.812]], width: 0.06, height: 0.0045 })),
  fold("front", 0.024, 0.008, [0.29, 1.2], [0.2, 1.15], [0.12, 1.17]),
  fold("front", 0.026, 0.0094, [0.297, 1.14], [0.23, 1.06], [0.2, 0.95]),
  fold("front", 0.024, 0.008, [-0.29, 1.19], [-0.21, 1.125], [-0.1, 1.12]),
  fold("front", 0.028, 0.0101, [-0.297, 1.12], [-0.24, 1.02], [-0.225, 0.9]),
  fold("front", 0.028, 0.0087, [-0.2, 1.03], [-0.06, 0.985], [0.1, 1.015]),
  fold("front", 0.03, 0.0094, [0.27, 0.99], [0.12, 0.93], [-0.06, 0.945]),
  fold("front", 0.026, 0.0072, [-0.27, 0.975], [-0.13, 0.925], [0.02, 0.93]),
  fold("front", 0.022, 0.0058, [0.2, 1.42], [0.15, 1.36], [0.13, 1.29]),
  fold("front", 0.022, 0.0058, [-0.21, 1.4], [-0.165, 1.345], [-0.15, 1.27]),
  fold("back", 0.026, 0.0087, [0.29, 1.19], [0.17, 1.13], [0.03, 1.15]),
  fold("back", 0.028, 0.0094, [-0.29, 1.17], [-0.15, 1.1], [-0.02, 1.09]),
  fold("back", 0.03, 0.0101, [0.29, 1.09], [0.2, 0.99], [0.06, 0.965]),
  fold("back", 0.03, 0.0094, [-0.28, 1.05], [-0.12, 0.985], [0.05, 1.01]),
  fold("back", 0.026, 0.008, [-0.25, 0.965], [-0.06, 0.925], [0.18, 0.945]),
  fold("back", 0.024, 0.0058, [-0.17, 1.4], [0.0, 1.355], [0.18, 1.395]),
  ...["sleeveL", "sleeveR"].flatMap((piece, i) => {
    const by = i * -0.016;
    return [
      fold(piece, 0.024, 0.0069, [0.24, -0.085], [0.14, -0.15 + by], [0.02, -0.17]),
      fold(piece, 0.024, 0.0069, [-0.23, -0.1], [-0.12, -0.18 + by], [0.0, -0.215]),
      fold(piece, 0.022, 0.008, [0.18, -0.29 + by], [0.09, -0.262], [-0.03, -0.3]),
      fold(piece, 0.022, 0.0075, [0.17, -0.34], [0.06, -0.328 + by], [-0.07, -0.362]),
      fold(piece, 0.024, 0.0086, [-0.15, -0.41], [-0.02, -0.43 + by], [0.13, -0.4]),
      fold(piece, 0.022, 0.0092, [0.14, -0.475], [0.02, -0.492], [-0.11, -0.465 + by]),
      fold(piece, 0.02, 0.0086, [-0.12, -0.53], [0.0, -0.545 + by * 0.5], [0.115, -0.525]),
    ];
  }),
];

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
    folds: jerseyFolds(),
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

/** A small metal four-point star, held on by its back. `swatch` is where its metal is painted on the sheet. */
export type Star = { piece: string; at: Point; radius: number; height: number; swatch: Point };

/** Smooth runs joined at sharp tips. */
const tipped = (...runs: Point[][]): Point[] => runs.flatMap((run) => curve(run, 6).slice(0, -1));

/** 0 on the side of the hanging arm that faces the body, where extra room only bunches the cloth up, and 1 outside. */
const outerArm = (height: number, across: number) => ease(-0.045, 0.015, across - (0.19 + 0.3 * (1.36 - height)));

type TeeCut = {
  /** Neck point down to the hem, and half the width at the hem. */
  long: number;
  half: number;
  armhole: Point[];
  /** Front half of the sleeve head, then the opening. */
  cap: Point[];
  opening: number;
  sleeve: number;
  label: { width: number; height: number };
  ribbed: boolean;
  /** How far from the body the sleeves start before they fall, in metres. */
  apart: number;
  /** How far the cloth stands off the body, in metres. This is what makes one tee boxy and another hang close. */
  room: (height: number, limb: string, across: number) => number;
};

/** A boxy short-sleeved tee. The sleeve head is as deep as in the flat photos, so the sleeves hang down instead of out. */
function tee(cut: TeeCut) {
  const HPS = 1.505;
  const y = (down: number) => HPS - down;
  const at = (line: Point[]) => line.map(([x, down]): Point => [x, y(down)]);
  const sheet = Math.max(1.24, cut.half * 4 + 0.04);
  const armhole = curve(at(cut.armhole));
  const [tip, pit] = [armhole[0]!, armhole.at(-1)!];
  const shoulder: Point[] = [[0.095, y(0)], tip];
  const side = curve([pit, [cut.half, y(0.5)], [cut.half, y(cut.long)]]);
  const neckFront = curve(at([[-0.095, 0], [-0.08, 0.05], [-0.045, 0.078], [0, 0.086], [0.045, 0.078], [0.08, 0.05], [0.095, 0]]));
  const neckBack = curve(at([[-0.095, 0], [-0.06, 0.018], [0, 0.024], [0.06, 0.018], [0.095, 0]]));
  // Wider bodies start deeper, not wider, so the extra cloth never begins inside the sleeves.
  const slack = Math.max(0, cut.half - 0.275);
  const torso = trunkTube([
    [0.76, 0.2, 0.155 + slack],
    [1.0, 0.205, 0.158 + slack],
    [1.2, 0.215, 0.16 + slack * 0.8],
    [1.38, 0.23, 0.155],
    [1.46, 0.23, 0.135],
    [1.52, 0.215, 0.1],
    [1.56, 0.2, 0.08],
  ]);
  const panel = (name: string, front: boolean, neck: Point[]): Piece => ({
    name,
    edges: {
      neck,
      shoulderL: shoulder,
      armL: armhole,
      sideL: side,
      hem: [[cut.half, y(cut.long)], [-cut.half, y(cut.long)]],
      sideR: flipX(side),
      armR: flipX(armhole),
      shoulderR: flipX(shoulder),
    },
    place: (px, py, lift) => {
      const turn = (Math.max(-1, Math.min(1, px / cut.half)) * Math.PI) / 2;
      return torso.point(py + 0.035, front ? Math.PI / 2 + turn : -Math.PI / 2 - turn, lift);
    },
  });

  const head = curve(cut.cap);
  const [wide, deep] = head.at(-1)!;
  const under: Point[] = [[wide, deep], [cut.opening, -cut.sleeve]];
  const sleeve = (end: 1 | -1): Piece => {
    const arm = armTube(end, [
      [-0.12, 0.075, 0.09],
      [0.05, 0.078, 0.088],
      [0.25, 0.066, 0.07],
      [0.75, 0.05, 0.05],
    ]);
    return {
      name: end === 1 ? "sleeveL" : "sleeveR",
      edges: { capFront: head, underFront: under, cuff: [[cut.opening, -cut.sleeve], [-cut.opening, -cut.sleeve]], underBack: flipX(under), capBack: flipX(head) },
      // Positive x is the front of the arm.
      place: (px, py, lift) => {
        const spot = arm.point(-0.07 - py, Math.min(1, Math.max(-1, px / wide)) * Math.PI * 0.97, lift);
        // Wide sleeves start further out, or they catch on the body as they fall.
        spot.x += end * cut.apart * ease(0, 0.12, -py);
        return spot;
      },
    };
  };

  const [half, tall] = [0.222, 0.023];
  const collar: Piece = {
    name: "collar",
    edges: {
      front: [[-0.128, 0], [0.128, 0]],
      back: [[0.128, 0], [half * 2 - 0.128, 0]],
      endA: [[half * 2 - 0.128, 0], [half * 2 - 0.128, tall]],
      top: [[half * 2 - 0.128, tall], [-0.128, tall]],
      endB: [[-0.128, tall], [-0.128, 0]],
    },
    holds: () => true,
    place: (px, py, lift) => {
      const turn = px <= 0.128 ? Math.PI / 2 + (px / 0.128) * (Math.PI / 2) : Math.PI + ((px - 0.128) / (2 * half - 0.256)) * Math.PI;
      // A crew neck follows the neck it lies on: flat in front, steeper behind.
      const front = Math.sin(turn);
      const reach = 1 - py * mix(4.5, 9.5, front * 0.5 + 0.5);
      return new Vector3(
        -Math.cos(turn) * (0.09 * reach + lift),
        1.485 - (front > 0 ? 0.037 : 0.016) * front + py * 0.74,
        front * ((front > 0 ? 0.082 : 0.086) * reach + lift) + 0.012,
      );
    },
  };
  /** How much the cloth moves with the arm, by how far past the armhole seam it is. */
  const swing = (past: number) => ease(-0.075, 0.02, past);
  /** How far a point on the sleeve is from the armhole seam. */
  const fromSeam = ([x, down]: Point) => Math.min(...head.map(([a, b]) => Math.hypot(Math.abs(x) - a, down - b)));

  return {
    y,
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
    ] as Seam[],
    over: "faded-baggy-jeans",
    grain: 0.0138,
    padding: cut.room,
    label: { piece: "back", at: [0, y(0.027)] as Point, ...cut.label, swatch: [0.92, cut.long + 0.06] as Point },
    trims: [
      ...(cut.ribbed
        ? Array.from({ length: 80 }, (_, i): Trim => {
            const x = -0.128 + ((i + 0.5) / 80) * half * 2;
            return { piece: "collar", line: [[x, 0.001], [x, tall - 0.001]], width: 0.0042, height: 0.0011 };
          })
        : []),
      ...["front", "back"].flatMap((piece): Trim[] => [armhole, flipX(armhole)].map((line) => ({ piece, line: beside(line, -0.004), width: 0.006, height: 0.0014 }))),
    ],
    follow: (piece: string, spot: Point, standing: Vector3): Weights => {
      if (!piece.startsWith("sleeve")) {
        const spine = ease(1.02, 1.14, standing.y);
        const chest = ease(1.17, 1.31, standing.y);
        // Beside the armhole the body gives with the arm, as the sleeve does on the other side of the seam.
        const arm = piece === "collar" ? 0 : swing(-Math.min(...armhole.map(([a, b]) => Math.hypot(Math.abs(spot[0]) - a, spot[1] - b))));
        return { hips: (1 - spine) * (1 - arm), spine: spine * (1 - chest) * (1 - arm), chest: spine * chest * (1 - arm), [`upper_arm_${spot[0] > 0 ? "l" : "r"}`]: arm };
      }
      const end = piece === "sleeveL" ? "l" : "r";
      const forearm = ease(ELBOW - 0.05, ELBOW + 0.05, armTube(piece === "sleeveL" ? 1 : -1, []).locate(standing).t);
      // Close behind the arm, or the arm comes out at the back when both swing round to shrug on a jacket.
      const arm = swing(fromSeam(spot));
      return { chest: 1 - arm, [`upper_arm_${end}`]: arm * (1 - forearm), [`forearm_${end}`]: arm * forearm };
    },
    sheet: {
      width: sheet,
      height: cut.long + 0.38,
      at: {
        front: [sheet / 4, 0.01 - y(cut.long)],
        back: [sheet * 0.75, 0.01 - y(cut.long)],
        sleeveL: [0.21, cut.long + 0.275],
        sleeveR: [0.63, cut.long + 0.275],
        // Clear of the white panels, which are painted a little past the sleeve heads.
        collar: [0.14, cut.long + 0.35],
      } as Record<string, Point>,
    },
  };
}

/** What every tee needs, whatever its cut: a hem and back armholes that stay clear of what moves inside. */
const teeRoom = (hem: number, kick: number): Fold[] => [
  // The hem kicks out a little, which keeps it clear of the trousers in a turn.
  ...["front", "back"].map((piece): Fold => ({ piece, line: [[-0.7, hem - 0.008], [0.7, hem - 0.008]], width: 0.075, height: kick })),
  // Fuller beside the back armholes, where the arm presses when it swings back.
  fold("back", 0.05, 0.011, [0.205, 1.41], [0.2, 1.35], [0.2, 1.29]),
  fold("back", 0.05, 0.011, [-0.2, 1.29], [-0.2, 1.35], [-0.205, 1.41]),
  ...["sleeveL", "sleeveR"].map((piece) => fold(piece, 0.05, 0.008, [-0.03, -0.045], [-0.09, -0.085], [-0.14, -0.14])),
];

/**
 * The owner wants the tees shorter than the listing's chart, so the hem sits on the hips. The design keeps its look:
 * whatever lies below the chest moves up in step, so lines still end where they did on the real shirt.
 */
const shorten = (listed: number, worn: number, chest = 0.3) => (down: number) => (down < chest ? down : chest + ((down - chest) * (worn - chest)) / (listed - chest));

/** Soft suede falls in long, shallow folds from the chest and shoulder blades. */
const suedeFolds = (): Fold[] => [
  // A little fuller in front of the armpits, where the arm swings forward.
  fold("front", 0.045, 0.007, [0.225, 1.3], [0.258, 1.2]),
  fold("front", 0.045, 0.007, [-0.258, 1.2], [-0.225, 1.3]),
  fold("front", 0.029, 0.0109, [0.215, 1.23], [0.19, 1.1], [0.2, 0.9]),
  fold("front", 0.031, 0.0115, [-0.22, 1.2], [-0.2, 1.06], [-0.185, 0.86]),
  fold("front", 0.034, 0.0088, [0.07, 1.12], [0.085, 1.0], [0.06, 0.84]),
  fold("front", 0.031, 0.008, [-0.075, 1.06], [-0.06, 0.95], [-0.085, 0.83]),
  fold("front", 0.019, 0.0068, [0.25, 1.2], [0.19, 1.175], [0.12, 1.2]),
  fold("front", 0.019, 0.0064, [-0.25, 1.18], [-0.18, 1.15], [-0.11, 1.165]),
  fold("back", 0.031, 0.0115, [0.15, 1.3], [0.17, 1.12], [0.15, 0.88]),
  fold("back", 0.032, 0.0109, [-0.14, 1.27], [-0.17, 1.08], [-0.16, 0.85]),
  fold("back", 0.034, 0.0084, [0.01, 1.15], [-0.015, 1.0], [0.015, 0.84]),
  fold("back", 0.022, 0.006, [-0.17, 1.4], [0.0, 1.365], [0.17, 1.395]),
  ...["sleeveL", "sleeveR"].flatMap((piece, i) => [
    fold(piece, 0.026, 0.0067, [0.1, -0.07], [0.085, -0.14], [0.095 + i * 0.01, -0.22]),
    fold(piece, 0.026, 0.0058, [-0.03, -0.06], [-0.045, -0.14 - i * 0.01], [-0.035, -0.22]),
  ]),
];

/** Firm cotton keeps its box: a few broad creases from the armpits, and slack where the wide body folds in. */
const boxyFolds = (): Fold[] => [
  fold("front", 0.034, 0.0092, [0.3, 1.17], [0.22, 1.09], [0.17, 0.95]),
  fold("front", 0.036, 0.0096, [-0.305, 1.15], [-0.225, 1.05], [-0.19, 0.91]),
  fold("front", 0.03, 0.0078, [0.29, 1.03], [0.2, 0.95], [0.08, 0.915]),
  fold("front", 0.03, 0.0074, [-0.3, 0.99], [-0.18, 0.925], [-0.05, 0.93]),
  fold("back", 0.036, 0.0096, [0.3, 1.16], [0.2, 1.07], [0.13, 0.93]),
  fold("back", 0.034, 0.009, [-0.3, 1.18], [-0.18, 1.09], [-0.08, 1.03]),
  fold("back", 0.034, 0.008, [-0.3, 1.02], [-0.16, 0.95], [0.02, 0.93]),
  fold("back", 0.026, 0.0056, [-0.18, 1.385], [0.0, 1.35], [0.18, 1.385]),
  ...["sleeveL", "sleeveR"].flatMap((piece, i) => [
    fold(piece, 0.028, 0.0068, [0.17, -0.13], [0.07, -0.12 + i * 0.012], [-0.03, -0.15]),
    fold(piece, 0.03, 0.0066, [0.18, -0.19], [0.06, -0.196], [-0.08, -0.175 - i * 0.012]),
  ]),
];

/** Size M from the listing: shoulders 50 cm, chest 110 cm, sleeve 23 cm. The chart says 71 cm long; ours is 65, as the owner asked. Polyester and spandex suede. */
export function starTee(): Design {
  const [LISTED, LONG] = [0.71, 0.65];
  const up = shorten(LISTED, LONG);
  const { y, ...base } = tee({
    long: LONG,
    half: 0.275,
    armhole: [[0.2475, 0.078], [0.231, 0.145], [0.236, 0.226], [0.275, 0.312]],
    cap: [[0, 0], [0.066, -0.021], [0.136, -0.066], [0.196, -0.145]],
    opening: 0.17,
    sleeve: 0.23,
    label: { width: 0.042, height: 0.05 },
    ribbed: false,
    apart: 0.03,
    // Hangs close, with just enough room for the arm to swing.
    room: (height, limb, across) =>
      limb.startsWith("arm") ? 0.002 + (0.0105 + 0.012 * ease(1.03, 1.08, height) * (1 - ease(1.18, 1.37, height)) - 0.004 * (1 - ease(1.04, 1.1, height))) * outerArm(height, across) : broad(height, limb) * (1 - 0.5 * ease(1.36, 1.4, height)),
  });
  // Read off the photo: the piping splits into a leaf shape beside the ribs, then runs on to the hem.
  const read = (...line: Point[]) => curve(line.map(([px, py]): Point => [(290.5 - px) * 0.00151, y(up((py - 67) * 0.001533))]), 6);
  const piping = [
    read([244, 107], [229, 150], [221, 173], [208, 216]),
    read([208, 216], [199, 250], [196, 280], [199, 310], [209, 341], [225, 366]),
    read([208, 216], [221, 238], [232, 266], [236, 298], [233, 330], [225, 366]),
    read([225, 366], [211, 410], [195, 450], [179, 490], [164, 530]),
  ];
  return {
    ...base,
    slug: "suede-star-tee",
    colour: "#575756",
    folds: [...teeRoom(y(LONG), 0.0098), ...suedeFolds()],
    trims: [...base.trims, ...piping.flatMap((line): Trim[] => [line, flipX(line)].map((one) => ({ piece: "front", line: one, width: 0.0042, height: 0.0024 })))],
    marks: Object.fromEntries(piping.map((line, i) => [`piping${i}`, line])),
    star: { piece: "front", at: [0, y(0.167)], radius: 0.0155, height: 0.0042, swatch: [1.1, 0.8] },
    fabric: { bend: 0.0125, thickness: 0.014, friction: 0.08 },
    finish: { sheen: [0.1, 0.1, 0.1], sheenRoughness: 0.5 },
  };
}

/** Size M from the listing: shoulders 53 cm, chest 124 cm, sleeve 23 cm. The chart says 72 cm long; ours is 66, as the owner asked. Cotton jersey with white panels sewn on. */
export function flameTee(): Design {
  // The outlines were read off the photos at size S. One size up is this much wider and longer.
  const [wider, longer] = [62 / 60, 72 / 70];
  const [LISTED, LONG] = [0.72, 0.66];
  const raise = shorten(LISTED, LONG);
  const up = (line: Point[]) => line.map(([x, down]): Point => [x * wider, down * longer]);
  const { y, ...base } = tee({
    long: LONG,
    half: 0.31,
    armhole: up([[0.2526, 0.0688], [0.2226, 0.096], [0.213, 0.155], [0.221, 0.212], [0.246, 0.278], [0.3, 0.334]]),
    cap: up([[0, 0], [0.04, 0.003], [0.094, -0.025], [0.137, -0.068], [0.178, -0.128], [0.193, -0.204]]),
    opening: 0.196,
    sleeve: 0.247,
    label: { width: 0.05, height: 0.017 },
    ribbed: true,
    apart: 0.055,
    // Boxy: stands off the ribs, and the sleeves widen towards the elbow.
    room: (height, limb, across) =>
      limb.startsWith("arm")
        ? 0.001 + (0.009 + 0.036 * ease(1.03, 1.08, height) * (1 - ease(1.1, 1.38, height)) - 0.005 * (1 - ease(1.04, 1.1, height))) * outerArm(height, across)
        : broad(height, limb) + 0.02 * ease(0.68, 0.76, height) * (1 - ease(1.2, 1.34, height)) * (1 - ease(0.09, 0.15, across) * ease(0.88, 1.02, height)),
  });
  // Panel outlines, read off the photos.
  const body = (...line: Point[]) => line.map(([px, py]): Point => [(291 - px) * 0.00158 * wider, y(raise((py - 56) * 0.001434 * longer))]);
  const arm = (tip: Point, front: 1 | -1) => (...line: Point[]) =>
    line.map(([px, py]): Point => {
      const [dx, dy] = [px - tip[0], py - tip[1]];
      return [front * (dx * 0.607 + dy * 0.795) * 0.0015 * wider, -(dy * 0.607 - dx * 0.795) * 0.0015 * longer];
    });
  const [ahead, behind] = [arm([131, 104], 1), arm([129, 103], -1)];
  const chest = tipped(
    body([178, 77], [185, 92], [210, 115], [221, 134], [224, 158], [230, 170], [240, 179]),
    body([240, 179], [226, 177], [213, 171], [206, 161], [200, 144], [191, 138], [182, 144], [180, 158], [193, 193], [207, 248], [211, 280], [202, 316], [181, 350], [136, 402], [115, 436], [101, 466]),
    body([101, 466], [90, 466], [90, 450], [104, 437]),
    body([104, 437], [112, 407], [125, 378], [158, 329], [172, 297], [174, 262], [163, 227], [150, 204]),
    body([150, 204], [110, 190], [100, 80], [178, 60], [178, 77]),
  );
  const back = tipped(
    body([180, 75], [184, 83], [204, 98], [214, 115], [217, 138], [223, 150], [233, 159]),
    body([233, 159], [216, 156], [205, 150], [198, 138], [191, 122], [182, 119], [173, 126], [172, 136], [180, 165], [198, 191], [224, 216], [237, 240], [238, 273]),
    body([238, 273], [232, 255], [212, 235], [176, 213], [143, 198]),
    body([143, 198], [110, 190], [100, 80], [180, 60], [180, 75]),
  );
  const sleeve = tipped(
    ahead([72, 146], [73, 155], [76, 164]),
    ahead([76, 164], [84, 150], [98, 139], [112, 135], [127, 136], [139, 146], [143, 158], [135, 174], [114, 186], [106, 196], [92, 237], [80, 260], [67, 280]),
    ahead([67, 280], [83, 266], [103, 241], [122, 217], [135, 206], [150, 204]),
    ahead([150, 204], [175, 204], [185, 110], [150, 80]),
    behind([150, 80], [185, 110], [175, 197], [143, 197]),
    behind([143, 197], [130, 199], [116, 214], [100, 241], [86, 261], [66, 277]),
    behind([66, 277], [81, 258], [94, 222], [105, 189], [114, 180], [130, 170], [139, 156], [139, 138], [127, 123], [109, 122], [88, 131]),
    [behind([88, 131])[0]!, ahead([72, 146])[0]!],
  );
  // The chest embroidery: each stroke is a line of points with its own width, in the close-up photo's own units.
  // The close-up is tilted, so turn it back to how it lies on the chest.
  const [across, down] = [Math.cos(0.35) * 0.000271, Math.sin(0.35) * 0.000271];
  const sewn = (...line: [number, number, number][]) =>
    line.map(([px, py, wide]): [number, number, number] => {
      const [dx, dy] = [px - 273, py - 286];
      return [0.009 + (dx * across + dy * down) * 1.1, y(0.19) - (dy * across - dx * down), wide * 0.000285];
    });
  return {
    ...base,
    slug: "flame-panel-tee",
    colour: "#1a1a1c",
    folds: [...teeRoom(y(LONG), 0.008), ...boxyFolds()],
    panels: { front: [chest, flipX(chest)], back: [back, flipX(back)], sleeveL: [sleeve], sleeveR: [sleeve] },
    embroidery: {
      piece: "front",
      strokes: [
        sewn([163, 181, 3], [186, 222, 11], [222, 256, 20], [262, 280, 26], [300, 294, 27], [338, 322, 14], [364, 355, 10], [385, 392, 3]),
        sewn([197, 198, 5], [220, 226, 14], [248, 246, 17], [276, 270, 4]),
        sewn([247, 220, 4], [262, 234, 20], [292, 259, 18], [322, 287, 12], [347, 317, 5]),
        sewn([276, 263, 3], [286, 280, 12], [296, 294, 20]),
        sewn([229, 281, 4], [248, 299, 17], [268, 318, 14], [294, 344, 4]),
        sewn([244, 292, 6], [262, 291, 14], [280, 288, 14]),
      ],
    },
    fabric: { bend: 0.021, thickness: 0.014, friction: 0.1 },
    finish: { sheen: [0.02, 0.02, 0.022], sheenRoughness: 0.7 },
  };
}

/** Rivets and buttons: small metal domes. `lift` raises one that sits on a thick part, such as a waistband. */
export type Stud = { piece: string; at: Point; radius: number; height: number; lift?: number; plain?: boolean };

type Side = "L" | "R";
const forSide = (side: Side, line: Point[]) => (side === "L" ? line : line.map(([x, y]): Point => [-x, y]));

type Lay = (front: boolean, line: Point[], size: Omit<Trim, "piece" | "line">) => Trim;
const SEAM = { width: 0.0075, height: 0.0016 };

/** Waistband, belt loops and felled leg seams, which all trousers share, then whatever `own` adds. */
function trouserTrims(
  shape: (fork: number) => Piece["edges"],
  { front, back, middle, loop: size = { width: 0.011, from: 0.994 } }: { front: number; back?: number; middle: number; loop?: { width: number; from: number } },
  own: (on: Lay, side: Side) => Trim[],
): Trim[] {
  const waist: Point[] = [[0.0, 1.024], [0.2075, 1.024]];
  const band = { width: 0.04, height: 0.0042, flat: true, lean: 0.36 };
  const { outer, inner } = shape(0.055);
  return (["L", "R"] as const).flatMap((side) => {
    const on: Lay = (isFront, line, size) => ({ piece: `${isFront ? "front" : "back"}${side}`, line: forSide(side, line), ...size });
    const loop = (isFront: boolean, x: number) => on(isFront, [[x, size.from], [x, 1.043]], { width: size.width, height: 0.0085, flat: true });
    return [
      on(true, waist, band),
      on(false, waist, band),
      loop(true, front),
      ...(back === undefined ? [] : [loop(false, back)]),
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
  /** Worn heights between which the cloth goes from following the thighs to following the hips. */
  pelvis?: [from: number, to: number];
  /** Height on the body where each point of the leg starts. */
  hang?: (y: number) => number;
  /** A sideways and forward nudge where each point of the leg starts, so the two legs can buckle differently. */
  sway?: (y: number, side: 1 | -1) => [across: number, along: number];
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
        const [across, along] = cut.sway?.(y, side) ?? [0, 0];
        const leg = new Vector3(
          across + side * (middle + Math.sin(turn) * (width + lift)),
          cut.hang?.(y) ?? y,
          (front ? 1 : -1) * bulge * (depth + lift) + ahead + along,
        );
        return leg.lerp(seat, ease(...cut.split, y));
      },
    };
  };
  const parts: Omit<Design, "slug" | "colour" | "trims" | "sheet" | "fabric" | "folds"> = {
    pieces: [piece("frontL", 1, true), piece("frontR", -1, true), piece("backL", 1, false), piece("backR", -1, false)],
    seams: [
      ["frontL.centre", "frontR.centre"],
      ["backL.centre", "backR.centre"],
      ["frontL.outer", "backL.outer"],
      ["frontR.outer", "backR.outer"],
      ["frontL.inner", "backL.inner"],
      ["frontR.inner", "backR.inner"],
    ],
    follow: (name, _at, standing) => {
      const end = name.endsWith("L") ? "l" : "r";
      const pelvis = ease(...(cut.pelvis ?? [0.84, 0.9]), standing.y);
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
    sway: buckle(0.9, 2),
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
    fabric: DENIM,
    folds: denimFolds({ strength: 0.85, up: -0.014 }),
    colour: "#353437",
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

/** Straight, very wide leg. Two listings share this size chart. Between S and M: hip 100 cm, thigh 67 cm, hem 67 cm around. */
const wideLeg = (own: Pick<TrouserCut, "sway"> = {}) =>
  trousers({
    ...own,
    outer: [[0.2, 1.045], [0.23, 0.96], [0.25, 0.83], [0.262, 0.62], [0.27, 0.4], [0.278, 0.15], [0.282, 0]],
    crotch: [0.9, 0.825, 0.795],
    inner: [[-0.044, 0.6], [-0.046, 0.35], [-0.052, 0]],
    split: [0.76, 0.9],
    leg: () => ({ middle: 0.118, width: 0.108, depth: 0.115, square: 2, ahead: 0.01 }),
    hip: [0.19, 0.135],
    hang: (y) => (y > 0.5 ? y : mix(0.135, 0.5, y / 0.5)),
  });

export function vintageJeans(): Design {
  const { parts, shape } = wideLeg({ sway: buckle(0.8, -1) });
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
    fabric: DENIM,
    // The worn photos show long, fairly clean legs, so the creases are softer here.
    folds: denimFolds({ strength: 0.72, swap: true, up: 0.012 }),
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

/** Each leg starts out buckled its own way, so the hems stack unevenly. */
const buckle =
  (amount: number, turn = 1) =>
  (y: number, side: 1 | -1): [number, number] => {
    const low = amount * (1 - ease(0.1, 0.42, y));
    return [low * 0.016 * Math.sin(y * 21 + side * turn), low * 0.024 * Math.sin(y * 26 + side * turn * 1.3)];
  };
const DENIM: Fabric = { bend: 0.021, thickness: 0.011, friction: 0.5 };

/** Creases drawn from the worn photos. The right leg has its own set, because no two legs crease alike. `swap` trades the legs, so two pairs never match. */
function denimFolds({ strength = 1, swap = false, up = 0 } = {}): Fold[] {
  const folds = [
    // Creases stay almost flat above 0.8 m, where the hem of a top has to pass over them.
    // Hips and thighs, front: short pulls out of the crotch, then long diagonal drags.
    fold("frontL", 0.02, 0.0012, [-0.005, 0.866], [0.06, 0.85], [0.15, 0.868]),
    fold("frontL", 0.022, 0.0025, [-0.03, 0.82], [0.05, 0.79], [0.1, 0.735]),
    fold("frontR", 0.022, 0.0012, [-0.005, 0.85], [0.07, 0.842], [0.16, 0.862]),
    fold("frontR", 0.026, 0.005, [-0.03, 0.8], [0.04, 0.735], [0.075, 0.63]),
    fold("frontL", 0.034, 0.007, [0.252, 0.76], [0.226, 0.64], [0.212, 0.5]),
    fold("frontR", 0.036, 0.007, [0.25, 0.7], [0.16, 0.62], [0.05, 0.575]),
    // Knees, front.
    fold("frontL", 0.026, 0.006, [-0.045, 0.575], [0.01, 0.53], [0.1, 0.51]),
    fold("frontL", 0.03, 0.007, [0.27, 0.45], [0.2, 0.42], [0.11, 0.435]),
    fold("frontR", 0.03, 0.007, [-0.045, 0.535], [0.02, 0.485], [0.1, 0.45]),
    fold("frontR", 0.026, 0.006, [0.268, 0.56], [0.2, 0.545], [0.13, 0.56]),
    // Shins, and the cloth stacking above the shoe.
    fold("frontL", 0.038, 0.009, [-0.05, 0.4], [0.05, 0.345], [0.2, 0.36]),
    fold("frontL", 0.04, 0.012, [0.278, 0.3], [0.17, 0.235], [0.03, 0.26]),
    fold("frontL", 0.036, 0.011, [-0.05, 0.19], [0.08, 0.15], [0.24, 0.185]),
    fold("frontR", 0.04, 0.01, [0.274, 0.4], [0.16, 0.335], [0.03, 0.355]),
    fold("frontR", 0.038, 0.012, [-0.05, 0.28], [0.07, 0.215], [0.23, 0.25]),
    fold("frontR", 0.036, 0.011, [0.28, 0.17], [0.15, 0.125], [0.0, 0.16]),
    // Under the seat.
    fold("backL", 0.026, 0.006, [-0.01, 0.785], [0.09, 0.745], [0.2, 0.775]),
    fold("backL", 0.032, 0.007, [-0.03, 0.735], [0.06, 0.68], [0.19, 0.665]),
    fold("backR", 0.028, 0.006, [0.0, 0.77], [0.11, 0.728], [0.22, 0.745]),
    fold("backR", 0.034, 0.008, [-0.03, 0.71], [0.08, 0.64], [0.17, 0.6]),
    // Behind the knees, zigzags that cross into a honeycomb.
    fold("backL", 0.024, 0.006, [-0.045, 0.6], [0.02, 0.572], [0.1, 0.592], [0.17, 0.57]),
    fold("backL", 0.026, 0.008, [0.25, 0.575], [0.19, 0.527], [0.12, 0.545], [0.02, 0.505]),
    fold("backL", 0.024, 0.007, [-0.045, 0.535], [0.05, 0.5], [0.13, 0.512], [0.21, 0.468]),
    fold("backL", 0.026, 0.006, [0.245, 0.488], [0.18, 0.45], [0.08, 0.462], [-0.02, 0.425]),
    fold("backR", 0.026, 0.007, [0.245, 0.585], [0.17, 0.554], [0.09, 0.57], [0.0, 0.53]),
    fold("backR", 0.024, 0.008, [-0.045, 0.565], [0.06, 0.52], [0.15, 0.54], [0.24, 0.5]),
    fold("backR", 0.028, 0.007, [0.25, 0.52], [0.17, 0.484], [0.07, 0.49], [-0.01, 0.455]),
    fold("backR", 0.022, 0.005, [-0.045, 0.47], [0.05, 0.436], [0.14, 0.45]),
    // Long pulls running down from the knee.
    fold("backL", 0.03, 0.006, [0.2, 0.47], [0.215, 0.38], [0.18, 0.28]),
    fold("backR", 0.03, 0.006, [0.03, 0.45], [0.06, 0.36], [0.04, 0.26]),
    // Calves and the stack behind the shoe.
    fold("backL", 0.036, 0.009, [0.274, 0.4], [0.15, 0.345], [0.0, 0.375]),
    fold("backL", 0.04, 0.012, [-0.05, 0.3], [0.08, 0.235], [0.25, 0.265]),
    fold("backL", 0.036, 0.011, [0.28, 0.17], [0.13, 0.13], [-0.03, 0.17]),
    fold("backR", 0.038, 0.01, [-0.048, 0.375], [0.08, 0.32], [0.24, 0.355]),
    fold("backR", 0.04, 0.012, [0.278, 0.265], [0.14, 0.205], [-0.02, 0.245]),
    fold("backR", 0.034, 0.01, [-0.05, 0.15], [0.09, 0.105], [0.25, 0.14]),
  ];
  return folds.map(({ piece, line, width, height }) => ({
    piece: swap ? piece.slice(0, -1) + (piece.endsWith("L") ? "R" : "L") : piece,
    line: line.map(([x, y]): Point => [x, y + up]),
    width,
    height: height * strength,
  }));
}

/** The same wide leg with slanted pockets, sewn-on knee panels and rips that show dark denim behind. */
export function doubleKneeJeans(): Design {
  const { parts, shape } = wideLeg({ sway: buckle(1) });
  const marks = {
    pocket: [[0.135, 1.004], [0.17, 0.955], [0.237, 0.886]] as Point[],
    back: [[0.042, 0.95], [0.05, 0.802], [0.114, 0.772], [0.178, 0.802], [0.186, 0.95]] as Point[],
    yoke: [[0, 0.956], [0.24, 0.986]] as Point[],
    panel: [[0.251, 0.828], [0.092, 0.81], ...curve([[0.088, 0.784], [0.05, 0.727], [0.004, 0.665]], 6), [0.004, 0.44], [0.01, 0.275], [0.272, 0.294]] as Point[],
    // On the character's left leg: the big hole, the small rip below it, and its loose thread.
    hole: [[0.056, 0.624], [0.066, 0.63], [0.079, 0.628], [0.086, 0.637], [0.136, 0.639], [0.192, 0.651], [0.189, 0.614], [0.18, 0.581], [0.126, 0.567], [0.078, 0.558], [0.061, 0.576]] as Point[],
    ripL: [[0.07, 0.462], [0.108, 0.466], [0.164, 0.483]] as Point[],
    threadL: [[0.071, 0.461], [0.068, 0.436], [0.0715, 0.413], [0.069, 0.39]] as Point[],
    // On the right leg: the wide rip and its thread.
    ripR: [[0.106, 0.494], [0.156, 0.504], [0.219, 0.514]] as Point[],
    threadR: [[0.106, 0.491], [0.103, 0.466], [0.096, 0.439], [0.091, 0.414]] as Point[],
  };
  const around = { width: 0.013, height: 0.0032 };
  const thread = { width: 0.0056, height: 0.0036 };
  return {
    ...parts,
    slug: "ripped-double-knee-jeans",
    padding: (_, limb) => (limb.startsWith("foot") ? 0.013 : 0),
    fabric: DENIM,
    colour: "#7f909c",
    marks,
    folds: denimFolds(),
    recesses: [
      { piece: "frontL", outline: marks.hole, depth: 0.008 },
      { piece: "frontL", outline: [...marks.ripL, ...beside(marks.ripL, -0.022).reverse()], depth: 0.005 },
      { piece: "frontR", outline: [...marks.ripR, ...beside(marks.ripR, -0.03).reverse()], depth: 0.005 },
    ],
    trims: trouserTrims(shape, { front: 0.082, back: 0.16, middle: 0.004 }, (on, side) => [
      on(true, marks.pocket, SEAM),
      on(true, beside(marks.panel, 0.004), { width: 0.008, height: 0.002 }),
      on(false, [...marks.back, marks.back[0]!], { width: 0.006, height: 0.0022 }),
      on(false, marks.yoke, SEAM),
      on(false, beside(shape(BACK_FORK).centre!, 0.005), SEAM),
      ...(side === "L"
        ? [
            on(true, [[0.036, 1.0], [0.036, 0.905], [0.024, 0.878], [0.004, 0.866]], { width: 0.006, height: 0.0014 }),
            on(true, [...marks.hole, marks.hole[0]!], around),
            on(true, beside(marks.ripL, 0.006), around),
            on(true, marks.threadL, thread),
          ]
        : [on(true, beside(marks.ripR, 0.009), around), on(true, marks.threadR, thread)]),
    ]),
    studs: [{ piece: "frontL", at: [0.009, 1.024], radius: 0.0088, height: 0.0036, lift: 0.0042 }],
    sheet: {
      width: 1.57,
      height: 1.1,
      at: { frontL: [0.065, 0.03], frontR: [0.68, 0.03], backL: [0.845, 0.03], backR: [1.46, 0.03] },
    },
  };
}

/** The jorts end here on the pattern: 69 cm below the waist, on the shin. */
const JORTS_HEM = 0.355;

/** Stiff, wide legs hang almost clean: soft pulls from the low crotch, and a few long upright waves down to the hem. */
const jortsFolds = (): Fold[] => [
  fold("frontL", 0.022, 0.0012, [0.0, 0.862], [0.07, 0.848], [0.16, 0.864]),
  fold("frontR", 0.022, 0.0012, [0.0, 0.85], [0.08, 0.84], [0.17, 0.858]),
  fold("frontL", 0.024, 0.0035, [-0.03, 0.735], [0.03, 0.715], [0.075, 0.655]),
  fold("frontR", 0.026, 0.004, [-0.03, 0.72], [0.035, 0.685], [0.065, 0.6]),
  fold("frontL", 0.034, 0.005, [0.215, 0.7], [0.205, 0.56], [0.215, 0.4]),
  fold("frontR", 0.036, 0.005, [0.2, 0.66], [0.215, 0.53], [0.2, 0.385]),
  fold("frontL", 0.032, 0.0045, [0.04, 0.58], [0.055, 0.48], [0.045, 0.37]),
  fold("frontR", 0.03, 0.0045, [0.06, 0.55], [0.045, 0.46], [0.058, 0.365]),
  fold("backL", 0.026, 0.005, [-0.02, 0.74], [0.08, 0.712], [0.19, 0.74]),
  fold("backR", 0.028, 0.005, [-0.02, 0.728], [0.09, 0.695], [0.2, 0.715]),
  fold("backL", 0.03, 0.005, [-0.05, 0.665], [0.04, 0.63], [0.13, 0.645]),
  fold("backR", 0.032, 0.0055, [-0.05, 0.65], [0.05, 0.605], [0.12, 0.575]),
  fold("backL", 0.036, 0.0055, [0.18, 0.64], [0.165, 0.51], [0.18, 0.375]),
  fold("backR", 0.036, 0.0055, [0.165, 0.6], [0.185, 0.49], [0.17, 0.37]),
  fold("backL", 0.03, 0.0045, [0.0, 0.56], [0.02, 0.46], [0.01, 0.37]),
  fold("backR", 0.03, 0.0045, [0.02, 0.54], [0.005, 0.45], [0.025, 0.37]),
];

/** Wide, knee-covering denim shorts with a riveted panel down the front of each leg. Size M, though the chart's hip of 116 cm is cut to 104 here so tops hang over it cleanly. */
export function doubleKneeJorts(): Design {
  const { parts, shape } = trousers({
    outer: [[0.2, 1.045], [0.231, 0.96], [0.254, 0.83], [0.281, 0.62], [0.295, 0.45], [0.302, JORTS_HEM]],
    crotch: [0.87, 0.757, 0.72],
    inner: [[-0.05, 0.6], [-0.049, 0.45], [-0.047, JORTS_HEM]],
    split: [0.69, 0.86],
    pelvis: [0.8, 0.88],
    // Flat and wide towards the hem, like in the worn photo, instead of round.
    leg: (y) => {
      const low = 1 - ease(0.38, 0.72, y);
      return { middle: mix(0.12, 0.146, low), width: mix(0.112, 0.136, low), depth: mix(0.117, 0.108, low), square: 2, ahead: 0.012 };
    },
    hip: [0.19, 0.135],
  });
  const marks = {
    pocket: curve([[0.1, 1.004], [0.104, 0.955], [0.13, 0.921], [0.17, 0.912], [0.238, 0.92]], 8),
    back: [[0.04, 0.952], [0.046, 0.802], [0.116, 0.764], [0.181, 0.802], [0.189, 0.952]] as Point[],
    yoke: [[0, 0.968], [0.24, 0.99]] as Point[],
    fly: [[0.032, 1.002], [0.032, 0.894], [0.022, 0.867], [0.002, 0.855]] as Point[],
    // Only on the character's right, inside the pocket opening.
    coin: [[0.134, 0.92], [0.13, 0.968], [0.188, 0.97], [0.192, 0.914]] as Point[],
    // From the side seam across the thigh, in towards the crotch, then down to a band above the hem.
    panel: [[0.254, 0.815], [0.09, 0.818], ...curve([[0.088, 0.79], [0.08, 0.745], [0.044, 0.69], [-0.012, 0.64]], 6), [0.002, 0.53], [0.016, 0.407], [0.299, 0.398]] as Point[],
    tack: [[0.017, 0.868], [0.021, 0.884]] as Point[],
    buttonhole: [[0.018, 1.023], [0.031, 1.027]] as Point[],
  };
  const rivets: Point[] = [[0.1, 0.996], [0.222, 0.922], [0.097, 0.811], [-0.0035, 0.636], [0.0235, 0.4145]];
  return {
    ...parts,
    slug: "double-knee-jorts",
    grain: 0.0142,
    fabric: DENIM,
    colour: "#41454f",
    marks,
    // Heavy denim stands away from the leg and flares to the hem, where the drape lets it hang as a round tube.
    // Only the outside flares and only the back is flattened: the knee needs its room in front and between the legs.
    // The drape also stretches the cloth by its own weight. That goes unseen on long trousers, but here it would drop the hem 9 cm.
    press: ({ x, y: hung, z }) => {
      const y = 1.045 - (1.045 - hung) * 0.894;
      const low = Math.min(1, Math.max(0, (0.86 - y) / 0.5));
      const out = Math.max(0, Math.abs(x) - 0.115);
      const flare = (0.75 * low * out * out) / (out + 0.04);
      const knee = 0.005 * low * Math.min(1, Math.max(0, 0.115 - Math.abs(x)) / 0.03) * ease(0.02, 0.05, Math.abs(x));
      return new Vector3(x + Math.sign(x) * (flare - knee), y, z < 0 ? z * (1 - 0.16 * low) : z * (1 + 0.21 * low));
    },
    folds: jortsFolds(),
    trims: trouserTrims(shape, { front: 0.082, back: 0.16, middle: 0.004 }, (on, side) => [
      on(true, marks.pocket, SEAM),
      on(true, beside(marks.panel, 0.004), { width: 0.008, height: 0.002 }),
      on(false, [...marks.back, marks.back[0]!], { width: 0.006, height: 0.0022 }),
      on(false, marks.yoke, SEAM),
      on(false, beside(shape(BACK_FORK).centre!, 0.005), SEAM),
      ...(side === "L" ? [on(true, marks.fly, { width: 0.006, height: 0.0014 })] : [on(true, marks.coin.slice(1, 3), { width: 0.005, height: 0.0014 })]),
    ]),
    studs: [
      { piece: "frontL", at: [0.009, 1.024], radius: 0.0088, height: 0.0036, lift: 0.0042 },
      ...(["L", "R"] as const).flatMap((side) => forSide(side, rivets).map((at) => ({ piece: `front${side}`, at, radius: 0.0052, height: 0.002, lift: 0.0016 }))),
    ],
    sheet: {
      width: 1.56,
      height: 0.74,
      at: { frontL: [0.065, 0.022 - JORTS_HEM], frontR: [0.68, 0.022 - JORTS_HEM], backL: [0.848, 0.022 - JORTS_HEM], backR: [1.462, 0.022 - JORTS_HEM] },
    },
  };
}

/** Reads how wide a panel is at one height from its outer seam. */
const seamAt = (line: Point[]) => (y: number) => {
  const i = Math.max(1, line.findIndex((p, k) => k > 0 && (line[k - 1]![1] - y) * (p[1] - y) <= 0));
  const [a, b] = [line[i - 1]!, line[i]!];
  return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1] || 1);
};

/** Where the legs and the pockets' own patches sit on a cargo pant's texture sheet. */
const cargoSheet = (patches: Patch[]): Design["sheet"] => {
  const at: Record<string, Point> = { frontL: [0.06, 0.03], frontR: [0.64, 0.03], backL: [0.805, 0.03], backR: [1.385, 0.03] };
  let y = 0.015;
  for (const { name, size } of patches) {
    if (at[name]) continue;
    at[name] = [1.5, y];
    y += size[1] + 0.014;
  }
  return { width: 1.508 + Math.max(...patches.map(({ size }) => size[0])), height: 1.1, at };
};

/** The camo pair's worn spots, each a line on its panel and a width in metres. Read off the front and back photos. */
const CAMO_RIPS: Record<string, Rip[]> = {
  frontR: [
    { line: [[0.152, 0.782], [0.153, 0.762]], width: 0.008 },
    { line: [[0.135, 0.818], [0.132, 0.787], [0.118, 0.772], [0.108, 0.769]], width: 0.015 },
    { line: [[0.156, 0.394], [0.158, 0.38], [0.153, 0.369]], width: 0.01 },
    { line: [[0.205, 0.342], [0.203, 0.31], [0.187, 0.29], [0.176, 0.265]], width: 0.014 },
    { line: [[0.142, 0.238], [0.143, 0.216]], width: 0.011 },
  ],
  frontL: [
    { line: [[0.112, 0.846], [0.114, 0.82]], width: 0.013 },
    { line: [[0.05, 0.77], [0.08, 0.763], [0.112, 0.773]], width: 0.022, bare: true },
    { line: [[0.104, 0.767], [0.101, 0.754], [0.094, 0.744]], width: 0.009 },
    { line: [[0.04, 0.64], [0.046, 0.616], [0.062, 0.602], [0.082, 0.601]], width: 0.013 },
    { line: [[0.105, 0.428], [0.128, 0.412], [0.152, 0.414], [0.168, 0.402]], width: 0.018 },
    { line: [[0.136, 0.418], [0.142, 0.392]], width: 0.012 },
    { line: [[0.171, 0.352], [0.173, 0.328]], width: 0.011 },
    { line: [[0.094, 0.312], [0.108, 0.297], [0.112, 0.278]], width: 0.011 },
    { line: [[0.122, 0.313], [0.11, 0.297]], width: 0.009 },
  ],
  backL: [
    { line: [[0.143, 0.864], [0.15, 0.836], [0.128, 0.803]], width: 0.006 },
    { line: [[0.1, 0.868], [0.098, 0.84]], width: 0.006 },
    { line: [[0.08, 0.85], [0.076, 0.81]], width: 0.007 },
  ],
  backR: [
    { line: [[0.086, 0.835], [0.084, 0.8]], width: 0.006 },
    { line: [[0.118, 0.806], [0.131, 0.803]], width: 0.015 },
  ],
  pouchR: [{ line: [[0.103, 0.092], [0.105, 0.068], [0.094, 0.05]], width: 0.014 }],
  pouchL: [{ line: [[0.053, 0.11], [0.068, 0.082], [0.082, 0.052]], width: 0.009 }],
  flapR: [{ line: [[0.052, 0.058], [0.062, 0.048], [0.071, 0.056]], width: 0.013 }],
};

/** The cargos end here on the pattern, so they are long enough to break once over the shoe but not to pile up on the floor. */
const CARGO_HEM = 0.102;

/** Straight hems: creases fade out towards the ankle instead of pushing the hem outwards. */
const calmHem = (folds: Fold[]) => folds.map((one) => ({ ...one, height: one.height * mix(0.3, 1, ease(0.14, 0.4, one.line[Math.floor(one.line.length / 2)]![1])) }));

/** Very wide cargos with an elastic back, a curved front seam from pocket to hem, and puffed zip pockets on the thighs. The chart's hip is 114 cm around; it is cut to 100 here so tops hang over it cleanly. */
export function zipCargos(): Design {
  const outer: Point[] = [[0.2, 1.045], [0.23, 0.96], [0.245, 0.83], [0.279, 0.62], [0.284, 0.4], [0.284, 0.15], [0.284, CARGO_HEM]];
  const { parts, shape } = trousers({
    outer,
    crotch: [0.88, 0.785, 0.75],
    inner: [[-0.044, 0.6], [-0.046, 0.35], [-0.049, CARGO_HEM]],
    split: [0.715, 0.87],
    pelvis: [0.8, 0.88],
    leg: () => ({ middle: 0.12, width: 0.11, depth: 0.117, square: 2, ahead: 0.01 }),
    hip: [0.19, 0.135],
    sway: buckle(0.3, 1.6),
    hang: (y) => (y > 0.5 ? y : mix(0.125, 0.5, (y - CARGO_HEM) / (0.5 - CARGO_HEM))),
  });
  const pocket = (side: Side): Pouch => ({
    side,
    reach: [0.142, 0.118],
    bottom: [0.392, 0.394, 0.396, 0.394, 0.392],
    top: [0.6, 0.63, 0.65, 0.64, 0.62],
    depth: 0.0125,
    bulge: 0.0055,
    corner: 0.012,
    flap: { top: [0.626, 0.65, 0.67, 0.662, 0.65], bottom: [0.555, 0.576, 0.598, 0.59, 0.582], puff: 0.003 },
    tab: { across: 0.09, length: 0.064, width: 0.012 },
  });
  const patches = (["L", "R"] as const).flatMap((side) => pouch(pocket(side)));
  const seam = seamAt(curve(outer));
  const marks = {
    // The pocket opening runs on into a seam that passes behind the cargo pocket and down to the hem.
    pocket: curve([[0.14, 1.004], [0.168, 0.93], [0.205, 0.84], [0.207, 0.7], [0.192, 0.5], [0.18, 0.33], [0.19, CARGO_HEM + 0.002]], 6),
    opening: curve([[0.132, 1.004], [0.158, 0.93], [0.196, 0.85]], 6),
    back: [[0.05, 0.928], [0.048, 0.768], [0.058, 0.748], [0.08, 0.74], [0.18, 0.738], [0.2, 0.748], [0.208, 0.77], [0.21, 0.905]] as Point[],
    yoke: curve([[0, 0.94], [0.08, 0.937], [0.16, 0.922], [0.255, 0.888]], 6),
    kneeFront: [[0.181, 0.326], [0.286, 0.322]] as Point[],
    kneeBack: [[-0.05, 0.318], [0.286, 0.318]] as Point[],
    dart: [[-0.046, 0.5], [0.0, 0.487], [0.035, 0.49]] as Point[],
    pouchFront: footprint(pocket("L"), true, seam),
    pouchBack: footprint(pocket("L"), false, seam),
  };
  return {
    ...parts,
    slug: "zip-pocket-baggy-cargos",
    padding: (_, limb) => (limb.startsWith("foot") ? 0.013 : 0),
    fabric: DENIM,
    grain: 0.0166,
    folds: [
      ...calmHem(denimFolds({ strength: 0.78, up: 0.006 })),
      // The flat photos show the knees creased inwards from a short dart.
      fold("frontL", 0.026, 0.007, [-0.03, 0.47], [0.04, 0.43], [0.13, 0.475]),
      fold("frontR", 0.026, 0.007, [-0.03, 0.455], [0.05, 0.41], [0.14, 0.44]),
    ],
    colour: "#363638",
    finish: {},
    marks,
    patches,
    trims: trouserTrims(shape, { front: 0.098, middle: 0.004, loop: { width: 0.021, from: 0.984 } }, (on, side) => [
      on(true, beside(marks.pocket, -0.004), SEAM),
      on(false, [...marks.back, marks.back[0]!], { width: 0.006, height: 0.0022 }),
      on(false, marks.yoke, SEAM),
      on(false, marks.kneeBack, SEAM),
      on(true, marks.kneeFront, SEAM),
      on(false, beside(shape(BACK_FORK).centre!, 0.005), SEAM),
      ...(side === "L" ? [on(true, [[0.036, 1.0], [0.036, 0.905], [0.024, 0.878], [0.004, 0.866]], { width: 0.006, height: 0.0014 })] : []),
    ]),
    studs: [{ piece: "frontL", at: [0.009, 1.024], radius: 0.0088, height: 0.0036, lift: 0.0042, plain: true }],
    sheet: cargoSheet(patches),
  };
}

/** Straight cargos in dark camouflage with flat pleated pockets, a raw pocket edge and many small worn spots. Between S and M: hip 102 cm around. */
export function camoCargos(): Design {
  const outer: Point[] = [[0.2, 1.045], [0.23, 0.96], [0.25, 0.83], [0.255, 0.62], [0.251, 0.4], [0.248, 0.15], [0.248, CARGO_HEM]];
  const { parts, shape } = trousers({
    outer,
    crotch: [0.885, 0.795, 0.762],
    inner: [[-0.044, 0.6], [-0.046, 0.35], [-0.049, CARGO_HEM]],
    split: [0.727, 0.88],
    leg: () => ({ middle: 0.115, width: 0.104, depth: 0.112, square: 2, ahead: 0.01 }),
    hip: [0.19, 0.135],
    sway: buckle(0.3, -2.1),
    hang: (y) => (y > 0.5 ? y : mix(0.125, 0.5, (y - CARGO_HEM) / (0.5 - CARGO_HEM))),
  });
  const pocket = (side: Side): Pouch => ({
    side,
    reach: [0.15, 0.12],
    bottom: [0.497, 0.499, 0.502],
    top: [0.707, 0.709, 0.71],
    depth: 0.007,
    bulge: 0.004,
    corner: 0.003,
    flap: { top: [0.734, 0.739, 0.74], bottom: [0.666, 0.67, 0.673], puff: 0.002 },
  });
  const patches = (["L", "R"] as const).flatMap((side) => pouch(pocket(side)));
  const seam = seamAt(curve(outer));
  const marks = {
    pocket: curve([[0.112, 1.004], [0.137, 0.94], [0.212, 0.862]], 8),
    back: [[0.042, 0.922], [0.046, 0.797], [0.106, 0.772], [0.17, 0.792], [0.176, 0.922]] as Point[],
    yoke: [[0, 0.96], [0.24, 0.982]] as Point[],
    // From the inside of the thigh to the middle of the hem.
    seam: curve([[-0.03, 0.72], [0.03, 0.662], [0.068, 0.59], [0.09, 0.44], [0.088, 0.2], [0.082, CARGO_HEM + 0.002]], 6),
    sideSeam: [[0.205, 0.868], [0.19, 0.78], [0.186, 0.69]] as Point[],
    pouchFront: footprint(pocket("L"), true, seam),
    pouchBack: footprint(pocket("L"), false, seam),
  };
  return {
    ...parts,
    slug: "ripped-camo-cargos",
    padding: (_, limb) => (limb.startsWith("foot") ? 0.013 : 0),
    fabric: DENIM,
    grain: 0.0164,
    folds: calmHem(denimFolds({ strength: 0.68, swap: true, up: -0.02 })),
    rips: CAMO_RIPS,
    // The larger holes are really set back into the leg.
    recesses: Object.entries(CAMO_RIPS).flatMap(([piece, rips]) =>
      /^(front|back)/.test(piece)
        ? rips.filter(({ width }) => width >= 0.013).map(({ line, width }) => ({ piece, outline: [...beside(line, width * 0.55), ...beside(line, -width * 0.55).reverse()], depth: 0.0035 }))
        : [],
    ),
    colour: "#343130",
    marks,
    patches,
    trims: trouserTrims(shape, { front: 0.062, back: 0.17, middle: 0.004 }, (on, side) => [
      on(true, marks.pocket, SEAM),
      on(true, beside(marks.seam, 0.004), SEAM),
      on(false, [...marks.back, marks.back[0]!], { width: 0.006, height: 0.0022 }),
      on(false, marks.yoke, SEAM),
      on(false, beside(shape(BACK_FORK).centre!, 0.005), SEAM),
      ...(side === "L" ? [on(true, [[0.036, 1.0], [0.036, 0.905], [0.024, 0.878], [0.004, 0.866]], { width: 0.006, height: 0.0014 })] : []),
    ]),
    studs: [{ piece: "frontL", at: [0.009, 1.024], radius: 0.0088, height: 0.0036, lift: 0.0042 }],
    sheet: cargoSheet(patches),
  };
}

/** Heavy fleece only makes wide, rounded folds: slouch over the band, drags from the armpits, stacked sleeves. */
const fleeceFolds = (ripped: boolean): Fold[] => [
  fold("frontL", 0.04, 0.008, [0.325, 1.15], [0.25, 1.06], [0.215, 0.95]),
  fold("frontL", 0.036, 0.006, [0.315, 1.21], [0.21, 1.165], [0.1, 1.19]),
  fold("frontL", 0.036, 0.007, [0.31, 0.945], [0.2, 0.905], [0.05, 0.925]),
  fold("frontR", 0.04, 0.008, [0.325, 1.12], [0.23, 1.055], [0.17, 1.075]),
  fold("frontR", 0.038, 0.007, [0.32, 1.19], [0.24, 1.1], [0.235, 0.98]),
  fold("frontR", 0.034, 0.007, [0.3, 0.91], [0.17, 0.885], [0.04, 0.91]),
  fold("frontL", 0.034, 0.0045, [0.26, 1.4], [0.19, 1.33], [0.16, 1.24]),
  fold("frontR", 0.034, 0.005, [0.27, 1.38], [0.2, 1.3], [0.185, 1.2]),
  fold("back", 0.042, 0.008, [0.32, 1.16], [0.18, 1.09], [0.02, 1.115]),
  fold("back", 0.042, 0.009, [-0.32, 1.13], [-0.16, 1.045], [0.03, 1.03]),
  fold("back", 0.04, 0.008, [0.31, 1.02], [0.15, 0.965], [-0.05, 0.975]),
  fold("back", 0.036, 0.008, [-0.3, 0.945], [-0.08, 0.9], [0.2, 0.915]),
  fold("back", 0.036, 0.005, [-0.24, 1.36], [-0.12, 1.29], [-0.08, 1.2]),
  ...["sleeveL", "sleeveR"].flatMap((piece, i) => {
    const by = i * -0.018 + (ripped ? -0.012 : 0);
    return [
      fold(piece, 0.036, 0.008, [0.26, -0.09], [0.15, -0.16 + by], [0.02, -0.18]),
      fold(piece, 0.036, 0.008, [-0.25, -0.11], [-0.13, -0.19 + by], [0.0, -0.225]),
      fold(piece, 0.032, 0.0095, [0.2, -0.275 + by], [0.1, -0.25], [-0.04, -0.29]),
      fold(piece, 0.032, 0.009, [0.19, -0.335], [0.05, -0.325 + by], [-0.1, -0.365]),
      fold(piece, 0.034, 0.0105, [-0.17, -0.4], [-0.02, -0.42 + by], [0.15, -0.385]),
      fold(piece, 0.028, 0.0095, [0.15, -0.455], [0.0, -0.468 + by * 0.6], [-0.14, -0.45]),
    ];
  }),
];

/** Where a loose jacket starts before it falls onto the body. */
const LOOSE: Parameters<typeof trunkTube>[0] = [
  [0.76, 0.196, 0.205],
  [0.9, 0.196, 0.215],
  [1.0, 0.185, 0.205],
  [1.15, 0.185, 0.195],
  [1.3, 0.2, 0.18],
  [1.38, 0.252, 0.172],
  [1.46, 0.25, 0.15],
  [1.52, 0.23, 0.115],
  [1.56, 0.21, 0.09],
];

const trunkWeights = (y: number): Weights => {
  const spine = ease(1.02, 1.14, y);
  const chest = ease(1.17, 1.31, y);
  return { hips: 1 - spine, spine: spine * (1 - chest), chest: spine * chest };
};

/** Bones for a zipped jacket. `collar` is what its hood or collar pieces are called: they stay with the chest. */
const jacketFollow = (collar: string): Design["follow"] => (piece, at, standing) => {
  if (piece.startsWith(collar)) return { chest: 1 };
  if (!piece.startsWith("sleeve")) return trunkWeights(standing.y);
  const end = piece === "sleeveL" ? "l" : "r";
  const along = armTube(piece === "sleeveL" ? 1 : -1, []).locate(standing).t;
  const forearm = ease(ELBOW - 0.05, ELBOW + 0.05, along);
  const arm = ease(-0.03, 0.05, -at[1] - 0.05);
  return { chest: 1 - arm, [`upper_arm_${end}`]: arm * (1 - forearm), [`forearm_${end}`]: arm * forearm };
};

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
  const torso = trunkTube(LOOSE);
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
    colour: ripped ? "#6a5750" : "#80678f",
    ...(ripped ? { finish: { sheen: [0.15, 0.1, 0.08] as [number, number, number], sheenRoughness: 0.85 } } : {}),
    folds: fleeceFolds(ripped),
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
    follow: jacketFollow("hood"),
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

/** Light woven polyester: sharper, papery creases, a body that puffs out over the elastic hem, and sleeves bunched above the cuffs. */
const windFolds = (yoke: Point[], yokeBack: Point[], pocket: Point[]): Fold[] => [
  // The yoke is a loose flap, front and back, and the pocket edges lie over the panel beside them.
  ...["frontL", "frontR"].flatMap((piece): Fold[] => [
    { piece, line: [[-0.4, yoke[0]![1]], ...yoke, [0.75, yoke.at(-1)![1]]], width: 0.022, height: 0.0065 },
    { piece, line: pocket, width: 0.02, height: 0.0055 },
  ]),
  { piece: "back", line: [[-0.9, yokeBack[0]![1]], ...yokeBack, [0.9, yokeBack.at(-1)![1]]], width: 0.022, height: 0.0065 },
  fold("frontL", 0.026, 0.008, [0.05, 0.86], [0.075, 0.93], [0.06, 1.0]),
  fold("frontL", 0.024, 0.0085, [0.13, 0.855], [0.12, 0.92], [0.15, 0.99]),
  fold("frontL", 0.026, 0.008, [0.21, 0.86], [0.225, 0.93], [0.19, 1.0]),
  fold("frontL", 0.026, 0.006, [0.3, 1.13], [0.2, 1.1], [0.1, 1.13]),
  fold("frontL", 0.024, 0.0045, [0.25, 1.4], [0.18, 1.35], [0.13, 1.29]),
  fold("frontR", 0.026, 0.0085, [0.08, 0.855], [0.07, 0.93], [0.1, 1.01]),
  fold("frontR", 0.024, 0.008, [0.17, 0.86], [0.185, 0.92], [0.16, 0.98]),
  fold("frontR", 0.026, 0.0075, [0.25, 0.86], [0.24, 0.94], [0.27, 1.01]),
  fold("frontR", 0.026, 0.006, [0.3, 1.1], [0.19, 1.06], [0.07, 1.075]),
  fold("frontR", 0.024, 0.0045, [0.255, 1.38], [0.2, 1.33], [0.17, 1.27]),
  fold("back", 0.028, 0.009, [-0.23, 0.86], [-0.2, 0.94], [-0.23, 1.02]),
  fold("back", 0.026, 0.0085, [-0.12, 0.855], [-0.13, 0.92], [-0.08, 1.0]),
  fold("back", 0.028, 0.009, [-0.02, 0.86], [0.01, 0.93], [-0.02, 1.0]),
  fold("back", 0.026, 0.0085, [0.09, 0.855], [0.12, 0.94], [0.1, 1.03]),
  fold("back", 0.028, 0.0085, [0.2, 0.86], [0.19, 0.93], [0.23, 1.0]),
  fold("back", 0.03, 0.006, [0.28, 1.13], [0.1, 1.08], [-0.1, 1.1]),
  fold("back", 0.028, 0.0045, [-0.22, 1.36], [-0.08, 1.32], [0.1, 1.34]),
  ...["sleeveL", "sleeveR"].flatMap((piece, i) => {
    const by = i * -0.02;
    return [
      fold(piece, 0.028, 0.007, [0.24, -0.1], [0.14, -0.17 + by], [0.02, -0.19]),
      fold(piece, 0.028, 0.007, [-0.24, -0.12], [-0.13, -0.2 + by], [0.0, -0.235]),
      fold(piece, 0.026, 0.009, [0.22, -0.31 + by], [0.1, -0.285], [-0.04, -0.33]),
      fold(piece, 0.026, 0.0085, [-0.21, -0.33], [-0.07, -0.37 + by], [0.09, -0.35]),
      fold(piece, 0.028, 0.0105, [0.21, -0.42], [0.05, -0.41 + by], [-0.12, -0.45]),
      fold(piece, 0.026, 0.01, [-0.2, -0.48], [-0.02, -0.505 + by], [0.17, -0.48]),
      fold(piece, 0.024, 0.009, [0.18, -0.47], [0.03, -0.48 + by * 0.4], [-0.15, -0.466]),
      fold(piece, 0.02, 0.009, [-0.17, -0.51], [-0.02, -0.516], [0.16, -0.507]),
    ];
  }),
];

/**
 * Colour-block windbreaker, size M from the listing: chest 132 cm, length 70 cm. The chart leaves shoulder and sleeve blank,
 * so those and every panel line are measured off the photos, at 5.36 pixels to the centimetre.
 */
export function windbreaker(): Design {
  const HPS = 1.505;
  const y = (down: number) => HPS - down;
  const mirror = (edges: Piece["edges"]) => Object.fromEntries(Object.entries(edges).map(([k, line]) => [k, line.map(([px, py]): Point => [-px, py])]));

  // The elastic hem is the same cloth, gathered.
  const deep = 0.03;
  const BAND = y(0.7 - deep);
  const shoulderSeam: Point[] = [[0.1, y(0)], [0.275, y(0.066)]];
  const armhole = curve([[0.275, y(0.066)], [0.268, y(0.15)], [0.282, y(0.24)], [0.33, y(0.32)]]);
  const side = curve([[0.33, y(0.32)], [0.332, y(0.5)], [0.326, BAND]]);
  const neckFront = curve([[0, y(0.095)], [0.05, y(0.086)], [0.088, y(0.054)], [0.1, y(0)]]);
  const neckBack = curve([[0, y(0.024)], [0.06, y(0.018)], [0.1, y(0)]]);
  const torso = trunkTube(LOOSE);
  const around = (front: boolean) => (px: number, py: number, lift: number) => {
    const turn = (Math.max(-1, Math.min(1, px / 0.33)) * Math.PI) / 2;
    return torso.point(py + 0.03, front ? Math.PI / 2 + turn : -Math.PI / 2 - turn, lift);
  };
  const frontEdges: Piece["edges"] = {
    neck: neckFront,
    shoulder: shoulderSeam,
    arm: armhole,
    side,
    hem: [[0.326, BAND], [0, BAND]],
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
      hem: [[0.326, BAND], [-0.326, BAND]],
      sideR: flipX(side),
      armR: flipX(armhole),
      shoulderR: flipX(shoulderSeam),
    },
    place: around(false),
  };

  const half = 0.306;
  const RING = 0.872;
  const ring = (front: boolean) => (px: number, py: number, lift: number) => {
    const turn = ((px / half) * Math.PI) / 2;
    return new Vector3(Math.sin(turn) * (0.197 + lift), RING + py, (front ? 1 : -1) * Math.cos(turn) * (0.181 + lift) + 0.01);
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

  // Full sleeves, much longer than the arm, gathered into a narrow elastic cuff.
  const CUFF = 0.044;
  const [cap, bicep, cuff, long] = [0.07, 0.262, 0.132, 0.528];
  const capHalf = curve([[0, 0], [0.09, -0.009], [0.178, -0.04], [bicep, -cap]]);
  const under = curve([[bicep, -cap], [0.244, -0.26], [0.206, -0.44], [0.156, CUFF - long + 0.014], [cuff, CUFF - long - 0.002], [cuff, -long]]);
  // Worn, the cuff slips down to the thumb and shows below the bunched sleeve.
  const CUFF_AT = WRIST + 0.03;
  const sleeve = (end: 1 | -1): Piece => {
    const arm = armTube(end, [
      [-0.12, 0.09, 0.105],
      [0.05, 0.095, 0.105],
      [0.25, 0.092, 0.098],
      [WRIST - 0.12, 0.08, 0.083],
      [WRIST - 0.05, 0.05, 0.052],
      [WRIST - 0.016, 0.042, 0.045],
      [0.75, 0.043, 0.046],
    ]);
    return {
      name: end === 1 ? "sleeveL" : "sleeveR",
      edges: { capFront: [...capHalf], underFront: under, cuff: [[cuff, -long], [-cuff, -long]], underBack: flipX(under), capBack: flipX(capHalf) },
      holds: ([, py]) => py < CUFF - long - 0.001,
      place: (px, py, lift) => {
        const width = py > -cap ? bicep : py < CUFF - long ? cuff : mix(bicep, 0.156, (-py - cap) / (long - CUFF - cap));
        const t = py < CUFF - long ? CUFF_AT - long - py : mix(-0.08, CUFF_AT - CUFF, -py / (long - CUFF));
        const at = arm.point(t, Math.min(1, Math.max(-1, px / width)) * Math.PI * 0.97, lift);
        at.x += end * 0.07 * ease(-0.05, 0.12, t) * (1 - ease(WRIST - 0.1, WRIST - 0.005, t));
        return at;
      },
    };
  };

  // Stand collar, zipped halfway. The rest falls open, and it leans out all round to clear the helmet.
  const [depth, tall, zipped, frontNeck] = [0.253, 0.082, 0.042, 0.148];
  const collarEdges: Piece["edges"] = {
    neckFront: [[0, 0], [frontNeck, 0]],
    neckBack: [[frontNeck, 0], [depth, 0]],
    back: [[depth, 0], [depth, tall]],
    top: curve([[depth, tall], [0.09, tall], [0.03, tall - 0.004], [0.007, tall - 0.018]]),
    open: [[0.007, tall - 0.018], [0, zipped]],
    zip: [[0, zipped], [0, 0]],
  };
  const collar = (end: 1 | -1): Piece => ({
    name: end === 1 ? "collarL" : "collarR",
    edges: end === 1 ? collarEdges : mirror(collarEdges),
    holds: () => true,
    place: (px, py, lift) => {
      const [u, v] = [Math.min(1, Math.max(0, (px * end) / depth)), py / tall];
      const turn = Math.PI * u;
      const [across, front] = [Math.sin(turn), Math.cos(turn)];
      const behind = ease(0.35, 1, u);
      const out = (mix(0.026, 0.05, behind) + 0.007 * across) * v ** 1.2 + lift;
      const gape = ease(zipped / tall, 1.05, v) * (1 - ease(0, 0.34, u));
      // A few soft dents, so it reads as thin cloth and not card.
      const dent = 0.0035 * Math.sin(u * 17 + end * 1.3) * Math.sin(v * Math.PI * 0.9) * (u > 0.02 ? 1 : 0);
      return new Vector3(
        end * (across * (0.094 + out + dent) + 0.036 * gape),
        1.497 - (front > 0 ? 0.055 : 0.008) * front + v * mix(0.074, 0.056, behind) - 0.012 * gape,
        front * (0.088 + out + dent) + 0.012 + 0.012 * gape,
      );
    },
  });

  // Panel lines, measured off the photos.
  const yoke: Point[] = [[0, y(0.284)], [0.16, y(0.274)], [0.33, y(0.252)]];
  const yokeBack: Point[] = [[-0.33, y(0.292)], [0, y(0.318)], [0.33, y(0.292)]];
  const pocket = curve([[0.272, y(0.625)], [0.192, y(0.43)], [0.132, y(0.272)]]);
  const marks: Record<string, Point[]> = {
    yoke,
    yokeBack,
    pocket,
    cream: curve([[0.166, y(0.262)], [0.194, y(0.33)], [0.236, y(0.41)], [0.284, y(0.5)], [0.33, y(0.62)]]),
    creamBack: curve([[0.2, y(0.295)], [0.224, y(0.36)], [0.26, y(0.43)], [0.298, y(0.51)], [0.332, y(0.62)]]),
    strap: curve([[0.095, y(0.034)], [0.17, y(0.052)], [0.235, y(0.076)], [0.274, y(0.097)]]),
    strapBack: curve([[0.09, y(0.012)], [0.17, y(0.038)], [0.235, y(0.063)], [0.274, y(0.084)]]),
    sleeveStrap: [[0.03, 0.004], [0.03, -long]],
    sleeveStrapBack: [[-0.018, 0.004], [-0.018, -long]],
    bandTop: [[-0.27, -0.236], [-0.018, -0.312], [0.03, -0.294], [0.27, -0.23]],
    bandBottom: [[-0.27, -0.335], [-0.018, -0.434], [0.03, -0.422], [0.27, -0.328]],
    slider: [[0.0027, zipped - 0.016], [0.0027, zipped - 0.002]],
    bandSlider: [[0.0027, 0.002 - deep], [0.0027, 0.016 - deep]],
  };
  const cord = { width: 0.0046, height: 0.0021 };
  const slider = { width: 0.0058, height: 0.0052, flat: true };
  const zipRow = { width: 0.0052, height: 0.0014, flat: true };
  return {
    slug: "colour-block-windbreaker",
    pieces: [
      { name: "frontL", edges: frontEdges, place: around(true) },
      { name: "frontR", edges: mirror(frontEdges), place: around(true) },
      back,
      { name: "bandL", edges: bandEdges, holds: () => true, place: ring(true) },
      { name: "bandR", edges: mirror(bandEdges), holds: () => true, place: ring(true) },
      bandBack,
      sleeve(1),
      sleeve(-1),
      collar(1),
      collar(-1),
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
      ["collarL.back", "collarR.back"],
      ["collarL.zip", "collarR.zip"],
      ["collarL.neckFront", "frontL.neck"],
      ["collarR.neckFront", "frontR.neck"],
      ["collarL.neckBack", "-back.neckL"],
      ["collarR.neckBack", "back.neckR"],
    ],
    over: "faded-baggy-jeans",
    // The sleeves puff out on the outer side only, clear of the hips.
    padding: (at, limb, across) => (limb === "trunk" ? 0.02 : limb.startsWith("arm") ? 0.018 * ease(1, 1.15, at) + 0.018 * ease(0.93, 1, at) * (1 - ease(1.12, 1.3, at)) * outerArm(at, across) : 0) + broad(at, limb),
    clear: { at: [0, 1.685, 0.012], radii: [0.16, 0.165, 0.18] },
    grain: 0.0185,
    colour: "#33433f",
    // Smooth yarn, so it keeps a low natural shine and hardly any fuzz.
    finish: { sheen: [0.012, 0.013, 0.013], sheenRoughness: 0.6 },
    folds: windFolds(yoke, yokeBack, pocket),
    marks,
    metal: true,
    lining: { pieces: ["collarL", "collarR"], colour: "#2b3a37", swatch: [1.2, 0.6] },
    pulls: [
      { piece: "collarL", at: [0.001, zipped - 0.013], width: 0.0065, length: 0.02 },
      { piece: "bandL", at: [0.001, 0.004 - deep], width: 0.0065, length: 0.018 },
    ],
    trims: [
      { piece: "back", line: beside([[-0.305, y(0.294)], [0, y(0.318)], [0.305, y(0.294)]], 0.004), width: 0.009, height: 0.0014, flat: true },
      ...(["L", "R"] as const).flatMap((end): Trim[] => {
        const lay = (piece: string, line: Point[], size: Omit<Trim, "piece" | "line">): Trim => ({ piece: `${piece}${end}`, line: forSide(end, line), ...size });
        return [
          lay("front", beside([[0.009, yoke[0]![1]], [0.16, yoke[1]![1]], [0.285, y(0.259)]], 0.004), { width: 0.009, height: 0.0014, flat: true }),
          lay("front", [[0.0028, BAND], [0.0028, y(0.095)]], zipRow),
          lay("band", [[0.0028, -deep], [0.0028, 0]], zipRow),
          lay("collar", [[0.0028, 0], [0.0028, zipped]], zipRow),
          lay("collar", marks.slider!, slider),
          lay("band", marks.bandSlider!, slider),
          lay("front", marks.strap!, cord),
          { piece: "back", line: forSide(end, marks.strapBack!), ...cord },
          { piece: `sleeve${end}`, line: marks.sleeveStrap!, ...cord },
          { piece: `sleeve${end}`, line: marks.sleeveStrapBack!, ...cord },
        ];
      }),
    ],
    fabric: { bend: 0.017, thickness: 0.0175, friction: 0.12 },
    follow: jacketFollow("collar"),
    sheet: {
      width: 1.41,
      height: 1.51,
      at: {
        back: [0.345, -0.005],
        frontL: [0.695, -0.005],
        frontR: [1.385, -0.005],
        sleeveL: [0.282, 0.75],
        sleeveR: [0.847, 0.75],
        collarL: [1.135, 0.3],
        collarR: [1.4, 0.45],
        bandB: [0.32, 0.075],
        bandL: [0.65, 0.075],
        bandR: [1.29, 0.075],
      },
    },
  };
}
