import * as THREE from 'three';
import { makeRng } from '../core/noise.ts';
import type { Crop } from '../game/farm.ts';
import { makeMaterial } from './globals.ts';

type V3 = readonly [number, number, number];

/** Leaves, stalks, petals and fruit, gathered into one shape. A corner knows whether it is green (0) or fruit and flower (1). */
class Sprig {
  readonly at: number[] = [];
  readonly normal: number[] = [];
  readonly colour: number[] = [];
  readonly part: number[] = [];
  readonly index: number[] = [];

  private corner(p: THREE.Vector3, n: THREE.Vector3, c: V3, part: number, thin: number): number {
    this.at.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.colour.push(...c);
    this.part.push(part, thin);
    return this.at.length / 3 - 1;
  }

  /** A leaf along a bent spine, `wide` at its widest, folded a little along the middle. */
  leaf(from: V3, to: V3, up: V3, wide: number, c: V3, o: { part?: number; rows?: number; cup?: number; droop?: number; blunt?: number; vein?: V3 } = {}): this {
    const { part = 0, rows = 4, cup = 0.25, droop = 0.15, blunt = 0.45, vein = c } = o;
    const [a, b, u] = [new THREE.Vector3(...from), new THREE.Vector3(...to), new THREE.Vector3(...up).normalize()];
    const along = b.clone().sub(a);
    const long = along.length();
    const side = along.clone().normalize().cross(u).normalize();
    let last: number[] = [];
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      const mid = a.clone().addScaledVector(along, t).addScaledVector(u, droop * long * 4 * t * (1 - t) - droop * long * t * t);
      const w = wide * Math.sin(Math.PI * Math.min(1, t ** blunt * 0.96 + 0.04)) ** 0.8;
      const n = u.clone().addScaledVector(along, (-0.6 * (0.5 - t)) / long).normalize();
      const row = [-1, 0, 1].map((s) => {
        const p = mid.clone().addScaledVector(side, s * w).addScaledVector(u, Math.abs(s) * w * cup);
        return this.corner(p, n.clone().addScaledVector(side, -s * cup * 1.6).normalize(), s === 0 ? vein : c, part, 1);
      });
      if (i) for (const k of [0, 1]) this.index.push(last[k]!, last[k + 1]!, row[k + 1]!, last[k]!, row[k + 1]!, row[k]!);
      last = row;
    }
    return this;
  }

  /** A round stalk from one spot to another. */
  stalk(from: V3, to: V3, r0: number, r1: number, c: V3, part = 0): this {
    const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
    const d = b.clone().sub(a).normalize();
    const x = new THREE.Vector3(0.3, 0.1, 1).cross(d).normalize();
    const y = d.clone().cross(x);
    const rings = [[a, r0], [b, r1]].map(([p, r]) => [0, 1, 2, 3, 4].map((k) => {
      const n = x.clone().multiplyScalar(Math.cos((k / 5) * 6.2832)).addScaledVector(y, Math.sin((k / 5) * 6.2832));
      return this.corner((p as THREE.Vector3).clone().addScaledVector(n, r as number), n, c, part, 0.3);
    }));
    for (let k = 0; k < 5; k++) {
      const q = (k + 1) % 5;
      this.index.push(rings[0]![k]!, rings[0]![q]!, rings[1]![q]!, rings[0]![k]!, rings[1]![q]!, rings[1]![k]!);
    }
    return this;
  }

  /** Something round and full: `radius` for each step from bottom to top. */
  fruit(c: V3, r: V3, colour: V3, o: { part?: number; taper?: number; ribs?: number; top?: V3; sides?: number; rows?: number } = {}): this {
    const { part = 1, taper = 0, ribs = 0, top = colour, sides = 9, rows = 6 } = o;
    const base = this.at.length / 3;
    for (let j = 0; j <= rows; j++) {
      const a = (j / rows) * Math.PI;
      for (let i = 0; i <= sides; i++) {
        const b = (i / sides) * Math.PI * 2;
        const k = (1 + ribs * Math.cos(b * 8)) * (1 + taper * Math.cos(a));
        const n = new THREE.Vector3((Math.sin(a) * Math.cos(b)) / r[0], Math.cos(a) / r[1], (Math.sin(a) * Math.sin(b)) / r[2]).normalize();
        this.corner(new THREE.Vector3(c[0] + Math.sin(a) * Math.cos(b) * r[0] * k, c[1] + Math.cos(a) * r[1], c[2] + Math.sin(a) * Math.sin(b) * r[2] * k), n, j < 2 ? top : colour, part, 0.05);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < sides; i++) {
      const q = base + j * (sides + 1) + i;
      this.index.push(q, q + 1, q + sides + 1, q + 1, q + sides + 2, q + sides + 1);
    }
    return this;
  }

  build(): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('aColour', new THREE.Float32BufferAttribute(this.colour, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 2));
    g.setIndex(this.index);
    return g;
  }
}

