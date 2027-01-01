import { clamp } from '../core/math.ts';
import type { Cry } from '../game/farm.ts';
import type { Heard, Underfoot } from './ears.ts';

/**
 * Every sound is made here from noise and plain tones; nothing is recorded.
 * It takes any audio context, so a test can render a scene to a buffer.
 */
const OVERLAP = 0.1;
type Voice = { gain: GainNode; pan: StereoPannerNode; filter: BiquadFilterNode };

export class Sound {
  readonly ctx: BaseAudioContext;
  private readonly master: GainNode;
  /** Everything out of doors goes through this, and a wall closes it. */
  private readonly outside: BiquadFilterNode;
  private readonly inside: GainNode;
  private readonly room: ConvolverNode;
  private readonly white: AudioBuffer;
  private readonly pink: AudioBuffer;
  private readonly brown: AudioBuffer;
  private readonly voices: Record<'wind' | 'howl' | 'leaves' | 'river' | 'rain' | 'drops' | 'stone' | 'whoosh', Voice>;
  private readonly surf: (Voice & { next: number })[] = [];
  private seed = 1;
  private nextBird = 1;
  private nextGull = 4;
  private nextCricket = 0;
  private gust = 0;
  private lastTurn = 0;
  private lastStep = 0;
  private lastTick = 0;

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    const n = ctx.sampleRate * 5;
    const make = (fill: (d: Float32Array) => void): AudioBuffer => {
      const b = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = b.getChannelData(0);
      fill(d);
      // The end turns into the first tenth of a second, and the loop goes on from there without a click.
      const f = Math.floor(ctx.sampleRate * OVERLAP);
      for (let i = 0; i < f; i++) d[n - f + i] = d[n - f + i]! * Math.sqrt(1 - i / f) + d[i]! * Math.sqrt(i / f);
      return b;
    };
    this.white = make((d) => d.forEach((_, i) => (d[i] = this.rnd() * 2 - 1)));
    this.pink = make((d) => {
      const p = [0, 0, 0];
      for (let i = 0; i < d.length; i++) {
        const w = this.rnd() * 2 - 1;
        p[0] = 0.99765 * p[0]! + w * 0.099046;
        p[1] = 0.963 * p[1]! + w * 0.2965164;
        p[2] = 0.57 * p[2]! + w * 1.0526913;
        d[i] = (p[0]! + p[1]! + p[2]! + w * 0.1848) * 0.18;
      }
    });
    this.brown = make((d) => {
      let v = 0;
      for (let i = 0; i < d.length; i++) {
        v = v * 0.997 + (this.rnd() * 2 - 1) * 0.05;
        d[i] = v * 1.6;
      }
    });

    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const press = ctx.createDynamicsCompressor();
    press.threshold.value = -16;
    press.ratio.value = 5;
    // The last word: nothing gets louder than this.
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -5;
    limit.knee.value = 0;
    limit.ratio.value = 20;
    limit.attack.value = 0.001;
    this.master.connect(press).connect(limit).connect(ctx.destination);
    this.outside = this.filter('lowpass', 18000, 0.5);
    this.outside.connect(this.master);
    this.inside = ctx.createGain();
    this.inside.connect(this.master);
    this.room = ctx.createConvolver();
    const tail = ctx.createBuffer(2, ctx.sampleRate * 1.8, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = tail.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (this.rnd() * 2 - 1) * Math.exp(-i / ctx.sampleRate / 0.32) * (i < 400 ? i / 400 : 1);
    }
    this.room.buffer = tail;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    this.room.connect(wet).connect(this.master);

