import * as THREE from 'three';
import { makeRng, noise2 } from '../core/noise.ts';
import type { TreeKind } from '../game/woods.ts';
import { SPECIES, STRIDE, type Scatter, type Species } from '../world/scatter.ts';
import { UNDER, type Under } from '../world/undergrowth.ts';
import { makeMaterial } from './globals.ts';
import { GRASS_TINT } from './groundMesh.ts';
import { makeLeafTexture, TILES } from './leaves.ts';
import { makeTarget } from './pass.ts';
import type { ShadowBall } from './shadows.ts';
import { growAll, growFruit, growUnder, growVines, type TreeShape } from './treeShapes.ts';

const VIEWS = 8;
const CELL = 80;

const PLACE = /* glsl */ `
in vec4 aSpot; in vec4 aTurn; /* x y z size; turn tint leanx leanz */
mat3 turned(){ float c=cos(aTurn.x),s=sin(aTurn.x); vec3 up=normalize(vec3(aTurn.z,1.,aTurn.w)); mat3 r=mat3(c,0.,-s,0.,1.,0.,s,0.,c); vec3 x=normalize(cross(up,vec3(0.,0.,1.))); return mat3(x,up,cross(x,up))*r; }
vec3 sway(vec3 p,vec4 bend,vec3 n){ vec3 w=windAt(aSpot.xz); float ph=aTurn.y*20.; float slow=.75+.35*sin(uTime*1.15+ph)+.18*sin(uTime*2.7+ph*1.7); p.xz+=w.xy*slow*bend.x*aSpot.w*.55; p.y-=dot(w.xy,w.xy)*bend.x*bend.x*aSpot.w*.10;
  float f=sin(uTime*6.3+dot(p,vec3(1.7,2.3,1.3)))*bend.y*w.z; return p+n*f*.06; }
`;

