import { clamp, wrapAngle } from '../core/math.ts';
import { BERTHS, JETTY, LIGHT, LOCK, MERROW, PADS, MILL, QUAY, PLACES, THING_SPOTS, WHEEL_SPOTS } from '../world/layout.ts';
import { insideMill, Mill, NUT_ROOM, SPINDLE, TAIL, WORKING } from './mill.ts';
import { CHARTED, Light, NOTCHES, TOWER } from './light.ts';
import { Dial, mark } from './dial.ts';
import { Boat, type BoatState, type BuiltBoat } from './boat.ts';
import { ADRIFT, BARGE, EQUAL, Lock, QUAY_LADDER } from './lock.ts';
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
  /** How far above or below your eyes it can be; 3 m if not given. */
  tall?: number;
  /** Only offered to eyes that are lower than this. */
  below?: number;
  /** Gives way to anything else that is in reach. */
  faint?: boolean;
  /** What Q does while this is on offer, and that in a word for a button. */
  turn?: () => void;
  turnsTo?: string;
  /** Comes after everything else, faint things too. */
  last?: boolean;
  /** How nearly it has to be looked at, as a cosine. */
  aim?: number;
  /** Only words: pressing the key would do nothing. */
  mute?: boolean;
  /** Works for as long as the key is held. */
  hold?: boolean;
  act(dt: number): void;
}

export interface Told {
  /** An answer, which waits for nobody. */
  now?: boolean;
  /** When a companion thought of it. Small talk that has waited too long is not said. */
  at?: number;
  /** Said once in a game, so it is never dropped. */
  keep?: boolean;
  text: string;
  /** Good news is shown more warmly. */
  good?: boolean;
  /** A whole machine runs again. */
  mended?: boolean;
}

/** Level ground at the foot of the dial. */
const MERROW_FOOT = PADS.find((p) => p.x === MERROW.x && p.z === MERROW.z)!.y;

/** What you carry, know and have mended, and what can be done next. */
export class Story {
  readonly mill: Mill;
  readonly light: Light;
  readonly lock: Lock;
  /** Every boat there is. The first was here before you. */
  readonly boats: Boat[];
  /** The one you sail, or sailed last. */
  mine = 0;
  /** Which of them the bells call. */
  private ringing = 0;
  private rowed = false;
  readonly dial: Dial;
  /** Set when a deed puts you somewhere else, like up a ladder. */
  lift: { x: number; y: number; z: number } | null = null;
  /** Set when the winch goes round the mill: how far, so that you go with it. */
  swing = 0;
  /** The gate you are leaning on, and which way each one was last pushed. */
  private lean = { gate: '', fresh: false, upper: true, lower: true };
  found: Thing[];
  bag: Thing[];
  carried: number[];
  taken: number[];
  places: Set<string>;
  /** Which carried wheel is in your hand. */
  hand = 0;
  readonly tell: Told[] = [];
  /** You have read the beam, and what the tide staff last said. */
  beam: boolean;
  private staff = '';
  private staffFor = 0;
  /** You have been told how she sails, since you last opened the game. */
  private sailed = false;
  /** Seconds until a new player hears where to begin. */
  private greet: number;
  /** Seconds until the last words, once all three machines run. */
  private last: number;
  private tide = 0;
  /** Set for one step when a place is entered for the first time. */
  arrived: string | null = null;
  /** Where the wind came from last, and how long the sails have been too weak. */
  private from = 0;
  private wind = 0;
  private weak = 0;

  /** Streams that do not run in this game. */
  private readonly dry: ReadonlySet<string>;

  constructor(save: Save | null, dry: readonly string[] = []) {
    this.dry = new Set(dry);
    this.mill = new Mill(save?.mill);
    this.light = new Light(save?.light);
    this.lock = new Lock(save?.lock);
    this.boats = [new Boat(save?.boat), ...(save?.fleet.boats ?? []).map((b) => new Boat(b))];
    this.mine = this.ringing = save?.fleet.mine ?? 0;
    this.dial = new Dial(save?.dial);
    this.beam = save?.beam ?? false;
    this.last = this.awake ? 0 : 7;
    this.greet = save?.places.some((p) => p !== 'landing') || save?.homestead.axe ? 0 : 5;
    this.found = save?.found ?? [];
    this.bag = save?.bag ?? [];
    this.carried = save?.carried ?? [];
    this.taken = save?.taken ?? [];
    this.places = new Set(save?.places ?? []);
  }

