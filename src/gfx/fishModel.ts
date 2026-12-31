import * as THREE from 'three';
import { smoothstep } from '../core/math.ts';
import { FISH_KINDS, type Catch, type FishKind } from '../game/angling.ts';
import { makeMaterial } from './globals.ts';
import { egg, limb, mesh, smin, type Field3, type P3 } from './solid.ts';

/** Every fish is one metre long: the nose at x 0, the tail at x 1, its back up. */
type Build = 'slim' | 'deep' | 'flat' | 'eel';
interface Look { build: Build; back: number; side: number; belly: number; mark: number; /** 0 none, 1 wavy bars, 2 spots, 3 broad bars, 4 blotches. */ pattern: number; glow?: number; fins?: number }
const LOOKS: Record<FishKind, Look> = {
  mackerel: { build: 'slim', back: 0x1d5a63, side: 0xb9c4c0, belly: 0xe8e6dc, mark: 0x0b2024, pattern: 1 },
  herring: { build: 'slim', back: 0x2c4d63, side: 0xc7cfd2, belly: 0xeeeee8, mark: 0x2c4d63, pattern: 0 },
  plaice: { build: 'flat', back: 0x5a4a30, side: 0x63522f, belly: 0xe6dfcf, mark: 0xd4601c, pattern: 2 },
  bass: { build: 'deep', back: 0x45504f, side: 0xb4bab4, belly: 0xe9e8e0, mark: 0x37403f, pattern: 0 },
  pollack: { build: 'deep', back: 0x3b3a20, side: 0x8f8346, belly: 0xcfc8a8, mark: 0x5f5a2c, pattern: 4 },
  cod: { build: 'deep', back: 0x5d5232, side: 0x93845a, belly: 0xe2dcc8, mark: 0x463b20, pattern: 4 },
  conger: { build: 'eel', back: 0x23272b, side: 0x3b4146, belly: 0x9a9c98, mark: 0x15181a, pattern: 0 },
  trout: { build: 'deep', back: 0x4d4420, side: 0xa8873c, belly: 0xe0cb92, mark: 0x8c1c10, pattern: 2 },
  salmon: { build: 'slim', back: 0x34505c, side: 0xc4cac8, belly: 0xf0eee8, mark: 0x15242a, pattern: 2 },
  perch: { build: 'deep', back: 0x33431c, side: 0x8f9238, belly: 0xe4dcb4, mark: 0x1a2410, pattern: 3, fins: 0x7d2812 },
  char: { build: 'slim', back: 0x24382f, side: 0x4e6455, belly: 0x9a3a1c, mark: 0xd9b48a, pattern: 2, fins: 0x7a2c18 },
  lantern: { build: 'deep', back: 0x12202e, side: 0x24405a, belly: 0x4d86a0, mark: 0x7fe8ff, pattern: 2, glow: 1 },
};

const BODY = 0, FIN = 1;

/** A thin sheet between two edges, given as heights above the middle over the length. */
const sheet = (x0: number, x1: number, edge: (x: number) => readonly [number, number], thick: number): Field3 => (x, y, z) => {
  const [lo, hi] = edge(Math.min(x1, Math.max(x0, x)));
  return Math.max(Math.max(x0 - x, x - x1), Math.max(lo - y, y - hi) * 0.7, Math.abs(z) - thick);
};
const join = (k: number, ...all: Field3[]): Field3 => (x, y, z) => all.reduce((d, f) => smin(d, f(x, y, z), k), 1e3);

