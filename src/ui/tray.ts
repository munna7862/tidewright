import { BITS, SORTS, type Bit } from '../game/halls.ts';

const INK = '#3a2617';
const line = (d: string, colour = INK, wide = 1.5): string => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${wide}" stroke-linecap="round" stroke-linejoin="round"/>`;
const shape = (d: string, fill: string): string => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round"/>`;
const plank = '#b9854d';
const wall = shape('M4 4h16v17H4z', plank) + line('M8 4v17M12 4v17M16 4v17', '#8a5d31', 0.9);
/** Small drawings of each piece, made here of a few strokes. */
const PICTURES: Record<Bit | 'take', string> = {
  floor: shape('M2 14 12 8l10 6-10 6z', plank) + line('M5 16 15 10M8.500 18 18.500 12', '#8a5d31', 0.9),
  wall,
  window: wall + shape('M7.500 8.500h9v7h-9z', '#a9d3df') + line('M12 8.500v7M7.500 12h9', '#f4efe2', 1.2),
  door: wall + shape('M8 7.500h8V21H8z', '#2f6f86') + `<circle cx="14" cy="14.500" r=".9" fill="#f0cf48"/>`,
  arch: wall + shape('M8 7.500h8V21H8z', '#efe3c4'),
  rail: line('M4 21V9M20 21V9M12 21V9', plank, 2.2) + line('M2.500 10h19M2.500 16h19', INK, 2),
  roof: shape('M12 4 22 15h-4l-6-6.500L6 15H2z', '#7a6a5c') + shape('M6 15l6-6.500 6 6.500v6H6z', '#e6d3a6'),
  stairs: shape('M3 21v-4h4.500v-4H12V9h4.500V5H21v16z', plank),
  bed: shape('M3 12h18v6H3z', '#b0392b') + shape('M4 8.500h6.500V12H4zM13.500 8.500H20V12h-6.500z', '#f3ead4') + line('M3 6v15M21 6v15', INK, 1.8),
  hearth: shape('M4 21V6h16v15h-4v-8H8v8z', '#8d8a82') + shape('M12 21c-3 0-3.500-2.500-2-4.500 1-1.300 1.500-2 1.500-3.500 2.500 1.500 4 8 .5 8z', '#ef8a2c'),
  table: shape('M3 9h18v3H3z', plank) + line('M6 12v9M18 12v9', INK, 2),
  shelf: line('M5 3v18M19 3v18M5 9h14M5 15h14M5 21h14', INK, 1.7) + shape('M7 5.500h3V9H7zM12 11h4v4h-4zM7.500 17.500h3V21h-3z', '#4f8ca3'),
  rug: shape('M3 15 9 8h12l-6 7z', '#b0392b') + line('M6.500 14 10.500 9.500h7L13.500 14z', '#f0d9a0', 1.3),
  take: shape('M14 3l7 6-3 1.500-5.500-4z', '#c9d0d2') + line('M13.500 7 4 20', plank, 3) + line('M14 15l6 6M20 15l-6 6', '#b0392b', 2.2),
};

/** The row of pieces at the foot of the screen while a house is being drawn. */
export class Tray {
  private readonly row: HTMLElement;
  private readonly buttons = new Map<Bit | 'take', HTMLButtonElement>();
  private readonly bill: HTMLElement;
  private now: string | null = '';

  constructor(row: HTMLElement, choose: (bit: Bit | 'take') => void) {
    this.row = row;
    this.bill = document.createElement('p');
    this.bill.id = 'bill';
    row.append(this.bill);
    [...BITS, 'take' as const].forEach((bit, n) => {
      const b = document.createElement('button');
      const sort = bit === 'take' ? null : SORTS[bit];
      const cost = sort ? [sort.wood && `${sort.wood} wood`, sort.rope && `${sort.rope} rope`].filter(Boolean).join(' ') : 'X';
      b.type = 'button';
      b.tabIndex = -1;
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${PICTURES[bit]}</svg>`;
      const [name, price, key] = ['span', 'small', 'i'].map((t) => document.createElement(t)) as [HTMLElement, HTMLElement, HTMLElement];
      name.textContent = sort?.label ?? 'Remove';
      price.textContent = cost;
      key.textContent = n < 10 ? `${(n + 1) % 10}` : '';
      b.append(name, price, key);
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      b.addEventListener('click', () => choose(bit));
      this.buttons.set(bit, b);
      row.append(b);
    });
  }

  show(bit: Bit | 'take' | null, bill: { wood: number; rope: number } | null): void {
    const short = bill ? [bill.wood && `${bill.wood} wood`, bill.rope && `${bill.rope} rope`].filter(Boolean).join(' and ') : '';
    const words = !bill ? '' : short ? `Still to find for what is marked out: ${short}` : 'There is enough for all that is marked out';
    const now = `${bit} ${words}`;
    if (now === this.now) return;
    this.now = now;
    this.row.hidden = bit === null;
    this.bill.textContent = words;
    for (const [b, el] of this.buttons) {
      el.classList.toggle('on', b === bit);
      el.setAttribute('aria-pressed', String(b === bit));
    }
  }
}
