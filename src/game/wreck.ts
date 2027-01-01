import { clamp } from '../core/math.ts';
import { WRECK_ROOM, WRECK_SITES } from '../world/layout.ts';
import type { Shape } from '../world/scatter.ts';
import { inward, outward } from './homes.ts';
import type { Homestead } from './homestead.ts';
import type { Deed, Told } from './story.ts';

/** Her after half, in her own metres: x runs to the bow, z to starboard. The break is at 0 and the stern far behind it. */
export const HULL = { stern: -8.2, half: 2.45, deck: 2.55, wall: -4.5, door: { z: 0.5, half: 0.55 }, fore: { x0: 3.6, x1: 10.4, z: 0.6, half: 1.9 } } as const;
/** Where the fire burns once the three are out. */
export const CAMP = { x: -5.5, z: -7.4 } as const;
/** Chests and crates: two in the hold, one by the door, one thrown out on the sand. */
export const CRATES = [{ x: -1.5, z: 1.6, turn: 0.2 }, { x: -2.9, z: -1.65, turn: -0.15 }, { x: -3.7, z: 1.72, turn: 0.05 }, { x: 1.7, z: -3.3, turn: 0.7 }] as const;
/** Seconds to lift the mast off the door alone. */
const LIFTING = 7;

export interface WreckState {
  site: number;
  /** You have heard of her, have been there, and how far the mast is off the door, 0 to 1. */
  heard: boolean;
  seen: boolean;
  spar: number;
  /** How often you have been reminded: once before you have seen her, and once after. */
  nudged?: number;
  /** Which crates have been opened. */
  crates: boolean[];
}
export const newWreck = (site = 0): WreckState => ({ site, heard: false, seen: false, spar: 0, crates: CRATES.map(() => false) });

/** The first site with nothing of yours on it. */
export function pickSite(taken: readonly { x: number; z: number; r: number }[]): number {
  const room = WRECK_SITES.map((s) => Math.min(Infinity, ...taken.map((t) => Math.hypot(t.x - s.x, t.z - s.z) - t.r)));
  const free = room.findIndex((d) => d > WRECK_ROOM);
  return free >= 0 ? free : room.indexOf(Math.max(...room));
}

const OPENED = [
  'Planks and spars, still dry, and three coils of good rope. Ten logs’ worth of timber goes on your pile.',
  'The galley’s own stores: potatoes, flour, eggs packed in straw and two smoked mackerel.',
  'Blankets, and under them six bamboo poles for an awning and four lengths of strong vine.',
  'Young trees in wet sacking: coconut, mango, banana and bamboo. Press T on open ground to plant them.',
] as const;

/** A ship that the last gale left on the sand, and what is in her. */
export class Wreck {
  state: WreckState;
  readonly at: { x: number; y: number; z: number; turn: number; /** How the sand under her falls towards the bow. */ pitch: number };
  readonly tell: Told[] = [];
  /** Set for one step when the door comes free. */
  opened = false;
  /** Set when somebody knocks on the other side of the door. */
  knock = false;
  private sinceKnock = 0;
  private clock = 0;
  private readonly stead: Homestead;
  private readonly height: (x: number, z: number) => number;

  constructor(state: WreckState, height: (x: number, z: number) => number, stead: Homestead) {
    this.state = state;
    this.was = this.free;
    this.stead = stead;
    this.height = height;
    const s = WRECK_SITES[state.site]!;
    const y = (x: number): number => (({ x: a, z: b }) => height(a, b))(outward(s, x, 0));
    this.at = { ...s, y: y(0), pitch: Math.atan((y(3) - y(-7)) / 10) };
  }

  get free(): boolean {
    return this.state.spar >= 1;
  }

  /** From her own metres to the world, on the sand. */
  spot(x: number, z: number): { x: number; y: number; z: number } {
    const p = outward(this.at, x, z);
    return { ...p, y: this.height(p.x, p.z) };
  }

  inside(x: number, z: number): boolean {
    const p = inward(this.at, x, z);
    return p.x > HULL.stern && p.x < 0 && Math.abs(p.z) < HULL.half;
  }

