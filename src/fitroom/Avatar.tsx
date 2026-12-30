"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { AnimationMixer, MathUtils, Vector3, type Texture } from "three";
import { breathAt, createBaseIdle } from "./idle/base";
import { Gaze, anglesTowards, type Angles } from "./idle/gaze";
import { Springs } from "./idle/springs";
import type { Garment } from "@/lib/garments";
import { SLOTS, useOutfit, type Outfit } from "@/store/outfit";
import type { Arrival } from "./arrival";
import { takeModel, takeReflections } from "./early";
import { Wardrobe } from "./garments";
import type { Finish } from "./helmet";
import { pushHem, readPush, type Push } from "./hemPush";
import { Reactions } from "./reactions";
import { Ready } from "./ready";
import { blankReflections } from "./reflections";
import { createStandIn } from "./standIn";
import { createStudio } from "./studio";
import type { Turn } from "./turn";
import type { Walk } from "./walk";

/** How far in front of the face the cursor is imagined to be, in metres. */
const CURSOR_DISTANCE = 0.9;
/** After a pause or a slow frame, carry on from here instead of jumping ahead. */
const LONGEST_STEP = 0.1;
const FADE_SECONDS = 0.4;
/** After a change of clothes, look from the front for at least this long before turning round. */
const SETTLE_SECONDS = 3;

type Props = {
  reducedMotion: boolean;
  finish: Finish;
  garments: readonly Garment[];
  arrival: Arrival;
  turn: Turn;
  /** Called once the first outfit is on, or has failed to load. */
  onDressed: () => void;
};

/** Owns the rig and the single per-frame update: mixer, then the walk in, reactions, turn, gaze and springs. */
export function Avatar({ reducedMotion, finish, garments, arrival, turn, onDressed }: Props) {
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
      reactions: new Reactions(),
      push: { value: { x: 0, y: 0 } } as Push,
      /** The way to the cursor. Without one, a little to the side, because it never stares dead ahead. */
      cursor: { yaw: 0.2, pitch: 0.03 } as Angles,
    };
  }, [finish]);

  /** The walk that last posed the figure, which has to be undone even after it has finished. */
  const walk = useRef<Walk>(undefined);

  useEffect(() => {
    let gone = false;
    let stop = () => {};
    const start = () => {
      const reflect = (texture: Texture | null) => {
        rig.figure.helmet.setReflections(texture);
        // Lights everything else softly from all round. The helmet keeps its own, full-strength copy.
        get().scene.environment = texture;
      };
      // Stands in until they have loaded, so materials can be prepared straight away.
      reflect(blankReflections());
      let reflections: { texture: Texture; dispose: () => void } | undefined;
      const reflected = takeReflections()
        // Drawing them here gives the same picture, but holds up the page.
        .catch(() => createStudio(renderer))
        .then((loaded) => {
          reflections = loaded;
          if (gone) loaded.dispose();
          else reflect(loaded.texture);
        });
      const ready = new Ready(renderer, camera, scene);

      const wardrobe = new Wardrobe({
        bones: rig.figure.bones,
        body: rig.figure.group,
        setHidden: rig.figure.setHidden,
        springs: rig.springs,
        load: takeModel,
        onStatus: useOutfit.getState().setStatus,
        prepare: (model) => {
          pushHem(model, rig.push);
          return ready.prepare(model);
        },
      });
      const dress = (outfit: Outfit) =>
        Promise.all(SLOTS.map((slot) => wardrobe.wear(slot, garments.find((garment) => garment.slug === outfit[slot]))));

      let dressed = false;
      // The character and the room, while the clothes load.
      const prepared = ready.prepare(scene).catch(() => {});
      void Promise.all([dress(useOutfit.getState().outfit), prepared, reflected]).then(() => {
        if (gone) return;
        dressed = true;
        onDressed();
      });
      const unsubscribe = useOutfit.subscribe((state, before) => {
        // React as the piece appears, not when it is chosen: it may still have to load.
        const on = SLOTS.find((slot) => state.status[slot] === "worn" && before.status[slot] === "loading");
        if (dressed && on) rig.reactions.play(on, !turn.turning && !arrival.walk);
        if (state.outfit === before.outfit) return;
        turn.hold(SETTLE_SECONDS);
        void dress(state.outfit);
      });
      stop = () => {
        unsubscribe();
        wardrobe.dispose();
        ready.dispose();
        reflect(null);
        reflections?.dispose();
      };
    };
    // In development React mounts everything twice. Waiting a moment means only the second one does the work.
    queueMicrotask(() => !gone && start());
    return () => {
      gone = true;
      stop();
    };
  }, [rig, garments, arrival, turn, onDressed, renderer, camera, scene, get]);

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
      const { yaw, pitch } = anglesTowards(head, target);
      // It can't see a cursor behind its back.
      const seen = MathUtils.smoothstep(Math.cos(turn.heading), -0.3, 0.4);
      Object.assign(rig.cursor, { yaw: yaw * seen, pitch: pitch * seen });
      if (turn.attention === 1 && !arrival.walk && !rig.reactions.playing) rig.gaze.lookAt(rig.cursor);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [rig, arrival, turn, camera, canvas, reducedMotion]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, LONGEST_STEP);
    rig.gaze.undo();
    turn.undo(rig.figure.bones);
    rig.reactions.undo();
    walk.current?.undo(rig.figure.bones);
    walk.current = arrival.walk;
    if (walk.current || rig.reactions.playing || Object.values(useOutfit.getState().status).includes("loading")) turn.hold(SETTLE_SECONDS);
    rig.mixer.update(dt);
    walk.current?.pose(rig.figure.bones, arrival.time);
    rig.reactions.apply(rig.figure.bones, dt, reducedMotion);
    turn.apply(rig.figure.group, rig.figure.bones, dt, reducedMotion);
    if (turn.attention < 1 || walk.current || rig.reactions.playing) {
      const { yaw, pitch } = turn.look;
      const look = {
        yaw: MathUtils.lerp(yaw, rig.cursor.yaw, turn.attention),
        pitch: MathUtils.lerp(pitch, rig.cursor.pitch, turn.attention),
      };
      if (walk.current) {
        const hold = walk.current.hold(arrival.time);
        const way = walk.current.look(arrival.time);
        look.yaw = MathUtils.lerp(look.yaw, way.yaw, hold);
        look.pitch = MathUtils.lerp(look.pitch, way.pitch, hold);
      }
      rig.gaze.lookAt(rig.reactions.steer(look));
    }
    if (!reducedMotion) rig.gaze.apply(rig.figure.group, dt);
    readPush(rig.push, rig.figure.bones);
    const breath = breathAt((reducedMotion ? rig.still : rig.full).time);
    rig.springs.update(rig.figure.group, breath, dt, reducedMotion);
  });

  return <primitive object={rig.figure.group} />;
}
