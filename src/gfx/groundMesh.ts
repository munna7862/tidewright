import * as THREE from 'three';
import { CELL } from '../game/halls.ts';
import { HOUSE } from '../game/homes.ts';
import { HALF, WORLD_SIZE } from '../world/layout.ts';
import type { Terrain } from '../world/terrain.ts';
import { G, makeMaterial } from './globals.ts';
import { makeTarget, Pass } from './pass.ts';

/** Squares along the side of one patch. The smallest patch has the terrain's own spacing. */
const GRID = 32;
const LEVELS = 7;
const LEAF = WORLD_SIZE / 2 ** (LEVELS - 1);
const MAX_PATCHES = 900;

/** Colour of the grass over the island, shared by the ground and everything growing on it. */
export const GRASS_TINT = /* glsl */ `
vec3 grassTint(vec2 p,float y,float moist){ float a=vfbm(p*.012),b=vfbm(p*.047+30.); float dry=clamp(.42-moist*.75+(a-.5)*1.1+(b-.5)*.6+smoothstep(70.,190.,y)*.55,0.,1.);
  vec3 lush=vec3(.088,.122,.036),mid=vec3(.138,.145,.050),straw=vec3(.265,.205,.092); vec3 c=mix(lush,mid,smoothstep(.0,.45,dry)); c=mix(c,straw,smoothstep(.45,1.,dry)); return c*(.82+.36*b); }
`;

const VERTEX = /* glsl */ `
in vec3 aPatch; uniform vec2 uRange;
out vec3 vPos;
void main(){ float size=aPatch.z; vec2 cell=floor(position.xy*${GRID.toFixed(1)}+.5); float level=log2(size/uRange.y),stride=1.;
  /* Slide towards coarser and coarser grids with distance, so neighbours always meet. */
  for(int i=0;i<3;i++){ float far=uRange.x*exp2(level+float(i)); vec2 q=aPatch.xy+cell/${GRID.toFixed(1)}*size; float d=distance(vec3(q.x,groundHeight(q),q.y),uCamPos);
    float k=clamp((d/far-.72)/.26,0.,1.); cell-=mod(cell,2.*stride)*k; if(k<1.)break; stride*=2.; }
  vec2 w=aPatch.xy+cell/${GRID.toFixed(1)}*size; vPos=vec3(w.x,groundHeight(w),w.y); gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.); }`;

