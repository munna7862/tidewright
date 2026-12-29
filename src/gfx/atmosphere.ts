import * as THREE from 'three';
import { smoothstep } from '../core/math.ts';
import type { Heavens } from '../game/clock.ts';
import { CLOUD_LAYER, cloudUniforms } from './clouds.ts';
import { G } from './globals.ts';
import { makeTarget, Pass } from './pass.ts';

/** Strength of sunlight above the air. Everything else is measured against it. */
const SUN = new THREE.Color(20, 19.7, 19.2);
const MOON = new THREE.Color(0.085, 0.105, 0.15);

const TRANSMITTANCE = /* glsl */ `
out vec4 o; uniform float uAir;
void main(){ float r,mu; transInv(vUv,r,mu); vec3 p=vec3(0.,r,0.),d=vec3(sqrt(max(0.,1.-mu*mu)),mu,0.);
  float len=hitSphere(p,d,RT),dt=len/40.; vec3 t=vec3(0.);
  for(int i=0;i<40;i++){ vec3 q=p+d*(float(i)+.5)*dt; vec3 a,e; float m; airAt(length(q)-RG,uAir,a,m,e); t+=e*dt; } o=vec4(exp(-t),1.); }`;

const SCATTER = /* glsl */ `
uniform sampler2D uTrans; uniform float uAir;
vec3 transTo(vec3 p,vec3 l){ float r=length(p),mu=dot(p/r,l); if(hitSphere(p,l,RG)>0.)return vec3(0.); return textureLod(uTrans,transUv(r,mu),0.).rgb; }
`;

/** Light that has bounced around inside the air more than once. */
const MULTI = /* glsl */ `
out vec4 o; ${SCATTER}
void main(){ float cs=vUv.x*2.-1.; vec3 l=vec3(sqrt(1.-cs*cs),cs,0.); vec3 p=vec3(0.,RG+.01+vUv.y*(RT-RG-.02),0.); vec3 L=vec3(0.),F=vec3(0.);
  for(int j=0;j<64;j++){ float y=1.-2.*(float(j)+.5)/64.,a=float(j)*2.39996323,s=sqrt(1.-y*y); vec3 d=vec3(cos(a)*s,y,sin(a)*s);
    float g=hitSphere(p,d,RG),len=g>0.?g:hitSphere(p,d,RT),dt=len/20.; vec3 T=vec3(1.);
    for(int i=0;i<20;i++){ vec3 q=p+d*(float(i)+.3)*dt; vec3 a3,e; float m; airAt(length(q)-RG,uAir,a3,m,e); vec3 sc=a3+m; vec3 st=exp(-e*dt); vec3 k=(1.-st)/max(e,vec3(1e-7));
      F+=T*sc*k/64.; L+=T*sc*transTo(q,l)/(4.*PI)*k/64.; T*=st; }
    if(g>0.){ vec3 q=p+d*g; vec3 n=q/length(q); L+=T*transTo(q+n*.01,l)*max(dot(n,l),0.)*.08/PI/64.; } }
  o=vec4(L/(1.-F),1.); }`;

const VIEW = /* glsl */ `
out vec4 o; ${SCATTER} uniform sampler2D uMulti;
vec3 multi(vec3 p,vec3 l){ float r=length(p); return textureLod(uMulti,vec2(dot(p/r,l)*.5+.5,(r-RG)/(RT-RG)),0.).rgb; }
uniform vec3 uSunRaw,uMoonRaw;
void main(){ vec3 d=skyDir(vUv); vec3 p=vec3(0.,RG+.06,0.); float g=hitSphere(p,d,RG),len=g>0.?g:hitSphere(p,d,RT); vec3 T=vec3(1.),L=vec3(0.);
  float cs=dot(d,uSunDir),cm=dot(d,uMoonDir); float prev=0.;
  for(int i=0;i<30;i++){ float f=(float(i)+1.)/30.; float t=len*f*f,dt=t-prev; vec3 q=p+d*(prev+.3*dt); prev=t; vec3 a,e; float m; airAt(length(q)-RG,uAir,a,m,e);
    vec3 st=exp(-e*dt),k=(1.-st)/max(e,vec3(1e-7));
    vec3 s=uSunRaw*(transTo(q,uSunDir)*(a*phaseRay(cs)+m*phaseMie(cs))+multi(q,uSunDir)*(a+m));
    s+=uMoonRaw*(transTo(q,uMoonDir)*(a*phaseRay(cm)+m*phaseMie(cm))+multi(q,uMoonDir)*(a+m));
    L+=T*s*k; T*=st; }
  o=vec4(L+vec3(.0011,.0015,.0028)*(.6+.4*(1.-abs(d.y))),1.); }`;

