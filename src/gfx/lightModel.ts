import * as THREE from 'three';
import { clamp } from '../core/math.ts';
import { NOTCHES, PANELS, STAIR_GAP, STORE, TOWER, UNDER_STAIR, type Light } from '../game/light.ts';
import type { Thing } from '../game/save.ts';
import { LAMP_WORKS, WORKS_APART } from '../game/story.ts';
import { LIGHT, THING_SPOTS } from '../world/layout.ts';
import type { Ground } from '../world/terrain.ts';
import { Part } from './craft.ts';
import type { Engine } from './engine.ts';
import { G, makeMaterial } from './globals.ts';
import { Kit, type Finish } from './kit.ts';

const IN = 0.42;
const { inner, foot, deck, rise, room, rail, door, doorHalf, stairFrom, hatch, hatchHalf, shaft } = TOWER;
const HEAD = 3.35;
/** Middle of the lens above the deck. */
const LENS_Y = 2.15;
const LENS_R = 0.62;
const PANE = { w: 0.84, h: 1.44 } as const;

const wall = (y: number): number => foot - 1.0 * (y / deck) ** 0.8;
const brass = (sky = 0.7): Finish => ({ stuff: 'brass', sky });
const iron = (sky = 1): Finish => ({ stuff: 'iron', sky });

/** Direction and height of the small windows up the stair. */
const WINDOWS = [[2.7, 3.4], [4.6, 6.4], [0.3, 9.1], [2.2, 12.2], [4.2, 15.2], [6.0, 18.0]] as const;

