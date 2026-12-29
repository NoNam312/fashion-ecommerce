"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { ACESFilmicToneMapping, CanvasTexture, NeutralToneMapping } from "three";
import { useLight, type LightMode } from "@/store/light";
import { jointAt } from "./skeleton";

/**
 * Three-point light: a soft key from the front, a weak fill from the other side and a rim from behind.
 * Every light is plain white in both modes, so neither tints a garment. ACES deepens contrast but shifts
 * colours, so true colour uses the neutral curve. Its exposure is set so an off-white tee facing
 * the camera reads as the colour it was given; check that again if any of its numbers change.
 */
const LOOKS = {
  true: { toneMapping: NeutralToneMapping, exposure: 1.15, room: 0.45, sky: 0.75, key: 2.2, fill: 0.5, rim: 1.8, contact: 0.5, from: [2.4, 4.2, 2.9] },
  studio: { toneMapping: ACESFilmicToneMapping, exposure: 0.72, room: 0.22, sky: 0.1, key: 3.1, fill: 0.22, rim: 4.2, contact: 0.7, from: [3.6, 3.5, 1.9] },
} satisfies Record<LightMode, { from: [number, number, number]; [setting: string]: unknown }>;

/** A round smudge that fades out, for the dark patch where a shoe meets the floor. */
function createSmudge() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const fade = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [stop, strength] of [[0, 1], [0.35, 0.72], [0.65, 0.25], [1, 0]] as const) {
    fade.addColorStop(stop, `rgba(0,0,0,${strength})`);
  }
  context.fillStyle = fade;
  context.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

/** The feet never leave the floor in the idle, so these can stay put. */
function ContactShadows({ strength }: { strength: number }) {
  const smudge = useMemo(() => createSmudge(), []);
  useEffect(() => () => smudge.dispose(), [smudge]);
  return ["foot_l", "foot_r"].map((name) => (
    <mesh key={name} rotation-x={-Math.PI / 2} position={[jointAt(name)[0], 0.002, 0.045]} renderOrder={1}>
      <planeGeometry args={[0.36, 0.5]} />
      <meshBasicMaterial map={smudge} transparent opacity={strength} depthWrite={false} toneMapped={false} />
    </mesh>
  ));
}

export function Lights({ detail }: { detail: number }) {
  const look = LOOKS[useLight((state) => state.light)];
  const get = useThree((state) => state.get);
  useEffect(() => {
    const { gl, scene } = get();
    gl.toneMapping = look.toneMapping;
    gl.toneMappingExposure = look.exposure;
    scene.environmentIntensity = look.room;
  }, [get, look]);

  return (
    <>
      <hemisphereLight args={["#ffffff", "#b9bcc0"]} intensity={look.sky} />
      <directionalLight
        position={look.from}
        intensity={look.key}
        castShadow
        shadow-mapSize={[detail, detail]}
        shadow-camera-left={-1.3}
        shadow-camera-right={1.3}
        shadow-camera-top={1.9}
        shadow-camera-bottom={-1}
        shadow-camera-near={0.5}
        shadow-camera-far={9}
        shadow-normalBias={0.012}
        shadow-radius={5}
      />
      <directionalLight position={[-3, 1.6, 2.6]} intensity={look.fill} />
      <directionalLight position={[-2.4, 2.6, -2.8]} intensity={look.rim} />
      <ContactShadows strength={look.contact} />
    </>
  );
}
