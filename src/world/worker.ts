import type { Spot } from './streams.ts';
import { buildTerrain } from './terrain.ts';

/** Shapes the island away from the page, so the loading screen keeps moving. */
onmessage = (e: MessageEvent<{ kept: readonly Spot[] }>) => {
  const terrain = buildTerrain({ kept: e.data.kept, onProgress: (done) => postMessage({ done }) });
  postMessage({ terrain }, { transfer: [terrain.height.buffer, terrain.mask.buffer, terrain.coast.distance.buffer] });
};