function tower(): Kit {
  const k = new Kit();
  const lime: Finish = { stuff: 'limewash', tone: 0.9 };
  const inside: Finish = { stuff: 'limewash', sky: IN };
  const gap = doorHalf / foot;
  const around = { from: door + gap, to: door + Math.PI * 2 - gap };
  const ring = (y: number): [number, number] => [wall(y), y];
  k.lathe([[foot + 0.32, -2.5], [foot + 0.3, 0.1], [foot + 0.06, 0.34], ring(0.36), ring(2.25)], 44, lime, around);
  k.lathe([ring(2.2), ring(5), ring(8)], 44, lime);
  // One broad painted band, so that it can be told from other towers by day.
  k.lathe([ring(8), ring(11), ring(13.6)], 44, { stuff: 'paint', tone: 0.5 });
  k.lathe([ring(13.6), ring(17), ring(deck - 1.5)], 44, lime);
  k.lathe([ring(deck - 1.5), [wall(deck) + 0.1, deck - 1.1], [rail + 0.05, deck - 0.24], [rail + 0.12, deck - 0.2], [rail + 0.12, deck]], 44, { stuff: 'stone', tone: 0.8 });
  k.lathe([[inner, 0], [inner, 2.25]], 40, inside, { ...around, inside: true });
  k.lathe([[inner, 2.2], [inner, deck + 0.01]], 40, inside, { inside: true });
  k.lathe([[0.001, 0.02], [inner + 0.02, 0.02]], 36, { stuff: 'stone', tone: 0.4, sky: IN + 0.05 }, { inside: true, sharp: true });
  k.lathe([[shaft, 0], [shaft, deck + 0.02]], 20, { stuff: 'limewash', sky: IN }, {});

  // The doorway and its door, standing open.
  k.turn('y', -door, () => {
    const mid = (inner + foot) / 2;
    const deep = foot - inner + 0.3;
    for (const s of [-1, 1]) k.box(mid, 1.1, s * (doorHalf + 0.08), deep, 2.5, 0.2, { stuff: 'stone', tone: 0.75, sky: 0.8 });
    k.box(mid, 2.28, 0, deep + 0.1, 0.26, doorHalf * 2 + 0.56, { stuff: 'stone', tone: 0.75, sky: 0.8 });
    k.box(foot + 0.45, -0.05, 0, 0.9, 0.2, 1.8, { stuff: 'stone', tone: 0.6 });
    k.move(foot + 0.05, 0, doorHalf + 0.05, () => k.turn('y', -0.35, () => {
      for (let i = 0; i < 6; i++) k.box(0.05, 1.08, 0.1 + i * 0.195, 0.05, 2.02, 0.185, { stuff: 'paint', tone: 0.5 });
      for (const y of [0.4, 1.7]) k.box(0.09, y, 0.6, 0.035, 0.09, 1.14, iron());
    }));
  });

  // The stair winds round the shaft that the weight falls down.
  const steps = Math.round((deck / rise) * 17);
  const wide = inner - shaft;
  for (let i = 0; i < steps; i++) {
    const a = stairFrom + (i / 17) * Math.PI * 2;
    const y = ((i + 0.5) / 17) * rise;
    if (y > deck - 0.05) break;
    k.turn('y', -a - Math.PI / 17, () => k.move(shaft + wide / 2, y - 0.09, 0, () => {
      const f: Finish = { stuff: 'stone', tone: 0.6 + ((i * 7) % 5) * 0.06, sky: IN + 0.05 };
      // A tread is a wedge: narrow at the shaft and broad at the wall.
      const n = Math.tan(Math.PI / 17) * 1.04;
      const V = THREE.Vector3;
      const at = (r: number, s: number, h: number): THREE.Vector3 => new V(r - wide / 2, h, s * n * (r + shaft));
      const [p, q] = [0, wide];
      k.face([at(p, 1, 0.09), at(q, 1, 0.09), at(q, -1, 0.09), at(p, -1, 0.09)], f, i);
      // The keeper painted the edges white, to find them in the dark; feet have worn the middle bare.
      const paint: Finish = { stuff: 'limewash', tone: 0.95, sky: IN + 0.08 };
      for (const [u, w] of [[p + 0.02, wide * 0.3], [wide * 0.68, q - 0.02]] as const) {
        const edge = (r: number, off: number, h: number): THREE.Vector3 => at(r, -1, h).add(new V(0, 0, off));
        k.face([edge(u, 0.075, 0.093), edge(w, 0.075, 0.093), edge(w, -0.003, 0.093), edge(u, -0.003, 0.093)], paint, i);
        k.face([edge(w, -0.003, 0.05), edge(u, -0.003, 0.05), edge(u, -0.003, 0.093), edge(w, -0.003, 0.093)], paint, i);
      }
      k.face([at(p, -1, -0.12), at(q, -1, -0.12), at(q, 1, -0.12), at(p, 1, -0.12)], { ...f, tone: 0.3 }, i);
      k.face([at(q, -1, -0.12), at(p, -1, -0.12), at(p, -1, 0.09), at(q, -1, 0.09)], f, i);
      k.face([at(p, 1, -0.12), at(q, 1, -0.12), at(q, 1, 0.09), at(p, 1, 0.09)], f, i);
    }));
  }
  // Boards close off the space where the first steps are too low to stand under.
  k.turn('y', -(stairFrom + UNDER_STAIR - 0.12), () => {
    for (let i = 0; i < 7; i++) k.box(shaft + 0.12 + i * 0.235, 1.0, 0, 0.225, 2.0, 0.05, { stuff: 'wood', tone: 0.4 + (i % 3) * 0.12, sky: IN });
    for (const y of [0.5, 1.5]) k.box(shaft + wide / 2, y, 0.05, wide, 0.12, 0.05, { stuff: 'wood', tone: 0.35, sky: IN });
  });
  // A rope to hold on to.
  for (let i = 0; i < steps; i += 2) {
    const at = (j: number): readonly [number, number, number] => {
      const a = stairFrom + (j / 17) * Math.PI * 2;
      return [Math.cos(a) * (inner - 0.09), (j / 17) * rise + 0.95, Math.sin(a) * (inner - 0.09)];
    };
    if ((i / 17) * rise > deck - 1.4) break;
    k.beam(at(i), at(i + 2), 0.028, 0.028, { stuff: 'rope', sky: IN });
  }
  for (const [angle, y] of WINDOWS) {
    k.turn('y', -angle, () => {
      const r = wall(y);
      k.box(r + 0.02, y, 0, 0.2, 1.06, 0.72, { stuff: 'stone', tone: 0.8 });
      k.box(r + 0.09, y, 0, 0.1, 0.84, 0.5, { stuff: 'glass', glow: 5 });
      k.box(r + 0.15, y, 0, 0.04, 0.84, 0.045, { stuff: 'paint', tone: 0.9 });
      k.box(r + 0.15, y, 0, 0.04, 0.045, 0.5, { stuff: 'paint', tone: 0.9 });
      k.box(inner + 0.02, y, 0, 0.08, 0.86, 0.52, { stuff: 'glass', sky: IN, glow: 1 });
      for (const s of [-1, 1]) k.box(inner, y, s * 0.3, 0.08, 1.0, 0.1, { stuff: 'stone', tone: 0.7, sky: IN });
    });
  }

  // The deck, with the stair's opening left out.
  const from = stairFrom;
  const to = stairFrom + Math.PI * 2 - STAIR_GAP;
  const boards: Finish = { stuff: 'stone', tone: 0.62 };
  k.lathe([[inner - 0.02, deck], [shaft, deck]], 40, { ...boards, sky: 0.75 }, { from, to, sharp: true });
  k.lathe([[shaft, deck - 0.16], [inner, deck - 0.16]], 40, { stuff: 'wood', tone: 0.35, sky: IN }, { from, to, sharp: true });
  k.lathe([[rail + 0.12, deck], [inner - 0.02, deck]], 48, boards, { sharp: true });
  for (const a of [from, to]) {
    k.turn('y', -a, () => k.box((inner + shaft) / 2, deck - 0.09, 0, inner - shaft, 0.18, 0.05, { stuff: 'stone', tone: 0.5, sky: 0.6 }));
  }
  // A rail along the open side of the stair.
  k.turn('y', -to, () => {
    for (const r of [shaft + 0.15, (inner + shaft) / 2]) k.beam([r, deck, 0], [r, deck + 0.95, 0], 0.035, 0.035, iron(0.7));
    for (const h of [0.5, 0.95]) k.beam([shaft + 0.02, deck + h, 0], [inner - 0.05, deck + h, 0], 0.03, 0.03, iron(0.7));
  });

  // The gallery rail.
  const posts = 26;
  for (let i = 0; i < posts; i++) {
    const p = (j: number, h: number): readonly [number, number, number] => {
      const a = (j / posts) * Math.PI * 2;
      return [Math.cos(a) * rail, deck + h, Math.sin(a) * rail];
    };
    k.beam(p(i, 0), p(i, 1.08), 0.045, 0.045, iron());
    k.beam(p(i, 1.08), p(i + 1, 1.08), 0.06, 0.045, iron());
    for (const h of [0.38, 0.72]) k.beam(p(i, h), p(i + 1, h), 0.026, 0.026, iron());
  }

  // The lamp room: a low wall, bars where the panes are, and a copper roof.
  const cut = hatchHalf / room;
  const span = { from: hatch + cut, to: hatch + Math.PI * 2 - cut };
  k.lathe([[room + 0.07, deck], [room + 0.07, deck + 0.75]], 32, { stuff: 'paint', tone: 0.9 }, span);
  k.lathe([[room - 0.05, deck], [room - 0.05, deck + 0.75]], 32, { stuff: 'paint', tone: 0.9, sky: 0.7 }, { ...span, inside: true });
  k.lathe([[room + 0.1, deck + 0.75], [room - 0.08, deck + 0.75]], 32, { stuff: 'wood', tone: 0.5 }, { ...span, sharp: true });
  const bars = 14;
  for (let i = 0; i < bars; i++) {
    const a = hatch + cut + 0.02 + (i / (bars - 1)) * (Math.PI * 2 - cut * 2 - 0.04);
    k.turn('y', -a, () => k.box(room, deck + 0.75 + (HEAD + 0.4 - 0.75) / 2, 0, 0.07, HEAD + 0.4 - 0.75, 0.05, { stuff: 'paint', tone: 0.9 }));
  }
  for (const h of [2.05, HEAD + 0.38]) k.lathe([[room + 0.03, deck + h - 0.03], [room + 0.03, deck + h + 0.03], [room - 0.03, deck + h + 0.03], [room - 0.03, deck + h - 0.03], [room + 0.03, deck + h - 0.03]], 32, { stuff: 'paint', tone: 0.9 }, { ...(h < 3 ? span : {}), sharp: true });
  const y = deck + HEAD + 0.4;
  const roof: (readonly [number, number])[] = [[room + 0.35, y - 0.12], [room + 0.36, y], [2.2, y + 0.5], [1.45, y + 1.05], [0.6, y + 1.38], [0.3, y + 1.45], [0.28, y + 1.75]];
  k.lathe(roof, 36, { stuff: 'paint', tone: 0.5 });
  k.lathe(roof.slice(0, 6).map(([r, h]) => [r - 0.06, h - 0.05] as const), 28, { stuff: 'paint', tone: 0.9, sky: 0.65 }, { inside: true });
  k.lathe([[0.001, y + 1.62], [0.26, y + 1.72], [0.36, y + 1.98], [0.26, y + 2.24], [0.001, y + 2.34]], 14, brass(1));
  k.drum(0.025, y + 2.3, y + 3.5, 6, iron());
  // A vane on the rod, with its arrow and tail.
  k.move(0, y + 3.0, 0, () => {
    k.beam([-0.55, 0, 0], [0.6, 0, 0], 0.035, 0.035, iron());
    k.box(-0.5, 0, 0, 0.34, 0.3, 0.015, iron());
    k.box(0.6, 0, 0, 0.14, 0.12, 0.02, iron());
  });

  // The clockwork's iron table under the lens.
  k.lathe([[shaft + 0.06, deck], [shaft + 0.06, deck + 0.12], [0.5, deck + 0.2], [0.46, deck + 0.95], [shaft + 0.04, deck + 1.08], [shaft + 0.04, deck + 1.2], [0.001, deck + 1.2]], 20, { stuff: 'paint', tone: 0.1, sky: 0.7 });
  const works = (quarter: number, fn: () => void): void => {
    k.turn('y', -(LAMP_WORKS + quarter * WORKS_APART), fn);
  };
  works(1.5, () => k.move(0.56, deck + 0.82, 0, () => k.turn('z', 0.25, () => k.box(0, 0, 0, 0.02, 0.17, 0.32, brass()))));
  // The front of the clock: a brass plate with wheels behind it.
  works(2, () => {
    k.box(0.5, deck + 0.62, 0, 0.05, 0.56, 0.52, brass());
    for (const [z, h, teeth] of [[-0.1, 0.72, 11], [0.12, 0.56, 7]] as const) {
      k.move(0.55, deck + h, z, () => k.turn('z', Math.PI / 2, () => k.gear(teeth, 0.012, 0.03, brass())));
    }
  });
  works(3, () => {
    k.box(0.5, deck + 0.62, 0, 0.05, 0.4, 0.3, brass());
    k.box(0.62, deck + 0.42, 0, 0.24, 0.03, 0.2, brass());
  });

  // The keeper's store: a low stone house against the tower's lee side.
  k.move(STORE.x, 0, STORE.z, () => k.turn('y', STORE.turn, () => {
    const { w, d } = STORE;
    const h = 2.15;
    k.box(0, h / 2 - 0.4, 0, w, h + 0.8, d, lime);
    const slate: Finish = { stuff: 'shingle' };
    const V = THREE.Vector3;
    for (const s of [-1, 1]) {
      const c = [new V(-s * (w / 2 + 0.25), h - 0.1, s * (d / 2 + 0.3)), new V(s * (w / 2 + 0.25), h - 0.1, s * (d / 2 + 0.3)), new V(s * (w / 2 + 0.25), h + 1.35, 0), new V(-s * (w / 2 + 0.25), h + 1.35, 0)];
      k.face(c, slate);
      k.face([c[1]!, c[0]!, c[3]!, c[2]!].map((v) => v.clone().add(new V(0, -0.1, 0))), { stuff: 'wood', tone: 0.3 });
      const g = [new V(s * w / 2, h - 0.05, s * d / 2), new V(s * w / 2, h - 0.05, -s * d / 2), new V(s * w / 2, h + 1.27, 0), new V(s * w / 2, h + 1.27, 0)];
      k.face(g, lime);
    }
    k.box(1.7, h + 1.35, 0, 0.62, 1.1, 0.62, { stuff: 'stone', tone: 0.7 });
    k.box(-0.5, 0.95, d / 2 + 0.03, 0.96, 2.0, 0.1, { stuff: 'paint', tone: 0.1 });
    for (const x of [-1.9, 1.25]) {
      k.box(x, 1.2, d / 2 + 0.02, 0.8, 0.86, 0.1, { stuff: 'paint', tone: 0.9 });
      k.box(x, 1.2, d / 2 + 0.05, 0.62, 0.68, 0.08, { stuff: 'glass', glow: 5 });
    }
    k.drum(0.4, -0.2, 0.92, 14, { stuff: 'wood', tone: 0.45 });
  }));
  return k;
}

