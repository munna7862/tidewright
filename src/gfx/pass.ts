import * as THREE from 'three';
import { G, PRELUDE } from './globals.ts';

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const triangle = new THREE.BufferGeometry();
triangle.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const mesh = new THREE.Mesh(triangle);
mesh.frustumCulled = false;
const scene = new THREE.Scene();
scene.add(mesh);

type Uniforms = Record<string, { value: unknown }>;

/** A shader that fills a whole render target. `vUv` runs from 0 to 1. */
export class Pass {
  readonly material: THREE.ShaderMaterial;

  constructor(name: string, fragment: string, uniforms: Uniforms = {}, params: THREE.ShaderMaterialParameters = {}) {
    this.material = new THREE.ShaderMaterial({
      name,
      glslVersion: THREE.GLSL3,
      uniforms: { ...G, ...uniforms },
      vertexShader: 'out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,1.,1.); }',
      fragmentShader: `${PRELUDE}\nin vec2 vUv;\n${fragment}`,
      depthTest: false,
      depthWrite: false,
      ...params,
    });
  }

  set(name: string, value: unknown): this {
    this.material.uniforms[name]!.value = value;
    return this;
  }

  render(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null, layer = 0): void {
    mesh.material = this.material;
    renderer.setRenderTarget(target, layer);
    renderer.render(scene, camera);
  }
}

export function makeTarget(
  width: number, height: number, options: THREE.RenderTargetOptions = {},
): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    ...options,
  });
}
