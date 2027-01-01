import * as THREE from 'three';
import { makeMaterial } from './globals.ts';
import type { Kit } from './kit.ts';

/** Many of one thing share a mesh, and then each has a place of its own. */
const WHERE = 'mat4 m=modelMatrix;\n#ifdef USE_INSTANCING\nm=modelMatrix*instanceMatrix;\n#endif\n';

const VERTEX = /* glsl */ `
in vec4 aMat; out vec3 vPos,vNormal,vLocal; out vec2 vUv; flat out vec4 vMat; uniform float uBillow,uOpen;
void main(){ vec3 p=position; if(uBillow>0.&&aMat.x>2.5&&aMat.x<3.5) p.z+=uBillow*sin(uv.x*1.65)*(.75+.25*sin(uTime*3.+uv.y*2.)); ${WHERE} vec4 w=m*vec4(p,1.); vPos=w.xyz; vNormal=mat3(m)*normal; vLocal=p; vUv=uv; vMat=aMat; vMat.z*=uOpen; gl_Position=projectionMatrix*viewMatrix*w; }`;

/** Everything people made: walls, timber, iron, cloth. */
const FRAGMENT = /* glsl */ `
in vec3 vPos,vNormal,vLocal; in vec2 vUv; flat in vec4 vMat; layout(location=0) out vec4 o; uniform float uLit;
/* Tilts the normal by the slope of a height, using only its screen gradients. */
vec3 bump(vec3 n,float h,float amount){ vec3 px=dFdx(vPos),py=dFdy(vPos); vec3 r1=cross(py,n),r2=cross(n,px); float det=dot(px,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(det)*n-amount*g+n*1e-7); }
void main(){ int kind=int(vMat.x+.5); float tone=vMat.y; vec3 n=normalize(vNormal); vec3 v=normalize(uCamPos-vPos); if(!gl_FrontFacing) n=-n; Surface s; s.metal=0.; s.thin=0.; s.glow=vec3(0.); s.ao=1.; s.rough=.85; vec2 u=vUv; float h=0.,amount=0.; float d=distance(vPos,uCamPos); float fine=smoothstep(26.,5.,d);
  float grime=vfbm(vec2(u.x*.7,u.y*.22)+tone*13.),spot=vfbm(u*2.7+tone*31.);
  if(kind==0){ /* Limewash over rubble */ vec2 q=u*vec2(2.1,3.0)+vec2(0.,.3*vnoise(u*1.4)); vec2 c=floor(q); q.x+=.5*mod(c.y,2.)+.25*hash12(vec2(c.y,3.)); c=floor(q); vec2 f=fract(q)-.5; float id=hash12(c); float stone=smoothstep(.50,.30,max(abs(f.x)*1.02,abs(f.y)))*(.6+.4*id); h=stone*.55+vfbm(u*9.)*.35; amount=.030;
    s.albedo=vec3(.66,.63,.565)*(.78+.30*vfbm(u*1.7)); float worn=smoothstep(.50,.72,vfbm(u*.8+7.)*.65+spot*.35+(vMat.z<.6?-.05:.04)); s.albedo=mix(s.albedo,mix(vec3(.17,.16,.15),vec3(.33,.30,.26),id)*(.7+.5*spot),worn*.9); s.albedo*=mix(1.,.62,smoothstep(.45,.85,grime)*.8); float foot=smoothstep(1.7,.1,vLocal.y); s.albedo=mix(s.albedo,vec3(.10,.115,.060),foot*smoothstep(.35,.7,spot)*.75*step(.6,vMat.z)); s.rough=.93; }
  else if(kind==1){ /* Oak: grain runs along v */ float g=vfbm(vec2(u.x*34.+2.*vnoise(u*vec2(3.,.8)),u.y*1.4)+tone*50.); float ring=abs(fract(u.x*7.+vnoise(vec2(u.x*2.,u.y*.5)+tone*20.)*2.2)*2.-1.); h=g*.7+ring*.3; amount=.006; vec3 fresh=vec3(.33,.205,.110),grey=vec3(.265,.245,.215); s.albedo=mix(vec3(.080,.052,.033),mix(fresh,grey,smoothstep(.55,1.,vMat.z)*.75),.30+.7*h)*(.55+.85*tone); s.albedo*=.75+.4*spot; float crack=smoothstep(.055,.0,abs(vnoise(vec2(u.x*22.,u.y*.9)+tone*9.)-.5)); s.albedo*=1.-.6*crack*fine; s.rough=.78; }
  else if(kind==2){ h=spot; amount=.003; float rust=smoothstep(.42,.70,vfbm3(vLocal*3.4)+.12*grime)*(1.-.85*smoothstep(.8,1.,tone)); /* tools are kept clean */ s.albedo=mix(vec3(.085,.085,.09),vec3(.20,.085,.035)*(.6+.8*spot),rust); s.metal=mix(.85,.05,rust); s.rough=mix(.42,.92,rust); }
  else if(kind==3){ float weave=sin(u.x*420.)*sin(u.y*420.)*fine*smoothstep(2.4,.8,max(fwidth(u.x),fwidth(u.y))*420.); h=weave*.2+vnoise(u*3.); amount=.012; s.albedo=(tone<.1?vec3(.30,.100,.052):vec3(.62,.545,.42))*(.72+.35*vfbm(u*1.3)); float seam=smoothstep(.03,.0,abs(fract(u.y/.9)-.5)*.9); s.albedo*=1.-.35*seam; s.thin=.45; s.rough=.95; gGloss=.4; }
  else if(kind==4){ float n1=vfbm3(vLocal*1.5),n2=vfbm3(vLocal*6.+9.); h=n1*.7+n2*.6; amount=.035; s.albedo=mix(vec3(.13,.128,.122),vec3(.33,.32,.295),n1*.55+n2*.45)*(.6+.8*tone); float li=smoothstep(.55,.63,vfbm3(vLocal*3.7+19.)); s.albedo=mix(s.albedo,vec3(.40,.40,.29),li*.55*step(.6,vMat.z)); float moss=smoothstep(.3,.9,n.y+n1-.5)*smoothstep(.4,.62,spot)*step(.6,vMat.z); s.albedo=mix(s.albedo,vec3(.075,.095,.030),moss*.7); s.rough=.9; }
  else if(kind==5){ vec2 q=vec2(u.x*4.2,u.y*5.0); float row=floor(q.y); q.x+=.5*mod(row,2.)+.3*hash12(vec2(row,1.)); vec2 c=vec2(floor(q.x),row),f=fract(q); float id=hash12(c); h=(1.-f.y)*.8+.2*id-.7*smoothstep(.07,.0,min(f.x,1.-f.x)); amount=.030; s.albedo=mix(vec3(.085,.075,.066),vec3(.225,.205,.180),id*.7+.3*spot); s.albedo*=mix(.45,1.,smoothstep(.0,.16,f.y))*(1.-.5*smoothstep(.06,.0,min(f.x,1.-f.x))); s.albedo=mix(s.albedo,vec3(.10,.115,.045),smoothstep(.5,.7,vfbm(u*1.1+3.))*.5); s.rough=.86; }
  else if(kind==6){ if(tone>.95&&ign(gl_FragCoord.xy)<smoothstep(8.,4.,d)) discard; /* From close by you look in. */ s.albedo=vec3(.02,.03,.03); s.rough=.09; s.glow=vec3(1.,.55,.20)*vMat.w*uLit*(.7+.3*vnoise(u*5.)); }
  else if(kind==7){ h=vfbm(u*8.); amount=.02; s.albedo=vec3(.78,.735,.64)*(.85+.2*h); s.rough=1.; gGloss=.2; }
  else if(kind==8){ h=spot; amount=.0015; float tar=smoothstep(.5,.78,spot+.2*grime); s.albedo=mix(vec3(.86,.60,.25),vec3(.17,.20,.13),tar*.7); s.metal=mix(1.,.3,tar*.7); s.rough=mix(.22,.6,tar); }
  else if(kind==9){ float peel=smoothstep(.55,.66,vfbm(u*2.1+tone*17.)); h=peel*-.4+vfbm(vec2(u.x*30.,u.y*2.))*.2; amount=.006; vec3 c=tone<.33?vec3(.045,.125,.155):tone<.66?vec3(.36,.075,.045):vec3(.62,.60,.54); s.albedo=mix(c*(.8+.35*spot),vec3(.22,.19,.155),peel*.85); s.rough=mix(.5,.85,peel); }
  else if(kind==11){ /* Ringed glass: every ring is a small prism, tilted a little more than the last. */ vec2 q=(u-vec2(.42,.72))*vec2(1.,.72); float r=length(q); float ring=fract(r*17.); float bull=smoothstep(.115,.105,r); vec3 px=dFdx(vPos),py=dFdy(vPos); float tilt=mix((ring-.5)*.9,r*3.,bull);
    vec3 r1=cross(py,n),r2=cross(n,px); float det=dot(px,r1); float hh=tilt*.02; vec3 g=sign(det)*(dFdx(hh)*r1+dFdy(hh)*r2); n=normalize(abs(det)*n-g*fine+n*1e-7); s.albedo=vec3(.05,.075,.075)*(.6+.8*smoothstep(.0,.12,min(ring,1.-ring))); s.rough=.05; float beam=pow(max(dot(n,v),0.),6.); s.glow=vec3(1.,.76,.42)*vMat.w*uLit*(.35+.65*smoothstep(.0,.2,min(ring,1.-ring)))*(.25+1.9*exp(-r*r*7.))*(.25+2.2*beam); }
  else { float twist=sin((u.y*90.+u.x*14.)); h=twist*.5; amount=.004; s.albedo=vec3(.36,.285,.17)*(.7+.3*twist); s.rough=.95; }
  if(kind==13){ float node=abs(fract(vLocal.x*2.6+vLocal.y*2.6)-.5)*2.; amount=0.; s.albedo=vec3(.25,.30,.075)*(.8+.35*vnoise(vPos.xz*14.))*mix(1.,.6,smoothstep(.93,1.,node)); s.rough=.5; s.metal=0.; }
  if(kind==12){ float c=vfbm(vPos.xz*9.+vPos.y*7.),e=vfbm(vPos.xz*31.); h=c*.6+e*.5; amount=.045; s.albedo=mix(vec3(.030,.021,.013),vec3(.105,.074,.046),c*.6+e*.4)*(.7+.6*tone); s.rough=.96; s.metal=0.; }
  s.normal=amount>0.&&fine>0.?bump(n,h,amount*fine):n; s.ao*=vMat.z*vMat.z*mix(.5,1.,smoothstep(-.02,.5,vLocal.y+step(vMat.z,.6))); if(vMat.z>.6) soak(s,uWet*.8); if(kind==6&&vMat.z<.6){ s.glow=(skyLight(vec3(0.,1.,0.))*.22+uKeyColor*.02)*vec3(1.05,1.,.86); } gIndoor=smoothstep(.7,.55,vMat.z);
  float sh=keyShade(vPos,n,gl_FragCoord.xy); o=vec4(shade(s,vPos,v,sh),1.); }`;

