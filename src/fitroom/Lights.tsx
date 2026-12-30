"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { ACESFilmicToneMapping, CanvasTexture, NeutralToneMapping, Object3D, type DirectionalLight, type Group, type MeshBasicMaterial } from "three";
import { useLight, type LightMode } from "@/store/light";
import type { Arrival } from "./arrival";
import { jointAt } from "./skeleton";
import type { Turn } from "./turn";

/**
 * Three-point light: a soft key from the front, a weak fill from the other side and a rim from behind.
 * Every light is plain white in both modes, so neither tints a garment. ACES deepens contrast but shifts
 * colours, so true colour uses the neutral curve. Its exposure is set so an off-white tee facing
 * the camera reads as the colour it was given; check that again if any of its numbers change.
 * Only studio has the white room's own light: a brighter floor, and `wrap` along the edge the rim misses.
 */
const LOOKS = {
  true: { toneMapping: NeutralToneMapping, exposure: 1.15, room: 0.45, sky: 0.75, key: 2.2, fill: 0.5, rim: 1.8, wrap: 0, floor: "#b9bcc0", contact: 0.5, from: [2.4, 4.2, 2.9] },
  studio: { toneMapping: ACESFilmicToneMapping, exposure: 0.72, room: 0.22, sky: 0.32, key: 3.1, fill: 0.3, rim: 4.2, wrap: 3.2, floor: "#ffffff", contact: 0.7, from: [3.6, 3.5, 1.9] },
} satisfies Record<LightMode, { from: [number, number, number]; [setting: string]: unknown }>;

/** How far behind the figure the white wall stands. */
export const WALL_Z = -1.3;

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

/** A tight dark patch under each shoe, which follows it and lightens as it lifts, and a wide faint one around both. */
function ContactShadows({ strength, arrival, turn }: { strength: number; arrival: Arrival; turn: Turn }) {
  const smudge = useMemo(() => createSmudge(), []);
  useEffect(() => () => smudge.dispose(), [smudge]);
  const shoes = useRef<(Group | null)[]>([]);
  const patches = useRef<(MeshBasicMaterial | null)[]>([]);
  useFrame(() => {
    turn.feet.forEach((standing, i) => {
      const { side } = standing;
      const step = arrival.walk?.foot(side, arrival.time);
      const { lift } = step ?? standing;
      const angle = step?.angle ?? arrival.turn + standing.angle;
      const shoe = shoes.current[i];
      if (shoe) {
        shoe.rotation.y = angle;
        // The patch sits beside the middle of its group, where the foot is when it stands.
        const beside = jointAt(`foot_${side}`)[0];
        if (step) shoe.position.set(step.x - arrival.x - beside * Math.cos(angle), 0, step.z - arrival.z + beside * Math.sin(angle));
        else shoe.position.set(0, 0, 0);
      }
      if (patches.current[i]) patches.current[i].opacity = strength * Math.max(0.25, 1 - lift * 50);
    });
  });
  const patch = { map: smudge, transparent: true, depthWrite: false, toneMapped: false };
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.002, 0.045]} renderOrder={1}>
        <planeGeometry args={[1.25, 0.95]} />
        <meshBasicMaterial {...patch} opacity={strength * 0.3} />
      </mesh>
      {turn.feet.map(({ side }, i) => (
        <group key={side} ref={(group) => void (shoes.current[i] = group)}>
          <mesh rotation-x={-Math.PI / 2} position={[jointAt(`foot_${side}`)[0], 0.002, 0.045]} renderOrder={1}>
            <planeGeometry args={[0.32, 0.46]} />
            <meshBasicMaterial ref={(material) => void (patches.current[i] = material)} {...patch} opacity={strength} />
          </mesh>
        </group>
      ))}
    </>
  );
}

/** Where the wall light ends up. It starts straight in front, which hides the shadow behind the character. */
const WALL_LIGHT_X = 2.5;

export function Lights({ detail, arrival, turn }: { detail: number; arrival: Arrival; turn: Turn }) {
  const look = LOOKS[useLight((state) => state.light)];
  const get = useThree((state) => state.get);
  useEffect(() => {
    const { gl, scene } = get();
    gl.toneMapping = look.toneMapping;
    gl.toneMappingExposure = look.exposure;
    scene.environmentIntensity = look.room;
  }, [get, look]);

  // Everything here moves with the character during its entrance, so the lights must aim at something that does too.
  const [target] = useState(() => new Object3D());
  const wall = useRef<DirectionalLight>(null);
  useFrame(() => {
    if (wall.current) wall.current.position.x = WALL_LIGHT_X * arrival.shadow.value;
  });

  return (
    <>
      <primitive object={target} />
      <hemisphereLight color="#ffffff" groundColor={look.floor} intensity={look.sky} />
      <directionalLight
        target={target}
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
      {/* Lights nothing (intensity 0): it only gives Room.tsx the figure's shadow for the wall. */}
      <directionalLight
        ref={wall}
        target={target}
        position={[0, 0.75, 3]}
        intensity={0}
        castShadow
        shadow-mapSize={[512, 512]}
        shadow-camera-left={-1.3}
        shadow-camera-right={1.3}
        shadow-camera-top={2.1}
        shadow-camera-bottom={-0.5}
        shadow-camera-near={0.5}
        shadow-camera-far={9}
      />
      <directionalLight target={target} position={[-3, 1.6, 2.6]} intensity={look.fill} />
      <directionalLight target={target} position={[-2.4, 2.6, -2.8]} intensity={look.rim} />
      <directionalLight target={target} position={[3, 1.4, -2]} intensity={look.wrap} />
      <ContactShadows strength={look.contact} arrival={arrival} turn={turn} />
    </>
  );
}
