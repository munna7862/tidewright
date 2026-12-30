import { clamp, lerp, smoothstep, TAU } from '../core/math.ts';
import { hash2 } from '../core/noise.ts';

export type WeatherName = 'clear' | 'fair' | 'breezy' | 'overcast' | 'rain' | 'storm' | 'fog';

/** What the air is doing. Everything runs from 0 to 1 unless it says otherwise. */
export interface Air {
  /** How much of the sky is cloud. */
  cover: number;
  /** Flat sheets at 0, towers at 1. */
  tall: number;
  /** How solid the clouds are; 1 is an ordinary white cloud. */
  dense: number;
  /** Thin streaks of ice, very high up. */
  cirrus: number;
  rain: number;
  /** Strength of the wind. Below 0.27 it could not turn a mill. */
  wind: number;
  /** Dust and damp in the air; 1 is a clear day. */
  haze: number;
  /** Fog near the ground, as light lost for each metre. */
  mist: number;
  thunder: number;
}

export const KINDS: Record<WeatherName, Air> = {
  clear: { cover: 0.16, tall: 0.3, dense: 0.8, cirrus: 0.55, rain: 0, wind: 0.32, haze: 0.9, mist: 0, thunder: 0 },
  fair: { cover: 0.42, tall: 0.45, dense: 1, cirrus: 0.35, rain: 0, wind: 0.42, haze: 1, mist: 0, thunder: 0 },
  breezy: { cover: 0.55, tall: 0.6, dense: 1.1, cirrus: 0.2, rain: 0, wind: 0.66, haze: 1.05, mist: 0, thunder: 0 },
  overcast: { cover: 0.84, tall: 0.3, dense: 1.1, cirrus: 0, rain: 0, wind: 0.4, haze: 1.7, mist: 0.00005, thunder: 0 },
  rain: { cover: 0.93, tall: 0.45, dense: 1.4, cirrus: 0, rain: 0.65, wind: 0.5, haze: 2.3, mist: 0.0022, thunder: 0 },
  storm: { cover: 0.97, tall: 0.85, dense: 1.8, cirrus: 0, rain: 1, wind: 0.92, haze: 2.6, mist: 0.0024, thunder: 1 },
  fog: { cover: 0.5, tall: 0.1, dense: 0.7, cirrus: 0.2, rain: 0, wind: 0.3, haze: 2, mist: 0.011, thunder: 0 },
};
const FIELDS = Object.keys(KINDS.clear) as (keyof Air)[];

/** Hours that one kind of weather lasts, and how long it takes to change. */
export const SPELL = 4;
const TURN = 1.1;
/** The first day shows a little of everything, in a good order. */
const OPENING: readonly WeatherName[] = ['clear', 'clear', 'fair', 'fair', 'rain', 'fair', 'clear', 'fog', 'breezy'];
/** What tends to follow what. */
const NEXT: Record<WeatherName, readonly WeatherName[]> = {
  clear: ['clear', 'fair', 'fair', 'fair', 'fog'],
  fair: ['fair', 'fair', 'clear', 'breezy', 'overcast', 'breezy'],
  breezy: ['fair', 'overcast', 'rain', 'fair', 'storm'],
  overcast: ['rain', 'fair', 'overcast', 'rain', 'fair'],
  rain: ['fair', 'overcast', 'breezy', 'storm', 'fair'],
  storm: ['rain', 'breezy', 'fair'],
  fog: ['clear', 'fair', 'overcast'],
};

const known: WeatherName[] = [...OPENING];
/** The kind of weather in a spell, counted from the first midnight. The same for everyone. */
export function spell(i: number): WeatherName {
  const n = Math.max(0, i);
  while (known.length <= n) {
    const choice = NEXT[known.at(-1)!];
    known.push(choice[Math.floor(hash2(known.length, 77, 5) * choice.length) % choice.length]!);
  }
  return known[n]!;
}