  get boat(): Boat {
    return this.boats[this.mine] ?? this.boats[0]!;
  }

  get fleet(): { boats: BoatState[]; mine: number } {
    return { boats: this.boats.slice(1).map((b) => (b.launching ? { ...b.state, launching: true } : b.state)), mine: this.mine };
  }

  /** A boat that you have just finished. She finds her own way down the beach. */
  launch(kind: BuiltBoat, x: number, z: number, turn: number): void {
    const b = new Boat({ x, z, turn, kind, aboard: false, known: true });
    b.launching = true;
    this.boats.push(b);
    // She is the one the bells call now, and yours, unless you are out in another.
    this.ringing = this.boats.length - 1;
    if (!this.boat.state.aboard) this.mine = this.ringing;
  }

  /** What to call a boat, when there may be several of a kind. */
  private title(b: Boat): string {
    const same = this.boats.filter((q) => q.state.kind === b.state.kind);
    const i = same.indexOf(b);
    return i === 0 ? b.make.name : `${['', 'second', 'third'][i] ?? 'last'} ${b.make.name}`;
  }

  get inHand(): number | null {
    return this.carried[this.hand % Math.max(1, this.carried.length)] ?? null;
  }

  private say(text: string, good = false, mended = false): void {
    // The greeting waits until this has been read.
    if (this.greet > 0) this.greet = Math.max(this.greet, 7);
    this.tell.push({ text, good, mended });
  }

  private drop(teeth: number): void {
    this.carried = this.carried.filter((t) => t !== teeth);
    this.hand = 0;
  }

  step(dt: number, x: number, z: number, wind: number, from: number, sea = 0): void {
    this.arrived = null;
    if (this.greet > 0 && (this.greet -= dt) <= 0) {
      this.say('A windmill stands still on the headland to the west, and a small boat lies at the landing stage here in the bay. Your journal keeps what you learn.  (Tab)');
    }
    if (!this.lean.fresh) this.lean.gate = '';
    this.toldFor -= dt;
    if (this.toldFor < 0) this.told = '';
    this.lean.fresh = false;
    const home = this.lock.step(dt, sea);
    const gate = this.lock.rested;
    if (gate) this.say(`The ${gate.which} gates ${gate.open ? 'stand wide open' : 'are shut'}.${gate.open && gate.which === 'upper' && this.lock.state.barge < LOCK.upperGate ? ' Now the barge can be hauled in.' : ''}`);
    if (home) this.say('The barge comes to rest against the quay. Harrow Lock is open to boats again.', true, true);
    for (const p of PLACES) {
      if (p.stream && this.dry.has(p.stream)) continue;
      if (this.places.has(p.id) || Math.hypot(x - p.x, z - p.z) > p.radius) continue;
      this.places.add(p.id);
      this.arrived = p.name;
    }
    this.dial.step(dt, sea);
    if (this.last > 0 && this.awake && (this.last -= dt) <= 0) {
      this.say('Sails, light and water. All of Skerrow is awake, and you woke it. Go where you like.', true, true);
    }
    // On the lighthouse rock it matters when the causeway goes under.
    if (!this.boat.state.aboard && !this.awake && this.tide <= -0.34 && sea > -0.34 && Math.hypot(x - LIGHT.x, z - LIGHT.z) < 80) {
      this.say('The tide is coming in, and will soon cover the causeway. After that you will have to wade, or wait.');
    }
    this.tide = sea;
    // The sea moves on, so an old reading is no help.
    if ((this.staffFor -= dt) < 0) this.staff = '';
    this.from = from;
    this.wind = wind;
    this.nudge(dt);
    if (this.light.step(dt)) this.say('One flash every ten seconds. Every ship out there will know where Skerrow is.', true, true);
    const event = this.mill.step(dt, wind, from);
    if (event === 'too-fast' || event === 'too-slow') this.geared = `${this.mill.state.wallower}/${this.mill.state.nut}`;
    if (event === 'too-fast') this.say('The stone screams and the brake drops. It is geared too high.');
    if (event === 'too-slow') this.say('The stone drags and the brake drops. It is geared too low.');
    if (event === 'mended') this.say('Flour. Gannet Mill is grinding again.', true, true);
  }