function shape(b: Build): [Field3, P3, P3, number, number][] {
  if (b === 'eel') {
    const wave = (x: number): number => 0.022 * Math.sin(x * 9);
    const body: Field3 = (x, y, z) => join(0.03, limb([0.03, 0, 0], [0.45, 0, 0], 0.03, 0.043), limb([0.45, 0, 0], [0.97, 0, 0], 0.043, 0.008))(x, y, z - wave(x)) * 0.9;
    return [
      [body, [-0.02, -0.07, -0.08], [1.01, 0.07, 0.08], 0.0085, BODY],
      [(x, y, z) => sheet(0.25, 0.99, (q) => [-0.045 * smoothstep(1.02, 0.7, q) - 0.012, 0.055 * smoothstep(0.25, 0.35, q) * smoothstep(1.04, 0.75, q) + 0.012], 0.0045)(x, y, z - wave(x)) * 0.9, [0.23, -0.08, -0.08], [1.01, 0.09, 0.08], 0.0072, FIN],
    ];
  }
  // A plaice is wide where others are tall: it is built standing on its edge.
  const [tall, thick] = b === 'flat' ? [0.235, 0.034] : b === 'deep' ? [0.135, 0.066] : [0.092, 0.06];
  const body = join(0.05, egg([0.4, 0, 0], [0.39, tall, thick]), egg([0.2, -0.005, 0], [0.19, tall * 0.72, thick * 0.92]), limb([0.6, 0, 0], [0.86, 0, 0], tall * 0.42, 0.022));
  const fork = b === 'slim' ? 0.075 : b === 'flat' ? -0.02 : 0.03;
  const tail = sheet(0.83, 0.995, (x) => {
    const s = smoothstep(0.82, 0.99, x);
    return [-0.022 - s * (tall * 0.55 + 0.055), 0.022 + s * (tall * 0.55 + 0.055)];
  }, 0.0062);
  const notch: Field3 = (x, y) => (1 - fork - x) + Math.abs(y) * (fork / (tall * 0.55 + 0.055)) * 1.05;
  const tailFin: Field3 = (x, y, z) => Math.max(tail(x, y, z), -notch(x, y, z) * 0.7);
  const fins: Field3 = b === 'flat'
    ? sheet(0.14, 0.8, (x) => { const s = Math.sin(((x - 0.14) / 0.66) * Math.PI) ** 0.6; return [-0.05 - s * 0.255, 0.05 + s * 0.255]; }, 0.0055)
    : (x, y, z) => Math.min(
      sheet(0.32, 0.56, (q) => [0, tall * 0.8 + 0.085 * smoothstep(0.31, 0.36, q) * smoothstep(0.62, 0.38, q)], 0.0055)(x, y, z),
      sheet(0.6, 0.77, (q) => [-(tall * 0.36 + 0.07 * smoothstep(0.59, 0.64, q) * smoothstep(0.82, 0.66, q)), tall * 0.36 + 0.06 * smoothstep(0.59, 0.63, q) * smoothstep(0.82, 0.65, q)], 0.0055)(x, y, z),
      sheet(0.38, 0.5, (q) => [-(tall * 0.85 + 0.06 * smoothstep(0.37, 0.42, q) * smoothstep(0.54, 0.43, q)), 0], 0.0055)(x, y, z));
  // The fin behind the gills stands off the side.
  const side: Field3 = (x, y, z) => {
    const q = Math.abs(z) - thick * 0.95 - (x - 0.27) * 0.32;
    return Math.max(0.26 - x, x - 0.4, Math.abs(y + 0.025 + (x - 0.26) * 0.25) - 0.012 - (x - 0.26) * 0.2, Math.abs(q) - 0.0055) * 0.85;
  };
  const h = tall + 0.11;
  return [
    [body, [-0.02, -tall - 0.02, -thick - 0.02], [0.92, tall + 0.02, thick + 0.02], 0.0105, BODY],
    [tailFin, [0.81, -h - 0.04, -0.02], [1.01, h + 0.04, 0.02], 0.0068, FIN],
    [fins, [0.12, -h - 0.05, -0.02], [0.82, h + 0.05, 0.02], 0.0068, FIN],
    ...(b === 'flat' ? [] : [[side, [0.25, -0.09, -thick - 0.08], [0.42, 0.05, thick + 0.08], 0.0068, FIN] as [Field3, P3, P3, number, number]]),
  ];
}

