import * as THREE from 'three';
import { clamp, damp } from '../core/math.ts';
import { hash1 } from '../core/noise.ts';
import { BASKET, type Fest, PAPER_LASTS, POLES, pole, POT, type Reveller } from '../game/fest.ts';
import { Copies, Part } from './craft.ts';
import type { Engine } from './engine.ts';
import type { Figure } from './figure.ts';
import { G, makeMaterial } from './globals.ts';
import { makeFlame, makeSmoke } from './homeModel.ts';
import { Kit, type Finish } from './kit.ts';

const V = THREE.Vector3;
const oak = (tone = 0.5): Finish => ({ stuff: 'wood', tone });
type Lay = (x: number, z: number) => number;

/** Stones in a ring: this much lies there before anybody has done anything. */
function hearth(k: Kit, lay: Lay): void {
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2;
    const [x, z] = [Math.cos(a) * 1.05, Math.sin(a) * 1.05];
    const s = 0.16 + 0.07 * hash1(i * 3);
    k.move(x, lay(x, z) + s * 0.25, z, () => k.turn('y', i * 2.1, () => k.lathe([[0.001, -s * 0.8], [s * 1.05, -s * 0.3], [s * 0.9, s * 0.45], [0.001, s * 0.7]], 7, { stuff: 'stone', tone: 0.35 + 0.4 * hash1(i) })));
  }
}

/** Driftwood in the middle, for whoever wonders what the ring is for. */
function kindling(k: Kit): void {
  for (let i = 0; i < 5; i++) k.turn('y', i * 1.3, () => k.beam([-0.45, 0.05 + i * 0.03, 0.1], [0.5, 0.1 + i * 0.03, -0.06], 0.05, 0.05, oak(0.8)));
}

function pyre(k: Kit): void {
  for (let i = 0; i < 11; i++) k.turn('y', (i / 11) * Math.PI * 2, () => {
    const out = 0.72 + 0.1 * hash1(i);
    k.beam([out, -0.1, 0], [-0.1, 1.75 + 0.35 * hash1(i * 7), 0.06 * (i % 3)], 0.11 + 0.04 * hash1(i * 5), 0.11, oak(0.3 + 0.3 * hash1(i * 3)));
  });
  for (let j = 0; j < 3; j++) for (const s of [-1, 1]) k.turn('y', j * Math.PI / 2, () => k.beam([-0.55, 0.1 + j * 0.13, s * 0.3], [0.55, 0.1 + j * 0.13, s * 0.3], 0.13, 0.13, oak(0.35)));
}

/** What is left in the morning. */
function embers(k: Kit): void {
  k.lathe([[0.001, 0.12], [0.45, 0.08], [0.86, 0]], 14, { stuff: 'earth', tone: 0.1 });
  for (let i = 0; i < 5; i++) k.turn('y', i * 1.25, () => k.beam([0.1, 0.1, 0], [0.72, 0.09, 0.1], 0.09, 0.08, oak(0.02)));
}

