import { Box3, PropertyBinding, Vector3, type Mesh } from "three";
import { describe, expect, it } from "vitest";
import { FINISHES, createHelmet, isFinish, type Finish } from "./helmet";
import { BONE_NAMES, JOINTS, REGIONS, jointAt, mirrorName } from "./skeleton";
import { createStandIn } from "./standIn";

describe("skeleton", () => {
  it("uses unique names that survive GLTFLoader", () => {
    expect(new Set(BONE_NAMES).size).toBe(BONE_NAMES.length);
    for (const name of BONE_NAMES) expect(PropertyBinding.sanitizeNodeName(name)).toBe(name);
  });

  it("lists parents before children and mirrors left to right", () => {
    JOINTS.forEach(({ parent }, i) => {
      if (parent) expect(BONE_NAMES.slice(0, i)).toContain(parent);
    });
    for (const name of BONE_NAMES.filter((n) => n.endsWith("_l"))) {
      const [x, y, z] = jointAt(name);
      expect(jointAt(mirrorName(name))).toEqual([-x, y, z]);
    }
  });
});

describe("stand-in figure", () => {
  const figure = createStandIn();

  it("has every region a garment can hide", () => {
    const parts = new Set(figure.meshes.map((mesh) => mesh.userData.part));
    for (const region of REGIONS) expect(parts).toContain(region);
  });

  it("stays inside the avatar triangle budget", () => {
    const meshes = [...figure.meshes, ...(figure.helmet.group.children as Mesh[])];
    const triangles = meshes.reduce((sum, mesh) => sum + mesh.geometry.index!.count / 3, 0);
    expect(triangles).toBeLessThanOrEqual(35_000);
  });

  it("has valid skin weights", () => {
    for (const { geometry } of figure.meshes) {
      const weight = geometry.getAttribute("skinWeight");
      const index = geometry.getAttribute("skinIndex");
      for (let i = 0; i < weight.count; i++) {
        expect(weight.getX(i) + weight.getY(i)).toBeCloseTo(1, 5);
        expect(Math.max(index.getX(i), index.getY(i))).toBeLessThan(BONE_NAMES.length);
      }
    }
  });

  it("faces outwards on both sides", () => {
    for (const { geometry, name } of figure.meshes) {
      const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
      const position = geometry.getAttribute("position");
      const normal = geometry.getAttribute("normal");
      const index = geometry.index!;
      const n = new Vector3();
      let agree = 0;
      let outward = 0;
      const middle = new Vector3();
      for (let i = 0; i < index.count; i++) middle.add(a.fromBufferAttribute(position, index.getX(i)));
      middle.divideScalar(index.count);
      for (let i = 0; i < index.count; i += 3) {
        a.fromBufferAttribute(position, index.getX(i));
        b.fromBufferAttribute(position, index.getX(i + 1));
        c.fromBufferAttribute(position, index.getX(i + 2));
        n.fromBufferAttribute(normal, index.getX(i));
        const face = b.sub(a).cross(c.sub(a));
        if (face.dot(n) >= 0) agree++;
        if (face.dot(a.sub(middle)) > 0) outward++;
      }
      expect(agree / (index.count / 3), name).toBeGreaterThan(0.95);
      expect(outward / (index.count / 3), name).toBeGreaterThan(0.8);
    }
  });
});

describe("helmet", () => {
  it.each(Object.keys(FINISHES) as Finish[])("builds a sensible size in %s", (finish) => {
    const size = new Box3().setFromObject(createHelmet(finish).group).getSize(new Vector3());
    expect(size.x).toBeGreaterThan(0.23);
    expect(size.x).toBeLessThan(0.29);
    expect(size.y).toBeGreaterThan(0.24);
    expect(size.y).toBeLessThan(0.3);
    expect(size.z).toBeGreaterThan(0.28);
    expect(size.z).toBeLessThan(0.35);
  });

  it("rides on the head bone", () => {
    const figure = createStandIn();
    expect(figure.helmet.group.parent).toBe(figure.bones.get("head"));
  });

  it("only accepts known finishes from the address bar", () => {
    expect(isFinish("chrome")).toBe(true);
    for (const value of ["gold", "toString", "", null]) expect(isFinish(value)).toBe(false);
  });
});
