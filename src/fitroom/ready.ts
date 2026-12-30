import {
  BackSide,
  CubeTexture,
  Sphere,
  SkinnedMesh,
  DoubleSide,
  FrontSide,
  MeshDepthMaterial,
  Texture,
  Vector3,
  WebGLRenderTarget,
  type Camera,
  type Material,
  type Mesh,
  type Object3D,
  type Scene,
  type Side,
  type WebGLRenderer,
} from "three";

/** The renderer draws shadows from the far side of each surface. */
const SHADOW_SIDE: Record<Side, Side> = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide };

/**
 * Gets things ready for the graphics card before they are first drawn. It works on everything handed to it at once,
 * without holding up the page. Left to the first frame, each material would be prepared in turn with the page frozen.
 */
export class Ready {
  /** For the plain body and helmet, by whether it bends with the skeleton. */
  private shadows = new Map<boolean, MeshDepthMaterial>();
  private target = new WebGLRenderTarget(1, 1);

  constructor(
    private renderer: WebGLRenderer,
    private camera: Camera,
    private scene: Scene,
  ) {
    // Asked later, this would wait for everything the graphics card has been given to do.
    renderer.capabilities.getMaxAnisotropy();
  }

  async prepare(model: Object3D) {
    const { renderer, camera, scene } = this;
    const looks = renderer.compileAsync(model, camera, scene);
    const shadows = this.prepareShadows(model);
    model.traverse((object) => {
      // Only used to decide what to draw first. Working out the exact one goes through every point of the cloth.
      if (object instanceof SkinnedMesh) object.boundingSphere ??= new Sphere(new Vector3(0, 0.9, 0), 1.2);
      for (const material of [(object as Mesh).material ?? []].flat())
        for (const value of Object.values(material)) if (value instanceof Texture && !(value instanceof CubeTexture)) renderer.initTexture(value);
    });
    await Promise.all([looks, shadows]);
  }

  /** `compileAsync` leaves shadows out: they are drawn with materials of their own, into a picture instead of the screen. */
  private prepareShadows(model: Object3D) {
    const { renderer, camera, scene } = this;
    const swapped: [Mesh, Material | Material[]][] = [];
    model.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const { material } = mesh;
      let depth = mesh.customDepthMaterial as MeshDepthMaterial | undefined;
      if (!depth) {
        const kind = "isSkinnedMesh" in mesh;
        depth = this.shadows.get(kind) ?? new MeshDepthMaterial({ side: BackSide });
        this.shadows.set(kind, depth);
      } else {
        depth.side = SHADOW_SIDE[material.side];
        depth.map = (material as Partial<MeshDepthMaterial>).map ?? null;
      }
      swapped.push([mesh, material]);
      mesh.material = depth;
    });
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    const ready = renderer.compileAsync(model, camera, scene);
    renderer.setRenderTarget(before);
    for (const [mesh, material] of swapped) mesh.material = material;
    return ready;
  }

  dispose() {
    this.target.dispose();
    this.shadows.forEach((material) => material.dispose());
  }
}
