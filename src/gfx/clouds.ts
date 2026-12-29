import * as THREE from 'three';
import { G } from './globals.ts';
import { makeTarget, Pass } from './pass.ts';

const CELLS = 64;

/** A block of billows that repeats in every direction. r: big soft lumps, g: small crisp ones. */
const PUFF = /* glsl */ `out vec4 o; uniform float uSlice;
float grad3(vec3 i,vec3 f,float p){ vec3 h=hash33(mod(i,p)+p*.37)*2.-1.; return dot(h,f); }
float perlin3(vec3 x,float p){ x*=p; vec3 i=floor(x),f=fract(x),u=f*f*f*(f*(f*6.-15.)+10.); vec2 e=vec2(0.,1.);
  return mix(mix(mix(grad3(i+e.xxx,f-e.xxx,p),grad3(i+e.yxx,f-e.yxx,p),u.x),mix(grad3(i+e.xyx,f-e.xyx,p),grad3(i+e.yyx,f-e.yyx,p),u.x),u.y),mix(mix(grad3(i+e.xxy,f-e.xxy,p),grad3(i+e.yxy,f-e.yxy,p),u.x),mix(grad3(i+e.xyy,f-e.xyy,p),grad3(i+e.yyy,f-e.yyy,p),u.x),u.y),u.z); }
float cell3(vec3 x,float p){ x*=p; vec3 i=floor(x),f=fract(x); float b=9.; for(int k=-1;k<=1;k++)for(int j=-1;j<=1;j++)for(int h=-1;h<=1;h++){ vec3 g=vec3(h,j,k); vec3 d=g+hash33(mod(i+g,p)+p*1.7)-f; b=min(b,dot(d,d)); } return 1.-min(1.,sqrt(b)*1.02); }
void main(){ vec3 p=vec3(vUv,uSlice); float c1=cell3(p,4.),c2=cell3(p,8.),c3=cell3(p,16.); float billow=c1*.6+c2*.28+c3*.12; float n=perlin3(p,4.)*.62+perlin3(p,8.)*.30+perlin3(p,16.)*.16; float base=.5+n*.95; base=mix(base,billow,.45);
  float f1=cell3(p+.31,6.),f2=cell3(p+.31,12.),f3=cell3(p+.31,24.); o=vec4(clamp((base-.18)/.62,0.,1.),clamp(f1*.55+f2*.3+f3*.15,0.,1.),0.,1.); }`;

/** Lengths are kilometres. Places are measured from the island's middle at sea level. */
const FIELD = /* glsl */ `
uniform sampler3D uPuff;
const float LOW=.95; float thick(){ return mix(.42,2.6,uCloud.y); }
float cloudAt(vec3 p,bool fine){ float h=(p.y-LOW)/thick(); if(h<=0.||h>=1.) return 0.; vec2 q=p.xz+uCloudMove;
  float patches=textureLod(uPuff,vec3(q/19.,.31),0.).r; float cover=clamp(uCloud.x+(patches-.5)*1.1*uCloud.x*(1.-uCloud.x)*2.2,0.,1.); if(cover<.02) return 0.;
  vec3 a=vec3(q,p.y*1.15).xzy; float lump=textureLod(uPuff,a/4.7,0.).r*.62+textureLod(uPuff,(mat3(.8,0.,.6,0.,1.,0.,-.6,0.,.8)*a)/1.83+.37,0.).r*.38;
  /* Flat below, round above; a taller heap where the cloud is thickest. */
  float shape=smoothstep(.0,.09,h)*mix(1.,smoothstep(1.02,.18,h),mix(.55,.95,uCloud.y)); float d=lump*mix(1.,shape,.9)*step(0.,h)-(1.-cover)*.86; d*=smoothstep(.0,.07,h)*smoothstep(1.,.86,h); if(d<=0.) return 0.; d=min(1.,d/(cover*.5+.06));
  if(fine){ float e=textureLod(uPuff,a/.71+vec3(0.,uTime*.0016,0.),0.).g; e=mix(1.-e,e,clamp(h*4.,0.,1.)); d=clamp(d-(1.-e)*.42*(1.-d*.72),0.,1.); }
  return d*uCloud.z; }
`;

