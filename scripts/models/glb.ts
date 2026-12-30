import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { Object3D } from "three";

export const MESHOPT = "EXT_meshopt_compression";

type Extensions = { extensions?: Record<string, Record<string, unknown>> };
export type View = Extensions & { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; target?: number };
export type Accessor = { bufferView: number; byteOffset?: number; componentType: number; normalized?: boolean; count: number; type: string; min?: number[]; max?: number[] };
export type Gltf = {
  buffers: (Extensions & { byteLength: number })[];
  bufferViews: View[];
  accessors: Accessor[];
  meshes: { primitives: { attributes: Record<string, number>; indices?: number; material?: number }[] }[];
  materials?: unknown[];
  images?: { name?: string; mimeType: string; bufferView: number }[];
  nodes: { name?: string }[];
  skins?: { joints: number[] }[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
};

/** Splits a GLB into its description and its data. */
export function unpack(file: Uint8Array): { json: Gltf; bin: Uint8Array } {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (file.byteLength < 28 || view.getUint32(0, true) !== 0x46546c67) throw new Error("not a GLB file");
  if (view.getUint32(8, true) !== file.byteLength) throw new Error("the file is cut short");
  const length = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(file.subarray(20, 20 + length))) as Gltf;
  return { json, bin: file.subarray(28 + length) };
}

const padded = (length: number) => Math.ceil(length / 4) * 4;

export function pack(json: Gltf, bin: Uint8Array): Uint8Array {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const [jsonSize, binSize] = [padded(text.length), padded(bin.length)];
  const file = new Uint8Array(28 + jsonSize + binSize);
  const view = new DataView(file.buffer);
  [0x46546c67, 2, file.length, jsonSize, 0x4e4f534a].forEach((value, i) => view.setUint32(i * 4, value, true));
  file.fill(0x20, 20, 20 + jsonSize).set(text, 20);
  view.setUint32(20 + jsonSize, binSize, true);
  view.setUint32(24 + jsonSize, 0x004e4942, true);
  file.set(bin, 28 + jsonSize);
  return file;
}

/** Loads the shape and skin without the images, which Node cannot decode. */
export async function readShape(file: Uint8Array): Promise<Object3D> {
  const { json, bin } = unpack(file);
  const bare = { ...json, materials: (json.materials ?? []).map(() => ({ doubleSided: true })) } as Record<string, unknown>;
  for (const key of ["images", "textures", "samplers"]) delete bare[key];
  for (const key of ["extensionsUsed", "extensionsRequired"] as const) bare[key] = json[key]?.filter((name) => !/texture|materials/.test(name));
  const copy = pack(bare as Gltf, bin);
  return (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(copy.buffer as ArrayBuffer, "")).scene;
}
