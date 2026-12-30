// Writes the test garments used to check swapping. They are not products.
// Run with `pnpm models:test` after changing the skeleton, the idle's first pose or these shapes.
import { mkdir, writeFile } from "node:fs/promises";
import { DoubleSide, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, Vector3, type BufferGeometry } from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BONE_NAMES, createBones, jointAt, mirrorName } from "../src/fitroom/skeleton.ts";
import { optimise } from "./models/optimise.ts";
import {
  Tube,
  buildPanel,
  creaseLift,
  drape,
  ease,
  mix,
  type Crease,
  type Edge,
  type Ring,
  type Side,
  type Weights,
} from "./cloth.ts";

const OUT = "public/models/test";
/** Real exporters reorder bones, so these files do too. Loading must match bones by name. */
const boneOrder = BONE_NAMES.toReversed();
const SIDES: Side[] = [1, -1];
const sided = (bone: string, side: Side) => (side === 1 ? bone : mirrorName(bone));

const shoulder = new Vector3(...jointAt("upper_arm_l"));
const armDirection = new Vector3(...jointAt("hand_l")).sub(shoulder).normalize();
const alongArm = (name: string) => new Vector3(...jointAt(name)).sub(shoulder).dot(armDirection);
const ELBOW = alongArm("forearm_l");
const WRIST = alongArm("hand_l");
/** Below this distance down the arm the sleeve is separate from the body of the garment. */
const ARMPIT = 0.13;

/** Chain of bones up the trunk. Collars stay with the chest, so they don't twist when the head turns. */
function trunk(t: number): Weights {
  const spine = ease(1.02, 1.14, t);
  const chest = ease(1.17, 1.31, t);
  return { hips: 1 - spine, spine: spine * (1 - chest), chest: spine * chest };
}

function arm(t: number): Weights {
  const forearm = ease(ELBOW - 0.05, ELBOW + 0.05, t);
  const hand = ease(WRIST, WRIST + 0.05, t) * 0.8;
  return { upper_arm_l: 1 - forearm, forearm_l: forearm * (1 - hand), hand_l: forearm * hand };
}

function scaled(weights: Weights, by: number, side: Side = 1): Weights {
  return Object.fromEntries(Object.entries(weights).map(([bone, weight]) => [sided(bone, side), weight * by]));
}

function add(...all: Weights[]): Weights {
  const total: Weights = {};
  for (const weights of all) for (const [bone, weight] of Object.entries(weights)) total[bone] = (total[bone] ?? 0) + weight;
  return total;
}

type Top = {
  body: Ring[];
  sleeve: Ring[];
  hem: Edge;
  cuff: Edge;
  collar: Edge;
  bodyFolds: Crease[];
  /** How deep the hanging folds are at each height. */
  hang: (t: number) => number;
  sleeveFolds: (t: number, angle: number, side: Side) => number;
  sleeveCreases: Crease[];
  seed: number;
};

/** The same crease on the character's other side. */
const bothSides = (creases: Crease[]): Crease[] => [
  ...creases,
  ...creases.map((c) => ({
    ...c,
    // Not a perfect mirror: real cloth never is.
    from: [Math.PI - c.from[0] + 0.07, c.from[1] - 0.012] as [number, number],
    to: [Math.PI - c.to[0] - 0.05, c.to[1] + 0.009] as [number, number],
    depth: c.depth * 0.85,
  })),
];

