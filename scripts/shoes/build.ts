// Models the shoes from real listings and paints them: `pnpm models:shoes`, or only some: `pnpm models:shoes washed-chunky-derby`.
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { BONE_NAMES, createBones, jointAt } from "../../src/fitroom/skeleton.ts";
import { optimise } from "../models/optimise.ts";
import { addTextures } from "../models/textures.ts";
import { buckleShoe } from "./buckle.ts";
import { derby } from "./derby.ts";
import type { Mesh, Shaded, Shoe } from "./last.ts";
import { sneaker } from "./sneaker.ts";
import { Sheet, ease, mix } from "./surface.ts";

const OUT = "public/models/test";
const CACHE = "node_modules/.cache/drape";
const SHOES: Shoe[] = [sneaker, derby, buckleShoe];
const SIZE = 1024;

/** How much open air each spot sees, 0 to 1, by tracing rays against the shoe itself. */
function lightOn({ position, index }: Mesh) {
  const corner = (i: number) => new Vector3().fromArray(position, i * 3);
  const corners: number[] = [];
  /** The middle and size of each face, to skip the ones out of reach. */
  const balls: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const a = corner(index[t]!);
    const [ab, ac] = [corner(index[t + 1]!).sub(a), corner(index[t + 2]!).sub(a)];
    if (ab.clone().cross(ac).lengthSq() > 1e-6) {
      const middle = a.clone().addScaledVector(ab, 1 / 3).addScaledVector(ac, 1 / 3);
      balls.push(...middle.toArray(), Math.max(middle.distanceTo(a), middle.distanceTo(a.clone().add(ab)), middle.distanceTo(a.clone().add(ac))));
      corners.push(...a.toArray(), ...ab.toArray(), ...ac.toArray());
    }
  }
  const REACH = 40;
  const rays = Array.from({ length: 40 }, (_, i) => {
    const y = 1 - (2 * i + 1) / 40;
    const turn = i * 2.39996;
    return new Vector3(Math.cos(turn) * Math.sqrt(1 - y * y), y, Math.sin(turn) * Math.sqrt(1 - y * y));
  });
  return (from: Vector3, normal: Vector3) => {
    let [open, all] = [0, 0];
    const o = from.clone().addScaledVector(normal, 0.6);
    const near9: number[] = [];
    for (let f = 0; f < balls.length / 4; f++) {
      const [x, y, z, size] = [balls[f * 4]! - o.x, balls[f * 4 + 1]! - o.y, balls[f * 4 + 2]! - o.z, balls[f * 4 + 3]!];
      if (x * x + y * y + z * z > (REACH + size) ** 2 || x * normal.x + y * normal.y + z * normal.z < -size) continue;
      for (let k = 0; k < 9; k++) near9.push(corners[f * 9 + k]!);
    }
    const faces = Float64Array.from(near9);
    for (const ray of rays) {
      const facing = ray.dot(normal);
      if (facing < 0.1) continue;
      all += facing;
      let near = ray.y < 0 ? Math.min(REACH, -o.y / ray.y) : REACH;
      for (let f = 0; f < faces.length; f += 9) {
        const [e1x, e1y, e1z, e2x, e2y, e2z] = [faces[f + 3]!, faces[f + 4]!, faces[f + 5]!, faces[f + 6]!, faces[f + 7]!, faces[f + 8]!];
        const [px, py, pz] = [ray.y * e2z - ray.z * e2y, ray.z * e2x - ray.x * e2z, ray.x * e2y - ray.y * e2x];
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-9) continue;
        const [tx, ty, tz] = [o.x - faces[f]!, o.y - faces[f + 1]!, o.z - faces[f + 2]!];
        const u = (tx * px + ty * py + tz * pz) / det;
        if (u < 0 || u > 1) continue;
        const [qx, qy, qz] = [ty * e1z - tz * e1y, tz * e1x - tx * e1z, tx * e1y - ty * e1x];
        const v = (ray.x * qx + ray.y * qy + ray.z * qz) / det;
        if (v < 0 || u + v > 1) continue;
        const far = (e2x * qx + e2y * qy + e2z * qz) / det;
        if (far > 0 && far < near) near = far;
      }
      open += facing * (near / REACH) ** 0.7;
    }
    return open / all;
  };
}

