// Draws the photo studio the helmet and clothes reflect (src/fitroom/studio.ts) and saves it, so visitors don't wait for it.
// Run `pnpm reflections` whenever studio.ts or the version of three.js changes.
import { readFile, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { gzipSync } from "node:zlib";
import { chromium } from "@playwright/test";

const script = { contentType: "text/javascript" };
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  await page.route("http://studio.test/**", async (route) => {
    const file = new URL(route.request().url()).pathname;
    if (file === "/") return route.fulfill({ contentType: "text/html", body: '<script type="importmap">{"imports":{"three":"/three.module.js"}}</script>' });
    if (file === "/studio.js") return route.fulfill({ ...script, body: stripTypeScriptTypes(await readFile("src/fitroom/studio.ts", "utf8"), { mode: "transform" }) });
    return route.fulfill({ ...script, body: await readFile(`node_modules/three/build${file}`, "utf8") });
  });
  await page.goto("http://studio.test/");
  const halves = await page.evaluate(async () => {
    const { WebGLRenderer } = await import("three");
    const { createStudio } = await import("/studio.js");
    const renderer = new WebGLRenderer();
    const { texture } = createStudio(renderer);
    const gl = renderer.getContext();
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
    const all = [];
    // Largest first, each with its six sides. The studio is all white light, so one colour is enough.
    // Loaded reflections are shown mirrored, so left and right swap places and every row runs backwards.
    texture.mipmaps.forEach(({ width: size }, level) => {
      for (let side = 0; side < 6; side++) {
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + (side < 2 ? 1 - side : side), renderer.properties.get(texture).__webglTexture, level);
        const pixels = new Uint16Array(size * size * 4);
        gl.readPixels(0, 0, size, size, gl.RGBA, gl.HALF_FLOAT, pixels);
        for (let point = 0; point < size * size; point++) {
          const i = 4 * (point - (point % size) + size - 1 - (point % size));
          if (pixels[i] !== pixels[i + 1] || pixels[i] !== pixels[i + 2]) throw new Error("The studio has a colour in it, so save all three");
          all.push(pixels[i]);
        }
      }
    });
    if (gl.getError()) throw new Error("Could not read the reflections back");
    return all;
  });
  // The high and low halves of each number go in separate runs, which packs much smaller.
  const bytes = Buffer.concat([Buffer.from(halves.map((half) => half >> 8)), Buffer.from(halves.map((half) => half & 255))]);
  const packed = gzipSync(bytes, { level: 9 });
  await writeFile("src/fitroom/reflections.bin", packed);
  console.log(`${halves.length} points, ${Math.round(packed.length / 1024)} KB`);
} finally {
  await browser.close();
}
