/**
 * Plays the built game in a real browser for a moment: does it load without a
 * complaint, draw something, and let you walk?  Run `npm run build` first.
 */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { port: 0 }, logLevel: 'error' });
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const complaints: string[] = [];
interface Handle {
  game: {
    player: { x: number; z: number };
    engine: { renderer: { domElement: HTMLCanvasElement } };
    step(dt: number): void;
  };
  shoot(view: unknown): void;
}
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') complaints.push(m.text());
  });
  page.on('pageerror', (e) => complaints.push(e.message));
  await page.goto(`${server.resolvedUrls!.local[0]}?still&quality=low`);
  await page.waitForSelector('html[data-ready=yes]', { state: 'attached', timeout: 120_000 });
  await page.click('#begin');
  await page.keyboard.down('KeyW');
  const walked = await page.evaluate(() => {
    const { game } = (window as unknown as { tidewright: Handle }).tidewright;
    const { x, z } = game.player;
    for (let i = 0; i < 60; i++) game.step(1 / 30);
    return Math.hypot(game.player.x - x, game.player.z - z);
  });
  assert.ok(walked > 3 && walked < 8, `walked ${walked} m in two seconds`);
  const colours = await page.evaluate(() => {
    const t = (window as unknown as { tidewright: Handle }).tidewright;
    t.shoot({ x: 40, z: 676, yaw: 0.25, hours: 9 });
    const flat = document.createElement('canvas');
    flat.width = 64;
    flat.height = 36;
    const c = flat.getContext('2d')!;
    c.drawImage(t.game.engine.renderer.domElement, 0, 0, 64, 36);
    const px = c.getImageData(0, 0, 64, 36).data;
    const seen = new Set<number>();
    for (let i = 0; i < px.length; i += 4) seen.add(((px[i]! >> 4) << 8) | ((px[i + 1]! >> 4) << 4) | (px[i + 2]! >> 4));
    return seen.size;
  });
  assert.ok(colours > 12, `the picture has only ${colours} colours`);
  assert.deepEqual(complaints, []);
  console.log(`Fine: walked ${walked.toFixed(1)} m, ${colours} colours, nothing to complain about.`);
} catch (reason) {
  if (complaints.length) console.error(complaints.join('\n').slice(0, 4000));
  throw reason;
} finally {
  await browser.close();
  await server.close();
}