  /** The next spot on a way that leads into her, out of her or round her, or null if nothing of her is between. */
  way(from: { x: number; z: number }, to: { x: number; z: number }): { x: number; z: number } | null {
    if (Math.min(Math.hypot(from.x - this.at.x, from.z - this.at.z), Math.hypot(to.x - this.at.x, to.z - this.at.z)) > 34) return null;
    const [p, q] = [inward(this.at, from.x, from.z), inward(this.at, to.x, to.z)];
    const { stern, half, wall, door } = HULL;
    const out = (x: number, z: number): { x: number; z: number } => outward(this.at, x, z);
    const within = (s: { x: number; z: number }): boolean => s.x > stern && s.x < 0.1 && Math.abs(s.z) < half;
    const [here, there] = [within(p), within(q)];
    if (here && there) {
      if (p.x < wall === q.x < wall) return null;
      // Straight through the door.
      const ready = Math.abs(p.z - door.z) < 0.3 && Math.abs(p.x - wall) < 1.5;
      return ready ? out(wall + (q.x > p.x ? 1 : -1), door.z) : out(wall + (p.x < wall ? -0.85 : 0.95), door.z);
    }
    if (here) {
      if (p.x < wall) return Math.abs(p.z - door.z) < 0.3 ? out(wall + 1, door.z) : out(wall - 0.8, door.z);
      return p.x < wall + 1.3 && Math.abs(p.z) > 1.1 ? out(wall + 1.6, door.z) : out(1.2, 0);
    }
    // Whoever brushes along her side is not inside her.
    const off = (s: { x: number; z: number }): number => Math.max(stern - s.x, s.x, Math.abs(s.z) - half);
    const m = Math.max(0.1, Math.min(0.5, off(p) - 0.05));
    const crosses = (a: { x: number; z: number }, b: { x: number; z: number }): boolean => {
      let [t0, t1] = [0, 1];
      for (const [o, d, lo, hi] of [[a.x, b.x - a.x, stern - m, m], [a.z, b.z - a.z, -half - m, half + m]] as const) {
        if (Math.abs(d) < 1e-9) {
          if (o <= lo || o >= hi) return false;
          continue;
        }
        t0 = Math.max(t0, Math.min((lo - o) / d, (hi - o) / d));
        t1 = Math.min(t1, Math.max((lo - o) / d, (hi - o) / d));
      }
      return t0 < t1;
    };
    if (there) return p.x > 0.8 && Math.abs(p.z) < half ? (p.x > 1.6 ? out(1.2, 0) : null) : this.corner(p, { x: 1.3, z: 0 }, crosses) ?? out(1.3, 0);
    return crosses(p, q) ? this.corner(p, q, crosses) : null;
  }

  private corner(p: { x: number; z: number }, q: { x: number; z: number }, crosses: (a: { x: number; z: number }, b: { x: number; z: number }) => boolean): { x: number; z: number } | null {
    if (!crosses(p, q)) return null;
    const spots = [1.3, HULL.stern - 1.2].flatMap((x) => [-1, 1].map((s) => ({ x, z: s * (HULL.half + 1.2) })));
    let best: { x: number; z: number } | null = null;
    let least = Infinity;
    for (const c of spots) {
      const near = Math.hypot(c.x - p.x, c.z - p.z);
      if (near < 0.9 || crosses(p, c)) continue;
      const on = crosses(c, q) ? Math.min(...spots.filter((d) => d !== c && !crosses(c, d) && !crosses(d, q)).map((d) => Math.hypot(c.x - d.x, c.z - d.z) + Math.hypot(d.x - q.x, d.z - q.z)), 1e4) : Math.hypot(c.x - q.x, c.z - q.z);
      if (near + on < least) [least, best] = [near + on, c];
    }
    return best && outward(this.at, best.x, best.z);
  }

  step(dt: number, you: { x: number; z: number }, played: number): void {
    this.clock += dt;
    this.opened = this.free && !this.was;
    this.was = this.free;
    this.knock = false;
    const { state: s, at } = this;
    const far = Math.hypot(you.x - at.x, you.z - at.z);
    const east = s.site === 0 ? 'east' : 'west';
    if (!s.heard && played > 75 && far > 40) {
      s.heard = true;
      this.tell.push({ text: `Smoke stands over the sands ${east} of Landing Bay. The sea has left something there. Your map shows the place.  (Tab)`, keep: true });
    }
    if (!s.seen && far < 24) {
      s.heard = s.seen = true;
      this.tell.push({ text: 'A ship, broken in two. The smoke comes from her galley, so somebody in there still keeps a stove going.', keep: true });
    }
    if (this.free) return;
    // Once more, and plainer, for whoever had other things to do.
    this.waited = s.heard && far > 60 ? this.waited + dt : 0;
    if (this.waited > 420 && (s.nudged ?? 0) < (s.seen ? 2 : 1)) {
      s.nudged = s.seen ? 2 : 1;
      this.tell.push({ text: s.seen ? `Somebody is still shut in aboard the wreck ${east} of Landing Bay. Go in through the break in her side and hold E at the fallen mast.  (Tab shows the place)` : `The smoke still stands ${east} of Landing Bay, and now and then somebody knocks on wood. Walk along the beach and look for a broken ship.  (Tab shows the place)`, keep: true });
    }
    if (far > 26) return;
    this.sinceKnock += dt;
    if (this.sinceKnock > 4.5) {
      this.sinceKnock = 0;
      this.knock = true;
    }
    if (far < 11 && !this.called) {
      this.called = true;
      this.tell.push({ text: 'A voice behind the door: “Hello? Is somebody there? The mast came down across our door, and we cannot move it from in here!”', keep: true });
    }
  }
  private called = false;
  private waited = 0;
  private was: boolean;

