import {
  BackSide,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  FrontSide,
  Group,
  MathUtils,
  Mesh,
  MeshPhysicalMaterial,
  Vector3,
  type Material,
  type MeshPhysicalMaterialParameters,
  type Texture,
} from "three";

/**
 * The character's biker helmet: round 2 in docs/concepts/character.html.
 * Built in code for now. Part 6 replaces the geometry with a modelled version of the same design.
 */

export const FINISHES = {
  black: { shell: "#040405", metalness: 0, roughness: 0.22, stripe: "#c9ced6", visor: "#ff6414", trim: "#7b828a" },
  chrome: { shell: "#dfe4ea", metalness: 1, roughness: 0.07, stripe: "#101215", visor: "#4fa8d8", trim: "#8e98a4" },
  pearl: { shell: "#f1eff4", metalness: 0, roughness: 0.25, stripe: "#ff8fc2", visor: "#f2559c", trim: "#b9b8c4" },
} as const;

export type Finish = keyof typeof FINISHES;
export const DEFAULT_FINISH: Finish = "black";
export const isFinish = (value: string | null): value is Finish => value !== null && Object.hasOwn(FINISHES, value);

/** Too thin to see. */
const NO_COAT = 1e-4;

const { degToRad, lerp, smoothstep } = MathUtils;
/** Where the shell stops above the neck. */
const RIM = degToRad(-60);

type Spot = readonly [lon: number, lat: number];

/**
 * The shell as a function of direction, in metres from the helmet's centre.
 * Longitude 0 is straight ahead and positive is the character's left. Latitude is up and down.
 */
function shellPoint(lon: number, lat: number): Vector3 {
  const front = Math.max(0, Math.cos(lon));
  const round = Math.max(0, Math.cos(lat));
  const low = smoothstep(-lat, 0, degToRad(55));
  // Below the visor the shell stays full, so there is a proper chin bar instead of an egg.
  const width = lat < 0 ? Math.pow(round, 0.72) : Math.pow(round, 0.94);
  const depth = lat < 0 ? Math.pow(round, lerp(0.78, 0.5, front)) : Math.pow(round, 0.94);
  const chin = 0.02 * low * front * front;
  const cheekLine = 0.0035 * front * Math.exp(-(((lat + degToRad(27)) / degToRad(4.5)) ** 2));
  return new Vector3(
    0.12 * width * Math.sin(lon),
    0.139 * Math.sin(lat),
    0.148 * depth * Math.cos(lon) + chin + cheekLine,
  );
}

function shellNormal(lon: number, lat: number): Vector3 {
  const e = 0.002;
  const top = Math.min(lat, degToRad(88));
  const across = shellPoint(lon + e, top).sub(shellPoint(lon - e, top));
  const up = shellPoint(lon, top + e).sub(shellPoint(lon, top - e));
  return across.cross(up).normalize();
}

/** A point on the shell, lifted off it by `lift` metres. */
const onShell = ([lon, lat]: Spot, lift: number) =>
  shellPoint(lon, lat).addScaledVector(shellNormal(lon, lat), lift);

