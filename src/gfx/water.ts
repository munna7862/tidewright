import * as THREE from 'three';
import { BANDS, CHOP, makeWaves, surfHeight, tideShift, waveHeight, WAVES_PER_BAND, type WaveSet } from '../game/waves.ts';
import { HALF, TARN } from '../world/layout.ts';
import type { Ground, River } from '../world/terrain.ts';
import { makeFalls } from './falls.ts';
import { RIBBON, tarnReach } from '../world/waterways.ts';
import { G, makeMaterial } from './globals.ts';
import { makeTarget, Pass } from './pass.ts';

/** Adds one band of waves into three pictures: movement, slope and foam. */
const BAND = /* glsl */ `
layout(location=0) out vec4 oMove; layout(location=1) out vec4 oSlope;
uniform vec4 uWaves[${WAVES_PER_BAND}]; uniform float uTile; uniform sampler2D uBefore; uniform float uKeep;
void main(){ vec2 p=vUv*uTile; vec3 m=vec3(0.); vec2 s=vec2(0.); float jx=0.,jz=0.,jxz=0.;
  for(int i=0;i<${WAVES_PER_BAND};i++){ vec4 w=uWaves[i]; float k=length(w.xy); vec2 d=w.xy/k; float a=dot(w.xy,p)-sqrt(9.81*k)*uTime+w.w; float c=cos(a)*w.z,q=sin(a)*w.z;
    m.y+=c; m.xz-=d*q*${CHOP.toFixed(2)}; s-=w.xy*q; float f=c*k*${CHOP.toFixed(2)}; jx+=d.x*d.x*f; jz+=d.y*d.y*f; jxz+=d.x*d.y*f; }
  /* Where the surface folds over itself, it breaks. */
  float fold=(1.-jx)*(1.-jz)-jxz*jxz; float foam=smoothstep(.78,.18,fold); foam=max(foam,texelFetch(uBefore,ivec2(gl_FragCoord.xy),0).a*uKeep);
  oMove=vec4(m,foam); oSlope=vec4(s,fold,foam); }`;

const COPY = `out vec4 o; uniform sampler2D uScene,uDepth;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); o=vec4(texelFetch(uScene,p,0).rgb,1.); gl_FragDepth=texelFetch(uDepth,p,0).r; }`;

/** Waves that turn to face the beach, rise, break and run up the sand. */
export const SURF = /* glsl */ `
/* Distance to the shore as the tide has moved it. */
float coastAt(vec2 p){ vec2 n=vec2(textureSize(uCoastMap,0)); float d=textureLod(uCoastMap,((p+HALFW)/WORLD*(n-1.)+.5)/n,0.).r; if(d>110.) return d; float slope=length(textureLod(uNormalMap,groundUv(p),3.).rg); return d+clamp(uSeaLevel/max(slope,.045),-20.,20.)*smoothstep(110.,60.,d); }
/* x: height, y: foam. d is the distance to the shore; it is below zero on the sand. */
vec2 surfAt(vec2 p,float d){ if(d>75.||d<-14.) return vec2(0.); float vary=vfbm(p*.011+vec2(uTime*.006,0.)); float ph=d/13.5+uTime*.155+vary*2.6; float n=floor(ph),f=fract(ph);
  float set=.35+.85*hash11(n*1.7+3.)*(.5+vary); float rise=smoothstep(60.,14.,d)*smoothstep(-12.,1.5,d); float crest=exp(-pow((f-.5)*5.2,2.)); float back=smoothstep(.5,1.,f)*smoothstep(1.,.8,f);
  float force=set*rise*(.55+.75*uWind.z); float h=force*(.50*crest-.10*pow(sin(PI*f),2.));
  float broken=smoothstep(24.,9.,d+vary*8.); float foam=broken*(smoothstep(.35,.95,crest)+.55*smoothstep(.5,.62,f)*smoothstep(1.,.62,f)); return vec2(h,foam*set*smoothstep(-13.,-3.,d)); }
`;