/** Works out the shade at a grid of spots, then reads between them. */
function shadeMap({ place, columns, rows, flip }: Shaded, light: ReturnType<typeof lightOn>, spring: Shoe["spring"]) {
  const at = (u: number, v: number) => spring(place(Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v))));
  const values = Array.from({ length: (columns + 1) * (rows + 1) }, (_, i) => {
    // Just inside the ends, where the surface closes to a point.
    const [u, v] = [mix(0.004, 0.996, (i % (columns + 1)) / columns), mix(0.01, 0.99, Math.floor(i / (columns + 1)) / rows)];
    const normal = at(u + 0.004, v).sub(at(u - 0.004, v)).cross(at(u, v + 0.01).sub(at(u, v - 0.01))).multiplyScalar(flip).normalize();
    return light(at(u, v), normal);
  });
  return (u: number, v: number) => {
    const [x, y] = [u * columns, v * rows];
    const [i, j] = [Math.min(columns - 1, Math.floor(x)), Math.min(rows - 1, Math.floor(y))];
    const row = (k: number) => mix(values[i + k * (columns + 1)]!, values[i + 1 + k * (columns + 1)]!, x - i);
    return mix(row(j), row(j + 1), y - j);
  };
}

/** Chrome turns the painted sheets into WebP. */
async function toWebp(sheets: Record<string, Uint8Array>): Promise<Record<string, Buffer>> {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage();
    await page.route("http://paint.localhost/**", (route) => {
      const name = new URL(route.request().url()).pathname.slice(1);
      return name ? route.fulfill({ contentType: "application/octet-stream", body: Buffer.from(sheets[name]!) }) : route.fulfill({ contentType: "text/html", body: "<!doctype html><title>paint</title>" });
    });
    await page.goto("http://paint.localhost/");
    const out: Record<string, Buffer> = {};
    for (const name of Object.keys(sheets)) {
      const data = await page.evaluate(
        async ({ name, size }) => {
          const rgb = new Uint8Array(await (await fetch(`/${name}`)).arrayBuffer());
          const image = new ImageData(size, size);
          for (let i = 0; i < size * size; i++) image.data.set([rgb[i * 3]!, rgb[i * 3 + 1]!, rgb[i * 3 + 2]!, 255], i * 4);
          const canvas = new OffscreenCanvas(size, size);
          canvas.getContext("2d")!.putImageData(image, 0, 0);
          const blob = await canvas.convertToBlob({ type: "image/webp", quality: name === "normal" ? 0.94 : 0.9 });
          let text = "";
          for (const byte of new Uint8Array(await blob.arrayBuffer())) text += String.fromCharCode(byte);
          return btoa(text);
        },
        { name, size: SIZE },
      );
      out[name] = Buffer.from(data, "base64");
    }
    return out;
  } finally {
    await browser.close();
  }
}

