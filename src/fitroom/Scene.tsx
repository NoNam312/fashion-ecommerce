"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Garment } from "@/lib/garments";
import { Avatar } from "./Avatar";
import { DEFAULT_FINISH, isFinish } from "./helmet";
import { Lights } from "./Lights";
import { useOnScreen, useReducedMotion } from "./hooks";

type Props = {
  garments: readonly Garment[];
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

/** Leaving "never" does not restart the loop by itself, so ask for a frame. */
function Resume({ running }: { running: boolean }) {
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    if (running) invalidate();
  }, [running, invalidate]);
  return null;
}

export default function Scene({ garments, onReady, onLost }: Props) {
  const maxPixelRatio = window.matchMedia("(pointer: coarse)").matches ? 1.5 : 2;

  const frame = useRef<HTMLDivElement>(null);
  const running = useOnScreen(frame);
  const reducedMotion = useReducedMotion();
  // The still image stays up until the first outfit is on.
  const [dressed, setDressed] = useState(false);
  const onDressed = useCallback(() => setDressed(true), []);
  // Phase 1 adds the picker. Until then `?helmet=chrome` or `?helmet=pearl` shows the other finishes.
  const wanted = new URLSearchParams(window.location.search).get("helmet");
  const finish = isFinish(wanted) ? wanted : DEFAULT_FINISH;

  return (
    <div ref={frame} className="size-full">
      <Canvas
        frameloop={running ? "always" : "never"}
        dpr={[1, maxPixelRatio]}
        shadows="percentage"
        gl={{ alpha: true, antialias: true }}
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
        <Lights detail={maxPixelRatio === 2 ? 2048 : 1024} />
        <Avatar reducedMotion={reducedMotion} finish={finish} garments={garments} onDressed={onDressed} />
        <Resume running={running} />
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[8, 8]} />
          <shadowMaterial opacity={0.22} />
        </mesh>
        {dressed && <FirstFrame onReady={onReady} />}
      </Canvas>
    </div>
  );
}