const WATER_COMMON = /* glsl */ `
/* No water inside the boats. */
bool inHull(vec2 p){ for(int i=0;i<6;i++){ vec2 q=p-uHulls[i].xy; vec2 h=vec2(q.x*uHulls[i].z+q.y*uHulls[i].w,q.y*uHulls[i].z-q.x*uHulls[i].w)/uHullSize[i]; if(abs(h.x)<.99&&abs(h.y)<(h.x>0.?1.-pow(h.x,2.3):1.-.3*pow(-h.x,2.4))) return true; } return false; }
uniform sampler2D uScene,uSceneDepth; uniform vec2 uNearFar; uniform mat4 uViewProj,uInvViewProj; uniform float uMirrorSteps;
float eyeZ(float d){ return uNearFar.x*uNearFar.y/(uNearFar.y-d*(uNearFar.y-uNearFar.x)); }
vec3 worldFrom(vec2 uv,float d){ vec4 q=uInvViewProj*vec4(vec3(uv,d)*2.-1.,1.); return q.xyz/q.w; }
/* Looks for the land and trees that a mirror ray would hit, on the picture drawn so far. */
vec4 mirror(vec3 p,vec3 r,float jit){ if(uMirrorSteps<1.) return vec4(0.); float t=.6+jit*.6; float prev=0.;
  for(int i=0;i<40;i++){ if(float(i)>=uMirrorSteps) break; vec3 q=p+r*t; vec4 c=uViewProj*vec4(q,1.); if(c.w<=0.) break; vec3 s=c.xyz/c.w*.5+.5; if(s.x<0.||s.x>1.||s.y<0.||s.y>1.) break;
    float z=eyeZ(textureLod(uSceneDepth,s.xy,0.).r),gap=c.w-z; if(gap>0.&&gap<max(1.2,(t-prev)*2.2)){
      float a=prev,b=t; for(int k=0;k<5;k++){ float m=(a+b)*.5; vec4 e=uViewProj*vec4(p+r*m,1.); vec2 u=e.xy/e.w*.5+.5; if(e.w>eyeZ(textureLod(uSceneDepth,u,0.).r)) b=m; else a=m; s.xy=u; }
      vec2 e=abs(s.xy-.5)*2.; float fade=smoothstep(1.,.70,max(e.x,e.y)); return vec4(textureLod(uScene,s.xy,0.).rgb,fade); }
    prev=t; t*=1.32; t+=.25; }
  return vec4(0.); }
/* n: surface normal, rough: how ruffled, foam: white water, tone: how much silt. */
vec3 waterColour(vec3 p,vec3 n,float rough,float foam,float crest,float silt){
  vec2 uv=gl_FragCoord.xy/uResolution; vec3 v=normalize(uCamPos-p); float dist=distance(p,uCamPos); float nv=max(dot(n,v),.02); float z=eyeZ(gl_FragCoord.z);
  float raw=textureLod(uSceneDepth,uv,0.).r; float gap0=eyeZ(raw)-z; vec2 bend=n.xz*min(1.,gap0*.35)*.09/(1.+dist*.035)*vec2(1.,-1.); vec2 ruv=clamp(uv+bend,vec2(.002),vec2(.998)); float rd=textureLod(uSceneDepth,ruv,0.).r;
  if(eyeZ(rd)<z){ ruv=uv; rd=raw; } vec3 bed=worldFrom(ruv,rd); float thick=min(distance(bed,p),200.); vec3 under=textureLod(uScene,ruv,0.).rgb;
  vec3 sigma=mix(vec3(.42,.088,.070),vec3(.34,.30,.44),clamp(silt*4.,0.,1.)); vec3 T=exp(-thick*sigma*1.15); float sh=keyShade(p,vec3(0.,1.,0.),gl_FragCoord.xy); vec3 sky=skyLight(vec3(0.,1.,0.));
  vec3 hue=mix(vec3(.0050,.0205,.0265),vec3(.0065,.0085,.0045),clamp(silt*4.,0.,1.)); vec3 glow=hue*(uKeyColor*sh*max(uKeyDir.y,.06)+sky*1.1); glow+=vec3(.010,.085,.066)*(1.-clamp(silt*4.,0.,1.))*uKeyColor*sh*pow(max(dot(-v,normalize(uKeyDir+n*.35)),0.),3.)*clamp(crest,0.,1.4)*.42;
  vec3 body=under*T+glow*(1.-T);
  vec3 r=reflect(-v,n); r.y=abs(r.y)+.004; r=normalize(r); vec3 up=skyMirror(r,clamp(rough*1.3,0.,1.)); vec4 land=mirror(p,r,ign(gl_FragCoord.xy)); up=mix(up,land.rgb,land.a*(1.-smoothstep(.2,.5,rough)*.6));
  float F=.02+.98*pow(clamp(1.-nv,0.,1.),5.)/(1.+rough*4.5); vec3 c=mix(body,up,F);
  vec3 h=normalize(v+uKeyDir); float a=max(rough*rough,.0022); float nl=max(dot(n,uKeyDir),0.); c+=uKeyColor*sh*min(ggx(max(dot(n,h),0.),a)*smith(nv,max(nl,.02),a)*(.02+.98*pow(clamp(1.-dot(v,h),0.,1.),5.))*nl,40.);
  vec3 white=vec3(.86,.90,.92)*(uKeyColor*sh*max(uKeyDir.y*.8+.2*nl,0.)+sky)/PI; c=mix(c,white,foam); 
  /* The edge of the water thins out to nothing. */
  return mix(textureLod(uScene,uv,0.).rgb,c,smoothstep(.0,.05,gap0)); }
float lace(vec2 p,float amount){ if(amount<=.003) return 0.; vec2 q=p+.35*vec2(vnoise(p*1.3+uTime*.12),vnoise(p*1.3+9.-uTime*.1)); float a=vnoise(q*2.1),b=vnoise(q*5.3+3.),c=vnoise(q*12.7+7.); float web=1.-abs(a*2.-1.)*.75-abs(b*2.-1.)*.35; float t=web*.6+c*.45; return smoothstep(1.02-amount,1.32-amount*.75,t)*min(1.,amount*1.7); }
`;

