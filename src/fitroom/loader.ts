import type { Object3D } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** Garment files are shrunk by `pnpm models:optimise`, so the loader needs the matching unpacker. */
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export const loadGlb = async (url: string): Promise<Object3D> => (await loader.loadAsync(url)).scene;