const FRAGMENT = /* glsl */ `
in vec3 vPos; layout(location=0) out vec4 o; uniform sampler2DArray uColour,uShape;
${GRASS_TINT}
const float TILE[6]=float[6](2.6,3.4,1.55,3.6,8.5,2.2);
struct Tex{ vec3 a; float h; vec2 n; float r; float ao; };
/* Gradients come in from outside, because they are undefined inside branches.
   Two copies at different sizes and angles, swapped by slow noise, so tiles never line up. */
vec3 px3;
Tex layer(vec2 p,vec2 dx,vec2 dy,int i,float mixer){ const mat2 R=mat2(.36,-.29,.29,.36); float t=TILE[i]; vec2 u=p/t,v=R*p/t+.37; dx/=t; dy/=t; vec2 ex=R*dx,ey=R*dy;
  /* Rock's second copy is much bigger, so far cliffs show slabs and not a net of cracks. */
  v=i==4?R*p/t*.55+.37:v; if(i==4){ ex*=.55; ey*=.55; } vec4 c=textureGrad(uColour,vec3(u,i),dx,dy),d=textureGrad(uColour,vec3(v,i),ex,ey),s=textureGrad(uShape,vec3(u,i),dx,dy),q=textureGrad(uShape,vec3(v,i),ex,ey);
  float k=i==4?smoothstep(12.,70.,length(px3))*.75+.2:smoothstep(.35,.65,mixer+(d.a-c.a)*.5); c=mix(c,d,k); vec2 qn=(q.xy*2.-1.); qn=transpose(R)*qn*2.1; s.xy=mix(s.xy*2.-1.,qn,k); s.zw=mix(s.zw,q.zw,k); return Tex(c.rgb*c.rgb,c.a,s.xy,s.z,s.w); }
#ifdef DUG
uniform sampler2D uDig; uniform vec4 uDigAt[4];
/* Floors dug into a slope: the ground over them is taken away, square by square. */
bool dug(vec2 p){ for(int i=0;i<4;i++){ vec2 q=p-uDigAt[i].xy; q=vec2(q.x*uDigAt[i].z-q.y*uDigAt[i].w,q.x*uDigAt[i].w+q.y*uDigAt[i].z); ivec2 c=ivec2(floor((q+vec2(0.,BACK))/CELL))+32; if(c.x>=0&&c.y>=0&&c.x<64&&c.y<64&&texelFetch(uDig,ivec2(c.x,c.y+i*64),0).r>.5) return true; } return false; }
#endif
void main(){
#ifdef DUG
  if(dug(vPos.xz)) discard;
#endif
  px3=vPos-uCamPos; vec3 px=dFdx(vPos),py=dFdy(vPos); vec2 xz=vPos.xz; vec2 uv=groundUv(xz); vec2 grad=texture(uNormalMap,uv).rg; vec3 n=normalize(vec3(-grad.x,1.,-grad.y)); vec4 mask=texture(uMaskMap,uv);
  float dist=distance(vPos,uCamPos); float slope=length(grad); float y=vPos.y;
  float n1=vfbm(xz*.09),n2=vfbm(xz*.53+9.),big=vfbm(xz*.017+4.);
  /* What grows or lies where: turf unless something argues against it. */
  float w[6]; float rock=smoothstep(.62,.98,slope+(n2-.5)*.42+(n1-.5)*.22+smoothstep(150.,250.,y)*.22);
  float shore=smoothstep(3.4,1.9,y+(n1-.5)*1.7+(n2-.5)*.5);
  float moor=smoothstep(.46,.62,big*.55+n1*.32+smoothstep(55.,150.,y)*.38-mask.g*.22);
  float shing=shore*smoothstep(.20,.42,slope+(n1-.5)*.3)+smoothstep(-1.,-4.,y)*smoothstep(.45,.6,n1)*.8; /* Pebbles in the beds of rivers and brooks. */ float bed=smoothstep(.945,.985,mask.g+(n2-.5)*.03); shing=max(shing,bed*1.4);
  float path=smoothstep(.25,.75,mask.r+(n2-.5)*.45);
  w[0]=1.-moor; w[1]=moor; for(int i=0;i<2;i++) w[i]*=(1.-shore)*(1.-path)*(1.-bed); w[2]=path*(1.-shore*.3); w[3]=shore*(1.-clamp(shing,0.,1.))*(1.-path*.2); w[5]=clamp(shing,0.,1.);
  for(int i=0;i<6;i++) w[i]*=1.-rock; w[4]=rock;
  Tex acc=Tex(vec3(0.),0.,vec2(0.),0.,0.); float total=0.; vec3 nr=vec3(0.); float m2=n1;
  Tex t[6]; float top=0.;
  for(int i=0;i<6;i++){ if(w[i]<.004) continue;
    if(i==4){ /* Rock is wrapped from three sides, or cliffs would show stretched streaks. */
      vec3 b=pow(abs(n),vec3(5.)); b/=b.x+b.y+b.z; Tex a=Tex(vec3(0.),0.,vec2(0.),0.,0.); vec3 off=vec3(0.);
      if(b.y>.02){ Tex q=layer(xz,px.xz,py.xz,4,m2); a.a+=q.a*b.y; a.h+=q.h*b.y; a.r+=q.r*b.y; a.ao+=q.ao*b.y; off+=vec3(q.n.x,0.,q.n.y)*b.y; }
      if(b.x>.02){ Tex q=layer(vPos.zy,px.zy,py.zy,4,m2); a.a+=q.a*b.x; a.h+=q.h*b.x; a.r+=q.r*b.x; a.ao+=q.ao*b.x; off+=vec3(0.,q.n.y,q.n.x)*b.x; }
      if(b.z>.02){ Tex q=layer(vPos.xy,px.xy,py.xy,4,m2); a.a+=q.a*b.z; a.h+=q.h*b.z; a.r+=q.r*b.z; a.ao+=q.ao*b.z; off+=vec3(q.n.x,q.n.y,0.)*b.z; }
      t[i]=a; nr=off; }
    else t[i]=layer(xz,px.xz,py.xz,i,m2);
    w[i]*=exp2(t[i].h*3.2*smoothstep(140.,20.,dist)); top=max(top,w[i]); }
  float blend=mix(.35,1.,smoothstep(10.,90.,dist)); vec3 bent=vec3(0.);
  for(int i=0;i<6;i++){ if(w[i]<.004) continue; float k=max(0.,w[i]-top*(1.-blend)); acc.a+=t[i].a*(i<2?vec3(1.):vec3(1.))*k; acc.r+=t[i].r*k; acc.ao+=t[i].ao*k; bent+=(i==4?nr:vec3(t[i].n.x,0.,t[i].n.y))*k; total+=k; }
  acc.a/=total; acc.r/=total; acc.ao/=total; bent/=total;
  float green=clamp((w[0]+w[1]*.55)/(w[0]+w[1]+w[2]+w[3]+w[4]+w[5]),0.,1.);
  vec3 tint=grassTint(xz,y,mask.g); acc.a=mix(acc.a,acc.a*tint*9.5,green*.6); acc.a=mix(acc.a,tint*mix(vec3(1.),vec3(.95,.80,.66),moor*.6)*.62,green*smoothstep(18.,75.,dist)*.85);
  acc.a*=.80+.42*vfbm(xz*.21+50.);
  /* Strata and dark damp streaks on tall faces. */
  if(rock>.01){ float band=vnoise(vec2(y*.55+vfbm(xz*.03)*7.,big*4.)); acc.a=mix(acc.a,acc.a*mix(vec3(.62,.62,.64),vec3(1.28,1.20,1.08),band),w[4]/(total+1e-4)*step(.001,w[4])*.8);
    float ledge=smoothstep(.55,.85,n.y)*smoothstep(.45,.62,n2); acc.a=mix(acc.a,tint*.55,ledge*rock*.6*smoothstep(3.,9.,y)); }
  Surface s; s.normal=normalize(n+bent*mix(1.,.45,smoothstep(20.,160.,dist))); s.albedo=acc.a; s.rough=acc.r; s.metal=0.; s.thin=0.; s.glow=vec3(0.);
  float sky=mask.a; s.ao=acc.ao*sky*sky*mix(1.,.78,green*smoothstep(30.,4.,dist));
  /* Barnacle line, weed, and sand still wet from the last wave. */
  float tide=y-uSeaLevel; float weed=smoothstep(1.15,.2,y+(n2-.5)*1.1)*smoothstep(-9.,-1.,y)*max(rock,w[5]>0.?.45:0.); s.albedo=mix(s.albedo,vec3(.032,.038,.014),weed*.8);
  soak(s,max(smoothstep(.55,.05,tide+(n1-.5)*.35),uWet*.8));
  float key=keyShade(vPos,n,gl_FragCoord.xy);
  /* Under water, waves gather the sun into moving nets of light. */
  float sunk=-tide; if(sunk>.02&&sunk<14.&&dist<160.){ vec2 q=xz*1.15+uKeyDir.xz/max(uKeyDir.y,.2)*sunk*1.15; float a=1.-abs(vnoise(q+uTime*vec2(.31,.22))*2.-1.),b=1.-abs(vnoise(q*1.37+4.-uTime*vec2(.24,.35))*2.-1.); float net=pow(a*b,5.); key*=1.+(net*3.6-.36)*smoothstep(.02,.6,sunk)*smoothstep(14.,4.,sunk)*smoothstep(160.,60.,dist); }
  vec3 v=normalize(uCamPos-vPos); o=vec4(shade(s,vPos,v,key),1.); }`;

