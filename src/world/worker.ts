import { buildTerrain } from './terrain.ts';

/** Shapes the island away from the page, so the loading screen keeps moving. */
const terrain = buildTerrain({ onProgress: (done) => postMessage({ done }) });
postMessage({ terrain }, { transfer: [terrain.height.buffer, terrain.mask.buffer, terrain.coast.distance.buffer] });
