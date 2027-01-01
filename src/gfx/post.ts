import * as THREE from 'three';
import { G, LIGHTING } from './globals.ts';
import { makeTarget, Pass } from './pass.ts';

const DEPTH = /* glsl */ `
uniform sampler2D uDepth; uniform mat4 uInvView; uniform vec2 uNearFar;
float eyeDepth(float d){ return uNearFar.x*uNearFar.y/(uNearFar.y-d*(uNearFar.y-uNearFar.x)); }
vec3 worldAt(vec2 uv,float d){ vec4 q=uInvView*vec4(vec3(uv,d)*2.-1.,1.); return q.xyz/q.w; }
`;

/** Half-size pass: mist lying in the valleys, and how much of the view ray is in the light. */
const VOLUME = /* glsl */ `${LIGHTING}${DEPTH}
layout(location=0) out vec4 o; layout(location=1) out vec4 oT;
float nearShade(vec3 p){ for(int i=1;i<3;i++){ vec3 c=(uCsmMatrix[i]*vec4(p,1.)).xyz*.5+.5; if(max(abs(c.x-.5),abs(c.y-.5))<.49&&c.z<1.) return i==1?texture(uCsm1,c):texture(uCsm2,c); } return 1.; }
void main(){ float d=texelFetch(uDepth,ivec2(gl_FragCoord.xy)*2,0).r; vec3 p=worldAt(vUv,d); vec3 r=p-uCamPos; float len=length(r); r/=len; float reach=min(len,d>=1.?2600.:len); reach=min(reach,2600.);
  float jit=ign(gl_FragCoord.xy); float c=dot(r,uKeyDir); const float g=.55; float ph=(1.-g*g)/(4.*PI*pow(1.+g*g-2.*g*c,1.5));
  vec3 amb=skyLight(vec3(0.,1.,0.))/(4.*PI)*1.6; vec3 L=vec3(0.); float T=1.,lit=0.,sum=0.,prev=0.;
  const int N=18; for(int i=0;i<N;i++){ float f=(float(i)+jit)/float(N); float t=reach*f*f*.96+.4*f; float dt=t-prev; prev=t; vec3 q=uCamPos+r*t; float s=groundShade(q)*cloudShade(q);
    if(t<250.) s*=nearShade(q); float w=exp(-t*.0011)*dt; lit+=s*w; sum+=w;
    float m=0.; if(uMist.x>1e-6) m=uMist.x*exp(-max(0.,q.y-max(uMist.y,uMist.w*groundHeight(clamp(q.xz,-HALFW,HALFW))))/uMist.z); if(m>1e-6){ m*=.55+.9*vfbm(q.xz*.012-uRun*.006+q.y*.02); float a=exp(-m*dt); L+=T*(1.-a)*(uKeyColor*s*ph+amb); T*=a; } }
  o=vec4(L,sum>0.?lit/sum:1.); oT=vec4(T); }`;

const OCCLUSION = /* glsl */ `${DEPTH} out vec4 o; uniform vec2 uProj;
vec3 viewAt(vec2 uv){ float z=eyeDepth(textureLod(uDepth,uv,0.).r); return vec3((uv*2.-1.)/uProj*z,-z); }
void main(){ vec2 me=(vec2(ivec2(gl_FragCoord.xy)*2)+.5)/vec2(textureSize(uDepth,0)); float raw=texelFetch(uDepth,ivec2(gl_FragCoord.xy)*2,0).r; if(raw>=1.){ o=vec4(1.); return; } vec3 p=viewAt(me); vec2 e=1./vec2(textureSize(uDepth,0))*2.;
  vec3 r=viewAt(me+vec2(e.x,0.))-p,l=p-viewAt(me-vec2(e.x,0.)),u=viewAt(me+vec2(0.,e.y))-p,b=p-viewAt(me-vec2(0.,e.y)); vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(b.z)?u:b));
  float radius=clamp(-p.z*.05,.35,3.5); float phi=ign(gl_FragCoord.xy)*6.2831853; float occ=0.; vec2 px=uProj*radius/-p.z*.5; px=min(px,vec2(.12));
  for(int i=0;i<12;i++){ float a=float(i)*2.39996323+phi,s=sqrt((float(i)+.5)/12.); vec3 q=viewAt(me+vec2(cos(a),sin(a))*s*px)-p; float d2=dot(q,q); float v=max(dot(q,n)/sqrt(d2+1e-5)-.09,0.); occ+=v*smoothstep(radius*radius*1.6,0.,d2); }
  o=vec4(clamp(1.-occ/12.*2.1,0.,1.)); }`;

