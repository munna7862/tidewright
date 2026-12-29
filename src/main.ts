import { Game } from './game/game.ts';
import { heavens } from './game/clock.ts';
import { isQuality, QUALITY } from './game/quality.ts';
import { loadTerrain } from './world/load.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const title = document.querySelector<HTMLElement>('#title')!;
const bar = document.querySelector<HTMLElement>('#bar')!;
const begin = document.querySelector<HTMLButtonElement>('#begin')!;
const note = document.querySelector<HTMLElement>('#note')!;

/** Fixed views for checking the picture, used by tools/shoot.ts. */
export interface Shot {
  x: number;
  z: number;
  /** Metres above the ground. */
  up?: number;
  /** A spot to look at. */
  at?: [number, number, number];
  yaw?: number;
  pitch?: number;
  hours: number;
  time?: number;
}

async function main(): Promise<void> {
  const query = new URLSearchParams(location.search);
  const asked = query.get('quality');
  const quality = QUALITY[isQuality(asked) ? asked : 'high'];
  if (!canvas.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'high-performance' })) {
    note.textContent = 'This game needs WebGL 2, and this browser has it switched off or does not support it.';
    return;
  }
  const terrain = await loadTerrain((done) => (bar.style.transform = `scaleX(${done * 0.9})`));
  await new Promise((r) => setTimeout(r, 30));
  const game = new Game(canvas, terrain, quality);
  game.engine.onLost = () => {
    title.classList.remove('gone');
    game.input.active = false;
    game.input.release();
    begin.hidden = true;
    note.textContent = 'The browser lost its connection to the graphics card. Reload the page to go on.';
  };
  await game.engine.prepare();
  bar.style.transform = 'scaleX(1)';
  note.textContent = 'W A S D to walk, mouse to look, Shift to run, Space to jump';
  begin.hidden = false;
  begin.focus();
  begin.addEventListener('click', () => {
    title.classList.add('gone');
    game.input.active = true;
    game.input.grab();
    canvas.focus();
  });

  const shoot = (s: Shot): void => {
    const cam = game.engine.camera;
    game.hours = s.hours;
    game.time = s.time ?? 40;
    game.step(0);
    const y = Math.max(game.ground.height(s.x, s.z), 0) + (s.up ?? 1.68);
    cam.position.set(s.x, y, s.z);
    if (s.at) cam.lookAt(...s.at);
    else cam.rotation.set(s.pitch ?? 0, s.yaw ?? 0, 0, 'YXZ');
    game.engine.render(heavens(game.hours), true);
    game.engine.render(heavens(game.hours), true);
  };
  Object.assign(window, { tidewright: { game, shoot } });
  if (query.has('still')) document.documentElement.dataset.ready = 'yes';
  else game.start();
}

main().catch((reason: unknown) => {
  console.error(reason);
  note.textContent = `The island could not be built: ${reason instanceof Error ? reason.message : String(reason)}`;
});
