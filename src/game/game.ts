import { Engine } from '../gfx/engine.ts';
import { G } from '../gfx/globals.ts';
import { place } from '../world/layout.ts';
import { Solids } from '../world/scatter.ts';
import { Ground, type Terrain } from '../world/terrain.ts';
import { freshWaterAt } from '../world/waterways.ts';
import { DAY_SECONDS, heavens } from './clock.ts';
import { Input } from './input.ts';
import { Player } from './player.ts';
import { Pacer, type Quality } from './quality.ts';

export class Game {
  readonly engine: Engine;
  readonly ground: Ground;
  readonly input: Input;
  readonly player: Player;
  readonly solids: Solids;
  /** Hours since midnight before the first day. You land in the morning. */
  hours = 8.4;
  /** Seconds of play; waves, wind and stars run on it. */
  time = 0;
  /** How fast the sun moves; 0 stops it. */
  clockRate = 1;
  private last = 0;
  readonly pacer = new Pacer();
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, terrain: Terrain, quality: Quality) {
    this.canvas = canvas;
    this.ground = new Ground(terrain);
    this.engine = new Engine(canvas, this.ground, quality);
    this.input = new Input(canvas);
    this.solids = new Solids(this.engine.plants.solids);
    const start = place('landing');
    this.player = new Player({
      height: (x, z, y) => Math.max(this.ground.height(x, z), this.solids.floor(x, z, y)),
      water: (x, z) => this.waterAt(x, z),
      push: (x, z, y, radius) => this.solids.push(x, z, y, radius),
    }, start.x, start.z, 0.25);
    this.fit();
    addEventListener('resize', () => this.fit());
  }

  /** The sea where the land is low, otherwise the tarn or the river. */
  private waterAt(x: number, z: number): number {
    const y = this.ground.height(x, z);
    const fresh = freshWaterAt(this.ground, x, z, G.uSeaLevel.value);
    const sea = y < 2.5 ? this.engine.water.heightAt(this.ground, x, z, this.time) : -Infinity;
    return Math.max(fresh > y ? fresh : -Infinity, sea);
  }

  private fit(): void {
    this.engine.resize(this.canvas.clientWidth, this.canvas.clientHeight, Math.min(devicePixelRatio, 2) * this.pacer.ease);
  }

  start(): void {
    this.last = performance.now();
    const frame = (now: number): void => {
      if (this.engine.lost) return;
      requestAnimationFrame(frame);
      const real = (now - this.last) / 1000;
      this.last = now;
      if (this.pacer.tick(real)) this.fit();
      this.step(Math.min(real, 0.1));
      this.engine.render(heavens(this.hours));
    };
    requestAnimationFrame(frame);
  }

  step(dt: number): void {
    this.time += dt;
    this.hours += (dt * 24 * this.clockRate) / DAY_SECONDS;
    G.uTime.value = this.time;
    G.uWind.value.w += dt * (3 + 9 * G.uWind.value.z);
    const [dx, dy] = this.input.takeTurn();
    this.player.look(dx, dy);
    this.player.step(dt, this.input.steer());
    this.input.endFrame();
    this.placeCamera();
  }

  placeCamera(): void {
    const p = this.player;
    const sway = p.grounded ? Math.min(1, Math.hypot(p.vx, p.vz) / 3) : 0;
    const beat = (p.stride / 0.78) * Math.PI;
    const cam = this.engine.camera;
    // A wave may roll over your head, but the view stays above it.
    const eye = Math.max(p.eye, this.waterAt(p.x, p.z) + 0.2);
    cam.position.set(p.x, eye + Math.abs(Math.sin(beat)) * 0.045 * sway, p.z);
    cam.rotation.set(p.pitch, p.yaw, Math.sin(beat) * 0.0022 * sway, 'YXZ');
  }
}