const PANO = /* glsl */ `
out vec4 o;
void main(){ vec3 d=panoDir(vUv); vec3 up=normalize(vec3(d.x,max(d.y,.004),d.z)); vec3 c=textureLod(uSkyLut,skyUv(up),0.).rgb;
  vec3 zen=textureLod(uSkyLut,skyUv(vec3(0.,1.,0.)),0.).rgb;
  vec3 land=vec3(.10,.115,.06)*(uKeyColor*max(uKeyDir.y,0.)*cloudMean()/PI+zen*2.);
  vec4 cl=cloudLayer(up); c=c*cl.a+cl.rgb; c=mix(c,land,smoothstep(.02,-.10,d.y)); o=vec4(c,1.); }`;

const IRRADIANCE = /* glsl */ `
out vec4 o;
void main(){ vec3 n=panoDir(vUv); vec3 a=abs(n.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.); vec3 x=normalize(cross(a,n)),y=cross(n,x); vec3 s=vec3(0.);
  for(int i=0;i<96;i++){ float u=(float(i)+.5)/96.,p=float(i)*2.39996323,r=sqrt(u); vec3 d=x*(cos(p)*r)+y*(sin(p)*r)+n*sqrt(1.-u); s+=textureLod(uPano,panoUv(d),3.).rgb; }
  o=vec4(s/96.*PI,1.); }`;

/** Optical depth from sea level to space, for the colour of direct light on the ground. */
function directTransmittance(up: number, haze: number, out: THREE.Color, height = 0.05): THREE.Color {
  const rg = 6360;
  const rt = 6460;
  const y0 = rg + height;
  const b = y0 * up;
  const length = -b + Math.sqrt(Math.max(0, b * b - y0 * y0 + rt * rt));
  if (up < 0 && b * b - y0 * y0 + rg * rg > 0) return out.setRGB(0, 0, 0);
  const steps = 48;
  let [r, g, bl] = [0, 0, 0];
  let prev = 0;
  for (let i = 1; i <= steps; i++) {
    const t = length * (i / steps) ** 2;
    const mid = (t + prev) / 2;
    const dt = t - prev;
    prev = t;
    const h = Math.max(0, Math.sqrt(y0 * y0 + mid * mid + 2 * y0 * mid * up) - rg);
    const ray = Math.exp(-h / 8);
    const mie = Math.exp(-h / 1.2) * 4.44e-3 * haze;
    const ozone = Math.max(0, 1 - Math.abs(h - 25) / 15);
    r += (5.802e-3 * ray + mie + 0.65e-3 * ozone) * dt;
    g += (13.558e-3 * ray + mie + 1.881e-3 * ozone) * dt;
    bl += (33.1e-3 * ray + mie + 0.085e-3 * ozone) * dt;
  }
  return out.setRGB(Math.exp(-r), Math.exp(-g), Math.exp(-bl));
}