function buildTop(top: Top): BufferGeometry[] {
  const body = new Tube({
    origin: new Vector3(),
    direction: new Vector3(0, 1, 0),
    rings: top.body,
    follow: trunk,
    square: 2.25,
  });
  const sleeves = SIDES.map(
    (side) => new Tube({ origin: shoulder, direction: armDirection, rings: top.sleeve, follow: arm, side }),
  );

  /** How much a point near the shoulder follows the arm. Both panels use this, so the seam stays shut. */
  const armShare = (t: number, angle: number) =>
    ease(-0.05, 0.08 + 0.12 * Math.max(0, -Math.cos(angle)), t);

  const panels = [
    buildPanel(
      {
        tube: body,
        sides: 64,
        spacing: 0.0135,
        start: top.hem,
        end: top.collar,
        folds: (t, angle) => {
          const settle = 1 - ease(1.42, 1.46, t);
          return settle * (creaseLift(top.bodyFolds, body, t, angle) + top.hang(t) * drape(angle, top.seed));
        },
        // Crew neck: lower at the front than at the back.
        shift: (t, angle) => -0.02 * ease(1.42, 1.5, t) * (0.5 + 0.5 * Math.sin(angle)) ** 1.5,
        joins: sleeves.map((to) => ({ to, blend: 0.03, upTo: (t) => ease(1.24, 1.3, t) })),
        weights: (point, t) => {
          const parts = sleeves.map((sleeve) => {
            const at = sleeve.locate(point);
            const near = (1 - ease(0, 0.05, at.distance)) * (1 - ease(0.1, 0.2, at.t));
            return { side: sleeve.side, share: near * armShare(at.t, at.angle) };
          });
          const share = Math.max(...parts.map((part) => part.share));
          return add(scaled(trunk(t), 1 - share), ...parts.map((p) => ({ [sided("upper_arm_l", p.side)]: p.share })));
        },
        buried: (point) =>
          sleeves.some((sleeve) => {
            const at = sleeve.locate(point);
            return at.distance < -0.01 && at.t > 0 && at.t < ARMPIT - 0.035;
          }),
      },
      boneOrder,
    ),
    ...sleeves.map((sleeve) =>
      buildPanel(
        {
          tube: sleeve,
          sides: 36,
          spacing: 0.0125,
          end: top.cuff,
          seam: 0.105,
          folds: (t, angle) =>
            ease(0.03, 0.12, t) *
            (creaseLift(top.sleeveCreases, sleeve, t, angle) + top.sleeveFolds(t, angle, sleeve.side)),
          joins: [{ to: body, blend: 0.03, upTo: (t) => 1 - ease(ARMPIT - 0.03, ARMPIT + 0.02, t) }],
          // Below the armpit the sleeve rests against the body of the garment instead of passing through it.
          settle: (point, t, angle) => {
            const loose = ease(ARMPIT - 0.03, ARMPIT + 0.02, t);
            // Measured from the plain sleeve, so both faces of a hem move together.
            const probe = sleeve.point(t, angle, 0.003);
            const start = probe.x;
            for (let step = 0; step < 4 && loose > 0; step++) {
              const at = body.locate(probe);
              probe.x += sleeve.side * Math.max(0, 0.009 + top.hang(at.t) - at.distance);
            }
            point.x += (probe.x - start) * loose;
            return point;
          },
          weights: (point, t, angle) => {
            const share = armShare(t, angle);
            return add(scaled(arm(t), share, sleeve.side), scaled(trunk(body.locate(point).t), 1 - share));
          },
          buried: (point, t) => t < ARMPIT - 0.035 && body.locate(point).distance < -0.01,
        },
        boneOrder,
      ),
    ),
  ];
  return panels;
}

const hipJoint = new Vector3(0, 0.96, 0);
const KNEE = 0.46;

function legs(t: number): Weights {
  const calf = ease(KNEE - 0.06, KNEE + 0.06, t);
  return { thigh_l: 1 - calf, calf_l: calf };
}

type Bottom = {
  leg: Ring[];
  hem: Edge;
  creases: Crease[];
  folds: (t: number, angle: number, side: Side) => number;
};

