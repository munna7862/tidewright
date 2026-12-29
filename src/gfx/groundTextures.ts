import * as THREE from 'three';
import { makeTarget, Pass } from './pass.ts';

/** Order of the layers in both texture arrays. */
export const LAYERS = ['turf', 'moor', 'earth', 'sand', 'rock', 'shingle'] as const;

/** The ground materials: colour, height and roughness for a point on a tile that repeats. */
const MATERIALS = /* glsl */ `
struct Mat{ vec3 a; float h; float r; };
Mat turf(vec2 u){ vec2 p=u*8.; float clump=tfbm(p,8.,1.,5)*.5+.5; float blade=0.;
  for(int i=0;i<3;i++){ float s=float(i); mat2 m=i==0?mat2(1,0,0,1):i==1?mat2(0,1,-1,0):mat2(1,1,-1,1); vec2 q=m*u; blade=max(blade,(tnoise(q*vec2(96.,24.)+s*3.,vec2(96.,24.),5.+s)*.5+.5)*(tnoise(q*vec2(32.,32.),32.,9.+s)*.5+.6)); }
  float h=clump*.55+blade*.5; vec3 lo=vec3(.030,.040,.014),hi=vec3(.105,.145,.036),dry=vec3(.19,.17,.07);
  vec3 a=mix(lo,hi,smoothstep(.2,1.,h)); a=mix(a,dry,smoothstep(.62,.95,tnoise(u*48.,48.,30.)*.5+.5)*.45); return Mat(a,h,.95); }
Mat moor(vec2 u){ vec3 w=tworley(u*14.+.25*vec2(tnoise(u*20.,20.,2.),tnoise(u*20.,20.,3.)),14.,4.); float tuft=1.-w.x; float f=tfbm(u*30.,30.,6.,4)*.5+.5; float h=tuft*.6+f*.45;
  vec3 a=mix(vec3(.050,.042,.022),mix(vec3(.17,.14,.065),vec3(.11,.115,.045),w.z),smoothstep(.25,.95,h)); a=mix(a,vec3(.17,.085,.115),smoothstep(.66,.95,w.z)*smoothstep(.5,.8,f)*.55); return Mat(a,h,.96); }
Mat earth(vec2 u){ float f=tfbm(u*6.,6.,11.,6)*.5+.5; vec3 w=tworley(u*18.,18.,12.); float peb=smoothstep(.34,.18,w.x)*step(.55,w.z); vec3 w2=tworley(u*44.,44.,13.); float grit=smoothstep(.40,.15,w2.x)*step(.5,w2.z);
  float h=f*.55+peb*.35+grit*.12; vec3 a=mix(vec3(.080,.056,.036),vec3(.185,.140,.092),f); a=mix(a,mix(vec3(.135,.120,.100),vec3(.22,.195,.16),w.z),peb*.7); a=mix(a,vec3(.24,.21,.17),grit*.4); return Mat(a,h,.92-peb*.15); }
Mat sand(vec2 u){ float w=tnoise(u*2.,2.,21.)*.085+tnoise(u*7.,7.,22.)*.012; float r=sin((u.y*20.+w*20.)*6.2831853)*.5+.5; r=pow(r,1.4)*(.35+.65*smoothstep(-.3,.5,tnoise(u*3.,3.,23.))); float g=tnoise(u*170.,170.,24.)*.5+.5; vec3 s=tworley(u*26.,26.,25.); float shell=smoothstep(.13,.07,s.x)*step(.9,s.z);
  float h=r*.55+g*.10+shell*.3; vec3 a=mix(vec3(.40,.315,.205),vec3(.56,.465,.325),.35*r+.4*g+.25*(tfbm(u*5.,5.,26.,4)*.5+.5)); a=mix(a,vec3(.78,.73,.66),shell); return Mat(a,h,.88); }
Mat rock(vec2 u){ vec2 w=vec2(tfbm(u*5.,5.,31.,4),tfbm(u*5.,5.,32.,4)); vec2 q=u+w*.035; vec2 a1=tfacet(q*vec2(5.,8.),vec2(5.,8.),33.),a2=tfacet(q*vec2(12.,18.)+w*.4,vec2(12.,18.),34.),a3=tfacet(q*vec2(34.,46.)+w,vec2(34.,46.),35.); float n=tfbm(u*14.,14.,36.,6)*.5+.5; float big=tfbm(u*3.,3.,37.,3)*.5+.5;
  float joint=smoothstep(.030,.0,abs(tnoise(q*vec2(4.,2.),vec2(4.,2.),38.)))*.5*smoothstep(.45,.7,big); float h=clamp(.10+.36*a1.x+.24*a2.x+.12*a3.x+.22*n+.14*big-joint*.35,0.,1.);
  vec3 a=mix(vec3(.050,.050,.052),vec3(.205,.198,.190),smoothstep(.18,.80,h)); a*=mix(vec3(1.10,.99,.88),vec3(.90,.98,1.08),a1.y*.6+big*.4); a*=.82+.36*a2.y; a*=.75+.5*n;
  float li=smoothstep(.55,.70,tfbm(u*13.,13.,40.,5)*.5+.5); a=mix(a,vec3(.235,.245,.195),li*.42); float ye=smoothstep(.70,.80,tfbm(u*17.,17.,43.,4)*.5+.5); a=mix(a,vec3(.27,.195,.055),ye*.4); return Mat(a,h,.86); }
Mat shingle(vec2 u){ vec3 w=tworley(u*11.,11.,51.); vec3 w2=tworley(u*25.,25.,52.); float a1=smoothstep(.55,.15,w.x),a2=smoothstep(.5,.15,w2.x)*.55; bool big=a1>a2; float id=big?w.z:w2.z; float h=max(sqrt(a1),sqrt(a2)*.6); float n=tfbm(u*40.,40.,53.,3)*.5+.5;
  vec3 a=mix(vec3(.13,.13,.135),vec3(.42,.39,.35),id*id); a=mix(a,vec3(.33,.22,.17),step(.82,fract(id*7.3))); a*=.65+.5*n; a*=mix(.28,1.,smoothstep(.05,.5,h)); return Mat(a,h,.72); }
`;