const ring = (n: number, f: (a: number, i: number) => void, off = 0): void => {
  for (let i = 0; i < n; i++) f(((i + off) / n) * Math.PI * 2, i);
};

/** What each crop looks like when it is ripe. They stand on y 0. */
const SHAPES: Record<Crop, (s: Sprig, rng: () => number) => void> = {
  carrot: (s, rng) => {
    s.fruit([0, 0.0, 0], [0.028, 0.05, 0.028], [0.62, 0.2, 0.03], { sides: 8, rows: 4 });
    ring(9, (a, i) => {
      const lean = 0.35 + (i % 3) * 0.22;
      const tall = 0.24 + rng() * 0.1;
      const tip: V3 = [Math.cos(a) * lean * tall, tall, Math.sin(a) * lean * tall];
      s.stalk([0, 0.02, 0], tip, 0.004, 0.0018, [0.1, 0.2, 0.05]);
      // Feathers: small leaflets in pairs up the stalk.
      for (let k = 2; k <= 6; k++) {
        const t = k / 6;
        const m: V3 = [tip[0] * t, tip[1] * t, tip[2] * t];
        const w = 0.05 * (1.25 - t * 0.7);
        for (const side of [-1, 1]) {
          const b = a + side * 1.25;
          s.leaf(m, [m[0] + Math.cos(b) * w, m[1] + 0.02, m[2] + Math.sin(b) * w], [0, 1, 0], 0.011, [0.075 + rng() * 0.03, 0.2, 0.035], { rows: 2, droop: 0.05 });
        }
      }
    });
  },
  cabbage: (s, rng) => {
    const pale: V3 = [0.36, 0.44, 0.22];
    s.fruit([0, 0.13, 0], [0.105, 0.1, 0.105], [0.25, 0.37, 0.13], { part: 1, ribs: 0.03, sides: 14, rows: 8, top: [0.32, 0.43, 0.18] });
    for (const [n, out, tall, wide, c] of [[5, 0.13, 0.2, 0.085, [0.17, 0.3, 0.1]], [7, 0.23, 0.13, 0.115, [0.11, 0.24, 0.095]], [7, 0.27, 0.05, 0.12, [0.085, 0.2, 0.085]]] as const) {
      ring(n, (a) => s.leaf([Math.cos(a) * 0.03, 0.03, Math.sin(a) * 0.03], [Math.cos(a) * out, tall + rng() * 0.03, Math.sin(a) * out], [-Math.cos(a) * 0.55, 1, -Math.sin(a) * 0.55], wide, c, { rows: 5, cup: 0.42, droop: -0.18, blunt: 0.62, vein: pale }), rng());
    }
  },
  strawberry: (s, rng) => {
    ring(9, (a, i) => {
      const out = 0.07 + 0.05 * (i % 3);
      const tall = 0.11 + rng() * 0.05;
      const m: V3 = [Math.cos(a) * out, tall, Math.sin(a) * out];
      s.stalk([0, 0, 0], m, 0.0035, 0.0025, [0.16, 0.2, 0.06]);
      for (const k of [-1, 0, 1]) {
        const b = a + k * 1.05;
        s.leaf(m, [m[0] + Math.cos(b) * 0.075, m[1] - 0.012, m[2] + Math.sin(b) * 0.075], [0, 1, 0], 0.034, [0.06 + rng() * 0.03, 0.19 + rng() * 0.04, 0.045], { rows: 3, cup: 0.2, blunt: 0.7, vein: [0.13, 0.26, 0.08] });
      }
    });
    ring(5, (a, i) => {
      const out = 0.13 + rng() * 0.04;
      const [x, z] = [Math.cos(a) * out, Math.sin(a) * out];
      s.stalk([x * 0.4, 0.11, z * 0.4], [x, 0.062, z], 0.002, 0.002, [0.2, 0.22, 0.07], 1);
      s.fruit([x, 0.034, z], [0.019, 0.026, 0.019], [0.5, 0.02, 0.02], { taper: 0.32, sides: 8, rows: 6 });
      ring(5, (b) => s.leaf([x, 0.058, z], [x + Math.cos(b) * 0.019, 0.056, z + Math.sin(b) * 0.019], [0, 1, 0], 0.005, [0.12, 0.26, 0.06], { part: 1, rows: 2 }));
      if (i < 2) ring(5, (b) => s.leaf([-x * 0.8, 0.16, -z * 0.8], [-x * 0.8 + Math.cos(b) * 0.016, 0.163, -z * 0.8 + Math.sin(b) * 0.016], [0, 1, 0], 0.008, [0.82, 0.8, 0.74], { part: 1, rows: 2 }));
    }, 0.3);
  },
  wheat: (s, rng) => {
    // A handful of stalks, each with a bearded ear that nods.
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + rng();
      const [x, z] = [Math.cos(a) * 0.11 * Math.sqrt(i / 8), Math.sin(a) * 0.11 * Math.sqrt(i / 8)];
      const tall = 0.72 + rng() * 0.16;
      const [lx, lz] = [x * 1.5 + (rng() - 0.5) * 0.09, z * 1.5 + (rng() - 0.5) * 0.09];
      const c: V3 = [0.44 + rng() * 0.08, 0.3 + rng() * 0.05, 0.095];
      s.leaf([x, 0, z], [lx, tall, lz], [Math.cos(a), 0.1, Math.sin(a)], 0.0055, c, { rows: 2, droop: 0.02, cup: 0 });
      if (i % 2) s.leaf([x, tall * 0.35, z], [x + Math.cos(a) * 0.17, tall * 0.55, z + Math.sin(a) * 0.17], [0, 1, 0], 0.008, [c[0] * 0.85, c[1] * 0.9, c[2]], { rows: 2, droop: 0.3 });
      const nod: V3 = [lx + Math.cos(a) * 0.035, tall + 0.1, lz + Math.sin(a) * 0.035];
      s.leaf([lx, tall - 0.01, lz], nod, [Math.cos(a), 0.3, Math.sin(a)], 0.0085, [0.56, 0.37, 0.12], { rows: 3, cup: 0.5, droop: 0.05, blunt: 0.35, vein: [0.38, 0.23, 0.06] });
      s.leaf([lx, tall - 0.01, lz], nod, [-Math.sin(a), 0.3, Math.cos(a)], 0.0085, [0.6, 0.4, 0.13], { rows: 3, cup: 0.5, droop: 0.05, blunt: 0.35, vein: [0.4, 0.25, 0.07] });
      for (const k of [-1, 0, 1]) s.leaf(nod, [nod[0] + Math.cos(a + k) * 0.035, nod[1] + 0.09, nod[2] + Math.sin(a + k) * 0.035], [Math.cos(a), 0, Math.sin(a)], 0.0016, [0.62, 0.45, 0.18], { rows: 1, cup: 0 });
    }
  },
  potato: (s, rng) => {
    ring(8, (a, i) => {
      const out = 0.09 + 0.08 * (i % 3);
      const tall = 0.3 + rng() * 0.14 - (i % 3) * 0.05;
      const m: V3 = [Math.cos(a) * out, tall, Math.sin(a) * out];
      s.stalk([Math.cos(a) * 0.03, 0, Math.sin(a) * 0.03], m, 0.006, 0.004, [0.13, 0.2, 0.06]);
      for (const [t, w] of [[1, 0.095], [0.72, 0.085], [0.45, 0.07]] as const) {
        const p: V3 = [m[0] * t, m[1] * t, m[2] * t];
        for (const k of t === 1 ? [-1.1, 0, 1.1] : [-1.4, 1.4]) {
          const b = a + k;
          s.leaf(p, [p[0] + Math.cos(b) * w, p[1] - 0.005, p[2] + Math.sin(b) * w], [0, 1, 0], w * 0.36, [0.065 + rng() * 0.03, 0.17 + rng() * 0.05, 0.045], { rows: 3, cup: 0.3, blunt: 0.6, vein: [0.13, 0.24, 0.08] });
        }
      }
      if (i % 3 === 0) ring(5, (b) => s.leaf([m[0], tall + 0.05, m[2]], [m[0] + Math.cos(b) * 0.021, tall + 0.057, m[2] + Math.sin(b) * 0.021], [0, 1, 0], 0.01, [0.7, 0.62, 0.72], { part: 1, rows: 2, vein: [0.75, 0.6, 0.2] }));
    }, 0.4);
    // One or two push out of the ground when they are ready.
    s.fruit([0.12, 0.025, 0.05], [0.045, 0.032, 0.036], [0.4, 0.27, 0.13], { sides: 8, rows: 5 }).fruit([-0.07, 0.02, 0.13], [0.036, 0.028, 0.04], [0.36, 0.24, 0.115], { sides: 8, rows: 5 });
  },
  pumpkin: (s, rng) => {
    const vine: V3 = [0.12, 0.2, 0.05];
    ring(5, (a, i) => {
      const far = 0.5 + rng() * 0.2;
      const bend = a + 0.7;
      const mid: V3 = [Math.cos(a) * far * 0.55, 0.045, Math.sin(a) * far * 0.55];
      const end: V3 = [Math.cos(bend) * far, 0.03, Math.sin(bend) * far];
      s.stalk([0, 0.03, 0], mid, 0.011, 0.009, vine).stalk(mid, end, 0.009, 0.005, vine);
      for (const [p, w] of [[mid, 0.17], [end, 0.13], [[mid[0] * 0.45, 0.04, mid[2] * 0.45] as V3, 0.15]] as const) {
        const b = a + (rng() - 0.5) * 3;
        const h = 0.17 + rng() * 0.11;
        const top: V3 = [p[0] + Math.cos(b) * 0.05, h, p[2] + Math.sin(b) * 0.05];
        s.stalk(p, top, 0.007, 0.005, vine);
        // A broad leaf, folded like a hand held out for rain.
        for (const k of [-1.5, -0.5, 0.5, 1.5]) s.leaf(top, [top[0] + Math.cos(b + k * 1.15) * w, h + 0.015, top[2] + Math.sin(b + k * 1.15) * w], [0, 1, 0], w * 0.52, [0.07 + rng() * 0.02, 0.17 + rng() * 0.04, 0.045], { rows: 3, cup: 0.12, droop: 0.12, blunt: 0.7, vein: [0.2, 0.3, 0.12] });
      }
      if (i === 1) ring(5, (b) => s.leaf([end[0], 0.1, end[2]], [end[0] + Math.cos(b) * 0.07, 0.16, end[2] + Math.sin(b) * 0.07], [0, 1, 0], 0.026, [0.8, 0.4, 0.02], { part: 1, rows: 3 }));
    });
    for (const [x, z, r] of [[0.3, 0.12, 0.165], [-0.22, -0.28, 0.125]] as const) {
      s.fruit([x, r * 0.72, z], [r, r * 0.74, r], [0.66, 0.2, 0.018], { ribs: 0.055, sides: 32, rows: 9, top: [0.55, 0.2, 0.03] });
      s.stalk([x, r * 1.38, z], [x + 0.02, r * 1.38 + 0.055, z + 0.015], 0.016, 0.011, [0.17, 0.19, 0.07], 1);
    }
  },
  sunflower: (s, rng) => {
    const green: V3 = [0.115, 0.215, 0.05];
    s.stalk([0, 0, 0], [0.02, 0.9, 0.01], 0.016, 0.014, green).stalk([0.02, 0.9, 0.01], [0.03, 1.62, 0.05], 0.014, 0.011, green).stalk([0.03, 1.62, 0.05], [0.03, 1.68, 0.13], 0.011, 0.016, green);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + rng() * 0.4;
      const y = 0.28 + i * 0.145;
      const far = 0.3 - Math.abs(i - 3.5) * 0.026;
      s.leaf([0.02, y, 0], [0.02 + Math.cos(a) * far, y + 0.05, Math.sin(a) * far], [0, 1, 0], 0.085 - i * 0.004, [0.09 + rng() * 0.03, 0.2 + rng() * 0.04, 0.045], { rows: 4, cup: 0.15, droop: 0.24, blunt: 0.5, vein: [0.18, 0.27, 0.09] });
    }
    // The flower looks along +z and a little down.
    const c = new THREE.Vector3(0.03, 1.69, 0.15);
    const tip = new THREE.Matrix4().makeRotationX(Math.PI / 2 - 0.2);
    const p = (x: number, y: number, z: number): V3 => {
      const q = new THREE.Vector3(x, y, z).applyMatrix4(tip).add(c);
      return [q.x, q.y, q.z];
    };
    const face = new THREE.Vector3(0, 1, 0).applyMatrix4(tip);
    for (const [n, r, w, lift] of [[17, 0.165, 0.024, 0.0], [15, 0.145, 0.022, 0.012]] as const) {
      ring(n, (a) => s.leaf(p(Math.cos(a) * 0.06, lift, Math.sin(a) * 0.06), p(Math.cos(a) * r, lift + 0.015 + rng() * 0.02, Math.sin(a) * r), [face.x, face.y, face.z], w, [0.83, 0.46 + rng() * 0.09, 0.02], { part: 1, rows: 3, droop: 0.06, vein: [0.75, 0.33, 0.02] }), rng());
    }
    const base = s.at.length / 3;
    s.fruit([0, 0, 0], [0.078, 0.022, 0.078], [0.075, 0.035, 0.014], { sides: 16, rows: 6 });
    for (let i = base; i < s.at.length / 3; i++) {
      const q = p(s.at[i * 3]!, s.at[i * 3 + 1]!, s.at[i * 3 + 2]!);
      const n = new THREE.Vector3(s.normal[i * 3], s.normal[i * 3 + 1], s.normal[i * 3 + 2]).applyMatrix4(tip);
      s.at.splice(i * 3, 3, ...q);
      s.normal.splice(i * 3, 3, n.x, n.y, n.z);
    }
  },
};

