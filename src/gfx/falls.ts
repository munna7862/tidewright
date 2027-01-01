import * as THREE from 'three';
import { lean, type Fall } from '../world/streams.ts';
import { makeMaterial } from './globals.ts';

/** How far the water has sprung out from the edge after falling so many metres. */
const spring = (fall: Fall, down: number): number => 0.3 + (lean(fall.top - fall.foot) + 0.9) * Math.sqrt(down / (fall.top - fall.foot));

const SHEET_VERTEX = /* glsl */ `
in vec3 aFall; out vec3 vPos; out vec3 vFall;
void main(){ vPos=position; vFall=aFall; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;

/** Every drop keeps the moment it left the edge, so the strands stretch and quicken as they fall. */
const SHEET_FRAGMENT = /* glsl */ `
in vec3 vPos; in vec3 vFall; layout(location=0) out vec4 o;
void main(){ float x=vFall.x,down=max(vFall.y,0.),seed=vFall.z; float left=sqrt(down*.204)-uTime; float dist=distance(vPos,uCamPos);
  float sway=(vnoise(vec2(left*1.7,seed))-.5)*.22*smoothstep(0.,6.,down); float q=(x+sway)*2.4+seed*7.;
  float wide=vnoise(vec2(q*1.3,left*2.3)),mid=vnoise(vec2(q*4.1+3.,left*6.1)),fine=vnoise(vec2(q*13.,left*15.)); float strand=wide*.5+mid*.33+fine*.17*smoothstep(90.,15.,dist)+.085*smoothstep(15.,90.,dist);
  float thin=smoothstep(.0,16.,down); float edge=1.-pow(abs(x+sway*.6),3.)*1.1; float a=smoothstep(.40+.10*thin,.74+.10*thin,strand+edge*.30-.02); a*=smoothstep(1.,.86,abs(x)); a=mix(a,max(a,.45*edge),smoothstep(1.4,.0,down));
  if(a<.03) discard; float white=mix(.35,1.,smoothstep(.1,1.6,down))*(.30+1.15*strand*strand+.35*fine); float sh=keyShade(vPos,vec3(0.,1.,0.),gl_FragCoord.xy);
  vec3 v=normalize(uCamPos-vPos); float through=pow(max(dot(-v,uKeyDir),0.),4.); vec3 c=(skyLight(vec3(0.,1.,0.))*.72+uKeyColor*sh*(.34+.9*through))*white*vec3(.80,.87,.90)/PI;
  o=vec4(c,a*.93); }`;

/** Spray hangs over the pool and drifts with the wind. */
const SPRAY_VERTEX = /* glsl */ `
in vec4 aFoot; in vec3 aWay; out vec2 vAt; out vec3 vPos; out float vFade;
void main(){ float id=float(gl_InstanceID); vec3 h=hash33(vec3(id*.731,id*.173,5.)); float tall=aFoot.w; float t=fract(uTime*(.11+.09*h.x)+h.y); float side=(h.z-.5)*2.*aWay.z;
  vec3 p=aFoot.xyz+vec3(aWay.x,0.,aWay.y)*(1.8+tall*.09+h.x*2.2+t*2.6)+vec3(-aWay.y,0.,aWay.x)*side*(.7+t)+vec3(uWind.x,0.,uWind.y)*uWind.z*t*3.; p.y+=.2+t*(1.2+tall*.11)*(.5+h.y); float size=(.8+2.1*t)*(.7+tall*.03);
  vec3 v=normalize(p-uCamPos); vec3 r=normalize(cross(v,vec3(0.,1.,0.))),u=cross(r,v); p+=(r*(uv.x*2.-1.)+u*(uv.y*2.-1.))*size; vAt=uv*2.-1.; vPos=p; vFade=sin(PI*t)*smoothstep(1.5,5.,distance(p,uCamPos)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;

const SPRAY_FRAGMENT = /* glsl */ `
in vec2 vAt; in vec3 vPos; in float vFade; layout(location=0) out vec4 o; uniform sampler2D uSceneDepth; uniform vec2 uNearFar;
float eyeZ(float d){ return uNearFar.x*uNearFar.y/(uNearFar.y-d*(uNearFar.y-uNearFar.x)); }
void main(){ float r=dot(vAt,vAt); if(r>1.) discard; float gap=eyeZ(textureLod(uSceneDepth,gl_FragCoord.xy/uResolution,0.).r)-eyeZ(gl_FragCoord.z); float a=(1.-r)*(1.-r)*(.55+.45*vnoise(vPos.xz*1.3+vPos.y-uTime*.4))*vFade*smoothstep(0.,1.4,gap)*.26;
  float sh=keyShade(vPos,vec3(0.,1.,0.),gl_FragCoord.xy); vec3 v=normalize(uCamPos-vPos); vec3 c=(skyLight(vec3(0.,1.,0.))*.75+uKeyColor*sh*(.3+1.2*pow(max(dot(-v,uKeyDir),0.),6.)))*vec3(.84,.89,.92)/PI; o=vec4(c,a); }`;

/** Water that drops: sheets that tear into strands, and the spray where they land. */
export function makeFalls(falls: readonly Fall[], shared: Record<string, { value: unknown }>): THREE.Group {
  const group = new THREE.Group();
  const at: number[] = [];
  const how: number[] = [];
  const index: number[] = [];
  const foot: number[] = [];
  const way: number[] = [];
  const across = 8;
  falls.forEach((f, n) => {
    const drop = f.top - f.foot;
    for (const layer of [0, 1]) {
      const rows = Math.max(6, Math.round(drop * 0.9));
      const from = at.length / 3;
      for (let j = 0; j <= rows; j++) {
        const down = drop * (j / rows) ** 1.5 * 1.01;
        const out = spring(f, Math.min(down, drop)) - layer * 0.28 * Math.sqrt(j / rows);
        // It draws together at the edge and spreads a little on its way.
        const half = f.half * (0.8 + 0.28 * Math.sqrt(j / rows)) * (layer ? 0.86 : 1);
        for (let i = 0; i <= across; i++) {
          const x = (i / across) * 2 - 1;
          const bow = (1 - x * x) * 0.3 * Math.sqrt(j / rows);
          at.push(f.x + f.dx * (out + bow) - f.dz * x * half, f.top + 0.02 - down, f.z + f.dz * (out + bow) + f.dx * x * half);
          how.push(x, down, n * 3.7 + layer * 1.9);
          if (j < rows && i < across) {
            const a = from + j * (across + 1) + i;
            index.push(a, a + across + 1, a + 1, a + 1, a + across + 1, a + across + 2);
          }
        }
      }
    }
    for (let i = 0; i < Math.round(10 + drop); i++) {
      foot.push(f.x, f.foot, f.z, drop);
      way.push(f.dx, f.dz, f.half);
    }
  });
  if (!falls.length) return group;
  const sheet = new THREE.BufferGeometry();
  sheet.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  sheet.setAttribute('aFall', new THREE.Float32BufferAttribute(how, 3));
  sheet.setIndex(index);
  const falling = new THREE.Mesh(sheet, makeMaterial({
    name: 'waterfall', vertex: SHEET_VERTEX, fragment: SHEET_FRAGMENT, params: { side: THREE.DoubleSide, transparent: true },
  }));
  falling.renderOrder = 4;
  const puff = new THREE.InstancedBufferGeometry();
  puff.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
  puff.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  puff.setIndex([0, 1, 2, 2, 1, 3]);
  puff.setAttribute('aFoot', new THREE.InstancedBufferAttribute(new Float32Array(foot), 4));
  puff.setAttribute('aWay', new THREE.InstancedBufferAttribute(new Float32Array(way), 3));
  puff.instanceCount = foot.length / 4;
  const spray = new THREE.Mesh(puff, makeMaterial({
    name: 'spray', vertex: SPRAY_VERTEX, fragment: SPRAY_FRAGMENT, uniforms: shared,
    params: { side: THREE.DoubleSide, transparent: true, depthWrite: false },
  }));
  spray.frustumCulled = false;
  spray.renderOrder = 5;
  group.add(falling, spray);
  return group;
}
