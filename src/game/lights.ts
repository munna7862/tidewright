import { hash2 } from '../core/noise.ts';
import { smoothstep, wrapAngle } from '../core/math.ts';
import { BERTHS, CAUSEWAY, JETTY, LIGHT, MILL, QUAY } from '../world/layout.ts';
import type { Solids } from '../world/scatter.ts';
import type { Plot } from './homes.ts';
import type { Deed } from './story.ts';

/** Lights to set down. Each comes on by itself at dusk. */
export const LAMP_KINDS = ['torch', 'lantern', 'post', 'bowl'] as const;
export type LampKind = (typeof LAMP_KINDS)[number];
export const LAMPS: Record<LampKind, { name: string; wood: number; rope: number; /** Height of the flame over its foot. */ tall: number; reach: number; power: number; /** How wide it is, for feet. */ wide: number }> = {
  torch: { name: 'torch', wood: 1, rope: 0, tall: 1.42, reach: 14, power: 13, wide: 0.1 },
  lantern: { name: 'lantern', wood: 1, rope: 1, tall: 0.16, reach: 12, power: 10, wide: 0.16 },
  post: { name: 'lamp post', wood: 3, rope: 1, tall: 2.3, reach: 19, power: 21, wide: 0.12 },
  bowl: { name: 'fire bowl', wood: 4, rope: 0, tall: 0.95, reach: 20, power: 28, wide: 0.42 },
};
/** Height at which a lantern hangs on a wall or a tree, over the floor in front of it. */
export const HOOK = 1.8;
export const MOST_LAMPS = 150;

export interface Lamp { kind: LampKind; x: number; y: number; z: number; /** The way it faces; a hanging lantern looks away from its wall. */ turn: number; hung: boolean }
export interface LightsState { held: boolean; list: Lamp[] }
/** A room, from above, and how high it is: light in it stays in it. */
export interface Room { x: number; z: number; turn: number; w: number; d: number; y0: number; y1: number }
/** Something that shines. */
export interface Shine { x: number; y: number; z: number; reach: number; power: number; room: Room | null }

export interface LightsAround {
  plot: Plot;
  solids: Solids;
  /** The room that a spot is in. */
  room(x: number, y: number, z: number): Room | null;
  /** Why nothing may stand here, steps and gates above all. */
  kept(x: number, z: number): string | null;
  /** Something that a lantern can hang on, and not a bed or a fence: a wall or a tree between these two spots. */
  hook(x: number, z: number, y: number, behind: { x: number; z: number }): boolean;
  /** Whether what it hung on may only have been left out of the picture, as trees are on slower computers. */
  spared(x: number, z: number): boolean;
  /** Boards of a house, with or without a roof. */
  boards(x: number, z: number): boolean;
  /** The floor under your feet, whatever it is made of. */
  floor(x: number, z: number, y: number): number;
  wet(x: number, z: number): number;
}
interface Hands { stores: { wood: number; rope: number }; gain(what: 'wood' | 'rope', n: number): void; labour(id: string, dt: number, seconds: number): boolean; say(text: string): void; once(key: string, text: string): void; noise(x: number, z: number): void }

interface Standing extends Lamp { id: number; solid: number | null; lit: number; /** How dark it has to be. */ dusk: number; public: 'always' | 'mill' | 'light' | null }

/** The light in your hand, and every light that stands or hangs on the island. */
export class Lights {
  held: boolean;
  /** What you are about to set down. */
  placing: LampKind | null = null;
  spot: (Lamp & { why: string | null }) | null = null;
  readonly all: Standing[] = [];
  /** Goes up whenever a light comes or goes. */
  changes = 0;
  readonly mended = { mill: false, light: false };
  around: LightsAround | null = null;
  /** Candles that stand on tables of their own accord. */
  candles: { x: number; y: number; z: number; lit: number }[] = [];
  private count = 0;
  private readonly hands: Hands;
  private since = 0;

  constructor(state: LightsState | undefined, hands: Hands) {
    this.hands = hands;
    this.held = state?.held ?? false;
    for (const l of state?.list ?? []) this.keep(l, null);
  }

  get state(): LightsState {
    return { held: this.held, list: this.all.filter((l) => !l.public).map(({ kind, x, y, z, turn, hung }) => ({ kind, x, y, z, turn, hung })) };
  }

