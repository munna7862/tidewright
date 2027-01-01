import * as THREE from 'three';
import type { Flock } from '../game/flock.ts';
import { TARN } from '../world/layout.ts';
import { makeMaterial } from './globals.ts';

/** Where gulls circle: middle x, z, height, how wide, how many. */
const COLONIES = [
  [-660, -260, 95, 120, 16], [930, 790, 40, 50, 12], [600, 480, 22, 70, 9], [60, 760, 26, 110, 8], [-860, 60, 40, 90, 10],
] as const;

/** Where parties of parrots fly. */
const PARTIES = [[240, 520], [-40, 250], [130, 330], [360, 250], [-230, 560], [420, 360], [60, 420], [560, 200]] as const;

const GULL_VERTEX = /* glsl */ `
in vec3 aHome; in vec4 aWay; out vec3 vNormal,vPos; out float vTint;
void main(){ float t=uTime*aWay.y+aWay.z; float wide=aHome.z*(.55+.45*sin(t*.31+aWay.z*3.)); vec3 mid=vec3(aHome.x,0.,aHome.y); float a=t; vec2 o=vec2(cos(a),sin(a))*wide; vec2 flow=vec2(-sin(a),cos(a))*sign(aWay.y);
  float up=aWay.x*(1.+.22*sin(t*.73+aWay.z)); float ground=0.; for(int i=-2;i<=2;i++){ float b=a+float(i)*.32*sign(aWay.y); ground=max(ground,groundHeight(clamp(mid.xz+vec2(cos(b),sin(b))*wide,-HALFW,HALFW))-abs(float(i))*3.); }
  /* Over high ground it rides the wind up, well before it gets there and never in a jump. */
  float over=up-ground-15.; up=ground+15.+.5*(over+sqrt(over*over+120.)); vec3 c=mid+vec3(o.x,up,o.y); vec3 f=normalize(vec3(flow.x,.06*cos(t*.73),flow.y)); vec3 r=normalize(cross(f,vec3(0.,1.,0.))); vec3 u=cross(r,f);
  /* Long glides between short spells of beating, and a lean into the turn. */
  float beat=smoothstep(.35,.75,sin(uTime*.37+aWay.z*7.)); float flap=sin(uTime*(8.+aWay.w*2.)+aWay.z*20.)*beat*.55+.12; float lean=-.42*sign(aWay.y); vec3 r2=r*cos(lean)+u*sin(lean),u2=u*cos(lean)-r*sin(lean); vec3 p=position; float w=abs(p.x);
  float bend=w>.35?(w-.35)*.55:0.; float lift=flap*w*.9-bend*(.35+flap*.4); p.y+=lift; float size=1.7*smoothstep(.72,.42,uNight+aWay.w*.12)*smoothstep(.85,.5,uRain-aWay.w*.1); vec3 q=c+(r2*p.x+u2*p.y-f*p.z)*size; vPos=q; vec3 n=normal; vNormal=normalize(r2*(n.x-sign(p.x)*flap*.7*step(.12,w))+u2*n.y-f*n.z); vTint=w>.74?0.:p.y>.0&&w>.1?.55:1.; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`;
const GULL_FRAGMENT = /* glsl */ `in vec3 vNormal,vPos; in float vTint; layout(location=0) out vec4 o;
void main(){ vec3 n=normalize(vNormal); if(!gl_FrontFacing) n=-n; Surface s; s.albedo=mix(vec3(.05),vec3(.80,.81,.82),smoothstep(0.,.5,vTint))*mix(.72,1.,smoothstep(.5,.9,vTint)); s.normal=n; s.rough=.7; s.metal=0.; s.ao=1.; s.thin=.35; s.glow=vec3(0.); vec3 v=normalize(uCamPos-vPos); o=vec4(shade(s,vPos,v,groundShade(vPos)*cloudShade(vPos)),1.); }`;

const PARROT_FRAGMENT = /* glsl */ `in vec3 vNormal,vPos; in float vTint; layout(location=0) out vec4 o;
void main(){ vec3 n=normalize(vNormal); if(!gl_FrontFacing) n=-n; Surface s; s.albedo=mix(vec3(.02,.10,.42),mix(vec3(.62,.35,.03),vec3(.55,.028,.02),smoothstep(.55,.9,vTint)),smoothstep(.2,.5,vTint)); s.normal=n; s.rough=.6; s.metal=0.; s.ao=1.; s.thin=.3; s.glow=vec3(0.); vec3 v=normalize(uCamPos-vPos); o=vec4(shade(s,vPos,v,keyShade(vPos,n,gl_FragCoord.xy)),1.); }`;

