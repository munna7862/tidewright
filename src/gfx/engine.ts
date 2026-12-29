import * as THREE from 'three';
import type { Heavens } from '../game/clock.ts';
import type { Quality } from '../game/quality.ts';
import type { Terrain } from '../world/terrain.ts';
import { Atmosphere } from './atmosphere.ts';
import { G } from './globals.ts';
import { GroundMesh } from './groundMesh.ts';
import { bakeGroundTextures } from './groundTextures.ts';
import { makeTarget } from './pass.ts';
import { Post } from './post.ts';
import { GroundShadows, ObjectShadows } from './shadows.ts';
import { makeSkyDome } from './skydome.ts';

/** Owns the graphics card: what gets drawn, in which order, into what. */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.12, 14000);
  readonly scene = new THREE.Scene();
  readonly shadows: ObjectShadows;
  readonly post = new Post();
  private readonly atmosphere: Atmosphere;
  private readonly groundShadows = new GroundShadows();
  private readonly ground: GroundMesh;
  private readonly quality: Quality;
  private main!: THREE.WebGLRenderTarget;
  /** Extra scaling, so that a slow computer draws fewer pixels rather than fewer frames. */
  private ease = 1;
  private size: [number, number] = [0, 0];

  constructor(canvas: HTMLCanvasElement, terrain: Terrain, quality: Quality) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance',
    });
    const r = this.renderer;
    r.autoClear = false;
    r.info.autoReset = false;
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.LinearSRGBColorSpace;

    const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    white.needsUpdate = true;
    G.uCloudShadow.value = white;
    this.shadows = new ObjectShadows(quality.shadowSize, [20, 78, 280]);
    this.atmosphere = new Atmosphere();
    const textures = bakeGroundTextures(r, quality.textureSize, Math.min(8, r.capabilities.getMaxAnisotropy()));
    this.ground = new GroundMesh(r, terrain, textures, quality.detail);
    this.scene.add(this.ground.mesh, makeSkyDome());
    this.post.occlusion = quality.occlusion;
  }

  resize(width: number, height: number, ratio: number): void {
    const s = ratio * this.quality.scale * this.ease;
    const w = Math.max(16, Math.round(width * s));
    const h = Math.max(16, Math.round(height * s));
    if (w === this.size[0] && h === this.size[1]) return;
    this.size = [w, h];
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    G.uResolution.value.set(w, h);
    this.main?.dispose();
    const depth = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.main = makeTarget(w, h, { depthBuffer: true, depthTexture: depth, samples: this.quality.samples });
    this.post.resize(w, h);
  }

  /** Lowers or raises the number of pixels. Returns whether it changed. */
  setEase(ease: number): boolean {
    const next = Math.min(1, Math.max(0.5, ease));
    if (Math.abs(next - this.ease) < 0.04) return false;
    this.ease = next;
    return true;
  }

  get easing(): number {
    return this.ease;
  }

  /** `still` draws every shadow map at once, for a picture rather than a moving view. */
  render(sky: Heavens, still = false): void {
    const r = this.renderer;
    r.info.reset();
    this.camera.updateMatrixWorld();
    G.uCamPos.value.copy(this.camera.position);
    G.uSeaLevel.value = sky.sea;
    this.atmosphere.aim(sky);
    this.atmosphere.render(r);
    this.groundShadows.render(r);
    this.shadows.render(r, this.camera, still);
    this.ground.update(this.camera);
    r.setRenderTarget(this.main);
    r.setClearColor(0x000000, 1);
    r.clear(true, true, false);
    r.render(this.scene, this.camera);
    this.post.adapt();
    this.post.render(r, this.main.texture, this.main.depthTexture!, this.camera);
  }
}