/** Smooths a half-size picture. Only squares at the same distance count, or a post would glow against the mist. */
const BLUR = /* glsl */ `${DEPTH} out vec4 o; uniform sampler2D uSource;
void main(){ ivec2 me=ivec2(gl_FragCoord.xy),size=textureSize(uSource,0); float z=eyeDepth(texelFetch(uDepth,me*2,0).r); vec4 s=vec4(0.); float w=0.;
  for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ ivec2 t=clamp(me+ivec2(x,y),ivec2(0),size-1); float k=(abs(x)==2?.5:1.)*(abs(y)==2?.5:1.)*exp(-abs(eyeDepth(texelFetch(uDepth,t*2,0).r)-z)/(z*.03+.05)); s+=texelFetch(uSource,t,0)*k; w+=k; } o=s/w; }`;

const COMPOSITE = /* glsl */ `${DEPTH} out vec4 o; uniform sampler2D uScene,uVolume,uThick,uOcc;
void main(){ vec3 c=textureLod(uScene,vUv,0.).rgb; float d=textureLod(uDepth,vUv,0.).r; vec3 p=worldAt(vUv,d); vec3 r=p-uCamPos; float len=length(r); r/=len;
  vec4 vol; float T,ao; {
    /* Back to full size, from whichever of the four squares around lie as far away as this one. */
    ivec2 size=textureSize(uVolume,0); vec2 at=vUv*vec2(size)-.5; ivec2 base=ivec2(floor(at)); vec2 f=at-vec2(base); float z=eyeDepth(d),w=0.; vec4 sv=vec4(0.); vec2 st=vec2(0.);
    for(int i=0;i<4;i++){ ivec2 k=ivec2(i&1,i>>1),q=clamp(base+k,ivec2(0),size-1); float g=(k.x==1?f.x:1.-f.x)*(k.y==1?f.y:1.-f.y)+.02; g*=1e-5+exp(-abs(eyeDepth(texelFetch(uDepth,q*2,0).r)-z)/(z*.03+.05)); sv+=texelFetch(uVolume,q,0)*g; st+=vec2(texelFetch(uThick,q,0).r,texelFetch(uOcc,q,0).r)*g; w+=g; }
    vol=sv/w; T=st.x/w; ao=st.y/w; }
  if(d<1.){ c*=mix(vec3(1.),vec3(ao),.85*smoothstep(400.,60.,len));
    float h0=max(uCamPos.y,0.),h1=max(p.y,0.); float k=(h1-h0)/320.; float avg=exp(-h0/320.)*(abs(k)>1e-3?(1.-exp(-k))/k:1.);
    vec3 t=exp(-vec3(.95,1.2,1.75)*1.25e-4*(.45+.55*uHaze)*avg*len); t*=1.-smoothstep(4200.,9500.,len);
    vec3 far=normalize(vec3(r.x,max(r.y,.012),r.z)); vec3 f=textureLod(uSkyLut,skyUv(far),0.).rgb; f=mix(f,textureLod(uPano,panoUv(normalize(vec3(r.x,.16,r.z))),3.).rgb,smoothstep(.5,.95,uCloud.x)*.9); c=c*t+f*(1.-t)*mix(.42,1.,vol.a); }
  c=c*T+vol.rgb; if(any(isnan(c))||any(isinf(c))) c=vec3(0.); o=vec4(max(c,0.),1.); }`;

const DOWN = /* glsl */ `out vec4 o; uniform sampler2D uSource; uniform float uFirst;
vec3 t(vec2 u){ vec3 c=textureLod(uSource,u,0.).rgb; if(uFirst>.5){ c=min(c,vec3(60.)); c/=1.+max(c.r,max(c.g,c.b))*.02; } return c; }
void main(){ vec2 e=1./vec2(textureSize(uSource,0)); vec3 a=t(vUv+e*vec2(-1,-1))+t(vUv+e*vec2(1,-1))+t(vUv+e*vec2(-1,1))+t(vUv+e*vec2(1,1)); vec3 b=t(vUv+e*vec2(-2,0))+t(vUv+e*vec2(2,0))+t(vUv+e*vec2(0,2))+t(vUv+e*vec2(0,-2)); o=vec4(a*.15+b*.05+t(vUv)*.2,1.); }`;

const UP = /* glsl */ `out vec4 o; uniform sampler2D uSource,uBase; uniform float uSpread;
void main(){ vec2 e=1./vec2(textureSize(uSource,0)); vec3 s=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) s+=textureLod(uSource,vUv+vec2(x,y)*e,0.).rgb*float((2-abs(x))*(2-abs(y)))/16.; o=vec4(mix(textureLod(uBase,vUv,0.).rgb,s,uSpread),1.); }`;

/** How much the darkest parts are raised at night, like eyes that are used to the dark: lamps and the sky keep their place. */
const OWL = 4;

