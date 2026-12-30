/** How the surface takes light. Cloth has a soft sheen or none at all; `shiny` is for leather and rubber, which reflect. */
export type Finish = { sheen?: [number, number, number]; sheenRoughness?: number; shiny?: boolean };

/** Adds the painted images to a GLB. GLTFExporter can only do this in a browser. */
export function addTextures(glb: Buffer, images: Record<string, Buffer>, metal: boolean, finish: Finish = { sheen: [0.05, 0.05, 0.056], sheenRoughness: 0.65 }): Buffer {
  const jsonLength = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString());
  const parts = [glb.subarray(28 + jsonLength, 28 + jsonLength + json.buffers[0].byteLength)];
  let size = parts[0]!.length;
  const push = (data: Buffer) => {
    const padding = Buffer.alloc((4 - (size % 4)) % 4);
    parts.push(padding, data);
    size += padding.length + data.length;
    return size - data.length;
  };
  json.images = [];
  json.textures = [];
  json.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }];
  const extensions = finish.shiny
    ? {}
    : finish.sheen
      ? { KHR_materials_sheen: { sheenColorFactor: finish.sheen, sheenRoughnessFactor: finish.sheenRoughness } }
      : { KHR_materials_specular: { specularFactor: 0 } };
  json.extensionsUsed = ["EXT_texture_webp", ...Object.keys(extensions)];
  json.extensionsRequired = ["EXT_texture_webp"];
  const add = (name: string) => {
    json.bufferViews.push({ buffer: 0, byteOffset: push(images[name]!), byteLength: images[name]!.length });
    json.images.push({ name, mimeType: "image/webp", bufferView: json.bufferViews.length - 1 });
    json.textures.push({ sampler: 0, extensions: { EXT_texture_webp: { source: json.images.length - 1 } } });
    return { index: json.textures.length - 1 };
  };
  const surface = add("surface");
  json.materials[0] = {
    name: "cloth",
    doubleSided: true,
    pbrMetallicRoughness: { baseColorTexture: add("colour"), metallicRoughnessTexture: surface, metallicFactor: metal ? 1 : 0, roughnessFactor: 1 },
    normalTexture: add("normal"),
    occlusionTexture: surface,
    // Short fibres catching the light. This also makes three.js use its physical material.
    extensions,
  };
  push(Buffer.alloc((4 - (size % 4)) % 4));
  json.buffers[0].byteLength = size;
  let text = JSON.stringify(json);
  text += " ".repeat((4 - (Buffer.byteLength(text) % 4)) % 4);
  const head = Buffer.alloc(20);
  const jsonBytes = Buffer.from(text);
  [0x46546c67, 2, 28 + jsonBytes.length + size, jsonBytes.length, 0x4e4f534a].forEach((v, i) => head.writeUInt32LE(v, i * 4));
  const bin = Buffer.alloc(8);
  bin.writeUInt32LE(size, 0);
  bin.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, jsonBytes, bin, ...parts]);
}

// GLTFExporter was written for browsers and expects this.
globalThis.FileReader ??= class {
  result: ArrayBuffer | null = null;
  onloadend: (() => void) | null = null;
  readAsArrayBuffer(blob: Blob) {
    void blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
} as unknown as typeof FileReader;
