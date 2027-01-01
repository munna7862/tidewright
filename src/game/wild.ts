import { hash2 } from '../core/noise.ts';
import { live, newBeast, type Beast, type Range } from './beasts.ts';

/** Where wild animals have their homes: the middle of their ground, how many, and which. */
export const HAUNTS = [
  { x: 190, z: 500, n: 3, kind: 'deer' }, { x: -40, z: 300, n: 3, kind: 'deer' }, { x: 330, z: 290, n: 4, kind: 'deer' }, { x: 400, z: -160, n: 4, kind: 'deer' }, { x: -180, z: 210, n: 3, kind: 'deer' },
  { x: 118, z: 560, n: 3, kind: 'rabbit' }, { x: -70, z: 590, n: 3, kind: 'rabbit' }, { x: 250, z: 590, n: 3, kind: 'rabbit' }, { x: -290, z: 520, n: 3, kind: 'rabbit' },
  { x: 60, z: 130, n: 3, kind: 'rabbit' }, { x: 410, z: 400, n: 3, kind: 'rabbit' }, { x: -150, z: 420, n: 3, kind: 'rabbit' }, { x: 290, z: 30, n: 3, kind: 'rabbit' },
] as const;

/** How near you can come before they bolt, and how far they run. */
const WARY = { deer: { near: 13, far: 34 }, rabbit: { near: 6, far: 16 } } as const;
/** Beyond this nobody sees them, so they stand still. */
const AWAKE = 190;

export interface Land {
  height(x: number, z: number): number;
  push(x: number, z: number, y: number, radius: number): [number, number];
  /** Dry, level enough, and nobody's garden. */
  free(x: number, z: number): boolean;
}

interface Wildling { beast: Beast; home: (typeof HAUNTS)[number]; flee: { x: number; z: number; near: number } | null; calm: number; /** How long something has been in its way, and how far it turns aside for that. */ held: number; veer: number; start: { x: number; z: number }; range: Range }

/** Deer and rabbits. They keep to themselves, and run when people come close. */
export class Wild {
  readonly beasts: Beast[] = [];
  private readonly all: Wildling[] = [];

  constructor(land: Land) {
    let id = 500;
    for (const home of HAUNTS) {
      const roam = home.kind === 'deer' ? 26 : 13;
      for (let i = 0; i < home.n; i++) {
        let [x, z]: [number, number] = [home.x, home.z];
        for (let k = 0; k < 40; k++) {
          const a = hash2(id, k, 91) * Math.PI * 2;
          const r = Math.sqrt(hash2(id, k, 92)) * roam;
          [x, z] = [home.x + Math.cos(a) * r, home.z + Math.sin(a) * r];
          const [px, pz] = land.push(x, z, land.height(x, z), 0.6);
          if (land.free(x, z) && Math.hypot(px - x, pz - z) < 0.01) break;
        }
        const beast = newBeast(home.kind, id++, x, z, land.height(x, z));
        const w: Wildling = {
          beast, home, flee: null, calm: 0, held: 0, veer: 0, start: { x, z },
          range: {
            allows: (a, b) => land.free(a, b), height: (a, b) => land.height(a, b), push: land.push, sleepy: false, goal: null,
            spot: (a, b) => ({ x: home.x + Math.cos(a * 6.283) * Math.sqrt(b) * roam, z: home.z + Math.sin(a * 6.283) * Math.sqrt(b) * roam }),
          },
        };
        this.all.push(w);
        this.beasts.push(beast);
      }
    }
  }

  step(dt: number, night: number, who: readonly { x: number; z: number }[], land: Land): void {
    for (const w of this.all) {
      const b = w.beast;
      const { near: shy, far } = WARY[w.home.kind];
      let near = Infinity;
      let from = who[0]!;
      for (const p of who) {
        const d = Math.hypot(p.x - b.x, p.z - b.z);
        if (d < near) [near, from] = [d, p];
      }
      // One that was driven off finds its way home while nobody looks.
      if (near > 110 && Math.hypot(b.x - w.home.x, b.z - w.home.z) > 60 && who.every((p) => Math.hypot(p.x - w.start.x, p.z - w.start.z) > 110)) {
        Object.assign(b, { x: w.start.x, z: w.start.z, y: land.height(w.start.x, w.start.z), speed: 0 });
        w.flee = null;
      }
      if (near > AWAKE) continue;
      w.calm -= dt;
      if (near < shy && !w.flee) {
        // Straight away from you if the way is free, or else to one side.
        const away = Math.atan2(b.z - from.z, b.x - from.x) + w.veer;
        search: for (const part of [1, 0.45, 0.2]) {
          for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.5, -2.5]) {
            const [ax, az] = [Math.cos(away + turn) * far * part, Math.sin(away + turn) * far * part];
            if (![0.25, 0.5, 0.75, 1].every((t) => land.free(b.x + ax * t, b.z + az * t))) continue;
            w.flee = { x: b.x + ax, z: b.z + az, near: 1 };
            break search;
          }
        }
        w.calm = 7;
      }
      // It gives up on a way that leads nowhere.
      if (w.flee && (w.calm <= 0 || Math.hypot(w.flee.x - b.x, w.flee.z - b.z) < 1.2)) {
        w.flee = null;
        b.wait = 0;
      }
      w.range.goal = w.flee;
      w.range.sleepy = night > 0.6 && near > shy * 1.6;
      const was = { x: b.x, z: b.z };
      live(b, dt, w.range, []);
      // A trunk in the way: it swerves.
      w.held = w.flee && Math.hypot(b.x - was.x, b.z - was.z) < dt * 0.8 ? w.held + dt : 0;
      if (w.held > 0.4) {
        w.veer = w.veer > 0 ? -w.veer : 0.9 - w.veer;
        if (Math.abs(w.veer) > 2.5) w.veer = 0;
        w.flee = null;
        w.held = 0;
      } else if (!w.flee) w.veer = 0;
    }
  }
}