/** How the plants of a bed are set out: rows across and along, and how much they vary in size. */
export const ROWS: Record<Crop, { across: number; along: number; size: number }> = {
  carrot: { across: 3, along: 5, size: 1 }, cabbage: { across: 2, along: 3, size: 1.05 }, strawberry: { across: 2, along: 4, size: 1.35 }, sunflower: { across: 2, along: 2, size: 1 },
  wheat: { across: 7, along: 11, size: 1.12 }, potato: { across: 3, along: 6, size: 1.1 }, pumpkin: { across: 1, along: 3, size: 1.25 },
};

const VERTEX = /* glsl */ `uniform float uGold; in vec3 aColour; in vec2 aPart; in vec4 iAt; in vec2 iHow; out vec3 vPos,vNormal,vColour,vRest; out float vThin,vHigh;
void main(){ float g=iHow.x; float k=iAt.w*mix(.10,1.,pow(g,.75)); vec3 p=position*k; /* Fruit and flowers come last. */
  if(aPart.x>.5){ float f=smoothstep(.62,.98,g); p=position*k*f+vec3(0.,(1.-f)*position.y*k*.92,0.); if(f<.02) p=vec3(0.); }
  float c=cos(iAt.z),s=sin(iAt.z); mat3 m=mat3(c,0.,-s,0.,1.,0.,s,0.,c); vec3 q=m*p; vec2 xz=iAt.xy; float y=groundHeight(xz)+.10; vec3 w=windAt(xz); float up=max(p.y,0.);
  float flick=sin(uTime*(3.1+iHow.y)+iHow.y*40.+position.x*9.)*.05*(.3+w.z); q.xz+=(w.xy*.30+vec2(flick))*up*min(1.,up*1.4+.35); vPos=vec3(xz.x,y,xz.y)+q; vNormal=m*normal; vColour=aColour*(.86+.28*fract(iHow.y*7.3)); if(uGold>.5) vColour=mix(vec3(.10,.22,.045)*(.6+aColour.r),vColour,smoothstep(.55,.95,g)); vThin=aPart.y; vHigh=position.y; vRest=position; gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.); }`;