/** Colour in one picture, height and roughness in another. One small program per material. */
const paint = (name: string): string => `${MATERIALS} layout(location=0) out vec4 o; layout(location=1) out vec4 oh;
void main(){ Mat m=${name}(vUv); o=vec4(sqrt(clamp(m.a,0.,1.)),clamp(m.h,0.,1.)); oh=vec4(m.h,m.r,0.,1.); }`;
const COPY = 'out vec4 o; uniform sampler2D uFrom; void main(){ o=texelFetch(uFrom,ivec2(gl_FragCoord.xy),0); }';
const SHAPE = /* glsl */ `out vec4 o; uniform sampler2D uFrom; uniform float uBump;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy),n=textureSize(uFrom,0);
  #define H(a,b) texelFetch(uFrom,(p+ivec2(a,b)+n)%n,0).r
  vec2 m=texelFetch(uFrom,p,0).rg; float s=uBump*float(n.x)*.5; vec3 v=normalize(vec3((H(-1,-1)+2.*H(-1,0)+H(-1,1)-H(1,-1)-2.*H(1,0)-H(1,1))*s*.25,(H(-1,-1)+2.*H(0,-1)+H(1,-1)-H(-1,1)-2.*H(0,1)-H(1,1))*s*.25,1.)); o=vec4(v.xy*.5+.5,m.g,mix(.45,1.,smoothstep(0.,.55,m.r))); }`;

/** How deep each material is, as a part of its tile's width. */
const BUMP = [0.03, 0.045, 0.014, 0.0045, 0.075, 0.024];

export function bakeGroundTextures(renderer: THREE.WebGLRenderer, size: number, anisotropy: number): {
  colour: THREE.Texture;
  shape: THREE.Texture;
} {
  const make = (): THREE.WebGLArrayRenderTarget => new THREE.WebGLArrayRenderTarget(size, size, LAYERS.length, {
    depthBuffer: false, generateMipmaps: true, type: THREE.UnsignedByteType, format: THREE.RGBAFormat,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy,
  });
  const colour = make();
  const shape = make();
  const sketch = makeTarget(size, size, { count: 2, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const copy = new Pass('ground colour', COPY, { uFrom: { value: sketch.textures[0] } });
  const relief = new Pass('ground shape', SHAPE, { uFrom: { value: sketch.textures[1] }, uBump: { value: 0 } });
  LAYERS.forEach((name, i) => {
    const pass = new Pass(`paint ${name}`, paint(name));
    pass.render(renderer, sketch);
    copy.render(renderer, colour, i);
    relief.set('uBump', BUMP[i]!).render(renderer, shape, i);
    pass.material.dispose();
  });
  sketch.dispose();
  copy.material.dispose();
  relief.material.dispose();
  return { colour: colour.texture, shape: shape.texture };
}
