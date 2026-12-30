import { readFile } from "node:fs/promises";
import {
  AnimationMixer,
  Bone,
  type BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Raycaster,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from "three";
import { describe, expect, it, vi } from "vitest";
import { BEHIND_THE_SCENES, COLLECTION, type Garment } from "@/lib/garments";
import { readShape } from "../../scripts/models/glb";
import { jointAt, type Region } from "./skeleton";
import { Wardrobe, attachToSkeleton, type LoadModel } from "./garments";
import { IDLE_SECONDS, breathAt, createBaseIdle } from "./idle/base";
import { Gaze } from "./idle/gaze";
import { Springs, UNCOVERED, loosen, swayed } from "./idle/springs";
import { Reactions } from "./reactions";
import { createStandIn } from "./standIn";
import { Turn } from "./turn";

const GARMENTS = [...COLLECTION, ...BEHIND_THE_SCENES];

const readGlb: LoadModel = async (url) => readShape(await readFile(`public${url}`));

const garment = (slug: string, slot: Garment["slot"] = "top", hides: Region[] = ["torso"]): Garment => ({
  slug,
  name: slug,
  slot,
  modelUrl: slug,
  hides,
});

/** A minimal garment model with one bone. */
function fakeModel(bone = "chest") {
  const group = new Group();
  const joint = new Bone();
  joint.name = bone;
  const mesh = new SkinnedMesh(new BufferGeometry());
  group.add(joint, mesh);
  mesh.bind(new Skeleton([joint]));
  return group;
}

/** Loads finish only when the test says so. */
function manualLoads() {
  const pending = new Map<string, { finish: (model?: Object3D) => void; fail: () => void }>();
  const load = vi.fn<LoadModel>(
    (url) =>
      new Promise((resolve, reject) => {
        pending.set(url, { finish: (model = fakeModel()) => resolve(model), fail: () => reject(new Error("offline")) });
      }),
  );
  return { load, finish: (url: string) => pending.get(url)!.finish(), fail: (url: string) => pending.get(url)!.fail() };
}

function setUp(load: LoadModel) {
  const figure = createStandIn();
  const body = new Group();
  const onStatus = vi.fn();
  const wardrobe = new Wardrobe({ bones: figure.bones, body, setHidden: figure.setHidden, onStatus, load });
  const hidden = () => new Set(figure.meshes.filter((mesh) => !mesh.visible).map((mesh) => mesh.userData.part));
  return { figure, body, wardrobe, onStatus, hidden };
}

/** Dresses a figure, then plays idle, gaze and cloth springs together and stops at six moments of the loop. */
async function wearing(...slugs: string[]) {
  const figure = createStandIn();
  const springs = new Springs(figure.bones);
  const worn = await Promise.all(
    slugs.map(async (slug) => {
      const { modelUrl, slot } = GARMENTS.find((item) => item.slug === slug)!;
      const model = attachToSkeleton(await readGlb(modelUrl), figure.bones);
      figure.group.add(model);
      const mesh = model.children[0] as SkinnedMesh;
      const sway = slot === "bottom" ? springs.bottom : springs.top;
      loosen(mesh, slot, sway);
      return { mesh, sway };
    }),
  );
  const posed = ({ mesh, sway }: (typeof worn)[number], i: number) =>
    swayed(
      mesh.applyBoneTransform(i, new Vector3().fromBufferAttribute(mesh.geometry.getAttribute("position"), i)),
      mesh.geometry.getAttribute("loose") as BufferAttribute,
      i,
      sway,
    );
  const mixer = new AnimationMixer(figure.group);
  const action = mixer.clipAction(createBaseIdle()).play();
  const gaze = new Gaze(figure.bones, () => 0.5);
  const play = (check: (moment: number) => void) => {
    const frames = IDLE_SECONDS * 60;
    for (let k = 1; k <= frames; k++) {
      gaze.undo();
      mixer.update(1 / 60);
      // Glancing hard from side to side is the most the cloth ever has to cope with.
      if (k % 60 === 1) gaze.lookAt({ yaw: k % 120 === 1 ? 0.87 : -0.87, pitch: 0.2 });
      gaze.apply(figure.group, 1 / 60);
      springs.update(figure.group, breathAt(action.time), 1 / 60);
      if (k % (frames / 6) === 0) check(k / (frames / 6));
    }
  };
  /**
   * Plays what the character does when a piece goes on, favouring one side, and stops five times a second.
   * `shrugged` cuts in on the shrug for a hoodie after that many seconds, and looks only at the first moments.
   */
  const react = (slot: Garment["slot"], side: "left" | "right", check: (moment: string) => void, shrugged = 0) => {
    const reactions = new Reactions(() => (side === "left" ? 0.9 : 0));
    if (shrugged) reactions.play("outer");
    else reactions.play(slot);
    const cut = Math.round(shrugged * 60);
    for (let k = 1 - cut; reactions.playing && (!shrugged || k <= 24); k++) {
      if (shrugged && k === 1) reactions.play(slot);
      reactions.undo();
      gaze.undo();
      mixer.update(1 / 60);
      reactions.apply(figure.bones, 1 / 60);
      gaze.lookAt(reactions.steer({ yaw: 0, pitch: 0 }));
      gaze.apply(figure.group, 1 / 60);
      springs.update(figure.group, breathAt(action.time), 1 / 60);
      if (k > 0 && (k % 12 === 0 || (shrugged && k === 6))) check(`${slot} ${side} ${(k / 60).toFixed(1)}s${shrugged ? ` after a ${shrugged}s shrug` : ""}`);
    }
  };
  /** Turns to show its back, glances over a shoulder and comes back. */
  const turnRound = (check: (moment: string) => void) => {
    const turn = new Turn(() => 0.5);
    // Skips the wait before the first turn.
    turn.apply(figure.group, figure.bones, 30);
    for (let k = 1; turn.turning; k++) {
      gaze.undo();
      turn.undo(figure.bones);
      mixer.update(1 / 60);
      turn.apply(figure.group, figure.bones, 1 / 60);
      gaze.lookAt(turn.look);
      gaze.apply(figure.group, 1 / 60);
      springs.update(figure.group, breathAt(action.time), 1 / 60);
      if (k % 20 === 0) check(`turn ${(k / 60).toFixed(1)}s`);
    }
  };
  return { figure, worn, posed, play, react, turnRound };
}

const trousers = ["faded-baggy-jeans", "vintage-wash-baggy-jeans", "ripped-double-knee-jeans", "zip-pocket-baggy-cargos", "ripped-camo-cargos", "double-knee-jorts"];
const tops = ["tribal-long-sleeve", "suede-star-tee", "flame-panel-tee"];

describe("attaching a garment", () => {
  it.each(GARMENTS)("$slug lines up with the avatar and follows it", async ({ modelUrl, slot }) => {
    const figure = createStandIn();
    const worn = attachToSkeleton(await readGlb(modelUrl), figure.bones);
    figure.group.add(worn);
    figure.group.updateMatrixWorld(true);
    const mesh = worn.children[0] as SkinnedMesh;
    const position = mesh.geometry.getAttribute("position");
    const at = (i: number) => mesh.applyBoneTransform(i, new Vector3().fromBufferAttribute(position, i));

    // In the rest pose nothing may move, even though the file lists its bones in another order.
    let furthest = 0;
    for (let i = 0; i < position.count; i += 7) {
      furthest = Math.max(furthest, at(i).distanceTo(new Vector3().fromBufferAttribute(position, i)));
    }
    expect(furthest).toBeLessThan(1e-4);

    const before = at(0);
    const mixer = new AnimationMixer(figure.group);
    mixer.clipAction(createBaseIdle()).play();
    mixer.update(2);
    // The feet stay planted in the idle, so shoes need a step to follow.
    if (slot === "shoes") for (const side of ["l", "r"]) figure.bones.get(`calf_${side}`)!.rotateX(0.2);
    figure.group.updateMatrixWorld(true);
    expect(at(0).distanceTo(before)).toBeGreaterThan(0.001);
  });

  it.each(GARMENTS)("$slug fits the garment budget and has sound weights", async ({ modelUrl, slot }) => {
    const mesh = (await readGlb(modelUrl)).getObjectByProperty("type", "SkinnedMesh") as SkinnedMesh;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, BufferAttribute>;
    expect(mesh.geometry.index!.count / 3).toBeLessThanOrEqual(15_000);
    expect(Array.isArray(mesh.material)).toBe(false);

    const slots = [0, 1, 2, 3];
    let worstSum = 0;
    let strayTrunk = 0;
    for (let i = 0; i < position!.count; i++) {
      const weights = slots.map((c) => skinWeight!.getComponent(i, c));
      worstSum = Math.max(worstSum, Math.abs(weights.reduce((a, b) => a + b) - 1));
      // A trouser leg follows the leg inside it. If part of it follows the hips, it stays behind.
      if (slot !== "bottom" || position!.getY(i) > 0.67) continue;
      slots.forEach((c) => {
        const bone = mesh.skeleton.bones[skinIndex!.getComponent(i, c)]!.name;
        if (!/^(thigh|calf)_/.test(bone)) strayTrunk = Math.max(strayTrunk, weights[c]!);
      });
    }
    expect(worstSum).toBeLessThan(1e-3);
    expect(strayTrunk).toBeLessThan(1e-3);
  });

  it.each([
    ["faded-baggy-jeans", 0.7],
    ["vintage-wash-baggy-jeans", 0.7],
    ["ripped-double-knee-jeans", 0.7],
    ["zip-pocket-baggy-cargos", 0.655],
    ["ripped-camo-cargos", 0.667],
    ["double-knee-jorts", 0.615],
  ])("never lets one part of the %s follow both legs", async (slug, crotch) => {
    const mesh = (await readGlb(`/models/test/${slug}.glb`)).getObjectByProperty("type", "SkinnedMesh") as SkinnedMesh;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, BufferAttribute>;
    let mixed = 0;
    for (let i = 0; i < position!.count; i++) {
      // Above this is the crotch seam, whose centre line belongs to both legs equally.
      if (position!.getY(i) > crotch) continue;
      const pull = { l: 0, r: 0 };
      for (let c = 0; c < 4; c++) {
        const side = mesh.skeleton.bones[skinIndex!.getComponent(i, c)]!.name.at(-1);
        if (side === "l" || side === "r") pull[side] += skinWeight!.getComponent(i, c);
      }
      mixed = Math.max(mixed, Math.min(pull.l, pull.r));
    }
    expect(mixed).toBeLessThan(1e-3);
  });

  it.each(tops.flatMap((top) => trousers.map((slug) => [slug, top])))("keeps the %s inside the %s through the whole idle", async (slug, shirt) => {
    const { worn, posed, play } = await wearing(shirt!, slug!);
    const [top, trousers] = worn;
    const poking: string[] = [];
    play((k) => {
      const shell = new BufferGeometry().setFromPoints(
        Array.from({ length: top!.mesh.geometry.getAttribute("position").count }, (_, i) => posed(top!, i)),
      );
      shell.setIndex(top!.mesh.geometry.index);
      const cloth = new Mesh(shell, new MeshBasicMaterial({ side: DoubleSide }));
      for (let i = 0; i < trousers!.mesh.geometry.getAttribute("position").count; i += 5) {
        const at = posed(trousers!, i);
        // The tops' hems hang at about 0.82 m or lower. Everything of the trousers above it must be covered.
        if (at.y < 0.845) continue;
        const outward = new Vector3(at.x, 0, at.z).normalize();
        if (new Raycaster(at, outward, 0, 0.4).intersectObject(cloth).length === 0) poking.push(`${k}: ${at.toArray().map((v) => v.toFixed(2))}`);
      }
    });
    expect(poking).toEqual([]);
  }, 30_000);

  it.each(["faded-zip-hoodie", "ripped-faded-zip-hoodie", "colour-block-windbreaker"])("keeps the jeans inside the %s, and its hood or collar clear of the helmet, through the whole idle", async (slug) => {
    const { figure, worn, posed, play } = await wearing(slug, "faded-baggy-jeans");
    const [hoodie, jeans] = worn;
    const helmets = figure.helmet.group.children as Mesh[];
    expect(helmets.length).toBeGreaterThan(0);
    const problems: string[] = [];
    play((k) => {
      const points = Array.from({ length: hoodie!.mesh.geometry.getAttribute("position").count }, (_, i) => posed(hoodie!, i));
      const shell = new BufferGeometry().setFromPoints(points);
      shell.setIndex(hoodie!.mesh.geometry.index);
      const cloth = new Mesh(shell, new MeshBasicMaterial({ side: DoubleSide }));
      const show = (at: Vector3) => `${k}: ${at.toArray().map((v) => v.toFixed(2))}`;
      for (let i = 0; i < jeans!.mesh.geometry.getAttribute("position").count; i += 5) {
        const at = posed(jeans!, i);
        if (at.y < 0.86) continue;
        const outward = new Vector3(at.x, 0, at.z).normalize();
        if (new Raycaster(at, outward, 0, 0.4).intersectObject(cloth).length === 0) problems.push(`jeans ${show(at)}`);
      }
      for (const helmet of helmets) {
        const position = helmet.geometry.getAttribute("position");
        const shape = new BufferGeometry().setFromPoints(
          Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(helmet.matrixWorld)),
        );
        shape.setIndex(helmet.geometry.index);
        shape.computeBoundingBox();
        const solid = new Mesh(shape, new MeshBasicMaterial({ side: DoubleSide }));
        for (const at of points) {
          if (!shape.boundingBox!.containsPoint(at) || at.y < 1.56) continue;
          const hits = new Set(new Raycaster(at, new Vector3(0.05, 1, 0.03).normalize()).intersectObject(solid).map((hit) => hit.distance.toFixed(5)));
          if (hits.size % 2 === 1) problems.push(`hood ${show(at)}`);
        }
      }
    });
    expect(problems).toEqual([]);
  }, 30_000);

  const shortSleeved = GARMENTS.filter(({ shortSleeves }) => shortSleeves).map(({ slug }) => slug);
  it.each(shortSleeved)("never shows the arms through the short sleeves of the %s", async (slug) => {
    const { figure, worn, posed, play, react, turnRound } = await wearing(slug);
    figure.setHidden(new Set(), true);
    const arms = figure.meshes.filter((mesh) => /^(upper_arms|forearms)$/.test(mesh.userData.part));
    const { attributes, index } = worn[0]!.mesh.geometry;
    // Cloth well below the sleeves is never in front of the arm. Leaving it out makes this much quicker.
    const near: number[] = [];
    const needed: boolean[] = [];
    for (let i = 0; i < index!.count; i += 3) {
      const corners = [0, 1, 2].map((c) => index!.getX(i + c));
      if (corners.every((c) => attributes.position!.getY(c) < 1)) continue;
      near.push(...corners);
      for (const c of corners) needed[c] = true;
    }
    const poking: string[] = [];
    let checked = 0;
    /** The sleeve itself, and not the body beside its seam, which gives with the arm. */
    const names = worn[0]!.mesh.skeleton.bones.map(({ name }) => name);
    const sleeve = Array.from({ length: attributes.position!.count }, (_, i) => {
      let follows = 0;
      for (let c = 0; c < 4; c++) if (/arm_[lr]$/.test(names[attributes.skinIndex!.getComponent(i, c)]!)) follows += attributes.skinWeight!.getComponent(i, c);
      return follows > 0.9 ? Math.sign(attributes.position!.getX(i)) : 0;
    });
    // Where a point sits is measured on the figure at rest: a bent elbow brings the bare forearm level with the sleeve.
    const [shoulder, hand] = [new Vector3(...jointAt("upper_arm_l")), new Vector3(...jointAt("hand_l"))];
    const along = hand.sub(shoulder).normalize();
    const place = (position: BufferAttribute, i: number) => {
      const out = new Vector3().fromBufferAttribute(position, i);
      out.setX(Math.abs(out.x)).sub(shoulder);
      const t = out.dot(along);
      out.addScaledVector(along, -t);
      return { t, sector: Math.floor((Math.atan2(out.z, out.x) / Math.PI + 1) * 7.999), inwards: out.x / out.length() < -0.3 };
    };
    /** How far down the arm the sleeve reaches, all the way round: its edge is not level. */
    const reach = new Array<number>(16).fill(0);
    sleeve.forEach((side, i) => {
      if (!side) return;
      const { t, sector } = place(attributes.position as BufferAttribute, i);
      reach[sector] = Math.max(reach[sector]!, t);
    });
    const hems = reach.map((t, k) => Math.min(t, reach[(k + 1) % 16]!, reach[(k + 15) % 16]!) - 0.01);
    const look = (moment: number | string) => {
      // Skinned meshes only notice that the figure has turned when this is called.
      figure.group.updateMatrixWorld(true);
      const toCharacter = figure.group.matrixWorld.clone().invert();
      const points = Array.from({ length: attributes.position!.count }, (_, i) => (needed[i] ? posed(worn[0]!, i) : new Vector3(0, -1, 0)));
      const shell = new BufferGeometry().setFromPoints(points);
      shell.setIndex(near);
      const cloth = new Mesh(shell, new MeshBasicMaterial({ side: DoubleSide }));
      // The cloth cut into level slices, 2 mm apart, as lines seen from above. Made only for the heights that are needed.
      const slab = (y: number) => Math.floor(y * 100);
      const slabs = new Map<number, number[]>();
      for (let i = 0; i < near.length; i += 3) {
        const heights = [0, 1, 2].map((c) => points[near[i + c]!]!.y);
        for (let s = slab(Math.min(...heights)); s <= slab(Math.max(...heights)); s++) {
          const list = slabs.get(s);
          if (list) list.push(i);
          else slabs.set(s, [i]);
        }
      }
      const slices = new Map<number, number[]>();
      const slice = (height: number) => {
        const key = Math.round(height * 500);
        const y = key / 500 + 1e-6;
        if (!slices.has(key)) {
          const lines: number[] = [];
          for (const i of slabs.get(slab(y)) ?? []) {
            for (let c = 0; c < 3; c++) {
              const [a, b] = [points[near[i + c]!]!, points[near[i + ((c + 1) % 3)]!]!];
              if (a.y > y === b.y > y) continue;
              const part = (y - a.y) / (b.y - a.y);
              lines.push(a.x + (b.x - a.x) * part, a.z + (b.z - a.z) * part);
            }
          }
          slices.set(key, lines);
        }
        return slices.get(key)!;
      };
      for (const side of [1, -1]) {
        const [from, to] = ["upper_arm", "forearm"].map((name) =>
          new Vector3().setFromMatrixPosition(figure.bones.get(`${name}_${side > 0 ? "l" : "r"}`)!.matrixWorld).applyMatrix4(toCharacter),
        ) as [Vector3, Vector3];
        const down = to.clone().sub(from).normalize();
        for (const arm of arms) {
          const position = arm.geometry.getAttribute("position") as BufferAttribute;
          for (let i = 0; i < position.count; i += 3) {
            if (Math.sign(position.getX(i)) !== side) continue;
            const { t, sector, inwards } = place(position, i);
            const hem = hems[sector]!;
            if (t < 0.03 || t > hem) continue;
            // Facing the body, the edge of the sleeve rises to the armpit and the arm below it is bare.
            if (t > 0.2 && inwards) continue;
            const at = arm.applyBoneTransform(i, new Vector3().fromBufferAttribute(position, i));
            const out = at.clone().sub(from);
            out.addScaledVector(down, -out.dot(down)).normalize();
            const lines = slice(at.y);
            checked++;
            // Looks at this point from all round. Cloth has to be in the way.
            const seen = Array.from({ length: 16 }, (_, k) => (k / 8) * Math.PI).some((angle) => {
              const [dx, dz] = [Math.sin(angle), Math.cos(angle)];
              if (dx * out.x + dz * out.z < 0.35) return false;
              for (let l = 0; l < lines.length; l += 4) {
                const [ax, az, bx, bz] = [lines[l]! - at.x, lines[l + 1]! - at.z, lines[l + 2]! - at.x, lines[l + 3]! - at.z];
                const [a, b] = [ax * dz - az * dx, bx * dz - bz * dx];
                if (a > 0 === b > 0) continue;
                const part = a / (a - b);
                if ((ax + (bx - ax) * part) * dx + (az + (bz - az) * part) * dz > 0) return false;
              }
              return true;
            });
            // A raised arm also shows a little way into the opening. That is fine while the sleeve is still outside it.
            const inside = () =>
              t > hem - 0.09 &&
              [0, 0.01].some((up) => new Raycaster(at.clone().addScaledVector(down, -up), out, 0, 0.2).intersectObject(cloth).length > 0);
            if (seen && !inside()) poking.push(`${moment}: ${(t * 100).toFixed(0)} cm down the ${side > 0 ? "left" : "right"} arm`);
          }
        }
      }
    };
    play(look);
    for (const side of ["left", "right"] as const) {
      for (const slot of ["top", "bottom", "outer"] as const) react(slot, side, look);
      // A tee that takes a hoodie's place cuts in on the shrug.
      for (const shrugged of [0.4, 1]) react("top", side, look, shrugged);
    }
    turnRound(look);
    expect(checked).toBeGreaterThan(10_000);
    expect([...new Set(poking)]).toEqual([]);
  }, 60_000);

  it.each(trousers)("keeps the shoes from poking through the %s", async (slug) => {
    const { figure, worn, posed, play } = await wearing(slug);
    const cloth = worn[0]!;
    const feet = figure.meshes.filter((mesh) => mesh.userData.part === "feet");
    expect(feet.length).toBeGreaterThan(0);
    const pose = (mesh: SkinnedMesh) => {
      const position = mesh.geometry.getAttribute("position");
      return Array.from({ length: position.count }, (_, i) => mesh.applyBoneTransform(i, new Vector3().fromBufferAttribute(position, i)));
    };

    let inside = 0;
    play(() => {
      const shoes = feet.map((foot) => {
        const shape = new BufferGeometry().setFromPoints(pose(foot));
        shape.setIndex(foot.geometry.index);
        return new Mesh(shape, new MeshBasicMaterial({ side: DoubleSide }));
      });
      for (let i = 0; i < cloth.mesh.geometry.getAttribute("position").count; i++) {
        const at = posed(cloth, i);
        // Cloth inside a shoe crosses its surface an odd number of times on the way out.
        if (at.y > 0.12) continue;
        const ray = new Raycaster(at, new Vector3(0.05, -1, 0.03).normalize());
        if (shoes.some((shoe) => new Set(ray.intersectObject(shoe).map((hit) => hit.distance.toFixed(5))).size % 2 === 1)) inside++;
      }
    });
    expect(inside).toBe(0);
  }, 30_000);

  const short = GARMENTS.filter(({ slot, hides }) => slot === "bottom" && !hides.includes("calves")).map(({ slug }) => slug);
  it.each(short)("never shows the bare knees through the %s", async (slug) => {
    const { figure, worn, posed, play, react, turnRound } = await wearing(slug);
    const cloth = worn[0]!;
    const calves = figure.meshes.filter((mesh) => mesh.userData.part === "calves");
    const { position } = cloth.mesh.geometry.attributes;
    const index = cloth.mesh.geometry.index!;
    // Only the cloth around the lower legs matters here, and leaving the rest out is much quicker.
    const near: number[] = [];
    let hem = Infinity;
    for (let i = 0; i < position!.count; i++) hem = Math.min(hem, position!.getY(i));
    for (let i = 0; i < index.count; i += 3) {
      const corners = [0, 1, 2].map((c) => index.getX(i + c));
      if (corners.some((c) => position!.getY(c) < 0.6)) near.push(...corners);
    }
    const used = new Set(near);
    const poking = new Set<string>();
    let checked = 0;
    const look = (moment: number | string) => {
      figure.group.updateMatrixWorld(true);
      const toCharacter = figure.group.matrixWorld.clone().invert();
      const shell = new BufferGeometry().setFromPoints(Array.from({ length: position!.count }, (_, i) => (used.has(i) ? posed(cloth, i) : new Vector3())));
      shell.setIndex(near);
      // One leg at a time: the other leg's cloth must not count as cover, and half the cloth is twice as quick.
      const legs = [1, -1].map((side) => {
        const leg = shell.clone();
        leg.setIndex(near.filter((_, k) => position!.getX(near[k - (k % 3)]!) * side > 0));
        return new Mesh(leg, new MeshBasicMaterial({ side: DoubleSide }));
      });
      for (const calf of calves) {
        const bare = calf.geometry.getAttribute("position");
        // The regions share one list of points, so only those this one draws count.
        for (const i of [...new Set(calf.geometry.index!.array)].filter((_, k) => k % 2 === 0)) {
          // The hem is not level, so the last centimetres of the leg above it may already show.
          if (bare.getY(i) < hem + 0.04) continue;
          const side = bare.getX(i) > 0 ? "l" : "r";
          const [knee, foot] = ["calf", "foot"].map((name) =>
            new Vector3().setFromMatrixPosition(figure.bones.get(`${name}_${side}`)!.matrixWorld).applyMatrix4(toCharacter),
          ) as [Vector3, Vector3];
          const down = foot.sub(knee).normalize();
          const at = calf.applyBoneTransform(i, new Vector3().fromBufferAttribute(bare, i));
          const out = at.clone().sub(knee);
          out.addScaledVector(down, -out.dot(down)).normalize();
          checked++;
          if (new Raycaster(at, out, 0, 0.3).intersectObject(legs[side === "l" ? 0 : 1]!).length === 0) poking.add(`${moment}: ${side} knee, ${(bare.getY(i) * 100).toFixed(0)} cm up`);
        }
      }
    };
    play(look);
    for (const side of ["left", "right"] as const) for (const slot of ["top", "bottom", "outer", "shoes"] as const) react(slot, side, look);
    turnRound(look);
    expect(checked).toBeGreaterThan(1000);
    expect([...poking]).toEqual([]);
  }, 60_000);

  it("refuses a garment made for a different skeleton", () => {
    expect(() => attachToSkeleton(fakeModel("tail"), createStandIn().bones)).toThrow("tail");
  });
});