const SEA_VERTEX = /* glsl */ `
uniform sampler2D uMove0,uMove1,uMove2; uniform vec3 uTiles; out vec3 vPos; out vec2 vFlat; out float vCrest; out vec2 vSurf; ${SURF}
void main(){ vec2 g=position.xy; float r=length(g); vec2 w=g+uCamPos.xz; float gap=max(position.z,.02); float depth=uSeaLevel-groundHeight(clamp(w,-HALFW,HALFW)); if(max(abs(w.x),abs(w.y))>HALFW) depth=60.;
  float calm=smoothstep(.0,5.5,depth); vec3 m=vec3(0.); float n=float(textureSize(uMove0,0).x);
  m+=textureLod(uMove0,w/uTiles.x,max(0.,log2(gap*n/uTiles.x))).xyz*smoothstep(-.2,9.,depth); m+=textureLod(uMove1,w/uTiles.y,max(0.,log2(gap*n/uTiles.y))).xyz*smoothstep(60.,20.,gap)*calm; if(gap<1.) m+=textureLod(uMove2,w/uTiles.z,max(0.,log2(gap*n/uTiles.z))).xyz*smoothstep(1.,.3,gap)*calm;
  float d=coastAt(clamp(w,-HALFW,HALFW)); vec2 s=max(abs(w.x),abs(w.y))>HALFW?vec2(0.):surfAt(w,d)*smoothstep(30.,8.,gap); vSurf=s; m.y+=s.x;
  vFlat=w; vCrest=m.y; vPos=vec3(w.x+m.x,uSeaLevel+m.y,w.y+m.z); gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.); }`;

