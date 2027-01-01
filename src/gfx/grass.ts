import * as THREE from 'three';
import { TARN } from '../world/layout.ts';
import { LIGHTING, makeMaterial } from './globals.ts';
import { GRASS_TINT } from './groundMesh.ts';

/**
 * Blades are not stored anywhere. Each ring is a square of numbered spots that
 * wraps around as you walk, and the shader works out what grows on each spot.
 */
const SPOT = /* glsl */ `
uniform vec4 uRing; /* spacing, spots along a side, inner radius, outer radius */
${GRASS_TINT}
vec2 spotAt(int id,out vec2 cell){ float n=uRing.y,s=uRing.x; vec2 g=vec2(float(id%int(n)),float(id/int(n))); vec2 mid=floor(uCamPos.xz/s); cell=g+n*floor((mid-g)/n+.5); return (cell+.15+.7*hash22(mod(cell,4096.)))*s; }
/* How much wants to grow here, 0 to 1. The same rules paint the ground. */
float growth(vec2 xz,float y,vec4 mask,float slope,out float moor){ float n1=vfbm(xz*.09),n2=vfbm(xz*.53+9.),big=vfbm(xz*.017+4.);
  moor=smoothstep(.46,.62,big*.55+n1*.32+smoothstep(55.,150.,y)*.38-mask.g*.22); float rock=smoothstep(.62,.98,slope+(n2-.5)*.42+(n1-.5)*.22+smoothstep(150.,250.,y)*.22);
  float shore=smoothstep(3.4,1.9,y+(n1-.5)*1.7+(n2-.5)*.5); float path=smoothstep(.24,.60,mask.r+(n2-.5)*.3); float pool=step(distance(xz,vec2(${TARN.x.toFixed(1)},${TARN.z.toFixed(1)})),${(TARN.radius + 20).toFixed(1)})*smoothstep(${(TARN.level + 0.5).toFixed(1)},${(TARN.level + 0.15).toFixed(1)},y);
  return (1.-rock)*(1.-shore)*(1.-path)*(1.-pool)*smoothstep(.985,.955,mask.g); }
`;