const FRAGMENT = /* glsl */ `in vec3 vPos,vNormal,vColour,vRest; in float vThin,vHigh; layout(location=0) out vec4 o;
void main(){ vec3 n=normalize(vNormal),v=normalize(uCamPos-vPos); if(dot(n,v)<0.&&vThin>.5) n=-n; Surface s; float a=vnoise3(vRest*90.); s.albedo=vColour*(.82+.36*a); s.normal=n; s.rough=.58; gGloss=.55; s.metal=0.; s.thin=.55*vThin; s.ao=mix(.45,1.,smoothstep(-.02,.16,vHigh)); s.glow=vec3(0.); soak(s,uWet*.6); o=vec4(shade(s,vPos,v,keyShade(vPos+n*.02,n,gl_FragCoord.xy)),1.); }`;
const SHADOW = 'layout(location=0) out vec4 o; void main(){ o=vec4(1.); }';

/** Metres within which small things throw shadows. */
export const SHADED = 45;

export interface Plant { x: number; z: number; turn: number; size: number; grown: number; seed: number }

/** All the plants of one kind that are near. */
export class Rows {
  readonly mesh: THREE.Mesh;
  readonly shadow: THREE.Mesh;
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly how: THREE.InstancedBufferAttribute;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly near: THREE.InstancedBufferGeometry;
  private readonly room: number;