/** The sky's colour, and the light that sun, moon and sky send to the ground. */
export class Atmosphere {
  private readonly trans = makeTarget(256, 64);
  private readonly multi = makeTarget(32, 32);
  private readonly view = makeTarget(256, 160, { wrapS: THREE.RepeatWrapping });
  readonly pano = makeTarget(512, 256, {
    wrapS: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  });
  private readonly irradiance = makeTarget(32, 16, { wrapS: THREE.RepeatWrapping });
  private readonly air = { value: 1 };
  private readonly transPass = new Pass('transmittance', TRANSMITTANCE, { uAir: this.air });
  private readonly multiPass = new Pass('multi-scatter', MULTI, { uAir: this.air, uTrans: { value: this.trans.texture } });
  private readonly viewPass = new Pass('sky view', VIEW, {
    uAir: this.air, uTrans: { value: this.trans.texture }, uMulti: { value: this.multi.texture },
    uSunRaw: { value: new THREE.Color() }, uMoonRaw: { value: new THREE.Color() },
  });
  private readonly panoPass = new Pass('panorama', CLOUD_LAYER + PANO, cloudUniforms);
  /** The light on the clouds, which sit above the thickest air and see the sun for longer. */
  readonly cloudSun = new THREE.Color();
  readonly cloudDir = new THREE.Vector3(0, 1, 0);
  private readonly irradiancePass = new Pass('irradiance', IRRADIANCE);
  private builtHaze = -1;

  constructor() {
    G.uSkyLut.value = this.view.texture;
    G.uPano.value = this.pano.texture;
    G.uIrradiance.value = this.irradiance.texture;
  }

  /** Points the lights. Runs without a graphics card, before any drawing. */
  aim(sky: Heavens): void {
    G.uSunDir.value.set(...sky.sun);
    G.uMoonDir.value.set(...sky.moon);
    G.uNight.value = sky.night;
    const haze = G.uHaze.value;
    const sun = directTransmittance(sky.sun[1], haze, G.uSunColor.value).multiply(SUN);
    // The low sun loses a little of its red, as an eye that has got used to it would see it.
    const pale = 0.22 * smoothstep(0.35, 0.02, sky.sun[1]);
    const grey = sun.r * 0.3 + sun.g * 0.5 + sun.b * 0.2;
    sun.lerp(new THREE.Color(grey, grey, grey), pale);
    sun.multiplyScalar(smoothstep(-0.012, 0.03, sky.sun[1]));
    const moon = directTransmittance(sky.moon[1], haze, G.uMoonColor.value).multiply(MOON);
    moon.multiplyScalar((0.15 + 0.85 * sky.moonLit) * smoothstep(0, 0.08, sky.moon[1]));
    // One light casts shadows at a time. Each has faded to nothing before they swap.
    const bySun = sky.sun[1] > -0.035;
    G.uKeyDir.value.copy(bySun ? G.uSunDir.value : G.uMoonDir.value);
    if (G.uKeyDir.value.y < 0.02) {
      G.uKeyDir.value.y = 0.02;
      G.uKeyDir.value.normalize();
    }
    G.uKeyColor.value.copy(bySun ? sun : moon);
    if (!bySun) G.uKeyColor.value.multiplyScalar(smoothstep(-0.035, -0.12, sky.sun[1]));
    const high = sky.sun[1] > -0.03;
    this.cloudDir.copy(high ? G.uSunDir.value : G.uMoonDir.value);
    directTransmittance(this.cloudDir.y, haze, this.cloudSun, 1.6).multiply(high ? SUN : MOON);
    if (high) this.cloudSun.multiplyScalar(smoothstep(-0.03, -0.012, sky.sun[1]));
    else this.cloudSun.multiplyScalar((0.15 + 0.85 * sky.moonLit) * smoothstep(-0.03, -0.1, sky.sun[1]) * smoothstep(-0.02, 0.06, sky.moon[1]));
    this.viewPass.material.uniforms.uSunRaw!.value.copy(SUN);
    this.viewPass.material.uniforms.uMoonRaw!.value.copy(MOON).multiplyScalar(0.15 + 0.85 * sky.moonLit);
  }

  /** `clouds` paints the clouds, once the clear sky behind them is known. */
  render(renderer: THREE.WebGLRenderer, clouds: () => void): void {
    if (Math.abs(this.builtHaze - G.uHaze.value) > 0.02) {
      this.builtHaze = this.air.value = G.uHaze.value;
      this.transPass.render(renderer, this.trans);
      this.multiPass.render(renderer, this.multi);
    }
    this.viewPass.render(renderer, this.view);
    clouds();
    this.panoPass.render(renderer, this.pano);
    this.irradiancePass.render(renderer, this.irradiance);
  }
}