function buildBottom(bottom: Bottom): BufferGeometry[] {
  const seat = new Tube({
    origin: new Vector3(),
    direction: new Vector3(0, 1, 0),
    follow: trunk,
    square: 2.3,
    rings: [
      [0.822, 0.004, 0.004],
      [0.832, 0.06, 0.05],
      [0.855, 0.135, 0.092],
      [0.9, 0.178, 0.122],
      [0.96, 0.183, 0.124],
      [1.02, 0.171, 0.115],
      [1.07, 0.158, 0.106],
      [1.085, 0.157, 0.105],
    ],
  });
  const tubes = SIDES.map(
    (side) =>
      new Tube({
        origin: hipJoint,
        direction: new Vector3(0, -1, 0),
        rings: bottom.leg,
        follow: legs,
        side,
        square: 2.15,
      }),
  );
  /** Same rule for seat and legs, so the join never opens. */
  const pelvisShare = (point: Vector3) => {
    const nearCrotch = ease(0.68, 0.8, point.y);
    return 1 - ease(0.8, 0.95, 1.75 - point.y) * mix(1, ease(0, 0.05, Math.abs(point.x)), nearCrotch);
  };
  const weights = (point: Vector3, t: number, side: Side) => {
    const pelvis = pelvisShare(point);
    return add(scaled(trunk(point.y), pelvis), scaled(legs(t), 1 - pelvis, side));
  };

  return [
    buildPanel(
      {
        tube: seat,
        sides: 52,
        spacing: 0.0135,
        end: { band: 0.03, raise: 0.0025, thickness: 0.004 },
        folds: () => 0,
        joins: tubes.map((to) => ({ to, blend: 0.045 })),
        weights: (point) => weights(point, 0.96 - point.y, point.x >= 0 ? 1 : -1),
        buried: (point) => tubes.some((leg) => leg.locate(point).distance < -0.014),
      },
      boneOrder,
    ),
    ...tubes.map((tube) =>
      buildPanel(
        {
          tube,
          sides: 44,
          spacing: 0.0145,
          end: bottom.hem,
          folds: (t, angle) =>
            ease(0.075, 0.15, t) * (creaseLift(bottom.creases, tube, t, angle) + bottom.folds(t, angle, tube.side)),
          joins: [{ to: seat, blend: 0.045, upTo: (t) => 1 - ease(0.14, 0.24, t) }],
          // Each leg stays on its own side, so the thighs press together instead of crossing.
          settle: (point, t) => {
            const middle = (tubes[0]!.centre(t).x + tubes[1]!.centre(t).x) / 2;
            const own = (point.x - middle) * tube.side;
            const pressed = own > 0.012 ? own : 0.002 + 0.01 * Math.exp((own - 0.012) / 0.01);
            // Only the thighs touch. Lower down the legs hang freely.
            point.x = middle + tube.side * mix(pressed, own, ease(0.3, 0.5, t));
            return point;
          },
          weights: (point, t) => weights(point, t, tube.side),
          buried: (point, t) => t < 0.12 && seat.locate(point).distance < -0.014,
        },
        boneOrder,
      ),
    ),
  ];
}

const FRONT = Math.PI / 2;
const BACK = -Math.PI / 2;
const LEFT = Math.PI;

