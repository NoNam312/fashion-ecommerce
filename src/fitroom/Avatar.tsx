"use client";

import { useEffect, useMemo } from "react";
import { createStandIn } from "./standIn";

/** Owns the rig. From Part 3 this also holds the single per-frame update. */
export function Avatar() {
  const figure = useMemo(() => createStandIn(), []);
  useEffect(() => () => figure.dispose(), [figure]);
  return <primitive object={figure.group} />;
}