const SEA_FRAGMENT = /* glsl */ `
in vec3 vPos; in vec2 vFlat; in float vCrest; in vec2 vSurf; layout(location=0) out vec4 o;
uniform sampler2D uSlope0,uSlope1,uSlope2; uniform vec3 uTiles,uSteep; ${SURF} ${WATER_COMMON}
void main(){ vec2 hq=vPos.xz-uHull.xy,hull=vec2(hq.x*uHull.z+hq.y*uHull.w,hq.y*uHull.z-hq.x*uHull.w);
  if(inHull(vPos.xz)) discard;
  float dist=distance(vPos,uCamPos); vec2 w=vFlat; bool inside=max(abs(w.x),abs(w.y))<HALFW; float ground=inside?groundHeight(w):-40.; float depth=uSeaLevel-ground; float calm=smoothstep(.0,5.5,depth);
  vec4 a=texture(uSlope0,w/uTiles.x),b=texture(uSlope1,w/uTiles.y),c=texture(uSlope2,w/uTiles.z),c2=texture(uSlope2,mat2(.8,.6,-.6,.8)*w/(uTiles.z*2.7)+.3);
  float fb=smoothstep(2600.,500.,dist),fc=smoothstep(420.,30.,dist); vec2 s=a.xy*smoothstep(-.2,9.,depth)+b.xy*calm*fb+(c.xy+c2.xy*.6)*mix(.45,1.,calm)*fc;
  float d=coastAt(clamp(w,-HALFW,HALFW)); float foamy=0.; float steep=inside?smoothstep(.22,.5,length(textureLod(uNormalMap,groundUv(w),2.).rg)):0.; if(inside&&d<75.&&dist<900.){ float e=.8; vec2 h0=surfAt(w,d); float hx=surfAt(w+vec2(e,0.),coastAt(w+vec2(e,0.))).x,hz=surfAt(w+vec2(0.,e),coastAt(w+vec2(0.,e))).x; s+=vec2(hx-h0.x,hz-h0.x)/e; foamy=h0.y*(1.-steep); }
  /* Waves too small to see still blur the mirror. */
  vec3 lost=uSteep*vec3(0.,1.-fb,1.-fc); float rough=sqrt(.0035+dot(lost,lost)*.42); rough=clamp(rough,.05,.46);
  vec3 n=normalize(vec3(-s.x,1.,-s.y)); vec3 v=normalize(uCamPos-vPos); if(dot(n,v)<.03) n=normalize(n+v*(.05-dot(n,v)));
  /* Rain rings. */
  if(uRain>.01&&dist<60.){ vec2 q=w*2.2; vec2 i=floor(q),f=fract(q)-.5; vec3 h=hash32(i); float t=fract(uTime*(.8+h.z*.5)+h.x*7.); float rr=length(f-(h.xy-.5)*.4); float ring=sin((rr-t*.45)*42.)*exp(-pow((rr-t*.45)*11.,2.))*(1.-t); n=normalize(n+vec3(f.x,0.,f.y)/max(rr,.02)*ring*.35*uRain*step(h.z,uRain)); }
  float rocks=inside?smoothstep(7.,.0,d+2.5*vnoise(w*.35+uTime*.05))*steep*(.45+.55*sin(uTime*.8+vnoise(w*.06)*9.)):0.;
  float amount=foamy*1.05+(a.w*.35+b.w*.55)*calm*smoothstep(.35,.8,uWind.z)*1.1+rocks*.5*step(d,150.)+smoothstep(.35,.0,depth)*.28*step(-3.,d);
  float way=abs(uWake); hull.x-=uAstern-2.6; hull.y*=2.6/uAstern; if(way>.3&&hull.x<3.6&&hull.x>-42.&&abs(hull.y)<18.){ float aft=2.4-hull.x,arm=abs(hull.y)-(.12+min(aft,2.2)*.42+max(aft-2.2,0.)*.30); float wide=.22+aft*.035; float vee=exp(-arm*arm/(wide*wide))*exp(-aft*.075)*step(0.,aft); float churn=exp(-hull.y*hull.y/(.35+aft*.02))*exp(-max(aft-uAstern*2.+.6,0.)*.16)*step(uAstern*2.-.6,aft); amount+=(vee*.86+churn*.74)*smoothstep(.3,4.5,way); }
  float foam=dist<700.?lace(w,clamp(amount,0.,1.15)):clamp(amount,0.,1.)*.35;
  o=vec4(waterColour(vPos,n,rough,clamp(foam,0.,.95),vCrest*.9+.1,0.),1.); }`;

const FRESH_VERTEX = /* glsl */ `
in vec4 aFlow; out vec3 vPos; out vec3 vFlow; out vec2 vEdge;
void main(){ vFlow=aFlow.xyz; vEdge=uv; vPos=position;
  /* Towards the sea the level gives way to the tide, then to the bed. */
  if(aFlow.w>-900.){ float own=smoothstep(.05,1.4,vPos.y); vPos.y=mix(min(vPos.y,max(aFlow.w+.22,uSeaLevel-.04)),vPos.y,own); } gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.); }`;

