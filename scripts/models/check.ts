import { Matrix4, SkinnedMesh, Vector3, type BufferAttribute } from "three";
import { BONE_NAMES, jointAt } from "../../src/fitroom/skeleton.ts";
import { MESHOPT, readShape, unpack } from "./glb.ts";

/** Limits for one garment. See the budgets in CLAUDE.md. */
export const LIMITS = { bytes: 1.5 * 1024 * 1024, triangles: 15_000, materials: 1, texture: 2048 };

/** Furthest a bone may be from where the avatar has it, in metres. */
const REST = 0.0005;

/** Width and height, read from the start of a WebP file. */
function webpSize(data: Uint8Array): [number, number] | undefined {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const kind = new TextDecoder().decode(data.subarray(12, 16));
  if (kind === "VP8X") return [1 + (view.getUint32(24, true) & 0xffffff), 1 + (view.getUint32(26, true) >>> 8)];
  if (kind === "VP8 ") return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff];
  if (kind === "VP8L") {
    const bits = view.getUint32(21, true);
    return [1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff)];
  }
}

export type Report = { bytes: number; triangles: number; problems: string[] };

/** Everything wrong with a garment model, in plain words. No problems means it can be worn. */
export async function checkGarment(file: Uint8Array): Promise<Report> {
  const problems: string[] = [];
  const report = { bytes: file.byteLength, triangles: 0, problems };
  if (file.byteLength > LIMITS.bytes) problems.push(`the file is ${(file.byteLength / 1024 / 1024).toFixed(2)} MB, over ${LIMITS.bytes / 1024 / 1024} MB`);

  let meshes: SkinnedMesh[];
  try {
    const { json, bin } = unpack(file);
    if (!json.extensionsUsed?.includes(MESHOPT)) problems.push("it has not been shrunk: run pnpm models:optimise");
    const materials = json.materials?.length ?? 0;
    if (materials > LIMITS.materials) problems.push(`it has ${materials} materials, over ${LIMITS.materials}`);
    for (const { name = "image", mimeType, bufferView } of json.images ?? []) {
      const { byteOffset = 0, byteLength } = json.bufferViews[bufferView]!;
      const size = mimeType === "image/webp" ? webpSize(bin.subarray(byteOffset, byteOffset + byteLength)) : undefined;
      if (!size) problems.push(`the ${name} image is not a readable WebP`);
      else if (Math.max(...size) > LIMITS.texture) problems.push(`the ${name} image is ${size.join(" x ")}, over ${LIMITS.texture}`);
    }
    meshes = [];
    const scene = await readShape(file);
    scene.updateMatrixWorld(true);
    scene.traverse((object) => {
      if (object instanceof SkinnedMesh) meshes.push(object);
    });
  } catch (error) {
    problems.push(`it cannot be read: ${(error as Error).message}`);
    return report;
  }

  if (meshes.length === 0) problems.push("nothing in it is attached to a skeleton");
  for (const mesh of meshes) {
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, BufferAttribute>;
    report.triangles += (mesh.geometry.index?.count ?? position!.count) / 3;

    const unknown = mesh.skeleton.bones.filter(({ name }) => !BONE_NAMES.includes(name)).map(({ name }) => name);
    if (unknown.length > 0) problems.push(`the avatar has no bone called ${unknown.join(", ")}`);
    // The pose the cloth was fitted in has to be the avatar's own, or it bends out of shape when worn.
    const moved = mesh.skeleton.bones.filter(({ name }, i) => {
      if (unknown.includes(name)) return false;
      const rest = new Matrix4().copy(mesh.skeleton.boneInverses[i]!).multiply(mesh.bindMatrix).invert();
      const { elements } = new Matrix4().makeTranslation(new Vector3(...jointAt(name)));
      return rest.elements.some((value, e) => Math.abs(value - elements[e]!) > REST);
    });
    if (moved.length > 0) problems.push(`these bones are not where the avatar has them: ${moved.map(({ name }) => name).join(", ")}`);

    let [broken, loose] = [0, 0];
    for (let i = 0; i < position!.count; i++) {
      let sum = 0;
      for (let c = 0; c < 4; c++) if (skinIndex!.getComponent(i, c) < mesh.skeleton.bones.length) sum += skinWeight!.getComponent(i, c);
      if (!Number.isFinite(position!.getX(i) + position!.getY(i) + position!.getZ(i))) broken++;
      if (!(Math.abs(sum - 1) < 0.01)) loose++;
    }
    if (broken > 0) problems.push(`${broken} points have no real position`);
    if (loose > 0) problems.push(`${loose} points are not fully attached to the bones`);
  }
  if (report.triangles > LIMITS.triangles) problems.push(`it has ${report.triangles} triangles, over ${LIMITS.triangles}`);
  return report;
}
