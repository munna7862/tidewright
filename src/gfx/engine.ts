import * as THREE from 'three';
import type { Heavens } from '../game/clock.ts';
import type { Quality } from '../game/quality.ts';
import type { Ground } from '../world/terrain.ts';
import { Atmosphere } from './atmosphere.ts';
import { Clouds } from './clouds.ts';
import type { Shine } from '../game/lights.ts';
import { G, LIGHTS } from './globals.ts';
import { undergrowth } from '../world/undergrowth.ts';
import { scatter as scatterPlants, stampRocks, type Scatter } from '../world/scatter.ts';
import { Forest } from './forest.ts';
import { makeMeadow } from './grass.ts';
import { GroundMesh } from './groundMesh.ts';
import { bakeGroundTextures } from './groundTextures.ts';
import { makeTarget } from './pass.ts';
import { Post } from './post.ts';
import { Rain } from './rain.ts';
import { GroundShadows, ObjectShadows } from './shadows.ts';
import { makeSkyDome } from './skydome.ts';
import { Water } from './water.ts';

/** Owns the graphics card: what gets drawn, in which order, into what. */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.12, 14000);
  readonly scene = new THREE.Scene();
  readonly shadows: ObjectShadows;
  readonly post = new Post();
  private readonly atmosphere: Atmosphere;
  private readonly clouds: Clouds;
  private readonly rain: Rain;
  private readonly groundShadows = new GroundShadows();
  readonly ground: GroundMesh;
  readonly water: Water;
  readonly meadow: ReturnType<typeof makeMeadow>;
  readonly forest: Forest;
  readonly plants: Scatter;
  /** Holds stand-ins for built things, which move with their parts. */
  readonly built = new THREE.Group();
  readonly builtShadows = new THREE.Group();
  private readonly quality: Quality;
  private main!: THREE.WebGLRenderTarget;
  private size: [number, number] = [0, 0];
  private first = true;
  /** How much of the sun the clouds take away, 0 to 1. */
  gloom = 0;
  /** Set when the browser takes the graphics card away, after sleep for example. */
  lost = false;
  onLost = (): void => {};

  constructor(canvas: HTMLCanvasElement, ground: Ground, quality: Quality) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance',
    });
    const r = this.renderer;
    r.autoClear = false;
    r.info.autoReset = false;
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.LinearSRGBColorSpace;

    canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
      this.onLost();
    });
    this.shadows = new ObjectShadows(quality.shadowSize, [20, 78, 280]);
    this.atmosphere = new Atmosphere();
    this.clouds = new Clouds(r, quality.cloudSize, quality.cloudSteps);
    this.plants = scatterPlants(ground, quality.forest);
    stampRocks(ground.terrain, this.plants);
    const textures = bakeGroundTextures(r, quality.textureSize, Math.min(8, r.capabilities.getMaxAnisotropy()));
    this.ground = new GroundMesh(r, ground.terrain, textures, quality.detail);
    this.forest = new Forest(r, this.plants, undergrowth(ground, this.plants, quality.forest), textures, quality.plantReach, quality.samples > 0);
    this.meadow = makeMeadow(quality.grass);
    this.scene.add(this.ground.mesh, this.forest.group, this.meadow, makeSkyDome());
    this.scene.add(this.built);
    this.shadows.scene.add(this.forest.shadowGroup, this.builtShadows);
    this.water = new Water(ground, quality.mirror, quality.seaDetail);
    this.rain = new Rain(quality.grass);
    // Rain is drawn after the water, which copies what lies behind it.
    this.water.scene.add(this.rain.group);
    this.post.occlusion = quality.occlusion;
  }

  /** Lets the browser prepare the shaders in the background, while the title is showing. */
  async prepare(): Promise<void> {
    if (!this.renderer.extensions.has('KHR_parallel_shader_compile')) return;
    await Promise.all([
      this.renderer.compileAsync(this.scene, this.camera), this.renderer.compileAsync(this.water.scene, this.camera),
    ]);
  }

  resize(width: number, height: number, ratio: number): void {
    const s = ratio * this.quality.scale;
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
    this.water.resize(w, h);
    this.post.resize(w, h);
  }

  /**
   * Sets a small warm light. Eyes that are used to the dark make a lamp look
   * brighter, but not a hundred times, so its strength follows the exposure.
   */
  lamp(i: number, x: number, y: number, z: number, reach: number, strength: number, colour: readonly [number, number, number] = [1, 0.58, 0.24]): void {
    G.uLampPos.value[i]!.set(x, y, z, reach);
    const k = strength * (0.8 / this.post.exposure) ** 0.8;
    G.uLampColor.value[i]!.setRGB(colour[0] * k, colour[1] * k, colour[2] * k);
  }

  /** Sets the lanterns and torches that light this picture. */
  kindle(all: readonly Shine[]): void {
    const k = (0.8 / this.post.exposure) ** 0.8;
    G.uLights.value = Math.min(LIGHTS, all.length);
    all.slice(0, LIGHTS).forEach((l, i) => {
      // Flames are never quite still, and no two alike.
      const t = G.uTime.value + l.x * 3.1 + l.z * 1.7;
      const p = l.power * k * (0.93 + 0.07 * Math.sin(t * 9.1) * Math.sin(t * 5.3 + 1));
      G.uLightPos.value[i]!.set(l.x, l.y, l.z, l.reach);
      G.uLightColor.value[i]!.setRGB(p, 0.56 * p, 0.23 * p);
      const r = l.room;
      G.uLightAt.value[i]!.set(r?.x ?? 0, r?.z ?? 0, Math.cos(r?.turn ?? 0), Math.sin(r?.turn ?? 0));
      G.uLightBox.value[i]!.set(r?.w ?? 0, r?.d ?? 0, r?.y0 ?? 0, r?.y1 ?? 0);
    });
  }

  /** Points sun and moon and opens the eye for this hour, before anything asks how dark it is. */
  aim(sky: Heavens): void {
    G.uSeaLevel.value = sky.sea;
    this.atmosphere.aim(sky);
    this.post.adapt(this.gloom);
  }

  /** `still` draws every shadow map at once, for a picture rather than a moving view. */
  render(sky: Heavens, still = false): void {
    const r = this.renderer;
    r.info.reset();
    this.camera.updateMatrixWorld();
    G.uCamPos.value.copy(this.camera.position);
    this.aim(sky);
    this.atmosphere.render(r, () => this.clouds.render(r, this.atmosphere.cloudSun, this.atmosphere.cloudDir, still));
    this.groundShadows.render(r);
    this.shadows.render(r, this.camera, still || this.first, (i, ball) => this.forest.cast(i, ball));
    this.first = false;
    this.ground.update(this.camera);
    this.forest.update(this.camera);
    r.setRenderTarget(this.main);
    r.setClearColor(0x000000, 1);
    r.clear(true, true, false);
    r.render(this.scene, this.camera);
    this.rain.update();
    const wet = this.water.render(r, this.main, this.camera);
    this.post.render(r, wet.texture, wet.depthTexture!, this.camera);
  }
}
