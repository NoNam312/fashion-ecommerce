import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "./schema";

/**
 * Postgres running inside this process, so test mode needs nothing installed. A hosted Postgres takes its place before
 * launch: only this file changes. "memory" forgets everything when the server stops.
 */
async function open() {
  const root = /* turbopackIgnore: true */ process.cwd();
  const folder = process.env.DATABASE_DIR ?? join(root, ".data", "db");
  if (folder !== "memory") await mkdir(folder, { recursive: true });
  const db = drizzle(folder === "memory" ? new PGlite() : new PGlite(folder), { schema });
  await migrate(db, { migrationsFolder: join(root, "drizzle") });
  return db;
}

export type Database = Awaited<ReturnType<typeof open>>;
// Kept outside the module, because two copies must never open the same folder when the dev server reloads.
const shared = globalThis as { shopDatabase?: Promise<Database> };

export function database(): Promise<Database> {
  shared.shopDatabase ??= open().catch((error) => {
    shared.shopDatabase = undefined;
    throw error;
  });
  return shared.shopDatabase;
}