/** The air at an hour. It depends on nothing else, so there is nothing to save. */
export function airAt(hours: number): Air {
  const i = Math.floor(hours / SPELL);
  const from = KINDS[spell(i - 1)];
  const to = KINDS[spell(i)];
  const t = smoothstep(0, TURN, hours - i * SPELL);
  const air = {} as Air;
  for (const f of FIELDS) air[f] = lerp(from[f], to[f], t);
  // Rain waits for its clouds, and stops before they part.
  air.rain *= smoothstep(0.66, 0.9, air.cover);
  // Still, clear mornings start with mist in the hollows.
  const h = ((hours % 24) + 24) % 24;
  const calm = smoothstep(0.55, 0.36, air.wind);
  air.mist += 0.0022 * calm * smoothstep(3.2, 5.2, h) * smoothstep(9, 6.6, h);
  return air;
}

/** The sky in a few words, for the journal, with a look at what comes next. */
export function forecast(hours: number): string {
  const now = airAt(hours);
  const soon = airAt(hours + SPELL * 0.75);
  const sky = now.thunder > 0.4 ? 'Thunder about' : now.rain > 0.05 ? 'Rain' : now.mist > 0.004 ? 'Fog'
    : now.cover > 0.7 ? 'Grey skies' : now.cover > 0.3 ? 'Fair skies' : 'Clear skies';
  const turn = now.thunder < 0.4 && soon.thunder > 0.4 ? ', with a storm on the way' : now.rain > 0.05 ? (soon.rain < 0.05 ? ', easing before long' : '')
    : soon.rain > 0.05 ? ', with rain on the way' : soon.mist > 0.006 ? ', with fog on the way' : '';
  return `${sky}${turn}.`;
}

/** Where the wind blows to: 0 is east, a quarter turn is south. It wanders about the south-west wind. */
export function windAngle(hours: number): number {
  return -0.93 + 0.5 * Math.sin((hours / 31) * TAU) + 0.28 * Math.sin((hours / 11.3) * TAU + 1);
}

/** How wet the ground is, and lightning: the things that have a memory. */
export class Mood {
  air: Air;
  wet = 0;
  angle: number;
  /** A test or a picture may ask for one kind of weather. */
  fixed: WeatherName | null = null;
  /** Light of the present stroke, and which way it is. */
  flash = 0;
  flashAngle = 0;
  /** Set for one step when thunder arrives: how close it was, 0 to 1. */
  thunder: number | null = null;
  /** Asks for a working breeze, which gets up over some seconds and dies away again. */
  coax = false;
  private breeze = 0;
  private wait = 6;
  private sinceStroke = 99;
  private strokes = 0;
  private readonly rolling: { due: number; near: number }[] = [];

  constructor(hours: number) {
    this.air = airAt(hours);
    this.angle = windAngle(hours);
    for (let h = hours - 6; h < hours; h += 0.05) this.soak(airAt(h).rain, 3);
  }

  private soak(rain: number, dt: number): void {
    this.wet = clamp(this.wet + (rain > 0.03 ? rain / 22 : -1 / 110) * dt);
  }

  step(dt: number, hours: number): void {
    this.air = this.fixed ? { ...KINDS[this.fixed] } : airAt(hours);
    this.breeze = clamp(this.breeze + (this.coax ? dt / 9 : -dt / 30));
    this.air.wind = Math.max(this.air.wind, 0.64 * smoothstep(0, 1, this.breeze));
    this.angle = windAngle(hours);
    this.soak(this.air.rain, dt);
    this.storm(dt);
  }

  private storm(dt: number): void {
    this.thunder = null;
    this.sinceStroke += dt;
    this.wait -= dt * this.air.thunder;
    if (this.wait <= 0) {
      const n = ++this.strokes;
      this.wait = 5 + hash2(n, 3, 1) * 13;
      this.sinceStroke = 0;
      this.flashAngle = hash2(n, 3, 2) * TAU;
      const near = hash2(n, 3, 3) ** 2;
      this.rolling.push({ due: 0.5 + (1 - near) * 5, near });
    }
    const t = this.sinceStroke;
    // One swell of light that dies away, with no quick flicker: flicker can make people ill.
    this.flash = t > 1.6 ? 0 : smoothstep(0, 0.05, t) * Math.exp(-t * 4.2);
    for (const r of this.rolling) r.due -= dt;
    if (this.rolling[0] && this.rolling[0].due <= 0) this.thunder = this.rolling.shift()!.near;
  }
}