const GRADE = /* glsl */ `out vec4 o; uniform sampler2D uScene,uBloom; uniform float uExposure,uBlink,uOwl;
/* A film-like curve: soft shoulder, colour that fades in the highlights. */
vec3 film(vec3 x){ const mat3 A=mat3(.842479,.0423282,.0423756,.0784336,.878468,.0784336,.0792237,.0791661,.879142); const mat3 B=mat3(1.19687,-.0528968,-.0529716,-.0980208,1.1519,-.0980434,-.0990297,-.0989611,1.15107);
  x=A*x; x=clamp((log2(max(x,1e-10))+12.47393)/16.5,0.,1.); vec3 x2=x*x,x4=x2*x2; x=15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;
  float l=dot(x,vec3(.2126,.7152,.0722)); x=pow(max(x,0.),vec3(1.22)); l=dot(x,vec3(.2126,.7152,.0722)); x=l+(x-l)*1.30; return B*x; }
void main(){ vec3 c=mix(textureLod(uScene,vUv,0.).rgb,textureLod(uBloom,vUv,0.).rgb,.055); vec2 q=vUv-.5; c*=1.-dot(q,q)*.38; c=clamp(film(c*uExposure),0.,1.); c*=1.+uOwl*exp(-24.*dot(c,vec3(.299,.587,.114))); c*=uBlink; c+=(hash12(gl_FragCoord.xy+fract(uTime)*91.)-.5)/200.; o=vec4(c,dot(c,vec3(.299,.587,.114))); }`;

/** Smooths leftover stair-steps along edges, in the style of FXAA. */
const SMOOTH = /* glsl */ `out vec4 o; uniform sampler2D uSource;
#define L(p) textureLod(uSource,p,0.).a
void main(){ vec2 e=1./vec2(textureSize(uSource,0)); vec4 m=textureLod(uSource,vUv,0.); float n=L(vUv+vec2(0,e.y)),s=L(vUv-vec2(0,e.y)),w=L(vUv-vec2(e.x,0)),r=L(vUv+vec2(e.x,0)); float hi=max(m.a,max(max(n,s),max(w,r))),lo=min(m.a,min(min(n,s),min(w,r)));
  if(hi-lo<max(.04,hi*.10)){ o=vec4(m.rgb,1.); return; }
  float a=L(vUv+e*vec2(-1,1)),b=L(vUv+e),c=L(vUv-e),d=L(vUv+e*vec2(1,-1)); vec2 g=vec2((a+n*2.+b)-(c+s*2.+d),-((b+r*2.+d)-(a+w*2.+c))); float red=max((a+b+c+d+n+s+w+r)*.0156,.004); g=clamp(g/(min(abs(g.x),abs(g.y))+red),-6.,6.)*e;
  vec3 x=.5*(textureLod(uSource,vUv+g*(-1./6.),0.).rgb+textureLod(uSource,vUv+g*(1./6.),0.).rgb); vec3 y=x*.5+.25*(textureLod(uSource,vUv-g*.5,0.).rgb+textureLod(uSource,vUv+g*.5,0.).rgb); float ly=dot(y,vec3(.299,.587,.114)); o=vec4(ly<lo||ly>hi?x:y,1.); }`;

/** Everything that happens to the picture after the world is drawn. */
export class Post {
  private readonly uDepth = { value: null as THREE.Texture | null };
  private readonly uInvView = { value: new THREE.Matrix4() };
  private readonly uNearFar = { value: new THREE.Vector2() };
  private readonly uProj = { value: new THREE.Vector2() };
  private volume!: THREE.WebGLRenderTarget;
  private volumeSoft!: THREE.WebGLRenderTarget;
  private thickSoft!: THREE.WebGLRenderTarget;
  private occ!: THREE.WebGLRenderTarget;
  private occSoft!: THREE.WebGLRenderTarget;
  private air!: THREE.WebGLRenderTarget;
  private graded!: THREE.WebGLRenderTarget;
  private chain: THREE.WebGLRenderTarget[] = [];
  private rise: THREE.WebGLRenderTarget[] = [];
  private readonly shared = { uDepth: this.uDepth, uInvView: this.uInvView, uNearFar: this.uNearFar };
  private readonly volumePass = new Pass('volume', VOLUME, this.shared);
  private readonly occPass = new Pass('occlusion', OCCLUSION, { ...this.shared, uProj: this.uProj });
  private readonly blurPass = new Pass('blur', BLUR, { ...this.shared, uSource: { value: null } });
  private readonly compositePass = new Pass('composite', COMPOSITE, {
    ...this.shared, uScene: { value: null }, uVolume: { value: null }, uThick: { value: null }, uOcc: { value: null },
  });
  private readonly downPass = new Pass('bloom down', DOWN, { uSource: { value: null }, uFirst: { value: 0 } });
  private readonly upPass = new Pass('bloom up', UP, { uSource: { value: null }, uBase: { value: null }, uSpread: { value: 0.6 } });
  private readonly gradePass = new Pass('grade', GRADE, {
    uScene: { value: null }, uBloom: { value: null }, uExposure: { value: 1 }, uBlink: { value: 1 }, uOwl: { value: 0 },
  });
  private readonly smoothPass = new Pass('smooth', SMOOTH, { uSource: { value: null } });
  exposure = 1;
  /** 1 open, 0 black: used to fade in and out. */
  blink = 1;
  occlusion = true;
  /** Light in the air, added once the haze is in: a scene whose `userData.depth` wants the picture's depth. */
  beams: THREE.Scene | null = null;