/** One square of the picture of the whole sky. The middle is overhead and the rim is the horizon. */
const PAINT = /* glsl */ `out vec4 o; ${FIELD} uniform vec3 uCloudSun,uCloudDir; uniform float uSteps,uTurn;
float hg(float c,float g){ return (1.-g*g)/(4.*PI*pow(1.+g*g-2.*g*c,1.5)); }
float reach(float dy,float H){ float k=(1.-dy*dy)/12720.; return 2.*H/(dy+sqrt(dy*dy+4.*k*H)); }
void main(){ vec2 e=(vUv*2.-1.)/.985; float r2=dot(e,e); if(r2>1.06){ o=vec4(0.,0.,0.,1.); return; } vec3 d=vec3(2.*e.x,1.-r2,2.*e.y)/(1.+r2); d.y=max(d.y,.0015); d=normalize(d); vec3 eye=uCamPos*.001;
  float t0=reach(d.y,LOW-eye.y),t1=reach(d.y,LOW+thick()-eye.y); vec3 sky=textureLod(uSkyLut,skyUv(d),0.).rgb;
  float c=dot(d,uCloudDir); vec3 zen=textureLod(uSkyLut,skyUv(vec3(0.,1.,0.)),0.).rgb; vec3 rim=(textureLod(uSkyLut,skyUv(normalize(vec3(1.,.25,0.))),0.).rgb+textureLod(uSkyLut,skyUv(normalize(vec3(-1.,.25,0.))),0.).rgb+textureLod(uSkyLut,skyUv(normalize(vec3(0.,.25,1.))),0.).rgb+textureLod(uSkyLut,skyUv(normalize(vec3(0.,.25,-1.))),0.).rgb)*.25;
  vec3 above=mix(zen,rim,.5); vec3 below=rim*.30+uCloudSun*max(uCloudDir.y,0.)*.016; float shut=smoothstep(.55,1.,uCloud.x); above=mix(above,vec3(dot(above,vec3(.3,.5,.2)))*vec3(.98,1.,1.04),shut*.7); below*=mix(1.,.45,shut);
  float T=1.; vec3 L=vec3(0.); float far=0.,seen=0.; float ig=fract(ign(gl_FragCoord.xy)+uTurn*.618034);
  if(uCloud.x>.02&&t0<70.){ float len=min(t1-t0,mix(16.,5.,smoothstep(.0,.35,d.y))); int N=int(uSteps); float dt=len/uSteps; float sigma=26.;
    for(int i=0;i<N;i++){ float t=t0+(float(i)+ig)*dt; vec3 p=eye+d*t; p.y=eye.y+t*d.y+t*t*(1.-d.y*d.y)/12720.; float den=cloudAt(p,true); if(den<=.001) continue;
      float tau=0.,s=.05,at=0.; for(int j=0;j<5;j++){ at+=s; tau+=cloudAt(p+uCloudDir*at,j<2)*s; s*=1.75; } tau*=sigma;
      float h=clamp((p.y-LOW)/thick(),0.,1.); vec3 S=vec3(0.); float a=1.,b=1.,g=1.; for(int k=0;k<4;k++){ S+=b*exp(-tau*a)*mix(hg(c,.72*g),hg(c,-.22*g),.35); a*=.36; b*=.68; g*=.55; }
      vec3 amb=mix(below,above,h*.75+.25)*(.26+.74*h)*.80; amb*=mix(1.,exp(-(1.-h)*thick()*uCloud.z*(.35+.9*den)*.62),shut); vec3 lit=uCloudSun*S*2.1*(1.-.35*exp(-den*9.))+amb; float x=exp(-den*sigma*dt); L+=T*(1.-x)*lit; far+=T*(1.-x)*t; seen+=T*(1.-x); T*=x; if(T<.012){ T=0.; break; } } }
  /* Ice clouds: long combed streaks, far above. */
  float tc=reach(d.y,8.2); vec2 q=(eye+d*tc).xz+uCloudMove*1.7; vec2 u=mat2(.86,.5,-.5,.86)*q; float comb=vfbm(vec2(u.x*.09+vfbm(q*.12)*1.6,u.y*.62)); float wisps=smoothstep(.42,.86,comb+.25*vfbm(q*.5)-.10)*uCloud.w*smoothstep(150.,40.,tc); float ice=wisps*.55*smoothstep(.02,.12,d.y);
  vec3 iceL=uCloudSun*(hg(c,.7)*.55+.045)+above*.9; float air=1.-exp(-(seen>0.?far/seen:0.)*.024*(.6+.4*uHaze)); L=L*(1.-air); float A=T+(1.-T)*air; L+=iceL*ice*A; A*=1.-ice; o=vec4(L,A); }`;

/** How much light gets through the clouds to each spot at sea level. */
const SHADE = /* glsl */ `out vec4 o; ${FIELD}
void main(){ vec2 g=((vUv-.5)/uCloudShadowRect.z+uCloudShadowRect.xy)*.001; vec3 l=vec3(uKeyDir.x,max(uKeyDir.y,.08),uKeyDir.z); float tau=0.; const int N=9; float dy=thick()/float(N);
  for(int i=0;i<N;i++){ float y=LOW+(float(i)+.5)*dy; tau+=cloudAt(vec3(g+l.xz/l.y*y,y).xzy,false); } o=vec4(exp(-tau*dy/l.y*11.*smoothstep(.0,.25,l.y)-tau*dy*3.),0.,0.,1.); }`;

