// Passes or fails every garment model: `pnpm models:check`. The same check runs with the unit tests.
import { readFile } from "node:fs/promises";
import { checkGarment } from "./check.ts";
import { modelFiles } from "./files.ts";

const { files, missing } = await modelFiles();
let failed = missing.length;
for (const path of missing) console.log(`FAIL ${path}\n     the site needs this file but it is not there`);
for (const path of files) {
  const { bytes, triangles, problems } = await checkGarment(await readFile(path));
  if (problems.length > 0) failed++;
  console.log(`${problems.length > 0 ? "FAIL" : "ok  "} ${path}  ${Math.round(bytes / 1024)} KB, ${triangles} triangles`);
  for (const problem of problems) console.log(`     ${problem}`);
}
console.log(failed > 0 ? `\n${failed} failed` : `\nAll ${files.length} passed`);
process.exitCode = failed > 0 ? 1 : 0;
