import * as THREE from 'three';
import { makeRng } from '../core/noise.ts';

/** Which corner of the leaf picture each plant uses. */
export const LEAF_TILE = { pine: [0, 0], oak: [1, 0], birch: [0, 1], gorse: [1, 1] } as const;

type Ctx = CanvasRenderingContext2D;

function leaf(c: Ctx, length: number, width: number, colour: string, vein: string): void {
  c.fillStyle = colour;
  c.beginPath();
  c.moveTo(0, 0);
  c.bezierCurveTo(length * 0.25, -width, length * 0.75, -width * 0.8, length, 0);
  c.bezierCurveTo(length * 0.75, width * 0.8, length * 0.25, width, 0, 0);
  c.fill();
  c.strokeStyle = vein;
  c.lineWidth = Math.max(1, width * 0.1);
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(length * 0.92, 0);
  c.stroke();
}

/** An oak leaf's wavy edge. */
function lobed(c: Ctx, length: number, width: number, colour: string, vein: string): void {
  c.fillStyle = colour;
  c.beginPath();
  c.moveTo(0, 0);
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 14; i++) {
      const t = side < 0 ? i / 14 : 1 - i / 14;
      const w = width * Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.04)) ** 0.7 * (0.74 + 0.26 * Math.cos(t * 26));
      c.lineTo(length * t, side * w);
    }
  }
  c.fill();
  c.strokeStyle = vein;
  c.lineWidth = Math.max(1, width * 0.1);
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(length * 0.9, 0);
  c.stroke();
}

/** Draws sprigs of leaves and needles, so no picture files are needed. */
export function makeLeafTexture(size: number): THREE.DataTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  const half = size / 2;
  const u = half / 256;
  const rng = makeRng(311);
  const grey = (lo: number, hi: number, tint: [number, number, number]): string => {
    const v = lo + rng() * (hi - lo);
    return `rgb(${tint.map((t) => Math.round(Math.min(255, v * t * 255))).join(',')})`;
  };
  const tile = (name: keyof typeof LEAF_TILE, draw: () => void): void => {
    const [i, j] = LEAF_TILE[name];
    c.save();
    c.beginPath();
    c.rect(i * half, j * half, half, half);
    c.clip();
    c.translate(i * half, j * half);
    c.scale(u, u);
    draw();
    c.restore();
  };

  tile('pine', () => {
    for (let s = 0; s < 9; s++) {
      const a = -Math.PI / 2 + (s - 4) * 0.27 + (rng() - 0.5) * 0.14;
      const len = 120 + 110 * Math.cos((s - 4) * 0.33) * (0.85 + rng() * 0.3);
      c.save();
      c.translate(128, 250);
      c.rotate(a);
      c.strokeStyle = 'rgb(82,66,48)';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(len * 0.9, 0);
      c.stroke();
      for (let k = 14; k < len; k += 2.1) {
        const shade = 0.42 + 0.5 * (k / len);
        for (const side of [-1, 1]) {
          c.strokeStyle = grey(shade * 0.75, shade * 1.1, [0.72, 1, 0.62]);
          c.lineWidth = 1.7;
          const reach = (17 + rng() * 9) * (1 - 0.35 * (k / len));
          const lean = 0.5 + rng() * 0.5;
          c.beginPath();
          c.moveTo(k * 0.9, 0);
          c.lineTo(k * 0.9 + reach * Math.cos(lean), side * reach * Math.sin(lean));
          c.stroke();
        }
      }
      c.restore();
    }
  });

  const cluster = (count: number, spread: number, draw: (depth: number) => void): void => {
    for (let k = 0; k < count; k++) {
      const depth = k / count;
      const r = rng() ** 0.62 * spread * (1 - depth * 0.1);
      const a = rng() * Math.PI * 2;
      c.save();
      c.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
      c.rotate(a + (rng() - 0.5) * 2.2);
      draw(depth);
      c.restore();
    }
  };
  tile('oak', () => {
    c.strokeStyle = 'rgb(74,62,46)';
    c.lineWidth = 3;
    for (let k = 0; k < 7; k++) {
      const a = rng() * 6.28;
      c.beginPath();
      c.moveTo(128, 128);
      c.lineTo(128 + Math.cos(a) * 90, 128 + Math.sin(a) * 90);
      c.stroke();
    }
    cluster(74, 112, (d) => {
      const v = 0.36 + 0.55 * d;
      const l = 25 + rng() * 15;
      lobed(c, l, l * 0.34, grey(v * 0.8, v * 1.12, [0.86, 1, 0.52]), grey(v, v * 1.2, [0.95, 1, 0.6]));
    });
  });
  tile('birch', () => {
    c.strokeStyle = 'rgb(70,56,52)';
    c.lineWidth = 2;
    for (let k = 0; k < 9; k++) {
      const x = 40 + rng() * 176;
      c.beginPath();
      c.moveTo(128, 10);
      c.quadraticCurveTo(x, 60, x + (rng() - 0.5) * 40, 240);
      c.stroke();
    }
    cluster(105, 114, (d) => {
      const v = 0.42 + 0.52 * d;
      const l = 15 + rng() * 8;
      leaf(c, l, l * 0.36, grey(v * 0.8, v * 1.1, [0.95, 1, 0.45]), grey(v, v * 1.2, [1, 1, 0.55]));
    });
  });
  tile('gorse', () => {
    cluster(300, 100, (d) => {
      const v = 0.3 + 0.45 * d;
      c.strokeStyle = grey(v * 0.8, v * 1.1, [0.7, 1, 0.6]);
      c.lineWidth = 2.4;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(15 + rng() * 14, 0);
      c.stroke();
      if (rng() < 0.42 && d > 0.3) {
        c.fillStyle = `rgb(${225 + rng() * 30},${165 + rng() * 40},${10 + rng() * 30})`;
        c.beginPath();
        c.ellipse(12, 0, 5.6, 4.2, rng() * 3, 0, 6.3);
        c.fill();
      }
    });
  });

  // Spread colour into the clear parts, or edges pick up a dark rim when the picture shrinks.
  const image = c.getImageData(0, 0, size, size);
  const d = image.data;
  const sums = [0, 1, 2, 3].map((q) => {
    const s = [0, 0, 0, 0];
    for (let y = 0; y < half; y++) {
      for (let x = 0; x < half; x++) {
        const k = ((y + (q >> 1) * half) * size + x + (q & 1) * half) * 4;
        if (d[k + 3]! > 200) {
          for (let e = 0; e < 3; e++) s[e] = s[e]! + d[k + e]!;
          s[3] = s[3]! + 1;
        }
      }
    }
    return s.map((v) => v / Math.max(1, s[3]!));
  });
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const k = (y * size + x) * 4;
      const q = sums[(y >= half ? 2 : 0) + (x >= half ? 1 : 0)]!;
      const a = d[k + 3]! / 255;
      for (let e = 0; e < 3; e++) d[k + e] = d[k + e]! * a + q[e]! * (1 - a);
      // A picture of clear pixels loses its colour in some browsers, so none is quite clear.
      d[k + 3] = Math.max(3, d[k + 3]!);
    }
  }
  const data = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), size, size, THREE.RGBAFormat);
  data.generateMipmaps = true;
  data.minFilter = THREE.LinearMipmapLinearFilter;
  data.magFilter = THREE.LinearFilter;
  data.anisotropy = 4;
  data.needsUpdate = true;
  return data;
}
