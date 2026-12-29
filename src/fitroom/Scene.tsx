"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { NeutralToneMapping } from "three";
import { Avatar } from "./Avatar";

type Props = {
  onReady: () => void;
  onLost: () => void;
};

/** Reports once the first frame has been drawn, so the still image can hand over. */
function FirstFrame({ onReady }: Pick<Props, "onReady">) {
  const done = useRef(false);
  useFrame(() => {
    if (done.current) return;
    done.current = true;
    requestAnimationFrame(onReady);
  });
  return null;
}

/** Plain white light, so colours read true. */
function NeutralLights() {
  return (
    <>
      <hemisphereLight args={["#ffffff", "#b9bcc0", 1.3]} />
      <directionalLight
        position={[1.4, 4.4, 2.6]}
        intensity={2.1}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-1.5}
        shadow-camera-right={1.5}
        shadow-camera-top={2.2}
        shadow-camera-bottom={-1}
        shadow-camera-near={0.5}
        shadow-camera-far={9}
        shadow-normalBias={0.02}
        shadow-radius={5}
      />
      <directionalLight position={[-2.5, 2.2, -2.5]} intensity={1.6} />
    </>
  );
}

export default function Scene({ onReady, onLost }: Props) {
  const maxPixelRatio = window.matchMedia("(pointer: coarse)").matches ? 1.5 : 2;

  return (
    <Canvas
      // Nothing moves yet, so draw only when needed. Part 3 switches this to a running loop.
      frameloop="demand"
      dpr={[1, maxPixelRatio]}
      shadows="percentage"
      gl={{ alpha: true, antialias: true, toneMapping: NeutralToneMapping }}
      camera={{ fov: 28, near: 0.1, far: 20, position: [0, 1.05, 4.35] }}
      onCreated={({ camera, gl, invalidate }) => {
        camera.lookAt(0, 0.88, 0);
        gl.domElement.addEventListener("webglcontextlost", onLost);
        gl.domElement.addEventListener("webglcontextrestored", () => {
          invalidate();
          onReady();
        });
      }}
    >
      <NeutralLights />
      <Avatar />
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[8, 8]} />
        <shadowMaterial opacity={0.22} />
      </mesh>
      <FirstFrame onReady={onReady} />
    </Canvas>
  );
}