/** Tarn and river. aFlow holds the current, its speed, and the bed near the sea. */
const FRESH_FRAGMENT = /* glsl */ `
in vec3 vPos; in vec3 vFlow; in vec2 vEdge; layout(location=0) out vec4 o; uniform sampler2D uSlope1,uSlope2; uniform vec3 uTiles; ${WATER_COMMON}
void main(){ if(inHull(vPos.xz)) discard; float dist=distance(vPos,uCamPos); float speed=vFlow.z; vec2 dir=vFlow.xy/max(length(vFlow.xy),1e-4); vec3 px=dFdx(vPos),py=dFdy(vPos);
  /* Ripples ride the current; two copies take turns so they never stretch. */
  float t=uTime*.45; vec2 s=vec2(0.); float white=0.; for(int k=0;k<2;k++){ float ph=fract(t+float(k)*.5); vec2 p=vPos.xz-dir*speed*(ph-.5)/.45+float(k)*17.3; float w=1.-abs(ph*2.-1.);
    s+=textureGrad(uSlope2,p/uTiles.z*1.3,px.xz/uTiles.z*1.3,py.xz/uTiles.z*1.3).xy*w*(.35+speed*.30)+textureGrad(uSlope2,p/uTiles.z*.45,px.xz/uTiles.z*.45,py.xz/uTiles.z*.45).xy*w*(.25+speed*.5); white+=w*(vnoise(p*vec2(1.7))*.6+vnoise(p*4.3)*.4); }
  float gust=speed<.05?.35+1.1*vfbm(vPos.xz*.018-uRun*.04)*uWind.z*1.6:1.; s*=gust; float fade=smoothstep(500.,60.,dist); vec3 n=normalize(vec3(-s.x*fade,1.,-s.y*fade)); float rough=mix(.13,.055,fade)+speed*.015;
  float rapid=smoothstep(1.9,4.,speed); float foam=smoothstep(.66-.22*rapid,.88-.18*rapid,white)*rapid; float rim=smoothstep(.75,1.,abs(vEdge.x*2.-1.))*step(.05,speed); foam=max(foam,rim*smoothstep(.55,.75,white)*.5);
  float bob=0.; o=vec4(waterColour(vPos,n,rough,foam*.9,.1+bob,speed<.05?.12:.22),1.); }`;

/** Where the long waves go: they come from the open sea in the south-west. */
const SWELL = -0.93;

/** All the water: the sea and its waves, the tarn and the river. */
export class Water {
  readonly scene = new THREE.Scene();
  waves: WaveSet;
  private readonly bands: { now: THREE.WebGLRenderTarget; before: THREE.WebGLRenderTarget; pass: Pass }[] = [];
  private readonly sea: THREE.ShaderMaterial;
  private readonly fresh: THREE.ShaderMaterial;
  private readonly copy = new Pass('copy scene', COPY, { uScene: { value: null }, uDepth: { value: null } }, {
    depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth,
  });
  private target!: THREE.WebGLRenderTarget;
  private wind = -1;
  private lastTime = -1;
  private readonly shared = {
    uScene: { value: null as THREE.Texture | null },
    uSceneDepth: { value: null as THREE.Texture | null },
    uNearFar: { value: new THREE.Vector2() },
    uViewProj: { value: new THREE.Matrix4() },
    uInvViewProj: { value: new THREE.Matrix4() },
    uMirrorSteps: { value: 24 },
    uTiles: { value: new THREE.Vector3(...BANDS.map((b) => b.tile)) },
    uSteep: { value: new THREE.Vector3() },
  };

  constructor(ground: Ground, mirrorSteps: number, seaDetail: number) {
    this.shared.uMirrorSteps.value = mirrorSteps;
    const { size, distance } = ground.terrain.coast;
    const coast = new THREE.DataTexture(distance, size, size, THREE.RedFormat, THREE.FloatType);
    coast.minFilter = coast.magFilter = THREE.LinearFilter;
    coast.needsUpdate = true;
    G.uCoastMap.value = coast;
    this.waves = makeWaves(6, SWELL);
    const slots: Record<string, { value: THREE.Texture }> = {};
    BANDS.forEach((band, i) => {
      const make = (): THREE.WebGLRenderTarget => makeTarget(256, 256, {
        count: 2, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
        generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8,
      });
      const pass = new Pass(`waves ${i}`, BAND, {
        uWaves: { value: new Float32Array(WAVES_PER_BAND * 4) }, uTile: { value: band.tile },
        uBefore: { value: null }, uKeep: { value: 0 },
      });
      const b = { now: make(), before: make(), pass };
      this.bands.push(b);
      slots[`uMove${i}`] = { value: b.now.textures[0]! };
      slots[`uSlope${i}`] = { value: b.now.textures[1]! };
    });
    this.sea = makeMaterial({
      name: 'sea', vertex: SEA_VERTEX, fragment: SEA_FRAGMENT, uniforms: { ...this.shared, ...slots },
    });
    this.fresh = makeMaterial({
      name: 'fresh water', vertex: FRESH_VERTEX, fragment: FRESH_FRAGMENT, uniforms: { ...this.shared, ...slots },
      params: { side: THREE.DoubleSide },
    });
    const sea = new THREE.Mesh(seaGeometry(seaDetail), this.sea);
    sea.frustumCulled = false;
    this.scene.add(sea, new THREE.Mesh(tarnGeometry(ground), this.fresh), ...[ground.terrain.river, ...ground.terrain.streams].map((line) => new THREE.Mesh(riverGeometry(ground, line), this.fresh)));
    this.scene.add(makeFalls(ground.terrain.streams.flatMap((s) => s.falls), this.shared));
  }

