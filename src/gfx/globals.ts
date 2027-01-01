import * as THREE from 'three';
import { AIR } from './glsl/sky.ts';
import { NOISE } from './glsl/noise.ts';
import { HOUSE } from '../game/homes.ts';
import { HALF, WORLD_SIZE } from '../world/layout.ts';

/** How many lanterns and torches light the picture at once. */
export const LIGHTS = 8;

const u = <T>(value: T): { value: T } => ({ value });

/**
 * Uniforms that every material shares. Each material holds the same objects, so
 * setting a value here once a frame reaches all of them.
 */
export const G = {
  uTime: u(0),
  uCamPos: u(new THREE.Vector3()),
  uResolution: u(new THREE.Vector2(1, 1)),
  /** The light that casts shadows: the sun by day, the moon by night. */
  uKeyDir: u(new THREE.Vector3(0, 1, 0)),
  uKeyColor: u(new THREE.Color()),
  uSunDir: u(new THREE.Vector3(0, 1, 0)),
  uSunColor: u(new THREE.Color()),
  uMoonDir: u(new THREE.Vector3(0, 1, 0)),
  uMoonColor: u(new THREE.Color()),
  /** 0 by day, 1 when it is fully dark. */
  uNight: u(0),
  /** How thick the haze is; 1 is clear air. */
  uHaze: u(1),
  /** Fog: light lost a metre, the height it fills, how it thins above, and how much it follows the land. */
  uMist: u(new THREE.Vector4(0, 0, 24, 0)),
  /** Direction x and z, and strength 0 to 1. */
  uWind: u(new THREE.Vector4(0.6, -0.8, 0.4, 0)),
  /** How far gusts have travelled over the land, metres. */
  uRun: u(new THREE.Vector2()),
  /** Cloud: cover, tallness, solidity, and thin ice clouds. */
  uCloud: u(new THREE.Vector4(0.4, 0.45, 1, 0.3)),
  /** How far the clouds have drifted, kilometres. */
  uCloudMove: u(new THREE.Vector2()),
  /** Lightning: direction x and z, unused, strength. */
  uFlash: u(new THREE.Vector4(1, 0, 0, 0)),
  /** 0 dry, 1 soaked. */
  uWet: u(0),
  uRain: u(0),
  /** The boat: where she floats, and the way she points as a direction; then her speed. */
  /** Where up to six boats float and which way they point, and half their length and width. The wake belongs to `uHull`. */
  uHull: u(new THREE.Vector4(0, 1e6, 1, 0)),
  uHulls: u(Array.from({ length: 6 }, () => new THREE.Vector4(0, 1e6, 1, 0))),
  uHullSize: u(Array.from({ length: 6 }, () => new THREE.Vector2(1, 1))),
  uAstern: u(2.6),
  uWake: u(0),
  uSeaLevel: u(0),
  /** The nearest houses: where, and the cosine and sine of their turn. Nothing grows under them. */
  uHomes: u([0, 1, 2, 3, 4, 5].map(() => new THREE.Vector4(1e6, 1e6, 1, 0))),
  /** The nearest house with a roof, which keeps the rain out. */
  uRoof: u(new THREE.Vector4(1e6, 1e6, 1, 0)),
  /** The room with the fire that lamp 3 stands for: its place and turn, and the height of its floor. */
  uRoom: u(new THREE.Vector4(1e6, 1e6, 1, 0)), uRoomFloor: u(0),
  /** Half its length and width, and 1 if it is a house of somebody's own drawing. */
  uRoomSize: u(new THREE.Vector3(1, 1, 0)),
  /** Houses of your own, seen from above: red where a floor lies, green where it is dry. And the middle of that picture. */
  uPlan: u<THREE.Texture | null>(null), uPlanAt: u(new THREE.Vector2()),
  uSkyLut: u<THREE.Texture | null>(null),
  uPano: u<THREE.Texture | null>(null),
  uIrradiance: u<THREE.Texture | null>(null),
  uHeightMap: u<THREE.Texture | null>(null),
  uNormalMap: u<THREE.Texture | null>(null),
  uMaskMap: u<THREE.Texture | null>(null),
  uCoastMap: u<THREE.Texture | null>(null),
  uGroundShadow: u<THREE.Texture | null>(null),
  uCloudShadow: u<THREE.Texture | null>(null),
  uCloudShadowRect: u(new THREE.Vector4(0, 0, 1, 0)),
  uCsm0: u<THREE.Texture | null>(null),
  uCsm1: u<THREE.Texture | null>(null),
  uCsm2: u<THREE.Texture | null>(null),
  uCsmMatrix: u([new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()]),
  uCsmTexel: u(new THREE.Vector3(1, 1, 1)),
  uCsmSize: u(2048),
  /** Small warm lights: position and reach, then colour. */
  uLampPos: u([0, 1, 2, 3].map(() => new THREE.Vector4(0, -999, 0, 0.001))),
  uLampColor: u([0, 1, 2, 3].map(() => new THREE.Color(0, 0, 0))),
  /** Lanterns and torches: how many there are, where with their reach, their colour, and the room that each one stays in: its middle and turn, then half its width and depth, floor and ceiling. A width of 0 is out of doors. */
  uLights: u(0),
  uLightPos: u(Array.from({ length: LIGHTS }, () => new THREE.Vector4(0, -999, 0, 0.001))),
  uLightColor: u(Array.from({ length: LIGHTS }, () => new THREE.Color(0, 0, 0))),
  uLightAt: u(Array.from({ length: LIGHTS }, () => new THREE.Vector4(0, 0, 1, 0))),
  uLightBox: u(Array.from({ length: LIGHTS }, () => new THREE.Vector4())),
};

