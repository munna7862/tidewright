import { clamp, wrapAngle } from '../core/math.ts';
import { LIGHT, MILL, PLACES, THING_SPOTS, WHEEL_SPOTS } from '../world/layout.ts';
import { insideMill, Mill, NUT_ROOM, SPINDLE, TAIL, WORKING } from './mill.ts';
import { Light, NOTCHES, TOWER } from './light.ts';
import { WHEELS, type Save, type Thing } from './save.ts';

/** Something you can do where you stand. */
export interface Deed {
  id: string;
  /** Where it is, and from how near. */
  x: number;
  y: number;
  z: number;
  near: number;
  /** Set for things that a wall can hide: on which side of the mill's wall it is. */
  indoors?: boolean;
  label: string;
  /** Works for as long as the key is held. */
  hold?: boolean;
  act(dt: number): void;
}

export interface Told {
  text: string;
  /** Good news is shown more warmly. */
  good?: boolean;
  /** A whole machine runs again. */
  mended?: boolean;
}

/** What you carry, know and have mended, and what can be done next. */
export class Story {
  readonly mill: Mill;
  readonly light: Light;
  found: Thing[];
  bag: Thing[];
  carried: number[];
  taken: number[];
  places: Set<string>;
  /** Which carried wheel is in your hand. */
  hand = 0;
  readonly tell: Told[] = [];
  /** Set for one step when a place is entered for the first time. */
  arrived: string | null = null;
  /** Where the wind came from last, and how long the sails have been too weak. */
  private from = 0;
  private wind = 0;
  private weak = 0;

  constructor(save: Save | null) {
    this.mill = new Mill(save?.mill);
    this.light = new Light(save?.light);
    this.found = save?.found ?? [];
    this.bag = save?.bag ?? [];
    this.carried = save?.carried ?? [];
    this.taken = save?.taken ?? [];
    this.places = new Set(save?.places ?? []);
  }

  get inHand(): number | null {
    return this.carried[this.hand % Math.max(1, this.carried.length)] ?? null;
  }

  private say(text: string, good = false, mended = false): void {
    this.tell.push({ text, good, mended });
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
    this.from = from;
    this.wind = wind;
    this.nudge(dt);
    if (this.light.step(dt)) this.say('One flash every ten seconds. Every ship out there knows where Skerrow is tonight.', true, true);
    const event = this.mill.step(dt, wind, from);
    if (event === 'too-fast') this.say('The stone screams and the brake drops. It is geared too high.');
    if (event === 'too-slow') this.say('The stone drags and the brake drops. It is geared too low.');
    if (event === 'mended') this.say('Flour. Gannet Mill is grinding again.', true, true);
  }

  /** Everything is in place and the sails still cannot drive the stone: which of the two reasons is it? */
  private get short(): string | null {
    const s = this.mill.state;
    if (s.mended || !s.nut || !s.wallower || !s.cloths || s.brake || this.mill.speed >= WORKING) return null;
    return this.mill.facing(this.from) < 0.75
      ? 'The sails face away from the wind. The winch on the long tail pole turns the cap.'
      : this.wind < 0.45 ? 'There is hardly any wind. It will come back.' : null;
  }

  private nudge(dt: number): void {
    this.weak = this.short ? this.weak + dt : 0;
    if (this.weak < 9) return;
    this.weak = -20;
    this.say(this.short!);
  }

  /** What the journal says to do next: a line for each machine you know about. */
  get aims(): string[] {
    const list = [this.aim];
    const s = this.light.state;
    if (s.mended) list.push('The Skerry Light is keeping time: one flash every ten seconds.');
    else if (!this.places.has('light')) {
      if (this.mill.state.mended || this.places.has('harbour')) list.push('Out past the quay a lighthouse stands dark on its rock. The causeway to it is dry only at low water.');
    } else {
      const wants = [
        !s.panel && !this.bag.includes('panel') && 'One of the four glass panels is gone from its lens. A chalk note on the lamp room wall says that it went up to Lantern Tarn, to be washed in soft water.',
        !s.oil && !this.bag.includes('oil') && 'The lamp is dry. Oil was landed at the end of the pier at Harrow Quay.',
      ].filter((w): w is string => typeof w === 'string');
      list.push(...wants);
      if (wants.length === 0) {
        list.push(!s.panel || !s.oil ? 'You have what the lamp room needs. It is a long way up.'
          : !s.lit ? 'The lamp has oil and glass. It wants lighting.'
            : s.wound === 0 ? 'The lens stands still until its weight is wound up.'
              : 'The light turns. The brass plate says how often it should flash; the governor sets the speed.');
      }
    }
    if (this.mill.state.mended && s.mended) list.push('Only the lock below the river bend still stands silent.');
    return list;
  }

