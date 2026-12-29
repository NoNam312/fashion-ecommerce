"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { Component, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Garment } from "@/lib/garments";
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
  const canRender = useSyncExternalStore(neverChanges, hasWebGL, () => false);
  const [live, setLive] = useState(false);

  return (
    <div
      role="img"
      aria-label="A figure in a full-face biker helmet and dark undersuit, standing and facing you"
      data-stage={live ? "live" : "poster"}
      className="relative size-full overflow-hidden"
    >
      <Image
        src={poster}
        alt=""
        preload
        sizes="100vh"
        className={`absolute top-0 left-1/2 h-full w-auto max-w-none -translate-x-1/2 ${live ? "invisible" : ""}`}
      />
      {canRender && (
        <div className={`absolute inset-0 ${live ? "" : "invisible"}`}>
          <SceneBoundary onError={() => setLive(false)}>
            <Scene garments={garments} onReady={() => setLive(true)} onLost={() => setLive(false)} />
          </SceneBoundary>
        </div>
      )}
    </div>
  );
}
