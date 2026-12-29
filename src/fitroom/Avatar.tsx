"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { AnimationMixer, Vector3 } from "three";
import { breathAt, createBaseIdle } from "./idle/base";
import { Gaze, anglesTowards } from "./idle/gaze";
import { Springs } from "./idle/springs";
import type { Garment } from "@/lib/garments";
import { SLOTS, useOutfit, type Outfit } from "@/store/outfit";
import { Wardrobe } from "./garments";
import type { Finish } from "./helmet";
import { createStandIn } from "./standIn";
import { createStudio } from "./studio";

/** How far in front of the face the cursor is imagined to be, in metres. */
const CURSOR_DISTANCE = 0.9;
/** After a pause or a slow frame, carry on from here instead of jumping ahead. */
const LONGEST_STEP = 0.1;
const FADE_SECONDS = 0.4;

type Props = {
  reducedMotion: boolean;
  finish: Finish;
  garments: readonly Garment[];
  /** Called once the first outfit is on, or has failed to load. */
  onDressed: () => void;
};

/** Owns the rig and the single per-frame update: mixer, then gaze, then springs. */
export function Avatar({ reducedMotion, finish, garments, onDressed }: Props) {
  const camera = useThree((state) => state.camera);
  const scene = useThree((state) => state.scene);
  const renderer = useThree((state) => state.gl);
  const get = useThree((state) => state.get);
  const canvas = renderer.domElement;

  const rig = useMemo(() => {
    const figure = createStandIn(finish);
    const mixer = new AnimationMixer(figure.group);
    return {
      figure,
      mixer,
      full: mixer.clipAction(createBaseIdle()),
      still: mixer.clipAction(createBaseIdle({ still: true })),
      gaze: new Gaze(figure.bones),
      springs: new Springs(figure.bones),
    };
  }, [finish]);

  useEffect(() => {
    const studio = createStudio(renderer);
    rig.figure.helmet.setReflections(studio.texture);
    // Lights everything else softly from all round. The helmet keeps its own, full-strength copy.
    get().scene.environment = studio.texture;
    return () => {
      rig.figure.helmet.setReflections(null);
      get().scene.environment = null;
      studio.dispose();
    };
  }, [rig, renderer, get]);

  useEffect(() => {
    const wardrobe = new Wardrobe({
      bones: rig.figure.bones,
      body: rig.figure.group,
      setHidden: rig.figure.setHidden,
      springs: rig.springs,
      onStatus: useOutfit.getState().setStatus,
      prepare: (model) => renderer.compileAsync(model, camera, scene),
    });
    const dress = (outfit: Outfit) =>
      Promise.all(SLOTS.map((slot) => wardrobe.wear(slot, garments.find((garment) => garment.slug === outfit[slot]))));

    let gone = false;
    void dress(useOutfit.getState().outfit).then(() => {
      if (!gone) onDressed();
    });
    const stop = useOutfit.subscribe((state, before) => {
      if (state.outfit !== before.outfit) void dress(state.outfit);
    });
    return () => {
      gone = true;
      stop();
      wardrobe.dispose();
    };
  }, [rig, garments, onDressed, renderer, camera, scene]);

  useEffect(
    () => () => {
      rig.mixer.stopAllAction();
      rig.figure.dispose();
    },
    [rig],
  );

  useEffect(() => {
    const [next, last] = reducedMotion ? [rig.still, rig.full] : [rig.full, rig.still];
    // Both clips breathe in step, so match their time and the change is not noticeable.
    const changing = last.isRunning();
    next.reset().play();
    if (changing) next.syncWith(last).crossFadeFrom(last, FADE_SECONDS, false);
  }, [rig, reducedMotion]);

  useEffect(() => {
    if (reducedMotion) return;
    const head = new Vector3();
    const target = new Vector3();
    // Listen on the window, so the gaze still follows when the cursor is over text or buttons.
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const box = canvas.getBoundingClientRect();
      rig.figure.bones.get("head")!.getWorldPosition(head);
      target
        .set(
          ((event.clientX - box.left) / box.width) * 2 - 1,
          1 - ((event.clientY - box.top) / box.height) * 2,
          0.5,
        )
        .unproject(camera)
        .sub(camera.position);
      const distance = (head.z + CURSOR_DISTANCE - camera.position.z) / target.z;
      target.multiplyScalar(distance).add(camera.position);
      // The angles are from where the character faces, which turns as the page scrolls.
      rig.figure.group.worldToLocal(head);
      rig.figure.group.worldToLocal(target);
      rig.gaze.lookAt(anglesTowards(head, target));
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [rig, camera, canvas, reducedMotion]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, LONGEST_STEP);
    rig.gaze.undo();
    rig.mixer.update(dt);
    if (!reducedMotion) rig.gaze.apply(rig.figure.group, dt);
    const breath = breathAt((reducedMotion ? rig.still : rig.full).time);
    rig.springs.update(rig.figure.group, breath, dt, reducedMotion);
  });

  return <primitive object={rig.figure.group} />;
}
