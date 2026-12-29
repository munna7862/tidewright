/**
 * Plays the built game in a real browser for a moment: does it load without a
 * complaint, draw something, and let you walk?  Run `npm run build` first.
 */
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { port: 0 }, logLevel: 'error' });
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const complaints: string[] = [];
interface Handle {
  game: {
    time: number;
    player: { x: number; z: number };
    engine: { renderer: { domElement: HTMLCanvasElement }; forest: { group: { visible: boolean } } };
    step(dt: number): void;
  };
  shoot(view: unknown): void;
}
try {
  const open = async (): Promise<Page> => {
    const p = await browser.newPage({ viewport: { width: 320, height: 180 } });
    p.setDefaultTimeout(90_000);
    p.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') complaints.push(m.text());
    });
    p.on('pageerror', (e) => complaints.push(e.message));
    return p;
  };
  let page = await open();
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
  const seen = await page.evaluate(() => {
    const t = (window as unknown as { tidewright: Handle }).tidewright;
    t.shoot({ x: 40, z: 676, yaw: 0.25, hours: 9 });
    const flat = document.createElement('canvas');
    flat.width = 64;
    flat.height = 36;
    const c = flat.getContext('2d')!;
    c.drawImage(t.game.engine.renderer.domElement, 0, 0, 64, 36);
    const px = c.getImageData(0, 0, 64, 36).data;
    const mean = (row: number): [number, number, number] => {
      const s: [number, number, number] = [0, 0, 0];
      for (let x = 0; x < 64; x++) for (let c = 0; c < 3; c++) s[c] = s[c]! + px[(row * 64 + x) * 4 + c]! / 64;
      return s;
    };
    return { sky: mean(3), ground: mean(32) };
  });
  assert.ok(seen.sky[2] > seen.sky[0] + 30, `the morning sky is not blue: ${seen.sky}`);
  assert.ok(seen.ground[0] > seen.ground[2] + 20 && seen.ground[0] > 60, `the beach is not sandy: ${seen.ground}`);

  const leaves = await page.evaluate(() => {
    const t = (window as unknown as { tidewright: Handle }).tidewright;
    const picture = (): Uint8ClampedArray => {
      t.shoot({ x: 440, z: -150, yaw: -0.3, hours: 10 });
      const flat = document.createElement('canvas');
      flat.width = 64;
      flat.height = 36;
      const c = flat.getContext('2d')!;
      c.drawImage(t.game.engine.renderer.domElement, 0, 0, 64, 36);
      return c.getImageData(0, 0, 64, 36).data;
    };
    const wood = picture();
    t.game.engine.forest.group.visible = false;
    const bare = picture();
    t.game.engine.forest.group.visible = true;
    return wood.reduce((n, v, i) => n + Number(Math.abs(v - bare[i]!) > 24), 0) / wood.length;
  });
  assert.ok(leaves > 0.15, `the wood has hardly any trees: ${leaves}`);

  // Now the way a player meets it: the game running by itself.
  await page.close();
  page = await open();
  await page.goto(`${server.resolvedUrls!.local[0]}?quality=low`);
  await page.waitForSelector('#choices:not([hidden])', { timeout: 120_000 });
  await page.click('#begin');
  // Software drawing is slow, so wait for a few frames rather than a few seconds.
  await page.waitForFunction(
    () => (window as unknown as { tidewright: Handle }).tidewright.game.time > 0.25, undefined, { timeout: 90_000 },
  );
  assert.deepEqual(complaints, []);
  console.log(`Fine: walked ${walked.toFixed(1)} m, ran by itself, nothing to complain about.`);
} catch (reason) {
  if (complaints.length) console.error(complaints.join('\n').slice(0, 4000));
  throw reason;
} finally {
  await browser.close();
  await server.close();
}
