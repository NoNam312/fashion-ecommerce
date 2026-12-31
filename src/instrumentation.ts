/** Runs once when the shop starts. The database needs a few seconds to open, and the first shopper to pay should not wait for it. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const [{ database }, { previewing }] = await Promise.all([import("./lib/db"), import("./lib/preview")]);
  // Not waited for, so pages open straight away. If it fails, the next order tries again and reports it.
  if (previewing) void database().catch(() => undefined);
}
