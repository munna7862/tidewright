import * as THREE from 'three';
import { LAMP_KINDS, LAMPS, type Lamp, type LampKind, type Lights } from '../game/lights.ts';
import { Copies, Part } from './craft.ts';
import { makeMaterial } from './globals.ts';
import { Kit, type Finish } from './kit.ts';

const oak = (tone = 0.45): Finish => ({ stuff: 'wood', tone });
const IRON: Finish = { stuff: 'iron', tone: 0.9 };
const BRASS: Finish = { stuff: 'brass', tone: 0.75 };
const PANE: Finish = { stuff: 'glass', tone: 0.5, glow: 1 };

/** A ship's lantern: a brass foot and cap with a glass between them, and a ring to carry it by. The flame is at 0. */
function lantern(k: Kit): void {
  k.lathe([[0.001, -0.15], [0.085, -0.15], [0.092, -0.115], [0.07, -0.09]], 12, BRASS);
  k.lathe([[0.066, -0.09], [0.078, -0.02], [0.074, 0.05], [0.056, 0.1]], 12, PANE);
  k.lathe([[0.074, 0.095], [0.088, 0.108], [0.05, 0.155], [0.03, 0.165], [0.034, 0.185], [0.001, 0.19]], 12, BRASS);
  for (let i = 0; i < 4; i++) k.turn('y', i * Math.PI / 2 + 0.4, () => k.beam([0.082, -0.11, 0], [0.078, 0.1, 0], 0.008, 0.008, BRASS));
  // The bail.
  const ring = Array.from({ length: 9 }, (_, i) => [Math.cos((i / 8) * Math.PI) * 0.085, 0.1 + Math.sin((i / 8) * Math.PI) * 0.17, 0] as const);
  for (let i = 1; i < ring.length; i++) k.beam(ring[i - 1]!, ring[i]!, 0.007, 0.007, IRON);
}

/** On an iron arm that comes out of the wall behind it. The wall is at z = -0.1. */
function hanging(k: Kit): void {
  k.box(0, 0.24, -0.1, 0.06, 0.2, 0.025, IRON);
  k.beam([0, 0.31, -0.1], [0, 0.31, 0.16], 0.018, 0.022, IRON);
  k.beam([0, 0.16, -0.1], [0, 0.3, 0.07], 0.013, 0.013, IRON);
  k.move(0, 0.03, 0.13, () => lantern(k));
}

function torch(k: Kit): void {
  k.beam([0.02, -0.35, 0], [0, 1.2, 0], 0.045, 0.045, oak(0.5));
  k.lathe([[0.03, 1.08], [0.055, 1.14], [0.06, 1.3], [0.035, 1.36], [0.001, 1.365]], 9, { stuff: 'cloth', tone: 0.02 });
  for (const y of [1.14, 1.24]) k.lathe([[0.058, y], [0.064, y + 0.012], [0.058, y + 0.024]], 9, IRON);
}

function lampPost(k: Kit): void {
  k.beam([0, -0.5, 0], [0, 2.78, 0], 0.11, 0.11, oak(0.4));
  k.box(0, 2.79, 0, 0.16, 0.04, 0.16, oak(0.3));
  k.beam([0, 2.62, 0], [0, 2.62, 0.46], 0.055, 0.06, oak(0.45));
  k.beam([0, 2.25, 0.04], [0, 2.6, 0.3], 0.04, 0.04, oak(0.35));
  for (let i = 0; i < 3; i++) k.lathe([[0.082, 2.42 + i * 0.03], [0.09, 2.435 + i * 0.03], [0.082, 2.45 + i * 0.03]], 8, { stuff: 'rope' });
  k.move(0, LAMPS.post.tall, 0.38, () => lantern(k));
}

function bowl(k: Kit): void {
  for (let i = 0; i < 3; i++) k.turn('y', i * 2.094, () => {
    k.beam([0.36, -0.15, 0], [0.16, 0.66, 0], 0.035, 0.035, IRON);
    k.beam([0.28, 0.2, 0], [-0.14, 0.2, 0.243], 0.02, 0.02, IRON);
  });
  const side: [number, number][] = [[0.08, 0.5], [0.26, 0.56], [0.38, 0.7], [0.42, 0.84]];
  k.lathe(side, 18, IRON);
  k.lathe(side.map(([r, y]): [number, number] => [r - 0.015, y]), 18, { stuff: 'iron', tone: 0.3 }, { inside: true });
  for (let i = 0; i < 5; i++) k.turn('y', i * 1.25, () => k.beam([0.3, 0.68, 0.05], [-0.14, 0.86, 0], 0.075, 0.075, { stuff: 'wood', tone: 0.15 }));
}

