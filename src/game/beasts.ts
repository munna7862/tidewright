import { clamp, damp, wrapAngle } from '../core/math.ts';
import { hash2 } from '../core/noise.ts';

/** The animals that live with you, and two that live in the forest. */
export type Species = 'hen' | 'goat' | 'cat' | 'cow' | 'calf' | 'deer' | 'rabbit';

/** How each kind moves: metres a second at a stroll and in a hurry, and the room its body needs. */
const GAITS: Record<Species, { walk: number; run: number; body: number; stride: number }> = {
  hen: { walk: 0.55, run: 2.6, body: 0.14, stride: 0.22 },
  goat: { walk: 0.8, run: 3.6, body: 0.34, stride: 0.7 },
  cat: { walk: 0.7, run: 3.8, body: 0.13, stride: 0.42 },
  cow: { walk: 0.6, run: 1.6, body: 0.6, stride: 1.05 },
  calf: { walk: 0.75, run: 3.2, body: 0.32, stride: 0.6 },
  deer: { walk: 0.9, run: 7.2, body: 0.36, stride: 1.15 },
  rabbit: { walk: 0.7, run: 5.4, body: 0.12, stride: 0.5 },
};

type Mind = 'eat' | 'look' | 'walk' | 'run' | 'rest';

export interface Beast {
  readonly kind: Species;
  /** Its number among all animals, for colour and habits. */
  readonly id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  gait: number;
  /** How far the head is down, 0 to 1, and how far it lies curled up. */
  head: number;
  rest: number;
  pitch: number;
  mind: Mind;
  wait: number;
  to: { x: number; z: number };
  /** Seconds until it may call again, and seconds of being stroked. */
  quiet: number;
  glad: number;
}

/** Where an animal may go, and what the ground is like there. */
export interface Range {
  /** Whether it may be at this spot. */
  allows(x: number, z: number): boolean;
  /** Picks somewhere to stroll to, given two numbers from 0 to 1. */
  spot(a: number, b: number): { x: number; z: number };
  height(x: number, z: number, y: number): number;
  push(x: number, z: number, y: number, radius: number): [number, number];
  /** It should lie down: at night, or by a fire. */
  sleepy: boolean;
  /** Somewhere it must go now, whatever else it had in mind. */
  goal: { x: number; z: number; near: number } | null;
}

let turn = 0;
const rnd = (): number => hash2(++turn, 5, 733);

export function newBeast(kind: Species, id: number, x: number, z: number, y: number): Beast {
  return {
    kind, id, x, y, z, yaw: hash2(id, 1, 77) * Math.PI * 2, speed: 0, gait: hash2(id, 2, 77), head: 0, rest: 0, pitch: 0, mind: 'look', wait: hash2(id, 3, 77) * 3, to: { x, z }, quiet: 2 + hash2(id, 4, 77) * 8, glad: 0,
  };
}

