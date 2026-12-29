import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "next-env.d.ts", "playwright-report/**", "test-results/**"]),
  {
    // The shop must work without 3D, so three.js stays inside src/fitroom.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/fitroom/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["three", "three/*", "@react-three/*"], message: "3D code belongs in src/fitroom." }] },
      ],
    },
  },
]);