const TREE_VERTEX = /* glsl */ `
in vec4 aBend; out vec3 vPos,vNormal; out vec2 vUv; out vec2 vCrown; out float vTint; ${PLACE}
void main(){ mat3 m=turned(); vec3 p=m*(position*aSpot.w)+aSpot.xyz; vNormal=m*normal; p=sway(p,aBend,vNormal); vPos=p; vUv=uv; vCrown=aBend.zw; vTint=aTurn.y; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;

/** Leaf cards show cut-out edges; multisampling turns their coverage into smooth ones. */
const TREE_FRAGMENT = /* glsl */ `
in vec3 vPos,vNormal; in vec2 vUv; in vec2 vCrown; in float vTint; layout(location=0) out vec4 o; uniform sampler2D uLeaves; uniform vec3 uLeafColour,uBark; uniform float uKind; ${GRASS_TINT}
void main(){ Surface s; s.metal=0.; s.glow=vec3(0.); vec3 v=normalize(uCamPos-vPos); vec3 n=normalize(vNormal); vec4 t=texture(uLeaves,vUv); vec2 g=fwidth(vUv)*vec2(${(TILES[0] * 256).toFixed(1)},${(TILES[1] * 256).toFixed(1)}); float cover=1.;
  if(vCrown.y>.5){ float lod=max(0.,log2(max(g.x,g.y))); float a=t.a*(1.+lod*.22); cover=clamp((a-.42)/max(fwidth(a),.08)+.5,0.,1.); if(cover<.06) discard;
    if(dot(n,v)<-.2) n=normalize(n+v*(-.2-dot(n,v))); vec3 c=t.rgb*t.rgb; vec3 tone=uLeafColour*mix(vec3(.88,.96,.92),vec3(1.20,1.06,.78),vTint); bool bloom=(uKind>3.5&&uKind<4.5||uKind>8.5&&uKind<9.5||uKind>11.5&&uKind<12.5)&&t.r>t.g*1.12; s.albedo=bloom?c*vec3(.95,.86,.5):c*tone; s.normal=n; s.rough=.62; gGloss=.16; s.thin=bloom?.3:1.; s.ao=mix(.22,1.,vCrown.x*vCrown.x); }
  else { float len=vUv.y,a=vUv.x; float wob=vnoise(vec2(a*6.,len*1.3))*.9; float ridge=abs(fract(a*17.+wob+vnoise(vec2(a*20.,len*3.2))*.8)*2.-1.),fine=vfbm(vec2(a*40.,len*9.)); float plate=smoothstep(.0,.75,ridge)*(.45+.95*fine); s.albedo=uBark*mix(.48,1.12,plate)*(.8+.4*vnoise(vec2(a*5.,len*.7))); if(uKind>1.5&&uKind<2.5){ float scar=smoothstep(.60,.72,vfbm(vec2(a*5.,len*11.)))*.85+smoothstep(.55,.7,vfbm(vec2(a*3.,len*1.3+5.)))*smoothstep(3.2,.4,len); s.albedo=mix(vec3(.60,.575,.53),vec3(.055,.05,.046),clamp(scar,0.,1.)); }
    if(uKind>4.5&&uKind<5.5){ float ring=fract(len*3.6+.12*sin(a*6.28)); plate=smoothstep(.0,.25,ring)*smoothstep(1.,.8,ring); s.albedo=uBark*mix(.5,1.1,plate)*(.75+.5*fine); }
    else if(uKind>5.5&&uKind<6.5){ float node=abs(fract(len*2.6)-.5)*2.; plate=1.-smoothstep(.90,.97,node); s.albedo=uBark*mix(vec3(1.35,1.2,.9),vec3(1.),plate)*(.82+.3*vnoise(vec2(a*9.,len*.8)))*mix(1.,.62,smoothstep(.97,1.,node)); }
    else if(uKind>6.5&&uKind<7.5){ plate=.5+.5*fine; s.albedo=mix(uBark,vec3(.13,.095,.05),smoothstep(.45,.7,vfbm(vec2(a*7.,len*1.6))))*(.7+.5*fine); }
    bool fruit=uKind>19.5; if(fruit){ plate=0.; s.albedo=uBark*(.85+.3*vnoise(vPos.xz*40.+vPos.y*31.)); if(uKind>21.5) s.albedo=mix(s.albedo,vec3(.34,.09,.03),smoothstep(.3,.9,n.x*.5+.5)*.75); }
    float moss=fruit||(uKind>5.5&&uKind<7.5)?0.:smoothstep(.45,.75,vfbm(vPos.xz*2.+vPos.y*.8))*smoothstep(4.,.2,len)*smoothstep(-.3,.6,-n.z); s.albedo=mix(s.albedo,vec3(.07,.095,.025),moss*.75); s.normal=normalize(n+dFdx(plate)*normalize(dFdx(vPos)+1e-6)*-1.6+dFdy(plate)*normalize(dFdy(vPos)+1e-6)*-1.6); s.albedo=max(s.albedo,vec3(.004)); s.rough=fruit?.45:uKind>5.5&&uKind<6.5?.5:.88; s.thin=0.; s.ao=.72; }
  soak(s,uWet*.6); float sh=keyShade(vPos+(vCrown.y>.5?n*.18:vec3(0.)),n,gl_FragCoord.xy); o=vec4(shade(s,vPos,v,sh),cover); }`;

const SHADE_VERTEX = /* glsl */ `
in vec4 aBend; out vec2 vUv; out float vLeaf; ${PLACE}
void main(){ mat3 m=turned(); vec3 n=m*normal; vec3 p=sway(m*(position*aSpot.w)+aSpot.xyz,aBend,n); vUv=uv; vLeaf=aBend.w; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const SHADE_FRAGMENT = /* glsl */ `in vec2 vUv; in float vLeaf; out vec4 o; uniform sampler2D uLeaves; void main(){ if(vLeaf>.5&&texture(uLeaves,vUv).a<.4) discard; o=vec4(1.); }`;

/** Draws one tree from the side into the picture that stands in for it far away. */
const BAKE_VERTEX = /* glsl */ `in vec4 aBend; out vec3 vNormal; out vec2 vUv; out vec2 vCrown; void main(){ vNormal=mat3(modelMatrix)*normal; vUv=uv; vCrown=aBend.zw; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }`;
const BAKE_FRAGMENT = /* glsl */ `in vec3 vNormal; in vec2 vUv; in vec2 vCrown; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN; uniform sampler2D uLeaves; uniform vec3 uLeafColour,uBark; uniform float uKind;
void main(){ vec3 c; float ao=.7,leaf=0.; if(vCrown.y>.5){ vec4 t=textureLod(uLeaves,vUv,1.); if(t.a<.45) discard; c=t.rgb*t.rgb*((uKind>3.5&&uKind<4.5||uKind>8.5&&uKind<9.5)&&t.r>t.g*1.12?vec3(.95,.86,.5):uLeafColour); ao=mix(.22,1.,vCrown.x*vCrown.x); leaf=1.; } else c=uKind>1.5&&uKind<2.5?vec3(.42):uBark*.8;
  oC=vec4(sqrt(c),1.); oN=vec4(normalize(vNormal).xz*.5+.5,ao,leaf); }`;

const CARD_VERTEX = /* glsl */ `
out vec3 vPos,vRight; out vec2 vUv; out vec2 vCell; out float vTint,vFade; in vec4 aSpot; in vec4 aTurn; uniform vec4 uBox; uniform float uRow;
void main(){ vec3 base=aSpot.xyz; vec2 e=uCamPos.xz-base.xz; float d=length(e); e/=max(d,1e-3); vec3 right=vec3(e.y,0.,-e.x); vec2 q=position.xy; vec3 w=windAt(base.xz); float ph=aTurn.y*20.; float slow=.75+.35*sin(uTime*1.15+ph);
  vec3 up=normalize(vec3(aTurn.z,1.,aTurn.w)); vPos=base+right*q.x*uBox.x*aSpot.w+up*(q.y*uBox.y+uBox.z)*aSpot.w; vPos.xz+=w.xy*slow*pow(q.y,1.7)*aSpot.w*.55; vPos.xz+=e*uBox.x*aSpot.w*.35;
  float a=atan(e.y,e.x)+aTurn.x; float k=mod(floor(a/6.2831853*${VIEWS}.+.5),${VIEWS}.); vCell=vec2(k,uRow); vUv=vec2(q.x*.5+.5,q.y); vRight=right; vTint=aTurn.y; vFade=d; gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.); }`;
const CARD_FRAGMENT = /* glsl */ `
in vec3 vPos,vRight; in vec2 vUv; in vec2 vCell; in float vTint,vFade; layout(location=0) out vec4 o; uniform sampler2D uCardColour,uCardShape;
void main(){ vec2 size=vec2(textureSize(uCardColour,0)); vec2 cell=vec2(${VIEWS}.,${SPECIES.length}.); vec2 u=(vCell+clamp(vUv,.004,.996))/cell; vec4 c=texture(uCardColour,u),m=texture(uCardShape,u); float lod=max(0.,log2(max(fwidth(vUv.x)*size.x/cell.x,fwidth(vUv.y)*size.y/cell.y))); float a=c.a*(1.+lod*.24); float cover=clamp((a-.40)/max(fwidth(a),.10)+.5,0.,1.); if(cover<.08) discard; c.rgb/=max(c.a,.02); m/=max(c.a,.02);
  vec3 f=normalize(vec3(uCamPos.x-vPos.x,0.,uCamPos.z-vPos.z)); vec2 q=m.xy*2.-1.; float up=sqrt(max(0.,1.-dot(q,q))); vec3 n=normalize(vRight*q.x+f*q.y+vec3(0.,up,0.)); Surface s; s.normal=n; s.albedo=c.rgb*c.rgb*mix(vec3(1.),mix(vec3(.88,.96,.92),vec3(1.20,1.06,.78),vTint),m.a); s.metal=0.; s.rough=.75; gGloss=mix(.5,.12,m.a); s.thin=.8*m.a; s.ao=clamp(m.b,0.,1.); s.glow=vec3(0.); soak(s,uWet*.6);
  s.albedo*=.80; vec3 v=normalize(uCamPos-vPos); float sh=keyShade(vPos+n*.6+uKeyDir*1.2,n,gl_FragCoord.xy); o=vec4(shade(s,vPos,v,sh*mix(.55,1.,s.ao)),cover); }`;

/** Far shadows are thrown by the same pictures, turned to face the light. */
const CARD_SHADE_VERTEX = /* glsl */ `
in vec4 aSpot; in vec4 aTurn; out vec2 vUv; uniform vec4 uBox; uniform float uRow;
void main(){ vec2 e=normalize(uKeyDir.xz+vec2(1e-4)); vec3 right=vec3(e.y,0.,-e.x); vec3 up=normalize(vec3(aTurn.z,1.,aTurn.w)); vec2 q=position.xy; vec3 p=aSpot.xyz+right*q.x*uBox.x*aSpot.w+up*(q.y*uBox.y+uBox.z)*aSpot.w;
  float a=atan(e.y,e.x)+aTurn.x; float k=mod(floor(a/6.2831853*${VIEWS}.+.5),${VIEWS}.); vUv=(vec2(k,uRow)+clamp(vec2(q.x*.5+.5,q.y),.004,.996))/vec2(${VIEWS}.,${SPECIES.length}.); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const CARD_SHADE_FRAGMENT = 'in vec2 vUv; out vec4 o; uniform sampler2D uCardColour; void main(){ if(texture(uCardColour,vUv).a<.4) discard; o=vec4(1.); }';

const ROCK_VERTEX = /* glsl */ `out vec3 vPos,vNormal; out float vId; ${PLACE} void main(){ mat3 m=turned(); vPos=m*(position*aSpot.w)+aSpot.xyz; vNormal=m*normal; vId=aTurn.y; gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.); }`;
const ROCK_FRAGMENT = /* glsl */ `
in vec3 vPos,vNormal; in float vId; layout(location=0) out vec4 o; uniform sampler2DArray uColour,uShape; ${GRASS_TINT}
void main(){ vec3 n=normalize(vNormal); vec3 b=pow(abs(n),vec3(5.)); b/=b.x+b.y+b.z; float t=3.1; vec3 p=vPos/t+vId*7.; vec4 cx=texture(uColour,vec3(p.zy,4)),cy=texture(uColour,vec3(p.xz,4)),cz=texture(uColour,vec3(p.xy,4)); vec4 sx=texture(uShape,vec3(p.zy,4)),sy=texture(uShape,vec3(p.xz,4)),sz=texture(uShape,vec3(p.xy,4));
  vec3 c=cx.rgb*cx.rgb*b.x+cy.rgb*cy.rgb*b.y+cz.rgb*cz.rgb*b.z; vec3 bend=vec3(0.,sx.y*2.-1.,sx.x*2.-1.)*b.x+vec3(sy.x*2.-1.,0.,sy.y*2.-1.)*b.y+vec3(sz.x*2.-1.,sz.y*2.-1.,0.)*b.z; float ground=groundHeight(vPos.xz); float over=vPos.y-ground;
  Surface s; s.normal=normalize(n+bend*.8); s.albedo=c*(.85+.5*vId); s.rough=.85; s.metal=0.; s.thin=0.; s.glow=vec3(0.); s.ao=(sx.w*b.x+sy.w*b.y+sz.w*b.z)*mix(.35,1.,smoothstep(-.05,.55,over)); float moss=smoothstep(.35,.8,n.y+.6*(vfbm(vPos.xz*2.3)-.5))*smoothstep(4.,9.,vPos.y)*smoothstep(.35,.6,vfbm(vPos.xz*.7+vId*9.)); s.albedo=mix(s.albedo,grassTint(vPos.xz,vPos.y,.7)*.7,moss*.8);
  float weed=smoothstep(.9,.0,vPos.y+(vfbm(vPos.xz*3.)-.5)*.8)*smoothstep(-.4,.3,n.y); s.albedo=mix(s.albedo,vec3(.030,.034,.010),weed*.85); soak(s,max(smoothstep(.75,.1,vPos.y-uSeaLevel),uWet*.8)); vec3 v=normalize(uCamPos-vPos); o=vec4(shade(s,vPos,v,keyShade(vPos,n,gl_FragCoord.xy)),1.); }`;
const ROCK_SHADE = /* glsl */ `${PLACE} void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(turned()*(position*aSpot.w*.94)+aSpot.xyz,1.); }`;
const PLAIN = 'out vec4 o; void main(){ o=vec4(1.); }';

interface Look { leaf: [number, number, number]; bark: [number, number, number] }
const LOW: Record<Under, readonly [number, number, number]> = { fern: [0.085, 0.145, 0.04], taro: [0.07, 0.135, 0.045], hibiscus: [0.085, 0.135, 0.045], reed: [0.14, 0.18, 0.06] };
const LOOKS: Record<Species, Look> = {
  pine: { leaf: [0.112, 0.122, 0.066], bark: [0.235, 0.150, 0.100] },
  oak: { leaf: [0.138, 0.152, 0.058], bark: [0.150, 0.128, 0.100] },
  birch: { leaf: [0.215, 0.225, 0.075], bark: [0.55, 0.52, 0.48] },
  thorn: { leaf: [0.120, 0.140, 0.060], bark: [0.160, 0.142, 0.122] },
  gorse: { leaf: [0.115, 0.140, 0.055], bark: [0.18, 0.15, 0.1] },
  palm: { leaf: [0.150, 0.185, 0.062], bark: [0.27, 0.235, 0.19] },
  bamboo: { leaf: [0.205, 0.240, 0.060], bark: [0.21, 0.27, 0.060] },
  banana: { leaf: [0.190, 0.250, 0.055], bark: [0.20, 0.23, 0.075] },
  mango: { leaf: [0.075, 0.110, 0.036], bark: [0.155, 0.135, 0.115] },
  flame: { leaf: [0.105, 0.150, 0.048], bark: [0.21, 0.185, 0.155] },
  treefern: { leaf: [0.095, 0.150, 0.046], bark: [0.105, 0.075, 0.05] },
};

/** Instances of one shape that are redrawn from a list every frame. */
class Crowd {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly spot: THREE.InstancedBufferAttribute;
  private readonly turn: THREE.InstancedBufferAttribute;
  private readonly room: number;
  count = 0;

  constructor(shape: THREE.BufferGeometry, material: THREE.Material, room: number) {
    this.room = room;
    for (const [name, a] of Object.entries(shape.attributes)) this.geometry.setAttribute(name, a);
    this.geometry.setIndex(shape.index);
    this.spot = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.turn = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('aSpot', this.spot);
    this.geometry.setAttribute('aTurn', this.turn);
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
  }

  add(list: Float32Array, at: number): void {
    if (this.count >= this.room) return;
    const k = this.count++ * 4;
    for (let i = 0; i < 4; i++) {
      this.spot.array[k + i] = list[at + i]!;
      this.turn.array[k + i] = list[at + 4 + i]!;
    }
  }

  send(): void {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    for (const a of [this.spot, this.turn]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * 4);
      a.needsUpdate = this.count > 0;
    }
  }
}

/** A list sorted into squares, so whole squares out of sight cost nothing. */
class Field {
  readonly list: Float32Array;
  private readonly cells: { x: number; z: number; y: number; from: number; to: number }[] = [];

  constructor(list: Float32Array) {
    const n = list.length / STRIDE;
    const key = (i: number): number =>
      Math.floor((list[i * STRIDE + 2]! + 2000) / CELL) * 1000 + Math.floor((list[i * STRIDE]! + 2000) / CELL);
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => key(a) - key(b));
    this.list = new Float32Array(list.length);
    let last = -1;
    order.forEach((from, to) => {
      this.list.set(list.subarray(from * STRIDE, (from + 1) * STRIDE), to * STRIDE);
      const k = key(from);
      if (k !== last) {
        last = k;
        this.cells.push({
          x: ((k % 1000) + 0.5) * CELL - 2000, z: (Math.floor(k / 1000) + 0.5) * CELL - 2000,
          y: list[from * STRIDE + 1]!, from: to, to,
        });
      }
      this.cells.at(-1)!.to = to + 1;
    });
  }

  private spots: Map<string, number> | null = null;

  /** Where the thing that grows at this spot stands in the list, or -1. */
  find(x: number, z: number): number {
    if (!this.spots) {
      this.spots = new Map();
      for (let at = 0; at < this.list.length; at += STRIDE) this.spots.set(`${this.list[at]},${this.list[at + 2]}`, at);
    }
    return this.spots.get(`${x},${z}`) ?? -1;
  }

  /** Calls back for everything within `reach`, and inside the view if one is given. */
  each(eye: THREE.Vector3, reach: number, frustum: THREE.Frustum, height: number, fn: (at: number, distance: number) => void): void {
    const ball = new THREE.Sphere(new THREE.Vector3(), CELL * 0.72 + 45);
    const one = new THREE.Sphere(new THREE.Vector3(), 11);
    for (const c of this.cells) {
      const d = Math.hypot(c.x - eye.x, c.z - eye.z);
      if (d > reach + CELL * 0.75) continue;
      ball.center.set(c.x, c.y, c.z);
      if (!frustum.intersectsSphere(ball)) continue;
      for (let i = c.from; i < c.to; i++) {
        const at = i * STRIDE;
        const x = this.list[at]!;
        const y = this.list[at + 1]!;
        const z = this.list[at + 2]!;
        // Things that were cut down have no size.
        if (this.list[at + 3] === 0) continue;
        const near = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
        if (near > reach) continue;
        if (near > 14) {
          const tall = height * this.list[at + 3]!;
          one.center.set(x, y + tall / 2, z);
          one.radius = tall / 2 + 3;
          if (!frustum.intersectsSphere(one)) continue;
        }
        fn(at, near);
      }
    }
  }

  /** Calls back for everything whose shadow can fall inside a ball, for light from one direction. */
  casters(ball: ShadowBall, room: number, fn: (at: number, distance: number) => void): void {
    for (const c of this.cells) {
      if (!ball.touches(c.x, c.y, c.z, CELL * 0.72 + 45 + room)) continue;
      for (let i = c.from; i < c.to; i++) {
        const at = i * STRIDE;
        const [x, y, z] = [this.list[at]!, this.list[at + 1]!, this.list[at + 2]!];
        if (this.list[at + 3]! > 0 && ball.touches(x, y, z, room)) fn(at, Math.hypot(x - ball.eye.x, y - ball.eye.y, z - ball.eye.z));
      }
    }
  }
}

function boulder(seed: number, detail: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const rng = makeRng(seed);
  const cuts = Array.from({ length: 13 }, () => {
    const y = rng() * 2 - 1;
    const a = rng() * 6.283;
    const r = Math.sqrt(1 - y * y);
    return { n: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), d: 0.62 + rng() * 0.26 };
  });
  const p = g.attributes.position!;
  const v = new THREE.Vector3();
  const squash = [1 + rng() * 0.35, 0.68 + rng() * 0.2, 0.85 + rng() * 0.3] as const;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let r = 1;
    // Slice flat faces off a ball, then roughen it: broken rock, not a potato.
    for (const c of cuts) {
      const k = v.dot(c.n);
      if (k > 0.05) r = Math.min(r, c.d / k);
    }
    r += 0.05 * noise2(v.x * 3 + v.z * 2, v.y * 3 - v.z * 2, seed) + 0.025 * noise2(v.x * 8 + v.z * 5, v.y * 8 - v.z * 6, seed + 1);
    v.multiplyScalar(r);
    p.setXYZ(i, v.x * squash[0], v.y * squash[1], v.z * squash[2]);
  }
  const plain = weld(g);
  plain.computeVertexNormals();
  return plain;
}

/** Joins corners that share a place, so light runs smoothly over the rock. */
function weld(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.attributes.position!;
  const seen = new Map<string, number>();
  const at: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    let k = seen.get(key);
    if (k === undefined) {
      k = at.length / 3;
      seen.set(key, k);
      at.push(p.getX(i), p.getY(i), p.getZ(i));
    }
    index.push(k);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  out.setIndex(index);
  return out;
}

interface Kind {
  field: Field;
  /** Those that somebody planted. */
  sown: Field;
  near: Crowd;
  middle: Crowd;
  far: Crowd;
  height: number;
  /** Shadow casters, one set for each shadow map: every leaf, few leaves, a picture. */
  shade: [Crowd, Crowd, Crowd];
}

/** How many of one kind can be planted, besides the one in your hands. */
const SOWN = 210;

/** All the trees, bushes and boulders. */
export class Forest {
  readonly group = new THREE.Group();
  readonly shadowGroup = new THREE.Group();
  private readonly kinds: Kind[] = [];
  private readonly rocks: { field: Field; near: Crowd; far: Crowd; shade: Crowd }[] = [];
  /** What hangs on trees, flowering vines and fruit, which needs no picture for far away. */
  private readonly vines: { of: Species; field: Field; sown: Field; near: Crowd; far: Crowd; shade: Crowd }[] = [];
  /** What grows on the forest floor. */
  private readonly low: { name: Under; field: Field; near: Crowd }[] = [];
  /** How things stood before they were cut or tipped over. */
  private readonly before = new Map<string, [number, number, number]>();
  private readonly reach: number;
  private readonly frustum = new THREE.Frustum();

  constructor(
    renderer: THREE.WebGLRenderer, scatter: Scatter, under: Record<Under, Float32Array>,
    ground: { colour: THREE.Texture; shape: THREE.Texture }, reach: number, multisampled: boolean,
  ) {
    this.reach = reach;
    const leaves = { value: makeLeafTexture(512) };
    const shapes = growAll();
    const cards = this.bake(renderer, shapes, leaves);
    const soft = { side: THREE.DoubleSide, alphaToCoverage: multisampled } as const;
    SPECIES.forEach((name, i) => {
      const look = LOOKS[name];
      const uniforms = {
        uLeaves: leaves, uKind: { value: i },
        uLeafColour: { value: new THREE.Color(...look.leaf) }, uBark: { value: new THREE.Color(...look.bark) },
      };
      const tree = makeMaterial({ name, vertex: TREE_VERTEX, fragment: TREE_FRAGMENT, uniforms, params: soft });
      const shade = makeMaterial({
        name: `${name} shadow`, vertex: SHADE_VERTEX, fragment: SHADE_FRAGMENT, uniforms: { uLeaves: leaves },
        params: { side: THREE.DoubleSide },
      });
      const shape = shapes[name];
      const card = makeMaterial({
        name: `${name} far`, vertex: CARD_VERTEX, fragment: CARD_FRAGMENT, params: soft,
        uniforms: { ...cards.uniforms, uRow: { value: i }, uBox: { value: cards.boxes[i]! } },
      });
      const cardShade = makeMaterial({
        name: `${name} far shadow`, vertex: CARD_SHADE_VERTEX, fragment: CARD_SHADE_FRAGMENT, params: { side: THREE.DoubleSide },
        uniforms: { ...cards.uniforms, uRow: { value: i }, uBox: { value: cards.boxes[i]! } },
      });
      const total = scatter.plants[name].length / STRIDE + SOWN;
      const kind: Kind = {
        field: new Field(scatter.plants[name]), sown: new Field(new Float32Array(0)),
        near: new Crowd(shape.near, tree, total),
        middle: new Crowd(shape.far, tree, total),
        far: new Crowd(quad(), card, total),
        height: shape.height,
        shade: [new Crowd(shape.near, shade, total), new Crowd(shape.far, shade, total), new Crowd(quad(), cardShade, total)],
      };
      this.kinds.push(kind);
      this.group.add(kind.near.mesh, kind.middle.mesh, kind.far.mesh);
      this.shadowGroup.add(...kind.shade.map((s) => s.mesh));
    });

    const climbing = growVines();
    const fruit = growFruit();
    const hanging = [
      ...(['oak', 'pine'] as const).map((of) => ({ of, ...climbing[of], kind: 4, bark: [0.17, 0.13, 0.075] as const })),
      ...([['palm', 20, [0.19, 0.15, 0.045]], ['banana', 21, [0.62, 0.43, 0.035]], ['mango', 22, [0.42, 0.30, 0.03]]] as const).map(([of, kind, bark]) => ({ of, near: fruit[of], far: fruit[of], kind, bark })),
    ];
    for (const { of, near, far, kind, bark } of hanging) {
      const uniforms = {
        uLeaves: leaves, uKind: { value: kind }, uLeafColour: { value: new THREE.Color(0.10, 0.17, 0.045) }, uBark: { value: new THREE.Color(...bark) },
      };
      const green = makeMaterial({ name: `on ${of}`, vertex: TREE_VERTEX, fragment: TREE_FRAGMENT, uniforms, params: soft });
      const dark = makeMaterial({
        name: `on ${of} shadow`, vertex: SHADE_VERTEX, fragment: SHADE_FRAGMENT, uniforms: { uLeaves: leaves }, params: { side: THREE.DoubleSide },
      });
      // Every tree keeps its place in the list. Those without a vine have one of no size.
      const field = new Field(scatter.plants[of].slice());
      const total = field.list.length / STRIDE + SOWN;
      for (let at = 0; at < field.list.length; at += STRIDE) field.list[at + 3] = 0;
      const vine = { of, field, sown: new Field(new Float32Array(0)), near: new Crowd(near, green, total), far: new Crowd(far, green, total), shade: new Crowd(far, dark, total) };
      this.vines.push(vine);
      this.group.add(vine.near.mesh, vine.far.mesh);
      this.shadowGroup.add(vine.shade.mesh);
    }

    const low = growUnder();
    UNDER.forEach((name, i) => {
      const field = new Field(under[name]);
      const green = makeMaterial({
        name, vertex: TREE_VERTEX, fragment: TREE_FRAGMENT, params: soft,
        uniforms: { uLeaves: leaves, uKind: { value: 10 + i }, uLeafColour: { value: new THREE.Color(...LOW[name]) }, uBark: { value: new THREE.Color(0.10, 0.13, 0.05) } },
      });
      // There are far more than are ever near enough to see.
      const near = new Crowd(low[name], green, Math.min(field.list.length / STRIDE, 6000));
      this.low.push({ name, field, near });
      this.group.add(near.mesh);
    });

    const stone = makeMaterial({
      name: 'boulder', vertex: ROCK_VERTEX, fragment: ROCK_FRAGMENT,
      uniforms: { uColour: { value: ground.colour }, uShape: { value: ground.shape } },
    });
    const stoneShade = makeMaterial({ name: 'boulder shadow', vertex: ROCK_SHADE, fragment: PLAIN });
    scatter.rocks.forEach((list, i) => {
      const total = list.length / STRIDE;
      const fine = boulder(500 + i * 31, 9);
      const rough = boulder(500 + i * 31, 3);
      const rock = {
        field: new Field(list), near: new Crowd(fine, stone, total),
        far: new Crowd(rough, stone, total), shade: new Crowd(rough, stoneShade, total),
      };
      this.rocks.push(rock);
      this.group.add(rock.near.mesh, rock.far.mesh);
      this.shadowGroup.add(rock.shade.mesh);
    });
  }

  private set(name: string, field: Field, x: number, z: number, size: number | null, lean: readonly [number, number] | null): void {
    const at = field.find(x, z);
    if (at < 0) return;
    const { list } = field;
    const key = `${name} ${x},${z}`;
    let was = this.before.get(key);
    if (!was) this.before.set(key, was = [list[at + 3]!, list[at + 6]!, list[at + 7]!]);
    list[at + 3] = size ?? was[0];
    list[at + 6] = was[1] + (lean?.[0] ?? 0);
    list[at + 7] = was[2] + (lean?.[1] ?? 0);
  }

  /** Shows a plant as it grew, tipped over by an angle towards some direction, or not at all. */
  stand(kind: Species, x: number, z: number, how: { tip: number; towards: number } | boolean): void {
    const k = this.kinds[SPECIES.indexOf(kind)]!;
    this.set(kind, k.field, x, z, how === false ? 0 : null, typeof how === 'object' ? Forest.lean(how) : null);
  }

  /** Shows these planted trees of one kind, and no others. */
  sow(kind: TreeKind, trees: readonly { x: number; y: number; z: number; size: number; fruit?: boolean; tip?: { tip: number; towards: number } }[]): void {
    const list = new Float32Array(trees.length * STRIDE);
    trees.forEach((t, i) => {
      const [lx, lz] = t.tip ? Forest.lean(t.tip) : [0, 0];
      // Every tree keeps its own turn and tint while it grows.
      const own = Math.abs(Math.sin(t.x * 12.9 + t.z * 78.2) * 43.7);
      list.set([t.x, t.y - 0.06 * t.size, t.z, t.size, own * 6.28, own % 1, lx, lz], i * STRIDE);
    });
    this.kinds[SPECIES.indexOf(kind)]!.sown = new Field(list);
    const hangs = this.vines.find((v) => v.of === kind);
    if (!hangs || hangs.of === 'oak' || hangs.of === 'pine') return;
    const bearing = list.slice();
    trees.forEach((t, i) => {
      if (!t.fruit) bearing[i * STRIDE + 3] = 0;
    });
    hangs.sown = new Field(bearing);
  }

  /** Takes gorse and small stones off some ground, and puts back what was taken off before. */
  clear(covered: (x: number, z: number) => boolean, near?: { x: number; z: number; reach: number }): void {
    const fields: [string, Field][] = [['gorse', this.kinds[SPECIES.indexOf('gorse')]!.field], ...this.rocks.map((r, i): [string, Field] => [`rock ${i}`, r.field]), ...this.low.map((l): [string, Field] => [l.name, l.field])];
    for (const [name, field] of fields) {
      for (let at = 0; at < field.list.length; at += STRIDE) {
        const [x, z] = [field.list[at]!, field.list[at + 2]!];
        if (near && (Math.abs(x - near.x) > near.reach || Math.abs(z - near.z) > near.reach)) continue;
        const gone = covered(x, z);
        if (gone || field.list[at + 3] === 0) this.set(name, field, x, z, gone ? 0 : null, null);
      }
    }
  }

  /** Hangs a vine or fruit on a tree, or takes it off. */
  drape(of: TreeKind, x: number, z: number, size: number, how: { tip: number; towards: number } | boolean): void {
    const field = this.vines.find((v) => v.of === of)?.field;
    if (field) this.set(`on ${of}`, field, x, z, how === false ? 0 : size, typeof how === 'object' ? Forest.lean(how) : null);
  }

  private static lean({ tip, towards }: { tip: number; towards: number }): [number, number] {
    const t = Math.tan(Math.min(1.52, tip));
    return [Math.cos(towards) * t, Math.sin(towards) * t];
  }

  private bake(renderer: THREE.WebGLRenderer, shapes: Record<Species, TreeShape>, leaves: { value: THREE.Texture }): {
    uniforms: Record<string, { value: unknown }>; boxes: THREE.Vector4[];
  } {
    const cell = 192;
    const target = makeTarget(cell * VIEWS, cell * SPECIES.length, {
      count: 2, depthBuffer: true, type: THREE.UnsignedByteType, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter,
    });
    const boxes: THREE.Vector4[] = [];
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera();
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    SPECIES.forEach((name, row) => {
      const s = shapes[name];
      const look = LOOKS[name];
      const material = makeMaterial({
        name: `${name} portrait`, vertex: BAKE_VERTEX, fragment: BAKE_FRAGMENT, params: { side: THREE.DoubleSide },
        uniforms: {
          uLeaves: leaves, uKind: { value: row }, uBark: { value: new THREE.Color(...look.bark) },
          uLeafColour: { value: new THREE.Color(...look.leaf) },
        },
      });
      const mesh = new THREE.Mesh(s.near, material);
      scene.add(mesh);
      const half = s.reach * 1.04;
      boxes.push(new THREE.Vector4(half, s.height * 1.02, 0, 0));
      Object.assign(camera, { left: -half, right: half, bottom: 0, top: s.height * 1.02, near: 0.1, far: 200 });
      camera.updateProjectionMatrix();
      camera.position.set(0, 0, 100);
      for (let k = 0; k < VIEWS; k++) {
        // The card shader picks picture k when it is seen from this side.
        mesh.rotation.y = (k / VIEWS) * Math.PI * 2 - Math.PI / 2;
        target.viewport.set(k * cell, row * cell, cell, cell);
        target.scissor.copy(target.viewport);
        target.scissorTest = true;
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
      }
      scene.remove(mesh);
      material.dispose();
    });
    target.scissorTest = false;
    target.viewport.set(0, 0, target.width, target.height);
    for (const t of target.textures) t.generateMipmaps = true;
    renderer.setRenderTarget(target);
    renderer.render(new THREE.Scene(), camera);
    renderer.setRenderTarget(null);
    return { uniforms: { uCardColour: { value: target.textures[0] }, uCardShape: { value: target.textures[1] } }, boxes };
  }

  /** Decides what is drawn, and how finely, for this view. */
  update(camera: THREE.PerspectiveCamera): void {
    this.frustum.setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    const eye = camera.position;
    const close = 32 * this.reach;
    const mid = 105 * this.reach;
    this.kinds.forEach((k, i) => {
      const small = SPECIES[i] === 'gorse' || SPECIES[i] === 'thorn';
      const a = small ? close * 0.7 : close;
      const b = small ? mid * 0.6 : mid;
      k.near.count = k.middle.count = k.far.count = 0;
      for (const f of [k.sown, k.field]) {
        f.each(eye, small ? 700 : 5000, this.frustum, k.height, (at, d) => {
          // What is small looks as far away as something larger behind it.
          const far = f === k.sown ? d / Math.max(0.2, f.list[at + 3]!) : d;
          (far < a ? k.near : far < b ? k.middle : k.far).add(f.list, at);
        });
      }
      k.near.send();
      k.middle.send();
      k.far.send();
    });
    for (const v of this.vines) {
      v.near.count = v.far.count = 0;
      for (const f of [v.field, v.sown]) f.each(eye, 150 * this.reach, this.frustum, 9, (at, d) => (d < 26 * this.reach ? v.near : v.far).add(f.list, at));
      v.near.send();
      v.far.send();
    }
    const floor = 62 * this.reach;
    for (const { field, near } of this.low) {
      near.count = 0;
      // They thin out with distance, a few at a time, so that no edge shows.
      field.each(eye, floor, this.frustum, 1.4, (at, d) => {
        if (d < floor * (0.35 + 0.65 * field.list[at + 5]!)) near.add(field.list, at);
      });
      near.send();
    }
    for (const r of this.rocks) {
      r.near.count = r.far.count = 0;
      r.field.each(eye, 900, this.frustum, 1.2, (at, d) => {
        const size = r.field.list[at + 3]!;
        if (d < 16 * size) r.near.add(r.field.list, at);
        else if (d < 170 * size * this.reach + 40) r.far.add(r.field.list, at);
      });
      r.near.send();
      r.far.send();
    }
  }

  /** Fills the shadow crowds for one of the three shadow maps. */
  cast(cascade: number, ball: ShadowBall): void {
    this.kinds.forEach((k, i) => {
      for (const s of k.shade) s.count = 0;
      if (SPECIES[i] !== 'gorse' || cascade < 2) {
        const [fine, rough, card] = k.shade;
        for (const f of [k.sown, k.field]) f.casters(ball, k.height, (at, d) => (cascade === 2 ? card : cascade === 0 && d < 32 ? fine : rough).add(f.list, at));
      }
      for (const s of k.shade) s.send();
    });
    for (const v of this.vines) {
      v.shade.count = 0;
      if (cascade < 2) for (const f of [v.field, v.sown]) f.casters(ball, 9, (at) => v.shade.add(f.list, at));
      v.shade.send();
    }
    for (const r of this.rocks) {
      r.shade.count = 0;
      r.field.casters(ball, 2, (at) => {
        if (cascade < 2 || r.field.list[at + 3]! > 1) r.shade.add(r.field.list, at);
      });
      r.shade.send();
    }
  }
}

function quad(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

