"use client";

import { useEffect, useMemo } from "react";
import { ShadowMaterial } from "three";
import type { Arrival } from "./arrival";
import { WALL_Z } from "./Lights";

/** Which shadow the room shows. The key light's is only for folds in the clothes. */
const WALL_LIGHT = 1;

/**
 * Draws the wall light's shadow, sharp at the shoes and softer the further it falls, and a pool of its light
 * around it. On the white page the light is invisible, but it lifts the black of the lettering, and the shadow
 * takes it away again. That puts the name in the same light as the character.
 */
function createRoomMaterial(arrival: Arrival) {
  const material = new ShadowMaterial({ depthWrite: false });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.arrived = arrival.shadow;
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying vec3 vRoom;\nvoid main() {")
      .replace("#include <project_vertex>", "#include <project_vertex>\n\tvRoom = (modelMatrix * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        /* glsl */ `
        varying vec3 vRoom;
        uniform float arrived;
        vec4 room() {
          vec3 at = vDirectionalShadowCoord[${WALL_LIGHT}].xyz / vDirectionalShadowCoord[${WALL_LIGHT}].w;
          float away = clamp(vRoom.z / ${WALL_Z.toFixed(2)}, 0.0, 1.0);
          float spread = mix(0.004, 0.019, away);
          float turn = interleavedGradientNoise(gl_FragCoord.xy) * PI2;
          float lit = 0.0;
          for (int i = 0; i < 24; i++) {
            lit += textureLod(directionalShadowMap[${WALL_LIGHT}], vec3(at.xy + vogelDiskSample(i, 24, turn) * spread, at.z), 0.0);
          }
          lit /= 24.0;
          float shade = (1.0 - lit) * mix(0.24, 0.14, away) * smoothstep(0.0, 0.25, arrived);
          vec3 off = (vRoom - vec3(-0.95, 0.9, ${WALL_Z.toFixed(2)})) / vec3(1.75, 1.6, 1.9);
          float light = lit * 0.28 * smoothstep(1.0, 0.1, length(off)) * arrived;
          float alpha = shade + light;
          return vec4(vec3(light / max(alpha, 0.0001)), alpha);
        }
        void main() {`,
      )
      .replace("vec4( color, opacity * ( 1.0 - getShadowMask() ) )", "room()")
      // These are already screen colours, and white must stay white.
      .replace("#include <tonemapping_fragment>", "")
      .replace("#include <colorspace_fragment>", "");
  };
  return material;
}

/** A white floor and wall, seen only by their light and shadow. Just big enough, as every pixel costs 24 samples. */
export function Room({ arrival }: { arrival: Arrival }) {
  const material = useMemo(() => createRoomMaterial(arrival), [arrival]);
  useEffect(() => () => material.dispose(), [material]);
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[-0.95, 0, WALL_Z / 2 + 0.3]} material={material} receiveShadow>
        <planeGeometry args={[3.5, 0.6 - WALL_Z]} />
      </mesh>
      <mesh position={[-0.95, 1.25, WALL_Z]} material={material} receiveShadow>
        <planeGeometry args={[3.5, 2.5]} />
      </mesh>
    </>
  );
}
