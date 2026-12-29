// A private page for following the stock database and the 3D models as they grow: `pnpm board`.
// Runs on this computer only. It is not part of the website and is never deployed.
import { readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage } from "node:http";
import { extname, posix } from "node:path";
import { problems, type Item, type Model } from "./catalogue.ts";

const PORT = Number(process.env.PORT ?? 4000);
const HOSTS = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
const IMAGES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };
const DECISIONS = ["found", "approved", "rejected"];

const AGENTS = ["finder", "models", "website"] as const;
type Agent = (typeof AGENTS)[number];
type Change = { who: Agent; what: string; at: number };

/** Every file under a folder with the time it last changed. Empty if the folder isn't there yet. */
async function files(folder: string) {
  const names = await readdir(folder, { recursive: true }).catch(() => [] as string[]);
  const found = await Promise.all(
    names.map(async (name) => {
      const path = posix.join(folder, name.replaceAll("\\", "/"));
      const info = await stat(path).catch(() => null);
      return info?.isFile() ? { path, at: info.mtimeMs } : null;
    }),
  );
  return found.filter((file) => file !== null);
}

const json = async <T>(path: string) => JSON.parse(await readFile(path, "utf8")) as T;

/** What an agent says it is doing. Each line of its log is a time in seconds, a space, then a short note. */
async function progress(who: Agent): Promise<Change[]> {
  const text = await readFile(`references/progress/${who}.log`, "utf8").catch(() => "");
  return text.split(/\r?\n/).slice(-40).flatMap((line) => {
    const [, seconds, what] = /^(\d{10}) (.+)$/.exec(line.trim()) ?? [];
    return what ? [{ who, what: what.slice(0, 200), at: Math.min(Number(seconds) * 1000, Date.now()) }] : [];
  });
}

async function state() {
  const notes = await Promise.all(AGENTS.map(progress));
  const [stock, photos, pictures, glbs] = await Promise.all(
    ["catalogue", "references/catalogue", "references/models", "public/models/test"].map(files),
  );
  const changes: Change[] = [];
  const broken: string[] = [];
  const models = await json<Record<string, Model>>("catalogue/models.json").catch(() => ({}) as Record<string, Model>);
  const items: (Item & { at: number; model: Model; views: string[] })[] = [];
  for (const { path, at } of stock!) {
    const file = path.slice("catalogue/".length);
    if (!file.endsWith(".json") || file === "models.json") continue;
    // An agent may be halfway through writing this file, so skip it and pick it up next time.
    const item = await json<Item>(path).catch(() => null);
    if (!item || problems(item, file).length > 0) {
      broken.push(file);
      continue;
    }
    const model = models[item.slug] ?? { state: "queued", note: "" };
    // Pictures called listing-* are crops of the supplier's photos, kept there for comparing.
    const views = pictures!.filter((picture) => picture.path.startsWith(`references/models/${item.slug}/`) && !posix.basename(picture.path).startsWith("listing") && extname(picture.path) in IMAGES);
    items.push({ ...item, at, model, views: views.map(({ path: view, at: seen }) => `${view}?${Math.round(seen)}`) });
    changes.push({ who: "finder", what: `${item.name}: details saved`, at });
  }
  const nameOf = (slug: string) => items.find((item) => item.slug === slug)?.name ?? slug;
  for (const { path, at } of photos!) {
    const [slug, photo] = path.split("/").slice(2);
    if (photo) changes.push({ who: "finder", what: `${nameOf(slug!)}: ${photo.replace(/\.\w+$/, "")} photo saved`, at });
  }
  for (const { path, at } of pictures!) {
    const [slug, picture] = path.split("/").slice(2);
    if (picture && !picture.startsWith("listing")) changes.push({ who: "models", what: `${nameOf(slug!)}: picture "${picture.replace(/\.\w+$/, "")}" made`, at });
  }
  for (const { path, at } of glbs!) changes.push({ who: "models", what: `${nameOf(posix.basename(path, ".glb"))}: 3D file built`, at });
  for (const { path, at } of stock!) if (path === "catalogue/models.json") changes.push({ who: "models", what: "3D progress saved", at });
  changes.push(...notes.flat());
  changes.sort((a, b) => b.at - a.at);
  items.sort((a, b) => b.at - a.at);
  return { items, broken, changes: changes.slice(0, 20), agents: Object.fromEntries(AGENTS.map((who, i) => [who, { note: notes[i]!.at(-1)?.what ?? null, at: changes.find((change) => change.who === who)?.at ?? null }])) };
}

async function body(request: IncomingMessage) {
  let text = "";
  for await (const chunk of request) {
    text += chunk;
    if (text.length > 1000) throw new Error("Too long");
  }
  return JSON.parse(text) as { slug?: unknown; status?: unknown };
}

/** Saves the owner's choice in the item's own file. */
async function decide({ slug, status }: { slug?: unknown; status?: unknown }) {
  if (typeof slug !== "string" || !/^[a-z0-9-]+$/.test(slug) || !DECISIONS.includes(status as string)) throw new Error("Not a valid choice");
  const path = `catalogue/${slug}.json`;
  const item = await json<Item>(path);
  await writeFile(`${path}.tmp`, `${JSON.stringify({ ...item, status }, null, 2)}\n`);
  await rename(`${path}.tmp`, path);
}

const server = createServer(async (request, response) => {
  const send = (code: number, type: string, content: string | Buffer) =>
    response.writeHead(code, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" }).end(content);
  try {
    // Only pages opened from this address may read or change anything, not other websites.
    const { host, origin } = request.headers;
    if (!host || !HOSTS.includes(host)) return send(403, "text/plain", "Not allowed");
    const path = decodeURIComponent(new URL(request.url!, `http://${host}`).pathname);
    if (request.method === "POST") {
      if (origin !== `http://${host}` || path !== "/decide") return send(403, "text/plain", "Not allowed");
      await decide(await body(request));
      return send(200, "application/json", "{}");
    }
    if (path === "/") return send(200, "text/html; charset=utf-8", await readFile("scripts/board.html"));
    if (path === "/state") return send(200, "application/json", JSON.stringify(await state()));
    const type = IMAGES[extname(path).toLowerCase()];
    const file = posix.normalize(path.replaceAll("\\", "/")).slice(1);
    if (type && file.startsWith("references/")) return send(200, type, await readFile(file));
    send(404, "text/plain", "Not found");
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
    send(missing ? 404 : 400, "text/plain", missing ? "Not found" : "That didn't work");
  }
});
server.listen(PORT, "127.0.0.1", () => console.log(`Board: http://localhost:${PORT}`));