/** One glass panel in its brass frame, standing on its lower edge, facing +z. */
function pane(sky = 0.85): Kit {
  const k = new Kit();
  const { w, h } = PANE;
  const V = THREE.Vector3;
  const glass: Finish = { stuff: 'lens', sky, glow: 1 };
  k.face([new V(-w / 2, -h / 2, 0.02), new V(w / 2, -h / 2, 0.02), new V(w / 2, h / 2, 0.02), new V(-w / 2, h / 2, 0.02)], glass);
  k.face([new V(w / 2, -h / 2, -0.02), new V(-w / 2, -h / 2, -0.02), new V(-w / 2, h / 2, -0.02), new V(w / 2, h / 2, -0.02)], glass);
  for (const s of [-1, 1]) {
    k.box((s * w) / 2, 0, 0, 0.05, h + 0.05, 0.08, brass(sky));
    k.box(0, (s * h) / 2, 0, w + 0.05, 0.05, 0.08, brass(sky));
  }
  return k;
}

/** The turning part: table, frame and lamp; the panes hang on it. */
function carriage(): Kit {
  const k = new Kit();
  const { h } = PANE;
  k.drum(0.62, -h / 2 - 0.16, -h / 2 - 0.05, 24, brass());
  k.lathe([[0.66, h / 2 + 0.03], [0.5, h / 2 + 0.2], [0.16, h / 2 + 0.34], [0.12, h / 2 + 0.5]], 16, brass());
  for (let i = 0; i < 4; i++) k.turn('y', (i * Math.PI) / 2 + Math.PI / 4, () => k.beam([0.61, -h / 2, 0], [0.61, h / 2, 0], 0.05, 0.05, brass()));
  k.drum(0.09, -h / 2, -0.18, 10, brass());
  k.drum(0.055, -0.18, 0.16, 10, { stuff: 'glass', glow: 90, sky: 0.7 });
  return k;
}

