import { readFile } from "node:fs/promises";
import { AnimationMixer, Ray, Vector3, type SkinnedMesh } from "three";
import { describe, expect, it } from "vitest";
import { BEHIND_THE_SCENES, COLLECTION } from "@/lib/garments";
import { readShape } from "../../scripts/models/glb";
import { attachToSkeleton } from "./garments";
import { breathAt, createBaseIdle } from "./idle/base";
import { Springs, loosen, swayed } from "./idle/springs";
import { Reactions } from "./reactions";
import { across, depthIn, makeRoom } from "./shoeRoom";
import { jointAt } from "./skeleton";
import { createStandIn } from "./standIn";
import { Turn } from "./turn";

const GARMENTS = [...COLLECTION, ...BEHIND_THE_SCENES];

const of = (slot: string) => GARMENTS.filter((garment) => garment.slot === slot);
const pairs = of("shoes").flatMap((shoe) => of("bottom").map((bottom) => ({ shoe, bottom })));

describe.each(pairs)("$shoe.slug under $bottom.slug", ({ shoe, bottom }) => {
  const wear = async () => {
    const figure = createStandIn();
    const [cloth, shoes] = await Promise.all(
      [bottom, shoe].map(async ({ modelUrl }) => {
        const model = attachToSkeleton(await readShape(await readFile(`public${modelUrl}`)), figure.bones);
        figure.group.add(model);
        return model.children[0] as SkinnedMesh;
      }),
    );
    return { figure, cloth: cloth!, shoes: shoes! };
  };
  const points = ({ geometry }: SkinnedMesh) => {
    const position = geometry.getAttribute("position");
    return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i));
  };

  /** How deep any part of the cloth is in the shoe, and not only its corners. */
  const deepest = ({ geometry }: SkinnedMesh, shoe: SkinnedMesh, at: (i: number) => Vector3 | undefined) => {
    const index = geometry.index!;
    let deep = 0;
    for (let t = 0; t < index.count; t += 3) {
      const [a, b, c] = [at(index.getX(t)), at(index.getX(t + 1)), at(index.getX(t + 2))];
      if (a && b && c) for (const [spot] of across(a, b, c)) deep = Math.max(deep, depthIn(shoe.geometry, spot));
    }
    return deep;
  };

  /** How often an edge of the cloth goes through another part of it, near the feet. */
  const crossings = ({ geometry }: SkinnedMesh, at: Vector3[]) => {
    const index = geometry.index!;
    const BOX = 0.012;
    const cells = new Map<string, number[]>();
    const key = (p: Vector3) => [p.x, p.y, p.z].map((v) => Math.floor(v / BOX)).join();
    const faces: [Vector3, Vector3, Vector3][] = [];
    for (let t = 0; t < index.count; t += 3) {
      const face = [0, 1, 2].map((k) => at[index.getX(t + k)]!) as [Vector3, Vector3, Vector3];
      if (face.some((p) => p.y > 0.2)) continue;
      const [low, high] = [face[0].clone().min(face[1]).min(face[2]), face[0].clone().max(face[1]).max(face[2])];
      for (let x = Math.floor(low.x / BOX); x <= Math.floor(high.x / BOX); x++)
        for (let y = Math.floor(low.y / BOX); y <= Math.floor(high.y / BOX); y++)
          for (let z = Math.floor(low.z / BOX); z <= Math.floor(high.z / BOX); z++) {
            const name = [x, y, z].join();
            cells.set(name, [...(cells.get(name) ?? []), faces.length]);
          }
      faces.push(face);
    }
    const [ray, hit] = [new Ray(), new Vector3()];
    let count = 0;
    for (const face of faces)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [face[k]!, face[(k + 1) % 3]!];
        const long = a.distanceTo(b);
        if (long < 1e-5) continue;
        ray.set(a, b.clone().sub(a).normalize());
        const near = new Set([0, 0.25, 0.5, 0.75, 1].flatMap((t) => cells.get(key(a.clone().lerp(b, t))) ?? []));
        for (const other of near) {
          const [p, q, r] = faces[other]!;
          if ([p, q, r].some((corner) => corner.distanceTo(a) < 1e-5 || corner.distanceTo(b) < 1e-5)) continue;
          if (ray.intersectTriangle(p, q, r, false, hit) && hit.distanceTo(a) < long) count++;
        }
      }
    return count;
  };

  it("moves the hem out of the shoe, only a little, and puts it back", async () => {
    const { cloth, shoes } = await wear();
    const before = points(cloth);
    makeRoom(cloth, shoes);
    const after = points(cloth);
    const left = deepest(cloth, shoes, (i) => (after[i]!.y < 0.16 ? after[i] : undefined));
    const furthest = Math.max(...after.map((point, i) => point.distanceTo(before[i]!)));
    expect(left).toBeLessThan(0.0005);
    // A chunky shoe takes up more of the leg opening than the bare foot the cloth was draped over.
    expect(furthest).toBeLessThan(0.04);
    // Folds must not be pushed through each other. The cloth has some crossings of its own.
    expect(crossings(cloth, after)).toBeLessThanOrEqual(crossings(cloth, before) * 1.15);
    makeRoom(cloth, undefined);
    expect(points(cloth)).toEqual(before);
  });

  it("stays out while the character moves", async () => {
    const { figure, cloth, shoes } = await wear();
    const springs = new Springs(figure.bones);
    loosen(cloth, "bottom", springs.bottom);
    makeRoom(cloth, shoes);
    const { position, loose } = cloth.geometry.attributes;
    const low = points(cloth).flatMap((point, i) => (point.y < 0.16 ? [i] : []));
    const mixer = new AnimationMixer(figure.group);
    const idle = mixer.clipAction(createBaseIdle()).play();
    const reactions = new Reactions(() => 0.9);
    const turn = new Turn(() => 0.5);
    const at = new Vector3();
    let worst = { deep: 0, when: "" };
    const step = (when: string) => {
      figure.group.updateMatrixWorld(true);
      const back = (["l", "r"] as const).map((side) => figure.bones.get(`foot_${side}`)!.matrixWorld.clone().invert().premultiply(figure.group.matrixWorld.clone().identity().setPosition(...jointAt(`foot_${side}`))));
      const placed = new Map<number, Vector3>();
      for (const i of low) {
        cloth.applyBoneTransform(i, at.fromBufferAttribute(position!, i));
        swayed(at, loose as never, i, springs.bottom);
        // Seen from the foot, the shoe is always as it was made.
        at.applyMatrix4(figure.group.matrixWorld).applyMatrix4(back[position!.getX(i) > 0 ? 0 : 1]!);
        placed.set(i, at.clone());
      }
      const deep = deepest(cloth, shoes, (i) => placed.get(i));
      if (deep > worst.deep) worst = { deep, when };
    };
    const play = (frames: number, when: string, move: () => void) => {
      for (let k = 1; k <= frames; k++) {
        turn.undo(figure.bones);
        reactions.undo();
        mixer.update(1 / 60);
        move();
        springs.update(figure.group, breathAt(idle.time), 1 / 60);
        if (k % 15 === 0) step(`${when} ${(k / 60).toFixed(2)}s`);
      }
    };
    play(480, "idle", () => {});
    reactions.play("shoes");
    play(200, "looking at the shoe", () => reactions.apply(figure.bones, 1 / 60));
    turn.apply(figure.group, figure.bones, 30);
    play(400, "turning", () => turn.apply(figure.group, figure.bones, 1 / 60));
    expect(worst.deep, worst.when).toBeLessThan(0.002);
  }, 20_000);
});
