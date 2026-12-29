import { Group, Material, Mesh, Skeleton, SkinnedMesh, Texture, type Bone, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Garment } from "@/lib/garments";
import type { Slot, SlotStatus } from "@/store/outfit";
import { UNCOVERED, loosen, type Springs } from "./idle/springs";
import type { Region } from "./skeleton";

/** How many loaded garments to keep, so going back to a recent one is instant. */
const KEEP = 8;

export type LoadModel = (url: string) => Promise<Object3D>;

const loader = new GLTFLoader();
const loadGlb: LoadModel = async (url) => (await loader.loadAsync(url)).scene;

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
  setHidden: (regions: ReadonlySet<Region>) => void;
  onStatus?: (slot: Slot, status: SlotStatus | undefined) => void;
  /** Moves the loose cloth. Without it garments only follow the body. */
  springs?: Springs;
  /** Gets a garment ready to draw before it is shown, so the swap doesn't stutter. */
  prepare?: (model: Object3D) => Promise<unknown>;
  load?: LoadModel;
};

/** Loads garments and swaps them. The old one stays on until the new one is completely ready. */
export class Wardrobe {
  private cache = new Map<string, Promise<Group>>();
  private worn = new Map<Slot, { garment: Garment; model: Group }>();
  private wanted = new Map<Slot, string | undefined>();
  /** Goes up on dispose, so loads that finish afterwards are thrown away. */
  private life = 0;

  constructor(private options: Options) {}

  /** Resolves once this change has finished, failed, or been replaced by a newer one. Never rejects. */
  async wear(slot: Slot, garment: Garment | undefined): Promise<void> {
    const { onStatus } = this.options;
    if (this.wanted.has(slot) && this.wanted.get(slot) === garment?.slug) return;
    this.wanted.set(slot, garment?.slug);
    const life = this.life;
    const current = () => this.life === life && this.wanted.get(slot) === garment?.slug;

    if (!garment) {
      this.put(slot, undefined);
      onStatus?.(slot, undefined);
      return;
    }
    onStatus?.(slot, "loading");
    try {
      const model = await this.fetch(garment);
      if (!current()) return;
      this.put(slot, { garment, model });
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

  /** Swaps in one step between frames, so there is never a frame with nothing on. */
  private put(slot: Slot, next: { garment: Garment; model: Group } | undefined) {
    this.worn.get(slot)?.model.removeFromParent();
    if (next) {
      this.options.body.add(next.model);
      this.worn.set(slot, next);
    } else {
      this.worn.delete(slot);
    }
    if (this.options.springs) {
      const over = this.worn.get("top")?.model.userData.hem as number | undefined;
      this.options.springs.bottom.cover.value = over ?? UNCOVERED;
    }
    this.options.setHidden(new Set([...this.worn.values()].flatMap(({ garment }) => garment.hides)));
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
      if (springs) {
        const sway = garment.slot === "bottom" ? springs.bottom : springs.top;
        attached.userData.hem = Math.min(...attached.children.map((mesh) => loosen(mesh as SkinnedMesh, garment.slot, sway)));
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
    const inUse = new Set([...[...this.worn.values()].map(({ garment }) => garment.slug), ...this.wanted.values()]);
    for (const [slug, model] of this.cache) {
      if (this.cache.size <= KEEP) return;
      if (inUse.has(slug)) continue;
      this.cache.delete(slug);
      void model.then(disposeModel, () => {});
    }
  }
}
