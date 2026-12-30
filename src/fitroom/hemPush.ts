import { Vector3, type Bone, type Material, type Object3D, type SkinnedMesh } from "three";
import { jointAt } from "./skeleton";

/**
 * A long top hangs over the thighs, so a leg that swings forwards carries the front of the hem along, and one that
 * swings back takes the back of it. Without this the trousers come through the hem in a walk.
 */

const HIP = jointAt("thigh_l")[1];
/** x and y: how far the left and right thigh go forwards for each metre down from the hip. */
export type Push = { value: { x: number; y: number } };

const DOWN = new Vector3(0, -1, 0);
export function readPush(push: Push, bones: ReadonlyMap<string, Bone>) {
  push.value.x = DOWN.clone().applyQuaternion(bones.get("thigh_l")!.quaternion).z;
  push.value.y = DOWN.clone().applyQuaternion(bones.get("thigh_r")!.quaternion).z;
}

/** Keep in step with `pushed` below, which the tests use. */
const MOVE = /* glsl */ `
vTrunk = loose.x;
{
  float left = smoothstep(-0.1, 0.1, position.x);
  float front = smoothstep(-0.02, 0.05, position.z);
  float ahead = mix(max(hemPush.y, 0.0), max(hemPush.x, 0.0), left);
  float behind = mix(min(hemPush.y, 0.0), min(hemPush.x, 0.0), left);
  transformed.z += loose.x * max(0.0, ${(HIP + 0.04).toFixed(3)} - position.y) * mix(behind, ahead, front);
}
`;

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** The same movement as the shader, for checking on the processor. `point` is already skinned. */
export function pushed(point: Vector3, rest: Vector3, free: number, { value }: Push) {
  const left = smooth(-0.1, 0.1, rest.x);
  const front = smooth(-0.02, 0.05, rest.z);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const ahead = mix(Math.max(value.y, 0), Math.max(value.x, 0), left);
  const behind = mix(Math.min(value.y, 0), Math.min(value.x, 0), left);
  point.z += free * Math.max(0, HIP + 0.04 - rest.y) * mix(behind, ahead, front);
  return point;
}

/** Adds the push to a garment that already moves with the springs. Trousers have no loose hem, so it
 * does nothing to them, but sharing one shader means there is less to prepare while the page loads. */
export function pushHem(model: Object3D, push: Push) {
  model.traverse((object) => {
    const mesh = object as SkinnedMesh;
    // Shoes have no loose cloth.
    if (!mesh.isSkinnedMesh || !mesh.geometry.hasAttribute("loose")) return;
    for (const material of [mesh.material, mesh.customDepthMaterial ?? []].flat() as Material[]) {
      const sway = material.onBeforeCompile;
      material.onBeforeCompile = (shader, renderer) => {
        sway.call(material, shader, renderer);
        shader.uniforms.hemPush = push;
        shader.vertexShader = `uniform vec2 hemPush;\n${shader.vertexShader.replace("vTrunk = loose.x;", MOVE)}`;
      };
      material.customProgramCacheKey = () => "sway-push";
    }
  });
}
