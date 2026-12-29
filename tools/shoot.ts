/**
 * Takes pictures of the island from fixed spots, so that a person can look at them.
 *
 *   npm run shoot                     every view
 *   npm run shoot -- bay-morning      only the ones named
 *
 * Needs Chrome. Set CHROME to its path if it is not in the usual place. Without a
 * graphics card this works too, but slowly.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { VIEWS } from './views.ts';

const args = process.argv.slice(2);
const flag = (name: string, other: string): string => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? other;
const wanted = args.filter((a) => !a.startsWith('--'));
const width = Number(flag('width', '1280'));
const height = Number(flag('height', '720'));
const quality = flag('quality', 'high');
const names = wanted.length ? wanted : Object.keys(VIEWS);

const server = await createServer({ server: { port: 0 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') {
      console.log(`[${m.type()}] ${m.text().slice(0, 3000)}`);
      if (m.type() === 'error') failed = true;
    }
  });
  page.on('pageerror', (e) => {
    console.log('[page]', e.message);
    failed = true;
  });
  await page.goto(`${server.resolvedUrls!.local[0]}?still&quality=${quality}`);
  await page.waitForSelector('html[data-ready=yes]', { state: 'attached', timeout: 120_000 });
  mkdirSync('shots', { recursive: true });
  for (const name of names) {
    const view = VIEWS[name];
    if (!view) throw new Error(`No view called ${name}. There are: ${Object.keys(VIEWS).join(', ')}`);
    const began = performance.now();
    const url = await page.evaluate((v) => {
      const t = (window as unknown as { tidewright: { shoot: (v: unknown) => void; game: { engine: { renderer: { domElement: HTMLCanvasElement } } } } }).tidewright;
      t.shoot(v);
      return t.game.engine.renderer.domElement.toDataURL('image/jpeg', 0.93);
    }, view);
    writeFileSync(`shots/${name}.jpg`, Buffer.from(url.split(',')[1]!, 'base64'));
    console.log(`${name} ${((performance.now() - began) / 1000).toFixed(1)} s`);
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