  private keep(l: Lamp, of: Standing['public']): Standing {
    const s: Standing = { kind: l.kind, x: l.x, y: l.y, z: l.z, turn: l.turn, hung: l.hung, id: this.count++, solid: null, lit: 0, dusk: 0.16 + 0.34 * hash2(Math.round(l.x * 7), Math.round(l.z * 7), 5), public: of };
    this.all.push(s);
    this.stand(s);
    this.changes++;
    return s;
  }

  private stand(s: Standing): void {
    // Nobody trips over a lantern.
    if (!this.around || s.kind === 'lantern' || s.solid !== null) return;
    s.solid = this.around.solids.add(s.x, s.z, LAMPS[s.kind].wide, s.y + Math.max(0.9, LAMPS[s.kind].tall));
  }

  /** Tells it about the land, and sets out the lights that were always there. */
  settle(around: LightsAround): void {
    this.around = around;
    for (const l of this.all) this.stand(l);
    const post = (x: number, z: number, turn: number, of: 'always' | 'mill' | 'light', kind: LampKind = 'post'): void => {
      this.keep({ kind, x, z, y: Math.max(around.plot.height(x, z), around.solids.floor(x, z, 99)), turn, hung: false }, of);
    };
    post(JETTY.x0 + 0.25, JETTY.z1 - 0.4, 0, 'always');
    post(JETTY.x0 + 0.25, JETTY.z0 + 7, 0, 'always');
    post(QUAY.pier.x1 - 0.4, QUAY.pier.z0 + 0.4, 0, 'always');
    post(QUAY.edge.x0 + 0.6, QUAY.edge.z1 - 1.2, 0, 'always');
    post(BERTHS[1].bell.x - 8, QUAY.pier.z0 + 0.4, 0, 'always');
    const out = MILL.outer + 2.6;
    for (const s of [-1, 1]) post(MILL.x + Math.cos(MILL.door + s * 0.42) * out, MILL.z + Math.sin(MILL.door + s * 0.42) * out, 0, 'mill');
    // The keeper's posts stand along the causeway, and burn again once the great light does.
    let left = 6;
    CAUSEWAY.points.slice(1).forEach(([x1, z1], i) => {
      const [x0, z0] = CAUSEWAY.points[i]!;
      const long = Math.hypot(x1 - x0, z1 - z0);
      for (; left < long; left += 17) {
        const t = left / long;
        const [px, pz] = [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t];
        const side = CAUSEWAY.halfWidth + 0.35;
        if (Math.hypot(px - LIGHT.x, pz - LIGHT.z) > 9) post(px - ((z1 - z0) / long) * side, pz + ((x1 - x0) / long) * side, Math.atan2(x1 - x0, z1 - z0), 'light');
      }
      left -= long;
    });
  }

  /** Lights your lantern, or puts it out. */
  toggle(): void {
    this.held = !this.held;
    // Nobody has to be told any more.
    this.since = -Infinity;
    this.placing = null;
    this.spot = null;
    if (this.held) this.hands.once('light', 'A lantern for your hand. Q goes on to lights that you can set down: torches, lanterns for walls and trees, lamp posts and fire bowls. L puts it out again.');
  }

  /** Goes on to the next light that could be set down, and after the last back to only carrying yours. */
  turn(): void {
    const i = this.placing ? LAMP_KINDS.indexOf(this.placing) + 1 : 0;
    this.placing = LAMP_KINDS[i] ?? null;
    this.spot = null;
  }

  /** Looks for the place in front of you: a wall or a trunk for a lantern, and the ground for everything else. */
  aim(you: { x: number; y: number; z: number; yaw: number; pitch: number }): void {
    const { placing: kind, around: a } = this;
    if (!kind || !a) return void (this.spot = null);
    const ahead = (d: number): [number, number] => [you.x - Math.sin(you.yaw) * d, you.z - Math.cos(you.yaw) * d];
    if (kind === 'lantern' && you.pitch > -0.5) {
      for (let d = 0.35; d < 2.7; d += 0.07) {
        const [x, z] = ahead(d);
        const [px, pz] = a.solids.push(x, z, you.y + 1.5, 0.1);
        const off = Math.hypot(px - x, pz - z);
        if (off < 1e-4) continue;
        const turn = Math.atan2(px - x, pz - z);
        if (off > 0.3 || !a.hook(px, pz, you.y, { x: px - Math.sin(turn) * 0.9, z: pz - Math.cos(turn) * 0.9 })) break;
        this.spot = { kind, x: px, z: pz, y: you.y + HOOK, turn, hung: true, why: this.full ?? (this.all.some((l) => l.hung && Math.hypot(l.x - px, l.z - pz) < 0.5 && Math.abs(l.y - you.y - HOOK) < 1) ? 'A light hangs here already' : null) };
        return;
      }
    }
    const [x, z] = ahead(kind === 'lantern' ? 1.3 : 2.1);
    const y = a.floor(x, z, you.y);
    this.spot = { kind, x, y, z, turn: wrapAngle(you.yaw + Math.PI), hung: false, why: this.refuses(kind, x, y, z, you) };
  }

