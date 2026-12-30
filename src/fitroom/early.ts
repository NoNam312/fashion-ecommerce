import type { Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { loadReflections } from "./reflections";

/**
 * Starts loading what the first look needs while the character is still being built, instead of afterwards.
 * Each thing is handed over once, because whoever takes it changes it and throws it away when done.
 */

const loader = new GLTFLoader();
const load = async (url: string): Promise<Object3D> => (await loader.loadAsync(url)).scene;

const models = new Map<string, Promise<Object3D>>();
let reflections: ReturnType<typeof loadReflections> | undefined;

/** Whoever takes it handles a failure. Until then it should not count as an error nobody dealt with. */
function hold<T>(promise: Promise<T>) {
  promise.catch(() => {});
  return promise;
}

export function startLoading(urls: readonly string[]) {
  for (const url of urls) if (!models.has(url)) models.set(url, hold(load(url)));
  reflections ??= hold(loadReflections());
}

export function takeModel(url: string) {
  const early = models.get(url);
  models.delete(url);
  return early ?? load(url);
}

export function takeReflections() {
  const early = reflections;
  reflections = undefined;
  return early ?? loadReflections();
}
