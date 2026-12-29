import { PropertyBinding, Vector3 } from "three";
import { describe, expect, it } from "vitest";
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
    const triangles = figure.meshes.reduce((sum, mesh) => sum + mesh.geometry.index!.count / 3, 0);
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
