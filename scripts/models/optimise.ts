import { MeshoptEncoder } from "meshoptimizer";
import { MESHOPT, pack, unpack, type Accessor, type Gltf, type View } from "./glb.ts";

const FLOAT = 5126;
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 } as Record<string, number>;

/** Rounding: positions to under a tenth of a millimetre, texture places to under a tenth of a pixel. */
const PLACE_BITS = 16;
const NORMAL_BITS = 12;
/** Skin weights are kept in steps of 1/4096, stored in 16 bits. */
const WEIGHT_STEP = 16;
const WHOLE = 65535;

/** The packed numbers of one accessor, whatever its layout. */
function floats({ bufferViews }: Gltf, bin: Uint8Array, { bufferView, byteOffset = 0, componentType, count, type }: Accessor) {
  if (componentType !== FLOAT) throw new Error("expected decimal numbers");
  const view = bufferViews[bufferView]!;
  const size = SIZES[type]!;
  const data = new DataView(bin.buffer, bin.byteOffset + (view.byteOffset ?? 0) + byteOffset);
  const stride = view.byteStride ?? size * 4;
  return Float32Array.from({ length: count * size }, (_, i) => data.getFloat32(Math.floor(i / size) * stride + (i % size) * 4, true));
}

/** Which bones each point follows. One byte each is plenty: the skeleton has 26. */
function joints({ bufferViews }: Gltf, bin: Uint8Array, { bufferView, byteOffset = 0, componentType, count }: Accessor) {
  const view = bufferViews[bufferView]!;
  const bytes = componentType === 5121 ? 1 : 2;
  const data = new DataView(bin.buffer, bin.byteOffset + (view.byteOffset ?? 0) + byteOffset);
  const stride = view.byteStride ?? 4 * bytes;
  return Uint8Array.from({ length: count * 4 }, (_, i) => {
    const at = Math.floor(i / 4) * stride + (i % 4) * bytes;
    const bone = bytes === 1 ? data.getUint8(at) : data.getUint16(at, true);
    if (bone > 255) throw new Error("too many bones");
    return bone;
  });
}

type Stream = { data: Uint8Array; stride: number; filter?: "OCTAHEDRAL" | "EXPONENTIAL"; layout: Partial<Accessor> };

function places(values: Float32Array, size: number): Stream {
  const stride = size * 4;
  // One shared scale for each point, so points that sit together stay together.
  const data = MeshoptEncoder.encodeFilterExp(values, values.length / size, stride, PLACE_BITS, "SharedVector");
  return { data, stride, filter: "EXPONENTIAL", layout: {} };
}

function normals(values: Float32Array): Stream {
  const count = values.length / 3;
  const four = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) four.set(values.subarray(i * 3, i * 3 + 3), i * 4);
  const data = MeshoptEncoder.encodeFilterOct(four, count, 8, NORMAL_BITS);
  return { data, stride: 8, filter: "OCTAHEDRAL", layout: { componentType: 5122, normalized: true } };
}

function weights(values: Float32Array): Stream {
  const data = new Uint16Array(values.length);
  for (let i = 0; i < values.length; i += 4) {
    const four = values.subarray(i, i + 4);
    const sum = four.reduce((a, b) => a + b, 0);
    if (!(sum > 0)) throw new Error("a point is not attached to any bone");
    const most = four.indexOf(Math.max(...four));
    let rest = WHOLE;
    four.forEach((weight, c) => {
      if (c === most) return;
      data[i + c] = Math.round(((weight / sum) * WHOLE) / WEIGHT_STEP) * WEIGHT_STEP;
      rest -= data[i + c]!;
    });
    // The main bone takes what is left, so every point stays exactly fully attached.
    data[i + most] = rest;
  }
  return { data: new Uint8Array(data.buffer), stride: 8, layout: { componentType: 5123, normalized: true } };
}

/** Puts the points in the order the triangles use them, which packs smaller and draws faster. */
function reordered({ data, stride, ...rest }: Stream, order: Uint32Array, count: number): Stream {
  const moved = new Uint8Array(count * stride);
  order.forEach((to, from) => {
    if (to !== 0xffffffff) moved.set(data.subarray(from * stride, (from + 1) * stride), to * stride);
  });
  return { data: moved, stride, ...rest };
}

export const isOptimised = (file: Uint8Array) => Boolean(unpack(file).json.extensionsUsed?.includes(MESHOPT));

/**
 * Packs a garment's shape so it downloads faster. Pictures, bones and materials are left as they are,
 * and sizes stay in real metres because the loose cloth is worked out from them.
 */
