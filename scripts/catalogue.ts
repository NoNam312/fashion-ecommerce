// Checks the stock database and writes a page to look through it: `pnpm catalogue`.
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const SLOTS = ["head", "top", "outer", "bottom", "shoes", "accessory"];
const VIBES = ["chrome", "bubble", "cyber", "street"];
const STATUSES = ["found", "approved", "rejected", "test"];
const STATES = ["queued", "working", "done", "blocked"];

export type Item = {
  slug: string;
  name: string;
  slot: string;
  vibes: string[];
  status: string;
  source: { url: string; store: string | null; checkedOn: string };
  costCents: number | null;
  shippingCents: number | null;
  rating: number | null;
  reviews: number | null;
  sold: number | null;
  colours: string[];
  sizes: string[];
  sizeChartCm: Record<string, Record<string, number>> | null;
  material: string | null;
  cleanWhitePhoto: boolean;
  brandFree: boolean;
  photos: { main: string } & Record<string, string>;
  notes: string;
};
export type Model = { state: string; file?: string; note: string };

const listing = (url: string) => /^https:\/\/www\.aliexpress\.com\/item\/(\d+)\.html$/.exec(url)?.[1];

/** Everything wrong with one item, in plain words. Empty when it is fine. */
export function problems(item: Item, file: string): string[] {
  const found: string[] = [];
  const check = (ok: boolean, message: string) => ok || found.push(message);
  const count = (value: unknown) => value === null || (Number.isInteger(value) && (value as number) >= 0);
  check(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(item.slug) && `${item.slug}.json` === file, "slug must match the file name");
  check(Boolean(item.name), "name is missing");
  check(SLOTS.includes(item.slot), `unknown slot ${item.slot}`);
  check(item.vibes?.length > 0 && item.vibes.every((vibe) => VIBES.includes(vibe)), "needs at least one known vibe");
  check(STATUSES.includes(item.status), `unknown status ${item.status}`);
  check(Boolean(listing(item.source?.url)), "source.url must be a plain www.aliexpress.com/item/<number>.html link");
  check(/^\d{4}-\d\d-\d\d$/.test(item.source?.checkedOn), "source.checkedOn must be a date like 2026-12-29");
  for (const key of ["costCents", "shippingCents", "reviews", "sold"] as const) {
    check(count(item[key]), `${key} must be a whole number or null`);
  }
  check(item.rating === null || (item.rating >= 0 && item.rating <= 5), "rating must be 0 to 5, or null");
  check(Array.isArray(item.colours) && Array.isArray(item.sizes), "colours and sizes must be lists");
  check(typeof item.cleanWhitePhoto === "boolean", "cleanWhitePhoto must be true or false");
  check(
    item.cleanWhitePhoto === true || ["rejected", "test"].includes(item.status),
    "main photo must show the garment laid out alone on white, with no person or logo",
  );
  check(item.brandFree === true || item.status === "rejected", "branded items cannot be kept");
  check(Object.values(item.photos ?? {}).every((path) => path.startsWith("references/")), "photos must be in references/");
  check(Boolean(item.photos?.main), "photos.main is missing");
  return found;
}

/** Problems across the whole database: the same listing twice, or models nobody listed. */
export function clashes(items: Item[], models: Record<string, Model>): string[] {
  const seen = new Map<string, string>();
  const found: string[] = [];
  for (const { slug, source } of items) {
    const id = listing(source.url);
    if (!id) continue;
    if (seen.has(id)) found.push(`${slug}: same listing as ${seen.get(id)}`);
    seen.set(id, slug);
  }
  for (const [slug, { state }] of Object.entries(models)) {
    const item = items.find((other) => other.slug === slug);
    if (!item) found.push(`models.json: no item called ${slug}`);
    else if (state === "working" && item.status !== "approved") found.push(`models.json: ${slug} needs the owner's approval before it is modelled`);
    if (!STATES.includes(state)) found.push(`models.json: ${slug} has unknown state ${state}`);
  }
  return found;
}

export async function read(folder = "catalogue") {
  const files = (await readdir(folder)).filter((file) => file.endsWith(".json") && file !== "models.json").sort();
  const items = await Promise.all(files.map(async (file) => JSON.parse(await readFile(`${folder}/${file}`, "utf8")) as Item));
  const models = JSON.parse(await readFile(`${folder}/models.json`, "utf8")) as Record<string, Model>;
  const wrong = [...items.flatMap((item, i) => problems(item, files[i]!).map((text) => `${files[i]}: ${text}`)), ...clashes(items, models)];
  return { items, models, wrong };
}

const safe = (text: unknown) => String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (cents: number | null) => (cents === null ? "price not shown" : `AU$${(cents / 100).toFixed(2)}`);

function page(items: Item[], models: Record<string, Model>) {
  const cards = items.map((item) => {
    const facts = [
      `${money(item.costCents)}${item.shippingCents ? ` + ${money(item.shippingCents)} shipping` : ""}`,
      item.rating ? `${item.rating}★ (${item.reviews})` : "no rating",
      item.sold ? `${item.sold.toLocaleString("en-AU")}+ sold` : "",
    ];
    return `<article class="${safe(item.status)}"><img loading="lazy" alt="" src="../../${safe(item.photos.main)}">
<h2>${safe(item.name)}</h2><p>${safe(facts.filter(Boolean).join(" · "))}</p>
<p>${safe([item.slot, ...item.vibes].join(" · "))}</p>
<p><b>${safe(item.status)}</b> · 3D: ${safe(models[item.slug]?.state ?? "queued")} · white photo: ${item.cleanWhitePhoto ? "yes" : "no"}</p>
<p>${safe(item.notes)}</p><a href="${safe(item.source.url)}">Listing</a> <small>checked ${safe(item.source.checkedOn)}</small></article>`;
  });
  return `<!doctype html><meta charset="utf-8"><title>Stock database</title><style>
body{font:15px/1.45 system-ui;margin:32px;background:#fff;color:#16181c}main{display:grid;gap:28px;grid-template-columns:repeat(auto-fill,minmax(250px,1fr))}
img{width:100%;aspect-ratio:1;object-fit:contain;background:#fff;border:1px solid #e4e6ea}h2{font-size:17px;margin:10px 0 4px}p{margin:3px 0}.rejected{opacity:.4}</style>
<h1>Stock database (${items.length})</h1><p>Supplier photos, for our reference only.</p><main>${cards.join("\n")}</main>`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { items, models, wrong } = await read();
  for (const { slug, photos } of items) {
    for (const path of Object.values(photos ?? {})) if (!existsSync(path)) wrong.push(`${slug}: photo not found: ${path}`);
  }
  if (wrong.length > 0) {
    console.error(wrong.join("\n"));
    process.exit(1);
  }
  await mkdir("references/catalogue", { recursive: true });
  await writeFile("references/catalogue/index.html", page(items, models));
  console.log(`${items.length} items, all fine. Look through them in references/catalogue/index.html`);
}