const BLADE_VERTEX = /* glsl */ `${LIGHTING}
uniform float uWide,uTall; out vec3 vPos; out vec3 vNormal; out vec3 vColour; out float vLight; out float vUp; ${SPOT}
void main(){ vec2 cell; vec2 xz=spotAt(gl_InstanceID,cell); vec3 h=hash32(mod(cell,4096.)+11.); float d=distance(xz,uCamPos.xz); /* Rings hand over by dropping blades at random, so no line shows. */
  vec2 luck=hash22(mod(cell,4096.)+71.); float nearFade=uRing.z>0.?step(luck.x,smoothstep(uRing.z*.5,uRing.z,d)):1.; float farFade=step(luck.y,smoothstep(uRing.w,uRing.w*.6,d))*smoothstep(uRing.w,uRing.w*.85,d);
  gl_Position=vec4(2.,2.,2.,1.); vPos=vec3(0.); vNormal=vec3(0.,1.,0.); vColour=vec3(0.); vLight=0.; vUp=0.; if(nearFade*farFade<=.01||max(abs(xz.x),abs(xz.y))>HALFW-4.||built(xz)) return;
  vec2 uv=groundUv(xz); float y=textureLod(uHeightMap,uv,0.).r; if(y<1.2) return; vec4 c0=viewMatrix*vec4(xz.x,y+.2,xz.y,1.); if(c0.z>1.||(c0.z<-3.&&abs(c0.x)*projectionMatrix[0][0]>-c0.z*1.12+1.)) return;
  vec2 grad=textureLod(uNormalMap,uv,0.).rg; vec4 mask=textureLod(uMaskMap,uv,0.); if(mask.b>.45) return; /* Under a closed canopy grass stands thinner. */ if(fract(luck.x*7.+luck.y*3.)<.55*smoothstep(.35,.8,mask.g)) return; float moor; float grow=growth(xz,y,mask,length(grad),moor); if(grow<.05+h.y*.6) return;
  float clump=vfbm(xz*.42+7.),patchy=vfbm(xz*.075+2.); float tall=uTall*(.45+.75*h.x)*(.42+1.15*clump*clump+.55*smoothstep(.5,.75,patchy))*mix(1.,.72,moor)*smoothstep(.05,.7,grow)*nearFade*farFade; float t=position.y;
  float a=h.z*6.2831853+floor(clump*5.)*.9; vec2 face=vec2(cos(a),sin(a)); vec3 w=windAt(xz); float flick=sin(uTime*(4.5+3.*h.x)+h.y*20.+xz.x*.6)*.10*(.4+w.z);
  vec2 lean=face*(.16+.5*h.y)*tall+(w.xy*(.95+.35*h.x)+vec2(-face.y,face.x)*flick)*tall*1.25; float push=length(lean); lean*=min(1.,tall*.92/max(push,1e-4)); push=min(push,tall*.92);
  /* The player's legs part the grass. */
  vec2 away=xz-uCamPos.xz; float near=smoothstep(.75,.12,length(away))*step(abs(y+1.68-uCamPos.y),1.2); lean+=normalize(away+1e-4)*near*tall*.7;
  vec3 root=vec3(xz.x,y-.03,xz.y); float arc=t*t; vec3 p=root+vec3(lean.x*arc,sqrt(max(tall*tall-push*push*arc,.0))*t,lean.y*arc);
  vec3 toEye=normalize(uCamPos-root); vec2 side=vec2(-face.y,face.x); vec2 across=normalize(vec2(-toEye.z,toEye.x)); side=normalize(mix(side,across*sign(dot(side,across)+1e-4),.55)); float wide=uWide*(.7+.6*h.z)*(1.+d*.012);
  p.xz+=side*position.x*wide; vPos=p; vec3 n=normalize(vec3(-grad.x,1.,-grad.y)); vec3 bn=normalize(vec3(face.x+side.x*position.x*.9,.45+.5*(1.-t),face.y+side.y*position.x*.9)); vNormal=normalize(mix(n,bn,.42));
  vec3 tint=grassTint(xz,y,mask.g); tint=mix(tint,tint*vec3(1.05,.82,.62),moor*.55); float dry=step(.86,h.y); vColour=mix(tint*mix(.42,1.45,t),vec3(.40,.33,.16)*mix(.5,1.1,t),dry*.55+.25*moor*t)*(.78+.5*h.x); vUp=t;
  vLight=keyShade(vec3(xz.x,y+tall*.5,xz.y),n,vec2(h.x,h.y)*977.); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;

const BLADE_FRAGMENT = /* glsl */ `
in vec3 vPos; in vec3 vNormal; in vec3 vColour; in float vLight; in float vUp; layout(location=0) out vec4 o;
void main(){ Surface s; s.albedo=vColour; s.normal=normalize(vNormal); s.rough=.62; gGloss=.45; s.metal=0.; s.thin=.75*vUp; s.glow=vec3(0.); s.ao=mix(.42,1.,vUp)*.95; soak(s,uWet*.7); vec3 v=normalize(uCamPos-vPos); o=vec4(shade(s,vPos,v,vLight*mix(.55,1.,vUp)),1.); }`;

const FLOWER_VERTEX = /* glsl */ `${LIGHTING}
out vec3 vPos; out vec3 vNormal; out vec3 vColour; out float vLight; out float vPetal; ${SPOT}
void main(){ vec2 cell; vec2 xz=spotAt(gl_InstanceID,cell); vec3 h=hash32(mod(cell,4096.)+37.); float d=distance(xz,uCamPos.xz); gl_Position=vec4(2.,2.,2.,1.); vPos=vec3(0.); vNormal=vec3(0.,1.,0.); vColour=vec3(0.); vLight=0.; vPetal=0.;
  float fade=smoothstep(uRing.w,uRing.w*.7,d); if(fade<=.01||max(abs(xz.x),abs(xz.y))>HALFW-4.||built(xz)) return; float bed=vfbm(xz*.055+60.),kind=vfbm(xz*.031+90.); if(h.x>smoothstep(.42,.66,bed)*.95+.05) return;
  vec2 uv=groundUv(xz); float y=textureLod(uHeightMap,uv,0.).r; if(y<1.6) return; vec2 grad=textureLod(uNormalMap,uv,0.).rg; vec4 mask=textureLod(uMaskMap,uv,0.); if(mask.b>.45) return; float moor; float grow=growth(xz,y,mask,length(grad),moor); if(grow<.5) return;
  float pick=kind+(h.y-.5)*.12; vec3 col=pick<.42?vec3(.86,.84,.78):pick<.50?vec3(.88,.62,.05):pick<.58?vec3(.40,.22,.62):vec3(.74,.27,.46); if(moor>.5) col=h.z<.6?vec3(.52,.24,.46):vec3(.85,.66,.10);
  float tall=(.20+.26*h.z)*fade; vec3 w=windAt(xz); float t=position.y; float a=h.y*6.2831853; float s=sin(a),c=cos(a); bool head=position.z>.5; vec3 p=vec3(xz.x,y,xz.y); vec2 lean=(w.xy*.5+vec2(c,s)*.18+sin(uTime*3.2+h.x*30.)*.03)*tall;
  if(head){ float r=length(position.xy),q=atan(position.y,position.x); float size=(.020+.016*h.x)*(1.+d*.035); vec3 up=normalize(vec3(lean.x*2.2+.25*c,1.,lean.y*2.2+.25*s)); vec3 x=normalize(cross(up,vec3(s,.1,c))),z=cross(up,x); p+=vec3(lean.x,tall,lean.y)+(x*cos(q)+z*sin(q))*r*size+up*(r*r*.35-.1)*size; vNormal=up; vPetal=r; vColour=r<.3?mix(vec3(.55,.36,.04),col,step(.5,moor)):col*(.7+.35*r); }
  else { vec3 right=normalize(cross(vec3(0.,1.,0.),uCamPos-p)); p+=vec3(lean.x*t*t,tall*t,lean.y*t*t)+right*position.x*.0035*(1.+d*.06); vColour=grassTint(xz,y,mask.g)*.9; vNormal=normalize(uCamPos-p+vec3(0.,1.,0.)); vPetal=0.; }
  vPos=p; vLight=keyShade(vec3(xz.x,y+tall,xz.y),vec3(0.,1.,0.),h.xy*977.); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;

const FLOWER_FRAGMENT = /* glsl */ `
in vec3 vPos; in vec3 vNormal; in vec3 vColour; in float vLight; in float vPetal; layout(location=0) out vec4 o;
void main(){ Surface s; s.albedo=vColour; s.normal=normalize(vNormal); if(!gl_FrontFacing) s.normal=-s.normal; s.rough=.7; gGloss=.3; s.metal=0.; s.thin=.6; s.glow=vec3(0.); s.ao=.95; vec3 v=normalize(uCamPos-vPos); o=vec4(shade(s,vPos,v,vLight),1.); }`;

/** A tapering strip; y runs from root to tip. Clumps put a few side by side. */
function strip(segments: number, clump: number): THREE.InstancedBufferGeometry {
  const at: number[] = [];
  const index: number[] = [];
  for (let c = 0; c < clump; c++) {
    const shift = clump === 1 ? 0 : (c - (clump - 1) / 2) * 2.1;
    const start = at.length / 3;
    for (let i = 0; i < segments; i++) {
      const t = i / segments;
      const w = 0.5 * (1 - t ** 1.8 * 0.75);
      at.push(shift - w, t, 0, shift + w, t, 0);
    }
    at.push(shift * 1.15, 1 - 0.12 * Math.abs(c - (clump - 1) / 2), 0);
    for (let i = 0; i < segments - 1; i++) {
      const a = start + i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const a = start + (segments - 1) * 2;
    index.push(a, a + 1, a + 2);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  return g;
}

/** A thin stem and a five-petalled head. z marks which part a corner belongs to. */
function flower(): THREE.InstancedBufferGeometry {
  const at: number[] = [-1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1];
  const index: number[] = [0, 1, 2];
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = i % 2 ? 0.55 : 1;
    at.push(Math.cos(a) * r, Math.sin(a) * r, 1);
    index.push(3, 4 + i, 4 + ((i + 1) % n));
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  return g;
}

/** Grass and flowers around the eye. `amount` is 1 at high quality. */
export function makeMeadow(amount: number): THREE.Group {
  const group = new THREE.Group();
  const add = (
    geometry: THREE.InstancedBufferGeometry, reach: number, inner: number, spots: number,
    vertex: string, fragment: string, wide: number, tall: number, name: string,
  ): void => {
    const side = Math.round(Math.sqrt(spots * amount));
    geometry.instanceCount = side * side;
    const material = makeMaterial({
      name, vertex, fragment, params: { side: THREE.DoubleSide },
      uniforms: {
        uRing: { value: new THREE.Vector4((reach * 2) / side, side, inner, reach) },
        uWide: { value: wide / Math.sqrt(amount) }, uTall: { value: tall },
      },
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  add(strip(4, 1), 13, 0, 62_000, BLADE_VERTEX, BLADE_FRAGMENT, 0.0105, 0.46, 'grass near');
  add(strip(2, 1), 40, 11.5, 90_000, BLADE_VERTEX, BLADE_FRAGMENT, 0.026, 0.47, 'grass middle');
  add(strip(1, 3), 125, 36, 84_000, BLADE_VERTEX, BLADE_FRAGMENT, 0.075, 0.5, 'grass far');
  add(flower(), 34, 0, 26_000, FLOWER_VERTEX, FLOWER_FRAGMENT, 1, 1, 'flowers');
  return group;
}
