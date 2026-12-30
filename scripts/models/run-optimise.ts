// Shrinks every garment model that is not shrunk yet: `pnpm models:optimise`.
import { readFile, writeFile } from "node:fs/promises";
import { modelFiles } from "./files.ts";
import { isOptimised, optimise } from "./optimise.ts";

const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`;
for (const path of (await modelFiles()).files) {
  const before = await readFile(path);
  if (isOptimised(before)) {
    console.log(`${path}: already shrunk, ${kb(before.length)}`);
    continue;
  }
  const after = await optimise(before);
  await writeFile(path, after);
  console.log(`${path}: ${kb(before.length)} -> ${kb(after.length)}`);
}
