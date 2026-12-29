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
    player: { x: number; z: number; yaw: number; pitch: number };
    story: { carried: number[]; places: Set<string> };
    millModel: { group: { visible: boolean } };
    engine: { renderer: { domElement: HTMLCanvasElement }; forest: { group: { visible: boolean } }; meadow: { visible: boolean } };
    step(dt: number): void;
  };
  shoot(view: unknown): void;
}
try {
  // One browsing session, so that both pages share the same saved game.
  const session = await browser.newContext({ viewport: { width: 320, height: 180 } });
  const open = async (): Promise<Page> => {
    const p = await session.newPage();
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
  const look = (weather: string) => page.evaluate((weather) => {
    const t = (window as unknown as { tidewright: Handle }).tidewright;
    t.shoot({ x: 40, z: 676, yaw: 0.25, hours: 9, weather });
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
  }, weather);
  const clear = await look('clear');
  assert.ok(clear.sky[2] > clear.sky[0] + 30, `the clear morning sky is not blue: ${clear.sky}`);
  assert.ok(clear.ground[0] > clear.ground[2] + 20 && clear.ground[0] > 60, `the beach is not sandy: ${clear.ground}`);
  const storm = await look('storm');
  assert.ok(storm.sky[2] < storm.sky[0] + 25 && storm.sky[0] > 30, `the storm has no clouds: ${storm.sky}`);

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

  const mill = await page.evaluate(() => {
    const t = (window as unknown as { tidewright: Handle }).tidewright;
    const picture = (): Uint8ClampedArray => {
      t.shoot({ x: -406, z: 368, at: [-418, 59, 352], hours: 10 });
      const flat = document.createElement('canvas');
      flat.width = 64;
      flat.height = 36;
      const c = flat.getContext('2d')!;
      c.drawImage(t.game.engine.renderer.domElement, 0, 0, 64, 36);
      return c.getImageData(0, 0, 64, 36).data;
    };
    // Drawing in software takes a lot of memory, so leave the plants out.
    const { forest, meadow } = t.game.engine;
    forest.group.visible = meadow.visible = false;
    const there = picture();
    t.game.millModel.group.visible = false;
    const gone = picture();
    t.game.millModel.group.visible = forest.group.visible = meadow.visible = true;
    return there.reduce((n, v, i) => n + Number(Math.abs(v - gone[i]!) > 24), 0) / there.length;
  });
  assert.ok(mill > 0.04, `the mill is not to be seen: ${mill}`);

  // The lighthouse at night: its beams have to brighten the sky beside it.
  const beams = await page.evaluate(() => {
    const t = (window as unknown as { tidewright: Handle }).tidewright;
    const { forest, meadow } = t.game.engine;
    forest.group.visible = meadow.visible = false;
    const glow = (beam?: number): number => {
      t.shoot({ x: 742, z: 622, at: [890, 34, 716], hours: 22.6, beam });
      const flat = document.createElement('canvas');
      flat.width = 64;
      flat.height = 36;
      const c = flat.getContext('2d')!;
      c.drawImage(t.game.engine.renderer.domElement, 0, 0, 64, 36);
      return c.getImageData(0, 0, 64, 18).data.reduce((s, v, i) => s + (i % 4 === 3 ? 0 : v), 0) / (64 * 18 * 3);
    };
    const [dark, lit] = [glow(), glow(0.35)];
    forest.group.visible = meadow.visible = true;
    return { dark, lit };
  });
  assert.ok(beams.lit > beams.dark + 4, `the light has no beams: ${JSON.stringify(beams)}`);

  // Render some weather to a buffer: it has to be heard, and must not hurt.
  const loud = await page.evaluate(async () => {
    const { Sound } = (window as unknown as { tidewright: { Sound: new (c: BaseAudioContext) => {
      volume(v: number): void; thunder(near: number): void; update(dt: number, h: unknown, turn: number, speed: number, on: boolean): void;
    } } }).tidewright;
    const ctx = new OfflineAudioContext(2, 44100 * 4, 44100);
    const sound = new Sound(ctx);
    sound.volume(1);
    sound.update(0.1, {
      wind: 0.9, leaves: 0.5, surf: 0.6, surfSide: 0.3, river: 0, riverSide: 0, rain: 1, birds: 0, gulls: 0, crickets: 0,
      mill: 0, millSide: 0, walls: 0, clock: 0,
    }, 0, 0, false);
    sound.thunder(1);
    const heard = (await ctx.startRendering()).getChannelData(0);
    let peak = 0;
    let sum = 0;
    for (const v of heard) {
      peak = Math.max(peak, Math.abs(v));
      sum += v * v;
    }
    return { peak, mean: Math.sqrt(sum / heard.length) };
  });
  assert.ok(loud.mean > 0.03 && loud.peak < 1, `the storm sounds wrong: ${JSON.stringify(loud)}`);

  // Pick up the wheel by the landing with the real key, then read the journal.
  await page.evaluate(() => {
    const { game } = (window as unknown as { tidewright: Handle }).tidewright;
    Object.assign(game.player, { x: 47.9, z: 669.7, yaw: 0, pitch: -0.7 });
    game.step(1 / 30);
  });
  await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyE');
  const carried = await page.evaluate(() => {
    const { game } = (window as unknown as { tidewright: Handle }).tidewright;
    game.step(1 / 30);
    return [...game.story.carried];
  });
  assert.deepEqual(carried, [32], 'E picks up the wheel you look at');
  await page.keyboard.press('Tab');
  await page.waitForSelector('#journal:not([hidden])');
  assert.match(await page.innerText('#carrying'), /32/);
  await page.keyboard.press('Tab');
  await page.waitForSelector('#journal', { state: 'hidden' });
  await page.evaluate(() => localStorage.setItem('tidewright.save', JSON.stringify({ version: 1, carried: [28] })));

  // Now the way a player meets it: a saved game, thrown away for a new one, running by itself.
  await page.close();
  page = await open();
  await page.goto(`${server.resolvedUrls!.local[0]}?quality=low`);
  await page.waitForSelector('#choices:not([hidden])', { timeout: 120_000 });
  assert.equal(await page.innerText('#begin'), 'Go on');
  await page.click('#fresh');
  await Promise.all([page.waitForEvent('load'), page.click('#fresh')]);
  await page.waitForSelector('#choices:not([hidden])', { timeout: 120_000 });
  assert.notEqual(await page.innerText('#begin'), 'Go on', 'Start again forgets the old game');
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
