// Lets Node run the app's TypeScript directly: adds the missing ".ts" to imports and resolves "@/".
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

registerHooks({
  resolve(specifier, context, next) {
    let wanted = specifier;
    if (wanted.startsWith("@/")) wanted = new URL(`src/${wanted.slice(2)}`, pathToFileURL(`${process.cwd()}/`)).href;
    if (/^(\.|file:)/.test(wanted)) {
      const url = new URL(wanted, context.parentURL);
      if (!existsSync(fileURLToPath(url)) && existsSync(fileURLToPath(`${url.href}.ts`))) wanted = `${url.href}.ts`;
    }
    return next(wanted, context);
  },
});
