import { clamp, smoothstep } from '../core/math.ts';
import { insideTower, TOWER } from '../game/light.ts';
import { insideMill, type Mill } from '../game/mill.ts';
import type { Air } from '../game/weather.ts';
import { HALF, LIGHT, MILL, QUAY } from '../world/layout.ts';
import { STRIDE, type Scatter } from '../world/scatter.ts';
import type { Ground } from '../world/terrain.ts';

/** How loud each thing is where you stand, 0 to 1, and from which side: -1 left, 1 right. */
export interface Heard {
  wind: number;
  leaves: number;
  surf: number;
  surfSide: number;
  river: number;
  riverSide: number;
  rain: number;
  birds: number;
  gulls: number;
  crickets: number;
  mill: number;
  millSide: number;
  /** How much a wall muffles everything outside. */
  walls: number;
  /** The ticking of the light's clockwork. */
  clock: number;
}

export type Underfoot = 'grass' | 'sand' | 'path' | 'rock' | 'floor' | 'water';

const CELL = 40;
const GRID = Math.ceil((HALF * 2) / CELL);

/** Works out what can be heard, from the land and the weather. */
export class Ears {
  /** Whether a spot is inside a house that somebody built. */
  indoors: (x: number, y: number, z: number) => boolean = () => false;
  private readonly trees = new Float32Array(GRID * GRID);
  private readonly ground: Ground;

  constructor(ground: Ground, plants: Pick<Scatter, 'plants'>) {
    this.ground = ground;
    for (const [kind, list] of Object.entries(plants.plants)) {
      if (kind === 'gorse') continue;
      for (let i = 0; i < list.length; i += STRIDE) {
        const k = this.cell(list[i]!, list[i + 2]!);
        this.trees[k] = this.trees[k]! + 1;
      }
    }
  }

  private cell(x: number, z: number): number {
    const at = (v: number): number => clamp(Math.floor((v + HALF) / CELL), 0, GRID - 1);
    return at(z) * GRID + at(x);
  }

  /** How wooded it is around a spot, 0 to 1. */
  wooded(x: number, z: number): number {
    let n = 0;
    for (const dx of [-CELL / 2, CELL / 2]) for (const dz of [-CELL / 2, CELL / 2]) n += this.trees[this.cell(x + dx, z + dz)]!;
    return clamp(n / 36);
  }

  /** Metres to the sea, below 0 out on the water. */
  private toSea(x: number, z: number): number {
    const { size, distance } = this.ground.terrain.coast;
    const at = (v: number): number => clamp(Math.round(((v + HALF) / (HALF * 2)) * (size - 1)), 0, size - 1);
    return -distance[at(z) * size + at(x)]!;
  }

  hear(x: number, y: number, z: number, yaw: number, air: Air, sunUp: number, mill: Mill): Heard {
    // Which side something is on: along the direction of your right hand.
    const side = (dx: number, dz: number): number => {
      const d = Math.hypot(dx, dz);
      return d < 1 ? 0 : ((dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d) * smoothstep(1, 12, d);
    };
    const sea = this.toSea(x, z);
    const e = 24;
    const seaX = this.toSea(x - e, z) - this.toSea(x + e, z);
    const seaZ = this.toSea(x, z - e) - this.toSea(x, z + e);
    let river: readonly [number, number] = [x, z];
    let loud = 0;
    for (const line of [this.ground.terrain.river, ...this.ground.terrain.streams]) {
      const { points, levels } = line;
      const size = line === this.ground.terrain.river ? 1 : 0.55;
      for (let i = 3; i < points.length - 3; i += 3) {
        const [rx, rz] = points[i]!;
        const d = Math.hypot(rx - x, rz - z, (levels[i]! - y) * 1.5);
        if (d > 260) continue;
        const fall = Math.max(0, levels[i - 3]! - levels[i + 3]!);
        // A fall is heard from much further off than a brook.
        const here = Math.exp(-d / (22 + 22 * smoothstep(4, 10, fall))) * clamp(0.35 + fall * 0.6) * (fall > 4 ? 1 : size);
        if (here <= loud) continue;
        loud = here;
        river = [rx, rz];
      }
    }
    const wood = this.wooded(x, z);
    const day = smoothstep(-0.05, 0.12, sunUp);
    const dry = 1 - smoothstep(0.02, 0.25, air.rain);
    const walls = insideMill(x, z) || insideTower(x, y - 1.6, z) || this.indoors(x, y - 1.6, z) ? 1 : 0;
    const height = smoothstep(15, 190, y);
    const toMill = Math.hypot(x - MILL.x, z - MILL.z, y - MILL.y);
    return {
      wind: clamp((0.1 + air.wind * 0.75) * (0.55 + 0.55 * height) * (1 - 0.35 * wood)),
      leaves: wood * smoothstep(0.1, 0.9, air.wind),
      surf: Math.exp(-Math.max(0, sea) / 75) * (0.45 + 0.55 * air.wind) * smoothstep(170, 25, y),
      surfSide: side(seaX, seaZ),
      river: loud,
      riverSide: side(river[0] - x, river[1] - z),
      rain: air.rain,
      birds: day * dry * (0.25 + 0.75 * wood) * smoothstep(0.95, 0.5, air.wind) * (0.55 + 0.45 * smoothstep(0.6, 0.1, sunUp)),
      gulls: day * smoothstep(180, 20, Math.abs(sea)) * (1 - smoothstep(0.5, 1, air.rain)),
      crickets: smoothstep(0.02, -0.12, sunUp) * dry * smoothstep(0.75, 0.35, air.wind) * smoothstep(10, 60, sea) * smoothstep(170, 90, y),
      mill: 1 / (1 + (toMill / 9) ** 2) * clamp(mill.speed),
      millSide: side(MILL.x - x, MILL.z - z),
      walls,
      clock: smoothstep(14, 1, Math.hypot(x - LIGHT.x, z - LIGHT.z, y - LIGHT.y - TOWER.deck - 1)),
    };
  }

  underfoot(x: number, y: number, z: number, water: number): Underfoot {
    if (water > y + 0.04) return 'water';
    if (insideMill(x, z) || this.indoors(x, y, z)) return 'floor';
    const { pier } = QUAY;
    if (y > 2 && x > pier.x0 && x < pier.x1 && z > pier.z0 && z < pier.z1) return 'floor';
    if (y > this.ground.height(x, z) + 0.15) return 'rock';
    if (this.ground.mask(x, z, 0) > 0.4) return y < 3 ? 'sand' : 'path';
    if (this.ground.mask(x, z, 2) > 0.5) return 'rock';
    return y < 3.4 ? 'sand' : 'grass';
  }
}