/** Both shoes in metres on the avatar's bones. The front bends with the toes. */
function buildPair({ position, uv, index, smooth }: Mesh, boneOrder: readonly string[]): BufferGeometry {
  const count = position.length / 3;
  // Points in the same place share a direction, so no seam shows where two halves meet.
  const shape = new BufferGeometry();
  shape.setAttribute("position", new Float32BufferAttribute(position, 3));
  shape.setIndex(index);
  shape.computeVertexNormals();
  const flat = shape.getAttribute("normal");
  const shared = new Map<string, Vector3>();
  const key = (i: number) => [smooth[i], ...[0, 1, 2].map((k) => Math.round(position[i * 3 + k]! * 50))].join();
  for (let i = 0; i < count; i++) {
    const normal = shared.get(key(i)) ?? new Vector3();
    shared.set(key(i), normal.add(new Vector3().fromBufferAttribute(flat, i)));
  }
  for (const normal of shared.values()) normal.normalize();

  const [ankle] = jointAt("foot_l");
  const out = { position: [] as number[], normal: [] as number[], uv: [] as number[], skinIndex: [] as number[], skinWeight: [] as number[], index: [] as number[] };
  for (const side of [1, -1]) {
    const bones = ["foot", "toes"].map((name) => boneOrder.indexOf(`${name}_${side > 0 ? "l" : "r"}`));
    const first = out.position.length / 3;
    for (let i = 0; i < count; i++) {
      const [x, y, z] = position.slice(i * 3, i * 3 + 3) as [number, number, number];
      out.position.push(side * (ankle + x / 1000), y / 1000, z / 1000);
      const normal = shared.get(key(i))!;
      out.normal.push(side * normal.x, normal.y, normal.z);
      out.uv.push(uv[i * 2]!, uv[i * 2 + 1]!);
      const toes = ease(82, 124, z);
      out.skinIndex.push(bones[0]!, bones[1]!, 0, 0);
      out.skinWeight.push(1 - toes, toes, 0, 0);
    }
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t]!, index[t + 1]!, index[t + 2]!];
      const corners = [a, b, c].map((i) => position.slice(i * 3, i * 3 + 3).join());
      // The rows close to a point under the toe and heel.
      if (new Set(corners).size < 3) continue;
      out.index.push(first + a, ...(side > 0 ? [first + b, first + c] : [first + c, first + b]));
    }
  }
  const pair = new BufferGeometry();
  pair.setAttribute("position", new Float32BufferAttribute(out.position, 3));
  pair.setAttribute("normal", new Float32BufferAttribute(out.normal, 3));
  pair.setAttribute("uv", new Float32BufferAttribute(out.uv, 2));
  pair.setAttribute("skinIndex", new Uint16BufferAttribute(out.skinIndex, 4));
  pair.setAttribute("skinWeight", new Float32BufferAttribute(out.skinWeight, 4));
  pair.setIndex(out.index);
  return pair;
}

async function make({ slug, spring, build, paint, shaded }: Shoe) {
  const sheet = new Sheet(SIZE);
  const shoe = build(sheet);
  const light = lightOn(shoe);
  paint(sheet, Object.fromEntries(Object.entries(shaded).map(([part, each]) => [part, shadeMap(each, light, spring)])));
  const images = await toWebp({ colour: sheet.colour, normal: sheet.normal, surface: sheet.surface });

  // Shuffled on purpose: real exporters reorder bones, so loading must match them by name.
  const boneOrder = [...BONE_NAMES].reverse();
  const mesh = new SkinnedMesh(buildPair(shoe, boneOrder), new MeshStandardMaterial({ name: "shoe", side: DoubleSide }));
  mesh.name = slug;
  const bones = createBones();
  const scene = new Group();
  scene.name = slug;
  scene.add(bones.get("root")!, mesh);
  scene.updateMatrixWorld(true);
  mesh.bind(new Skeleton(boneOrder.map((name) => bones.get(name)!)));
  const plain = (await new GLTFExporter().parseAsync(scene, { binary: true })) as ArrayBuffer;
  const small = await optimise(addTextures(Buffer.from(plain), images, true, { shiny: true }));
  await writeFile(`${OUT}/${slug}.glb`, small);
  for (const [name, image] of Object.entries(images)) await writeFile(`${CACHE}/${slug}-${name}.webp`, image);
  console.log(`${slug}: ${mesh.geometry.index!.count / 3} triangles, ${Math.round(small.length / 1024)} KB`);
}

await mkdir(OUT, { recursive: true });
await mkdir(CACHE, { recursive: true });
const only = process.argv.slice(2);
const unknown = only.filter((slug) => !SHOES.some((shoe) => shoe.slug === slug));
if (unknown.length) throw new Error(`No shoe called ${unknown.join(", ")}`);
for (const shoe of SHOES) if (!only.length || only.includes(shoe.slug)) await make(shoe);