const SHADOW_VERTEX = `void main(){ ${WHERE} gl_Position=projectionMatrix*viewMatrix*m*vec4(position,1.); }`;
const SHADOW_FRAGMENT = 'out vec4 o; void main(){ o=vec4(1.); }';

const shadowMaterial = makeMaterial({
  name: 'craft shadow', vertex: SHADOW_VERTEX, fragment: SHADOW_FRAGMENT, params: { side: THREE.DoubleSide },
});

/** Many copies of one built thing, like stumps, of which only the near ones are drawn. */
export class Copies {
  readonly mesh: THREE.InstancedMesh;
  readonly shadow: THREE.InstancedMesh;
  private readonly room: number;

  constructor(kit: Kit | THREE.BufferGeometry, name: string, room: number) {
    this.room = room;
    const geometry = kit instanceof THREE.BufferGeometry ? kit : kit.build();
    const material = makeMaterial({
      name, vertex: VERTEX, fragment: FRAGMENT, uniforms: { uLit: { value: 0 }, uOpen: { value: 1 }, uBillow: { value: 0 } },
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, room);
    this.shadow = new THREE.InstancedMesh(geometry, shadowMaterial, room);
    this.shadow.instanceMatrix = this.mesh.instanceMatrix;
    this.mesh.frustumCulled = this.shadow.frustumCulled = false;
    this.place([]);
  }

  lit(amount: number): void {
    (this.mesh.material as THREE.ShaderMaterial).uniforms.uLit!.value = amount;
  }

  place(all: readonly THREE.Matrix4[]): void {
    const n = Math.min(all.length, this.room);
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, all[i]!);
    this.mesh.count = this.shadow.count = n;
    this.mesh.visible = this.shadow.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** A built thing that moves as one, with its shadow. */
export class Part {
  readonly mesh: THREE.Mesh;
  readonly shadow: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;

  constructor(kit: Kit | THREE.BufferGeometry, name: string, options: { twoSided?: boolean; billow?: number } = {}) {
    const geometry = kit instanceof THREE.BufferGeometry ? kit : kit.build();
    this.material = makeMaterial({
      name, vertex: VERTEX, fragment: FRAGMENT,
      uniforms: { uLit: { value: 0 }, uOpen: { value: 1 }, uBillow: { value: options.billow ?? 0 } },
      params: { side: options.twoSided ? THREE.DoubleSide : THREE.FrontSide },
    });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.shadow = new THREE.Mesh(geometry, shadowMaterial);
    this.mesh.matrixAutoUpdate = this.shadow.matrixAutoUpdate = false;
  }

  /** Puts it in place, or hides it with null. */
  put(m: THREE.Matrix4 | null): void {
    this.mesh.visible = this.shadow.visible = m !== null;
    if (!m) return;
    for (const o of [this.mesh, this.shadow]) {
      o.matrix.copy(m);
      o.matrixWorldNeedsUpdate = true;
    }
  }

  /** Shows another shape in the same place. */
  reshape(geometry: THREE.BufferGeometry): void {
    this.mesh.geometry = this.shadow.geometry = geometry;
  }

  /** How much of the sky reaches it, when it can be carried under a roof. */
  shelter(sky: number): void {
    this.material.uniforms.uOpen!.value = sky;
  }

  lit(amount: number): void {
    this.material.uniforms.uLit!.value = amount;
  }
}
