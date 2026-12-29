import { wrapAngle } from '../core/math.ts';
import { MILL, PLACES, WHEEL_SPOTS } from '../world/layout.ts';
import { Mill, NUT_ROOM } from './mill.ts';
import { WHEELS, type Save } from './save.ts';

/** Something you can do where you stand. */
export interface Deed {
  id: string;
  /** Where it is, and from how near. */
  x: number;
  y: number;
  z: number;
  near: number;
  label: string;
  /** Works for as long as the key is held. */
  hold?: boolean;
  act(dt: number): void;
}

export interface Told {
  text: string;
  /** Good news is shown more warmly. */
  good?: boolean;
}

/** Positions that belong to the drawn mill, handed in so that the rules need no graphics. */
export interface MillPlaces {
  spindle: { x: number; z: number };
  tail: { out: number; y: number };
}

/** What you carry, know and have mended, and what can be done next. */
export class Story {
  readonly mill: Mill;
  carried: number[];
  taken: number[];
  places: Set<string>;
  /** Which carried wheel is in your hand. */
  hand = 0;
  readonly tell: Told[] = [];
  /** Set for one step when a place is entered for the first time. */
  arrived: string | null = null;
  private readonly at: MillPlaces;

  constructor(save: Save | null, at: MillPlaces) {
    this.at = at;
    this.mill = new Mill(save?.mill);
    this.carried = save?.carried ?? [];
    this.taken = save?.taken ?? [];
    this.places = new Set(save?.places ?? []);
  }

  get inHand(): number | null {
    return this.carried[this.hand % Math.max(1, this.carried.length)] ?? null;
  }

  private say(text: string, good = false): void {
    this.tell.push({ text, good });
  }

  private drop(teeth: number): void {
    this.carried = this.carried.filter((t) => t !== teeth);
    this.hand = 0;
  }

  step(dt: number, x: number, z: number, wind: number, from: number): void {
    this.arrived = null;
    for (const p of PLACES) {
      if (this.places.has(p.id) || Math.hypot(x - p.x, z - p.z) > p.radius) continue;
      this.places.add(p.id);
      this.arrived = p.name;
    }
    const event = this.mill.step(dt, wind, from);
    if (event === 'too-fast') this.say('The stone screams and the brake drops. It is geared too high.');
    if (event === 'too-slow') this.say('The stone drags and the brake drops. It is geared too low.');
    if (event === 'mended') this.say('Flour. Gannet Mill is grinding again.', true);
  }

  /** What the journal says to do next. */
  get aim(): string {
    const s = this.mill.state;
    if (s.mended) return 'Gannet Mill is grinding. The light and the lock still stand silent.';
    if (!this.places.has('mill')) return 'A windmill stands on the headland to the west. Its sails are not turning.';
    if (!s.nut || !s.wallower) {
      return s.nut
        ? 'The stone spindle has its wheel. The upright shaft still needs one at its head.'
        : 'Two wheels are missing from the mill: one on the stone spindle, one at the head of the shaft. Loose ones lie about the island.';
    }
    return 'Both wheels are in. Now the sails need cloth, the wind, and the brake off.';
  }

