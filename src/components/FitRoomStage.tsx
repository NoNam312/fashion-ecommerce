"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Component, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Garment } from "@/lib/garments";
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

const neverChanges = () => () => {};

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
