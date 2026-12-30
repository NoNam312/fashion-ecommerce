// Cuts, sews, drapes and paints the garments modelled from real listings: `pnpm models:drape`.
// Add a slug to build only that one, and --redress to keep the last drape and only rebuild the model.
// --plain leaves the textures off, to judge the shape alone.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { BufferAttribute, BufferGeometry, DoubleSide, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, Vector3 } from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { BONE_NAMES, createBones } from "../../src/fitroom/skeleton.ts";
import { bakeMaps, buildModel, type Maps } from "./bake.ts";
import { baggyJeans, camoCargos, doubleKneeJeans, flameTee, longSleeve, starTee, vintageJeans, windbreaker, zipCargos, zipHoodie, type Design } from "./garments.ts";
import { pressFolds } from "./folds.ts";
import { refine, sew, type Cloth } from "./pattern.ts";
import { createBody, settle } from "./simulate.ts";
import { optimise } from "../models/optimise.ts";

const OUT = "public/models/test";
const CACHE = "node_modules/.cache/drape";
/** Size of one cloth triangle, in metres. */
const GRAIN = 0.0156;

type Draped = { low: Cloth; positions: Vector3[] };

async function load(slug: string): Promise<Draped> {
  const { low, positions } = JSON.parse(await readFile(`${CACHE}/${slug}.json`, "utf8"));
  return {
    low: { ...low, start: low.start.map((v: Vector3) => new Vector3(v.x, v.y, v.z)), pinned: new Set() },
    positions: positions.map((v: number[]) => new Vector3(...v)),
  };
}

function drapeDesign(design: Design, body: ReturnType<typeof createBody>): Draped {
  const low = sew(design.pieces, design.seams, design.grain ?? GRAIN);
  const settled = settle(low, body, design.fabric, 160);
  const fine = refine(low, settled);
  return { low, positions: settle(fine, body, design.fabric, 50) };
}

async function paint(design: Design, maps: Maps): Promise<Record<string, Buffer>> {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage();
    page.on("pageerror", (error) => console.error(error));
    const { width, height, folds, wear } = maps;
    const job = { slug: design.slug, sheet: design.sheet, edges: design.pieces.map(({ name, edges }) => ({ name, edges })), marks: design.marks, studs: design.studs, rips: design.rips, star: design.star, panels: design.panels, embroidery: design.embroidery, patches: design.patches?.map(({ name, side, size }) => ({ name, side, size })), lining: design.lining, label: design.label, width, height };
    const files: Record<string, [string, string | Buffer]> = {
      "/": ["text/html", "<!doctype html><title>paint</title>"],
      "/paint.js": ["text/javascript", await readFile("scripts/drape/paint.js")],
      "/job": ["application/json", JSON.stringify(job)],
      "/folds": ["application/octet-stream", Buffer.from(folds)],
      "/wear": ["application/octet-stream", Buffer.from(wear)],
    };
    await page.route("http://paint.localhost/**", (route) => {
      const file = files[new URL(route.request().url()).pathname];
      return file ? route.fulfill({ contentType: file[0], body: file[1] }) : route.fulfill({ status: 404 });
    });
    await page.goto("http://paint.localhost/");
    const images = await page.evaluate(async () => {
      const script = "/paint.js";
      return (await import(script)).default() as Promise<Record<string, string>>;
    });
    return Object.fromEntries(Object.entries(images).map(([name, data]) => [name, Buffer.from(data, "base64")]));
  } finally {
    await browser.close();
  }
}

/** Adds the painted images to a GLB. GLTFExporter can only do this in a browser. */
function addTextures(glb: Buffer, images: Record<string, Buffer>, metal: boolean, finish: Design["finish"] = { sheen: [0.05, 0.05, 0.056], sheenRoughness: 0.65 }): Buffer {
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
  json.extensionsUsed = ["EXT_texture_webp", finish.sheen ? "KHR_materials_sheen" : "KHR_materials_specular"];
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
    extensions: finish.sheen ? { KHR_materials_sheen: { sheenColorFactor: finish.sheen, sheenRoughnessFactor: finish.sheenRoughness } } : { KHR_materials_specular: { specularFactor: 0 } },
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

const only = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const redress = process.argv.includes("--redress");
const painted = !process.argv.includes("--plain");
await mkdir(OUT, { recursive: true });
await mkdir(CACHE, { recursive: true });

// From the skin out: each is draped over the ones before it.
for (const design of [baggyJeans(), longSleeve(), zipHoodie(), zipHoodie(true), vintageJeans(), doubleKneeJeans(), zipCargos(), camoCargos(), starTee(), flameTee(), windbreaker()]) {
  const { slug } = design;
  if (only.length > 0 && !only.includes(slug)) continue;
  const under: { at: Vector3; out: Vector3 }[] = [];
  if (design.over) {
    const { low, positions } = await load(design.over);
    const shape = new BufferGeometry();
    shape.setAttribute("position", new BufferAttribute(new Float32Array(positions.slice(0, low.start.length).flatMap((v) => v.toArray())), 3));
    shape.setIndex(low.triangles.flatMap((t) => t.map((i) => low.corners[i]!.particle)));
    shape.computeVertexNormals();
    const [at, out] = [shape.getAttribute("position"), shape.getAttribute("normal")];
    for (let i = 0; i < at.count; i++) {
      if (at.getY(i) > 0.62) {
        // Leave room for the waistband and belt loops, and for the hips to sway.
        const normal = new Vector3().fromBufferAttribute(out, i);
        under.push({ at: new Vector3().fromBufferAttribute(at, i).addScaledVector(normal, 0.013), out: normal });
      }
    }
  }
  const body = createBody(design.padding, under, design.clear);
  const { low, positions: settled } = redress ? await load(slug) : drapeDesign(design, body);
  if (!redress) await writeFile(`${CACHE}/${slug}.json`, JSON.stringify({ low, positions: settled.map((v) => v.toArray()) }));
  const positions = pressFolds(refine(low, low.start), design.pieces.map(({ name }) => name), settled, body, design.folds, design.recesses);

  const images = painted ? await paint(design, bakeMaps(design, low, refine(low, low.start), positions, body)) : {};
  const standing = positions.slice(0, low.start.length);
  // Shuffled on purpose: real exporters reorder bones, so loading must match them by name.
  const boneOrder = [...BONE_NAMES].reverse();
  const mesh = new SkinnedMesh(
    buildModel(design, low, standing, boneOrder),
    new MeshStandardMaterial({ name: "cloth", color: design.colour, roughness: 0.9, metalness: 0, side: DoubleSide }),
  );
  mesh.name = slug;
  const bones = createBones();
  const scene = new Group();
  scene.name = slug;
  scene.add(bones.get("root")!, mesh);
  scene.updateMatrixWorld(true);
  mesh.bind(new Skeleton(boneOrder.map((name) => bones.get(name)!)));
  const plain = (await new GLTFExporter().parseAsync(scene, { binary: true })) as ArrayBuffer;
  const glb = painted ? addTextures(Buffer.from(plain), images, Boolean(design.studs || design.star || design.metal), design.finish) : Buffer.from(plain);
  const small = await optimise(glb);
  await writeFile(`${OUT}/${slug}.glb`, small);
  for (const [name, image] of Object.entries(images)) await writeFile(`${CACHE}/${slug}-${name}.webp`, image);
  const sizes = Object.entries(images).map(([name, image]) => `${name} ${Math.round(image.length / 1024)}`);
  console.log(`${slug}: ${mesh.geometry.index!.count / 3} triangles, ${Math.round(small.length / 1024)} KB${sizes.length ? ` (${sizes.join(", ")})` : ""}`);
}