describe("swapping", () => {
  it("shades the bottoms under the hem of the top that is on", async () => {
    const { bones, group } = createStandIn();
    const springs = new Springs(bones);
    const wardrobe = new Wardrobe({ bones, body: group, springs, setHidden: () => {}, load: readGlb });
    const top = GARMENTS.find((item) => item.slug === "tribal-long-sleeve")!;
    expect(springs.bottom.cover.value).toBe(UNCOVERED);
    await wardrobe.wear("top", top);
    // Its hem hangs over the hips, well above the knee.
    expect(springs.bottom.cover.value).toBeGreaterThan(0.75);
    expect(springs.bottom.cover.value).toBeLessThan(0.9);
    await wardrobe.wear("top", undefined);
    expect(springs.bottom.cover.value).toBe(UNCOVERED);
  });

  it.each([["faded-zip-hoodie", 0.841], ["ripped-faded-zip-hoodie", 0.841], ["colour-block-windbreaker", 0.852]] as const)("shows a white undershirt at the neck and hem of the %s, and a shirt's own colours once it replaces the hoodie", async (slug, band) => {
    const { bones, group } = createStandIn();
    const springs = new Springs(bones);
    const wardrobe = new Wardrobe({ bones, body: group, springs, setHidden: () => {}, load: readGlb });
    const item = (slug: string) => GARMENTS.find((garment) => garment.slug === slug)!;
    await wardrobe.wear("top", item("tribal-long-sleeve"));
    expect(springs.top.tuck.value.toArray()).toEqual([0, 0.015, 0]);
    const topHem = springs.bottom.cover.value;
    await wardrobe.wear("outer", item(slug));
    const { x: neck, y: from, z: white } = springs.top.tuck.value;
    expect(neck).toBeGreaterThan(0);
    expect(white).toBe(1);
    // The top has to be the longer one, or no white would show below the band.
    expect(from - topHem).toBeGreaterThan(0.03);
    // The white starts at the band. A long zip pull once counted as the hem and left a gap.
    expect(from).toBeCloseTo(band, 2);
    // The undershirt hangs from a ring the size of the hips.
    const { z: halfWidth, w: halfDepth } = springs.top.grip.value;
    expect(halfWidth).toBeGreaterThan(0.15);
    expect(halfDepth).toBeGreaterThan(0.13);
    expect(springs.outer.tuck.value.x).toBe(0);
    await Promise.all([wardrobe.wear("top", item("suede-star-tee")), wardrobe.wear("outer", undefined)]);
    expect(springs.top.tuck.value.z).toBe(0);
    expect(springs.top.tuck.value.x).toBe(0);
  });

  it("wears a shirt or a hoodie, never both, and stays dressed while they swap", async () => {
    const { load, finish } = manualLoads();
    const { body, wardrobe } = setUp(load);
    const tee = garment("tee");
    const hoodie = { ...garment("hoodie", "outer"), undershirt: garment("under") };
    const change = (top?: Garment, outer?: Garment) => Promise.all([wardrobe.wear("top", top), wardrobe.wear("outer", outer)]);

    const first = change(tee);
    finish("tee");
    await first;
    const shirt = body.children[0];

    const second = change(undefined, hoodie);
    await new Promise((done) => setTimeout(done));
    expect(body.children).toEqual([shirt]);
    finish("under");
    finish("hoodie");
    await second;
    // The hoodie and its undershirt.
    expect(body.children).toHaveLength(2);
    expect(body.children).not.toContain(shirt);

    await change(tee);
    expect(body.children).toEqual([shirt]);
    await change(undefined, hoodie);
    await change();
    expect(body.children).toEqual([]);
  });

  it("keeps the shirt on if the hoodie can't load, and still lets it be taken off", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { load, finish, fail } = manualLoads();
    const { body, wardrobe } = setUp(load);
    const first = wardrobe.wear("top", garment("tee"));
    finish("tee");
    await first;
    const second = Promise.all([wardrobe.wear("top", undefined), wardrobe.wear("outer", garment("hoodie", "outer"))]);
    fail("hoodie");
    await second;
    expect(body.children).toHaveLength(1);
    await Promise.all([wardrobe.wear("top", undefined), wardrobe.wear("outer", undefined)]);
    expect(body.children).toEqual([]);
  });

  it("keeps the old garment on until the new one is ready", async () => {
    const { load, finish } = manualLoads();
    const { body, wardrobe, hidden } = setUp(load);
    const first = wardrobe.wear("top", garment("a"));
    finish("a");
    await first;
    const worn = body.children[0];

    const second = wardrobe.wear("top", garment("b", "top", ["torso", "forearms"]));
    expect(body.children).toEqual([worn]);
    expect(hidden()).toEqual(new Set(["torso"]));

    finish("b");
    await second;
    expect(body.children).toHaveLength(1);
    expect(body.children[0]).not.toBe(worn);
    expect(hidden()).toEqual(new Set(["torso", "forearms"]));
  });

  it("ends on the last choice, whatever order the loads finish in", async () => {
    const { load, finish } = manualLoads();
    const { body, wardrobe, onStatus } = setUp(load);
    const all = ["a", "b", "c"].map((slug) => wardrobe.wear("top", garment(slug)));
    finish("c");
    await all[2];
    const last = body.children[0];
    finish("a");
    finish("b");
    await Promise.all(all);
    expect(body.children).toEqual([last]);
    expect(onStatus.mock.calls.filter(([, status]) => status === "worn")).toHaveLength(1);
  });

  it("keeps the old garment when a load fails, and can try again", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { load, finish, fail } = manualLoads();
    const { body, wardrobe, onStatus } = setUp(load);
    const first = wardrobe.wear("top", garment("a"));
    finish("a");
    await first;
    const worn = body.children[0];

    const broken = wardrobe.wear("top", garment("b"));
    fail("b");
    await broken;
    expect(body.children).toEqual([worn]);
    expect(onStatus).toHaveBeenLastCalledWith("top", "failed");

    const again = wardrobe.wear("top", garment("b"));
    finish("b");
    await again;
    expect(onStatus).toHaveBeenLastCalledWith("top", "worn");
  });

  it("shows the body again when a slot is emptied", async () => {
    const { wardrobe, body, hidden } = setUp(async () => fakeModel());
    await wardrobe.wear("top", garment("a"));
    await wardrobe.wear("bottom", garment("b", "bottom", ["hips"]));
    await wardrobe.wear("top", undefined);
    expect(body.children).toHaveLength(1);
    expect(hidden()).toEqual(new Set(["hips"]));
  });

  it("remembers recent garments, frees old ones, and never frees what is worn", async () => {
    const freed: string[] = [];
    const load = vi.fn<LoadModel>(async (url) => {
      const model = fakeModel();
      (model.children[1] as SkinnedMesh).geometry.addEventListener("dispose", () => freed.push(url));
      return model;
    });
    const { wardrobe } = setUp(load);
    await wardrobe.wear("bottom", garment("jean", "bottom"));
    for (let i = 0; i < 10; i++) await wardrobe.wear("top", garment(`top-${i}`));
    await Promise.resolve();
    expect(freed).toEqual(["top-0", "top-1", "top-2"]);

    load.mockClear();
    await wardrobe.wear("top", garment("top-8"));
    expect(load).not.toHaveBeenCalled();
  });

  it("ignores loads that finish after it is thrown away", async () => {
    const { load, finish } = manualLoads();
    const { body, wardrobe } = setUp(load);
    const late = wardrobe.wear("top", garment("a"));
    wardrobe.dispose();
    finish("a");
    await late;
    expect(body.children).toHaveLength(0);
  });
});
