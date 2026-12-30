import { readFile } from "node:fs/promises";
import { AnimationMixer, Vector3, type Bone, type BufferAttribute, type Object3D, type SkinnedMesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { expect, it } from "vitest";
import { TEST_GARMENTS, type Garment } from "@/lib/garments";
import { attachToSkeleton } from "./garments";
import { IDLE_SECONDS, breathAt, createBaseIdle } from "./idle/base";
import { Gaze } from "./idle/gaze";
import { Springs, loosen, swayed, type Sway } from "./idle/springs";
import { createStandIn } from "./standIn";
import { Reactions } from "./reactions";
import { Turn } from "./turn";
import { pushed, readPush, type Push } from "./hemPush";
import { Walk } from "./walk";

const FRAME = 1 / 60;
const SLICES = 60;
const TROUSERS = "faded-baggy-jeans";

async function read(url: string) {
  const file = await readFile(`public${url}`);
  // Node cannot decode images, and this only looks at shape and weights.
  const length = file.readUInt32LE(12);
  const json = JSON.parse(file.toString("utf8", 20, 20 + length));
  json.materials = json.materials.map(() => ({}));
  for (const key of ["images", "textures", "samplers", "extensionsUsed", "extensionsRequired"]) delete json[key];
  file.write(JSON.stringify(json).padEnd(length), 20);
  const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
  return (await new GLTFLoader().parseAsync(buffer, "")).scene;
}

type Worn = { mesh: SkinnedMesh; sway: Sway; vertices: number[]; push?: Push };

/** Where each vertex ends up on screen: skinned, then moved by the springs. */
function* placed({ mesh, sway, vertices, push }: Worn) {
  const { position, loose } = mesh.geometry.attributes as Record<string, BufferAttribute>;
  const at = new Vector3();
  for (const i of vertices) {
    mesh.applyBoneTransform(i, at.fromBufferAttribute(position!, i));
    if (push) pushed(at, new Vector3().fromBufferAttribute(position!, i), loose!.getX(i), push);
    yield swayed(at, loose!, i, sway);
  }
}

/** How far the trousers stick out past the last few centimetres of the top, in millimetres. Negative is inside. */
function pokes(top: Worn, trousers: Worn, middle: Vector3) {
  const slice = (at: Vector3) =>
    Math.floor((Math.atan2(at.x - middle.x, at.z - middle.z) / (2 * Math.PI) + 0.5) * SLICES) % SLICES;
  const out = (at: Vector3) => Math.hypot(at.x - middle.x, at.z - middle.z);
  const width = new Array<number>(SLICES).fill(0);
  const hem = new Array<number>(SLICES).fill(Infinity);
  // Along the cloth and not only at its vertices, which can be further apart than a slice.
  const cloth = new Map(top.vertices.map((vertex, i) => [vertex, i]));
  const points = [...placed(top)].map((at) => at.clone());
  const { index } = top.mesh.geometry;
  const at = new Vector3();
  for (let i = 0; i < index!.count; i++) {
    const a = cloth.get(index!.getX(i));
    const b = cloth.get(index!.getX(i % 3 === 2 ? i - 2 : i + 1));
    if (a === undefined || b === undefined) continue;
    for (let part = 0; part < 1; part += 0.2) {
      at.lerpVectors(points[a]!, points[b]!, part);
      const slot = slice(at);
      width[slot] = Math.max(width[slot]!, out(at));
      hem[slot] = Math.min(hem[slot]!, at.y);
    }
  }
  let worst = -Infinity;
  for (const at of placed(trousers)) {
    const i = slice(at);
    if (at.y > hem[i]! && at.y < hem[i]! + 0.05) worst = Math.max(worst, out(at) - width[i]!);
  }
  return worst * 1000;
}

const tops = TEST_GARMENTS.filter(({ slot, slug }) => slot !== "bottom" && !slug.startsWith("test-"));

const wear = async (group: Object3D, bones: ReadonlyMap<string, Bone>, url: string, slot: string, sway: Sway, from: number, to: number): Promise<Worn> => {
  const model = attachToSkeleton(await read(url), bones);
  group.add(model);
  const mesh = model.children.find((child) => (child as SkinnedMesh).isSkinnedMesh) as SkinnedMesh;
  loosen(mesh, slot, sway);
  const { position, loose } = mesh.geometry.attributes as Record<string, BufferAttribute>;
  const all = [...Array(position!.count).keys()];
  const trunk = slot === "bottom" ? all : all.filter((i) => loose!.getX(i) > 0.5);
  const hem = slot === "bottom" ? 0 : Math.min(...trunk.map((i) => position!.getY(i)));
  return { mesh, sway, vertices: trunk.filter((i) => position!.getY(i) >= hem + from && position!.getY(i) <= hem + to) };
};

async function dressed(garment: Garment) {
  const { bones, group } = createStandIn();
  const springs = new Springs(bones);
  const top = await wear(group, bones, garment.modelUrl, garment.slot, garment.slot === "outer" ? springs.outer : springs.top, 0, 0.04);
  const trousers = await wear(group, bones, TEST_GARMENTS.find(({ slug }) => slug === TROUSERS)!.modelUrl, "bottom", springs.bottom, 0.65, 1.02);
  top.push = { value: { x: 0, y: 0 } };
  const measure = () => {
    group.updateMatrixWorld(true);
    readPush(top.push!, bones);
    return pokes(top, trousers, bones.get("hips")!.position);
  };
  const mixer = new AnimationMixer(group);
  mixer.clipAction(createBaseIdle()).play();
  return { bones, group, springs, measure, mixer };
}

it.each(tops.map((top) => [top.slug, top] as const))(
  "trousers stay inside the hem of %s while it reacts",
  async (_, garment) => {
    const { bones, group, springs, measure, mixer } = await dressed(garment);
    const gaze = new Gaze(bones, () => 0.5);
    const reactions = new Reactions(() => 0.1);
    const found: Record<string, number> = {};
    // At different points in the idle sway, on both sides. The last few cut in on each other.
    const order = [...Array(8).fill(["bottom", 3.7]), ["outer", 3], ["top", 3.3], ["bottom", 0.7], ["outer", 0.6], ["bottom", 4]] as const;
    let clock = 0;
    for (const [slot, seconds] of order) {
      reactions.play(slot);
      for (let frame = 0; frame < seconds * 60; frame++) {
        gaze.undo();
        reactions.undo();
        mixer.update(FRAME);
        reactions.apply(bones, FRAME);
        gaze.lookAt(reactions.steer({ yaw: 0.2, pitch: 0 }));
        gaze.apply(group, FRAME);
        clock += FRAME;
        springs.update(group, breathAt(clock % IDLE_SECONDS), FRAME);
        if (frame % 6 === 0) found[slot] = Math.max(found[slot] ?? -Infinity, measure());
      }
    }
    for (const slot of ["bottom", "outer", "top"]) expect(found[slot], slot).toBeLessThan(2);
  },
  20_000,
);

it.each(tops.flatMap((top) => [0.5, 0.8].map((way) => [top.slug, way, top] as const)))(
  "trousers stay inside the hem of %s while it turns (%s)",
  async (_, way, garment) => {
    const { bones, group, springs, measure, mixer } = await dressed(garment);
    const gaze = new Gaze(bones, () => 0.5);
    const turn = new Turn(() => way);
    let turned = 0;
    let worst = -Infinity;
    let flicked = -Infinity;
    for (let frame = 0; frame < 55 * 60; frame++) {
      // After its own turn, flick it round by hand as fast as anyone could, a little further each time.
      const flick = Math.floor(frame / 60) - 45;
      if (flick >= 0 && frame % 60 < 10) turn.drag(((flick % 4 < 2 ? 1 : -1) * (2 + flick * 0.15)) / 10);
      if (flick >= 0 && frame % 60 === 10) turn.release();
      gaze.undo();
      turn.undo(bones);
      mixer.update(FRAME);
      turn.apply(group, bones, FRAME);
      if (turn.attention < 1) gaze.lookAt(turn.look);
      gaze.apply(group, FRAME);
      springs.update(group, breathAt((frame * FRAME) % IDLE_SECONDS), FRAME);
      if (flick >= 0 && frame % 5 === 0) flicked = Math.max(flicked, measure());
      if (!turn.turning) continue;
      if (turned++ % 6 === 0) worst = Math.max(worst, measure());
    }
    expect(turned).toBeGreaterThan(600);
    // Vertices are measured in slices, which is good to about a millimetre.
    expect(worst).toBeLessThan(2);
    expect(flicked).toBeLessThan(4);
  },
  20_000,
);

it.each(tops.map((top) => [top.slug, top] as const))(
  "trousers stay inside the hem of %s while it walks in",
  async (_, garment) => {
    const { bones, group, springs, measure, mixer } = await dressed(garment);
    let worst = -Infinity;
    for (const distance of [0.9, 1.3]) {
      const walk = new Walk(distance);
      for (let time = 0; time < walk.seconds; time += FRAME) {
        walk.undo(bones);
        mixer.update(FRAME);
        walk.pose(bones, time);
        group.position.x = walk.body(time).x;
        group.rotation.y = walk.heading(time);
        springs.update(group, 0.5, FRAME);
        worst = Math.max(worst, measure());
      }
      walk.undo(bones);
    }
    expect(worst).toBeLessThan(2);
  },
  20_000,
);
