"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Group, PerspectiveCamera } from "three";
import type { Garment } from "@/lib/garments";
import { Arrival } from "./arrival";
import { Avatar } from "./Avatar";
import { DEFAULT_FINISH, isFinish } from "./helmet";
import { Lights } from "./Lights";
import { Room } from "./Room";
import { useOnScreen, useReducedMotion } from "./hooks";

type Props = {
  garments: readonly Garment[];
  onReady: () => void;
  onLost: () => void;
};

/** Frames drawn before anyone sees them, so the entrance starts after the slow first ones. */
const WARM_UP = 3;

/**
 * Hands over from the still image once the first outfit is on and drawn. If the still image is already
 * showing (a slow connection, or reduced motion), the character is simply there. Otherwise it makes its entrance.
 */
function FirstFrames({ arrival, onReady }: { arrival: Arrival } & Pick<Props, "onReady">) {
  const drawn = useRef(0);
  useFrame(({ gl }) => {
    if (++drawn.current !== WARM_UP) return;
    const still = gl.domElement.closest("[data-stage]")?.querySelector("[data-figure] img");
    arrival.begin(!!still && Number(getComputedStyle(still).opacity) > 0);
    requestAnimationFrame(onReady);
  });
  return null;
}

/** Carries the character and its lights through the entrance. */
function Stage({ arrival, lights, children }: { arrival: Arrival; lights: ReactNode; children: ReactNode }) {
  const place = useRef<Group>(null);
  const turn = useRef<Group>(null);
  useFrame((_, delta) => {
    // A slow frame plays slowly instead of jumping ahead.
    arrival.step(Math.min(delta, 1 / 30));
    place.current!.position.x = arrival.x;
    turn.current!.rotation.y = arrival.turn;
  });
  return (
    <group ref={place}>
      {lights}
      <group ref={turn}>{children}</group>
    </group>
  );
}

/** Leaving "never" does not restart the loop by itself, so ask for a frame. */
function Resume({ running }: { running: boolean }) {
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    if (running) invalidate();
  }, [running, invalidate]);
  return null;
}

/**
 * Lines the 3D figure up with the still image, which the page places with CSS. The canvas fills the whole
 * screen so shadows are never cut off, and shifting the view (not the figure) keeps the perspective straight.
 */
function Framing({ arrival }: { arrival: Arrival }) {
  const size = useThree((state) => state.size);
  const get = useThree((state) => state.get);
  useLayoutEffect(() => {
    const { camera, gl, invalidate } = get();
    const still = gl.domElement.closest("[data-stage]")?.querySelector("[data-figure]");
    if (!still || !size.width) return;
    const box = still.getBoundingClientRect();
    const view = gl.domElement.getBoundingClientRect();
    const lens = camera as PerspectiveCamera;
    lens.aspect = box.width / box.height;
    lens.setViewOffset(box.width, box.height, view.left - box.left, view.top - box.top, size.width, size.height);
    // Half the figure's width past the right edge. The figure is about 2.17 m from top to bottom of the box.
    arrival.startFrom(((view.right - (box.left + box.right) / 2) / box.height) * 2.17 + 0.5);
    invalidate();
  }, [get, size, arrival]);
  return null;
}

export default function Scene({ garments, onReady, onLost }: Props) {
  const maxPixelRatio = window.matchMedia("(pointer: coarse)").matches ? 1.5 : 2;

  const frame = useRef<HTMLDivElement>(null);
  const running = useOnScreen(frame);
  const reducedMotion = useReducedMotion();
  const [arrival] = useState(() => new Arrival());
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
        camera={{ manual: true, fov: 28, near: 0.1, far: 20, position: [0, 1.05, 4.35] }}
        onCreated={({ camera, gl, invalidate }) => {
          camera.lookAt(0, 0.88, 0);
          gl.domElement.addEventListener("webglcontextlost", onLost);
          gl.domElement.addEventListener("webglcontextrestored", () => {
            invalidate();
            onReady();
          });
        }}
      >
        <Framing arrival={arrival} />
        <Stage arrival={arrival} lights={<Lights detail={maxPixelRatio === 2 ? 2048 : 1024} arrival={arrival} />}>
          <Avatar reducedMotion={reducedMotion} finish={finish} garments={garments} onDressed={onDressed} />
        </Stage>
        <Resume running={running} />
        <Room arrival={arrival} />
        {dressed && <FirstFrames arrival={arrival} onReady={onReady} />}
      </Canvas>
    </div>
  );
}
