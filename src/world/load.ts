import type { Terrain } from './terrain.ts';
import type { Spot } from './streams.ts';
import { buildTerrain } from './terrain.ts';
import IslandWorker from './worker.ts?worker&inline';

/** Builds the island in the background, or in the page itself where that is not allowed. */
export async function loadTerrain(onProgress: (done: number) => void, kept: readonly Spot[] = []): Promise<Terrain> {
  try {
    return await new Promise<Terrain>((resolve, reject) => {
      const worker = new IslandWorker();
      worker.postMessage({ kept });
      worker.onerror = (e) => {
        worker.terminate();
        reject(new Error(e.message || 'The island worker could not start'));
      };
      worker.onmessage = (e: MessageEvent<{ done?: number; terrain?: Terrain }>) => {
        if (e.data.done !== undefined) onProgress(e.data.done);
        if (e.data.terrain) {
          worker.terminate();
          resolve(e.data.terrain);
        }
      };
    });
  } catch (reason) {
    console.warn('Building the island in the page instead.', reason);
    await new Promise((r) => setTimeout(r, 30));
    return buildTerrain({ kept });
  }
}