function crank(): Kit {
  const k = new Kit();
  k.turn('z', Math.PI / 2, () => k.drum(0.022, -0.16, 0, 8, iron()));
  k.box(0.15, 0.09, 0, 0.03, 0.22, 0.035, iron());
  k.turn('z', Math.PI / 2, () => k.move(0.18, 0, 0, () => k.drum(0.026, -0.3, -0.15, 8, { stuff: 'wood', tone: 0.6 })));
  return k;
}

/** Two brass balls that swing out as they spin faster. */
function governor(out: number): Kit {
  const k = new Kit();
  k.drum(0.014, 0, 0.42, 8, iron());
  const r = 0.07 + out * 0.09;
  const y = 0.13 + out * 0.09;
  for (const s of [-1, 1]) {
    k.beam([0, 0.38, 0], [s * r, y, 0], 0.013, 0.013, brass());
    k.beam([0, 0.03, 0], [s * r, y, 0], 0.011, 0.011, brass());
    k.move(s * r, y, 0, () => k.lathe([[0.001, -0.04], [0.03, -0.028], [0.041, 0], [0.03, 0.028], [0.001, 0.04]], 10, brass()));
  }
  return k;
}

function oilCan(): Kit {
  const k = new Kit();
  k.drum(0.15, 0, 0.3, 14, { stuff: 'paint', tone: 0.1 });
  k.lathe([[0.15, 0.3], [0.05, 0.4], [0.045, 0.47]], 14, brass(1));
  k.beam([0.1, 0.32, 0], [0.32, 0.5, 0], 0.035, 0.035, brass(1));
  k.beam([-0.13, 0.1, 0], [-0.24, 0.24, 0], 0.025, 0.025, iron());
  k.beam([-0.24, 0.24, 0], [-0.1, 0.37, 0], 0.025, 0.025, iron());
  return k;
}

