import { floats, HAS, HOUSE, inward, outward, plan, QUERN, whole, within, type HomeState } from './homes.ts';

/** Ways between houses and fences, from gate to gate and round the corners, for whoever walks by themself. */
export interface Spot { x: number; z: number }

const { steps, door } = HOUSE;
const FOOT = HOUSE.d + steps.count * steps.run;
/** Half the width of the lane that leads straight through a door or a gate. */
const LANE = 0.36;

interface Wall { h: HomeState; x0: number; x1: number; z0: number; z1: number }

/** Whether the straight way between two spots of one plot touches a box that is `room` wider than it looks. */
function hits(a: Spot, b: Spot, w: Wall, room: number): boolean {
  let [from, to] = [0, 1];
  for (const [p, d, lo, hi] of [[a.x, b.x - a.x, w.x0 - room, w.x1 + room], [a.z, b.z - a.z, w.z0 - room, w.z1 + room]] as const) {
    if (Math.abs(d) < 1e-9) {
      if (p <= lo || p >= hi) return false;
      continue;
    }
    const [u, v] = [(lo - p) / d, (hi - p) / d];
    from = Math.max(from, Math.min(u, v));
    to = Math.min(to, Math.max(u, v));
  }
  return from < to;
}

/** Metres in front of a door or gate at which you turn towards it. */
const outside = (h: HomeState): Spot => outward(h, plan(h).gate.x, h.kind ? plan(h).d + 1.2 : FOOT + 0.45);
const inside = (h: HomeState): Spot => outward(h, plan(h).gate.x, plan(h).d - 0.75);
const walled = (h: HomeState): boolean => !floats(h.kind) && h.built >= (h.kind ? 2 : HAS.back);
const stands = (h: HomeState): boolean => h.built >= (h.kind ? 2 : 1);

/** Houses that are built piece by piece know their own walls. */
type Drawn = HomeState & { free(a: Spot, b: Spot, room: number): boolean; nodes(): Spot[] };
const drawn = (h: HomeState): h is Drawn => h.kind === 'hall';

function free(a: Spot, b: Spot, h: HomeState, room: number): boolean {
  if (drawn(h)) return h.free(a, b, room);
  const { w, d, gate } = plan(h);
  const [p, q] = [inward(h, a.x, a.z), inward(h, b.x, b.z)];
  const [here, there] = [within(h, a.x, a.z, 0.1), within(h, b.x, b.z, 0.1)];
  if (here && there) return true;
  if (here !== there) {
    if (!walled(h)) return true;
    const lane = (s: Spot): boolean => Math.abs(s.x - gate.x) < LANE && s.z > d - 1.3 && s.z < (h.kind ? d + 1.7 : FOOT + 1);
    if (lane(p) && lane(q)) return true;
    return (h.cuts ?? []).some((c) => {
      const near = (s: Spot): boolean => (c.way === 0 ? Math.abs(s.x - c.x) < LANE && Math.abs(s.z - c.z) < 1.3 : Math.abs(s.z - c.z) < LANE && Math.abs(s.x - c.x) < 1.3);
      return near(p) && near(q);
    });
  }
  if (hits(p, q, { h, x0: -w, x1: w, z0: -d, z1: d }, room)) return false;
  if (h.kind === 'field' && h.built >= whole(h) && hits(p, q, { h, x0: QUERN.x - 0.35, x1: QUERN.x + 0.35, z0: QUERN.z - 0.35, z1: QUERN.z + 0.35 }, Math.min(room, 0.33))) return false;
  if (h.kind || h.built < HAS.floor) return true;
  // The steps are high enough to walk into from the side.
  const flight: Wall = { h, x0: door.x - steps.half, x1: door.x + steps.half, z0: d, z1: FOOT };
  const on = (s: Spot): boolean => Math.abs(s.x - door.x) < steps.half + 0.1 && s.z >= d && s.z < FOOT + 0.1;
  return on(p) || on(q) || !hits(p, q, flight, Math.min(room, 0.2));
}

/**
 * The next spot on the shortest way and how far it is from there to the end, or null if nothing built lies between or no way was found.
 * `open` says whether somebody can stand at a spot.
 */
export function nextSpot(all: readonly HomeState[], from: Spot, to: Spot, open: (p: Spot) => boolean = () => true): Spot & { left: number } | null {
  const reach = Math.hypot(to.x - from.x, to.z - from.z);
  const lots = all.filter((h) => stands(h) && Math.min(Math.hypot(h.x - from.x, h.z - from.z), Math.hypot(h.x - to.x, h.z - to.z)) < Math.min(60, reach + 26));
  const clear = (a: Spot, b: Spot, room: number): boolean => lots.every((h) => free(a, b, h, room));
  if (clear(from, to, 0.1)) return null;
  const nodes: Spot[] = [from, to];
  for (const h of lots) {
    if (drawn(h)) {
      nodes.push(...h.nodes().filter((p) => lots.every((q) => q === h || !within(q, p.x, p.z, 0.2) || q.cuts) && (h.covers!(p.x, p.z) || open(p))));
      continue;
    }
    const { w, d } = plan(h);
    // Corners a step out, and further where a neighbour or a rock is in the way of the first.
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      for (const out of [0.75, 1.3]) {
        const p = outward(h, sx * (w + out), sz * (d + out));
        if (lots.every((q) => q === h || !within(q, p.x, p.z, 0.45)) && open(p)) nodes.push(p);
      }
    }
    if (h.kind === 'field') nodes.push(outward(h, QUERN.x - 0.9, QUERN.z + 0.95), outward(h, QUERN.x + 0.9, QUERN.z + 0.95));
    // Out past the foot of the steps, on both sides.
    if (!h.kind) for (const s of [-1, 1]) nodes.push(...[outward(h, door.x + s * 2.3, FOOT + 0.45)].filter(open));
    if (walled(h)) nodes.push(outside(h), inside(h));
  }
  const n = nodes.length;
  const far = new Array<number>(n).fill(Infinity);
  const before = new Array<number>(n).fill(-1);
  const ahead = nodes.map((p) => Math.hypot(p.x - to.x, p.z - to.z));
  const seen = new Array<boolean>(n).fill(false);
  far[0] = 0;
  for (;;) {
    let i = -1;
    for (let k = 0; k < n; k++) if (!seen[k] && far[k]! < Infinity && (i < 0 || far[k]! + ahead[k]! < far[i]! + ahead[i]!)) i = k;
    if (i < 0) return null;
    if (i === 1) break;
    seen[i] = true;
    for (let k = 1; k < n; k++) {
      if (seen[k]) continue;
      const leg = Math.hypot(nodes[k]!.x - nodes[i]!.x, nodes[k]!.z - nodes[i]!.z);
      const d = far[i]! + leg;
      // Whoever stands at a corner already goes on to the next.
      if (i === 0 && k !== 1 && leg < 0.25) continue;
      if (d < far[k]! && d + ahead[k]! < far[1]! && clear(nodes[i]!, nodes[k]!, i === 0 || k === 1 ? 0.1 : 0.3)) [far[k], before[k]] = [d, i];
    }
  }
  let k = 1;
  while (before[k] !== 0) k = before[k]!;
  return k === 1 ? null : { ...nodes[k]!, left: far[1]! - far[k]! };
}
