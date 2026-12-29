// Measurements of the figure the clothes are fitted to, in its standing pose.
import { Vector3 } from "three";
import { jointAt, mirrorName } from "../../src/fitroom/skeleton.ts";
import { Tube, ease, mix, type Ring, type Weights } from "../cloth.ts";

export { ease, mix, type Weights };

const shoulder = new Vector3(...jointAt("upper_arm_l"));
const armDirection = new Vector3(...jointAt("hand_l")).sub(shoulder).normalize();
const along = (name: string) => new Vector3(...jointAt(name)).sub(shoulder).dot(armDirection);
export const ELBOW = along("forearm_l");
export const WRIST = along("hand_l");
/** Distance below 0.96 m. */
export const KNEE = 0.46;

export const trunkTube = (rings: Ring[]) =>
  new Tube({
    origin: new Vector3(),
    direction: new Vector3(0, 1, 0),
    rings,
    square: 2.2,
    follow: (t) => {
      const spine = ease(1.02, 1.14, t);
      const chest = ease(1.17, 1.31, t);
      return { hips: 1 - spine, spine: spine * (1 - chest), chest: spine * chest };
    },
  });

const plain: Ring[] = [
  [-0.12, 0.05, 0.05],
  [0.75, 0.05, 0.05],
];
const cache = new Map<number, Tube>();
export function armTube(side: 1 | -1, rings: Ring[]) {
  const make = (r: Ring[]) =>
    new Tube({
      origin: shoulder,
      direction: armDirection,
      rings: r,
      side,
      follow: (t) => {
        const forearm = ease(ELBOW - 0.05, ELBOW + 0.05, t);
        return { upper_arm_l: 1 - forearm, forearm_l: forearm };
      },
    });
  if (rings.length > 0) return make(rings);
  if (!cache.has(side)) cache.set(side, make(plain));
  return cache.get(side)!;
}
export { mirrorName };