/** Declarations and shared lighting. Every surface in the game goes through `shade`. */
export const PRELUDE = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow; precision highp sampler2DArray; precision highp sampler3D;
#define WORLD ${WORLD_SIZE.toFixed(1)}
#define HALFW ${HALF.toFixed(1)}
uniform float uTime,uNight,uHaze,uWet,uRain,uSeaLevel,uCsmSize,uWake,uAstern;
uniform vec3 uCamPos,uKeyDir,uKeyColor,uSunDir,uSunColor,uMoonDir,uMoonColor,uCsmTexel;
uniform vec4 uMist,uWind,uCloudShadowRect,uCloud,uFlash,uHull,uHulls[6];
uniform vec2 uHullSize[6];
uniform vec2 uResolution,uRun,uCloudMove;
uniform sampler2D uSkyLut,uPano,uIrradiance,uHeightMap,uNormalMap,uMaskMap,uCoastMap,uGroundShadow,uCloudShadow;
uniform sampler2DShadow uCsm0,uCsm1,uCsm2;
uniform mat4 uCsmMatrix[3];
uniform vec4 uHomes[6],uRoof,uRoom; uniform float uRoomFloor; uniform vec3 uRoomSize; uniform sampler2D uPlan; uniform vec2 uPlanAt;
uniform vec4 uLampPos[4]; uniform vec3 uLampColor[4];
uniform int uLights; uniform vec4 uLightPos[${LIGHTS}],uLightAt[${LIGHTS}],uLightBox[${LIGHTS}]; uniform vec3 uLightColor[${LIGHTS}];
${AIR}
${NOISE}
/* Texture coordinates of a ground texture: sample centres sit on the world's edges. */
vec2 groundUv(vec2 xz){ vec2 n=vec2(textureSize(uHeightMap,0)); return ((xz+HALFW)/WORLD*(n-1.)+.5)/n; }
float groundHeight(vec2 xz){ return textureLod(uHeightMap,groundUv(xz),0.).r; }
vec3 groundNormal(vec2 xz){ vec2 g=textureLod(uNormalMap,groundUv(xz),0.).rg; return normalize(vec3(-g.x,1.,-g.y)); }
/* Whether a spot lies under a house, give or take a margin. */
bool under(vec2 p,vec4 h,float m){ vec2 d=p-h.xy; return abs(d.x*h.z-d.y*h.w)<${HOUSE.w.toFixed(2)}+m&&abs(d.x*h.w+d.y*h.z)<${HOUSE.d.toFixed(2)}+m; }
vec2 planned(vec2 p){ vec2 q=(p-uPlanAt)/96.+.5; return q.x<0.||q.y<0.||q.x>1.||q.y>1.?vec2(0.):textureLod(uPlan,q,0.).rg; }
bool built(vec2 p){ if(planned(p).r>.5) return true; for(int i=0;i<6;i++) if(under(p,uHomes[i],.08)) return true; return false; }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
/* Wind as a slow swell of gusts that travels across the land: x and z push, and strength. */
vec3 windAt(vec2 p){ vec2 d=uWind.xy;
  float g=vnoise(p*.021-uRun*.021)*.65+vnoise(p*.083-uRun*.10)*.35;
  float s=uWind.z*(.25+1.5*g*g); return vec3(d*s,s); }