function body(b: Build): THREE.BufferGeometry {
  const position: number[] = [], normal: number[] = [], part: number[] = [], index: number[] = [];
  for (const [f, lo, hi, cell, kind] of shape(b)) {
    const s = mesh(f, lo, hi, cell);
    const base = position.length / 3;
    for (const v of s.position) position.push(v);
    for (const v of s.normal) normal.push(v);
    for (let i = 0; i < s.position.length / 3; i++) part.push(kind);
    for (const i of s.index) index.push(base + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(index);
  return g;
}

const VERTEX = /* glsl */ `in float aPart; out vec3 vPos,vNormal,vRest; out float vPart; uniform float uFlap;
void main(){ vec3 p=position; vRest=p; vPart=aPart; float a=uFlap*smoothstep(.25,1.,p.x); p.z+=a*.22*sin(uTime*13.-p.x*3.); vec4 w=modelMatrix*vec4(p,1.); vPos=w.xyz; vNormal=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }`;
const FRAGMENT = /* glsl */ `in vec3 vPos,vNormal,vRest; in float vPart; layout(location=0) out vec4 o; uniform vec3 uBack,uSide,uBelly,uMark,uFins; uniform vec4 uKind; uniform vec2 uShape;
void main(){ vec3 n=normalize(vNormal),p=vRest,v=normalize(uCamPos-vPos); if(!gl_FrontFacing) n=-n; Surface s; s.metal=0.; s.thin=0.; s.glow=vec3(0.); s.ao=1.; s.rough=.28; gGloss=1.;
  float tall=uShape.x*(.35+.65*sin(clamp(p.x*1.15,0.,1.)*PI)); float h=clamp(p.y/max(tall,.02),-1.2,1.2); bool flatfish=uShape.y>.5; if(flatfish) h=p.z*30.;
  float mottle=vfbm(p.xy*14.+uKind.y); vec3 c=mix(uBelly,uSide,smoothstep(-.75,-.25,h+.2*mottle-.1)); c=mix(c,uBack,smoothstep(.12,.55,h+.25*mottle-.1));
  float m=0.; int k=int(uKind.x+.5); float up=smoothstep(-.2,.2,h);
  if(k==1) m=smoothstep(.25,.55,sin(p.x*95.+sin(p.y*70.)*1.6))*smoothstep(.05,.3,h);
  else if(k==2){ vec2 q=p.xy*vec2(24.,26.); vec2 c0=floor(q); vec2 f=fract(q)-.5; float id=hash12(c0+uKind.y); f-=(vec2(id,hash12(c0+9.))-.5)*.5; m=step(.45,id)*smoothstep(.24,.15,length(f))*mix(up,1.,.25); }
  else if(k==3) m=smoothstep(.35,.7,sin(p.x*38.+.6*mottle*4.))*smoothstep(-.5,.1,h);
  else if(k==4) m=smoothstep(.52,.68,vfbm(p.xy*vec2(9.,13.)+3.))*.6*up;
  c=mix(c,uMark,m);
  /* Scales, the line along the side, and the lid of the gills. */
  vec2 q=p.xy*vec2(95.,110.); q.x+=.5*mod(floor(q.y),2.); vec2 f=fract(q)-.5; float d=distance(vPos,uCamPos); float scale=smoothstep(.5,.2,length(f))*smoothstep(3.5,1.,d); if(!flatfish) c*=.86+.24*scale;
  float line=smoothstep(.006,.002,abs(p.y-.012-.02*smoothstep(.5,.15,p.x))); c*=1.-.35*line*step(.2,p.x);
  float gill=smoothstep(.007,.002,abs(length((p.xy-vec2(.09,-.005))*vec2(1.,.72))-.125))*step(.12,p.x); c*=1.-.55*gill;
  vec2 e=p.xy-(flatfish?vec2(.085,.035):vec2(.082,.22*uShape.x)); float r=length(e)/uKind.z; if(r<1.) c=mix(mix(vec3(.62,.50,.20),vec3(.75),.3),vec3(.012),smoothstep(.62,.55,r)); if(flatfish){ r=length(p.xy-vec2(.10,.085))/uKind.z; if(r<1.) c=mix(vec3(.6,.5,.2),vec3(.012),smoothstep(.62,.55,r)); }
  float mouth=smoothstep(.004,.001,abs(p.y+.018+.35*p.x))*step(p.x,.055); c*=1.-.7*mouth;
  if(vPart>.5){ float ray=.5+.5*sin((p.y+p.x*.7)*330.); c=uFins*(.65+.5*ray); s.thin=.4; s.rough=.4; }
  else { s.metal=.35*smoothstep(-.6,0.,h)*smoothstep(.6,.1,h)*(1.-m)*(flatfish?0.:1.); }
  s.albedo=c; if(uKind.w>.5){ float beat=.75+.25*sin(uTime*2.+p.x*9.); s.glow=(uMark*uMark*m*2.2+vec3(.05,.22,.30)*.5*smoothstep(.2,-.6,h))*beat*(vPart>.5?.4:1.); }
  s.normal=n; o=vec4(shade(s,vPos,v,keyShade(vPos,n,gl_FragCoord.xy)),1.); }`;

/** Built when the first of its shape is caught. */
const built = new Map<Build, THREE.BufferGeometry>();
export const flat = (k: FishKind): boolean => LOOKS[k].build === 'flat';

/** Metres from nose to tail. */
export const long = (c: Catch): number => Math.min(1.35, (LOOKS[c.kind].build === 'eel' ? 0.68 : LOOKS[c.kind].build === 'flat' ? 0.36 : 0.44) * Math.cbrt(c.kg));

/** One fish, of any kind. */
export class FishModel {
  readonly mesh: THREE.Mesh;
  readonly shadow: THREE.Mesh;
  private kind: FishKind | null = null;
  private readonly material: THREE.ShaderMaterial;

  constructor() {
    const c = (): { value: THREE.Color } => ({ value: new THREE.Color() });
    this.material = makeMaterial({
      name: 'fish', vertex: VERTEX, fragment: FRAGMENT, params: { side: THREE.DoubleSide },
      uniforms: { uBack: c(), uSide: c(), uBelly: c(), uMark: c(), uFins: c(), uKind: { value: new THREE.Vector4() }, uShape: { value: new THREE.Vector2() }, uFlap: { value: 0 } },
    });
    const dark = makeMaterial({ name: 'fish shadow', vertex: VERTEX, fragment: 'out vec4 o; void main(){ o=vec4(1.); }', uniforms: { uFlap: this.material.uniforms.uFlap! }, params: { side: THREE.DoubleSide } });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.shadow = new THREE.Mesh(this.mesh.geometry, dark);
    this.mesh.matrixAutoUpdate = this.shadow.matrixAutoUpdate = false;
    this.mesh.frustumCulled = this.shadow.frustumCulled = false;
    this.mesh.visible = this.shadow.visible = false;
  }

  /** `m` puts the metre-long fish where it belongs, or null hides it. */
  put(k: FishKind | null, m: THREE.Matrix4 | null, flap = 0): void {
    this.mesh.visible = this.shadow.visible = k !== null && m !== null;
    if (!k || !m) return;
    if (this.kind !== k) this.dress(k);
    this.material.uniforms.uFlap!.value = flap;
    for (const o of [this.mesh, this.shadow]) {
      o.matrix.copy(m);
      o.matrixWorldNeedsUpdate = true;
    }
  }

  private dress(k: FishKind): void {
    this.kind = k;
    const l = LOOKS[k];
    let g = built.get(l.build);
    if (!g) built.set(l.build, (g = body(l.build)));
    this.mesh.geometry = this.shadow.geometry = g;
    const u = this.material.uniforms;
    u.uBack!.value.set(l.back);
    u.uSide!.value.set(l.side);
    u.uBelly!.value.set(l.belly);
    u.uMark!.value.set(l.mark);
    u.uFins!.value.set(l.fins ?? l.back).lerp(new THREE.Color(l.side), l.fins ? 0 : 0.3);
    u.uKind!.value.set(l.pattern, FISH_KINDS.indexOf(k) * 3.7, l.build === 'eel' ? 0.011 : 0.021, l.glow ?? 0);
    u.uShape!.value.set({ slim: 0.095, deep: 0.14, flat: 0.24, eel: 0.045 }[l.build], l.build === 'flat' ? 1 : 0);
  }
}