const BEAM_VERTEX = /* glsl */ `
uniform float uLong,uWide; out vec3 vPos; out vec2 vAt; out float vEdge;
void main(){ float t=position.x; float r=mix(.42,uWide,t); vec3 p=vec3(position.y*r,position.z*r,t*uLong+.7); vec4 w=modelMatrix*vec4(p,1.); vPos=w.xyz; vec3 n=normalize(mat3(modelMatrix)*vec3(position.y,position.z,-uWide/uLong)); vec3 v=normalize(uCamPos-w.xyz); vec3 axis=normalize((modelMatrix*vec4(0.,0.,1.,0.)).xyz);
  /* The cone's sides fade out where they are seen edge on, so it has no outline. */
  vec3 f=v-axis*dot(v,axis); float l=length(f); vEdge=l>1e-4?abs(dot(n,f/l)):1.; vAt=vec2(t,l); gl_Position=projectionMatrix*viewMatrix*w; }`;
/** Drawn over the finished air, so it does its own hiding behind things and its own fading into the haze. */
const BEAM_FRAGMENT = /* glsl */ `
in vec3 vPos; in vec2 vAt; in float vEdge; layout(location=0) out vec4 o; uniform float uBright; uniform sampler2D uSceneDepth;
void main(){ if(texelFetch(uSceneDepth,ivec2(gl_FragCoord.xy),0).r<gl_FragCoord.z) discard; float d=vAt.x,far=distance(vPos,uCamPos); float a=pow(vEdge,2.6)*exp(-d*3.4)*smoothstep(1.,.45,d)/(1.+d*14.); float dust=.75+.5*vnoise(vPos.xz*.05+uTime*.12);
  a*=dust*smoothstep(.4,34.,far)*smoothstep(.02,.6,vAt.y)*min(6.,.55+uMist.x*900.+.45*uHaze)*exp(-far*(uMist.x*.5+.00012*uHaze)); o=vec4(vec3(1.,.83,.56)*a*uBright,1.); }`;