export async function optimise(file: Uint8Array): Promise<Uint8Array> {
  if (isOptimised(file)) return file;
  await MeshoptEncoder.ready;
  const { json, bin } = unpack(file);
  const primitives = json.meshes.flatMap((mesh) => mesh.primitives);
  if (primitives.length !== 1) throw new Error(`expected one shape, found ${primitives.length}`);
  const { attributes, indices: at } = primitives[0]!;
  if (at === undefined) throw new Error("the shape has no triangle list");

  const chunks: Uint8Array[] = [];
  let size = 0;
  const push = (data: Uint8Array) => {
    const byteOffset = size;
    chunks.push(data, new Uint8Array((4 - (data.length % 4)) % 4));
    size += Math.ceil(data.length / 4) * 4;
    return { byteOffset, byteLength: data.length };
  };
  const views: View[] = [];
  /** Where the data would sit if it were not packed. Loaders need the numbers, but nothing is stored there. */
  let unpacked = 0;
  const addPacked = (data: Uint8Array, count: number, stride: number, mode: "ATTRIBUTES" | "TRIANGLES", target: number, filter?: string) => {
    const packed = push(MeshoptEncoder.encodeGltfBuffer(data, count, stride, mode));
    views.push({
      buffer: 1,
      byteOffset: unpacked,
      byteLength: count * stride,
      ...(mode === "ATTRIBUTES" && { byteStride: stride }),
      target,
      extensions: { [MESHOPT]: { buffer: 0, ...packed, byteStride: stride, count, mode, ...(filter && { filter }) } },
    });
    unpacked += Math.ceil((count * stride) / 4) * 4;
    return views.length - 1;
  };

  const source = json.accessors[at]!;
  const { byteOffset = 0 } = json.bufferViews[source.bufferView]!;
  const start = bin.byteOffset + byteOffset + (source.byteOffset ?? 0);
  const list = source.componentType === 5125 ? new DataView(bin.buffer, start, source.count * 4) : new DataView(bin.buffer, start, source.count * 2);
  const triangles = Uint32Array.from({ length: source.count }, (_, i) => (source.componentType === 5125 ? list.getUint32(i * 4, true) : list.getUint16(i * 2, true)));
  const [order, used] = MeshoptEncoder.reorderMesh(triangles, true, true);

  const accessors: Accessor[] = json.accessors.map((accessor) => ({ ...accessor }));
  for (const [name, index] of Object.entries(attributes)) {
    const accessor = json.accessors[index]!;
    let stream: Stream;
    if (name === "JOINTS_0") {
      stream = { data: joints(json, bin, accessor), stride: 4, layout: { componentType: 5121 } };
    } else {
      const values = floats(json, bin, accessor);
      if (name === "NORMAL") stream = normals(values);
      else if (name === "WEIGHTS_0") stream = weights(values);
      else if (name === "POSITION" || name.startsWith("TEXCOORD_")) stream = places(values, SIZES[accessor.type]!);
      else throw new Error(`do not know how to pack ${name}`);
    }
    const { data, stride, filter, layout } = reordered(stream, order, used);
    const { count, type, min, max } = accessor;
    accessors[index] = { bufferView: addPacked(data, used, stride, "ATTRIBUTES", 34962, filter), componentType: accessor.componentType, count: name === "POSITION" ? used : Math.min(count, used), type, ...layout, ...(name === "POSITION" && { min, max }) };
  }
  const wide = used > 65535;
  const indexData = wide ? new Uint8Array(triangles.buffer) : new Uint8Array(Uint16Array.from(triangles).buffer);
  accessors[at] = { bufferView: addPacked(indexData, source.count, wide ? 4 : 2, "TRIANGLES", 34963), componentType: wide ? 5125 : 5123, count: source.count, type: "SCALAR" };

  // Everything else is copied across untouched.
  const shape = new Set([at, ...Object.values(attributes)]);
  const copy = (index: number) => {
    const { byteOffset: from = 0, byteLength, byteStride, target } = json.bufferViews[index]!;
    views.push({ buffer: 0, ...push(bin.slice(from, from + byteLength)), ...(byteStride && { byteStride }), ...(target && { target }) });
    return views.length - 1;
  };
  accessors.forEach((accessor, i) => {
    if (!shape.has(i)) accessor.bufferView = copy(accessor.bufferView);
  });
  const images = json.images?.map((image) => ({ ...image, bufferView: copy(image.bufferView) }));

  const data = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.length;
  }
  const names = [MESHOPT, "KHR_mesh_quantization"];
  return pack(
    {
      ...json,
      ...(images && { images }),
      accessors,
      bufferViews: views,
      buffers: [{ byteLength: size }, { byteLength: unpacked, extensions: { [MESHOPT]: { fallback: true } } }],
      extensionsUsed: [...(json.extensionsUsed ?? []), ...names],
      extensionsRequired: [...(json.extensionsRequired ?? []), ...names],
    },
    data,
  );
}