/** Six poles, with flags and little lamps on the lines between them, and logs to sit on. */
function ground(k: Kit, lay: Lay): void {
  const top = (i: number): THREE.Vector3 => {
    const a = pole(i);
    const [x, z] = [Math.cos(a) * POLES.far, Math.sin(a) * POLES.far];
    return new V(x, lay(x, z) + POLES.tall, z);
  };
  for (let i = 0; i < POLES.many; i++) {
    const p = top(i);
    k.beam([p.x, p.y - POLES.tall - 0.5, p.z], [p.x, p.y + 0.12, p.z], 0.085, 0.085, oak(0.55));
    for (let j = 0; j < 3; j++) k.move(p.x, p.y - 0.12 + j * 0.03, p.z, () => k.lathe([[0.06, -0.015], [0.068, 0], [0.06, 0.015]], 8, { stuff: 'rope' }));
    const q = top((i + 1) % POLES.many);
    const on = (t: number): THREE.Vector3 => p.clone().lerp(q, t).add(new V(0, -0.62 * 4 * t * (1 - t), 0));
    const many = 14;
    const along = q.clone().sub(p).setY(0).normalize();
    for (let j = 0; j < many; j++) {
      const [a, b] = [on(j / many), on((j + 1) / many)];
      k.beam(a.toArray(), b.toArray(), 0.014, 0.014, { stuff: 'rope' });
      const m = on((j + 0.5) / many);
      if (j % 4 === 2) {
        // A paper lamp in place of every fourth flag.
        k.move(m.x, m.y - 0.15, m.z, () => k.lathe([[0.03, -0.13], [0.085, -0.07], [0.095, 0], [0.085, 0.07], [0.03, 0.13]], 9, { stuff: 'glass', tone: 0.5, glow: 1 }));
        continue;
      }
      const [l, r] = [m.clone().addScaledVector(along, -0.13), m.clone().addScaledVector(along, 0.13)];
      const tip = m.clone().add(new V(0, -0.3, 0));
      k.face([l, r, tip, tip.clone()], { stuff: 'paint', tone: [0.1, 0.5, 0.9][(i * 5 + j) % 3]! });
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = 1.05 + i * 0.42;
    const [x, z] = [Math.cos(a) * 5.7, Math.sin(a) * 5.7];
    k.move(x, lay(x, z) + 0.17, z, () => k.turn('y', -a + Math.PI / 2, () => k.turn('z', Math.PI / 2, () => k.lathe([[0.001, -0.72], [0.19, -0.72], [0.2, 0.72], [0.001, 0.72]], 10, { ...oak(0.35), tone: 0.3 + 0.1 * i }, { sharp: true }))));
  }
}

/** An iron pot on three legs. */
function pot(k: Kit): void {
  const iron: Finish = { stuff: 'iron', tone: 0.9 };
  for (let i = 0; i < 3; i++) k.turn('y', i * 2.094 + 0.5, () => k.beam([0.5, -0.1, 0], [0, 1.45, 0], 0.035, 0.035, oak(0.4)));
  k.beam([0, 1.4, 0], [0, 0.86, 0], 0.014, 0.014, iron);
  k.lathe([[0.001, 0.36], [0.2, 0.38], [0.3, 0.5], [0.31, 0.64], [0.25, 0.76], [0.28, 0.8]], 16, iron);
  k.lathe([[0.27, 0.8], [0.24, 0.76], [0.29, 0.64], [0.24, 0.5]], 16, iron, { inside: true });
  for (let i = 0; i < 6; i++) k.turn('y', i * 1.05, () => k.beam([0.05, 0.12, 0], [0.32, 0.03, 0], 0.07, 0.06, oak(0.12)));
}
function stew(k: Kit): void {
  k.drum(0.255, 0.66, 0.69, 16, { stuff: 'paint', tone: 0.5 });
  for (let i = 0; i < 8; i++) k.move(Math.cos(i * 2.4) * 0.06 * Math.sqrt(i) * 1.3, 0.69, Math.sin(i * 2.4) * 0.06 * Math.sqrt(i) * 1.3, () => k.box(0, 0.01, 0, 0.05, 0.04, 0.05, { stuff: i % 2 ? 'limewash' : 'cane' }));
}

function paper(k: Kit): void {
  k.lathe([[0.13, -0.26], [0.17, -0.1], [0.19, 0.1], [0.17, 0.24], [0.1, 0.31], [0.001, 0.33]], 10, { stuff: 'glass', tone: 0.5, glow: 1 });
  k.lathe([[0.135, -0.275], [0.135, -0.25]], 10, { stuff: 'cane' });
}

function basket(k: Kit): void {
  k.lathe([[0.001, 0], [0.26, 0], [0.34, 0.34], [0.36, 0.36], [0.32, 0.36], [0.25, 0.05], [0.001, 0.05]], 14, { stuff: 'rope' });
  for (let i = 0; i < 4; i++) k.move(Math.cos(i * 1.57) * 0.14, 0.4, Math.sin(i * 1.57) * 0.14, () => k.turn('x', 0.3, () => k.lathe([[0.1, -0.16], [0.13, 0], [0.1, 0.14], [0.001, 0.16]], 8, { stuff: 'limewash', tone: 0.9 })));
}

/** From the button under the chin out to the scroll, along x, with the strings on top. */
function fiddle(k: Kit): void {
  const body: Finish = { stuff: 'wood', tone: 0.62 };
  const half = (x: number): number => (0.088 - 0.03 * Math.exp(-(((x - 0.17) / 0.045) ** 2))) * Math.sqrt(clamp(1 - Math.abs((x - 0.175) / 0.178) ** 5)) + 0.002;
  const n = 14;
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * 0.35, ((i + 1) / n) * 0.35];
    k.face([new V(a, 0.018, half(a)), new V(b, 0.018, half(b)), new V(b, 0.018, -half(b)), new V(a, 0.018, -half(a))], body);
    k.face([new V(a, -0.018, -half(a)), new V(b, -0.018, -half(b)), new V(b, -0.018, half(b)), new V(a, -0.018, half(a))], body);
    for (const s of [1, -1]) k.face([new V(a, -0.018, s * half(a)), new V(b, -0.018, s * half(b)), new V(b, 0.018, s * half(b)), new V(a, 0.018, s * half(a))], oak(0.35));
  }
  k.beam([0.2, 0.026, 0], [0.6, 0.03, 0], 0.024, 0.016, oak(0.05));
  k.box(0.61, 0.022, 0, 0.05, 0.035, 0.022, oak(0.3));
  k.box(0.17, 0.03, 0, 0.006, 0.028, 0.045, oak(0.8));
}
function bow(k: Kit): void {
  k.beam([-0.06, 0, 0], [0.62, 0.02, 0], 0.008, 0.008, oak(0.4));
  k.beam([-0.03, -0.022, 0], [0.61, -0.005, 0], 0.01, 0.002, { stuff: 'limewash', tone: 0.9 });
}
/** A frame drum lying flat, its skin upwards. */
function drum(k: Kit): void {
  k.lathe([[0.21, -0.04], [0.215, 0.04]], 20, oak(0.55));
  k.lathe([[0.2, 0.04], [0.2, -0.04]], 20, oak(0.3), { inside: true });
  k.drum(0.212, 0.036, 0.042, 20, { stuff: 'cloth', tone: 1 });
}
function whistle(k: Kit): void {
  k.beam([0, 0, 0], [0.3, 0, 0], 0.014, 0.014, { stuff: 'brass', tone: 0.8 });
}

