import { readFile } from "node:fs/promises";
import { AnimationMixer, Vector3, type BufferAttribute, type SkinnedMesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { expect, it } from "vitest";
import { TEST_GARMENTS } from "@/lib/garments";
import { attachToSkeleton } from "./garments";
import { IDLE_SECONDS, breathAt, createBaseIdle } from "./idle/base";
import { Gaze } from "./idle/gaze";
import { Springs, loosen, swayed, type Sway } from "./idle/springs";
import { createStandIn } from "./standIn";
import { Turn } from "./turn";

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

type Worn = { mesh: SkinnedMesh; sway: Sway; vertices: number[] };

/** Where each vertex ends up on screen: skinned, then moved by the springs. */
function* placed({ mesh, sway, vertices }: Worn) {
  const { position, loose } = mesh.geometry.attributes as Record<string, BufferAttribute>;
  const at = new Vector3();
  for (const i of vertices) {
    mesh.applyBoneTransform(i, at.fromBufferAttribute(position!, i));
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
  for (const at of placed(top)) {
    const i = slice(at);
    width[i] = Math.max(width[i]!, out(at));
    hem[i] = Math.min(hem[i]!, at.y);
  }
  let worst = -Infinity;
  for (const at of placed(trousers)) {
    const i = slice(at);
    if (at.y > hem[i]! && at.y < hem[i]! + 0.05) worst = Math.max(worst, out(at) - width[i]!);
  }
  return worst * 1000;
}

const tops = TEST_GARMENTS.filter(({ slot, slug }) => slot !== "bottom" && !slug.startsWith("test-"));

it.each(tops.flatMap((top) => [0.5, 0.8].map((way) => [top.slug, way, top] as const)))(
  "trousers stay inside the hem of %s while it turns (%s)",
  async (_, way, garment) => {
    const { bones, group } = createStandIn();
    const springs = new Springs(bones);
    const wear = async (url: string, slot: string, sway: Sway, from: number, to: number): Promise<Worn> => {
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
    const top = await wear(garment.modelUrl, garment.slot, garment.slot === "outer" ? springs.outer : springs.top, 0, 0.04);
    const trousers = await wear(TEST_GARMENTS.find(({ slug }) => slug === TROUSERS)!.modelUrl, "bottom", springs.bottom, 0.65, 1.02);

    const mixer = new AnimationMixer(group);
    mixer.clipAction(createBaseIdle()).play();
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
      if (flick >= 0 && frame % 5 === 0) flicked = Math.max(flicked, pokes(top, trousers, bones.get("hips")!.position));
      if (!turn.turning) continue;
      if (turned++ % 6 === 0) worst = Math.max(worst, pokes(top, trousers, bones.get("hips")!.position));
    }
    expect(turned).toBeGreaterThan(600);
    // Vertices are measured in slices, which is good to about a millimetre.
    expect(worst).toBeLessThan(2);
    expect(flicked).toBeLessThan(4);
  },
  20_000,
);