const GARMENTS: Record<string, { colour: string; build: () => BufferGeometry[] }> = {
  "test-tee": {
    colour: "#e8e6e0",
    build: () =>
      buildTop({
        seed: 1.1,
        body: [
          [0.892, 0.212, 0.158],
          [0.95, 0.208, 0.153],
          [1.05, 0.201, 0.146],
          [1.15, 0.196, 0.141],
          [1.25, 0.195, 0.138],
          [1.33, 0.197, 0.133],
          [1.39, 0.197, 0.122],
          [1.435, 0.184, 0.103],
          [1.472, 0.13, 0.084],
          [1.494, 0.09, 0.074],
          [1.512, 0.074, 0.066],
        ],
        sleeve: [
          [-0.045, 0.006, 0.01],
          [-0.038, 0.026, 0.036],
          [-0.012, 0.046, 0.062],
          [0.05, 0.06, 0.073],
          [0.14, 0.067, 0.077],
          [0.25, 0.071, 0.08],
          [0.335, 0.073, 0.082],
        ],
        hem: { band: 0.02, raise: 0.0014, thickness: 0.004 },
        cuff: { band: 0.018, raise: 0.0014, thickness: 0.004 },
        collar: { band: 0.017, raise: 0.0032, thickness: 0.0045 },
        hang: (t) => 0.012 * (1 - ease(0.89, 1.3, t)) ** 1.2,
        bodyFolds: bothSides([
          // Pulled from the armpit towards the middle of the chest and down the side.
          { from: [LEFT - 0.25, 1.35], to: [LEFT - 1.05, 1.26], width: 0.018, depth: 0.0075 },
          { from: [LEFT - 0.2, 1.31], to: [LEFT - 0.85, 1.17], width: 0.020, depth: 0.0085 },
          { from: [LEFT - 0.1, 1.27], to: [LEFT - 0.5, 1.08], width: 0.021, depth: 0.008 },
          { from: [LEFT + 0.25, 1.35], to: [LEFT + 1.1, 1.24], width: 0.020, depth: 0.0075 },
          { from: [LEFT + 0.15, 1.29], to: [LEFT + 0.75, 1.12], width: 0.021, depth: 0.0085 },
          // Slack gathering at the waist.
          { from: [LEFT - 0.05, 1.08], to: [LEFT - 0.95, 1.035], width: 0.021, depth: 0.007 },
          { from: [LEFT + 0.2, 1.05], to: [LEFT + 1.25, 1.09], width: 0.022, depth: 0.008 },
        ]),
        sleeveCreases: [
          { from: [0.2, 0.0], to: [0.75, 0.2], width: 0.016, depth: 0.005 },
          { from: [FRONT + 1.2, 0.12], to: [FRONT - 0.5, 0.2], width: 0.014, depth: 0.006 },
          { from: [FRONT + 1.3, 0.17], to: [FRONT - 0.2, 0.26], width: 0.014, depth: 0.006 },
          { from: [BACK - 1.2, 0.13], to: [BACK + 0.4, 0.23], width: 0.015, depth: 0.006 },
        ],
        sleeveFolds: (t, angle, side) => 0.005 * ease(0.1, 0.33, t) * drape(angle, 2.1 + side),
      }),
  },
  "test-shorts": {
    colour: "#c6ff3d",
    build: () =>
      buildBottom({
        leg: [
          [0.0, 0.03, 0.05, 0.1],
          // Slim enough at the hip to sit under any top.
          [0.02, 0.064, 0.074, 0.095],
          [0.08, 0.078, 0.086, 0.092],
          [0.2, 0.08, 0.086, 0.095],
          [0.36, 0.096, 0.11, 0.105],
          [0.51, 0.106, 0.127, 0.118],
        ],
        hem: { band: 0.03, raise: 0.0016, thickness: 0.0045 },
        creases: [
          { from: [2.5, 0.12], to: [0.75, 0.055], width: 0.017, depth: 0.007 },
          { from: [2.45, 0.16], to: [0.6, 0.12], width: 0.018, depth: 0.0075 },
          { from: [-2.6, 0.17], to: [-0.6, 0.135], width: 0.022, depth: 0.008 },
          { from: [2.1, 0.17], to: [1.8, 0.42], width: 0.024, depth: 0.007 },
          { from: [0.7, 0.14], to: [0.95, 0.4], width: 0.025, depth: 0.006 },
        ],
        folds: (t, angle, side) => 0.0085 * ease(0.16, 0.5, t) * drape(angle, 1.7 + side),
      }),
  },
};

// GLTFExporter was written for browsers and expects this.
globalThis.FileReader ??= class {
  result: ArrayBuffer | null = null;
  onloadend: (() => void) | null = null;
  readAsArrayBuffer(blob: Blob) {
    void blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
} as unknown as typeof FileReader;

await mkdir(OUT, { recursive: true });
for (const [slug, { colour, build }] of Object.entries(GARMENTS)) {
  const material = new MeshStandardMaterial({ name: "cloth", color: colour, roughness: 0.85, metalness: 0, side: DoubleSide });
  const mesh = new SkinnedMesh(mergeGeometries(build()), material);
  mesh.name = slug;

  const bones = createBones();
  const scene = new Group();
  scene.name = slug;
  scene.add(bones.get("root")!, mesh);
  scene.updateMatrixWorld(true);
  mesh.bind(new Skeleton(boneOrder.map((name) => bones.get(name)!)));

  const glb = await optimise(new Uint8Array((await new GLTFExporter().parseAsync(scene, { binary: true })) as ArrayBuffer));
  await writeFile(`${OUT}/${slug}.glb`, glb);
  const bad = [...mesh.geometry.getAttribute("position").array].filter((value) => !Number.isFinite(value)).length;
  console.log(`${slug}: ${mesh.geometry.index!.count / 3} triangles, ${Math.round(glb.byteLength / 1024)} KB${bad ? `, ${bad} BAD VALUES` : ""}`);
}