  /** Adds still water that is made elsewhere, like the lock's. */
  addSheet(g: THREE.BufferGeometry): void {
    const m = new THREE.Mesh(g, this.fresh);
    m.frustumCulled = false;
    this.scene.add(m);
  }

  resize(width: number, height: number): void {
    this.target?.dispose();
    this.target = makeTarget(width, height, {
      depthBuffer: true, depthTexture: new THREE.DepthTexture(width, height, THREE.UnsignedIntType),
    });
  }

  /** Height of the sea at a spot, waves included, calmer in the shallows as it is drawn. */
  heightAt(ground: Ground, x: number, z: number, time: number): number {
    const inside = Math.max(Math.abs(x), Math.abs(z)) < HALF;
    const depth = inside ? G.uSeaLevel.value - ground.height(x, z) : 60;
    const t = Math.min(1, Math.max(0, (depth + 0.2) / 9.2));
    const swell = waveHeight(this.waves, x, z, time) * t * t * (3 - 2 * t);
    return G.uSeaLevel.value + swell + (inside ? surfHeight(x, z, this.shoreAt(ground, x, z), time, G.uWind.value.z) : 0);
  }

  /** Metres to the waterline as the tide has moved it: `coastAt` in the shaders. */
  private shoreAt(ground: Ground, x: number, z: number): number {
    const { size, distance } = ground.terrain.coast;
    const at = (v: number): number => Math.round(((v + HALF) / (HALF * 2)) * (size - 1));
    const d = distance[at(z) * size + at(x)]!;
    if (d > 110) return d;
    const fade = Math.min(1, Math.max(0, (110 - d) / 50));
    return d + tideShift(G.uSeaLevel.value, ground.slope(x, z, 6)) * fade * fade * (3 - 2 * fade);
  }

  private animate(renderer: THREE.WebGLRenderer): void {
    // The swell keeps its direction and only grows or sinks, so no wave ever jumps.
    const wind = 2.5 + G.uWind.value.z * 11;
    if (Math.abs(wind - this.wind) > 0.08) {
      this.wind = wind;
      this.waves = makeWaves(wind, SWELL);
      this.bands.forEach((b, i) =>
        b.pass.set('uWaves', this.waves.data.subarray(i * WAVES_PER_BAND * 4, (i + 1) * WAVES_PER_BAND * 4)));
      this.shared.uSteep.value.set(...this.waves.steepness);
    }
    const dt = G.uTime.value - this.lastTime;
    this.lastTime = G.uTime.value;
    this.bands.forEach((b, i) => {
      [b.now, b.before] = [b.before, b.now];
      b.pass.set('uBefore', b.before.textures[0]).set('uKeep', dt > 0 && dt < 0.5 ? Math.exp(-dt * 0.7) : 0);
      b.pass.render(renderer, b.now);
      for (const m of [this.sea, this.fresh]) {
        m.uniforms[`uMove${i}`]!.value = b.now.textures[0];
        m.uniforms[`uSlope${i}`]!.value = b.now.textures[1];
      }
    });
  }

