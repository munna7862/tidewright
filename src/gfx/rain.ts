import * as THREE from 'three';
import { TOWER } from '../game/light.ts';
import { LIGHT, MILL } from '../world/layout.ts';
import { G, makeMaterial } from './globals.ts';

/** Drops fill a box that moves with the eye. Each keeps its own column of air, so walking passes through them. */
const BOX = 22;
const HIGH = 14;

const f = (n: number): string => n.toFixed(1);

const VERTEX = /* glsl */ `
out vec2 vAt; out float vFade; uniform float uSplash;
void main(){ float id=float(gl_InstanceID); vec3 h=hash33(vec3(id*.731,id*.173,uSplash*9.+3.)); vec2 cell=h.xz*${f(BOX)};
  vec2 xz=mod(cell-uCamPos.xz,${f(BOX)})-${f(BOX / 2)}+uCamPos.xz; float dist=length(xz-uCamPos.xz);
  if(hash11(id+.5)>uRain||under(xz,uRoof,.35)||planned(xz).g>.5||distance(xz,vec2(${f(MILL.x)},${f(MILL.z)}))<${f(MILL.outer)}||distance(xz,vec2(${f(LIGHT.x)},${f(LIGHT.z)}))<${f(TOWER.room + 0.3)}){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float ground=max(groundHeight(xz),uSeaLevel);
  if(uSplash<.5){ float speed=8.5+3.*h.y; float top=uCamPos.y-${f(HIGH / 2)}+mod(h.y*${f(HIGH)}-uTime*speed-uCamPos.y+${f(HIGH / 2)},${f(HIGH)});
    vec3 fall=normalize(vec3(uWind.x*uWind.z*5.,-speed,uWind.y*uWind.z*5.)); vec3 a=vec3(xz.x,top,xz.y),b=a+fall*(.34+.22*h.x); vec3 v=normalize(a-uCamPos); vec3 side=normalize(cross(fall,v))*(.0022+dist*.00055);
    vec3 w=mix(a,b,uv.y)+side*(uv.x*2.-1.); if(b.y<ground) { gl_Position=vec4(2.,2.,2.,1.); return; } vAt=uv; vFade=smoothstep(${f(BOX / 2)},${f(BOX / 2 - 4)},dist)*smoothstep(.4,1.6,dist)*.55; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }
  else { float t=fract(uTime*(1.9+h.y)+h.x*7.); float turn=floor(uTime*(1.9+h.y)+h.x*7.); xz+=(hash22(vec2(turn,id))-.5)*1.6; ground=max(groundHeight(xz),uSeaLevel); vec3 p=vec3(xz.x,ground+.01,xz.y); vec3 v=normalize(p-uCamPos); vec3 side=normalize(cross(vec3(0.,1.,0.),v)); float r=.018+.05*t; p+=side*(uv.x*2.-1.)*r+vec3(0.,uv.y*r*1.1*(1.-t*.5),0.); vAt=uv; vFade=(1.-t)*smoothstep(${f(BOX / 2)},${f(BOX / 2 - 5)},dist)*.75; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); } }`;

const FRAGMENT = /* glsl */ `
in vec2 vAt; in float vFade; layout(location=0) out vec4 o; uniform float uSplash;
void main(){ float x=vAt.x*2.-1.; float a; if(uSplash<.5) a=(1.-x*x)*smoothstep(0.,.25,vAt.y)*smoothstep(1.,.75,vAt.y); else { float arc=abs(vAt.y-(.25+.65*x*x)); a=smoothstep(.22,.0,arc)*smoothstep(1.,.8,abs(x)); }
  vec3 c=skyLight(vec3(0.,1.,0.))/PI*.95+uKeyColor*.02; o=vec4(c,a*vFade); }`;

/** Falling rain and the little crowns it makes where it lands. */
export class Rain {
  readonly group = new THREE.Group();

  constructor(amount: number) {
    for (const splash of [0, 1]) {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
      g.setIndex([0, 1, 2, 2, 1, 3]);
      g.instanceCount = Math.round((splash ? 1500 : 7000) * amount);
      const mesh = new THREE.Mesh(g, makeMaterial({
        name: splash ? 'splashes' : 'rain', vertex: VERTEX, fragment: FRAGMENT, uniforms: { uSplash: { value: splash } },
        params: { transparent: true, depthWrite: false, side: THREE.DoubleSide },
      }));
      mesh.frustumCulled = false;
      mesh.renderOrder = 10 + splash;
      this.group.add(mesh);
    }
  }

  update(): void {
    this.group.visible = G.uRain.value > 0.01;
  }
}
