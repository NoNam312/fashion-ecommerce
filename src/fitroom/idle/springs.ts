import {
  BufferAttribute,
  Euler,
  Matrix4,
  MeshDepthMaterial,
  Vector3,
  Vector4,
  type Bone,
  type Material,
  type Object3D,
  type SkinnedMesh,
} from "three";
import { jointAt } from "../skeleton";

/**
 * Layer 5: loose cloth lags behind the body and settles, and the chest swells with each breath.
 *
 * The springs follow points on the skeleton, not the garments, so swapping clothes never restarts them.
 * Each garment stores how loose every vertex is, and the graphics card moves it after normal skinning.
 */

/** Longest step the springs take at once. Keeps them steady when the frame rate drops. */
const STEP = 1 / 120;
/** How quickly cloth picks up a change of speed, so a jolt in the body never shows as a jolt in the cloth. */
const EASE = 12;
const SWELL = 0.006;
const LIFT = 0.003;

type Feel = {
  /** Radians a second: higher settles faster. */
  rate: number;
  /** Below 1 it swings past a little before it settles. */
  damping: number;
  /** How much of the lag to show, and the furthest it may go, in metres (or radians for the twist). */
  gain: number;
  limit: number;
};

const HEM: Feel = { rate: 6, damping: 0.4, gain: 2.2, limit: 0.012 };
const SLEEVE: Feel = { rate: 7, damping: 0.45, gain: 1.6, limit: 0.01 };
const LEG: Feel = { rate: 7, damping: 0.5, gain: 2.4, limit: 0.008 };
const TWIST: Feel = { rate: 5, damping: 0.55, gain: 0.35, limit: 0.03 };
const LUNG: Feel = { rate: 9, damping: 0.8, gain: 1, limit: 1 };

class Spring {
  private at: number | undefined;
  private target: number | undefined;
  private speed = 0;
  private lag = 0;

  /** Moves after the target and returns how far behind it is, eased. */
  step(target: number, { rate, damping }: Feel, dt: number) {
    this.at ??= target;
    const from = this.target ?? target;
    const steps = Math.ceil(dt / STEP);
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      // The target glides across the frame too, which keeps slow and fast screens alike.
      const now = from + ((target - from) * (i + 1)) / steps;
      this.speed += (rate * rate * (now - this.at) - 2 * damping * rate * this.speed) * h;
      this.at += this.speed * h;
      this.lag += (this.at - now - this.lag) * (1 - Math.exp(-EASE * h));
    }
    this.target = target;
    return this.lag;
  }
}

/** A point carried by one or more bones, and the cloth trailing behind it. */
class Trail {
  readonly lag = new Vector3();
  private axes = [new Spring(), new Spring(), new Spring()] as const;
  private carriers: { bone: Bone; local: Vector3 }[];

  constructor(
    bones: ReadonlyMap<string, Bone>,
    names: string[],
    at: Vector3,
    private feel: Feel,
  ) {
    this.carriers = names.map((name) => ({
      bone: bones.get(name)!,
      local: at.clone().sub(new Vector3(...jointAt(name))),
    }));
  }

  step(toCharacter: Matrix4, strength: number, dt: number) {
    const target = new Vector3();
    for (const { bone, local } of this.carriers) {
      target.addScaledVector(local.clone().applyMatrix4(bone.matrixWorld), 1 / this.carriers.length);
    }
    target.applyMatrix4(toCharacter);
    const [x, y, z] = this.axes;
    this.lag.set(x.step(target.x, this.feel, dt), y.step(target.y, this.feel, dt), z.step(target.z, this.feel, dt));
    // Cloth hangs, so it swings sideways far more than it bounces.
    this.lag.y *= 0.35;
    const far = this.lag.length();
    if (far > 0) this.lag.multiplyScalar((strength * soft(far, this.feel)) / far);
  }
}

/** Eases towards the limit instead of stopping dead at it. */
const soft = (value: number, { gain, limit }: Feel) => limit * Math.tanh((value * gain) / limit);

const between = (a: string, b: string, t: number) =>
  new Vector3(...jointAt(a)).lerp(new Vector3(...jointAt(b)), t);

