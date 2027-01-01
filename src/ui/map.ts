import { clamp } from '../core/math.ts';
import { BERTHS, HALF, JETTY, LOCK, PLACES, QUAY, WORLD_SIZE } from '../world/layout.ts';
import type { Ground } from '../world/terrain.ts';

const SIZE = 640;

/** The island as an inked chart, drawn once. */
function drawChart(ground: Ground): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext('2d')!;
  const image = c.createImageData(SIZE, SIZE);
  const step = WORLD_SIZE / SIZE;
  const row = new Float32Array(SIZE + 1);
  let above = new Float32Array(SIZE + 1);
  for (let j = 0; j < SIZE; j++) {
    for (let i = 0; i <= SIZE; i++) row[i] = ground.height(i * step - HALF, j * step - HALF);
    for (let i = 0; i < SIZE; i++) {
      const y = row[i]!;
      const light = clamp(0.62 + ((row[i + 1]! - y) * 0.5 + (y - above[i]!) * -0.5) * 0.1, 0.25, 1.05);
      let [r, g, b] = [0, 0, 0];
      if (y < 0) {
        // Lines of shallow water, as old charts show them.
        const ring = y > -9 && Math.abs(((-y * 0.55) % 1) - 0.5) > 0.4 ? 12 : 0;
        const deep = clamp(-y / 26);
        [r, g, b] = [178 - 64 * deep - ring, 190 - 48 * deep - ring, 178 - 26 * deep - ring];
      } else {
        const wood = ground.mask(i * step - HALF, j * step - HALF, 1);
        [r, g, b] = [226 - 22 * wood, 211 - 12 * wood, 170 - 34 * wood];
        const contour = Math.floor(y / 25) !== Math.floor(above[i]! / 25) || Math.floor(y / 25) !== Math.floor(row[i + 1]! / 25);
        const k = light * (contour && y > 3 ? 0.84 : 1);
        [r, g, b] = [r * k, g * k, b * k];
        if (above[i]! < 0 || row[i + 1]! < 0) [r, g, b] = [84, 66, 48];
        if (ground.mask(i * step - HALF, j * step - HALF, 0) > 0.3) [r, g, b] = [118, 58, 32];
      }
      image.data.set([r, g, b, 255], (j * SIZE + i) * 4);
    }
    above = row.slice();
  }
  c.putImageData(image, 0, 0);
  c.strokeStyle = 'rgb(62,104,116)';
  c.lineWidth = 2;
  for (const line of [ground.terrain.river, ...ground.terrain.streams]) {
    c.lineWidth = line === ground.terrain.river ? 2 : 1.2;
    c.beginPath();
    line.points.forEach(([x, z], i) => {
      if (line.levels[i]! < 0.1) return;
      const p: [number, number] = [(x + HALF) / step, (z + HALF) / step];
      if (i === 0) c.moveTo(...p);
      else c.lineTo(...p);
    });
    c.stroke();
  }
  const px = (v: number): number => (v + HALF) / step;
  c.fillStyle = c.strokeStyle;
  c.fillRect(px(LOCK.pool.x0), px(LOCK.z) - 2, px(LOCK.lowerGate) - px(LOCK.pool.x0), 4);
  return canvas;
}

export class Chart {
  private chart: HTMLCanvasElement | null = null;
  private readonly ground: Ground;
  readonly canvas: HTMLCanvasElement;

  constructor(ground: Ground, canvas: HTMLCanvasElement) {
    this.ground = ground;
    this.canvas = canvas;
    canvas.width = canvas.height = SIZE;
  }

