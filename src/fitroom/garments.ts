import { Group, Material, Mesh, Skeleton, SkinnedMesh, Texture, Vector4, type Bone, type Object3D } from "three";
import type { Garment } from "@/lib/garments";
import { sharesLayer, type Slot, type SlotStatus } from "@/store/outfit";
import { UNCOVERED, loosen, type Springs } from "./idle/springs";
import { loadGlb } from "./loader";
import { makeRoom, prepareRoom } from "./shoeRoom";
import type { Region } from "./skeleton";

/** How many loaded garments to keep, so going back to a recent one is instant. */
const KEEP = 8;

/** How far up inside the outer hem a top is still drawn, and how much narrower an undershirt is, in metres. */
const TUCKED = 0.015;
const INSIDE = new Vector4(0, 0, 0.005, 0.005);

export type LoadModel = (url: string) => Promise<Object3D>;

/** Points a garment at the avatar's bones, so it moves with the body. Its own bones are dropped. */
export function attachToSkeleton(model: Object3D, avatarBones: ReadonlyMap<string, Bone>): Group {
  const meshes: SkinnedMesh[] = [];
  model.updateMatrixWorld(true);
  model.traverse((object) => {
    if (object instanceof SkinnedMesh) meshes.push(object);
  });
  if (meshes.length === 0) throw new Error("Garment has no skinned mesh");

  const worn = new Group();
  for (const mesh of meshes) {
    // The exporter may drop or reorder joints, so match by NAME, never by index.
    const bones = mesh.skeleton.bones.map((bone) => {
      const match = avatarBones.get(bone.name);
      if (!match) throw new Error(`Garment bone missing on avatar: ${bone.name}`);
      return match;
    });
    mesh.bind(new Skeleton(bones, mesh.skeleton.boneInverses), mesh.bindMatrix);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // Keep weave and print sharp where the cloth turns away from the camera.
    for (const value of [mesh.material].flat().flatMap((material) => Object.values(material))) if (value instanceof Texture) value.anisotropy = 8;
    mesh.frustumCulled = false;
    worn.add(mesh);
  }
  return worn;
}

function disposeModel(model: Object3D) {
  model.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    if (object instanceof SkinnedMesh) object.skeleton.dispose();
    object.customDepthMaterial?.dispose();
    const materials: Material[] = [object.material].flat();
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
      material.dispose();
    }
  });
}

type Options = {
  bones: ReadonlyMap<string, Bone>;
  /** Worn garments are added here. */
  body: Object3D;
  setHidden: (regions: ReadonlySet<Region>, shortSleeves?: boolean) => void;
  onStatus?: (slot: Slot, status: SlotStatus | undefined) => void;
  /** Moves the loose cloth. Without it garments only follow the body. */
  springs?: Springs;
  /** Gets a garment ready to draw before it is shown, so the swap doesn't stutter. */
  prepare?: (model: Object3D) => Promise<unknown>;
  load?: LoadModel;
};

type Worn = { garment: Garment; model: Group };

/** Loads garments and swaps them. The old one stays on until the new one is completely ready. */
export class Wardrobe {
  private cache = new Map<string, Promise<Group>>();
  private worn = new Map<Slot, Worn>();
  private wanted = new Map<Slot, Garment | undefined>();
  /** Goes up on dispose, so loads that finish afterwards are thrown away. */
  private life = 0;

  constructor(private options: Options) {}

  /** Resolves once this change has finished, failed, or been replaced by a newer one. Never rejects. */
  async wear(slot: Slot, garment: Garment | undefined): Promise<void> {
    const { onStatus } = this.options;
    if (this.wanted.has(slot) && this.wanted.get(slot)?.slug === garment?.slug) return;
    this.wanted.set(slot, garment);
    const life = this.life;
    const current = () => this.life === life && this.wanted.get(slot)?.slug === garment?.slug;

    if (!garment) {
      onStatus?.(slot, undefined);
      const other = sharesLayer(slot);
      if (other) {
        // Swapping a shirt for a hoodie empties one slot as it fills the other, in either order. Let both arrive,
        // then leave this one on until the other has loaded and takes its place.
        await Promise.resolve();
        if (!current() || this.wanted.get(other)) return;
      }
      this.put(slot, undefined);
      return;
    }
    onStatus?.(slot, "loading");
    try {
      const { undershirt } = garment;
      const [model, under] = await Promise.all([this.fetch(garment), undershirt && this.fetch(undershirt)]);
      await this.fitShoes(slot, model, current);
      if (!current()) return;
      this.put(slot, { garment, model }, undershirt && under && { garment: undershirt, model: under });
      onStatus?.(slot, "worn");
    } catch (error) {
      if (!current()) return;
      console.warn(`Could not load ${garment.slug}`, error);
      // Forget the choice, so picking it again retries. Whatever was on stays on.
      this.wanted.delete(slot);
      onStatus?.(slot, "failed");
    }
  }