  /** The pair of wheels that the stone last refused. */
  private geared = '';

  /** All three machines run. */
  private get awake(): boolean {
    return this.mill.state.mended && this.light.state.mended && this.lock.state.mended;
  }

  /** Wheels, cloths and brake are as they should be. */
  private get rigged(): boolean {
    const s = this.mill.state;
    return !s.mended && !!s.nut && !!s.wallower && s.cloths && !s.brake;
  }

  /** The mill waits for nothing but wind, and a player who got this far should not have to. */
  get wantsWind(): boolean {
    return this.rigged && this.mill.facing(this.from) >= 0.75;
  }

  /** Everything is in place and the sails still cannot drive the stone: which of the two reasons is it? */
  private get short(): string | null {
    if (!this.rigged || this.mill.speed >= WORKING) return null;
    return this.mill.facing(this.from) < 0.75
      ? 'The sails face away from the wind. The winch on the long tail pole turns the cap.'
      : this.wind < 0.45 ? 'There is hardly any wind, but it is getting up.' : null;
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
    if (this.beam && !this.mill.state.mended) list.push('Cut into the mill\'s beam: eight turns of the stone to one of the sails. The brake wheel has 64 teeth, the great wheel 72.');
    const s = this.light.state;
    if (s.mended) list.push('The Skerry Light is keeping time: one flash every ten seconds.');
    else if (!this.places.has('light')) {
      if (this.mill.state.mended || this.places.has('harbour')) list.push('Out past the quay a lighthouse stands dark on its rock. The causeway to it is dry only at low water, and cairns lead round the rock from its far end. ' + (this.found.includes('oil') ? 'You have the oil for its lamp.' : 'Oil for its lamp was always landed at the end of the quay\'s pier.'));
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
              : s.panel && this.light.period === CHARTED ? 'The light keeps the time on the plate. Give it a moment.'
                : 'The light turns. The brass plate says how often it should flash; the governor sets the speed.');
      }
    }
    list.push(this.boat.state.known ? 'The bells at the landing stage and the quay call your boat in, wherever you left her.'
      : 'A small boat lies at the landing stage in the bay. The bell there calls her in, wherever you left her.');
    if (this.dial.state.mended) list.push('The dial on Merrow Rock keeps the tide.');
    else if (this.places.has('merrow')) list.push('The great dial on Merrow Rock has lost the tide. The staff in the water at its northern shore shows where the sea stands. Set the hand to match, then let the clutch in.' + this.staff);
    else if (this.boat.state.known) list.push('A rock stands alone in the sea to the south-east, with a great dial on it.');
    const lock = this.lockAim;
    if (lock) list.push(lock);
    if (this.awake) list.push('Sails, light and water: all of Skerrow is awake. Go where you like.');
    return list;
  }

  /** Whether the water of a place runs in this game, for places that have any. */
  runs(id: string): boolean {
    const stream = PLACES.find((p) => p.id === id)?.stream;
    return !stream || !this.dry.has(stream);
  }

  /** The first thing that is still to be done, or null once all of it is. */
  get next(): string | null {
    return this.aims.find((a) => !/^(Gannet Mill is|The Skerry Light is|The bells|A small boat|The dial|Sails, light)/.test(a)) ?? null;
  }

  /** What the lock needs next, once you have seen it or have little else to do. */
  private get lockAim(): string | null {
    const s = this.lock.state;
    if (s.mended) return 'Harrow Lock works, and the barge lies at the quay.';
    if (!this.places.has('lock') && this.bag.includes('windlass')) return 'An iron windlass, made to draw the sluices of a canal lock. Boats would want one near the mouth of the river.';
    if (!this.places.has('lock')) return this.places.has('harbour') ? 'North of the quay store, a canal comes down to the river through a lock. A barge lies stranded above it.' : null;
    if (!s.windlass) {
      return this.bag.includes('windlass') ? 'The windlass fits the sluices of Harrow Lock.'
        : 'Harrow Lock has no windlass, and its sluices cannot be drawn without one. Its keeper liked to eat lunch on the top of Old Skerrow, where a path marked with cairns climbs from Lantern Tarn.';
    }
    if (s.barge >= ADRIFT) return 'The tide has the barge now.';
    if (s.barge < LOCK.upperGate && s.upperGate === 1) return 'The upper gates stand wide open. Haul the barge into the lock from the bank beside it.';
    if (s.barge < LOCK.upperGate) return 'The barge waits in the pool above the lock. A gate only opens when the water stands level on both sides of it.';
    if (s.lowerGate === 1 || s.barge > LOCK.lowerGate) return 'The way to the river is open. Haul the barge out to where the tide can take it.';
    if (this.lock.level - this.lock.sea <= EQUAL) return 'The water in the lock is down to the tide. The lower gates will open now.';
    return 'The barge is in the lock. Shut the gate behind it, and let the water down to the tide.';
  }

  /** What the mill needs next. */
  get aim(): string {
    const s = this.mill.state;
    if (s.mended) return 'Gannet Mill is grinding.';
    if (!this.places.has('mill')) return 'A windmill stands on the headland to the west. Its sails are not turning.';
    if (!s.nut || !s.wallower) {
      const loose = this.taken.length < WHEELS.length ? ' Loose ones lie about the island.' : '';
      return s.nut
        ? `The stone spindle has its wheel of ${s.nut} teeth. The upright shaft still needs one at its head.`
        : (s.wallower ? `The shaft head has a wheel of ${s.wallower} teeth now. The stone spindle still needs one${s.wallower === 18 ? ', and only the smallest fits there' : ''}.${loose}`
          : `Two wheels are missing from the mill: one on the stone spindle, one at the head of the shaft.${loose}`)
          + (this.places.has('mill') && !this.taken.includes(18) ? ' The miller\'s children rolled the smallest away north over the moor, as far as the standing stones.' : '');
    }
    if (this.short) return this.short;
    if (this.geared === `${s.wallower}/${s.nut}`) return `With ${s.wallower} teeth on the shaft and ${s.nut} on the spindle the mill is geared wrong, and the brake drops. Another wheel must go on the shaft head.`;
    const left = [
      !s.cloths && 'the sails need their cloths',
      this.mill.facing(this.from) < 0.75 && 'the winch on the long tail pole must turn them into the wind',
      s.brake && 'the rope inside lets the brake off',
    ].filter((w): w is string => typeof w === 'string');
    return `Both wheels are in: ${s.wallower} teeth on the shaft, ${s.nut} on the spindle. ${left.length ? `Now ${left.join(', and ')}.` : 'The sails are turning.'}`;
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
          this.say(`An oak wheel with ${teeth} teeth. ${s.mended ? 'The mill has all it needs.' : this.places.has('mill') ? 'It has the look of a mill wheel.' : 'It must belong in a mill.'}`);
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
        if (s.brake || s.mended) return;
        this.say(this.mill.facing(this.from) < 0.75 ? 'Nothing stirs. The sails face away from the wind, and the winch on the long tail pole turns the cap.'
          : !s.cloths ? 'The sails creep. With no cloth on them the wind blows through.'
          : !s.nut || !s.wallower ? 'The sails turn, but they drive nothing yet.'
            : this.short ?? 'The sails take the wind, and the whole mill begins to hum.');
        this.weak = 0;
      },
    });
    list.push({
      id: 'beam', x: mx - Math.cos(MILL.door) * 2.2, y: my + 2.2, z: mz - Math.sin(MILL.door) * 2.2 + 1.1, near: 1.7, indoors: true,
      label: 'Read what is cut into the beam',
      act: () => {
        this.beam = true;
        this.say('"Eight turns of the stone to one of the sails. The brake wheel has 64 teeth, the great wheel 72."');
      },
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
      const how = square > 0.75 ? 'nearly into the wind' : 'away from the wind';
      list.push({
        id: 'tail', x: pole.x, y: my + TAIL.y, z: pole.z, near: 2.8, hold: true,
        label: square > 0.97 ? 'The sails face full into the wind. Leave the winch there' : `Hold to winch the cap round. The sails face ${how}`,
        act: (dt) => {
          // The winch goes whichever way is shorter.
          const by = clamp(wrapAngle(this.from - s.cap), -0.22 * dt, 0.22 * dt);
          s.cap = wrapAngle(s.cap + by);
          this.swing += by;
        },
      });
    }
    list.push({
      id: 'rungs', x: mx - 2.3, y: my + 1.6, z: mz + 1.8, near: 1.5, indoors: true, label: 'Look up the ladder',
      act: () => this.say('The rungs higher up are rotten through. The sack chain will reach the shaft head from the floor.'),
    });
    this.lampRoom(list);
    this.lockside(list);
    this.moorings(list);
    this.tideDial(list);
    return list;
  }

  private tideDial(list: Deed[]): void {
    const { dial, lock } = this;
    const { x, z, staff } = MERROW;
    const foot = MERROW_FOOT;
    list.push({
      id: 'staff', x: staff.x, y: 1, z: staff.z, near: 14, tall: 6, label: 'Read the tide staff',
      act: () => {
        this.staffFor = 120;
        this.staff = ` The staff last read ${mark(lock.sea)}.`;
        this.say(`The water stands at ${mark(lock.sea)} on the staff.`);
      },
    });
    if (dial.state.mended) return;
    list.push({
      id: 'dial', x, y: foot + 1.05, z: z - 2.1, near: 2.2, hold: true, label: `Hold to turn the hand  (it points to ${mark(dial.state.hand)})`,
      act: (dt) => dial.wind(dt),
    });
    list.push({
      id: 'clutch', x: x + 0.95, y: foot + 1.5, z: z - 1.75, near: 2.2, label: 'Let the clutch in',
      act: () => {
        if (dial.engage(lock.sea)) this.say('The clutch bites, and the hand creeps with the sea. Your journal can give the hour of every tide now.', true, true);
        else this.say('The clutch slips. The hand has to stand where the sea stands, and the sea does not wait.');
      },
    });
  }

  private moorings(list: Deed[]): void {
    const { boat } = this;
    if (boat.state.aboard) return;
    this.boats.forEach((b, i) => {
      const { x, z } = b.state;
      list.push({
        id: i ? `board-${i}` : 'board', x, y: b.y + 0.4, z, near: b.make.long * 0.5 + 1.6, tall: 5, label: `Climb into the ${this.title(b)}`,
        act: () => {
          this.mine = this.ringing = i;
          b.state.aboard = true;
          if (!b.make.sail) this.say(this.rowed ? 'The oars drop into their pins.' : 'Forward rows, left and right turn her, and back slows her. She needs no wind, floats in a hand of water, and fits under any bridge.');
          else this.say(this.sailed ? `The sail${b.state.kind ? 's go' : ' goes'} up with a rattle.` : 'Forward fills the sail. Left and right steer, and back slows her. She will not sail straight into the wind, so then the oars come out.');
          if (b.make.sail) this.sailed = true;
          else this.rowed = true;
          b.state.known = true;
        },
      });
    });
    const rungs = (JETTY.x0 + JETTY.x1) / 2;
    list.push({
      id: 'stage', x: rungs, y: Math.max(this.lock.sea + 0.9, 0.9), z: JETTY.z1 - 9, near: 4.4, below: JETTY.y + 0.9, label: 'Climb onto the landing stage',
      act: () => (this.lift = { x: rungs, y: JETTY.y, z: JETTY.z1 - 9 }),
    });
    const called = this.boats[this.ringing % this.boats.length]!;
    const next = this.boats[(this.ringing + 1) % this.boats.length]!;
    for (const b of BERTHS) {
      if (Math.hypot(called.state.x - b.x, called.state.z - b.z) < 4 && this.boats.length < 2) continue;
      list.push({
        id: `bell-${b.id}`, ...(next === called ? {} : { turn: () => void this.ringing++ }), x: b.bell.x + 0.3, y: (b.id === 'landing' ? JETTY.y : QUAY.y) + 1.4, z: b.bell.z, near: 2.4, label: `Ring for the ${this.title(called)}${next === called ? '' : `  (Q: ${next === this.boats[0] ? 'the first boat' : this.title(next)})`}`,
        act: () => {
          called.call(b, this.boats);
          called.state.known = true;
          this.say('The bell carries a long way over the water. She comes in on her line as if she had been waiting.');
        },
      });
    }
  }

  private take(list: Deed[], thing: Thing, x: number, y: number, z: number, label: string, words: string): void {
    if (this.found.includes(thing)) return;
    list.push({
      id: thing, x, y, z, near: 2.4, label,
      act: () => {
        this.found.push(thing);
        this.bag.push(thing);
        this.say(words);
      },
    });
  }

  private lockside(list: Deed[]): void {
    const { lock } = this;
    const s = lock.state;
    const { windlass } = THING_SPOTS;
    this.take(list, 'windlass', windlass.x, NaN, windlass.z, 'Take the iron windlass', 'A cranked iron handle, worn bright by hands. Beside it lie some very old crumbs.');
    const side = LOCK.z + LOCK.half;
    for (const which of ['upper', 'lower'] as const) {
      const gate = which === 'upper' ? LOCK.upperGate : LOCK.lowerGate;
      const outside = which === 'upper' ? LOCK.pool.level : lock.sea;
      const open = which === 'upper' ? s.upperGate : s.lowerGate;
      const has = this.bag.includes('windlass');
      list.push({
        id: `sluice-${which}`, x: gate + (which === 'upper' ? 2.6 : -2.6), y: LOCK.top + 0.9, z: side + 0.5, near: 2,
        label: !s.windlass ? (has ? 'Fit the windlass and draw the sluice' : 'Look at the sluice gear')
          : s[which] ? `Drop the ${which} sluice` : `Draw the ${which} sluice, to let water ${which === 'upper' ? 'in' : 'out'}`,
        act: () => {
          if (!s.windlass && !has) return this.say('A rack, a pinion and a square iron peg. The handle that fits on it is gone.');
          let fitted = false;
          if (!s.windlass) {
            s.windlass = true;
            this.bag = this.bag.filter((t) => t !== 'windlass');
            fitted = true;
          }
          s[which] = !s[which];
          if (fitted) this.say('The windlass fits, here and on the other post. Leave it where it is.');
          const other = which === 'upper' ? s.lower || s.lowerGate > 0 : s.upper || s.upperGate > 0;
          if (s[which] && other) this.say('Water comes in at one end and runs out at the other. The far end has to be shut.');
          else if (s[which] && Math.abs(outside - lock.level) > EQUAL) this.say(which === 'upper' ? 'Water boils up in the chamber.' : 'Water thunders out below the gates.');
        },
      });
      // The beam swings with the gate, and you walk with it.
      const turn = open * 1.22;
      list.push({
        id: `gate-${which}`, x: gate + Math.sin(0.35 + turn) * 3, y: LOCK.top + 0.9, z: side + 0.2 + Math.cos(0.35 + turn) * 3, near: 2.6, hold: true,
        label: open === 0 ? `Hold to push the ${which} gates open` : open === 1 ? `Hold to push the ${which} gates shut` : `Hold to push the ${which} gates ${this.lean[which] ? 'open' : 'shut'}`,
        act: (dt) => {
          const { lean } = this;
          // A gate that stands fully one way goes the other way the next time you lean on it.
          if (lean.gate !== which && (open === 0 || open === 1)) lean[which] = open === 0;
          lean.gate = which;
          lean.fresh = true;
          const got = lock.push(which, lean[which], dt);
          if (got === 'moved') return;
          this.once(got, got === 'barge' ? 'The barge lies in the way of the gates.'
            : `The water stands ${Math.abs(outside - lock.level).toFixed(1)} m higher on one side. Nobody can push against that.`);
        },
      });
    }
    if (s.barge < ADRIFT) {
      const bow = s.barge + BARGE.long / 2 - 2.5;
      const pool = bow < LOCK.walls.x0 - 3;
      list.push({
        id: 'haul', x: bow, y: Math.max(lock.waterAt(s.barge) + 1, pool ? LOCK.pool.level + 1 : 0), z: LOCK.z + (pool ? 5.5 : 2.6 + 3.8 * clamp((bow - 510) / 9)), near: bow > 514 ? 10 : 7.5, tall: 7.5, hold: true,
        label: 'Hold to haul the barge towards the sea',
        act: (dt) => {
          if (!lock.haul(dt)) this.once('stuck', 'It lies against the gates. They have to stand wide open.');
        },
      });
    }
    for (const [id, x, z, text] of [
      ['hut', 505.5, LOCK.z + 9.2 - 1.05, 'Locked. Through the glass: a stool, a kettle, and a calendar many years old.'],
      ['store', QUAY.shed.x + 1.2, QUAY.shed.z + QUAY.shed.d / 2, 'Swollen shut by the damp. It smells of tar and rope.'],
    ] as const) list.push({ id, x, y: (id === 'hut' ? LOCK.top : QUAY.y) + 1.3, z, near: 2.4, label: 'Try the door', act: () => this.say(text) });
    list.push({
      id: 'ashore', x: QUAY_LADDER.x, y: Math.max(lock.sea + 1.2, 1.4), z: QUAY_LADDER.z, near: 2.8, below: QUAY.y + 0.95, label: 'Climb the ladder to the quay',
      act: () => (this.lift = { x: QUAY_LADDER.x - 0.9, y: QUAY.y, z: QUAY_LADDER.z }),
    });
    const wet = { x: (LOCK.upperGate + LOCK.lowerGate) / 2, y: lock.level + 0.6, z: side };
    list.push({
      id: 'ladder', ...wet, near: 3.4, below: LOCK.top + 0.9, label: 'Climb the ladder out of the lock',
      act: () => (this.lift = { x: wet.x, y: LOCK.top, z: side + 0.8 }),
    });
  }

  private told = '';
  private toldFor = 0;
  /** Says something about a thing you are holding on to, but not over and over. */
  private once(key: string, text: string): void {
    if (this.told === key) return;
    this.told = key;
    this.toldFor = 7;
    this.say(text);
  }

  private lampRoom(list: Deed[]): void {
    const s = this.light.state;
    const take = (thing: Thing, x: number, y: number, z: number, label: string, words: string): void => this.take(list, thing, x, y, z, label, words);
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
          this.say(`It slides home behind its brass catches. The lens is whole.${s.oil ? '' : ' The lamp behind it is still dry.'}`, true);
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
    // Once it agrees with the plate, one more press should not undo it.
    const right = s.lit && s.panel && s.wound > 0 && this.light.period === CHARTED;
    if (!s.mended) {
      list.push({
        id: 'governor', ...spot(3, 1.0), near: 1.9,
        label: right ? 'It keeps the time on the plate. Let it settle' : `Move the governor  (set to ${s.notch + 1} of ${NOTCHES.length})`,
        act: () => {
          if (right) return;
          s.notch = (s.notch + 1) % NOTCHES.length;
          const { period } = this.light;
          this.say(s.wound <= 0 ? 'The brass balls sit further out, but nothing turns. The weight is down.'
            : `The hum of the clockwork changes. Now a panel passes every ${period} seconds${period !== CHARTED ? '' : s.lit && s.panel ? ', as the plate says. Give it one full turn' : `, as the plate says. Now it wants ${!s.panel ? 'its fourth panel' : 'its lamp lit'}`}.`);
        },
      });
    }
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
  groundAt: (x: number, z: number) => number, held: string | null = null,
): Deed | null {
  let best: Deed | null = null;
  let second: Deed | null = null;
  let third: Deed | null = null;
  const inside = insideMill(eye.x, eye.z);
  const deck = LIGHT.y + TOWER.deck;
  let score = 0.5;
  let dim = 0.72;
  for (const d of deeds) {
    if (d.indoors !== undefined && d.indoors !== inside && Math.hypot(d.x - MILL.x, d.z - MILL.z) < 12) continue;
    if (d.below !== undefined && eye.y > d.below) continue;
    const y = Number.isNaN(d.y) ? groundAt(d.x, d.z) + 0.4 : d.y;
    // Nothing in the lamp room can be done through its floor.
    if (y > deck && eye.y < deck + 1 && Math.hypot(d.x - LIGHT.x, d.z - LIGHT.z) < TOWER.room) continue;
    const dx = d.x - eye.x;
    const dy = y - eye.y;
    const dz = d.z - eye.z;
    const flat = Math.hypot(dx, dz);
    if (flat > d.near || Math.abs(dy) > (d.tall ?? 3)) continue;
    // What you are already hauling or turning stays in your hands while you look where you walk.
    if (d.id === held) return d;
    const len = Math.hypot(dx, dy, dz) || 1;
    const facing = (dx * look.x + dy * look.y + dz * look.z) / len;
    // What you look at comes first. Something right at your feet counts even if you look over it.
    // Faint things always have to be looked at, or they would take the key from what you came to do.
    if ((flat > 1.3 || d.faint) && facing < (d.aim ?? 0.5)) continue;
    const s = facing + 0.2 * (1 - flat / d.near);
    if (d.last) {
      third ??= d;
      continue;
    }
    if (d.faint) {
      // Of several people side by side, the one you look at.
      if (s > dim) [dim, second] = [s, d];
      continue;
    }
    if (s > score) {
      score = s;
      best = d;
    }
  }
  return best ?? second ?? third;
}