/** A surface from rows of points. All rows must be the same length. */
function sheet(rows: Vector3[][], closed = false): BufferGeometry {
  const width = rows[0]!.length;
  const index: number[] = [];
  for (let r = 0; r < rows.length - 1; r++) {
    for (let c = 0; c < (closed ? width : width - 1); c++) {
      const [a, b] = [r * width + c, r * width + ((c + 1) % width)];
      index.push(a, b, a + width, b, b + width, a + width);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(rows.flat().flatMap((p) => p.toArray()), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const range = (count: number) => Array.from({ length: count + 1 }, (_, i) => i / count);

function buildShell(around = 80, up = 44) {
  const rows = range(up).map((v) =>
    Array.from({ length: around }, (_, i) => shellPoint((i / around) * Math.PI * 2 - Math.PI, lerp(RIM, Math.PI / 2, v))),
  );
  return sheet(rows, true);
}

/** Dark padding that curls in under the shell to the neck. */
function buildCollar() {
  const rows = range(6).map((v) =>
    range(47).map((u) => {
      const lon = u * (47 / 48) * Math.PI * 2 - Math.PI;
      const edge = shellPoint(lon, RIM);
      const neck = new Vector3(0.044 * Math.sin(lon), edge.y + 0.014, 0.046 * Math.cos(lon));
      return edge.lerp(neck, v).add(new Vector3(0, -0.007 * Math.sin(Math.PI * v), 0));
    }),
  );
  return sheet(rows.reverse(), true);
}

const VISOR = { width: degToRad(77), top: degToRad(23), bottom: degToRad(-17) };

/** A point in the visor. The edge is the rounded rectangle where x⁴ + y⁴ = 1. */
function visorSpot(x: number, y: number, grow = 0): Spot {
  const middle = (VISOR.top + VISOR.bottom) / 2;
  const height = (VISOR.top - VISOR.bottom) / 2;
  // Narrower towards the hinges, like the sketch.
  const taper = 1 - 0.2 * Math.pow(Math.abs(x), 3);
  return [x * (VISOR.width + grow), middle + y * (height * taper + grow)];
}

function buildVisor() {
  const rows = range(28).map((v) => {
    // Rows bunch up towards the top and bottom, where the outline curves fastest.
    const y = Math.sin((v - 0.5) * Math.PI);
    const reach = Math.pow(Math.max(0, 1 - y ** 4), 0.25);
    return range(48).map((u) => {
      const x = (u * 2 - 1) * reach;
      return onShell(visorSpot(x, y), 0.0035 + 0.0035 * Math.max(0, 1 - x ** 4 - y ** 4));
    });
  });
  return sheet(rows);
}

/** The raised rubber seal around the visor. */
function buildSeal() {
  const profile: [grow: number, lift: number][] = [
    [-1.2, 0.002],
    [-0.8, 0.0058],
    [0.6, 0.0068],
    [2.2, 0.0055],
    [3, -0.001],
  ];
  const soften = (value: number) => Math.sign(value) * Math.sqrt(Math.abs(value));
  const rows = profile.map(([grow, lift]) =>
    range(119).map((u) => {
      const angle = u * (119 / 120) * Math.PI * 2;
      return onShell(visorSpot(soften(Math.cos(angle)), soften(Math.sin(angle)), degToRad(grow)), lift);
    }),
  );
  return sheet(rows.reverse(), true);
}

/** A flat patch laid over the shell between four corners: bottom left, bottom right, top right, top left. */
function buildPatch(corners: readonly [Spot, Spot, Spot, Spot], lift: number, across: number, up: number) {
  const [a, b, c, d] = corners;
  const mix = (axis: 0 | 1, u: number, v: number) => lerp(lerp(a[axis], b[axis], u), lerp(d[axis], c[axis], u), v);
  return sheet(range(up).map((v) => range(across).map((u) => onShell([mix(0, u, v), mix(1, u, v)], lift))));
}

/** Racing stripes run over the crown at a fixed distance from the middle, so they stay an even width. */
function buildStripe(from: number, to: number) {
  const rows = range(40).map((v) => {
    // Angle over the top, from just above the visor to the nape.
    const angle = lerp(degToRad(27), degToRad(200), v);
    return range(4).map((u) => {
      const x = lerp(from, to, u);
      const side = Math.sqrt(Math.max(0, 1 - (x / 0.12) ** 2));
      const [y, z] = [Math.sin(angle) * side, Math.cos(angle) * side];
      return onShell([Math.atan2(x / 0.12, z), Math.asin(MathUtils.clamp(y, -1, 1))], 0.0007);
    });
  });
  return sheet(rows);
}

const spot = (lon: number, lat: number): Spot => [degToRad(lon), degToRad(lat)];
const mirror = ([a, b, c, d]: readonly [Spot, Spot, Spot, Spot]) =>
  [b, a, d, c].map(([lon, lat]): Spot => [-lon, lat]) as [Spot, Spot, Spot, Spot];

const CHIN_VENT = [spot(-12, -45), spot(12, -45), spot(16, -35), spot(-16, -35)] as const;
const CHEEK_VENT = [spot(29, -39), spot(42, -34), spot(45, -26.5), spot(29, -33)] as const;
const BROW_VENT = [spot(17, 40), spot(33, 37), spot(34, 41), spot(18, 44)] as const;

/** Grows a patch outwards from its middle, for the thin rim behind each vent. */
function grow(corners: readonly [Spot, Spot, Spot, Spot], by: number) {
  const middle = [0, 1].map((axis) => corners.reduce((sum, corner) => sum + corner[axis as 0 | 1], 0) / 4);
  return corners.map(([lon, lat]): Spot => [
    lon + Math.sign(lon - middle[0]!) * degToRad(by),
    lat + Math.sign(lat - middle[1]!) * degToRad(by),
  ]) as [Spot, Spot, Spot, Spot];
}

export function createHelmet(finish: Finish = DEFAULT_FINISH) {
  const look = FINISHES[finish];
  // Every part is two-sided with a clear coat, however thin, so the graphics card can draw them all the same way.
  // Each different way takes time to prepare before the character can appear.
  const paint = (options: MeshPhysicalMaterialParameters) => new MeshPhysicalMaterial({ clearcoat: NO_COAT, side: DoubleSide, ...options });
  const materials = {
    shell: paint({
      color: look.shell,
      metalness: look.metalness,
      roughness: look.roughness,
      // The clear coat does the shining, so the paint underneath stays deep.
      specularIntensity: look.metalness ? 1 : 0.2,
      clearcoat: look.metalness ? NO_COAT : 1,
      clearcoatRoughness: 0.04,
      shadowSide: BackSide,
    }),
    visor: paint({ color: look.visor, metalness: 1, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03, shadowSide: BackSide }),
    stripe: paint({ color: look.stripe, roughness: 0.3, clearcoat: 1 }),
    rubber: paint({ color: "#060607", roughness: 0.65 }),
    lining: paint({ color: "#060607", roughness: 0.9, shadowSide: FrontSide }),
    trim: paint({ color: look.trim, metalness: 0.9, roughness: 0.3 }),
    metal: paint({ color: "#dfe4ea", metalness: 1, roughness: 0.14, shadowSide: BackSide }),
  };

  const group = new Group();
  group.name = "helmet";
  const add = (geometry: BufferGeometry, material: Material) => {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };

  add(buildShell(), materials.shell);
  // Without a lining you could see straight through the shell from behind.
  // It is a little smaller, or its corners would touch the shell and show as dots.
  add(buildShell(32, 12), materials.lining).scale.setScalar(0.985);
  add(buildCollar(), materials.rubber);
  add(buildSeal(), materials.rubber);
  add(buildVisor(), materials.visor);
  add(buildStripe(-0.05, -0.024), materials.stripe);
  add(buildStripe(-0.018, -0.011), materials.stripe);

  for (const vent of [CHIN_VENT, CHEEK_VENT, mirror(CHEEK_VENT), BROW_VENT]) {
    add(buildPatch(grow(vent, 0.9), 0.0009, 12, 5), materials.trim);
    add(buildPatch(vent, 0.0016, 12, 5), materials.rubber);
  }
  for (const lat of [-38.5, -41.8]) {
    add(buildPatch([spot(-12.5, lat - 0.45), spot(12.5, lat - 0.45), spot(12.8, lat + 0.45), spot(-12.8, lat + 0.45)], 0.0023, 12, 1), materials.trim);
  }

  for (const side of [-1, 1]) {
    const place = spot(side * 84, 3);
    const out = shellNormal(...place);
    const disc = (radius: number, height: number, lift: number, material: Material) => {
      const mesh = add(new CylinderGeometry(radius * 0.86, radius, height, 32), material);
      mesh.position.copy(onShell(place, lift));
      mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), out);
    };
    disc(0.0165, 0.012, 0.005, materials.metal);
    disc(0.0065, 0.004, 0.012, materials.rubber);
  }

  return {
    group,
    setReflections(texture: Texture | null) {
      for (const material of Object.values(materials)) {
        material.envMap = texture;
        material.needsUpdate = true;
      }
    },
    dispose() {
      for (const child of group.children) (child as Mesh).geometry.dispose();
      for (const material of Object.values(materials)) material.dispose();
    },
  };
}