  dispose() {
    this.life++;
    for (const { model } of this.worn.values()) model.removeFromParent();
    this.worn.clear();
    this.wanted.clear();
    for (const model of this.cache.values()) void model.then(disposeModel, () => {});
    this.cache.clear();
    this.options.setHidden(new Set());
  }

  /** Works out how trousers and shoes sit together while the old piece is still on, so the swap itself is instant. */
  private async fitShoes(slot: Slot, model: Group, current: () => boolean) {
    if (slot !== "bottom" && slot !== "shoes") return;
    const other = () => this.worn.get(slot === "bottom" ? "shoes" : "bottom")?.model;
    let done: Group | undefined;
    // The other piece can change in the meantime.
    for (let next = other(); next && next !== done && current(); next = other()) {
      done = next;
      const [bottoms, shoes] = (slot === "bottom" ? [model, next] : [next, model]).map(({ children }) => children as SkinnedMesh[]);
      for (const mesh of bottoms!) await prepareRoom(mesh, shoes![0]!);
    }
  }

  /** Swaps in one step between frames, so there is never a frame with nothing on. */
  private put(slot: Slot, next: Worn | undefined, undershirt?: Worn) {
    for (const old of [slot, sharesLayer(slot)]) {
      if (!old) continue;
      this.worn.get(old)?.model.removeFromParent();
      this.worn.delete(old);
    }
    if (undershirt) this.worn.set("top", undershirt);
    if (next) this.worn.set(slot, next);
    for (const item of [undershirt, next]) if (item) this.options.body.add(item.model);
    const [bottoms, shoes] = (["bottom", "shoes"] as const).map((each) => this.worn.get(each)?.model.children as SkinnedMesh[] | undefined);
    for (const mesh of bottoms ?? []) makeRoom(mesh, shoes?.[0]);
    if (this.options.springs) {
      const { top, bottom } = this.options.springs;
      const outer = this.worn.get("outer");
      const hems = [this.worn.get("top"), outer].flatMap((item) => (item ? [item.model.userData.hem as number] : []));
      bottom.cover.value = Math.min(UNCOVERED, ...hems);
      // Under a closed outer layer only the top's collar shows, and whatever hangs out below.
      const { hem = 0, ring } = (outer?.model.userData ?? {}) as { hem?: number; ring?: Vector4 };
      const white = Boolean(outer?.garment.undershirt);
      top.tuck.value.set(outer?.garment.closed ?? 0, hem + TUCKED, white ? 1 : 0);
      if (ring) top.grip.value.copy(ring).sub(INSIDE);
    }
    const worn = [...this.worn.values()].map(({ garment }) => garment);
    this.options.setHidden(new Set(worn.flatMap(({ hides }) => hides)), worn.some(({ shortSleeves }) => shortSleeves));
    this.trim();
  }

  private fetch(garment: Garment): Promise<Group> {
    const { load = loadGlb, bones, prepare, springs } = this.options;
    const found = this.cache.get(garment.slug);
    if (found) {
      // Move to the end: the front of the map is the least recently used.
      this.cache.delete(garment.slug);
      this.cache.set(garment.slug, found);
      return found;
    }
    const model = load(garment.modelUrl).then(async (scene) => {
      const attached = attachToSkeleton(scene, bones);
      // Shoes are stiff: only cloth swings.
      if (springs && garment.slot !== "shoes") {
        const sway = garment.slot === "bottom" ? springs.bottom : garment.slot === "outer" ? springs.outer : springs.top;
        const edges = attached.children.map((mesh) => loosen(mesh as SkinnedMesh, garment.slot, sway));
        Object.assign(attached.userData, edges.reduce((a, b) => (b.hem < a.hem ? b : a)));
      }
      await prepare?.(attached);
      return attached;
    });
    this.cache.set(garment.slug, model);
    model.catch(() => {
      if (this.cache.get(garment.slug) === model) this.cache.delete(garment.slug);
    });
    return model;
  }

  private trim() {
    const inUse = new Set<string | undefined>();
    for (const { garment } of this.worn.values()) inUse.add(garment.slug);
    for (const garment of this.wanted.values()) inUse.add(garment?.slug).add(garment?.undershirt?.slug);
    for (const [slug, model] of this.cache) {
      if (this.cache.size <= KEEP) return;
      if (inUse.has(slug)) continue;
      this.cache.delete(slug);
      void model.then(disposeModel, () => {});
    }
  }
}