  resize(width: number, height: number): void {
    for (const t of [this.volume, this.volumeSoft, this.thickSoft, this.occ, this.occSoft, this.air, this.graded, ...this.chain, ...this.rise]) t?.dispose();
    const hw = Math.max(1, width >> 1);
    const hh = Math.max(1, height >> 1);
    this.volume = makeTarget(hw, hh, { count: 2 });
    this.volumeSoft = makeTarget(hw, hh);
    this.thickSoft = makeTarget(hw, hh);
    this.occ = makeTarget(hw, hh, { format: THREE.RedFormat, type: THREE.UnsignedByteType });
    this.occSoft = makeTarget(hw, hh, { format: THREE.RedFormat, type: THREE.UnsignedByteType });
    this.air = makeTarget(width, height);
    this.graded = makeTarget(width, height, { type: THREE.UnsignedByteType });
    this.chain = [];
    this.rise = [];
    for (let i = 0; i < 6; i++) {
      const w = Math.max(2, width >> (i + 1));
      const h = Math.max(2, height >> (i + 1));
      this.chain.push(makeTarget(w, h));
      if (i < 5) this.rise.push(makeTarget(w, h));
    }
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Texture, depth: THREE.Texture, camera: THREE.PerspectiveCamera): void {
    this.uDepth.value = depth;
    this.uInvView.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.uNearFar.value.set(camera.near, camera.far);
    this.uProj.value.set(camera.projectionMatrix.elements[0]!, camera.projectionMatrix.elements[5]!);
    this.volumePass.render(renderer, this.volume);
    this.blurPass.set('uSource', this.volume.textures[0]).render(renderer, this.volumeSoft);
    this.blurPass.set('uSource', this.volume.textures[1]).render(renderer, this.thickSoft);
    if (this.occlusion) {
      this.occPass.render(renderer, this.occ);
      this.blurPass.set('uSource', this.occ.texture).render(renderer, this.occSoft);
    } else {
      renderer.setRenderTarget(this.occSoft);
      renderer.setClearColor(0xffffff, 1);
      renderer.clear(true, false, false);
    }
    this.compositePass.set('uScene', scene).set('uVolume', this.volumeSoft.texture)
      .set('uThick', this.thickSoft.texture).set('uOcc', this.occSoft.texture).render(renderer, this.air);
    if (this.beams?.visible) {
      (this.beams.userData.depth as { value: THREE.Texture | null }).value = depth;
      renderer.setRenderTarget(this.air);
      renderer.render(this.beams, camera);
    }
    let from = this.air.texture;
    this.chain.forEach((t, i) => {
      this.downPass.set('uSource', from).set('uFirst', i === 0 ? 1 : 0).render(renderer, t);
      from = t.texture;
    });
    for (let i = this.rise.length - 1; i >= 0; i--) {
      this.upPass.set('uSource', from).set('uBase', this.chain[i]!.texture).render(renderer, this.rise[i]!);
      from = this.rise[i]!.texture;
    }
    this.gradePass.set('uScene', this.air.texture).set('uBloom', from).set('uExposure', this.exposure)
      .set('uBlink', this.blink).set('uOwl', OWL * G.uNight.value).render(renderer, this.graded);
    this.smoothPass.set('uSource', this.graded.texture).render(renderer, null);
  }

  /** How bright the picture should be for this height of the sun, like an eye that adapts. */
  static exposureFor(sunHeight: number): number {
    const at = [-0.2, -0.12, -0.06, 0, 0.06, 0.15, 0.35, 1];
    const value = [12, 9.5, 7.4, 3.9, 1.95, 1.2, 0.8, 0.7];
    if (sunHeight <= at[0]!) return value[0]!;
    for (let i = 1; i < at.length; i++) {
      if (sunHeight > at[i]!) continue;
      const t = (sunHeight - at[i - 1]!) / (at[i]! - at[i - 1]!);
      return value[i - 1]! * (value[i]! / value[i - 1]!) ** t;
    }
    return value.at(-1)!;
  }

  /** `gloom` is how much of the sun the clouds take away, 0 to 1. */
  adapt(gloom: number): void {
    this.exposure = Post.exposureFor(G.uSunDir.value.y) * (1 + 0.75 * gloom);
  }
}