const SLOPE_PASS = /* glsl */ `out vec4 o;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy),m=textureSize(uHeightMap,0)-1; float s=float(m.x)/WORLD;
  #define H(a,b) texelFetch(uHeightMap,clamp(p+ivec2(a,b),ivec2(0),m),0).r
  float x=(H(1,-1)+2.*H(1,0)+H(1,1)-H(-1,-1)-2.*H(-1,0)-H(-1,1))/8.,y=(H(-1,1)+2.*H(0,1)+H(1,1)-H(-1,-1)-2.*H(0,-1)-H(1,-1))/8.; o=vec4(x*s,y*s,0.,1.); }`;

/** The island's surface: fine near your feet, coarser with distance, with no gaps. */
export class GroundMesh {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  private readonly patches = new Float32Array(MAX_PATCHES * 3);
  private readonly attribute: THREE.InstancedBufferAttribute;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly bounds: { lo: Float32Array; hi: Float32Array }[] = [];
  private readonly range: number;
  private readonly frustum = new THREE.Frustum();
  private readonly box = new THREE.Box3();
  private count = 0;
  private pierced: THREE.ShaderMaterial | null = null;
  private readonly holes = new THREE.DataTexture(new Uint8Array(64 * 256), 64, 256, THREE.RedFormat, THREE.UnsignedByteType);
  private readonly places = Array.from({ length: 4 }, () => new THREE.Vector4());