/** A candle on a dish. */
function candle(k: Kit): void {
  k.lathe([[0.001, 0], [0.075, 0.003], [0.085, 0.022], [0.07, 0.014], [0.001, 0.012]], 14, BRASS);
  k.lathe([[0.021, 0.01], [0.02, 0.15], [0.012, 0.157], [0.001, 0.152]], 10, { stuff: 'limewash', tone: 1 });
  k.beam([0, 0.15, 0], [0.002, 0.172, 0], 0.003, 0.003, IRON);
}

const MAKE: Record<LampKind, (k: Kit) => void> = { torch, lantern, post: lampPost, bowl };

/** Flames and the glow round them, all drawn at once. `aFire` is where, and the size: below zero for a small flame behind glass. */
const VERTEX = /* glsl */ `in vec4 aFire; in vec2 aHow; out vec2 vAt; flat out vec3 vHow; void main(){ int part=gl_VertexID/4; vec3 c=aFire.xyz; float size=abs(aFire.w); vec3 v=normalize(uCamPos-c); if(aFire.w<0.) c+=v*.095; vAt=uv; vHow=vec3(float(part),aHow.x,aHow.y); float d=distance(uCamPos,c);
  vec3 p; if(part==0){ vec3 h=normalize(vec3(v.z,0.,-v.x)); p=c+h*(uv.x-.5)*size+vec3(uWind.x*.25*uv.y*uv.y*size*step(0.,aFire.w),(uv.y-.22)*size*1.25,uWind.y*.25*uv.y*uv.y*size*step(0.,aFire.w)); }
  else { vec3 x=normalize(cross(vec3(0.,1.,0.),v)),y=cross(v,x); float r=(aFire.w>0.?2.4*size:5.*size)*(1.+d*.012); p=c+(x*(uv.x-.5)+y*(uv.y-.5))*r*2.+v*min(.12,d*.3); }
  gl_Position=aHow.x<=.001?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.); }`;
const FRAGMENT = /* glsl */ `in vec2 vAt; flat in vec3 vHow; layout(location=0) out vec4 o; uniform float uBright; void main(){ float seed=vHow.z*17.;
  if(vHow.x>.5){ vec2 q=vAt*2.-1.; float d=dot(q,q); if(d>=1.) discard; float g=pow(1.-d,3.)*.075*vHow.y*(.9+.1*sin(uTime*7.+seed)); o=vec4(vec3(1.,.5,.18)*g*uBright*(.35+uHaze*.15+uRain*.5),0.); return; }
  vec2 p=vec2((vAt.x-.5)*2.,vAt.y); float n=vfbm(vec2(p.x*2.+seed,p.y*2.2-uTime*2.4)); float w=(1.-p.y)*(.62+.06*sin(uTime*8.+seed)); float body=1.-abs(p.x+(n-.5)*.8*p.y)/max(w,.02); float f=smoothstep(.0,.7,body+(n-.55)*1.1)*smoothstep(0.,.1,p.y)*smoothstep(1.,.5,p.y)*vHow.y; vec3 c=mix(vec3(1.,.24,.03),vec3(1.,.74,.28),f*f); o=vec4(c*f*uBright,f*.6); }`;
const ROOM = 96;