const SPARK_VERTEX = /* glsl */ `out vec2 vAt; out float vHot; void main(){ float n=float(gl_InstanceID); float r=fract(sin(n*12.99)*437.5),q=fract(sin(n*78.2)*915.3); float t=fract(uTime*(.22+.2*r)+q); vec3 p=(modelMatrix*vec4(0.,0.,0.,1.)).xyz; float a=n*2.4; p+=vec3(cos(a),0.,sin(a))*(.25+.5*t*r); p.y+=.5+t*(3.+3.5*q); p.xz+=uWind.xy*t*t*(1.+4.*uWind.z)+vec2(sin(t*9.+n),cos(t*8.+n*2.))*.22*t; vAt=uv*2.-1.; vHot=(1.-t)*step(.04,t);
  vec3 v=normalize(uCamPos-p),x=normalize(cross(vec3(0.,1.,0.),v)),y=cross(v,x); p+=(x*vAt.x+y*vAt.y)*.022; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const SPARK_FRAGMENT = /* glsl */ `in vec2 vAt; in float vHot; layout(location=0) out vec4 o; uniform float uBright; void main(){ float d=1.-dot(vAt,vAt); if(d<=0.) discard; o=vec4(vec3(1.,.42,.1)*d*vHot*uBright,0.); }`;

/** The festival ground, its fire, and the lanterns that go up from it. */
export class FestModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  readonly airs = new THREE.Group();
  private made: { site: number; hearth: Part; ground: Part } | null = null;
  private readonly kindling: Part;
  private readonly pyre: Part;
  private readonly embers: Part;
  private readonly pot: Part;
  private readonly stew: Part;
  private readonly basket: Part;
  private readonly papers: Copies;
  private readonly tools: Record<'fiddle' | 'bow' | 'drum' | 'whistle', Part>;
  private readonly flames = [makeFlame(), makeFlame(), makeFlame()];
  private readonly smoke = makeSmoke(1)[0]!;
  private readonly steam = makeSmoke(1, 8)[0]!;
  private readonly sparks: THREE.Mesh;
  private heat = 0;

  constructor() {
    const part = (make: (k: Kit) => void, name: string): Part => {
      const k = new Kit();
      make(k);
      return this.add(new Part(k, name, { twoSided: true }));
    };
    this.kindling = part(kindling, 'kindling');
    this.pyre = part(pyre, 'festival wood');
    this.embers = part(embers, 'embers');
    this.pot = part(pot, 'festival pot');
    this.stew = part(stew, 'stew');
    this.basket = part(basket, 'basket of lanterns');
    this.tools = { fiddle: part(fiddle, 'fiddle'), bow: part(bow, 'bow'), drum: part(drum, 'drum'), whistle: part(whistle, 'whistle') };
    const k = new Kit();
    paper(k);
    this.papers = new Copies(k, 'paper lantern', 24);
    this.papers.lit(1);
    this.group.add(this.papers.mesh);
    const quad = new THREE.PlaneGeometry(1, 1);
    const many = new THREE.InstancedBufferGeometry();
    many.setAttribute('position', quad.attributes.position!);
    many.setAttribute('uv', quad.attributes.uv!);
    many.setIndex(quad.index);
    many.instanceCount = 46;
    this.sparks = new THREE.Mesh(many, makeMaterial({
      name: 'sparks', vertex: SPARK_VERTEX, fragment: SPARK_FRAGMENT, uniforms: { uBright: { value: 6 } },
      params: { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor },
    }));
    this.sparks.frustumCulled = this.sparks.visible = false;
    this.sparks.renderOrder = 9;
    this.flames.forEach((f, i) => f.scale.setScalar([4.6, 3.3, 2.7][i]!));
    this.smoke.scale.setScalar(2.6);
    this.airs.add(...this.flames, this.smoke, this.steam, this.sparks);
  }

  private add(p: Part): Part {
    p.put(null);
    this.group.add(p.mesh);
    this.shadows.add(p.shadow);
    return p;
  }

  /** Stones and poles follow the sand, so they are made for the site. */
  private settle(fest: Fest): NonNullable<FestModel['made']> {
    const { site } = fest.state;
    if (this.made?.site === site) return this.made;
    const { at } = fest;
    const lay: Lay = (x, z) => fest.spot(Math.atan2(z, x), Math.hypot(x, z)).y - at.y;
    const build = (make: (k: Kit, lay: Lay) => void): THREE.BufferGeometry => {
      const k = new Kit();
      make(k, lay);
      return k.build();
    };
    if (this.made) {
      this.made.site = site;
      this.made.hearth.reshape(build(hearth));
      this.made.ground.reshape(build(ground));
    } else this.made = { site, hearth: this.add(new Part(build(hearth), 'ring of stones')), ground: this.add(new Part(build(ground), 'bunting', { twoSided: true })) };
    return this.made;
  }

  /** How bright the fire is, 0 to 1. */
  get glow(): number {
    return this.heat;
  }

  update(dt: number, fest: Fest, engine: Engine, figure: (who: Reveller) => Figure | null): void {
    const { at, state, on } = fest;
    const eye = engine.camera.position;
    const far = Math.hypot(eye.x - at.x, eye.z - at.z);
    const near = far < 420;
    const made = this.settle(fest);
    const put = (p: Part, when: boolean, q: { x: number; y: number; z: number } = at, turn = 0): void => p.put(near && when ? new THREE.Matrix4().makeRotationY(turn).setPosition(q.x, q.y, q.z) : null);
    const up = state.built >= 1;
    this.heat = dt > 0 ? damp(this.heat, on ? 1 : 0, on ? 0.9 : 0.5, dt) : Number(on);
    put(made.hearth, true);
    put(made.ground, up);
    put(this.kindling, !up);
    put(this.pyre, up && (state.laid || on) && (!on || fest.state.lit !== null));
    put(this.embers, up && !state.laid && !on);
    const [kettle, lamps] = [fest.spot(POT.a, POT.far), fest.spot(BASKET.a, BASKET.far)];
    put(this.pot, up, kettle);
    put(this.stew, up && state.pot.length > 0, kettle);
    put(this.basket, up, lamps);
    const night = G.uNight.value;
    made.ground.lit(on ? 0.25 + 1.1 * night : 0);
    const dim = (0.8 / engine.post.exposure) ** 0.8;
    const lit = this.heat > 0.03 && near;
    this.flames.forEach((f, i) => {
      f.visible = lit;
      f.position.set(at.x + [0, 0.28, -0.3][i]! , at.y + 0.02, at.z + [0, 0.24, 0.18][i]!);
      f.scale.setScalar([4.6, 3.3, 2.7][i]! * (0.35 + 0.65 * this.heat));
      (f.material as THREE.ShaderMaterial).uniforms.uBright!.value = 1.5 * dim * this.heat;
    });
    this.sparks.visible = lit && far < 200;
    (this.sparks.material as THREE.ShaderMaterial).uniforms.uBright!.value = 5 * dim * this.heat;
    for (const o of [...this.flames, this.sparks]) o.updateMatrix();
    this.sparks.position.set(at.x, at.y, at.z);
    this.smoke.visible = lit;
    this.smoke.position.set(at.x, at.y + 2.2, at.z);
    this.steam.visible = near && on && state.pot.length > 0 && far < 60;
    this.steam.scale.setScalar(0.3);
    this.steam.position.set(kettle.x, kettle.y + 0.75, kettle.z);

    const sky = fest.papers.filter((p) => Math.hypot(p.x - eye.x, p.z - eye.z) < 900);
    this.papers.place(sky.map((p) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.08 * Math.sin(p.age * 0.9 + p.seed), p.seed * 3 + p.age * 0.1, 0.08 * Math.cos(p.age * 0.7 + p.seed))).scale(new V(1, 1, 1).multiplyScalar(1.15 * clamp((PAPER_LASTS - p.age) / 20))).setPosition(p.x, p.y, p.z)));
    this.papers.lit(1.5 * dim);

    for (const t of Object.values(this.tools)) t.put(null);
    if (!on || far > 90) return;
    for (const who of fest.party) {
      const act = fest.part(who)?.act;
      const f = act === 'fiddle' || act === 'drum' || act === 'pipe' ? figure(who) : null;
      if (f) this.play(act!, f);
    }
  }

  private play(act: string, f: Figure): void {
    const [r, l] = [new V().setFromMatrixPosition(f.right), new V().setFromMatrixPosition(f.left)];
    const on = (x: number, y: number, z: number): THREE.Vector3 => new V(x, y, z).applyMatrix4(f.back);
    const along = (from: THREE.Vector3, to: THREE.Vector3, up = new V(0, 1, 0)): THREE.Matrix4 => {
      const x = to.clone().sub(from).normalize();
      const y = up.clone().addScaledVector(x, -up.dot(x)).normalize();
      return new THREE.Matrix4().makeBasis(x, y, new V().crossVectors(x, y)).setPosition(from);
    };
    if (act === 'fiddle') {
      const chin = on(-0.075, 1.425, -0.115);
      const m = along(chin, l);
      this.tools.fiddle.put(m);
      const string = new V(0.215, 0.05, 0).applyMatrix4(m);
      this.tools.bow.put(along(r, string));
    } else if (act === 'drum') {
      const c = l.clone().lerp(r, 0.3);
      const n = r.clone().sub(l).normalize();
      const x = new V(0, 1, 0).addScaledVector(n, -n.y).normalize();
      this.tools.drum.put(new THREE.Matrix4().makeBasis(x, n, new V().crossVectors(x, n)).setPosition(c));
    } else this.tools.whistle.put(along(on(0, 1.5, -0.13), l.clone().lerp(r, 0.5)));
  }
}