/** Lets other shaders look up the clouds. `a` is how much of the sky shows through. */
export const CLOUD_LAYER = /* glsl */ `uniform sampler2D uCloudOld,uCloudNew; uniform float uCloudMix;
vec4 cloudLayer(vec3 d){ float y=max(d.y,0.); vec2 u=d.xz/(1.+y)*.985*.5+.5,e=.75/vec2(textureSize(uCloudNew,0)); vec4 c=vec4(0.);
  /* Four soft looks smooth out the grain that the ray march leaves. */
  for(int i=0;i<4;i++){ vec2 q=u+e*vec2(float(i&1)*2.-1.,float(i>>1)*2.-1.); c+=mix(textureLod(uCloudOld,q,0.),textureLod(uCloudNew,q,0.),uCloudMix)*.25; }
  if(uFlash.w>.001){ float a=max(dot(normalize(vec3(uFlash.x,.35,uFlash.y)),d),0.); c.rgb+=(1.-c.a)*uFlash.w*vec3(.75,.82,1.)*(.25+3.*pow(a,14.)); } return c; }
float cloudMean(){ return textureLod(uCloudShadow,vec2(.5),20.).r; }
`;
export const cloudUniforms = {
  uCloudOld: { value: null as THREE.Texture | null },
  uCloudNew: { value: null as THREE.Texture | null },
  uCloudMix: { value: 1 },
};

/**
 * Volumetric clouds, painted into a picture of the whole sky a few squares at a
 * time. While a new picture is being painted the last two are faded into each other.
 */
export class Clouds {
  private readonly puff: THREE.WebGL3DRenderTarget;
  private old: THREE.WebGLRenderTarget;
  private now: THREE.WebGLRenderTarget;
  private next: THREE.WebGLRenderTarget;
  private readonly shadow: THREE.WebGLRenderTarget;
  private readonly paint: Pass;
  private readonly shade: Pass;
  /** Squares along each side; one is painted in each frame. */
  private readonly squares: number;
  private readonly size: number;
  private done = 0;
  private started = false;

  constructor(renderer: THREE.WebGLRenderer, size: number, steps: number) {
    this.size = size;
    this.squares = size > 1100 ? 8 : 6;
    this.puff = new THREE.WebGL3DRenderTarget(CELLS, CELLS, CELLS, {
      format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    });
    this.puff.texture.wrapR = THREE.RepeatWrapping;
    const slice = new Pass('cloud billows', PUFF, { uSlice: { value: 0 } });
    for (let i = 0; i < CELLS; i++) slice.set('uSlice', (i + 0.5) / CELLS).render(renderer, this.puff, i);
    slice.material.dispose();
    const uPuff = { value: this.puff.texture };
    this.old = makeTarget(size, size);
    this.now = makeTarget(size, size);
    this.next = makeTarget(size, size);
    this.shadow = makeTarget(256, 256, {
      format: THREE.RedFormat, type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    });
    G.uCloudShadow.value = this.shadow.texture;
    G.uCloudShadowRect.value.set(0, 0, 1 / 5200, 0);
    this.paint = new Pass('clouds', PAINT, {
      uPuff, uCloudSun: { value: new THREE.Color() }, uCloudDir: { value: new THREE.Vector3(0, 1, 0) },
      uSteps: { value: steps }, uTurn: { value: 0 },
    });
    this.shade = new Pass('cloud shadow', SHADE, { uPuff });
  }

  /** `sun` is the light that reaches the clouds, which is not yet dimmed by the lowest air. */
  render(renderer: THREE.WebGLRenderer, sun: THREE.Color, towards: THREE.Vector3, all: boolean): void {
    this.shade.render(renderer, this.shadow);
    this.paint.material.uniforms.uCloudSun!.value.copy(sun);
    this.paint.material.uniforms.uCloudDir!.value.copy(towards);
    if (all || !this.started) {
      this.started = true;
      this.done = 0;
      this.now.scissorTest = false;
      this.paint.render(renderer, this.now);
      cloudUniforms.uCloudOld.value = cloudUniforms.uCloudNew.value = this.now.texture;
      return;
    }
    const n = this.squares;
    const w = Math.ceil(this.size / n);
    this.next.scissorTest = true;
    this.next.scissor.set((this.done % n) * w, Math.floor(this.done / n) * w, w, w);
    this.paint.render(renderer, this.next);
    this.done++;
    cloudUniforms.uCloudMix.value = this.done / (n * n);
    if (this.done < n * n) return;
    // The finished picture becomes the one to fade towards.
    this.done = 0;
    this.paint.material.uniforms.uTurn!.value = (this.paint.material.uniforms.uTurn!.value as number + 1) % 64;
    [this.old, this.now, this.next] = [this.now, this.next, this.old];
    cloudUniforms.uCloudOld.value = this.old.texture;
    cloudUniforms.uCloudNew.value = this.now.texture;
    cloudUniforms.uCloudMix.value = 0;
  }
}