  private get full(): string | null {
    return this.all.filter((l) => !l.public).length >= MOST_LAMPS ? 'Skerrow has as many lights as it can carry' : null;
  }

  private refuses(kind: LampKind, x: number, y: number, z: number, you: { y: number }): string | null {
    const a = this.around!;
    if (this.full) return this.full;
    if (Math.abs(y - you.y) > 1) return 'The ground is too steep';
    if (a.wet(x, z) > y + 0.05) return 'Water would reach it';
    const room = a.room(x, y + 0.3, z);
    if ((room || a.boards(x, z)) && kind !== 'lantern') return kind === 'post' ? 'A lamp post belongs outdoors. Hang a lantern instead' : 'An open fire belongs outdoors. Hang a lantern instead';
    const { wide } = LAMPS[kind];
    const [px, pz] = a.solids.push(x, z, y, wide + 0.08);
    if (Math.hypot(px - x, pz - z) > 0.01 || this.all.some((l) => !l.hung && Math.hypot(l.x - x, l.z - z) < 0.4 && Math.abs(l.y - y) < 1)) return 'Something stands there already';
    if (!room && kind !== 'torch' && kind !== 'lantern' && a.plot.path(x, z) > 0.55) return 'The path has to stay free. Stand it at the side';
    return a.kept(x, z);
  }

  /** What is in the way of building here. */
  blocks(x: number, z: number, room: number): boolean {
    return this.all.some((l) => !l.hung && !l.public && Math.abs(l.x - x) < 2 && Math.hypot(l.x - x, l.z - z) < LAMPS[l.kind].wide + room);
  }

  private price(kind: LampKind): string {
    const { wood, rope } = LAMPS[kind];
    return [`${wood} wood`, rope && `${rope} rope`].filter(Boolean).join(', ');
  }

  get deed(): Deed | null {
    const { placing: kind, spot, hands } = this;
    if (!kind || !spot) return null;
    const sort = LAMPS[kind];
    const next = LAMP_KINDS[LAMP_KINDS.indexOf(kind) + 1];
    const keys = `(Q: ${next ? LAMPS[next].name : 'put away'})`;
    const lack = [hands.stores.wood < sort.wood && `${sort.wood - hands.stores.wood} more wood`, hands.stores.rope < sort.rope && `${sort.rope - hands.stores.rope} more rope`].filter(Boolean).join(' and ');
    const verb = spot.hung ? 'hang' : 'set down';
    const mute = spot.why !== null || !!lack;
    return {
      id: `lamp-${this.count}`, x: spot.x, y: spot.y, z: spot.z, near: 9, mute, hold: !mute, turn: () => this.turn(),
      label: `${spot.why ? `No ${sort.name} here. ${spot.why}` : lack ? `A ${sort.name} needs ${lack}` : `Hold to ${verb} a ${sort.name}  (${this.price(kind)})`}  ${keys}`,
      act: (dt) => {
        if (mute || !hands.labour(`lamp-${this.count}`, dt, 0.5)) return;
        hands.stores.wood -= sort.wood;
        hands.stores.rope -= sort.rope;
        this.keep(spot, null);
        hands.noise(spot.x, spot.z);
        hands.once('lamps', 'It comes on by itself at dusk and goes out in the morning. With your lantern in hand you can take any light of yours down again.');
      },
    };
  }

  /** Lights of yours in reach, to take down while you carry your lantern. */
  deeds(x: number, z: number, y: number): Deed[] {
    if (!this.held || this.placing) return [];
    return this.all.filter((l) => !l.public && Math.hypot(l.x - x, l.z - z) < 2.5 && l.y - y > -0.9 && l.y - y < 2.1).map((l) => ({
      id: `unlamp-${l.id}`, x: l.x, y: l.y + (l.hung ? 0 : LAMPS[l.kind].tall * 0.7), z: l.z, near: 2.5, aim: 0.9, hold: true, label: `Hold to take down the ${LAMPS[l.kind].name}`,
      act: (dt) => {
        if (this.hands.labour(`unlamp-${l.id}`, dt, 0.5)) this.drop(l);
      },
    }));
  }