`;

export const LIGHTING = /* glsl */ `
vec3 skyLight(vec3 n){ return textureLod(uIrradiance,panoUv(n),0.).rgb+uFlash.w*vec3(.75,.82,1.)*(.8+.6*dot(n,vec3(uFlash.x*.8,.6,uFlash.y*.8))); }
vec3 skyMirror(vec3 d,float rough){ return textureLod(uPano,panoUv(d),rough*6.).rgb; }
/* Light blocked by the hills. The table holds how high the hill's shadow reaches here. */
float groundShade(vec3 p){ vec2 s=textureLod(uGroundShadow,(p.xz+HALFW)/WORLD,0.).rg; return smoothstep(-s.y,s.y,p.y-s.x); }
float cloudShade(vec3 p){ vec2 q=(p.xz-uKeyDir.xz/max(uKeyDir.y,.08)*p.y-uCloudShadowRect.xy)*uCloudShadowRect.z+.5; return textureLod(uCloudShadow,q,0.).r; }
float tapShadow(sampler2DShadow m,vec3 c,float spread,float phi){ float s=0.; float px=spread/uCsmSize;
  for(int i=0;i<7;i++){ float r=sqrt((float(i)+.5)/7.),a=float(i)*2.39996323+phi; s+=texture(m,vec3(c.xy+vec2(cos(a),sin(a))*r*px,c.z)); } return s/7.; }
float objectShade(vec3 p,vec3 n,vec2 frag){
  float phi=ign(frag)*6.2831853; float tilt=1.-clamp(dot(n,uKeyDir),0.,1.);
  for(int i=0;i<3;i++){ float t=i==0?uCsmTexel.x:i==1?uCsmTexel.y:uCsmTexel.z;
    vec3 c=(uCsmMatrix[i]*vec4(p+n*t*(1.+2.5*tilt)+uKeyDir*t*.8,1.)).xyz*.5+.5;
    vec2 e=abs(c.xy-.5); float edge=max(e.x,e.y);
    if(edge<.49&&c.z<1.&&c.z>0.){ float s=i==0?tapShadow(uCsm0,c,2.4,phi):i==1?tapShadow(uCsm1,c,1.9,phi):tapShadow(uCsm2,c,1.5,phi);
      return i==2?mix(s,1.,smoothstep(.40,.49,edge)):s; } }
  return 1.; }
float keyShade(vec3 p,vec3 n,vec2 frag){ float g=groundShade(p+n*.4)*cloudShade(p); return g<.003?0.:g*objectShade(p,n,frag); }

/* Leaves and grass are too rough and broken up to mirror the sky like a solid thing does. */
float gGloss=1.;
/* Indoors, daylight has bounced off walls and lost its blue. */
float gIndoor=0.;
/* Firelight stays between the inner faces of the walls, over the floor and under the roof. */
bool inRoom(vec3 p){ vec2 q=p.xz-uRoom.xy; q=vec2(q.x*uRoom.z-q.y*uRoom.w,q.x*uRoom.w+q.y*uRoom.z); float y=p.y-uRoomFloor; if(uRoomSize.z>.5) return abs(q.x)<uRoomSize.x-.07&&abs(q.y)<uRoomSize.y-.07&&y>-.012&&y<2.47&&planned(p.xz).r>.3; return abs(q.x)<3.13&&abs(q.y)<(abs(q.x+1.2)<.58&&y<2.?2.375:2.33)&&y>-.012&&y<4.17-.708*abs(q.y); }
/* A lantern in a room lights that room, and one outside does not light what is indoors. */
bool falls(int i,vec3 p){ vec4 b=uLightBox[i]; if(b.x<=0.) return gIndoor<.5; vec2 q=p.xz-uLightAt[i].xy; q=vec2(q.x*uLightAt[i].z-q.y*uLightAt[i].w,q.x*uLightAt[i].w+q.y*uLightAt[i].z); return abs(q.x)<b.x&&abs(q.y)<b.y&&p.y>b.z&&p.y<b.w&&(b.z<-90.||gIndoor>.5||built(p.xz)); }
struct Surface{ vec3 albedo; vec3 normal; float rough; float metal; float ao; float thin; vec3 glow; };
float ggx(float nh,float a){ float a2=a*a,d=nh*nh*(a2-1.)+1.; return a2/(PI*d*d); }
float smith(float nv,float nl,float a){ float k=a*a; return .5/(nl*sqrt(nv*nv*(1.-k)+k)+nv*sqrt(nl*nl*(1.-k)+k)+1e-5); }
vec3 fres(vec3 f0,float c){ return f0+(1.-f0)*pow(clamp(1.-c,0.,1.),5.); }
vec3 envBrdf(vec3 f0,float r,float nv){ vec4 q=r*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y; vec2 ab=vec2(-1.04,1.04)*a+q.zw; return f0*ab.x+ab.y; }
vec3 lobe(Surface s,vec3 v,vec3 l,vec3 f0){ vec3 h=normalize(v+l); float nl=max(dot(s.normal,l),0.),nv=max(dot(s.normal,v),1e-3),nh=max(dot(s.normal,h),0.),vh=max(dot(v,h),0.);
  float a=max(s.rough*s.rough,.03); vec3 F=fres(f0,vh); vec3 d=s.albedo*(1.-s.metal)/PI*(1.-F);
  return (d+gGloss*F*ggx(nh,a)*smith(nv,nl,a))*nl; }