/** Small things that live close to you: butterflies by day and fireflies by night, in a box that moves along. */
const SMALL_VERTEX = /* glsl */ `
uniform float uFly; out vec2 vAt; out vec3 vPos; out vec3 vHue; out float vFade;
void main(){ float id=float(gl_InstanceID); vec3 h=hash33(vec3(id*1.7,id*.37,uFly*5.+2.)); float B=uFly>.5?52.:30.; vec2 home=h.xz*B; vec2 xz=mod(home-uCamPos.xz,B)-B*.5+uCamPos.xz; vec2 key=floor((xz-home)/B+.75); vec3 k=hash33(vec3(key,id)); float t=uTime*(.35+.3*k.x)+k.y*40.; vec2 at=xz;
  xz+=vec2(sin(t)+.6*sin(t*2.3+1.),cos(t*.83)+.6*cos(t*1.9+k.z*6.))*(uFly>.5?2.6:1.9); vec4 m=textureLod(uMaskMap,groundUv(at),0.); float ground=groundHeight(xz); vec3 n=groundNormal(at); float good=step(4.2,ground)*step(ground,150.)*smoothstep(.88,.94,n.y)*step(m.r,.4)*step(m.b,.3)*(distance(at,vec2(${TARN.x.toFixed(1)},${TARN.z.toFixed(1)}))<${(TARN.radius + 12).toFixed(1)}&&ground<${(TARN.level + 0.2).toFixed(1)}?0.:1.);
  float open=uFly>.5?smoothstep(.55,.9,uNight)*smoothstep(.28,.5,m.g):smoothstep(.12,.3,uSunDir.y)*(1.-smoothstep(.5,.8,uWind.z)); open*=1.-smoothstep(.02,.2,uRain); vFade=good*open*smoothstep(B*.5-1.,B*.5-7.,distance(at,uCamPos.xz)); if(vFade<.02||k.x>(uFly>.5?.8:.55)){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float up=ground+(uFly>.5?.5+1.1*k.z+.4*sin(t*1.3):.95+.55*k.z+.25*sin(t*3.1)+.10*sin(t*7.)); vec3 c=vec3(xz.x,up,xz.y);
  if(uFly>.5){ float blink=pow(.5+.5*sin(uTime*(.9+k.x)+k.y*30.),3.); vFade*=blink; float size=.05+distance(c,uCamPos)*.0035; vec4 e=viewMatrix*vec4(c,1.); e.xy+=position.xy*size; vAt=position.xy; vPos=c; vHue=vec3(.75,1.,.22); gl_Position=projectionMatrix*e; return; }
  float a=t*1.7+k.z*6.; vec3 f=vec3(cos(a),0.,sin(a)),r=vec3(-f.z,0.,f.x); float flap=sin(uTime*(16.+6.*k.x)+k.y*30.)*.75+.55; vec3 wing=r*position.x*cos(flap)+vec3(0.,1.,0.)*abs(position.x)*sin(flap)+normalize(f+vec3(0.,.9*sin(k.y*9.+t*2.),0.))*position.y; vAt=position.xy; vPos=c+wing*.075*smoothstep(.02,.35,vFade)*smoothstep(.5,.9,distance(c,uCamPos)); vHue=k.z<.35?vec3(.80,.78,.70):k.z<.6?vec3(.10,.22,.62):k.z<.85?vec3(.75,.25,.03):vec3(.78,.62,.08); gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.); }`;
const SMALL_FRAGMENT = /* glsl */ `in vec2 vAt; in vec3 vPos,vHue; in float vFade; layout(location=0) out vec4 o; uniform float uFly,uBright;
void main(){ if(uFly>.5){ float r=length(vAt); o=vec4(vHue*vFade*uBright*(exp(-r*r*22.)*2.+exp(-r*r*4.)*.14)*smoothstep(1.,.7,r),0.); return; }
  /* Two rounded wings on each side, with dark tips. */
  vec2 p=vec2(abs(vAt.x),vAt.y); float r=length(p),q=atan(p.y,p.x); float a=r/max(.98*pow(max(cos((q-.66)*1.5),0.),.55)*(1.-.12*smoothstep(.5,.0,abs(q-.35))),.01),b=r/max(.72*pow(max(cos((q+.72)*1.35),0.),.5),.01); float body=length((p-vec2(0.,.02))/vec2(.06,.34)); float d=min(a,b); if(d>1.&&body>1.) discard;
  float vein=smoothstep(.86,1.,abs(sin(q*13.)))*smoothstep(.15,.4,r)*.35; float spot=smoothstep(.09,.06,length(p-vec2(.50,.42))); Surface s; s.albedo=mix(vHue*(.75+.5*r),vec3(.03,.025,.02),max(max(smoothstep(.78,.9,d),vein),max(spot,step(body,1.)))*.92); s.normal=vec3(0.,1.,0.); s.rough=.8; s.metal=0.; s.ao=1.; s.thin=.6; s.glow=vec3(0.); vec3 v=normalize(uCamPos-vPos); o=vec4(shade(s,vPos,v,keyShade(vPos,s.normal,gl_FragCoord.xy)),1.); }`;