/** What the cloth of one slot reads: how its hem, left limb and right limb trail. */
export type Sway = {
  trail: { value: [hem: Vector3, left: Vector3, right: Vector3] };
  /** x: hem twist, y: breath, z and w: where the chest is, across and front to back. */
  breath: { value: { x: number; y: number; z: number; w: number } };
  /** Rest height of the hem hanging over this garment, which shades the cloth just below it. */
  cover: { value: number };
  /** Hides what a closed outer layer covers. x: how far from the neck still shows (0 shows all), y: the height below which the top shows again, z: 1 draws it as a plain white undershirt. */
  tuck: { value: Vector3 };
  /** The ring an undershirt hangs from, just inside the outer hem. x and y: its middle, z and w: half its width and depth. */
  grip: { value: Vector4 };
};

/** Higher than any garment: nothing hangs over it. */
export const UNCOVERED = 10;

export class Springs {
  readonly top: Sway;
  /** Moves exactly as the top does, so the two layers never cross. */
  readonly outer: Sway;
  readonly bottom: Sway;
  private hem: Trail;
  private limbs: Trail[];
  private twist = new Spring();
  private lung = new Spring();
  private strength: number | undefined;

  constructor(private bones: ReadonlyMap<string, Bone>) {
    this.hem = new Trail(bones, ["hips", "chest"], new Vector3(0, 0.9, 0), HEM);
    const sleeve = (side: string) => new Trail(bones, [`forearm_${side}`], between(`forearm_${side}`, `hand_${side}`, 0.6), SLEEVE);
    const leg = (side: string) => new Trail(bones, [`calf_${side}`], new Vector3(...jointAt(`calf_${side}`)), LEG);
    const [armL, armR, legL, legR] = [sleeve("l"), sleeve("r"), leg("l"), leg("r")];
    this.limbs = [armL, armR, legL, legR];
    const breath = { value: { x: 0, y: 0, z: 0, w: 0 } };
    this.top = { trail: { value: [this.hem.lag, armL.lag, armR.lag] }, breath, cover: { value: UNCOVERED }, tuck: { value: new Vector3() }, grip: { value: new Vector4() } };
    this.outer = { ...this.top, tuck: { value: new Vector3() } };
    this.bottom = { trail: { value: [new Vector3(), legL.lag, legR.lag] }, breath, cover: { value: UNCOVERED }, tuck: { value: new Vector3() }, grip: { value: new Vector4() } };
  }

  /**
   * Call last, once the mixer and gaze have set the pose. `breath` runs from 0 (empty) to 1 (full).
   * `calm` keeps the breathing and lets everything else die away.
   */
  update(character: Object3D, breath: number, dt: number, calm = false) {
    if (dt <= 0) return;
    const goal = calm ? 0 : 1;
    this.strength = goal + ((this.strength ?? goal) - goal) * Math.exp(-dt / 0.25);
    character.updateWorldMatrix(true, true);
    const toCharacter = character.matrixWorld.clone().invert();
    for (const trail of [this.hem, ...this.limbs]) trail.step(toCharacter, this.strength, dt);

    const chest = toCharacter.multiply(this.bones.get("chest")!.matrixWorld);
    const values = this.top.breath.value;
    const turned = this.twist.step(new Euler().setFromRotationMatrix(chest, "YXZ").y, TWIST, dt);
    values.x = this.strength * soft(turned, TWIST);
    values.y = breath;
    values.z = chest.elements[12]!;
    values.w = chest.elements[14]!;
    // The hem rises just after the chest does.
    this.hem.lag.y += LIFT * (breath + this.lung.step(breath, LUNG, dt));
  }
}

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

const SHOULDER = new Vector3(...jointAt("upper_arm_l"));
const ARM = new Vector3(...jointAt("hand_l")).sub(SHOULDER);

