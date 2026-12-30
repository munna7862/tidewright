import { resample } from '../core/spline.ts';
import { PATHS } from './layout.ts';

/** The path up Old Skerrow, and the one from the causeway up to the light. */
const MARKED = [{ path: PATHS[5]!, from: 14 }, { path: PATHS[7]!, from: 0 }];
const APART = 16;

/** Little heaps of stones beside the paths that are easy to lose. Each stands in sight of the next. */
export const CAIRNS: readonly { x: number; z: number }[] = MARKED.flatMap(({ path, from }) => {
  const line = resample(path, 2);
  const out: { x: number; z: number }[] = [];
  let since = from;
  for (let i = 1; i < line.length - 1; i++) {
    const [ax, az] = line[i - 1]!;
    const [bx, bz] = line[i]!;
    const long = Math.sqrt((bx - ax) ** 2 + (bz - az) ** 2);
    since += long;
    if (since < APART) continue;
    since = 0;
    // On the right hand as you go up, clear of the trodden middle.
    out.push({ x: bx - ((bz - az) / long) * 2.1, z: bz + ((bx - ax) / long) * 2.1 });
  }
  return out;
});