const SHEEP_VERTEX = /* glsl */ `
in vec4 aPart; in vec4 iAt,iHow; in vec3 iMore; out vec3 vNormal,vPos,vLocal; flat out vec2 vKind;
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
void main(){ vec3 p=position,n=normal; float gait=iHow.x*6.2831853,go=iHow.y; 
  if(aPart.y>.5){ /* A leg swings from the hip. */ float a=sin(gait+aPart.z*6.2831853)*(.25+.45*go)*smoothstep(.0,.25,go); p.y-=.46; p.yz=rot(a)*p.yz; n.yz=rot(a)*n.yz; p.y+=.46; }
  if(aPart.x>1.5||aPart.w>.5){ /* The head goes down to the grass. */ vec3 c=vec3(0.,.72,-.40); float a=-iHow.z*1.02+.05*sin(uTime*2.3+iMore.y*40.)*iHow.z; p-=c; p.yz=rot(a)*p.yz; n.yz=rot(a)*n.yz; p+=c; p.y-=.07*iHow.z; }
  p.y+=abs(sin(gait))*.05*go; vLocal=p*1.; float tilt=iMore.x; p.yz=rot(tilt)*p.yz; n.yz=rot(tilt)*n.yz; p*=iHow.w; float c=cos(iAt.w),s=sin(iAt.w); mat3 m=mat3(c,0.,-s,0.,1.,0.,s,0.,c); vec3 w=m*p+iAt.xyz; vPos=w; vNormal=m*n; vKind=vec2(aPart.x,iMore.z); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
const SHEEP_FRAGMENT = /* glsl */ `in vec3 vNormal,vPos,vLocal; flat in vec2 vKind; layout(location=0) out vec4 o;
void main(){ vec3 n=normalize(vNormal); Surface s; s.metal=0.; s.glow=vec3(0.); s.ao=smoothstep(.1,.75,vLocal.y)*.6+.4; float d=distance(vPos,uCamPos);
  if(vKind.x<.5){ /* Wool, in tight clumps. */ vec3 q=vLocal*21.; float a=vnoise3(q),b=vnoise3(q*2.3+5.); float h=a*.65+b*.35; float f=smoothstep(30.,6.,d); vec3 g=vec3(vnoise3(q+vec3(.35,0.,0.)),vnoise3(q+vec3(0.,.35,0.)),vnoise3(q+vec3(0.,0.,.35)))-a; n=normalize(n-g*1.5*f); s.albedo=mix(vec3(.66,.61,.52),vec3(.075,.06,.05),vKind.y)*(.55+.6*h); s.albedo*=mix(vec3(.72,.62,.48),vec3(1.),smoothstep(.36,.62,vLocal.y)); s.ao*=.6+.4*h; s.thin=.12; s.rough=.95; gGloss=.3; }
  else { s.albedo=vKind.x>2.5?vec3(.01):vec3(.045,.038,.034); s.rough=vKind.x>2.5?.15:.7; s.thin=0.; }
  s.normal=n; soak(s,uWet*.4); vec3 v=normalize(uCamPos-vPos); o=vec4(shade(s,vPos,v,keyShade(vPos+n*.03,n,gl_FragCoord.xy)),1.); }`;

/** Rounded lumps and legs. aPart: kind (0 wool, 1 leg, 2 face, 3 eye), leg, its beat, whether it moves with the head. */
function sheepGeometry(): THREE.BufferGeometry {
  const at: number[] = [];
  const normal: number[] = [];
  const part: number[] = [];
  const index: number[] = [];
  const lump = (c: readonly [number, number, number], r: readonly [number, number, number], p: readonly number[], rows: number, sides: number, wobble = 0): void => {
    const base = at.length / 3;
    for (let j = 0; j <= rows; j++) {
      const a = (j / rows) * Math.PI;
      for (let i = 0; i <= sides; i++) {
        const b = (i / sides) * Math.PI * 2;
        const n = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)] as const;
        const k = 1 + wobble * Math.sin(b * 5 + j * 1.7) * Math.sin(a);
        at.push(c[0] + n[0] * r[0] * k, c[1] + n[1] * r[1] * k, c[2] + n[2] * r[2] * k);
        const m = new THREE.Vector3(n[0] / r[0], n[1] / r[1], n[2] / r[2]).normalize();
        normal.push(m.x, m.y, m.z);
        part.push(...p);
      }
    }
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < sides; i++) {
        const q = base + j * (sides + 1) + i;
        index.push(q, q + 1, q + sides + 1, q + 1, q + sides + 2, q + sides + 1);
      }
    }
  };
  // It faces -z, as everything does at yaw 0.
  lump([0, 0.66, 0.02], [0.29, 0.27, 0.47], [0, 0, 0, 0], 12, 18, 0.05);
  lump([0, 0.7, 0.3], [0.26, 0.24, 0.24], [0, 0, 0, 0], 9, 14, 0.05);
  lump([0, 0.73, -0.36], [0.17, 0.19, 0.2], [0, 0, 0, 1], 8, 12, 0.05);
  lump([0, 0.72, 0.52], [0.055, 0.11, 0.06], [0, 0, 0, 0], 6, 8);
  lump([0, 0.84, -0.6], [0.078, 0.088, 0.165], [2, 0, 0, 1], 8, 12);
  lump([0, 0.93, -0.5], [0.095, 0.075, 0.09], [0, 0, 0, 1], 7, 10, 0.05);
  for (const s of [-1, 1]) {
    lump([s * 0.125, 0.895, -0.5], [0.075, 0.022, 0.035], [2, 0, 0, 1], 5, 8);
    lump([s * 0.068, 0.875, -0.63], [0.013, 0.016, 0.018], [3, 0, 0, 1], 5, 7);
    for (const [z, beat] of [[-0.27, s > 0 ? 0 : 0.5], [0.32, s > 0 ? 0.5 : 0]] as const) {
      lump([s * 0.15, 0.24, z], [0.036, 0.25, 0.042], [1, 1, beat, 0], 6, 8);
      lump([s * 0.15, 0.45, z], [0.085, 0.13, 0.1], [0, 1, beat, 0], 6, 9, 0.05);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 4));
  g.setIndex(index);
  return g;
}

/** A gull's outline from above: a slim body, a fan of a tail and two long wings, 1 unit from middle to tip. */
function gullGeometry(): THREE.BufferGeometry {
  const at: number[] = [];
  const index: number[] = [];
  const quad = (...p: readonly (readonly [number, number, number])[]): void => {
    const b = at.length / 3;
    for (const v of p) at.push(...v);
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  for (const s of [-1, 1]) {
    quad([s * 0.04, 0.02, -0.13], [s * 0.36, 0.02, -0.2], [s * 0.38, 0.02, 0.0], [s * 0.04, 0.02, 0.1]);
    quad([s * 0.36, 0.02, -0.2], [s * 0.75, 0.02, -0.1], [s * 0.74, 0.02, 0.03], [s * 0.38, 0.02, 0.0]);
    quad([s * 0.75, 0.02, -0.1], [s * 1.0, 0.02, 0.08], [s * 0.98, 0.02, 0.1], [s * 0.74, 0.02, 0.03]);
    quad([0, 0.06, -0.2], [s * 0.06, 0, -0.12], [s * 0.05, 0, 0.2], [0, 0.05, 0.2]);
    quad([0, -0.06, -0.2], [s * 0.06, 0, -0.12], [s * 0.05, 0, 0.2], [0, -0.04, 0.2]);
    quad([0, 0.03, -0.36], [s * 0.035, 0.01, -0.3], [s * 0.06, 0, -0.12], [0, 0.06, -0.2]);
    quad([0, 0.02, 0.18], [s * 0.05, 0.01, 0.18], [s * 0.1, 0.01, 0.36], [0, 0.01, 0.38]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Everything alive that is drawn: gulls, butterflies, fireflies and sheep. */
export class Life {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  /** Lights in the air, drawn after the water. */
  readonly sparks: THREE.Mesh;
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly how: THREE.InstancedBufferAttribute;
  private readonly more: THREE.InstancedBufferAttribute;
  private readonly sparkMaterial: THREE.ShaderMaterial;

  constructor(flocks: readonly Flock[], plenty: number) {
    const gulls = new THREE.InstancedBufferGeometry().copy(gullGeometry() as THREE.InstancedBufferGeometry);
    const home: number[] = [];
    const way: number[] = [];
    let seed = 11;
    const rnd = (): number => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
    for (const [x, z, up, wide, many] of COLONIES) {
      for (let i = 0; i < many; i++) {
        const r = wide * (0.35 + rnd() * 0.75);
        home.push(x + (rnd() - 0.5) * wide, z + (rnd() - 0.5) * wide, r);
        way.push(up * (0.6 + rnd() * 0.8), ((8 + rnd() * 3) / r) * (rnd() < 0.3 ? -1 : 1), rnd() * 6.28, rnd());
      }
    }
    gulls.setAttribute('aHome', new THREE.InstancedBufferAttribute(new Float32Array(home), 3));
    gulls.setAttribute('aWay', new THREE.InstancedBufferAttribute(new Float32Array(way), 4));
    gulls.instanceCount = home.length / 3;
    const birds = new THREE.Mesh(gulls, makeMaterial({ name: 'gulls', vertex: GULL_VERTEX, fragment: GULL_FRAGMENT, params: { side: THREE.DoubleSide } }));

    // Bright birds skim the tops of the forest, in small parties.
    const parrots = new THREE.InstancedBufferGeometry().copy(gullGeometry() as THREE.InstancedBufferGeometry);
    const perch: number[] = [];
    const course: number[] = [];
    for (const [x, z] of PARTIES) {
      const r = 26 + rnd() * 30;
      const at = rnd() * 6.28;
      const way2 = rnd() < 0.5 ? -1 : 1;
      for (let i = 0; i < 6; i++) {
        perch.push(x + rnd() * 7, z + rnd() * 7, r + rnd() * 5);
        course.push(6 + rnd() * 5, (7.5 / r) * way2, at + i * 0.09 + rnd() * 0.05, rnd());
      }
    }
    parrots.setAttribute('aHome', new THREE.InstancedBufferAttribute(new Float32Array(perch), 3));
    parrots.setAttribute('aWay', new THREE.InstancedBufferAttribute(new Float32Array(course), 4));
    parrots.instanceCount = perch.length / 3;
    const bright = new THREE.Mesh(parrots, makeMaterial({ name: 'parrots', vertex: GULL_VERTEX.replace('float size=1.7', 'float size=.62'), fragment: PARROT_FRAGMENT, params: { side: THREE.DoubleSide } }));
    bright.frustumCulled = false;
    this.group.add(bright);

    const small = (fly: number, count: number): THREE.Mesh => {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      g.instanceCount = Math.round(count * plenty);
      const glow = fly ? {
        transparent: true, depthWrite: false, blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
      } as const : {};
      const m = new THREE.Mesh(g, makeMaterial({
        name: fly ? 'fireflies' : 'butterflies', vertex: SMALL_VERTEX, fragment: SMALL_FRAGMENT,
        uniforms: { uFly: { value: fly }, uBright: { value: 1 } }, params: { side: THREE.DoubleSide, ...glow },
      }));
      m.frustumCulled = false;
      return m;
    };
    const butterflies = small(0, 220);
    this.sparks = small(1, 620);
    this.sparks.renderOrder = 5;
    this.sparkMaterial = this.sparks.material as THREE.ShaderMaterial;

    const count = flocks.reduce((n, f) => n + f.sheep.length, 0);
    const wool = new THREE.InstancedBufferGeometry().copy(sheepGeometry() as THREE.InstancedBufferGeometry);
    const live = (size: number): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    wool.setAttribute('iAt', (this.at = live(4)));
    wool.setAttribute('iHow', (this.how = live(4)));
    wool.setAttribute('iMore', (this.more = live(3)));
    wool.instanceCount = count;
    const sheep = new THREE.Mesh(wool, makeMaterial({ name: 'sheep', vertex: SHEEP_VERTEX, fragment: SHEEP_FRAGMENT }));
    const shade = new THREE.Mesh(wool, makeMaterial({ name: 'sheep shadow', vertex: SHEEP_VERTEX, fragment: 'layout(location=0) out vec4 o; void main(){ o=vec4(1.); }' }));
    for (const m of [birds, sheep, shade]) m.frustumCulled = false;
    this.group.add(birds, butterflies, sheep);
    this.shadows.add(shade);
  }

  update(flocks: readonly Flock[], exposure: number): void {
    let i = 0;
    for (const { sheep } of flocks) {
      for (const s of sheep) {
        this.at.setXYZW(i, s.x, s.y, s.z, s.yaw);
        this.how.setXYZW(i, s.gait, Math.min(1, s.speed / 4), s.head, s.size);
        this.more.setXYZ(i, s.pitch, (i * 0.618) % 1, s.dark);
        i++;
      }
    }
    this.at.needsUpdate = this.how.needsUpdate = this.more.needsUpdate = true;
    this.sparkMaterial.uniforms.uBright!.value = 15 / exposure;
  }
}