  deeds(you: { x: number; z: number }, helped: string | null): Deed[] {
    const { state: s, at } = this;
    if (Math.hypot(you.x - at.x, you.z - at.z) > 20) return [];
    const list: Deed[] = [];
    // What is in the hold is reached from in there, or from the break.
    const p0 = inward(at, you.x, you.z);
    const aboard = this.inside(you.x, you.z) || (p0.x >= 0 && p0.x < 1.5 && Math.abs(p0.z) < HULL.half);
    CRATES.forEach((c, i) => {
      if (s.crates[i] || (c.x < 0 && !aboard)) return;
      const p = this.spot(c.x, c.z);
      list.push({ id: `crate-${i}`, x: p.x, y: p.y + 0.5, z: p.z, near: 2.2, aim: 0.6, label: i === 2 ? 'Open the sea chest' : 'Open the crate', act: () => this.open(i) });
    });
    if (!this.free && aboard) {
      const p = this.spot(HULL.wall + 0.4, HULL.door.z);
      list.push({
        id: 'spar', x: p.x, y: p.y + 1.1, z: p.z, near: 2.9, hold: true, label: helped ? `Hold to lift the mast off the door with ${helped}` : 'Hold to lift the mast off the door',
        act: (dt) => this.lift(dt * (helped ? 2 : 1)),
      });
    }
    return list;
  }

  private lift(dt: number): void {
    const { state: s } = this;
    s.spar = clamp(s.spar + dt / LIFTING);
  }

  private open(i: number): void {
    this.state.crates[i] = true;
    const { stead } = this;
    if (i === 0) {
      stead.gain('wood', 10);
      stead.gain('rope', 3);
    } else if (i === 1) for (const [food, n] of [['potato', 6], ['flour', 3], ['egg', 4], ['fish', 2]] as const) stead.farm.gain(food, n);
    else if (i === 2) {
      stead.gain('cane', 6);
      stead.gain('vine', 4);
    } else if (i === 3) for (const [kind, n] of [['palm', 2], ['mango', 1], ['banana', 2], ['bamboo', 2]] as const) stead.grove.seedlings[kind] += n;
    this.tell.push({ text: OPENED[i]!, good: true, now: true });
  }

  /** What the journal says. */
  get aim(): string | null {
    const { state: s } = this;
    const where = `on the sands ${s.site === 0 ? 'east' : 'west'} of Landing Bay`;
    if (!this.free) return s.seen ? `Somebody is shut in behind the fallen mast, in the wreck ${where}. Go in through the break in her side and hold E at the mast.` : s.heard ? `Smoke stands over something ${where}. Walk along the beach and look: somebody may need help.` : null;
    const left = s.crates.filter((c) => !c).length;
    return left ? `${left === 1 ? 'One chest or crate has' : `${left} chests and crates have`} not been opened yet in the wreck ${where}.` : null;
  }

  /** Walls for everyone who walks. The mast and the door keep it shut until you have lifted it. */
  shape(): Shape {
    const { at } = this;
    const { stern, half, wall, door, fore } = HULL;
    const box = (x0: number, x1: number, z0: number, z1: number, when = (): boolean => true): { x0: number; x1: number; z0: number; z1: number; when: () => boolean } => ({ x0, x1, z0, z1, when });
    const boxes = [
      box(stern, 0.1, half - 0.15, half + 0.15), box(stern, 0.1, -half - 0.15, -half + 0.15), box(stern - 0.15, stern + 0.15, -half, half),
      box(wall - 0.08, wall + 0.08, -half, door.z - door.half - 0.1), box(wall - 0.08, wall + 0.08, door.z + door.half + 0.1, half),
      box(wall - 0.1, wall + 0.35, -half, half, () => !this.free),
      box(fore.x0, fore.x1, fore.z - fore.half, fore.z + fore.half),
      ...CRATES.map((c) => box(c.x - 0.42, c.x + 0.42, c.z - 0.34, c.z + 0.34)),
      box(CAMP.x - 0.45, CAMP.x + 0.45, CAMP.z - 0.45, CAMP.z + 0.45, () => this.free),
    ];
    return {
      x: at.x, z: at.z, reach: 13,
      floor: () => -Infinity,
      push: (px, pz, y, r) => {
        if (y > at.y + 5) return [px, pz];
        const p = inward(at, px, pz);
        let { x, z } = p;
        for (const b of boxes) {
          if (!b.when() || x <= b.x0 - r || x >= b.x1 + r || z <= b.z0 - r || z >= b.z1 + r) continue;
          const [nx, nz] = [clamp(x, b.x0, b.x1), clamp(z, b.z0, b.z1)];
          const far = Math.hypot(x - nx, z - nz);
          if (far >= r) continue;
          if (far > 1e-4) [x, z] = [nx + ((x - nx) / far) * r, nz + ((z - nz) / far) * r];
          else {
            const ways = [x - b.x0 + r, b.x1 + r - x, z - b.z0 + r, b.z1 + r - z];
            const least = ways.indexOf(Math.min(...ways));
            if (least === 0) x = b.x0 - r;
            else if (least === 1) x = b.x1 + r;
            else z = least === 2 ? b.z0 - r : b.z1 + r;
          }
        }
        if (x === p.x && z === p.z) return [px, pz];
        const q = outward(at, x, z);
        return [q.x, q.z];
      },
    };
  }
}