  /** Draws the water over a finished picture of everything else. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.WebGLRenderTarget, camera: THREE.PerspectiveCamera): THREE.WebGLRenderTarget {
    this.animate(renderer);
    const s = this.shared;
    s.uScene.value = scene.texture;
    s.uSceneDepth.value = scene.depthTexture;
    s.uNearFar.value.set(camera.near, camera.far);
    s.uViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    s.uInvViewProj.value.copy(s.uViewProj.value).invert();
    this.copy.set('uScene', scene.texture).set('uDepth', scene.depthTexture).render(renderer, this.target);
    renderer.render(this.scene, camera);
    return this.target;
  }
}

/** A disc around the eye: fine close by, wide at the horizon. z holds the spacing. */
function seaGeometry(detail: number): THREE.BufferGeometry {
  const spokes = Math.round(192 * detail);
  const at: number[] = [0, 0, 0.1];
  const index: number[] = [];
  const grow = 1 + (Math.PI * 2) / spokes;
  let rings = 0;
  for (let r = 0.5; r < 13000; ) {
    const gap = Math.max(0.16, r * (grow - 1));
    for (let i = 0; i < spokes; i++) {
      const a = ((i + (rings % 2) * 0.5) / spokes) * Math.PI * 2;
      at.push(Math.cos(a) * r, Math.sin(a) * r, gap);
    }
    rings++;
    r += gap;
  }
  for (let i = 0; i < spokes; i++) index.push(0, 1 + ((i + 1) % spokes), 1 + i);
  for (let j = 0; j < rings - 1; j++) {
    for (let i = 0; i < spokes; i++) {
      const n = (i + 1) % spokes;
      const a = 1 + j * spokes + i;
      const b = 1 + j * spokes + n;
      const c = 1 + (j + 1) * spokes + i;
      const d = 1 + (j + 1) * spokes + n;
      if (j % 2 === 0) index.push(a, b, c, b, d, c);
      else index.push(a, b, d, a, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  return g;
}

function tarnGeometry(ground: Ground): THREE.BufferGeometry {
  const at: number[] = [TARN.x, TARN.level, TARN.z];
  const index: number[] = [];
  const n = 96;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = tarnReach(ground, Math.cos(a), Math.sin(a));
    at.push(TARN.x + Math.cos(a) * r, TARN.level, TARN.z + Math.sin(a) * r);
    index.push(0, 1 + ((i + 1) % n), 1 + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((n + 1) * 2).fill(0.5), 2));
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(new Float32Array((n + 1) * 4), 4));
  g.setIndex(index);
  return g;
}

/** A ribbon along a river or a stream. It breaks off where the water falls. */
function riverGeometry(ground: Ground, line: River): THREE.BufferGeometry {
  const { points, levels, widths } = line;
  const at: number[] = [];
  const uv: number[] = [];
  const flow: number[] = [];
  const index: number[] = [];
  const across = 6;
  let rows = 0;
  /** Metres since the last fall. */
  let since = 1e3;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, z] = points[i]!;
    if (!widths && Math.hypot(x - TARN.x, z - TARN.z) < TARN.radius - 5) continue;
    // A stream that ends in the tarn stops where the tarn begins.
    if (widths && levels[i]! <= TARN.level + 0.03 && Math.hypot(x - TARN.x, z - TARN.z) < TARN.radius + 16) break;
    const edge = levels[i]! - levels[i + 1]! > 3;
    const foot = levels[i - 1]! - levels[i]! > 3;
    if (foot) since = 0;
    since += Math.hypot(x - points[i - 1]![0], z - points[i - 1]![1]);
    const bed = levels[i]! < 1.5 ? ground.height(x, z) : -1000;
    const [px, pz] = points[i - 1]!;
    const [qx, qz] = points[i + 1]!;
    const len = Math.hypot(qx - px, qz - pz);
    const dx = (qx - px) / len;
    const dz = (qz - pz) / len;
    const fall = edge || foot ? 0.1 : Math.max(0, levels[i - 1]! - levels[i + 1]!) / len;
    const speed = 0.7 + 4.2 * Math.sqrt(fall) + (widths ? 3.4 * Math.exp(-since / 3.2) : 0);
    const wide = widths ? widths[i]! : RIBBON;
    for (let k = 0; k <= across; k++) {
      const side = (k / across - 0.5) * 2 * wide;
      at.push(x - dz * side, levels[i]!, z + dx * side);
      uv.push(k / across, i);
      const slack = 1 - 0.6 * Math.abs(k / across - 0.5) * 2;
      flow.push(dx * speed * slack, dz * speed * slack, speed * slack, bed);
    }
    if (rows > 0 && !foot) {
      const a = (rows - 1) * (across + 1);
      const b = rows * (across + 1);
      for (let k = 0; k < across; k++) index.push(a + k, a + k + 1, b + k, b + k, a + k + 1, b + k + 1);
    }
    rows++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 4));
  g.setIndex(index);
  return g;
}
