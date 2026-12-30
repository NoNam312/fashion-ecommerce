"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { MathUtils, type Group, type PerspectiveCamera } from "three";
import { firstModels } from "@/lib/firstModels";
import type { Garment } from "@/lib/garments";
import { useOutfit } from "@/store/outfit";
import { Arrival } from "./arrival";
import { Avatar } from "./Avatar";
import { startLoading } from "./early";
import { DEFAULT_FINISH, isFinish } from "./helmet";
import { Lights } from "./Lights";
import { Room } from "./Room";
import { useOnScreen, useReducedMotion } from "./hooks";
import { Turn } from "./turn";
import { useTurnControl } from "./useTurnControl";

type Props = {
  garments: readonly Garment[];
  /** Stay beside the pieces, instead of moving there as the opening screen scrolls away. */
  beside: boolean;
  onReady: () => void;
  onLost: () => void;
};

/** Frames drawn before anyone sees them, so the entrance starts after the slow first ones. */
const WARM_UP = 2;

/**
 * Hands over from the still image once the first outfit is on and drawn. If the still image is already
 * showing (a slow connection), or with reduced motion, the character is simply there. Otherwise it walks in.
 */
function FirstFrames({ arrival, reducedMotion, onReady }: { arrival: Arrival; reducedMotion: boolean } & Pick<Props, "onReady">) {
  const drawn = useRef(0);
  useFrame(({ gl }) => {
    if (++drawn.current !== WARM_UP) return;
    const still = gl.domElement.closest("[data-stage]")?.querySelector("[data-figure] img");
    arrival.begin(reducedMotion || (!!still && Number(getComputedStyle(still).opacity) > 0));
    requestAnimationFrame(onReady);
  });
  return null;
}