const FLARE_VERTEX = /* glsl */ `uniform vec3 uAt; uniform float uSize; out vec2 vAt;
void main(){ vAt=position.xy; vec4 c=viewMatrix*vec4(uAt,1.); float d=-c.z; c.xy+=position.xy*uSize*(1.2+d*.05); c.z+=1.2; gl_Position=projectionMatrix*c; }`;
const FLARE_FRAGMENT = /* glsl */ `in vec2 vAt; layout(location=0) out vec4 o; uniform float uBright; uniform sampler2D uSceneDepth;
void main(){ if(texelFetch(uSceneDepth,ivec2(gl_FragCoord.xy),0).r<gl_FragCoord.z) discard; float r=length(vAt); float a=exp(-r*r*9.)*.6+.012/(r*r+.02)*smoothstep(1.,.3,r)+exp(-abs(vAt.y)*40.)*smoothstep(1.,.0,abs(vAt.x))*.35; o=vec4(vec3(1.,.80,.50)*a*uBright,1.); }`;

/** The Skerry Light, and the beams it throws. */
export class LightModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  readonly beams = new THREE.Scene();
  private readonly tower = new Part(tower(), 'light tower');
  private readonly carriage = new Part(carriage(), 'lens carriage');
  private readonly panes: Part[] = [];
  private readonly loose = new Part(pane(1), 'loose lens panel');
  private readonly oil = new Part(oilCan(), 'oil can');
  private readonly crank = new Part(crank(), 'crank');
  private readonly governors: Part[] = [];
  private readonly cones: THREE.Mesh[] = [];
  private readonly beamMaterial: THREE.ShaderMaterial;
  private readonly flare: THREE.Mesh;
  private readonly flareMaterial: THREE.ShaderMaterial;
  private readonly base = new THREE.Matrix4().makeTranslation(LIGHT.x, LIGHT.y, LIGHT.z);
  private readonly middle = new THREE.Vector3(LIGHT.x, LIGHT.y + deck + LENS_Y, LIGHT.z);
  private wound = 0;
  private winding = 0;

  constructor(ground: Ground) {
    // Whoever draws the beams fills this in with the depth of the finished picture.
    this.beams.userData.depth = { value: null };
    for (let i = 0; i < PANELS; i++) this.panes.push(new Part(pane(), `lens panel ${i}`));
    NOTCHES.forEach((_, i) => this.governors.push(new Part(governor(i / (NOTCHES.length - 1)), `governor ${i}`)));
    for (const p of [this.tower, this.carriage, ...this.panes, this.loose, this.oil, this.crank, ...this.governors]) {
      this.group.add(p.mesh);
      this.shadows.add(p.shadow);
    }
    this.tower.put(this.base);
    const { oil, panel } = THING_SPOTS;
    this.oil.put(new THREE.Matrix4().makeTranslation(oil.x, oil.y - 0.02, oil.z).multiply(new THREE.Matrix4().makeRotationY(2.4)));
    this.loose.put(new THREE.Matrix4().makeTranslation(panel.x, ground.height(panel.x, panel.z) + 0.42, panel.z)
      .multiply(new THREE.Matrix4().makeRotationY(2.5)).multiply(new THREE.Matrix4().makeRotationX(-0.95)));

    const cone = new THREE.BufferGeometry();
    const at: number[] = [];
    const index: number[] = [];
    const [rows, sides] = [18, 28];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= sides; i++) at.push((j / rows) ** 2.2, Math.cos((i / sides) * Math.PI * 2), Math.sin((i / sides) * Math.PI * 2));
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < sides; i++) {
        const a = j * (sides + 1) + i;
        index.push(a, a + 1, a + sides + 1, a + 1, a + sides + 2, a + sides + 1);
      }
    }
    cone.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    cone.setIndex(index);
    const glow: Omit<THREE.ShaderMaterialParameters, 'uniforms' | 'vertexShader' | 'fragmentShader'> = {
      transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
    };
    this.beamMaterial = makeMaterial({
      name: 'light beam', vertex: BEAM_VERTEX, fragment: BEAM_FRAGMENT, params: glow,
      uniforms: { uLong: { value: 1500 }, uWide: { value: 34 }, uBright: { value: 0 }, uSceneDepth: this.beams.userData.depth },
    });
    for (let i = 0; i < PANELS; i++) {
      const m = new THREE.Mesh(cone, this.beamMaterial);
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      m.renderOrder = 6;
      this.cones.push(m);
      this.beams.add(m);
    }
    const square = new THREE.BufferGeometry();
    square.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    square.setIndex([0, 1, 2, 0, 2, 3]);
    this.flareMaterial = makeMaterial({
      name: 'light flare', vertex: FLARE_VERTEX, fragment: FLARE_FRAGMENT, params: glow,
      uniforms: { uAt: { value: this.middle }, uSize: { value: 1 }, uBright: { value: 0 }, uSceneDepth: this.beams.userData.depth },
    });
    this.flare = new THREE.Mesh(square, this.flareMaterial);
    this.flare.frustumCulled = false;
    this.flare.renderOrder = 7;
    this.beams.add(this.flare);
  }

  update(light: Light, found: readonly Thing[], exposure: number, eye: THREE.Vector3): void {
    const s = light.state;
    this.oil.mesh.visible = this.oil.shadow.visible = !found.includes('oil');
    this.loose.mesh.visible = this.loose.shadow.visible = !found.includes('panel');
    // From across the island only the lens and its light can be told apart.
    const close = eye.distanceToSquared(this.middle) < 60 * 60;
    for (const p of [this.crank, ...this.governors]) if (!close) p.put(null);
    const hub = this.base.clone().multiply(new THREE.Matrix4().makeTranslation(0, deck + LENS_Y, 0))
      .multiply(new THREE.Matrix4().makeRotationY(-light.turn));
    this.carriage.put(hub);
    this.carriage.lit(s.lit ? 1 : 0);
    const forward = new THREE.Vector3();
    const toEye = eye.clone().sub(this.middle).normalize();
    let facing = 0;
    // Eyes used to the dark see lamps brighter, but not without limit, as with the mill's lantern.
    const k = (0.8 / exposure) ** 0.75;
    this.panes.forEach((p, i) => {
      const here = i > 0 || s.panel;
      const m = hub.clone().multiply(new THREE.Matrix4().makeRotationY((i * Math.PI * 2) / PANELS));
      p.put(here ? m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, LENS_R)) : null);
      p.lit(s.lit ? 3.2 * k : 0);
      const cone = this.cones[i]!;
      cone.visible = here && s.lit;
      cone.matrix.copy(m);
      cone.matrixWorldNeedsUpdate = true;
      forward.set(0, 0, 1).transformDirection(m);
      if (cone.visible) facing = Math.max(facing, clamp((forward.dot(toEye) - 0.985) / 0.015));
    });
    this.beams.visible = s.lit;
    this.beamMaterial.uniforms.uBright!.value = 1.15 * k * (0.12 + 0.88 * G.uNight.value);
    this.flareMaterial.uniforms.uBright!.value = (0.35 + 15 * facing ** 2) * k * (0.3 + 0.7 * G.uNight.value);
    this.flareMaterial.uniforms.uSize!.value = 0.35 + 0.9 * facing;
    this.tower.lit(s.mended ? 0.12 + G.uNight.value * 0.6 : 0.06);
    if (!close) return;
    // The crank goes round while the weight is being wound.
    if (s.wound > this.wound) this.winding += (s.wound - this.wound) * 26;
    this.wound = s.wound;
    const works = (quarter: number): THREE.Matrix4 =>
      this.base.clone().multiply(new THREE.Matrix4().makeRotationY(-(LAMP_WORKS + quarter * WORKS_APART)));
    this.crank.put(works(2).multiply(new THREE.Matrix4().makeTranslation(0.56, deck + 0.62, 0)).multiply(new THREE.Matrix4().makeRotationX(this.winding)));
    this.governors.forEach((g, i) => g.put(i === s.notch
      ? works(3).multiply(new THREE.Matrix4().makeTranslation(0.66, deck + 0.43, 0)).multiply(new THREE.Matrix4().makeRotationY(light.turn * 40))
      : null));
  }

  /** The glow of the lamp, and daylight from whichever window on the stair is nearest. */
  lamps(engine: Engine, light: Light, eye: THREE.Vector3): void {
    engine.lamp(1, LIGHT.x, LIGHT.y + deck + LENS_Y + 0.9, LIGHT.z, light.state.lit ? 16 : 0.01, light.state.lit ? 14 : 0);
    if (Math.hypot(eye.x - LIGHT.x, eye.z - LIGHT.z) > 30) return engine.lamp(2, 0, -999, 0, 0.001, 0);
    const up = eye.y - LIGHT.y - 0.6;
    const [angle, y] = WINDOWS.reduce((a, b) => (Math.abs(b[1] - up) < Math.abs(a[1] - up) ? b : a));
    const day = 1 - G.uNight.value;
    // Fades as you leave one window behind for the next, so that nothing jumps.
    const near = clamp(1.1 - Math.abs(y - up) / 1.36);
    engine.lamp(2, LIGHT.x + Math.cos(angle) * (inner - 0.45), LIGHT.y + y, LIGHT.z + Math.sin(angle) * (inner - 0.45),
      8, 8 * near * (0.12 + 0.88 * day), [0.92, 0.96, 1]);
  }
}
