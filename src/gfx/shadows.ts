import * as THREE from 'three';
import { G } from './globals.ts';
import { makeTarget, Pass } from './pass.ts';

/** Shadows of trees, walls and people, sharp near you and softer further off. */
export class ObjectShadows {
  /** Holds stand-ins for everything that casts a shadow. */
  readonly scene = new THREE.Scene();
  private readonly targets: THREE.WebGLRenderTarget[] = [];
  readonly cameras: THREE.OrthographicCamera[] = [];
  private readonly reaches: readonly number[];
  private frame = 0;

  constructor(size: number, reaches: readonly number[]) {
    this.reaches = reaches;
    this.scene.matrixWorldAutoUpdate = true;
    G.uCsmSize.value = size;
    const slots = [G.uCsm0, G.uCsm1, G.uCsm2];
    for (let i = 0; i < 3; i++) {
      const depth = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
      depth.compareFunction = THREE.LessEqualCompare;
      depth.minFilter = depth.magFilter = THREE.LinearFilter;
      const target = new THREE.WebGLRenderTarget(size, size, {
        depthBuffer: true, depthTexture: depth, format: THREE.RedFormat, type: THREE.UnsignedByteType,
      });
      this.targets.push(target);
      slots[i]!.value = depth;
      this.cameras.push(new THREE.OrthographicCamera());
    }
  }

  private fit(i: number, view: THREE.PerspectiveCamera): void {
    const near = i === 0 ? 0 : this.reaches[i - 1]! * 0.8;
    const far = this.reaches[i]!;
    const t = Math.tan((view.fov * Math.PI) / 360);
    const k = t * t * (1 + view.aspect * view.aspect);
    // The smallest ball around this slice of the view. A ball keeps its size as you turn.
    const mid = Math.min(far, ((near + far) / 2) * (1 + k));
    const radius = Math.sqrt((far - mid) ** 2 + far * far * k);
    const size = G.uCsmSize.value;
    const texel = (2 * radius) / size;
    const cam = this.cameras[i]!;
    const centre = new THREE.Vector3(0, 0, -mid).applyMatrix4(view.matrixWorld);
    cam.up.set(0, 1, 0);
    if (Math.abs(G.uKeyDir.value.y) > 0.98) cam.up.set(0, 0, 1);
    cam.position.set(0, 0, 0);
    cam.lookAt(G.uKeyDir.value.clone().negate());
    cam.updateMatrixWorld();
    // Move in whole shadow pixels only, or edges shimmer as you walk.
    const local = centre.clone().applyMatrix4(cam.matrixWorldInverse.copy(cam.matrixWorld).invert());
    local.x = Math.round(local.x / texel) * texel;
    local.y = Math.round(local.y / texel) * texel;
    cam.position.copy(local.applyMatrix4(cam.matrixWorld));
    const depth = radius + 160;
    cam.position.addScaledVector(G.uKeyDir.value, depth);
    cam.left = cam.bottom = -radius;
    cam.right = cam.top = radius;
    cam.near = 0;
    cam.far = depth + radius + 40;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    G.uCsmMatrix.value[i]!.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    G.uCsmTexel.value.setComponent(i, texel);
  }

  /** Draws the near map every frame and the far ones in turn, unless `all` is set. */
  render(renderer: THREE.WebGLRenderer, view: THREE.PerspectiveCamera, all: boolean, prepare?: (cascade: number, reach: number) => void): void {
    this.frame++;
    for (let i = 0; i < 3; i++) {
      if (!all && i === 1 && this.frame % 2 !== 0) continue;
      if (!all && i === 2 && this.frame % 4 !== 1) continue;
      this.fit(i, view);
      prepare?.(i, this.reaches[i]!);
      renderer.setRenderTarget(this.targets[i]!);
      renderer.clear(true, true, false);
      renderer.render(this.scene, this.cameras[i]!);
    }
  }
}

const GROUND_SHADOW = /* glsl */ `
out vec4 o;
void main(){ vec2 xz=vUv*WORLD-HALFW; vec2 d=normalize(uKeyDir.xz+vec2(1e-5)); float rise=max(uKeyDir.y,.015)/max(length(uKeyDir.xz),1e-4);
  float reach=min(1900.,290./rise); float top=-60.,soft=.5;
  for(int i=1;i<=80;i++){ float f=float(i)/80.; float t=3.+reach*f*f; vec2 q=xz+d*t; if(max(abs(q.x),abs(q.y))>HALFW)break; float h=groundHeight(q)-t*rise; if(h>top){ top=h; soft=.5+t*.014; } }
  o=vec4(top,soft,0.,1.); }`;

/** Shadows that hills throw, for the whole island at once. */
export class GroundShadows {
  private readonly target = makeTarget(1024, 1024, { format: THREE.RGFormat });
  private readonly pass = new Pass('ground shadow', GROUND_SHADOW);
  private readonly last = new THREE.Vector3(0, -2, 0);

  constructor() {
    G.uGroundShadow.value = this.target.texture;
  }

  render(renderer: THREE.WebGLRenderer): void {
    if (this.last.distanceTo(G.uKeyDir.value) < 0.0025) return;
    this.last.copy(G.uKeyDir.value);
    this.pass.render(renderer, this.target);
  }
}