/** Carries the character and its lights through the entrance. */
function Stage({ arrival, lights, children }: { arrival: Arrival; lights: ReactNode; children: ReactNode }) {
  const place = useRef<Group>(null);
  const turn = useRef<Group>(null);
  useFrame((_, delta) => {
    // The avatar has just posed for this moment, so put it in place before moving on.
    place.current!.position.set(arrival.x, 0, arrival.z);
    turn.current!.rotation.y = arrival.turn;
    // A slow frame plays slowly instead of jumping ahead.
    arrival.step(Math.min(delta, 1 / 30));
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

type Box = { left: number; top: number; width: number; height: number };

/**
 * Lines the 3D figure up with boxes the page places with CSS: the still image on the opening screen, then a second
 * one beside the pieces, moving between them as the page scrolls. The canvas fills the whole screen so shadows are
 * never cut off, and shifting the view (not the figure) keeps the perspective straight.
 */
function Framing({ arrival, reducedMotion, beside }: { arrival: Arrival; reducedMotion: boolean; beside: boolean }) {
  const size = useThree((state) => state.size);
  const get = useThree((state) => state.get);
  const boxes = useRef<[Box, Box]>(undefined);
  const shown = useRef(-1);

  const frame = useCallback(() => {
    if (!boxes.current) return;
    const { camera, size, gl } = get();
    const scrolled = beside ? 1 : MathUtils.smoothstep(window.scrollY / size.height, 0.05, 0.95);
    // With reduced motion the character changes place in one step instead of travelling.
    const along = reducedMotion ? Math.round(scrolled) : scrolled;
    if (along === shown.current) return;
    shown.current = along;
    const [from, to] = boxes.current;
    const at = (key: keyof Box) => MathUtils.lerp(from[key], to[key], along);
    const lens = camera as PerspectiveCamera;
    lens.aspect = from.width / from.height;
    lens.setViewOffset(at("width"), at("height"), -at("left"), -at("top"), size.width, size.height);
    arrival.scroll(along);
    // The part of the page that can be dragged covers the figure, which fills about the middle fifth of its box.
    const grip = gl.domElement.closest("[data-fit-room]")?.querySelector<HTMLElement>("[data-turn]");
    if (!grip) return;
    grip.style.left = `${at("left") + at("width") * 0.38}px`;
    grip.style.top = `${at("top")}px`;
    grip.style.width = `${at("width") * 0.24}px`;
    grip.style.height = `${at("height")}px`;
  }, [get, arrival, reducedMotion, beside]);

  useLayoutEffect(() => {
    const { gl, invalidate } = get();
    const stage = gl.domElement.closest("[data-stage]");
    const view = gl.domElement.getBoundingClientRect();
    // Where it comes in from on a product page is worked out from the place it will stand.
    const [opening, listing] = ["[data-figure]", "[data-figure-listing]"].map((name) => {
      const box = stage?.querySelector(name)?.getBoundingClientRect();
      return box && { left: box.left - view.left, top: box.top - view.top, width: box.width, height: box.height };
    });
    if (!opening || !listing || !size.width) return;
    boxes.current = [opening, listing];
    shown.current = -1;
    // Just past the right edge. The figure is about 2.17 m from top to bottom of the box.
    const first = beside ? listing : opening;
    arrival.startFrom(((size.width - (first.left + first.width / 2)) / first.height) * 2.17 + 0.38);
    frame();
    invalidate();
  }, [get, size, arrival, frame, beside]);

  useFrame(frame);
  return null;
}

export default function Scene({ garments, beside, onReady, onLost }: Props) {
  const maxPixelRatio = window.matchMedia("(pointer: coarse)").matches ? 1.5 : 2;

  const frame = useRef<HTMLDivElement>(null);
  const onScreen = useOnScreen(frame);
  // The character only follows the page once it is live, so someone who scrolls down early has left it behind.
  // It has to draw its first frames anyway, or it would never catch up.
  const [ready, setReady] = useState(false);
  const running = onScreen || !ready;
  const arrive = useCallback(() => {
    setReady(true);
    onReady();
  }, [onReady]);
  const reducedMotion = useReducedMotion();
  useState(() => startLoading(firstModels(garments, useOutfit.getState().outfit)));
  const [arrival] = useState(() => new Arrival());
  const [turn] = useState(() => new Turn());
  useTurnControl(frame, turn);
  // The still image stays up until the first outfit is on.
  const [dressed, setDressed] = useState(false);
  const onDressed = useCallback(() => setDressed(true), []);
  // Phase 1 adds the picker. Until then `?helmet=chrome` or `?helmet=pearl` shows the other finishes.
  const wanted = new URLSearchParams(window.location.search).get("helmet");
  const finish = isFinish(wanted) ? wanted : DEFAULT_FINISH;

  return (
    <div ref={frame} className="size-full">
      <Canvas
        // Nothing is drawn until everything is ready. Drawing sooner makes the page prepare each material one at a time.
        frameloop={running && dressed ? "always" : "never"}
        dpr={[1, maxPixelRatio]}
        shadows="percentage"
        gl={{ alpha: true, antialias: true }}
        camera={{ manual: true, fov: 28, near: 0.1, far: 20, position: [0, 1.05, 4.35] }}
        onCreated={({ camera, gl, invalidate }) => {
          camera.lookAt(0, 0.88, 0);
          // Asking for errors makes the page wait for the graphics card.
          gl.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
          gl.domElement.addEventListener("webglcontextlost", onLost);
          gl.domElement.addEventListener("webglcontextrestored", () => {
            invalidate();
            onReady();
          });
        }}
      >
        <Framing arrival={arrival} reducedMotion={reducedMotion} beside={beside} />
        <Stage arrival={arrival} lights={<Lights detail={maxPixelRatio === 2 ? 2048 : 1024} arrival={arrival} turn={turn} />}>
          <Avatar reducedMotion={reducedMotion} finish={finish} garments={garments} arrival={arrival} turn={turn} onDressed={onDressed} />
        </Stage>
        <Resume running={running && dressed} />
        <Room arrival={arrival} />
        {dressed && <FirstFrames arrival={arrival} reducedMotion={reducedMotion} onReady={arrive} />}
      </Canvas>
    </div>
  );
}