  /** Draws the chart with the places you know and an arrow where you stand. */
  draw(x: number, z: number, yaw: number, known: ReadonlySet<string>, boats: readonly { x: number; z: number; aboard: boolean }[],
    homes: readonly { x: number; z: number; built: number; kind?: string; turn?: number }[] = [], mate: { x: number; z: number; name: string } | null = null, cycle: { x: number; z: number } | null = null, wreck: { x: number; z: number } | null = null, guests: { x: number; z: number } | null = null, fest: { x: number; z: number } | null = null): void {
    this.chart ??= drawChart(this.ground);
    const c = this.canvas.getContext('2d')!;
    c.drawImage(this.chart, 0, 0);
    const at = (v: number): number => ((v + HALF) / WORLD_SIZE) * SIZE;
    c.font = "italic 17px 'Iowan Old Style', Palatino, Georgia, serif";
    c.textAlign = 'center';
    for (const p of PLACES) {
      if (!known.has(p.id)) continue;
      c.fillStyle = '#4a2d1c';
      c.beginPath();
      c.arc(at(p.x), at(p.z), 3.5, 0, 7);
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = 'rgba(232,218,180,0.85)';
      const side = Math.min(SIZE - 58, Math.max(58, at(p.x)));
      // The bay has houses and a stage to show, so its name goes out to sea.
      // The lock and the quay lie close together, so one name goes below its mark.
      const up = at(p.z) + (p.id === 'harbour' ? 21 : p.id === 'landing' ? 42 : -9);
      c.strokeText(p.name, side, up);
      c.fillText(p.name, side, up);
    }
    // The two stages, and every boat wherever she lies.
    c.strokeStyle = '#4a2d1c';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(at(JETTY.x0), at(JETTY.z0));
    c.lineTo(at(JETTY.x0), at(JETTY.z1));
    c.moveTo(at(QUAY.edge.x1), at(BERTHS[1].z) - 1);
    c.lineTo(at(BERTHS[1].x + 8), at(BERTHS[1].z) - 1);
    c.stroke();
    for (const h of homes) {
      const [hx, hz] = [at(h.x), at(h.z)];
      if (h.kind && h.kind !== 'house' && h.kind !== 'hall') {
        c.save();
        c.translate(hx, hz);
        c.rotate(-(h.turn ?? 0));
        c.strokeStyle = '#4a2d1c';
        c.lineWidth = 1.5;
        c.fillStyle = h.built > 0 ? ({ yard: '#c9a15a', field: '#d9b23c', byre: '#a0643a', skiff: '#b4532a', cutter: '#b4532a' }[h.kind] ?? '#5d7a35') : 'rgba(0,0,0,0)';
        c.fillRect(-5, -4, 10, 8);
        c.strokeRect(-5, -4, 10, 8);
        c.restore();
        continue;
      }
      c.fillStyle = h.built > 0 ? '#8c3b22' : 'rgba(0,0,0,0)';
      c.strokeStyle = h.built > 0 ? '#f4ead2' : '#8c3b22';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(hx - 6, hz + 5);
      c.lineTo(hx - 6, hz - 1);
      c.lineTo(hx - 8, hz - 1);
      c.lineTo(hx, hz - 8);
      c.lineTo(hx + 8, hz - 1);
      c.lineTo(hx + 6, hz - 1);
      c.lineTo(hx + 6, hz + 5);
      c.closePath();
      c.fill();
      c.stroke();
    }
    for (const boat of boats) {
      if (boat.aboard) continue;
      const [bx, bz] = [at(boat.x) + 5, at(boat.z)];
      c.fillStyle = '#b4532a';
      c.strokeStyle = '#f4ead2';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(bx, bz - 11);
      c.lineTo(bx + 7, bz - 2);
      c.lineTo(bx, bz - 2);
      c.closePath();
      c.moveTo(bx - 7, bz);
      c.lineTo(bx + 8, bz);
      c.lineTo(bx + 4, bz + 4);
      c.lineTo(bx - 4, bz + 4);
      c.closePath();
      c.stroke();
      c.fill();
    }
    if (cycle) {
      const [cx, cz] = [at(cycle.x), at(cycle.z)];
      for (const [w, ink] of [[4.5, '#f4ead2'], [1.6, '#1f4a52']] as const) {
        c.strokeStyle = ink;
        c.lineWidth = w;
        c.beginPath();
        for (const s of [-5, 5]) {
          c.moveTo(cx + s + 3.6, cz);
          c.arc(cx + s, cz, 3.6, 0, 7);
        }
        c.moveTo(cx - 5, cz);
        c.lineTo(cx - 2.5, cz - 5);
        c.lineTo(cx + 2.5, cz - 5);
        c.lineTo(cx + 5, cz);
        c.stroke();
      }
    }
    if (wreck) {
      const [wx, wz] = [at(wreck.x), at(wreck.z)];
      c.fillStyle = '#4a2d1c';
      c.strokeStyle = '#f4ead2';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(wx - 10, wz - 3);
      c.lineTo(wx - 1, wz - 2);
      c.lineTo(wx - 3, wz + 5);
      c.lineTo(wx - 7, wz + 4);
      c.closePath();
      c.moveTo(wx + 2, wz - 1);
      c.lineTo(wx + 10, wz - 5);
      c.lineTo(wx + 6, wz + 4);
      c.lineTo(wx + 2, wz + 5);
      c.closePath();
      c.moveTo(wx - 6, wz - 3);
      c.lineTo(wx - 1, wz - 12);
      c.lineTo(wx + 1, wz - 11);
      c.lineTo(wx - 4, wz - 2);
      c.closePath();
      c.stroke();
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = 'rgba(232,218,180,0.85)';
      c.strokeText('The wreck', wx, wz + 21);
      c.fillText('The wreck', wx, wz + 21);
    }
    if (fest) {
      const [fx, fz] = [at(fest.x), at(fest.z)];
      c.fillStyle = '#d9772b';
      c.strokeStyle = '#f4ead2';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(fx, fz - 9);
      c.quadraticCurveTo(fx + 8, fz + 1, fx + 1, fz + 6);
      c.quadraticCurveTo(fx - 8, fz + 3, fx - 4, fz - 2);
      c.quadraticCurveTo(fx - 1, fz - 2, fx, fz - 9);
      c.stroke();
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = 'rgba(232,218,180,0.85)';
      c.fillStyle = '#4a2d1c';
      c.strokeText('Festival', fx + 40, fz - 2);
      c.fillText('Festival', fx + 40, fz - 2);
    }
    if (guests) {
      c.fillStyle = '#7a5aa8';
      c.strokeStyle = '#4a2d1c';
      c.lineWidth = 1.2;
      for (const s of [-6, 0, 6]) {
        c.beginPath();
        c.arc(at(guests.x) + s, at(guests.z) - 9, 2.8, 0, 7);
        c.fill();
        c.stroke();
      }
    }
    if (mate) {
      c.fillStyle = '#c98a1c';
      c.strokeStyle = '#4a2d1c';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(at(mate.x), at(mate.z), 4.5, 0, 7);
      c.fill();
      c.stroke();
    }
    c.save();
    c.translate(at(x), at(z));
    c.rotate(-yaw);
    c.fillStyle = '#9c2f1c';
    c.strokeStyle = '#f4ead2';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, -11);
    c.lineTo(7, 8);
    c.lineTo(0, 4);
    c.lineTo(-7, 8);
    c.closePath();
    c.stroke();
    c.fill();
    c.restore();
  }
}