/** One step of an animal's day. True when it calls out. */
export function live(b: Beast, dt: number, range: Range, who: readonly { x: number; z: number }[]): boolean {
  const way = GAITS[b.kind];
  b.wait -= dt;
  b.quiet -= dt;
  b.glad = Math.max(0, b.glad - dt);
  let near = Infinity;
  let from = { x: 0, z: 0 };
  for (const p of who) {
    const d = Math.hypot(p.x - b.x, p.z - b.z);
    if (d < near) [near, from] = [d, p];
  }
  const { goal } = range;
  if (goal && Math.hypot(goal.x - b.x, goal.z - b.z) > goal.near) {
    b.to = goal;
    b.mind = Math.hypot(goal.x - b.x, goal.z - b.z) > 6 ? 'run' : 'walk';
    b.wait = 1;
  } else if (range.sleepy) {
    b.mind = 'rest';
    b.wait = 2;
  } else if (b.kind === 'hen' && near < 0.75 && b.mind !== 'run') {
    // A hen gets out from under your feet.
    b.to = { x: b.x + ((b.x - from.x) / near) * 1.6, z: b.z + ((b.z - from.z) / near) * 1.6 };
    b.mind = 'run';
    b.wait = 0.9;
  } else if (b.wait <= 0) {
    const roll = rnd();
    if (roll < 0.42) {
      b.mind = 'walk';
      b.to = range.spot(rnd(), rnd());
      b.wait = 12;
    } else if (roll < 0.8) {
      b.mind = b.kind === 'cat' ? 'rest' : 'eat';
      b.wait = (b.kind === 'cat' ? 9 : 2.5) + rnd() * 7;
    } else {
      b.mind = 'look';
      b.wait = 1.5 + rnd() * 3;
    }
  }
  const [dx, dz] = [b.to.x - b.x, b.to.z - b.z];
  const left = Math.hypot(dx, dz);
  const going = b.mind === 'walk' || b.mind === 'run';
  if (going && left < 0.25) {
    b.mind = 'look';
    b.wait = 0.6 + rnd() * 1.5;
  }
  const want = going && left >= 0.25 && b.glad <= 0 ? (b.mind === 'run' ? way.run : way.walk) : 0;
  b.speed = damp(b.speed, want, 6, dt);
  if (want > 0) {
    const off = wrapAngle(Math.atan2(-dx, -dz) - b.yaw);
    b.yaw = wrapAngle(b.yaw + clamp(off, -7 * dt, 7 * dt));
    if (Math.abs(off) > 1) b.speed *= 1 - 4 * dt;
  } else if (near < 3.2 && b.mind === 'look' && b.kind !== 'hen') {
    const off = wrapAngle(Math.atan2(-(from.x - b.x), -(from.z - b.z)) - b.yaw);
    b.yaw = wrapAngle(b.yaw + clamp(off, -2.5 * dt, 2.5 * dt));
  }
  if (b.speed > 0.01) {
    let [x, z] = [b.x - Math.sin(b.yaw) * b.speed * dt, b.z - Math.cos(b.yaw) * b.speed * dt];
    [x, z] = range.push(x, z, b.y, way.body);
    const turning = want > 0 && Math.abs(wrapAngle(Math.atan2(-dx, -dz) - b.yaw)) > 0.5;
    // Nor does a large one walk into people, unless it has somewhere to be.
    const shy = way.body > 0.2 && !goal && who.some((p) => Math.hypot(p.x - x, p.z - z) < way.body + 0.75 && Math.hypot(p.x - x, p.z - z) < Math.hypot(p.x - b.x, p.z - b.z));
    if (shy) {
      b.speed = 0;
      b.mind = 'look';
      b.wait = Math.min(b.wait, 1.5);
    } else if (range.allows(x, z) || !range.allows(b.x, b.z) || goal) [b.x, b.z] = [x, z];
    else if (turning) b.speed = 0;
    else {
      b.mind = 'look';
      b.wait = 0.5;
      b.speed = 0;
    }
    b.gait += (b.speed * dt) / way.stride;
  }
  b.y = range.height(b.x, b.z, b.y + 0.3);
  const f = way.body * 1.6;
  const ahead = range.height(b.x - Math.sin(b.yaw) * f, b.z - Math.cos(b.yaw) * f, b.y + 0.3);
  const behind = range.height(b.x + Math.sin(b.yaw) * f, b.z + Math.cos(b.yaw) * f, b.y + 0.3);
  b.pitch = damp(b.pitch, clamp(Math.atan2(ahead - behind, 2 * f), -0.6, 0.6), 8, dt);
  // Hens peck, goats browse for as long as they like.
  const peck = b.kind === 'hen' ? Number(Math.sin(b.gait * 40 + b.wait * 5.5) > -0.1) : 1;
  b.head = damp(b.head, b.mind === 'eat' ? peck : 0, b.kind === 'hen' ? 16 : 4, dt);
  b.rest = damp(b.rest, b.mind === 'rest' && b.speed < 0.1 ? 1 : 0, 2.5, dt);
  if (b.quiet > 0 || b.mind === 'rest') return false;
  b.quiet = 9 + rnd() * 22;
  return true;
}
