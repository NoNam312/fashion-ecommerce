import { readFile } from "node:fs/promises";
import { SkinnedMesh, type BufferAttribute } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { LIMITS, checkGarment } from "./check";
import { modelFiles } from "./files";
import { MESHOPT, pack, readShape, unpack, type Gltf } from "./glb";
import { optimise } from "./optimise";

const { files, missing } = await modelFiles();

describe("every garment model", () => {
  it("is where the site looks for it", () => expect(missing).toEqual([]));
  it.each(files)("%s passes the check", async (path) => {
    expect((await checkGarment(await readFile(path))).problems).toEqual([]);
  });
});

/** Two triangles on two bones, as an exporter writes them. */
function raw() {
  const parts = [
    new Float32Array([0, 1, 0, 0.1, 1, 0, 0, 1.1, 0, 0.1234567, 1.1, 0.05]),
    new Float32Array([0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0.6, 0.8]),
    new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
    new Uint16Array([0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0]),
    new Float32Array([1, 0, 0, 0, 0.5, 0.5, 0, 0, 0.3333, 0.6667, 0, 0, 0.1, 0.9, 0, 0]),
    new Uint16Array([2, 1, 3, 0, 1, 2]),
    new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -0.96, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -1.08, 0, 1]),
  ].map((part) => new Uint8Array(part.buffer));
  let size = 0;
  const bufferViews = parts.map((part) => ({ buffer: 0, byteOffset: (size += part.length) - part.length, byteLength: part.length }));
  const bin = new Uint8Array(size);
  parts.forEach((part, i) => bin.set(part, bufferViews[i]!.byteOffset));
  const accessor = (bufferView: number, componentType: number, count: number, type: string) => ({ bufferView, componentType, count, type });
  const json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0, 2] }],
    nodes: [
      { name: "hips", translation: [0, 0.96, 0], children: [1] },
      { name: "spine", translation: [0, 0.12, 0] },
      { name: "cloth", mesh: 0, skin: 0 },
    ],
    skins: [{ joints: [0, 1], inverseBindMatrices: 6 }],
    materials: [{}],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, JOINTS_0: 3, WEIGHTS_0: 4 }, indices: 5, material: 0 }] }],
    accessors: [
      { ...accessor(0, 5126, 4, "VEC3"), min: [0, 1, 0], max: [0.1234567, 1.1, 0.05] },
      accessor(1, 5126, 4, "VEC3"),
      accessor(2, 5126, 4, "VEC2"),
      accessor(3, 5123, 4, "VEC4"),
      accessor(4, 5126, 4, "VEC4"),
      accessor(5, 5123, 6, "SCALAR"),
      accessor(6, 5126, 2, "MAT4"),
    ],
    bufferViews,
    buffers: [{ byteLength: size }],
  } as unknown as Gltf;
  return { json, bin };
}

/** Every triangle corner with all it carries, which stays the same however the points are ordered. */
async function corners(file: Uint8Array) {
  const meshes: SkinnedMesh[] = [];
  (await readShape(file)).traverse((object) => {
    if (object instanceof SkinnedMesh) meshes.push(object);
  });
  const { index, attributes } = meshes[0]!.geometry;
  return Array.from({ length: index!.count }, (_, i) =>
    ["position", "normal", "uv", "skinIndex", "skinWeight"].flatMap((name) => {
      const attribute = attributes[name] as BufferAttribute;
      return Array.from({ length: attribute.itemSize }, (_, c) => attribute.getComponent(index!.getX(i), c));
    }),
  );
}

/** Triangles may be listed in another order and start at another corner, so line them up first. */
const sorted = (list: number[][]) => list.toSorted((a, b) => a[0]! + 10 * a[1]! + 100 * a[2]! - (b[0]! + 10 * b[1]! + 100 * b[2]!));

describe("shrinking", () => {
  let small: Uint8Array;
  const change = (edit: (json: Gltf) => void) => {
    const { json, bin } = unpack(small);
    const copy = structuredClone(json);
    edit(copy);
    return pack(copy, bin);
  };
  const problems = async (file: Uint8Array) => (await checkGarment(file)).problems.join("\n");
  beforeAll(async () => {
    const { json, bin } = raw();
    small = await optimise(pack(json, bin));
  });

  it("keeps the shape, size and skin", async () => {
    const { json, bin } = raw();
    const [before, after] = [sorted(await corners(pack(json, bin))), sorted(await corners(small))];
    expect(after).toHaveLength(before.length);
    after.forEach((corner, i) => corner.forEach((value, c) => expect(Math.abs(value - before[i]![c]!)).toBeLessThan(0.001)));
    expect(await problems(small)).toBe("");
  });

  it("leaves a shrunk file alone", async () => expect(await optimise(small)).toBe(small));

  it("fails a file that was not shrunk", async () => {
    const { json, bin } = raw();
    expect(await problems(pack(json, bin))).toContain("has not been shrunk");
  });

  it("fails a wrong bone name", async () => {
    expect(await problems(change(({ nodes }) => (nodes[1]!.name = "Spine_01")))).toContain("no bone called Spine_01");
  });

  it("fails a garment fitted to another pose", async () => {
    const { json, bin } = raw();
    new DataView(bin.buffer).setFloat32(json.bufferViews[6]!.byteOffset! + 13 * 4, -0.9, true);
    expect(await problems(pack(json, bin))).toContain("not where the avatar has them: hips");
  });

  it("fails too many materials", async () => {
    expect(await problems(change((json) => json.materials!.push({})))).toContain("2 materials");
  });

  it("fails a file that is too big or damaged", async () => {
    const { json, bin } = unpack(small);
    const big = new Uint8Array(LIMITS.bytes);
    big.set(bin);
    expect(await problems(pack(json, big))).toContain("over 1.5 MB");
    expect(await problems(small.slice(0, 200))).toContain("cut short");
  });

  it("uses the packing the site's loader understands", () => expect(unpack(small).json.extensionsRequired).toContain(MESHOPT));
});