/** How loose each vertex is, worked out from the skin weights and rest shape: x hem, y left, z right, w chest. */
function looseness(mesh: SkinnedMesh, slot: string) {
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, BufferAttribute>;
  const names = mesh.skeleton.bones.map(({ name }) => name);
  const follows = (i: number, pattern: RegExp) => {
    let sum = 0;
    for (let c = 0; c < 4; c++) if (pattern.test(names[skinIndex!.getComponent(i, c)]!)) sum += skinWeight!.getComponent(i, c);
    return sum;
  };
  const at = new Vector3();
  const loose = new Float32Array(position!.count * 4);
  let bottom = Infinity;
  const arms = Array.from({ length: position!.count }, (_, i) => {
    const arm = follows(i, /^(upper_arm|forearm|hand)_/);
    if (arm < 0.05) bottom = Math.min(bottom, position!.getY(i));
    return arm;
  });
  const alongArm = () => at.setX(Math.abs(at.x)).sub(SHOULDER).dot(ARM) / ARM.lengthSq();
  let end = 0;
  for (let i = 0; i < position!.count; i++) if (arms[i]! > 0.5) end = Math.max(end, (at.fromBufferAttribute(position!, i), alongArm()));
  // The bare arm shows below a short sleeve and comes through it if the cloth swings far.
  const give = end < 0.7 ? 0.3 : 1;
  for (let i = 0; i < position!.count; i++) {
    at.fromBufferAttribute(position!, i);
    const left = at.x > 0;
    if (slot === "bottom") {
      // Loosest around the knee. Still at the seat, and nearly still where the hem rests on the shoe.
      const free = smooth(0.86, 0.52, at.y) * (0.15 + 0.85 * smooth(0.06, 0.4, at.y));
      loose[i * 4 + 1] = free * follows(i, /^(thigh|calf|foot)_l$/);
      loose[i * 4 + 2] = free * follows(i, /^(thigh|calf|foot)_r$/);
      continue;
    }
    const trunk = 1 - arms[i]!;
    loose[i * 4] = trunk * smooth(1.2, bottom, at.y);
    loose[i * 4 + 3] = trunk * smooth(0.98, 1.24, at.y) * smooth(1.46, 1.34, at.y);
    const along = alongArm();
    // A cuff grips the wrist, so the sleeve swings most just above it.
    loose[i * 4 + (left ? 1 : 2)] = give * arms[i]! * smooth(0.1, 0.6, along) * (1 - 0.65 * smooth(0.8, 1, along));
  }
  // Where the hem sits, for anything that hangs out from under it.
  const [low, high] = [new Vector3(Infinity, 0, Infinity), new Vector3(-Infinity, 0, -Infinity)];
  for (let i = 0; i < position!.count; i++) {
    at.fromBufferAttribute(position!, i);
    if (arms[i]! >= 0.05 || at.y > bottom + 0.03) continue;
    low.min(at);
    high.max(at);
  }
  const ring = new Vector4((low.x + high.x) / 2, (low.z + high.z) / 2, (high.x - low.x) / 2, (high.z - low.z) / 2);
  return { loose: new BufferAttribute(loose, 4), hem: bottom, ring };
}

const DECLARE = /* glsl */ `
attribute vec4 loose;
uniform vec3 swayTrail[3];
uniform vec4 swayBreath;
uniform vec3 swayTuck;
uniform vec4 swayGrip;
varying vec3 vRest;
varying float vTrunk;
`;

/** Below the outer hem an undershirt hangs straight down from the band, however wide the real top is cut. */
const HANG = /* glsl */ `
#include <begin_vertex>
// Some tops sit higher on the shoulders than the hoodie does, so lower them around the collar.
transformed.y -= swayTuck.z * 0.02 * smoothstep(0.055, 0.085, length(position.xz)) * smoothstep(1.35, 1.42, position.y);
if (swayTuck.z > 0.0 && loose.x > 0.5 && position.y < swayTuck.y + 0.03) {
  vec2 at = (transformed.xz - swayGrip.xy) / swayGrip.zw;
  at /= max(length(at), 0.001);
  // Tees are shorter than most tops. It widens over the hips at the sides, and the inside of its turned edge stays inside.
  float down = 0.65 * max(0.0, swayTuck.y - position.y);
  transformed.y = max(position.y, swayTuck.y - down);
  float wide = 0.24 * down * abs(at.x) - (dot(normal.xz, at) < 0.0 ? 0.004 : 0.0);
  transformed.xz = swayGrip.xy + (swayGrip.zw + wide) * at;
}
`;

