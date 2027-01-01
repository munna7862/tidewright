import * as THREE from 'three';
import { lerp, smoothstep } from '../core/math.ts';
import { noise2 } from '../core/noise.ts';
import { HOUSE } from '../game/homes.ts';
import { STUFF } from './kit.ts';

/** How far from the middle of the bed each sleeper lies. */
export const SIDE = 0.38;

/** A blanket drawn up to the chest, in the house's own metres. `sides` says who lies under it: 1 next to the room, -1 by the wall. */
export function quilt(sides: readonly number[], wide: number = HOUSE.bed.w + 0.03): THREE.BufferGeometry {
  const { bed } = HOUSE;
  const [nx, nz] = [64, 48];
  const [half, top, end] = [wide, bed.z - bed.d + 0.56, bed.z + bed.d + 0.02];
  const at: number[] = [];
  const uv: number[] = [];
  const mat: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const [u, t] = [(i / nx) * 2 - 1, j / nz];
    const [x, z] = [u * half, lerp(top, end, t)];
    // Chest, then legs, then feet that stand up.
    const high = lerp(lerp(0.235, 0.2, smoothstep(0.1, 0.5, t)), 0.27, smoothstep(0.66, 0.84, t)) * (1 - smoothstep(0.93, 0.995, t));
    let y = 0.065;
    for (const s of sides) y = Math.max(y, 0.065 + high * (1 - smoothstep(0.18, 0.38, Math.abs(x - s * SIDE))));
    y += 0.012 * noise2(x * 5 + 3, z * 4, 71) + 0.007 * noise2(x * 13, z * 11, 72);
    // It hangs over the sides and the foot.
    y -= 0.2 * smoothstep(0.93, 1, Math.abs(u)) + 0.2 * smoothstep(0.95, 1, t);
    at.push(bed.x + x, bed.tall + y, z);
    uv.push(x, z);
    // The linen is turned down over the edge.
    mat.push(STUFF.cloth, t < 0.13 ? 0.9 : 0.05, 0.5, 0);
    if (i < nx && j < nz) {
      // The last corner of each triangle gives the cloth, so both take it from the same row.
      const k = j * (nx + 1) + i;
      index.push(k, k + nx + 1, k + 1, k + nx + 1, k + nx + 2, k + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aMat', new THREE.Float32BufferAttribute(mat, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