  constructor(
    renderer: THREE.WebGLRenderer, terrain: Terrain,
    textures: { colour: THREE.Texture; shape: THREE.Texture }, detail: number,
  ) {
    const n = terrain.size;
    const height = new THREE.DataTexture(terrain.height, n, n, THREE.RedFormat, THREE.FloatType);
    height.minFilter = height.magFilter = THREE.LinearFilter;
    height.needsUpdate = true;
    G.uHeightMap.value = height;
    const mask = new THREE.DataTexture(terrain.mask, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
    mask.minFilter = THREE.LinearMipmapLinearFilter;
    mask.magFilter = THREE.LinearFilter;
    mask.generateMipmaps = true;
    mask.needsUpdate = true;
    G.uMaskMap.value = mask;
    const slope = makeTarget(n, n, {
      format: THREE.RGFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4,
    });
    new Pass('ground slope', SLOPE_PASS).render(renderer, slope);
    G.uNormalMap.value = slope.texture;

    this.range = LEAF * detail;
    this.measure(terrain);

    const side = GRID + 1;
    const at = new Float32Array(side * side * 3);
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) at.set([i / GRID, j / GRID, 0], (j * side + i) * 3);
    }
    const index: number[] = [];
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const a = j * side + i;
        index.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
      }
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
    this.geometry.setIndex(index);
    this.attribute = new THREE.InstancedBufferAttribute(this.patches, 3);
    this.attribute.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('aPatch', this.attribute);
    this.material = makeMaterial({
      name: 'ground', vertex: VERTEX, fragment: FRAGMENT,
      uniforms: {
        uRange: { value: new THREE.Vector2(this.range, LEAF) },
        uColour: { value: textures.colour }, uShape: { value: textures.shape },
      },
    });
    this.holes.needsUpdate = true;
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
  }

  /** Takes the ground away over floors that lie in it: squares by column and row, for the houses nearest to you. */
  dig(all: readonly { x: number; z: number; turn: number; squares: readonly [number, number][] }[]): void {
    if (!all.length && !this.pierced) return;
    if (!this.pierced) {
      const defines = { DUG: '', CELL: CELL.toFixed(3), BACK: HOUSE.d.toFixed(3) };
      this.pierced = this.material.clone();
      Object.assign(this.pierced, { uniforms: { ...this.material.uniforms, uDig: { value: this.holes }, uDigAt: { value: this.places } }, defines });
    }
    const data = this.holes.image.data as Uint8Array;
    data.fill(0);
    all.slice(0, 4).forEach((h, n) => {
      this.places[n]!.set(h.x, h.z, Math.cos(h.turn), Math.sin(h.turn));
      for (const [i, j] of h.squares) if (i >= -32 && i < 32 && j >= -32 && j < 32) data[(n * 64 + j + 32) * 64 + i + 32] = 255;
    });
    this.holes.needsUpdate = true;
    // Ground with holes costs a little more to draw, so it is used only where there are some.
    this.mesh.material = all.length ? this.pierced : this.material;
  }

  /** Lowest and highest ground in every patch, from the smallest patches up. */
  private measure(terrain: Terrain): void {
    const n = 2 ** (LEVELS - 1);
    const lo = new Float32Array(n * n).fill(Infinity);
    const hi = new Float32Array(n * n).fill(-Infinity);
    const step = (terrain.size - 1) / n;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        for (let y = Math.floor(j * step); y <= Math.ceil((j + 1) * step); y++) {
          for (let x = Math.floor(i * step); x <= Math.ceil((i + 1) * step); x++) {
            const h = terrain.height[y * terrain.size + x]!;
            const k = j * n + i;
            if (h < lo[k]!) lo[k] = h;
            if (h > hi[k]!) hi[k] = h;
          }
        }
      }
    }
    this.bounds.push({ lo, hi });
    for (let m = n / 2; m >= 1; m /= 2) {
      const below = this.bounds.at(-1)!;
      const a = new Float32Array(m * m);
      const b = new Float32Array(m * m);
      for (let j = 0; j < m; j++) {
        for (let i = 0; i < m; i++) {
          const q = [0, 1, m * 2, m * 2 + 1].map((o) => j * 2 * m * 2 + i * 2 + o);
          a[j * m + i] = Math.min(...q.map((k) => below.lo[k]!));
          b[j * m + i] = Math.max(...q.map((k) => below.hi[k]!));
        }
      }
      this.bounds.push({ lo: a, hi: b });
    }
  }

  /** Picks the patches this camera needs. */
  update(camera: THREE.PerspectiveCamera): void {
    this.frustum.setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    this.count = 0;
    this.visit(LEVELS - 1, 0, 0, camera.position);
    this.geometry.instanceCount = this.count;
    this.attribute.clearUpdateRanges();
    this.attribute.addUpdateRange(0, this.count * 3);
    this.attribute.needsUpdate = true;
  }

  private visit(level: number, i: number, j: number, eye: THREE.Vector3): void {
    const size = LEAF * 2 ** level;
    const n = 2 ** (LEVELS - 1 - level);
    const { lo, hi } = this.bounds[level]!;
    const x = i * size - HALF;
    const z = j * size - HALF;
    this.box.min.set(x, lo[j * n + i]!, z);
    this.box.max.set(x + size, hi[j * n + i]!, z + size);
    if (!this.frustum.intersectsBox(this.box)) return;
    if (level > 0 && this.box.distanceToPoint(eye) < this.range * 2 ** (level - 1)) {
      for (let k = 0; k < 4; k++) this.visit(level - 1, i * 2 + (k & 1), j * 2 + (k >> 1), eye);
    } else if (this.count < MAX_PATCHES) {
      this.patches.set([x, z, size], this.count++ * 3);
    }
  }
}