/* p: world position, v: towards the eye, shadow: how much of the key light arrives. */
vec3 shade(Surface s,vec3 p,vec3 v,float shadow){
  vec3 f0=mix(vec3(.04),s.albedo,s.metal); float nv=max(dot(s.normal,v),1e-3);
  vec3 c=lobe(s,v,uKeyDir,f0)*uKeyColor*shadow;
  /* Thin things, like leaves and grass, glow when the light is behind them. */
  if(s.thin>0.){ float back=max(dot(-s.normal,uKeyDir),0.)*.6+.4*pow(max(dot(-v,uKeyDir),0.),4.); c+=s.albedo*s.albedo*vec3(1.5,1.6,.65)*s.thin*back/PI*uKeyColor*shadow; }
  float sky=s.ao;
  vec3 amb=skyLight(s.normal)*s.albedo*(1.-s.metal)*sky; if(s.thin>0.) amb+=skyLight(-s.normal)*s.albedo*s.thin*.5*sky;
  /* Light that bounces off sunlit ground. */
  float up=.5-.5*s.normal.y; amb+=s.albedo*uKeyColor*max(uKeyDir.y,0.)*vec3(.10,.105,.06)*up*sky/PI*2.;
  amb=mix(amb,dot(amb,vec3(.3,.5,.2))*vec3(1.12,1.,.80),gIndoor);
  vec3 r=reflect(-v,s.normal); float occ=clamp(pow(nv+sky,exp2(-16.*s.rough-1.))-1.+sky,0.,1.);
  c+=amb/PI*1.+skyMirror(r,s.rough)*envBrdf(f0,s.rough,nv)*occ*gGloss*(1.-.7*gIndoor);
  for(int i=0;i<4;i++){ vec3 d=uLampPos[i].xyz-p; float l2=dot(d,d),w=uLampPos[i].w; if(l2<w*w&&(i<3||inRoom(p))){ float f=1.-l2/(w*w); c+=lobe(s,v,d/sqrt(l2),f0)*uLampColor[i]*f*f/(l2+.25); } }
  for(int i=0;i<uLights;i++){ vec3 d=uLightPos[i].xyz-p; float l2=dot(d,d),w=uLightPos[i].w; if(l2<w*w&&falls(i,p)){ float f=1.-l2/(w*w); c+=lobe(s,v,d/sqrt(l2),f0)*uLightColor[i]*f*f/(l2*.35+1.4); } }
  return c+s.glow; }
void soak(inout Surface s,float w){ float open=smoothstep(.0,.7,s.normal.y); w*=mix(.55,1.,open); s.albedo*=mix(1.,.55,w); s.rough=mix(s.rough,.22,w*.85); }
`;

export interface MaterialOptions {
  name: string;
  vertex: string;
  fragment: string;
  uniforms?: Record<string, { value: unknown }>;
  params?: Omit<THREE.ShaderMaterialParameters, 'uniforms' | 'vertexShader' | 'fragmentShader'>;
}

/** A material that knows about the shared uniforms and lighting. */
export function makeMaterial(o: MaterialOptions): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    name: o.name,
    glslVersion: THREE.GLSL3,
    uniforms: { ...G, ...(o.uniforms ?? {}) },
    vertexShader: PRELUDE + o.vertex,
    fragmentShader: PRELUDE + LIGHTING + o.fragment,
    ...(o.params ?? {}),
  });
  return m;
}