    this.voices = {
      wind: this.loop(this.pink, 'bandpass', 320, 0.5, this.outside),
      howl: this.loop(this.pink, 'bandpass', 620, 5, this.outside),
      leaves: this.loop(this.white, 'bandpass', 3400, 0.45, this.outside),
      river: this.loop(this.white, 'bandpass', 950, 0.55, this.outside),
      rain: this.loop(this.white, 'highpass', 1400, 0.3, this.outside),
      drops: this.loop(this.pink, 'bandpass', 420, 0.8, this.outside),
      stone: this.loop(this.brown, 'lowpass', 190, 0.8, this.inside),
      whoosh: this.loop(this.pink, 'bandpass', 420, 0.9, this.outside),
    };
    for (let i = 0; i < 3; i++) this.surf.push({ ...this.loop(this.pink, 'lowpass', 500, 0.3, this.outside), next: i * 2.7 });
  }

  /** Repeatable noise: a test hears the same thing twice. */
  private rnd(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0;
    return (this.seed >>> 0) / 4294967296;
  }

  private between(a: number, b: number): number {
    return a + (b - a) * this.rnd();
  }

  private filter(type: BiquadFilterType, at: number, q: number): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = at;
    f.Q.value = q;
    return f;
  }

  private loop(buffer: AudioBuffer, type: BiquadFilterType, at: number, q: number, to: AudioNode): Voice {
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = OVERLAP;
    source.loopEnd = buffer.duration;
    const filter = this.filter(type, at, q);
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    const pan = this.ctx.createStereoPanner();
    source.connect(filter).connect(gain).connect(pan).connect(to);
    source.start(0, this.rnd() * 4);
    return { gain, pan, filter };
  }

  private slide(p: AudioParam, to: number, seconds = 0.25): void {
    p.setTargetAtTime(to, this.ctx.currentTime, seconds);
  }

  volume(v: number): void {
    this.slide(this.master.gain, v * v * 2.2, 0.1);
  }

  /** `turn` is how far the sails have turned, `speed` how fast, `grinding` whether the stone runs. */
  update(dt: number, h: Heard, turn: number, speed: number, grinding: boolean): void {
    const now = this.ctx.currentTime;
    const v = this.voices;
    this.slide(this.outside.frequency, h.walls ? 620 : 18000, 0.15);
    this.gust += dt;
    const g = 0.5 + 0.28 * Math.sin(this.gust * 0.43) + 0.22 * Math.sin(this.gust * 0.97 + 1.3) * Math.sin(this.gust * 0.19);
    const wind = h.wind * (0.45 + 0.85 * g);
    this.slide(v.wind.gain.gain, wind * 0.75, 0.5);
    this.slide(v.wind.filter.frequency, 210 + 420 * wind, 0.6);
    this.slide(v.howl.gain.gain, Math.max(0, wind - 0.42) * 0.9, 0.6);
    this.slide(v.howl.filter.frequency, 420 + 420 * g, 0.8);
    this.slide(v.leaves.gain.gain, h.leaves * (0.3 + g) * 0.13, 0.4);
    this.slide(v.river.gain.gain, h.river * (0.9 + 0.1 * Math.sin(this.gust * 2.1)) * 0.5);
    this.slide(v.river.filter.frequency, 900 + 160 * Math.sin(this.gust * 1.3), 0.3);
    this.slide(v.river.pan.pan, h.riverSide * 0.7);
    this.slide(v.rain.gain.gain, h.rain * 0.17, 0.8);
    this.slide(v.drops.gain.gain, h.rain * 0.32, 0.8);
    this.slide(v.stone.gain.gain, h.mill * (grinding ? 0.2 : 0.03), 0.4);
    this.slide(v.stone.pan.pan, h.walls ? 0 : h.millSide * 0.8);
    // A sail passes the tower four times in every turn, and pushes the air aside.
    const beat = 0.5 + 0.5 * Math.cos(turn * 4);
    this.slide(v.whoosh.gain.gain, h.mill * speed * beat ** 3 * 0.45, 0.05);
    this.slide(v.whoosh.pan.pan, h.millSide * 0.8);

    for (const s of this.surf) {
      this.slide(s.pan.pan, h.surfSide * 0.55);
      if (now < s.next) continue;
      // One wave: it gathers, breaks bright, and hisses back down the sand.
      const long = this.between(5.5, 9);
      const loud = h.surf * this.between(0.45, 1);
      const crest = now + long * 0.3;
      const p = s.gain.gain;
      p.cancelScheduledValues(now);
      p.setTargetAtTime(loud * 0.95, now, long * 0.13);
      p.setTargetAtTime(loud * 0.16, crest, long * 0.2);
      const f = s.filter.frequency;
      f.cancelScheduledValues(now);
      f.setTargetAtTime(500 + 2300 * loud, now + long * 0.12, long * 0.07);
      f.setTargetAtTime(480, crest, long * 0.24);
      s.next = now + long;
    }
    this.creatures(now, h);
    if (speed > 0.03 && Math.floor(turn / 0.8) !== this.lastTurn) {
      this.lastTurn = Math.floor(turn / 0.8);
      if (h.mill > 0.004) this.creak(h.mill * 1.6, h.millSide);
    }
  }

  /** A plain tone whose pitch follows `path`, as pairs of seconds and hertz. */
  private tone(
    at: number, path: readonly (readonly [number, number])[], loud: number, side: number,
    to: AudioNode, type: OscillatorType = 'sine', attack = 0.008,
  ): void {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const p = this.ctx.createStereoPanner();
    o.type = type;
    p.pan.value = clamp(side, -1, 1);
    o.frequency.setValueAtTime(path[0]![1], at);
    for (const [t, hz] of path) if (t > 0) o.frequency.exponentialRampToValueAtTime(hz, at + t);
    const end = at + path.at(-1)![0];
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(loud, at + attack);
    g.gain.setTargetAtTime(0, Math.max(at + attack, end - 0.03), 0.018);
    o.connect(g).connect(p).connect(to);
    o.start(at);
    o.stop(end + 0.12);
  }

  /** A burst of noise that dies away. */
  private burst(
    at: number, buffer: AudioBuffer, type: BiquadFilterType, hz: number, q: number,
    loud: number, fade: number, side: number, to: AudioNode, slideTo = hz,
  ): void {
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.loopStart = OVERLAP;
    s.loopEnd = buffer.duration;
    const f = this.filter(type, hz, q);
    if (slideTo !== hz) {
      f.frequency.setValueAtTime(hz, at);
      f.frequency.exponentialRampToValueAtTime(slideTo, at + fade * 3);
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(loud, at + Math.min(0.006, fade * 0.3));
    g.gain.setTargetAtTime(0, at + Math.min(0.006, fade * 0.3), fade);
    const p = this.ctx.createStereoPanner();
    p.pan.value = clamp(side, -1, 1);
    s.connect(f).connect(g).connect(p).connect(to);
    s.start(at, this.rnd() * 4);
    s.stop(at + fade * 7 + 0.05);
  }

  private ticked = 0;
  /** Wheels: the freewheel ticks while you coast, and a stone goes ping now and then. */
  wheels(rolled: number, coasting: boolean): void {
    const now = this.ctx.currentTime;
    const n = Math.floor(rolled / 0.34);
    if (n === this.ticked) return;
    this.ticked = n;
    if (coasting) this.burst(now, this.pink, 'bandpass', 3800, 6, 0.16, 0.006, 0, this.inside);
    else if (n % 3 === 0) this.burst(now, this.pink, 'bandpass', this.between(900, 1700), 2, 0.07, 0.02, 0, this.inside);
  }

  /** Two strokes of a bicycle bell. */
  bell(): void {
    const now = this.ctx.currentTime;
    for (const at of [0, 0.17]) for (const [hz, loud] of [[2090, 0.05], [3340, 0.028], [5230, 0.012]] as const) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.frequency.value = hz;
      g.gain.setValueAtTime(0, now + at);
      g.gain.linearRampToValueAtTime(loud, now + at + 0.003);
      g.gain.setTargetAtTime(0, now + at + 0.003, 0.16);
      o.connect(g).connect(this.inside);
      o.start(now + at);
      o.stop(now + at + 1.3);
    }
  }

  private creatures(now: number, h: Heard): void {
    const out = this.outside;
    if (now > this.nextBird) {
      this.nextBird = now + this.between(0.6, 5) / (0.15 + h.birds);
      if (h.birds > 0.04) this.song(now, this.between(0.012, 0.05) * Math.sqrt(h.birds), this.between(-0.9, 0.9), out);
    }
    if (now > this.nextGull) {
      this.nextGull = now + this.between(7, 26);
      if (h.gulls > 0.1) {
        const side = this.between(-0.8, 0.8);
        const far = this.between(0.01, 0.035) * h.gulls;
        const base = this.between(780, 980);
        let t = now;
        const cries = 2 + Math.floor(this.rnd() * 4);
        for (let i = 0; i < cries; i++) {
          const long = this.between(0.22, 0.42);
          this.tone(t, [[0, base], [long * 0.25, base * 1.42], [long, base * 0.9]], far, side, out, 'sawtooth', 0.03);
          t += long + this.between(0.06, 0.18);
        }
      }
    }
    if (now > this.nextCricket) {
      this.nextCricket = now + this.between(0.35, 0.8);
      if (h.crickets > 0.05) {
        const side = this.between(-1, 1);
        const hz = 3900 + 500 * Math.abs(side);
        const loud = 0.011 * h.crickets * this.between(0.4, 1);
        for (let i = 0; i < 3; i++) this.tone(now + i * 0.045, [[0, hz], [0.026, hz * 0.98]], loud, side, out, 'triangle', 0.006);
      }
    }
  }

  /** Four made-up birds, each with its own way of singing. */
  private song(at: number, loud: number, side: number, to: AudioNode): void {
    const kind = Math.floor(this.rnd() * 4);
    if (kind === 0) {
      // A falling run of clear notes that ends in a flourish.
      let hz = this.between(4200, 4900);
      let t = at;
      for (let i = 0; i < 6; i++) {
        this.tone(t, [[0, hz * 1.08], [0.07, hz]], loud, side, to);
        hz *= 0.93;
        t += 0.115 - i * 0.008;
      }
      this.tone(t, [[0, hz], [0.05, hz * 1.5], [0.16, hz * 1.1]], loud, side, to);
    } else if (kind === 1) {
      // Two notes, over and over.
      const hz = this.between(3300, 3900);
      for (let i = 0; i < 4; i++) {
        this.tone(at + i * 0.36, [[0, hz * 1.25], [0.11, hz * 1.22]], loud, side, to);
        this.tone(at + i * 0.36 + 0.16, [[0, hz], [0.13, hz * 0.99]], loud * 0.9, side, to);
      }
    } else if (kind === 2) {
      // A dry trill.
      const hz = this.between(5000, 5900);
      for (let i = 0; i < 14; i++) this.tone(at + i * 0.052, [[0, hz * 1.06], [0.032, hz * 0.9]], loud * 0.7 * Math.min(1, 0.3 + i * 0.1), side, to);
    } else {
      // A low, mellow whistle that thinks between phrases.
      let t = at;
      for (let i = 0; i < 4; i++) {
        const hz = [1900, 2250, 2530, 2850, 1690][Math.floor(this.rnd() * 5)]!;
        const long = this.between(0.12, 0.3);
        this.tone(t, [[0, hz], [long * 0.6, hz * this.between(0.94, 1.12)], [long, hz]], loud * 1.2, side, to, 'sine', 0.02);
        t += long + this.between(0.03, 0.12);
      }
    }
  }

  private creak(loud: number, side: number): void {
    const now = this.ctx.currentTime;
    const hz = this.between(110, 170);
    const f = this.filter('bandpass', hz * 5, 4);
    f.connect(this.inside);
    this.tone(now, [[0, hz], [0.16, hz * 1.3], [0.3, hz * 1.05]], Math.min(0.12, loud * 0.12), side, f, 'sawtooth', 0.05);
    this.burst(now + 0.02, this.brown, 'lowpass', 300, 1, Math.min(0.35, loud * 0.4), 0.05, side, this.inside);
  }

  /** `stride` is metres walked; a foot comes down for every 0.78 of them. */
  walk(stride: number, on: Underfoot, speed: number, indoors: boolean): void {
    const step = Math.floor(stride / 0.78);
    if (step === this.lastStep) return;
    this.lastStep = step;
    if (speed < 0.4) return;
    const now = this.ctx.currentTime;
    const loud = 0.10 + 0.05 * clamp((speed - 2) / 4);
    const side = step % 2 ? 0.12 : -0.12;
    const to = this.inside;
    const vary = this.between(0.88, 1.14);
    if (on === 'grass') {
      this.burst(now, this.white, 'bandpass', 2400 * vary, 0.6, loud * 0.8, 0.045, side, to, 1300);
      this.burst(now, this.brown, 'lowpass', 190, 0.7, loud * 2.2, 0.03, side, to);
    } else if (on === 'sand') {
      this.burst(now, this.white, 'bandpass', 1100 * vary, 0.5, loud * 1.1, 0.06, side, to, 600);
    } else if (on === 'path') {
      for (let i = 0; i < 4; i++) this.burst(now + i * this.between(0.006, 0.02), this.white, 'bandpass', this.between(1800, 4200), 2.5, loud * 1.1, 0.012, side, to);
      this.burst(now, this.brown, 'lowpass', 240, 0.8, loud * 2.6, 0.035, side, to);
    } else if (on === 'water') {
      this.burst(now, this.white, 'bandpass', 900 * vary, 1.2, loud * 1.7, 0.10, side, to, 2200);
      this.burst(now + 0.09, this.white, 'bandpass', 1900 * vary, 1.5, loud * 0.8, 0.08, side, to, 900);
    } else {
      this.burst(now, this.brown, 'lowpass', 420 * vary, 1.5, loud * 4, 0.022, side, to);
      this.burst(now, this.white, 'bandpass', 2600 * vary, 1, loud * 0.6, 0.012, side, to);
      if (indoors) this.burst(now, this.pink, 'bandpass', 700, 1, loud * 0.7, 0.02, side, this.room);
    }
  }

  thunder(near: number): void {
    const now = this.ctx.currentTime + 0.02;
    if (near > 0.45) this.burst(now, this.white, 'highpass', 900, 0.5, 0.25 * near, 0.07, 0, this.outside);
    let t = now;
    for (let i = 0; i < 6; i++) {
      this.burst(t, this.brown, 'lowpass', 110 + 380 * near * this.between(0.5, 1), 0.6, (0.3 + 0.45 * near) * this.between(0.4, 1) * (1 - i * 0.12), this.between(0.35, 1.0), this.between(-0.5, 0.5), this.outside, 60);
      t += this.between(0.15, 0.6);
    }
  }

  /** A sheep: a wavering reed of a voice through an open mouth. Small ones are higher. */
  bleat(loud: number, side: number, size: number): void {
    const now = this.ctx.currentTime;
    const hz = (this.between(235, 300)) / size;
    const long = this.between(0.45, 0.8);
    const path: [number, number][] = [[0, hz * 0.92]];
    for (let t = 0.05; t < long; t += 0.034) path.push([t, hz * (1 + 0.055 * (path.length % 2 ? 1 : -1)) * (1 - 0.12 * (t / long))]);
    for (const [at, q, part] of [[640, 5, 1], [1150, 6, 0.6], [2500, 7, 0.22]] as const) {
      const f = this.filter('bandpass', at, q);
      f.connect(this.outside);
      this.tone(now, path, 0.2 * loud * part, side, f, 'sawtooth', 0.05);
    }
  }

  /** One beat of the light's clockwork, for every notch that the lens moves round. */
  tick(turn: number, loud: number): void {
    const beat = Math.floor(turn / 0.13);
    if (beat === this.lastTick) return;
    this.lastTick = beat;
    if (loud < 0.02) return;
    const now = this.ctx.currentTime;
    this.burst(now, this.white, 'bandpass', beat % 2 ? 2900 : 2300, 9, 0.5 * loud, 0.008, 0.1, this.inside);
    this.burst(now, this.pink, 'bandpass', 520, 4, 0.22 * loud, 0.014, 0.1, this.room);
  }

  /** A new boat goes down the beach. */
  launch(): void {
    const now = this.ctx.currentTime;
    const out = this.outside;
    // Wedges knocked out, wood over wood, and then the splash.
    for (const t of [0, 0.22, 0.4]) this.burst(now + t, this.pink, 'bandpass', 700, 2, 0.5, 0.02, 0, out);
    for (let i = 0; i < 16; i++) this.burst(now + 0.6 + i * 0.11, this.pink, 'bandpass', this.between(240, 420), 3, 0.35, 0.06, 0, out);
    this.burst(now + 2.4, this.pink, 'lowpass', 900, 0.7, 0.9, 0.5, 0, out);
    this.burst(now + 2.5, this.pink, 'highpass', 2400, 0.6, 0.35, 0.6, 0, out);
  }

  knock(): void {
    const now = this.ctx.currentTime;
    for (const [t, hz] of [[0, 260], [0.09, 210]] as const) {
      this.tone(now + t, [[0, hz * 1.5], [0.02, hz], [0.09, hz * 0.96]], 0.16, 0, this.inside, 'triangle', 0.002);
      this.burst(now + t, this.pink, 'bandpass', 900, 2, 0.3, 0.015, 0, this.inside);
    }
  }

  /** Axes, falling trees and rope: `loud` is 1 when it happens in your own hands. */
  work(what: 'chop' | 'creak' | 'crash' | 'rip' | 'twist' | 'knock', loud: number, side: number): void {
    if (loud < 0.02) return;
    const now = this.ctx.currentTime;
    const out = this.outside;
    const v = this.between(0.92, 1.08);
    if (what === 'chop') {
      this.tone(now, [[0, 330 * v], [0.03, 190 * v], [0.13, 150 * v]], 0.3 * loud, side, out, 'triangle', 0.002);
      this.burst(now, this.pink, 'bandpass', 1500 * v, 1.2, 0.75 * loud, 0.022, side, out);
      this.burst(now + 0.012, this.pink, 'bandpass', 420 * v, 2, 0.5 * loud, 0.05, side, out);
    } else if (what === 'creak') {
      // Wood that gives way slips and catches, faster and faster.
      for (let t = 0.05, gap = 0.17; t < 1.7; t += gap, gap = Math.max(0.03, gap * 0.9)) this.burst(now + t, this.pink, 'bandpass', this.between(500, 1100), 7, 0.5 * loud * (0.4 + t / 2), 0.012, side, out);
    } else if (what === 'crash') {
      this.burst(now, this.pink, 'lowpass', 170, 0.8, 1.6 * loud, 0.22, side, out);
      this.burst(now, this.pink, 'bandpass', 2600, 0.7, 0.55 * loud, 0.3, side, out);
      for (let i = 0; i < 7; i++) this.burst(now + this.between(0.02, 0.5), this.pink, 'bandpass', this.between(700, 1900), 4, 0.4 * loud, 0.014, side, out);
    } else if (what === 'rip') {
      for (let i = 0; i < 9; i++) this.burst(now + i * 0.035 + this.between(0, 0.02), this.pink, 'bandpass', this.between(1700, 3600), 2.2, 0.3 * loud, 0.014, side, out);
    } else if (what === 'twist') {
      for (let i = 0; i < 5; i++) this.burst(now + i * 0.06, this.pink, 'bandpass', 900 + i * 190, 6, 0.32 * loud, 0.022, side, out);
    } else {
      for (const t of [0, this.between(0.08, 0.12)]) {
        this.tone(now + t, [[0, 240 * v], [0.05, 175 * v], [0.1, 165 * v]], 0.2 * loud, side, out, 'triangle', 0.002);
        this.burst(now + t, this.pink, 'bandpass', 760 * v, 2, 0.35 * loud, 0.018, side, out);
      }
    }
  }

  /** A float that lands, a reel that turns and a line that parts. */
  line(what: 'plop' | 'reel' | 'snap' | 'splash', loud: number, side: number): void {
    if (loud < 0.02) return;
    const now = this.ctx.currentTime;
    const out = this.outside;
    if (what === 'plop') {
      this.tone(now, [[0, 420], [0.05, 900], [0.09, 640]], 0.12 * loud, side, out, 'sine', 0.004);
      this.burst(now, this.pink, 'highpass', 2200, 0.7, 0.16 * loud, 0.05, side, out);
    } else if (what === 'reel') {
      for (let i = 0; i < 4; i++) this.burst(now + i * 0.04, this.white, 'bandpass', this.between(2600, 3100), 9, 0.22 * loud, 0.005, side, out);
    } else {
      this.tone(now, [[0, 1500], [0.03, 420], [0.1, 190]], 0.22 * loud, side, out, 'triangle', 0.001);
      this.burst(now, this.white, 'bandpass', 3400, 2, 0.4 * loud, 0.01, side, out);
    }
  }

  /** The sounds of a small farm. */
  farm(what: Cry, loud: number, side: number): void {
    if (loud < 0.02) return;
    const now = this.ctx.currentTime;
    const out = this.outside;
    const v = this.between(0.9, 1.12);
    if (what === 'cluck') {
      const n = 1 + Math.floor(this.between(1, 4));
      for (let i = 0; i < n; i++) {
        const t = now + i * this.between(0.16, 0.24);
        const last = i === n - 1 && n > 2;
        this.tone(t, last ? [[0, 520 * v], [0.05, 900 * v], [0.2, 610 * v]] : [[0, 610 * v], [0.03, 470 * v], [0.07, 380 * v]], 0.11 * loud, side, out, 'sawtooth', 0.004);
        this.burst(t, this.pink, 'bandpass', 1500 * v, 3, 0.12 * loud, 0.02, side, out);
      }
    } else if (what === 'goat') {
      // The voice shakes, about nine times a second.
      const line: [number, number][] = [];
      for (let i = 0; i <= 14; i++) line.push([i * 0.055, (410 - i * 5 + (i % 2 ? 26 : -26)) * v]);
      this.tone(now, line, 0.13 * loud, side, out, 'sawtooth', 0.03);
      this.burst(now, this.pink, 'bandpass', 1100 * v, 3, 0.12 * loud, 0.4, side, out);
    } else if (what === 'meow') {
      this.tone(now, [[0, 560 * v], [0.12, 860 * v], [0.3, 760 * v], [0.48, 500 * v]], 0.09 * loud, side, out, 'triangle', 0.04);
    } else if (what === 'moo') {
      const deep = this.between(0.85, 1.2);
      this.tone(now, [[0, 128 * deep], [0.25, 176 * deep], [0.9, 168 * deep], [1.35, 118 * deep]], 0.17 * loud, side, out, 'sawtooth', 0.12);
      this.tone(now, [[0, 256 * deep], [0.25, 352 * deep], [0.9, 336 * deep], [1.35, 236 * deep]], 0.05 * loud, side, out, 'triangle', 0.12);
    } else if (what === 'grind') {
      for (let i = 0; i < 9; i++) this.burst(now + i * 0.09, this.pink, 'bandpass', 420 + 160 * Math.sin(i), 1.4, 0.4 * loud, 0.05, side, out);
    } else if (what === 'purr') {
      // About twenty-five soft knocks a second, in and out with her breath.
      for (let i = 0; i < 44; i++) this.burst(now + i * 0.04, this.pink, 'lowpass', i % 22 < 12 ? 190 : 150, 1.5, 0.55 * loud * Math.sin(((i % 22) / 22) * Math.PI), 0.012, side, out);
    } else if (what === 'sizzle') {
      for (let i = 0; i < 26; i++) this.burst(now + i * 0.05 + this.between(0, 0.04), this.pink, 'highpass', this.between(3000, 6000), 1, 0.14 * loud * (1 - i / 30), 0.02, side, out);
    } else if (what === 'splash') {
      this.burst(now, this.pink, 'highpass', 2600, 0.6, 0.28 * loud, 0.18, side, out);
      for (let i = 0; i < 5; i++) this.tone(now + this.between(0, 0.3), [[0, this.between(700, 1300)], [0.04, this.between(1300, 2100)]], 0.02 * loud, side, out, 'sine', 0.004);
    } else {
      // Leaves pushed aside and a stalk that snaps.
      for (let i = 0; i < 4; i++) this.burst(now + i * 0.05, this.pink, 'bandpass', this.between(1500, 3000), 1.6, 0.2 * loud, 0.03, side, out);
      this.burst(now + 0.16, this.pink, 'bandpass', 900 * v, 4, 0.4 * loud, 0.012, side, out);
    }
  }

  /**
   * One place of a dance tune, `wait` seconds from now. `by` is what plays the melody.
   * A fiddle is a saw through the box of the instrument, a whistle nearly a plain tone, and the drum a thump with a slap on it.
   */
  dance(wait: number, place: { note: { hz: number; long: number } | null; under: number; beat: boolean; bar: boolean; step: number }, by: 'fiddle' | 'pipe' | 'voice', drum: boolean, loud: number, side: number): void {
    if (loud < 0.01) return;
    const at = this.ctx.currentTime + Math.max(0.005, wait);
    const out = this.outside;
    const { note, step } = place;
    if (note) {
      const long = note.long * step * 0.94;
      const v = this.between(0.9, 1.05);
      if (by === 'fiddle') {
        const path: [number, number][] = [[0, note.hz * 0.994], [0.04, note.hz]];
        // A long note trembles a little.
        if (long > 0.4) for (let t = 0.2; t < long - 0.05; t += 0.085) path.push([t, note.hz * (1 + (path.length % 2 ? 0.005 : -0.004))]);
        path.push([Math.max(long, path.at(-1)![0] + 0.02), note.hz]);
        for (const [at2, q, part] of [[480, 1.1, 1], [1150, 1.6, 0.8], [2700, 1.8, 0.5]] as const) {
          const f = this.filter('bandpass', at2, q);
          f.connect(out);
          f.connect(this.room);
          this.tone(at, path, 0.17 * loud * part * v, side, f, 'sawtooth', 0.025);
        }
      } else if (by === 'pipe') {
        this.tone(at, [[0, note.hz * 2 * 1.02], [0.03, note.hz * 2], [Math.max(0.06, long), note.hz * 2]], 0.085 * loud * v, side, out, 'sine', 0.02);
        this.tone(at, [[0, note.hz * 4], [Math.max(0.05, long), note.hz * 4]], 0.014 * loud * v, side, out, 'sine', 0.03);
        this.burst(at, this.white, 'bandpass', note.hz * 2, 4, 0.05 * loud, 0.02, side, out);
      } else {
        const f = this.filter('bandpass', 620, 1.6);
        f.connect(out);
        this.tone(at, [[0, note.hz * 0.5 * 0.97], [0.06, note.hz * 0.5], [Math.max(0.1, long), note.hz * 0.5]], 0.15 * loud * v, side, f, 'triangle', 0.05);
      }
    }
    // The open string under it, leant on at every bar.
    if (place.bar && by === 'fiddle') {
      const f = this.filter('lowpass', 900, 0.7);
      f.connect(out);
      this.tone(at, [[0, place.under], [step * 3.4, place.under]], 0.035 * loud, side, f, 'sawtooth', 0.05);
    }
    if (drum) {
      if (place.beat) {
        this.tone(at, [[0, place.bar ? 118 : 150], [0.05, place.bar ? 82 : 112], [0.2, place.bar ? 74 : 100]], (place.bar ? 0.27 : 0.17) * loud, side + 0.15, out, 'sine', 0.003);
        this.burst(at, this.pink, 'bandpass', place.bar ? 420 : 780, 1.4, 0.3 * loud, 0.03, side + 0.15, out);
      } else this.burst(at, this.pink, 'bandpass', 1500 * this.between(0.9, 1.1), 2, 0.13 * loud, 0.014, side + 0.15, out);
    }
  }

  /** A big fire: a low breath that flutters, and sap that snaps. */
  crackle(loud: number, side: number): void {
    if (loud < 0.02) return;
    const now = this.ctx.currentTime;
    this.burst(now, this.pink, 'bandpass', this.between(1400, 4200), 3, loud * this.between(0.08, 0.4), 0.006, side, this.outside);
    if (this.rnd() < 0.3) this.burst(now, this.brown, 'lowpass', 240, 0.6, loud * 0.5, 0.16, side, this.outside);
  }

  /** A foot that comes down in time, and one that does not. */
  tread(good: boolean): void {
    const now = this.ctx.currentTime;
    this.burst(now, this.brown, 'lowpass', good ? 300 : 160, 1, 0.5, 0.03, 0, this.inside);
    if (good) this.tone(now, [[0, 1174.7], [0.12, 1174.7]], 0.035, 0, this.inside, 'sine', 0.004);
  }

  /** A few plucked notes: three for a new place, more for a machine that runs again. */
  chime(good: boolean): void {
    const now = this.ctx.currentTime + 0.05;
    const notes = good ? [0, 7, 12, 16, 19, 24] : [0, 7, 14];
    notes.forEach((n, i) => {
      const hz = 196 * 2 ** (n / 12);
      const at = now + i * (good ? 0.21 : 0.26);
      const loud = 0.07;
      for (const [k, part] of [[1, 1], [2, 0.4], [3, 0.16], [4.02, 0.07]] as const) {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.frequency.value = hz * k;
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(loud * part, at + 0.006);
        g.gain.setTargetAtTime(0, at + 0.006, 0.9 / k);
        o.connect(g);
        g.connect(this.inside);
        g.connect(this.room);
        o.start(at);
        o.stop(at + 6 / k);
      }
    });
  }
}