  constructor(crop: Crop, room: number) {
    this.room = room;
    const s = new Sprig();
    SHAPES[crop](s, makeRng(crop.length * 97 + crop.charCodeAt(0)));
    const g = this.geometry = s.build();
    g.setAttribute('iAt', (this.at = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4)));
    g.setAttribute('iHow', (this.how = new THREE.InstancedBufferAttribute(new Float32Array(room * 2), 2)));
    this.mesh = new THREE.Mesh(g, makeMaterial({ name: crop, vertex: VERTEX, fragment: FRAGMENT, uniforms: { uGold: { value: Number(crop === 'wheat') } }, params: { side: THREE.DoubleSide } }));
    // Only what stands near throws a shadow. The near ones come first in the list.
    const h = this.near = new THREE.InstancedBufferGeometry();
    Object.assign(h.attributes, g.attributes);
    h.setIndex(g.index);
    this.shadow = new THREE.Mesh(h, makeMaterial({ name: `${crop} shadow`, vertex: VERTEX, fragment: SHADOW, uniforms: { uGold: { value: 0 } }, params: { side: THREE.DoubleSide } }));
    this.mesh.frustumCulled = this.shadow.frustumCulled = false;
    this.set([], { x: 0, z: 0 });
  }

  set(list: readonly Plant[], eye: { x: number; z: number }): void {
    const close = (p: Plant): boolean => Math.hypot(p.x - eye.x, p.z - eye.z) < SHADED;
    const n = Math.min(list.length, this.room);
    list = [...list.filter(close), ...list.filter((p) => !close(p))];
    for (let i = 0; i < n; i++) {
      const p = list[i]!;
      this.at.setXYZW(i, p.x, p.z, p.turn, p.size);
      this.how.setXY(i, p.grown, p.seed);
    }
    this.at.needsUpdate = this.how.needsUpdate = true;
    this.geometry.instanceCount = n;
    this.near.instanceCount = Math.min(n, list.filter(close).length);
    this.mesh.visible = n > 0;
    this.shadow.visible = this.near.instanceCount > 0;
  }
}

