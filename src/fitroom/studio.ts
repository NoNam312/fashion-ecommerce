import {
  BackSide,
  Color,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  type WebGLRenderer,
} from "three";

/** A small white photo studio, drawn once, for glossy surfaces to reflect. */
export function createStudio(renderer: WebGLRenderer) {
  const scene = new Scene();
  const room = new Mesh(
    new SphereGeometry(10, 32, 16),
    new ShaderMaterial({
      side: BackSide,
      vertexShader: "varying float h; void main() { h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader:
        "varying float h; void main() { float v = mix(0.02, 0.5, smoothstep(0.3, 0.7, h)) + 0.45 * smoothstep(-0.25, -0.5, h); gl_FragColor = vec4(vec3(v), 1.0); }",
    }),
  );
  scene.add(room);

  const light = (size: [number, number], at: [number, number, number], strength: number) => {
    const mesh = new Mesh(new PlaneGeometry(...size), new MeshBasicMaterial({ color: new Color().setScalar(strength) }));
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  light([3.4, 1.8], [-3.6, 5, 4], 14);
  light([1, 5], [5.5, 1.6, 2.5], 9);
  light([1.4, 5], [-5.5, 1, -3], 8);
  light([9, 0.7], [0, 1.5, 7], 1.6);

  const generator = new PMREMGenerator(renderer);
  const target = generator.fromScene(scene, 0.01);
  generator.dispose();
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    object.material.dispose();
  });
  return target;
}