  /** Takes a light away. What it was made of comes back. */
  private drop(l: Standing): void {
    this.all.splice(this.all.indexOf(l), 1);
    if (l.solid !== null) this.around?.solids.cut(l.solid, -Infinity);
    this.hands.gain('wood', LAMPS[l.kind].wood);
    this.hands.gain('rope', LAMPS[l.kind].rope);
    this.hands.noise(l.x, l.z);
    this.changes++;
  }

  /** Takes down what has lost its wall or its floor. */
  check(): void {
    const { around: a } = this;
    if (!a) return;
    const loose = this.all.filter((l) => {
      if (l.public) return false;
      if (!l.hung) {
        if (Math.abs(a.floor(l.x, l.z, l.y + 0.1) - l.y) > 0.4) return true;
        // A wall or a table has gone up where it stood.
        if (l.kind !== 'lantern') return false;
        const [px, pz] = a.solids.push(l.x, l.z, l.y, 0.04);
        return Math.hypot(px - l.x, pz - l.z) > 0.01;
      }
      const [x, z] = [l.x - Math.sin(l.turn) * 0.06, l.z - Math.cos(l.turn) * 0.06];
      const [px, pz] = a.solids.push(x, z, l.y - HOOK + 1.5, 0.1);
      return Math.hypot(px - x, pz - z) < 0.01 && !a.spared(l.x, l.z);
    });
    for (const l of loose) this.drop(l);
    if (loose.length) this.hands.say(loose.length > 1 ? `${loose.length} lights have lost their place. You have back what they were made of.` : `A ${LAMPS[loose[0]!.kind].name} has lost its place. You have back what it was made of.`);
  }

  step(dt: number, night: number): void {
    this.since += dt;
    if (night > 0.45 && this.since > 8 && !this.held) this.hands.once('dark', 'Night falls. Press L for your lantern.');
    for (const c of this.candles) c.lit = night > 0.2 ? Math.min(1, c.lit + dt * 1.4) : Math.max(0, c.lit - dt);
    for (const l of this.all) {
      const on = night > l.dusk && (l.public === null || l.public === 'always' || this.mended[l.public]);
      l.lit = on ? Math.min(1, l.lit + dt * 1.4) : Math.max(0, l.lit - dt * 0.9);
    }
  }

  /** Everything that burns now, near enough to matter. */
  shining(x: number, z: number, far: number): Shine[] {
    const list: Shine[] = [];
    for (const l of this.all) {
      if (l.lit <= 0 || Math.abs(l.x - x) > far || Math.abs(l.z - z) > far) continue;
      const { tall, reach, power } = LAMPS[l.kind];
      const p = this.flame(l);
      list.push({ ...p, reach, power: power * l.lit, room: l.kind === 'lantern' ? this.around?.room(p.x, l.hung ? l.y - 1.2 : l.y + tall, p.z) ?? null : null });
    }
    for (const c of this.candles) if (c.lit > 0 && Math.abs(c.x - x) < far && Math.abs(c.z - z) < far) list.push({ x: c.x, y: c.y + 0.16, z: c.z, reach: 8, power: 5 * c.lit, room: this.around?.room(c.x, c.y, c.z) ?? null });
    return list;
  }

  /** Where the flame of a light is. */
  flame(l: Lamp): { x: number; y: number; z: number } {
    const { tall } = LAMPS[l.kind];
    if (l.hung) return { x: l.x + Math.sin(l.turn) * 0.13, y: l.y, z: l.z + Math.cos(l.turn) * 0.13 };
    // The lantern of a post hangs on its arm.
    const arm = l.kind === 'post' ? 0.38 : 0;
    return { x: l.x + Math.sin(l.turn) * arm, y: l.y + tall, z: l.z + Math.cos(l.turn) * arm };
  }
}

/** The lights that count for a picture: the nearest, and each fainter as it comes close to being left out. */
export function choose(list: readonly Shine[], eye: { x: number; y: number; z: number }, most: number, far = 75): Shine[] {
  const near = list.map((s) => ({ s, d: Math.max(0, Math.hypot(s.x - eye.x, s.y - eye.y, s.z - eye.z) - s.reach * 0.5) })).filter((e) => e.d < far).sort((a, b) => a.d - b.d);
  const edge = Math.min(far, near[most]?.d ?? far);
  return near.slice(0, most).map(({ s, d }) => ({ ...s, power: s.power * (1 - smoothstep(Math.max(0, edge - 6), edge + 0.01, d)) })).filter((s) => s.power > 0.001);
}