/** Keep in step with `swayed` below, which the tests use. */
const MOVE = /* glsl */ `
#include <skinning_vertex>
vRest = position;
vTrunk = loose.x;
{
  vec2 out2 = transformed.xz - swayBreath.zw;
  vec2 dir = out2 / max(length(out2), 0.001);
  transformed += loose.x * (swayTrail[0] + swayBreath.x * vec3(out2.y, 0.0, -out2.x));
  transformed += loose.y * swayTrail[1] + loose.z * swayTrail[2];
  transformed.xz += loose.w * swayBreath.y * ${SWELL} * (0.65 + 0.35 * dir.y) * dir;
}
`;

/** Darkens the last few centimetres under an overlapping hem, which a shadow map is too coarse to catch. */
const SHADE = /* glsl */ `
#include <aomap_fragment>
{
  float under = mix(1.0, 0.3, pow(smoothstep(swayCover - 0.085, swayCover + 0.01, vRest.y), 1.4));
  reflectedLight.directDiffuse *= under;
  reflectedLight.indirectDiffuse *= under;
}
`;

/** The neck is where the collar of anything worn underneath shows. */
const TUCK = /* glsl */ `
#include <clipping_planes_fragment>
if (swayTuck.x > 0.0 && (vRest.y > swayTuck.y || vTrunk < 0.5) && distance(vRest, vec3(0.0, 1.5, 0.01)) > swayTuck.x) discard;
`;

/** Under a hoodie, the collar and hem that peek out belong to a white tee. */
const WHITEN = /* glsl */ `
#include <map_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82), swayTuck.z);
`;

/** The same movement as the shader, for checking on the processor. `point` is already skinned. */
export function swayed(point: Vector3, loose: BufferAttribute, i: number, { trail, breath }: Sway): Vector3 {
  const [hem, left, right] = trail.value;
  const { x: twist, y: full, z: cx, w: cz } = breath.value;
  const [dx, dz] = [point.x - cx, point.z - cz];
  const size = Math.max(Math.hypot(dx, dz), 0.001);
  const swell = loose.getW(i) * full * SWELL * (0.65 + (0.35 * dz) / size);
  const free = loose.getX(i);
  point.addScaledVector(hem, free).addScaledVector(left, loose.getY(i)).addScaledVector(right, loose.getZ(i));
  point.x += free * twist * dz + (swell * dx) / size;
  point.z += -free * twist * dx + (swell * dz) / size;
  return point;
}

/** Lets a garment that is already on the avatar's skeleton move with the springs. Returns the height of its hem and the ring it makes. */
export function loosen(mesh: SkinnedMesh, slot: string, sway: Sway): { hem: number; ring: Vector4 } {
  const { loose, hem, ring } = looseness(mesh, slot);
  mesh.geometry.setAttribute("loose", loose);
  const patch = (material: Material) => {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.swayTrail = sway.trail;
      shader.uniforms.swayBreath = sway.breath;
      shader.vertexShader = DECLARE + shader.vertexShader.replace("#include <begin_vertex>", HANG).replace("#include <skinning_vertex>", MOVE);
      shader.uniforms.swayCover = sway.cover;
      shader.uniforms.swayTuck = sway.tuck;
      shader.uniforms.swayGrip = sway.grip;
      // The depth material has no shading to darken, so there only the tuck applies.
      shader.fragmentShader =
        "uniform float swayCover;\nuniform vec3 swayTuck;\nvarying vec3 vRest;\nvarying float vTrunk;\n" +
        shader.fragmentShader.replace("#include <clipping_planes_fragment>", TUCK).replace("#include <map_fragment>", WHITEN).replace("#include <aomap_fragment>", SHADE);
    };
    material.customProgramCacheKey = () => "sway";
  };
  [mesh.material].flat().forEach(patch);
  // Shadows use their own material, which has to move the same way.
  mesh.customDepthMaterial = new MeshDepthMaterial();
  patch(mesh.customDepthMaterial);
  return { hem, ring };
}