  /** What the mill needs next. */
  get aim(): string {
    const s = this.mill.state;
    if (s.mended) return 'Gannet Mill is grinding.';
    if (!this.places.has('mill')) return 'A windmill stands on the headland to the west. Its sails are not turning.';
    if (!s.nut || !s.wallower) {
      return s.nut
        ? 'The stone spindle has its wheel. The upright shaft still needs one at its head.'
        : 'Two wheels are missing from the mill: one on the stone spindle, one at the head of the shaft. Loose ones lie about the island.';
    }
    if (this.short) return this.short;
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
        id: `wheel-${teeth}`, x: spot.x, y: NaN, z: spot.z, near: 2.6, indoors: insideMill(spot.x, spot.z),
        label: `Pick up the wheel with ${teeth} teeth`,
        act: () => {
          this.taken.push(teeth);
          this.carried.push(teeth);
          this.hand = this.carried.length - 1;
          this.say(`An oak wheel with ${teeth} teeth. Some mill is missing this.`);
        },
      });
    }

    const still = m.speed < 0.05;
    // A mended mill keeps its wheels.
    const slot = (id: string, x: number, y: number, z: number, near: number, has: number | null, fit: (t: number) => void, off: () => void, where: string): void => {
      const hand = this.inHand;
      if (s.mended) return;
      if (has !== null) {
        list.push({
          id, x, y, z, near, indoors: true, label: still ? `Take the ${has}-tooth wheel off ${where}` : 'It is turning. Put the brake on first',
          act: () => {
            if (!still) return;
            off();
            this.carried.push(has);
            this.hand = this.carried.length - 1;
          },
        });
      } else if (hand !== null) {
        const more = this.carried.length > 1 ? '  (Q: another wheel)' : '';
        list.push({ id, x, y, z, near, indoors: true, label: `Fit the ${hand}-tooth wheel to ${where}${more}`, act: () => fit(hand) });
      } else {
        list.push({
          id, x, y, z, near, indoors: true, label: `Look at ${where}`,
          act: () => this.say(`A wheel is missing from ${where}.`),
        });
      }
    };
    slot('nut', mx + SPINDLE.x, my + 1.5, mz + SPINDLE.z, 2.1, s.nut, (t) => {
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
      id: 'brake', x: mx + Math.cos(rope) * 2.8, y: my + 1.5, z: mz + Math.sin(rope) * 2.8, near: 1.5, indoors: true,
      label: s.brake ? 'Pull the rope to let the brake off' : 'Let the rope go to put the brake on',
      act: () => {
        s.brake = !s.brake;
        if (!s.brake && !s.cloths) this.say('The sails creep. With no cloth on them the wind blows through.');
      },
    });
    list.push({
      id: 'beam', x: mx - Math.cos(MILL.door) * 2.2, y: my + 2.2, z: mz - Math.sin(MILL.door) * 2.2 + 1.1, near: 1.7, indoors: true,
      label: 'Read what is cut into the beam',
      act: () => this.say('"Eight turns of the stone to one of the sails. The brake wheel has 64 teeth, the great wheel 72."'),
    });

    const front = { x: mx + Math.cos(s.cap) * 5.2, z: mz + Math.sin(s.cap) * 5.2 };
    list.push({
      id: 'cloths', x: front.x, y: my + 1.6, z: front.z, near: 2.3, indoors: false,
      label: !still ? 'The sails are turning. Stand clear' : s.cloths ? 'Furl the sail cloths' : 'Spread the sail cloths',
      act: () => {
        if (still) s.cloths = !s.cloths;
      },
    });
    const pole = { x: mx - Math.cos(s.cap) * TAIL.out, z: mz - Math.sin(s.cap) * TAIL.out };
    if (!s.mended) {
      const square = this.mill.facing(this.from);
      const how = square > 0.97 ? 'square to the wind' : square > 0.75 ? 'nearly into the wind' : 'away from the wind';
      list.push({
        id: 'tail', x: pole.x, y: my + TAIL.y, z: pole.z, near: 2.6, hold: true, 
        label: `Hold to winch the cap round. The sails face ${how}`,
        act: (dt) => {
          // The winch goes whichever way is shorter.
          s.cap = wrapAngle(s.cap + clamp(wrapAngle(this.from - s.cap), -0.22 * dt, 0.22 * dt));
        },
      });
    }
    this.lampRoom(list);
    return list;
  }

  private lampRoom(list: Deed[]): void {
    const s = this.light.state;
    const take = (thing: Thing, x: number, y: number, z: number, label: string, words: string): void => {
      if (this.found.includes(thing)) return;
      list.push({
        id: thing, x, y, z, near: 2.4, label,
        act: () => {
          this.found.push(thing);
          this.bag.push(thing);
          this.say(words);
        },
      });
    };
    const { oil, panel } = THING_SPOTS;
    take('oil', oil.x, oil.y, oil.z, 'Take the can of lamp oil', 'Colza oil, still sealed. It is stencilled "SKERRY LIGHT".');
    take('panel', panel.x, NaN, panel.z, 'Take the glass panel', 'A bullseye lens in a brass frame, as big as a tray, wrapped in sacking. It throws a spot of sun on the grass.');

    const deck = LIGHT.y + TOWER.deck;
    // The works stand side by side round the foot of the lens, on the side that has a floor.
    const spot = (quarter: number, up: number): { x: number; y: number; z: number } => {
      const a = LAMP_WORKS + quarter * WORKS_APART;
      return { x: LIGHT.x + Math.cos(a) * 0.72, y: deck + up, z: LIGHT.z + Math.sin(a) * 0.72 };
    };
    if (!s.panel) {
      const has = this.bag.includes('panel');
      list.push({
        id: 'fit-panel', ...spot(0, 1.9), near: 1.9, label: has ? 'Fit the glass panel into the lens' : 'Look at the lens',
        act: () => {
          if (!has) return this.say('Three great panels of ringed glass, and an empty frame where the fourth should be.');
          s.panel = true;
          this.bag = this.bag.filter((t) => t !== 'panel');
          this.say('It slides home behind its brass catches. The lens is whole.', true);
        },
      });
    }
    if (!s.mended) {
      const has = this.bag.includes('oil');
      list.push({
        id: 'lamp', ...spot(1, 1.35), near: 1.9,
        label: !s.oil ? (has ? 'Fill the lamp with oil' : 'Look at the lamp') : s.lit ? 'Put the lamp out' : 'Light the lamp',
        act: () => {
          if (!s.oil && !has) return this.say('The lamp is clean, trimmed and bone dry.');
          if (!s.oil) {
            s.oil = true;
            this.bag = this.bag.filter((t) => t !== 'oil');
            return this.say('The oil goes in with a sound like a held breath.');
          }
          s.lit = !s.lit;
          if (s.lit) this.say(s.wound > 0 ? 'The wick takes, and the beams swing out over the sea.' : 'The wick takes. Beams stand out over the sea, but they do not move.');
        },
      });
      list.push({
        id: 'crank', ...spot(2, 1.0), near: 1.9, hold: s.wound < 0.99,
        label: s.wound >= 0.99 ? 'The weight is at the top' : `Hold to wind up the weight  (${Math.round(s.wound * 100)}%)`,
        act: (dt) => this.light.wind(dt),
      });
    }
    list.push({
      id: 'governor', ...spot(3, 1.0), near: 1.9,
      label: s.mended ? 'The governor is set just right' : `Move the governor  (set to ${s.notch + 1} of ${NOTCHES.length})`,
      act: () => {
        if (s.mended) return;
        s.notch = (s.notch + 1) % NOTCHES.length;
        this.say(s.wound > 0 ? `The hum of the clockwork changes. Now a panel passes every ${this.light.period} seconds.`
          : 'The brass balls sit further out, but nothing turns. The weight is down.');
      },
    });
    const plate = LAMP_WORKS + 1.5 * WORKS_APART;
    list.push({
      id: 'plate', x: LIGHT.x + Math.cos(plate) * 0.8, y: deck + 0.85, z: LIGHT.z + Math.sin(plate) * 0.8, near: 1.6, label: 'Read the brass plate',
      act: () => this.say('"SKERRY LIGHT. One flash every ten seconds. Seen from eighteen miles."'),
    });
  }
}

/** Where the works of the light begin, as an angle: you meet them as you come up the stair. */
export const LAMP_WORKS = 1.95;
export const WORKS_APART = 0.72;

/** Picks the deed the player is most plainly looking at. */
export function pickDeed(
  deeds: readonly Deed[], eye: { x: number; y: number; z: number }, look: { x: number; y: number; z: number },
  groundAt: (x: number, z: number) => number,
): Deed | null {
  let best: Deed | null = null;
  const inside = insideMill(eye.x, eye.z);
  const deck = LIGHT.y + TOWER.deck;
  let score = 0.55;
  for (const d of deeds) {
    if (d.indoors !== undefined && d.indoors !== inside && Math.hypot(d.x - MILL.x, d.z - MILL.z) < 12) continue;
    const y = Number.isNaN(d.y) ? groundAt(d.x, d.z) + 0.4 : d.y;
    // Nothing in the lamp room can be done through its floor.
    if (y > deck && eye.y < deck + 1 && Math.hypot(d.x - LIGHT.x, d.z - LIGHT.z) < TOWER.room) continue;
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