const BED_VERTEX = /* glsl */ `in vec4 iAt; in vec3 iBed; out vec3 vPos,vNormal; out vec2 vUv; out float vWet;
float high(vec2 q,vec2 w){ vec2 e=(1.-abs(q))*iBed.xy; float edge=smoothstep(0.,.16,min(e.x,e.y)); vec2 p=q*iBed.xy; float row=.5+.5*cos(p.x*${((Math.PI * 2) / 0.41).toFixed(3)}); return -.05+edge*(.12+.035*row+.05*(vfbm(w*5.)-.5)+.03*(vnoise(w*19.)-.5)); }
vec2 spot(vec2 q){ vec2 p=q*iBed.xy; float c=cos(iAt.z),s=sin(iAt.z); return iAt.xy+vec2(p.x*c+p.y*s,-p.x*s+p.y*c); }
float top(vec2 q){ vec2 w=spot(q); return groundHeight(w)+high(q,w); }
void main(){ vec2 q=position.xy; vec2 w=spot(q); vec2 e=vec2(.02)/iBed.xy; float y=top(q); vec3 x=vec3(spot(q+vec2(e.x,0.))-w,0.),z=vec3(spot(q+vec2(0.,e.y))-w,0.); vec3 dx=vec3(x.x,top(q+vec2(e.x,0.))-y,x.y),dz=vec3(z.x,top(q+vec2(0.,e.y))-y,z.y); vNormal=normalize(cross(dz,dx)); vPos=vec3(w.x,y,w.y); vUv=q; vWet=iBed.z; gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.); }`;
const BED_FRAGMENT = /* glsl */ `in vec3 vPos,vNormal; in vec2 vUv; in float vWet; layout(location=0) out vec4 o;
void main(){ vec2 p=vPos.xz; float fine=smoothstep(14.,3.,distance(vPos,uCamPos)); float a=vfbm(p*9.),b=vnoise(p*46.),c=vnoise(p*120.); vec3 n=normalize(vNormal); float e=.012; vec2 g=vec2(vnoise((p+vec2(e,0.))*46.)-b,vnoise((p+vec2(0.,e))*46.)-b)+.5*vec2(vnoise((p+vec2(e*.5,0.))*120.)-c,vnoise((p+vec2(0.,e*.5))*120.)-c); n=normalize(n-vec3(g.x,0.,g.y)*.9*fine);
  Surface s; s.albedo=mix(vec3(.115,.072,.044),vec3(.185,.125,.080),a*.7+b*.3)*(.75+.5*c); float stone=smoothstep(.80,.86,vnoise(p*17.+4.)); s.albedo=mix(s.albedo,vec3(.24,.23,.21),stone*.7); s.normal=n; s.rough=.95; gGloss=.5; s.metal=0.; s.thin=0.; s.glow=vec3(0.); s.ao=.65+.35*b; float wet=max(vWet,uWet); s.albedo*=mix(1.,.48,wet); s.rough=mix(s.rough,.55,wet*.8); vec3 v=normalize(uCamPos-vPos); o=vec4(shade(s,vPos,v,keyShade(vPos+n*.02,n,gl_FragCoord.xy)),1.); }`;