/** Every lantern, torch, post and bowl, their flames, and the lantern in somebody's hand. */
export class LampModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  /** Flames come after solid things. */
  readonly airs: THREE.Mesh;
  private readonly dark: Record<LampKind, Copies>;
  private readonly lit: Record<LampKind, Copies>;
  private readonly hooks: [Copies, Copies];
  private readonly ghosts: Record<LampKind | 'hung', { good: Part; bad: Part }>;
  private readonly carried: Part[];
  private readonly fires: THREE.InstancedBufferAttribute;
  private readonly how: THREE.InstancedBufferAttribute;
  private readonly flames: THREE.InstancedBufferGeometry;
  private readonly candles: Copies;
  private waxed = '';
  private shown = '';
  private raised = 0;
  private sway = { x: 0, vx: 0, yaw: 0 };

  constructor() {
    const kit = (make: (k: Kit) => void): Kit => {
      const k = new Kit();
      make(k);
      return k;
    };
    const copies = (name: string, make: (k: Kit) => void): Copies => {
      const c = new Copies(kit(make), name, 170);
      this.group.add(c.mesh);
      this.shadows.add(c.shadow);
      return c;
    };
    const standing = (k: Kit): void => void k.move(0, LAMPS.lantern.tall, 0, () => lantern(k));
    const each = (name: string): Record<LampKind, Copies> => Object.fromEntries(LAMP_KINDS.map((kind) => [kind, copies(`${name} ${kind}`, kind === 'lantern' ? standing : MAKE[kind])])) as Record<LampKind, Copies>;
    this.dark = each('dark');
    this.lit = each('burning');
    this.candles = copies('candle', candle);
    this.hooks = [copies('dark lantern on a hook', hanging), copies('burning lantern on a hook', hanging)];
    const ghost = (make: (k: Kit) => void): { good: Part; bad: Part } => {
      const outline = (ok: boolean): Part => {
        const k = kit(make);
        if (!ok) for (const s of [-1, 1]) k.beam([-0.3, 0.02, s * 0.3], [0.3, 0.02, -s * 0.3], 0.05, 0.03, { stuff: 'paint', tone: 0.5 });
        const p = new Part(k, 'light to set down');
        p.put(null);
        this.group.add(p.mesh);
        return p;
      };
      return { good: outline(true), bad: outline(false) };
    };
    this.ghosts = { torch: ghost(torch), lantern: ghost(standing), post: ghost(lampPost), bowl: ghost(bowl), hung: ghost(hanging) };
    this.carried = Array.from({ length: 3 }, () => {
      const p = new Part(kit(lantern), 'lantern in the hand');
      p.mesh.frustumCulled = false;
      p.put(null);
      this.group.add(p.mesh);
      this.shadows.add(p.shadow);
      return p;
    });
    const g = this.flames = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Array(24).fill(0), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    this.fires = new THREE.InstancedBufferAttribute(new Float32Array(ROOM * 4), 4);
    this.how = new THREE.InstancedBufferAttribute(new Float32Array(ROOM * 2), 2);
    for (const a of [this.fires, this.how]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aFire', this.fires);
    g.setAttribute('aHow', this.how);
    g.instanceCount = 0;
    this.airs = new THREE.Mesh(g, makeMaterial({
      name: 'flames', vertex: VERTEX, fragment: FRAGMENT, uniforms: { uBright: { value: 3 } },
      params: { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor },
    }));
    this.airs.frustumCulled = false;
    this.airs.renderOrder = 9;
  }

  private static place(l: Lamp): THREE.Matrix4 {
    return new THREE.Matrix4().makeRotationY(l.turn).setPosition(l.x, l.y, l.z);
  }

  /** `hands` are the lanterns that somebody carries: where each hangs, and how brightly it burns. `yours` is the one before your own eyes, or null. */
  update(dt: number, lights: Lights, camera: THREE.Camera, exposure: number, hands: readonly { at: THREE.Matrix4; lit: number }[], yours: { lit: number; away: boolean; stride: number; speed: number } | null): void {
    const key = `${lights.changes} ${lights.all.map((l) => (l.lit > 0.05 ? 1 : 0)).join('')}`;
    if (key !== this.shown) {
      this.shown = key;
      for (const kind of LAMP_KINDS) for (const burning of [false, true]) {
        const list = lights.all.filter((l) => l.kind === kind && !l.hung && l.lit > 0.05 === burning);
        (burning ? this.lit : this.dark)[kind].place(list.map(LampModel.place));
      }
      for (const n of [0, 1]) this.hooks[n]!.place(lights.all.filter((l) => l.hung && (l.lit > 0.05 ? 1 : 0) === n).map(LampModel.place));
    }
    const wax = lights.candles.map((c) => `${c.x} ${c.y} ${c.z}`).join();
    if (wax !== this.waxed) {
      this.waxed = wax;
      this.candles.place(lights.candles.map((c) => new THREE.Matrix4().makeTranslation(c.x, c.y, c.z)));
    }
    const pane = 1.5 * (0.8 / exposure) ** 0.8;
    for (const c of [...Object.values(this.lit), this.hooks[1]]) c.lit(pane);
    const { spot } = lights;
    for (const [name, { good, bad }] of Object.entries(this.ghosts)) {
      const on = spot && name === (spot.hung ? 'hung' : spot.kind);
      good.put(on && !spot.why ? LampModel.place(spot) : null);
      bad.put(on && spot.why ? LampModel.place(spot) : null);
    }
    const fires: [number, number, number, number, number, number][] = [];
    const eye = camera.position;
    hands.forEach((h, i) => {
      const part = this.carried[i + 1];
      if (!part) return;
      part.put(h.at);
      part.lit(pane * h.lit);
      const e = h.at.elements;
      fires.push([e[12]!, e[13]! - 0.02, e[14]!, -0.1, h.lit, 200 + i]);
    });
    for (let i = hands.length + 1; i < this.carried.length; i++) this.carried[i]!.put(null);
    const own = this.hold(dt, camera, pane, yours);
    if (own) fires.push([own.x, own.y, own.z, -0.075, yours?.lit ?? 0, 300]);
    const near = lights.all.filter((l) => l.lit > 0.02).map((l) => ({ l, d: Math.hypot(l.x - eye.x, l.z - eye.z) })).filter((e) => e.d < 1500).sort((a, b) => a.d - b.d).slice(0, 40);
    for (const { l } of near) {
      const p = lights.flame(l);
      if (l.kind === 'bowl') for (const [dx, dz, size] of [[0.14, 0.05, 0.42], [-0.12, 0.1, 0.46], [0.02, -0.15, 0.38]] as const) fires.push([p.x + dx, p.y - 0.04, p.z + dz, size, l.lit, l.id + dx * 50]);
      fires.push([p.x, p.y + (l.hung ? 0.03 : 0) - (l.kind === 'lantern' || l.kind === 'post' ? 0.02 : 0), p.z, l.kind === 'torch' ? 0.3 : l.kind === 'bowl' ? 0.62 : -0.1, l.lit, l.id]);
    }
    for (const c of lights.candles) if (c.lit > 0.02 && fires.length < ROOM - 4 && Math.hypot(c.x - eye.x, c.z - eye.z) < 60) fires.push([c.x, c.y + 0.185, c.z, 0.075, c.lit, c.x]);
    fires.length = Math.min(fires.length, ROOM);
    fires.forEach((f, i) => {
      this.fires.setXYZW(i, f[0], f[1], f[2], f[3]);
      this.how.setXY(i, f[4], f[5]);
    });
    this.flames.instanceCount = fires.length;
    this.airs.visible = fires.length > 0;
    this.fires.needsUpdate = this.how.needsUpdate = true;
    (this.airs.material as THREE.ShaderMaterial).uniforms.uBright!.value = 2.6 * (0.8 / exposure) ** 0.8;
  }

  /** Your own lantern comes up into view at the left, and swings as you walk and turn. */
  private hold(dt: number, camera: THREE.Camera, pane: number, yours: { lit: number; away: boolean; stride: number; speed: number } | null): THREE.Vector3 | null {
    const part = this.carried[0]!;
    this.raised += (Number(!!yours && !yours.away) - this.raised) * Math.min(1, dt * 7);
    if (this.raised < 0.02) {
      part.put(null);
      return null;
    }
    const yaw = camera.rotation.y;
    let turned = yaw - this.sway.yaw;
    turned -= Math.round(turned / (Math.PI * 2)) * Math.PI * 2;
    this.sway.yaw = yaw;
    const s = this.sway;
    if (dt > 0) {
      s.vx += (-38 * s.x - 3.2 * s.vx) * dt + clampTurn(turned) * 2.2;
      s.x = Math.max(-0.5, Math.min(0.5, s.x + s.vx * dt));
    }
    const walk = Math.sin(((yours?.stride ?? 0) / 0.78) * Math.PI) * 0.05 * Math.min(1, (yours?.speed ?? 0) / 3);
    // It hangs straight down whichever way you look.
    const at = new THREE.Vector3(-0.44, -0.33 - (1 - this.raised) * 0.5, -0.72).applyMatrix4(camera.matrixWorld);
    part.put(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(walk * 0.7, yaw, s.x + walk, 'YXZ')).scale(new THREE.Vector3(0.82, 0.82, 0.82)).setPosition(at.x, at.y, at.z));
    part.lit(pane * (yours?.lit ?? 0) * 0.5);
    return at;
  }
}
const clampTurn = (v: number): number => Math.max(-0.12, Math.min(0.12, v));

/** Where a lantern hangs from a hand. */
export const below = (hand: THREE.Matrix4, yaw: number): THREE.Matrix4 => {
  const p = new THREE.Vector3().setFromMatrixPosition(hand);
  return new THREE.Matrix4().makeRotationY(yaw + Math.PI / 2).setPosition(p.x, p.y - 0.27, p.z);
};
