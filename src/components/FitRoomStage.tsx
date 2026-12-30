"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Component, useEffect, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { preload } from "react-dom";
import { firstModels } from "@/lib/firstModels";
import type { Garment } from "@/lib/garments";
import { useOutfit } from "@/store/outfit";
import { useStage } from "@/store/stage";
import poster from "../../public/fit-room-poster.png";

const Scene = dynamic(() => import("@/fitroom/Scene"), { ssr: false });

let webglSupport: boolean | undefined;

/** Checked before the 3D code is fetched, so unsupported devices never download it. */
function hasWebGL() {
  if (webglSupport === undefined) {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      webglSupport = gl !== null;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      webglSupport = false;
    }
  }
  return webglSupport;
}

// Ask for the 3D code as soon as this runs, not once the page has come to life.
if (typeof window !== "undefined" && hasWebGL()) import("@/fitroom/Scene").catch(() => {});

const neverChanges = () => () => {};

/** Skips whatever is left of the letters' wait, so the name rises as the character walks in. */
function startName() {
  const letters = [...document.querySelectorAll(".opening-letter")].flatMap((letter) => letter.getAnimations());
  const waits = letters.map((each) => Number(each.effect?.getComputedTiming().delay) - Number(each.currentTime));
  const left = Math.min(...waits);
  if (letters.length && left > 0) for (const each of letters) each.currentTime = Number(each.currentTime) + left;
}

/** If the 3D code fails to load or crashes, show nothing here and leave the still image up. */
class SceneBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function FitRoomStage({ garments }: { garments: readonly Garment[] }) {
  // Everywhere but the opening screen, the character stands beside the pieces from the start.
  const beside = usePathname() !== "/";
  const canRender = useSyncExternalStore(neverChanges, hasWebGL, () => undefined);
  const { live, setLive } = useStage();
  const [lost, setLost] = useState<"failed" | "context">();

  // Without a character to wait for, or once it is there, the name comes at once.
  const waiting = !live && !lost && canRender !== false;
  useLayoutEffect(() => {
    if (!beside && !waiting) startName();
  }, [beside, waiting]);

  // Fetch the first outfit alongside the 3D code instead of after it.
  useEffect(() => {
    if (!canRender) return;
    for (const url of firstModels(garments, useOutfit.getState().outfit)) preload(url, { as: "fetch", crossOrigin: "anonymous" });
  }, [canRender, garments]);

  // The still image waits while the 3D has a chance to make its entrance. See `.opening-still` in globals.css.
  const still = lost === "context" ? "shown" : lost || canRender === false ? "arrive" : "wait";

  return (
    <div data-fit-room className="relative size-full">
      <div
        role="img"
        aria-label="A figure in a full-face biker helmet and dark undersuit, standing and facing you"
        data-stage={live ? "live" : "poster"}
        data-photos-only={(!live && (lost || canRender === false)) || undefined}
        className="relative size-full overflow-hidden"
      >
        <div data-figure className="opening-figure">
          <Image
            src={poster}
            alt=""
            preload
            sizes="150vh"
            data-still={still}
            className={`opening-still size-full ${live ? "invisible" : ""}`}
          />
        </div>
        <div data-figure-listing className="listing-figure" />
        {canRender && (
          <div className={`absolute inset-0 ${live ? "" : "invisible"}`}>
            <SceneBoundary
              onError={() => {
                setLost("failed");
                setLive(false);
              }}
            >
              <Scene
                garments={garments}
                beside={beside}
                onReady={() => setLive(true)}
                onLost={() => {
                  setLost("context");
                  setLive(false);
                }}
              />
            </SceneBoundary>
          </div>
        )}
      </div>
      <div
        data-turn
        hidden={!live}
        role="slider"
        tabIndex={0}
        aria-label="Turn the character"
        aria-orientation="horizontal"
        aria-valuemin={-180}
        aria-valuemax={180}
        aria-valuenow={0}
        aria-valuetext="Showing the front"
        className="fit-room-turn"
      />
    </div>
  );
}