/** Dug beds, which follow the lie of the land. */
export class Beds {
  readonly mesh: THREE.Mesh;
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly bed: THREE.InstancedBufferAttribute;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly room: number;

  constructor(room: number) {
    this.room = room;
    const [nx, nz] = [14, 20];
    const at: number[] = [];
    const index: number[] = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) at.push((i / nx) * 2 - 1, (j / nz) * 2 - 1, 0);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      index.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
    }
    const g = this.geometry;
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setIndex(index);
    g.setAttribute('iAt', (this.at = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4)));
    g.setAttribute('iBed', (this.bed = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3)));
    this.mesh = new THREE.Mesh(g, makeMaterial({ name: 'beds', vertex: BED_VERTEX, fragment: BED_FRAGMENT }));
    this.mesh.frustumCulled = false;
    this.set([]);
  }

  set(list: readonly { x: number; z: number; turn: number; w: number; d: number; wet: number }[]): void {
    const n = Math.min(list.length, this.room);
    for (let i = 0; i < n; i++) {
      const b = list[i]!;
      this.at.setXYZW(i, b.x, b.z, b.turn, 0);
      this.bed.setXYZ(i, b.w, b.d, b.wet);
    }
    this.at.needsUpdate = this.bed.needsUpdate = true;
    this.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
  }
}
