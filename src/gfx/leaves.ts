import * as THREE from 'three';
import { makeRng } from '../core/noise.ts';

/** Which square of the leaf picture each plant uses. */
export const LEAF_TILE = { pine: [0, 0], oak: [1, 0], birch: [0, 1], gorse: [1, 1], palm: [2, 0], banana: [3, 0], bamboo: [2, 1], mango: [3, 1], flame: [0, 2], fern: [1, 2], taro: [2, 2], hibiscus: [3, 2] } as const;
/** How many squares lie side by side, and how many below each other. */
export const TILES = [4, 3] as const;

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
export function makeLeafTexture(half: number): THREE.DataTexture {
  const canvas = document.createElement('canvas');
  const [width, height] = [half * TILES[0], half * TILES[1]];
  Object.assign(canvas, { width, height });
  const c = canvas.getContext('2d')!;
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

  // One whole frond: its rib runs along the middle, and the leaflets hang off it on both sides.
  tile('palm', () => {
    for (let pass = 0; pass < 2; pass++) {
      for (let x = 2; x < 254; x += 4.6) {
        const t = x / 256;
        const reach = 122 * Math.min(1, 0.45 + t * 2.4) * Math.sqrt(Math.max(0.05, 1 - t ** 3)) * (0.86 + rng() * 0.16);
        for (const side of [-1, 1]) {
          const v = (pass ? 0.62 : 0.4) + 0.3 * rng();
          const along = 16 + 34 * t + rng() * 8;
          c.fillStyle = grey(v * 0.85, v * 1.1, [0.84, 1, 0.5]);
          c.beginPath();
          c.moveTo(x - 2.6, 128);
          c.quadraticCurveTo(x + along * 0.35, 128 + side * reach * 0.55, x + along, 128 + side * reach);
          c.quadraticCurveTo(x + along * 0.5 + 4, 128 + side * reach * 0.5, x + 2.6, 128);
          c.fill();
        }
      }
    }
    c.fillStyle = 'rgb(196,188,112)';
    c.fillRect(0, 125, 250, 6);
  });
  // One blade, with its veins, and torn by the wind here and there.
  tile('banana', () => {
    const wide = (t: number): number => 118 * Math.min(1, t * 6) ** 0.6 * Math.sqrt(Math.max(0, 1 - t ** 5));
    for (const side of [-1, 1]) {
      c.fillStyle = 'rgb(118,158,66)';
      c.beginPath();
      c.moveTo(0, 128);
      for (let x = 0; x <= 256; x += 4) c.lineTo(x, 128 + side * wide(x / 256));
      c.lineTo(256, 128);
      c.fill();
      for (let x = 2; x < 250; x += 3.4) {
        const v = 0.5 + 0.34 * rng();
        c.strokeStyle = grey(v * 0.9, v * 1.15, [0.78, 1, 0.42]);
        c.lineWidth = 1.8;
        c.beginPath();
        c.moveTo(x, 128);
        c.lineTo(x + 20, 128 + side * wide((x + 20) / 256));
        c.stroke();
      }
      c.globalCompositeOperation = 'destination-out';
      for (let k = 0; k < 9; k++) {
        const x = 40 + rng() * 190;
        const deep = 0.25 + rng() * 0.6;
        c.beginPath();
        c.moveTo(x + 20 * (1 - deep), 128 + side * 118 * (1 - deep));
        c.lineTo(x + 18, 128 + side * 126);
        c.lineTo(x + 24 + rng() * 7, 128 + side * 126);
        c.fill();
      }
      c.globalCompositeOperation = 'source-over';
    }
    c.fillStyle = 'rgb(206,214,138)';
    c.fillRect(0, 124, 246, 8);
  });
  tile('bamboo', () => {
    c.strokeStyle = 'rgb(120,128,60)';
    c.lineWidth = 2.4;
    for (let k = 0; k < 6; k++) {
      c.beginPath();
      c.moveTo(128, 20);
      c.quadraticCurveTo(128 + (k - 2.5) * 30, 90, 128 + (k - 2.5) * 44, 220);
      c.stroke();
    }
    for (let k = 0; k < 120; k++) {
      const d = k / 120;
      const v = 0.42 + 0.5 * d;
      const l = 40 + rng() * 26;
      c.save();
      c.translate(30 + rng() * 196, 14 + rng() * 180);
      c.rotate(1.57 + (rng() - 0.5) * 1.5);
      leaf(c, l, l * 0.13, grey(v * 0.8, v * 1.12, [0.9, 1, 0.42]), grey(v, v * 1.2, [1, 1, 0.6]));
      c.restore();
    }
  });
  tile('mango', () => {
    c.strokeStyle = 'rgb(72,62,48)';
    c.lineWidth = 3;
    for (let k = 0; k < 6; k++) {
      const a = k * 1.05 + rng() * 0.5;
      c.beginPath();
      c.moveTo(128, 128);
      c.lineTo(128 + Math.cos(a) * 80, 128 + Math.sin(a) * 80);
      c.stroke();
    }
    cluster(84, 96, (d) => {
      const v = 0.3 + 0.55 * d;
      const l = 44 + rng() * 20;
      // Young leaves are bronze before they turn green.
      const tint: [number, number, number] = rng() < 0.1 ? [1, 0.78, 0.46] : [0.72, 1, 0.5];
      leaf(c, l, l * 0.17, grey(v * 0.8, v * 1.1, tint), grey(v, v * 1.25, [0.95, 1, 0.6]));
    });
  });

  // Feathery green, with scarlet blossom lying over it.
  tile('flame', () => {
    c.strokeStyle = 'rgb(84,72,54)';
    c.lineWidth = 2.5;
    for (let k = 0; k < 7; k++) {
      const a = k * 0.9 + rng() * 0.5;
      c.beginPath();
      c.moveTo(128, 128);
      c.lineTo(128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92);
      c.stroke();
    }
    cluster(46, 88, (d) => {
      const v = 0.38 + 0.5 * d;
      const l = 46 + rng() * 22;
      c.strokeStyle = grey(v * 0.8, v * 1.1, [0.8, 1, 0.42]);
      c.lineWidth = 3;
      for (let x = 4; x < l; x += 4.2) {
        const r = 11 * Math.sin((Math.PI * (x + 6)) / (l + 12));
        c.beginPath();
        c.moveTo(x - 3, -r);
        c.lineTo(x, 0);
        c.lineTo(x - 3, r);
        c.stroke();
      }
    });
    cluster(44, 104, () => {
      const r = 6 + rng() * 5;
      for (let k = 0; k < 5; k++) {
        c.fillStyle = `rgb(${178 + rng() * 52},${26 + rng() * 34},${14 + rng() * 20})`;
        c.beginPath();
        c.ellipse(Math.cos(k * 1.257) * r, Math.sin(k * 1.257) * r, r * 0.8, r * 0.55, k * 1.257, 0, 6.3);
        c.fill();
      }
      c.fillStyle = 'rgb(246,196,80)';
      c.beginPath();
      c.arc(0, 0, r * 0.28, 0, 6.3);
      c.fill();
    });
  });
  // A frond of a fern: leaflets along a rib, each cut into small teeth.
  tile('fern', () => {
    for (let x = 4; x < 250; x += 8.6) {
      const t = x / 256;
      const reach = 116 * Math.min(1, 0.4 + t * 3.4) * (1 - t) ** 0.72 + 4;
      for (const side of [-1, 1]) {
        c.save();
        c.translate(x, 128);
        c.rotate(side * (1.25 - 0.25 * t));
        const v = 0.52 + 0.32 * rng();
        c.fillStyle = grey(v * 0.85, v * 1.1, [0.72, 1, 0.4]);
        c.beginPath();
        c.moveTo(0, -4);
        for (let q = 0; q <= 10; q++) c.lineTo((reach * q) / 10, (q % 2 ? -7.4 : -3.6) * (1 - q / 11));
        for (let q = 10; q >= 0; q--) c.lineTo((reach * q) / 10, (q % 2 ? 7.4 : 3.6) * (1 - q / 11));
        c.fill();
        c.restore();
      }
    }
    c.fillStyle = 'rgb(150,132,74)';
    c.fillRect(0, 126, 250, 4);
  });
  // One heart-shaped leaf with pale veins.
  tile('taro', () => {
    c.fillStyle = 'rgb(84,138,62)';
    c.beginPath();
    c.moveTo(40, 128);
    c.bezierCurveTo(-30, 30, 70, -10, 120, 24);
    c.bezierCurveTo(180, 50, 220, 96, 252, 128);
    c.bezierCurveTo(220, 160, 180, 206, 120, 232);
    c.bezierCurveTo(70, 266, -30, 226, 40, 128);
    c.fill();
    for (let k = 0; k < 420; k++) {
      c.fillStyle = `rgba(${rng() < 0.5 ? '120,170,80' : '46,96,40'},0.16)`;
      c.beginPath();
      c.ellipse(rng() * 250, rng() * 250, 12, 7, rng() * 3, 0, 6.3);
      c.globalCompositeOperation = 'source-atop';
      c.fill();
      c.globalCompositeOperation = 'source-over';
    }
    c.strokeStyle = 'rgb(176,206,132)';
    for (const [w, x, y] of [[5, 248, 128], [3, 60, 30], [3, 60, 226], [2.6, 124, 34], [2.6, 124, 222], [2.2, 178, 66], [2.2, 178, 190]] as const) {
      c.lineWidth = w;
      c.beginPath();
      c.moveTo(Math.min(42 + Math.max(0, x - 110) * 0.5, 100), 128);
      c.lineTo(x, y);
      c.stroke();
    }
  });
  tile('hibiscus', () => {
    cluster(64, 96, (d) => {
      const v = 0.34 + 0.5 * d;
      const l = 30 + rng() * 14;
      leaf(c, l, l * 0.42, grey(v * 0.8, v * 1.1, [0.74, 1, 0.46]), grey(v, v * 1.2, [0.95, 1, 0.6]));
    });
    cluster(7, 92, () => {
      const r = 10 + rng() * 4;
      const pink = rng() * 90;
      for (let k = 0; k < 5; k++) {
        c.fillStyle = `rgb(${205 + rng() * 34},${36 + pink},${70 + pink * 1.1})`;
        c.beginPath();
        c.ellipse(Math.cos(k * 1.257) * r * 0.72, Math.sin(k * 1.257) * r * 0.72, r * 0.72, r * 0.55, k * 1.257, 0, 6.3);
        c.fill();
      }
      c.fillStyle = 'rgb(120,16,40)';
      c.beginPath();
      c.arc(0, 0, r * 0.25, 0, 6.3);
      c.fill();
      c.strokeStyle = 'rgb(250,214,90)';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(r * 0.9, r * 0.35);
      c.stroke();
    });
  });

  // Spread colour into the clear parts, or edges pick up a dark rim when the picture shrinks.
  const image = c.getImageData(0, 0, width, height);
  const d = image.data;
  const sums = Array.from({ length: TILES[0] * TILES[1] }, (_, q) => {
    const s = [0, 0, 0, 0];
    for (let y = 0; y < half; y++) {
      for (let x = 0; x < half; x++) {
        const k = ((y + Math.floor(q / TILES[0]) * half) * width + x + (q % TILES[0]) * half) * 4;
        if (d[k + 3]! > 200) {
          for (let e = 0; e < 3; e++) s[e] = s[e]! + d[k + e]!;
          s[3] = s[3]! + 1;
        }
      }
    }
    return s.map((v) => v / Math.max(1, s[3]!));
  });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const k = (y * width + x) * 4;
      const q = sums[Math.floor(y / half) * TILES[0] + Math.floor(x / half)]!;
      const a = d[k + 3]! / 255;
      for (let e = 0; e < 3; e++) d[k + e] = d[k + e]! * a + q[e]! * (1 - a);
      // A picture of clear pixels loses its colour in some browsers, so none is quite clear.
      d[k + 3] = Math.max(3, d[k + 3]!);
    }
  }
  const data = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), width, height, THREE.RGBAFormat);
  data.generateMipmaps = true;
  data.minFilter = THREE.LinearMipmapLinearFilter;
  data.magFilter = THREE.LinearFilter;
  data.anisotropy = 4;
  data.needsUpdate = true;
  return data;
}