  /** Everything within reach of some spot; the caller picks the one being looked at. */
  deeds(): Deed[] {
    const list: Deed[] = [];
    const m = this.mill;
    const s = m.state;
    const { x: mx, y: my, z: mz } = MILL;

    for (const teeth of WHEELS) {
      if (this.taken.includes(teeth)) continue;
      const spot = WHEEL_SPOTS[teeth]!;
      list.push({
        id: `wheel-${teeth}`, x: spot.x, y: NaN, z: spot.z, near: 2.6, label: `Pick up the wheel with ${teeth} teeth`,
        act: () => {
          this.taken.push(teeth);
          this.carried.push(teeth);
          this.hand = this.carried.length - 1;
          this.say(`An oak wheel with ${teeth} teeth. Some mill is missing this.`);
        },
      });
    }

    const still = m.speed < 0.05;
    const slot = (id: string, x: number, y: number, z: number, near: number, has: number | null, fit: (t: number) => void, off: () => void, where: string): void => {
      const hand = this.inHand;
      if (has !== null) {
        list.push({
          id, x, y, z, near, label: still ? `Take the ${has}-tooth wheel off ${where}` : 'It is turning. Put the brake on first',
          act: () => {
            if (!still) return;
            off();
            this.carried.push(has);
            this.hand = this.carried.length - 1;
          },
        });
      } else if (hand !== null) {
        const more = this.carried.length > 1 ? '  (Q: another wheel)' : '';
        list.push({ id, x, y, z, near, label: `Fit the ${hand}-tooth wheel to ${where}${more}`, act: () => fit(hand) });
      } else {
        list.push({
          id, x, y, z, near, label: `Look at ${where}`,
          act: () => this.say(`A wheel is missing from ${where}.`),
        });
      }
    };
    const { spindle, tail } = this.at;
    slot('nut', mx + spindle.x, my + 1.5, mz + spindle.z, 2.1, s.nut, (t) => {
      if (Mill.nutFits(t)) {
        s.nut = t;
        this.drop(t);
        this.say('It drops onto the spindle and meets the great wheel, tooth for tooth.', true);
      } else {
        this.say(t > NUT_ROOM ? 'Too wide. It jams against the great wheel before it can drop.' : 'Too narrow. It does not reach the great wheel.');
      }
    }, () => (s.nut = null), 'the stone spindle');
    slot('wallower', mx, my + 1.5, mz, 1.5, s.wallower, (t) => {
      s.wallower = t;
      this.drop(t);
      this.say('You haul it up on the sack chain and wedge it on the shaft head.');
    }, () => (s.wallower = null), 'the shaft head');

    const rope = MILL.door - 0.36;
    list.push({
      id: 'brake', x: mx + Math.cos(rope) * 2.8, y: my + 1.5, z: mz + Math.sin(rope) * 2.8, near: 1.5,
      label: s.brake ? 'Pull the rope to let the brake off' : 'Let the rope go to put the brake on',
      act: () => {
        s.brake = !s.brake;
        if (!s.brake && !s.cloths) this.say('The sails creep. With no cloth on them the wind blows through.');
      },
    });
    list.push({
      id: 'beam', x: mx - Math.cos(MILL.door) * 2.2, y: my + 2.2, z: mz - Math.sin(MILL.door) * 2.2 + 1.1, near: 1.7,
      label: 'Read what is cut into the beam',
      act: () => this.say('"Eight turns of the stone to one of the sails. The brake wheel has 64 teeth, the great wheel 72."'),
    });

    const front = { x: mx + Math.cos(s.cap) * 5.2, z: mz + Math.sin(s.cap) * 5.2 };
    list.push({
      id: 'cloths', x: front.x, y: my + 1.6, z: front.z, near: 2.3,
      label: !still ? 'The sails are turning. Stand clear' : s.cloths ? 'Furl the sail cloths' : 'Spread the sail cloths',
      act: () => {
        if (still) s.cloths = !s.cloths;
      },
    });
    const pole = { x: mx - Math.cos(s.cap) * tail.out, z: mz - Math.sin(s.cap) * tail.out };
    if (!s.mended) {
      list.push({
        id: 'tail', x: pole.x, y: my + tail.y, z: pole.z, near: 2.6, hold: true, label: 'Hold to winch the cap round',
        act: (dt) => {
          s.cap = wrapAngle(s.cap + dt * 0.22);
        },
      });
    }
    return list;
  }
}

/** Picks the deed the player is most plainly looking at. */
export function pickDeed(
  deeds: readonly Deed[], eye: { x: number; y: number; z: number }, look: { x: number; y: number; z: number },
  groundAt: (x: number, z: number) => number,
): Deed | null {
  let best: Deed | null = null;
  let score = 0.55;
  for (const d of deeds) {
    const y = Number.isNaN(d.y) ? groundAt(d.x, d.z) + 0.4 : d.y;
    const dx = d.x - eye.x;
    const dy = y - eye.y;
    const dz = d.z - eye.z;
    const flat = Math.hypot(dx, dz);
    if (flat > d.near || Math.abs(dy) > 3) continue;
    const len = Math.hypot(dx, dy, dz) || 1;
    const facing = (dx * look.x + dy * look.y + dz * look.z) / len;
    // Something right at your feet counts even if you look over it.
    const s = facing + 0.35 * (1 - flat / d.near);
    if (s > score) {
      score = s;
      best = d;
    }
  }
  return best;
}
