import { Engine } from '../gfx/engine.ts';
import { G } from '../gfx/globals.ts';
import { place } from '../world/layout.ts';
import { Ground, type Terrain } from '../world/terrain.ts';
import { DAY_SECONDS, heavens } from './clock.ts';
import { Input } from './input.ts';
import { Player } from './player.ts';
import type { Quality } from './quality.ts';

export class Game {
  readonly engine: Engine;
  readonly ground: Ground;
  readonly input: Input;
  readonly player: Player;
  /** Hours since midnight before the first day. You land in the morning. */
  hours = 8.4;
  /** Seconds of play; waves, wind and stars run on it. */
  time = 0;
  /** How fast the sun moves; 0 stops it. */
  clockRate = 1;
  private last = 0;
  private slow = 0;
  private readonly canvas: HTMLCanvasElement;
  fps = 60;

  constructor(canvas: HTMLCanvasElement, terrain: Terrain, quality: Quality) {
    this.canvas = canvas;
    this.engine = new Engine(canvas, terrain, quality);
    this.ground = new Ground(terrain);
    this.input = new Input(canvas);
    const start = place('landing');
    this.player = new Player({
      height: (x, z) => this.ground.height(x, z),
      water: (x, z) => (this.ground.height(x, z) < 2 ? G.uSeaLevel.value : -Infinity),
    }, start.x, start.z, 0.25);
    this.fit();
    addEventListener('resize', () => this.fit());
  }

  private fit(): void {
    this.engine.resize(this.canvas.clientWidth, this.canvas.clientHeight, Math.min(devicePixelRatio, 2));
  }

  start(): void {
    this.last = performance.now();
    const frame = (now: number): void => {
      requestAnimationFrame(frame);
      const real = (now - this.last) / 1000;
      this.last = now;
      this.pace(real);
      this.step(Math.min(real, 0.1));
      this.engine.render(heavens(this.hours));
    };
    requestAnimationFrame(frame);
  }

  /** Draws fewer pixels when frames come late, and more again when there is time to spare. */
  private pace(real: number): void {
    if (real > 0.5) return;
    this.fps += (1 / Math.max(real, 0.001) - this.fps) * 0.05;
    this.slow += real;
    if (this.slow < 1.5) return;
    this.slow = 0;
    const e = this.engine.easing;
    if (this.fps < 40 && this.engine.setEase(e * 0.88)) this.fit();
    else if (this.fps > 57 && e < 1 && this.engine.setEase(e * 1.06)) this.fit();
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
    cam.position.set(p.x, p.eye + Math.abs(Math.sin(beat)) * 0.045 * sway, p.z);
    cam.rotation.set(p.pitch, p.yaw, Math.sin(beat) * 0.0022 * sway, 'YXZ');
  }
}
